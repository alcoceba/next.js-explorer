import { MESSAGE_TYPE, ROUTER } from '../../helpers/constants';
import { computeDataFingerprint } from '../../helpers/fingerprint';
import {
  checkTabUpdates,
  createRuntimeMessageListener,
  handleIconClick,
  handleTabRemoved,
  isValidTabId,
  refreshTabData,
} from './handlers';

describe('background handlers', () => {
  const sampleModel = {
    data: {
      next: {
        router: ROUTER.Pages,
        isAppRouter: false,
        data: { page: '/', props: { pageProps: { title: 'Fresh' } } },
        v: '15.2.0',
      },
      react: { v: '19.0.0' },
    },
  };

  describe('isValidTabId', () => {
    it('accepts positive integers and rejects invalid values', () => {
      expect(isValidTabId(1)).toBe(true);
      expect(isValidTabId(42)).toBe(true);
      expect(isValidTabId(0)).toBe(false);
      expect(isValidTabId(-5)).toBe(false);
      expect(isValidTabId(1.5)).toBe(false);
      expect(isValidTabId(NaN)).toBe(false);
      expect(isValidTabId(Infinity)).toBe(false);
      expect(isValidTabId('42')).toBe(false);
      expect(isValidTabId(null)).toBe(false);
    });
  });

  describe('handleIconClick', () => {
    it('extracts fresh data on click, saves context, and opens explorer tab', async () => {
      const inspectTab = jest.fn().mockResolvedValue({
        tabId: 10,
        model: sampleModel,
        icon: 'ok',
      });
      const saveContext = jest.fn().mockResolvedValue();
      const createTab = jest.fn().mockResolvedValue({ id: 99 });
      const showToast = jest.fn().mockResolvedValue();

      const result = await handleIconClick(
        { id: 10 },
        { inspectTab, saveContext, createTab, showToast }
      );

      expect(inspectTab).toHaveBeenCalledWith(10);
      expect(saveContext).toHaveBeenCalledWith(10, sampleModel.data);
      expect(createTab).toHaveBeenCalledWith({ url: 'index.html?id=10' });
      expect(showToast).not.toHaveBeenCalled();
      expect(result).toEqual({
        ok: true,
        icon: 'ok',
        hasData: true,
        router: ROUTER.Pages,
        createdTabId: 99,
        actionError: null,
      });
    });

    it('injects no-next toast when inspected tab has no Next.js data', async () => {
      const inspectTab = jest.fn().mockResolvedValue({
        tabId: 12,
        model: { data: { next: { router: ROUTER.Pages, data: null } } },
        icon: null,
      });
      const saveContext = jest.fn();
      const createTab = jest.fn();
      const showToast = jest.fn().mockResolvedValue();

      const result = await handleIconClick(
        { id: 12 },
        { inspectTab, saveContext, createTab, showToast }
      );

      expect(saveContext).not.toHaveBeenCalled();
      expect(createTab).not.toHaveBeenCalled();
      expect(showToast).toHaveBeenCalledWith(12, 'no-next');
      expect(result).toEqual({
        ok: true,
        icon: null,
        hasData: false,
        router: ROUTER.Pages,
        createdTabId: null,
        actionError: null,
      });
    });

    it('injects toast and reports actionError if saving context or opening tab fails', async () => {
      const inspectTab = jest.fn().mockResolvedValue({
        tabId: 10,
        model: sampleModel,
        icon: 'ok',
      });
      const saveContext = jest.fn().mockRejectedValue(new Error('quota exceeded'));
      const createTab = jest.fn();
      const showToast = jest.fn().mockResolvedValue();

      const result = await handleIconClick(
        { id: 10 },
        { inspectTab, saveContext, createTab, showToast }
      );

      expect(showToast).toHaveBeenCalledWith(10, 'no-next');
      expect(result.actionError).toBe('quota exceeded');
      expect(result.createdTabId).toBeNull();
    });
  });

  describe('refreshTabData', () => {
    it('returns invalid-tab for non-positive or non-integer tab IDs', async () => {
      const deps = { getTab: jest.fn(), inspectTab: jest.fn(), saveContext: jest.fn() };
      for (const badId of [null, undefined, '42', 0, -1, 1.5, NaN, Infinity]) {
        expect(await refreshTabData(badId, deps)).toEqual({ ok: false, reason: 'invalid-tab' });
      }
      expect(deps.getTab).not.toHaveBeenCalled();
    });

    it('returns tab-closed when target tab no longer exists', async () => {
      const deps = {
        getTab: jest.fn().mockRejectedValue(new Error('No tab with id')),
        inspectTab: jest.fn(),
        saveContext: jest.fn(),
      };

      expect(await refreshTabData(42, deps)).toEqual({ ok: false, reason: 'tab-closed' });
      expect(deps.inspectTab).not.toHaveBeenCalled();
    });

    it('returns no-next without modifying storage when tab has no Next.js data', async () => {
      const deps = {
        getTab: jest.fn().mockResolvedValue({ id: 42 }),
        inspectTab: jest.fn().mockResolvedValue({ tabId: 42, model: null, icon: null }),
        saveContext: jest.fn(),
      };

      expect(await refreshTabData(42, deps)).toEqual({ ok: false, reason: 'no-next' });
      expect(deps.saveContext).not.toHaveBeenCalled();
    });

    it('extracts fresh data, saves context, and returns ok with data', async () => {
      const deps = {
        getTab: jest.fn().mockResolvedValue({ id: 42 }),
        inspectTab: jest.fn().mockResolvedValue({ tabId: 42, model: sampleModel, icon: 'ok' }),
        saveContext: jest.fn().mockResolvedValue(),
      };

      const result = await refreshTabData(42, deps);
      expect(deps.getTab).toHaveBeenCalledWith(42);
      expect(deps.inspectTab).toHaveBeenCalledWith(42);
      expect(deps.saveContext).toHaveBeenCalledWith(42, sampleModel.data);
      expect(result).toEqual({ ok: true, data: sampleModel.data });
    });

    it('still returns refreshed data if storage persistence fails', async () => {
      const deps = {
        getTab: jest.fn().mockResolvedValue({ id: 42 }),
        inspectTab: jest.fn().mockResolvedValue({ tabId: 42, model: sampleModel, icon: 'ok' }),
        saveContext: jest.fn().mockRejectedValue(new Error('QuotaExceededError')),
      };

      const result = await refreshTabData(42, deps);
      expect(result).toEqual({ ok: true, data: sampleModel.data });
    });
  });

  describe('checkTabUpdates', () => {
    it('returns invalid-tab for non-positive or non-integer tab IDs', async () => {
      const deps = { getTab: jest.fn(), inspectTab: jest.fn() };
      for (const badId of [null, undefined, '42', 0, -1, 1.5, NaN, Infinity]) {
        expect(await checkTabUpdates(badId, 'fp', deps)).toEqual({
          ok: false,
          hasChanges: false,
          reason: 'invalid-tab',
        });
      }
      expect(deps.getTab).not.toHaveBeenCalled();
    });

    it('returns tab-closed when target tab no longer exists', async () => {
      const deps = {
        getTab: jest.fn().mockRejectedValue(new Error('No tab with id')),
        inspectTab: jest.fn(),
      };

      expect(await checkTabUpdates(42, 'fp', deps)).toEqual({
        ok: false,
        hasChanges: false,
        reason: 'tab-closed',
      });
      expect(deps.inspectTab).not.toHaveBeenCalled();
    });

    it('returns no-next when inspected tab has no Next.js data', async () => {
      const deps = {
        getTab: jest.fn().mockResolvedValue({ id: 42 }),
        inspectTab: jest.fn().mockResolvedValue({ tabId: 42, model: null, icon: null }),
      };

      expect(await checkTabUpdates(42, 'fp', deps)).toEqual({
        ok: false,
        hasChanges: false,
        reason: 'no-next',
      });
    });

    it('reports hasChanges=false when latest fingerprint matches currentFingerprint', async () => {
      const currentFingerprint = computeDataFingerprint(sampleModel.data);
      const deps = {
        getTab: jest.fn().mockResolvedValue({ id: 42 }),
        inspectTab: jest.fn().mockResolvedValue({ tabId: 42, model: sampleModel, icon: 'ok' }),
      };

      const result = await checkTabUpdates(42, currentFingerprint, deps);
      expect(result).toEqual({
        ok: true,
        hasChanges: false,
        fingerprint: currentFingerprint,
      });
    });

    it('reports hasChanges=true when latest fingerprint differs from currentFingerprint', async () => {
      const latestFingerprint = computeDataFingerprint(sampleModel.data);
      const deps = {
        getTab: jest.fn().mockResolvedValue({ id: 42 }),
        inspectTab: jest.fn().mockResolvedValue({ tabId: 42, model: sampleModel, icon: 'ok' }),
      };

      const result = await checkTabUpdates(42, 'stale-fingerprint', deps);
      expect(result).toEqual({
        ok: true,
        hasChanges: true,
        fingerprint: latestFingerprint,
      });
    });
  });

  describe('createRuntimeMessageListener', () => {
    it('dispatches refresh-tab-data and check-tab-updates synchronously to promises and returns undefined for unknown messages', async () => {
      const onRefreshTab = jest.fn().mockResolvedValue({ ok: true, data: sampleModel.data });
      const onCheckTabUpdates = jest
        .fn()
        .mockResolvedValue({ ok: true, hasChanges: true, fingerprint: 'abc12345:10' });
      const listener = createRuntimeMessageListener({ onRefreshTab, onCheckTabUpdates });

      const unknownResult = listener({ type: 'unrelated-message' }, {});
      expect(unknownResult).toBeUndefined();
      expect(onRefreshTab).not.toHaveBeenCalled();
      expect(onCheckTabUpdates).not.toHaveBeenCalled();

      const refreshPromise = listener({ type: MESSAGE_TYPE.REFRESH_TAB_DATA, tabId: 42 }, {});
      expect(typeof refreshPromise?.then).toBe('function');
      await expect(refreshPromise).resolves.toEqual({ ok: true, data: sampleModel.data });
      expect(onRefreshTab).toHaveBeenCalledWith(42);

      const checkPromise = listener(
        { type: MESSAGE_TYPE.CHECK_TAB_UPDATES, tabId: 42, currentFingerprint: 'old-fp' },
        {}
      );
      expect(typeof checkPromise?.then).toBe('function');
      await expect(checkPromise).resolves.toEqual({
        ok: true,
        hasChanges: true,
        fingerprint: 'abc12345:10',
      });
      expect(onCheckTabUpdates).toHaveBeenCalledWith(42, 'old-fp');
    });
  });

  describe('handleTabRemoved', () => {
    const extensionBaseUrl = 'chrome-extension://abc123/index.html';

    it('preserves stored context when source tab closes while its Explorer tab is still open', async () => {
      const removeContexts = jest.fn().mockResolvedValue();
      await handleTabRemoved(10, {
        queryTabs: jest.fn().mockResolvedValue([
          { id: 20, url: `${extensionBaseUrl}?id=10` },
          { id: 30, url: 'https://example.com' },
        ]),
        getExtensionBaseUrl: () => extensionBaseUrl,
        getStoredContextIds: jest.fn().mockResolvedValue(['10']),
        removeContexts,
      });

      expect(removeContexts).not.toHaveBeenCalled();
    });

    it('removes orphaned stored context when neither source tab nor Explorer tab remains open', async () => {
      const removeContexts = jest.fn().mockResolvedValue();
      await handleTabRemoved(20, {
        queryTabs: jest.fn().mockResolvedValue([
          { id: 30, url: 'https://example.com' },
          { id: 40, url: `${extensionBaseUrl}?id=30` },
        ]),
        getExtensionBaseUrl: () => extensionBaseUrl,
        getStoredContextIds: jest.fn().mockResolvedValue(['10', '30']),
        removeContexts,
      });

      expect(removeContexts).toHaveBeenCalledWith(['10']);
    });

    it('preserves context when Explorer tab is navigating via pendingUrl or another Explorer tab remains open', async () => {
      const removeContexts = jest.fn().mockResolvedValue();
      await handleTabRemoved(20, {
        queryTabs: jest.fn().mockResolvedValue([
          { id: 21, url: '', pendingUrl: `${extensionBaseUrl}?id=10` },
          { id: 30, url: 'https://example.com' },
        ]),
        getExtensionBaseUrl: () => extensionBaseUrl,
        getStoredContextIds: jest.fn().mockResolvedValue(['10', '30']),
        removeContexts,
      });

      expect(removeContexts).not.toHaveBeenCalled();
    });

    it('exits early without querying tabs when no stored contexts exist', async () => {
      const queryTabs = jest.fn();
      const removeContexts = jest.fn();
      await handleTabRemoved(10, {
        queryTabs,
        getExtensionBaseUrl: () => extensionBaseUrl,
        getStoredContextIds: jest.fn().mockResolvedValue([]),
        removeContexts,
      });

      expect(queryTabs).not.toHaveBeenCalled();
      expect(removeContexts).not.toHaveBeenCalled();
    });
  });
});
