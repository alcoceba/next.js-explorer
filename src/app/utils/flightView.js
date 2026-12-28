import { getObjSize, getValueByteSize } from './object';

const FLIGHT_REF_REGEX = /^\$(?:L|@|F|Q|W|K|B)?([0-9a-zA-Z]+)$/;
const TYPED_FLIGHT_PREFIX_REGEX = /^\$([FQWKB])([0-9a-zA-Z]+)$/;
const ACTION_ID_KEY_REGEX = /^\$ACTION_ID_([0-9a-fA-F]{16,})$/;
const ACTION_REF_KEY_REGEX = /^\$ACTION_REF_(\d+)(?::\d+)?$/;
const HEX_ACTION_ID_REGEX = /^[0-9a-fA-F]{32,}$/;
const SENSITIVE_BOUND_KEY_REGEX =
  /(?:pass(?:word|wd)?|secret|token|auth|jwt|api[_-]?key|cookie|session|credential|cvv|ssn)/i;
const MAX_BOUND_PREVIEW_CHARS = 360;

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

const sanitizeBoundPreview = (value, depth = 0) => {
  if (depth > 3 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 8).map((item) => sanitizeBoundPreview(item, depth + 1));
  }
  const out = {};
  const entries = Object.entries(value).slice(0, 10);
  for (let i = 0; i < entries.length; i++) {
    const [k, v] = entries[i];
    defineSafeProp(
      out,
      k,
      SENSITIVE_BOUND_KEY_REGEX.test(k) ? '[REDACTED]' : sanitizeBoundPreview(v, depth + 1)
    );
  }
  return out;
};

const formatBoundPreview = (value) => {
  if (value === null || value === undefined) return null;
  try {
    const serialized = JSON.stringify(sanitizeBoundPreview(value));
    if (!serialized) return null;
    return serialized.length <= MAX_BOUND_PREVIEW_CHARS
      ? serialized
      : `${serialized.slice(0, MAX_BOUND_PREVIEW_CHARS - 1)}…`;
  } catch {
    return null;
  }
};
const DEFAULT_MAX_DEPTH = 12;
const MAX_TRAVERSAL_DEPTH = 64;
const DEFAULT_MAX_RESOLVED_NODES = 10000;
const MAX_BOUNDARY_SCAN_NODES = 25000;

const TYPED_PREFIX_LABEL = {
  F: '$serverAction',
  Q: '$map',
  W: '$set',
  K: '$formData',
  B: '$blob',
};

const decodePrimitiveFlightToken = (value) => {
  if (typeof value !== 'string' || !value.startsWith('$')) return null;
  if (value === '$undefined' || value === '$u') return '[undefined]';
  if (value === '$Y') return '[Omitted]';
  if (value === '$NaN') return 'NaN';
  if (value === '$Infinity') return 'Infinity';
  if (value === '$-Infinity') return '-Infinity';
  if (value === '$-0') return '-0';
  if (value.startsWith('$D') && value.length > 2) {
    const iso = value.slice(2);
    const parsed = Date.parse(iso);
    if (!Number.isNaN(parsed)) {
      return `Date(${iso})`;
    }
  }
  if (/^\$n-?\d+$/.test(value)) {
    return `${value.slice(2)}n`;
  }
  return null;
};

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

