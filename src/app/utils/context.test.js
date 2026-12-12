import browser from 'webextension-polyfill';
import * as context from './context';

jest.mock('webextension-polyfill', () => ({
  storage: {
    local: {
      get: jest.fn(() => Promise.resolve({ context: { 42: { next: { v: '15.0.0' } } } })),
      set: jest.fn(() => Promise.resolve()),
    },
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
});
