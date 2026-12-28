import browser from 'webextension-polyfill';
import { DEFAULT_SIZE, FEATURE_FLAGS, MESSAGE_TYPE, ROUTER } from '../helpers/constants';
import { computeDataFingerprint } from '../helpers/fingerprint';
import { getObjSize } from './utils/getObjSize';
import { getCurrentTab, shouldInspectTabUpdate } from './utils/tabs';
import { injectToast } from './utils/showToast';
import {
  checkTabUpdates,
  createRuntimeMessageListener,
  handleIconClick,
  handleMcpConnect,
  handleMcpDisconnect,
  handleMcpGetStatus,
  handleTabRemoved,
  listWorkspaceTabs,
  refreshTabData,
} from './utils/handlers';
import decode from './utils/decode';
import { createLiveActionsTracker } from './utils/liveActions';
import { createMcpBridgeClient } from './utils/mcpClient';
import { normalizeInsights } from './utils/pageInsights';
import { normalizeResourceTimings } from './utils/resourceTiming';
import { getMcpConfig, getSingleTabMode, setMcpConfig } from '../app/utils/config';
import {
  getContext,
  getContextOrigin,
  getStoredContextIds,
  removeContexts,
  setContext,
} from '../app/utils/context';

let updateQueue = Promise.resolve();
const trackedLiveTabIds = new Set();

const trackLiveTabId = (tabId) => {
  const numericId = typeof tabId === 'string' && /^\d+$/.test(tabId) ? Number(tabId) : tabId;
  if (typeof numericId === 'number' && Number.isInteger(numericId) && numericId > 0) {
    trackedLiveTabIds.add(numericId);
  }
};

const hydrateTrackedLiveTabs = () => {
  Promise.resolve(getStoredContextIds())
    .then((ids) => {
      if (Array.isArray(ids)) {
        ids.forEach((id) => trackLiveTabId(id));
      }
    })
    .catch(() => {});
};

const broadcastLiveActionEvent = (tabId, event) => {
  try {
    Promise.resolve(
      browser.runtime.sendMessage({
        type: MESSAGE_TYPE.LIVE_ACTION_CAPTURED,
        tabId,
        event,
      })
    ).catch(() => {});
  } catch {
    // Best-effort notification when no Explorer tab is listening.
  }
};

const liveActionsTracker = createLiveActionsTracker({
  isTabTracked: (tabId) => trackedLiveTabIds.has(tabId),
  onEvent: broadcastLiveActionEvent,
});

const saveContextAndTrack = async (tabId, data, options) => {
  trackLiveTabId(tabId);
  return setContext(tabId, data, options);
};

const getIcon = (size) => (size > DEFAULT_SIZE ? 'ko' : 'ok');

