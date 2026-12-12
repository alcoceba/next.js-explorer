import browser from 'webextension-polyfill';
import { DEFAULT_SIZE, ROUTER } from '../helpers/constants';
import { getObjSize } from './utils/getObjSize';
import { getCurrentTab, shouldInspectTabUpdate } from './utils/tabs';
import decode from './utils/decode';
import { setContext } from '../app/utils/context';

let nextModel = null;
let lastIcon = null;
let updateQueue = Promise.resolve();

const getIcon = (size, isAppRouter) => {
  if (isAppRouter) return 'app';
  return size > DEFAULT_SIZE ? 'ko' : 'ok';
};

const getRawData = async () => {
  const currentTab = await getCurrentTab();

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
      };
      // eslint-disable-next-line no-unused-vars
    } catch (e) {
      return null;
    }
  };

  try {
    const [results] = await browser.scripting.executeScript({
      target: { tabId: currentTab?.id || 0 },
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
  const model = data && {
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
    },
  };

  nextModel = model;
};

const sendMessageToContent = async (action, data) => {
  const tab = await getCurrentTab();

  if (tab.id) {
    try {
      await browser.tabs.sendMessage(tab.id, {
        to: 'content',
        action,
        data,
      });
      // eslint-disable-next-line no-unused-vars,no-empty
    } catch (e) {}
  }
};

const updateExtensionIcon = async () => {
  if (nextModel?.data?.next?.data) {
    const tab = await getCurrentTab();
    const size = getObjSize(nextModel?.data?.next?.data) || 0;
    const icon = getIcon(size, nextModel?.data?.next?.isAppRouter);
    lastIcon = icon;

    try {
      await browser.action.setIcon({
        path: {
          16: `./public/images/icon-${icon}-16.png`,
          32: `./public/images/icon-${icon}-32.png`,
          48: `./public/images/icon-${icon}-48.png`,
          128: `./public/images/icon-${icon}-128.png`,
        },
        tabId: tab.id,
      });
      // eslint-disable-next-line no-unused-vars,no-empty
    } catch (e) {}
  } else {
    lastIcon = null;
  }
};

const handleOnIconClick = async () => {
  if (nextModel?.data?.next?.data) {
    try {
      const tab = await getCurrentTab();
      await setContext({ [tab?.id]: nextModel?.data });
      return await browser.tabs.create({ url: `index.html?id=${tab?.id}` });
    } catch (e) {
      await sendMessageToContent('show-message', 'no-next');
      return { error: e?.message || String(e) };
    }
  } else {
    await sendMessageToContent('show-message', 'no-next');
    return null;
  }
};

const inspectActiveTab = () => {
  updateQueue = updateQueue
    .catch(() => {})
    .then(async () => {
      const raw = await getRawData();
      parseData(raw);
      await updateExtensionIcon();
    });
  return updateQueue;
};

const onTabUpdated = (_tabId, changeInfo, tab) => {
  if (!shouldInspectTabUpdate(changeInfo, tab)) return;
  inspectActiveTab();
};

const init = () => {
  try {
    browser.tabs.onUpdated.addListener(onTabUpdated);
    browser.tabs.onActivated.addListener(inspectActiveTab);
    browser.action.onClicked.addListener(handleOnIconClick);

    if (typeof __E2E__ !== 'undefined' && __E2E__) {
      browser.runtime.onMessage.addListener(async (message, sender) => {
        if (message?.type === 'e2e:get-state') {
          let state;
          updateQueue = updateQueue
            .catch(() => {})
            .then(async () => {
              if (sender?.tab?.id) {
                await browser.tabs.update(sender.tab.id, { active: true });
              }
              const raw = await getRawData();
              parseData(raw);
              await updateExtensionIcon();
              state = {
                icon: lastIcon,
                hasData: !!nextModel?.data?.next?.data,
                router: nextModel?.data?.next?.router || null,
              };
            });
          await updateQueue;
          return state;
        }
        if (message?.type === 'e2e:trigger-action') {
          let result;
          updateQueue = updateQueue
            .catch(() => {})
            .then(async () => {
              if (sender?.tab?.id) {
                await browser.tabs.update(sender.tab.id, { active: true });
              }
              const raw = await getRawData();
              parseData(raw);
              await updateExtensionIcon();
              const created = await handleOnIconClick();
              result = {
                ok: true,
                icon: lastIcon,
                hasData: !!nextModel?.data?.next?.data,
                router: nextModel?.data?.next?.router || null,
                createdTabId: created?.id ?? null,
                actionError: created?.error ?? null,
              };
            });
          await updateQueue;
          return result;
        }
      });
    }
    // eslint-disable-next-line no-unused-vars,no-empty
  } catch (e) {}
};

init();
