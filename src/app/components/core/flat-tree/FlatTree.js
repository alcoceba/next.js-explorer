import PropTypes from 'prop-types';
import React, { memo, useMemo, useCallback, useState, useRef, useEffect } from 'react';
import CopyIcon from '../../../icons/CopyIcon';
import { classNames } from '../../../utils/classNames';
import FlatRow from './FlatRow';
import { DEFAULT_COPYABLE_TYPES, flattenJson, formatJsonPath, searchJson } from './utils';

import * as styles from './FlatTree.module.css';

const DEFAULT_ROW_HEIGHT = 22;
const DEFAULT_OVERSCAN = 15;
const DEFAULT_VIEWPORT_HEIGHT = 600;

const getCanonicalPath = (row) => {
  if (!row) return '';
  return Array.isArray(row.pathSegments) ? formatJsonPath(row.pathSegments) : row.path;
};

function FlatTree({
  data,
  onCopy,
  onCopyPath,
  search = '',
  searchType = 'both',
  useRegex = false,
  searchResult,
  filterMatches = false,
  expandedPaths = new Set(),
  onTogglePath,
  showSizes = false,
  getSizeColor,
  formatSize,
  getSize,
  copyableTypes = DEFAULT_COPYABLE_TYPES,
  rowHeight = DEFAULT_ROW_HEIGHT,
  overscan = DEFAULT_OVERSCAN,
  activeMatchIndex = -1,
  jumpTarget = null,
  sortMode = 'original',
  onRowCountChange,
}) {
  const containerRef = useRef(null);
  const trailRef = useRef(null);
  const rowCountRef = useRef(0);
  const lastAppliedJumpRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [focusedPath, setFocusedPath] = useState(null);
  const [jumpedRowPath, setJumpedRowPath] = useState(null);

  const computedSearchResult = useMemo(
    () => searchResult || searchJson(data, search, searchType, { useRegex }),
    [searchResult, data, search, searchType, useRegex]
  );

  // Merge search ancestor paths and any direct jump ancestors into a derived Set
  // so collapsed targets open cleanly without mutating stored expandedPaths.
  const effectivePaths = useMemo(() => {
    const hasSearchAncestors = Boolean(search && computedSearchResult?.ancestorPaths?.size);
    const hasJumpExpand = Boolean(jumpTarget?.expandPaths?.length);
    if (!hasSearchAncestors && !hasJumpExpand) {
      return expandedPaths;
    }
    const merged = new Set(expandedPaths);
    if (hasSearchAncestors) {
      computedSearchResult.ancestorPaths.forEach((p) => merged.add(p));
    }
    if (hasJumpExpand) {
      jumpTarget.expandPaths.forEach((p) => merged.add(p));
    }
    return merged;
  }, [expandedPaths, search, computedSearchResult, jumpTarget]);

  const rows = useMemo(
    () => flattenJson(data, effectivePaths, { sortMode, getSize }),
    [data, effectivePaths, sortMode, getSize]
  );

  const displayRows = useMemo(() => {
    if (!search || !filterMatches || computedSearchResult?.error) return rows;

    const { matchingPaths, ancestorPaths } = computedSearchResult;
    const filtered = [];
    const pathsWithChildren = new Set();
    let activeMatchDepth = Infinity;

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];

      if (row.isClosing) {
        const parentPath = row.path.slice(0, -10); // Remove '.__closing' (10 chars)
        if (pathsWithChildren.has(parentPath)) {
          filtered.push(row);
        }
        continue;
      }

      if (row.depth <= activeMatchDepth) {
        activeMatchDepth = Infinity;
      }

      const path = row.path;
      const isMatch = matchingPaths.has(path);
      const isAncestor = ancestorPaths.has(path);
      const isDescendant = row.depth > activeMatchDepth;

      if (isMatch && row.expandable && row.isExpanded && row.depth < activeMatchDepth) {
        activeMatchDepth = row.depth;
      }

      if (isMatch || isAncestor || isDescendant) {
        filtered.push(row);
        if (row.expandable && row.isExpanded) {
          pathsWithChildren.add(path);
        }
      }
    }

    return filtered;
  }, [rows, search, filterMatches, computedSearchResult]);

  rowCountRef.current = displayRows.length;

  const { rowIndexByPath, rowIndexByRawPath } = useMemo(() => {
    const byCanonical = new Map();
    const byRaw = new Map();
    for (let i = 0; i < displayRows.length; i++) {
      const row = displayRows[i];
      if (!row.isClosing) {
        byCanonical.set(getCanonicalPath(row), i);
        byRaw.set(row.path, i);
      }
    }
    return { rowIndexByPath: byCanonical, rowIndexByRawPath: byRaw };
  }, [displayRows]);

  useEffect(() => {
    onRowCountChange?.(displayRows.length);
  }, [displayRows.length, onRowCountChange]);

  const matchingRowIndices = useMemo(() => {
    if (!search || !computedSearchResult?.matchingPaths?.size) return [];
    const indices = [];
    for (let i = 0; i < displayRows.length; i++) {
      const row = displayRows[i];
      if (!row.isClosing && computedSearchResult.matchingPaths.has(row.path)) {
        indices.push(i);
      }
    }
    return indices;
  }, [displayRows, search, computedSearchResult]);

  const activeMatchRowIndex =
    search && activeMatchIndex >= 0 && activeMatchIndex < matchingRowIndices.length
      ? matchingRowIndices[activeMatchIndex]
      : -1;
  const activeMatchRow = activeMatchRowIndex >= 0 ? displayRows[activeMatchRowIndex] : null;
  const activeMatchPath = activeMatchRow?.path || null;
  const activeMatchCanonicalPath = activeMatchRow ? getCanonicalPath(activeMatchRow) : null;

  useEffect(() => {
    setFocusedPath(activeMatchCanonicalPath || null);
    if (search) {
      setJumpedRowPath(null);
    }
  }, [activeMatchCanonicalPath, activeMatchIndex, search]);

  useEffect(() => {
    setFocusedPath(null);
    setJumpedRowPath(null);
  }, [data]);

  const breadcrumbRow = useMemo(() => {
    if (focusedPath) {
      const focusedIndex = rowIndexByPath.get(focusedPath);
      if (typeof focusedIndex === 'number') {
        return displayRows[focusedIndex];
      }
    }
    if (activeMatchRow) {
      return activeMatchRow;
    }
    return null;
  }, [focusedPath, rowIndexByPath, displayRows, activeMatchRow]);

  const breadcrumbSegments = useMemo(
    () => (Array.isArray(breadcrumbRow?.pathSegments) ? breadcrumbRow.pathSegments : []),
    [breadcrumbRow]
  );

  const breadcrumbFormattedPath = useMemo(
    () => (breadcrumbSegments.length > 0 ? formatJsonPath(breadcrumbSegments) : ''),
    [breadcrumbSegments]
  );

  useEffect(() => {
    if (trailRef.current) {
      trailRef.current.scrollLeft = trailRef.current.scrollWidth;
    }
  }, [breadcrumbFormattedPath]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const updateHeight = () => {
      if (el.clientHeight > 0) {
        setViewportHeight(el.clientHeight);
      }
    };

    updateHeight();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateHeight);
      return () => window.removeEventListener('resize', updateHeight);
    }

    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const effectiveViewportHeight = viewportHeight > 0 ? viewportHeight : DEFAULT_VIEWPORT_HEIGHT;
  const totalHeight = displayRows.length * rowHeight;
  const maxScrollTop = Math.max(0, totalHeight - effectiveViewportHeight);
  const effectiveScrollTop = Math.min(scrollTop, maxScrollTop);

  const scrollToRowIndex = useCallback(
    (rowIndex) => {
      const vh = containerRef.current?.clientHeight || DEFAULT_VIEWPORT_HEIGHT;
      const maxScroll = Math.max(0, rowCountRef.current * rowHeight - vh);
      const targetTop = Math.max(
        0,
        Math.min(maxScroll, rowIndex * rowHeight - Math.floor((vh - rowHeight) / 2))
      );
      setScrollTop(targetTop);
      if (containerRef.current) {
        containerRef.current.scrollTop = targetTop;
      }
    },
    [rowHeight]
  );

  // Reset scroll to top when search query, scope, regex mode, or sort mode changes (unless jumping to an active match)
  useEffect(() => {
    if (search && activeMatchRowIndex >= 0) return;
    setScrollTop(0);
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  }, [search, searchType, useRegex, sortMode, activeMatchRowIndex]);

  // Scroll to active match when navigating search results
  useEffect(() => {
    if (search && activeMatchRowIndex >= 0) {
      scrollToRowIndex(activeMatchRowIndex);
    }
  }, [search, activeMatchIndex, activeMatchRowIndex, scrollToRowIndex]);

  // Direct jump to a specific row path (e.g. clicking an Inspector hotspot)
  useEffect(() => {
    if (!jumpTarget || jumpTarget.nonce === lastAppliedJumpRef.current) return;

    let targetIndex;
    if (typeof jumpTarget.rawPath === 'string') {
      targetIndex = rowIndexByRawPath.get(jumpTarget.rawPath);
    }
    if (typeof targetIndex !== 'number' && typeof jumpTarget.path === 'string') {
      targetIndex = rowIndexByPath.get(jumpTarget.path);
    }
    if (typeof targetIndex !== 'number') return;

    const targetRow = displayRows[targetIndex];
    if (!targetRow) return;

    lastAppliedJumpRef.current = jumpTarget.nonce;
    scrollToRowIndex(targetIndex);
    setFocusedPath(getCanonicalPath(targetRow));
    setJumpedRowPath(targetRow.path);
  }, [jumpTarget, rowIndexByRawPath, rowIndexByPath, displayRows, scrollToRowIndex]);

  // Keep DOM scroll position synced when the row list shrinks below the previous scrollTop
  useEffect(() => {
    if (scrollTop > maxScrollTop) {
      setScrollTop(maxScrollTop);
      if (containerRef.current) {
        containerRef.current.scrollTop = maxScrollTop;
      }
    }
  }, [scrollTop, maxScrollTop]);

  const startIndex = Math.max(0, Math.floor(effectiveScrollTop / rowHeight) - overscan);
  const endIndex = Math.min(
    displayRows.length,
    Math.ceil((effectiveScrollTop + effectiveViewportHeight) / rowHeight) + overscan
  );
  const offsetTop = startIndex * rowHeight;
  const visibleRows = useMemo(
    () => displayRows.slice(startIndex, endIndex),
    [displayRows, startIndex, endIndex]
  );

  const handleScroll = useCallback((event) => {
    setScrollTop(event.currentTarget.scrollTop);
  }, []);

  const handleToggle = useCallback(
    (path) => {
      onTogglePath?.(path);
    },
    [onTogglePath]
  );

  const handleCopy = useCallback(
    (copyData) => {
      onCopy?.(copyData);
    },
    [onCopy]
  );

  const handleCopyPath = useCallback(
    (copyPathData) => {
      onCopyPath?.(copyPathData);
    },
    [onCopyPath]
  );

  const handleFocusRow = useCallback((row) => {
    const canonicalPath = getCanonicalPath(row);
    setFocusedPath((prev) => (prev === canonicalPath ? prev : canonicalPath));
  }, []);

  const handleScrollToRoot = useCallback(() => {
    setFocusedPath(null);
    setScrollTop(0);
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  }, []);

  const handleBreadcrumbSegmentClick = useCallback(
    (segmentIndex) => {
      const targetPath = formatJsonPath(breadcrumbSegments.slice(0, segmentIndex + 1));
      const targetIndex = rowIndexByPath.get(targetPath);
      if (typeof targetIndex === 'number') {
        scrollToRowIndex(targetIndex);
        setFocusedPath(targetPath);
      }
    },
    [breadcrumbSegments, rowIndexByPath, scrollToRowIndex]
  );

  const handleCopyBreadcrumbPath = useCallback(() => {
    if (breadcrumbFormattedPath) {
      onCopyPath?.({ path: breadcrumbFormattedPath });
    }
  }, [breadcrumbFormattedPath, onCopyPath]);

  return (
    <div className={styles.root}>
      <div className={styles.breadcrumb}>
        <nav ref={trailRef} className={styles.trail} aria-label="JSON path breadcrumb">
          <button
            type="button"
            className={styles.segment}
            onClick={handleScrollToRoot}
            aria-label="Root (scroll to top)"
            title="Scroll to top"
          >
            $
          </button>
          {breadcrumbSegments.map((seg, idx) => {
            const label = seg.isIndex ? `[${seg.key}]` : String(seg.key);
            const isCurrent = idx === breadcrumbSegments.length - 1;
            return (
              <React.Fragment key={`${idx}-${label}`}>
                <span className={styles.chevron} aria-hidden="true">
                  ›
                </span>
                <button
                  type="button"
                  className={classNames(styles.segment, isCurrent && styles.current)}
                  onClick={() => handleBreadcrumbSegmentClick(idx)}
                  aria-current={isCurrent ? 'location' : undefined}
                  title={label}
                >
                  {label}
                </button>
              </React.Fragment>
            );
          })}
        </nav>

        {onCopyPath && breadcrumbFormattedPath && (
          <button
            type="button"
            className={styles.copy}
            onClick={handleCopyBreadcrumbPath}
            aria-label="Copy breadcrumb path"
            title={`Copy ${breadcrumbFormattedPath}`}
          >
            <CopyIcon width="11" height="11" />
            <span>Copy path</span>
          </button>
        )}
      </div>

      <div
        ref={containerRef}
        className={styles.container}
        style={{ '--flat-row-height': `${rowHeight}px` }}
        data-testid="flat-tree-container"
        onScroll={handleScroll}
      >
        <div className={styles.spacer} style={{ height: totalHeight }}>
          <div
            className={styles.viewport}
            data-testid="flat-tree-viewport"
            style={{ transform: `translateY(${offsetTop}px)` }}
          >
            {visibleRows.map((row, index) => (
              <FlatRow
                key={row.path}
                lineNumber={startIndex + index + 1}
                row={row}
                onToggle={handleToggle}
                onCopy={onCopy ? handleCopy : undefined}
                onCopyPath={onCopyPath ? handleCopyPath : undefined}
                onFocusRow={handleFocusRow}
                search={search}
                searchType={searchType}
                useRegex={useRegex}
                showSizes={showSizes}
                getSizeColor={getSizeColor}
                formatSize={formatSize}
                getSize={getSize}
                copyableTypes={copyableTypes}
                isActiveMatch={
                  !row.isClosing &&
                  (row.path === jumpedRowPath || (!jumpedRowPath && row.path === activeMatchPath))
                }
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

FlatTree.propTypes = {
  data: PropTypes.oneOfType([PropTypes.object, PropTypes.array]),
  onCopy: PropTypes.func,
  onCopyPath: PropTypes.func,
  search: PropTypes.string,
  searchType: PropTypes.oneOf(['keys', 'values', 'both']),
  useRegex: PropTypes.bool,
  searchResult: PropTypes.shape({
    matchingPaths: PropTypes.instanceOf(Set),
    ancestorPaths: PropTypes.instanceOf(Set),
    totalResults: PropTypes.number,
    error: PropTypes.string,
  }),
  filterMatches: PropTypes.bool,
  expandedPaths: PropTypes.instanceOf(Set),
  onTogglePath: PropTypes.func,
  showSizes: PropTypes.bool,
  getSizeColor: PropTypes.func,
  formatSize: PropTypes.func,
  getSize: PropTypes.func,
  copyableTypes: PropTypes.arrayOf(PropTypes.string),
  rowHeight: PropTypes.number,
  overscan: PropTypes.number,
  activeMatchIndex: PropTypes.number,
  jumpTarget: PropTypes.shape({
    path: PropTypes.string,
    rawPath: PropTypes.string,
    expandPaths: PropTypes.arrayOf(PropTypes.string),
    nonce: PropTypes.number,
  }),
  sortMode: PropTypes.oneOf(['original', 'size', 'alpha']),
  onRowCountChange: PropTypes.func,
};

export default memo(FlatTree);
