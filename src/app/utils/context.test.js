import browser from 'webextension-polyfill';
import * as context from './context';

jest.mock('webextension-polyfill', () => ({
  storage: {
    local: {
      get: jest.fn(() => Promise.resolve({ context: { 42: { next: { v: '15.0.0' } } } })),
      set: jest.fn(() => Promise.resolve()),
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

  it('getContext resolves the stored context entry by id', async () => {
    const result = await context.getContext('42');
    expect(browser.storage.local.get).toHaveBeenCalledWith('context');
    expect(result).toEqual({ next: { v: '15.0.0' } });
  });

  it('setContext persists context into browser.storage.local and returns its promise', async () => {
    const payload = { 42: { next: { router: 'pages' } } };
    await context.setContext(payload);
    expect(browser.storage.local.set).toHaveBeenCalledWith({ context: payload });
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
});
