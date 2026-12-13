import { deriveRenderingStrategy } from '../../background/utils/pageInsights';
import { DEFAULT_SIZE, ROUTER } from '../../helpers/constants';
import { getLargestFlightChunks, summarizeFlightData } from './flightView';
import { formatSize, getLargestProps, getValueByteSize } from './object';

const MAX_HOTSPOTS = 5;
const MAX_CLIENT_MODULES = 20;
const MAX_ROOT_KEYS = 25;
const MAX_URL_LENGTH = 240;
const MAX_QUERY_LENGTH = 160;
const MAX_ITEM_LENGTH = 80;

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const normalizeString = (value) => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const formatVersion = (version) => (version.startsWith('v') ? version : `v${version}`);

const sanitizeInline = (value, maxLength = MAX_ITEM_LENGTH) => {
  const singleLine = String(value).replace(/\s+/g, ' ').replace(/`/g, "'").trim();
  if (singleLine.length <= maxLength) {
    return singleLine;
  }
  return `${singleLine.slice(0, maxLength - 3)}...`;
};

const formatTruncatedCodeList = (items, limit) => {
  const visible = items.slice(0, limit).map((item) => `\`${sanitizeInline(item)}\``);
  const remaining = items.length - visible.length;
  return remaining > 0 ? `${visible.join(', ')}, ...and ${remaining} more` : visible.join(', ');
};

const safeStringifyQuery = (query) => {
  if (!isPlainObject(query) || Object.keys(query).length === 0) {
    return null;
  }
  try {
    return sanitizeInline(JSON.stringify(query), MAX_QUERY_LENGTH);
  } catch {
    return null;
  }
};

const resolvePayloadBytes = ({ isAppRouter, flightSummary, safeAppData, sourceData, json }) => {
  if (isAppRouter) {
    if (flightSummary && flightSummary.totalChunks > 0) {
      return flightSummary.totalSize;
    }
    if (
      typeof safeAppData.pageDataSize === 'number' &&
      Number.isFinite(safeAppData.pageDataSize) &&
      safeAppData.pageDataSize >= 0
    ) {
      return safeAppData.pageDataSize;
    }
    if (json !== null && json !== undefined && typeof json === 'object') {
      return getValueByteSize(json);
    }
    return null;
  }

  if (
    typeof safeAppData.pageDataSize === 'number' &&
    Number.isFinite(safeAppData.pageDataSize) &&
    safeAppData.pageDataSize > 0
  ) {
    return safeAppData.pageDataSize;
  }
  if (sourceData) {
    return getValueByteSize(sourceData);
  }
  if (safeAppData.pageDataSize === 0) {
    return 0;
  }
  return null;
};

