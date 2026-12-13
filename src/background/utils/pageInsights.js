const BUILD_ID_URL_REGEX = /\/_next\/static\/([^/?#]+)\/_(?:build|ssg)Manifest\.js(?:[?#]|$)/;
const DEFAULT_MAX_SERVER_TIMING = 5;

const normalizeCount = (value) => {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
};

const normalizeNonEmptyString = (value) => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

export const extractBuildIdFromUrls = (urls) => {
  if (!Array.isArray(urls)) return null;

  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    if (typeof url !== 'string') continue;

    const match = BUILD_ID_URL_REGEX.exec(url);
    if (match && match[1]) {
      const rawId = match[1].trim();
      if (!rawId) continue;
      try {
        return decodeURIComponent(rawId);
      } catch {
        return rawId;
      }
    }
  }

  return null;
};

export const deriveRenderingStrategy = (pagesMeta) => {
  if (!pagesMeta || typeof pagesMeta !== 'object' || Array.isArray(pagesMeta)) {
    return null;
  }

  if (pagesMeta.isFallback) return 'ISR / Fallback';
  if (pagesMeta.gssp) return 'SSR';
  if (pagesMeta.gsp) return 'SSG';
  return 'CSR';
};

export const normalizeFeatures = (features) => ({
  images: normalizeCount(features?.images),
  fonts: normalizeCount(features?.fonts),
  scripts: normalizeCount(features?.scripts),
});

export const normalizeServerTiming = (entries, maxEntries = DEFAULT_MAX_SERVER_TIMING) => {
  if (!entries || typeof entries.length !== 'number' || maxEntries <= 0) {
    return [];
  }

  const normalized = [];
  for (let i = 0; i < entries.length && normalized.length < maxEntries; i++) {
    const entry = entries[i];
    const name = normalizeNonEmptyString(entry?.name);
    if (!name) continue;

    const rawDuration = Number(entry?.duration);
    const duration =
      Number.isFinite(rawDuration) && rawDuration >= 0 ? Number(rawDuration.toFixed(2)) : 0;
    const description = typeof entry?.description === 'string' ? entry.description.trim() : '';

    normalized.push({ name, duration, description });
  }

  return normalized;
};

export const normalizeEnvironment = (env, buildId = null) => {
  if (env === 'development' || buildId === 'development') return 'development';
  if (env === 'production') return 'production';
  return null;
};

export const normalizeInsights = (rawInsights, decodedData = null) => {
  const pagesMeta =
    decodedData && typeof decodedData === 'object' && !Array.isArray(decodedData)
      ? decodedData
      : null;

  if (!rawInsights && !pagesMeta) {
    return null;
  }

  const buildId =
    normalizeNonEmptyString(rawInsights?.buildId) ||
    normalizeNonEmptyString(pagesMeta?.buildId) ||
    extractBuildIdFromUrls(rawInsights?.assetUrls) ||
    null;

  return {
    env: normalizeEnvironment(rawInsights?.env, buildId),
    buildId,
    features: normalizeFeatures(rawInsights?.features),
    serverTiming: normalizeServerTiming(rawInsights?.serverTiming),
  };
};
