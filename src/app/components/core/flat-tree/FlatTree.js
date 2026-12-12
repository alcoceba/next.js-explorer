import PropTypes from 'prop-types';
import React, { memo, useMemo, useCallback } from 'react';
import FlatRow from './FlatRow';
import { flattenJson, searchJson } from './utils';

import * as styles from './FlatTree.module.css';

const DEFAULT_COPYABLE_TYPES = ['str'];

function FlatTree({
  data,
  onCopy,
  search = '',
  searchType = 'both',
  searchResult,
  expandedPaths = new Set(),
  onTogglePath,
  showSizes = false,
  getSizeColor,
  formatSize,
  getSize,
  copyableTypes = DEFAULT_COPYABLE_TYPES,
}) {
  const effectivePaths = useMemo(() => expandedPaths, [expandedPaths]);

  const rows = useMemo(() => flattenJson(data, effectivePaths), [data, effectivePaths]);

  const computedSearchResult = useMemo(
    () => searchResult || searchJson(data, search, searchType),
    [searchResult, data, search, searchType]
  );

  const displayRows = useMemo(() => {
    if (!search) return rows;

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
  }, [rows, search, computedSearchResult]);

  const handleToggle = useCallback(
    (path) => {
      onTogglePath?.(path);
    },
    [onTogglePath]
  );

  const handleCopy = useCallback(
    (data) => {
      onCopy?.(data);
    },
    [onCopy]
  );

  return (
    <div className={styles.container}>
      {displayRows.map((row, index) => (
        <FlatRow
          key={row.path}
          lineNumber={index + 1}
          row={row}
          onToggle={handleToggle}
          onCopy={handleCopy}
          search={search}
          searchType={searchType}
          showSizes={showSizes}
          getSizeColor={getSizeColor}
          formatSize={formatSize}
          getSize={getSize}
          copyableTypes={copyableTypes}
        />
      ))}
    </div>
  );
}

FlatTree.propTypes = {
  data: PropTypes.oneOfType([PropTypes.object, PropTypes.array]),
  onCopy: PropTypes.func,
  search: PropTypes.string,
  searchType: PropTypes.oneOf(['keys', 'values', 'both']),
  searchResult: PropTypes.shape({
    matchingPaths: PropTypes.instanceOf(Set),
    ancestorPaths: PropTypes.instanceOf(Set),
    totalResults: PropTypes.number,
  }),
  expandedPaths: PropTypes.instanceOf(Set),
  onTogglePath: PropTypes.func,
  showSizes: PropTypes.bool,
  getSizeColor: PropTypes.func,
  formatSize: PropTypes.func,
  getSize: PropTypes.func,
  copyableTypes: PropTypes.arrayOf(PropTypes.string),
};

export default memo(FlatTree);
