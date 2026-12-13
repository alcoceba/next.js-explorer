jest.mock('webextension-polyfill', () => ({
  storage: {
    local: {
      get: jest.fn(() => Promise.resolve({})),
      set: jest.fn(() => Promise.resolve()),
    },
  },
}));

import browser from 'webextension-polyfill';
import * as config from './config';

describe('config utils', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    browser.storage.local.get.mockResolvedValue({});
    browser.storage.local.set.mockResolvedValue();
  });

  it('getTheme returns a Promise', () => {
    expect(config.getTheme()).toBeInstanceOf(Promise);
  });

  it('setTheme returns a Promise', () => {
    expect(config.setTheme('dark')).toBeInstanceOf(Promise);
  });

  it('getShowSizes returns a Promise', () => {
    expect(config.getShowSizes()).toBeInstanceOf(Promise);
  });

  it('setShowSizes returns a Promise', () => {
    expect(config.setShowSizes(true)).toBeInstanceOf(Promise);
  });

  it('sanitizeInspectorWidth clamps valid finite numbers and falls back to default for invalid inputs', () => {
    expect(config.DEFAULT_INSPECTOR_WIDTH).toBe(340);
    expect(config.MIN_INSPECTOR_WIDTH).toBe(240);
    expect(config.MAX_INSPECTOR_WIDTH).toBe(640);

    expect(config.sanitizeInspectorWidth(420)).toBe(420);
    expect(config.sanitizeInspectorWidth(420.6)).toBe(421);
    expect(config.sanitizeInspectorWidth(100)).toBe(240);
    expect(config.sanitizeInspectorWidth(900)).toBe(640);
    expect(config.sanitizeInspectorWidth(undefined)).toBe(340);
    expect(config.sanitizeInspectorWidth(null)).toBe(340);
    expect(config.sanitizeInspectorWidth('400')).toBe(340);
    expect(config.sanitizeInspectorWidth(Number.NaN)).toBe(340);
    expect(config.sanitizeInspectorWidth(Number.POSITIVE_INFINITY)).toBe(340);
  });

  it('getInspectorWidth reads inspectorWidth from browser.storage.local', async () => {
    browser.storage.local.get.mockResolvedValueOnce({ inspectorWidth: 420 });
    await expect(config.getInspectorWidth()).resolves.toEqual({ inspectorWidth: 420 });
    expect(browser.storage.local.get).toHaveBeenCalledWith('inspectorWidth');
  });

  it('setInspectorWidth persists sanitized inspectorWidth to browser.storage.local', async () => {
    await config.setInspectorWidth(480);
    expect(browser.storage.local.set).toHaveBeenCalledWith({ inspectorWidth: 480 });

    await config.setInspectorWidth(120);
    expect(browser.storage.local.set).toHaveBeenCalledWith({ inspectorWidth: 240 });

    await config.setInspectorWidth(999);
    expect(browser.storage.local.set).toHaveBeenCalledWith({ inspectorWidth: 640 });
  });

  it('getSearchRegex reads searchRegex from browser.storage.local', async () => {
    browser.storage.local.get.mockResolvedValueOnce({ searchRegex: true });
    await expect(config.getSearchRegex()).resolves.toEqual({ searchRegex: true });
    expect(browser.storage.local.get).toHaveBeenCalledWith('searchRegex');
  });

  it('setSearchRegex persists boolean searchRegex to browser.storage.local', async () => {
    await config.setSearchRegex(true);
    expect(browser.storage.local.set).toHaveBeenCalledWith({ searchRegex: true });

    await config.setSearchRegex(0);
    expect(browser.storage.local.set).toHaveBeenCalledWith({ searchRegex: false });
  });

  it('sanitizePinnedTools falls back to defaults for non-arrays, filters/orders valid tree IDs, and strips legacy export IDs', () => {
    expect(config.PINNABLE_TOOL_IDS).toEqual(['refresh', 'sort', 'sizes', 'expand', 'collapse']);
    expect(config.sanitizePinnedTools(undefined)).toEqual(config.DEFAULT_PINNED_TOOLS);
    expect(config.sanitizePinnedTools(null)).toEqual(config.DEFAULT_PINNED_TOOLS);
    expect(config.sanitizePinnedTools('invalid')).toEqual(config.DEFAULT_PINNED_TOOLS);
    expect(config.sanitizePinnedTools([])).toEqual([]);
    expect(
      config.sanitizePinnedTools([
        'copy',
        'exportRaw',
        'exportFormatted',
        'expand',
        'unknown',
        'refresh',
        'expand',
      ])
    ).toEqual(['refresh', 'expand']);
  });

  it('getPinnedTools returns defaults when unset and strips legacy export IDs from storage', async () => {
    await expect(config.getPinnedTools()).resolves.toEqual(['refresh', 'sort', 'sizes']);

    browser.storage.local.get.mockResolvedValueOnce({
      pinnedTools: ['exportRaw', 'copy', 'exportFormatted', 'sort', 'collapse', 'bogus'],
    });
    await expect(config.getPinnedTools()).resolves.toEqual(['sort', 'collapse']);
  });

  it('setPinnedTools persists sanitized tree tool IDs to browser.storage.local', async () => {
    await config.setPinnedTools(['copy', 'expand', 'invalid', 'refresh']);
    expect(browser.storage.local.set).toHaveBeenCalledWith({
      pinnedTools: ['refresh', 'expand'],
    });
  });

  it('sanitizeAiCopyBudget validates presets and falls back to balanced', () => {
    expect(config.DEFAULT_AI_COPY_BUDGET).toBe('balanced');
    expect(config.sanitizeAiCopyBudget('compact')).toBe('compact');
    expect(config.sanitizeAiCopyBudget('balanced')).toBe('balanced');
    expect(config.sanitizeAiCopyBudget('detailed')).toBe('detailed');
    expect(config.sanitizeAiCopyBudget('invalid')).toBe('balanced');
    expect(config.sanitizeAiCopyBudget(null)).toBe('balanced');
    expect(config.sanitizeAiCopyBudget(undefined)).toBe('balanced');
    expect(config.sanitizeAiCopyBudget(123)).toBe('balanced');
  });

  it('getAiCopyBudget reads and sanitizes aiCopyBudget from browser.storage.local', async () => {
    await expect(config.getAiCopyBudget()).resolves.toBe('balanced');
    expect(browser.storage.local.get).toHaveBeenCalledWith('aiCopyBudget');

    browser.storage.local.get.mockResolvedValueOnce({ aiCopyBudget: 'detailed' });
    await expect(config.getAiCopyBudget()).resolves.toBe('detailed');

    browser.storage.local.get.mockResolvedValueOnce({ aiCopyBudget: 'bogus' });
    await expect(config.getAiCopyBudget()).resolves.toBe('balanced');
  });

  it('setAiCopyBudget sanitizes and persists aiCopyBudget to browser.storage.local', async () => {
    await config.setAiCopyBudget('compact');
    expect(browser.storage.local.set).toHaveBeenCalledWith({ aiCopyBudget: 'compact' });

    await config.setAiCopyBudget('unknown');
    expect(browser.storage.local.set).toHaveBeenCalledWith({ aiCopyBudget: 'balanced' });
  });
});
