import React from 'react';
import browser from 'webextension-polyfill';
import {
  FEEDBACK_TRIGGER_OPEN_COUNT,
  MESSAGE_TYPE,
  ROUTER,
  THEME_OPTIONS,
} from '../../helpers/constants';
import { computeDataFingerprint } from '../../helpers/fingerprint';
import {
  DEFAULT_FLIGHT_VIEW_MODE,
  DEFAULT_SINGLE_TAB_MODE,
  getFlightViewMode,
  getOnboardingCompleted,
  getSingleTabBannerDismissed,
  getSingleTabMode,
  incrementOpenCount,
  sanitizeFlightViewMode,
  setFlightViewMode as persistFlightViewMode,
  setOnboardingCompleted,
  setShowSizes as persistShowSizes,
  setSingleTabBannerDismissed,
  setSingleTabMode,
  setTheme as persistTheme,
} from '../utils/config';
import {
  checkTabContextUpdates,
  getActiveTabContext,
  getContext,
  refreshTabContext,
} from '../utils/context';
import { copyToClipboard, serializeValueForCopy } from '../utils/copy';
import { resolveFlightData } from '../utils/flightView';
import { exportJson, getObjKeysCount, getObjSize } from '../utils/object';
import { getAllPaths, getInitialExpandedPaths } from './core/flat-tree';
import ContextProvider, { Context } from '../context/context';
import {
  SetAppData,
  ToggleExpandedPath,
  SetExpandedPaths,
  SetIsInit,
  SetShowSizes,
  SetTheme,
} from '../context/actions';
import CommandPalette from './CommandPalette';
import Footer from './Footer';
import GuideDrawer from './GuideDrawer';
import Header from './Header';
import Loading from './core/loading/Loading';
import Message from './core/message/Message';
import OnboardingTour from './OnboardingTour';
import Portal from './core/portal/Portal';
import Theme from './Theme';
import Viewer from './Viewer';
import WorkspaceTabStrip from './WorkspaceTabStrip';

import * as styles from './App.module.css';

const formatDocumentTitle = (pageTitle, pageUrl) => {
  const trimmedTitle = typeof pageTitle === 'string' ? pageTitle.trim() : '';
  if (trimmedTitle) {
    return `Next.js Explorer — ${trimmedTitle}`;
  }

  const trimmedUrl = typeof pageUrl === 'string' ? pageUrl.trim() : '';
  if (trimmedUrl) {
    try {
      const parsed = new URL(trimmedUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        const label =
          parsed.pathname && parsed.pathname !== '/'
            ? parsed.pathname
            : parsed.host || parsed.pathname;
        if (label) {
          return `Next.js Explorer — ${label}`;
        }
      }
    } catch {
      // Fall back to default title for non-URL strings
    }
  }

  return 'Next.js Explorer';
};

const ToastHost = React.forwardRef(function ToastHost(_props, ref) {
  const [toastMessage, setToastMessage] = React.useState(null);
  const timeout = React.useRef(null);

  React.useImperativeHandle(
    ref,
    () => ({
      show(text) {
        setToastMessage({ id: Math.random(), text });
        clearTimeout(timeout.current);
        timeout.current = setTimeout(() => setToastMessage(null), 2000);
      },
    }),
    []
  );

  React.useEffect(() => () => clearTimeout(timeout.current), []);

  if (!toastMessage?.id) return null;

  return (
    <Portal key={toastMessage.id}>
      <Message>{toastMessage.text}</Message>
    </Portal>
  );
});

const hasAppRouterChunks = (router, data) =>
  router === ROUTER.App && Array.isArray(data) && data.length > 0;

const UPDATE_CHECK_THROTTLE_MS = 1500;

const MAX_SNAPSHOT_HISTORY = 10;

const getSourceTabId = () => new URLSearchParams(window.location.search).get('id');
const getIsSidePanelMode = () =>
  window.location.pathname.endsWith('/sidepanel.html') ||
  new URLSearchParams(window.location.search).get('mode') === 'sidepanel';

const buildTabSummary = (tabId, rawAppData, { hasNewData = false } = {}) => {
  const nextData = rawAppData?.next?.data;
  const pagesMeta =
    nextData && typeof nextData === 'object' && !Array.isArray(nextData) ? nextData : null;
  const jsonData = pagesMeta?.props || nextData;
  const size = pagesMeta ? getObjSize(pagesMeta?.props) : getObjSize(jsonData);

  return {
    tabId: String(tabId),
    url: rawAppData?.page?.url || '',
    title: rawAppData?.page?.title || '',
    router: rawAppData?.next?.router || ROUTER.Pages,
    size: typeof size === 'number' ? size : 0,
    hasNewData: Boolean(hasNewData),
  };
};

const replaceLocationTabId = (tabId) => {
  try {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    const url = new URL(window.location.href);
    url.searchParams.set('id', String(tabId));
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Ignore history restrictions in non-browser/test environments
  }
};

