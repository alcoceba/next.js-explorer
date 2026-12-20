export const APP_ID = 'nextjs-explorer';
export const ALLOWED_RATINGS = Object.freeze(['great', 'good', 'okay', 'bad']);
export const ALLOWED_BROWSERS = Object.freeze(['chrome', 'firefox']);
export const ALLOWED_KEYS = Object.freeze(['rating', 'version', 'browser']);
export const VERSION_REGEX = /^\d{1,2}\.\d{1,2}\.\d{1,2}$/;
export const MONTH_REGEX = /^\d{4}-\d{2}$/;
export const MAX_BODY_BYTES = 256;
export const MAX_STATS_KV_KEYS = 45;
const KV_READ_BATCH_SIZE = 15;

export const CORS_HEADERS = Object.freeze({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
});

const ALLOWED_RATING_SET = new Set(ALLOWED_RATINGS);
const ALLOWED_BROWSER_SET = new Set(ALLOWED_BROWSERS);
const ALLOWED_KEY_SET = new Set(ALLOWED_KEYS);

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

function createEmptyCounts() {
  return {
    great: 0,
    good: 0,
    okay: 0,
    bad: 0,
    total: 0,
  };
}

export function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const aBytes = textEncoder.encode(a);
  const bBytes = textEncoder.encode(b);
  const maxLength = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;

  for (let i = 0; i < maxLength; i += 1) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }

  return diff === 0;
}

export function formatUtcMonth(date = new Date()) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function buildCounterKeys({ rating, version, browser }, date = new Date(), appId = APP_ID) {
  const yyyyMm = formatUtcMonth(date);
  return {
    versionKey: `v1:${appId}:${version}:${browser}:${rating}`,
    monthKey: `v1:${appId}:month:${yyyyMm}:${rating}`,
  };
}

export function validateVotePayload(payload) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, error: 'Payload must be a JSON object' };
  }

  const keys = Object.keys(payload);
  for (const key of keys) {
    if (!ALLOWED_KEY_SET.has(key)) {
      return { ok: false, error: `Unknown field: ${key}` };
    }
  }

  if (keys.length !== ALLOWED_KEYS.length) {
    return { ok: false, error: 'Missing required fields' };
  }

  const { rating, version, browser } = payload;

  if (typeof rating !== 'string' || !ALLOWED_RATING_SET.has(rating)) {
    return { ok: false, error: 'Invalid rating' };
  }

  if (typeof version !== 'string' || !VERSION_REGEX.test(version)) {
    return { ok: false, error: 'Invalid version' };
  }

  if (typeof browser !== 'string' || !ALLOWED_BROWSER_SET.has(browser)) {
    return { ok: false, error: 'Invalid browser' };
  }

  return {
    ok: true,
    value: { rating, version, browser },
  };
}

export async function readLimitedBody(request, maxBytes = MAX_BODY_BYTES) {
  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return { ok: false, status: 413, error: 'Payload too large' };
    }
  }

  if (!request.body) {
    return { ok: true, text: '' };
  }

  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { ok: false, status: 413, error: 'Payload too large' };
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return { ok: true, text: textDecoder.decode(combined) };
  } catch {
    return { ok: false, status: 400, error: 'Invalid UTF-8 body' };
  }
}

export async function incrementCounter(kv, key) {
  const raw = await kv.get(key);
  const current = raw === null || raw === undefined ? 0 : Number.parseInt(raw, 10);
  const next = Number.isFinite(current) && current >= 0 ? current + 1 : 1;
  await kv.put(key, String(next));
  return next;
}

export function aggregateStats(entries, appId = APP_ID) {
  const totals = createEmptyCounts();
  const byVersionMap = new Map();
  const byMonthMap = new Map();

  for (const [key, rawValue] of entries) {
    const count = Number.parseInt(rawValue, 10);
    if (!Number.isFinite(count) || count <= 0) {
      continue;
    }

    const parts = key.split(':');
    if (parts.length !== 5 || parts[0] !== 'v1' || parts[1] !== appId) {
      continue;
    }

    if (parts[2] === 'month') {
      const [, , , month, rating] = parts;
      if (!MONTH_REGEX.test(month) || !ALLOWED_RATING_SET.has(rating)) {
        continue;
      }

      if (!byMonthMap.has(month)) {
        byMonthMap.set(month, createEmptyCounts());
      }
      const monthCounts = byMonthMap.get(month);
      monthCounts[rating] += count;
      monthCounts.total += count;
      continue;
    }

    const [, , version, browser, rating] = parts;
    if (
      !VERSION_REGEX.test(version) ||
      !ALLOWED_BROWSER_SET.has(browser) ||
      !ALLOWED_RATING_SET.has(rating)
    ) {
      continue;
    }

    totals[rating] += count;
    totals.total += count;

    if (!byVersionMap.has(version)) {
      byVersionMap.set(version, { total: 0 });
    }
    const versionEntry = byVersionMap.get(version);
    if (!versionEntry[browser]) {
      versionEntry[browser] = createEmptyCounts();
    }
    versionEntry[browser][rating] += count;
    versionEntry[browser].total += count;
    versionEntry.total += count;
  }

  const byVersion = {};
  for (const version of [...byVersionMap.keys()].sort()) {
    byVersion[version] = byVersionMap.get(version);
  }

  const byMonth = {};
  for (const month of [...byMonthMap.keys()].sort()) {
    byMonth[month] = byMonthMap.get(month);
  }

  return { app: appId, totals, byVersion, byMonth };
}

