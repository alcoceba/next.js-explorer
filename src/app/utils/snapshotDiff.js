import { ROUTER } from '../../helpers/constants';

export const MAX_DIFF_ITEMS = 200;
export const MAX_DEPTH = 10;
export const MAX_VISITED = 15000;
export const MAX_PREVIEW_LENGTH = 120;

const IDENTIFIER_REGEX = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const textEncoder = new TextEncoder();

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const isJsonOmitted = (value) =>
  value === undefined || typeof value === 'function' || typeof value === 'symbol';

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

const getUtf8ByteLength = (str) => textEncoder.encode(str).length;

const formatPropPath = (prefix, key) => {
  const keyStr = String(key);
  if (IDENTIFIER_REGEX.test(keyStr)) {
    return prefix ? `${prefix}.${keyStr}` : keyStr;
  }
  const bracket = `[${JSON.stringify(keyStr)}]`;
  return prefix ? `${prefix}${bracket}` : bracket;
};

const getChunkPayload = (chunk) => {
  if (!chunk || typeof chunk !== 'object') return chunk;
  if ('content' in chunk) return chunk.content;
  if ('value' in chunk) return chunk.value;
  if ('raw' in chunk) return chunk.raw;
  return chunk;
};

const estimatePrimitiveBytes = (value) => {
  if (value === null) return 4;
  const type = typeof value;
  if (type === 'boolean') return value ? 4 : 5;
  if (type === 'number') return Number.isFinite(value) ? String(value).length : 4;
  if (type === 'bigint') return String(value).length;
  if (type === 'string') return getUtf8ByteLength(value) + 2;
  return 0;
};

// Cycle-safe, node-bounded JSON byte-size estimator so circular or massive snapshots stay fast.
const safeEstimateBytes = (value, maxNodes = MAX_VISITED) => {
  let visited = 0;
  const ancestors = new Set();

  const walk = (node) => {
    if (visited >= maxNodes) return 0;
    visited++;

    if (node === null || typeof node !== 'object') {
      return estimatePrimitiveBytes(node);
    }

    if (ancestors.has(node)) {
      return 0;
    }

    if (node instanceof Date) {
      return Number.isNaN(node.getTime()) ? 4 : node.toISOString().length + 2;
    }

    ancestors.add(node);
    let size = 2; // [] or {}

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        if (visited >= maxNodes) break;
        if (i > 0) size += 1;
        const item = node[i];
        size += isJsonOmitted(item) ? 4 : walk(item);
      }
    } else {
      const keys = Object.keys(node);
      let written = 0;
      for (let i = 0; i < keys.length; i++) {
        if (visited >= maxNodes) break;
        const key = keys[i];
        const propVal = node[key];
        if (isJsonOmitted(propVal)) continue;
        if (written > 0) size += 1;
        written++;
        size += getUtf8ByteLength(key) + 3 + walk(propVal);
      }
    }

    ancestors.delete(node);
    return size;
  };

  return walk(value);
};

