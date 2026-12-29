import { MESSAGE_TYPE } from '../../helpers/constants';
import { computeDataFingerprint } from '../../helpers/fingerprint';

const MAX_TRACKED_SNAPSHOT_TABS = 50;

const latestSnapshotByTabId = new Map();
export const previousSnapshotByTabId = new Map();

const setBoundedSnapshotEntry = (map, tabId, snapshot) => {
  if (map.has(tabId)) {
    map.delete(tabId);
  }
  map.set(tabId, snapshot);
  while (map.size > MAX_TRACKED_SNAPSHOT_TABS) {
    const oldestKey = map.keys().next().value;
    map.delete(oldestKey);
  }
};

export const isValidTabId = (tabId) =>
  typeof tabId === 'number' && Number.isInteger(tabId) && tabId > 0;

const isExplorerTab = (tab, baseUrl) => {
  if (!tab || !baseUrl) return false;
  const tabUrl = tab.url || tab.pendingUrl || '';
  return tabUrl === baseUrl || tabUrl.startsWith(`${baseUrl}?`) || tabUrl.startsWith(`${baseUrl}#`);
};

const extractExplorerSourceId = (tab, baseUrl) => {
  if (!isExplorerTab(tab, baseUrl)) return null;
  const tabUrl = tab.url || tab.pendingUrl || '';
  try {
    return new URL(tabUrl).searchParams.get('id');
  } catch {
    return null;
  }
};

const findExistingExplorerTab = async (
  sourceTabId,
  preferredWindowId,
  { queryTabs, getExtensionBaseUrl, matchAnyExplorerTab = false }
) => {
  if (typeof queryTabs !== 'function' || typeof getExtensionBaseUrl !== 'function') {
    return null;
  }

  try {
    const baseUrl = getExtensionBaseUrl();
    if (!baseUrl) return null;
    const tabs = await queryTabs({});
    const targetId = String(sourceTabId);
    const exactMatches = tabs.filter(
      (tab) => isValidTabId(tab?.id) && extractExplorerSourceId(tab, baseUrl) === targetId
    );
    const candidates =
      exactMatches.length > 0
        ? exactMatches
        : matchAnyExplorerTab
          ? tabs.filter((tab) => isValidTabId(tab?.id) && isExplorerTab(tab, baseUrl))
          : [];

    if (!candidates.length) return null;

    if (preferredWindowId !== undefined && preferredWindowId !== null) {
      const sameWindowMatch = candidates.find((tab) => tab.windowId === preferredWindowId);
      if (sameWindowMatch) return sameWindowMatch;
    }

    return candidates[0];
  } catch {
    return null;
  }
};

export const getPreviousSnapshot = (tabId) => {
  if (!isValidTabId(tabId)) return null;
  return previousSnapshotByTabId.get(tabId) || null;
};

export const clearSnapshotHistory = (tabId) => {
  if (tabId === undefined) {
    latestSnapshotByTabId.clear();
    previousSnapshotByTabId.clear();
    return;
  }

  const numericId = typeof tabId === 'string' && /^\d+$/.test(tabId) ? Number(tabId) : tabId;
  if (!isValidTabId(numericId)) return;
  latestSnapshotByTabId.delete(numericId);
  previousSnapshotByTabId.delete(numericId);
};

const deriveSnapshotOrigin = (data) => {
  const rawUrl = data?.page?.url;
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.origin && parsed.origin !== 'null' ? parsed.origin : null;
  } catch {
    return null;
  }
};

const sharesSameSnapshotOrigin = (beforeData, afterData) => {
  const beforeUrl = typeof beforeData?.page?.url === 'string' ? beforeData.page.url.trim() : '';
  const afterUrl = typeof afterData?.page?.url === 'string' ? afterData.page.url.trim() : '';
  if (!beforeUrl && !afterUrl) {
    return true;
  }
  const beforeOrigin = deriveSnapshotOrigin(beforeData);
  const afterOrigin = deriveSnapshotOrigin(afterData);
  return Boolean(beforeOrigin && afterOrigin && beforeOrigin === afterOrigin);
};

const recordTabSnapshot = (
  tabId,
  data,
  { isRefresh = false, fallbackPreviousData = null } = {}
) => {
  if (!isValidTabId(tabId) || !data?.next?.data) return;

  const prior = latestSnapshotByTabId.get(tabId);
  const existingPrevious = previousSnapshotByTabId.get(tabId);

  // Never retain or promote snapshot history across different origins on the same tabId.
  if (existingPrevious && !sharesSameSnapshotOrigin(existingPrevious.data, data)) {
    previousSnapshotByTabId.delete(tabId);
  }

  if (isRefresh) {
    if (prior) {
      if (sharesSameSnapshotOrigin(prior.data, data)) {
        setBoundedSnapshotEntry(previousSnapshotByTabId, tabId, prior);
      } else {
        previousSnapshotByTabId.delete(tabId);
      }
    } else if (
      fallbackPreviousData?.next?.data &&
      sharesSameSnapshotOrigin(fallbackPreviousData, data)
    ) {
      setBoundedSnapshotEntry(previousSnapshotByTabId, tabId, {
        data: fallbackPreviousData,
        recordedAt: null,
      });
    }
  }

  setBoundedSnapshotEntry(latestSnapshotByTabId, tabId, {
    data,
    recordedAt: Date.now(),
  });
};

