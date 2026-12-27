import React, { useMemo, useRef, useState } from 'react';
import CheckIcon from '../icons/CheckIcon';
import HelpCircleIcon from '../icons/HelpCircleIcon';
import PinIcon from '../icons/PinIcon';
import { classNames } from '../utils/classNames';
import { MAX_DIFF_ITEMS } from '../utils/snapshotDiff';
import * as styles from './DiffPanel.module.css';

const SIZE_CRITICAL_DELTA_BYTES = 32000;
const MAX_IMPORT_JSON_BYTES = 25 * 1024 * 1024;

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'added', label: 'Added' },
  { id: 'changed', label: 'Changed' },
  { id: 'removed', label: 'Removed' },
];

const KIND_SYMBOL = {
  added: '+',
  changed: '~',
  removed: '-',
};

const KIND_LABEL = {
  added: 'Added',
  changed: 'Changed',
  removed: 'Removed',
};

const formatBytesCompact = (bytes) => {
  const abs = Math.abs(Number(bytes) || 0);
  if (abs < 1000) return `${Math.round(abs)} B`;
  if (abs < 1000000) return `${(abs / 1000).toFixed(1)} KB`;
  return `${(abs / 1000000).toFixed(2)} MB`;
};

const formatSignedDelta = (bytesDelta) => {
  const num = Number(bytesDelta) || 0;
  if (num === 0) return '0 B';
  const sign = num > 0 ? '+' : '-';
  return `${sign}${formatBytesCompact(num)}`;
};

const getSizeDeltaTone = (sizeDelta) => {
  if (sizeDelta > SIZE_CRITICAL_DELTA_BYTES) return 'critical';
  if (sizeDelta > 0) return 'warn';
  if (sizeDelta < 0) return 'primary';
  return 'muted';
};

const formatTimestamp = (timestamp) => {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return null;
  try {
    return new Date(timestamp).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return null;
  }
};

