import browser from 'webextension-polyfill';
import { DEFAULT_SIZE, ROUTER } from '../helpers/constants';
import { getObjSize } from './utils/getObjSize';
import { getCurrentTab, shouldInspectTabUpdate } from './utils/tabs';
import { injectToast } from './utils/showToast';
import {
  createRuntimeMessageListener,
  handleIconClick,
  handleTabRemoved,
  refreshTabData,
} from './utils/handlers';
import decode from './utils/decode';
import { getStoredContextIds, removeContexts, setContext } from '../app/utils/context';

let updateQueue = Promise.resolve();

const getIcon = (size, isAppRouter) => {
  if (isAppRouter) return 'app';
  return size > DEFAULT_SIZE ? 'ko' : 'ok';
};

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

      return {
        appRawData: appRawData,
        pagesRawData: document.getElementById('__NEXT_DATA__')?.textContent,
        isAppRouter: isAppRouter,
        reactVersion: getReactVersion(),
        nextVersion: window?.next?.version,
        pageUrl: window?.location?.href || '',
        pageTitle: document?.title || '',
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

  return {
    data: {
      next: {
        router: data?.isAppRouter ? ROUTER.App : ROUTER.Pages,
        isAppRouter: !!data?.isAppRouter,
        data: decode({
          appRawData: data?.appRawData,
          pagesRawData: data?.pagesRawData,
        }),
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
    const icon = getIcon(size, model.data.next.isAppRouter);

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

const queueTabInspection = (tabId) => {
  updateQueue = updateQueue
    .catch(() => {})
    .then(async () => {
      await inspectTab(tabId);
    });
  return updateQueue;
};

const onTabUpdated = (tabId, changeInfo, tab) => {
  if (!shouldInspectTabUpdate(changeInfo, tab)) return;
  queueTabInspection(tabId);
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
        onE2eMessage: handleE2eMessage,
      })
    );
    // eslint-disable-next-line no-unused-vars,no-empty
  } catch (e) {}
};

init();