export const buildActionResult = ({
  icon = null,
  hasData = false,
  router = null,
  createdTabId = null,
  actionError = null,
}) => ({
  ok: true,
  icon,
  hasData,
  router,
  createdTabId,
  actionError,
});

// Always extract fresh data on click so Chrome MV3 service-worker suspension or SPA navigation
// never leaves stale or missing in-memory state.
export const handleIconClick = async (
  clickedTab,
  {
    inspectTab,
    saveContext,
    createTab,
    showToast,
    queryTabs,
    getExtensionBaseUrl,
    updateTab,
    updateWindow,
    notifySourceTabUpdated,
    getSingleTabMode,
    activateWorkspaceTab,
  }
) => {
  const { tabId, model, icon } = await inspectTab(clickedTab?.id);

  if (model?.data?.next?.data && tabId) {
    try {
      let singleTabMode = false;
      if (typeof getSingleTabMode === 'function') {
        try {
          singleTabMode = Boolean(await getSingleTabMode());
        } catch {
          singleTabMode = false;
        }
      }

      const existingTab = await findExistingExplorerTab(tabId, clickedTab?.windowId, {
        queryTabs,
        getExtensionBaseUrl,
        matchAnyExplorerTab: singleTabMode,
      });

      if (existingTab && typeof updateTab === 'function') {
        try {
          if (singleTabMode) {
            await saveContext(tabId, model.data, { incognito: Boolean(clickedTab?.incognito) });
            if (!clickedTab?.incognito) {
              recordTabSnapshot(tabId, model.data, { isRefresh: false });
            }
          }
          await updateTab(existingTab.id, { active: true });
          if (existingTab.windowId !== undefined && typeof updateWindow === 'function') {
            try {
              await updateWindow(existingTab.windowId, { focused: true });
            } catch {
              // Best-effort window focus; tab activation already succeeded.
            }
          }
          if (singleTabMode && typeof activateWorkspaceTab === 'function') {
            await activateWorkspaceTab(existingTab.id, { tabId, data: model.data });
          } else if (typeof notifySourceTabUpdated === 'function') {
            notifySourceTabUpdated(tabId, model);
          }
          return buildActionResult({
            icon,
            hasData: true,
            router: model.data.next.router,
            createdTabId: existingTab.id,
          });
        } catch {
          // Existing Explorer tab may have closed mid-click; fall back to opening a new one.
        }
      }

      await saveContext(tabId, model.data, { incognito: Boolean(clickedTab?.incognito) });
      if (!clickedTab?.incognito) {
        recordTabSnapshot(tabId, model.data, { isRefresh: false });
      }
      const created = await createTab({ url: `index.html?id=${tabId}` });
      return buildActionResult({
        icon,
        hasData: true,
        router: model.data.next.router,
        createdTabId: created?.id ?? null,
      });
    } catch (e) {
      await showToast(tabId, 'no-next');
      return buildActionResult({
        icon,
        hasData: true,
        router: model.data.next.router,
        actionError: e?.message || String(e),
      });
    }
  }

  if (tabId) {
    await showToast(tabId, 'no-next');
  }
  return buildActionResult({
    icon,
    hasData: false,
    router: model?.data?.next?.router || null,
  });
};

export const refreshTabData = async (tabId, { getTab, inspectTab, saveContext, getContext }) => {
  if (!isValidTabId(tabId)) {
    return { ok: false, reason: 'invalid-tab' };
  }

  let sourceTab;
  try {
    sourceTab = await getTab(tabId);
  } catch {
    return { ok: false, reason: 'tab-closed' };
  }

  const { model } = await inspectTab(tabId);
  if (!model?.data?.next?.data) {
    return { ok: false, reason: 'no-next' };
  }

  const isIncognito = Boolean(sourceTab?.incognito);
  let fallbackPreviousData = null;
  if (!isIncognito && !latestSnapshotByTabId.has(tabId) && typeof getContext === 'function') {
    try {
      fallbackPreviousData = await getContext(tabId);
    } catch {
      fallbackPreviousData = null;
    }
  }

  if (!isIncognito) {
    recordTabSnapshot(tabId, model.data, {
      isRefresh: true,
      fallbackPreviousData,
    });
  }

  try {
    await saveContext(tabId, model.data, { incognito: isIncognito });
  } catch {
    // Live Explorer tab can still render the refreshed payload even if storage persistence fails.
  }

  return { ok: true, data: model.data };
};

