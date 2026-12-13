const textEncoder = new TextEncoder();
const sizeCache = new WeakMap();
const NULL_BYTES = 4; // UTF-8 byte length of "null"

const encodedJsonLength = (value) => {
  const serialized = JSON.stringify(value);
  return serialized === undefined ? null : textEncoder.encode(serialized).length;
};

const isJsonOmitted = (value) =>
  value === undefined || typeof value === 'function' || typeof value === 'symbol';

const computeJsonByteSize = (value) => {
  if (value === null || typeof value !== 'object') {
    return encodedJsonLength(value);
  }

  const cached = sizeCache.get(value);
  if (cached !== undefined) {
    return cached;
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

  let size = 2; // [] or {}

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      if (i > 0) size += 1;
      const item = value[i];
      const itemSize = isJsonOmitted(item) ? null : computeJsonByteSize(item);
      size += itemSize === null ? NULL_BYTES : itemSize;
    }
  } else {
    const entries = Object.entries(value);
    let written = 0;
    for (let i = 0; i < entries.length; i++) {
      const [key, propValue] = entries[i];
      if (isJsonOmitted(propValue)) continue;
      const propSize = computeJsonByteSize(propValue);
      if (propSize === null) continue;
      if (written > 0) size += 1;
      written++;
      size += encodedJsonLength(key) + 1 + propSize;
    }
  }

  sizeCache.set(value, size);
  return size;
};

export const getObjSize = (obj) => obj && computeJsonByteSize(obj);

export const formatSize = (size) =>
  size < 1000 ? `${size} bytes` : `${(size / 1000).toFixed(1)} Kb`;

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
