import PropTypes from 'prop-types';
import React, { useMemo, useState } from 'react';
import HelpCircleIcon from '../icons/HelpCircleIcon';
import InfoIcon from '../icons/InfoIcon';
import SearchIcon from '../icons/SearchIcon';
import { classNames } from '../utils/classNames';
import { formatSize } from '../utils/object';
import * as styles from './ResourcesPanel.module.css';

const SLOW_THRESHOLD_MS = 500;
const CRITICAL_THRESHOLD_MS = 1000;

const CATEGORY_LABELS = {
  'next-chunk': '_next/static',
  'next-data': '_next/data',
  'next-image': '_next/image',
  fetch: 'fetch',
  script: 'script',
  style: 'style',
  font: 'font',
  other: 'other',
};

const CACHE_LABELS = {
  cached: 'CACHE',
  network: 'NET',
  opaque: 'CORS',
};

const CACHE_TITLES = {
  cached: 'Served from local browser cache (disk, memory, or Service Worker — 0 transfer bytes)',
  network: 'Fetched over the network (browser did not serve from local cache)',
  opaque: 'Cross-origin resource without Timing-Allow-Origin header (size hidden by browser)',
};

const CDN_PROVIDER_NAMES = {
  CF: 'Cloudflare',
  'CF-AWS': 'CloudFront',
  Vercel: 'Vercel',
  Next: 'Next.js',
  Fastly: 'Fastly',
  Akamai: 'Akamai',
  CDN: 'CDN',
};

const isCdnHitEntry = (entry) => Boolean(entry?.cdnCache?.isHit);
const isAnyCachedEntry = (entry) => entry?.cacheStatus === 'cached' || isCdnHitEntry(entry);

const formatProtocolBadge = (rawProtocol) => {
  if (typeof rawProtocol !== 'string') return null;
  const trimmed = rawProtocol.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === 'h2') {
    return { label: 'HTTP/2', title: 'Network protocol: HTTP/2 (h2)' };
  }
  if (lower === 'h3' || lower.startsWith('h3-')) {
    return { label: 'HTTP/3', title: `Network protocol: HTTP/3 over QUIC (${trimmed})` };
  }
  if (lower === 'http/1.1') {
    return { label: 'HTTP/1.1', title: 'Network protocol: HTTP/1.1' };
  }
  if (lower === 'http/1.0') {
    return { label: 'HTTP/1.0', title: 'Network protocol: HTTP/1.0' };
  }
  return { label: trimmed, title: `Network protocol: ${trimmed}` };
};

const NEXT_CATEGORIES = new Set(['next-chunk', 'next-data', 'next-image']);

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'next', label: 'Next.js' },
  { id: 'fetch', label: 'Fetch/XHR' },
  { id: 'cached', label: 'Cached' },
  { id: 'slow', label: 'Slow' },
];

const isNextCategory = (category) => NEXT_CATEGORIES.has(category);

const isFetchEntry = (entry) =>
  entry.category === 'fetch' ||
  entry.initiatorType === 'fetch' ||
  entry.initiatorType === 'xmlhttprequest';

const isSlowEntry = (entry) => Boolean(entry.isSlow || entry.duration >= SLOW_THRESHOLD_MS);

const matchesFilter = (entry, filterId) => {
  switch (filterId) {
    case 'next':
      return isNextCategory(entry.category);
    case 'fetch':
      return isFetchEntry(entry);
    case 'cached':
      return isAnyCachedEntry(entry);
    case 'slow':
      return isSlowEntry(entry);
    default:
      return true;
  }
};

const formatDurationMs = (ms) => {
  const num = Number(ms);
  if (!Number.isFinite(num) || num <= 0) return '0 ms';
  if (num < 1) return '< 1 ms';
  return `${Math.round(num)} ms`;
};

