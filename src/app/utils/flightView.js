import { getObjSize, getValueByteSize } from './object';

const FLIGHT_REF_REGEX = /^\$(?:L|@)?([0-9a-zA-Z]+)$/;
const DEFAULT_MAX_DEPTH = 12;
const MAX_TRAVERSAL_DEPTH = 64;
const DEFAULT_MAX_RESOLVED_NODES = 10000;

const hasExplicitValue = (val) => val !== undefined && val !== null && val !== '';

const extractModuleLabel = (chunk) => {
  if (!chunk || (chunk.type !== 'Instance' && chunk.type !== 'Module')) return null;

  const { content, raw } = chunk;
  if (Array.isArray(content)) {
    const [id, , exportName] = content;
    if (!hasExplicitValue(id)) return null;
    const base = String(id);
    if (exportName && exportName !== 'default' && exportName !== '*') {
      return `${base}#${exportName}`;
    }
    return base;
  }

  if (content && typeof content === 'object') {
    const hasExplicitId = hasExplicitValue(content.id) || hasExplicitValue(content.specifier);
    const id = hasExplicitValue(content.id)
      ? content.id
      : hasExplicitValue(content.specifier)
        ? content.specifier
        : content.name;

    if (hasExplicitValue(id)) {
      const base = String(id);
      const exportName =
        content.exportName ??
        (hasExplicitId && hasExplicitValue(content.name) ? content.name : undefined);
      if (exportName && exportName !== 'default' && exportName !== '*') {
        return `${base}#${exportName}`;
      }
      return base;
    }
    return JSON.stringify(content);
  }

  if (typeof content === 'string' && content.trim()) {
    return content.trim();
  }

  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim();
  }

  return null;
};

const getChunkPayload = (chunk) => {
  if (!chunk || typeof chunk !== 'object') return chunk;
  if ('content' in chunk) return chunk.content;
  if ('value' in chunk) return chunk.value;
  if ('raw' in chunk) return chunk.raw;
  return chunk;
};

const defineSafeProp = (target, key, value) => {
  if (key === '__proto__') {
    Object.defineProperty(target, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  } else {
    target[key] = value;
  }
};

export function summarizeFlightData(chunks) {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    return {
      totalSize: 0,
      totalChunks: 0,
      countsByType: {},
      clientModules: [],
    };
  }

  const countsMap = new Map();
  const moduleSet = new Set();

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const type = chunk?.type || 'Unknown';
    countsMap.set(type, (countsMap.get(type) || 0) + 1);

    const moduleLabel = extractModuleLabel(chunk);
    if (moduleLabel) {
      moduleSet.add(moduleLabel);
    }
  }

  const countsByType = {};
  countsMap.forEach((count, type) => {
    defineSafeProp(countsByType, type, count);
  });

  return {
    totalSize: getObjSize(chunks),
    totalChunks: chunks.length,
    countsByType,
    clientModules: Array.from(moduleSet),
  };
}

export function getLargestFlightChunks(chunks, limit = 5) {
  if (!Array.isArray(chunks) || chunks.length === 0 || limit <= 0) {
    return [];
  }

  const totalSize = getValueByteSize(chunks);

  return chunks
    .map((chunk, index) => {
      const key =
        chunk?.key !== undefined && chunk?.key !== null ? String(chunk.key) : String(index);
      const type = chunk?.type || 'Unknown';
      const bytes = getValueByteSize(chunk);
      const percentage =
        totalSize > 0 ? Math.min(100, Number(((bytes / totalSize) * 100).toFixed(1))) : 0;

      return {
        key,
        type,
        label: `Chunk #${key} (${type})`,
        bytes,
        percentage,
        index,
      };
    })
    .sort((a, b) => b.bytes - a.bytes || a.index - b.index)
    .slice(0, limit);
}

