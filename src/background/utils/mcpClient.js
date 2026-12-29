import { DEFAULT_MCP_PORT, ROUTER } from '../../helpers/constants';
import { compileSearchRegex, searchJson } from '../../app/components/core/flat-tree/utils';
import { buildChunkGraph, layoutChunkGraph } from '../../app/utils/chunkGraph';
import { exportChunkMapToMermaid } from '../../app/utils/chunkMapExport';
import {
  extractRscBoundaries,
  extractServerActions,
  getLargestFlightChunks,
  resolveFlightData,
  summarizeFlightData,
} from '../../app/utils/flightView';
import { getLargestProps, getObjKeysCount, getObjSize } from '../../app/utils/object';
import { auditPayload } from '../../app/utils/payloadAudit';
import { getPreviousSnapshot } from './handlers';
import {
  MAX_SEARCH_QUERY_LENGTH,
  MCP_BRIDGE_PROTOCOL_VERSION,
  MCP_BRIDGE_WS_PATH,
  MCP_LOOPBACK_HOST,
  createRpcError,
  isPotentiallyUnsafeRegex,
  isSensitiveQueryParamName,
  redactSensitiveQueryObject,
  redactSensitiveUrl,
  validateLoopbackEndpoint,
} from './mcp/security';
import { deriveRenderingStrategy } from './pageInsights';

export {
  MCP_BRIDGE_PROTOCOL_VERSION,
  MCP_BRIDGE_WS_PATH,
  MCP_LOOPBACK_HOST,
  isPotentiallyUnsafeRegex,
  isSensitiveQueryParamName,
  redactSensitiveQueryObject,
  redactSensitiveUrl,
  validateLoopbackEndpoint,
};

export const MCP_BRIDGE_CLIENT_ID = 'nextjs-explorer';
export const MCP_CLOSE_CODE_PROTOCOL_ERROR = 4400;
export const MCP_CLOSE_CODE_REPLACED = 4409;
export const INITIAL_RECONNECT_DELAY_MS = 1000;
export const MAX_RECONNECT_DELAY_MS = 15000;
export const HELLO_HANDSHAKE_TIMEOUT_MS = 5000;

export const MCP_STATUS = Object.freeze({
  DISCONNECTED: 'disconnected',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
});

const TRUNCATED_MARKER = '[Truncated]';
const MAX_SEARCH_PREVIEW_LENGTH = 200;
const MAX_DIFF_PREVIEW_LENGTH = 120;
const MAX_DIFF_DEPTH = 6;
const MAX_DIFF_VISITED = 5000;
const SLOW_RESOURCE_THRESHOLD_MS = 500;
const MAX_RESOURCE_URL_LENGTH = 512;
const MAX_RESOURCE_PATHNAME_LENGTH = 256;
const MAX_RESOURCE_PROTOCOL_LENGTH = 32;
const MAX_METADATA_TITLE_LENGTH = 256;
const MAX_METADATA_BUILD_ID_LENGTH = 128;
const MAX_METADATA_VERSION_LENGTH = 64;
const MAX_CLIENT_MODULES_COUNT = 200;
const MAX_CLIENT_MODULE_LENGTH = 256;
const MAX_SERVER_TIMING_COUNT = 10;
const MAX_HOTSPOT_KEY_LENGTH = 256;
const MAX_MATCH_PATH_LENGTH = 512;
const MAX_RESOURCE_ID_LENGTH = 64;
const MAX_RESOURCE_FIELD_LENGTH = 64;
const MAX_SEARCH_NODES = 25000;
const MAX_SEARCH_VALUE_LENGTH = 4096;
const MAX_SEARCH_DURATION_MS = 300;
const MAX_PRE_HELLO_MESSAGE_CHARS = 4096;
const MAX_POST_AUTH_REQUEST_CHARS = 65536;
const MAX_RPC_ID_LENGTH = 128;
const MAX_CONCURRENT_RPC_REQUESTS = 16;
const WS_OPEN_READY_STATE = 1;

const RESOURCE_TIMING_CATEGORIES = new Set(['all', 'next', 'fetch', 'slow', 'cached']);
const CHUNK_GRAPH_VIEWS = new Set(['focus', 'client', 'heavy', 'stream', 'all']);
const MAX_CHUNK_GRAPH_MERMAID_CHARS = 32768;
const PAGES_META_DIFF_KEYS = ['page', 'query', 'buildId', 'isFallback', 'gssp', 'gsp', 'locale'];
const NO_PREVIOUS_SNAPSHOT_REASON =
  'No previous snapshot recorded yet. Refresh the page in Next.js Explorer to capture a diff.';

const textEncoder = new TextEncoder();

const getUtf8ByteLength = (str) => textEncoder.encode(str).length;

const serializeByteLength = (value) => {
  const serialized = JSON.stringify(value);
  return serialized === undefined ? 0 : getUtf8ByteLength(serialized);
};

const TRUNCATED_MARKER_BYTES = serializeByteLength(TRUNCATED_MARKER);
const TRUNCATED_PROP_BYTES = serializeByteLength('...') + 1 + TRUNCATED_MARKER_BYTES;

const isJsonOmitted = (value) =>
  value === undefined || typeof value === 'function' || typeof value === 'symbol';

const isSearchablePrimitive = (value) =>
  value === null ||
  typeof value === 'string' ||
  typeof value === 'number' ||
  typeof value === 'bigint' ||
  typeof value === 'boolean';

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

export function extractSharedSourceTabs(tabs, extensionBaseUrl) {
  const sharedSourceTabs = new Map();
  if (!Array.isArray(tabs) || !extensionBaseUrl) {
    return sharedSourceTabs;
  }

  const referencedTabIds = new Set();

  for (let i = 0; i < tabs.length; i++) {
    const tab = tabs[i];
    if (!tab || tab.incognito) continue;
    const tabUrl = tab.url || tab.pendingUrl || '';
    if (
      tabUrl === extensionBaseUrl ||
      tabUrl.startsWith(`${extensionBaseUrl}?`) ||
      tabUrl.startsWith(`${extensionBaseUrl}#`)
    ) {
      try {
        const idParam = new URL(tabUrl).searchParams.get('id');
        if (idParam && /^\d+$/.test(idParam)) {
          const parsedId = Number(idParam);
          if (Number.isInteger(parsedId) && parsedId > 0) {
            referencedTabIds.add(parsedId);
          }
        }
      } catch {
        // Ignore malformed extension tab URLs
      }
    }
  }

  for (let i = 0; i < tabs.length; i++) {
    const tab = tabs[i];
    if (!tab || tab.incognito) continue;
    if (
      typeof tab.id === 'number' &&
      Number.isInteger(tab.id) &&
      tab.id > 0 &&
      referencedTabIds.has(tab.id)
    ) {
      sharedSourceTabs.set(tab.id, tab);
    }
  }

  return sharedSourceTabs;
}

export function parseDataPath(path) {
  if (typeof path !== 'string') return [];
  const trimmed = path.trim();
  if (!trimmed) return [];

  const segments = [];
  let i = 0;

  while (i < trimmed.length) {
    if (trimmed[i] === '.') {
      i++;
      continue;
    }

    if (trimmed[i] === '[') {
      i++;
      if (i < trimmed.length && (trimmed[i] === '"' || trimmed[i] === "'")) {
        const quote = trimmed[i];
        i++;
        let token = '';
        while (i < trimmed.length && trimmed[i] !== quote) {
          if (trimmed[i] === '\\' && i + 1 < trimmed.length) {
            i++;
          }
          token += trimmed[i];
          i++;
        }
        if (i < trimmed.length && trimmed[i] === quote) i++;
        if (i < trimmed.length && trimmed[i] === ']') i++;
        segments.push(token);
      } else {
        const closeIndex = trimmed.indexOf(']', i);
        if (closeIndex === -1) {
          segments.push(trimmed.slice(i));
          break;
        }
        segments.push(trimmed.slice(i, closeIndex).trim());
        i = closeIndex + 1;
      }
      continue;
    }

    let start = i;
    while (i < trimmed.length && trimmed[i] !== '.' && trimmed[i] !== '[') {
      i++;
    }
    const token = trimmed.slice(start, i);
    if (token.length > 0) {
      segments.push(token);
    }
  }

  return segments;
}

export function resolveDataPath(root, path) {
  const segments = parseDataPath(path);
  if (segments.length === 0) {
    return { found: true, value: root };
  }

  let current = root;
  for (let i = 0; i < segments.length; i++) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return { found: false, value: undefined };
    }

    const segment = segments[i];
    if (Array.isArray(current)) {
      if (!/^\d+$/.test(segment)) {
        return { found: false, value: undefined };
      }
      const index = Number(segment);
      if (!Number.isInteger(index) || index < 0 || index >= current.length) {
        return { found: false, value: undefined };
      }
      current = current[index];
      continue;
    }

    if (!Object.prototype.hasOwnProperty.call(current, segment)) {
      return { found: false, value: undefined };
    }
    current = current[segment];
  }

  return { found: true, value: current };
}

