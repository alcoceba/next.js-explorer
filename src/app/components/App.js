import React from 'react';
import { ROUTER } from '../../helpers/constants';
import { buildAiSummaryResult, formatTokenCount } from '../utils/aiSummary';
import { getContext, refreshTabContext } from '../utils/context';
import { copyToClipboard, serializeValueForCopy } from '../utils/copy';
import { resolveFlightData } from '../utils/flightView';
import { exportJson, getObjKeysCount, getObjSize } from '../utils/object';
import { getAllPaths, getInitialExpandedPaths } from './core/flat-tree';
import ContextProvider, { Context } from '../context/context';
import { SetAppData, ToggleExpandedPath, SetExpandedPaths, SetIsInit } from '../context/actions';
import Footer from './Footer';
import Header from './Header';
import Loading from './core/loading/Loading';
import Message from './core/message/Message';
import Portal from './core/portal/Portal';
import Theme from './Theme';
import Viewer from './Viewer';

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

function AppContent() {
  const [{ appData, expandedPaths }, dispatch] = React.useContext(Context);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [lineCount, setLineCount] = React.useState(0);
  const [flightViewMode, setFlightViewMode] = React.useState('raw');
  const flightViewModeRef = React.useRef('raw');
  const resolvedCacheRef = React.useRef({ source: null, resolved: null });
  const isRefreshingRef = React.useRef(false);
  const toastRef = React.useRef(null);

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
      const nextData = rawAppData?.next?.data;
      const pagesMeta =
        nextData && typeof nextData === 'object' && !Array.isArray(nextData) ? nextData : null;
      const rawInsights = rawAppData?.next?.insights || null;
      const jsonData = pagesMeta?.props || nextData;
      const isAppChunks = hasAppRouterChunks(rawAppData?.next?.router, jsonData);
      const activeData =
        isAppChunks && flightViewModeRef.current === 'resolved'
          ? getCachedResolved(jsonData)
          : jsonData;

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
          pageDataSize: getObjSize(pagesMeta?.props),
          pageUrl: rawAppData?.page?.url || null,
          pageTitle: rawAppData?.page?.title || null,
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
      if (mode === flightViewModeRef.current) return;
      flightViewModeRef.current = mode;
      setFlightViewMode(mode);
      if (isAppRouterWithChunks) {
        const nextData = mode === 'resolved' ? getCachedResolved(rawJson) : rawJson;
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

  const handleCopyAiSummary = React.useCallback(
    async (summaryResult) => {
      const result =
        summaryResult && typeof summaryResult.markdown === 'string'
          ? summaryResult
          : buildAiSummaryResult({ appData, json, flightViewMode });
      toastRef.current?.show(`AI context copied (${formatTokenCount(result.estimatedTokens)})!`);
      await copyToClipboard(result.markdown);
    },
    [appData, json, flightViewMode]
  );

  const handleExport = React.useCallback((space) => exportJson(json, space), [json]);

  const handleRefresh = React.useCallback(async () => {
    if (isRefreshingRef.current) return;
    isRefreshingRef.current = true;
    setIsRefreshing(true);

    try {
      const urlParams = new URLSearchParams(window.location.search);
      const result = await refreshTabContext(urlParams.get('id'));
      if (result?.ok && result?.data) {
        applyRawAppData(result.data);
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
  }, [applyRawAppData]);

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

  React.useEffect(() => {
    const load = async () => {
      const urlParams = new URLSearchParams(window.location.search);
      const rawAppData = await getContext(urlParams.get('id'));

      applyRawAppData(rawAppData);
      dispatch(SetIsInit(true));
    };

    load();
  }, [applyRawAppData, dispatch]);

  React.useEffect(() => {
    document.title = formatDocumentTitle(appData.pageTitle, appData.pageUrl);
  }, [appData.pageTitle, appData.pageUrl]);

  const isAppUnpackError = appData?.nextjsRouter === ROUTER.App && !json;

  return (
    <div className={styles.shell}>
      <div className={styles.header}>
        <Header />
      </div>

      <main className={styles.main}>
        {isAppUnpackError ? (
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
              onCopyAiSummary={handleCopyAiSummary}
              onExport={handleExport}
              expandedPaths={expandedPaths}
              onTogglePath={handleTogglePath}
              onExpandAll={handleExpandAll}
              onCollapseAll={handleCollapseAll}
              onRefresh={handleRefresh}
              isRefreshing={isRefreshing}
              flightViewMode={flightViewMode}
              onFlightViewModeChange={
                isAppRouterWithChunks ? handleFlightViewModeChange : undefined
              }
              onRowCountChange={setLineCount}
            />

            <ToastHost ref={toastRef} />
          </>
        )}
      </main>

      <Footer lineCount={isAppUnpackError ? 0 : lineCount} />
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
