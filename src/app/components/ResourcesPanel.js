import React, { useMemo, useRef, useState } from 'react';
import CopyIcon from '../icons/CopyIcon';
import HelpCircleIcon from '../icons/HelpCircleIcon';
import InfoIcon from '../icons/InfoIcon';
import SearchIcon from '../icons/SearchIcon';
import { classNames } from '../utils/classNames';
import { copyToClipboard } from '../utils/copy';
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

const LIVE_KIND_LABELS = {
  'server-action': 'Server Action',
  'rsc-navigation': 'RSC Nav',
  'rsc-prefetch': 'RSC Prefetch',
};

const formatLiveActionId = (id) => {
  if (typeof id !== 'string' || !id) return '';
  if (id.length <= 18) return id;
  return `${id.slice(0, 10)}…${id.slice(-6)}`;
};

const formatActionTriggerLabel = (action) => {
  if (!action) return null;
  if (action.name) return action.name;
  if (action.component && action.propName) {
    const shortComponent = action.component.split('/').pop() || action.component;
    return `${shortComponent} → ${action.propName}`;
  }
  if (action.submitLabel) {
    return `Form "${action.submitLabel}"`;
  }
  if (action.formSelector) {
    return action.formSelector;
  }
  if (action.component) {
    return action.component.split('/').pop() || action.component;
  }
  return null;
};

const formatEventTime = (timestamp) => {
  const num = Number(timestamp);
  if (!Number.isFinite(num) || num <= 0) return null;
  try {
    const date = new Date(num);
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  } catch {
    return null;
  }
};

const formatRevalidationBadge = (revalidation) => {
  if (!revalidation?.revalidated) return null;
  const parts = [];
  if (Array.isArray(revalidation.paths) && revalidation.paths.length > 0) {
    parts.push(
      revalidation.paths.length === 1
        ? revalidation.paths[0]
        : `${revalidation.paths[0]} +${revalidation.paths.length - 1}`
    );
  }
  if (revalidation.tagRevalidated) parts.push('tag');
  if (revalidation.cookieRevalidated) parts.push('cookie');
  return parts.length > 0 ? `Revalidated: ${parts.join(', ')}` : 'Revalidated';
};