function AppContent() {
  const [{ appData, expandedPaths, showSizes }, dispatch] = React.useContext(Context);
  const isSidePanel = React.useMemo(() => getIsSidePanelMode(), []);
  const [sidePanelNonNextJs, setSidePanelNonNextJs] = React.useState(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = React.useState(false);
  const [activeTabId, setActiveTabId] = React.useState(() => getSourceTabId());
  const [singleTabMode, setSingleTabModeState] = React.useState(DEFAULT_SINGLE_TAB_MODE);
  const [singleTabBannerDismissed, setSingleTabBannerDismissedState] = React.useState(true);
  const [workspaceTabs, setWorkspaceTabs] = React.useState([]);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [hasNewData, setHasNewData] = React.useState(false);
  const [lineCount, setLineCount] = React.useState(0);
  const [flightViewMode, setFlightViewMode] = React.useState(DEFAULT_FLIGHT_VIEW_MODE);
  const [feedbackState, setFeedbackState] = React.useState({
    openCount: 0,
    submitted: false,
    dismissed: false,
    rating: null,
  });
  const [autoOpenFeedback, setAutoOpenFeedback] = React.useState(false);
  const [baselineSnapshot, setBaselineSnapshot] = React.useState(null);
  const [snapshotHistory, setSnapshotHistory] = React.useState([]);
  const [currentSnapshotMeta, setCurrentSnapshotMeta] = React.useState(null);
  const [guideOpen, setGuideOpen] = React.useState(false);
  const [guideSection, setGuideSection] = React.useState(null);
  const [guideSectionNonce, setGuideSectionNonce] = React.useState(0);
  const [tourOpen, setTourOpen] = React.useState(false);
  const [onboardingLoaded, setOnboardingLoaded] = React.useState(false);
  const [onboardingCompleted, setOnboardingCompletedState] = React.useState(true);
  const activeTabIdRef = React.useRef(getSourceTabId());
  const tabStoreRef = React.useRef(new Map());
  const baselineSnapshotRef = React.useRef(null);
  const currentSnapshotMetaRef = React.useRef(null);
  const hasNewDataRef = React.useRef(false);
  const flightViewModeRef = React.useRef(DEFAULT_FLIGHT_VIEW_MODE);
  const hasUserChangedFlightViewRef = React.useRef(false);
  const resolvedCacheRef = React.useRef({ source: null, resolved: null });
  const currentSnapshotRef = React.useRef(null);
  const isPinnedBaselineRef = React.useRef(false);
  const isRefreshingRef = React.useRef(false);
  const currentFingerprintRef = React.useRef(null);
  const lastUpdateCheckAtRef = React.useRef(0);
  const isCheckingUpdatesRef = React.useRef(false);
  const hasTrackedOpenRef = React.useRef(false);
  const hasReceivedLiveTabUpdateRef = React.useRef(false);
  const toastRef = React.useRef(null);

  React.useEffect(() => {
    baselineSnapshotRef.current = baselineSnapshot;
  }, [baselineSnapshot]);

  React.useEffect(() => {
    currentSnapshotMetaRef.current = currentSnapshotMeta;
  }, [currentSnapshotMeta]);

  React.useEffect(() => {
    hasNewDataRef.current = hasNewData;
  }, [hasNewData]);

  const getCachedResolved = React.useCallback((chunks) => {
    if (resolvedCacheRef.current.source === chunks) {
      return resolvedCacheRef.current.resolved;
    }
    const resolved = resolveFlightData(chunks);
    resolvedCacheRef.current = { source: chunks, resolved };
    return resolved;
  }, []);

  const rawJson = appData.nextjsPageData;
  const isAppRouterWithChunks = hasAppRouterChunks(appData.nextjsRouter, rawJson);
  const resolvedJson = React.useMemo(
    () =>
      isAppRouterWithChunks && flightViewMode === 'resolved' ? getCachedResolved(rawJson) : null,
    [isAppRouterWithChunks, flightViewMode, rawJson, getCachedResolved]
  );
  const json = isAppRouterWithChunks && flightViewMode === 'resolved' ? resolvedJson : rawJson;

  const applyRawAppData = React.useCallback(
    (rawAppData) => {
      const fingerprint = computeDataFingerprint(rawAppData);
      if (fingerprint) {
        currentFingerprintRef.current = fingerprint;
      }

      const nextData = rawAppData?.next?.data;
      const pagesMeta =
        nextData && typeof nextData === 'object' && !Array.isArray(nextData) ? nextData : null;
      const rawInsights = rawAppData?.next?.insights || null;
      const jsonData = pagesMeta?.props || nextData;
      const pageDataSize = getObjSize(pagesMeta?.props);
      const snapshotSize = pagesMeta ? pageDataSize : getObjSize(jsonData);
      const snapshotTimestamp = Date.now();
      const snapshotUrl = rawAppData?.page?.url || null;
      const isAppChunks = hasAppRouterChunks(rawAppData?.next?.router, jsonData);
      const activeData =
        isAppChunks && flightViewModeRef.current === 'resolved'
          ? getCachedResolved(jsonData)
          : jsonData;

      if (jsonData !== undefined && jsonData !== null) {
        const snapshotEntry = {
          id: `snap-${snapshotTimestamp}-${Math.random().toString(36).slice(2, 7)}`,
          router: rawAppData?.next?.router || ROUTER.Pages,
          data: jsonData,
          size: snapshotSize || 0,
          timestamp: snapshotTimestamp,
          url: snapshotUrl,
          label: snapshotUrl || 'Snapshot',
        };
        currentSnapshotRef.current = snapshotEntry;
        setCurrentSnapshotMeta({
          timestamp: snapshotTimestamp,
          url: snapshotUrl,
        });
        setSnapshotHistory((prev) => [snapshotEntry, ...prev].slice(0, MAX_SNAPSHOT_HISTORY));
      }

      dispatch(
        SetAppData({
          nextjsVersion: rawAppData?.next?.v,
          nextjsRouter: rawAppData?.next?.router,
          nextjsPageData: jsonData,
          nextjsPagePath: pagesMeta?.page,
          nextjsPageQuery: pagesMeta?.query,
          nextjsPageAssetPrefix: pagesMeta?.assetPrefix,
          buildId: pagesMeta?.buildId || rawInsights?.buildId || null,
          gssp: Boolean(pagesMeta?.gssp),
          gsp: Boolean(pagesMeta?.gsp),
          isFallback: Boolean(pagesMeta?.isFallback),
          locale: pagesMeta?.locale || null,
          defaultLocale: pagesMeta?.defaultLocale || null,
          locales: Array.isArray(pagesMeta?.locales) ? pagesMeta.locales : null,
          customServer: Boolean(pagesMeta?.customServer),
          insights: rawInsights,
          reactVersion: rawAppData?.react?.v,
          pageDataKeys: getObjKeysCount(pagesMeta?.props),
          pageDataSize,
          pageUrl: snapshotUrl,
          pageTitle: rawAppData?.page?.title || null,
          resources: rawAppData?.resources || null,
        })
      );

      if (activeData) {
        dispatch(SetExpandedPaths(getInitialExpandedPaths(activeData)));
      }
    },
    [dispatch, getCachedResolved]
  );

  const handleFlightViewModeChange = React.useCallback(
    (mode) => {
      const sanitized = sanitizeFlightViewMode(mode);
      hasUserChangedFlightViewRef.current = true;
      if (sanitized === flightViewModeRef.current) return;
      flightViewModeRef.current = sanitized;
      setFlightViewMode(sanitized);
      Promise.resolve(persistFlightViewMode(sanitized)).catch(() => {});
      if (isAppRouterWithChunks && sanitized !== 'map') {
        const nextData = sanitized === 'resolved' ? getCachedResolved(rawJson) : rawJson;
        dispatch(SetExpandedPaths(getInitialExpandedPaths(nextData)));
      }
    },
    [isAppRouterWithChunks, rawJson, dispatch, getCachedResolved]
  );

  const handleOnCopy = React.useCallback(async ({ value }) => {
    const serialized = serializeValueForCopy(value);
    toastRef.current?.show('Value copied to clipboard!');
    await copyToClipboard(serialized);
  }, []);

  const handleOnCopyPath = React.useCallback(async ({ path }) => {
    toastRef.current?.show('Path copied to clipboard!');
    await copyToClipboard(path);
  }, []);

  const handleOnCopyJson = React.useCallback(async () => {
    toastRef.current?.show('JSON copied to clipboard!');
    await copyToClipboard(JSON.stringify(json));
  }, [json]);

  const handleExport = React.useCallback((space) => exportJson(json, space), [json]);

  const upsertWorkspaceTab = React.useCallback((tabId, rawAppData, { hasNewData: stale } = {}) => {
    if (!tabId) return;
    const key = String(tabId);
    const existing = tabStoreRef.current.get(key) || {};
    const fingerprint = computeDataFingerprint(rawAppData) || existing.fingerprint || null;
    const nextHasNewData = stale !== undefined ? Boolean(stale) : Boolean(existing.hasNewData);

    tabStoreRef.current.set(key, {
      ...existing,
      rawData: rawAppData || existing.rawData || null,
      fingerprint,
      hasNewData: nextHasNewData,
    });

    const summary = buildTabSummary(key, rawAppData || existing.rawData, {
      hasNewData: nextHasNewData,
    });

    setWorkspaceTabs((prev) => {
      const idx = prev.findIndex((item) => String(item.tabId) === key);
      if (idx === -1) {
        return [...prev, summary];
      }
      const next = [...prev];
      next[idx] = { ...next[idx], ...summary };
      return next;
    });
  }, []);

  const syncWorkspaceTabsFromBackground = React.useCallback(async () => {
    const sendMessage = browser?.runtime?.sendMessage;
    if (typeof sendMessage !== 'function') return;
    try {
      const response = await sendMessage({ type: MESSAGE_TYPE.WORKSPACE_GET_TABS });
      if (!response?.ok || !Array.isArray(response.tabs)) return;
      for (const tab of response.tabs) {
        if (tab?.tabId && tab?.data) {
          upsertWorkspaceTab(tab.tabId, tab.data);
        }
      }
    } catch {
      // Ignore transient runtime messaging failures
    }
  }, [upsertWorkspaceTab]);

  const persistCurrentTabState = React.useCallback(() => {
    const currentId = activeTabIdRef.current;
    if (!currentId) return;
    const key = String(currentId);
    const existing = tabStoreRef.current.get(key) || {};
    tabStoreRef.current.set(key, {
      ...existing,
      baselineSnapshot: baselineSnapshotRef.current,
      currentSnapshotMeta: currentSnapshotMetaRef.current,
      currentSnapshot: currentSnapshotRef.current,
      isPinnedBaseline: isPinnedBaselineRef.current,
      hasNewData: hasNewDataRef.current,
      fingerprint: currentFingerprintRef.current || existing.fingerprint || null,
    });
  }, []);

  const activateWorkspaceTabInApp = React.useCallback(
    (targetTabId, freshRawData = null) => {
      if (!targetTabId) return;
      const nextKey = String(targetTabId);
      const prevKey = activeTabIdRef.current ? String(activeTabIdRef.current) : null;

      if (prevKey && prevKey !== nextKey) {
        persistCurrentTabState();
      }

      const stored = tabStoreRef.current.get(nextKey) || {};
      const nextRawData = freshRawData || stored.rawData || null;

      let nextBaseline = stored.baselineSnapshot || null;
      let nextIsPinned = Boolean(stored.isPinnedBaseline);
      if (freshRawData && stored.currentSnapshot && !nextIsPinned) {
        nextBaseline = {
          ...stored.currentSnapshot,
          label: 'Previous refresh',
          isPinned: false,
        };
      }

      activeTabIdRef.current = nextKey;
      setActiveTabId(nextKey);
      replaceLocationTabId(nextKey);

      isPinnedBaselineRef.current = nextIsPinned;
      setBaselineSnapshot(nextBaseline);

      const nextStale = freshRawData ? false : Boolean(stored.hasNewData);
      setHasNewData(nextStale);
      hasNewDataRef.current = nextStale;

      if (nextRawData) {
        applyRawAppData(nextRawData);
        upsertWorkspaceTab(nextKey, nextRawData, { hasNewData: nextStale });
        const updatedStore = tabStoreRef.current.get(nextKey) || {};
        tabStoreRef.current.set(nextKey, {
          ...updatedStore,
          baselineSnapshot: nextBaseline,
          currentSnapshot: currentSnapshotRef.current,
          currentSnapshotMeta: currentSnapshotMetaRef.current,
          isPinnedBaseline: nextIsPinned,
          hasNewData: nextStale,
        });
      }
    },
    [applyRawAppData, persistCurrentTabState, upsertWorkspaceTab]
  );

  const handleSelectWorkspaceTab = React.useCallback(
    async (targetTabId) => {
      const nextKey = String(targetTabId);
      if (nextKey === String(activeTabIdRef.current)) return;

      const stored = tabStoreRef.current.get(nextKey);
      if (stored?.rawData) {
        activateWorkspaceTabInApp(nextKey);
        return;
      }

      const rawData = await getContext(nextKey);
      if (rawData) {
        activateWorkspaceTabInApp(nextKey, rawData);
      }
    },
    [activateWorkspaceTabInApp]
  );

  const handleCloseWorkspaceTab = React.useCallback(
    (targetTabId) => {
      const key = String(targetTabId);
      tabStoreRef.current.delete(key);

      setWorkspaceTabs((prev) => {
        const idx = prev.findIndex((item) => String(item.tabId) === key);
        if (idx === -1 || prev.length <= 1) return prev;
        const remaining = prev.filter((item) => String(item.tabId) !== key);

        if (String(activeTabIdRef.current) === key && remaining.length > 0) {
          const fallbackTab = remaining[Math.min(idx, remaining.length - 1)];
          setTimeout(() => {
            handleSelectWorkspaceTab(fallbackTab.tabId);
          }, 0);
        }

        return remaining;
      });
    },
    [handleSelectWorkspaceTab]
  );

  const handleToggleSingleTabMode = React.useCallback(
    async (nextEnabled) => {
      const value = Boolean(nextEnabled);
      setSingleTabModeState(value);
      setSingleTabBannerDismissedState(true);
      await Promise.all([setSingleTabMode(value), setSingleTabBannerDismissed(true)]).catch(
        () => {}
      );
      if (value) {
        syncWorkspaceTabsFromBackground();
        toastRef.current?.show('Single-Tab Mode enabled!');
      } else {
        toastRef.current?.show('Single-Tab Mode disabled');
      }
    },
    [syncWorkspaceTabsFromBackground]
  );

  const handleDismissSingleTabBanner = React.useCallback(async () => {
    setSingleTabBannerDismissedState(true);
    await setSingleTabBannerDismissed(true).catch(() => {});
  }, []);

  const handleRefresh = React.useCallback(async () => {
    if (isRefreshingRef.current) return;
    isRefreshingRef.current = true;
    setIsRefreshing(true);

    try {
      const targetTabId = activeTabIdRef.current || getSourceTabId();
      const result = await refreshTabContext(targetTabId);
      if (result?.ok && result?.data) {
        if (currentSnapshotRef.current && !isPinnedBaselineRef.current) {
          setBaselineSnapshot({
            ...currentSnapshotRef.current,
            label: 'Previous refresh',
            isPinned: false,
          });
        }
        applyRawAppData(result.data);
        if (targetTabId) {
          upsertWorkspaceTab(targetTabId, result.data, { hasNewData: false });
        }
        setHasNewData(false);
        toastRef.current?.show('Page data refreshed!');
      } else {
        toastRef.current?.show(
          'Unable to refresh — source tab may be closed or no longer using Next.js'
        );
      }
    } finally {
      isRefreshingRef.current = false;
      setIsRefreshing(false);
    }
  }, [applyRawAppData, upsertWorkspaceTab]);

  const handlePinBaseline = React.useCallback(() => {
    if (!currentSnapshotRef.current) return;
    isPinnedBaselineRef.current = true;
    setBaselineSnapshot({
      ...currentSnapshotRef.current,
      label: 'Pinned baseline',
      isPinned: true,
    });
    toastRef.current?.show('Baseline snapshot pinned!');
  }, []);

  const handleClearBaseline = React.useCallback(() => {
    isPinnedBaselineRef.current = false;
    setBaselineSnapshot(null);
  }, []);

  const handleSelectBaselineSnapshot = React.useCallback((snapshot) => {
    if (!snapshot) return;
    isPinnedBaselineRef.current = true;
    setBaselineSnapshot({
      ...snapshot,
      label: snapshot.label || 'History snapshot',
      isPinned: true,
    });
    toastRef.current?.show('Baseline snapshot selected!');
  }, []);

  const handleImportBaselineJson = React.useCallback((parsedData, filename) => {
    if (!parsedData || typeof parsedData !== 'object') return;
    const isFlightArray = Array.isArray(parsedData);
    const extracted =
      !isFlightArray && parsedData.props && typeof parsedData.props === 'object'
        ? parsedData.props
        : parsedData;
    const importedSize = getObjSize(extracted) || 0;
    isPinnedBaselineRef.current = true;
    setBaselineSnapshot({
      id: `imported-${Date.now()}`,
      router: isFlightArray ? ROUTER.App : ROUTER.Pages,
      data: extracted,
      size: importedSize,
      timestamp: Date.now(),
      url: filename || 'imported.json',
      label: `Imported (${filename || 'JSON'})`,
      isPinned: true,
    });
    toastRef.current?.show(`Imported ${filename || 'JSON'} as baseline!`);
  }, []);

  const handleTogglePath = React.useCallback(
    (path) => {
      dispatch(ToggleExpandedPath(path));
    },
    [dispatch]
  );

  const handleExpandAll = React.useCallback(() => {
    if (json) {
      dispatch(SetExpandedPaths(getAllPaths(json)));
    }
  }, [json, dispatch]);

  const handleCollapseAll = React.useCallback(() => {
    dispatch(SetExpandedPaths(new Set()));
  }, [dispatch]);

  const handleFeedbackVote = React.useCallback((rating) => {
    setFeedbackState((prev) => ({
      ...prev,
      submitted: true,
      dismissed: false,
      rating,
    }));
    setAutoOpenFeedback(false);
  }, []);

  const handleFeedbackDismiss = React.useCallback(() => {
    setFeedbackState((prev) => ({
      ...prev,
      dismissed: true,
    }));
    setAutoOpenFeedback(false);
  }, []);

  React.useEffect(() => {
    if (hasTrackedOpenRef.current) return undefined;
    hasTrackedOpenRef.current = true;
    let mounted = true;

    const trackOpen = async () => {
      try {
        const nextState = await incrementOpenCount();
        if (!mounted || !nextState) return;
        setFeedbackState(nextState);
        if (
          nextState.openCount >= FEEDBACK_TRIGGER_OPEN_COUNT &&
          !nextState.submitted &&
          !nextState.dismissed
        ) {
          setAutoOpenFeedback(true);
        }
      } catch {
        // Ignore storage errors so Explorer loads normally
      }
    };

    trackOpen();
    return () => {
      mounted = false;
    };
  }, []);

  React.useEffect(() => {
    let mounted = true;

    const load = async () => {
      const initialTabId = getSourceTabId();
      activeTabIdRef.current = initialTabId;
      setActiveTabId(initialTabId);

      const [
        initialPayload,
        savedSingleTabMode,
        savedBannerDismissed,
        savedFlightViewMode,
        savedOnboardingCompleted,
      ] = await Promise.all([
        isSidePanel && !initialTabId ? getActiveTabContext() : getContext(initialTabId),
        getSingleTabMode().catch(() => DEFAULT_SINGLE_TAB_MODE),
        getSingleTabBannerDismissed().catch(() => false),
        getFlightViewMode().catch(() => DEFAULT_FLIGHT_VIEW_MODE),
        getOnboardingCompleted().catch(() => true),
      ]);

      if (!mounted) return;
      if (!hasUserChangedFlightViewRef.current) {
        const nextViewMode = sanitizeFlightViewMode(savedFlightViewMode);
        flightViewModeRef.current = nextViewMode;
        setFlightViewMode(nextViewMode);
      }

      if (isSidePanel && !initialTabId) {
        if (!hasReceivedLiveTabUpdateRef.current) {
          if (initialPayload?.isNextJs && initialPayload.data) {
            const spTabId = initialPayload.tabId ? String(initialPayload.tabId) : null;
            activeTabIdRef.current = spTabId;
            setActiveTabId(spTabId);
            setSidePanelNonNextJs(null);
            applyRawAppData(initialPayload.data);
          } else {
            activeTabIdRef.current = null;
            setActiveTabId(null);
            currentFingerprintRef.current = null;
            setLineCount(0);
            setHasNewData(false);
            setSidePanelNonNextJs({ url: initialPayload?.url || '' });
          }
        }
      } else {
        setSidePanelNonNextJs(null);
        applyRawAppData(initialPayload);
        if (initialTabId && initialPayload) {
          upsertWorkspaceTab(initialTabId, initialPayload, { hasNewData: false });
        }
      }

      setSingleTabModeState(Boolean(savedSingleTabMode));
      setSingleTabBannerDismissedState(Boolean(savedBannerDismissed));
      setOnboardingCompletedState(Boolean(savedOnboardingCompleted));
      setOnboardingLoaded(true);
      dispatch(SetIsInit(true));

      if (savedSingleTabMode && !isSidePanel) {
        syncWorkspaceTabsFromBackground();
      }
    };

    load();
    return () => {
      mounted = false;
    };
  }, [applyRawAppData, dispatch, isSidePanel, syncWorkspaceTabsFromBackground, upsertWorkspaceTab]);

  React.useEffect(() => {
    const onMessage = browser?.runtime?.onMessage;
    if (!onMessage?.addListener) return undefined;

    const handleRuntimeMessage = (message) => {
      if (isSidePanel && message?.type === MESSAGE_TYPE.ACTIVE_TAB_UPDATED) {
        hasReceivedLiveTabUpdateRef.current = true;
        if (message.isNextJs && message.data) {
          const spTabId = message.tabId ? String(message.tabId) : null;
          activeTabIdRef.current = spTabId;
          setActiveTabId(spTabId);
          setSidePanelNonNextJs(null);
          setHasNewData(false);
          applyRawAppData(message.data);
        } else {
          activeTabIdRef.current = null;
          setActiveTabId(null);
          currentFingerprintRef.current = null;
          setHasNewData(false);
          setLineCount(0);
          dispatch(SetAppData({}));
          setSidePanelNonNextJs({ url: message.url || '' });
        }
        return;
      }

      if (isSidePanel) return;

      if (message?.type === MESSAGE_TYPE.WORKSPACE_ACTIVATE_TAB && message.tabId) {
        activateWorkspaceTabInApp(message.tabId, message.data || null);
        return;
      }

      if (message?.type !== MESSAGE_TYPE.SOURCE_TAB_UPDATED) return;
      const incomingId = message.tabId ? String(message.tabId) : null;
      if (!incomingId) return;

      const currentActiveId = activeTabIdRef.current || getSourceTabId();
      if (currentActiveId && incomingId === String(currentActiveId)) {
        if (isRefreshingRef.current) return;
        if (
          message.fingerprint &&
          currentFingerprintRef.current &&
          message.fingerprint !== currentFingerprintRef.current
        ) {
          setHasNewData(true);
          setWorkspaceTabs((prev) =>
            prev.map((item) =>
              String(item.tabId) === incomingId ? { ...item, hasNewData: true } : item
            )
          );
        }
        return;
      }

      const tracked = tabStoreRef.current.get(incomingId);
      if (tracked && message.fingerprint && tracked.fingerprint !== message.fingerprint) {
        tracked.hasNewData = true;
        setWorkspaceTabs((prev) =>
          prev.map((item) =>
            String(item.tabId) === incomingId ? { ...item, hasNewData: true } : item
          )
        );
      }
    };

    onMessage.addListener(handleRuntimeMessage);
    return () => {
      onMessage.removeListener?.(handleRuntimeMessage);
    };
  }, [activateWorkspaceTabInApp, applyRawAppData, dispatch, isSidePanel]);

  React.useEffect(() => {
    let mounted = true;

    const checkForUpdates = async () => {
      if (isRefreshingRef.current || isCheckingUpdatesRef.current) return;
      const sourceTabId = activeTabIdRef.current || getSourceTabId();
      const currentFingerprint = currentFingerprintRef.current;
      if (!sourceTabId || !currentFingerprint) return;

      const now = Date.now();
      if (now - lastUpdateCheckAtRef.current < UPDATE_CHECK_THROTTLE_MS) return;
      lastUpdateCheckAtRef.current = now;
      isCheckingUpdatesRef.current = true;

      try {
        const result = await checkTabContextUpdates(sourceTabId, currentFingerprint);
        if (
          !mounted ||
          isRefreshingRef.current ||
          currentFingerprintRef.current !== currentFingerprint
        ) {
          return;
        }
        if (result?.ok && result?.hasChanges) {
          setHasNewData(true);
        }
      } finally {
        isCheckingUpdatesRef.current = false;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates();
      }
    };

    const handleWindowFocus = () => {
      checkForUpdates();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleWindowFocus);
    return () => {
      mounted = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, []);

  React.useEffect(() => {
    document.title = formatDocumentTitle(appData.pageTitle, appData.pageUrl);
  }, [appData.pageTitle, appData.pageUrl]);

  const handleOpenGuide = React.useCallback((sectionId = null) => {
    setGuideSection(typeof sectionId === 'string' ? sectionId : null);
    setGuideSectionNonce((prev) => prev + 1);
    setGuideOpen(true);
  }, []);

  const handleToggleGuide = React.useCallback(() => {
    setGuideOpen((prev) => {
      if (!prev) {
        setGuideSection(null);
      }
      return !prev;
    });
  }, []);

  const handleCloseGuide = React.useCallback(() => {
    setGuideOpen(false);
  }, []);

  const handleCloseTour = React.useCallback(() => {
    setTourOpen(false);
    setOnboardingCompletedState(true);
    setOnboardingCompleted(true).catch(() => {});
  }, []);

  const handleStartTour = React.useCallback(() => {
    setGuideOpen(false);
    setTourOpen(true);
  }, []);

  const isAppUnpackError = appData?.nextjsRouter === ROUTER.App && !json;

  React.useEffect(() => {
    if (!onboardingLoaded || onboardingCompleted || isAppUnpackError || !json) {
      return undefined;
    }

    const timer = setTimeout(() => {
      setTourOpen(true);
    }, 250);

    return () => clearTimeout(timer);
  }, [onboardingLoaded, onboardingCompleted, isAppUnpackError, json]);

  React.useEffect(() => {
    const handleGlobalPaletteShortcut = (event) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        !event.altKey &&
        event.key?.toLowerCase() === 'p'
      ) {
        event.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleGlobalPaletteShortcut);
    return () => window.removeEventListener('keydown', handleGlobalPaletteShortcut);
  }, []);

  const handleToggleShowSizesFromPalette = React.useCallback(() => {
    const next = !showSizes;
    dispatch(SetShowSizes(next));
    Promise.resolve(persistShowSizes(next)).catch(() => {});
  }, [showSizes, dispatch]);

  const handleSelectThemeFromPalette = React.useCallback(
    (themeId) => {
      dispatch(SetTheme(themeId));
      Promise.resolve(persistTheme(themeId)).catch(() => {});
    },
    [dispatch]
  );

  const paletteCommands = React.useMemo(() => {
    const cmds = [];
    const hasInspectableData = Boolean(json && !(isSidePanel && sidePanelNonNextJs));

    if (hasInspectableData && isAppRouterWithChunks) {
      cmds.push(
        {
          id: 'view-map',
          group: 'Views',
          label: 'Switch to Chunk Map',
          keywords: 'rsc graph map boundaries client',
          onSelect: () => handleFlightViewModeChange('map'),
        },
        {
          id: 'view-resolved',
          group: 'Views',
          label: 'Switch to Resolved Flight View',
          keywords: 'resolved tree json',
          onSelect: () => handleFlightViewModeChange('resolved'),
        },
        {
          id: 'view-raw',
          group: 'Views',
          label: 'Switch to Raw Flight Chunks',
          keywords: 'raw flight json chunks',
          onSelect: () => handleFlightViewModeChange('raw'),
        }
      );
    }

    if (hasInspectableData) {
      cmds.push(
        {
          id: 'action-refresh',
          group: 'Actions',
          label: 'Refresh page snapshot',
          keywords: 'reload data network',
          onSelect: handleRefresh,
        },
        {
          id: 'action-copy-json',
          group: 'Actions',
          label: 'Copy full JSON to clipboard',
          keywords: 'clipboard payload',
          onSelect: handleOnCopyJson,
        },
        {
          id: 'action-export-raw',
          group: 'Actions',
          label: 'Export raw JSON (.json)',
          keywords: 'download minified',
          onSelect: () => handleExport(0),
        },
        {
          id: 'action-export-formatted',
          group: 'Actions',
          label: 'Export formatted JSON (.json)',
          keywords: 'download pretty',
          onSelect: () => handleExport(2),
        },
        {
          id: 'action-expand-all',
          group: 'Actions',
          label: 'Expand all tree nodes',
          keywords: 'open unfold',
          onSelect: handleExpandAll,
        },
        {
          id: 'action-collapse-all',
          group: 'Actions',
          label: 'Collapse all tree nodes',
          keywords: 'close fold',
          onSelect: handleCollapseAll,
        },
        {
          id: 'action-toggle-sizes',
          group: 'Actions',
          label: showSizes ? 'Hide byte sizes' : 'Show byte sizes',
          keywords: 'weight kb bytes',
          onSelect: handleToggleShowSizesFromPalette,
        },
        {
          id: 'action-pin-baseline',
          group: 'Actions',
          label: 'Pin current snapshot as Diff baseline',
          keywords: 'snapshot compare diff',
          onSelect: handlePinBaseline,
        }
      );
    }

    cmds.push(
      {
        id: 'ui-guide',
        group: 'Workspace & Help',
        label: guideOpen ? 'Close Guide' : 'Open Guide',
        keywords: 'docs help reference flight',
        onSelect: handleToggleGuide,
      },
      {
        id: 'ui-tour',
        group: 'Workspace & Help',
        label: 'Replay Feature Tour',
        keywords: 'onboarding walkthrough',
        onSelect: handleStartTour,
      }
    );

    if (!isSidePanel) {
      cmds.push({
        id: 'ui-single-tab',
        group: 'Workspace & Help',
        label: singleTabMode ? 'Disable Single-Tab Mode' : 'Enable Single-Tab Mode',
        keywords: 'workspace tabs',
        onSelect: handleToggleSingleTabMode,
      });
    }

    THEME_OPTIONS.forEach((opt) => {
      cmds.push({
        id: `theme-${opt.id}`,
        group: 'Theme',
        label: `Theme: ${opt.label}`,
        keywords: `color appearance ${opt.group}`,
        onSelect: () => handleSelectThemeFromPalette(opt.id),
      });
    });

    return cmds;
  }, [
    json,
    sidePanelNonNextJs,
    isAppRouterWithChunks,
    handleFlightViewModeChange,
    handleRefresh,
    handleOnCopyJson,
    handleExport,
    handleExpandAll,
    handleCollapseAll,
    showSizes,
    handleToggleShowSizesFromPalette,
    handlePinBaseline,
    guideOpen,
    handleToggleGuide,
    handleStartTour,
    isSidePanel,
    singleTabMode,
    handleToggleSingleTabMode,
    handleSelectThemeFromPalette,
  ]);

  return (
    <div className={isSidePanel ? `${styles.shell} ${styles.sidepanel}` : styles.shell}>
      <div className={styles.header}>
        <Header
          onRefresh={handleRefresh}
          isRefreshing={isRefreshing}
          hasNewData={hasNewData}
          onOpenGuide={handleToggleGuide}
          isGuideOpen={guideOpen}
          sourceTabId={activeTabId}
          singleTabMode={!isSidePanel && singleTabMode}
          workspaceTabs={isSidePanel ? [] : workspaceTabs}
          onSelectWorkspaceTab={handleSelectWorkspaceTab}
          onCloseWorkspaceTab={handleCloseWorkspaceTab}
          onToggleSingleTabMode={handleToggleSingleTabMode}
        />
      </div>

      {!isSidePanel && (
        <WorkspaceTabStrip
          singleTabMode={singleTabMode}
          showOnboardingBanner={!singleTabMode && !singleTabBannerDismissed && !tourOpen}
          onToggleSingleTabMode={handleToggleSingleTabMode}
          onDismissOnboarding={handleDismissSingleTabBanner}
        />
      )}

      <main className={styles.main}>
        {isSidePanel && sidePanelNonNextJs ? (
          <div className={styles.sidepanelempty} data-testid="sidepanel-non-nextjs">
            <p className={styles.sidepanelemptytitle}>Not a Next.js page</p>
            <p className={styles.sidepanelemptysub}>
              Switch to or navigate to any Next.js tab to inspect its payload, Chunk Map, and
              runtime insights side-by-side.
            </p>
          </div>
        ) : isAppUnpackError ? (
          <div className={styles.notice}>
            🔴 Sorry, but we have not been able to unpack the bundles sent to the client
          </div>
        ) : (
          <>
            <Viewer
              json={json}
              onCopy={handleOnCopy}
              onCopyPath={handleOnCopyPath}
              onCopyJson={handleOnCopyJson}
              onExport={handleExport}
              expandedPaths={expandedPaths}
              onTogglePath={handleTogglePath}
              onExpandAll={handleExpandAll}
              onCollapseAll={handleCollapseAll}
              flightViewMode={flightViewMode}
              onFlightViewModeChange={
                isAppRouterWithChunks ? handleFlightViewModeChange : undefined
              }
              onRowCountChange={setLineCount}
              baselineSnapshot={baselineSnapshot}
              snapshotHistory={snapshotHistory}
              currentSnapshotMeta={currentSnapshotMeta}
              onPinBaseline={handlePinBaseline}
              onClearBaseline={handleClearBaseline}
              onSelectBaselineSnapshot={handleSelectBaselineSnapshot}
              onImportBaselineJson={handleImportBaselineJson}
              onOpenGuide={handleOpenGuide}
            />

            <ToastHost ref={toastRef} />
          </>
        )}
      </main>

      <GuideDrawer
        open={guideOpen}
        onClose={handleCloseGuide}
        isAppRouter={appData.nextjsRouter === ROUTER.App}
        activeSection={guideSection}
        scrollNonce={guideSectionNonce}
      />

      <OnboardingTour open={tourOpen} onClose={handleCloseTour} />

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        commands={paletteCommands}
      />

      <Footer
        lineCount={isAppUnpackError || (isSidePanel && sidePanelNonNextJs) ? 0 : lineCount}
        autoOpenFeedback={autoOpenFeedback && !tourOpen}
        feedbackSubmitted={feedbackState.submitted}
        feedbackRating={feedbackState.rating}
        onFeedbackVote={handleFeedbackVote}
        onFeedbackDismiss={handleFeedbackDismiss}
        singleTabMode={singleTabMode}
        onToggleSingleTabMode={isSidePanel ? undefined : handleToggleSingleTabMode}
        onStartTour={handleStartTour}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
      />
    </div>
  );
}

function App() {
  return (
    <ContextProvider>
      <Theme>
        <AppLoadingWrapper />
      </Theme>
    </ContextProvider>
  );
}

function AppLoadingWrapper() {
  const [{ isInit }] = React.useContext(Context);
  return (
    <Loading isLoading={!isInit}>
      <AppContent />
    </Loading>
  );
}

export default App;
