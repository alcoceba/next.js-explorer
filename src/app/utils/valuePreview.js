const BASE64_IMAGE_REGEX =
  /^\s*(data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/=\s]+)$/i;
const INLINE_SVG_REGEX = /^\s*<svg(?:\s|>|\/)/i;
const JWT_REGEX = /^([A-Za-z0-9_-]{4,})\.([A-Za-z0-9_-]{4,})\.([A-Za-z0-9_-]{4,})$/;
const ISO_DATE_REGEX =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:?\d{2})?)$/;
const HTML_TAG_REGEX =
  /<(?:div|p|article|section|main|header|footer|nav|table|ul|ol|li|span|a|img|h[1-6]|form|script|style|iframe)\b[^>]*>/i;

const MIN_EPOCH_SEC = 946684800; // 2000-01-01
const MAX_EPOCH_SEC = 4102444800; // 2100-01-01
const MIN_EPOCH_MS = MIN_EPOCH_SEC * 1000;
const MAX_EPOCH_MS = MAX_EPOCH_SEC * 1000;
const LONG_TEXT_THRESHOLD = 240;
const MAX_PREVIEW_CHARS = 4000;

const decodeBase64UrlJson = (segment) => {
  try {
    const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(`${padded}${'='.repeat(padLen)}`);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const text = new TextDecoder('utf-8').decode(bytes);
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};

const formatDateMetadata = (date) => {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  return {
    iso: date.toISOString(),
    utc: date.toUTCString(),
    epochMs: date.getTime(),
  };
};

/**
 * Safely inspect a primitive JSON value to offer a contextual preview (image, SVG source,
 * unverified JWT decode, timestamp, or long HTML/text excerpt). Never returns executable HTML.
 */
export function detectValuePreview(value) {
  if (typeof value === 'number' && Number.isInteger(value)) {
    if (value >= MIN_EPOCH_MS && value <= MAX_EPOCH_MS) {
      const meta = formatDateMetadata(new Date(value));
      if (meta) {
        return { kind: 'timestamp', label: 'Epoch (ms)', ...meta };
      }
    } else if (value >= MIN_EPOCH_SEC && value <= MAX_EPOCH_SEC) {
      const meta = formatDateMetadata(new Date(value * 1000));
      if (meta) {
        return { kind: 'timestamp', label: 'Epoch (s)', ...meta };
      }
    }
    return null;
  }

  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const imgMatch = BASE64_IMAGE_REGEX.exec(trimmed);
  if (imgMatch) {
    const dataUrl = imgMatch[1].replace(/\s+/g, '');
    const mimeMatch = /^data:(image\/[a-z+]+);base64,/i.exec(dataUrl);
    return {
      kind: 'image',
      label: 'Image',
      mime: mimeMatch ? mimeMatch[1].toLowerCase() : 'image',
      bytes: value.length,
      dataUrl,
    };
  }

  if (INLINE_SVG_REGEX.test(trimmed)) {
    return {
      kind: 'svg',
      label: 'SVG',
      bytes: value.length,
      charCount: value.length,
      excerpt: value.slice(0, MAX_PREVIEW_CHARS),
      truncated: value.length > MAX_PREVIEW_CHARS,
    };
  }

  const jwtMatch = JWT_REGEX.exec(trimmed);
  if (jwtMatch) {
    const header = decodeBase64UrlJson(jwtMatch[1]);
    const payload = decodeBase64UrlJson(jwtMatch[2]);
    if (
      header &&
      payload &&
      (header.alg || header.typ || payload.sub || payload.exp || payload.iat)
    ) {
      const expDate =
        typeof payload.exp === 'number' && Number.isFinite(payload.exp)
          ? formatDateMetadata(new Date(payload.exp * 1000))
          : null;
      return {
        kind: 'jwt',
        label: 'JWT',
        header,
        payload,
        expiresAt: expDate?.iso || null,
      };
    }
  }

  if (ISO_DATE_REGEX.test(trimmed)) {
    const parsed = new Date(trimmed);
    const meta = formatDateMetadata(parsed);
    if (meta) {
      return { kind: 'timestamp', label: 'ISO Date', ...meta };
    }
  }

  if (value.length >= LONG_TEXT_THRESHOLD) {
    const isHtml = HTML_TAG_REGEX.test(trimmed);
    return {
      kind: 'text',
      label: isHtml ? 'HTML' : 'Text',
      bytes: value.length,
      charCount: value.length,
      excerpt: value.slice(0, MAX_PREVIEW_CHARS),
      truncated: value.length > MAX_PREVIEW_CHARS,
    };
  }

  return null;
}