const truncateStringToFit = (str, maxSerializedBytes) => {
  const fullBytes = serializeByteLength(str);
  if (fullBytes <= maxSerializedBytes) {
    return { value: str, bytes: fullBytes, truncated: false };
  }

  const suffix = `...${TRUNCATED_MARKER}`;
  const minSuffixBytes = serializeByteLength(suffix);
  if (maxSerializedBytes < minSuffixBytes) {
    return {
      value: TRUNCATED_MARKER,
      bytes: TRUNCATED_MARKER_BYTES,
      truncated: true,
    };
  }

  let low = 0;
  let high = str.length;
  let best = '';
  let bestBytes = minSuffixBytes;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const candidate = `${str.slice(0, mid)}${suffix}`;
    const candidateBytes = serializeByteLength(candidate);
    if (candidateBytes <= maxSerializedBytes) {
      best = candidate;
      bestBytes = candidateBytes;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return {
    value: best || TRUNCATED_MARKER,
    bytes: best ? bestBytes : TRUNCATED_MARKER_BYTES,
    truncated: true,
  };
};

export function pruneDataForBudget(value, { maxDepth = 4, maxBytes = 16384 } = {}) {
  const depthLimit = Number.isInteger(maxDepth) ? Math.min(12, Math.max(1, maxDepth)) : 4;
  const byteLimit = Number.isInteger(maxBytes) ? Math.min(65536, Math.max(256, maxBytes)) : 16384;

  const pruneNode = (node, depth, remainingBytes, ancestors) => {
    if (node === null || node === undefined) {
      return { value: null, bytes: 4, truncated: false };
    }

    const type = typeof node;
    if (type === 'bigint') {
      return truncateStringToFit(node.toString(), remainingBytes);
    }

    if (type === 'boolean') {
      return { value: node, bytes: node ? 4 : 5, truncated: false };
    }

    if (type === 'number') {
      const normalized = Number.isFinite(node) ? node : null;
      return { value: normalized, bytes: serializeByteLength(normalized), truncated: false };
    }

    if (type === 'string') {
      return truncateStringToFit(node, remainingBytes);
    }

    if (type !== 'object') {
      return { value: null, bytes: 4, truncated: false };
    }

    if (ancestors.has(node)) {
      return { value: TRUNCATED_MARKER, bytes: TRUNCATED_MARKER_BYTES, truncated: true };
    }

    if (Array.isArray(node)) {
      if (node.length === 0) {
        return { value: [], bytes: 2, truncated: false };
      }

      if (depth >= depthLimit || remainingBytes < 2 + TRUNCATED_MARKER_BYTES) {
        return { value: TRUNCATED_MARKER, bytes: TRUNCATED_MARKER_BYTES, truncated: true };
      }

      ancestors.add(node);
      const out = [];
      let used = 2;
      let truncated = false;

      for (let i = 0; i < node.length; i++) {
        const isLast = i === node.length - 1;
        const commaBytes = out.length > 0 ? 1 : 0;
        const reserveForTail = isLast ? 0 : 1 + TRUNCATED_MARKER_BYTES;
        const available = remainingBytes - used - commaBytes - reserveForTail;

        if (available < 2) {
          truncated = true;
          if (used + commaBytes + TRUNCATED_MARKER_BYTES <= remainingBytes) {
            out.push(TRUNCATED_MARKER);
            used += commaBytes + TRUNCATED_MARKER_BYTES;
          }
          break;
        }

        const item = isJsonOmitted(node[i]) ? null : node[i];
        const child = pruneNode(item, depth + 1, available, ancestors);

        if (used + commaBytes + child.bytes + reserveForTail > remainingBytes) {
          truncated = true;
          if (used + commaBytes + TRUNCATED_MARKER_BYTES <= remainingBytes) {
            out.push(TRUNCATED_MARKER);
            used += commaBytes + TRUNCATED_MARKER_BYTES;
          }
          break;
        }

        out.push(child.value);
        used += commaBytes + child.bytes;
        if (child.truncated) truncated = true;
      }

      ancestors.delete(node);
      return { value: out, bytes: used, truncated };
    }

    const entries = Object.entries(node).filter(([, propVal]) => !isJsonOmitted(propVal));
    if (entries.length === 0) {
      return { value: {}, bytes: 2, truncated: false };
    }

    if (depth >= depthLimit || remainingBytes < 2 + TRUNCATED_MARKER_BYTES) {
      return { value: TRUNCATED_MARKER, bytes: TRUNCATED_MARKER_BYTES, truncated: true };
    }

    ancestors.add(node);
    const out = {};
    let used = 2;
    let written = 0;
    let truncated = false;

    for (let i = 0; i < entries.length; i++) {
      const [key, propVal] = entries[i];
      const isLast = i === entries.length - 1;
      const commaBytes = written > 0 ? 1 : 0;
      const keyOverhead = serializeByteLength(key) + 1;
      const reserveForTail = isLast ? 0 : 1 + TRUNCATED_PROP_BYTES;
      const available = remainingBytes - used - commaBytes - keyOverhead - reserveForTail;

      if (available < 2) {
        truncated = true;
        if (
          !Object.prototype.hasOwnProperty.call(out, '...') &&
          used + commaBytes + TRUNCATED_PROP_BYTES <= remainingBytes
        ) {
          out['...'] = TRUNCATED_MARKER;
          used += commaBytes + TRUNCATED_PROP_BYTES;
        }
        break;
      }

      const child = pruneNode(propVal, depth + 1, available, ancestors);

      if (used + commaBytes + keyOverhead + child.bytes + reserveForTail > remainingBytes) {
        truncated = true;
        if (
          !Object.prototype.hasOwnProperty.call(out, '...') &&
          used + commaBytes + TRUNCATED_PROP_BYTES <= remainingBytes
        ) {
          out['...'] = TRUNCATED_MARKER;
          used += commaBytes + TRUNCATED_PROP_BYTES;
        }
        break;
      }

      defineSafeProp(out, key, child.value);
      used += commaBytes + keyOverhead + child.bytes;
      written++;
      if (child.truncated) truncated = true;
    }

    ancestors.delete(node);
    return { value: out, bytes: used, truncated };
  };

  const result = pruneNode(value, 0, byteLimit, new Set());
  if (serializeByteLength(result.value) > byteLimit) {
    return { data: TRUNCATED_MARKER, truncated: true };
  }
  return { data: result.value, truncated: result.truncated };
}

// Look up a dot-joined path produced by searchJson, handling object keys that may themselves contain dots.
const lookupSearchMatchNode = (root, matchPath) => {
  const walk = (current, remaining) => {
    if (current === null || current === undefined || typeof current !== 'object') {
      return null;
    }

    if (Array.isArray(current)) {
      if (/^\d+$/.test(remaining)) {
        const idx = Number(remaining);
        if (idx >= 0 && idx < current.length) {
          return { key: remaining, value: current[idx] };
        }
      }
      const dotIdx = remaining.indexOf('.');
      if (dotIdx === -1) return null;
      const head = remaining.slice(0, dotIdx);
      if (!/^\d+$/.test(head)) return null;
      const idx = Number(head);
      if (idx < 0 || idx >= current.length) return null;
      return walk(current[idx], remaining.slice(dotIdx + 1));
    }

    if (Object.prototype.hasOwnProperty.call(current, remaining)) {
      return { key: remaining, value: current[remaining] };
    }

    let searchFrom = 0;
    while (true) {
      const dotIdx = remaining.indexOf('.', searchFrom);
      if (dotIdx === -1) break;
      const candidateKey = remaining.slice(0, dotIdx);
      if (Object.prototype.hasOwnProperty.call(current, candidateKey)) {
        const found = walk(current[candidateKey], remaining.slice(dotIdx + 1));
        if (found) return found;
      }
      searchFrom = dotIdx + 1;
    }

    return null;
  };

  return walk(root, matchPath);
};

const formatSearchPreview = (value) => {
  let raw;
  if (typeof value === 'string') {
    raw = value;
  } else if (isSearchablePrimitive(value)) {
    raw = String(value);
  } else {
    try {
      const bounded = pruneDataForBudget(value, { maxDepth: 2, maxBytes: 512 });
      raw = JSON.stringify(bounded.data);
    } catch {
      raw = Array.isArray(value) ? '[...]' : '{...}';
    }
  }

  if (typeof raw !== 'string') {
    return '';
  }

  if (raw.length <= MAX_SEARCH_PREVIEW_LENGTH) {
    return raw;
  }

  return `${raw.slice(0, MAX_SEARCH_PREVIEW_LENGTH - 3)}...`;
};

const truncateText = (value, maxLength) => {
  if (typeof value !== 'string') return '';
  if (value.length <= maxLength) return value;
  return `${value.slice(0, Math.max(0, maxLength - 3))}...`;
};

const toSafeNonNegativeNumber = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return num;
};

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const safeSerialize = (value, maxVisited = MAX_DIFF_VISITED) => {
  let visited = 0;

  const walk = (node, ancestors) => {
    if (visited >= maxVisited) return '[Limit]';
    if (node === null || node === undefined) return null;

    const type = typeof node;
    if (type === 'bigint') return node.toString();
    if (type === 'boolean' || type === 'string') return node;
    if (type === 'number') return Number.isFinite(node) ? node : null;
    if (type !== 'object') return null;

    if (ancestors.has(node)) return '[Circular]';

    visited++;
    ancestors.add(node);

    let out;
    if (Array.isArray(node)) {
      out = [];
      for (let i = 0; i < node.length; i++) {
        if (visited >= maxVisited) {
          out.push('[Limit]');
          break;
        }
        const item = node[i];
        out.push(isJsonOmitted(item) ? null : walk(item, ancestors));
      }
    } else {
      out = {};
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i++) {
        if (visited >= maxVisited) {
          defineSafeProp(out, '...', '[Limit]');
          break;
        }
        const key = keys[i];
        const propVal = node[key];
        if (isJsonOmitted(propVal)) continue;
        defineSafeProp(out, key, walk(propVal, ancestors));
      }
    }

    ancestors.delete(node);
    return out;
  };

  try {
    const serialized = JSON.stringify(walk(value, new Set()));
    return serialized === undefined ? 'null' : serialized;
  } catch {
    return 'null';
  }
};