export function buildAiSummary(input) {
  const { appData, json, flightViewMode = 'raw' } = isPlainObject(input) ? input : {};
  const safeAppData = isPlainObject(appData) ? appData : {};

  const router = safeAppData.nextjsRouter;
  const isAppRouter = router === ROUTER.App;
  const isPagesRouter = router === ROUTER.Pages;

  const rawChunks = isAppRouter
    ? Array.isArray(safeAppData.nextjsPageData)
      ? safeAppData.nextjsPageData
      : Array.isArray(json)
        ? json
        : null
    : null;

  const sourceData = !isAppRouter
    ? isPlainObject(json)
      ? json
      : isPlainObject(safeAppData.nextjsPageData)
        ? safeAppData.nextjsPageData
        : null
    : null;

  const flightSummary = rawChunks && rawChunks.length > 0 ? summarizeFlightData(rawChunks) : null;

  const sections = ['# Next.js Page Snapshot'];
  const metaLines = [];

  const pageUrl = normalizeString(safeAppData.pageUrl);
  if (pageUrl) {
    metaLines.push(`- **URL:** ${sanitizeInline(pageUrl, MAX_URL_LENGTH)}`);
  }

  if (isAppRouter) {
    const viewLabel = flightViewMode === 'resolved' ? 'Resolved' : 'Raw Flight';
    metaLines.push(`- **Router:** App Router (View: ${viewLabel})`);
  } else if (isPagesRouter) {
    metaLines.push('- **Router:** Pages Router');
  }

  const nextVersion = normalizeString(safeAppData.nextjsVersion);
  const reactVersion = normalizeString(safeAppData.reactVersion);
  const versionParts = [];
  if (nextVersion) versionParts.push(`Next.js ${formatVersion(nextVersion)}`);
  if (reactVersion) versionParts.push(`React ${formatVersion(reactVersion)}`);
  if (versionParts.length > 0) {
    metaLines.push(`- **Versions:** ${versionParts.join(' · ')}`);
  }

  const insights = isPlainObject(safeAppData.insights) ? safeAppData.insights : null;
  const buildId = normalizeString(safeAppData.buildId) || normalizeString(insights?.buildId);
  const env =
    insights?.env === 'development' || insights?.env === 'production'
      ? insights.env
      : buildId === 'development'
        ? 'development'
        : null;

  if (env) {
    metaLines.push(`- **Environment:** ${env === 'development' ? 'Development' : 'Production'}`);
  }
  if (buildId) {
    metaLines.push(`- **Build ID:** \`${sanitizeInline(buildId)}\``);
  }

  if (isPagesRouter) {
    const strategy = deriveRenderingStrategy({
      gssp: safeAppData.gssp,
      gsp: safeAppData.gsp,
      isFallback: safeAppData.isFallback,
    });
    const locale = normalizeString(safeAppData.locale);
    metaLines.push(
      locale
        ? `- **Rendering:** ${strategy} · Locale: ${sanitizeInline(locale)}`
        : `- **Rendering:** ${strategy}`
    );
  }

  const payloadBytes = resolvePayloadBytes({
    isAppRouter,
    flightSummary,
    safeAppData,
    sourceData,
    json,
  });
  if (payloadBytes !== null) {
    const budgetLabel =
      payloadBytes > DEFAULT_SIZE ? 'Exceeds 128 Kb budget' : 'Within 128 Kb budget';
    metaLines.push(`- **Payload Size:** ${formatSize(payloadBytes)} (${budgetLabel})`);
  }

  const features = isPlainObject(insights?.features) ? insights.features : null;
  const featureParts = [];
  if (features?.images > 0) featureParts.push(`next/image (${features.images})`);
  if (features?.fonts > 0) featureParts.push(`next/font (${features.fonts})`);
  if (features?.scripts > 0) featureParts.push(`next/script (${features.scripts})`);
  if (featureParts.length > 0) {
    metaLines.push(`- **Features:** ${featureParts.join(', ')}`);
  }

  if (metaLines.length > 0) {
    sections.push(metaLines.join('\n'));
  }

  const hotspots = isAppRouter
    ? rawChunks
      ? getLargestFlightChunks(rawChunks, MAX_HOTSPOTS)
      : []
    : sourceData
      ? getLargestProps(sourceData, MAX_HOTSPOTS)
      : [];

  if (hotspots.length > 0) {
    const hotspotLines = hotspots.map((item) => {
      const label = sanitizeInline(isAppRouter ? item.label : item.path);
      return `- \`${label}\` — ${formatSize(item.bytes)} (${item.percentage}%)`;
    });
    sections.push(`## Top Payload Hotspots\n${hotspotLines.join('\n')}`);
  }

  const structureLines = [];

  if (isAppRouter) {
    if (flightSummary) {
      const breakdown = Object.entries(flightSummary.countsByType)
        .map(([type, count]) => `${type}: ${count}`)
        .join(', ');
      structureLines.push(`- **RSC Chunks:** ${flightSummary.totalChunks} (${breakdown})`);

      if (flightSummary.clientModules.length > 0) {
        structureLines.push(
          `- **Client Modules (${flightSummary.clientModules.length}):** ${formatTruncatedCodeList(
            flightSummary.clientModules,
            MAX_CLIENT_MODULES
          )}`
        );
      }
    }

    if (isPlainObject(json)) {
      const resolvedKeys = Object.keys(json);
      if (resolvedKeys.length > 0) {
        structureLines.push(
          `- **Root Keys (${resolvedKeys.length}):** ${formatTruncatedCodeList(
            resolvedKeys,
            MAX_ROOT_KEYS
          )}`
        );
      }
    }
  } else {
    const pagePath = normalizeString(safeAppData.nextjsPagePath);
    if (pagePath) {
      structureLines.push(`- **Page:** \`${sanitizeInline(pagePath)}\``);
    }

    const queryStr = safeStringifyQuery(safeAppData.nextjsPageQuery);
    if (queryStr) {
      structureLines.push(`- **Query:** \`${queryStr}\``);
    }

    const assetPrefix = normalizeString(safeAppData.nextjsPageAssetPrefix);
    if (assetPrefix) {
      structureLines.push(`- **Asset Prefix:** \`${sanitizeInline(assetPrefix)}\``);
    }

    if (sourceData) {
      const hasPageProps =
        isPlainObject(sourceData.pageProps) && Object.keys(sourceData.pageProps).length > 0;
      const target = hasPageProps ? sourceData.pageProps : sourceData;
      const rootKeys = Object.keys(target);
      if (rootKeys.length > 0) {
        const keyHeading = hasPageProps ? 'pageProps Keys' : 'Root Keys';
        structureLines.push(
          `- **${keyHeading} (${rootKeys.length}):** ${formatTruncatedCodeList(
            rootKeys,
            MAX_ROOT_KEYS
          )}`
        );
      }
    }
  }

  if (structureLines.length > 0) {
    sections.push(`## Structure Summary\n${structureLines.join('\n')}`);
  }

  return sections.join('\n\n');
}