const getRawData = async (tabId) => {
  if (!tabId) return null;

  const handleScript = () => {
    try {
      const getReactVersion = () => {
        if (window?.React?.version) return window.React.version;
        if (!window?.__REACT_DEVTOOLS_GLOBAL_HOOK__) return null;
        return window.__REACT_DEVTOOLS_GLOBAL_HOOK__?.renderers?.get(1)?.version;
      };

      // Try to get data from window.__next_f first (Next.js 15 and earlier)
      let appRawData = window?.__next_f;

      // If __next_f is empty or undefined, extract from script tags (Next.js 16+)
      // In Next.js 16, the data is pushed via script tags but may be consumed/cleared
      if (!appRawData || appRawData.length === 0) {
        const scriptTags = document.querySelectorAll('script');
        const flightData = [];

        // Robustly extract self.__next_f.push(...) arguments, accounting for
        // strings and nested brackets that a simple regex would misparse.
        const parsePushCalls = (content) => {
          const args = [];
          const prefix = 'self.__next_f.push(';
          let searchStart = 0;

          while (true) {
            const callIndex = content.indexOf(prefix, searchStart);
            if (callIndex === -1) break;

            const openParen = callIndex + prefix.length;
            let depth = 0;
            let inString = false;
            let stringChar = null;
            let escape = false;
            let i = openParen;

            for (; i < content.length; i++) {
              const ch = content[i];

              if (escape) {
                escape = false;
                continue;
              }

              if (ch === '\\') {
                escape = true;
                continue;
              }

              if (inString) {
                if (ch === stringChar) inString = false;
                continue;
              }

              if (ch === '"' || ch === "'") {
                inString = true;
                stringChar = ch;
                continue;
              }

              if (ch === '(') {
                depth++;
              } else if (ch === ')') {
                if (depth === 0) break;
                depth--;
              }
            }

            args.push(content.slice(openParen, i));
            searchStart = i + 1;
          }

          return args;
        };

        const ALLOWED_SCRIPT_TYPES = new Set([
          '',
          'text/javascript',
          'application/javascript',
          'module',
        ]);

        for (const script of scriptTags) {
          if (script.id === '__NEXT_DATA__') continue;
          const scriptType = (script.type || '').trim().toLowerCase();
          if (!ALLOWED_SCRIPT_TYPES.has(scriptType)) continue;

          const content = script.textContent || '';
          const args = parsePushCalls(content);

          for (const arg of args) {
            try {
              const parsed = JSON.parse(arg);
              if (Array.isArray(parsed)) {
                flightData.push(parsed);
              }
            } catch {
              // Strictly accept JSON-only payloads; never execute arbitrary JS via eval/new Function
            }
          }
        }

        if (flightData.length > 0) {
          appRawData = flightData;
        }
      }

      const isAppRouter = !!(
        appRawData?.length > 0 ||
        document.querySelector('script[data-next-rsc-inline]') ||
        window?.__next_f
      );

      const pagesRawData = document.getElementById('__NEXT_DATA__')?.textContent;

      let pagesBuildId = null;
      try {
        if (pagesRawData) {
          const parsedPages = JSON.parse(pagesRawData);
          if (typeof parsedPages?.buildId === 'string' && parsedPages.buildId.trim()) {
            pagesBuildId = parsedPages.buildId.trim();
          }
        }
      } catch {
        pagesBuildId = null;
      }

      let buildId = pagesBuildId;
      try {
        if (!buildId) {
          const buildIdRegex = /\/_next\/static\/([^/?#]+)\/_(?:build|ssg)Manifest\.js(?:[?#]|$)/;
          const assets = document.querySelectorAll('script[src], link[href]');
          for (const el of assets) {
            const url = el.getAttribute('src') || el.getAttribute('href') || '';
            const match = buildIdRegex.exec(url);
            if (match && match[1]) {
              buildId = match[1].trim();
              break;
            }
          }
        }
      } catch {
        // Ignore DOM scan failures
      }

      let env = 'production';
      try {
        const isDev =
          Boolean(document.querySelector('nextjs-portal')) ||
          Boolean(document.querySelector('script[src*="/_next/static/chunks/webpack.js"]')) ||
          Boolean(document.querySelector('script[src*="_devMiddlewareManifest"]')) ||
          pagesBuildId === 'development' ||
          buildId === 'development';
        env = isDev ? 'development' : 'production';
      } catch {
        env = 'production';
      }

      let images = 0;
      try {
        images = document.querySelectorAll('img[data-nimg], img[src*="/_next/image"]').length;
      } catch {
        images = 0;
      }

      let fonts = 0;
      try {
        fonts = document.querySelectorAll(
          'link[rel="preload"][as="font"][href*="_next/static/media"], style[data-next-font]'
        ).length;
        if (fonts === 0) {
          const fontTokens = new Set();
          const fontElements = document.querySelectorAll(
            '[class*="__className_"], [class*="__variable_"]'
          );
          for (const el of fontElements) {
            const className = typeof el.className === 'string' ? el.className : '';
            const matches = className.match(/(?:__className_|__variable_)[A-Za-z0-9_-]+/g);
            if (matches) {
              for (const token of matches) {
                fontTokens.add(token);
              }
            }
          }
          fonts = fontTokens.size;
        }
      } catch {
        fonts = 0;
      }

      let scripts = 0;
      try {
        scripts = document.querySelectorAll('script[data-nscript]').length;
      } catch {
        scripts = 0;
      }

      let bundler = null;
      try {
        const hasTurbopack =
          Boolean(window?.__turbopack_load_page_chunks__) ||
          Boolean(window?.TURBOPACK) ||
          Boolean(
            document.querySelector(
              'script[src*="turbopack"], script[src*="%5Bturbopack%5D"], link[href*="turbopack"]'
            )
          );
        const hasWebpack =
          Array.isArray(window?.webpackChunk_N_E) ||
          Boolean(document.querySelector('script[src*="/_next/static/chunks/webpack"]'));
        bundler = hasTurbopack ? 'turbopack' : hasWebpack ? 'webpack' : null;
      } catch {
        bundler = null;
      }

      let ppr = false;
      try {
        ppr = Boolean(
          document.querySelector('script[data-next-ppr], meta[name="next-ppr"]') ||
          window?.__NEXT_PPR__
        );
      } catch {
        ppr = false;
      }

      let reactCompiler = false;
      try {
        reactCompiler = Boolean(window?.__REACT_COMPILER__);
      } catch {
        reactCompiler = false;
      }

      const domServerActions = [];
      try {
        const forms = document.querySelectorAll('form');
        const maxForms = Math.min(forms.length, 50);
        for (let i = 0; i < maxForms && domServerActions.length < 50; i++) {
          const form = forms[i];
          const hiddenInputs = form.querySelectorAll(
            'input[name^="$ACTION_ID_"], input[name^="$ACTION_REF_"]'
          );
          if (!hiddenInputs.length) continue;
          const visibleInputs = form.querySelectorAll(
            'input:not([type="hidden"]), select, textarea'
          );
          const formFields = visibleInputs.length;
          const fieldNames = [];
          for (let f = 0; f < visibleInputs.length && fieldNames.length < 6; f++) {
            const fname = (visibleInputs[f].getAttribute('name') || '').trim();
            if (fname && !fname.startsWith('$ACTION_') && !fieldNames.includes(fname)) {
              fieldNames.push(fname.slice(0, 40));
            }
          }
          const submitBtn = form.querySelector(
            'button[type="submit"], button:not([type]), input[type="submit"]'
          );
          const rawSubmitLabel =
            submitBtn?.getAttribute?.('aria-label') ||
            submitBtn?.textContent ||
            submitBtn?.getAttribute?.('value') ||
            '';
          const submitLabel = rawSubmitLabel.replace(/\s+/g, ' ').trim().slice(0, 48) || null;
          const formId = (form.getAttribute('id') || '').trim();
          const formAria = (form.getAttribute('aria-label') || '').trim();
          const formSelector = formId
            ? `form#${formId.slice(0, 40)}`
            : formAria
              ? `form[aria-label="${formAria.slice(0, 40)}"]`
              : null;
          const rawFormAction = form.getAttribute('action') || '';
          const formAction =
            rawFormAction && !rawFormAction.startsWith('javascript:')
              ? rawFormAction.slice(0, 120)
              : null;

          for (let j = 0; j < hiddenInputs.length && domServerActions.length < 50; j++) {
            const input = hiddenInputs[j];
            const inputName = typeof input.name === 'string' ? input.name : '';
            if (inputName.startsWith('$ACTION_ID_')) {
              const id = inputName.slice('$ACTION_ID_'.length).trim();
              if (id) {
                domServerActions.push({
                  id,
                  formFields,
                  formAction,
                  boundBytes: 0,
                  submitLabel,
                  formSelector,
                  fieldNames,
                });
              }
            } else if (inputName.startsWith('$ACTION_REF_')) {
              const rawVal = typeof input.value === 'string' ? input.value : '';
              try {
                const parsed = JSON.parse(rawVal);
                if (typeof parsed?.id === 'string' && parsed.id.trim()) {
                  domServerActions.push({
                    id: parsed.id.trim(),
                    formFields,
                    formAction,
                    boundBytes: rawVal.length,
                    submitLabel,
                    formSelector,
                    fieldNames,
                  });
                }
              } catch {
                // Ignore non-JSON action refs
              }
            }
          }
        }
      } catch {
        // Ignore DOM scan failures
      }

      let serverTiming = [];
      try {
        const navEntry = performance?.getEntriesByType?.('navigation')?.[0];
        const rawTiming = navEntry?.serverTiming;
        if (rawTiming && typeof rawTiming.length === 'number') {
          for (let i = 0; i < rawTiming.length && serverTiming.length < 5; i++) {
            const entry = rawTiming[i];
            if (entry && typeof entry.name === 'string' && entry.name.trim()) {
              serverTiming.push({
                name: entry.name.trim(),
                duration: Number.isFinite(Number(entry.duration)) ? Number(entry.duration) : 0,
                description: typeof entry.description === 'string' ? entry.description.trim() : '',
              });
            }
          }
        }
      } catch {
        serverTiming = [];
      }

      let rawResources = null;
      try {
        const perfEntries = performance?.getEntriesByType?.('resource');
        if (perfEntries && typeof perfEntries.length === 'number') {
          const maxEntries = 250;
          const getPriority = (name, initiatorType) => {
            const lowerName = name.toLowerCase();
            if (
              initiatorType === 'fetch' ||
              initiatorType === 'xmlhttprequest' ||
              lowerName.includes('/_next/data/') ||
              /[?&]_rsc=/.test(lowerName)
            ) {
              return 0;
            }
            if (lowerName.includes('/_next/static/') || lowerName.includes('/_next/image')) {
              return 1;
            }
            if (initiatorType === 'script' || initiatorType === 'link' || initiatorType === 'css') {
              return 2;
            }
            return 3;
          };

          const mapped = [];
          for (let i = 0; i < perfEntries.length; i++) {
            const entry = perfEntries[i];
            const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
            if (!name) continue;

            const initiatorType =
              typeof entry?.initiatorType === 'string'
                ? entry.initiatorType.trim().toLowerCase()
                : '';
            const startTime = Number.isFinite(Number(entry.startTime))
              ? Number(entry.startTime)
              : 0;
            const deliveryType =
              typeof entry.deliveryType === 'string' ? entry.deliveryType.trim().toLowerCase() : '';
            const rawResTiming = entry.serverTiming;
            const resServerTiming = [];
            if (rawResTiming && typeof rawResTiming.length === 'number') {
              for (let j = 0; j < rawResTiming.length && resServerTiming.length < 8; j++) {
                const st = rawResTiming[j];
                if (st && typeof st.name === 'string' && st.name.trim()) {
                  resServerTiming.push({
                    name: st.name.trim(),
                    duration: Number.isFinite(Number(st.duration)) ? Number(st.duration) : 0,
                    description: typeof st.description === 'string' ? st.description.trim() : '',
                  });
                }
              }
            }

            mapped.push({
              priority: getPriority(name, initiatorType),
              index: i,
              item: {
                name,
                initiatorType,
                startTime,
                duration: Number.isFinite(Number(entry.duration)) ? Number(entry.duration) : 0,
                requestStart: Number.isFinite(Number(entry.requestStart))
                  ? Number(entry.requestStart)
                  : 0,
                responseStart: Number.isFinite(Number(entry.responseStart))
                  ? Number(entry.responseStart)
                  : 0,
                transferSize: Number.isFinite(Number(entry.transferSize))
                  ? Number(entry.transferSize)
                  : 0,
                decodedBodySize: Number.isFinite(Number(entry.decodedBodySize))
                  ? Number(entry.decodedBodySize)
                  : 0,
                nextHopProtocol:
                  typeof entry.nextHopProtocol === 'string' ? entry.nextHopProtocol.trim() : '',
                ...(deliveryType ? { deliveryType } : {}),
                ...(resServerTiming.length > 0 ? { serverTiming: resServerTiming } : {}),
              },
            });
          }

          if (mapped.length > maxEntries) {
            mapped.sort((a, b) => {
              if (a.priority !== b.priority) return a.priority - b.priority;
              // Keep newest fetch/XHR/RSC entries first so freshly triggered requests are never dropped
              if (a.priority === 0) {
                return b.item.startTime - a.item.startTime || b.index - a.index;
              }
              return a.item.startTime - b.item.startTime || a.index - b.index;
            });
            rawResources = mapped.slice(0, maxEntries).map((entry) => entry.item);
          } else {
            rawResources = mapped.map((entry) => entry.item);
          }
        }
      } catch {
        rawResources = null;
      }

      const rawReactVersion = getReactVersion();
      const rawNextVersion = window?.next?.version;
      const safeReactVersion =
        typeof rawReactVersion === 'string' ? rawReactVersion.trim().slice(0, 64) || null : null;
      const safeNextVersion =
        typeof rawNextVersion === 'string' ? rawNextVersion.trim().slice(0, 64) || null : null;

      return {
        appRawData: appRawData,
        pagesRawData,
        isAppRouter: isAppRouter,
        reactVersion: safeReactVersion,
        nextVersion: safeNextVersion,
        pageUrl: typeof window?.location?.href === 'string' ? window.location.href : '',
        pageTitle: typeof document?.title === 'string' ? document.title : '',
        insights: {
          env,
          buildId,
          features: { images, fonts, scripts },
          serverTiming,
          ...(bundler ? { bundler } : {}),
          ...(ppr ? { ppr: true } : {}),
          ...(reactCompiler ? { reactCompiler: true } : {}),
          ...(domServerActions.length > 0 ? { domServerActions } : {}),
        },
        rawResources,
      };
      // eslint-disable-next-line no-unused-vars
    } catch (e) {
      return null;
    }
  };

  try {
    const [results] = await browser.scripting.executeScript({
      target: { tabId },
      func: handleScript,
      args: [],
      world: 'MAIN',
    });
    return results?.result;
    // eslint-disable-next-line no-unused-vars
  } catch (e) {
    return null;
  }
};

const parseData = (data) => {
  if (!data) return null;

  const decodedData = decode({
    appRawData: data?.appRawData,
    pagesRawData: data?.pagesRawData,
  });

  return {
    data: {
      next: {
        router: data?.isAppRouter ? ROUTER.App : ROUTER.Pages,
        isAppRouter: !!data?.isAppRouter,
        data: decodedData,
        insights: normalizeInsights(data?.insights, decodedData),
        v: data?.nextVersion,
      },
      react: {
        v: data?.reactVersion,
      },
      page: {
        url: data?.pageUrl || '',
        title: data?.pageTitle || '',
      },
      resources: Array.isArray(data?.rawResources)
        ? normalizeResourceTimings(data.rawResources, data?.pageUrl || null)
        : null,
    },
  };
};

const updateExtensionIcon = async (model, tabId) => {
  if (model?.data?.next?.data && tabId) {
    const size = getObjSize(model.data.next.data) || 0;
    const icon = getIcon(size);

    try {
      await browser.action.setIcon({
        path: {
          16: `./public/images/icon-${icon}-16.png`,
          32: `./public/images/icon-${icon}-32.png`,
          48: `./public/images/icon-${icon}-48.png`,
          128: `./public/images/icon-${icon}-128.png`,
        },
        tabId,
      });
      // eslint-disable-next-line no-unused-vars,no-empty
    } catch (e) {}

    return icon;
  }

  return null;
};

const inspectTab = async (explicitTabId) => {
  const tabId = explicitTabId ?? (await getCurrentTab())?.id;
  if (!tabId) {
    return { tabId: null, model: null, icon: null };
  }

  const raw = await getRawData(tabId);
  const model = parseData(raw);
  const icon = await updateExtensionIcon(model, tabId);
  return { tabId, model, icon };
};

const notifySourceTabUpdated = (tabId, model) => {
  if (!tabId || !model?.data?.next?.data) return;
  const fingerprint = computeDataFingerprint(model.data);
  if (!fingerprint) return;
  try {
    Promise.resolve(
      browser.runtime.sendMessage({
        type: MESSAGE_TYPE.SOURCE_TAB_UPDATED,
        tabId,
        fingerprint,
      })
    ).catch(() => {});
  } catch {
    // Best-effort notification when no Explorer tab is listening.
  }
};

const activateWorkspaceTab = async (explorerTabId, { tabId, data }) => {
  const payload = {
    type: MESSAGE_TYPE.WORKSPACE_ACTIVATE_TAB,
    tabId,
    data,
  };
  try {
    if (typeof browser?.tabs?.sendMessage === 'function') {
      await browser.tabs.sendMessage(explorerTabId, payload);
      return;
    }
  } catch {
    // Fall back to runtime broadcast below
  }
  try {
    await Promise.resolve(browser.runtime.sendMessage(payload)).catch(() => {});
  } catch {
    // Best-effort delivery
  }
};

const handleOnIconClick = (clickedTab) =>
  handleIconClick(clickedTab, {
    inspectTab,
    saveContext: saveContextAndTrack,
    createTab: (options) => browser.tabs.create(options),
    showToast: injectToast,
    queryTabs: (query) => browser.tabs.query(query),
    getExtensionBaseUrl: () => browser.runtime.getURL('index.html'),
    updateTab: (tabId, updateProps) => browser.tabs.update(tabId, updateProps),
    updateWindow: (windowId, updateProps) => browser.windows.update(windowId, updateProps),
    notifySourceTabUpdated,
    getSingleTabMode,
    activateWorkspaceTab,
  });

const handleWorkspaceGetTabs = () =>
  listWorkspaceTabs({
    queryTabs: (query) => browser.tabs.query(query),
    getStoredContextIds,
    getContext,
  });

const handleRefreshTabData = (tabId) => {
  trackLiveTabId(tabId);
  return refreshTabData(tabId, {
    getTab: (id) => browser.tabs.get(id),
    inspectTab,
    saveContext: saveContextAndTrack,
    getContext,
  });
};

const handleLiveActionsGet = async (tabId) => {
  trackLiveTabId(tabId);
  return {
    ok: true,
    events: liveActionsTracker.getEvents(tabId),
  };
};

const handleLiveActionsClear = async (tabId) => {
  liveActionsTracker.clearEvents(tabId);
  return { ok: true };
};

const handleCheckTabUpdates = (tabId, currentFingerprint) =>
  checkTabUpdates(tabId, currentFingerprint, {
    getTab: (id) => browser.tabs.get(id),
    inspectTab,
  });

const queueTabInspection = (tabId, { notify = false } = {}) => {
  updateQueue = updateQueue
    .catch(() => {})
    .then(async () => {
      const { model } = await inspectTab(tabId);
      if (notify) {
        notifySourceTabUpdated(tabId, model);
      }
    });
  return updateQueue;
};

const onTabUpdated = (tabId, changeInfo, tab) => {
  if (!shouldInspectTabUpdate(changeInfo, tab)) return;
  queueTabInspection(tabId, { notify: true });
};

const onTabActivated = (activeInfo) => {
  queueTabInspection(activeInfo?.tabId);
};

const onTabRemoved = (removedTabId) => {
  trackedLiveTabIds.delete(removedTabId);
  liveActionsTracker.removeTab(removedTabId);
  handleTabRemoved(removedTabId, {
    queryTabs: (query) => browser.tabs.query(query),
    getExtensionBaseUrl: () => browser.runtime.getURL('index.html'),
    getStoredContextIds,
    removeContexts,
  });
};

const handleE2eMessage = (message, sender) => {
  if (typeof __E2E__ === 'undefined' || !__E2E__) return undefined;

  if (message?.type === 'e2e:get-state') {
    return (async () => {
      let state;
      updateQueue = updateQueue
        .catch(() => {})
        .then(async () => {
          if (sender?.tab?.id) {
            await browser.tabs.update(sender.tab.id, { active: true });
          }
          const { model, icon } = await inspectTab(sender?.tab?.id);
          state = {
            icon,
            hasData: !!model?.data?.next?.data,
            router: model?.data?.next?.router || null,
          };
        });
      await updateQueue;
      return state;
    })();
  }

  if (message?.type === 'e2e:trigger-action') {
    return (async () => {
      let result;
      updateQueue = updateQueue
        .catch(() => {})
        .then(async () => {
          if (sender?.tab?.id) {
            await browser.tabs.update(sender.tab.id, { active: true });
          }
          result = await handleOnIconClick(sender?.tab);
        });
      await updateQueue;
      return result;
    })();
  }

  return undefined;
};

const detectBackgroundBrowser = () => {
  try {
    const extensionUrl = browser?.runtime?.getURL?.('');
    if (typeof extensionUrl === 'string' && extensionUrl.startsWith('moz-extension://')) {
      return 'firefox';
    }
  } catch {
    // Ignore runtime errors
  }
  return 'chrome';
};

let mcpClient = null;

const broadcastMcpStatus = (mcpStatus) => {
  if (mcpStatus?.enabled === false && Boolean(mcpStatus?.error)) {
    Promise.resolve(getMcpConfig())
      .then((current) => {
        if (current?.enabled && mcpClient?.getStatus()?.enabled === false) {
          return setMcpConfig({ ...current, enabled: false });
        }
        return undefined;
      })
      .catch(() => {});
  }

  try {
    Promise.resolve(
      browser.runtime.sendMessage({
        type: MESSAGE_TYPE.MCP_STATUS_CHANGED,
        status: mcpStatus,
      })
    ).catch(() => {});
  } catch {
    // Best-effort notification when no Explorer tab is listening.
  }
};

mcpClient = FEATURE_FLAGS.MCP_BRIDGE
  ? createMcpBridgeClient({
      getManifest: () => browser.runtime.getManifest?.() || {},
      detectBrowser: detectBackgroundBrowser,
      queryTabs: (query) => browser.tabs.query(query),
      getExtensionBaseUrl: () => browser.runtime.getURL('index.html'),
      inspectTab,
      getAuthorizedOrigin: getContextOrigin,
      onStatusChange: broadcastMcpStatus,
    })
  : null;

const handleDisabledMcpBridge = async () => ({
  ok: false,
  error: 'MCP bridge is disabled',
});

const handleGetMcpBridgeStatus = () =>
  FEATURE_FLAGS.MCP_BRIDGE && mcpClient
    ? handleMcpGetStatus({ mcpClient })
    : handleDisabledMcpBridge();

const handleConnectMcpBridge = (rawConfig) =>
  FEATURE_FLAGS.MCP_BRIDGE && mcpClient
    ? handleMcpConnect(rawConfig, { mcpClient, setMcpConfig })
    : handleDisabledMcpBridge();

const handleDisconnectMcpBridge = () =>
  FEATURE_FLAGS.MCP_BRIDGE && mcpClient
    ? handleMcpDisconnect({ mcpClient, getMcpConfig, setMcpConfig })
    : handleDisabledMcpBridge();

const init = () => {
  try {
    hydrateTrackedLiveTabs();
    browser.tabs.onUpdated.addListener(onTabUpdated);
    browser.tabs.onActivated.addListener(onTabActivated);
    browser.tabs.onRemoved.addListener(onTabRemoved);
    browser.action.onClicked.addListener(handleOnIconClick);
    browser.runtime.onMessage.addListener(
      createRuntimeMessageListener({
        onRefreshTab: handleRefreshTabData,
        onCheckTabUpdates: handleCheckTabUpdates,
        onMcpGetStatus: handleGetMcpBridgeStatus,
        onMcpConnect: handleConnectMcpBridge,
        onMcpDisconnect: handleDisconnectMcpBridge,
        onWorkspaceGetTabs: handleWorkspaceGetTabs,
        onLiveActionsGet: handleLiveActionsGet,
        onLiveActionsClear: handleLiveActionsClear,
        onE2eMessage: handleE2eMessage,
        runtimeId: browser.runtime?.id || null,
        extensionOrigin: browser.runtime?.getURL?.('') || null,
        requireExtensionSender: true,
      })
    );

    if (browser?.webRequest?.onBeforeRequest) {
      const requestFilter = { urls: ['http://*/*', 'https://*/*'] };
      browser.webRequest.onBeforeRequest.addListener(
        liveActionsTracker.onBeforeRequest,
        requestFilter,
        ['requestBody']
      );
      browser.webRequest.onBeforeSendHeaders.addListener(
        liveActionsTracker.onBeforeSendHeaders,
        requestFilter,
        ['requestHeaders']
      );
      browser.webRequest.onCompleted.addListener(liveActionsTracker.onCompleted, requestFilter, [
        'responseHeaders',
      ]);
      browser.webRequest.onErrorOccurred.addListener(
        liveActionsTracker.onErrorOccurred,
        requestFilter
      );
    }

    if (FEATURE_FLAGS.MCP_BRIDGE && mcpClient) {
      // Strictly opt-in: only connect on startup when the user explicitly enabled the bridge.
      Promise.resolve(getMcpConfig())
        .then((mcpConfig) => {
          if (mcpConfig?.enabled) {
            try {
              mcpClient.connect({
                port: mcpConfig.port,
              });
            } catch {
              // Invalid persisted config stays disconnected until updated by the user.
            }
          }
        })
        .catch(() => {});
    }
    // eslint-disable-next-line no-unused-vars,no-empty
  } catch (e) {}
};

init();
