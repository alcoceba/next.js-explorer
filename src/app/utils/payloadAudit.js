import { DEFAULT_SIZE, ROUTER } from '../../helpers/constants';
import { summarizeFlightData } from './flightView';
import { formatSize } from './object';

export const MAX_VISITED_NODES = 20000;
const MAX_SCAN_DEPTH = 128;
const MAX_DUPLICATE_BUCKETS_VERIFIED = 64;
const MAX_SERIALIZE_NODES = 10000;
const MAX_DETAIL_PATH_LENGTH = 110;

export const AUDIT_THRESHOLDS = {
  OVERSIZED_WARN_BYTES: DEFAULT_SIZE,
  OVERSIZED_CRITICAL_BYTES: DEFAULT_SIZE * 2,
  GIANT_STRING_BYTES: 10000,
  GIANT_BASE64_CRITICAL_BYTES: 32768,
  GIANT_TEXT_BYTES: 15000,
  MAX_GIANT_STRING_FINDINGS: 3,
  DUPLICATE_MIN_BYTES: 2000,
  MAX_DUPLICATE_FINDINGS: 2,
  DOMINANT_MIN_TOTAL_BYTES: 32000,
  DOMINANT_INFO_PERCENT: 55,
  DOMINANT_WARN_PERCENT: 75,
  CLIENT_MODULES_WARN_COUNT: 25,
  CLIENT_MODULES_CRITICAL_COUNT: 50,
  DEEP_NESTING_DEPTH: 14,
  LARGE_ARRAY_COUNT: 100,
  LARGE_ARRAY_MEDIUM_COUNT: 50,
  LARGE_ARRAY_MEDIUM_BYTES: 25000,
  MAX_LARGE_ARRAY_FINDINGS: 2,
  NULL_EMPTY_MIN_TOTAL_BYTES: 16000,
  NULL_EMPTY_MIN_LEAVES: 40,
  NULL_EMPTY_RATIO: 0.4,
  RSC_CHUNKS_WARN_COUNT: 150,
  RSC_CHUNKS_CRITICAL_COUNT: 400,
  MAX_VISITED_NODES,
};

export const OVERSIZED_WARN_BYTES = AUDIT_THRESHOLDS.OVERSIZED_WARN_BYTES;
export const OVERSIZED_CRITICAL_BYTES = AUDIT_THRESHOLDS.OVERSIZED_CRITICAL_BYTES;
export const GIANT_STRING_BYTES = AUDIT_THRESHOLDS.GIANT_STRING_BYTES;
export const GIANT_BASE64_CRITICAL_BYTES = AUDIT_THRESHOLDS.GIANT_BASE64_CRITICAL_BYTES;
export const GIANT_TEXT_BYTES = AUDIT_THRESHOLDS.GIANT_TEXT_BYTES;
export const DUPLICATE_MIN_BYTES = AUDIT_THRESHOLDS.DUPLICATE_MIN_BYTES;
export const DOMINANT_MIN_TOTAL_BYTES = AUDIT_THRESHOLDS.DOMINANT_MIN_TOTAL_BYTES;
export const DOMINANT_INFO_PERCENT = AUDIT_THRESHOLDS.DOMINANT_INFO_PERCENT;
export const DOMINANT_WARN_PERCENT = AUDIT_THRESHOLDS.DOMINANT_WARN_PERCENT;
export const CLIENT_MODULES_WARN_COUNT = AUDIT_THRESHOLDS.CLIENT_MODULES_WARN_COUNT;
export const CLIENT_MODULES_CRITICAL_COUNT = AUDIT_THRESHOLDS.CLIENT_MODULES_CRITICAL_COUNT;
export const DEEP_NESTING_DEPTH = AUDIT_THRESHOLDS.DEEP_NESTING_DEPTH;

const SEVERITY_RANK = {
  critical: 0,
  warn: 1,
  info: 2,
};

const IDENTIFIER_REGEX = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const BASE64_IMAGE_REGEX = /^\s*data:image\/[^;,\s]+;base64,/i;
const INLINE_SVG_REGEX = /<svg(?:\s|>|\/)/i;
const HTML_TAG_REGEX =
  /<(?:div|p|article|section|main|header|footer|nav|aside|table|thead|tbody|tr|td|th|ul|ol|li|span|a|img|h[1-6]|form|input|button|html|body|head|script|style|iframe|figure|blockquote|pre|code)\b[^>]*>/i;

const CHECK_DEFINITIONS = [
  {
    id: 'dev-mode-non-localhost',
    label: 'Production mode on public host',
    category: 'security',
    appOnly: false,
  },
  {
    id: 'oversized-payload',
    label: 'Payload within 128 KB budget',
    category: 'size',
    appOnly: false,
  },
  {
    id: 'giant-inline-string',
    label: 'No oversized inline assets',
    category: 'size',
    appOnly: false,
  },
  {
    id: 'duplicate-payload',
    label: 'No duplicate payload blocks',
    category: 'size',
    appOnly: false,
  },
  {
    id: 'dominant-hotspot',
    label: 'Balanced payload distribution',
    category: 'size',
    appOnly: false,
  },
  {
    id: 'large-unpaginated-array',
    label: 'No large unpaginated arrays',
    category: 'performance',
    appOnly: false,
  },
  {
    id: 'high-client-modules',
    label: 'Client module count',
    category: 'performance',
    appOnly: true,
  },
  {
    id: 'excessive-rsc-chunks',
    label: 'RSC Flight chunk count',
    category: 'performance',
    appOnly: true,
  },
  {
    id: 'deep-nesting',
    label: 'Reasonable nesting depth',
    category: 'structure',
    appOnly: false,
  },
  {
    id: 'null-empty-bloat',
    label: 'Minimal null/empty bloat',
    category: 'structure',
    appOnly: false,
  },
];