const truncateText = (text, maxLength = MAX_PREVIEW_LENGTH) => {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1)}…`;
};

const formatPreview = (value) => {
  if (value === undefined) return null;
  if (value === null) return 'null';

  const type = typeof value;
  if (type === 'string') {
    const sample = value.length > MAX_PREVIEW_LENGTH ? value.slice(0, MAX_PREVIEW_LENGTH) : value;
    const normalized = sample
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n')
      .replace(/\t/g, '\\t');

    if (value.length <= MAX_PREVIEW_LENGTH && normalized.length <= MAX_PREVIEW_LENGTH - 2) {
      return `"${normalized}"`;
    }

    let sliced = normalized.slice(0, MAX_PREVIEW_LENGTH - 3);
    // Avoid leaving a dangling escape backslash right before the ellipsis.
    let trailingBackslashes = 0;
    for (let i = sliced.length - 1; i >= 0 && sliced[i] === '\\'; i--) {
      trailingBackslashes++;
    }
    if (trailingBackslashes % 2 === 1) {
      sliced = sliced.slice(0, -1);
    }
    return `"${sliced}…"`;
  }

  if (type === 'number' || type === 'boolean') {
    return String(value);
  }

  if (type === 'bigint') {
    return truncateText(`${value}n`);
  }

  if (type === 'function') {
    return '[Function]';
  }

  if (type === 'symbol') {
    return truncateText(String(value));
  }

  if (Array.isArray(value)) {
    return `Array(${value.length})`;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString();
  }

  if (value instanceof RegExp) {
    return truncateText(String(value));
  }

  const keyCount = Object.keys(value).length;
  return `{ ${keyCount} ${keyCount === 1 ? 'key' : 'keys'} }`;
};

const areValuesEqual = (a, b, maxNodes = MAX_VISITED) => {
  let visited = 0;
  const activeA = new Set();
  const activeB = new Set();
  const paired = new WeakMap();

  const compare = (left, right) => {
    if (Object.is(left, right)) return true;

    if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') {
      return false;
    }

    if (visited >= maxNodes) return true;
    visited++;

    if (Array.isArray(left) !== Array.isArray(right)) return false;

    if (left instanceof Date || right instanceof Date) {
      return (
        left instanceof Date && right instanceof Date && Object.is(left.getTime(), right.getTime())
      );
    }

    const leftCyclic = activeA.has(left);
    const rightCyclic = activeB.has(right);
    if (leftCyclic || rightCyclic) {
      return leftCyclic && rightCyclic && paired.get(left) === right;
    }

    activeA.add(left);
    activeB.add(right);
    paired.set(left, right);

    let equal = true;
    if (Array.isArray(left)) {
      if (left.length !== right.length) {
        equal = false;
      } else {
        for (let i = 0; i < left.length; i++) {
          const leftItem = isJsonOmitted(left[i]) ? null : left[i];
          const rightItem = isJsonOmitted(right[i]) ? null : right[i];
          if (!compare(leftItem, rightItem)) {
            equal = false;
            break;
          }
        }
      }
    } else {
      const leftKeys = Object.keys(left).filter((k) => !isJsonOmitted(left[k]));
      const rightKeys = Object.keys(right).filter((k) => !isJsonOmitted(right[k]));
      if (leftKeys.length !== rightKeys.length) {
        equal = false;
      } else {
        for (let i = 0; i < leftKeys.length; i++) {
          const key = leftKeys[i];
          if (!hasOwn(right, key) || isJsonOmitted(right[key])) {
            equal = false;
            break;
          }
          if (!compare(left[key], right[key])) {
            equal = false;
            break;
          }
        }
      }
    }

    activeA.delete(left);
    activeB.delete(right);
    paired.delete(left);
    return equal;
  };

  return compare(a, b);
};

const indexFlightChunks = (chunks) => {
  const indexed = new Map();
  if (!Array.isArray(chunks)) return indexed;

  const occurrences = new Map();
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const hasKey = chunk?.key !== undefined && chunk?.key !== null && String(chunk.key) !== '';
    const baseKey = hasKey ? String(chunk.key) : String(i);
    const count = (occurrences.get(baseKey) || 0) + 1;
    occurrences.set(baseKey, count);

    const mapKey = count === 1 ? baseKey : `${baseKey}#${count}`;
    indexed.set(mapKey, {
      mapKey,
      key: baseKey,
      index: i,
      type: chunk?.type || 'Unknown',
      chunk,
    });
  }

  return indexed;
};