const estimateSerializedBytes = (value) => getUtf8ByteLength(safeSerialize(value));

const formatDiffPreview = (value) => {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return truncateText(value, MAX_DIFF_PREVIEW_LENGTH);
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return truncateText(String(value), MAX_DIFF_PREVIEW_LENGTH);
  }
  if (Array.isArray(value)) {
    return `Array(${value.length})`;
  }
  if (typeof value === 'object') {
    return `{ ${Object.keys(value).length} keys }`;
  }
  return truncateText(String(value), MAX_DIFF_PREVIEW_LENGTH);
};

const indexFlightChunks = (chunks) => {
  const map = new Map();
  if (!Array.isArray(chunks)) return map;

  const keyOccurrences = new Map();
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const baseKey =
      chunk && typeof chunk.key === 'string' && chunk.key.length > 0 ? chunk.key : String(i);
    const seen = keyOccurrences.get(baseKey) || 0;
    keyOccurrences.set(baseKey, seen + 1);
    const uniqueKey = seen === 0 ? baseKey : `${baseKey}#${seen}`;
    map.set(uniqueKey, { chunk, index: i, key: baseKey });
  }

  return map;
};

const diffObjectValues = (
  beforeVal,
  afterVal,
  prefix,
  items,
  state,
  depth,
  ancestorsBefore,
  ancestorsAfter
) => {
  if (state.visited >= MAX_DIFF_VISITED) return;
  state.visited++;

  if (Object.is(beforeVal, afterVal)) return;

  if (
    depth < MAX_DIFF_DEPTH &&
    isPlainObject(beforeVal) &&
    isPlainObject(afterVal) &&
    !ancestorsBefore.has(beforeVal) &&
    !ancestorsAfter.has(afterVal)
  ) {
    ancestorsBefore.add(beforeVal);
    ancestorsAfter.add(afterVal);

    const beforeKeys = Object.keys(beforeVal);
    const afterKeys = Object.keys(afterVal);
    const allKeys = new Set([...beforeKeys, ...afterKeys]);

    for (const key of allKeys) {
      if (state.visited >= MAX_DIFF_VISITED) break;

      const hasBefore = Object.prototype.hasOwnProperty.call(beforeVal, key);
      const hasAfter = Object.prototype.hasOwnProperty.call(afterVal, key);
      const path = prefix ? `${prefix}.${key}` : key;

      if (!hasBefore && hasAfter) {
        const afterBytes = estimateSerializedBytes(afterVal[key]);
        items.push({
          kind: 'added',
          path: truncateText(path, MAX_MATCH_PATH_LENGTH),
          key: truncateText(key, MAX_HOTSPOT_KEY_LENGTH),
          bytesDelta: afterBytes,
          beforePreview: null,
          afterPreview: formatDiffPreview(afterVal[key]),
        });
      } else if (hasBefore && !hasAfter) {
        const beforeBytes = estimateSerializedBytes(beforeVal[key]);
        items.push({
          kind: 'removed',
          path: truncateText(path, MAX_MATCH_PATH_LENGTH),
          key: truncateText(key, MAX_HOTSPOT_KEY_LENGTH),
          bytesDelta: -beforeBytes,
          beforePreview: formatDiffPreview(beforeVal[key]),
          afterPreview: null,
        });
      } else {
        diffObjectValues(
          beforeVal[key],
          afterVal[key],
          path,
          items,
          state,
          depth + 1,
          ancestorsBefore,
          ancestorsAfter
        );
      }
    }

    ancestorsBefore.delete(beforeVal);
    ancestorsAfter.delete(afterVal);
    return;
  }

  const beforeSerialized = safeSerialize(beforeVal);
  const afterSerialized = safeSerialize(afterVal);
  if (beforeSerialized === afterSerialized) return;

  const beforeBytes = getUtf8ByteLength(beforeSerialized);
  const afterBytes = getUtf8ByteLength(afterSerialized);
  const key = prefix.includes('.') ? prefix.slice(prefix.lastIndexOf('.') + 1) : prefix;

  items.push({
    kind: 'changed',
    path: truncateText(prefix || 'root', MAX_MATCH_PATH_LENGTH),
    key: truncateText(key || 'root', MAX_HOTSPOT_KEY_LENGTH),
    bytesDelta: afterBytes - beforeBytes,
    beforePreview: formatDiffPreview(beforeVal),
    afterPreview: formatDiffPreview(afterVal),
  });
};

export function computeSnapshotDiff({ beforeContext, afterContext, limit = 50, offset = 0 } = {}) {
  const normalizedLimit =
    typeof limit === 'number' && Number.isInteger(limit) ? Math.min(100, Math.max(1, limit)) : 50;
  const normalizedOffset =
    typeof offset === 'number' && Number.isInteger(offset) && offset >= 0 ? offset : 0;

  const beforeSizeBytes = estimateSerializedBytes(beforeContext?.pageData ?? null);
  const afterSizeBytes = estimateSerializedBytes(afterContext?.pageData ?? null);
  const sizeDeltaBytes = afterSizeBytes - beforeSizeBytes;

  const allItems = [];

  if (beforeContext?.router !== afterContext?.router) {
    allItems.push({
      kind: 'changed',
      path: 'router',
      key: 'router',
      bytesDelta: sizeDeltaBytes,
      beforePreview: formatDiffPreview(beforeContext?.router ?? null),
      afterPreview: formatDiffPreview(afterContext?.router ?? null),
    });
  } else if (afterContext?.isAppRouter) {
    const beforeChunks = indexFlightChunks(beforeContext?.pageData);
    const afterChunks = indexFlightChunks(afterContext?.pageData);
    const allKeys = new Set([...beforeChunks.keys(), ...afterChunks.keys()]);

    for (const chunkId of allKeys) {
      const beforeEntry = beforeChunks.get(chunkId);
      const afterEntry = afterChunks.get(chunkId);

      if (!beforeEntry && afterEntry) {
        const afterBytes = estimateSerializedBytes(afterEntry.chunk);
        allItems.push({
          kind: 'added',
          path: truncateText(chunkId, MAX_MATCH_PATH_LENGTH),
          key: truncateText(afterEntry.key, MAX_HOTSPOT_KEY_LENGTH),
          chunkType:
            typeof afterEntry.chunk?.type === 'string'
              ? truncateText(afterEntry.chunk.type, MAX_RESOURCE_FIELD_LENGTH)
              : null,
          bytesDelta: afterBytes,
          beforePreview: null,
          afterPreview: formatDiffPreview(afterEntry.chunk?.content),
        });
      } else if (beforeEntry && !afterEntry) {
        const beforeBytes = estimateSerializedBytes(beforeEntry.chunk);
        allItems.push({
          kind: 'removed',
          path: truncateText(chunkId, MAX_MATCH_PATH_LENGTH),
          key: truncateText(beforeEntry.key, MAX_HOTSPOT_KEY_LENGTH),
          chunkType:
            typeof beforeEntry.chunk?.type === 'string'
              ? truncateText(beforeEntry.chunk.type, MAX_RESOURCE_FIELD_LENGTH)
              : null,
          bytesDelta: -beforeBytes,
          beforePreview: formatDiffPreview(beforeEntry.chunk?.content),
          afterPreview: null,
        });
      } else if (beforeEntry && afterEntry) {
        const beforeSerialized = safeSerialize(beforeEntry.chunk);
        const afterSerialized = safeSerialize(afterEntry.chunk);
        if (beforeSerialized !== afterSerialized) {
          const beforeBytes = getUtf8ByteLength(beforeSerialized);
          const afterBytes = getUtf8ByteLength(afterSerialized);
          allItems.push({
            kind: 'changed',
            path: truncateText(chunkId, MAX_MATCH_PATH_LENGTH),
            key: truncateText(afterEntry.key, MAX_HOTSPOT_KEY_LENGTH),
            chunkType:
              typeof afterEntry.chunk?.type === 'string'
                ? truncateText(afterEntry.chunk.type, MAX_RESOURCE_FIELD_LENGTH)
                : null,
            bytesDelta: afterBytes - beforeBytes,
            beforePreview: formatDiffPreview(beforeEntry.chunk?.content),
            afterPreview: formatDiffPreview(afterEntry.chunk?.content),
          });
        }
      }
    }
  } else {
    const state = { visited: 0 };

    if (isPlainObject(beforeContext?.pagesMeta) && isPlainObject(afterContext?.pagesMeta)) {
      for (const metaKey of PAGES_META_DIFF_KEYS) {
        const hasBefore = Object.prototype.hasOwnProperty.call(beforeContext.pagesMeta, metaKey);
        const hasAfter = Object.prototype.hasOwnProperty.call(afterContext.pagesMeta, metaKey);
        if (!hasBefore && !hasAfter) continue;

        if (!hasBefore && hasAfter) {
          const afterVal =
            metaKey === 'query'
              ? redactSensitiveQueryObject(afterContext.pagesMeta[metaKey])
              : afterContext.pagesMeta[metaKey];
          const afterBytes = estimateSerializedBytes(afterVal);
          allItems.push({
            kind: 'added',
            path: metaKey,
            key: metaKey,
            bytesDelta: afterBytes,
            beforePreview: null,
            afterPreview: formatDiffPreview(afterVal),
          });
        } else if (hasBefore && !hasAfter) {
          const beforeVal =
            metaKey === 'query'
              ? redactSensitiveQueryObject(beforeContext.pagesMeta[metaKey])
              : beforeContext.pagesMeta[metaKey];
          const beforeBytes = estimateSerializedBytes(beforeVal);
          allItems.push({
            kind: 'removed',
            path: metaKey,
            key: metaKey,
            bytesDelta: -beforeBytes,
            beforePreview: formatDiffPreview(beforeVal),
            afterPreview: null,
          });
        } else {
          const beforeVal =
            metaKey === 'query'
              ? redactSensitiveQueryObject(beforeContext.pagesMeta[metaKey])
              : beforeContext.pagesMeta[metaKey];
          const afterVal =
            metaKey === 'query'
              ? redactSensitiveQueryObject(afterContext.pagesMeta[metaKey])
              : afterContext.pagesMeta[metaKey];
          diffObjectValues(beforeVal, afterVal, metaKey, allItems, state, 0, new Set(), new Set());
        }
      }
    }

    const beforeProps = isPlainObject(beforeContext?.pageData?.pageProps)
      ? beforeContext.pageData.pageProps
      : beforeContext?.pageData;
    const afterProps = isPlainObject(afterContext?.pageData?.pageProps)
      ? afterContext.pageData.pageProps
      : afterContext?.pageData;
    const rootPrefix =
      isPlainObject(beforeContext?.pageData?.pageProps) ||
      isPlainObject(afterContext?.pageData?.pageProps)
        ? 'pageProps'
        : '';

    diffObjectValues(beforeProps, afterProps, rootPrefix, allItems, state, 0, new Set(), new Set());
  }

  const counts = { added: 0, removed: 0, changed: 0 };
  for (let i = 0; i < allItems.length; i++) {
    const kind = allItems[i].kind;
    if (kind === 'added') counts.added++;
    else if (kind === 'removed') counts.removed++;
    else counts.changed++;
  }

  allItems.sort(
    (a, b) => Math.abs(b.bytesDelta) - Math.abs(a.bytesDelta) || a.path.localeCompare(b.path)
  );

  const totalChanges = allItems.length;
  const items = allItems.slice(normalizedOffset, normalizedOffset + normalizedLimit);
  const nextOffset = normalizedOffset + items.length;
  const hasMore = nextOffset < totalChanges;
  const truncated = hasMore;
  const hasChanges = totalChanges > 0 || sizeDeltaBytes !== 0;

  return {
    hasChanges,
    beforeSizeBytes,
    afterSizeBytes,
    sizeDeltaBytes,
    counts,
    totalChanges,
    offset: normalizedOffset,
    hasMore,
    nextOffset: hasMore ? nextOffset : null,
    truncated,
    items,
  };
}

