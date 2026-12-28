import browser from 'webextension-polyfill';
import { DEFAULT_MCP_PORT, FEEDBACK_RATINGS } from '../../helpers/constants';

export const PINNABLE_TOOL_IDS = ['refresh', 'sort', 'sizes', 'expand', 'collapse'];

export const TOOL_IDS = [...PINNABLE_TOOL_IDS];

export const DEFAULT_PINNED_TOOLS = ['refresh'];

const VALID_TOOL_ID_SET = new Set(PINNABLE_TOOL_IDS);

export const sanitizePinnedTools = (ids) => {
  if (!Array.isArray(ids)) {
    return [...DEFAULT_PINNED_TOOLS];
  }
  const unique = new Set(ids.filter((id) => VALID_TOOL_ID_SET.has(id)));
  return PINNABLE_TOOL_IDS.filter((id) => unique.has(id));
};

export const DEFAULT_INSPECTOR_WIDTH = 420;
export const MIN_INSPECTOR_WIDTH = 400;
export const MAX_INSPECTOR_WIDTH = 640;

export const sanitizeInspectorWidth = (value) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_INSPECTOR_WIDTH;
  }
  return Math.round(Math.min(MAX_INSPECTOR_WIDTH, Math.max(MIN_INSPECTOR_WIDTH, value)));
};

export const getTheme = async () => browser.storage.local.get('theme');
export const setTheme = async (theme) => browser.storage.local.set({ theme });

export const getShowSizes = async () => browser.storage.local.get('sizes');
export const setShowSizes = async (sizes) => browser.storage.local.set({ sizes });

export const getInspectorWidth = async () => browser.storage.local.get('inspectorWidth');
export const setInspectorWidth = async (width) =>
  browser.storage.local.set({ inspectorWidth: sanitizeInspectorWidth(width) });

export const getSearchRegex = async () => browser.storage.local.get('searchRegex');
export const setSearchRegex = async (enabled) =>
  browser.storage.local.set({ searchRegex: Boolean(enabled) });

export const getPinnedTools = async () => {
  const result = await browser.storage.local.get('pinnedTools');
  return sanitizePinnedTools(result?.pinnedTools);
};

export const setPinnedTools = async (ids) =>
  browser.storage.local.set({ pinnedTools: sanitizePinnedTools(ids) });

const FEEDBACK_STORAGE_KEYS = [
  'feedbackOpenCount',
  'feedbackSubmitted',
  'feedbackDismissed',
  'feedbackRating',
];

const VALID_FEEDBACK_RATINGS = new Set(Object.values(FEEDBACK_RATINGS));

const DEFAULT_FEEDBACK_STATE = Object.freeze({
  openCount: 0,
  submitted: false,
  dismissed: false,
  rating: null,
});

const sanitizeFeedbackState = (raw) => {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_FEEDBACK_STATE };
  }

  const openCount =
    typeof raw.feedbackOpenCount === 'number' &&
    Number.isFinite(raw.feedbackOpenCount) &&
    raw.feedbackOpenCount >= 0
      ? Math.floor(raw.feedbackOpenCount)
      : 0;

  const rating =
    typeof raw.feedbackRating === 'string' && VALID_FEEDBACK_RATINGS.has(raw.feedbackRating)
      ? raw.feedbackRating
      : null;

  return {
    openCount,
    submitted: Boolean(raw.feedbackSubmitted),
    dismissed: Boolean(raw.feedbackDismissed),
    rating,
  };
};

export const getFeedbackState = async () => {
  const storage = browser?.storage?.local;
  if (!storage?.get) {
    return { ...DEFAULT_FEEDBACK_STATE };
  }
  const result = await storage.get(FEEDBACK_STORAGE_KEYS);
  return sanitizeFeedbackState(result);
};

// Serialize concurrent increments within the same execution context to avoid lost updates.
let openCountQueue = Promise.resolve();

export const incrementOpenCount = () => {
  const run = async () => {
    const current = await getFeedbackState();
    const openCount = current.openCount + 1;
    const storage = browser?.storage?.local;
    if (storage?.set) {
      await storage.set({ feedbackOpenCount: openCount });
    }
    return {
      ...current,
      openCount,
    };
  };

  const next = openCountQueue.then(run, run);
  openCountQueue = next.catch(() => {});
  return next;
};

