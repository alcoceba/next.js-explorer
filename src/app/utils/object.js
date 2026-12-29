const textEncoder = new TextEncoder();
const sizeCache = new WeakMap();
const NULL_BYTES = 4; // UTF-8 byte length of "null"

const encodedJsonLength = (value) => {
  try {
    const serialized = JSON.stringify(value);
    return serialized === undefined ? null : textEncoder.encode(serialized).length;
  } catch {
    return null;
  }
};

const isJsonOmitted = (value) =>
  value === undefined || typeof value === 'function' || typeof value === 'symbol';

const computeJsonByteSize = (value, visiting = new Set()) => {
  if (value === null || typeof value !== 'object') {
    return encodedJsonLength(value);
  }

  const cached = sizeCache.get(value);
  if (cached !== undefined) {
    return cached;
  }

  if (visiting.has(value)) {
    return 0;
  }

  if (
    typeof value.toJSON === 'function' ||
    value instanceof String ||
    value instanceof Number ||
    value instanceof Boolean
  ) {
    const size = encodedJsonLength(value);
    sizeCache.set(value, size);
    return size;
  }

  visiting.add(value);
  let size = 2; // [] or {}

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      if (i > 0) size += 1;
      const item = value[i];
      const itemSize = isJsonOmitted(item) ? null : computeJsonByteSize(item, visiting);
      size += itemSize === null ? NULL_BYTES : itemSize;
    }
  } else {
    const entries = Object.entries(value);
    let written = 0;
    for (let i = 0; i < entries.length; i++) {
      const [key, propValue] = entries[i];
      if (isJsonOmitted(propValue)) continue;
      const propSize = computeJsonByteSize(propValue, visiting);
      if (propSize === null) continue;
      if (written > 0) size += 1;
      written++;
      size += encodedJsonLength(key) + 1 + propSize;
    }
  }

  visiting.delete(value);
  sizeCache.set(value, size);
  return size;
};

export const getObjSize = (obj) => obj && computeJsonByteSize(obj);

export const getValueByteSize = (value) => computeJsonByteSize(value) ?? 0;

export const formatSize = (size) =>
  size < 1000 ? `${size} bytes` : `${(size / 1000).toFixed(1)} Kb`;

const IDENTIFIER_REGEX = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

const formatPropPath = (prefix, key) => {
  if (IDENTIFIER_REGEX.test(key)) {
    return prefix ? `${prefix}.${key}` : key;
  }
  const bracket = `[${JSON.stringify(key)}]`;
  return prefix ? `${prefix}${bracket}` : bracket;
};

export const getLargestProps = (data, limit = 5) => {
  if (!data || typeof data !== 'object' || Array.isArray(data) || limit <= 0) {
    return [];
  }

  const hasPageProps =
    data.pageProps !== null &&
    typeof data.pageProps === 'object' &&
    !Array.isArray(data.pageProps) &&
    Object.keys(data.pageProps).length > 0;
  const target = hasPageProps ? data.pageProps : data;
  const prefix = hasPageProps ? 'pageProps' : '';

  const totalSize = getValueByteSize(data);
  const entries = Object.entries(target);
  if (entries.length === 0) return [];

  return entries
    .map(([key, value]) => {
      const bytes = getValueByteSize(value);
      const percentage =
        totalSize > 0 ? Math.min(100, Number(((bytes / totalSize) * 100).toFixed(1))) : 0;
      return {
        key,
        path: formatPropPath(prefix, key),
        bytes,
        percentage,
      };
    })
    .sort(
      (a, b) =>
        b.bytes - a.bytes ||
        a.key.localeCompare(b.key, undefined, { sensitivity: 'base' }) ||
        a.key.localeCompare(b.key)
    )
    .slice(0, limit);
};

export const getObjKeysCount = (obj) => obj && (JSON.stringify(obj).match(/[^\\]":/g) || []).length;

export const isObjectAndNotEmpty = (v) => {
  if (v === null) return false;
  if (typeof v !== 'object') return false;
  if (Object.keys(v).length === 0) return false;
  return true;
};

export const exportJson = (obj, space) => {
  const data = JSON.stringify(obj, null, space);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const element = document.createElement('a');
  element.href = url;
  element.download = `nextPageData_${Date.now()}.json`;
  document.body.appendChild(element);
  element.click();
  element.remove();
  setTimeout(() => {
    URL.revokeObjectURL?.(url);
  }, 1000);
};