const CHECK_CATEGORY_BY_ID = Object.fromEntries(
  CHECK_DEFINITIONS.map((def) => [def.id, def.category])
);

const textEncoder = new TextEncoder();

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const isJsonOmitted = (value) =>
  value === undefined || typeof value === 'function' || typeof value === 'symbol';

const getUtf8ByteLength = (str) => textEncoder.encode(str).length;

const formatPropPath = (prefix, key) => {
  const keyStr = String(key);
  if (IDENTIFIER_REGEX.test(keyStr)) {
    return prefix ? `${prefix}.${keyStr}` : keyStr;
  }
  const bracket = `[${JSON.stringify(keyStr)}]`;
  return prefix ? `${prefix}${bracket}` : bracket;
};

const formatIndexPath = (prefix, index) => `${prefix}[${index}]`;

const truncatePath = (path) => {
  if (typeof path !== 'string' || path.length <= MAX_DETAIL_PATH_LENGTH) {
    return path || '';
  }
  const head = Math.floor((MAX_DETAIL_PATH_LENGTH - 3) * 0.45);
  const tail = MAX_DETAIL_PATH_LENGTH - 3 - head;
  return `${path.slice(0, head)}...${path.slice(-tail)}`;
};

const getChunkPayload = (chunk) => {
  if (!chunk || typeof chunk !== 'object') return chunk;
  if ('content' in chunk) return chunk.content;
  if ('value' in chunk) return chunk.value;
  if ('raw' in chunk) return chunk.raw;
  return chunk;
};

const getChunkHotspot = (chunk, index) => {
  const key = chunk?.key !== undefined && chunk?.key !== null ? String(chunk.key) : String(index);
  const type = chunk?.type || 'Unknown';
  return {
    key,
    index,
    type,
    label: `Chunk #${key} (${type})`,
  };
};

// Fast FNV-1a 32-bit hash helpers for O(N) duplicate bucketing before exact verification.
const FNV_OFFSET = 2166136261;
const fnvStep = (hash, value) => Math.imul(hash ^ value, 16777619) >>> 0;

const hashString = (str, seed = FNV_OFFSET) => {
  let h = fnvStep(seed, str.length);
  const len = str.length;
  // For very large strings, hash head, middle, tail, and evenly spaced samples
  // so O(1) hashing stays fast; exact string equality is verified on collisions.
  if (len <= 256) {
    for (let i = 0; i < len; i++) {
      h = fnvStep(h, str.charCodeAt(i));
    }
    return h;
  }
  const step = Math.max(1, Math.floor(len / 64));
  for (let i = 0; i < 64; i++) {
    h = fnvStep(h, str.charCodeAt(i));
    h = fnvStep(h, str.charCodeAt(len - 1 - i));
  }
  for (let i = 64; i < len - 64; i += step) {
    h = fnvStep(h, str.charCodeAt(i));
  }
  return h;
};

const estimatePrimitiveJsonBytes = (value) => {
  if (value === null) return 4;
  const type = typeof value;
  if (type === 'boolean') return value ? 4 : 5;
  if (type === 'number') return Number.isFinite(value) ? String(value).length : 4;
  if (type === 'bigint') return String(value).length;
  return 0;
};

const isLocalHostname = (hostname) => {
  const host = String(hostname || '')
    .toLowerCase()
    .replace(/\.$/, '');
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.localhost')
  );
};

const parseNonLocalHttpHost = (pageUrl) => {
  if (typeof pageUrl !== 'string') return null;
  const trimmed = pageUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || isLocalHostname(parsed.hostname)) {
      return null;
    }
    return parsed.hostname;
  } catch {
    return null;
  }
};

const classifyGiantString = (str, bytes) => {
  if (bytes <= AUDIT_THRESHOLDS.GIANT_STRING_BYTES) {
    return null;
  }

  const head = str.slice(0, 512);
  if (BASE64_IMAGE_REGEX.test(head)) {
    return {
      title: 'Inline Base64 image',
      severity: bytes > AUDIT_THRESHOLDS.GIANT_BASE64_CRITICAL_BYTES ? 'critical' : 'warn',
      advice: 'move image to static assets or next/image instead of inlining Base64.',
      tip: 'Move inline Base64 images to static assets or serve them through next/image.',
    };
  }

  if (INLINE_SVG_REGEX.test(head) || (str.length <= 200000 && INLINE_SVG_REGEX.test(str))) {
    return {
      title: 'Large inline SVG',
      severity: 'warn',
      advice: 'serve as a static asset or simplify SVG markup.',
      tip: 'Serve large SVGs as static files or simplify vector paths before serializing.',
    };
  }

  const hasHtml = HTML_TAG_REGEX.test(head) || (str.length <= 200000 && HTML_TAG_REGEX.test(str));
  if (bytes > AUDIT_THRESHOLDS.GIANT_TEXT_BYTES || hasHtml) {
    return {
      title: 'Large inline string / HTML',
      severity: 'warn',
      advice: 'avoid shipping large HTML or text blobs in initial page data.',
      tip: 'Stream, paginate, or lazy-load large HTML and rich-text content instead of shipping it in initial props.',
    };
  }

  return null;
};