export async function collectStats(kv, appId = APP_ID, { maxKeys = MAX_STATS_KV_KEYS } = {}) {
  const entries = [];
  const prefix = `v1:${appId}:`;
  let cursor;
  let listComplete = false;
  let truncated = false;
  let readCount = 0;

  while (!listComplete && readCount < maxKeys) {
    const page = await kv.list(cursor ? { prefix, cursor } : { prefix });
    const keys = page?.keys ?? [];
    const remainingBudget = maxKeys - readCount;
    const keysToRead = keys.slice(0, remainingBudget);

    if (keys.length > remainingBudget) {
      truncated = true;
    }

    for (let offset = 0; offset < keysToRead.length; offset += KV_READ_BATCH_SIZE) {
      const batch = keysToRead.slice(offset, offset + KV_READ_BATCH_SIZE);
      const values = await Promise.all(batch.map((entry) => kv.get(entry.name)));
      for (let i = 0; i < batch.length; i += 1) {
        if (values[i] !== null && values[i] !== undefined) {
          entries.push([batch[i].name, values[i]]);
        }
      }
      readCount += batch.length;
    }

    listComplete = page?.list_complete !== false;
    cursor = page?.cursor;
    if (!listComplete && readCount >= maxKeys) {
      truncated = true;
      break;
    }
    if (!listComplete && !cursor) {
      break;
    }
  }

  const stats = aggregateStats(entries, appId);
  return truncated ? { ...stats, truncated: true } : stats;
}

function isJsonContentType(request) {
  const header = request.headers.get('Content-Type');
  if (!header) {
    return false;
  }
  const mediaType = header.split(';')[0].trim().toLowerCase();
  return mediaType === 'application/json';
}

async function handleVote(request, env) {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: CORS_HEADERS,
    });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, 405, {
      ...CORS_HEADERS,
      Allow: 'POST, OPTIONS',
    });
  }

  const bodyResult = await readLimitedBody(request, MAX_BODY_BYTES);
  if (!bodyResult.ok) {
    return jsonResponse({ ok: false, error: bodyResult.error }, bodyResult.status, CORS_HEADERS);
  }

  if (!isJsonContentType(request)) {
    return jsonResponse(
      { ok: false, error: 'Content-Type must be application/json' },
      400,
      CORS_HEADERS
    );
  }

  let parsed;
  try {
    parsed = JSON.parse(bodyResult.text);
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON body' }, 400, CORS_HEADERS);
  }

  const validation = validateVotePayload(parsed);
  if (!validation.ok) {
    return jsonResponse({ ok: false, error: validation.error }, 400, CORS_HEADERS);
  }

  if (!env?.FEEDBACK_KV) {
    return jsonResponse({ ok: false, error: 'Storage not configured' }, 503, CORS_HEADERS);
  }

  const { versionKey, monthKey } = buildCounterKeys(validation.value);
  await Promise.all([
    incrementCounter(env.FEEDBACK_KV, versionKey),
    incrementCounter(env.FEEDBACK_KV, monthKey),
  ]);

  return jsonResponse({ ok: true }, 200, CORS_HEADERS);
}

async function handleStats(request, env) {
  if (request.method !== 'GET') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, 405, {
      Allow: 'GET',
    });
  }

  const adminToken = env?.ADMIN_TOKEN;
  if (typeof adminToken !== 'string' || adminToken.length === 0) {
    return jsonResponse({ ok: false, error: 'Admin token not configured' }, 503);
  }

  const authHeader = request.headers.get('Authorization') ?? '';
  const bearerPrefix = 'Bearer ';
  const providedToken = authHeader.startsWith(bearerPrefix)
    ? authHeader.slice(bearerPrefix.length)
    : '';

  if (providedToken.length === 0 || !constantTimeEqual(providedToken, adminToken)) {
    return jsonResponse({ ok: false, error: 'Unauthorized' }, 401, {
      'WWW-Authenticate': 'Bearer',
    });
  }

  if (!env?.FEEDBACK_KV) {
    return jsonResponse({ ok: false, error: 'Storage not configured' }, 503);
  }

  const stats = await collectStats(env.FEEDBACK_KV);
  return jsonResponse(stats, 200);
}

function handleHealth(request) {
  if (request.method !== 'GET') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, 405, {
      Allow: 'GET',
    });
  }

  return jsonResponse({ ok: true }, 200);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (pathname === '/vote') {
      return handleVote(request, env);
    }

    if (pathname === '/health') {
      return handleHealth(request);
    }

    if (pathname === '/stats') {
      return handleStats(request, env);
    }

    return jsonResponse({ ok: false, error: 'Not found' }, 404);
  },
};
