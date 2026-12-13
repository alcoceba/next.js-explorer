import React, { useMemo, memo, useState, useCallback, useContext, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import Button from './core/button/Button';
import Drawer from './core/drawer/Drawer';
import FlightHelp from './FlightHelp';
import PageInfo from './PageInfo';
import ControlBar from './ControlBar';
import { FlatTree, searchJson } from './core/flat-tree';
import RadioGroup from './core/radio-group/RadioGroup';
import Search from './core/search';
import BookOpenIcon from '../icons/BookOpenIcon';
import { Context } from '../context/context';
import { SetIsSearching } from '../context/actions';
import { classNames } from '../utils/classNames';
import {
  DEFAULT_AI_COPY_BUDGET,
  DEFAULT_INSPECTOR_WIDTH,
  MAX_INSPECTOR_WIDTH,
  MIN_INSPECTOR_WIDTH,
  getAiCopyBudget,
  getInspectorWidth,
  getSearchRegex,
  sanitizeAiCopyBudget,
  sanitizeInspectorWidth,
  setAiCopyBudget,
  setInspectorWidth,
  setSearchRegex,
} from '../utils/config';
import { buildAiSummaryResult } from '../utils/aiSummary';
import { formatSize, getValueByteSize } from '../utils/object';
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
];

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
  onCopyAiSummary,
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
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [searchType, setSearchType] = useState('both');
  const [useRegex, setUseRegex] = useState(false);
  const [filterMatches, setFilterMatches] = useState(false);
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const [inspectorTab, setInspectorTab] = useState('inspector');
  const [guideSection, setGuideSection] = useState(null);
  const [guideSectionNonce, setGuideSectionNonce] = useState(0);
  const [inspectorWidth, setInspectorWidthState] = useState(DEFAULT_INSPECTOR_WIDTH);
  const [aiCopyBudget, setAiCopyBudgetState] = useState(DEFAULT_AI_COPY_BUDGET);
  const [aiCopyFocusContext, setAiCopyFocusContext] = useState(false);
  const [jumpTarget, setJumpTarget] = useState(null);
  const jumpNonceRef = useRef(0);
  const searchInputRef = useRef(null);
  const inspectorTabRef = useRef(null);
  const guideTabRef = useRef(null);
  const hasUserResizedInspectorRef = useRef(false);
  const hasUserModifiedRegexRef = useRef(false);
  const hasUserModifiedAiBudgetRef = useRef(false);
  const [{ showSizes, appData, sortMode = SORT_MODE.ORIGINAL }, dispatch] = useContext(Context);
  const isAppRouter = appData?.nextjsRouter === ROUTER.App;
  const showFlightViewToggle = isAppRouter && Boolean(onFlightViewModeChange);
  const inspectorTitle = isAppRouter ? 'RSC Inspector' : 'Page Inspector';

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

  const handleAiCopyBudgetChange = useCallback((nextBudget) => {
    hasUserModifiedAiBudgetRef.current = true;
    const sanitized = sanitizeAiCopyBudget(nextBudget);
    setAiCopyBudgetState(sanitized);
    setAiCopyBudget(sanitized);
  }, []);

  useEffect(() => {
    let mounted = true;
    const loadAiCopyBudget = async () => {
      try {
        const storedBudget = await getAiCopyBudget();
        if (mounted && !hasUserModifiedAiBudgetRef.current) {
          setAiCopyBudgetState(sanitizeAiCopyBudget(storedBudget));
        }
      } catch {
        // Keep default AI copy budget if storage is unavailable
      }
    };

    loadAiCopyBudget();
    return () => {
      mounted = false;
    };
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

  const hasActiveSearch = Boolean(debouncedSearchTerm && !searchResult.error);
  const activeExpandedPaths = aiCopyFocusContext && !hasActiveSearch ? expandedPaths : null;
  const activeSearchMatchingPaths =
    aiCopyFocusContext && hasActiveSearch ? searchResult.matchingPaths : null;
  const activeSearchAncestorPaths =
    aiCopyFocusContext && hasActiveSearch ? searchResult.ancestorPaths : null;

  const aiSummaryPreview = useMemo(() => {
    if (isEmpty || !onCopyAiSummary) return null;
    return buildAiSummaryResult({
      appData,
      json,
      flightViewMode,
      budget: aiCopyBudget,
      focusContext: aiCopyFocusContext,
      expandedPaths: activeExpandedPaths,
      searchMatchingPaths: activeSearchMatchingPaths,
      searchAncestorPaths: activeSearchAncestorPaths,
    });
  }, [
    isEmpty,
    onCopyAiSummary,
    appData,
    json,
    flightViewMode,
    aiCopyBudget,
    aiCopyFocusContext,
    activeExpandedPaths,
    activeSearchMatchingPaths,
    activeSearchAncestorPaths,
  ]);

  const handleCopyAiSummary = useCallback(() => {
    if (!onCopyAiSummary) return;
    onCopyAiSummary(
      aiSummaryPreview ||
        buildAiSummaryResult({
          appData,
          json,
          flightViewMode,
          budget: aiCopyBudget,
          focusContext: aiCopyFocusContext,
          expandedPaths: activeExpandedPaths,
          searchMatchingPaths: activeSearchMatchingPaths,
          searchAncestorPaths: activeSearchAncestorPaths,
        })
    );
  }, [
    onCopyAiSummary,
    aiSummaryPreview,
    appData,
    json,
    flightViewMode,
    aiCopyBudget,
    aiCopyFocusContext,
    activeExpandedPaths,
    activeSearchMatchingPaths,
    activeSearchAncestorPaths,
  ]);

  const totalResults = searchResult.totalResults;
  const showFilterEmptyState = Boolean(
    !isEmpty && filterMatches && debouncedSearchTerm && !searchResult.error && !totalResults
  );
  const showEmptyState = Boolean(isEmpty || showFilterEmptyState);
  const safeActiveMatchIndex =
    debouncedSearchTerm && totalResults > 0 ? Math.min(activeMatchIndex, totalResults - 1) : -1;

  useEffect(() => {
    if (showEmptyState) {
      onRowCountChange?.(0);
    }
  }, [showEmptyState, onRowCountChange]);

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
    (hotspot) => {
      if (!hotspot) return;

      // Ensure filter-only search does not hide the destination node
      if (filterMatches) {
        setFilterMatches(false);
      }

      jumpNonceRef.current += 1;
      const nonce = jumpNonceRef.current;

      if (isAppRouter) {
        const hasIndex = typeof hotspot.index === 'number' && Number.isInteger(hotspot.index);
        const keyStr = hotspot.key !== undefined && hotspot.key !== null ? String(hotspot.key) : '';

        if (flightViewMode === 'resolved') {
          if (
            json &&
            !Array.isArray(json) &&
            keyStr &&
            Object.prototype.hasOwnProperty.call(json, keyStr)
          ) {
            setJumpTarget({ rawPath: keyStr, path: keyStr, expandPaths: [keyStr], nonce });
            return;
          }
          // Chunk was inlined inside another root in Resolved view: switch to Raw Flight and jump directly to it
          if (hasIndex && onFlightViewModeChange) {
            const indexStr = String(hotspot.index);
            onFlightViewModeChange('raw');
            setJumpTarget({ rawPath: indexStr, expandPaths: [indexStr], nonce });
          }
          return;
        }

        if (hasIndex) {
          const indexStr = String(hotspot.index);
          setJumpTarget({ rawPath: indexStr, expandPaths: [indexStr], nonce });
        }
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
    [filterMatches, isAppRouter, flightViewMode, json, onFlightViewModeChange]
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

  const handleOpenGuide = useCallback((sectionId = null) => {
    setInspectorTab('guide');
    setGuideSection(sectionId);
    setGuideSectionNonce((prev) => prev + 1);
  }, []);

  const handleSelectInspectorTab = useCallback(() => {
    setInspectorTab('inspector');
    setGuideSection(null);
  }, []);

  const handleSelectGuideTab = useCallback(() => {
    setInspectorTab('guide');
    setGuideSection(null);
  }, []);

  const handleTabListKeyDown = useCallback((event) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      setInspectorTab((prev) => {
        const next = prev === 'inspector' ? 'guide' : 'inspector';
        setGuideSection(null);
        const targetRef = next === 'inspector' ? inspectorTabRef : guideTabRef;
        targetRef.current?.focus();
        return next;
      });
    } else if (event.key === 'Home') {
      event.preventDefault();
      setInspectorTab('inspector');
      setGuideSection(null);
      inspectorTabRef.current?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      setInspectorTab('guide');
      setGuideSection(null);
      guideTabRef.current?.focus();
    }
  }, []);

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
      {!isEmpty && (
        <>
          <div className={styles.controls}>
            <div className={styles.search}>
              <Search
                ref={searchInputRef}
                value={searchTerm}
                onChange={handleSearchChange}
                placeholder="Search keys and values..."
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
              <div className={styles.toggle}>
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
              onCopyAiSummary={onCopyAiSummary ? handleCopyAiSummary : undefined}
              onExpandAll={onExpandAll}
              onCollapseAll={onCollapseAll}
              onRefresh={onRefresh}
              isRefreshing={isRefreshing}
              hasNewData={hasNewData}
            />
          </div>
        </>
      )}

      <div className={styles.workspace}>
        {isEmpty ? (
          <div className={styles.loading}>No data was found</div>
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

        {!isEmpty && (
          <Drawer
            open
            title={inspectorTitle}
            headerContent={
              <div
                role="tablist"
                aria-label="Inspector views"
                className={styles.tablist}
                onKeyDown={handleTabListKeyDown}
              >
                <button
                  ref={inspectorTabRef}
                  type="button"
                  role="tab"
                  id="inspector-tab"
                  aria-selected={inspectorTab === 'inspector'}
                  aria-controls="inspector-tabpanel"
                  tabIndex={inspectorTab === 'inspector' ? 0 : -1}
                  className={classNames(
                    styles.tab,
                    inspectorTab === 'inspector' && styles.tabactive
                  )}
                  onClick={handleSelectInspectorTab}
                >
                  Inspector
                </button>
                <button
                  ref={guideTabRef}
                  type="button"
                  role="tab"
                  id="guide-tab"
                  aria-selected={inspectorTab === 'guide'}
                  aria-controls="inspector-tabpanel"
                  tabIndex={inspectorTab === 'guide' ? 0 : -1}
                  className={classNames(styles.tab, inspectorTab === 'guide' && styles.tabactive)}
                  onClick={handleSelectGuideTab}
                >
                  <BookOpenIcon width="13" height="13" />
                  <span>Guide</span>
                </button>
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
              aria-label={inspectorTab === 'guide' ? 'Guide' : inspectorTitle}
              className={styles.tabpanel}
            >
              {inspectorTab === 'guide' ? (
                <FlightHelp
                  compact
                  isAppRouter={isAppRouter}
                  activeSection={guideSection}
                  scrollNonce={guideSectionNonce}
                />
              ) : (
                <PageInfo
                  onSelectHotspot={handleSelectHotspot}
                  onCopy={onCopy}
                  onOpenGuide={handleOpenGuide}
                  onCopyAiSummary={onCopyAiSummary ? handleCopyAiSummary : undefined}
                  aiCopyBudget={aiCopyBudget}
                  onAiCopyBudgetChange={handleAiCopyBudgetChange}
                  aiCopyFocusContext={aiCopyFocusContext}
                  onAiCopyFocusContextChange={setAiCopyFocusContext}
                  aiEstimatedTokens={aiSummaryPreview?.estimatedTokens ?? null}
                  hasActiveSearch={hasActiveSearch}
                />
              )}
            </div>
          </Drawer>
        )}
      </div>
    </div>
  );
}

Viewer.propTypes = {
  json: PropTypes.oneOfType([PropTypes.object, PropTypes.array]),
  onCopy: PropTypes.func,
  onCopyPath: PropTypes.func,
  onExport: PropTypes.func,
  onCopyJson: PropTypes.func,
  onCopyAiSummary: PropTypes.func,
  expandedPaths: PropTypes.instanceOf(Set),
  onTogglePath: PropTypes.func,
  onExpandAll: PropTypes.func,
  onCollapseAll: PropTypes.func,
  onRefresh: PropTypes.func,
  isRefreshing: PropTypes.bool,
  hasNewData: PropTypes.bool,
  flightViewMode: PropTypes.oneOf(['raw', 'resolved']),
  onFlightViewModeChange: PropTypes.func,
  onRowCountChange: PropTypes.func,
};

export default memo(Viewer);
