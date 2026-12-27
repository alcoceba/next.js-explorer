import React, { memo, useCallback, useMemo } from 'react';
import { classNames } from '../../../utils/classNames';
import { detectValuePreview } from '../../../utils/valuePreview';
import CopyIcon from '../../../icons/CopyIcon';
import HighlightedText from '../highlighted-text';
import {
  DEFAULT_COPYABLE_TYPES,
  formatJsonPath,
  getKeyHighlightTerm,
  parseSafeHttpUrl,
} from './utils';

import * as styles from './FlatRow.module.css';

const formatValue = (value, type) => {
  switch (type) {
    case 'num':
    case 'bigint':
      return String(value);
    case 'str':
    case 'symbol':
      return `"${value.length ? value : ''}"`;
    case 'bool':
      return value ? 'true' : 'false';
    case 'null':
      return 'null';
    case 'array':
      return '[]';
    case 'object':
      return '{}';
    default:
      return '';
  }
};

const defaultFormatSize = (size) =>
  size < 1000 ? `${size} bytes` : `${(size / 1000).toFixed(1)} Kb`;

const ClosingRow = memo(function ClosingRow({ lineNumber, depth, closingBracket }) {
  const guides = useMemo(
    () => Array.from({ length: depth }, (_, i) => <span key={i} className={styles.guide} />),
    [depth]
  );
  return (
    <div className={styles.row}>
      <span className={styles.lineNumber}>{lineNumber}</span>
      <span className={styles.content}>
        {guides}
        <span className={classNames(styles.value, styles.closing)}>{closingBracket}</span>
      </span>
    </div>
  );
});

