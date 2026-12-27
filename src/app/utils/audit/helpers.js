import { DEFAULT_SIZE } from '../../../helpers/constants';

export const MAX_VISITED_NODES = 20000;
export const MAX_SCAN_DEPTH = 128;
export const MAX_DUPLICATE_BUCKETS_VERIFIED = 64;
export const MAX_SERIALIZE_NODES = 10000;
export const MAX_DETAIL_PATH_LENGTH = 110;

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

export const SEVERITY_RANK = {
  critical: 0,
  warn: 1,
  info: 2,
};

const IDENTIFIER_REGEX = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const BASE64_IMAGE_REGEX = /^\s*data:image\/[^;,\s]+;base64,/i;
const INLINE_SVG_REGEX = /<svg(?:\s|>|\/)/i;
const HTML_TAG_REGEX =
  /<(?:div|p|article|section|main|header|footer|nav|aside|table|thead|tbody|tr|td|th|ul|ol|li|span|a|img|h[1-6]|form|input|button|html|body|head|script|style|iframe|figure|blockquote|pre|code)\b[^>]*>/i;

export const CHECK_DEFINITIONS = [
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

export const CHECK_CATEGORY_BY_ID = Object.fromEntries(
  CHECK_DEFINITIONS.map((def) => [def.id, def.category])
);

const textEncoder = new TextEncoder();

export const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export const isJsonOmitted = (value) =>
  value === undefined || typeof value === 'function' || typeof value === 'symbol';

export const getUtf8ByteLength = (str) => textEncoder.encode(str).length;

export const formatPropPath = (prefix, key) => {
  const keyStr = String(key);
  if (IDENTIFIER_REGEX.test(keyStr)) {
    return prefix ? `${prefix}.${keyStr}` : keyStr;
  }
  const bracket = `[${JSON.stringify(keyStr)}]`;
  return prefix ? `${prefix}${bracket}` : bracket;
};

export const formatIndexPath = (prefix, index) => `${prefix}[${index}]`;

export const truncatePath = (path) => {
  if (typeof path !== 'string' || path.length <= MAX_DETAIL_PATH_LENGTH) {
    return path || '';
  }
  const head = Math.floor((MAX_DETAIL_PATH_LENGTH - 3) * 0.45);
  const tail = MAX_DETAIL_PATH_LENGTH - 3 - head;
  return `${path.slice(0, head)}...${path.slice(-tail)}`;
};

export const getChunkPayload = (chunk) => {
  if (!chunk || typeof chunk !== 'object') return chunk;
  if ('content' in chunk) return chunk.content;
  if ('value' in chunk) return chunk.value;
  if ('raw' in chunk) return chunk.raw;
  return chunk;
};

export const getChunkHotspot = (chunk, index) => {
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
export const FNV_OFFSET = 2166136261;
export const fnvStep = (hash, value) => Math.imul(hash ^ value, 16777619) >>> 0;

export const hashString = (str, seed = FNV_OFFSET) => {
  let h = fnvStep(seed, str.length);
  const len = str.length;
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

export const estimatePrimitiveJsonBytes = (value) => {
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

export const parseNonLocalHttpHost = (pageUrl) => {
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

export const classifyGiantString = (str, bytes) => {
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

export const safeStringifyBounded = (value, maxNodes = MAX_SERIALIZE_NODES) => {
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

export const isDescendantPath = (candidatePath, ancestorPath) => {
  if (!candidatePath || !ancestorPath || candidatePath.length <= ancestorPath.length) {
    return false;
  }
  if (!candidatePath.startsWith(ancestorPath)) {
    return false;
  }
  const nextChar = candidatePath[ancestorPath.length];
  return nextChar === '.' || nextChar === '[';
};

export const computeChunkWrapperOverhead = (chunk) => {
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
