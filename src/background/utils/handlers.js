import { MESSAGE_TYPE } from '../../helpers/constants';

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
      await saveContext({ [tabId]: model.data });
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
    await saveContext({ [tabId]: model.data });
  } catch {
    // Live Explorer tab can still render the refreshed payload even if storage persistence fails.
  }

  return { ok: true, data: model.data };
};

// Keep the outer runtime.onMessage listener synchronous so unrecognized messages return undefined
// instead of claiming the response channel with a Promise in webextension-polyfill / Firefox.
export const createRuntimeMessageListener = ({ onRefreshTab, onE2eMessage } = {}) => {
  return (message, sender) => {
    if (message?.type === MESSAGE_TYPE.REFRESH_TAB_DATA) {
      return onRefreshTab(message.tabId);
    }

    if (onE2eMessage) {
      return onE2eMessage(message, sender);
    }

    return undefined;
  };
};