export function summarizeFlightData(chunks) {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    return {
      totalSize: 0,
      totalChunks: 0,
      countsByType: {},
      clientModules: [],
      clientModuleHotspots: {},
    };
  }

  const countsMap = new Map();
  const moduleSet = new Set();
  const clientModuleHotspots = {};

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const type = chunk?.type || 'Unknown';
    countsMap.set(type, (countsMap.get(type) || 0) + 1);

    const moduleLabel = extractModuleLabel(chunk);
    if (moduleLabel) {
      if (!moduleSet.has(moduleLabel)) {
        const key = chunk?.key !== undefined && chunk?.key !== null ? String(chunk.key) : String(i);
        defineSafeProp(clientModuleHotspots, moduleLabel, {
          key,
          index: i,
          label: moduleLabel,
          pathSegments: [String(i)],
        });
      }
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
    clientModuleHotspots,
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
      const typedMatch = TYPED_FLIGHT_PREFIX_REGEX.exec(value);
      if (typedMatch) {
        const [, prefix, refKey] = typedMatch;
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
          const tag = TYPED_PREFIX_LABEL[prefix];
          if (tag && resolved && typeof resolved === 'object' && !Array.isArray(resolved)) {
            return { [tag]: refKey, ...resolved };
          }
          return tag ? { [tag]: refKey, value: resolved } : resolved;
        }
        return value;
      }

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

      const decodedToken = decodePrimitiveFlightToken(value);
      if (decodedToken !== null) {
        return decodedToken;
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

const getChunkPayloadField = (chunk) => {
  if (!chunk || typeof chunk !== 'object') return null;
  if ('content' in chunk) return 'content';
  if ('value' in chunk) return 'value';
  if ('raw' in chunk) return 'raw';
  return null;
};

/**
 * Extract RSC Server -> Client component boundaries and serialized prop weight crossing each boundary.
 * Scans standard React Flight element tuples: ["$", type, elementKey, props].
 */
export function extractRscBoundaries(chunks) {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    return {
      boundaries: [],
      totalClientPropsBytes: 0,
      clientInstanceCount: 0,
      suspenseCount: 0,
      serverElementCount: 0,
    };
  }

  const clientModulesByKey = new Map();
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const label = extractModuleLabel(chunk);
    if (label && chunk?.key !== undefined && chunk?.key !== null) {
      clientModulesByKey.set(String(chunk.key), {
        key: String(chunk.key),
        index: i,
        label,
      });
    }
  }

  const boundaryStats = new Map();
  let totalClientPropsBytes = 0;
  let clientInstanceCount = 0;
  let suspenseCount = 0;
  let serverElementCount = 0;
  let visited = 0;

  const isReactElementTuple = (val) =>
    Array.isArray(val) && val.length >= 4 && val[0] === '$' && typeof val[1] === 'string';

  const scanNode = (node, chunkKey, chunkIndex, pathSegments, relativeSegments, depth) => {
    if (depth >= MAX_TRAVERSAL_DEPTH || visited >= MAX_BOUNDARY_SCAN_NODES) return;
    if (!node || typeof node !== 'object') return;
    visited++;

    if (isReactElementTuple(node)) {
      const elementType = node[1];
      const props = node[3];

      if (elementType === '$Sreact.suspense') {
        suspenseCount++;
      } else {
        const refMatch = /^\$(?:L|@)?([0-9a-zA-Z]+)$/.exec(elementType);
        const mod = refMatch ? clientModulesByKey.get(refMatch[1]) : null;
        if (mod) {
          clientInstanceCount++;
          const propsObj = props && typeof props === 'object' && !Array.isArray(props) ? props : {};
          const nonChildrenProps = {};
          const propKeys = [];
          for (const [k, v] of Object.entries(propsObj)) {
            if (k === 'children') continue;
            propKeys.push(k);
            defineSafeProp(nonChildrenProps, k, v);
          }
          const propsBytes =
            propKeys.length > 0 ? getValueByteSize(nonChildrenProps) : getValueByteSize(propsObj);
          totalClientPropsBytes += propsBytes;

          const existing = boundaryStats.get(mod.label);
          if (!existing) {
            boundaryStats.set(mod.label, {
              moduleKey: mod.key,
              moduleLabel: mod.label,
              count: 1,
              totalPropsBytes: propsBytes,
              maxPropsBytes: propsBytes,
              propKeys: new Set(propKeys.slice(0, 8)),
              hotspot: {
                key: chunkKey,
                index: chunkIndex,
                label: mod.label,
                pathSegments: [...pathSegments],
                relativeSegments: [...relativeSegments],
              },
            });
          } else {
            existing.count += 1;
            existing.totalPropsBytes += propsBytes;
            for (const k of propKeys) {
              if (existing.propKeys.size < 8) existing.propKeys.add(k);
            }
            if (propsBytes > existing.maxPropsBytes) {
              existing.maxPropsBytes = propsBytes;
              existing.hotspot = {
                key: chunkKey,
                index: chunkIndex,
                label: mod.label,
                pathSegments: [...pathSegments],
                relativeSegments: [...relativeSegments],
              };
            }
          }
        } else {
          serverElementCount++;
        }
      }

      if (props && typeof props === 'object') {
        scanNode(
          props,
          chunkKey,
          chunkIndex,
          [...pathSegments, '3'],
          [...relativeSegments, '3'],
          depth + 1
        );
      }
      return;
    }

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length && visited < MAX_BOUNDARY_SCAN_NODES; i++) {
        const idxStr = String(i);
        scanNode(
          node[i],
          chunkKey,
          chunkIndex,
          [...pathSegments, idxStr],
          [...relativeSegments, idxStr],
          depth + 1
        );
      }
      return;
    }

    const entries = Object.entries(node);
    for (let i = 0; i < entries.length && visited < MAX_BOUNDARY_SCAN_NODES; i++) {
      const [k, v] = entries[i];
      scanNode(v, chunkKey, chunkIndex, [...pathSegments, k], [...relativeSegments, k], depth + 1);
    }
  };

  for (let i = 0; i < chunks.length && visited < MAX_BOUNDARY_SCAN_NODES; i++) {
    const chunk = chunks[i];
    if (!chunk || chunk.type === 'Instance' || chunk.type === 'Module' || chunk.type === 'Hints') {
      continue;
    }
    const chunkKey = chunk.key !== undefined && chunk.key !== null ? String(chunk.key) : String(i);
    const field = getChunkPayloadField(chunk);
    const payload = field ? chunk[field] : chunk;
    const basePath = field ? [String(i), field] : [String(i)];
    scanNode(payload, chunkKey, i, basePath, [], 0);
  }

  const boundaries = Array.from(boundaryStats.values())
    .map((item) => ({
      moduleKey: item.moduleKey,
      moduleLabel: item.moduleLabel,
      count: item.count,
      totalPropsBytes: item.totalPropsBytes,
      maxPropsBytes: item.maxPropsBytes,
      propKeys: Array.from(item.propKeys),
      hotspot: item.hotspot,
    }))
    .sort(
      (a, b) =>
        b.totalPropsBytes - a.totalPropsBytes ||
        b.count - a.count ||
        a.moduleLabel.localeCompare(b.moduleLabel)
    );

  return {
    boundaries,
    totalClientPropsBytes,
    clientInstanceCount,
    suspenseCount,
    serverElementCount,
  };
}

