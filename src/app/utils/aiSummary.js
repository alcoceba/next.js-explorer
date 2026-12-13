import { deriveRenderingStrategy } from '../../background/utils/pageInsights';
import { DEFAULT_SIZE, ROUTER } from '../../helpers/constants';
import { getLargestFlightChunks, summarizeFlightData } from './flightView';
import { formatSize, getLargestProps, getValueByteSize } from './object';

const MAX_URL_LENGTH = 240;
const MAX_QUERY_LENGTH = 160;
const MAX_ITEM_LENGTH = 80;
const SCHEMA_STRING_SIZE_THRESHOLD = 256;
const MIN_EXCERPT_BUDGET_CHARS = 48;
const PRIORITY_SIZE_THRESHOLD = 64;
const IDENTIFIER_REGEX = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const TRUNCATION_COMMENT = '// ... (truncated to fit budget)';

const textEncoder = new TextEncoder();

export const AI_COPY_BUDGET = {
  COMPACT: 'compact',
  BALANCED: 'balanced',
  DETAILED: 'detailed',
};

export const AI_COPY_BUDGET_OPTIONS = [
  {
    id: AI_COPY_BUDGET.COMPACT,
    label: 'Compact',
    approxTokens: '~500 tok',
    maxChars: 2000,
    description: 'Metadata, hotspots & typed schema outline',
  },
  {
    id: AI_COPY_BUDGET.BALANCED,
    label: 'Balanced',
    approxTokens: '~2k tok',
    maxChars: 8000,
    description: 'Summary + pruned JSON excerpt',
  },
  {
    id: AI_COPY_BUDGET.DETAILED,
    label: 'Detailed',
    approxTokens: '~8k tok',
    maxChars: 32000,
    description: 'Deep JSON excerpt & full module list',
  },
];

const BUDGET_CONFIGS = {
  [AI_COPY_BUDGET.COMPACT]: {
    maxChars: 2000,
    maxHotspots: 5,
    maxClientModules: 10,
    maxRootKeys: 15,
    schemaMaxDepth: 4,
    schemaMaxKeys: 20,
  },
  [AI_COPY_BUDGET.BALANCED]: {
    maxChars: 8000,
    maxHotspots: 5,
    maxClientModules: 20,
    maxRootKeys: 25,
    maxDepth: 5,
    maxArrayItems: 2,
    maxStringLen: 120,
    maxObjectKeys: 20,
  },
  [AI_COPY_BUDGET.DETAILED]: {
    maxChars: 32000,
    maxHotspots: 10,
    maxClientModules: 40,
    maxRootKeys: 50,
    maxDepth: 8,
    maxArrayItems: 5,
    maxStringLen: 360,
    maxObjectKeys: 40,
  },
};

const normalizeBudget = (budget) =>
  typeof budget === 'string' && Object.prototype.hasOwnProperty.call(BUDGET_CONFIGS, budget)
    ? budget
    : AI_COPY_BUDGET.BALANCED;

export const estimateTokens = (text) => Math.ceil(String(text || '').length / 4);

export const formatTokenCount = (tokens) => {
  const numeric = Number(tokens);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return '~0 tok';
  }
  const rounded = Math.round(numeric);
  if (rounded < 1000) {
    return `~${rounded} tok`;
  }
  const inThousands = Number((rounded / 1000).toFixed(1));
  return `~${inThousands}k tok`;
};

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const isJsonSkipped = (value) =>
  value === undefined || typeof value === 'function' || typeof value === 'symbol';

const getSerializableEntries = (obj) =>
  Object.entries(obj).filter(([, value]) => !isJsonSkipped(value));

const isNonEmptyContainer = (value) => {
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.length > 0;
  return getSerializableEntries(value).length > 0;
};

const getStringByteSize = (str) => textEncoder.encode(str).length;

const formatKeyName = (key) => (IDENTIFIER_REGEX.test(key) ? key : JSON.stringify(key));

const collapseContainerSummary = (value) => {
  if (Array.isArray(value)) {
    return `[${value.length} items]`;
  }
  return `{${getSerializableEntries(value).length} keys}`;
};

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