const safeStringifyBounded = (value, maxNodes = MAX_SERIALIZE_NODES) => {
  let seenNodes = 0;
  let aborted = false;
  const ancestors = new Set();

  const serialize = (val) => {
    if (aborted) return '';
    if (val === null) return 'null';
    const type = typeof val;
    if (type === 'string') return JSON.stringify(val);
    if (type === 'number') return Number.isFinite(val) ? String(val) : 'null';
    if (type === 'boolean') return val ? 'true' : 'false';
    if (type !== 'object') return undefined;

    if (ancestors.has(val)) {
      aborted = true;
      return '';
    }

    seenNodes++;
    if (seenNodes > maxNodes) {
      aborted = true;
      return '';
    }

    if (typeof val.toJSON === 'function') {
      try {
        return JSON.stringify(val);
      } catch {
        aborted = true;
        return '';
      }
    }

    ancestors.add(val);
    let result;
    if (Array.isArray(val)) {
      const parts = [];
      for (let i = 0; i < val.length; i++) {
        const serialized = serialize(val[i]);
        if (aborted) break;
        parts.push(serialized === undefined ? 'null' : serialized);
      }
      result = `[${parts.join(',')}]`;
    } else {
      const keys = Object.keys(val);
      const parts = [];
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        const prop = val[key];
        if (isJsonOmitted(prop)) continue;
        const serialized = serialize(prop);
        if (aborted) break;
        if (serialized !== undefined) {
          parts.push(`${JSON.stringify(key)}:${serialized}`);
        }
      }
      result = `{${parts.join(',')}}`;
    }
    ancestors.delete(val);
    return result;
  };

  const out = serialize(value);
  return aborted ? null : out;
};

const isDescendantPath = (candidatePath, ancestorPath) => {
  if (!candidatePath || !ancestorPath || candidatePath.length <= ancestorPath.length) {
    return false;
  }
  if (!candidatePath.startsWith(ancestorPath)) {
    return false;
  }
  const nextChar = candidatePath[ancestorPath.length];
  return nextChar === '.' || nextChar === '[';
};

const computeChunkWrapperOverhead = (chunk) => {
  if (!isPlainObject(chunk)) return 0;
  let overhead = 2; // {}
  const keys = Object.keys(chunk);
  let counted = 0;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k === 'content' || k === 'value' || k === 'raw') {
      if (counted > 0) overhead += 1;
      counted++;
      overhead += k.length + 3; // "k":
      continue;
    }
    const v = chunk[k];
    if (isJsonOmitted(v)) continue;
    if (counted > 0) overhead += 1;
    counted++;
    const valLen = typeof v === 'string' ? getUtf8ByteLength(v) + 2 : estimatePrimitiveJsonBytes(v);
    overhead += k.length + 3 + valLen;
  }
  return overhead;
};

/**
 * Run deterministic local heuristic audit on Next.js App Router or Pages Router payload.
 *
 * @param {object} params
 * @param {string} [params.router] - ROUTER.App or ROUTER.Pages
 * @param {*} [params.pageData] - Flight chunks array (App) or props object (Pages)
 * @param {number} [params.totalSize] - Precomputed total payload size in bytes
 * @param {object|null} [params.flightSummary] - Output of summarizeFlightData() for App Router
 * @param {object|null} [params.insights] - Page insights metadata (e.g. env, buildId, features)
 * @param {string|null} [params.pageUrl] - Inspected page URL
 * @returns {{
 *   score: 'good'|'warn'|'critical',
 *   counts: { critical: number, warn: number, info: number },
 *   findings: Array,
 *   totalChecks: number,
 *   passedCount: number,
 *   checks: Array<{
 *     id: string,
 *     label: string,
 *     category: 'size'|'security'|'performance'|'structure',
 *     status: 'pass'|'critical'|'warn'|'info',
 *     findingCount: number,
 *     summary: string
 *   }>
 * }}
 */