const matchesResourceCategory = (entry, category) => {
  if (!entry || typeof entry !== 'object') return false;
  switch (category) {
    case 'next':
      return typeof entry.category === 'string' && entry.category.startsWith('next-');
    case 'fetch':
      return (
        entry.category === 'fetch' ||
        entry.initiatorType === 'fetch' ||
        entry.initiatorType === 'xmlhttprequest'
      );
    case 'slow':
      return (
        Boolean(entry.isSlow) ||
        toSafeNonNegativeNumber(entry.duration) >= SLOW_RESOURCE_THRESHOLD_MS
      );
    case 'cached':
      return entry.cacheStatus === 'cached';
    case 'all':
    default:
      return true;
  }
};

const sanitizeResourceEntry = (entry, index) => {
  const duration = toSafeNonNegativeNumber(entry?.duration);
  const cacheStatus =
    entry?.cacheStatus === 'cached' ||
    entry?.cacheStatus === 'network' ||
    entry?.cacheStatus === 'opaque'
      ? entry.cacheStatus
      : 'opaque';

  const cdnCache =
    entry?.cdnCache && typeof entry.cdnCache === 'object'
      ? {
          provider: truncateText(
            String(entry.cdnCache.provider || 'CDN'),
            MAX_RESOURCE_FIELD_LENGTH
          ),
          status: truncateText(String(entry.cdnCache.status || ''), MAX_RESOURCE_FIELD_LENGTH),
          isHit: Boolean(entry.cdnCache.isHit),
        }
      : null;

  return {
    id: truncateText(
      typeof entry?.id === 'string' && entry.id.length > 0 ? entry.id : String(index),
      MAX_RESOURCE_ID_LENGTH
    ),
    url: truncateText(
      redactSensitiveUrl(typeof entry?.url === 'string' ? entry.url : ''),
      MAX_RESOURCE_URL_LENGTH
    ),
    pathname: truncateText(
      typeof entry?.pathname === 'string' ? entry.pathname : '',
      MAX_RESOURCE_PATHNAME_LENGTH
    ),
    category: truncateText(
      typeof entry?.category === 'string' ? entry.category : 'other',
      MAX_RESOURCE_FIELD_LENGTH
    ),
    initiatorType: truncateText(
      typeof entry?.initiatorType === 'string' ? entry.initiatorType : 'other',
      MAX_RESOURCE_FIELD_LENGTH
    ),
    startTime: toSafeNonNegativeNumber(entry?.startTime),
    duration,
    ttfb: toSafeNonNegativeNumber(entry?.ttfb),
    transferSize: toSafeNonNegativeNumber(entry?.transferSize),
    decodedBodySize: toSafeNonNegativeNumber(entry?.decodedBodySize),
    cacheStatus,
    ...(cdnCache ? { cdnCache } : {}),
    protocol: truncateText(
      typeof entry?.protocol === 'string' ? entry.protocol : '',
      MAX_RESOURCE_PROTOCOL_LENGTH
    ),
    isSlow: Boolean(entry?.isSlow || duration >= SLOW_RESOURCE_THRESHOLD_MS),
  };
};

const extractSnapshotRecord = (snapshot) => {
  if (!snapshot || typeof snapshot !== 'object') return null;
  if (snapshot.data?.next?.data) {
    return {
      data: snapshot.data,
      recordedAt: typeof snapshot.recordedAt === 'number' ? snapshot.recordedAt : null,
    };
  }
  if (snapshot.next?.data) {
    return {
      data: snapshot,
      recordedAt: null,
    };
  }
  return null;
};

const extractPageContext = (model) => {
  const next = model?.data?.next;
  if (!next || !next.data) {
    return null;
  }

  const router = next.router || (next.isAppRouter ? ROUTER.App : ROUTER.Pages);
  const isAppRouter = router === ROUTER.App;
  const rawData = next.data;
  const rawPagesMeta =
    !isAppRouter && rawData && typeof rawData === 'object' && !Array.isArray(rawData)
      ? rawData
      : null;
  // Redact __NEXT_DATA__.query upfront so fallback pageData (when props is absent) and diffs never expose query secrets.
  const pagesMeta =
    rawPagesMeta && isPlainObject(rawPagesMeta.query)
      ? { ...rawPagesMeta, query: redactSensitiveQueryObject(rawPagesMeta.query) }
      : rawPagesMeta;
  const pageData = isAppRouter ? rawData : pagesMeta?.props || pagesMeta || rawData;

  return {
    next,
    router,
    isAppRouter,
    rawData,
    pagesMeta,
    pageData,
  };
};

const bindSocketHandler = (ws, eventName, handler) => {
  if (typeof ws.addEventListener === 'function') {
    ws.addEventListener(eventName, handler);
    return;
  }
  ws[`on${eventName}`] = handler;
};

