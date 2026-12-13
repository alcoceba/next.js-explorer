import browser from 'webextension-polyfill';
import { DEFAULT_SIZE, MESSAGE_TYPE, ROUTER } from '../helpers/constants';
import { computeDataFingerprint } from '../helpers/fingerprint';
import { getObjSize } from './utils/getObjSize';
import { getCurrentTab, shouldInspectTabUpdate } from './utils/tabs';
import { injectToast } from './utils/showToast';
import {
  checkTabUpdates,
  createRuntimeMessageListener,
  handleIconClick,
  handleTabRemoved,
  refreshTabData,
} from './utils/handlers';
import decode from './utils/decode';
import { normalizeInsights } from './utils/pageInsights';
import { getStoredContextIds, removeContexts, setContext } from '../app/utils/context';

let updateQueue = Promise.resolve();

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

        for (const script of scriptTags) {
          const content = script.textContent || '';
          const args = parsePushCalls(content);

          for (const arg of args) {
            try {
              const parsed = JSON.parse(arg);
              flightData.push(parsed);
            } catch {
              try {
                const parsed = new Function('return ' + arg)();
                if (Array.isArray(parsed)) {
                  flightData.push(parsed);
                }
              } catch {
                // Skip malformed entries
              }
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

      return {
        appRawData: appRawData,
        pagesRawData,
        isAppRouter: isAppRouter,
        reactVersion: getReactVersion(),
        nextVersion: window?.next?.version,
        pageUrl: window?.location?.href || '',
        pageTitle: document?.title || '',
        insights: {
          env,
          buildId,
          features: { images, fonts, scripts },
          serverTiming,
        },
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

const handleOnIconClick = (clickedTab) =>
  handleIconClick(clickedTab, {
    inspectTab,
    saveContext: setContext,
    createTab: (options) => browser.tabs.create(options),
    showToast: injectToast,
  });

const handleRefreshTabData = (tabId) =>
  refreshTabData(tabId, {
    getTab: (id) => browser.tabs.get(id),
    inspectTab,
    saveContext: setContext,
  });

const handleCheckTabUpdates = (tabId, currentFingerprint) =>
  checkTabUpdates(tabId, currentFingerprint, {
    getTab: (id) => browser.tabs.get(id),
    inspectTab,
  });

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

const init = () => {
  try {
    browser.tabs.onUpdated.addListener(onTabUpdated);
    browser.tabs.onActivated.addListener(onTabActivated);
    browser.tabs.onRemoved.addListener(onTabRemoved);
    browser.action.onClicked.addListener(handleOnIconClick);
    browser.runtime.onMessage.addListener(
      createRuntimeMessageListener({
        onRefreshTab: handleRefreshTabData,
        onCheckTabUpdates: handleCheckTabUpdates,
        onE2eMessage: handleE2eMessage,
      })
    );
    // eslint-disable-next-line no-unused-vars,no-empty
  } catch (e) {}
};

init();
