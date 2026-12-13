import PropTypes from 'prop-types';
import React, { memo, useMemo, useCallback, useState, useRef, useEffect } from 'react';
import FlatRow from './FlatRow';
import { DEFAULT_COPYABLE_TYPES, flattenJson, searchJson } from './utils';

import * as styles from './FlatTree.module.css';

const DEFAULT_ROW_HEIGHT = 22;
const DEFAULT_OVERSCAN = 15;
const DEFAULT_VIEWPORT_HEIGHT = 600;

function FlatTree({
  data,
  onCopy,
  onCopyPath,
  search = '',
  searchType = 'both',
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
  sortMode = 'original',
  onRowCountChange,
}) {
  const containerRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);

  const computedSearchResult = useMemo(
    () => searchResult || searchJson(data, search, searchType),
    [searchResult, data, search, searchType]
  );

  // Merge search ancestor paths into a derived Set so collapsed matches open during search
  // without mutating the user's stored expandedPaths.
  const effectivePaths = useMemo(() => {
    if (!search || !computedSearchResult?.ancestorPaths?.size) {
      return expandedPaths;
    }
    const merged = new Set(expandedPaths);
    computedSearchResult.ancestorPaths.forEach((p) => merged.add(p));
    return merged;
  }, [expandedPaths, search, computedSearchResult]);

  const rows = useMemo(
    () => flattenJson(data, effectivePaths, { sortMode, getSize }),
    [data, effectivePaths, sortMode, getSize]
  );

  const displayRows = useMemo(() => {
    if (!search || !filterMatches) return rows;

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
  const activeMatchPath = activeMatchRowIndex >= 0 ? displayRows[activeMatchRowIndex]?.path : null;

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

  // Scroll to active match when navigating search results, or reset to top when search changes without an active match
  useEffect(() => {
    if (search && activeMatchRowIndex >= 0) {
      const vh = containerRef.current?.clientHeight || DEFAULT_VIEWPORT_HEIGHT;
      const maxScroll = Math.max(0, displayRows.length * rowHeight - vh);
      const targetTop = Math.max(
        0,
        Math.min(maxScroll, activeMatchRowIndex * rowHeight - Math.floor((vh - rowHeight) / 2))
      );
      setScrollTop(targetTop);
      if (containerRef.current) {
        containerRef.current.scrollTop = targetTop;
      }
      return;
    }

    setScrollTop(0);
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  }, [
    search,
    searchType,
    sortMode,
    activeMatchIndex,
    activeMatchRowIndex,
    displayRows.length,
    rowHeight,
  ]);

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

  return (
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
              search={search}
              searchType={searchType}
              showSizes={showSizes}
              getSizeColor={getSizeColor}
              formatSize={formatSize}
              getSize={getSize}
              copyableTypes={copyableTypes}
              isActiveMatch={!row.isClosing && row.path === activeMatchPath}
            />
          ))}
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
  searchResult: PropTypes.shape({
    matchingPaths: PropTypes.instanceOf(Set),
    ancestorPaths: PropTypes.instanceOf(Set),
    totalResults: PropTypes.number,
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
  sortMode: PropTypes.oneOf(['original', 'size', 'alpha']),
  onRowCountChange: PropTypes.func,
};

export default memo(FlatTree);
