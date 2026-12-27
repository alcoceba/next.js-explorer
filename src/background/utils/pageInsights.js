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

export const normalizeBundler = (bundler) => {
  if (bundler === 'turbopack' || bundler === 'webpack') return bundler;
  return null;
};

export const normalizeDomServerActions = (actions, maxEntries = 50) => {
  if (!Array.isArray(actions) || maxEntries <= 0) return [];
  const normalized = [];
  const seen = new Set();
  for (let i = 0; i < actions.length && normalized.length < maxEntries; i++) {
    const item = actions[i];
    const id = normalizeNonEmptyString(item?.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const submitLabel = normalizeNonEmptyString(item?.submitLabel)?.slice(0, 48) || null;
    const formSelector = normalizeNonEmptyString(item?.formSelector)?.slice(0, 64) || null;
    const fieldNames = Array.isArray(item?.fieldNames)
      ? item.fieldNames
          .map((n) => normalizeNonEmptyString(n)?.slice(0, 40))
          .filter(Boolean)
          .slice(0, 6)
      : [];
    normalized.push({
      id: id.slice(0, 128),
      formFields: normalizeCount(item?.formFields),
      formAction: normalizeNonEmptyString(item?.formAction)?.slice(0, 120) || null,
      boundBytes: normalizeCount(item?.boundBytes),
      ...(submitLabel ? { submitLabel } : {}),
      ...(formSelector ? { formSelector } : {}),
      ...(fieldNames.length > 0 ? { fieldNames } : {}),
    });
  }
  return normalized;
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

  const hasPostponeChunk =
    Array.isArray(decodedData) && decodedData.some((chunk) => chunk?.type === 'Postpone');
  const bundler = normalizeBundler(rawInsights?.bundler);
  const ppr = Boolean(rawInsights?.ppr || hasPostponeChunk);
  const reactCompiler = Boolean(rawInsights?.reactCompiler);
  const domServerActions = normalizeDomServerActions(rawInsights?.domServerActions);

  return {
    env: normalizeEnvironment(rawInsights?.env, buildId),
    buildId,
    features: normalizeFeatures(rawInsights?.features),
    serverTiming: normalizeServerTiming(rawInsights?.serverTiming),
    ...(bundler ? { bundler } : {}),
    ...(ppr ? { ppr: true } : {}),
    ...(reactCompiler ? { reactCompiler: true } : {}),
    ...(domServerActions.length > 0 ? { domServerActions } : {}),
  };
};