export const checkTabUpdates = async (tabId, currentFingerprint, { getTab, inspectTab }) => {
  if (!isValidTabId(tabId)) {
    return { ok: false, hasChanges: false, reason: 'invalid-tab' };
  }

  try {
    await getTab(tabId);
  } catch {
    return { ok: false, hasChanges: false, reason: 'tab-closed' };
  }

  const { model } = await inspectTab(tabId);
  if (!model?.data?.next?.data) {
    return { ok: false, hasChanges: false, reason: 'no-next' };
  }

  const fingerprint = computeDataFingerprint(model?.data);
  return {
    ok: true,
    hasChanges: Boolean(fingerprint && fingerprint !== currentFingerprint),
    fingerprint,
  };
};

// Stateless cleanup across MV3 service-worker restarts: only prune stored tab contexts
// when neither the source tab nor any Explorer tab referencing it remains open.
export const handleTabRemoved = async (
  removedTabId,
  { queryTabs, getExtensionBaseUrl, getStoredContextIds, removeContexts }
) => {
  try {
    // Read stored IDs before querying tabs so contexts written concurrently are never swept.
    const storedIds = await getStoredContextIds();
    const trackedSnapshotIds = new Set([
      ...Array.from(latestSnapshotByTabId.keys(), String),
      ...Array.from(previousSnapshotByTabId.keys(), String),
    ]);
    if (!storedIds.length && trackedSnapshotIds.size === 0) return;

    const tabs = await queryTabs({});
    const remainingTabs = tabs.filter((tab) => tab.id !== removedTabId);
    const activeTabIds = new Set(remainingTabs.map((tab) => String(tab.id)));
    const referencedSourceIds = new Set();
    const baseUrl = getExtensionBaseUrl();

    for (const tab of remainingTabs) {
      const idParam = extractExplorerSourceId(tab, baseUrl);
      if (idParam) referencedSourceIds.add(idParam);
    }

    const orphanedIds = storedIds.filter(
      (id) => !activeTabIds.has(id) && !referencedSourceIds.has(id)
    );

    if (orphanedIds.length > 0) {
      await removeContexts(orphanedIds);
    }

    for (const id of trackedSnapshotIds) {
      if (!activeTabIds.has(id) && !referencedSourceIds.has(id)) {
        clearSnapshotHistory(id);
      }
    }
  } catch {
    // Best-effort storage cleanup
  }
};

// Keep the outer runtime.onMessage listener synchronous so unrecognized messages return undefined
// instead of claiming the response channel with a Promise in webextension-polyfill / Firefox.
export const handleMcpGetStatus = async ({ mcpClient }) => {
  let sharedTabs = [];
  if (typeof mcpClient?.getSharedTabsSummary === 'function') {
    try {
      const summary = await mcpClient.getSharedTabsSummary();
      if (Array.isArray(summary)) {
        sharedTabs = summary;
      }
    } catch {
      sharedTabs = [];
    }
  }

  return {
    ok: true,
    ...mcpClient.getStatus(),
    sharedTabs,
  };
};

const parsePortInput = (value) => {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    return Number(value.trim());
  }
  return value;
};

export const handleMcpConnect = async (rawConfig, { mcpClient, setMcpConfig }) => {
  const port = rawConfig?.port !== undefined ? parsePortInput(rawConfig.port) : undefined;

  try {
    const status = mcpClient.connect({
      ...(rawConfig?.host !== undefined ? { host: rawConfig.host } : {}),
      ...(port !== undefined ? { port } : {}),
    });
    await setMcpConfig({
      enabled: true,
      port: status.port,
    });
    const latestStatus =
      (typeof mcpClient.getStatus === 'function' && mcpClient.getStatus()) || status;
    return {
      ok: true,
      ...latestStatus,
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || String(err),
      ...mcpClient.getStatus(),
    };
  }
};

export const handleMcpDisconnect = async ({ mcpClient, getMcpConfig, setMcpConfig }) => {
  const status = mcpClient.disconnect();
  try {
    const current = await getMcpConfig();
    await setMcpConfig({
      ...current,
      enabled: false,
    });
  } catch {
    // Disconnecting the live socket still succeeds even if storage write fails.
  }
  return {
    ok: true,
    ...status,
  };
};

