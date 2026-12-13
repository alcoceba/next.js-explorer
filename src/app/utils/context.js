import browser from 'webextension-polyfill';
import { MESSAGE_TYPE } from '../../helpers/constants';

export const CONTEXT_KEY_PREFIX = 'context_';
export const MAX_STORED_CONTEXTS = 20;

export const getContextStorageKey = (tabId) => `${CONTEXT_KEY_PREFIX}${tabId}`;

const isIncognitoContext = () => Boolean(browser?.extension?.inIncognitoContext);

export const getStoredContextIds = async () => {
  const all = await browser.storage.local.get(null);
  if (!all || typeof all !== 'object') return [];
  const currentIncognito = isIncognitoContext();
  return Object.entries(all)
    .filter(
      ([key, value]) =>
        key.startsWith(CONTEXT_KEY_PREFIX) && Boolean(value?.incognito) === currentIncognito
    )
    .map(([key]) => key.slice(CONTEXT_KEY_PREFIX.length));
};

export const pruneStoredContexts = async (
  maxEntries = MAX_STORED_CONTEXTS,
  protectedKey = null
) => {
  const all = await browser.storage.local.get(null);
  if (!all || typeof all !== 'object') return;
  const currentIncognito = isIncognitoContext();

  const entries = Object.entries(all)
    .filter(
      ([key, value]) =>
        key.startsWith(CONTEXT_KEY_PREFIX) &&
        key !== protectedKey &&
        Boolean(value?.incognito) === currentIncognito
    )
    .map(([key, value]) => ({
      key,
      savedAt: typeof value?.savedAt === 'number' ? value.savedAt : 0,
    }))
    .sort((a, b) => b.savedAt - a.savedAt);

  const allowedOthers = protectedKey ? Math.max(0, maxEntries - 1) : maxEntries;
  if (entries.length <= allowedOthers) return;

  const keysToRemove = entries.slice(allowedOthers).map((entry) => entry.key);
  await browser.storage.local.remove(keysToRemove);
};

export const getContext = async (id) => {
  if (!id) return undefined;

  const key = getContextStorageKey(id);
  const stored = await browser.storage.local.get([key, 'context']);

  if (stored && Object.prototype.hasOwnProperty.call(stored, key)) {
    const entry = stored[key];
    return entry && typeof entry === 'object' && 'data' in entry ? entry.data : entry;
  }

  return stored?.context?.[id];
};

export const setContext = async (tabId, data) => {
  if (!tabId) return;

  const key = getContextStorageKey(tabId);
  try {
    await pruneStoredContexts(MAX_STORED_CONTEXTS, key);
  } catch {
    // Pruning failure must not block saving the active tab snapshot.
  }

  await browser.storage.local.set({
    [key]: {
      data,
      savedAt: Date.now(),
      incognito: isIncognitoContext(),
    },
  });
};

export const removeContext = async (tabId) => {
  if (!tabId) return;
  await browser.storage.local.remove(getContextStorageKey(tabId));
};

export const removeContexts = async (tabIds) => {
  if (!Array.isArray(tabIds) || tabIds.length === 0) return;
  const keys = tabIds.filter(Boolean).map((id) => getContextStorageKey(id));
  if (keys.length === 0) return;
  await browser.storage.local.remove(keys);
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

export const checkTabContextUpdates = async (tabId, currentFingerprint) => {
  const numericTabId = Number(tabId);
  if (!tabId || !Number.isInteger(numericTabId) || numericTabId <= 0) {
    return { ok: false, hasChanges: false, reason: 'invalid-tab' };
  }

  try {
    const response = await browser.runtime.sendMessage({
      type: MESSAGE_TYPE.CHECK_TAB_UPDATES,
      tabId: numericTabId,
      currentFingerprint,
    });
    return response || { ok: false, hasChanges: false };
  } catch {
    return { ok: false, hasChanges: false };
  }
};
