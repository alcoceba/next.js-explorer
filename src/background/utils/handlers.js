import { MESSAGE_TYPE } from '../../helpers/constants';
import { computeDataFingerprint } from '../../helpers/fingerprint';

export const isValidTabId = (tabId) =>
  typeof tabId === 'number' && Number.isInteger(tabId) && tabId > 0;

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
  { inspectTab, saveContext, createTab, showToast }
) => {
  const { tabId, model, icon } = await inspectTab(clickedTab?.id);

  if (model?.data?.next?.data && tabId) {
    try {
      await saveContext(tabId, model.data);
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

export const refreshTabData = async (tabId, { getTab, inspectTab, saveContext }) => {
  if (!isValidTabId(tabId)) {
    return { ok: false, reason: 'invalid-tab' };
  }

  try {
    await getTab(tabId);
  } catch {
    return { ok: false, reason: 'tab-closed' };
  }

  const { model } = await inspectTab(tabId);
  if (!model?.data?.next?.data) {
    return { ok: false, reason: 'no-next' };
  }

  try {
    await saveContext(tabId, model.data);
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
    if (!storedIds.length) return;

    const tabs = await queryTabs({});
    const remainingTabs = tabs.filter((tab) => tab.id !== removedTabId);
    const activeTabIds = new Set(remainingTabs.map((tab) => String(tab.id)));
    const referencedSourceIds = new Set();
    const baseUrl = getExtensionBaseUrl();

    for (const tab of remainingTabs) {
      const tabUrl = tab.url || tab.pendingUrl || '';
      if (
        tabUrl === baseUrl ||
        tabUrl.startsWith(`${baseUrl}?`) ||
        tabUrl.startsWith(`${baseUrl}#`)
      ) {
        try {
          const idParam = new URL(tabUrl).searchParams.get('id');
          if (idParam) referencedSourceIds.add(idParam);
        } catch {
          // Ignore malformed tab URLs
        }
      }
    }

    const orphanedIds = storedIds.filter(
      (id) => !activeTabIds.has(id) && !referencedSourceIds.has(id)
    );

    if (orphanedIds.length > 0) {
      await removeContexts(orphanedIds);
    }
  } catch {
    // Best-effort storage cleanup
  }
};

// Keep the outer runtime.onMessage listener synchronous so unrecognized messages return undefined
// instead of claiming the response channel with a Promise in webextension-polyfill / Firefox.
export const createRuntimeMessageListener = ({
  onRefreshTab,
  onCheckTabUpdates,
  onE2eMessage,
} = {}) => {
  return (message, sender) => {
    if (message?.type === MESSAGE_TYPE.REFRESH_TAB_DATA && onRefreshTab) {
      return onRefreshTab(message.tabId);
    }

    if (message?.type === MESSAGE_TYPE.CHECK_TAB_UPDATES && onCheckTabUpdates) {
      return onCheckTabUpdates(message.tabId, message.currentFingerprint);
    }

    if (onE2eMessage) {
      return onE2eMessage(message, sender);
    }

    return undefined;
  };
};