export function createMcpBridgeClient({
  WebSocketImpl = typeof WebSocket !== 'undefined' ? WebSocket : null,
  getManifest = () => ({ version: '' }),
  detectBrowser = () => 'chrome',
  queryTabs = async () => [],
  getExtensionBaseUrl = () => '',
  inspectTab = async () => ({ tabId: null, model: null, icon: null }),
  getAuthorizedOrigin = null,
  getPreviousSnapshot: readPreviousSnapshot = getPreviousSnapshot,
  onStatusChange = () => {},
  initialReconnectDelayMs = INITIAL_RECONNECT_DELAY_MS,
  maxReconnectDelayMs = MAX_RECONNECT_DELAY_MS,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
} = {}) {
  let enabled = false;
  let status = MCP_STATUS.DISCONNECTED;
  let port = DEFAULT_MCP_PORT;
  let error = null;
  let socket = null;
  let handshaked = false;
  let reconnectTimer = null;
  let reconnectAttempt = 0;
  let connectionSeq = 0;

  const getStatus = () => ({
    status,
    enabled,
    port,
    error,
  });

  const emitStatus = () => {
    try {
      onStatusChange(getStatus());
    } catch {
      // Ignore observer errors
    }
  };

  const clearReconnectTimer = () => {
    if (reconnectTimer !== null) {
      clearTimeoutFn(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const closeSocket = (code = 1000, reason = 'Client closed') => {
    const active = socket;
    socket = null;
    handshaked = false;
    connectionSeq++;
    if (active) {
      try {
        active.close(code, reason);
      } catch {
        // Ignore close errors on already-closed sockets
      }
    }
  };

  const getSharedSourceTabMap = async () => {
    const tabs = await queryTabs({});
    const baseUrl = typeof getExtensionBaseUrl === 'function' ? getExtensionBaseUrl() : '';
    return extractSharedSourceTabs(tabs, baseUrl);
  };

  const deriveSafeOrigin = (rawUrl) => {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
    try {
      const parsed = new URL(rawUrl.trim());
      return parsed.origin && parsed.origin !== 'null' ? parsed.origin : null;
    } catch {
      return null;
    }
  };

  const checkOriginAuthorized = async (tabId, sourceTab) => {
    if (typeof getAuthorizedOrigin !== 'function') {
      return { ok: true };
    }
    const currentOrigin = deriveSafeOrigin(sourceTab?.url || sourceTab?.pendingUrl || '');
    let authorizedOrigin = null;
    try {
      authorizedOrigin = await getAuthorizedOrigin(tabId);
    } catch {
      return { ok: false, authorizedOrigin: null, currentOrigin };
    }
    if (!authorizedOrigin) {
      return { ok: false, authorizedOrigin: null, currentOrigin };
    }
    if (!currentOrigin || currentOrigin !== authorizedOrigin) {
      return { ok: false, authorizedOrigin, currentOrigin };
    }
    return { ok: true };
  };

  const getSharedTabsSummary = async () => {
    const sharedMap = await getSharedSourceTabMap();
    const sharedTabs = [];

    for (const [tabId, sourceTab] of sharedMap.entries()) {
      const originCheck = await checkOriginAuthorized(tabId, sourceTab);
      if (!originCheck.ok) continue;

      const rawUrl =
        typeof sourceTab?.url === 'string' ? sourceTab.url : sourceTab?.pendingUrl || '';
      sharedTabs.push({
        tabId,
        title: truncateText(
          typeof sourceTab?.title === 'string' ? sourceTab.title : '',
          MAX_METADATA_TITLE_LENGTH
        ),
        url: truncateText(redactSensitiveUrl(rawUrl), MAX_RESOURCE_URL_LENGTH),
      });
    }

    return sharedTabs;
  };

  const assertSharedSourceTab = async (tabId) => {
    if (typeof tabId !== 'number' || !Number.isInteger(tabId) || tabId < 0) {
      throw createRpcError('INVALID_PARAMS', 'tabId must be a non-negative integer.');
    }

    const sharedMap = await getSharedSourceTabMap();
    const sourceTab = sharedMap.get(tabId);
    if (!sourceTab || sourceTab.incognito) {
      throw createRpcError(
        'TAB_NOT_SHARED',
        `Tab ${tabId} is not shared by an open Next.js Explorer tab or is an incognito tab.`
      );
    }

    const originCheck = await checkOriginAuthorized(tabId, sourceTab);
    if (!originCheck.ok) {
      // Never disclose originCheck.currentOrigin to the MCP client: the user has not authorized the new origin.
      const reason = originCheck.authorizedOrigin
        ? `Tab ${tabId} navigated away from authorized origin ${originCheck.authorizedOrigin}. Refresh Next.js Explorer to authorize the new origin.`
        : `Tab ${tabId} has no active session origin authorization. Refresh Next.js Explorer to re-authorize this tab.`;
      throw createRpcError('TAB_ORIGIN_CHANGED', reason);
    }

    return sourceTab;
  };

  const resolveSharedTabId = async (tabId) => {
    if (tabId !== undefined) {
      await assertSharedSourceTab(tabId);
      return tabId;
    }

    const sharedMap = await getSharedSourceTabMap();
    if (sharedMap.size === 0) {
      throw createRpcError(
        'TAB_NOT_SHARED',
        'No shared Next.js tabs are currently open. Open a Next.js page in Next.js Explorer first.'
      );
    }

    let firstAuthorizedTabId = null;
    let firstOriginBlockedTabId = null;

    for (const [candidateId, sourceTab] of sharedMap.entries()) {
      if (!sourceTab || sourceTab.incognito) continue;
      const originCheck = await checkOriginAuthorized(candidateId, sourceTab);
      if (!originCheck.ok) {
        if (firstOriginBlockedTabId === null) {
          firstOriginBlockedTabId = candidateId;
        }
        continue;
      }
      if (sourceTab.active) {
        return candidateId;
      }
      if (firstAuthorizedTabId === null) {
        firstAuthorizedTabId = candidateId;
      }
    }

    if (firstAuthorizedTabId !== null) {
      return firstAuthorizedTabId;
    }

    if (firstOriginBlockedTabId !== null) {
      await assertSharedSourceTab(firstOriginBlockedTabId);
    }

    throw createRpcError(
      'TAB_NOT_SHARED',
      'No shared Next.js tabs are currently open. Open a Next.js page in Next.js Explorer first.'
    );
  };

  const inspectSharedTab = async (tabId) => {
    const sourceTab = await assertSharedSourceTab(tabId);
    const inspected = await inspectTab(tabId);
    const context = extractPageContext(inspected?.model);
    if (!context) {
      throw createRpcError('NO_NEXT_DATA', `Tab ${tabId} does not contain Next.js page data.`);
    }

    return {
      sourceTab,
      model: inspected.model,
      ...context,
    };
  };

  const handleListNextjsTabs = async () => {
    const sharedMap = await getSharedSourceTabMap();
    const results = [];

    for (const [tabId, sourceTab] of sharedMap.entries()) {
      const originCheck = await checkOriginAuthorized(tabId, sourceTab);
      if (!originCheck.ok) continue;

      let inspected;
      try {
        inspected = await inspectTab(tabId);
      } catch {
        continue;
      }

      const context = extractPageContext(inspected?.model);
      if (!context) continue;

      const payloadSizeBytes = getObjSize(context.pageData) || 0;
      results.push({
        tabId,
        title: truncateText(
          inspected.model?.data?.page?.title || sourceTab.title || '',
          MAX_METADATA_TITLE_LENGTH
        ),
        url: truncateText(
          redactSensitiveUrl(inspected.model?.data?.page?.url || sourceTab.url || ''),
          MAX_RESOURCE_URL_LENGTH
        ),
        router: context.router,
        nextVersion:
          typeof context.next.v === 'string'
            ? truncateText(context.next.v, MAX_METADATA_VERSION_LENGTH)
            : null,
        reactVersion:
          typeof inspected.model?.data?.react?.v === 'string'
            ? truncateText(inspected.model.data.react.v, MAX_METADATA_VERSION_LENGTH)
            : null,
        payloadSizeBytes,
      });
    }

    return results;
  };

  const handleGetPageSummary = async (params = {}) => {
    const { tabId } = params;
    const { sourceTab, model, next, router, isAppRouter, pagesMeta, pageData } =
      await inspectSharedTab(tabId);

    const flightSummary =
      isAppRouter && Array.isArray(pageData) ? summarizeFlightData(pageData) : null;
    const totalSizeBytes = isAppRouter
      ? (flightSummary?.totalSize ?? (getObjSize(pageData) || 0))
      : getObjSize(pageData) || 0;
    const insights = next.insights || null;
    const buildId =
      typeof (pagesMeta?.buildId || insights?.buildId) === 'string'
        ? truncateText(pagesMeta?.buildId || insights?.buildId, MAX_METADATA_BUILD_ID_LENGTH)
        : null;
    const env = insights?.env || (buildId === 'development' ? 'development' : null);
    const renderingStrategy = !isAppRouter ? deriveRenderingStrategy(pagesMeta) : null;
    const features = insights?.features || { images: 0, fonts: 0, scripts: 0 };
    const serverTiming = Array.isArray(insights?.serverTiming)
      ? insights.serverTiming.slice(0, MAX_SERVER_TIMING_COUNT).map((entry) => ({
          name: truncateText(typeof entry?.name === 'string' ? entry.name : '', 64),
          duration: toSafeNonNegativeNumber(entry?.duration),
          description: truncateText(
            typeof entry?.description === 'string' ? entry.description : '',
            128
          ),
        }))
      : [];
    const clientModules = flightSummary
      ? flightSummary.clientModules
          .slice(0, MAX_CLIENT_MODULES_COUNT)
          .map((mod) => truncateText(String(mod), MAX_CLIENT_MODULE_LENGTH))
      : [];
    const rscBoundaryData = isAppRouter ? extractRscBoundaries(pageData) : null;
    const serverActions = extractServerActions(
      isAppRouter ? pageData : null,
      insights?.domServerActions
    )
      .slice(0, 50)
      .map((action) => ({
        id: truncateText(action.id, 128),
        source: action.source,
        name: action.name ? truncateText(action.name, 128) : null,
        boundArgsCount: action.boundArgsCount,
        boundBytes: action.boundBytes,
        formFields: action.formFields,
      }));

    return {
      tabId,
      url: truncateText(
        redactSensitiveUrl(model.data?.page?.url || sourceTab.url || ''),
        MAX_RESOURCE_URL_LENGTH
      ),
      title: truncateText(
        model.data?.page?.title || sourceTab.title || '',
        MAX_METADATA_TITLE_LENGTH
      ),
      router,
      nextVersion:
        typeof next.v === 'string' ? truncateText(next.v, MAX_METADATA_VERSION_LENGTH) : null,
      reactVersion:
        typeof model.data?.react?.v === 'string'
          ? truncateText(model.data.react.v, MAX_METADATA_VERSION_LENGTH)
          : null,
      totalSizeBytes,
      keysCount: getObjKeysCount(pageData) || 0,
      buildId,
      env,
      ...(insights?.bundler ? { bundler: insights.bundler } : {}),
      ...(insights?.ppr ? { ppr: true } : {}),
      renderingStrategy,
      features,
      serverTiming,
      chunkSummary: flightSummary
        ? {
            totalChunks: flightSummary.totalChunks,
            countsByType: flightSummary.countsByType,
          }
        : null,
      clientModules,
      ...(rscBoundaryData && rscBoundaryData.boundaries.length > 0
        ? {
            rscBoundaries: {
              totalClientPropsBytes: rscBoundaryData.totalClientPropsBytes,
              clientInstanceCount: rscBoundaryData.clientInstanceCount,
              suspenseCount: rscBoundaryData.suspenseCount,
              topBoundaries: rscBoundaryData.boundaries.slice(0, 20).map((b) => ({
                moduleLabel: truncateText(b.moduleLabel, MAX_CLIENT_MODULE_LENGTH),
                count: b.count,
                totalPropsBytes: b.totalPropsBytes,
                propKeys: Array.isArray(b.propKeys)
                  ? b.propKeys.slice(0, 20).map((key) => truncateText(String(key), 64))
                  : [],
              })),
            },
          }
        : {}),
      ...(serverActions.length > 0 ? { serverActions } : {}),
      audit: auditPayload({
        router,
        pageData,
        totalSize: totalSizeBytes,
        flightSummary,
      }),
    };
  };

  const handleGetPayloadHotspots = async (params = {}) => {
    const { tabId, limit = 10 } = params;
    const normalizedLimit =
      typeof limit === 'number' && Number.isInteger(limit) ? Math.min(50, Math.max(1, limit)) : 10;

    const { router, isAppRouter, pageData } = await inspectSharedTab(tabId);
    const totalSizeBytes = getObjSize(pageData) || 0;
    const rawHotspots = isAppRouter
      ? getLargestFlightChunks(pageData, normalizedLimit)
      : getLargestProps(pageData, normalizedLimit);
    const hotspots = rawHotspots.map((item) => ({
      ...item,
      ...(typeof item.key === 'string'
        ? { key: truncateText(item.key, MAX_HOTSPOT_KEY_LENGTH) }
        : {}),
      ...(typeof item.path === 'string'
        ? { path: truncateText(item.path, MAX_HOTSPOT_KEY_LENGTH) }
        : {}),
    }));

    return {
      tabId,
      router,
      totalSizeBytes,
      hotspots,
    };
  };

  const handleQueryPageData = async (params = {}) => {
    const { tabId, path = '', viewMode = 'resolved', maxDepth = 4, maxBytes = 16384 } = params;

    const normalizedPath = typeof path === 'string' ? path.trim() : '';
    const normalizedViewMode = viewMode === 'raw' ? 'raw' : 'resolved';
    const normalizedMaxDepth =
      typeof maxDepth === 'number' && Number.isInteger(maxDepth)
        ? Math.min(12, Math.max(1, maxDepth))
        : 4;
    const normalizedMaxBytes =
      typeof maxBytes === 'number' && Number.isInteger(maxBytes)
        ? Math.min(65536, Math.max(256, maxBytes))
        : 16384;

    const { isAppRouter, pageData } = await inspectSharedTab(tabId);
    const rootData =
      isAppRouter && normalizedViewMode === 'resolved' && Array.isArray(pageData)
        ? resolveFlightData(pageData)
        : pageData;

    const resolved = resolveDataPath(rootData, normalizedPath);
    if (!resolved.found) {
      return {
        tabId,
        path: normalizedPath,
        viewMode: normalizedViewMode,
        found: false,
        truncated: false,
        data: null,
      };
    }

    const { data, truncated } = pruneDataForBudget(resolved.value, {
      maxDepth: normalizedMaxDepth,
      maxBytes: normalizedMaxBytes,
    });

    return {
      tabId,
      path: normalizedPath,
      viewMode: normalizedViewMode,
      found: true,
      truncated,
      data,
    };
  };

  const handleSearchPageData = async (params = {}) => {
    const {
      tabId,
      query,
      scope = 'both',
      useRegex = false,
      viewMode = 'resolved',
      limit = 25,
      offset = 0,
    } = params;

    if (typeof query !== 'string' || query.length === 0) {
      throw createRpcError('INVALID_PARAMS', 'query must be a non-empty string.');
    }

    if (query.length > MAX_SEARCH_QUERY_LENGTH) {
      throw createRpcError(
        'INVALID_PARAMS',
        `query must not exceed ${MAX_SEARCH_QUERY_LENGTH} characters.`
      );
    }

    const normalizedScope =
      scope === 'keys' || scope === 'values' || scope === 'both' ? scope : 'both';
    const normalizedUseRegex = Boolean(useRegex);
    const normalizedViewMode = viewMode === 'raw' ? 'raw' : 'resolved';
    const normalizedLimit =
      typeof limit === 'number' && Number.isInteger(limit) ? Math.min(100, Math.max(1, limit)) : 25;
    const normalizedOffset =
      typeof offset === 'number' && Number.isInteger(offset) && offset >= 0 ? offset : 0;

    if (normalizedUseRegex && isPotentiallyUnsafeRegex(query)) {
      throw createRpcError(
        'UNSAFE_REGEX',
        'Regular expression rejected due to potential catastrophic backtracking (nested quantifiers).'
      );
    }

    const { isAppRouter, pageData } = await inspectSharedTab(tabId);
    const targetData =
      isAppRouter && normalizedViewMode === 'resolved' && Array.isArray(pageData)
        ? resolveFlightData(pageData)
        : pageData;

    const searchResult = searchJson(targetData, query, normalizedScope, {
      useRegex: normalizedUseRegex,
      maxNodes: MAX_SEARCH_NODES,
      maxValueLength: MAX_SEARCH_VALUE_LENGTH,
      maxDurationMs: MAX_SEARCH_DURATION_MS,
    });

    if (searchResult.error) {
      const code =
        searchResult.error === 'Search exceeded time budget.' ? 'SEARCH_TIMEOUT' : 'INVALID_REGEX';
      throw createRpcError(code, searchResult.error);
    }

    let matchFn;
    if (normalizedUseRegex) {
      const { regex } = compileSearchRegex(query, { global: false });
      matchFn = (candidate) => Boolean(regex && regex.test(candidate));
    } else {
      const queryLower = query.toLowerCase();
      matchFn = (candidate) => candidate.toLowerCase().includes(queryLower);
    }

    const checkKeys = normalizedScope === 'keys' || normalizedScope === 'both';
    const checkValues = normalizedScope === 'values' || normalizedScope === 'both';

    const allMatchPaths = Array.from(searchResult.matchingPaths);
    const pagePaths = allMatchPaths.slice(normalizedOffset, normalizedOffset + normalizedLimit);
    const matches = [];
    for (let i = 0; i < pagePaths.length; i++) {
      const matchPath = pagePaths[i];
      const lookedUp = lookupSearchMatchNode(targetData, matchPath);
      const fallbackKey = matchPath.includes('.')
        ? matchPath.slice(matchPath.lastIndexOf('.') + 1)
        : matchPath;
      const key = lookedUp ? String(lookedUp.key) : fallbackKey;
      const value = lookedUp ? lookedUp.value : undefined;

      const keyMatched = checkKeys && matchFn(key.slice(0, MAX_SEARCH_VALUE_LENGTH));
      const valueMatched =
        checkValues &&
        isSearchablePrimitive(value) &&
        matchFn(String(value).slice(0, MAX_SEARCH_VALUE_LENGTH));

      let matchType = 'key';
      if (keyMatched && valueMatched) {
        matchType = 'both';
      } else if (valueMatched) {
        matchType = 'value';
      }

      matches.push({
        path: truncateText(matchPath, MAX_MATCH_PATH_LENGTH),
        key: truncateText(key, MAX_HOTSPOT_KEY_LENGTH),
        matchType,
        preview: formatSearchPreview(value),
      });
    }

    const nextOffset = normalizedOffset + matches.length;
    const hasMore = nextOffset < allMatchPaths.length;

    return {
      tabId,
      query,
      scope: normalizedScope,
      useRegex: normalizedUseRegex,
      viewMode: normalizedViewMode,
      totalMatches: searchResult.totalResults,
      offset: normalizedOffset,
      hasMore,
      nextOffset: hasMore ? nextOffset : null,
      matches,
    };
  };

  const handleGetResourceTimings = async (params = {}) => {
    const { tabId, category = 'all', limit = 30, offset = 0 } = params;
    const normalizedCategory = RESOURCE_TIMING_CATEGORIES.has(category) ? category : 'all';
    const normalizedLimit =
      typeof limit === 'number' && Number.isInteger(limit) ? Math.min(100, Math.max(1, limit)) : 30;
    const normalizedOffset =
      typeof offset === 'number' && Number.isInteger(offset) && offset >= 0 ? offset : 0;

    const resolvedTabId = await resolveSharedTabId(tabId);
    const { sourceTab, model } = await inspectSharedTab(resolvedTabId);
    const resources = model?.data?.resources || model?.data?.next?.resources || null;
    const url = truncateText(
      redactSensitiveUrl(model.data?.page?.url || sourceTab.url || ''),
      MAX_RESOURCE_URL_LENGTH
    );
    const title = truncateText(
      model.data?.page?.title || sourceTab.title || '',
      MAX_METADATA_TITLE_LENGTH
    );

    if (!resources || typeof resources !== 'object' || !Array.isArray(resources.entries)) {
      return {
        available: false,
        tabId: resolvedTabId,
        url,
        title,
        reason:
          'No resource timing data is available for this tab yet. Refresh the page in Next.js Explorer to capture PerformanceResourceTiming entries.',
      };
    }

    const sanitizedEntries = resources.entries
      .filter((entry) => entry && typeof entry === 'object')
      .map((entry, index) => sanitizeResourceEntry(entry, index));

    const filteredEntries = sanitizedEntries.filter((entry) =>
      matchesResourceCategory(entry, normalizedCategory)
    );

    filteredEntries.sort((a, b) =>
      normalizedCategory === 'slow'
        ? b.duration - a.duration || a.startTime - b.startTime
        : a.startTime - b.startTime || b.duration - a.duration
    );

    const boundedEntries = filteredEntries.slice(
      normalizedOffset,
      normalizedOffset + normalizedLimit
    );
    const nextOffset = normalizedOffset + boundedEntries.length;
    const hasMore = nextOffset < filteredEntries.length;

    return {
      available: true,
      tabId: resolvedTabId,
      url,
      title,
      category: normalizedCategory,
      limit: normalizedLimit,
      offset: normalizedOffset,
      hasMore,
      nextOffset: hasMore ? nextOffset : null,
      summary: {
        totalCount: toSafeNonNegativeNumber(resources.totalCount ?? sanitizedEntries.length),
        totalTransferBytes: toSafeNonNegativeNumber(resources.totalTransferBytes),
        totalDecodedBytes: toSafeNonNegativeNumber(resources.totalDecodedBytes),
        cachedCount: toSafeNonNegativeNumber(resources.cachedCount),
        ...(typeof resources.cdnHitCount === 'number'
          ? { cdnHitCount: toSafeNonNegativeNumber(resources.cdnHitCount) }
          : {}),
        slowCount: toSafeNonNegativeNumber(resources.slowCount),
        maxEndTime: toSafeNonNegativeNumber(resources.maxEndTime),
      },
      matchedCount: filteredEntries.length,
      truncated: hasMore,
      entries: boundedEntries,
    };
  };

  const handleGetSnapshotDiff = async (params = {}) => {
    const { tabId, limit = 50, offset = 0 } = params;
    const normalizedLimit =
      typeof limit === 'number' && Number.isInteger(limit) ? Math.min(100, Math.max(1, limit)) : 50;
    const normalizedOffset =
      typeof offset === 'number' && Number.isInteger(offset) && offset >= 0 ? offset : 0;

    const resolvedTabId = await resolveSharedTabId(tabId);
    const current = await inspectSharedTab(resolvedTabId);

    const rawPrevious =
      typeof readPreviousSnapshot === 'function' ? await readPreviousSnapshot(resolvedTabId) : null;
    const previousRecord = extractSnapshotRecord(rawPrevious);
    const previousContext = previousRecord
      ? extractPageContext({ data: previousRecord.data })
      : null;

    const currentRawUrl = current.model.data?.page?.url || current.sourceTab.url || '';
    const previousRawUrl = previousRecord?.data?.page?.url || '';
    const currentOrigin = deriveSafeOrigin(currentRawUrl);
    const previousOrigin = deriveSafeOrigin(previousRawUrl);
    const isCrossOriginSnapshot =
      Boolean(previousContext) &&
      Boolean(previousRawUrl || currentRawUrl) &&
      (!currentOrigin || !previousOrigin || currentOrigin !== previousOrigin);

    if (!previousContext || isCrossOriginSnapshot) {
      return {
        available: false,
        tabId: resolvedTabId,
        reason: NO_PREVIOUS_SNAPSHOT_REASON,
      };
    }

    const diff = computeSnapshotDiff({
      beforeContext: previousContext,
      afterContext: current,
      limit: normalizedLimit,
      offset: normalizedOffset,
    });

    return {
      available: true,
      tabId: resolvedTabId,
      router: current.router,
      beforeRouter: previousContext.router,
      url: truncateText(redactSensitiveUrl(currentRawUrl), MAX_RESOURCE_URL_LENGTH),
      beforeUrl: truncateText(redactSensitiveUrl(previousRawUrl), MAX_RESOURCE_URL_LENGTH),
      recordedAt: previousRecord.recordedAt,
      limit: normalizedLimit,
      ...diff,
    };
  };

  const handleGetChunkGraph = async (params = {}) => {
    const { tabId, view = 'focus', limit = 40, includeMermaid = false } = params;
    const normalizedView = CHUNK_GRAPH_VIEWS.has(view) ? view : 'focus';
    const normalizedLimit =
      typeof limit === 'number' && Number.isInteger(limit) ? Math.min(100, Math.max(1, limit)) : 40;
    const normalizedIncludeMermaid = Boolean(includeMermaid);

    const resolvedTabId = await resolveSharedTabId(tabId);
    const { sourceTab, model, router, isAppRouter, pageData } =
      await inspectSharedTab(resolvedTabId);

    const url = truncateText(
      redactSensitiveUrl(model.data?.page?.url || sourceTab.url || ''),
      MAX_RESOURCE_URL_LENGTH
    );
    const title = truncateText(
      model.data?.page?.title || sourceTab.title || '',
      MAX_METADATA_TITLE_LENGTH
    );

    if (!isAppRouter || !Array.isArray(pageData)) {
      return {
        available: false,
        tabId: resolvedTabId,
        router,
        url,
        title,
        reason: 'Chunk Graph is only available for Next.js App Router (RSC Flight) pages.',
      };
    }

    const resources = model?.data?.resources || model?.data?.next?.resources || null;
    const graph = buildChunkGraph(pageData, resources);
    const layout = layoutChunkGraph(graph, {
      filterMode: normalizedView,
      showBundles: true,
      showInternals: normalizedView === 'all',
      showNoise: normalizedView === 'all',
    });

    const slicedNodes = layout.nodes.slice(0, normalizedLimit);
    const includedIds = new Set(slicedNodes.map((n) => n.id));

    const nodes = slicedNodes.map((node) => {
      if (node.nodeType === 'bundle') {
        return {
          id: node.id,
          nodeType: 'bundle',
          title: truncateText(node.shortName || node.pathname || '', 160),
          ownBytes: toSafeNonNegativeNumber(node.ownBytes),
          duration: toSafeNonNegativeNumber(node.duration),
        };
      }

      const rawBreakdown = node.kind === 'client' ? node.propsBreakdown : node.breakdown;
      const topProps = Array.isArray(rawBreakdown)
        ? rawBreakdown.slice(0, 4).map((item) => ({
            key: truncateText(item.key || item.label || '', 120),
            bytes: toSafeNonNegativeNumber(item.bytes),
            percentage: toSafeNonNegativeNumber(item.percentage),
          }))
        : [];

      return {
        id: node.id,
        nodeType: 'chunk',
        key: truncateText(String(node.key ?? ''), MAX_HOTSPOT_KEY_LENGTH),
        kind: node.kind,
        title: truncateText(node.title || '', 160),
        ownBytes: toSafeNonNegativeNumber(node.ownBytes),
        propsBytes: toSafeNonNegativeNumber(node.propsBytes),
        bundleBytes: toSafeNonNegativeNumber(node.bundleBytes),
        percentage: toSafeNonNegativeNumber(node.percentage),
        severity: node.severity || 'normal',
        crossesClientBoundary: Boolean(node.crossesClientBoundary),
        isNextInternal: Boolean(node.isNextInternal),
        duplicateWastedBytes: toSafeNonNegativeNumber(node.duplicateWastedBytes),
        topProps,
      };
    });

    const filteredLayoutEdges = layout.edges.filter(
      (e) => includedIds.has(e.source) && includedIds.has(e.target)
    );
    const edges = filteredLayoutEdges.map((e) => ({
      source: e.source,
      target: e.target,
      refType: e.refType,
      refLabel: truncateText(e.refLabel || '', 64),
      propsBytes: toSafeNonNegativeNumber(e.propsBytes),
      ...(e.propName ? { propName: truncateText(e.propName, 120) } : {}),
    }));

    const duplicateProps = (graph.duplicateProps || []).map((dup) => ({
      id: dup.id,
      propKey: truncateText(dup.propKey || '', 120),
      bytes: toSafeNonNegativeNumber(dup.bytes),
      count: toSafeNonNegativeNumber(dup.count),
      wastedBytes: toSafeNonNegativeNumber(dup.wastedBytes),
      distinctClients: toSafeNonNegativeNumber(dup.distinctClients),
      crossComponent: Boolean(dup.crossComponent),
      clients: (dup.clients || []).slice(0, 10).map((c) => ({
        nodeId: c.nodeId,
        title: truncateText(c.title || '', 160),
        propKey: truncateText(c.propKey || '', 120),
        count: toSafeNonNegativeNumber(c.count),
      })),
    }));

    const headline = graph.insights?.headline
      ? {
          tone: graph.insights.headline.tone,
          badge: truncateText(graph.insights.headline.badge || '', 64),
          message: truncateText(graph.insights.headline.message || '', 300),
          focusNodeId: graph.insights.headline.focusNodeId || null,
        }
      : null;

    const result = {
      available: true,
      tabId: resolvedTabId,
      router,
      url,
      title,
      view: normalizedView,
      truncated: layout.nodes.length > normalizedLimit,
      totalVisibleNodes: layout.nodes.length,
      summary: {
        totalPayloadBytes: toSafeNonNegativeNumber(graph.totalPayloadBytes),
        totalBundleBytes: toSafeNonNegativeNumber(graph.totalBundleBytes),
        counts: graph.counts,
        headline,
      },
      nodes,
      edges,
      duplicateProps,
      duplicateSummary: graph.duplicateSummary || {
        groupCount: 0,
        totalWastedBytes: 0,
        crossComponentCount: 0,
      },
    };

    if (normalizedIncludeMermaid) {
      const slicedLayout = {
        ...layout,
        nodes: slicedNodes,
        edges: filteredLayoutEdges,
      };
      const rawMermaid = exportChunkMapToMermaid(slicedLayout, graph);
      if (rawMermaid.length > MAX_CHUNK_GRAPH_MERMAID_CHARS) {
        result.mermaid = truncateText(rawMermaid, MAX_CHUNK_GRAPH_MERMAID_CHARS);
        result.mermaidTruncated = true;
      } else {
        result.mermaid = rawMermaid;
      }
    }

    return result;
  };

  const dispatchRpcMethod = async (method, params) => {
    switch (method) {
      case 'nextjs_explorer_list_tabs':
        return handleListNextjsTabs();
      case 'nextjs_explorer_get_page_summary':
        return handleGetPageSummary(params);
      case 'nextjs_explorer_get_payload_hotspots':
        return handleGetPayloadHotspots(params);
      case 'nextjs_explorer_query_page_data':
        return handleQueryPageData(params);
      case 'nextjs_explorer_search_page_data':
        return handleSearchPageData(params);
      case 'nextjs_explorer_get_resource_timings':
        return handleGetResourceTimings(params);
      case 'nextjs_explorer_get_snapshot_diff':
        return handleGetSnapshotDiff(params);
      case 'nextjs_explorer_get_chunk_graph':
        return handleGetChunkGraph(params);
      default:
        throw createRpcError('METHOD_NOT_FOUND', `Unsupported MCP bridge method: ${method}`);
    }
  };

  const scheduleReconnect = () => {
    if (!enabled) return;
    clearReconnectTimer();

    const delay = Math.min(
      maxReconnectDelayMs,
      initialReconnectDelayMs * Math.pow(2, reconnectAttempt)
    );
    reconnectAttempt++;

    reconnectTimer = setTimeoutFn(() => {
      reconnectTimer = null;
      if (!enabled) return;
      openSocket();
    }, delay);
  };

  const sendIfOpen = (ws, payload) => {
    const openState = WebSocketImpl?.OPEN ?? WS_OPEN_READY_STATE;
    if (ws === socket && ws.readyState === openState) {
      ws.send(JSON.stringify(payload));
    }
  };

  let handshakeTimer = null;

  const clearHandshakeTimer = () => {
    if (handshakeTimer !== null) {
      clearTimeoutFn(handshakeTimer);
      handshakeTimer = null;
    }
  };

  function openSocket() {
    if (!enabled) return;

    const { url } = validateLoopbackEndpoint({ host: MCP_LOOPBACK_HOST, port });
    clearReconnectTimer();
    clearHandshakeTimer();
    closeSocket(1000, 'Reconnecting');

    const seq = ++connectionSeq;
    status = MCP_STATUS.CONNECTING;
    emitStatus();

    let ws;
    try {
      ws = new WebSocketImpl(url);
    } catch (err) {
      error = err?.message || 'Failed to open WebSocket connection.';
      status = MCP_STATUS.DISCONNECTED;
      emitStatus();
      scheduleReconnect();
      return;
    }

    socket = ws;
    handshaked = false;
    let activeRpcCount = 0;

    const failUnexpectedListener = (
      closeReason = 'Unexpected listener',
      errorMessage = `Unexpected local listener on 127.0.0.1:${port} (expected nextjs-explorer-mcp v${MCP_BRIDGE_PROTOCOL_VERSION}).`
    ) => {
      clearHandshakeTimer();
      enabled = false;
      reconnectAttempt = 0;
      clearReconnectTimer();
      closeSocket(MCP_CLOSE_CODE_PROTOCOL_ERROR, closeReason);
      status = MCP_STATUS.DISCONNECTED;
      error = errorMessage;
      emitStatus();
    };

    bindSocketHandler(ws, 'open', () => {
      if (seq !== connectionSeq || ws !== socket) return;

      const manifest = typeof getManifest === 'function' ? getManifest() : {};
      const extensionVersion = typeof manifest?.version === 'string' ? manifest.version : '';
      const browserName = typeof detectBrowser === 'function' ? detectBrowser() : 'chrome';

      sendIfOpen(ws, {
        type: 'hello',
        client: MCP_BRIDGE_CLIENT_ID,
        version: MCP_BRIDGE_PROTOCOL_VERSION,
        extensionVersion,
        browser: browserName,
      });

      clearHandshakeTimer();
      handshakeTimer = setTimeoutFn(() => {
        handshakeTimer = null;
        if (seq !== connectionSeq || ws !== socket || handshaked) return;
        closeSocket(MCP_CLOSE_CODE_PROTOCOL_ERROR, 'Handshake timeout');
        status = MCP_STATUS.DISCONNECTED;
        error = `MCP bridge handshake timed out (expected v${MCP_BRIDGE_PROTOCOL_VERSION} welcome).`;
        emitStatus();
        if (enabled) {
          scheduleReconnect();
        }
      }, HELLO_HANDSHAKE_TIMEOUT_MS);
    });

    bindSocketHandler(ws, 'message', (event) => {
      if (seq !== connectionSeq || ws !== socket) return;

      const raw = typeof event === 'string' ? event : event?.data;
      if (typeof raw !== 'string') return;
      if (!handshaked && raw.length > MAX_PRE_HELLO_MESSAGE_CHARS) {
        failUnexpectedListener('Oversized pre-handshake frame');
        return;
      }
      if (handshaked && raw.length > MAX_POST_AUTH_REQUEST_CHARS) {
        return;
      }

      let message;
      try {
        message = JSON.parse(raw);
      } catch {
        return;
      }

      if (!handshaked) {
        if (
          message &&
          typeof message === 'object' &&
          message.type === 'welcome' &&
          message.ok === true &&
          message.version === MCP_BRIDGE_PROTOCOL_VERSION
        ) {
          clearHandshakeTimer();
          handshaked = true;
          reconnectAttempt = 0;
          status = MCP_STATUS.CONNECTED;
          error = null;
          emitStatus();
          return;
        }

        if (message && typeof message === 'object' && message.type === 'welcome') {
          failUnexpectedListener();
        }
        return;
      }

      if (!message || typeof message !== 'object') {
        return;
      }

      if (message.type === 'ping') {
        sendIfOpen(ws, { type: 'pong', ts: message.ts ?? Date.now() });
        return;
      }

      if (message.type === 'pong') {
        return;
      }

      if (
        (typeof message.id !== 'string' && typeof message.id !== 'number') ||
        String(message.id).length > MAX_RPC_ID_LENGTH ||
        typeof message.method !== 'string'
      ) {
        return;
      }

      if (activeRpcCount >= MAX_CONCURRENT_RPC_REQUESTS) {
        sendIfOpen(ws, {
          id: message.id,
          ok: false,
          error: {
            code: 'TOO_MANY_REQUESTS',
            message: `Too many concurrent MCP requests in flight (max ${MAX_CONCURRENT_RPC_REQUESTS}).`,
          },
        });
        return;
      }

      const safeParams = isPlainObject(message.params) ? message.params : {};
      activeRpcCount += 1;

      Promise.resolve()
        .then(() => dispatchRpcMethod(message.method, safeParams))
        .then((result) => {
          if (seq !== connectionSeq || ws !== socket) return;
          sendIfOpen(ws, { id: message.id, ok: true, result });
        })
        .catch((err) => {
          if (seq !== connectionSeq || ws !== socket) return;
          sendIfOpen(ws, {
            id: message.id,
            ok: false,
            error: {
              code: err?.code || 'EXTENSION_ERROR',
              message: err?.message || String(err),
            },
          });
        })
        .finally(() => {
          activeRpcCount = Math.max(0, activeRpcCount - 1);
        });
    });

    bindSocketHandler(ws, 'error', () => {
      // Browser WebSocket always fires close after error; handle state transition in close.
    });

    bindSocketHandler(ws, 'close', (event) => {
      if (seq !== connectionSeq || ws !== socket) return;

      clearHandshakeTimer();
      socket = null;
      handshaked = false;
      const closeCode = typeof event?.code === 'number' ? event.code : null;

      if (closeCode === MCP_CLOSE_CODE_PROTOCOL_ERROR) {
        enabled = false;
        reconnectAttempt = 0;
        clearReconnectTimer();
        status = MCP_STATUS.DISCONNECTED;
        error =
          'MCP bridge protocol mismatch — update nextjs-explorer-mcp to v0.3.0+ in your IDE config.';
        emitStatus();
        return;
      }

      if (closeCode === MCP_CLOSE_CODE_REPLACED) {
        enabled = false;
        reconnectAttempt = 0;
        clearReconnectTimer();
        status = MCP_STATUS.DISCONNECTED;
        error =
          'Disconnected — another Next.js Explorer window or profile took over the MCP bridge.';
        emitStatus();
        return;
      }

      status = MCP_STATUS.DISCONNECTED;
      emitStatus();

      if (enabled) {
        scheduleReconnect();
      }
    });
  }

  const connect = ({ host = MCP_LOOPBACK_HOST, port: nextPort = DEFAULT_MCP_PORT } = {}) => {
    clearReconnectTimer();
    clearHandshakeTimer();
    closeSocket(1000, 'Reconfiguring connection');

    let validated;
    try {
      validated = validateLoopbackEndpoint({ host, port: nextPort });
    } catch (err) {
      enabled = false;
      status = MCP_STATUS.DISCONNECTED;
      error = err.message;
      emitStatus();
      throw err;
    }

    if (typeof WebSocketImpl !== 'function') {
      const err = createRpcError(
        'WEBSOCKET_UNAVAILABLE',
        'WebSocket is not available in this environment.'
      );
      enabled = false;
      status = MCP_STATUS.DISCONNECTED;
      error = err.message;
      emitStatus();
      throw err;
    }

    enabled = true;
    port = validated.port;
    error = null;
    reconnectAttempt = 0;

    openSocket();
    return getStatus();
  };

  const disconnect = ({ error: nextError = null } = {}) => {
    enabled = false;
    reconnectAttempt = 0;
    clearReconnectTimer();
    clearHandshakeTimer();
    closeSocket(1000, 'Client disconnected');
    status = MCP_STATUS.DISCONNECTED;
    error = nextError;
    emitStatus();
    return getStatus();
  };

  return {
    connect,
    disconnect,
    getStatus,
    getSharedTabsSummary,
  };
}
