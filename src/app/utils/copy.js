export function serializeValueForCopy(value) {
  if (typeof value === 'string') return value;
  if (value !== null && typeof value === 'object') {
    try {
      const serialized = JSON.stringify(
        value,
        (_key, val) => (typeof val === 'bigint' ? val.toString() : val),
        2
      );
      return serialized ?? String(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

export async function copyToClipboard(value) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}
