import { redactSensitiveUrl } from './mcp/security';

export const MAX_LIVE_EVENTS_PER_TAB = 50;
export const MAX_PENDING_REQUESTS = 200;
const PENDING_TTL_MS = 60000;
const MAX_BODY_PREVIEW_CHARS = 1600;
const MAX_PATHNAME_LENGTH = 200;
const MAX_HEADER_VALUE_LENGTH = 256;

const SENSITIVE_FIELD_REGEX =
  /(?:pass(?:word|wd)?|secret|token|auth|jwt|api[_-]?key|cookie|session|credential|cvv|cvc|ssn|credit|card)/i;

const ALLOWED_RESPONSE_HEADERS = new Set([
  'x-action-redirect',
  'x-action-revalidated',
  'x-nextjs-cache',
  'x-nextjs-prerender',
  'x-vercel-cache',
  'x-matched-path',
  'content-type',
  'cache-control',
  'server-timing',
]);

const textDecoder = new TextDecoder('utf-8', { fatal: false });

const truncate = (value, max) => {
  if (typeof value !== 'string') return '';
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
};

const extractPathname = (rawUrl) => {
  try {
    const parsed = new URL(rawUrl);
    return truncate(`${parsed.pathname}${parsed.search}` || '/', MAX_PATHNAME_LENGTH);
  } catch {
    return truncate(String(rawUrl || ''), MAX_PATHNAME_LENGTH);
  }
};

const findHeaderValue = (headers, targetName) => {
  if (!Array.isArray(headers)) return null;
  const lowerTarget = targetName.toLowerCase();
  for (let i = 0; i < headers.length; i++) {
    const header = headers[i];
    if (typeof header?.name === 'string' && header.name.toLowerCase() === lowerTarget) {
      return typeof header.value === 'string' ? header.value.trim() : '';
    }
  }
  return null;
};

const parseRouterStateTree = (rawHeader) => {
  if (typeof rawHeader !== 'string' || !rawHeader.trim()) return null;
  try {
    const decoded = decodeURIComponent(rawHeader.trim());
    const tree = JSON.parse(decoded);
    const segments = [];
    const walk = (node, depth = 0) => {
      if (!Array.isArray(node) || depth > 12 || segments.length >= 12) return;
      const seg = node[0];
      if (typeof seg === 'string' && seg && seg !== '__DEFAULT__' && seg !== '') {
        segments.push(seg);
      } else if (Array.isArray(seg) && typeof seg[0] === 'string' && typeof seg[1] === 'string') {
        segments.push(`${seg[0]}=${seg[1]}`);
      }
      const parallelRoutes = node[1];
      if (parallelRoutes && typeof parallelRoutes === 'object') {
        if (parallelRoutes.children) {
          walk(parallelRoutes.children, depth + 1);
        } else {
          const firstChild = Object.values(parallelRoutes)[0];
          if (firstChild) walk(firstChild, depth + 1);
        }
      }
    };
    walk(tree);
    return segments.length > 0 ? truncate(`/${segments.join('/')}`, 120) : '/';
  } catch {
    return null;
  }
};

const splitActionRedirect = (val) => {
  if (typeof val !== 'string' || !val.trim()) return { rawPath: '', mode: null };
  const trimmed = val.trim();
  const semiIdx = trimmed.lastIndexOf(';');
  if (semiIdx > 0) {
    const candidateMode = trimmed.slice(semiIdx + 1).toLowerCase();
    if (candidateMode === 'push' || candidateMode === 'replace') {
      return { rawPath: trimmed.slice(0, semiIdx), mode: candidateMode };
    }
  }
  return { rawPath: trimmed, mode: null };
};

const redactRedirectPath = (rawPath) => {
  if (!rawPath) return '';
  if (/^https?:\/\//i.test(rawPath)) {
    return redactSensitiveUrl(rawPath);
  }
  if (rawPath.startsWith('/')) {
    const redacted = redactSensitiveUrl(`https://placeholder.local${rawPath}`);
    return redacted.replace(/^https:\/\/placeholder\.local/, '');
  }
  return rawPath;
};

const redactRedirectTarget = (val) => {
  const { rawPath, mode } = splitActionRedirect(val);
  const safePath = redactRedirectPath(rawPath);
  if (!safePath) return '';
  return mode ? `${safePath};${mode}` : safePath;
};

const parseActionRedirect = (rawHeader) => {
  const { rawPath, mode } = splitActionRedirect(rawHeader);
  const safePath = truncate(redactRedirectPath(rawPath), MAX_HEADER_VALUE_LENGTH);
  return safePath ? { target: safePath, mode } : null;
};