const diffAppSnapshots = (beforeData, afterData) => {
  const beforeMap = indexFlightChunks(beforeData);
  const afterMap = indexFlightChunks(afterData);
  const items = [];

  for (const [mapKey, afterEntry] of afterMap.entries()) {
    const beforeEntry = beforeMap.get(mapKey);
    const path = `Chunk #${mapKey}`;
    const hotspot = { key: afterEntry.key, index: afterEntry.index };

    if (!beforeEntry) {
      const afterBytes = safeEstimateBytes(afterEntry.chunk);
      items.push({
        kind: 'added',
        path,
        label: `Chunk #${mapKey} (${afterEntry.type})`,
        beforePreview: null,
        afterPreview: formatPreview(getChunkPayload(afterEntry.chunk)),
        bytesDelta: afterBytes,
        hotspot,
      });
      continue;
    }

    const beforePayload = getChunkPayload(beforeEntry.chunk);
    const afterPayload = getChunkPayload(afterEntry.chunk);
    const sameType = beforeEntry.type === afterEntry.type;
    const samePayload = areValuesEqual(beforePayload, afterPayload);

    if (!sameType || !samePayload) {
      const beforeBytes = safeEstimateBytes(beforeEntry.chunk);
      const afterBytes = safeEstimateBytes(afterEntry.chunk);
      const label = sameType
        ? `Chunk #${mapKey} (${afterEntry.type})`
        : `Chunk #${mapKey} (${beforeEntry.type} → ${afterEntry.type})`;
      items.push({
        kind: 'changed',
        path,
        label,
        beforePreview: formatPreview(beforePayload),
        afterPreview: formatPreview(afterPayload),
        bytesDelta: afterBytes - beforeBytes,
        hotspot,
      });
    }
  }

  for (const [mapKey, beforeEntry] of beforeMap.entries()) {
    if (afterMap.has(mapKey)) continue;
    const beforeBytes = safeEstimateBytes(beforeEntry.chunk);
    items.push({
      kind: 'removed',
      path: `Chunk #${mapKey}`,
      label: `Chunk #${mapKey} (${beforeEntry.type})`,
      beforePreview: formatPreview(getChunkPayload(beforeEntry.chunk)),
      afterPreview: null,
      bytesDelta: -beforeBytes,
      hotspot: null,
    });
  }

  return items;
};

const diffPagesSnapshots = (beforeData, afterData) => {
  if (beforeData == null && afterData == null) {
    return [];
  }

  const items = [];
  const state = {
    visited: 0,
    beforeAncestors: new Set(),
    afterAncestors: new Set(),
  };

  const makeHotspot = (topKey, path, fallbackKey) => {
    const key = topKey || fallbackKey;
    if (!key || !path) return null;
    return { key, path };
  };

  const walk = (beforeVal, afterVal, path, topKey, depth) => {
    if (state.visited >= MAX_VISITED) return;
    state.visited++;

    if (Object.is(beforeVal, afterVal)) return;

    const beforeIsObj = beforeVal !== null && typeof beforeVal === 'object';
    const afterIsObj = afterVal !== null && typeof afterVal === 'object';
    if (
      (beforeIsObj && state.beforeAncestors.has(beforeVal)) ||
      (afterIsObj && state.afterAncestors.has(afterVal))
    ) {
      return;
    }

    if (isPlainObject(beforeVal) && isPlainObject(afterVal)) {
      if (depth >= MAX_DEPTH) {
        if (!areValuesEqual(beforeVal, afterVal)) {
          const beforeBytes = safeEstimateBytes(beforeVal);
          const afterBytes = safeEstimateBytes(afterVal);
          items.push({
            kind: 'changed',
            path,
            label: path,
            beforePreview: formatPreview(beforeVal),
            afterPreview: formatPreview(afterVal),
            bytesDelta: afterBytes - beforeBytes,
            hotspot: makeHotspot(topKey, path, path),
          });
        }
        return;
      }

      state.beforeAncestors.add(beforeVal);
      state.afterAncestors.add(afterVal);

      const allKeys = new Set([...Object.keys(beforeVal), ...Object.keys(afterVal)]);
      for (const key of allKeys) {
        if (state.visited >= MAX_VISITED) break;

        const inBefore = hasOwn(beforeVal, key) && !isJsonOmitted(beforeVal[key]);
        const inAfter = hasOwn(afterVal, key) && !isJsonOmitted(afterVal[key]);
        if (!inBefore && !inAfter) continue;

        const childPath = formatPropPath(path, key);
        const childTopKey =
          path === '' ? (key === 'pageProps' ? null : key) : path === 'pageProps' ? key : topKey;

        if (!inBefore && inAfter) {
          const afterBytes = safeEstimateBytes(afterVal[key]);
          items.push({
            kind: 'added',
            path: childPath,
            label: childPath,
            beforePreview: null,
            afterPreview: formatPreview(afterVal[key]),
            bytesDelta: afterBytes,
            hotspot: makeHotspot(childTopKey, childPath, key),
          });
        } else if (inBefore && !inAfter) {
          const beforeBytes = safeEstimateBytes(beforeVal[key]);
          items.push({
            kind: 'removed',
            path: childPath,
            label: childPath,
            beforePreview: formatPreview(beforeVal[key]),
            afterPreview: null,
            bytesDelta: -beforeBytes,
            hotspot: null,
          });
        } else {
          walk(beforeVal[key], afterVal[key], childPath, childTopKey, depth + 1);
        }
      }

      state.beforeAncestors.delete(beforeVal);
      state.afterAncestors.delete(afterVal);
      return;
    }

    if (Array.isArray(beforeVal) && Array.isArray(afterVal)) {
      if (areValuesEqual(beforeVal, afterVal)) return;
    }

    const beforeBytes = safeEstimateBytes(beforeVal);
    const afterBytes = safeEstimateBytes(afterVal);
    items.push({
      kind: 'changed',
      path,
      label: path,
      beforePreview: formatPreview(beforeVal),
      afterPreview: formatPreview(afterVal),
      bytesDelta: afterBytes - beforeBytes,
      hotspot: makeHotspot(topKey, path, path),
    });
  };

  if (
    (beforeData == null || isPlainObject(beforeData)) &&
    (afterData == null || isPlainObject(afterData))
  ) {
    walk(beforeData || {}, afterData || {}, '', null, 0);
  } else {
    walk(beforeData, afterData, '(root)', null, 0);
  }

  return items;
};