const clampToMaxChars = (text, maxChars, suffix = TRUNCATION_COMMENT) => {
  if (maxChars <= 0) return { text: '', truncated: text.length > 0 };
  if (text.length <= maxChars) return { text, truncated: false };

  const suffixWithNewline = `\n${suffix}`;
  if (maxChars <= suffix.length + 1) {
    return { text: text.slice(0, maxChars), truncated: true };
  }

  const limit = maxChars - suffixWithNewline.length;
  const cutSlice = text.slice(0, limit);
  const lastNewline = cutSlice.lastIndexOf('\n');
  if (lastNewline > 0) {
    return { text: `${cutSlice.slice(0, lastNewline)}${suffixWithNewline}`, truncated: true };
  }
  return { text: `${cutSlice}${suffixWithNewline}`, truncated: true };
};

const selectPrioritizedEntries = (entries, parentPath, limit, focusPaths) => {
  if (entries.length <= limit) {
    return { selected: entries, omittedCount: 0 };
  }

  const ranked = entries.map(([key, value], index) => {
    const childPath = parentPath ? `${parentPath}.${key}` : key;
    const isFocused = Boolean(focusPaths && focusPaths.has(childPath));
    const bytes = getValueByteSize(value);
    const priorityBytes = bytes >= PRIORITY_SIZE_THRESHOLD ? bytes : 0;
    return { key, value, index, isFocused, priorityBytes };
  });

  ranked.sort(
    (a, b) =>
      Number(b.isFocused) - Number(a.isFocused) ||
      b.priorityBytes - a.priorityBytes ||
      a.index - b.index
  );

  const selected = ranked
    .slice(0, limit)
    .sort((a, b) => Number(b.isFocused) - Number(a.isFocused) || a.index - b.index)
    .map(({ key, value }) => [key, value]);

  return { selected, omittedCount: entries.length - selected.length };
};

export function buildSchemaSummary(data, options = {}) {
  const {
    maxDepth = 4,
    maxKeys = 20,
    maxChars = 1200,
    focusPaths = null,
    directMatchPaths = null,
    isSearchFocus = false,
  } = isPlainObject(options) ? options : {};

  if (data === null || data === undefined || maxChars <= 0) {
    return '';
  }

  const seen = new Set();

  const formatNode = (value, depth, parentPath) => {
    if (value === null) return 'null';
    const type = typeof value;
    if (type === 'boolean') return 'boolean';
    if (type === 'number' || type === 'bigint') return 'number';
    if (type === 'string') {
      const bytes = getStringByteSize(value);
      return bytes > SCHEMA_STRING_SIZE_THRESHOLD ? `string (${formatSize(bytes)})` : 'string';
    }
    if (type !== 'object') return type;

    if (seen.has(value)) return '[Circular]';

    const hasFocus = focusPaths instanceof Set;
    const isDirectMatch = Boolean(
      directMatchPaths && parentPath && directMatchPaths.has(parentPath)
    );
    const useFocusFilter = hasFocus && !isDirectMatch;

    if (Array.isArray(value)) {
      if (value.length === 0) return 'Array(0)';
      if (depth >= maxDepth) return `Array(${value.length})`;

      let sampleIndex = -1;
      if (useFocusFilter) {
        sampleIndex = value.findIndex((_, idx) => {
          const itemPath = parentPath ? `${parentPath}.${idx}` : String(idx);
          return focusPaths.has(itemPath);
        });
      }
      if (sampleIndex < 0) {
        sampleIndex = value.findIndex((item) => item !== null && item !== undefined);
      }
      if (sampleIndex < 0) sampleIndex = 0;

      const sampleItem = value[sampleIndex];
      const samplePath = parentPath ? `${parentPath}.${sampleIndex}` : String(sampleIndex);

      if (useFocusFilter && isNonEmptyContainer(sampleItem) && !focusPaths.has(samplePath)) {
        return `Array(${value.length}) [${collapseContainerSummary(sampleItem)}]`;
      }

      seen.add(value);
      const sampleShape = formatNode(sampleItem, depth + 1, samplePath);
      seen.delete(value);
      return `Array(${value.length}) [${sampleShape}]`;
    }

    const rawEntries = getSerializableEntries(value);
    if (rawEntries.length === 0) return '{}';
    if (depth >= maxDepth) return `{${rawEntries.length} keys}`;

    const hasFocusedPrimitiveChild =
      useFocusFilter &&
      rawEntries.some(([key, val]) => {
        const childPath = parentPath ? `${parentPath}.${key}` : key;
        return !isNonEmptyContainer(val) && focusPaths.has(childPath);
      });
    const filterPrimitives = useFocusFilter && (isSearchFocus || hasFocusedPrimitiveChild);

    const eligibleEntries = filterPrimitives
      ? rawEntries.filter(([key, val]) => {
          const childPath = parentPath ? `${parentPath}.${key}` : key;
          return focusPaths.has(childPath) || isNonEmptyContainer(val);
        })
      : rawEntries;

    const { selected, omittedCount } = selectPrioritizedEntries(
      eligibleEntries,
      parentPath,
      maxKeys,
      useFocusFilter ? focusPaths : null
    );

    seen.add(value);
    const renderedFields = selected.map(([key, val]) => {
      const childPath = parentPath ? `${parentPath}.${key}` : key;
      let formattedVal;
      if (useFocusFilter && isNonEmptyContainer(val) && !focusPaths.has(childPath)) {
        formattedVal = collapseContainerSummary(val);
      } else {
        formattedVal = formatNode(val, depth + 1, childPath);
      }
      return { label: formatKeyName(key), value: formattedVal };
    });
    seen.delete(value);

    const isSmallInline =
      depth > 0 &&
      omittedCount === 0 &&
      renderedFields.length <= 3 &&
      renderedFields.every((field) => !field.value.includes('\n'));

    if (isSmallInline) {
      return `{ ${renderedFields.map((field) => `${field.label}: ${field.value}`).join(', ')} }`;
    }

    const indent = '  '.repeat(depth + 1);
    const closeIndent = '  '.repeat(depth);
    const lines = renderedFields.map((field) => `${indent}${field.label}: ${field.value}`);
    if (omittedCount > 0) {
      lines.push(`${indent}// ... (+${omittedCount} more keys)`);
    }
    return `{\n${lines.join('\n')}\n${closeIndent}}`;
  };

  const rawSchema = formatNode(data, 0, '');
  return clampToMaxChars(rawSchema, maxChars).text;
}