export function auditPayload({
  router,
  pageData,
  totalSize,
  flightSummary,
  insights,
  pageUrl,
} = {}) {
  const isAppRouter = router === ROUTER.App;
  const findings = [];

  const giantStrings = [];
  const largeArrays = [];
  const duplicateBuckets = new Map();
  const topLevelEntries = [];

  let visitedNodes = 0;
  let maxDepth = 0;
  let deepestPath = '';
  let deepestHotspot = null;
  let computedRootBytes = 0;
  let totalLeafCount = 0;
  let emptyLeafCount = 0;

  const recordDuplicateCandidate = (kind, bytes, hash, value, path, hotspot) => {
    if (bytes < AUDIT_THRESHOLDS.DUPLICATE_MIN_BYTES) return;
    const bucketKey = `${kind}:${bytes}:${hash}`;
    let bucket = duplicateBuckets.get(bucketKey);
    if (!bucket) {
      bucket = [];
      duplicateBuckets.set(bucketKey, bucket);
    }
    bucket.push({ kind, bytes, value, path, hotspot });
  };

  const scanNode = (node, depth, path, hotspot, ancestors, canBeDuplicate, inContainer = false) => {
    if (visitedNodes >= MAX_VISITED_NODES || depth > MAX_SCAN_DEPTH) {
      return { bytes: 0, hash: FNV_OFFSET, hasCycle: true };
    }
    visitedNodes++;

    if (depth > maxDepth) {
      maxDepth = depth;
      deepestPath = path;
      deepestHotspot = hotspot;
    }

    if (node === null || node === undefined) {
      if (inContainer && node === null) {
        totalLeafCount++;
        emptyLeafCount++;
      }
      const bytes = node === null ? 4 : 0;
      return { bytes, hash: fnvStep(FNV_OFFSET, node === null ? 1 : 0), hasCycle: false };
    }

    const type = typeof node;
    if (type === 'string') {
      if (inContainer) {
        totalLeafCount++;
        if (node === '') {
          emptyLeafCount++;
        }
      }

      // Quick lower-bound check: UTF-8 length is at most 3x UTF-16 code units,
      // so skip TextEncoder for small strings unless needed.
      const strBytes =
        node.length >= Math.floor(AUDIT_THRESHOLDS.DUPLICATE_MIN_BYTES / 3)
          ? getUtf8ByteLength(node)
          : node.length;

      if (strBytes > AUDIT_THRESHOLDS.GIANT_STRING_BYTES) {
        const classification = classifyGiantString(node, strBytes);
        if (classification) {
          giantStrings.push({
            ...classification,
            bytes: strBytes,
            path,
            hotspot,
          });
        }
      }

      const hash = hashString(node, fnvStep(FNV_OFFSET, 2));
      if (canBeDuplicate && strBytes >= AUDIT_THRESHOLDS.DUPLICATE_MIN_BYTES) {
        recordDuplicateCandidate('string', strBytes, hash, node, path, hotspot);
      }
      return { bytes: strBytes + 2, hash, hasCycle: false };
    }

    if (type !== 'object') {
      if (inContainer) {
        totalLeafCount++;
      }
      const bytes = estimatePrimitiveJsonBytes(node);
      const hash = hashString(String(node), fnvStep(FNV_OFFSET, 3));
      return { bytes, hash, hasCycle: false };
    }

    if (ancestors.has(node)) {
      return { bytes: 0, hash: fnvStep(FNV_OFFSET, 9), hasCycle: true };
    }

    ancestors.add(node);
    let hasCycle = false;
    let totalBytes = 2; // [] or {}
    let hash;

    if (Array.isArray(node)) {
      hash = fnvStep(FNV_OFFSET, 4);
      hash = fnvStep(hash, node.length);
      if (node.length === 0) {
        if (inContainer) {
          totalLeafCount++;
          emptyLeafCount++;
        }
      } else {
        for (let i = 0; i < node.length; i++) {
          if (visitedNodes >= MAX_VISITED_NODES) {
            hasCycle = true;
            break;
          }
          if (i > 0) totalBytes += 1;
          const item = node[i];
          const childPath = formatIndexPath(path, i);
          if (isJsonOmitted(item)) {
            totalLeafCount++;
            emptyLeafCount++;
            totalBytes += 4;
            hash = fnvStep(hash, 1);
            continue;
          }
          const child = scanNode(item, depth + 1, childPath, hotspot, ancestors, true, true);
          totalBytes += child.bytes;
          hash = fnvStep(hash, child.hash);
          if (child.hasCycle) hasCycle = true;
        }

        if (
          node.length > AUDIT_THRESHOLDS.LARGE_ARRAY_COUNT ||
          (node.length > AUDIT_THRESHOLDS.LARGE_ARRAY_MEDIUM_COUNT &&
            totalBytes > AUDIT_THRESHOLDS.LARGE_ARRAY_MEDIUM_BYTES)
        ) {
          largeArrays.push({
            length: node.length,
            bytes: totalBytes,
            path,
            hotspot,
          });
        }
      }
    } else {
      hash = fnvStep(FNV_OFFSET, 5);
      const keys = Object.keys(node);
      hash = fnvStep(hash, keys.length);
      let written = 0;
      for (let i = 0; i < keys.length; i++) {
        if (visitedNodes >= MAX_VISITED_NODES) {
          hasCycle = true;
          break;
        }
        const key = keys[i];
        const propVal = node[key];
        if (isJsonOmitted(propVal)) continue;

        const childPath = formatPropPath(path, key);
        const child = scanNode(propVal, depth + 1, childPath, hotspot, ancestors, true, true);
        if (written > 0) totalBytes += 1;
        written++;
        const keyBytes = key.length + 2;
        totalBytes += keyBytes + 1 + child.bytes;
        hash = hashString(key, hash);
        hash = fnvStep(hash, child.hash);
        if (child.hasCycle) hasCycle = true;
      }

      if (written === 0 && !hasCycle && inContainer) {
        totalLeafCount++;
        emptyLeafCount++;
      }
    }

    ancestors.delete(node);

    if (canBeDuplicate && !hasCycle && totalBytes >= AUDIT_THRESHOLDS.DUPLICATE_MIN_BYTES) {
      recordDuplicateCandidate(
        Array.isArray(node) ? 'array' : 'object',
        totalBytes,
        hash,
        node,
        path,
        hotspot
      );
    }

    return { bytes: totalBytes, hash, hasCycle };
  };

  if (isAppRouter && Array.isArray(pageData) && pageData.length > 0) {
    const ancestors = new Set([pageData]);
    let sumBytes = 2; // []
    for (let i = 0; i < pageData.length; i++) {
      if (visitedNodes >= MAX_VISITED_NODES) break;
      const chunk = pageData[i];
      const hotspot = getChunkHotspot(chunk, i);
      const payload = getChunkPayload(chunk);
      const res = scanNode(payload, 0, hotspot.label, hotspot, ancestors, true, false);
      const chunkBytes = res.bytes + computeChunkWrapperOverhead(chunk);
      if (i > 0) sumBytes += 1;
      sumBytes += chunkBytes;
      topLevelEntries.push({
        label: hotspot.label,
        bytes: chunkBytes,
        hotspot,
      });
    }
    computedRootBytes = sumBytes;
  } else if (!isAppRouter && isPlainObject(pageData)) {
    const hasPageProps =
      isPlainObject(pageData.pageProps) && Object.keys(pageData.pageProps).length > 0;
    const ancestors = new Set([pageData]);

    if (hasPageProps) {
      ancestors.add(pageData.pageProps);
      let sumBytes = 2;
      const rootKeys = Object.keys(pageData);
      let writtenRoot = 0;
      for (let i = 0; i < rootKeys.length; i++) {
        if (visitedNodes >= MAX_VISITED_NODES) break;
        const rootKey = rootKeys[i];
        const rootVal = pageData[rootKey];
        if (isJsonOmitted(rootVal)) continue;

        if (rootKey === 'pageProps') {
          const propKeys = Object.keys(rootVal);
          let propsBytes = 2;
          let writtenProps = 0;
          for (let j = 0; j < propKeys.length; j++) {
            if (visitedNodes >= MAX_VISITED_NODES) break;
            const propKey = propKeys[j];
            const propVal = rootVal[propKey];
            if (isJsonOmitted(propVal)) continue;
            const propPath = formatPropPath('pageProps', propKey);
            const hotspot = { key: propKey, path: propPath };
            const res = scanNode(propVal, 2, propPath, hotspot, ancestors, true, true);
            if (writtenProps > 0) propsBytes += 1;
            writtenProps++;
            propsBytes += propKey.length + 3 + res.bytes;
            topLevelEntries.push({
              label: propPath,
              bytes: res.bytes,
              hotspot,
            });
          }
          if (writtenRoot > 0) sumBytes += 1;
          writtenRoot++;
          sumBytes += rootKey.length + 3 + propsBytes;
        } else {
          const rootPath = formatPropPath('', rootKey);
          const hotspot = { key: rootKey, path: rootPath };
          const res = scanNode(rootVal, 1, rootPath, hotspot, ancestors, true, true);
          if (writtenRoot > 0) sumBytes += 1;
          writtenRoot++;
          sumBytes += rootKey.length + 3 + res.bytes;
        }
      }
      computedRootBytes = sumBytes;
    } else {
      const rootKeys = Object.keys(pageData);
      let sumBytes = 2;
      let writtenRoot = 0;
      for (let i = 0; i < rootKeys.length; i++) {
        if (visitedNodes >= MAX_VISITED_NODES) break;
        const rootKey = rootKeys[i];
        const rootVal = pageData[rootKey];
        if (isJsonOmitted(rootVal)) continue;
        const rootPath = formatPropPath('', rootKey);
        const hotspot = { key: rootKey, path: rootPath };
        const res = scanNode(rootVal, 1, rootPath, hotspot, ancestors, true, true);
        if (writtenRoot > 0) sumBytes += 1;
        writtenRoot++;
        sumBytes += rootKey.length + 3 + res.bytes;
        topLevelEntries.push({
          label: rootPath,
          bytes: res.bytes,
          hotspot,
        });
      }
      computedRootBytes = sumBytes;
    }
  } else if (pageData && typeof pageData === 'object') {
    const res = scanNode(pageData, 0, '', null, new Set(), false, null, false);
    computedRootBytes = res.bytes;
  }

  let effectiveSummary = flightSummary;
  if (isAppRouter && effectiveSummary == null && Array.isArray(pageData)) {
    try {
      effectiveSummary = summarizeFlightData(pageData);
    } catch {
      effectiveSummary = null;
    }
  }

  const effectiveTotalSize =
    typeof totalSize === 'number' && Number.isFinite(totalSize) && totalSize >= 0
      ? totalSize
      : typeof effectiveSummary?.totalSize === 'number' &&
          Number.isFinite(effectiveSummary.totalSize) &&
          effectiveSummary.totalSize >= 0
        ? effectiveSummary.totalSize
        : computedRootBytes;

  const clientModuleCount =
    isAppRouter && Array.isArray(effectiveSummary?.clientModules)
      ? effectiveSummary.clientModules.length
      : 0;

  const totalChunksCount =
    isAppRouter &&
    typeof effectiveSummary?.totalChunks === 'number' &&
    Number.isFinite(effectiveSummary.totalChunks)
      ? effectiveSummary.totalChunks
      : isAppRouter && Array.isArray(pageData)
        ? pageData.length
        : 0;

  // Rule 1: oversized-payload (both routers)
  if (effectiveTotalSize > AUDIT_THRESHOLDS.OVERSIZED_WARN_BYTES) {
    const isCritical = effectiveTotalSize > AUDIT_THRESHOLDS.OVERSIZED_CRITICAL_BYTES;
    findings.push({
      id: 'oversized-payload',
      category: CHECK_CATEGORY_BY_ID['oversized-payload'],
      severity: isCritical ? 'critical' : 'warn',
      title: isCritical ? 'Critically oversized payload' : 'Oversized payload',
      detail: `Total payload is ${formatSize(effectiveTotalSize)} (Next.js threshold is 128 Kb). Trim unused server props or paginate large datasets.`,
      tip: 'Trim unused server props, paginate large lists, or fetch secondary data lazily on the client.',
      bytes: effectiveTotalSize,
    });
  }

  // Rule 2: giant-inline-string (both routers, top 3)
  if (giantStrings.length > 0) {
    giantStrings
      .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.bytes - a.bytes)
      .slice(0, AUDIT_THRESHOLDS.MAX_GIANT_STRING_FINDINGS)
      .forEach((item) => {
        const location = truncatePath(item.path) || item.hotspot?.label || 'payload';
        const finding = {
          id: 'giant-inline-string',
          category: CHECK_CATEGORY_BY_ID['giant-inline-string'],
          severity: item.severity,
          title: item.title,
          detail: `At ${location} — ${item.advice}`,
          tip: item.tip,
          bytes: item.bytes,
        };
        if (item.hotspot) {
          finding.hotspot = item.hotspot;
        }
        findings.push(finding);
      });
  }

  // Rule 3: duplicate-payload (both routers, top 2)
  const verifiedDuplicates = [];
  let verifiedBucketCount = 0;

  for (const bucket of duplicateBuckets.values()) {
    if (bucket.length < 2) continue;
    if (verifiedBucketCount >= MAX_DUPLICATE_BUCKETS_VERIFIED) break;
    verifiedBucketCount++;

    const exactGroups = new Map();
    for (let i = 0; i < bucket.length; i++) {
      const candidate = bucket[i];
      const exactKey =
        candidate.kind === 'string' ? candidate.value : safeStringifyBounded(candidate.value);
      if (exactKey === null) continue;

      let group = exactGroups.get(exactKey);
      if (!group) {
        group = {
          kind: candidate.kind,
          bytes: candidate.kind === 'string' ? candidate.bytes : getUtf8ByteLength(exactKey),
          occurrences: [],
        };
        exactGroups.set(exactKey, group);
      }
      group.occurrences.push(candidate);
    }

    for (const group of exactGroups.values()) {
      if (group.occurrences.length < 2 || group.bytes < AUDIT_THRESHOLDS.DUPLICATE_MIN_BYTES) {
        continue;
      }
      const count = group.occurrences.length;
      verifiedDuplicates.push({
        kind: group.kind,
        count,
        itemBytes: group.bytes,
        wastedBytes: (count - 1) * group.bytes,
        first: group.occurrences[0],
        paths: group.occurrences.map((o) => o.path),
      });
    }
  }

  if (verifiedDuplicates.length > 0) {
    // Suppress nested duplicate candidates whose every occurrence lies inside a larger duplicate parent.
    verifiedDuplicates.sort((a, b) => b.wastedBytes - a.wastedBytes || b.itemBytes - a.itemBytes);
    const deduped = [];
    for (let i = 0; i < verifiedDuplicates.length; i++) {
      const candidate = verifiedDuplicates[i];
      const isNestedInsideKept = deduped.some((kept) =>
        candidate.paths.every((candPath) =>
          kept.paths.some((keptPath) => isDescendantPath(candPath, keptPath))
        )
      );
      if (!isNestedInsideKept) {
        deduped.push(candidate);
      }
      if (deduped.length >= AUDIT_THRESHOLDS.MAX_DUPLICATE_FINDINGS) {
        break;
      }
    }

    deduped.forEach((dup) => {
      const firstLocation = truncatePath(dup.first.path) || dup.first.hotspot?.label || 'payload';
      const kindLabel = dup.kind === 'string' ? 'string' : 'object/array';
      const finding = {
        id: 'duplicate-payload',
        category: CHECK_CATEGORY_BY_ID['duplicate-payload'],
        severity: 'warn',
        title: dup.kind === 'string' ? 'Duplicate large string' : 'Duplicate serialized payload',
        detail: `Identical ${formatSize(dup.itemBytes)} ${kindLabel} repeated ${dup.count}× (${formatSize(dup.wastedBytes)} wasted), first at ${firstLocation}.`,
        tip: 'Normalize shared entities by ID or lift common data so it is serialized once.',
        bytes: dup.wastedBytes,
      };
      if (dup.first.hotspot) {
        finding.hotspot = dup.first.hotspot;
      }
      findings.push(finding);
    });
  }

  // Rule 4: dominant-hotspot (both routers)
  if (
    effectiveTotalSize > AUDIT_THRESHOLDS.DOMINANT_MIN_TOTAL_BYTES &&
    topLevelEntries.length > 0
  ) {
    let largest = topLevelEntries[0];
    for (let i = 1; i < topLevelEntries.length; i++) {
      if (topLevelEntries[i].bytes > largest.bytes) {
        largest = topLevelEntries[i];
      }
    }

    const rawPercent = (largest.bytes / effectiveTotalSize) * 100;
    if (rawPercent > AUDIT_THRESHOLDS.DOMINANT_INFO_PERCENT) {
      const displayPercent = Math.min(100, Number(rawPercent.toFixed(1)));
      const severity = rawPercent > AUDIT_THRESHOLDS.DOMINANT_WARN_PERCENT ? 'warn' : 'info';
      const finding = {
        id: 'dominant-hotspot',
        category: CHECK_CATEGORY_BY_ID['dominant-hotspot'],
        severity,
        title: isAppRouter ? 'Dominant Flight chunk' : 'Dominant payload prop',
        detail: `${largest.label} accounts for ${displayPercent}% of total payload. Trim or lazy-load this branch.`,
        tip: 'Split, trim, or lazy-load this branch so a single prop or chunk does not dominate hydration.',
        bytes: largest.bytes,
      };
      if (largest.hotspot) {
        finding.hotspot = largest.hotspot;
      }
      findings.push(finding);
    }
  }

  // Rule 5: high-client-modules (App Router only)
  if (isAppRouter && clientModuleCount > AUDIT_THRESHOLDS.CLIENT_MODULES_WARN_COUNT) {
    const isCritical = clientModuleCount > AUDIT_THRESHOLDS.CLIENT_MODULES_CRITICAL_COUNT;
    findings.push({
      id: 'high-client-modules',
      category: CHECK_CATEGORY_BY_ID['high-client-modules'],
      severity: isCritical ? 'critical' : 'warn',
      title: isCritical ? 'Excessive client modules' : 'High client module count',
      detail: `${clientModuleCount} 'use client' modules hydrated on this page. Push 'use client' boundaries down to leaf components.`,
      tip: "Move 'use client' directives down to small interactive leaf components and keep parent layouts on the server.",
    });
  }

  // Rule 6: deep-nesting (both routers)
  if (maxDepth > AUDIT_THRESHOLDS.DEEP_NESTING_DEPTH) {
    const location = truncatePath(deepestPath) || deepestHotspot?.label || 'payload';
    const finding = {
      id: 'deep-nesting',
      category: CHECK_CATEGORY_BY_ID['deep-nesting'],
      severity: 'info',
      title: 'Deeply nested payload',
      detail: `Nesting reaches ${maxDepth} levels at ${location}. Flatten deeply nested data to simplify serialization and hydration.`,
      tip: 'Flatten deeply nested objects and arrays into simpler structures before passing them to components.',
    };
    if (deepestHotspot) {
      finding.hotspot = deepestHotspot;
    }
    findings.push(finding);
  }

  // Rule 7: large-unpaginated-array (both routers, warn, top 2)
  if (largeArrays.length > 0) {
    largeArrays.sort((a, b) => b.bytes - a.bytes || b.length - a.length);
    const keptArrays = [];
    for (let i = 0; i < largeArrays.length; i++) {
      const candidate = largeArrays[i];
      const isNestedInsideKept = keptArrays.some((kept) =>
        isDescendantPath(candidate.path, kept.path)
      );
      if (!isNestedInsideKept) {
        keptArrays.push(candidate);
      }
      if (keptArrays.length >= AUDIT_THRESHOLDS.MAX_LARGE_ARRAY_FINDINGS) {
        break;
      }
    }

    keptArrays.forEach((arr) => {
      const location = truncatePath(arr.path) || arr.hotspot?.label || 'payload';
      const finding = {
        id: 'large-unpaginated-array',
        category: CHECK_CATEGORY_BY_ID['large-unpaginated-array'],
        severity: 'warn',
        title: 'Large unpaginated array',
        detail: `Array with ${arr.length} items (${formatSize(arr.bytes)}) at ${location}.`,
        tip: 'Paginate, cap, or stream large collections on the server before serializing them to the client.',
        bytes: arr.bytes,
      };
      if (arr.hotspot) {
        finding.hotspot = arr.hotspot;
      }
      findings.push(finding);
    });
  }

  // Rule 9: null-empty-bloat (both routers, info)
  const emptyLeafRatio = totalLeafCount > 0 ? emptyLeafCount / totalLeafCount : 0;
  if (
    effectiveTotalSize > AUDIT_THRESHOLDS.NULL_EMPTY_MIN_TOTAL_BYTES &&
    totalLeafCount >= AUDIT_THRESHOLDS.NULL_EMPTY_MIN_LEAVES &&
    emptyLeafRatio > AUDIT_THRESHOLDS.NULL_EMPTY_RATIO
  ) {
    const pct = Math.round(emptyLeafRatio * 100);
    findings.push({
      id: 'null-empty-bloat',
      category: CHECK_CATEGORY_BY_ID['null-empty-bloat'],
      severity: 'info',
      title: 'High ratio of null or empty fields',
      detail: `${pct}% of scanned leaf properties (${emptyLeafCount} of ${totalLeafCount}) are null, empty strings, or empty arrays/objects.`,
      tip: 'Use ORM select projections or DTO mappers to strip null and empty fields before serializing to the client.',
    });
  }

  // Rule 10: dev-mode-non-localhost (both routers, critical)
  if (insights?.env === 'development') {
    const nonLocalHost = parseNonLocalHttpHost(pageUrl);
    if (nonLocalHost) {
      findings.push({
        id: 'dev-mode-non-localhost',
        category: CHECK_CATEGORY_BY_ID['dev-mode-non-localhost'],
        severity: 'critical',
        title: 'Development mode on non-local host',
        detail: `Next.js development runtime is active on ${nonLocalHost}, exposing debug artifacts and unoptimized bundles.`,
        tip: 'Build and serve with `next build && next start` (NODE_ENV=production) on non-local hosts.',
      });
    }
  }

  // Rule 11: excessive-rsc-chunks (App Router only, warn / critical)
  if (isAppRouter && totalChunksCount > AUDIT_THRESHOLDS.RSC_CHUNKS_WARN_COUNT) {
    const isCritical = totalChunksCount > AUDIT_THRESHOLDS.RSC_CHUNKS_CRITICAL_COUNT;
    findings.push({
      id: 'excessive-rsc-chunks',
      category: CHECK_CATEGORY_BY_ID['excessive-rsc-chunks'],
      severity: isCritical ? 'critical' : 'warn',
      title: isCritical ? 'Excessive RSC Flight chunks' : 'High RSC Flight chunk count',
      detail: `${totalChunksCount} RSC Flight chunks streamed on this page (threshold: ${AUDIT_THRESHOLDS.RSC_CHUNKS_WARN_COUNT} warn, ${AUDIT_THRESHOLDS.RSC_CHUNKS_CRITICAL_COUNT} critical).`,
      tip: 'Consolidate overly granular Suspense boundaries or repeated tiny client islands to reduce Flight stream fragmentation.',
    });
  }

  findings.sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || (b.bytes || 0) - (a.bytes || 0)
  );

  const counts = { critical: 0, warn: 0, info: 0 };
  const findingsByRule = new Map();
  for (let i = 0; i < findings.length; i++) {
    const finding = findings[i];
    counts[finding.severity]++;
    let list = findingsByRule.get(finding.id);
    if (!list) {
      list = [];
      findingsByRule.set(finding.id, list);
    }
    list.push(finding);
  }

  const getPassSummary = (id) => {
    switch (id) {
      case 'dev-mode-non-localhost':
        return 'Development mode is not exposed on a non-local host';
      case 'oversized-payload':
        return effectiveTotalSize > 0
          ? `Total payload is ${formatSize(effectiveTotalSize)} (under 128 Kb)`
          : 'Total payload within 128 Kb budget';
      case 'giant-inline-string':
        return 'No oversized Base64 images, inline SVGs, or HTML/text blobs';
      case 'duplicate-payload':
        return 'No repeated >= 2 Kb strings or serialized blocks';
      case 'dominant-hotspot':
        return 'No single prop or chunk dominates the payload';
      case 'large-unpaginated-array':
        return 'No arrays over 100 items or 50 items / 25 Kb';
      case 'high-client-modules':
        return `${clientModuleCount} 'use client' ${clientModuleCount === 1 ? 'module' : 'modules'} hydrated (threshold: 25)`;
      case 'excessive-rsc-chunks':
        return `${totalChunksCount} Flight ${totalChunksCount === 1 ? 'chunk' : 'chunks'} streamed (threshold: 150)`;
      case 'deep-nesting':
        return maxDepth > 0
          ? `Max nesting depth is ${maxDepth} levels (threshold: 14)`
          : 'Nesting depth within 14 levels';
      case 'null-empty-bloat':
        return 'Null and empty values within healthy proportion';
      default:
        return 'Check passed';
    }
  };

  const applicableDefs = CHECK_DEFINITIONS.filter((def) => isAppRouter || !def.appOnly);
  const checks = applicableDefs.map((def) => {
    const ruleFindings = findingsByRule.get(def.id) || [];
    if (ruleFindings.length === 0) {
      return {
        id: def.id,
        label: def.label,
        category: def.category,
        status: 'pass',
        findingCount: 0,
        summary: getPassSummary(def.id),
      };
    }

    let worstSeverity = ruleFindings[0].severity;
    for (let i = 1; i < ruleFindings.length; i++) {
      if (SEVERITY_RANK[ruleFindings[i].severity] < SEVERITY_RANK[worstSeverity]) {
        worstSeverity = ruleFindings[i].severity;
      }
    }

    return {
      id: def.id,
      label: def.label,
      category: def.category,
      status: worstSeverity,
      findingCount: ruleFindings.length,
      summary:
        ruleFindings.length === 1
          ? ruleFindings[0].title
          : `${ruleFindings.length} findings · ${ruleFindings[0].title}`,
    };
  });

  const totalChecks = checks.length;
  const passedCount = checks.filter((c) => c.status === 'pass').length;
  const score = counts.critical > 0 ? 'critical' : counts.warn > 0 ? 'warn' : 'good';

  return {
    score,
    counts,
    findings,
    totalChecks,
    passedCount,
    checks,
  };
}