const resolveByteSize = (explicitSize, data) => {
  if (typeof explicitSize === 'number' && Number.isFinite(explicitSize) && explicitSize >= 0) {
    return explicitSize;
  }
  if (data === null || data === undefined) {
    return 0;
  }
  return safeEstimateBytes(data);
};

/**
 * Compare two Next.js snapshots (Pages Router or App Router) and produce a bounded structural diff.
 *
 * @param {object} [params]
 * @param {string} [params.router] - ROUTER.App | ROUTER.Pages
 * @param {*} [params.beforeData] - Baseline snapshot payload
 * @param {*} [params.afterData] - Current snapshot payload
 * @param {number} [params.beforeSize] - Optional precomputed baseline payload size in bytes
 * @param {number} [params.afterSize] - Optional precomputed current payload size in bytes
 * @returns {{
 *   hasChanges: boolean,
 *   beforeSize: number,
 *   afterSize: number,
 *   sizeDelta: number,
 *   counts: { added: number, removed: number, changed: number },
 *   truncated: boolean,
 *   items: Array<{
 *     kind: 'added'|'removed'|'changed',
 *     path: string,
 *     label: string,
 *     beforePreview: string|null,
 *     afterPreview: string|null,
 *     bytesDelta: number,
 *     hotspot: { key: string, path?: string, index?: number }|null
 *   }>
 * }}
 */
export function diffSnapshots({ router, beforeData, afterData, beforeSize, afterSize } = {}) {
  const resolvedBeforeSize = resolveByteSize(beforeSize, beforeData);
  const resolvedAfterSize = resolveByteSize(afterSize, afterData);
  const sizeDelta = resolvedAfterSize - resolvedBeforeSize;

  const rawItems =
    router === ROUTER.App
      ? diffAppSnapshots(beforeData, afterData)
      : diffPagesSnapshots(beforeData, afterData);

  const counts = { added: 0, removed: 0, changed: 0 };
  for (let i = 0; i < rawItems.length; i++) {
    counts[rawItems[i].kind]++;
  }

  rawItems.sort(
    (a, b) => Math.abs(b.bytesDelta) - Math.abs(a.bytesDelta) || a.path.localeCompare(b.path)
  );

  const truncated = rawItems.length > MAX_DIFF_ITEMS;
  const items = truncated ? rawItems.slice(0, MAX_DIFF_ITEMS) : rawItems;
  const hasChanges = counts.added + counts.removed + counts.changed > 0 || sizeDelta !== 0;

  return {
    hasChanges,
    beforeSize: resolvedBeforeSize,
    afterSize: resolvedAfterSize,
    sizeDelta,
    counts,
    truncated,
    items,
  };
}