export function pruneJsonForBudget(data, options = {}) {
  const {
    maxChars = 6000,
    maxDepth = 5,
    maxArrayItems = 2,
    maxStringLen = 120,
    maxObjectKeys = 20,
    focusPaths = null,
    directMatchPaths = null,
    isSearchFocus = false,
  } = isPlainObject(options) ? options : {};

  if (data === null || data === undefined) {
    return { text: '', truncated: false };
  }
  if (maxChars <= 0) {
    return { text: '', truncated: true };
  }

  const state = {
    truncated: false,
    approxChars: 0,
    charLimit: Math.max(maxChars * 2, 1024),
  };
  const seen = new Set();

  const pruneNode = (value, depth, parentPath) => {
    if (value === null) {
      state.approxChars += 6;
      return null;
    }

    const type = typeof value;
    if (type === 'string') {
      if (value.length > maxStringLen) {
        state.truncated = true;
        const bytes = getStringByteSize(value);
        const truncatedStr = `${value.slice(0, maxStringLen)}... [${formatSize(bytes)} total]`;
        state.approxChars += truncatedStr.length + 4;
        return truncatedStr;
      }
      state.approxChars += value.length + 4;
      return value;
    }

    if (type === 'number' || type === 'boolean') {
      state.approxChars += String(value).length + 2;
      return value;
    }

    if (type === 'bigint') {
      const str = String(value);
      state.approxChars += str.length + 4;
      return str;
    }

    if (type !== 'object') {
      return undefined;
    }

    if (seen.has(value)) {
      state.truncated = true;
      return '[Circular]';
    }

    const hasFocus = focusPaths instanceof Set;
    const isDirectMatch = Boolean(
      directMatchPaths && parentPath && directMatchPaths.has(parentPath)
    );
    const useFocusFilter = hasFocus && !isDirectMatch;

    if (Array.isArray(value)) {
      if (value.length === 0) return [];
      if (depth >= maxDepth) {
        state.truncated = true;
        return `[${value.length} items]`;
      }

      let candidateIndices;
      if (useFocusFilter) {
        const focusedIndices = [];
        for (let i = 0; i < value.length; i++) {
          const itemPath = parentPath ? `${parentPath}.${i}` : String(i);
          if (focusPaths.has(itemPath)) {
            focusedIndices.push(i);
          }
        }
        if (focusedIndices.length > 0) {
          candidateIndices = focusedIndices.slice(0, Math.max(maxArrayItems, 1));
          if (!isSearchFocus && candidateIndices.length < maxArrayItems) {
            const picked = new Set(candidateIndices);
            for (let i = 0; i < value.length && candidateIndices.length < maxArrayItems; i++) {
              if (!picked.has(i)) {
                candidateIndices.push(i);
              }
            }
          }
        } else if (isSearchFocus) {
          candidateIndices = [];
        } else {
          candidateIndices = Array.from(
            { length: Math.min(value.length, maxArrayItems) },
            (_, idx) => idx
          );
        }
      } else {
        candidateIndices = Array.from(
          { length: Math.min(value.length, maxArrayItems) },
          (_, idx) => idx
        );
      }

      const result = [];
      let includedCount = 0;

      seen.add(value);
      for (let i = 0; i < candidateIndices.length; i++) {
        if (state.approxChars > state.charLimit) {
          state.truncated = true;
          break;
        }
        const idx = candidateIndices[i];
        const item = value[idx];
        const childPath = parentPath ? `${parentPath}.${idx}` : String(idx);

        if (useFocusFilter && isNonEmptyContainer(item) && !focusPaths.has(childPath)) {
          const summary = collapseContainerSummary(item);
          result.push(summary);
          state.approxChars += summary.length + 6;
          state.truncated = true;
        } else {
          const prunedItem = pruneNode(item, depth + 1, childPath);
          result.push(prunedItem === undefined ? null : prunedItem);
        }
        includedCount += 1;
      }
      seen.delete(value);

      const remaining = value.length - includedCount;
      if (remaining > 0) {
        state.truncated = true;
        result.push(`... (+${remaining} more items)`);
      }

      return result;
    }

    const rawEntries = getSerializableEntries(value);
    if (rawEntries.length === 0) return {};
    if (depth >= maxDepth) {
      state.truncated = true;
      return `{${rawEntries.length} keys}`;
    }

    const hasFocusedPrimitiveChild =
      useFocusFilter &&
      rawEntries.some(([key, val]) => {
        const childPath = parentPath ? `${parentPath}.${key}` : key;
        return !isNonEmptyContainer(val) && focusPaths.has(childPath);
      });
    const filterPrimitives = useFocusFilter && (isSearchFocus || hasFocusedPrimitiveChild);

    const eligibleEntries = filterPrimitives
      ? rawEntries.filter(([key, val]) => {
          const childPath = parentPath ? `${parentPath}.${key}` : key;
          return focusPaths.has(childPath) || isNonEmptyContainer(val);
        })
      : rawEntries;

    if (eligibleEntries.length < rawEntries.length) {
      state.truncated = true;
    }

    const { selected, omittedCount } = selectPrioritizedEntries(
      eligibleEntries,
      parentPath,
      maxObjectKeys,
      useFocusFilter ? focusPaths : null
    );

    const output = {};
    let includedCount = 0;

    seen.add(value);
    for (let i = 0; i < selected.length; i++) {
      if (state.approxChars > state.charLimit) {
        state.truncated = true;
        break;
      }
      const [key, val] = selected[i];
      const childPath = parentPath ? `${parentPath}.${key}` : key;
      state.approxChars += key.length + 6;

      if (useFocusFilter && isNonEmptyContainer(val) && !focusPaths.has(childPath)) {
        const summary = collapseContainerSummary(val);
        output[key] = summary;
        state.approxChars += summary.length + 4;
        state.truncated = true;
      } else {
        const prunedVal = pruneNode(val, depth + 1, childPath);
        if (prunedVal !== undefined) {
          output[key] = prunedVal;
        }
      }
      includedCount += 1;
    }
    seen.delete(value);

    const remainingKeys = omittedCount + (selected.length - includedCount);
    if (remainingKeys > 0) {
      state.truncated = true;
      if (!Object.prototype.hasOwnProperty.call(output, '...')) {
        output['...'] = `+${remainingKeys} more keys`;
      }
    }

    return output;
  };

  const pruned = pruneNode(data, 0, '');
  const serialized = JSON.stringify(pruned, null, 2);
  if (typeof serialized !== 'string') {
    return { text: '', truncated: state.truncated };
  }

  const clamped = clampToMaxChars(serialized, maxChars);
  return {
    text: clamped.text,
    truncated: state.truncated || clamped.truncated,
  };
}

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

