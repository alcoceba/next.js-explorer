import browser from 'webextension-polyfill';
import { MESSAGE_TYPE } from '../../helpers/constants';

export const CONTEXT_KEY_PREFIX = 'context_';
export const MAX_STORED_CONTEXTS = 20;

export const getContextStorageKey = (tabId) => `${CONTEXT_KEY_PREFIX}${tabId}`;

const isIncognitoContext = () => Boolean(browser?.extension?.inIncognitoContext);

const getContextStorage = () => {
  if (
    browser?.storage?.session &&
    typeof browser.storage.session.get === 'function' &&
    typeof browser.storage.session.set === 'function' &&
    typeof browser.storage.session.remove === 'function'
  ) {
    return browser.storage.session;
  }
  return browser?.storage?.local;
};

const isSessionStorageAvailable = () => getContextStorage() === browser?.storage?.session;

const deriveSafeOrigin = (url) => {
  if (typeof url !== 'string' || !url.trim()) return null;
  try {
    const parsed = new URL(url.trim());
    return parsed.origin && parsed.origin !== 'null' ? parsed.origin : null;
  } catch {
    return null;
  }
};

export const getStoredContextIds = async () => {
  const storage = getContextStorage();
  if (!storage?.get) return [];
  const all = await storage.get(null);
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
  protectedKey = null,
  incognitoFlag = isIncognitoContext()
) => {
  const storage = getContextStorage();
  if (!storage?.get || !storage?.remove) return;
  const all = await storage.get(null);
  if (!all || typeof all !== 'object') return;
  const targetIncognito = Boolean(incognitoFlag);

  const entries = Object.entries(all)
    .filter(
      ([key, value]) =>
        key.startsWith(CONTEXT_KEY_PREFIX) &&
        key !== protectedKey &&
        Boolean(value?.incognito) === targetIncognito
    )
    .map(([key, value]) => ({
      key,
      savedAt: typeof value?.savedAt === 'number' ? value.savedAt : 0,
    }))
    .sort((a, b) => b.savedAt - a.savedAt);

  const allowedOthers = protectedKey ? Math.max(0, maxEntries - 1) : maxEntries;
  if (entries.length <= allowedOthers) return;

  const keysToRemove = entries.slice(allowedOthers).map((entry) => entry.key);
  await storage.remove(keysToRemove);
};

export const getContextEntry = async (id) => {
  if (!id) return null;

  const key = getContextStorageKey(id);
  const storage = getContextStorage();
  if (!storage?.get) return null;

  const stored = await storage.get([key, 'context']);

  if (stored && Object.prototype.hasOwnProperty.call(stored, key)) {
    const entry = stored[key];
    if (entry && typeof entry === 'object' && 'data' in entry) {
      return entry;
    }
    return { data: entry, origin: deriveSafeOrigin(entry?.page?.url) };
  }

  if (stored?.context?.[id]) {
    return {
      data: stored.context[id],
      origin: deriveSafeOrigin(stored.context[id]?.page?.url),
    };
  }

  return null;
};

export const getContext = async (id) => {
  const entry = await getContextEntry(id);
  return entry ? entry.data : undefined;
};

export const getContextOrigin = async (id) => {
  const entry = await getContextEntry(id);
  if (!entry) return null;
  return typeof entry.origin === 'string' && entry.origin
    ? entry.origin
    : deriveSafeOrigin(entry.data?.page?.url);
};

export const setContext = async (
  tabId,
  data,
  { incognito = isIncognitoContext(), origin = null } = {}
) => {
  if (!tabId) return;

  const storage = getContextStorage();
  if (!storage?.set) return;

  const isIncognito = Boolean(incognito);
  // Never persist incognito tab snapshots to disk when browser.storage.session is unavailable.
  if (isIncognito && !isSessionStorageAvailable()) {
    return;
  }

  const key = getContextStorageKey(tabId);
  try {
    await pruneStoredContexts(MAX_STORED_CONTEXTS, key, isIncognito);
  } catch {
    // Pruning failure must not block saving the active tab snapshot.
  }

  const resolvedOrigin =
    typeof origin === 'string' && origin ? origin : deriveSafeOrigin(data?.page?.url);

  await storage.set({
    [key]: {
      data,
      savedAt: Date.now(),
      incognito: isIncognito,
      ...(resolvedOrigin ? { origin: resolvedOrigin } : {}),
    },
  });
};

export const removeContext = async (tabId) => {
  if (!tabId) return;
  const storage = getContextStorage();
  if (!storage?.remove) return;
  await storage.remove(getContextStorageKey(tabId));
};

export const removeContexts = async (tabIds) => {
  if (!Array.isArray(tabIds) || tabIds.length === 0) return;
  const keys = tabIds.filter(Boolean).map((id) => getContextStorageKey(id));
  if (keys.length === 0) return;
  const storage = getContextStorage();
  if (!storage?.remove) return;
  await storage.remove(keys);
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

export const getActiveTabContext = async () => {
  try {
    const response = await browser.runtime.sendMessage({
      type: MESSAGE_TYPE.GET_ACTIVE_TAB_CONTEXT,
    });
    return response || { ok: false, isNextJs: false, tabId: null, url: '' };
  } catch {
    return { ok: false, isNextJs: false, tabId: null, url: '' };
  }
};
