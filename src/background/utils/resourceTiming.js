export const MAX_RESOURCE_ENTRIES = 250;
export const SLOW_RESOURCE_THRESHOLD_MS = 500;

const FONT_EXT_REGEX = /\.(?:woff2?|ttf|otf|eot)$/i;
const STYLE_EXT_REGEX = /\.css$/i;
const SCRIPT_EXT_REGEX = /\.(?:[cm]?js)$/i;
const IMAGE_EXT_REGEX = /\.(?:png|jpe?g|gif|webp|avif|svg|ico)$/i;
const RSC_QUERY_REGEX = /(?:^|[?&])_rsc=/i;

const CATEGORY_PRIORITY = {
  'next-data': 0,
  fetch: 0,
  'next-chunk': 1,
  'next-image': 1,
  script: 2,
  style: 2,
  font: 3,
  other: 4,
};

const toNonNegativeNumber = (value) => {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : 0;
};

const toNonNegativeInt = (value) => Math.floor(toNonNegativeNumber(value));

const roundMs = (value) => Number(toNonNegativeNumber(value).toFixed(2));

const parseSafeUrl = (rawUrl, baseUrl = null) => {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    return baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
  } catch {
    return null;
  }
};

const derivePathname = (rawUrl, pageUrl = null) => {
  const pageParsed = parseSafeUrl(pageUrl);
  const parsed = parseSafeUrl(rawUrl, pageParsed?.href || null);

  if (parsed) {
    const pathname = parsed.pathname || '/';
    if (pageParsed && parsed.origin !== pageParsed.origin && parsed.host) {
      return `${parsed.host}${pathname}`;
    }
    return pathname;
  }

  const withoutHash = rawUrl.split('#')[0];
  const withoutQuery = withoutHash.split('?')[0];
  return withoutQuery || rawUrl;
};