const formatUrlPath = (url) => {
  if (typeof url !== 'string' || !url.trim()) return null;
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}` || '/';
  } catch {
    return url;
  }
};

function DiffPanel({
  diffResult = null,
  baselineMeta = null,
  currentMeta = null,
  isPinned = false,
  snapshotHistory = [],
  activeBaselineId = null,
  onPinBaseline,
  onClearBaseline,
  onSelectBaselineSnapshot,
  onImportBaselineJson,
  onSelectHotspot,
  onOpenGuide,
}) {
  const [activeFilter, setActiveFilter] = useState('all');
  const [importError, setImportError] = useState(null);
  const filterRefs = useRef({});
  const fileInputRef = useRef(null);

  const handleImportButtonClick = () => {
    setImportError(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !onImportBaselineJson) return;

    if (file.size > MAX_IMPORT_JSON_BYTES) {
      setImportError('File exceeds 25 MB limit.');
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (parsed === null || typeof parsed !== 'object') {
        setImportError('Imported JSON must be an object or array.');
        return;
      }
      setImportError(null);
      onImportBaselineJson(parsed, file.name || 'imported.json');
    } catch {
      setImportError('Invalid JSON file. Please select a valid Next.js payload export.');
    }
  };

  const handleHistorySelect = (event) => {
    const selectedId = event.target.value;
    if (!selectedId || !onSelectBaselineSnapshot) return;
    const match = snapshotHistory.find((entry) => entry.id === selectedId);
    if (match) {
      onSelectBaselineSnapshot(match);
    }
  };

  const renderHistorySelector = () => {
    if (!onSelectBaselineSnapshot || snapshotHistory.length < 2) return null;
    return (
      <div className={styles['history-row']}>
        <label className={styles['history-label']} htmlFor="diff-baseline-select">
          History
        </label>
        <select
          id="diff-baseline-select"
          aria-label="Compare against snapshot"
          className={styles['history-select']}
          value={activeBaselineId || ''}
          onChange={handleHistorySelect}
        >
          <option value="" disabled>
            Select a session snapshot…
          </option>
          {snapshotHistory.map((snap) => {
            const path = formatUrlPath(snap.url) || snap.label;
            const time = formatTimestamp(snap.timestamp);
            const sizeLabel = formatBytesCompact(snap.size);
            return (
              <option key={snap.id} value={snap.id}>
                {path} {time ? `(${time})` : ''} · {sizeLabel}
              </option>
            );
          })}
        </select>
      </div>
    );
  };

  const fileInputNode = onImportBaselineJson ? (
    <input
      ref={fileInputRef}
      type="file"
      accept=".json,application/json"
      className={styles['file-input']}
      aria-label="Import baseline JSON file"
      onChange={handleFileChange}
    />
  ) : null;

  const items = useMemo(
    () => (Array.isArray(diffResult?.items) ? diffResult.items : []),
    [diffResult]
  );

  const counts = useMemo(
    () => ({
      added: diffResult?.counts?.added || 0,
      changed: diffResult?.counts?.changed || 0,
      removed: diffResult?.counts?.removed || 0,
    }),
    [diffResult]
  );

  const filteredItems = useMemo(() => {
    if (activeFilter === 'all') return items;
    return items.filter((item) => item.kind === activeFilter);
  }, [items, activeFilter]);

  const handleFilterKeyDown = (event) => {
    const currentIndex = FILTERS.findIndex((f) => f.id === activeFilter);
    let nextIndex = -1;

    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % FILTERS.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + FILTERS.length) % FILTERS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = FILTERS.length - 1;
    }

    if (nextIndex !== -1) {
      event.preventDefault();
      const nextFilter = FILTERS[nextIndex].id;
      setActiveFilter(nextFilter);
      filterRefs.current[nextFilter]?.focus();
    }
  };

  if (!diffResult) {
    return (
      <div className={styles['diff-panel']} aria-label="Snapshot Diff">
        <section className={styles['empty-card']}>
          <div className={styles['empty-header']}>
            <h3 className={styles['empty-title']}>No baseline to compare yet</h3>
            {onOpenGuide && (
              <button
                type="button"
                className={styles['help-btn']}
                onClick={() => onOpenGuide('guide-diff')}
                aria-label="Learn about Snapshot Diff"
                title="Open Snapshot Diff in Guide"
              >
                <HelpCircleIcon width="13" height="13" />
              </button>
            )}
          </div>
          <p className={styles['empty-description']}>
            Refresh the inspected page to automatically compare against the previous snapshot, pin
            the current snapshot before navigating, or import a <code>.json</code> file previously
            exported from Tools → Export JSON (e.g., to compare production vs staging).
          </p>
          <div className={styles['empty-actions']}>
            <button
              type="button"
              className={classNames(styles['action-btn'], styles['action-btn-primary'])}
              onClick={onPinBaseline}
              disabled={!onPinBaseline}
            >
              <PinIcon width="13" height="13" />
              <span>Pin current as baseline</span>
            </button>
            {onImportBaselineJson && (
              <button
                type="button"
                className={styles['action-btn']}
                onClick={handleImportButtonClick}
                title="Upload a .json snapshot previously exported via Tools → Export JSON"
              >
                <span>Import .json</span>
              </button>
            )}
          </div>
          {renderHistorySelector()}
          {importError && (
            <p className={styles['import-error']} role="alert">
              {importError}
            </p>
          )}
          {fileInputNode}
        </section>
      </div>
    );
  }

  const sizeDelta = Number(diffResult.sizeDelta) || 0;
  const beforeSize = Number(diffResult.beforeSize) || 0;
  const afterSize = Number(diffResult.afterSize) || 0;
  const deltaTone = getSizeDeltaTone(sizeDelta);
  const baselineLabel = baselineMeta?.label || (isPinned ? 'Pinned baseline' : 'Previous refresh');
  const baselineTime = formatTimestamp(baselineMeta?.timestamp);
  const currentTime = formatTimestamp(currentMeta?.timestamp);
  const baselinePath = formatUrlPath(baselineMeta?.url);
  const currentPath = formatUrlPath(currentMeta?.url);
  const showRouteChange = Boolean(baselinePath && currentPath && baselinePath !== currentPath);

  const filterCountById = {
    all: counts.added + counts.changed + counts.removed,
    added: counts.added,
    changed: counts.changed,
    removed: counts.removed,
  };

  return (
    <div className={styles['diff-panel']} aria-label="Snapshot Diff">
      <section className={classNames(styles['summary-card'], styles[`summary-card-${deltaTone}`])}>
        <div className={styles['summary-top']}>
          <div className={styles['summary-headline']}>
            <div className={styles['delta-row']}>
              <span
                className={classNames(styles['size-delta'], styles[`size-delta-${deltaTone}`])}
                data-tone={deltaTone}
              >
                {formatSignedDelta(sizeDelta)}
              </span>
              <span className={styles['size-range']}>
                {formatBytesCompact(beforeSize)} → {formatBytesCompact(afterSize)}
              </span>
            </div>

            <div className={styles['baseline-row']}>
              <span
                className={classNames(
                  styles['baseline-badge'],
                  isPinned && styles['baseline-badge-pinned']
                )}
              >
                {isPinned && <PinIcon width="11" height="11" filled />}
                <span>{baselineLabel}</span>
              </span>
              {baselineTime && (
                <span className={styles['baseline-time']}>
                  {currentTime ? `${baselineTime} → ${currentTime}` : baselineTime}
                </span>
              )}
            </div>

            {showRouteChange && (
              <span className={styles['route-change']}>
                {baselinePath} → {currentPath}
              </span>
            )}
          </div>

          {onOpenGuide && (
            <button
              type="button"
              className={styles['help-btn']}
              onClick={() => onOpenGuide('guide-diff')}
              aria-label="Learn about Snapshot Diff"
              title="Open Snapshot Diff in Guide"
            >
              <HelpCircleIcon width="13" height="13" />
            </button>
          )}
        </div>

        <div className={styles['summary-footer']}>
          <div className={styles['count-pills']}>
            {!diffResult.hasChanges ? (
              <span className={classNames(styles.pill, styles['pill-muted'])}>
                <CheckIcon width="11" height="11" aria-hidden="true" />
                <span>No changes</span>
              </span>
            ) : (
              <>
                <span className={classNames(styles.pill, styles['pill-added'])}>
                  +{counts.added} added
                </span>
                <span className={classNames(styles.pill, styles['pill-changed'])}>
                  ~{counts.changed} changed
                </span>
                <span className={classNames(styles.pill, styles['pill-removed'])}>
                  -{counts.removed} removed
                </span>
              </>
            )}
          </div>

          <div className={styles['summary-controls']}>
            {onPinBaseline && (
              <button
                type="button"
                className={styles['action-btn']}
                onClick={onPinBaseline}
                title={
                  isPinned
                    ? 'Update pinned baseline to current snapshot'
                    : 'Pin current snapshot as baseline'
                }
              >
                <PinIcon width="12" height="12" filled={isPinned} />
                <span>Pin current</span>
              </button>
            )}
            {onImportBaselineJson && (
              <button
                type="button"
                className={styles['action-btn']}
                onClick={handleImportButtonClick}
                title="Upload a .json snapshot previously exported via Tools → Export JSON"
              >
                <span>Import .json</span>
              </button>
            )}
            {onClearBaseline && (
              <button
                type="button"
                className={classNames(styles['action-btn'], styles['action-btn-subtle'])}
                onClick={onClearBaseline}
                title="Clear baseline comparison"
              >
                Clear
              </button>
            )}
          </div>
        </div>
        {renderHistorySelector()}
        {importError && (
          <p className={styles['import-error']} role="alert">
            {importError}
          </p>
        )}
        {fileInputNode}
      </section>

      {items.length > 0 && (
        <div
          className={styles['filter-bar']}
          role="group"
          aria-label="Filter diff items"
          onKeyDown={handleFilterKeyDown}
        >
          {FILTERS.map((filter) => {
            const isActive = activeFilter === filter.id;
            return (
              <button
                key={filter.id}
                ref={(el) => {
                  filterRefs.current[filter.id] = el;
                }}
                type="button"
                aria-pressed={isActive}
                className={classNames(
                  styles['filter-btn'],
                  isActive && styles['filter-btn-active']
                )}
                onClick={() => setActiveFilter(filter.id)}
              >
                <span>{filter.label}</span>
                <span className={styles['filter-count']}>{filterCountById[filter.id]}</span>
              </button>
            );
          })}
        </div>
      )}

      {diffResult.truncated && (
        <p className={styles['truncated-notice']} role="status">
          Showing top {items.length} changes by size impact (truncated at {MAX_DIFF_ITEMS} items).
        </p>
      )}

      {!diffResult.hasChanges || items.length === 0 ? (
        <div className={styles['no-changes-card']}>
          No structural or value changes detected between snapshots.
        </div>
      ) : filteredItems.length === 0 ? (
        <div className={styles['no-changes-card']}>No {activeFilter} items in this diff.</div>
      ) : (
        <ul className={styles['diff-list']}>
          {filteredItems.map((item, idx) => {
            const kind = item.kind || 'changed';
            const isClickable = kind !== 'removed' && Boolean(item.hotspot);
            const displayPath = item.label || item.path;
            const bytesDelta = Number(item.bytesDelta) || 0;
            const bytesTone = bytesDelta > 0 ? 'positive' : bytesDelta < 0 ? 'negative' : 'zero';

            const cardContent = (
              <>
                <div className={styles['diff-card-top']}>
                  <span className={styles['diff-path-group']}>
                    <span
                      className={classNames(styles['kind-badge'], styles[`kind-badge-${kind}`])}
                      title={KIND_LABEL[kind] || 'Changed'}
                      aria-hidden="true"
                    >
                      {KIND_SYMBOL[kind] || '~'}
                    </span>
                    <span className={styles['diff-path']} title={item.path}>
                      {displayPath}
                    </span>
                  </span>

                  <span
                    className={classNames(styles['diff-bytes'], styles[`diff-bytes-${bytesTone}`])}
                  >
                    {formatSignedDelta(bytesDelta)}
                  </span>
                </div>

                {(item.beforePreview !== null || item.afterPreview !== null) && (
                  <div className={styles['diff-preview']}>
                    {kind === 'added' ? (
                      <span className={styles['preview-after-added']}>{item.afterPreview}</span>
                    ) : kind === 'removed' ? (
                      <span className={styles['preview-before-removed']}>{item.beforePreview}</span>
                    ) : (
                      <>
                        <span className={styles['preview-before']}>{item.beforePreview}</span>
                        <span className={styles['preview-arrow']} aria-hidden="true">
                          →
                        </span>
                        <span className={styles['preview-after']}>{item.afterPreview}</span>
                      </>
                    )}
                  </div>
                )}

                <div className={styles['diff-card-footer']}>
                  {isClickable ? (
                    <span className={styles['jump-hint']}>Jump to {item.path} →</span>
                  ) : (
                    <span className={styles['removed-note']}>Removed from current snapshot</span>
                  )}
                </div>
              </>
            );

            const cardClasses = classNames(
              styles['diff-card'],
              styles[`diff-card-${kind}`],
              isClickable && styles['diff-card-clickable']
            );

            return (
              <li key={`${kind}-${item.path}-${idx}`}>
                {isClickable ? (
                  <button
                    type="button"
                    className={cardClasses}
                    onClick={() => onSelectHotspot?.(item.hotspot)}
                    title={`Inspect ${displayPath}`}
                  >
                    {cardContent}
                  </button>
                ) : (
                  <div className={cardClasses}>{cardContent}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default DiffPanel;