const parseActionRevalidated = (rawHeader) => {
  if (typeof rawHeader !== 'string' || !rawHeader.trim()) return null;
  try {
    const parsed = JSON.parse(rawHeader.trim());
    if (!Array.isArray(parsed)) return { revalidated: true, paths: [], tagRevalidated: false };
    const paths = Array.isArray(parsed[0])
      ? parsed[0]
          .filter((p) => typeof p === 'string' && p.trim())
          .slice(0, 8)
          .map((p) => truncate(p, 80))
      : [];
    const tagRevalidated = Boolean(parsed[1]);
    const cookieRevalidated = Boolean(parsed[2]);
    return {
      revalidated: paths.length > 0 || tagRevalidated || cookieRevalidated,
      paths,
      tagRevalidated,
      cookieRevalidated,
    };
  } catch {
    return { revalidated: true, paths: [], tagRevalidated: false, cookieRevalidated: false };
  }
};

const parseServerTimingHeader = (rawHeader) => {
  if (typeof rawHeader !== 'string' || !rawHeader.trim()) return [];
  const entries = [];
  const parts = rawHeader.split(',');
  for (let i = 0; i < parts.length && entries.length < 6; i++) {
    const part = parts[i].trim();
    if (!part) continue;
    const tokens = part.split(';');
    const name = truncate(tokens[0].trim(), 40);
    if (!name) continue;
    let duration = null;
    for (let j = 1; j < tokens.length; j++) {
      const kv = tokens[j].trim();
      const durMatch = /^dur\s*=\s*([0-9.]+)/i.exec(kv);
      if (durMatch) {
        const num = Number(durMatch[1]);
        if (Number.isFinite(num) && num >= 0) {
          duration = Number(num.toFixed(1));
        }
      }
    }
    entries.push({ name, duration });
  }
  return entries;
};

const extractSafeResponseHeaders = (headers) => {
  const safe = {};
  if (!Array.isArray(headers)) return safe;
  for (let i = 0; i < headers.length; i++) {
    const header = headers[i];
    if (typeof header?.name !== 'string') continue;
    const lower = header.name.toLowerCase();
    if (!ALLOWED_RESPONSE_HEADERS.has(lower)) continue;
    const val = typeof header.value === 'string' ? header.value.trim() : '';
    if (val) {
      safe[lower] = truncate(
        lower === 'x-action-redirect' ? redactRedirectTarget(val) : val,
        MAX_HEADER_VALUE_LENGTH
      );
    }
  }
  return safe;
};

const redactObjectFields = (value, depth = 0) => {
  if (depth > 4 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 30).map((item) => redactObjectFields(item, depth + 1));
  }
  const out = {};
  const entries = Object.entries(value).slice(0, 30);
  for (let i = 0; i < entries.length; i++) {
    const [k, v] = entries[i];
    out[k] = SENSITIVE_FIELD_REGEX.test(k) ? '[REDACTED]' : redactObjectFields(v, depth + 1);
  }
  return out;
};

export function summarizeRequestBody(requestBody) {
  if (!requestBody || typeof requestBody !== 'object') {
    return { bodySizeBytes: 0, bodyKind: null, bodyPreview: null, argsCount: null };
  }

  if (requestBody.formData && typeof requestBody.formData === 'object') {
    const sanitized = {};
    let approxBytes = 0;
    const entries = Object.entries(requestBody.formData);
    for (let i = 0; i < entries.length; i++) {
      const [key, values] = entries[i];
      const valList = Array.isArray(values) ? values : [values];
      approxBytes += key.length;
      for (let j = 0; j < valList.length; j++) {
        approxBytes += String(valList[j] ?? '').length;
      }
      if (i < 25) {
        sanitized[key] = SENSITIVE_FIELD_REGEX.test(key)
          ? '[REDACTED]'
          : valList.map((v) => truncate(String(v ?? ''), 120));
      }
    }
    return {
      bodySizeBytes: approxBytes,
      bodyKind: 'form-data',
      bodyPreview: truncate(JSON.stringify(sanitized, null, 2), MAX_BODY_PREVIEW_CHARS),
      argsCount: entries.length,
    };
  }

  if (Array.isArray(requestBody.raw) && requestBody.raw.length > 0) {
    let totalBytes = 0;
    const chunks = [];
    let decodedBytes = 0;

    for (let i = 0; i < requestBody.raw.length; i++) {
      const part = requestBody.raw[i];
      if (!part?.bytes) continue;
      const rawBytes = part.bytes;
      let view = null;
      if (rawBytes instanceof Uint8Array) {
        view = rawBytes;
      } else if (ArrayBuffer.isView(rawBytes)) {
        view = new Uint8Array(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);
      } else if (
        rawBytes instanceof ArrayBuffer ||
        Object.prototype.toString.call(rawBytes) === '[object ArrayBuffer]'
      ) {
        view = new Uint8Array(rawBytes);
      }
      if (!view) continue;
      totalBytes += view.byteLength;
      if (decodedBytes < MAX_BODY_PREVIEW_CHARS * 2) {
        const sliceLen = Math.min(view.byteLength, MAX_BODY_PREVIEW_CHARS * 2 - decodedBytes);
        chunks.push(textDecoder.decode(view.subarray(0, sliceLen)));
        decodedBytes += sliceLen;
      }
    }

    const rawText = chunks.join('');
    if (!rawText) {
      return { bodySizeBytes: totalBytes, bodyKind: 'binary', bodyPreview: null, argsCount: null };
    }

    try {
      const parsed = JSON.parse(rawText);
      const redacted = redactObjectFields(parsed);
      return {
        bodySizeBytes: totalBytes,
        bodyKind: 'json',
        bodyPreview: truncate(JSON.stringify(redacted, null, 2), MAX_BODY_PREVIEW_CHARS),
        argsCount: Array.isArray(parsed) ? parsed.length : 1,
      };
    } catch {
      // Multipart or Flight-encoded Server Action payloads: mask obvious sensitive key=value lines
      const safeText = rawText.replace(
        /((?:name="[^"]*(?:pass(?:word|wd)?|secret|token|auth|jwt|api[_-]?key|cookie|session|credential|cvv)[^"]*"\r?\n\r?\n))([^\r\n]+)/gi,
        '$1[REDACTED]'
      );
      const partMatches = rawText.match(/Content-Disposition:\s*form-data;\s*name="([^"]+)"/gi);
      return {
        bodySizeBytes: totalBytes,
        bodyKind: rawText.includes('Content-Disposition:') ? 'multipart' : 'text',
        bodyPreview: truncate(safeText, MAX_BODY_PREVIEW_CHARS),
        argsCount: partMatches ? partMatches.length : null,
      };
    }
  }

  return { bodySizeBytes: 0, bodyKind: null, bodyPreview: null, argsCount: null };
}