function FlatDataRow({
  lineNumber,
  row,
  onToggle,
  onCopy,
  onCopyPath,
  onPreviewValue,
  onFocusRow,
  search = '',
  searchType = 'both',
  useRegex = false,
  showSizes = false,
  getSizeColor,
  formatSize = defaultFormatSize,
  getSize,
  copyableTypes = DEFAULT_COPYABLE_TYPES,
  isActiveMatch = false,
}) {
  const { path, pathSegments, key, value, depth, type, expandable, childCount, isExpanded } = row;

  const keyHighlightSearch = useMemo(() => {
    if (!search || (searchType !== 'both' && searchType !== 'keys')) {
      return '';
    }
    return getKeyHighlightTerm(search, row, useRegex);
  }, [search, searchType, row, useRegex]);
  const shouldHighlightValue = useMemo(
    () => search && (searchType === 'both' || searchType === 'values'),
    [search, searchType]
  );

  const sizeInfo = useMemo(() => {
    if (!expandable || !showSizes || !getSize) return null;
    const size = getSize(value);
    if (!size) return null;
    const sizeText = formatSize(size);
    const sizeColor = getSizeColor ? getSizeColor(size) : '';
    const unit =
      type === 'array' ? (childCount === 1 ? 'item' : 'items') : childCount === 1 ? 'key' : 'keys';
    return { size, sizeText, sizeColor, childCount, unit };
  }, [expandable, showSizes, getSize, value, formatSize, getSizeColor, childCount, type]);

  const safeUrl = useMemo(() => (type === 'str' ? parseSafeHttpUrl(value) : null), [type, value]);

  const valuePreviewInfo = useMemo(() => {
    if (!onPreviewValue || expandable || safeUrl) return null;
    if (type !== 'str' && type !== 'num') return null;
    return detectValuePreview(value);
  }, [onPreviewValue, expandable, safeUrl, type, value]);

  const formattedValue = useMemo(() => {
    if (safeUrl) return '';
    if (expandable) {
      if (isExpanded) {
        return type === 'array' ? '[' : '{';
      }
      return type === 'array' ? '[ … ]' : '{ … }';
    }
    return formatValue(value, type);
  }, [safeUrl, expandable, type, isExpanded, value]);

  const collapsedPreview = useMemo(() => {
    if (!expandable || isExpanded || childCount <= 0) return null;
    if (type === 'array') {
      return `[ ${childCount} ${childCount === 1 ? 'item' : 'items'} ]`;
    }
    return `{ ${childCount} ${childCount === 1 ? 'key' : 'keys'} }`;
  }, [expandable, isExpanded, childCount, type]);

  const handleClick = useCallback(() => {
    onFocusRow?.(row);
    if (expandable && onToggle) {
      onToggle(path);
    }
  }, [expandable, onToggle, path, onFocusRow, row]);

  const handleFocus = useCallback(() => {
    onFocusRow?.(row);
  }, [onFocusRow, row]);

  const handleDoubleClick = useCallback(
    (e) => {
      if (!expandable && onCopy) {
        e.preventDefault();
        e.stopPropagation();
        onCopy({ value });
      }
    },
    [expandable, value, onCopy]
  );

  const handleCopyClick = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      onCopy?.({ value });
    },
    [value, onCopy]
  );

  const handleCopyPathClick = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      const formattedPath = Array.isArray(pathSegments) ? formatJsonPath(pathSegments) : path;
      onCopyPath?.({ path: formattedPath });
    },
    [pathSegments, path, onCopyPath]
  );

  const handlePreviewClick = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!valuePreviewInfo) return;
      const formattedPath = Array.isArray(pathSegments) ? formatJsonPath(pathSegments) : path;
      onPreviewValue?.({ path: formattedPath, value, info: valuePreviewInfo });
    },
    [pathSegments, path, value, valuePreviewInfo, onPreviewValue]
  );

  const handleLinkClick = useCallback((e) => {
    e.stopPropagation();
  }, []);

  const handleActionDoubleClick = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const valueClassName = useMemo(
    () => (expandable ? styles.expandable : styles[type] || ''),
    [expandable, type]
  );
  const keyClassName = useMemo(
    () => classNames(styles.key, expandable ? styles.keyExpandable : styles.keyNonExpandable),
    [expandable]
  );
  const rowClassName = useMemo(
    () =>
      classNames(styles.row, expandable && styles.clickable, isActiveMatch && styles.activeMatch),
    [expandable, isActiveMatch]
  );
  const arrowClassName = useMemo(
    () => classNames(styles.arrow, isExpanded && styles.expanded),
    [isExpanded]
  );

  const guides = useMemo(
    () => Array.from({ length: depth }, (_, i) => <span key={i} className={styles.guide} />),
    [depth]
  );

  const isCopyable = copyableTypes.includes(type) && onCopy;
  const isJsonValue = type === 'object' || type === 'array';
  const copyLabel = isJsonValue ? 'copy json' : 'copy value';

  return (
    <div
      className={rowClassName}
      data-active-match={isActiveMatch ? 'true' : undefined}
      onClick={handleClick}
      onMouseEnter={handleFocus}
      onFocus={handleFocus}
      onDoubleClick={handleDoubleClick}
    >
      <span className={styles.lineNumber}>{lineNumber}</span>
      <span className={styles.content}>
        {guides}
        {expandable && (
          <span className={arrowClassName} aria-hidden="true">
            ▶
          </span>
        )}
        <span className={keyClassName}>
          <HighlightedText text={key} search={keyHighlightSearch} useRegex={useRegex} />
        </span>
        <span className={styles.colon}>:</span>
        <span className={classNames(styles.value, valueClassName)}>
          {safeUrl ? (
            <>
              &quot;
              <a
                className={styles.link}
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleLinkClick}
                onDoubleClick={handleActionDoubleClick}
              >
                <HighlightedText
                  text={safeUrl}
                  search={shouldHighlightValue ? search : ''}
                  useRegex={useRegex}
                />
              </a>
              &quot;
            </>
          ) : (
            <HighlightedText
              text={formattedValue}
              search={shouldHighlightValue ? search : ''}
              useRegex={useRegex}
            />
          )}
        </span>
        {collapsedPreview && <span className={styles.preview}>{collapsedPreview}</span>}
        {sizeInfo && (
          <span className={styles.sizeInfo}>
            {!collapsedPreview && (
              <>
                <span>
                  {sizeInfo.childCount} {sizeInfo.unit}
                </span>
                <span className={styles.separator} aria-hidden="true">
                  ·
                </span>
              </>
            )}
            <span className={sizeInfo.sizeColor}>{sizeInfo.sizeText}</span>
          </span>
        )}
        {(isCopyable || onCopyPath || valuePreviewInfo) && (
          <span className={styles.actions}>
            {valuePreviewInfo && (
              <button
                type="button"
                className={styles.copy}
                onClick={handlePreviewClick}
                onDoubleClick={handleActionDoubleClick}
                aria-label={`Preview ${valuePreviewInfo.label}`}
              >
                <span>preview {valuePreviewInfo.label.toLowerCase()}</span>
              </button>
            )}
            {isCopyable && (
              <button
                type="button"
                className={styles.copy}
                onClick={handleCopyClick}
                onDoubleClick={handleActionDoubleClick}
                aria-label="Copy value"
              >
                <CopyIcon width="11" height="11" className={styles.copyIcon} />
                <span>{copyLabel}</span>
              </button>
            )}
            {onCopyPath && (
              <button
                type="button"
                className={styles.copy}
                onClick={handleCopyPathClick}
                onDoubleClick={handleActionDoubleClick}
                aria-label="Copy path"
              >
                <CopyIcon width="11" height="11" className={styles.copyIcon} />
                <span>copy path</span>
              </button>
            )}
          </span>
        )}
      </span>
    </div>
  );
}

function FlatRow(props) {
  const { lineNumber, row } = props;
  if (row.isClosing) {
    return (
      <ClosingRow lineNumber={lineNumber} depth={row.depth} closingBracket={row.closingBracket} />
    );
  }
  return <FlatDataRow {...props} />;
}

export default memo(FlatRow);
