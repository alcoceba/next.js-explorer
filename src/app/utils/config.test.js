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

  it('getShowInspector reads showInspector from browser.storage.local', async () => {
    browser.storage.local.get.mockResolvedValueOnce({ showInspector: false });
    await expect(config.getShowInspector()).resolves.toEqual({ showInspector: false });
    expect(browser.storage.local.get).toHaveBeenCalledWith('showInspector');
  });

  it('setShowInspector persists showInspector to browser.storage.local', async () => {
    await config.setShowInspector(false);
    expect(browser.storage.local.set).toHaveBeenCalledWith({ showInspector: false });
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
});
