import browser from 'webextension-polyfill';
import { MESSAGE_TYPE } from '../../helpers/constants';

export const getContext = async (id) => {
  const { context } = await browser.storage.local.get('context');
  return context?.[id];
};

export const setContext = async (context) => {
  return browser.storage.local.set({ context });
};

export const refreshTabContext = async (tabId) => {
  const numericTabId = Number(tabId);
  if (!tabId || !Number.isInteger(numericTabId) || numericTabId <= 0) {
    return { ok: false, reason: 'invalid-tab' };
  }

  try {
    const response = await browser.runtime.sendMessage({
      type: MESSAGE_TYPE.REFRESH_TAB_DATA,
      tabId: numericTabId,
    });
    return response || { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
};