export function classifyResourceCategory(name, initiatorType) {
  const rawName = typeof name === 'string' ? name.trim() : '';
  const initiator = typeof initiatorType === 'string' ? initiatorType.trim().toLowerCase() : '';

  const parsed = parseSafeUrl(rawName, 'http://localhost');
  const pathname = parsed ? parsed.pathname : rawName.split(/[?#]/)[0];
  const search = parsed ? parsed.search : rawName.includes('?') ? `?${rawName.split('?')[1]}` : '';
  const lowerPath = pathname.toLowerCase();

  if (lowerPath.includes('/_next/data/') || RSC_QUERY_REGEX.test(search)) {
    return 'next-data';
  }

  if (lowerPath.endsWith('/_next/image') || lowerPath.includes('/_next/image/')) {
    return 'next-image';
  }

  if (lowerPath.includes('/_next/static/')) {
    return 'next-chunk';
  }

  if (initiator === 'fetch' || initiator === 'xmlhttprequest') {
    return 'fetch';
  }

  if (initiator === 'font' || FONT_EXT_REGEX.test(lowerPath)) {
    return 'font';
  }

  if (STYLE_EXT_REGEX.test(lowerPath) || initiator === 'style') {
    return 'style';
  }

  if (initiator === 'script' || SCRIPT_EXT_REGEX.test(lowerPath)) {
    return 'script';
  }

  if (initiator === 'css' && !IMAGE_EXT_REGEX.test(lowerPath)) {
    return 'style';
  }

  return 'other';
}

const CDN_CACHE_STATUS_REGEX =
  /\b(HIT|MISS|STALE|REVALIDATED|DYNAMIC|EXPIRED|BYPASS|UPDATING|PRERENDER)\b/i;

const CDN_HIT_STATUSES = new Set(['HIT', 'STALE', 'REVALIDATED', 'PRERENDER']);

const detectCdnProvider = (lowerName) => {
  if (
    lowerName === 'cfcachestatus' ||
    lowerName.startsWith('cf-cache') ||
    lowerName === 'cfcache'
  ) {
    return 'CF';
  }
  if (lowerName.includes('vercel')) return 'Vercel';
  if (lowerName.includes('next')) return 'Next';
  if (lowerName.includes('fastly')) return 'Fastly';
  if (lowerName.includes('cloudfront')) return 'CF-AWS';
  if (lowerName.includes('akamai') || lowerName.startsWith('ak-cache')) return 'Akamai';
  if (
    lowerName === 'cdn-cache' ||
    lowerName === 'edge-cache' ||
    lowerName === 'x-cache' ||
    lowerName === 'cache' ||
    lowerName === 'cache-status' ||
    lowerName === 'cdn-cache-status'
  ) {
    return 'CDN';
  }
  return null;
};

export function extractCdnCacheInfo(serverTiming) {
  if (!Array.isArray(serverTiming) || serverTiming.length === 0) {
    return null;
  }

  for (let i = 0; i < serverTiming.length; i++) {
    const item = serverTiming[i];
    if (!item || typeof item !== 'object') continue;
    const rawName = typeof item.name === 'string' ? item.name.trim() : '';
    if (!rawName) continue;
    const lowerName = rawName.toLowerCase();
    const provider = detectCdnProvider(lowerName);
    if (!provider) continue;

    const desc = typeof item.description === 'string' ? item.description.trim() : '';
    const match = desc.match(CDN_CACHE_STATUS_REGEX);
    if (match) {
      const status = match[1].toUpperCase();
      return {
        provider,
        status,
        isHit: CDN_HIT_STATUSES.has(status),
        rawName,
      };
    }
  }

  return null;
}

export function deriveCacheStatus(entry) {
  const deliveryType =
    typeof entry?.deliveryType === 'string' ? entry.deliveryType.trim().toLowerCase() : '';
  const transferSize = toNonNegativeInt(entry?.transferSize);
  const decodedBodySize = toNonNegativeInt(entry?.decodedBodySize);

  if (deliveryType === 'cache') {
    return 'cached';
  }

  if (transferSize > 0) {
    return 'network';
  }

  if (decodedBodySize > 0) {
    return 'cached';
  }

  return 'opaque';
}

const computeTtfb = (entry, startTime, duration) => {
  const requestStart = toNonNegativeNumber(entry?.requestStart);
  const responseStart = toNonNegativeNumber(entry?.responseStart);

  let rawTtfb = 0;
  if (responseStart > 0 && requestStart > 0 && responseStart >= requestStart) {
    rawTtfb = responseStart - requestStart;
  } else if (responseStart > 0 && responseStart >= startTime) {
    rawTtfb = responseStart - startTime;
  } else if (entry?.ttfb !== undefined) {
    rawTtfb = toNonNegativeNumber(entry.ttfb);
  }

  if (duration > 0 && rawTtfb > duration) {
    rawTtfb = duration;
  }

  return roundMs(rawTtfb);
};

export function normalizeResourceTimings(rawEntries, pageUrl = null) {
  if (!rawEntries || typeof rawEntries.length !== 'number') {
    return {
      totalCount: 0,
      totalTransferBytes: 0,
      totalDecodedBytes: 0,
      cachedCount: 0,
      cdnHitCount: 0,
      cdnReportedCount: 0,
      slowCount: 0,
      maxEndTime: 0,
      entries: [],
    };
  }

  const normalized = [];

  for (let i = 0; i < rawEntries.length; i++) {
    const entry = rawEntries[i];
    if (!entry || typeof entry !== 'object') continue;

    const rawUrl = typeof entry.name === 'string' ? entry.name.trim() : '';
    if (!rawUrl) continue;

    const initiatorType =
      typeof entry.initiatorType === 'string' && entry.initiatorType.trim()
        ? entry.initiatorType.trim().toLowerCase()
        : 'other';

    const category = classifyResourceCategory(rawUrl, initiatorType);
    const startTime = roundMs(entry.startTime);
    const duration = roundMs(entry.duration);
    const ttfb = computeTtfb(entry, startTime, duration);
    const transferSize = toNonNegativeInt(entry.transferSize);
    const decodedBodySize = toNonNegativeInt(entry.decodedBodySize);
    const deliveryType =
      typeof entry.deliveryType === 'string' ? entry.deliveryType.trim().toLowerCase() : '';
    const cacheStatus = deriveCacheStatus({ transferSize, decodedBodySize, deliveryType });
    const cdnCache = extractCdnCacheInfo(entry.serverTiming);
    const rawProtocol =
      typeof entry.nextHopProtocol === 'string'
        ? entry.nextHopProtocol
        : typeof entry.protocol === 'string'
          ? entry.protocol
          : '';
    const protocol = rawProtocol.trim();
    const isSlow = duration >= SLOW_RESOURCE_THRESHOLD_MS;

    normalized.push({
      priority: CATEGORY_PRIORITY[category] ?? 4,
      originalIndex: i,
      entry: {
        url: rawUrl,
        pathname: derivePathname(rawUrl, pageUrl),
        category,
        initiatorType,
        startTime,
        duration,
        ttfb,
        transferSize,
        decodedBodySize,
        cacheStatus,
        ...(cdnCache ? { cdnCache } : {}),
        protocol,
        isSlow,
      },
    });
  }

  const selected =
    normalized.length > MAX_RESOURCE_ENTRIES
      ? [...normalized]
          .sort((a, b) => {
            if (a.priority !== b.priority) return a.priority - b.priority;
            if (a.priority === 0) {
              return b.entry.startTime - a.entry.startTime || b.originalIndex - a.originalIndex;
            }
            return a.entry.startTime - b.entry.startTime || a.originalIndex - b.originalIndex;
          })
          .slice(0, MAX_RESOURCE_ENTRIES)
      : normalized;

  selected.sort(
    (a, b) =>
      a.entry.startTime - b.entry.startTime ||
      a.entry.duration - b.entry.duration ||
      a.entry.url.localeCompare(b.entry.url) ||
      a.originalIndex - b.originalIndex
  );

  let totalTransferBytes = 0;
  let totalDecodedBytes = 0;
  let cachedCount = 0;
  let cdnHitCount = 0;
  let cdnReportedCount = 0;
  let slowCount = 0;
  let maxEndTime = 0;

  const entries = selected.map((item, idx) => {
    const resource = item.entry;
    totalTransferBytes += resource.transferSize;
    totalDecodedBytes += resource.decodedBodySize;
    if (resource.cacheStatus === 'cached') cachedCount += 1;
    if (resource.cdnCache) {
      cdnReportedCount += 1;
      if (resource.cdnCache.isHit) cdnHitCount += 1;
    }
    if (resource.isSlow) slowCount += 1;

    const endTime = roundMs(resource.startTime + resource.duration);
    if (endTime > maxEndTime) maxEndTime = endTime;

    return {
      id: `res-${idx}`,
      ...resource,
    };
  });

  return {
    totalCount: entries.length,
    totalTransferBytes,
    totalDecodedBytes,
    cachedCount,
    cdnHitCount,
    cdnReportedCount,
    slowCount,
    maxEndTime,
    entries,
  };
}