function ServerActionsSection({
  liveEvents,
  declaredServerActions = [],
  onClearLiveEvents,
  onSelectHotspot,
  onOpenGuide,
}) {
  const [liveFilter, setLiveFilter] = useState('all');
  const [copiedId, setCopiedId] = useState(null);
  const copyTimerRef = useRef(null);

  React.useEffect(() => () => clearTimeout(copyTimerRef.current), []);

  const events = useMemo(() => (Array.isArray(liveEvents) ? liveEvents : []), [liveEvents]);
  const declared = useMemo(
    () => (Array.isArray(declaredServerActions) ? declaredServerActions : []),
    [declaredServerActions]
  );

  const summaryStats = useMemo(() => {
    let actionCount = 0;
    let rscCount = 0;
    let errorCount = 0;
    let redirectCount = 0;
    let revalidatedCount = 0;
    let completedCount = 0;
    let totalDurationMs = 0;
    let maxDurationMs = 0;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev) continue;
      if (ev.kind === 'server-action') actionCount += 1;
      else rscCount += 1;
      if (ev.status === 'error' || (typeof ev.statusCode === 'number' && ev.statusCode >= 400)) {
        errorCount += 1;
      }
      if (ev.redirect?.target || ev.responseHeaders?.['x-action-redirect']) {
        redirectCount += 1;
      }
      if (ev.revalidation?.revalidated || ev.responseHeaders?.['x-action-revalidated']) {
        revalidatedCount += 1;
      }
      if (typeof ev.durationMs === 'number' && Number.isFinite(ev.durationMs)) {
        completedCount += 1;
        totalDurationMs += ev.durationMs;
        if (ev.durationMs > maxDurationMs) maxDurationMs = ev.durationMs;
      }
    }

    let flightDeclaredCount = 0;
    let formDeclaredCount = 0;
    for (let i = 0; i < declared.length; i++) {
      const src = declared[i]?.source;
      if (src === 'form') formDeclaredCount += 1;
      else if (src === 'flight+form') {
        flightDeclaredCount += 1;
        formDeclaredCount += 1;
      } else {
        flightDeclaredCount += 1;
      }
    }

    return {
      actionCount,
      rscCount,
      errorCount,
      redirectCount,
      revalidatedCount,
      completedCount,
      avgDurationMs: completedCount > 0 ? Math.round(totalDurationMs / completedCount) : null,
      maxDurationMs,
      flightDeclaredCount,
      formDeclaredCount,
    };
  }, [events, declared]);

  const declaredByActionId = useMemo(() => {
    const map = new Map();
    for (let i = 0; i < declared.length; i++) {
      if (declared[i]?.id) {
        map.set(declared[i].id, declared[i]);
      }
    }
    return map;
  }, [declared]);

  const liveStatsByActionId = useMemo(() => {
    const map = new Map();
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev?.kind !== 'server-action' || !ev.actionId) continue;
      const existing = map.get(ev.actionId);
      const dur =
        typeof ev.durationMs === 'number' && Number.isFinite(ev.durationMs) ? ev.durationMs : null;
      if (!existing) {
        map.set(ev.actionId, {
          count: 1,
          lastDurationMs: dur,
          totalDurationMs: dur ?? 0,
          measuredCount: dur !== null ? 1 : 0,
        });
      } else {
        existing.count += 1;
        if (dur !== null) {
          existing.totalDurationMs += dur;
          existing.measuredCount += 1;
        }
      }
    }
    return map;
  }, [events]);

  const filteredLive = useMemo(() => {
    if (liveFilter === 'actions') return events.filter((e) => e.kind === 'server-action');
    if (liveFilter === 'rsc') return events.filter((e) => e.kind !== 'server-action');
    if (liveFilter === 'errors') {
      return events.filter(
        (e) => e.status === 'error' || (typeof e.statusCode === 'number' && e.statusCode >= 400)
      );
    }
    return events;
  }, [events, liveFilter]);

  const handleCopyActionId = async (event, id) => {
    event.preventDefault();
    event.stopPropagation();
    await copyToClipboard(id);
    setCopiedId(id);
    clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedId(null), 1500);
  };

  const latencyToneClass =
    summaryStats.avgDurationMs === null
      ? ''
      : summaryStats.avgDurationMs >= CRITICAL_THRESHOLD_MS
        ? styles['metric-value-critical']
        : summaryStats.avgDurationMs >= SLOW_THRESHOLD_MS
          ? styles['metric-value-warn']
          : styles['metric-value-ok'];

  return (
    <div className={styles['actions-panel']} aria-label="Live Server Actions and RSC">
      <section
        className={classNames(
          styles['summary-card'],
          summaryStats.errorCount > 0 && styles['summary-card-critical']
        )}
      >
        <div className={styles['summary-top']}>
          <div className={styles['summary-headline']}>
            <div className={styles['live-title-group']}>
              <span className={styles['live-dot']} aria-hidden="true" />
              <h3 className={styles['live-title']}>Live Server Actions &amp; RSC</h3>
              {events.length > 0 && <span className={styles['live-count']}>{events.length}</span>}
            </div>
            <span className={styles['summary-sub']}>
              Read-only browser network observer + RSC <code>$F</code> &amp; progressive forms
            </span>
          </div>
          <div className={styles['live-header-actions']}>
            {events.length > 0 && onClearLiveEvents && (
              <button
                type="button"
                className={styles['live-clear']}
                onClick={onClearLiveEvents}
                aria-label="Clear live events"
              >
                Clear
              </button>
            )}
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
        </div>

        <div className={styles['metrics-grid']}>
          <div className={styles['metric-tile']}>
            <span className={styles['metric-label']}>Declared</span>
            <span className={styles['metric-value']}>{declared.length}</span>
            <span className={styles['metric-hint']}>
              {declared.length === 0
                ? 'None detected on page'
                : `${summaryStats.flightDeclaredCount} $F · ${summaryStats.formDeclaredCount} form`}
            </span>
          </div>

          <div className={styles['metric-tile']}>
            <span className={styles['metric-label']}>Live Calls</span>
            <span className={styles['metric-value']}>{summaryStats.actionCount}</span>
            <span className={styles['metric-hint']}>{summaryStats.rscCount} RSC nav/prefetch</span>
          </div>

          <div className={styles['metric-tile']}>
            <span className={styles['metric-label']}>Avg Latency</span>
            <span className={classNames(styles['metric-value'], latencyToneClass)}>
              {summaryStats.avgDurationMs === null
                ? '—'
                : formatDurationMs(summaryStats.avgDurationMs)}
            </span>
            <span className={styles['metric-hint']}>
              {summaryStats.completedCount > 0
                ? `max ${formatDurationMs(summaryStats.maxDurationMs)}`
                : 'Waiting for calls'}
            </span>
          </div>

          <div className={styles['metric-tile']}>
            <span className={styles['metric-label']}>Errors</span>
            <span
              className={classNames(
                styles['metric-value'],
                summaryStats.errorCount > 0
                  ? styles['metric-value-critical']
                  : styles['metric-value-ok']
              )}
            >
              {summaryStats.errorCount}
            </span>
            <span className={styles['metric-hint']}>
              {summaryStats.redirectCount} redir · {summaryStats.revalidatedCount} reval
            </span>
          </div>
        </div>
      </section>

      <section className={styles['live-section']} aria-label="Live request stream">
        {events.length === 0 ? (
          <p className={styles['live-listening']}>
            Listening read-only via browser network observer for <code>Next-Action</code> and{' '}
            <code>RSC: 1</code> requests on this tab. Trigger any Server Action or client navigation
            to inspect payloads, redirects, revalidations, and latency in real time.
          </p>
        ) : (
          <>
            <div className={styles['live-filters']} role="group" aria-label="Filter live traffic">
              <button
                type="button"
                className={classNames(
                  styles['live-filter-btn'],
                  liveFilter === 'all' && styles['live-filter-btn-active']
                )}
                aria-pressed={liveFilter === 'all'}
                onClick={() => setLiveFilter('all')}
              >
                All ({events.length})
              </button>
              <button
                type="button"
                className={classNames(
                  styles['live-filter-btn'],
                  liveFilter === 'actions' && styles['live-filter-btn-active']
                )}
                aria-pressed={liveFilter === 'actions'}
                onClick={() => setLiveFilter('actions')}
              >
                Actions ({summaryStats.actionCount})
              </button>
              <button
                type="button"
                className={classNames(
                  styles['live-filter-btn'],
                  liveFilter === 'rsc' && styles['live-filter-btn-active']
                )}
                aria-pressed={liveFilter === 'rsc'}
                onClick={() => setLiveFilter('rsc')}
              >
                RSC ({summaryStats.rscCount})
              </button>
              <button
                type="button"
                className={classNames(
                  styles['live-filter-btn'],
                  liveFilter === 'errors' && styles['live-filter-btn-active']
                )}
                aria-pressed={liveFilter === 'errors'}
                onClick={() => setLiveFilter('errors')}
              >
                Errors ({summaryStats.errorCount})
              </button>
            </div>

            {filteredLive.length === 0 ? (
              <p className={styles['live-listening']}>No matching live requests captured yet.</p>
            ) : (
              <ul className={styles['live-list']}>
                {filteredLive.map((item) => {
                  const isAction = item.kind === 'server-action';
                  const statusLabel =
                    item.status === 'pending'
                      ? 'Pending'
                      : item.statusCode
                        ? String(item.statusCode)
                        : 'Error';
                  const statusTone =
                    item.status === 'error'
                      ? styles['live-status-error']
                      : item.status === 'pending'
                        ? styles['live-status-pending']
                        : styles['live-status-ok'];
                  const durationTone =
                    typeof item.durationMs === 'number' && item.durationMs >= CRITICAL_THRESHOLD_MS
                      ? styles['row-duration-critical']
                      : typeof item.durationMs === 'number' && item.durationMs >= SLOW_THRESHOLD_MS
                        ? styles['row-duration-warn']
                        : '';
                  const headers = item.responseHeaders || {};
                  const headerEntries = Object.entries(headers);
                  const matchedDeclared =
                    isAction && item.actionId
                      ? declaredByActionId.get(item.actionId) || null
                      : null;
                  const triggerLabel = formatActionTriggerLabel(matchedDeclared);
                  const redirectTarget =
                    item.redirect?.target || headers['x-action-redirect'] || null;
                  const redirectMode = item.redirect?.mode || null;
                  const revalidationLabel = formatRevalidationBadge(item.revalidation);
                  const cacheHeader =
                    headers['x-nextjs-cache'] || headers['x-vercel-cache'] || null;
                  const serverTimings = Array.isArray(item.serverTiming) ? item.serverTiming : [];
                  const eventTime = formatEventTime(item.startedAt);
                  const hasContextMeta = Boolean(
                    item.routerTree ||
                    item.requestContentType ||
                    redirectTarget ||
                    revalidationLabel ||
                    (isAction && item.actionId)
                  );
                  const hasDetails = Boolean(
                    item.bodyPreview ||
                    headerEntries.length > 0 ||
                    item.error ||
                    hasContextMeta ||
                    matchedDeclared?.component ||
                    matchedDeclared?.submitLabel ||
                    matchedDeclared?.hotspot
                  );

                  return (
                    <li key={item.id} className={styles['live-card']}>
                      <details className={styles['live-details']}>
                        <summary className={styles['live-summary']}>
                          <div className={styles['live-row-top']}>
                            <span
                              className={classNames(
                                styles['live-kind'],
                                isAction ? styles['live-kind-action'] : styles['live-kind-rsc']
                              )}
                            >
                              {LIVE_KIND_LABELS[item.kind] || 'RSC'}
                            </span>
                            <span className={styles['live-path']} title={item.url}>
                              {isAction && item.actionId
                                ? triggerLabel || formatLiveActionId(item.actionId)
                                : item.pathname}
                            </span>
                            <span className={styles['live-right']}>
                              {eventTime && (
                                <span className={styles['live-time']}>{eventTime}</span>
                              )}
                              {item.durationMs !== null && item.durationMs !== undefined && (
                                <span className={classNames(styles['live-duration'], durationTone)}>
                                  {formatDurationMs(item.durationMs)}
                                </span>
                              )}
                              <span className={classNames(styles['live-status'], statusTone)}>
                                {statusLabel}
                              </span>
                            </span>
                          </div>

                          <div className={styles['live-row-meta']}>
                            <span className={styles['live-subpath']} title={item.pathname}>
                              {item.method} {item.pathname}
                            </span>
                            {typeof item.argsCount === 'number' && item.argsCount > 0 && (
                              <span className={styles['live-chip']}>
                                {item.argsCount} {item.argsCount === 1 ? 'arg' : 'args'}
                              </span>
                            )}
                            {item.bodySizeBytes > 0 && (
                              <span className={styles['live-chip']}>
                                {formatSize(item.bodySizeBytes)}
                              </span>
                            )}
                            {item.requestContentType && (
                              <span className={styles['live-chip']}>{item.requestContentType}</span>
                            )}
                            {cacheHeader && (
                              <span className={styles['live-chip']}>Cache: {cacheHeader}</span>
                            )}
                            {redirectTarget && (
                              <span
                                className={classNames(
                                  styles['live-chip'],
                                  styles['live-chip-info']
                                )}
                                title={
                                  redirectMode
                                    ? `Action redirect (${redirectMode}): ${redirectTarget}`
                                    : `Action redirect: ${redirectTarget}`
                                }
                              >
                                → {redirectTarget}
                                {redirectMode ? ` (${redirectMode})` : ''}
                              </span>
                            )}
                            {revalidationLabel && (
                              <span
                                className={classNames(
                                  styles['live-chip'],
                                  styles['live-chip-reval']
                                )}
                              >
                                {revalidationLabel}
                              </span>
                            )}
                            {serverTimings.slice(0, 3).map((metric) => (
                              <span
                                key={`${metric.name}-${metric.duration ?? 'x'}`}
                                className={styles['live-chip']}
                                title="Server-Timing metric"
                              >
                                {metric.name}
                                {metric.duration !== null ? `: ${metric.duration}ms` : ''}
                              </span>
                            ))}
                            {isAction && item.actionId && (
                              <button
                                type="button"
                                className={styles['live-copy-btn']}
                                onClick={(ev) => handleCopyActionId(ev, item.actionId)}
                                aria-label={`Copy action ID ${item.actionId}`}
                                title={copiedId === item.actionId ? 'Copied!' : item.actionId}
                              >
                                <CopyIcon width="11" height="11" />
                                <span>{copiedId === item.actionId ? 'Copied' : 'ID'}</span>
                              </button>
                            )}
                          </div>
                        </summary>

                        {hasDetails && (
                          <div className={styles['live-detail-body']}>
                            {matchedDeclared && (
                              <div className={styles['live-trigger-bar']}>
                                <span className={styles['live-trigger-text']}>
                                  {matchedDeclared.component
                                    ? `Trigger: ${matchedDeclared.component}${matchedDeclared.propName ? ` → ${matchedDeclared.propName}` : ''}`
                                    : matchedDeclared.submitLabel
                                      ? `Trigger: Form "${matchedDeclared.submitLabel}"`
                                      : matchedDeclared.formSelector
                                        ? `Trigger: ${matchedDeclared.formSelector}`
                                        : `Action ID: ${formatLiveActionId(item.actionId)}`}
                                </span>
                                {matchedDeclared.hotspot && onSelectHotspot && (
                                  <button
                                    type="button"
                                    className={styles['live-copy-btn']}
                                    onClick={() => onSelectHotspot(matchedDeclared.hotspot)}
                                  >
                                    Jump to $F →
                                  </button>
                                )}
                              </div>
                            )}
                            {hasContextMeta && (
                              <dl className={styles['live-headers']}>
                                {item.routerTree && (
                                  <div className={styles['live-header-row']}>
                                    <dt>Router tree</dt>
                                    <dd>{item.routerTree}</dd>
                                  </div>
                                )}
                                {isAction && item.actionId && (
                                  <div className={styles['live-header-row']}>
                                    <dt>Action ID</dt>
                                    <dd>{item.actionId}</dd>
                                  </div>
                                )}
                                {item.requestContentType && (
                                  <div className={styles['live-header-row']}>
                                    <dt>Request type</dt>
                                    <dd>{item.requestContentType}</dd>
                                  </div>
                                )}
                                {redirectTarget && (
                                  <div className={styles['live-header-row']}>
                                    <dt>Redirect</dt>
                                    <dd>
                                      {redirectTarget}
                                      {redirectMode ? ` (${redirectMode})` : ''}
                                    </dd>
                                  </div>
                                )}
                                {revalidationLabel && (
                                  <div className={styles['live-header-row']}>
                                    <dt>Revalidation</dt>
                                    <dd>
                                      {item.revalidation?.paths?.length > 0
                                        ? item.revalidation.paths.join(', ')
                                        : revalidationLabel}
                                      {item.revalidation?.tagRevalidated ? ' · tag' : ''}
                                      {item.revalidation?.cookieRevalidated ? ' · cookie' : ''}
                                    </dd>
                                  </div>
                                )}
                              </dl>
                            )}
                            {item.error && <p className={styles['live-error']}>{item.error}</p>}
                            {item.bodyPreview && (
                              <div className={styles['live-block']}>
                                <span className={styles['live-block-label']}>
                                  Request Payload ({item.bodyKind || 'raw'}, sensitive fields
                                  redacted)
                                </span>
                                <pre className={styles['live-pre']}>{item.bodyPreview}</pre>
                              </div>
                            )}
                            {headerEntries.length > 0 && (
                              <div className={styles['live-block']}>
                                <span className={styles['live-block-label']}>
                                  Next.js Response Headers
                                </span>
                                <dl className={styles['live-headers']}>
                                  {headerEntries.map(([name, val]) => (
                                    <div key={name} className={styles['live-header-row']}>
                                      <dt>{name}</dt>
                                      <dd>{val}</dd>
                                    </div>
                                  ))}
                                </dl>
                              </div>
                            )}
                          </div>
                        )}
                      </details>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </section>

      {declared.length > 0 && (
        <section className={styles['declared-section']} aria-label="Declared Server Actions">
          <div className={styles['declared-header']}>
            <span className={styles['declared-title']}>Declared on page ({declared.length})</span>
            <span className={styles['declared-hint']}>RSC $F refs &amp; progressive forms</span>
          </div>
          <ul className={styles['declared-list']}>
            {declared.map((action) => {
              const sourceLabel =
                action.source === 'flight+form'
                  ? 'Flight + Form'
                  : action.source === 'form'
                    ? 'Form'
                    : 'Flight $F';
              const canJump = Boolean(action.hotspot && onSelectHotspot);
              const liveStats = liveStatsByActionId.get(action.id);
              const avgActionMs =
                liveStats && liveStats.measuredCount > 0
                  ? Math.round(liveStats.totalDurationMs / liveStats.measuredCount)
                  : null;
              const displayLabel =
                formatActionTriggerLabel(action) || formatLiveActionId(action.id);
              return (
                <li key={action.id} className={styles['declared-item']}>
                  <div className={styles['declared-top']}>
                    {canJump ? (
                      <button
                        type="button"
                        className={styles['declared-jump']}
                        onClick={() => onSelectHotspot(action.hotspot)}
                        title={`Jump to Server Action ${displayLabel} (${action.id}) in tree`}
                      >
                        <span className={styles['declared-name']}>{displayLabel}</span>
                      </button>
                    ) : (
                      <span className={styles['declared-name']} title={action.id}>
                        {displayLabel}
                      </span>
                    )}
                    <div className={styles['declared-meta']}>
                      {liveStats && (
                        <span className={styles['declared-live']}>
                          {liveStats.count} live
                          {avgActionMs !== null ? ` · ${avgActionMs} ms` : ''}
                        </span>
                      )}
                      <span className={styles['live-chip']}>{sourceLabel}</span>
                      <button
                        type="button"
                        className={styles['live-copy-btn']}
                        onClick={(ev) => handleCopyActionId(ev, action.id)}
                        aria-label={`Copy Server Action ID ${action.id}`}
                        title={copiedId === action.id ? 'Copied!' : `Copy ID: ${action.id}`}
                      >
                        <CopyIcon width="11" height="11" />
                        <span>{copiedId === action.id ? 'Copied' : 'ID'}</span>
                      </button>
                    </div>
                  </div>
                  <div className={styles['declared-sub']}>
                    {action.component && action.name && (
                      <span>
                        {action.component.split('/').pop()}
                        {action.propName ? ` → ${action.propName}` : ''}
                      </span>
                    )}
                    {action.submitLabel && (action.name || action.component) && (
                      <span>Submit: &quot;{action.submitLabel}&quot;</span>
                    )}
                    {action.formSelector && displayLabel !== action.formSelector && (
                      <span>{action.formSelector}</span>
                    )}
                    {action.formAction && <span>action: {action.formAction}</span>}
                    {action.boundArgsCount > 0 && (
                      <span>
                        {action.boundArgsCount} bound {action.boundArgsCount === 1 ? 'arg' : 'args'}{' '}
                        ({formatSize(action.boundBytes)})
                      </span>
                    )}
                    {action.fieldNames?.length > 0 ? (
                      <span>fields: {action.fieldNames.join(', ')}</span>
                    ) : (
                      action.formFields > 0 && (
                        <span>
                          {action.formFields} form {action.formFields === 1 ? 'field' : 'fields'}
                        </span>
                      )
                    )}
                    {action.boundArgsCount === 0 &&
                      action.formFields === 0 &&
                      !action.component &&
                      !action.submitLabel && <span>ID: {formatLiveActionId(action.id)}</span>}
                  </div>
                  {action.boundPreview && (
                    <div className={styles['declared-bound']}>
                      <span className={styles['declared-bound-label']}>
                        Bound closure args (redacted)
                      </span>
                      <code className={styles['declared-bound-code']}>{action.boundPreview}</code>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function ResourcesPanel({
  resources,
  liveEvents = [],
  declaredServerActions = [],
  onClearLiveEvents,
  onSelectHotspot,
  onOpenGuide,
}) {
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSubTab, setSelectedSubTab] = useState(null);
  const hasUserPickedSubTabRef = useRef(false);

  const entries = useMemo(
    () => (Array.isArray(resources?.entries) ? resources.entries : []),
    [resources]
  );

  const eventsCount = Array.isArray(liveEvents) ? liveEvents.length : 0;
  const declaredCount = Array.isArray(declaredServerActions) ? declaredServerActions.length : 0;
  const activeSubTab = hasUserPickedSubTabRef.current
    ? selectedSubTab || 'resources'
    : entries.length === 0 && (eventsCount > 0 || declaredCount > 0)
      ? 'actions'
      : 'resources';

  const handleSelectSubTab = (tabId) => {
    hasUserPickedSubTabRef.current = true;
    setSelectedSubTab(tabId);
  };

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

  const subTabsBar = (
    <div className={styles.subtabs} role="group" aria-label="Network views">
      <button
        type="button"
        className={classNames(styles.subtab, activeSubTab === 'resources' && styles.subtabactive)}
        aria-pressed={activeSubTab === 'resources'}
        onClick={() => handleSelectSubTab('resources')}
      >
        <span>Resources</span>
        {entries.length > 0 && <span className={styles.subtabcount}>{entries.length}</span>}
      </button>
      <button
        type="button"
        className={classNames(styles.subtab, activeSubTab === 'actions' && styles.subtabactive)}
        aria-pressed={activeSubTab === 'actions'}
        onClick={() => handleSelectSubTab('actions')}
      >
        {eventsCount > 0 && <span className={styles['live-dot']} aria-hidden="true" />}
        <span>Server Actions</span>
        {eventsCount > 0 ? (
          <span className={classNames(styles.subtabcount, styles['subtabcount-live'])}>
            {eventsCount}
          </span>
        ) : declaredCount > 0 ? (
          <span className={styles.subtabcount}>{declaredCount}</span>
        ) : null}
      </button>
    </div>
  );

  if (activeSubTab === 'actions') {
    return (
      <div className={styles.panel} aria-label="Network Resources">
        {subTabsBar}
        <ServerActionsSection
          liveEvents={liveEvents}
          declaredServerActions={declaredServerActions}
          onClearLiveEvents={onClearLiveEvents}
          onSelectHotspot={onSelectHotspot}
          onOpenGuide={onOpenGuide}
        />
      </div>
    );
  }

  if (!resources || entries.length === 0) {
    return (
      <div className={styles.panel} aria-label="Network Resources">
        {subTabsBar}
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
      {subTabsBar}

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

export default ResourcesPanel;
