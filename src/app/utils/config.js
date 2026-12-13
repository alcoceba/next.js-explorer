import browser from 'webextension-polyfill';

export const PINNABLE_TOOL_IDS = ['refresh', 'sort', 'sizes', 'expand', 'collapse'];

export const TOOL_IDS = [...PINNABLE_TOOL_IDS];

export const DEFAULT_PINNED_TOOLS = ['refresh', 'sort', 'sizes'];

const VALID_TOOL_ID_SET = new Set(PINNABLE_TOOL_IDS);

export const sanitizePinnedTools = (ids) => {
  if (!Array.isArray(ids)) {
    return [...DEFAULT_PINNED_TOOLS];
  }
  const unique = new Set(ids.filter((id) => VALID_TOOL_ID_SET.has(id)));
  return PINNABLE_TOOL_IDS.filter((id) => unique.has(id));
};

export const DEFAULT_INSPECTOR_WIDTH = 340;
export const MIN_INSPECTOR_WIDTH = 240;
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

export const DEFAULT_AI_COPY_BUDGET = 'balanced';

const VALID_AI_COPY_BUDGETS = new Set(['compact', 'balanced', 'detailed']);

export const sanitizeAiCopyBudget = (value) =>
  typeof value === 'string' && VALID_AI_COPY_BUDGETS.has(value) ? value : DEFAULT_AI_COPY_BUDGET;

export const getAiCopyBudget = async () => {
  const result = await browser.storage.local.get('aiCopyBudget');
  return sanitizeAiCopyBudget(result?.aiCopyBudget);
};

export const setAiCopyBudget = async (budget) =>
  browser.storage.local.set({ aiCopyBudget: sanitizeAiCopyBudget(budget) });

export const getPinnedTools = async () => {
  const result = await browser.storage.local.get('pinnedTools');
  return sanitizePinnedTools(result?.pinnedTools);
};

export const setPinnedTools = async (ids) =>
  browser.storage.local.set({ pinnedTools: sanitizePinnedTools(ids) });
