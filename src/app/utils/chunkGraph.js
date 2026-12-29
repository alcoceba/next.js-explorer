import { THRESHOLD_MODEL_SIZE } from '../../helpers/constants';
import { getValueByteSize } from './object';

export const HEAVY_CHUNK_BYTES = 10 * 1024;
export const WARN_CHUNK_BYTES = Math.min(THRESHOLD_MODEL_SIZE.WARN, 16 * 1024);
export const ALERT_CHUNK_BYTES = Math.min(THRESHOLD_MODEL_SIZE.ALERT, 40 * 1024);
export const CRITICAL_CHUNK_BYTES = Math.min(THRESHOLD_MODEL_SIZE.CRITICAL, 60 * 1024);
export const DUPLICATE_PROP_MIN_BYTES = 1024;
export const DUPLICATE_BANNER_MIN_BYTES = 4096;

const MAX_FINGERPRINT_ENTRIES = 500;
const MAX_FINGERPRINT_CHARS = 256 * 1024;
const MAX_DUPLICATE_GROUPS = 15;

const MAX_FOCUS_SERVER_NODES = 6;
const MAX_FOCUS_CLIENT_NODES = 6;
const MAX_FOCUS_BUNDLE_NODES = 6;

const FLIGHT_REF_TOKEN_REGEX = /^\$(L|@|F|Q|W|K|B)?([0-9a-zA-Z]+)$/;
const FILE_LIKE_CHUNK_REGEX = /(?:\/|\.(?:[cm]?js|css)(?:[?#]|$))/i;
const CSS_EXT_REGEX = /\.css(?:[?#]|$)/i;
const MAX_SCAN_DEPTH = 48;
const MAX_SCAN_NODES = 20000;

const NEXT_INTERNAL_COMPONENT_REGEX =
  /^(?:OuterLayoutRouter|InnerLayoutRouter|RenderFromTemplateContext|ScrollAndFocusHandler|RedirectBoundary|RedirectErrorBoundary|NotFoundBoundary|HTTPAccessFallbackBoundary|HTTPAccessFallbackErrorBoundary|ErrorBoundary|GlobalError|LoadingBoundary|SegmentViewNode|TemplateContext|ClientPageRoot|ClientSegmentRoot|MetadataBoundary|ViewportBoundary|OutletBoundary|AsyncMetadata|BailoutToCSR|PreloadChunks|ServerInsertedHTMLProvider|AppRouter|LayoutRouter|HotReload|DevRootHTTPAccessFallbackBoundary|ClientMetadata|ParallelRouterKey|MetadataOutlet)$/i;

const NEXT_INTERNAL_PATH_REGEX = /(?:^|\/)(?:node_modules\/next|next\/dist)\//i;

export const LAYOUT_METRICS = {
  NODE_WIDTH: 224,
  NODE_HEIGHT: 90,
  BUNDLE_WIDTH: 204,
  BUNDLE_HEIGHT: 56,
  COLUMN_GAP: 88,
  INTERNAL_SUBCOL_GAP: 64,
  BOUNDARY_EXTRA_GAP: 36,
  ROW_GAP: 14,
  LANE_PADDING_X: 14,
  LANE_HEADER_HEIGHT: 44,
  LANE_PADDING_BOTTOM: 16,
  PADDING_X: 24,
  PADDING_Y: 18,
};

const getChunkPayloadInfo = (chunk, index) => {
  const indexStr = String(index);
  if (!chunk || typeof chunk !== 'object') {
    return { payload: chunk, field: null, basePath: [indexStr] };
  }
  if ('content' in chunk) {
    return { payload: chunk.content, field: 'content', basePath: [indexStr, 'content'] };
  }
  if ('value' in chunk) {
    return { payload: chunk.value, field: 'value', basePath: [indexStr, 'value'] };
  }
  if ('raw' in chunk) {
    return { payload: chunk.raw, field: 'raw', basePath: [indexStr, 'raw'] };
  }
  return { payload: chunk, field: null, basePath: [indexStr] };
};

export function getChunkSeverity(bytes) {
  if (bytes >= CRITICAL_CHUNK_BYTES || bytes > THRESHOLD_MODEL_SIZE.CRITICAL) return 'critical';
  if (bytes >= ALERT_CHUNK_BYTES || bytes > THRESHOLD_MODEL_SIZE.ALERT) return 'alert';
  if (bytes >= WARN_CHUNK_BYTES || bytes > THRESHOLD_MODEL_SIZE.WARN) return 'warn';
  return 'normal';
}

export function getHumanRoleLabel(node) {
  if (!node) return 'Chunk';
  if (node.nodeType === 'bundle') return 'JS Bundle';
  if (node.isNextInternal) return 'Next.js Internal';
  switch (node.kind) {
    case 'root':
      return 'Server Root';
    case 'client':
      return 'Client Component';
    case 'stream':
      return 'Async Stream';
    case 'suspense':
      return 'Suspense';
    case 'hints':
      return 'Preload Hint';
    case 'symbol':
      return 'React Symbol';
    default:
      return 'Server Data';
  }
}

const cleanModuleStem = (rawSpecifier) => {
  if (typeof rawSpecifier !== 'string') return null;
  const withoutAnnotations = rawSpecifier.split(/\s+\[/)[0].split(/[?#]/)[0].trim();
  if (!withoutAnnotations) return null;
  const segments = withoutAnnotations.replace(/\\/g, '/').split('/').filter(Boolean);
  if (segments.length === 0) return null;
  const last = segments[segments.length - 1].replace(/\.(?:[jt]sx?|[cm]?js)$/i, '');
  if (!last) return null;
  if ((last === 'index' || last === 'page' || last === 'layout') && segments.length >= 2) {
    const parent = segments[segments.length - 2].replace(/[^a-zA-Z0-9_-]/g, '');
    if (parent) {
      const suffix = last === 'index' ? '' : last[0].toUpperCase() + last.slice(1);
      return parent[0].toUpperCase() + parent.slice(1) + suffix;
    }
  }
  return last;
};

const formatComponentTitle = (name) => {
  if (!name || typeof name !== 'string') return null;
  const trimmed = name.trim();
  if (!trimmed) return null;
  if (/^[A-Z][A-Za-z0-9_$]*$/.test(trimmed)) {
    return `<${trimmed} />`;
  }
  return trimmed;
};

const normalizeBundleDisplayPath = (rawPath) => {
  if (typeof rawPath !== 'string') return '';
  const clean = rawPath.split(/[?#]/)[0].trim().replace(/\\/g, '/');
  if (!clean) return '';
  const afterNextStatic = clean.replace(/^.*\/_next\/static\//i, '').replace(/^static\//i, '');
  return afterNextStatic.replace(/^\/+/, '');
};

const extractDeclaredBundleRefs = (rawChunksList) => {
  if (!Array.isArray(rawChunksList) || rawChunksList.length === 0) return [];

  const refs = [];
  const seen = new Set();

  // Webpack Flight manifests often encode pairs: [chunkId, "static/chunks/294-abc.js", ...]
  const looksLikeAlternatingPairs =
    rawChunksList.length >= 2 &&
    rawChunksList.length % 2 === 0 &&
    typeof rawChunksList[1] === 'string' &&
    FILE_LIKE_CHUNK_REGEX.test(rawChunksList[1]) &&
    !FILE_LIKE_CHUNK_REGEX.test(String(rawChunksList[0] ?? ''));

  if (looksLikeAlternatingPairs) {
    for (let i = 0; i < rawChunksList.length; i += 2) {
      const chunkId = String(rawChunksList[i] ?? '').trim();
      const fileRef = String(rawChunksList[i + 1] ?? '').trim();
      if (!fileRef || CSS_EXT_REGEX.test(fileRef)) continue;
      const normalized = normalizeBundleDisplayPath(fileRef);
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        refs.push({ chunkId: chunkId || null, path: normalized, isFilePath: true });
      }
    }
    return refs;
  }

  for (let i = 0; i < rawChunksList.length; i++) {
    const item = rawChunksList[i];
    if (item === null || item === undefined) continue;
    const str = String(item).trim();
    if (!str || CSS_EXT_REGEX.test(str)) continue;
    const isFile = FILE_LIKE_CHUNK_REGEX.test(str);
    const normalized = isFile ? normalizeBundleDisplayPath(str) : str;
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      refs.push({ chunkId: isFile ? null : normalized, path: normalized, isFilePath: isFile });
    }
  }

  return refs;
};

const CSS_MODULE_CLASS_REGEX =
  /\b([A-Z][A-Za-z0-9]{2,30})_[a-zA-Z][a-zA-Z0-9-]*__[a-zA-Z0-9_-]{4,}\b/;
const GENERIC_CHUNK_NAME_REGEX =
  /^(?:webpack|framework|main(?:-app)?|polyfills|vendors|commons|runtime|app-pages-internals|page|layout|\d+|[0-9a-f]{6,}|_[0-9a-f_]+)$/i;
const IGNORED_PROP_SIGNATURE_KEYS = new Set([
  'children',
  'className',
  'style',
  'key',
  'ref',
  'parallelRouterKey',
  'segmentPath',
  'template',
  'templateStyles',
  'templateScripts',
  'errorComponent',
  'errorStyles',
  'errorScripts',
  'loading',
  'notFound',
  'notFoundStyles',
  'forbidden',
  'unauthorized',
  'childProp',
]);

const extractRouteHintFromBundles = (bundleRefs) => {
  if (!Array.isArray(bundleRefs) || bundleRefs.length === 0) return null;

  for (let i = 0; i < bundleRefs.length; i++) {
    const raw = bundleRefs[i]?.path || '';
    if (!raw || !bundleRefs[i]?.isFilePath) continue;

    // Match Next.js App Router route chunks like chunks/app/products/page-9f8e1a.js or chunks/app/layout-f31e.js
    const appRouteMatch = /(?:^|\/)chunks\/app\/(.+?)(?:-[0-9a-f]{6,}|\._\.[^/]+)?\.m?js$/i.exec(
      raw
    );
    if (appRouteMatch && appRouteMatch[1]) {
      const cleaned = appRouteMatch[1]
        .split('/')
        .filter((seg) => seg && !/^\(.+\)$/.test(seg))
        .join('/');
      if (cleaned && cleaned.length <= 32) {
        return cleaned === 'layout' || cleaned === 'page' ? `app/${cleaned}` : cleaned;
      }
    }
  }

  for (let i = 0; i < bundleRefs.length; i++) {
    const raw = bundleRefs[i]?.path || '';
    if (!raw || !bundleRefs[i]?.isFilePath) continue;
    const base =
      raw
        .split('/')
        .pop()
        ?.replace(/\.m?js$/i, '') || '';
    const withoutHash = base.replace(/(?:-[0-9a-f]{6,}|[._][0-9a-f]{6,}|_)+$/i, '');
    if (
      withoutHash &&
      withoutHash.length >= 3 &&
      withoutHash.length <= 28 &&
      /[a-zA-Z]{3,}/.test(withoutHash) &&
      !GENERIC_CHUNK_NAME_REGEX.test(withoutHash)
    ) {
      return withoutHash;
    }
  }

  return null;
};

const inferNameFromProps = (propsObj) => {
  if (!propsObj || typeof propsObj !== 'object') return null;

  if (typeof propsObj.className === 'string') {
    const cssMod = CSS_MODULE_CLASS_REGEX.exec(propsObj.className);
    if (cssMod && cssMod[1]) {
      return formatComponentTitle(cssMod[1]);
    }
  }

  const rawHint =
    typeof propsObj['data-testid'] === 'string'
      ? propsObj['data-testid'].trim()
      : typeof propsObj.id === 'string'
        ? propsObj.id.trim()
        : '';

  if (
    rawHint &&
    rawHint.length >= 3 &&
    rawHint.length <= 26 &&
    /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(rawHint) &&
    !/^[0-9a-f-]{16,}$/i.test(rawHint)
  ) {
    const pascal = rawHint
      .split(/[-_]+/)
      .filter(Boolean)
      .map((part) => part[0].toUpperCase() + part.slice(1))
      .join('');
    if (pascal.length >= 3) {
      return `<${pascal} />`;
    }
  }

  return null;
};

const buildPropsSignature = (entries) => {
  const names = [];
  for (let i = 0; i < entries.length && names.length < 3; i++) {
    const key = entries[i][0];
    if (!key || IGNORED_PROP_SIGNATURE_KEYS.has(key) || key.startsWith('$')) continue;
    names.push(key);
  }
  if (names.length === 0) return null;
  const suffix =
    entries.filter(([k]) => !IGNORED_PROP_SIGNATURE_KEYS.has(k)).length > 3 ? ', …' : '';
  return `props: ${names.join(', ')}${suffix}`;
};

const detectNextInternalClient = ({ exportName, stem, moduleId }) => {
  if (exportName && NEXT_INTERNAL_COMPONENT_REGEX.test(exportName)) return true;
  if (stem && NEXT_INTERNAL_COMPONENT_REGEX.test(stem)) return true;
  if (typeof moduleId === 'string' && NEXT_INTERNAL_PATH_REGEX.test(moduleId)) return true;
  return false;
};

const parseClientModuleMetadata = (chunk, fallbackKey) => {
  const { content, raw } = chunk || {};

  if (Array.isArray(content)) {
    const [rawId, rawChunks, rawExportName] = content;
    const exportName = typeof rawExportName === 'string' ? rawExportName.trim() : '';
    const stem = cleanModuleStem(typeof rawId === 'string' ? rawId : '');
    const explicitExport = exportName && exportName !== 'default' && exportName !== '*';
    const moduleId = rawId !== undefined && rawId !== null ? String(rawId) : null;
    const bundleRefs = extractDeclaredBundleRefs(rawChunks);
    const routeHint = !explicitExport && !stem ? extractRouteHintFromBundles(bundleRefs) : null;
    const isAnonymousModule = !explicitExport && !stem;
    const baseTitle = explicitExport
      ? formatComponentTitle(exportName)
      : stem
        ? formatComponentTitle(stem)
        : routeHint && moduleId && moduleId.trim()
          ? `${routeHint} (#${moduleId.trim()})`
          : moduleId && moduleId.trim()
            ? `Module #${moduleId.trim()}`
            : `Client #${fallbackKey}`;

    return {
      title: baseTitle,
      moduleId,
      exportName: exportName || 'default',
      bundleRefs,
      routeHint,
      isAnonymousModule,
      isNextInternal: detectNextInternalClient({ exportName, stem, moduleId }),
    };
  }

  if (content && typeof content === 'object') {
    const rawId = content.id ?? content.specifier ?? content.name ?? null;
    const exportName =
      typeof (content.exportName ?? content.name) === 'string'
        ? String(content.exportName ?? content.name).trim()
        : '';
    const stem = cleanModuleStem(typeof rawId === 'string' ? rawId : '');
    const explicitExport = exportName && exportName !== 'default' && exportName !== '*';
    const moduleId = rawId !== null ? String(rawId) : null;
    const bundleRefs = extractDeclaredBundleRefs(content.chunks);
    const routeHint = !explicitExport && !stem ? extractRouteHintFromBundles(bundleRefs) : null;
    const isAnonymousModule = !explicitExport && !stem;
    const baseTitle = explicitExport
      ? formatComponentTitle(exportName)
      : stem
        ? formatComponentTitle(stem)
        : routeHint && moduleId && moduleId.trim()
          ? `${routeHint} (#${moduleId.trim()})`
          : moduleId && moduleId.trim()
            ? `Module #${moduleId.trim()}`
            : `Client #${fallbackKey}`;

    return {
      title: baseTitle,
      moduleId,
      exportName: exportName || 'default',
      bundleRefs,
      routeHint,
      isAnonymousModule,
      isNextInternal: detectNextInternalClient({ exportName, stem, moduleId }),
    };
  }

  const rawLabel =
    typeof content === 'string' && content.trim()
      ? content.trim()
      : typeof raw === 'string' && raw.trim()
        ? raw.trim()
        : `Client #${fallbackKey}`;

  return {
    title: rawLabel.slice(0, 36),
    moduleId: null,
    exportName: null,
    bundleRefs: [],
    routeHint: null,
    isAnonymousModule: false,
    isNextInternal: false,
  };
};

const isReactElementTuple = (val) =>
  Array.isArray(val) && val.length >= 4 && val[0] === '$' && typeof val[1] === 'string';

const deriveServerChunkTitle = (chunk, payload, key) => {
  const type = chunk?.type || 'Data';

  if (type === 'Symbol') {
    const sym = typeof payload === 'string' ? payload : String(chunk?.value ?? '$Symbol');
    return sym.length > 28 ? `${sym.slice(0, 27)}…` : sym;
  }

  if (type === 'Hints') {
    if (Array.isArray(payload) && typeof payload[0] === 'string') {
      const target = normalizeBundleDisplayPath(payload[0]).split('/').pop() || payload[0];
      return `Hint · ${target.slice(0, 24)}`;
    }
    return 'Preload Hints';
  }

  if (type === 'Text') {
    const text = typeof payload === 'string' ? payload.replace(/\s+/g, ' ').trim() : '';
    if (!text) return 'Text Chunk';
    return text.length > 26 ? `"${text.slice(0, 25)}…"` : `"${text}"`;
  }

  if (type === 'Binary') {
    return 'Binary Stream';
  }

  if (isReactElementTuple(payload)) {
    const elType = payload[1];
    if (elType === 'html' || key === '0') return 'RootLayout';
    if (elType === '$Sreact.suspense') return 'Suspense Boundary';
    if (elType === '$Sreact.fragment') return 'Fragment Tree';
    if (!elType.startsWith('$')) {
      const props = payload[3];
      const hintId =
        props && typeof props === 'object' && typeof props.id === 'string' && props.id.trim()
          ? `#${props.id.trim()}`
          : '';
      return `<${elType}${hintId}>`;
    }
  }

  if (Array.isArray(payload)) {
    for (let i = 0; i < Math.min(payload.length, 6); i++) {
      const item = payload[i];
      if (isReactElementTuple(item)) {
        if (item[1] === 'html' || key === '0') return 'RootLayout';
        if (item[1] === '$Sreact.suspense') return 'Suspense Boundary';
        if (!item[1].startsWith('$')) return `<${item[1]}> Tree`;
      }
    }
    if (
      key === '0' ||
      (payload.length >= 2 &&
        typeof payload[0] === 'object' &&
        payload[0] !== null &&
        'buildId' in payload[0])
    ) {
      return 'RootLayout';
    }
    if (typeof payload[0] === 'string' && payload.length >= 2 && typeof payload[1] === 'object') {
      const seg = payload[0].trim() || '/';
      return seg.startsWith('$') ? `RSC Tree #${key}` : `Route (${seg.slice(0, 20)})`;
    }
    return key === '0' ? 'RootLayout' : `List (${payload.length})`;
  }

  if (payload && typeof payload === 'object') {
    const keys = Object.keys(payload);
    if (keys.length === 1) {
      return keys[0].slice(0, 28);
    }
    if (keys.length > 1) {
      const joined = keys.slice(0, 2).join(', ');
      return keys.length > 2 ? `{ ${joined}, … }` : `{ ${joined} }`;
    }
    return 'Empty Object';
  }

  if (key === '0') return 'RootLayout';
  return `Chunk #${key}`;
};

const summarizeValuePreview = (val) => {
  if (val === null) return 'null';
  if (val === undefined) return 'undefined';
  if (Array.isArray(val)) return `Array(${val.length})`;
  if (typeof val === 'object') return `{${Object.keys(val).length} keys}`;
  if (typeof val === 'string') {
    return val.length > 22 ? `"${val.slice(0, 21)}…"` : `"${val}"`;
  }
  return String(val);
};

const computePayloadBreakdown = (payload, basePath, limit = 4) => {
  if (!payload || typeof payload !== 'object') return [];

  let target = payload;
  let extraSegments = [];

  if (!Array.isArray(target)) {
    const topKeys = Object.keys(target);
    if (
      topKeys.length === 1 &&
      target[topKeys[0]] &&
      typeof target[topKeys[0]] === 'object' &&
      !Array.isArray(target[topKeys[0]]) &&
      Object.keys(target[topKeys[0]]).length > 1
    ) {
      extraSegments = [topKeys[0]];
      target = target[topKeys[0]];
    }
  }

  const isArr = Array.isArray(target);
  const rawEntries = isArr
    ? target.map((val, idx) => ({ key: String(idx), label: `[${idx}]`, val }))
    : Object.entries(target).map(([k, val]) => ({ key: k, label: k, val }));

  if (rawEntries.length === 0) return [];

  const totalBytes = Math.max(1, getValueByteSize(target));

  return rawEntries
    .map((item) => {
      const bytes = getValueByteSize(item.val);
      const percentage = Math.min(100, Math.round((bytes / totalBytes) * 100));
      const relativeSegments = [...extraSegments, item.key];
      return {
        key: item.key,
        label: item.label,
        preview: summarizeValuePreview(item.val),
        bytes,
        percentage,
        pathSegments: [...basePath, ...relativeSegments],
        relativeSegments,
      };
    })
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, limit);
};

const matchBundleResource = (bundleRef, resourceEntries) => {
  if (!Array.isArray(resourceEntries) || resourceEntries.length === 0) return null;

  const targetPath = bundleRef.path.toLowerCase();
  const targetBasename = targetPath.split('/').pop() || targetPath;

  for (let i = 0; i < resourceEntries.length; i++) {
    const entry = resourceEntries[i];
    if (!entry || typeof entry !== 'object') continue;
    if (entry.category !== 'next-chunk' && entry.category !== 'script') continue;
    const rawPathname = String(entry.pathname || entry.url || '')
      .split(/[?#]/)[0]
      .toLowerCase();
    if (!rawPathname) continue;

    if (bundleRef.isFilePath) {
      if (rawPathname.endsWith(targetPath) || rawPathname.endsWith(`/${targetBasename}`)) {
        return entry;
      }
    } else if (bundleRef.chunkId) {
      const escaped = bundleRef.chunkId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const chunkPrefixRegex = new RegExp(
        `/(?:chunks/)?${escaped}(?:[-._][a-z0-9_-]+)?\\.m?js$`,
        'i'
      );
      if (chunkPrefixRegex.test(rawPathname)) {
        return entry;
      }
    }
  }

  return null;
};

const formatCompactBytes = (bytes) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  return kb >= 100 ? `${Math.round(kb)} KB` : `${kb.toFixed(1)} KB`;
};

const computeInsightsForGraph = (graph) => {
  const { chunkNodes, bundleNodes, totalPayloadBytes, counts } = graph;
  if (!chunkNodes || chunkNodes.length === 0) {
    return {
      headline: null,
      hotspots: [],
      heaviestPathNodeIds: new Set(),
      totalClientPropsBytes: 0,
      appClientCount: 0,
    };
  }

  const appChunks = chunkNodes.filter((n) => !isInternalOrNoiseNode(n));
  const candidates = appChunks.length > 0 ? appChunks : chunkNodes;

  const appClients = candidates
    .filter((n) => n.kind === 'client')
    .sort((a, b) => b.totalClientCost - a.totalClientCost || b.ownBytes - a.ownBytes);

  const boundaryCrossers = candidates
    .filter((n) => n.crossesClientBoundary)
    .sort((a, b) => b.ownBytes - a.ownBytes);

  const heaviestServerChunks = candidates
    .filter((n) => n.kind !== 'client')
    .sort((a, b) => b.ownBytes - a.ownBytes);

  const streamChunks = candidates
    .filter((n) => n.kind === 'stream' || n.kind === 'suspense')
    .sort((a, b) => b.ownBytes - a.ownBytes);

  const heaviestBundles = [...bundleNodes]
    .filter((b) => b.ownBytes > 0)
    .sort((a, b) => b.ownBytes - a.ownBytes);

  const totalClientPropsBytes = appClients.reduce((sum, c) => sum + (c.propsBytes || 0), 0);

  // Pick the #1 focal bottleneck for the TL;DR diagnosis banner and Heaviest Path preset
  const primaryCrosser = boundaryCrossers[0] || null;
  const primaryClient = appClients[0] || null;
  const primaryServer = heaviestServerChunks[0] || null;

  let headline;
  let focusNode = null;

  if (
    primaryCrosser &&
    (primaryCrosser.ownBytes >= HEAVY_CHUNK_BYTES || primaryCrosser.percentage >= 25)
  ) {
    focusNode = primaryCrosser;
    const consumer = primaryCrosser.clientConsumers[0];
    const consumerNode = consumer ? graph.nodeById.get(consumer.clientNodeId) : null;
    const jsSuffix =
      consumerNode && consumerNode.bundleBytes > 0
        ? ` (+${formatCompactBytes(consumerNode.bundleBytes)} JS)`
        : '';
    headline = {
      tone: primaryCrosser.severity === 'critical' ? 'critical' : 'warn',
      badge: 'Biggest bottleneck',
      message: `Chunk #${primaryCrosser.key} (${primaryCrosser.title} · ${formatCompactBytes(primaryCrosser.ownBytes)}, ${primaryCrosser.percentage}%) crosses $L${consumer?.clientKey || ''} into ${consumer?.clientTitle || 'client'}${jsSuffix}.`,
      focusNodeId: primaryCrosser.id,
    };
  } else if (primaryClient && primaryClient.totalClientCost >= HEAVY_CHUNK_BYTES) {
    focusNode = primaryClient;
    const parts = [];
    if (primaryClient.propsBytes > 0)
      parts.push(`${formatCompactBytes(primaryClient.propsBytes)} props`);
    if (primaryClient.bundleBytes > 0) {
      parts.push(
        `${formatCompactBytes(primaryClient.bundleBytes)} JS (${primaryClient.bundleCount})`
      );
    }
    headline = {
      tone: primaryClient.totalClientCost >= ALERT_CHUNK_BYTES ? 'warn' : 'info',
      badge: 'Heaviest client boundary',
      message: `${primaryClient.title} pulls ${parts.join(' + ')} into the browser.`,
      focusNodeId: primaryClient.id,
    };
  } else if (primaryServer && primaryServer.ownBytes >= HEAVY_CHUNK_BYTES) {
    focusNode = primaryServer;
    headline = {
      tone: primaryServer.severity === 'critical' ? 'critical' : 'warn',
      badge: 'Largest payload chunk',
      message: `Chunk #${primaryServer.key} (${primaryServer.title}) takes ${formatCompactBytes(primaryServer.ownBytes)} (${primaryServer.percentage}% of RSC payload).`,
      focusNodeId: primaryServer.id,
    };
  } else {
    focusNode = primaryClient || primaryServer || chunkNodes[0];
    const hiddenNote =
      counts.internals > 0 ? ` · ${counts.internals} Next.js internals folded` : '';
    headline = {
      tone: 'ok',
      badge: 'Healthy RSC payload',
      message: `${formatCompactBytes(totalPayloadBytes)} across ${appClients.length} app client ${appClients.length === 1 ? 'component' : 'components'}${hiddenNote}.`,
      focusNodeId: focusNode?.id || null,
    };
  }

  const heaviestPathNodeIds = focusNode
    ? getConnectedSubgraph(graph, focusNode.id).nodeIds
    : new Set();

  // Build up to 4 distinct, meaningful "Where to start" clickable hotspots (skip trivial <1KB noise)
  const hotspots = [];
  const addedIds = new Set();
  const pushHotspot = (item) => {
    if (!item?.node || addedIds.has(item.node.id) || hotspots.length >= 4) return;
    addedIds.add(item.node.id);
    hotspots.push(item);
  };

  const meaningfulCrosser =
    primaryCrosser && primaryCrosser.ownBytes >= 1024 ? primaryCrosser : null;
  const meaningfulStreams = streamChunks.filter(
    (n) => n.chunkType !== 'Symbol' && n.ownBytes >= 100
  );

  const clientOutweighsCrosser =
    primaryClient &&
    (!meaningfulCrosser || (primaryClient.propsBytes || 0) > meaningfulCrosser.ownBytes * 1.25);

  if (clientOutweighsCrosser) {
    const costSummary =
      primaryClient.bundleBytes > 0
        ? `${formatCompactBytes(primaryClient.propsBytes || primaryClient.ownBytes)} props + ${formatCompactBytes(primaryClient.bundleBytes)} JS`
        : `${formatCompactBytes(primaryClient.propsBytes || primaryClient.ownBytes)} props · ${primaryClient.bundleCount} JS`;
    const propHint = primaryClient.propsSignature ? ` · ${primaryClient.propsSignature}` : '';
    pushHotspot({
      node: primaryClient,
      tag: 'Heaviest Client',
      tone: primaryClient.totalClientCost >= ALERT_CHUNK_BYTES ? 'warn' : 'info',
      title: primaryClient.title,
      detail: `${costSummary}${propHint}`,
    });
  }

  if (meaningfulCrosser) {
    const consumer = meaningfulCrosser.clientConsumers[0];
    pushHotspot({
      node: meaningfulCrosser,
      tag: 'Client Payload',
      tone: meaningfulCrosser.severity === 'critical' ? 'critical' : 'warn',
      title: `#${meaningfulCrosser.key} · ${meaningfulCrosser.title}`,
      detail: `${formatCompactBytes(meaningfulCrosser.ownBytes)} (${meaningfulCrosser.percentage}%) → ${consumer?.clientTitle || 'Client'}`,
    });
  } else if (primaryServer && primaryServer.ownBytes >= 512) {
    pushHotspot({
      node: primaryServer,
      tag: 'Largest Chunk',
      tone:
        primaryServer.severity === 'critical'
          ? 'critical'
          : primaryServer.ownBytes >= HEAVY_CHUNK_BYTES
            ? 'warn'
            : 'info',
      title: `#${primaryServer.key} · ${primaryServer.title}`,
      detail: `${formatCompactBytes(primaryServer.ownBytes)} (${primaryServer.percentage}% of payload)`,
    });
  }

  if (!clientOutweighsCrosser && primaryClient) {
    const costSummary =
      primaryClient.bundleBytes > 0
        ? `${formatCompactBytes(primaryClient.propsBytes || primaryClient.ownBytes)} props + ${formatCompactBytes(primaryClient.bundleBytes)} JS`
        : `${formatCompactBytes(primaryClient.propsBytes || primaryClient.ownBytes)} props · ${primaryClient.bundleCount} JS`;
    pushHotspot({
      node: primaryClient,
      tag: 'Heaviest Client',
      tone: primaryClient.totalClientCost >= ALERT_CHUNK_BYTES ? 'warn' : 'info',
      title: primaryClient.title,
      detail: costSummary,
    });
  }

  if (meaningfulStreams[0]) {
    pushHotspot({
      node: meaningfulStreams[0],
      tag: 'Async Stream',
      tone: 'info',
      title: `#${meaningfulStreams[0].key} · ${meaningfulStreams[0].title}`,
      detail: `Streamed asynchronously ($@${meaningfulStreams[0].key}) · ${formatCompactBytes(meaningfulStreams[0].ownBytes)}`,
    });
  }

  if (heaviestBundles[0]) {
    pushHotspot({
      node: heaviestBundles[0],
      tag: 'Largest JS Bundle',
      tone: heaviestBundles[0].ownBytes >= ALERT_CHUNK_BYTES ? 'warn' : 'ok',
      title: heaviestBundles[0].shortName,
      detail: `${formatCompactBytes(heaviestBundles[0].ownBytes)}${heaviestBundles[0].duration > 0 ? ` · ${Math.round(heaviestBundles[0].duration)}ms` : ''}`,
    });
  }

  return {
    headline,
    hotspots,
    heaviestPathNodeIds,
    totalClientPropsBytes,
    appClientCount: appClients.length,
  };
};

const fnv1a32 = (str, seed = 2166136261) => {
  let hash = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
};

const fingerprintPropValue = (value) => {
  if (value === null || value === undefined || typeof value !== 'object') {
    if (typeof value !== 'string' || value.length < DUPLICATE_PROP_MIN_BYTES) {
      return null;
    }
  }
  let serialized;
  try {
    serialized = typeof value === 'string' ? value : JSON.stringify(value);
  } catch {
    return null;
  }
  if (typeof serialized !== 'string' || serialized.length < DUPLICATE_PROP_MIN_BYTES) {
    return null;
  }
  const capped =
    serialized.length > MAX_FINGERPRINT_CHARS
      ? serialized.slice(0, MAX_FINGERPRINT_CHARS)
      : serialized;
  const h1 = fnv1a32(capped, 2166136261);
  const h2 = fnv1a32(capped, 0x9e3779b9);
  const prefix = capped.slice(0, 64);
  return {
    hash: `${serialized.length}:${h1}:${h2}:${prefix}`,
    bytes: serialized.length,
  };
};

/**
 * Build a directed RSC Flight chunk & JS bundle topology graph from parsed Flight chunks
 * and optional normalized ResourceTiming entries.
 */
export function buildChunkGraph(chunks, resources = null) {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    return {
      nodes: [],
      chunkNodes: [],
      bundleNodes: [],
      edges: [],
      nodeById: new Map(),
      totalPayloadBytes: 0,
      totalBundleBytes: 0,
      counts: {
        all: 0,
        chunks: 0,
        appChunks: 0,
        client: 0,
        appClient: 0,
        heavy: 0,
        stream: 0,
        noise: 0,
        internals: 0,
        bundles: 0,
      },
      insights: {
        headline: null,
        hotspots: [],
        heaviestPathNodeIds: new Set(),
        totalClientPropsBytes: 0,
        appClientCount: 0,
      },
      duplicateProps: [],
      duplicateSummary: {
        groupCount: 0,
        totalWastedBytes: 0,
        crossComponentCount: 0,
      },
    };
  }

  const resourceEntries = Array.isArray(resources?.entries) ? resources.entries : [];
  const totalPayloadBytes = getValueByteSize(chunks);
  const chunkNodes = [];
  const firstNodeByKey = new Map();
  const nodeById = new Map();

  // Pass 1: create chunk nodes and extract intrinsic metadata.
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const key = chunk?.key !== undefined && chunk?.key !== null ? String(chunk.key) : String(i);
    const chunkType = chunk?.type || 'Unknown';
    const id = `chunk-${i}`;
    const ownBytes = getValueByteSize(chunk);
    const percentage =
      totalPayloadBytes > 0
        ? Math.min(100, Number(((ownBytes / totalPayloadBytes) * 100).toFixed(1)))
        : 0;
    const { payload, basePath } = getChunkPayloadInfo(chunk, i);
    const isClient = chunkType === 'Instance' || chunkType === 'Module';
    const clientMeta = isClient ? parseClientModuleMetadata(chunk, key) : null;

    let kind = 'server';
    if (isClient) {
      kind = 'client';
    } else if (chunkType === 'Hints') {
      kind = 'hints';
    } else if (chunkType === 'Symbol') {
      const symText = String(payload ?? chunk?.value ?? '');
      kind = symText.includes('suspense') ? 'suspense' : 'symbol';
    }

    const title = isClient ? clientMeta.title : deriveServerChunkTitle(chunk, payload, key);
    const breakdown = isClient ? [] : computePayloadBreakdown(payload, basePath, 4);

    const node = {
      id,
      nodeType: 'chunk',
      index: i,
      key,
      chunkType,
      kind,
      isNextInternal: Boolean(clientMeta?.isNextInternal),
      isAnonymousModule: Boolean(clientMeta?.isAnonymousModule),
      routeHint: clientMeta?.routeHint || null,
      propsSignature: null,
      title,
      roleLabel: '',
      ownBytes,
      retainedBytes: ownBytes,
      percentage,
      severity: getChunkSeverity(ownBytes),
      basePath,
      payload,
      breakdown,
      moduleId: clientMeta?.moduleId || null,
      exportName: clientMeta?.exportName || null,
      declaredBundleRefs: clientMeta?.bundleRefs || [],
      propsBytes: 0,
      propsBreakdown: [],
      duplicateProps: [],
      duplicateWastedBytes: 0,
      bundleBytes: 0,
      bundleCount: 0,
      totalClientCost: 0,
      bundles: [],
      crossesClientBoundary: false,
      clientConsumers: [],
      incomingEdges: [],
      outgoingEdges: [],
      hotspot: {
        key,
        type: chunkType,
        index: i,
        label: `Chunk #${key} (${title})`,
        bytes: ownBytes,
        percentage,
        pathSegments: [String(i)],
        relativeSegments: [],
      },
    };

    chunkNodes.push(node);
    nodeById.set(id, node);
    if (!firstNodeByKey.has(key)) {
      firstNodeByKey.set(key, node);
    }
  }

  // Pass 2: scan chunk payloads for $ references, React element client boundaries, and Suspense.
  const edgeMap = new Map();
  const propFingerprints = new Map();
  let fingerprintCount = 0;
  let scanBudget = 0;

  const upsertEdge = (sourceId, targetId, refType, refLabel, extra = {}) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const edgeKey = `${sourceId}->${targetId}`;
    const existing = edgeMap.get(edgeKey);
    const priority = { client: 5, stream: 4, action: 3, bundle: 3, typed: 2, direct: 1 };

    if (!existing) {
      edgeMap.set(edgeKey, {
        id: edgeKey,
        source: sourceId,
        target: targetId,
        refType,
        refLabel,
        propsBytes: extra.propsBytes || 0,
        propName: extra.propName || null,
      });
      return;
    }

    if ((priority[refType] || 0) > (priority[existing.refType] || 0)) {
      existing.refType = refType;
      existing.refLabel = refLabel;
    }
    if ((extra.propsBytes || 0) > existing.propsBytes) {
      existing.propsBytes = extra.propsBytes;
    }
    if (!existing.propName && extra.propName) {
      existing.propName = extra.propName;
    }
  };

  const collectRefsInSubtree = (val, outSet, depth = 0) => {
    if (depth > 16 || scanBudget >= MAX_SCAN_NODES) return;
    if (typeof val === 'string') {
      const m = FLIGHT_REF_TOKEN_REGEX.exec(val);
      if (m && firstNodeByKey.has(m[2])) {
        outSet.add(m[2]);
      }
      return;
    }
    if (!val || typeof val !== 'object') return;
    if (Array.isArray(val)) {
      if (isReactElementTuple(val)) return;
      for (let i = 0; i < val.length; i++) {
        collectRefsInSubtree(val[i], outSet, depth + 1);
      }
      return;
    }
    const vals = Object.values(val);
    for (let i = 0; i < vals.length; i++) {
      collectRefsInSubtree(vals[i], outSet, depth + 1);
    }
  };

  // Note: $L means "Lazy chunk" in Flight. It is ONLY a client boundary when the target
  // chunk is an Instance/Module (handled explicitly at the call site); server-to-server $L refs are direct.
  const classifyPrefix = (prefix) => {
    if (prefix === '@') return 'stream';
    if (prefix && prefix !== 'L') return 'typed';
    return 'direct';
  };

  const scanPayload = (val, sourceNode, pathSegments, depth) => {
    if (depth >= MAX_SCAN_DEPTH || scanBudget >= MAX_SCAN_NODES) return;
    scanBudget++;

    if (typeof val === 'string') {
      const match = FLIGHT_REF_TOKEN_REGEX.exec(val);
      if (match) {
        const [, prefix = '', refKey] = match;
        const targetNode = firstNodeByKey.get(refKey);
        if (targetNode && targetNode.id !== sourceNode.id) {
          const refType = targetNode.kind === 'client' ? 'client' : classifyPrefix(prefix);
          const refLabel = `$${prefix}${refKey}`;
          upsertEdge(sourceNode.id, targetNode.id, refType, refLabel);
        }
      }
      return;
    }

    if (!val || typeof val !== 'object') return;

    if (isReactElementTuple(val)) {
      const elType = val[1];
      const props = val[3];

      if (elType === '$Sreact.suspense' && sourceNode.kind === 'server') {
        sourceNode.hasSuspense = true;
      }

      const typeRefMatch = FLIGHT_REF_TOKEN_REGEX.exec(elType);
      const maybeClientNode = typeRefMatch ? firstNodeByKey.get(typeRefMatch[2]) : null;

      if (maybeClientNode && maybeClientNode.kind === 'client') {
        const propsObj = props && typeof props === 'object' && !Array.isArray(props) ? props : {};
        const nonChildrenEntries = Object.entries(propsObj).filter(([k]) => k !== 'children');
        const nonChildrenObj = {};
        const propChunkRefs = [];

        // Enrich minified numeric Module #... nodes with CSS Module / data-testid name & prop signature
        if (!maybeClientNode.propsSignature && nonChildrenEntries.length > 0) {
          maybeClientNode.propsSignature = buildPropsSignature(nonChildrenEntries);
        }
        if (maybeClientNode.isAnonymousModule) {
          const inferredName = inferNameFromProps(propsObj);
          if (inferredName) {
            maybeClientNode.title = maybeClientNode.moduleId
              ? `${inferredName} (#${maybeClientNode.moduleId})`
              : inferredName;
            maybeClientNode.isAnonymousModule = false;
            maybeClientNode.hotspot.label = `Chunk #${maybeClientNode.key} (${maybeClientNode.title})`;
          }
        }

        for (let i = 0; i < nonChildrenEntries.length; i++) {
          const [propKey, propVal] = nonChildrenEntries[i];
          if (propKey !== '__proto__') {
            nonChildrenObj[propKey] = propVal;
          }
          const foundKeys = new Set();
          collectRefsInSubtree(propVal, foundKeys, 0);
          foundKeys.forEach((refKey) => {
            const refNode = firstNodeByKey.get(refKey);
            if (refNode && refNode.kind !== 'client' && refNode.id !== sourceNode.id) {
              propChunkRefs.push({ propKey, refNode });
            }
          });

          if (!maybeClientNode.isNextInternal && fingerprintCount < MAX_FINGERPRINT_ENTRIES) {
            const fp = fingerprintPropValue(propVal);
            if (fp) {
              fingerprintCount++;
              let entry = propFingerprints.get(fp.hash);
              if (!entry) {
                entry = {
                  hash: fp.hash,
                  propKey,
                  bytes: fp.bytes,
                  count: 0,
                  byClient: new Map(),
                };
                propFingerprints.set(fp.hash, entry);
              }
              entry.count++;
              const existingClient = entry.byClient.get(maybeClientNode.id);
              if (existingClient) {
                existingClient.count++;
              } else {
                entry.byClient.set(maybeClientNode.id, {
                  nodeId: maybeClientNode.id,
                  title: maybeClientNode.title,
                  propKey,
                  count: 1,
                });
              }
            }
          }
        }

        const inlinePropsBytes =
          nonChildrenEntries.length > 0 ? getValueByteSize(nonChildrenObj) : 0;
        let referencedPropsBytes = 0;

        for (let i = 0; i < propChunkRefs.length; i++) {
          const { propKey, refNode } = propChunkRefs[i];
          referencedPropsBytes += refNode.ownBytes;
          if (!maybeClientNode.isNextInternal) {
            refNode.crossesClientBoundary = true;
            if (
              !refNode.clientConsumers.some(
                (item) => item.clientNodeId === maybeClientNode.id && item.propName === propKey
              )
            ) {
              refNode.clientConsumers.push({
                clientNodeId: maybeClientNode.id,
                clientKey: maybeClientNode.key,
                clientTitle: maybeClientNode.title,
                propName: propKey,
              });
            }
          }

          upsertEdge(sourceNode.id, refNode.id, 'direct', `$${refNode.key}`, {
            propName: propKey,
          });
          upsertEdge(refNode.id, maybeClientNode.id, 'client', `$L${maybeClientNode.key}`, {
            propsBytes: refNode.ownBytes,
            propName: propKey,
          });
        }

        const effectivePropsBytes = Math.max(inlinePropsBytes, referencedPropsBytes);
        maybeClientNode.propsBytes += effectivePropsBytes;

        if (maybeClientNode.propsBreakdown.length === 0 && nonChildrenEntries.length > 0) {
          const propBase = [...pathSegments, '3'];
          maybeClientNode.propsBreakdown = nonChildrenEntries
            .map(([k, v]) => {
              const directMatch = typeof v === 'string' ? FLIGHT_REF_TOKEN_REGEX.exec(v) : null;
              const linked = directMatch ? firstNodeByKey.get(directMatch[2]) : null;
              const itemBytes = linked ? linked.ownBytes : getValueByteSize(v);
              return {
                key: k,
                label: k,
                preview: linked ? `$${linked.key} (${linked.title})` : summarizeValuePreview(v),
                bytes: itemBytes,
                percentage:
                  effectivePropsBytes > 0
                    ? Math.min(100, Math.round((itemBytes / effectivePropsBytes) * 100))
                    : 0,
                pathSegments: linked ? linked.hotspot.pathSegments : [...propBase, k],
                relativeSegments: [],
              };
            })
            .sort((a, b) => b.bytes - a.bytes)
            .slice(0, 4);
        }

        if (propChunkRefs.length === 0 || inlinePropsBytes > 64) {
          upsertEdge(sourceNode.id, maybeClientNode.id, 'client', `$L${maybeClientNode.key}`, {
            propsBytes: inlinePropsBytes,
          });
        }

        if (props && typeof props === 'object') {
          if ('children' in propsObj) {
            scanPayload(
              propsObj.children,
              sourceNode,
              [...pathSegments, '3', 'children'],
              depth + 1
            );
          }
          for (let i = 0; i < nonChildrenEntries.length; i++) {
            const [k, v] = nonChildrenEntries[i];
            if (v && typeof v === 'object') {
              scanPayload(v, sourceNode, [...pathSegments, '3', k], depth + 1);
            }
          }
        }
        return;
      }

      if (elType.startsWith('$')) {
        scanPayload(elType, sourceNode, [...pathSegments, '1'], depth + 1);
      }
      if (props && typeof props === 'object') {
        scanPayload(props, sourceNode, [...pathSegments, '3'], depth + 1);
      }
      return;
    }

    if (Array.isArray(val)) {
      for (let i = 0; i < val.length && scanBudget < MAX_SCAN_NODES; i++) {
        scanPayload(val[i], sourceNode, [...pathSegments, String(i)], depth + 1);
      }
      return;
    }

    const entries = Object.entries(val);
    for (let i = 0; i < entries.length && scanBudget < MAX_SCAN_NODES; i++) {
      const [k, v] = entries[i];
      scanPayload(v, sourceNode, [...pathSegments, k], depth + 1);
    }
  };

  for (let i = 0; i < chunkNodes.length; i++) {
    const node = chunkNodes[i];
    if (node.kind === 'client' || node.kind === 'hints') continue;
    scanPayload(node.payload, node, node.basePath, 0);
  }

  // Pass 3: create Network JS Bundle nodes for Client Instances and link them.
  const bundleNodeByKey = new Map();
  let totalBundleBytes = 0;

  for (let i = 0; i < chunkNodes.length; i++) {
    const clientNode = chunkNodes[i];
    if (clientNode.kind !== 'client' || clientNode.declaredBundleRefs.length === 0) continue;

    for (let j = 0; j < clientNode.declaredBundleRefs.length; j++) {
      const bundleRef = clientNode.declaredBundleRefs[j];
      const matched = matchBundleResource(bundleRef, resourceEntries);

      if (!bundleRef.isFilePath && !matched && /^\d+$/.test(bundleRef.path)) {
        continue;
      }

      const displayPath = matched
        ? normalizeBundleDisplayPath(matched.pathname || matched.url)
        : bundleRef.isFilePath
          ? bundleRef.path
          : `chunks/${bundleRef.path}.js`;
      const bundleKey = displayPath.toLowerCase();
      let bundleNode = bundleNodeByKey.get(bundleKey);

      if (!bundleNode) {
        const bytes = matched
          ? matched.transferSize > 0
            ? matched.transferSize
            : matched.decodedBodySize || 0
          : 0;
        const shortName = displayPath.split('/').pop() || displayPath;
        bundleNode = {
          id: `bundle-${bundleNodeByKey.size}`,
          nodeType: 'bundle',
          kind: 'bundle',
          chunkType: 'JS Bundle',
          roleLabel: 'JS Bundle',
          isNextInternal: false,
          key: shortName,
          title: displayPath.startsWith('chunks/') ? displayPath : `chunks/${shortName}`,
          shortName,
          url: matched?.url || null,
          pathname: matched?.pathname || displayPath,
          ownBytes: bytes,
          retainedBytes: bytes,
          decodedBytes: matched?.decodedBodySize || 0,
          duration: matched?.duration || 0,
          cacheStatus: matched?.cacheStatus || null,
          isSlow: Boolean(matched?.isSlow),
          matchedResource: Boolean(matched),
          severity: getChunkSeverity(bytes),
          incomingEdges: [],
          outgoingEdges: [],
        };
        bundleNodeByKey.set(bundleKey, bundleNode);
        nodeById.set(bundleNode.id, bundleNode);
        totalBundleBytes += bytes;
      }

      clientNode.bundles.push(bundleNode);
      clientNode.bundleCount += 1;
      clientNode.bundleBytes += bundleNode.ownBytes;

      upsertEdge(clientNode.id, bundleNode.id, 'bundle', 'JS');
    }

    clientNode.totalClientCost = (clientNode.propsBytes || 0) + (clientNode.bundleBytes || 0);
  }

  const bundleNodes = Array.from(bundleNodeByKey.values());
  const allNodes = [...chunkNodes, ...bundleNodes];
  const edges = Array.from(edgeMap.values());

  // Wire adjacency lists and promote stream/action/root semantic kinds.
  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    const sourceNode = nodeById.get(edge.source);
    const targetNode = nodeById.get(edge.target);
    if (!sourceNode || !targetNode) continue;
    sourceNode.outgoingEdges.push(edge);
    targetNode.incomingEdges.push(edge);

    if (targetNode.kind === 'server' && edge.refType === 'stream') {
      targetNode.kind = 'stream';
    }
  }

  for (let i = 0; i < chunkNodes.length; i++) {
    const node = chunkNodes[i];
    if (node.kind === 'server' && node.hasSuspense && node.title.includes('Suspense')) {
      node.kind = 'suspense';
    }
    if (node.kind === 'server' && node.incomingEdges.length === 0) {
      node.kind = 'root';
    }
    node.roleLabel = getHumanRoleLabel(node);
  }

  // Compute transitive retained Flight payload bytes per chunk node (cycle-safe).
  for (let i = 0; i < chunkNodes.length; i++) {
    const startNode = chunkNodes[i];
    const visited = new Set([startNode.id]);
    const stack = [startNode];
    let retained = 0;

    while (stack.length > 0) {
      const curr = stack.pop();
      if (curr.nodeType === 'chunk') {
        retained += curr.ownBytes;
      }
      for (let e = 0; e < curr.outgoingEdges.length; e++) {
        const nextNode = nodeById.get(curr.outgoingEdges[e].target);
        if (nextNode && nextNode.nodeType === 'chunk' && !visited.has(nextNode.id)) {
          visited.add(nextNode.id);
          stack.push(nextNode);
        }
      }
    }

    startNode.retainedBytes = retained;
  }

  // Compute summary counts.
  let clientCount = 0;
  let appClientCount = 0;
  let heavyCount = 0;
  let streamCount = 0;
  let noiseCount = 0;
  let internalsCount = 0;
  let appChunksCount = 0;

  for (let i = 0; i < chunkNodes.length; i++) {
    const n = chunkNodes[i];
    if (n.kind === 'client') {
      clientCount++;
      if (!n.isNextInternal) appClientCount++;
    }
    if (n.ownBytes >= HEAVY_CHUNK_BYTES) heavyCount++;
    if (n.kind === 'stream' || n.kind === 'suspense' || n.hasSuspense) streamCount++;
    if (isNoiseNode(n)) noiseCount++;
    if (n.isNextInternal) internalsCount++;
    if (!isInternalOrNoiseNode(n)) appChunksCount++;
  }

  const duplicateProps = [];
  let dupIdx = 0;
  propFingerprints.forEach((entry) => {
    if (entry.count < 2) return;
    const clients = Array.from(entry.byClient.values());
    const distinctClients = clients.length;
    const crossComponent = distinctClients >= 2;
    const wastedBytes = entry.bytes * (entry.count - 1);
    duplicateProps.push({
      id: `dup-${++dupIdx}`,
      propKey: entry.propKey,
      bytes: entry.bytes,
      count: entry.count,
      wastedBytes,
      distinctClients,
      crossComponent,
      clients,
    });
  });

  duplicateProps.sort((a, b) => b.wastedBytes - a.wastedBytes);
  const topDuplicateProps = duplicateProps.slice(0, MAX_DUPLICATE_GROUPS);

  let totalWastedBytes = 0;
  let crossComponentCount = 0;
  for (let i = 0; i < topDuplicateProps.length; i++) {
    const group = topDuplicateProps[i];
    totalWastedBytes += group.wastedBytes;
    if (group.crossComponent) crossComponentCount++;
    for (let j = 0; j < group.clients.length; j++) {
      const targetNode = nodeById.get(group.clients[j].nodeId);
      if (targetNode) {
        targetNode.duplicateProps.push(group);
        targetNode.duplicateWastedBytes += group.wastedBytes;
      }
    }
  }

  const graph = {
    nodes: allNodes,
    chunkNodes,
    bundleNodes,
    edges,
    nodeById,
    totalPayloadBytes,
    totalBundleBytes,
    counts: {
      all: chunkNodes.length,
      chunks: chunkNodes.length,
      appChunks: appChunksCount,
      client: clientCount,
      appClient: appClientCount,
      heavy: heavyCount,
      stream: streamCount,
      noise: noiseCount,
      internals: internalsCount,
      bundles: bundleNodes.length,
    },
    insights: null,
    duplicateProps: topDuplicateProps,
    duplicateSummary: {
      groupCount: topDuplicateProps.length,
      totalWastedBytes,
      crossComponentCount,
    },
  };

  graph.insights = computeInsightsForGraph(graph);
  return graph;
}

export function isNoiseNode(node) {
  if (!node || node.nodeType !== 'chunk') return false;
  if (node.kind === 'hints') return true;
  if (node.kind === 'symbol') return true;
  return false;
}

export function isInternalOrNoiseNode(node) {
  if (!node || node.nodeType !== 'chunk') return false;
  return Boolean(node.isNextInternal) || isNoiseNode(node);
}

/**
 * Returns the full upstream (ancestors) and downstream (descendants) connected sets for a node.
 */
export function getConnectedSubgraph(graph, focusNodeId) {
  const nodeIds = new Set();
  const edgeIds = new Set();
  const upstreamNodeIds = new Set();
  const downstreamNodeIds = new Set();

  if (!graph || !focusNodeId || !graph.nodeById?.has(focusNodeId)) {
    return { nodeIds, edgeIds, upstreamNodeIds, downstreamNodeIds };
  }

  nodeIds.add(focusNodeId);

  const upStack = [focusNodeId];
  while (upStack.length > 0) {
    const currentId = upStack.pop();
    const curr = graph.nodeById.get(currentId);
    if (!curr) continue;
    for (let i = 0; i < curr.incomingEdges.length; i++) {
      const edge = curr.incomingEdges[i];
      edgeIds.add(edge.id);
      if (!upstreamNodeIds.has(edge.source) && edge.source !== focusNodeId) {
        upstreamNodeIds.add(edge.source);
        nodeIds.add(edge.source);
        upStack.push(edge.source);
      }
    }
  }

  const downStack = [focusNodeId];
  while (downStack.length > 0) {
    const currentId = downStack.pop();
    const curr = graph.nodeById.get(currentId);
    if (!curr) continue;
    for (let i = 0; i < curr.outgoingEdges.length; i++) {
      const edge = curr.outgoingEdges[i];
      edgeIds.add(edge.id);
      if (!downstreamNodeIds.has(edge.target) && edge.target !== focusNodeId) {
        downstreamNodeIds.add(edge.target);
        nodeIds.add(edge.target);
        downStack.push(edge.target);
      }
    }
  }

  return { nodeIds, edgeIds, upstreamNodeIds, downstreamNodeIds };
}

/**
 * Computes bridged visible edges when hidden intermediate nodes (e.g. Next.js internals)
 * sit between two visible nodes so paths from Root -> App Data -> Client Component stay connected.
 */
const buildVisibleEdgesWithBridging = (graph, visibleIdSet) => {
  const edgeMap = new Map();
  const priority = { client: 5, stream: 4, action: 3, bundle: 3, typed: 2, direct: 1 };

  const addOrUpgrade = (edge) => {
    const key = `${edge.source}->${edge.target}`;
    const existing = edgeMap.get(key);
    if (!existing) {
      edgeMap.set(key, { ...edge, id: key });
      return;
    }
    if ((priority[edge.refType] || 0) > (priority[existing.refType] || 0)) {
      existing.refType = edge.refType;
      existing.refLabel = edge.refLabel;
    }
  };

  for (let i = 0; i < graph.edges.length; i++) {
    const e = graph.edges[i];
    if (visibleIdSet.has(e.source) && visibleIdSet.has(e.target)) {
      addOrUpgrade(e);
    }
  }

  // Bridge through hidden chunk nodes (bounded depth)
  visibleIdSet.forEach((startId) => {
    const startNode = graph.nodeById.get(startId);
    if (!startNode || startNode.nodeType !== 'chunk') return;

    const queue = [];
    for (let i = 0; i < startNode.outgoingEdges.length; i++) {
      const out = startNode.outgoingEdges[i];
      if (!visibleIdSet.has(out.target)) {
        queue.push({ nodeId: out.target, bestEdge: out, hops: 1 });
      }
    }

    const visitedHidden = new Set();
    while (queue.length > 0) {
      const { nodeId, bestEdge, hops } = queue.shift();
      if (hops > 4 || visitedHidden.has(nodeId)) continue;
      visitedHidden.add(nodeId);

      const hiddenNode = graph.nodeById.get(nodeId);
      if (!hiddenNode || hiddenNode.nodeType !== 'chunk') continue;

      for (let i = 0; i < hiddenNode.outgoingEdges.length; i++) {
        const nextEdge = hiddenNode.outgoingEdges[i];
        const stronger =
          (priority[nextEdge.refType] || 0) >= (priority[bestEdge.refType] || 0)
            ? nextEdge
            : bestEdge;

        if (visibleIdSet.has(nextEdge.target) && nextEdge.target !== startId) {
          addOrUpgrade({
            source: startId,
            target: nextEdge.target,
            refType: stronger.refType,
            refLabel: stronger.refLabel,
            propsBytes: Math.max(stronger.propsBytes || 0, nextEdge.propsBytes || 0),
            propName: stronger.propName || nextEdge.propName || null,
          });
        } else if (!visibleIdSet.has(nextEdge.target) && hops < 4) {
          queue.push({ nodeId: nextEdge.target, bestEdge: stronger, hops: hops + 1 });
        }
      }
    }
  });

  return Array.from(edgeMap.values());
};

const formatEdgeBadgeText = (edge) => {
  if (!edge || edge.refType === 'bundle') return '';
  if (edge.refType === 'client') {
    if (edge.propsBytes >= 1024) {
      return `Props ${edge.refLabel} · ${formatCompactBytes(edge.propsBytes)}`;
    }
    return `Props ${edge.refLabel}`;
  }
  if (edge.refType === 'stream') {
    return `Stream ${edge.refLabel}`;
  }
  return edge.refLabel || '';
};

/**
 * Filter and lay out the RSC Chunk Graph into a deterministic Left-to-Right layered pipeline DAG.
 * Supports goal-driven filter modes:
 * - 'focus' (default): App chunks only (Next.js internals & hints folded, paths bridged)
 * - 'heaviest': Single heaviest / bottleneck causal path from Root to JS bundle
 * - 'client': Client boundary cost view (Client components + upstream data + JS bundles)
 * - 'heavy': All chunks >= heavyThresholdBytes + connected paths
 * - 'stream': Async/Suspense ($@) streams + connected paths
 * - 'all': Full raw graph (optionally including Next.js internals & hints/symbols)
 */
export function layoutChunkGraph(graph, options = {}) {
  const {
    filterMode = 'focus',
    showBundles = true,
    showNoise = false,
    showInternals = false,
    isolatedNodeId = null,
    heavyThresholdBytes = HEAVY_CHUNK_BYTES,
    matchingChunkIndices = null,
    filterMatches = false,
  } = options;

  if (!graph || !Array.isArray(graph.nodes) || graph.nodes.length === 0) {
    return {
      nodes: [],
      edges: [],
      columns: [],
      sections: [],
      boundaryX: null,
      width: 640,
      height: 360,
      hiddenInternalsCount: 0,
      foldedMinorCount: 0,
    };
  }

  const hasAppChunks = graph.chunkNodes.some((n) => !isInternalOrNoiseNode(n));
  const isFullRaw = filterMode === 'all';
  const effectiveShowNoise = showNoise || !hasAppChunks;
  const effectiveShowInternals = showInternals || isFullRaw || !hasAppChunks;
  const isSearchFiltered = Boolean(
    filterMatches && matchingChunkIndices && matchingChunkIndices.size > 0
  );
  const isSearchMatchedChunk = (node) =>
    isSearchFiltered && node.nodeType === 'chunk' && matchingChunkIndices.has(node.index);

  // Step 1: determine visible node IDs based on isolation & goal mode.
  let candidateIds = null;

  if (isolatedNodeId && graph.nodeById.has(isolatedNodeId)) {
    candidateIds = getConnectedSubgraph(graph, isolatedNodeId).nodeIds;
  } else if (filterMode === 'heaviest') {
    candidateIds = new Set(graph.insights?.heaviestPathNodeIds || []);
  } else if (filterMode === 'client') {
    candidateIds = new Set();
    graph.chunkNodes.forEach((n) => {
      if (n.kind === 'client' && (effectiveShowInternals || !n.isNextInternal)) {
        const sub = getConnectedSubgraph(graph, n.id);
        sub.nodeIds.forEach((id) => candidateIds.add(id));
      }
    });
  } else if (filterMode === 'heavy') {
    candidateIds = new Set();
    graph.chunkNodes.forEach((n) => {
      if (n.ownBytes >= heavyThresholdBytes) {
        const sub = getConnectedSubgraph(graph, n.id);
        sub.nodeIds.forEach((id) => candidateIds.add(id));
      }
    });
  } else if (filterMode === 'stream') {
    candidateIds = new Set();
    graph.chunkNodes.forEach((n) => {
      if (n.kind === 'stream' || n.kind === 'suspense' || n.hasSuspense) {
        const sub = getConnectedSubgraph(graph, n.id);
        sub.nodeIds.forEach((id) => candidateIds.add(id));
      }
    });
  }

  let hiddenInternalsCount = 0;
  let foldedMinorCount = 0;

  // First select eligible chunk nodes
  let visibleChunkNodes = graph.chunkNodes.filter((node) => {
    if (isSearchMatchedChunk(node)) return true;
    if (candidateIds && !candidateIds.has(node.id)) return false;
    if (!effectiveShowInternals && node.isNextInternal && node.id !== isolatedNodeId) {
      hiddenInternalsCount++;
      return false;
    }
    if (!effectiveShowNoise && isNoiseNode(node) && node.id !== isolatedNodeId) {
      if (!(filterMode === 'stream' && node.kind === 'suspense')) {
        return false;
      }
    }
    return true;
  });

  // In default 'focus' mode, cap large production pages to the highest-impact chunks so the map
  // stays immediately readable (~8-16 cards at ~85-100% zoom) instead of a 4,000px vertical tower.
  if (filterMode === 'focus' && !isolatedNodeId) {
    const eligibleServer = visibleChunkNodes.filter((n) => n.kind !== 'client');
    const eligibleClient = visibleChunkNodes.filter((n) => n.kind === 'client');

    if (
      eligibleServer.length > MAX_FOCUS_SERVER_NODES ||
      eligibleClient.length > MAX_FOCUS_CLIENT_NODES
    ) {
      const keptIds = new Set();
      const priorityIds = new Set(graph.insights?.heaviestPathNodeIds || []);

      const rootZero = eligibleServer.find((n) => n.key === '0' || n.kind === 'root');
      if (rootZero) keptIds.add(rootZero.id);

      // Rank server chunks: bottleneck chain first, then client-crossing payloads & byte weight
      const rankedServer = [...eligibleServer].sort((a, b) => {
        const aPrio = priorityIds.has(a.id) ? 1 : 0;
        const bPrio = priorityIds.has(b.id) ? 1 : 0;
        if (aPrio !== bPrio) return bPrio - aPrio;
        if (a.crossesClientBoundary !== b.crossesClientBoundary) {
          return a.crossesClientBoundary ? -1 : 1;
        }
        return b.ownBytes - a.ownBytes;
      });

      for (let i = 0; i < rankedServer.length && keptIds.size < MAX_FOCUS_SERVER_NODES; i++) {
        keptIds.add(rankedServer[i].id);
      }

      // Rank client components: bottleneck chain first, then total client cost (props + JS)
      const rankedClients = [...eligibleClient].sort((a, b) => {
        const aPrio = priorityIds.has(a.id) ? 1 : 0;
        const bPrio = priorityIds.has(b.id) ? 1 : 0;
        if (aPrio !== bPrio) return bPrio - aPrio;
        return (b.totalClientCost || 0) - (a.totalClientCost || 0) || b.ownBytes - a.ownBytes;
      });

      let addedClients = 0;
      for (let i = 0; i < rankedClients.length && addedClients < MAX_FOCUS_CLIENT_NODES; i++) {
        keptIds.add(rankedClients[i].id);
        addedClients++;
      }

      if (isSearchFiltered) {
        for (let i = 0; i < visibleChunkNodes.length; i++) {
          if (isSearchMatchedChunk(visibleChunkNodes[i])) {
            keptIds.add(visibleChunkNodes[i].id);
          }
        }
      }

      foldedMinorCount = visibleChunkNodes.length - keptIds.size;
      visibleChunkNodes = visibleChunkNodes.filter((n) => keptIds.has(n.id));
    }
  }

  const visibleChunkIdSet = new Set(visibleChunkNodes.map((n) => n.id));

  // Include JS bundles only when at least one visible client component references them
  let visibleBundleNodes = showBundles
    ? graph.bundleNodes.filter((bundle) => {
        if (candidateIds && !candidateIds.has(bundle.id)) return false;
        return bundle.incomingEdges.some((e) => visibleChunkIdSet.has(e.source));
      })
    : [];

  if (
    filterMode === 'focus' &&
    !isolatedNodeId &&
    visibleBundleNodes.length > MAX_FOCUS_BUNDLE_NODES
  ) {
    visibleBundleNodes = [...visibleBundleNodes]
      .sort((a, b) => b.ownBytes - a.ownBytes)
      .slice(0, MAX_FOCUS_BUNDLE_NODES);
  }

  const visibleNodes = [...visibleChunkNodes, ...visibleBundleNodes];
  const visibleIdSet = new Set(visibleNodes.map((n) => n.id));

  if (visibleNodes.length === 0) {
    return {
      nodes: [],
      edges: [],
      columns: [],
      sections: [],
      boundaryX: null,
      width: 640,
      height: 360,
      hiddenInternalsCount,
      foldedMinorCount,
    };
  }

  const visibleEdges = buildVisibleEdgesWithBridging(graph, visibleIdSet);

  // Step 2: assign semantic pipeline lanes with multi-hop server depth (0..2).
  const serverNodes = visibleNodes.filter((n) => n.nodeType === 'chunk' && n.kind !== 'client');
  const clientNodes = visibleNodes.filter((n) => n.nodeType === 'chunk' && n.kind === 'client');
  const bundleNodes = visibleNodes.filter((n) => n.nodeType === 'bundle');

  const serverIdSet = new Set(serverNodes.map((n) => n.id));
  const serverDepth = new Map();

  for (let i = 0; i < serverNodes.length; i++) {
    const node = serverNodes[i];
    const hasVisibleServerParent = visibleEdges.some(
      (e) => e.target === node.id && serverIdSet.has(e.source)
    );
    serverDepth.set(node.id, hasVisibleServerParent ? 1 : 0);
  }

  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < visibleEdges.length; i++) {
      const e = visibleEdges[i];
      if (serverIdSet.has(e.source) && serverIdSet.has(e.target)) {
        const srcD = serverDepth.get(e.source) || 0;
        const tgtD = serverDepth.get(e.target) || 0;
        if (tgtD <= srcD && srcD < 2) {
          serverDepth.set(e.target, Math.min(2, srcD + 1));
        }
      }
    }
  }

  const rawLaneBuckets = [];
  const depthBuckets = [[], [], []];
  serverNodes.forEach((n) => {
    const d = serverDepth.get(n.id) || 0;
    depthBuckets[d].push(n);
  });

  const serverLabels = [
    '1. SERVER ENTRY / LAYOUT',
    '2. SERVER DATA & SUSPENSE',
    '2B. SERIALIZED PAYLOADS',
  ];

  let activeServerColCount = 0;
  for (let d = 0; d < depthBuckets.length; d++) {
    if (depthBuckets[d].length > 0) {
      rawLaneBuckets.push({
        role: d === 0 ? 'roots' : 'server',
        label:
          d === 1 && depthBuckets[2].length === 0 ? '2. SERVER DATA & SUSPENSE' : serverLabels[d],
        isClientSide: false,
        nodes: depthBuckets[d],
      });
      activeServerColCount++;
    }
  }

  if (clientNodes.length > 0) {
    rawLaneBuckets.push({
      role: 'client',
      label: '3. CLIENT COMPONENTS ("use client")',
      isClientSide: true,
      nodes: clientNodes,
    });
  }

  if (bundleNodes.length > 0) {
    rawLaneBuckets.push({
      role: 'bundles',
      label: '4. BROWSER JS BUNDLES',
      isClientSide: true,
      nodes: bundleNodes,
    });
  }

  // Step 3: order nodes vertically (cost-first in Client Cost mode, barycenter otherwise).
  const colIndexByNodeId = new Map();
  const rowOrderByNodeId = new Map();

  rawLaneBuckets.forEach((col, colIdx) => {
    col.nodes.sort((a, b) => {
      if (col.role === 'client') {
        return (
          (b.totalClientCost || 0) - (a.totalClientCost || 0) ||
          b.ownBytes - a.ownBytes ||
          (a.index ?? 0) - (b.index ?? 0)
        );
      }
      if (col.role === 'roots') {
        if (a.key === '0') return -1;
        if (b.key === '0') return 1;
      }
      return b.ownBytes - a.ownBytes || (a.index ?? 0) - (b.index ?? 0);
    });
    col.nodes.forEach((n, rowIdx) => {
      colIndexByNodeId.set(n.id, colIdx);
      rowOrderByNodeId.set(n.id, rowIdx);
    });
  });

  const incomingByVisible = new Map();
  const outgoingByVisible = new Map();
  visibleNodes.forEach((n) => {
    incomingByVisible.set(n.id, []);
    outgoingByVisible.set(n.id, []);
  });
  visibleEdges.forEach((e) => {
    outgoingByVisible.get(e.source)?.push(e.target);
    incomingByVisible.get(e.target)?.push(e.source);
  });

  for (let sweep = 0; sweep < 2; sweep++) {
    for (let c = 1; c < rawLaneBuckets.length; c++) {
      const col = rawLaneBuckets[c];
      if (filterMode === 'client' && col.role === 'client') continue;
      const scored = col.nodes.map((n, idx) => {
        const parents = (incomingByVisible.get(n.id) || []).filter(
          (pid) => (colIndexByNodeId.get(pid) ?? c) < c
        );
        if (parents.length === 0) return { n, score: idx + 0.5 };
        const avg =
          parents.reduce((sum, pid) => sum + (rowOrderByNodeId.get(pid) ?? 0), 0) / parents.length;
        return { n, score: avg };
      });
      scored.sort((a, b) => a.score - b.score || b.n.ownBytes - a.n.ownBytes);
      col.nodes = scored.map((s) => s.n);
      col.nodes.forEach((n, rowIdx) => rowOrderByNodeId.set(n.id, rowIdx));
    }

    for (let c = rawLaneBuckets.length - 2; c >= 0; c--) {
      const col = rawLaneBuckets[c];
      const scored = col.nodes.map((n, idx) => {
        const children = (outgoingByVisible.get(n.id) || []).filter(
          (cid) => (colIndexByNodeId.get(cid) ?? c) > c
        );
        if (children.length === 0) return { n, score: idx };
        const avg =
          children.reduce((sum, cid) => sum + (rowOrderByNodeId.get(cid) ?? 0), 0) /
          children.length;
        return { n, score: avg };
      });
      scored.sort((a, b) => {
        if (col.role === 'roots') {
          if (a.n.key === '0') return -1;
          if (b.n.key === '0') return 1;
        }
        return a.score - b.score || b.n.ownBytes - a.n.ownBytes;
      });
      col.nodes = scored.map((s) => s.n);
      col.nodes.forEach((n, rowIdx) => rowOrderByNodeId.set(n.id, rowIdx));
    }
  }

  // Step 4: compute exact coordinates.
  const {
    NODE_WIDTH,
    NODE_HEIGHT,
    BUNDLE_WIDTH,
    BUNDLE_HEIGHT,
    COLUMN_GAP,
    INTERNAL_SUBCOL_GAP,
    BOUNDARY_EXTRA_GAP,
    ROW_GAP,
    LANE_PADDING_X,
    LANE_HEADER_HEIGHT,
    LANE_PADDING_BOTTOM,
    PADDING_X,
    PADDING_Y,
  } = LAYOUT_METRICS;

  const columns = [];
  let cursorX = PADDING_X + LANE_PADDING_X;
  let boundaryX = null;
  let maxColumnContentHeight = 0;

  for (let c = 0; c < rawLaneBuckets.length; c++) {
    const bucket = rawLaneBuckets[c];
    const colWidth = bucket.role === 'bundles' ? BUNDLE_WIDTH : NODE_WIDTH;
    const itemHeight = bucket.role === 'bundles' ? BUNDLE_HEIGHT : NODE_HEIGHT;

    if (bucket.role === 'client' && activeServerColCount > 0) {
      boundaryX = cursorX - (COLUMN_GAP + BOUNDARY_EXTRA_GAP) / 2;
    }

    const colContentHeight =
      bucket.nodes.length * itemHeight + Math.max(0, bucket.nodes.length - 1) * ROW_GAP;
    if (colContentHeight > maxColumnContentHeight) {
      maxColumnContentHeight = colContentHeight;
    }

    columns.push({
      index: c,
      role: bucket.role,
      label: bucket.label,
      x: cursorX,
      width: colWidth,
      itemHeight,
      contentHeight: colContentHeight,
      nodes: bucket.nodes,
    });

    const nextBucket = c + 1 < rawLaneBuckets.length ? rawLaneBuckets[c + 1] : null;
    const nextIsClientCrossing = Boolean(
      nextBucket && !bucket.isClientSide && nextBucket.role === 'client'
    );
    const sameServerGroup = Boolean(
      nextBucket && bucket.role === 'server' && nextBucket.role === 'server'
    );

    if (nextBucket) {
      cursorX +=
        colWidth +
        (sameServerGroup
          ? INTERNAL_SUBCOL_GAP
          : COLUMN_GAP + (nextIsClientCrossing ? BOUNDARY_EXTRA_GAP : 0));
    } else {
      cursorX += colWidth;
    }
  }

  const cardsTopY = PADDING_Y + LANE_HEADER_HEIGHT + 12;
  const laneHeight = Math.max(
    240,
    LANE_HEADER_HEIGHT + 12 + maxColumnContentHeight + LANE_PADDING_BOTTOM
  );
  const totalWidth = Math.max(680, cursorX + LANE_PADDING_X + PADDING_X);
  const totalHeight = Math.max(320, PADDING_Y + laneHeight + 24);

  const positionedById = new Map();
  const positionedNodes = [];

  for (let c = 0; c < columns.length; c++) {
    const col = columns[c];
    // Align cards directly below each section header so there is never an empty void under headers
    const startY = cardsTopY;

    for (let r = 0; r < col.nodes.length; r++) {
      const node = col.nodes[r];
      const x = col.x;
      const y = startY + r * (col.itemHeight + ROW_GAP);
      const positioned = {
        ...node,
        columnIndex: c,
        rowIndex: r,
        x,
        y,
        width: col.width,
        height: col.itemHeight,
      };
      positionedNodes.push(positioned);
      positionedById.set(node.id, positioned);
    }
  }

  // Group physical columns into up to 4 clean architectural swimlane sections:
  // 1. Server Entry | 2. Server Data | 3. Client Components | 4. Browser JS
  const sectionMetaByRole = {
    roots: { step: '1', title: 'Server Entry', subtitle: 'Layout & route root', tone: 'roots' },
    server: { step: '2', title: 'Server Data', subtitle: 'RSC payloads & streams', tone: 'server' },
    client: {
      step: '3',
      title: 'Client UI',
      subtitle: '"use client" boundaries',
      tone: 'client',
    },
    bundles: { step: '4', title: 'Browser JS', subtitle: '_next/static/chunks', tone: 'bundles' },
  };

  const sectionOrder = ['roots', 'server', 'client', 'bundles'];
  const sections = [];
  for (let i = 0; i < sectionOrder.length; i++) {
    const role = sectionOrder[i];
    const matchingCols = columns.filter((col) => col.role === role);
    if (matchingCols.length === 0) continue;

    const firstCol = matchingCols[0];
    const lastCol = matchingCols[matchingCols.length - 1];
    const sectionNodes = matchingCols.flatMap((col) => col.nodes);
    const totalBytes =
      role === 'client'
        ? sectionNodes.reduce((sum, n) => sum + (n.propsBytes || 0), 0)
        : sectionNodes.reduce((sum, n) => sum + (n.ownBytes || 0), 0);
    const meta = sectionMetaByRole[role];

    sections.push({
      id: `section-${role}`,
      role,
      step: meta.step,
      title: meta.title,
      subtitle: meta.subtitle,
      tone: meta.tone,
      x: firstCol.x - LANE_PADDING_X,
      y: PADDING_Y,
      width: lastCol.x + lastCol.width - firstCol.x + LANE_PADDING_X * 2,
      height: laneHeight,
      count: sectionNodes.length,
      totalBytes,
      bytesSuffix: role === 'client' ? 'props' : '',
    });
  }

  // Step 5: compute smooth Bezier curves and human-friendly edge labels.
  const positionedEdges = visibleEdges
    .map((edge) => {
      const src = positionedById.get(edge.source);
      const tgt = positionedById.get(edge.target);
      if (!src || !tgt) return null;

      const isForward = tgt.x > src.x;
      const isSameColumn = src.columnIndex === tgt.columnIndex;

      let x1;
      let y1;
      let x2;
      let y2;
      let path;
      let labelX;
      let labelY;

      if (isSameColumn) {
        x1 = src.x + src.width;
        y1 = src.y + src.height * 0.5;
        x2 = tgt.x + tgt.width;
        y2 = tgt.y + tgt.height * 0.5;
        const bulge = 46 + Math.min(40, Math.abs(y2 - y1) * 0.18);
        path = `M ${x1} ${y1} C ${x1 + bulge} ${y1}, ${x2 + bulge} ${y2}, ${x2} ${y2}`;
        labelX = x1 + bulge * 0.76;
        labelY = (y1 + y2) * 0.5;
      } else if (isForward) {
        x1 = src.x + src.width;
        y1 = src.y + src.height * 0.5;
        x2 = tgt.x;
        y2 = tgt.y + tgt.height * 0.5;
        const dx = Math.max(44, (x2 - x1) * 0.48);
        path = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
        labelX = (x1 + x2) * 0.5;
        labelY = (y1 + y2) * 0.5;
      } else {
        x1 = src.x;
        y1 = src.y + src.height * 0.7;
        x2 = tgt.x + tgt.width;
        y2 = tgt.y + tgt.height * 0.3;
        const dx = Math.max(54, Math.abs(x1 - x2) * 0.45);
        path = `M ${x1} ${y1} C ${x1 - dx} ${y1 + 36}, ${x2 + dx} ${y2 - 36}, ${x2} ${y2}`;
        labelX = (x1 + x2) * 0.5;
        labelY = (y1 + y2) * 0.5;
      }

      return {
        ...edge,
        displayLabel: formatEdgeBadgeText(edge),
        x1,
        y1,
        x2,
        y2,
        path,
        labelX,
        labelY,
      };
    })
    .filter(Boolean);

  return {
    nodes: positionedNodes,
    edges: positionedEdges,
    columns: columns.map((col) => ({
      index: col.index,
      role: col.role,
      label: col.label,
      x: col.x,
      width: col.width,
    })),
    sections,
    boundaryX,
    width: totalWidth,
    height: totalHeight,
    hiddenInternalsCount,
    foldedMinorCount,
  };
}