export function resolveFlightData(
  chunks,
  maxDepth = DEFAULT_MAX_DEPTH,
  maxResolvedNodes = DEFAULT_MAX_RESOLVED_NODES
) {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    return {};
  }

  const firstEntryByKey = new Map();
  const orderedEntries = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const key = chunk?.key !== undefined && chunk?.key !== null ? String(chunk.key) : String(i);
    const entry = { index: i, key, chunk };
    if (!firstEntryByKey.has(key)) {
      firstEntryByKey.set(key, entry);
    }
    orderedEntries.push(entry);
  }

  // Lightweight scan to compute incoming references so true roots resolve before referenced chunks.
  const inDegree = new Map();
  const scanRefs = (value, sourceKey, depth) => {
    if (depth >= MAX_TRAVERSAL_DEPTH) return;
    if (typeof value === 'string') {
      const match = FLIGHT_REF_REGEX.exec(value);
      if (match) {
        const refKey = match[1];
        if (refKey !== sourceKey && firstEntryByKey.has(refKey)) {
          inDegree.set(refKey, (inDegree.get(refKey) || 0) + 1);
        }
      }
      return;
    }
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        scanRefs(value[i], sourceKey, depth + 1);
      }
      return;
    }
    if (value !== null && typeof value === 'object') {
      const values = Object.values(value);
      for (let i = 0; i < values.length; i++) {
        scanRefs(values[i], sourceKey, depth + 1);
      }
    }
  };

  for (let i = 0; i < orderedEntries.length; i++) {
    const { key, chunk } = orderedEntries[i];
    scanRefs(getChunkPayload(chunk), key, 0);
  }

  // Track specifically which entry indices were actually inlined into retained output so
  // disconnected cycles, maxDepth-truncated tails, and duplicate-key chunks are never dropped.
  const inlinedEntryIndices = new Set();
  let resolvedNodes = 0;

  const resolveValue = (value, visiting, refDepth, traversalDepth) => {
    if (traversalDepth >= MAX_TRAVERSAL_DEPTH || resolvedNodes >= maxResolvedNodes) {
      return value;
    }

    if (typeof value === 'string') {
      if (refDepth >= maxDepth) return value;
      const match = FLIGHT_REF_REGEX.exec(value);
      if (match) {
        const refKey = match[1];
        const targetEntry = firstEntryByKey.get(refKey);
        if (targetEntry) {
          if (visiting.has(refKey)) {
            return value;
          }
          resolvedNodes++;
          if (resolvedNodes > maxResolvedNodes) {
            return value;
          }
          inlinedEntryIndices.add(targetEntry.index);
          visiting.add(refKey);
          const resolved = resolveValue(
            getChunkPayload(targetEntry.chunk),
            visiting,
            refDepth + 1,
            traversalDepth + 1
          );
          visiting.delete(refKey);
          return resolved;
        }
      }
      return value;
    }

    if (Array.isArray(value)) {
      resolvedNodes++;
      return value.map((item) => resolveValue(item, visiting, refDepth, traversalDepth + 1));
    }

    if (value !== null && typeof value === 'object') {
      resolvedNodes++;
      const result = {};
      const entries = Object.entries(value);
      for (let i = 0; i < entries.length; i++) {
        const [propKey, propValue] = entries[i];
        defineSafeProp(
          result,
          propKey,
          resolveValue(propValue, visiting, refDepth, traversalDepth + 1)
        );
      }
      return result;
    }

    return value;
  };

  const retainedEntries = [];
  const retainedIndices = new Set();

  const retainEntry = (entry) => {
    retainedIndices.add(entry.index);
    const visiting = new Set([entry.key]);
    retainedEntries.push({
      index: entry.index,
      key: entry.key,
      value: resolveValue(getChunkPayload(entry.chunk), visiting, 0, 0),
    });
  };

  // Pass 1: resolve all natural roots (inDegree === 0) and non-primary duplicate-key chunks.
  for (let i = 0; i < orderedEntries.length; i++) {
    const entry = orderedEntries[i];
    const isPrimaryForKey = firstEntryByKey.get(entry.key)?.index === entry.index;
    if (!isPrimaryForKey || !inDegree.get(entry.key)) {
      retainEntry(entry);
    }
  }

  // Pass 2: retain any remaining chunks that were never inlined (disconnected cycles,
  // maxDepth-truncated tails, or budget-truncated targets).
  for (let i = 0; i < orderedEntries.length; i++) {
    const entry = orderedEntries[i];
    if (!retainedIndices.has(entry.index) && !inlinedEntryIndices.has(entry.index)) {
      retainEntry(entry);
    }
  }

  retainedEntries.sort((a, b) => a.index - b.index);

  const output = {};
  const keyCounts = new Map();
  for (let i = 0; i < retainedEntries.length; i++) {
    const { key, value } = retainedEntries[i];
    const count = (keyCounts.get(key) || 0) + 1;
    keyCounts.set(key, count);
    const outputKey = count === 1 ? key : `${key}#${count}`;
    defineSafeProp(output, outputKey, value);
  }

  return output;
}
