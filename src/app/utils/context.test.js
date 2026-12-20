import browser from 'webextension-polyfill';
import * as context from './context';

jest.mock('webextension-polyfill', () => ({
  extension: {
    inIncognitoContext: false,
  },
  storage: {
    local: {
      get: jest.fn(),
      set: jest.fn(() => Promise.resolve()),
      remove: jest.fn(() => Promise.resolve()),
    },
  },
  runtime: {
    sendMessage: jest.fn(),
  },
}));

describe('context utils', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('getContext reads per-tab key context_<id> and unwraps saved snapshot', async () => {
    browser.storage.local.get.mockResolvedValueOnce({
      context_42: { data: { next: { v: '15.0.0' } }, savedAt: 1000 },
    });

    const result = await context.getContext('42');
    expect(browser.storage.local.get).toHaveBeenCalledWith(['context_42', 'context']);
    expect(result).toEqual({ next: { v: '15.0.0' } });
  });

  it('getContext falls back to legacy shared context object shape', async () => {
    browser.storage.local.get.mockResolvedValueOnce({
      context: { 42: { next: { v: '14.0.0' } } },
    });

    const result = await context.getContext('42');
    expect(result).toEqual({ next: { v: '14.0.0' } });
  });

  it('getContext returns undefined when id is missing', async () => {
    expect(await context.getContext(null)).toBeUndefined();
    expect(browser.storage.local.get).not.toHaveBeenCalled();
  });

  it('setContext prunes oldest entries within current incognito profile before writing', async () => {
    const existing = {};
    for (let i = 1; i <= 21; i++) {
      existing[`context_${i}`] = {
        data: { next: { v: `${i}` } },
        savedAt: i * 100,
        incognito: false,
      };
    }
    existing.context_999 = { data: { next: { v: 'incog' } }, savedAt: 1, incognito: true };
    existing.theme = 'dark';
    browser.storage.local.get.mockResolvedValueOnce(existing);

    const payload = {
      next: { router: 'pages' },
      page: { url: 'https://example.com', title: 'Ex' },
    };
    await context.setContext(42, payload);

    expect(browser.storage.local.remove).toHaveBeenCalledWith(
      expect.arrayContaining(['context_1', 'context_2'])
    );
    expect(browser.storage.local.remove.mock.calls[0][0]).toHaveLength(2);
    expect(browser.storage.local.remove.mock.calls[0][0]).not.toContain('context_999');
    expect(browser.storage.local.set).toHaveBeenCalledWith({
      context_42: expect.objectContaining({
        data: payload,
        savedAt: expect.any(Number),
        incognito: false,
      }),
    });
  });

  it('setContext ignores falsy tabId, skips pruning under cap, and saves even if prune fails', async () => {
    await context.setContext(null, { next: {} });
    expect(browser.storage.local.set).not.toHaveBeenCalled();

    browser.storage.local.get.mockResolvedValueOnce({
      context_1: { data: {}, savedAt: 100, incognito: false },
    });
    await context.setContext(2, { next: {} });
    expect(browser.storage.local.remove).not.toHaveBeenCalled();
    expect(browser.storage.local.set).toHaveBeenCalledTimes(1);

    browser.storage.local.get.mockRejectedValueOnce(new Error('storage read error'));
    await context.setContext(3, { next: {} });
    expect(browser.storage.local.set).toHaveBeenCalledTimes(2);
  });

  it('getStoredContextIds scopes to current incognito profile and removeContexts deletes keys', async () => {
    browser.storage.local.get.mockResolvedValueOnce({
      context_10: { data: {}, savedAt: 100, incognito: false },
      context_20: { data: {}, savedAt: 200, incognito: false },
      context_30: { data: {}, savedAt: 300, incognito: true },
      theme: 'dark',
    });

    expect(await context.getStoredContextIds()).toEqual(['10', '20']);

    await context.removeContexts(['10', '20']);
    expect(browser.storage.local.remove).toHaveBeenCalledWith(['context_10', 'context_20']);
  });

  it('removeContext deletes the per-tab storage key', async () => {
    await context.removeContext(42);
    expect(browser.storage.local.remove).toHaveBeenCalledWith('context_42');
  });

  it('refreshTabContext requests fresh tab data from background and returns response', async () => {
    const refreshed = { ok: true, data: { next: { v: '15.3.0', router: 'pages' } } };
    browser.runtime.sendMessage.mockResolvedValueOnce(refreshed);

    const result = await context.refreshTabContext('42');
    expect(browser.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'refresh-tab-data',
      tabId: 42,
    });
    expect(result).toEqual(refreshed);
  });

  it('refreshTabContext returns failure object on invalid tabId or runtime error', async () => {
    for (const invalidId of [null, '', '   ', '0', '-1', '1.5', 'Infinity', 'abc']) {
      expect(await context.refreshTabContext(invalidId)).toEqual({
        ok: false,
        reason: 'invalid-tab',
      });
    }
    expect(browser.runtime.sendMessage).not.toHaveBeenCalled();

    browser.runtime.sendMessage.mockRejectedValueOnce(new Error('disconnected'));
    expect(await context.refreshTabContext('42')).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('checkTabContextUpdates queries background for tab changes and returns response', async () => {
    const response = { ok: true, hasChanges: true, fingerprint: 'deadbeef:120' };
    browser.runtime.sendMessage.mockResolvedValueOnce(response);

    const result = await context.checkTabContextUpdates('42', 'old-fp');
    expect(browser.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'check-tab-updates',
      tabId: 42,
      currentFingerprint: 'old-fp',
    });
    expect(result).toEqual(response);
  });

  it('checkTabContextUpdates returns safe fallback on invalid tabId, empty response, or runtime error', async () => {
    for (const invalidId of [null, '', '   ', '0', '-1', '1.5', 'Infinity', 'abc']) {
      expect(await context.checkTabContextUpdates(invalidId, 'old-fp')).toEqual({
        ok: false,
        hasChanges: false,
        reason: 'invalid-tab',
      });
    }
    expect(browser.runtime.sendMessage).not.toHaveBeenCalled();

    browser.runtime.sendMessage.mockResolvedValueOnce(undefined);
    expect(await context.checkTabContextUpdates('42', 'old-fp')).toEqual({
      ok: false,
      hasChanges: false,
    });

    browser.runtime.sendMessage.mockRejectedValueOnce(new Error('disconnected'));
    expect(await context.checkTabContextUpdates('42', 'old-fp')).toEqual({
      ok: false,
      hasChanges: false,
    });
  });

  it('prefers browser.storage.session when available, never writes incognito to disk local storage, and stores origin', async () => {
    // Incognito tab must never write to storage.local when storage.session is absent
    await context.setContext(
      99,
      { page: { url: 'https://secret.example.com/a' } },
      { incognito: true }
    );
    expect(browser.storage.local.set).not.toHaveBeenCalled();

    // When storage.session is available, snapshots use in-memory session storage and record origin
    const sessionStore = {
      get: jest.fn(async () => ({
        context_50: {
          data: { page: { url: 'https://app.example.com/dashboard?x=1' } },
          origin: 'https://app.example.com',
          savedAt: 1000,
          incognito: true,
        },
      })),
      set: jest.fn(() => Promise.resolve()),
      remove: jest.fn(() => Promise.resolve()),
    };
    browser.storage.session = sessionStore;

    try {
      await context.setContext(
        50,
        { page: { url: 'https://app.example.com/dashboard?x=1' } },
        { incognito: true }
      );
      expect(sessionStore.set).toHaveBeenCalledWith({
        context_50: expect.objectContaining({
          origin: 'https://app.example.com',
          incognito: true,
        }),
      });
      expect(await context.getContextOrigin(50)).toBe('https://app.example.com');
    } finally {
      delete browser.storage.session;
    }
  });
});