export const saveFeedbackVote = async (rating) => {
  if (typeof rating !== 'string' || !VALID_FEEDBACK_RATINGS.has(rating)) {
    return undefined;
  }
  const storage = browser?.storage?.local;
  if (!storage?.set) {
    return undefined;
  }
  return storage.set({
    feedbackSubmitted: true,
    feedbackRating: rating,
    feedbackDismissed: false,
  });
};

export const dismissFeedbackPrompt = async () => {
  const storage = browser?.storage?.local;
  if (!storage?.set) {
    return undefined;
  }
  return storage.set({ feedbackDismissed: true });
};

export const DEFAULT_MCP_CONFIG = Object.freeze({
  enabled: false,
  port: DEFAULT_MCP_PORT,
});

export const sanitizeMcpConfig = (raw) => {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_MCP_CONFIG };
  }

  let parsedPort = Number.NaN;
  if (typeof raw.port === 'number') {
    parsedPort = raw.port;
  } else if (typeof raw.port === 'string' && /^\d+$/.test(raw.port.trim())) {
    parsedPort = Number(raw.port.trim());
  }

  const port =
    Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535
      ? parsedPort
      : DEFAULT_MCP_PORT;

  return {
    enabled: Boolean(raw.enabled),
    port,
  };
};

export const getMcpConfig = async () => {
  const storage = browser?.storage?.local;
  if (!storage?.get) {
    return { ...DEFAULT_MCP_CONFIG };
  }
  const result = await storage.get('mcpConfig');
  return sanitizeMcpConfig(result?.mcpConfig);
};

export const setMcpConfig = async (mcpConfig) => {
  const sanitized = sanitizeMcpConfig(mcpConfig);
  const storage = browser?.storage?.local;
  if (!storage?.set) {
    return sanitized;
  }
  await storage.set({ mcpConfig: sanitized });
  return sanitized;
};

export const DEFAULT_SINGLE_TAB_MODE = true;

export const getSingleTabMode = async () => {
  const storage = browser?.storage?.local;
  if (!storage?.get) {
    return DEFAULT_SINGLE_TAB_MODE;
  }
  const result = await storage.get('singleTabMode');
  if (typeof result?.singleTabMode === 'boolean') {
    return result.singleTabMode;
  }
  return DEFAULT_SINGLE_TAB_MODE;
};

export const setSingleTabMode = async (enabled) => {
  const value = Boolean(enabled);
  const storage = browser?.storage?.local;
  if (!storage?.set) {
    return value;
  }
  await storage.set({ singleTabMode: value });
  return value;
};

export const getSingleTabBannerDismissed = async () => {
  const storage = browser?.storage?.local;
  if (!storage?.get) {
    return false;
  }
  const result = await storage.get('singleTabBannerDismissed');
  return Boolean(result?.singleTabBannerDismissed);
};

export const setSingleTabBannerDismissed = async (dismissed) => {
  const value = Boolean(dismissed);
  const storage = browser?.storage?.local;
  if (!storage?.set) {
    return value;
  }
  await storage.set({ singleTabBannerDismissed: value });
  return value;
};

export const getOnboardingCompleted = async () => {
  const storage = browser?.storage?.local;
  if (!storage?.get) {
    return false;
  }
  const result = await storage.get('onboardingCompleted');
  return Boolean(result?.onboardingCompleted);
};

export const setOnboardingCompleted = async (completed) => {
  const value = Boolean(completed);
  const storage = browser?.storage?.local;
  if (!storage?.set) {
    return value;
  }
  await storage.set({ onboardingCompleted: value });
  return value;
};

export const SIDEBAR_TAB_IDS = ['tree', 'inspector', 'audit', 'network'];

const VALID_SIDEBAR_TAB_SET = new Set(SIDEBAR_TAB_IDS);

export const DEFAULT_INSPECTOR_TAB = 'tree';