export function createLiveActionsTracker({
  isTabTracked = () => true,
  onEvent,
  now = () => Date.now(),
} = {}) {
  const pendingByRequestId = new Map();
  const eventsByTabId = new Map();

  const pruneStalePending = (currentTime) => {
    for (const [reqId, pending] of pendingByRequestId.entries()) {
      if (currentTime - pending.startedAt > PENDING_TTL_MS) {
        pendingByRequestId.delete(reqId);
      }
    }
    while (pendingByRequestId.size > MAX_PENDING_REQUESTS) {
      const oldestKey = pendingByRequestId.keys().next().value;
      pendingByRequestId.delete(oldestKey);
    }
  };

  const upsertTabEvent = (tabId, event) => {
    let list = eventsByTabId.get(tabId);
    if (!list) {
      list = [];
      eventsByTabId.set(tabId, list);
    }
    const existingIdx = list.findIndex((item) => item.id === event.id);
    if (existingIdx !== -1) {
      list[existingIdx] = event;
    } else {
      list.unshift(event);
      if (list.length > MAX_LIVE_EVENTS_PER_TAB) {
        list.length = MAX_LIVE_EVENTS_PER_TAB;
      }
    }
    onEvent?.(tabId, event);
  };

  const onBeforeRequest = (details) => {
    if (!details || typeof details.tabId !== 'number' || details.tabId <= 0) return;
    if (!isTabTracked(details.tabId)) return;
    const reqId = details.requestId;
    if (!reqId) return;

    const method = typeof details.method === 'string' ? details.method.toUpperCase() : 'GET';
    const type = typeof details.type === 'string' ? details.type.toLowerCase() : '';
    if (method !== 'POST' && type !== 'xmlhttprequest' && type !== 'other' && type !== 'fetch') {
      return;
    }

    const startedAt = now();
    pruneStalePending(startedAt);
    const bodySummary =
      method === 'POST'
        ? summarizeRequestBody(details.requestBody)
        : { bodySizeBytes: 0, bodyKind: null, bodyPreview: null, argsCount: null };

    pendingByRequestId.set(reqId, {
      requestId: reqId,
      tabId: details.tabId,
      method,
      url: redactSensitiveUrl(details.url || ''),
      pathname: extractPathname(redactSensitiveUrl(details.url || '')),
      startedAt,
      ...bodySummary,
      promoted: false,
    });
  };

  const onBeforeSendHeaders = (details) => {
    if (!details || typeof details.tabId !== 'number' || details.tabId <= 0) return;
    if (!isTabTracked(details.tabId)) return;
    const reqId = details.requestId;
    if (!reqId) return;

    const nextActionId = findHeaderValue(details.requestHeaders, 'next-action');
    const rscHeader = findHeaderValue(details.requestHeaders, 'rsc');
    const prefetchHeader = findHeaderValue(details.requestHeaders, 'next-router-prefetch');
    const routerStateTree = parseRouterStateTree(
      findHeaderValue(details.requestHeaders, 'next-router-state-tree')
    );
    const rawRequestContentType = findHeaderValue(details.requestHeaders, 'content-type');
    const requestContentType = rawRequestContentType
      ? truncate(rawRequestContentType.split(';')[0].trim(), 64)
      : null;

    const isServerAction = Boolean(nextActionId);
    const isRscRequest = rscHeader === '1';

    if (!isServerAction && !isRscRequest) {
      pendingByRequestId.delete(reqId);
      return;
    }

    const existing = pendingByRequestId.get(reqId);
    const startedAt = existing?.startedAt ?? now();
    const safeUrl = existing?.url || redactSensitiveUrl(details.url || '');
    const method =
      existing?.method ||
      (typeof details.method === 'string' ? details.method.toUpperCase() : 'GET');
    const kind = isServerAction
      ? 'server-action'
      : prefetchHeader === '1'
        ? 'rsc-prefetch'
        : 'rsc-navigation';

    const event = {
      id: `${reqId}-${startedAt}`,
      requestId: reqId,
      tabId: details.tabId,
      kind,
      actionId: nextActionId ? truncate(nextActionId, 128) : null,
      method,
      url: safeUrl,
      pathname: existing?.pathname || extractPathname(safeUrl),
      startedAt,
      durationMs: null,
      status: 'pending',
      statusCode: null,
      error: null,
      bodySizeBytes: existing?.bodySizeBytes || 0,
      bodyKind: existing?.bodyKind || null,
      bodyPreview: existing?.bodyPreview || null,
      argsCount: existing?.argsCount ?? null,
      requestContentType,
      routerTree: routerStateTree,
      redirect: null,
      revalidation: null,
      serverTiming: [],
      responseHeaders: {},
    };

    pendingByRequestId.set(reqId, {
      ...(existing || {}),
      requestId: reqId,
      tabId: details.tabId,
      startedAt,
      promoted: true,
      event,
    });

    upsertTabEvent(details.tabId, event);
  };

  const onCompleted = (details) => {
    if (!details?.requestId) return;
    const pending = pendingByRequestId.get(details.requestId);
    pendingByRequestId.delete(details.requestId);
    if (!pending?.promoted || !pending.event) return;

    const completedAt = now();
    const durationMs = Math.max(0, Math.round(completedAt - pending.startedAt));
    const responseHeaders = extractSafeResponseHeaders(details.responseHeaders);
    const redirect = parseActionRedirect(
      findHeaderValue(details.responseHeaders, 'x-action-redirect')
    );
    const revalidation = parseActionRevalidated(
      findHeaderValue(details.responseHeaders, 'x-action-revalidated')
    );
    const serverTiming = parseServerTimingHeader(
      findHeaderValue(details.responseHeaders, 'server-timing')
    );

    const updatedEvent = {
      ...pending.event,
      status: details.statusCode >= 400 ? 'error' : 'completed',
      statusCode: typeof details.statusCode === 'number' ? details.statusCode : null,
      durationMs,
      redirect,
      revalidation,
      serverTiming,
      responseHeaders,
    };

    upsertTabEvent(pending.tabId, updatedEvent);
  };

  const onErrorOccurred = (details) => {
    if (!details?.requestId) return;
    const pending = pendingByRequestId.get(details.requestId);
    pendingByRequestId.delete(details.requestId);
    if (!pending?.promoted || !pending.event) return;

    const completedAt = now();
    const durationMs = Math.max(0, Math.round(completedAt - pending.startedAt));

    const updatedEvent = {
      ...pending.event,
      status: 'error',
      durationMs,
      error: truncate(String(details.error || 'Network error'), 128),
    };

    upsertTabEvent(pending.tabId, updatedEvent);
  };

  const getEvents = (tabId) => {
    const numericId = typeof tabId === 'string' && /^\d+$/.test(tabId) ? Number(tabId) : tabId;
    if (typeof numericId !== 'number' || !Number.isInteger(numericId) || numericId <= 0) {
      return [];
    }
    return [...(eventsByTabId.get(numericId) || [])];
  };

  const clearEvents = (tabId) => {
    const numericId = typeof tabId === 'string' && /^\d+$/.test(tabId) ? Number(tabId) : tabId;
    if (typeof numericId !== 'number' || !Number.isInteger(numericId) || numericId <= 0) return;
    eventsByTabId.delete(numericId);
  };

  const removeTab = (tabId) => {
    clearEvents(tabId);
    for (const [reqId, pending] of pendingByRequestId.entries()) {
      if (pending.tabId === tabId) {
        pendingByRequestId.delete(reqId);
      }
    }
  };

  return {
    onBeforeRequest,
    onBeforeSendHeaders,
    onCompleted,
    onErrorOccurred,
    getEvents,
    clearEvents,
    removeTab,
  };
}