/**
 * Passively extract Server Actions from RSC Flight payloads ($F references, $ACTION_ID_* / $ACTION_REF_*)
 * and optional DOM form hidden inputs detected in the page.
 */
export function extractServerActions(chunks, domServerActions = []) {
  const actionsMap = new Map();

  const upsertAction = (id, patch) => {
    const normalizedId = typeof id === 'string' ? id.trim() : '';
    if (!normalizedId) return;
    const existing = actionsMap.get(normalizedId);
    if (!existing) {
      actionsMap.set(normalizedId, {
        id: normalizedId,
        source: patch.source || 'flight',
        name: patch.name || null,
        component: patch.component || null,
        propName: patch.propName || null,
        submitLabel: patch.submitLabel || null,
        formSelector: patch.formSelector || null,
        fieldNames: Array.isArray(patch.fieldNames) ? patch.fieldNames : [],
        boundArgsCount: patch.boundArgsCount || 0,
        boundBytes: patch.boundBytes || 0,
        boundPreview: patch.boundPreview || null,
        formFields: patch.formFields || 0,
        formAction: patch.formAction || null,
        hotspot: patch.hotspot || null,
      });
      return;
    }
    if (existing.source !== patch.source && patch.source) {
      existing.source = 'flight+form';
    }
    if (!existing.name && patch.name) existing.name = patch.name;
    if (!existing.component && patch.component) existing.component = patch.component;
    if (!existing.propName && patch.propName) existing.propName = patch.propName;
    if (!existing.submitLabel && patch.submitLabel) existing.submitLabel = patch.submitLabel;
    if (!existing.formSelector && patch.formSelector) existing.formSelector = patch.formSelector;
    if (
      existing.fieldNames.length === 0 &&
      Array.isArray(patch.fieldNames) &&
      patch.fieldNames.length > 0
    ) {
      existing.fieldNames = patch.fieldNames;
    }
    if (patch.boundArgsCount > existing.boundArgsCount) {
      existing.boundArgsCount = patch.boundArgsCount;
    }
    if (patch.boundBytes > existing.boundBytes) {
      existing.boundBytes = patch.boundBytes;
    }
    if (!existing.boundPreview && patch.boundPreview) {
      existing.boundPreview = patch.boundPreview;
    }
    if (patch.formFields > existing.formFields) {
      existing.formFields = patch.formFields;
    }
    if (!existing.formAction && patch.formAction) {
      existing.formAction = patch.formAction;
    }
    if (!existing.hotspot && patch.hotspot) {
      existing.hotspot = patch.hotspot;
    }
  };

  if (Array.isArray(chunks) && chunks.length > 0) {
    const chunkByKey = new Map();
    const clientModuleLabels = new Map();
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      if (chunk?.key !== undefined && chunk?.key !== null) {
        const keyStr = String(chunk.key);
        if (!chunkByKey.has(keyStr)) {
          chunkByKey.set(keyStr, { chunk, index: i });
        }
        const modLabel = extractModuleLabel(chunk);
        if (modLabel && !clientModuleLabels.has(keyStr)) {
          clientModuleLabels.set(keyStr, modLabel);
        }
      }
    }

    const resolveElementName = (elementType) => {
      if (typeof elementType !== 'string') return null;
      const refMatch = /^\$(?:L|@)?([0-9a-zA-Z]+)$/.exec(elementType);
      if (refMatch && clientModuleLabels.has(refMatch[1])) {
        return clientModuleLabels.get(refMatch[1]);
      }
      if (!elementType.startsWith('$')) {
        return `<${elementType}>`;
      }
      return null;
    };

    let visited = 0;
    const scanForActions = (
      node,
      chunkKey,
      chunkIndex,
      pathSegments,
      relativeSegments,
      depth,
      ownerComponent = null,
      currentPropName = null
    ) => {
      if (depth >= MAX_TRAVERSAL_DEPTH || visited >= MAX_BOUNDARY_SCAN_NODES) return;
      visited++;

      if (typeof node === 'string') {
        const fMatch = /^\$F([0-9a-zA-Z]+)$/.exec(node);
        if (fMatch) {
          const refKey = fMatch[1];
          const target = chunkByKey.get(refKey);
          const payload = target ? getChunkPayload(target.chunk) : null;
          let actionId = `ref:${refKey}`;
          let name = null;
          let boundArgsCount = 0;
          let boundBytes = 0;
          let boundPreview = null;

          if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
            if (typeof payload.id === 'string' && payload.id.trim()) {
              actionId = payload.id.trim();
            }
            if (typeof payload.name === 'string' && payload.name.trim()) {
              name = payload.name.trim();
            }
            if (payload.bound !== undefined && payload.bound !== null) {
              if (typeof payload.bound === 'string') {
                const boundRef = /^\$(?:@|L)?([0-9a-zA-Z]+)$/.exec(payload.bound);
                const boundTarget = boundRef ? chunkByKey.get(boundRef[1]) : null;
                const boundPayload = boundTarget
                  ? getChunkPayload(boundTarget.chunk)
                  : payload.bound;
                boundArgsCount = Array.isArray(boundPayload) ? boundPayload.length : 1;
                boundBytes = getValueByteSize(boundPayload);
                boundPreview = formatBoundPreview(boundPayload);
              } else {
                boundArgsCount = Array.isArray(payload.bound) ? payload.bound.length : 1;
                boundBytes = getValueByteSize(payload.bound);
                boundPreview = formatBoundPreview(payload.bound);
              }
            }
          }

          upsertAction(actionId, {
            source: 'flight',
            name,
            component: ownerComponent,
            propName: currentPropName,
            boundArgsCount,
            boundBytes,
            boundPreview,
            hotspot: {
              key: chunkKey,
              index: chunkIndex,
              label: name || actionId,
              pathSegments: [...pathSegments],
              relativeSegments: [...relativeSegments],
            },
          });
          return;
        }

        const actionIdMatch = ACTION_ID_KEY_REGEX.exec(node);
        if (actionIdMatch) {
          upsertAction(actionIdMatch[1], {
            source: 'flight',
            component: ownerComponent,
            propName: currentPropName,
            hotspot: {
              key: chunkKey,
              index: chunkIndex,
              label: actionIdMatch[1],
              pathSegments: [...pathSegments],
              relativeSegments: [...relativeSegments],
            },
          });
        }
        return;
      }

      if (!node || typeof node !== 'object') return;

      if (Array.isArray(node)) {
        if (node.length >= 4 && node[0] === '$' && typeof node[1] === 'string') {
          const nextOwner = resolveElementName(node[1]) || ownerComponent;
          scanForActions(
            node[3],
            chunkKey,
            chunkIndex,
            [...pathSegments, '3'],
            [...relativeSegments, '3'],
            depth + 1,
            nextOwner,
            null
          );
          return;
        }
        for (let i = 0; i < node.length && visited < MAX_BOUNDARY_SCAN_NODES; i++) {
          const idxStr = String(i);
          scanForActions(
            node[i],
            chunkKey,
            chunkIndex,
            [...pathSegments, idxStr],
            [...relativeSegments, idxStr],
            depth + 1,
            ownerComponent,
            currentPropName
          );
        }
        return;
      }

      // Direct Server Reference descriptor chunk: { id: "<hex>", bound: ... }
      if (
        typeof node.id === 'string' &&
        HEX_ACTION_ID_REGEX.test(node.id) &&
        Object.prototype.hasOwnProperty.call(node, 'bound')
      ) {
        const bound = node.bound;
        let boundArgsCount = 0;
        let boundBytes = 0;
        let boundPreview = null;
        if (bound !== null && bound !== undefined) {
          boundArgsCount = Array.isArray(bound) ? bound.length : 1;
          boundBytes = getValueByteSize(bound);
          boundPreview = formatBoundPreview(bound);
        }
        upsertAction(node.id, {
          source: 'flight',
          name: typeof node.name === 'string' && node.name.trim() ? node.name.trim() : null,
          component: ownerComponent,
          propName: currentPropName,
          boundArgsCount,
          boundBytes,
          boundPreview,
          hotspot: {
            key: chunkKey,
            index: chunkIndex,
            label: node.name || node.id,
            pathSegments: [...pathSegments],
            relativeSegments: [...relativeSegments],
          },
        });
      }

      const entries = Object.entries(node);
      for (let i = 0; i < entries.length && visited < MAX_BOUNDARY_SCAN_NODES; i++) {
        const [k, v] = entries[i];
        const keyActionMatch = ACTION_ID_KEY_REGEX.exec(k);
        if (keyActionMatch) {
          upsertAction(keyActionMatch[1], {
            source: 'flight',
            component: ownerComponent,
            propName: k,
            hotspot: {
              key: chunkKey,
              index: chunkIndex,
              label: keyActionMatch[1],
              pathSegments: [...pathSegments, k],
              relativeSegments: [...relativeSegments, k],
            },
          });
        } else if (ACTION_REF_KEY_REGEX.test(k) && typeof v === 'string' && v.trim()) {
          try {
            const parsed = JSON.parse(v);
            if (typeof parsed?.id === 'string' && parsed.id.trim()) {
              upsertAction(parsed.id, {
                source: 'flight',
                component: ownerComponent,
                propName: k,
                boundArgsCount: Array.isArray(parsed.bound)
                  ? parsed.bound.length
                  : parsed.bound
                    ? 1
                    : 0,
                boundBytes: getValueByteSize(parsed.bound),
                boundPreview: parsed.bound ? formatBoundPreview(parsed.bound) : null,
                hotspot: {
                  key: chunkKey,
                  index: chunkIndex,
                  label: parsed.id,
                  pathSegments: [...pathSegments, k],
                  relativeSegments: [...relativeSegments, k],
                },
              });
            }
          } catch {
            // Ignore non-JSON action refs
          }
        }
        scanForActions(
          v,
          chunkKey,
          chunkIndex,
          [...pathSegments, k],
          [...relativeSegments, k],
          depth + 1,
          ownerComponent,
          k === 'children' ? currentPropName : k
        );
      }
    };

    for (let i = 0; i < chunks.length && visited < MAX_BOUNDARY_SCAN_NODES; i++) {
      const chunk = chunks[i];
      if (!chunk || chunk.type === 'Hints') continue;
      const chunkKey =
        chunk.key !== undefined && chunk.key !== null ? String(chunk.key) : String(i);
      const field = getChunkPayloadField(chunk);
      const payload = field ? chunk[field] : chunk;
      const basePath = field ? [String(i), field] : [String(i)];
      scanForActions(payload, chunkKey, i, basePath, [], 0, null, null);
    }
  }

  if (Array.isArray(domServerActions)) {
    for (let i = 0; i < domServerActions.length; i++) {
      const entry = domServerActions[i];
      if (!entry || typeof entry.id !== 'string' || !entry.id.trim()) continue;
      upsertAction(entry.id, {
        source: 'form',
        submitLabel: typeof entry.submitLabel === 'string' ? entry.submitLabel : null,
        formSelector: typeof entry.formSelector === 'string' ? entry.formSelector : null,
        fieldNames: Array.isArray(entry.fieldNames) ? entry.fieldNames : [],
        formFields: Number.isFinite(Number(entry.formFields)) ? Number(entry.formFields) : 0,
        formAction: typeof entry.formAction === 'string' ? entry.formAction : null,
        boundBytes: Number.isFinite(Number(entry.boundBytes)) ? Number(entry.boundBytes) : 0,
      });
    }
  }

  return Array.from(actionsMap.values()).sort(
    (a, b) => b.boundBytes - a.boundBytes || a.id.localeCompare(b.id)
  );
}
