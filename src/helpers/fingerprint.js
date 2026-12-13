const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

const fnv1a32 = (input) => {
  let hash = FNV_OFFSET_BASIS;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

const safeStringify = (value) => {
  try {
    const serialized = JSON.stringify(value);
    return typeof serialized === 'string' ? serialized : String(value);
  } catch {
    try {
      const seen = new WeakSet();
      const serialized = JSON.stringify(value, (_key, current) => {
        if (typeof current === 'bigint') {
          return current.toString();
        }
        if (current && typeof current === 'object') {
          if (seen.has(current)) {
            return '[Circular]';
          }
          seen.add(current);
        }
        return current;
      });
      return typeof serialized === 'string' ? serialized : String(value);
    } catch {
      return '';
    }
  }
};

export const computeDataFingerprint = (rawAppData) => {
  if (!rawAppData || typeof rawAppData !== 'object') return null;

  const nextData = rawAppData.next?.data;
  if (nextData === null || nextData === undefined) return null;

  const router = typeof rawAppData.next?.router === 'string' ? rawAppData.next.router : '';
  const pageUrl = typeof rawAppData.page?.url === 'string' ? rawAppData.page.url : '';
  const nextVersion = typeof rawAppData.next?.v === 'string' ? rawAppData.next.v : '';
  const serializedData = safeStringify(nextData);
  const payload = `${router}\0${pageUrl}\0${nextVersion}\0${serializedData.length}\0${serializedData}`;

  return `${fnv1a32(payload)}:${serializedData.length}`;
};