export const listWorkspaceTabs = async ({ queryTabs, getStoredContextIds, getContext }) => {
  if (typeof getStoredContextIds !== 'function' || typeof getContext !== 'function') {
    return { ok: true, tabs: [] };
  }

  try {
    const [storedIds, openTabs] = await Promise.all([
      getStoredContextIds(),
      typeof queryTabs === 'function' ? queryTabs({}).catch(() => []) : [],
    ]);
    const openById = new Map();
    for (const tab of openTabs) {
      if (isValidTabId(tab?.id)) {
        openById.set(String(tab.id), tab);
      }
    }

    const entries = await Promise.all(
      storedIds.map(async (rawId) => {
        const numericId = /^\d+$/.test(String(rawId)) ? Number(rawId) : null;
        if (!isValidTabId(numericId)) return null;
        const data = await getContext(numericId).catch(() => null);
        if (!data?.next?.data) return null;
        const openTab = openById.get(String(numericId)) || null;
        return {
          tabId: numericId,
          url: data?.page?.url || openTab?.url || '',
          title: data?.page?.title || openTab?.title || '',
          router: data?.next?.router || null,
          isOpen: Boolean(openTab),
          data,
        };
      })
    );

    return {
      ok: true,
      tabs: entries.filter(Boolean),
    };
  } catch {
    return { ok: true, tabs: [] };
  }
};

const isInspectableWebUrl = (url) =>
  typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://'));

export const handleGetActiveTabContext = async ({ getActiveTab, inspectTab, saveContext }) => {
  try {
    const tab = typeof getActiveTab === 'function' ? await getActiveTab() : null;
    if (!tab || !isValidTabId(tab.id) || !isInspectableWebUrl(tab.url)) {
      return {
        ok: true,
        isNextJs: false,
        tabId: isValidTabId(tab?.id) ? tab.id : null,
        url: tab?.url || '',
      };
    }

    const { model } = await inspectTab(tab.id);
    if (!model?.data?.next?.data) {
      return {
        ok: true,
        isNextJs: false,
        tabId: tab.id,
        url: tab.url || '',
      };
    }

    if (typeof saveContext === 'function') {
      await saveContext(tab.id, model.data, { incognito: Boolean(tab.incognito) });
    }

    return {
      ok: true,
      isNextJs: true,
      tabId: tab.id,
      url: tab.url || '',
      data: model.data,
    };
  } catch {
    return {
      ok: true,
      isNextJs: false,
      tabId: null,
      url: '',
    };
  }
};

const PRIVILEGED_MESSAGE_TYPES = new Set([
  MESSAGE_TYPE.REFRESH_TAB_DATA,
  MESSAGE_TYPE.CHECK_TAB_UPDATES,
  MESSAGE_TYPE.MCP_GET_STATUS,
  MESSAGE_TYPE.MCP_CONNECT,
  MESSAGE_TYPE.MCP_DISCONNECT,
  MESSAGE_TYPE.WORKSPACE_GET_TABS,
  MESSAGE_TYPE.GET_ACTIVE_TAB_CONTEXT,
]);

export const createRuntimeMessageListener = ({
  onRefreshTab,
  onCheckTabUpdates,
  onMcpGetStatus,
  onMcpConnect,
  onMcpDisconnect,
  onWorkspaceGetTabs,
  onGetActiveTabContext,
  onE2eMessage,
  runtimeId = null,
  extensionOrigin = null,
  requireExtensionSender = false,
} = {}) => {
  return (message, sender) => {
    if (requireExtensionSender && (!runtimeId || !extensionOrigin)) {
      return undefined;
    }

    if (runtimeId && sender?.id !== runtimeId) {
      return undefined;
    }

    if (
      extensionOrigin &&
      PRIVILEGED_MESSAGE_TYPES.has(message?.type) &&
      (typeof sender?.url !== 'string' || !sender.url.startsWith(extensionOrigin))
    ) {
      return undefined;
    }

    if (message?.type === MESSAGE_TYPE.REFRESH_TAB_DATA && onRefreshTab) {
      return onRefreshTab(message.tabId);
    }

    if (message?.type === MESSAGE_TYPE.CHECK_TAB_UPDATES && onCheckTabUpdates) {
      return onCheckTabUpdates(message.tabId, message.currentFingerprint);
    }

    if (message?.type === MESSAGE_TYPE.MCP_GET_STATUS && onMcpGetStatus) {
      return onMcpGetStatus();
    }

    if (message?.type === MESSAGE_TYPE.MCP_CONNECT && onMcpConnect) {
      return onMcpConnect(message.config);
    }

    if (message?.type === MESSAGE_TYPE.MCP_DISCONNECT && onMcpDisconnect) {
      return onMcpDisconnect();
    }

    if (message?.type === MESSAGE_TYPE.WORKSPACE_GET_TABS && onWorkspaceGetTabs) {
      return onWorkspaceGetTabs();
    }

    if (message?.type === MESSAGE_TYPE.GET_ACTIVE_TAB_CONTEXT && onGetActiveTabContext) {
      return onGetActiveTabContext();
    }

    if (onE2eMessage) {
      return onE2eMessage(message, sender);
    }

    return undefined;
  };
};