const getBarStyle = (startTime, duration, maxEndTime) => {
  if (!Number.isFinite(maxEndTime) || maxEndTime <= 0) {
    return { left: '0%', width: '0%' };
  }

  const leftPct = Math.min(100, Math.max(0, (startTime / maxEndTime) * 100));
  const rawWidthPct = Math.max(0, (duration / maxEndTime) * 100);
  const widthPct = Math.min(100 - leftPct, rawWidthPct);

  return {
    left: `${leftPct.toFixed(2)}%`,
    width: `${widthPct.toFixed(2)}%`,
  };
};

function ResourcesPanel({ resources, onOpenGuide }) {
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const entries = useMemo(
    () => (Array.isArray(resources?.entries) ? resources.entries : []),
    [resources]
  );

  const filterCounts = useMemo(() => {
    const counts = { all: entries.length, next: 0, fetch: 0, cached: 0, slow: 0 };
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (isNextCategory(entry.category)) counts.next += 1;
      if (isFetchEntry(entry)) counts.fetch += 1;
      if (isAnyCachedEntry(entry)) counts.cached += 1;
      if (isSlowEntry(entry)) counts.slow += 1;
    }
    return counts;
  }, [entries]);

  const opaqueCount = useMemo(
    () => entries.filter((entry) => entry.cacheStatus === 'opaque').length,
    [entries]
  );

  const hasCriticalSlow = useMemo(
    () => entries.some((entry) => entry.duration >= CRITICAL_THRESHOLD_MS),
    [entries]
  );

  const filteredEntries = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (!matchesFilter(entry, activeFilter)) return false;
      if (!normalizedQuery) return true;
      const pathname = (entry.pathname || '').toLowerCase();
      const url = (entry.url || '').toLowerCase();
      return pathname.includes(normalizedQuery) || url.includes(normalizedQuery);
    });
  }, [entries, activeFilter, searchQuery]);

  if (!resources || entries.length === 0) {
    return (
      <div className={styles.panel} aria-label="Network Resources">
        <section className={styles['empty-state']}>
          <div className={styles['summary-top']}>
            <h3 className={styles['empty-title']}>
              {!resources ? 'No resource timing data available' : 'No network resources recorded'}
            </h3>
            {onOpenGuide && (
              <button
                type="button"
                className={styles['help-btn']}
                onClick={() => onOpenGuide('guide-network')}
                aria-label="Learn about Network Waterfall"
                title="Open Network Waterfall in Guide"
              >
                <HelpCircleIcon width="13" height="13" />
              </button>
            )}
          </div>
          <p className={styles['empty-detail']}>
            {!resources
              ? 'Refresh the page snapshot to passively capture PerformanceResourceTiming entries.'
              : 'The browser did not report any PerformanceResourceTiming entries for this page.'}
          </p>
        </section>
      </div>
    );
  }

  const totalCount =
    typeof resources.totalCount === 'number' ? resources.totalCount : entries.length;
  const totalTransferBytes =
    typeof resources.totalTransferBytes === 'number' ? resources.totalTransferBytes : 0;
  const totalDecodedBytes =
    typeof resources.totalDecodedBytes === 'number' ? resources.totalDecodedBytes : 0;
  const cachedCount =
    typeof resources.cachedCount === 'number'
      ? resources.cachedCount
      : entries.filter((entry) => entry.cacheStatus === 'cached').length;
  const cdnHitCount =
    typeof resources.cdnHitCount === 'number'
      ? resources.cdnHitCount
      : entries.filter(isCdnHitEntry).length;
  const anyCachedCount = filterCounts.cached;
  const slowCount =
    typeof resources.slowCount === 'number' ? resources.slowCount : filterCounts.slow;
  const maxEndTime = typeof resources.maxEndTime === 'number' ? resources.maxEndTime : 0;

  const measurableCount = Math.max(0, totalCount - opaqueCount);
  const useMeasurableDenominator = cdnHitCount === 0 && opaqueCount > 0;
  const cacheHitPercent = useMeasurableDenominator
    ? measurableCount > 0
      ? Math.round((cachedCount / measurableCount) * 100)
      : null
    : totalCount > 0
      ? Math.round((anyCachedCount / totalCount) * 100)
      : 0;

  const summaryCardTone = hasCriticalSlow
    ? styles['summary-card-critical']
    : slowCount > 0
      ? styles['summary-card-warn']
      : '';

  const slowValueTone = hasCriticalSlow
    ? styles['metric-value-critical']
    : slowCount > 0
      ? styles['metric-value-warn']
      : styles['metric-value-ok'];

  return (
    <div className={styles.panel} aria-label="Network Resources">
      <section className={classNames(styles['summary-card'], summaryCardTone)}>
        <div className={styles['summary-top']}>
          <div className={styles['summary-headline']}>
            <span className={styles['summary-title']}>
              {totalCount} {totalCount === 1 ? 'resource' : 'resources'} captured
            </span>
            <span className={styles['summary-sub']}>
              Passive PerformanceResourceTiming waterfall (timeline {formatDurationMs(maxEndTime)})
            </span>
          </div>

          {onOpenGuide && (
            <button
              type="button"
              className={styles['help-btn']}
              onClick={() => onOpenGuide('guide-network')}
              aria-label="Learn about Network Waterfall"
              title="Open Network Waterfall in Guide"
            >
              <HelpCircleIcon width="13" height="13" />
            </button>
          )}
        </div>

        <div className={styles['metrics-grid']}>
          <div className={styles['metric-tile']}>
            <span className={styles['metric-label']}>Resources</span>
            <span className={styles['metric-value']}>{totalCount}</span>
            <span className={styles['metric-hint']}>{filterCounts.next} Next.js assets</span>
          </div>

          <div className={styles['metric-tile']}>
            <span className={styles['metric-label']}>Transferred</span>
            <span className={styles['metric-value']}>{formatSize(totalTransferBytes)}</span>
            <span className={styles['metric-hint']}>{formatSize(totalDecodedBytes)} decoded</span>
          </div>

          <div
            className={styles['metric-tile']}
            title={
              cdnHitCount > 0
                ? 'Resources served from local browser cache or CDN edge cache (via Server-Timing)'
                : useMeasurableDenominator
                  ? `Local browser cache across ${measurableCount} measurable resources (${opaqueCount} cross-origin resources hidden by CORS)`
                  : 'Local browser cache only (disk/memory/SW). CDN edge hits appear when resources expose Server-Timing headers.'
            }
          >
            <span className={styles['metric-label']}>
              {cdnHitCount > 0 ? 'Cache HIT' : 'Browser Cache'}
            </span>
            <span
              className={classNames(
                styles['metric-value'],
                cacheHitPercent > 0 && styles['metric-value-ok']
              )}
            >
              {cacheHitPercent === null ? '—' : `${cacheHitPercent}%`}
            </span>
            <span className={styles['metric-hint']}>
              {cdnHitCount > 0
                ? `${cachedCount} browser · ${cdnHitCount} CDN`
                : useMeasurableDenominator
                  ? `${cachedCount}/${measurableCount} measurable`
                  : `${cachedCount}/${totalCount} cached`}
            </span>
          </div>

          <div className={styles['metric-tile']}>
            <span className={styles['metric-label']}>Slow (≥ 500 ms)</span>
            <span className={classNames(styles['metric-value'], slowValueTone)}>{slowCount}</span>
            <span className={styles['metric-hint']}>
              {slowCount === 0 ? 'All within budget' : 'Needs attention'}
            </span>
          </div>
        </div>
      </section>

      <section className={styles.controls}>
        <div className={styles['filter-group']} role="group" aria-label="Filter resources">
          {FILTERS.map((filter) => {
            const isActive = activeFilter === filter.id;
            return (
              <button
                key={filter.id}
                type="button"
                aria-pressed={isActive}
                className={classNames(
                  styles['filter-btn'],
                  isActive && styles['filter-btn-active']
                )}
                onClick={() => setActiveFilter(filter.id)}
              >
                <span>{filter.label}</span>
                <span className={styles['filter-count']}>{filterCounts[filter.id]}</span>
              </button>
            );
          })}
        </div>

        <div className={styles['search-wrap']}>
          <SearchIcon width="12" height="12" className={styles['search-icon']} aria-hidden="true" />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Filter by URL or pathname..."
            aria-label="Filter resources by URL or pathname"
            className={styles['search-input']}
          />
          {searchQuery && (
            <button
              type="button"
              className={styles['clear-btn']}
              onClick={() => setSearchQuery('')}
              aria-label="Clear resource search"
            >
              ×
            </button>
          )}
        </div>
      </section>

      {opaqueCount > 0 && (
        <div className={styles['opaque-note']} role="note">
          <InfoIcon
            width="13"
            height="13"
            className={styles['opaque-note-icon']}
            aria-hidden="true"
          />
          <span>
            {opaqueCount} cross-origin {opaqueCount === 1 ? 'resource lacks' : 'resources lack'} a{' '}
            <code>Timing-Allow-Origin</code> header (<code>CORS</code>), so the browser hides{' '}
            {opaqueCount === 1 ? 'its' : 'their'} transfer size &amp; cache headers.
          </span>
        </div>
      )}

      <section className={styles['waterfall-section']} aria-label="Resource waterfall">
        <div className={styles['axis-header']} aria-hidden="true">
          <span>0 ms</span>
          {maxEndTime > 0 && <span>{formatDurationMs(maxEndTime / 2)}</span>}
          <span>{formatDurationMs(maxEndTime)}</span>
        </div>

        {filteredEntries.length === 0 ? (
          <div className={styles['no-matches']}>
            <span>No resources match the current filter.</span>
            <button
              type="button"
              className={styles['reset-btn']}
              onClick={() => {
                setActiveFilter('all');
                setSearchQuery('');
              }}
            >
              Reset filters
            </button>
          </div>
        ) : (
          <ul className={styles.list}>
            {filteredEntries.map((entry) => {
              const isCritical = entry.duration >= CRITICAL_THRESHOLD_MS;
              const isSlow = isSlowEntry(entry);
              const isNext = isNextCategory(entry.category);
              const categoryLabel = CATEGORY_LABELS[entry.category] || entry.category || 'other';
              const cacheLabel = CACHE_LABELS[entry.cacheStatus] || 'NET';
              const barStyle = getBarStyle(entry.startTime, entry.duration, maxEndTime);

              const rowToneClass = isCritical
                ? styles['row-critical']
                : isSlow
                  ? styles['row-warn']
                  : isNext
                    ? styles['row-next']
                    : '';

              const durationToneClass = isCritical
                ? styles['row-duration-critical']
                : isSlow
                  ? styles['row-duration-warn']
                  : '';

              const barToneClass = isCritical
                ? styles['waterfall-bar-critical']
                : isSlow
                  ? styles['waterfall-bar-warn']
                  : isAnyCachedEntry(entry)
                    ? styles['waterfall-bar-cached']
                    : isNext
                      ? styles['waterfall-bar-next']
                      : '';

              const categoryToneClass = isNext
                ? styles['badge-next']
                : entry.category === 'fetch'
                  ? styles['badge-fetch']
                  : '';

              const cacheToneClass =
                entry.cacheStatus === 'cached'
                  ? styles['badge-cached']
                  : entry.cacheStatus === 'opaque'
                    ? styles['badge-opaque']
                    : styles['badge-network'];

              const sizeDisplay =
                entry.cacheStatus === 'opaque' ? '—' : formatSize(entry.transferSize);
              const sizeTitle =
                entry.cacheStatus === 'opaque'
                  ? 'Transfer size hidden by cross-origin policy (no Timing-Allow-Origin)'
                  : entry.cacheStatus === 'cached' && entry.decodedBodySize > 0
                    ? `Served from cache (${formatSize(entry.decodedBodySize)} decoded)`
                    : `Transferred: ${formatSize(entry.transferSize)} · Decoded: ${formatSize(entry.decodedBodySize)}`;

              const barTitle = `Start: ${formatDurationMs(entry.startTime)} · Duration: ${formatDurationMs(entry.duration)}${entry.ttfb > 0 ? ` · TTFB: ${formatDurationMs(entry.ttfb)}` : ''}`;

              const protocolBadge = formatProtocolBadge(entry.protocol);
              const cacheTitle = CACHE_TITLES[entry.cacheStatus] || CACHE_TITLES.network;
              const cdnCache = entry.cdnCache || null;
              const cdnProviderName = cdnCache
                ? CDN_PROVIDER_NAMES[cdnCache.provider] || cdnCache.provider
                : '';
              const cdnToneClass = cdnCache
                ? cdnCache.isHit
                  ? styles['badge-cached']
                  : cdnCache.status === 'MISS' || cdnCache.status === 'EXPIRED'
                    ? styles['badge-cdn-miss']
                    : styles['badge-opaque']
                : '';

              return (
                <li key={entry.id} className={classNames(styles.row, rowToneClass)}>
                  <div className={styles['row-top']}>
                    <span className={styles['row-path']} title={entry.url}>
                      {entry.pathname}
                    </span>
                    <span className={styles['row-numbers']}>
                      <span className={styles['row-size']} title={sizeTitle}>
                        {sizeDisplay}
                      </span>
                      <span className={classNames(styles['row-duration'], durationToneClass)}>
                        {formatDurationMs(entry.duration)}
                      </span>
                    </span>
                  </div>

                  <div className={styles['row-badges']}>
                    <span className={classNames(styles.badge, categoryToneClass)}>
                      {categoryLabel}
                    </span>
                    <span className={classNames(styles.badge, cacheToneClass)} title={cacheTitle}>
                      {cacheLabel}
                    </span>
                    {cdnCache && (
                      <span
                        className={classNames(styles.badge, cdnToneClass)}
                        title={`${cdnProviderName} Edge Cache: ${cdnCache.status} (via Server-Timing: ${cdnCache.rawName})`}
                      >
                        {cdnCache.provider} {cdnCache.status}
                      </span>
                    )}
                    {protocolBadge && (
                      <span
                        className={classNames(styles.badge, styles['badge-protocol'])}
                        title={protocolBadge.title}
                      >
                        {protocolBadge.label}
                      </span>
                    )}
                  </div>

                  <div className={styles['waterfall-track']} title={barTitle}>
                    <div
                      className={classNames(styles['waterfall-bar'], barToneClass)}
                      style={barStyle}
                      data-testid="waterfall-bar"
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

ResourcesPanel.propTypes = {
  resources: PropTypes.shape({
    totalCount: PropTypes.number.isRequired,
    totalTransferBytes: PropTypes.number.isRequired,
    totalDecodedBytes: PropTypes.number.isRequired,
    cachedCount: PropTypes.number.isRequired,
    cdnHitCount: PropTypes.number,
    cdnReportedCount: PropTypes.number,
    slowCount: PropTypes.number.isRequired,
    maxEndTime: PropTypes.number.isRequired,
    entries: PropTypes.arrayOf(
      PropTypes.shape({
        id: PropTypes.string.isRequired,
        url: PropTypes.string.isRequired,
        pathname: PropTypes.string.isRequired,
        category: PropTypes.string.isRequired,
        initiatorType: PropTypes.string.isRequired,
        startTime: PropTypes.number.isRequired,
        duration: PropTypes.number.isRequired,
        ttfb: PropTypes.number.isRequired,
        transferSize: PropTypes.number.isRequired,
        decodedBodySize: PropTypes.number.isRequired,
        cacheStatus: PropTypes.oneOf(['cached', 'network', 'opaque']).isRequired,
        cdnCache: PropTypes.shape({
          provider: PropTypes.string.isRequired,
          status: PropTypes.string.isRequired,
          isHit: PropTypes.bool.isRequired,
          rawName: PropTypes.string.isRequired,
        }),
        protocol: PropTypes.string.isRequired,
        isSlow: PropTypes.bool.isRequired,
      })
    ).isRequired,
  }),
  onOpenGuide: PropTypes.func,
};

export default ResourcesPanel;
