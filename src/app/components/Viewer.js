import React, { useMemo, memo, useState, useCallback, useContext, useEffect, useRef } from 'react';
import AuditPanel from './AuditPanel';
import Button from './core/button/Button';
import ChunkMap from './ChunkMap';
import DiffPanel from './DiffPanel';
import Drawer from './core/drawer/Drawer';
import PageInfo from './PageInfo';
import Popover from './core/popover/Popover';
import ResourcesPanel from './ResourcesPanel';
import ShortcutsModal from './ShortcutsModal';
import TreeInspectorPanel from './TreeInspectorPanel';
import ValuePreviewModal from './ValuePreviewModal';
import ControlBar from './ControlBar';
import { FlatTree, searchJson } from './core/flat-tree';
import RadioGroup from './core/radio-group/RadioGroup';
import Search from './core/search';
import AuditIcon from '../icons/AuditIcon';
import CheckIcon from '../icons/CheckIcon';
import ChunkMapIcon from '../icons/ChunkMapIcon';
import InspectorIcon from '../icons/InspectorIcon';
import NetworkIcon from '../icons/NetworkIcon';
import SizesIcon from '../icons/SizesIcon';
import ToolsIcon from '../icons/ToolsIcon';
import { Context } from '../context/context';
import { SetIsSearching } from '../context/actions';
import { classNames } from '../utils/classNames';
import {
  DEFAULT_INSPECTOR_TAB,
  DEFAULT_INSPECTOR_WIDTH,
  DEFAULT_SIDEBAR_TABS,
  MAX_INSPECTOR_WIDTH,
  MIN_INSPECTOR_WIDTH,
  getInspectorTab,
  getInspectorWidth,
  getSearchRegex,
  getSidebarTabs,
  sanitizeInspectorTab,
  sanitizeInspectorWidth,
  sanitizeSidebarTabs,
  setInspectorTab,
  setInspectorWidth,
  setSearchRegex,
  setSidebarTabs,
} from '../utils/config';
import { buildAuditMarkdownReport, downloadMarkdownReport } from '../utils/auditReport';
import { buildChunkGraph } from '../utils/chunkGraph';
import { copyToClipboard } from '../utils/copy';
import { summarizeFlightData } from '../utils/flightView';
import { formatSize, getValueByteSize } from '../utils/object';
import { auditPayload } from '../utils/payloadAudit';
import { diffSnapshots } from '../utils/snapshotDiff';
import { ROUTER, SORT_MODE, THRESHOLD_MODEL_SIZE } from '../../helpers/constants';
import * as styles from './Viewer.module.css';

const SEARCH_DEBOUNCE_INITIAL_MS = 400;
const SEARCH_DEBOUNCE_MS = 200;

const SEARCH_TYPE_OPTIONS = [
  { value: 'both', label: 'All', tooltip: 'Search in both keys and values' },
  { value: 'keys', label: 'Keys', tooltip: 'Search in keys only' },
  { value: 'values', label: 'Values', tooltip: 'Search in values only' },
];

const FLIGHT_VIEW_OPTIONS = [
  { value: 'raw', label: 'Raw Flight', tooltip: 'Inspect raw RSC Flight chunks' },
  { value: 'resolved', label: 'Resolved', tooltip: 'Resolve Flight $ references inline' },
  {
    value: 'map',
    label: 'Chunk Map',
    icon: <ChunkMapIcon width="13" height="13" />,
    tooltip: 'Interactive RSC chunk, client boundary, and JS bundle map',
  },
];

const SIDEBAR_TAB_META = {
  tree: {
    id: 'tree',
    domId: 'tree-tab',
    label: 'Tree',
    title: 'Tree Inspector',
    Icon: SizesIcon,
  },
  inspector: {
    id: 'inspector',
    domId: 'inspector-tab',
    label: 'Summary',
    title: 'Page Summary & Diff',
    Icon: InspectorIcon,
  },
  audit: {
    id: 'audit',
    domId: 'audit-tab',
    label: 'Audit',
    title: 'Payload Audit',
    Icon: AuditIcon,
  },
  network: {
    id: 'network',
    domId: 'network-tab',
    label: 'Network',
    title: 'Network Resources',
    Icon: NetworkIcon,
  },
};

const isDefaultSidebarTabs = (config) =>
  config.hidden.length === 0 &&
  config.order.length === DEFAULT_SIDEBAR_TABS.order.length &&
  config.order.every((id, index) => id === DEFAULT_SIDEBAR_TABS.order[index]);

const getSizeColor = (size) => {
  if (size > THRESHOLD_MODEL_SIZE.CRITICAL) return styles.critical;
  if (size > THRESHOLD_MODEL_SIZE.ALERT) return styles.alert;
  if (size > THRESHOLD_MODEL_SIZE.WARN) return styles.warn;
  return '';
};

const isEditableElement = (target) => {
  if (!target || typeof target !== 'object') return false;
  const tagName = target.tagName?.toLowerCase();
  return (
    tagName === 'input' ||
    tagName === 'textarea' ||
    tagName === 'select' ||
    Boolean(target.isContentEditable)
  );
};