export const DEFAULT_SIDEBAR_TABS = Object.freeze({
  order: Object.freeze([...SIDEBAR_TAB_IDS]),
  hidden: Object.freeze([]),
});

export const sanitizeInspectorTab = (value) => {
  if (value === 'diff') return 'inspector';
  return typeof value === 'string' && VALID_SIDEBAR_TAB_SET.has(value)
    ? value
    : DEFAULT_INSPECTOR_TAB;
};

export const sanitizeSidebarTabs = (raw) => {
  const rawOrder = Array.isArray(raw?.order) ? raw.order : [];
  const seen = new Set();
  const order = [];

  for (const id of rawOrder) {
    if (typeof id === 'string' && VALID_SIDEBAR_TAB_SET.has(id) && !seen.has(id)) {
      seen.add(id);
      order.push(id);
    }
  }
  for (const id of SIDEBAR_TAB_IDS) {
    if (!seen.has(id)) {
      seen.add(id);
      order.push(id);
    }
  }

  const rawHidden = Array.isArray(raw?.hidden) ? raw.hidden : [];
  const hiddenSet = new Set(
    rawHidden.filter((id) => typeof id === 'string' && VALID_SIDEBAR_TAB_SET.has(id))
  );

  // Never allow hiding every tab — keep at least the first tab in order visible.
  if (hiddenSet.size >= order.length) {
    hiddenSet.delete(order[0]);
  }

  const hidden = order.filter((id) => hiddenSet.has(id));
  return { order, hidden };
};

export const getInspectorTab = async () => {
  const storage = browser?.storage?.local;
  if (!storage?.get) {
    return DEFAULT_INSPECTOR_TAB;
  }
  const result = await storage.get('inspectorTab');
  return sanitizeInspectorTab(result?.inspectorTab);
};

export const setInspectorTab = async (tabId) => {
  const sanitized = sanitizeInspectorTab(tabId);
  const storage = browser?.storage?.local;
  if (!storage?.set) {
    return sanitized;
  }
  await storage.set({ inspectorTab: sanitized });
  return sanitized;
};

export const getSidebarTabs = async () => {
  const storage = browser?.storage?.local;
  if (!storage?.get) {
    return sanitizeSidebarTabs(null);
  }
  const result = await storage.get('sidebarTabs');
  return sanitizeSidebarTabs(result?.sidebarTabs);
};

export const setSidebarTabs = async (sidebarTabs) => {
  const sanitized = sanitizeSidebarTabs(sidebarTabs);
  const storage = browser?.storage?.local;
  if (!storage?.set) {
    return sanitized;
  }
  await storage.set({ sidebarTabs: sanitized });
  return sanitized;
};

export const DEFAULT_FLIGHT_VIEW_MODE = 'raw';

export const sanitizeFlightViewMode = (value) =>
  value === 'resolved' || value === 'map' ? value : DEFAULT_FLIGHT_VIEW_MODE;

export const getFlightViewMode = async () => {
  const storage = browser?.storage?.local;
  if (!storage?.get) {
    return DEFAULT_FLIGHT_VIEW_MODE;
  }
  const result = await storage.get('flightViewMode');
  return sanitizeFlightViewMode(result?.flightViewMode);
};

export const setFlightViewMode = async (mode) => {
  const sanitized = sanitizeFlightViewMode(mode);
  const storage = browser?.storage?.local;
  if (!storage?.set) {
    return sanitized;
  }
  await storage.set({ flightViewMode: sanitized });
  return sanitized;
};

export const DEFAULT_MAP_SHOW_BUNDLES = false;

export const getMapShowBundles = async () => {
  const storage = browser?.storage?.local;
  if (!storage?.get) {
    return DEFAULT_MAP_SHOW_BUNDLES;
  }
  const result = await storage.get('mapShowBundles');
  if (typeof result?.mapShowBundles === 'boolean') {
    return result.mapShowBundles;
  }
  return DEFAULT_MAP_SHOW_BUNDLES;
};

export const setMapShowBundles = async (show) => {
  const value = Boolean(show);
  const storage = browser?.storage?.local;
  if (!storage?.set) {
    return value;
  }
  await storage.set({ mapShowBundles: value });
  return value;
};
