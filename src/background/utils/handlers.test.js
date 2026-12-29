import { MESSAGE_TYPE, ROUTER } from '../../helpers/constants';
import { computeDataFingerprint } from '../../helpers/fingerprint';
import {
  checkTabUpdates,
  clearSnapshotHistory,
  createRuntimeMessageListener,
  getPreviousSnapshot,
  handleIconClick,
  handleMcpConnect,
  handleMcpDisconnect,
  handleMcpGetStatus,
  handleTabRemoved,
  handleGetActiveTabContext,
  isValidTabId,
  listWorkspaceTabs,
  previousSnapshotByTabId,
  refreshTabData,
} from './handlers';

describe('background handlers', () => {
  afterEach(() => {
    clearSnapshotHistory();
  });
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
      expect(saveContext).toHaveBeenCalledWith(10, sampleModel.data, { incognito: false });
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

    it('focuses an already-open Explorer tab instead of opening a duplicate tab', async () => {
      const baseUrl = 'chrome-extension://abc123/index.html';
      const inspectTab = jest.fn().mockResolvedValue({
        tabId: 10,
        model: sampleModel,
        icon: 'ok',
      });
      const saveContext = jest.fn().mockResolvedValue();
      const createTab = jest.fn().mockResolvedValue({ id: 99 });
      const showToast = jest.fn().mockResolvedValue();
      const queryTabs = jest.fn().mockResolvedValue([
        { id: 10, windowId: 1, url: 'https://example.com' },
        { id: 42, windowId: 2, url: `${baseUrl}?id=10` },
      ]);
      const updateTab = jest.fn().mockResolvedValue({ id: 42 });
      const updateWindow = jest.fn().mockResolvedValue({ id: 2 });
      const notifySourceTabUpdated = jest.fn();

      const result = await handleIconClick(
        { id: 10, windowId: 1 },
        {
          inspectTab,
          saveContext,
          createTab,
          showToast,
          queryTabs,
          getExtensionBaseUrl: () => baseUrl,
          updateTab,
          updateWindow,
          notifySourceTabUpdated,
        }
      );

      expect(updateTab).toHaveBeenCalledWith(42, { active: true });
      expect(updateWindow).toHaveBeenCalledWith(2, { focused: true });
      expect(notifySourceTabUpdated).toHaveBeenCalledWith(10, sampleModel);
      expect(createTab).not.toHaveBeenCalled();
      expect(saveContext).not.toHaveBeenCalled();
      expect(showToast).not.toHaveBeenCalled();
      expect(result).toEqual({
        ok: true,
        icon: 'ok',
        hasData: true,
        router: ROUTER.Pages,
        createdTabId: 42,
        actionError: null,
      });
    });

    it('prefers an existing Explorer tab in the same window when multiple match', async () => {
      const baseUrl = 'chrome-extension://abc123/index.html';
      const updateTab = jest.fn().mockResolvedValue({ id: 55 });
      const updateWindow = jest.fn().mockResolvedValue({ id: 3 });

      await handleIconClick(
        { id: 10, windowId: 3 },
        {
          inspectTab: jest.fn().mockResolvedValue({ tabId: 10, model: sampleModel, icon: 'ok' }),
          saveContext: jest.fn(),
          createTab: jest.fn(),
          showToast: jest.fn(),
          queryTabs: jest.fn().mockResolvedValue([
            { id: 42, windowId: 2, url: `${baseUrl}?id=10` },
            { id: 55, windowId: 3, url: `${baseUrl}?id=10` },
          ]),
          getExtensionBaseUrl: () => baseUrl,
          updateTab,
          updateWindow,
        }
      );

      expect(updateTab).toHaveBeenCalledWith(55, { active: true });
      expect(updateWindow).toHaveBeenCalledWith(3, { focused: true });
    });

    it('falls back to opening a new Explorer tab if focusing the existing tab fails', async () => {
      const baseUrl = 'chrome-extension://abc123/index.html';
      const saveContext = jest.fn().mockResolvedValue();
      const createTab = jest.fn().mockResolvedValue({ id: 101 });
      const updateTab = jest.fn().mockRejectedValue(new Error('No tab with id: 42'));

      const result = await handleIconClick(
        { id: 10, windowId: 1 },
        {
          inspectTab: jest.fn().mockResolvedValue({ tabId: 10, model: sampleModel, icon: 'ok' }),
          saveContext,
          createTab,
          showToast: jest.fn(),
          queryTabs: jest
            .fn()
            .mockResolvedValue([{ id: 42, windowId: 1, url: `${baseUrl}?id=10` }]),
          getExtensionBaseUrl: () => baseUrl,
          updateTab,
          updateWindow: jest.fn(),
        }
      );

      expect(updateTab).toHaveBeenCalledWith(42, { active: true });
      expect(saveContext).toHaveBeenCalledWith(10, sampleModel.data, { incognito: false });
      expect(createTab).toHaveBeenCalledWith({ url: 'index.html?id=10' });
      expect(result.createdTabId).toBe(101);
    });

    it('opens a new Explorer tab when open Explorer tabs belong to other source tabs', async () => {
      const baseUrl = 'chrome-extension://abc123/index.html';
      const createTab = jest.fn().mockResolvedValue({ id: 105 });
      const updateTab = jest.fn();

      const result = await handleIconClick(
        { id: 10, windowId: 1 },
        {
          inspectTab: jest.fn().mockResolvedValue({ tabId: 10, model: sampleModel, icon: 'ok' }),
          saveContext: jest.fn().mockResolvedValue(),
          createTab,
          showToast: jest.fn(),
          queryTabs: jest
            .fn()
            .mockResolvedValue([{ id: 42, windowId: 1, url: `${baseUrl}?id=99` }]),
          getExtensionBaseUrl: () => baseUrl,
          updateTab,
          updateWindow: jest.fn(),
        }
      );

      expect(updateTab).not.toHaveBeenCalled();
      expect(createTab).toHaveBeenCalledWith({ url: 'index.html?id=10' });
      expect(result.createdTabId).toBe(105);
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
      expect(deps.saveContext).toHaveBeenCalledWith(42, sampleModel.data, { incognito: false });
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

    it('dispatches MCP_GET_STATUS, MCP_CONNECT, and MCP_DISCONNECT messages', async () => {
      const onMcpGetStatus = jest.fn().mockResolvedValue({ ok: true, status: 'disconnected' });
      const onMcpConnect = jest.fn().mockResolvedValue({ ok: true, status: 'connecting' });
      const onMcpDisconnect = jest.fn().mockResolvedValue({ ok: true, status: 'disconnected' });
      const listener = createRuntimeMessageListener({
        onMcpGetStatus,
        onMcpConnect,
        onMcpDisconnect,
      });

      await expect(listener({ type: MESSAGE_TYPE.MCP_GET_STATUS }, {})).resolves.toEqual({
        ok: true,
        status: 'disconnected',
      });
      expect(onMcpGetStatus).toHaveBeenCalledTimes(1);

      const connectConfig = { port: 19372, token: 'tok-123' };
      await expect(
        listener({ type: MESSAGE_TYPE.MCP_CONNECT, config: connectConfig }, {})
      ).resolves.toEqual({
        ok: true,
        status: 'connecting',
      });
      expect(onMcpConnect).toHaveBeenCalledWith(connectConfig);

      await expect(listener({ type: MESSAGE_TYPE.MCP_DISCONNECT }, {})).resolves.toEqual({
        ok: true,
        status: 'disconnected',
      });
      expect(onMcpDisconnect).toHaveBeenCalledTimes(1);
    });
  });

  describe('MCP bridge handlers', () => {
    it('handleMcpGetStatus returns ok with current client status and sharedTabs', async () => {
      const sharedTabs = [{ tabId: 10, title: 'Shop', url: 'https://shop.example.com/products/1' }];
      const mcpClient = {
        getStatus: jest.fn().mockReturnValue({
          status: 'connected',
          enabled: true,
          port: 19372,
          error: null,
        }),
        getSharedTabsSummary: jest.fn().mockResolvedValue(sharedTabs),
      };

      await expect(handleMcpGetStatus({ mcpClient })).resolves.toEqual({
        ok: true,
        status: 'connected',
        enabled: true,
        port: 19372,
        error: null,
        sharedTabs,
      });
      expect(mcpClient.getSharedTabsSummary).toHaveBeenCalledTimes(1);
    });

    it('handleMcpGetStatus falls back to empty sharedTabs if summary query fails or is absent', async () => {
      const failingClient = {
        getStatus: jest.fn().mockReturnValue({
          status: 'disconnected',
          enabled: false,
          port: 19372,
          error: null,
        }),
        getSharedTabsSummary: jest.fn().mockRejectedValue(new Error('tabs unavailable')),
      };

      await expect(handleMcpGetStatus({ mcpClient: failingClient })).resolves.toEqual({
        ok: true,
        status: 'disconnected',
        enabled: false,
        port: 19372,
        error: null,
        sharedTabs: [],
      });

      const legacyClient = {
        getStatus: jest.fn().mockReturnValue({
          status: 'disconnected',
          enabled: false,
          port: 19372,
          error: null,
        }),
      };

      await expect(handleMcpGetStatus({ mcpClient: legacyClient })).resolves.toEqual({
        ok: true,
        status: 'disconnected',
        enabled: false,
        port: 19372,
        error: null,
        sharedTabs: [],
      });
    });

    it('handleMcpConnect connects client and persists enabled config on success', async () => {
      const mcpClient = {
        connect: jest.fn().mockReturnValue({
          status: 'connecting',
          enabled: true,
          port: 19400,
          error: null,
        }),
        getStatus: jest.fn(),
      };
      const setMcpConfig = jest.fn().mockResolvedValue();

      const result = await handleMcpConnect({ port: '19400' }, { mcpClient, setMcpConfig });

      expect(mcpClient.connect).toHaveBeenCalledWith({
        port: 19400,
      });
      expect(setMcpConfig).toHaveBeenCalledWith({
        enabled: true,
        port: 19400,
      });
      expect(result).toEqual({
        ok: true,
        status: 'connecting',
        enabled: true,
        port: 19400,
        error: null,
      });
    });

    it('handleMcpConnect returns ok=false without saving enabled=true when validation fails', async () => {
      const mcpClient = {
        connect: jest.fn(() => {
          throw new Error('Refusing non-loopback host "example.com".');
        }),
        getStatus: jest.fn().mockReturnValue({
          status: 'disconnected',
          enabled: false,
          port: 19372,
          error: 'Refusing non-loopback host "example.com".',
        }),
      };
      const setMcpConfig = jest.fn();

      const result = await handleMcpConnect(
        { host: 'example.com', port: 19372 },
        { mcpClient, setMcpConfig }
      );

      expect(setMcpConfig).not.toHaveBeenCalled();
      expect(result).toEqual({
        ok: false,
        status: 'disconnected',
        enabled: false,
        port: 19372,
        error: 'Refusing non-loopback host "example.com".',
      });
    });

    it('handleMcpDisconnect disconnects client and persists enabled=false while preserving port', async () => {
      const mcpClient = {
        disconnect: jest.fn().mockReturnValue({
          status: 'disconnected',
          enabled: false,
          port: 19400,
          error: null,
        }),
      };
      const getMcpConfig = jest.fn().mockResolvedValue({
        enabled: true,
        port: 19400,
      });
      const setMcpConfig = jest.fn().mockResolvedValue();

      const result = await handleMcpDisconnect({ mcpClient, getMcpConfig, setMcpConfig });

      expect(mcpClient.disconnect).toHaveBeenCalledTimes(1);
      expect(setMcpConfig).toHaveBeenCalledWith({
        enabled: false,
        port: 19400,
      });
      expect(result).toEqual({
        ok: true,
        status: 'disconnected',
        enabled: false,
        port: 19400,
        error: null,
      });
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

    it('cleans up in-memory previous snapshots when tab and its Explorer tab are both closed', async () => {
      const initialModel = {
        data: {
          next: {
            router: ROUTER.Pages,
            isAppRouter: false,
            data: { page: '/', props: { pageProps: { title: 'V1' } } },
          },
        },
      };
      const refreshedModel = {
        data: {
          next: {
            router: ROUTER.Pages,
            isAppRouter: false,
            data: { page: '/', props: { pageProps: { title: 'V2' } } },
          },
        },
      };

      await handleIconClick(
        { id: 10, incognito: false },
        {
          inspectTab: jest.fn().mockResolvedValue({ tabId: 10, model: initialModel, icon: 'ok' }),
          saveContext: jest.fn().mockResolvedValue(),
          createTab: jest.fn().mockResolvedValue({ id: 20 }),
          showToast: jest.fn(),
        }
      );

      await refreshTabData(10, {
        getTab: jest.fn().mockResolvedValue({ id: 10, incognito: false }),
        inspectTab: jest.fn().mockResolvedValue({ tabId: 10, model: refreshedModel, icon: 'ok' }),
        saveContext: jest.fn().mockResolvedValue(),
      });

      expect(getPreviousSnapshot(10)?.data).toEqual(initialModel.data);

      // Keep snapshot while Explorer tab 20 is still open
      await handleTabRemoved(10, {
        queryTabs: jest.fn().mockResolvedValue([{ id: 20, url: `${extensionBaseUrl}?id=10` }]),
        getExtensionBaseUrl: () => extensionBaseUrl,
        getStoredContextIds: jest.fn().mockResolvedValue(['10']),
        removeContexts: jest.fn().mockResolvedValue(),
      });
      expect(getPreviousSnapshot(10)?.data).toEqual(initialModel.data);

      // Clean up snapshot once Explorer tab 20 also closes
      await handleTabRemoved(20, {
        queryTabs: jest.fn().mockResolvedValue([]),
        getExtensionBaseUrl: () => extensionBaseUrl,
        getStoredContextIds: jest.fn().mockResolvedValue(['10']),
        removeContexts: jest.fn().mockResolvedValue(),
      });
      expect(getPreviousSnapshot(10)).toBeNull();
      expect(previousSnapshotByTabId.has(10)).toBe(false);
    });
  });

  describe('previousSnapshotByTabId tracking', () => {
    const modelV1 = {
      data: {
        next: {
          router: ROUTER.Pages,
          isAppRouter: false,
          data: { page: '/v1', props: { pageProps: { count: 1 } } },
        },
      },
    };
    const modelV2 = {
      data: {
        next: {
          router: ROUTER.Pages,
          isAppRouter: false,
          data: { page: '/v2', props: { pageProps: { count: 2 } } },
        },
      },
    };
    const modelV3 = {
      data: {
        next: {
          router: ROUTER.Pages,
          isAppRouter: false,
          data: { page: '/v3', props: { pageProps: { count: 3 } } },
        },
      },
    };

    it('records previous snapshots on refresh after initial click and advances on subsequent refreshes', async () => {
      await handleIconClick(
        { id: 55, incognito: false },
        {
          inspectTab: jest.fn().mockResolvedValue({ tabId: 55, model: modelV1, icon: 'ok' }),
          saveContext: jest.fn().mockResolvedValue(),
          createTab: jest.fn().mockResolvedValue({ id: 56 }),
          showToast: jest.fn(),
        }
      );

      expect(getPreviousSnapshot(55)).toBeNull();

      await refreshTabData(55, {
        getTab: jest.fn().mockResolvedValue({ id: 55, incognito: false }),
        inspectTab: jest.fn().mockResolvedValue({ tabId: 55, model: modelV2, icon: 'ok' }),
        saveContext: jest.fn().mockResolvedValue(),
      });

      expect(getPreviousSnapshot(55)?.data).toEqual(modelV1.data);

      await refreshTabData(55, {
        getTab: jest.fn().mockResolvedValue({ id: 55, incognito: false }),
        inspectTab: jest.fn().mockResolvedValue({ tabId: 55, model: modelV3, icon: 'ok' }),
        saveContext: jest.fn().mockResolvedValue(),
      });

      expect(getPreviousSnapshot(55)?.data).toEqual(modelV2.data);

      clearSnapshotHistory(55);
      expect(getPreviousSnapshot(55)).toBeNull();
    });

    it('falls back to getContext on refresh if in-memory history was cold after worker restart', async () => {
      await refreshTabData(77, {
        getTab: jest.fn().mockResolvedValue({ id: 77, incognito: false }),
        inspectTab: jest.fn().mockResolvedValue({ tabId: 77, model: modelV2, icon: 'ok' }),
        saveContext: jest.fn().mockResolvedValue(),
        getContext: jest.fn().mockResolvedValue(modelV1.data),
      });

      expect(getPreviousSnapshot(77)?.data).toEqual(modelV1.data);
    });

    it('never stores incognito tab snapshots in memory', async () => {
      await handleIconClick(
        { id: 88, incognito: true },
        {
          inspectTab: jest.fn().mockResolvedValue({ tabId: 88, model: modelV1, icon: 'ok' }),
          saveContext: jest.fn().mockResolvedValue(),
          createTab: jest.fn().mockResolvedValue({ id: 89 }),
          showToast: jest.fn(),
        }
      );

      await refreshTabData(88, {
        getTab: jest.fn().mockResolvedValue({ id: 88, incognito: true }),
        inspectTab: jest.fn().mockResolvedValue({ tabId: 88, model: modelV2, icon: 'ok' }),
        saveContext: jest.fn().mockResolvedValue(),
        getContext: jest.fn().mockResolvedValue(modelV1.data),
      });

      expect(getPreviousSnapshot(88)).toBeNull();
      expect(previousSnapshotByTabId.size).toBe(0);
    });
  });

  describe('Single-Tab Workspace mode', () => {
    it('reuses any open Explorer tab and sends activateWorkspaceTab when singleTabMode is enabled', async () => {
      const model = {
        data: {
          page: { url: 'https://shop.example.com/cart', title: 'Cart' },
          next: { router: 'pages', data: { props: { pageProps: { total: 42 } } } },
        },
      };
      const saveContext = jest.fn().mockResolvedValue();
      const createTab = jest.fn();
      const updateTab = jest.fn().mockResolvedValue({ id: 500, windowId: 1 });
      const updateWindow = jest.fn().mockResolvedValue();
      const activateWorkspaceTab = jest.fn().mockResolvedValue();

      const res = await handleIconClick(
        { id: 42, windowId: 1, incognito: false },
        {
          inspectTab: jest.fn().mockResolvedValue({ tabId: 42, model, icon: 'ok' }),
          saveContext,
          createTab,
          showToast: jest.fn(),
          queryTabs: jest
            .fn()
            .mockResolvedValue([
              { id: 500, windowId: 1, url: 'chrome-extension://ext/index.html?id=10' },
            ]),
          getExtensionBaseUrl: () => 'chrome-extension://ext/index.html',
          updateTab,
          updateWindow,
          getSingleTabMode: jest.fn().mockResolvedValue(true),
          activateWorkspaceTab,
        }
      );

      expect(res.createdTabId).toBe(500);
      expect(saveContext).toHaveBeenCalledWith(42, model.data, { incognito: false });
      expect(updateTab).toHaveBeenCalledWith(500, { active: true });
      expect(activateWorkspaceTab).toHaveBeenCalledWith(500, { tabId: 42, data: model.data });
      expect(createTab).not.toHaveBeenCalled();
    });

    it('rejects runtime messages from untrusted sender IDs or non-extension pages (F-13.5)', () => {
      const onMcpConnect = jest.fn();
      const listener = createRuntimeMessageListener({
        onMcpConnect,
        runtimeId: 'ext-id-123',
        extensionOrigin: 'chrome-extension://ext-id-123/',
      });

      // Wrong extension ID
      expect(
        listener(
          { type: MESSAGE_TYPE.MCP_CONNECT, config: { port: 19372, token: 'tok' } },
          { id: 'other-ext', url: 'chrome-extension://ext-id-123/index.html' }
        )
      ).toBeUndefined();

      // Web page sender trying to call privileged MCP action
      expect(
        listener(
          { type: MESSAGE_TYPE.MCP_CONNECT, config: { port: 19372, token: 'tok' } },
          { id: 'ext-id-123', url: 'https://evil.example/page' }
        )
      ).toBeUndefined();
      expect(onMcpConnect).not.toHaveBeenCalled();

      // Legitimate Explorer tab sender succeeds
      listener(
        { type: MESSAGE_TYPE.MCP_CONNECT, config: { port: 19372 } },
        { id: 'ext-id-123', url: 'chrome-extension://ext-id-123/index.html?id=10' }
      );
      expect(onMcpConnect).toHaveBeenCalledTimes(1);

      // Fail-closed when requireExtensionSender is enabled without runtimeId/extensionOrigin
      const failClosedListener = createRuntimeMessageListener({
        onMcpConnect,
        requireExtensionSender: true,
        runtimeId: null,
        extensionOrigin: null,
      });
      expect(
        failClosedListener({ type: MESSAGE_TYPE.MCP_CONNECT, config: {} }, {})
      ).toBeUndefined();
      expect(onMcpConnect).toHaveBeenCalledTimes(1);
    });

    it('listWorkspaceTabs returns stored Next.js tab contexts with open status', async () => {
      const contexts = {
        10: {
          page: { url: 'https://www.deporvillage.com/cycling', title: 'Cycling' },
          next: { router: 'app', data: [[1, '0:"ok"\n']] },
        },
        20: {
          page: { url: 'https://shop.example.com/cart', title: 'Cart' },
          next: { router: 'pages', data: { props: { pageProps: { ok: true } } } },
        },
      };

      const result = await listWorkspaceTabs({
        queryTabs: jest.fn().mockResolvedValue([{ id: 10, url: 'https://www.deporvillage.com/' }]),
        getStoredContextIds: jest.fn().mockResolvedValue(['10', '20']),
        getContext: jest.fn(async (id) => contexts[id] || null),
      });

      expect(result.ok).toBe(true);
      expect(result.tabs).toHaveLength(2);
      expect(result.tabs[0]).toMatchObject({ tabId: 10, router: 'app', isOpen: true });
      expect(result.tabs[1]).toMatchObject({ tabId: 20, router: 'pages', isOpen: false });
    });

    it('handleGetActiveTabContext inspects active Next.js tab and returns isNextJs: false for non-Next.js or chrome:// tabs', async () => {
      const nextModel = {
        data: {
          page: { url: 'https://acme.dev/shop', title: 'Shop' },
          next: { router: 'app', data: [{ type: 'Data', key: '0', content: { ok: true } }] },
        },
      };
      const saveContext = jest.fn().mockResolvedValue();

      const nextRes = await handleGetActiveTabContext({
        getActiveTab: jest
          .fn()
          .mockResolvedValue({ id: 33, url: 'https://acme.dev/shop', incognito: false }),
        inspectTab: jest.fn().mockResolvedValue({ tabId: 33, model: nextModel, icon: 'ok' }),
        saveContext,
      });
      expect(nextRes).toMatchObject({ ok: true, isNextJs: true, tabId: 33, data: nextModel.data });
      expect(saveContext).toHaveBeenCalledWith(33, nextModel.data, { incognito: false });

      const nonNextRes = await handleGetActiveTabContext({
        getActiveTab: jest
          .fn()
          .mockResolvedValue({ id: 34, url: 'https://example.com', incognito: false }),
        inspectTab: jest.fn().mockResolvedValue({ tabId: 34, model: null, icon: null }),
        saveContext,
      });
      expect(nonNextRes).toMatchObject({ ok: true, isNextJs: false, tabId: 34 });

      const chromeRes = await handleGetActiveTabContext({
        getActiveTab: jest
          .fn()
          .mockResolvedValue({ id: 35, url: 'chrome://extensions/', incognito: false }),
        inspectTab: jest.fn(),
        saveContext,
      });
      expect(chromeRes).toMatchObject({ ok: true, isNextJs: false, tabId: 35 });
    });
  });
});