// Custom debounce hook with dynamic delay based on input length
function useDebouncedValue(value, initialDelay, shortDelay, threshold = 3) {
  const [debouncedValue, setDebouncedValue] = useState(value);
  const timeoutRef = useRef(null);

  useEffect(() => {
    // Clear on empty to show results immediately when clearing
    if (!value) {
      setDebouncedValue(value);
      return;
    }

    // Use longer delay for short search terms (more expensive)
    const delay = value.length <= threshold ? initialDelay : shortDelay;

    timeoutRef.current = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [value, initialDelay, shortDelay, threshold]);

  return [debouncedValue, setDebouncedValue];
}

function Viewer({
  json,
  onCopy,
  onCopyPath,
  onExport,
  onCopyJson,
  expandedPaths,
  onTogglePath,
  onExpandAll,
  onCollapseAll,
  onRefresh,
  isRefreshing,
  hasNewData = false,
  flightViewMode = 'raw',
  onFlightViewModeChange,
  onRowCountChange,
  baselineSnapshot = null,
  snapshotHistory = [],
  currentSnapshotMeta = null,
  onPinBaseline,
  onClearBaseline,
  onSelectBaselineSnapshot,
  onImportBaselineJson,
  onOpenGuide,
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [searchType, setSearchType] = useState('both');
  const [useRegex, setUseRegex] = useState(false);
  const [filterMatches, setFilterMatches] = useState(false);
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const [inspectorTab, setInspectorTabState] = useState(DEFAULT_INSPECTOR_TAB);
  const [inspectorSubView, setInspectorSubView] = useState('info');
  const [sidebarTabs, setSidebarTabsState] = useState(() => sanitizeSidebarTabs(null));
  const sidebarTabsRef = useRef(sidebarTabs);
  sidebarTabsRef.current = sidebarTabs;
  const [tabsMenuOpen, setTabsMenuOpen] = useState(false);
  const [inspectorWidth, setInspectorWidthState] = useState(DEFAULT_INSPECTOR_WIDTH);
  const [valuePreview, setValuePreview] = useState(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [jumpTarget, setJumpTarget] = useState(null);
  const [selectedMapNodeId, setSelectedMapNodeId] = useState(null);
  const [isolatedMapNodeId, setIsolatedMapNodeId] = useState(null);
  const [mapFocusRequest, setMapFocusRequest] = useState(null);
  const jumpNonceRef = useRef(0);
  const mapFocusNonceRef = useRef(0);
  const searchInputRef = useRef(null);
  const tabRefs = useRef({});
  const hasUserResizedInspectorRef = useRef(false);
  const hasUserModifiedRegexRef = useRef(false);
  const hasUserSelectedTabRef = useRef(false);
  const hasUserCustomizedTabsRef = useRef(false);
  const [{ showSizes, appData, sortMode = SORT_MODE.ORIGINAL }, dispatch] = useContext(Context);
  const isAppRouter = appData?.nextjsRouter === ROUTER.App;
  const showFlightViewToggle = isAppRouter && Boolean(onFlightViewModeChange);
  const isChunkMapView =
    isAppRouter && flightViewMode === 'map' && Array.isArray(appData?.nextjsPageData);
  const inspectorTitle = isAppRouter ? 'RSC Summary' : 'Page Summary';

  const flightSummary = useMemo(
    () => (isAppRouter ? summarizeFlightData(appData?.nextjsPageData) : null),
    [isAppRouter, appData?.nextjsPageData]
  );

  const chunkGraph = useMemo(
    () => (isChunkMapView ? buildChunkGraph(appData?.nextjsPageData, appData?.resources) : null),
    [isChunkMapView, appData?.nextjsPageData, appData?.resources]
  );

  useEffect(() => {
    setSelectedMapNodeId(null);
    setIsolatedMapNodeId(null);
    setMapFocusRequest(null);
  }, [appData?.nextjsPageData]);

  const auditResult = useMemo(
    () =>
      auditPayload({
        router: isAppRouter ? ROUTER.App : ROUTER.Pages,
        pageData: appData?.nextjsPageData,
        totalSize: isAppRouter ? (flightSummary?.totalSize ?? 0) : appData?.pageDataSize || 0,
        flightSummary: isAppRouter ? flightSummary : null,
        insights: appData?.insights || null,
        pageUrl: appData?.pageUrl || null,
      }),
    [
      isAppRouter,
      appData?.nextjsPageData,
      appData?.pageDataSize,
      flightSummary,
      appData?.insights,
      appData?.pageUrl,
    ]
  );

  const auditFindingCount = auditResult.findings.length;
  const auditBadgeTone =
    auditResult.counts.critical > 0
      ? 'critical'
      : auditResult.counts.warn > 0
        ? 'warn'
        : auditResult.counts.info > 0
          ? 'info'
          : 'ok';

  const currentPayloadSize = isAppRouter
    ? (flightSummary?.totalSize ?? 0)
    : appData?.pageDataSize || 0;

  const diffResult = useMemo(() => {
    if (!baselineSnapshot) return null;
    return diffSnapshots({
      router: isAppRouter ? ROUTER.App : ROUTER.Pages,
      beforeData: baselineSnapshot.data,
      afterData: appData?.nextjsPageData,
      beforeSize: baselineSnapshot.size,
      afterSize: currentPayloadSize,
    });
  }, [baselineSnapshot, isAppRouter, appData?.nextjsPageData, currentPayloadSize]);

  const handleCopyAuditReport = useCallback(async () => {
    const markdown = buildAuditMarkdownReport({
      appData,
      auditResult,
      diffResult,
      flightSummary,
    });
    if (onCopy) {
      await onCopy({ value: markdown });
    } else {
      await copyToClipboard(markdown);
    }
  }, [appData, auditResult, diffResult, flightSummary, onCopy]);

  const handleExportAuditReport = useCallback(() => {
    const markdown = buildAuditMarkdownReport({
      appData,
      auditResult,
      diffResult,
      flightSummary,
    });
    downloadMarkdownReport(markdown);
  }, [appData, auditResult, diffResult, flightSummary]);

  const diffChangeCount = diffResult
    ? diffResult.counts.added + diffResult.counts.changed + diffResult.counts.removed
    : 0;

  const diffBaselineMeta = useMemo(
    () =>
      baselineSnapshot
        ? {
            label: baselineSnapshot.label,
            timestamp: baselineSnapshot.timestamp,
            url: baselineSnapshot.url || undefined,
          }
        : null,
    [baselineSnapshot]
  );

  const resources = appData?.resources || null;
  const slowResourceCount = resources?.slowCount || 0;
  const totalResourceCount = resources?.totalCount || 0;

  // Debounce search: 400ms for first 4 chars, 200ms after
  const [debouncedSearchTerm] = useDebouncedValue(
    searchTerm,
    SEARCH_DEBOUNCE_INITIAL_MS,
    SEARCH_DEBOUNCE_MS
  );

  const isEmpty = useMemo(() => !json || !Object.entries(json)?.length, [json]);

  const handleSearchChange = useCallback((term) => {
    setSearchTerm(term);
  }, []);

  const handleSearchTypeChange = useCallback((type) => {
    setSearchType(type);
  }, []);

  const handleUseRegexChange = useCallback((next) => {
    hasUserModifiedRegexRef.current = true;
    const enabled = Boolean(next);
    setUseRegex(enabled);
    setSearchRegex(enabled);
  }, []);

  useEffect(() => {
    let mounted = true;
    const loadSearchRegex = async () => {
      try {
        const config = await getSearchRegex();
        if (
          mounted &&
          !hasUserModifiedRegexRef.current &&
          typeof config?.searchRegex === 'boolean'
        ) {
          setUseRegex(config.searchRegex);
        }
      } catch {
        // Keep default literal search mode if storage is unavailable
      }
    };

    loadSearchRegex();
    return () => {
      mounted = false;
    };
  }, []);

  const searchResult = useMemo(
    () => searchJson(json, debouncedSearchTerm, searchType, { useRegex }),
    [json, debouncedSearchTerm, searchType, useRegex]
  );

  const totalResults = searchResult.totalResults;
  const showFilterEmptyState = Boolean(
    !isEmpty &&
    !isChunkMapView &&
    filterMatches &&
    debouncedSearchTerm &&
    !searchResult.error &&
    !totalResults
  );
  const showEmptyState = Boolean(isEmpty || showFilterEmptyState);
  const safeActiveMatchIndex =
    debouncedSearchTerm && totalResults > 0 ? Math.min(activeMatchIndex, totalResults - 1) : -1;

  const { matchingChunkIndices, activeMatchChunkIndex } = useMemo(() => {
    if (!isChunkMapView || !debouncedSearchTerm || searchResult.error || !totalResults) {
      return { matchingChunkIndices: null, activeMatchChunkIndex: null };
    }

    const indices = new Set();
    let activeChunk = null;
    let idx = 0;

    searchResult.matchingPaths.forEach((path) => {
      const rootSeg = String(path).split('.')[0];
      const num = Number(rootSeg);
      if (Number.isInteger(num) && num >= 0) {
        indices.add(num);
        if (idx === safeActiveMatchIndex) {
          activeChunk = num;
        }
      }
      idx++;
    });

    return {
      matchingChunkIndices: indices.size > 0 ? indices : null,
      activeMatchChunkIndex: activeChunk,
    };
  }, [isChunkMapView, debouncedSearchTerm, searchResult, totalResults, safeActiveMatchIndex]);

  useEffect(() => {
    if (showEmptyState) {
      onRowCountChange?.(0);
    } else if (isChunkMapView) {
      onRowCountChange?.(chunkGraph?.counts?.chunks || 0);
    }
  }, [showEmptyState, isChunkMapView, chunkGraph, onRowCountChange]);

  useEffect(() => {
    setActiveMatchIndex(0);
  }, [json, sortMode, debouncedSearchTerm, searchType, useRegex, filterMatches, totalResults]);

  useEffect(() => {
    let mounted = true;
    const loadInspectorWidth = async () => {
      try {
        const stored = await getInspectorWidth();
        if (
          mounted &&
          !hasUserResizedInspectorRef.current &&
          typeof stored?.inspectorWidth === 'number' &&
          Number.isFinite(stored.inspectorWidth)
        ) {
          setInspectorWidthState(sanitizeInspectorWidth(stored.inspectorWidth));
        }
      } catch {
        // Keep default inspector width if storage is unavailable
      }
    };

    loadInspectorWidth();
    return () => {
      mounted = false;
    };
  }, []);

  const handleSelectHotspot = useCallback(
    (hotspot, options = {}) => {
      if (!hotspot) return;

      // Ensure filter-only search does not hide the destination node
      if (filterMatches) {
        setFilterMatches(false);
      }

      if (isChunkMapView && !options.forceRaw && chunkGraph) {
        let targetNode = null;
        if (typeof hotspot.index === 'number' && Number.isInteger(hotspot.index)) {
          targetNode = chunkGraph.nodeById.get(`chunk-${hotspot.index}`) || null;
        }
        if (!targetNode && hotspot.key !== undefined && hotspot.key !== null) {
          const keyStr = String(hotspot.key);
          targetNode = chunkGraph.chunkNodes.find((n) => n.key === keyStr) || null;
        }
        if (targetNode) {
          mapFocusNonceRef.current += 1;
          setSelectedMapNodeId(targetNode.id);
          setMapFocusRequest({ nodeId: targetNode.id, nonce: mapFocusNonceRef.current });
          return;
        }
      }

      const buildRawPathAndAncestors = (segments) => {
        const expandPaths = [];
        let acc = '';
        for (let i = 0; i < segments.length; i++) {
          const seg = String(segments[i]);
          acc = acc ? `${acc}.${seg}` : seg;
          expandPaths.push(acc);
        }
        return { rawPath: acc, expandPaths };
      };

      const hasNestedPath = (root, segments) => {
        let current = root;
        for (let i = 0; i < segments.length; i++) {
          if (current === null || typeof current !== 'object') return false;
          const seg = segments[i];
          if (Array.isArray(current)) {
            const idx = Number(seg);
            if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) return false;
            current = current[idx];
          } else if (Object.prototype.hasOwnProperty.call(current, seg)) {
            current = current[seg];
          } else {
            return false;
          }
        }
        return true;
      };

      jumpNonceRef.current += 1;
      const nonce = jumpNonceRef.current;

      if (isAppRouter) {
        const hasIndex = typeof hotspot.index === 'number' && Number.isInteger(hotspot.index);
        const keyStr = hotspot.key !== undefined && hotspot.key !== null ? String(hotspot.key) : '';
        const rawSegments =
          Array.isArray(hotspot.pathSegments) && hotspot.pathSegments.length > 0
            ? hotspot.pathSegments
            : hasIndex
              ? [String(hotspot.index)]
              : [];
        const relativeSegments = Array.isArray(hotspot.relativeSegments)
          ? hotspot.relativeSegments
          : [];

        if (flightViewMode === 'resolved' && !options.forceRaw) {
          if (
            json &&
            !Array.isArray(json) &&
            keyStr &&
            Object.prototype.hasOwnProperty.call(json, keyStr)
          ) {
            const resolvedSegments = [keyStr, ...relativeSegments];
            if (hasNestedPath(json, resolvedSegments)) {
              const { rawPath, expandPaths } = buildRawPathAndAncestors(resolvedSegments);
              setJumpTarget({ rawPath, path: rawPath, expandPaths, nonce });
              return;
            }
          }
          // Chunk or nested path was inlined in Resolved view: switch to Raw Flight and jump directly to it
          if (rawSegments.length > 0 && onFlightViewModeChange) {
            const { rawPath, expandPaths } = buildRawPathAndAncestors(rawSegments);
            onFlightViewModeChange('raw');
            setJumpTarget({ rawPath, expandPaths, nonce });
          }
          return;
        }

        if (flightViewMode === 'map' && onFlightViewModeChange) {
          onFlightViewModeChange('raw');
        }

        if (rawSegments.length > 0) {
          const { rawPath, expandPaths } = buildRawPathAndAncestors(rawSegments);
          setJumpTarget({ rawPath, expandPaths, nonce });
        }
        return;
      }

      if (Array.isArray(hotspot.pathSegments) && hotspot.pathSegments.length > 0) {
        const { rawPath, expandPaths } = buildRawPathAndAncestors(hotspot.pathSegments);
        setJumpTarget({ path: hotspot.path || rawPath, rawPath, expandPaths, nonce });
        return;
      }

      if (typeof hotspot.path === 'string' && hotspot.path.length > 0) {
        const isUnderPageProps =
          hotspot.path.startsWith('pageProps.') || hotspot.path.startsWith('pageProps[');
        const rawPath =
          isUnderPageProps && typeof hotspot.key === 'string'
            ? `pageProps.${hotspot.key}`
            : typeof hotspot.key === 'string'
              ? hotspot.key
              : hotspot.path;
        const expandPaths = isUnderPageProps ? ['pageProps', rawPath] : [rawPath];
        setJumpTarget({ path: hotspot.path, rawPath, expandPaths, nonce });
      }
    },
    [
      filterMatches,
      isChunkMapView,
      chunkGraph,
      isAppRouter,
      flightViewMode,
      json,
      onFlightViewModeChange,
    ]
  );

  const handleJumpFromMapToJson = useCallback(
    (hotspot) => {
      handleSelectHotspot(hotspot, { forceRaw: true });
    },
    [handleSelectHotspot]
  );

  const handleInspectorWidthChange = useCallback((nextWidth) => {
    hasUserResizedInspectorRef.current = true;
    setInspectorWidthState(sanitizeInspectorWidth(nextWidth));
  }, []);

  const handleInspectorWidthCommit = useCallback((nextWidth) => {
    hasUserResizedInspectorRef.current = true;
    const sanitized = sanitizeInspectorWidth(nextWidth);
    setInspectorWidthState(sanitized);
    setInspectorWidth(sanitized);
  }, []);

  useEffect(() => {
    let mounted = true;
    const loadSidebarPreferences = async () => {
      try {
        const [storedTab, storedTabs] = await Promise.all([
          Promise.resolve(getInspectorTab()).catch(() => DEFAULT_INSPECTOR_TAB),
          Promise.resolve(getSidebarTabs()).catch(() => sanitizeSidebarTabs(null)),
        ]);
        if (!mounted) return;
        const nextTabs = sanitizeSidebarTabs(storedTabs);
        if (!hasUserCustomizedTabsRef.current) {
          setSidebarTabsState(nextTabs);
        }
        if (!hasUserSelectedTabRef.current) {
          const hiddenSet = new Set(nextTabs.hidden);
          const candidate = sanitizeInspectorTab(storedTab);
          const fallback = nextTabs.order.find((id) => !hiddenSet.has(id)) || DEFAULT_INSPECTOR_TAB;
          setInspectorTabState(hiddenSet.has(candidate) ? fallback : candidate);
        }
      } catch {
        // Keep default sidebar tab layout if storage is unavailable
      }
    };

    loadSidebarPreferences();
    return () => {
      mounted = false;
    };
  }, []);

  const hiddenSidebarTabSet = useMemo(() => new Set(sidebarTabs.hidden), [sidebarTabs.hidden]);

  const visibleSidebarTabs = useMemo(
    () => sidebarTabs.order.filter((id) => !hiddenSidebarTabSet.has(id)),
    [sidebarTabs.order, hiddenSidebarTabSet]
  );

  const activeInspectorTab = useMemo(() => {
    if (visibleSidebarTabs.includes(inspectorTab)) return inspectorTab;
    return visibleSidebarTabs[0] || DEFAULT_INSPECTOR_TAB;
  }, [visibleSidebarTabs, inspectorTab]);

  const handleCloseTabsMenu = useCallback(() => setTabsMenuOpen(false), []);

  const handleSelectSidebarTab = useCallback((nextTabId) => {
    const sanitized = sanitizeInspectorTab(nextTabId);
    hasUserSelectedTabRef.current = true;
    setInspectorTabState(sanitized);
    Promise.resolve(setInspectorTab(sanitized)).catch(() => {});
  }, []);

  const handleSelectMapNode = useCallback((nodeId) => {
    setSelectedMapNodeId(nodeId);
  }, []);

  const updateSidebarTabsConfig = useCallback(
    (updater) => {
      hasUserCustomizedTabsRef.current = true;
      const next = sanitizeSidebarTabs(updater(sidebarTabsRef.current));
      sidebarTabsRef.current = next;
      setSidebarTabsState(next);
      Promise.resolve(setSidebarTabs(next)).catch(() => {});

      const nextHidden = new Set(next.hidden);
      if (nextHidden.has(inspectorTab)) {
        const fallback = next.order.find((id) => !nextHidden.has(id)) || DEFAULT_INSPECTOR_TAB;
        hasUserSelectedTabRef.current = true;
        setInspectorTabState(fallback);
        Promise.resolve(setInspectorTab(fallback)).catch(() => {});
      }
    },
    [inspectorTab]
  );

  const handleToggleSidebarTabVisibility = useCallback(
    (tabId) => {
      updateSidebarTabsConfig((prev) => {
        const isHidden = prev.hidden.includes(tabId);
        if (isHidden) {
          return { ...prev, hidden: prev.hidden.filter((id) => id !== tabId) };
        }
        const visibleCount = prev.order.length - prev.hidden.length;
        if (visibleCount <= 1) return prev;
        return { ...prev, hidden: [...prev.hidden, tabId] };
      });
    },
    [updateSidebarTabsConfig]
  );

  const handleMoveSidebarTab = useCallback(
    (tabId, direction) => {
      updateSidebarTabsConfig((prev) => {
        const idx = prev.order.indexOf(tabId);
        const targetIdx = idx + direction;
        if (idx === -1 || targetIdx < 0 || targetIdx >= prev.order.length) {
          return prev;
        }
        const nextOrder = [...prev.order];
        const [moved] = nextOrder.splice(idx, 1);
        nextOrder.splice(targetIdx, 0, moved);
        return { ...prev, order: nextOrder };
      });
    },
    [updateSidebarTabsConfig]
  );

  const handleResetSidebarTabs = useCallback(() => {
    updateSidebarTabsConfig(() => sanitizeSidebarTabs(null));
  }, [updateSidebarTabsConfig]);

  const handleTabListKeyDown = useCallback(
    (event) => {
      if (visibleSidebarTabs.length === 0) return;

      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const delta = event.key === 'ArrowRight' ? 1 : -1;
        const currentIndex = visibleSidebarTabs.indexOf(activeInspectorTab);
        const nextIndex =
          (currentIndex + delta + visibleSidebarTabs.length) % visibleSidebarTabs.length;
        const next = visibleSidebarTabs[nextIndex];
        handleSelectSidebarTab(next);
        tabRefs.current[next]?.focus();
      } else if (event.key === 'Home') {
        event.preventDefault();
        const first = visibleSidebarTabs[0];
        handleSelectSidebarTab(first);
        tabRefs.current[first]?.focus();
      } else if (event.key === 'End') {
        event.preventDefault();
        const last = visibleSidebarTabs[visibleSidebarTabs.length - 1];
        handleSelectSidebarTab(last);
        tabRefs.current[last]?.focus();
      }
    },
    [visibleSidebarTabs, activeInspectorTab, handleSelectSidebarTab]
  );

  const handleNextMatch = useCallback(() => {
    if (totalResults <= 0) return;
    setActiveMatchIndex((prev) => (prev + 1) % totalResults);
  }, [totalResults]);

  const handlePrevMatch = useCallback(() => {
    if (totalResults <= 0) return;
    setActiveMatchIndex((prev) => (prev - 1 + totalResults) % totalResults);
  }, [totalResults]);

  useEffect(() => {
    dispatch(SetIsSearching(Boolean(debouncedSearchTerm && filterMatches)));
  }, [debouncedSearchTerm, filterMatches, dispatch]);

  const hasSearchTerm = Boolean(searchTerm);

  useEffect(() => {
    if (isEmpty) return undefined;

    const handleGlobalKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key?.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !isEditableElement(e.target)) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey && !isEditableElement(e.target)) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape' && !e.isComposing && hasSearchTerm) {
        e.preventDefault();
        setSearchTerm('');
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [isEmpty, hasSearchTerm]);

  return (
    <div className={styles.viewer}>
      <div className={styles.workspace}>
        <div className={styles.main}>
          {!isEmpty && (
            <div className={styles.controls}>
              <div className={styles.search} data-tour="search">
                <Search
                  ref={searchInputRef}
                  value={searchTerm}
                  onChange={handleSearchChange}
                  placeholder={
                    useRegex
                      ? 'Search with regex (e.g. ^user_\\d+)...'
                      : 'Search keys, values, or path (e.g. "model price")...'
                  }
                  totalResults={totalResults}
                  activeMatchIndex={safeActiveMatchIndex >= 0 ? safeActiveMatchIndex : undefined}
                  onNextMatch={handleNextMatch}
                  onPrevMatch={handlePrevMatch}
                  filterOptions={SEARCH_TYPE_OPTIONS}
                  filterValue={searchType}
                  onFilterChange={handleSearchTypeChange}
                  useRegex={useRegex}
                  onUseRegexChange={handleUseRegexChange}
                  searchError={searchResult.error}
                  filterMatches={filterMatches}
                  onFilterMatchesChange={setFilterMatches}
                  isSearching={searchTerm !== debouncedSearchTerm && !!searchTerm}
                />
              </div>
              {showFlightViewToggle && (
                <div className={styles.toggle} data-tour="flight-mode">
                  <RadioGroup
                    options={FLIGHT_VIEW_OPTIONS}
                    value={flightViewMode}
                    onChange={onFlightViewModeChange}
                    ariaLabel="Flight view mode"
                  />
                </div>
              )}
              <ControlBar
                onExport={onExport}
                onCopy={onCopyJson}
                onExpandAll={onExpandAll}
                onCollapseAll={onCollapseAll}
                onRefresh={onRefresh}
                isRefreshing={isRefreshing}
                hasNewData={hasNewData}
              />
            </div>
          )}

          {isEmpty ? (
            <div className={styles.loading}>No data was found</div>
          ) : isChunkMapView ? (
            <div className={styles.mapwrapper}>
              <ChunkMap
                graph={chunkGraph}
                selectedNodeId={selectedMapNodeId}
                onSelectNode={handleSelectMapNode}
                onJumpToJson={handleJumpFromMapToJson}
                isolatedNodeId={isolatedMapNodeId}
                onToggleIsolateNode={setIsolatedMapNodeId}
                matchingChunkIndices={matchingChunkIndices}
                activeMatchChunkIndex={activeMatchChunkIndex}
                filterMatches={filterMatches}
                focusRequest={mapFocusRequest}
              />
            </div>
          ) : showFilterEmptyState ? (
            <div className={styles.empty}>
              <p className={styles.message}>No matches in current filter</p>
              <div className={styles.actions}>
                <Button onClick={() => setFilterMatches(false)}>Show full tree</Button>
                <Button onClick={() => setSearchTerm('')}>Clear search</Button>
              </div>
            </div>
          ) : (
            <div className={styles.treewrapper}>
              <FlatTree
                data={json}
                onCopy={onCopy}
                onCopyPath={onCopyPath}
                onPreviewValue={setValuePreview}
                search={debouncedSearchTerm}
                searchType={searchType}
                useRegex={useRegex}
                searchResult={searchResult}
                filterMatches={filterMatches}
                expandedPaths={expandedPaths}
                onTogglePath={onTogglePath}
                showSizes={showSizes}
                getSizeColor={getSizeColor}
                formatSize={formatSize}
                getSize={getValueByteSize}
                sortMode={sortMode}
                activeMatchIndex={safeActiveMatchIndex}
                jumpTarget={jumpTarget}
                onRowCountChange={onRowCountChange}
              />
            </div>
          )}
        </div>

        {!isEmpty && (
          <Drawer
            open
            title={inspectorTitle}
            headerContent={
              <div className={styles.tabsheader} data-tour="sidebar-tabs">
                <div
                  role="tablist"
                  aria-label="Inspector views"
                  className={styles.tablist}
                  onKeyDown={handleTabListKeyDown}
                >
                  {visibleSidebarTabs.map((tabId) => {
                    const meta = SIDEBAR_TAB_META[tabId];
                    if (!meta) return null;
                    const { Icon } = meta;
                    const isSelected = activeInspectorTab === tabId;

                    return (
                      <button
                        key={tabId}
                        ref={(node) => {
                          tabRefs.current[tabId] = node;
                        }}
                        type="button"
                        role="tab"
                        id={meta.domId}
                        title={meta.title}
                        aria-selected={isSelected}
                        aria-controls="inspector-tabpanel"
                        tabIndex={isSelected ? 0 : -1}
                        className={classNames(styles.tab, isSelected && styles.tabactive)}
                        onClick={() => handleSelectSidebarTab(tabId)}
                      >
                        <Icon width="13" height="13" />
                        <span className={styles.tablabel}>{meta.label}</span>
                        {tabId === 'audit' &&
                          (auditFindingCount > 0 ? (
                            <span
                              className={classNames(
                                styles.tabbadge,
                                styles[`tabbadge${auditBadgeTone}`]
                              )}
                              data-tone={auditBadgeTone}
                            >
                              {auditFindingCount}
                            </span>
                          ) : (
                            <span className={styles.tabcheck} data-tone="ok" aria-hidden="true">
                              <CheckIcon width="11" height="11" />
                            </span>
                          ))}
                        {tabId === 'inspector' && diffChangeCount > 0 && (
                          <span
                            className={classNames(
                              styles.tabbadge,
                              diffResult?.sizeDelta > 0 ? styles.tabbadgewarn : styles.tabbadgeinfo
                            )}
                            data-tone={diffResult?.sizeDelta > 0 ? 'warn' : 'info'}
                          >
                            {diffChangeCount}
                          </span>
                        )}
                        {tabId === 'network' &&
                          (slowResourceCount > 0 ? (
                            <span
                              className={classNames(styles.tabbadge, styles.tabbadgewarn)}
                              data-tone="warn"
                            >
                              {slowResourceCount}
                            </span>
                          ) : totalResourceCount > 0 ? (
                            <span
                              className={classNames(styles.tabbadge, styles.tabbadgemuted)}
                              data-tone="muted"
                            >
                              {totalResourceCount}
                            </span>
                          ) : null)}
                      </button>
                    );
                  })}
                </div>

                <div className={styles.tabsconfig}>
                  <Popover
                    open={tabsMenuOpen}
                    onClose={handleCloseTabsMenu}
                    role="dialog"
                    align="right"
                    ariaLabel="Customize sidebar tabs"
                    trigger={
                      <button
                        type="button"
                        className={classNames(
                          styles.tabscustomize,
                          tabsMenuOpen && styles.tabscustomizeopen
                        )}
                        onClick={() => setTabsMenuOpen((prev) => !prev)}
                        aria-label="Customize sidebar tabs"
                        title="Reorder or show/hide sidebar tabs"
                      >
                        <ToolsIcon width="13" height="13" />
                      </button>
                    }
                  >
                    <div className={styles.tabsmenu}>
                      <div className={styles.tabsmenuheader}>
                        <span className={styles.tabsmenutitle}>Sidebar Tabs</span>
                        <button
                          type="button"
                          className={styles.tabsmenureset}
                          onClick={handleResetSidebarTabs}
                          disabled={isDefaultSidebarTabs(sidebarTabs)}
                        >
                          Reset
                        </button>
                      </div>
                      <ul className={styles.tabsmenulist}>
                        {sidebarTabs.order.map((tabId, idx) => {
                          const meta = SIDEBAR_TAB_META[tabId];
                          if (!meta) return null;
                          const { Icon } = meta;
                          const isVisible = !hiddenSidebarTabSet.has(tabId);
                          const isOnlyVisible = isVisible && visibleSidebarTabs.length <= 1;

                          return (
                            <li key={tabId} className={styles.tabsmenurow}>
                              <label className={styles.tabsmenutoggle}>
                                <input
                                  type="checkbox"
                                  checked={isVisible}
                                  disabled={isOnlyVisible}
                                  onChange={() => handleToggleSidebarTabVisibility(tabId)}
                                  aria-label={`Show ${meta.label} tab`}
                                />
                                <Icon width="13" height="13" />
                                <span className={styles.tabsmenulabel}>{meta.label}</span>
                              </label>
                              <div className={styles.tabsmenumove}>
                                <button
                                  type="button"
                                  className={styles.tabsmenubtn}
                                  onClick={() => handleMoveSidebarTab(tabId, -1)}
                                  disabled={idx === 0}
                                  aria-label={`Move ${meta.label} up`}
                                  title={`Move ${meta.label} up`}
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  className={styles.tabsmenubtn}
                                  onClick={() => handleMoveSidebarTab(tabId, 1)}
                                  disabled={idx === sidebarTabs.order.length - 1}
                                  aria-label={`Move ${meta.label} down`}
                                  title={`Move ${meta.label} down`}
                                >
                                  ↓
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </Popover>
                </div>
              </div>
            }
            resizable
            width={inspectorWidth}
            minWidth={MIN_INSPECTOR_WIDTH}
            maxWidth={MAX_INSPECTOR_WIDTH}
            defaultWidth={DEFAULT_INSPECTOR_WIDTH}
            onWidthChange={handleInspectorWidthChange}
            onWidthCommit={handleInspectorWidthCommit}
          >
            <div
              role="tabpanel"
              id="inspector-tabpanel"
              aria-label={
                activeInspectorTab === 'tree'
                  ? 'Tree Inspector'
                  : activeInspectorTab === 'audit'
                    ? 'Audit'
                    : activeInspectorTab === 'network'
                      ? 'Network'
                      : inspectorSubView === 'diff'
                        ? 'Diff'
                        : inspectorTitle
              }
              className={styles.tabpanel}
            >
              {activeInspectorTab === 'tree' ? (
                <TreeInspectorPanel
                  flightSummary={flightSummary}
                  onSelectHotspot={handleSelectHotspot}
                  onOpenGuide={onOpenGuide}
                />
              ) : activeInspectorTab === 'audit' ? (
                <AuditPanel
                  auditResult={auditResult}
                  onSelectHotspot={handleSelectHotspot}
                  onOpenGuide={onOpenGuide}
                  onCopyReport={handleCopyAuditReport}
                  onExportReport={handleExportAuditReport}
                />
              ) : activeInspectorTab === 'network' ? (
                <ResourcesPanel resources={resources} onOpenGuide={onOpenGuide} />
              ) : (
                <div className={styles.inspectorsplit}>
                  <div className={styles.subtabs} role="group" aria-label="Summary views">
                    <button
                      type="button"
                      className={classNames(
                        styles.subtab,
                        inspectorSubView === 'info' && styles.subtabactive
                      )}
                      aria-pressed={inspectorSubView === 'info'}
                      onClick={() => setInspectorSubView('info')}
                    >
                      Page Info
                    </button>
                    <button
                      type="button"
                      className={classNames(
                        styles.subtab,
                        inspectorSubView === 'diff' && styles.subtabactive
                      )}
                      aria-pressed={inspectorSubView === 'diff'}
                      onClick={() => setInspectorSubView('diff')}
                    >
                      <span>Diff</span>
                      {diffChangeCount > 0 && (
                        <span
                          className={classNames(
                            styles.tabbadge,
                            diffResult?.sizeDelta > 0 ? styles.tabbadgewarn : styles.tabbadgeinfo
                          )}
                        >
                          {diffChangeCount}
                        </span>
                      )}
                    </button>
                  </div>

                  {inspectorSubView === 'diff' ? (
                    <DiffPanel
                      diffResult={diffResult}
                      baselineMeta={diffBaselineMeta}
                      currentMeta={currentSnapshotMeta}
                      isPinned={Boolean(baselineSnapshot?.isPinned)}
                      snapshotHistory={snapshotHistory}
                      activeBaselineId={baselineSnapshot?.id || null}
                      onPinBaseline={onPinBaseline}
                      onClearBaseline={onClearBaseline}
                      onSelectBaselineSnapshot={onSelectBaselineSnapshot}
                      onImportBaselineJson={onImportBaselineJson}
                      onSelectHotspot={handleSelectHotspot}
                      onOpenGuide={onOpenGuide}
                    />
                  ) : (
                    <PageInfo
                      flightSummary={flightSummary}
                      onCopy={onCopy}
                      onOpenGuide={onOpenGuide}
                    />
                  )}
                </div>
              )}
            </div>
          </Drawer>
        )}
      </div>

      <ValuePreviewModal
        preview={valuePreview}
        onClose={() => setValuePreview(null)}
        onCopy={onCopy}
      />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}

export default memo(Viewer);