const resolveFocusOptions = ({
  focusContext,
  expandedPaths,
  searchMatchingPaths,
  searchAncestorPaths,
}) => {
  if (!focusContext) {
    return {
      isActive: false,
      focusPaths: null,
      directMatchPaths: null,
      isSearchFocus: false,
    };
  }

  if (searchMatchingPaths instanceof Set) {
    const focusPaths = new Set(searchMatchingPaths);
    if (searchAncestorPaths instanceof Set) {
      searchAncestorPaths.forEach((path) => focusPaths.add(path));
    }
    return {
      isActive: true,
      focusPaths,
      directMatchPaths: searchMatchingPaths,
      isSearchFocus: true,
    };
  }

  if (expandedPaths instanceof Set) {
    return {
      isActive: true,
      focusPaths: expandedPaths,
      directMatchPaths: null,
      isSearchFocus: false,
    };
  }

  return {
    isActive: false,
    focusPaths: null,
    directMatchPaths: null,
    isSearchFocus: false,
  };
};

export function buildAiSummaryResult(input) {
  const {
    appData,
    json,
    flightViewMode = 'raw',
    budget = AI_COPY_BUDGET.BALANCED,
    focusContext = false,
    expandedPaths = null,
    searchMatchingPaths = null,
    searchAncestorPaths = null,
  } = isPlainObject(input) ? input : {};

  const normalizedBudget = normalizeBudget(budget);
  const budgetConfig = BUDGET_CONFIGS[normalizedBudget];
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
      ? getLargestFlightChunks(rawChunks, budgetConfig.maxHotspots)
      : []
    : sourceData
      ? getLargestProps(sourceData, budgetConfig.maxHotspots)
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
            budgetConfig.maxClientModules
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
            budgetConfig.maxRootKeys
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
            budgetConfig.maxRootKeys
          )}`
        );
      }
    }
  }

  if (structureLines.length > 0) {
    sections.push(`## Structure Summary\n${structureLines.join('\n')}`);
  }

  const treeData =
    json !== null && json !== undefined ? json : isAppRouter ? rawChunks : sourceData;
  const focusOptions = resolveFocusOptions({
    focusContext,
    expandedPaths,
    searchMatchingPaths,
    searchAncestorPaths,
  });

  let truncated = false;

  if (isNonEmptyContainer(treeData)) {
    const currentLength = sections.join('\n\n').length;

    if (normalizedBudget === AI_COPY_BUDGET.COMPACT) {
      const heading = '## Data Schema';
      const wrapperPrefix = `\n\n${heading}\n\`\`\`ts\n`;
      const wrapperSuffix = '\n```';
      const remainingChars =
        budgetConfig.maxChars - currentLength - wrapperPrefix.length - wrapperSuffix.length;

      if (remainingChars >= MIN_EXCERPT_BUDGET_CHARS) {
        const schema = buildSchemaSummary(treeData, {
          maxDepth: budgetConfig.schemaMaxDepth,
          maxKeys: budgetConfig.schemaMaxKeys,
          maxChars: remainingChars,
          focusPaths: focusOptions.focusPaths,
          directMatchPaths: focusOptions.directMatchPaths,
          isSearchFocus: focusOptions.isSearchFocus,
        });
        if (schema) {
          if (schema.includes(TRUNCATION_COMMENT) || schema.includes('more keys')) {
            truncated = true;
          }
          sections.push(`${heading}\n\`\`\`ts\n${schema}\n\`\`\``);
        }
      } else {
        truncated = true;
      }
    } else {
      const heading = focusOptions.isActive ? '## Focused Data Excerpt' : '## Data Excerpt';
      const wrapperPrefix = `\n\n${heading}\n\`\`\`json\n`;
      const wrapperSuffix = '\n```';
      const remainingChars =
        budgetConfig.maxChars - currentLength - wrapperPrefix.length - wrapperSuffix.length;

      if (remainingChars >= MIN_EXCERPT_BUDGET_CHARS) {
        const prunedResult = pruneJsonForBudget(treeData, {
          maxChars: remainingChars,
          maxDepth: budgetConfig.maxDepth,
          maxArrayItems: budgetConfig.maxArrayItems,
          maxStringLen: budgetConfig.maxStringLen,
          maxObjectKeys: budgetConfig.maxObjectKeys,
          focusPaths: focusOptions.focusPaths,
          directMatchPaths: focusOptions.directMatchPaths,
          isSearchFocus: focusOptions.isSearchFocus,
        });
        truncated = prunedResult.truncated;
        if (prunedResult.text) {
          sections.push(`${heading}\n\`\`\`json\n${prunedResult.text}\n\`\`\``);
        }
      } else {
        truncated = true;
      }
    }
  }

  const markdown = sections.join('\n\n');
  return {
    markdown,
    estimatedTokens: estimateTokens(markdown),
    truncated,
    budget: normalizedBudget,
  };
}

export function buildAiSummary(input) {
  return buildAiSummaryResult(input).markdown;
}
