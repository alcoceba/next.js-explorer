import React from 'react';
import { Context } from '../context/context';
import Tooltip, { Position } from './core/tooltip/Tooltip';
import HelpCircleIcon from '../icons/HelpCircleIcon';
import { classNames } from '../utils/classNames';
import { ROUTER, THRESHOLD_MODEL_SIZE } from '../../helpers/constants';
import {
  extractRscBoundaries,
  getLargestFlightChunks,
  summarizeFlightData,
} from '../utils/flightView';
import { formatSize, getLargestProps, getValueByteSize } from '../utils/object';
import * as styles from './TreeInspectorPanel.module.css';

const DEFAULT_PAGE_SIZE = 10;

const getBarToneClass = (bytes) => {
  if (bytes > THRESHOLD_MODEL_SIZE.CRITICAL) return styles.critical;
  if (bytes > THRESHOLD_MODEL_SIZE.ALERT) return styles.alert;
  if (bytes > THRESHOLD_MODEL_SIZE.WARN) return styles.warn;
  return styles.normal;
};

const isDrillableValue = (value) => {
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.length > 0;
  return Object.keys(value).length > 0;
};

const getChunkPayloadInfo = (chunk, index) => {
  const indexStr = String(index);
  if (!chunk || typeof chunk !== 'object') {
    return { value: chunk, path: indexStr, pathSegments: [indexStr], relativeSegments: [] };
  }
  if ('content' in chunk) {
    return {
      value: chunk.content,
      path: `${indexStr}.content`,
      pathSegments: [indexStr, 'content'],
      relativeSegments: [],
    };
  }
  if ('value' in chunk) {
    return {
      value: chunk.value,
      path: `${indexStr}.value`,
      pathSegments: [indexStr, 'value'],
      relativeSegments: [],
    };
  }
  if ('raw' in chunk) {
    return {
      value: chunk.raw,
      path: `${indexStr}.raw`,
      pathSegments: [indexStr, 'raw'],
      relativeSegments: [],
    };
  }
  return { value: chunk, path: indexStr, pathSegments: [indexStr], relativeSegments: [] };
};

const getPagesHotspotRootTarget = (data) => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { target: null, hasPageProps: false };
  }
  const hasPageProps =
    data.pageProps !== null &&
    typeof data.pageProps === 'object' &&
    !Array.isArray(data.pageProps) &&
    Object.keys(data.pageProps).length > 0;
  return { target: hasPageProps ? data.pageProps : data, hasPageProps };
};

const getLargestChildItems = (frame, limit = Infinity) => {
  const value = frame?.value;
  if (!isDrillableValue(value) || limit <= 0) return [];

  const parentBytes = frame.bytes > 0 ? frame.bytes : getValueByteSize(value);
  const parentSegments = Array.isArray(frame.pathSegments) ? frame.pathSegments : [];
  const parentRelativeSegments = Array.isArray(frame.relativeSegments)
    ? frame.relativeSegments
    : [];
  const isArr = Array.isArray(value);
  const rawEntries = isArr
    ? value.map((item, idx) => ({
        key: String(idx),
        label: `[${idx}]`,
        sortIndex: idx,
        value: item,
      }))
    : Object.entries(value).map(([k, v]) => ({
        key: k,
        label: k,
        sortIndex: -1,
        value: v,
      }));

  return rawEntries
    .map((entry) => {
      const bytes = getValueByteSize(entry.value);
      const percentage =
        parentBytes > 0 ? Math.min(100, Number(((bytes / parentBytes) * 100).toFixed(1))) : 0;
      const nextPath = frame.path ? `${frame.path}.${entry.key}` : entry.key;
      const nextPathSegments = [...parentSegments, entry.key];
      const nextRelativeSegments = [...parentRelativeSegments, entry.key];
      const drillable = isDrillableValue(entry.value);

      const hotspot = frame.isAppRouter
        ? {
            ...frame.rootHotspot,
            label: entry.label,
            path: nextPath,
            pathSegments: nextPathSegments,
            relativeSegments: nextRelativeSegments,
            bytes,
            percentage,
          }
        : {
            key: entry.key,
            path: nextPath,
            pathSegments: nextPathSegments,
            bytes,
            percentage,
          };

      return {
        id: nextPath,
        label: entry.label,
        crumbLabel: entry.label,
        bytes,
        percentage,
        value: entry.value,
        drillable,
        path: nextPath,
        pathSegments: nextPathSegments,
        relativeSegments: nextRelativeSegments,
        hotspot,
        isAppRouter: frame.isAppRouter,
        rootHotspot: frame.rootHotspot,
        sortIndex: entry.sortIndex,
        key: entry.key,
      };
    })
    .sort((a, b) => {
      if (b.bytes !== a.bytes) return b.bytes - a.bytes;
      if (isArr) return a.sortIndex - b.sortIndex;
      return (
        a.key.localeCompare(b.key, undefined, { sensitivity: 'base' }) || a.key.localeCompare(b.key)
      );
    })
    .slice(0, limit);
};

function TreeInspectorPanel({
  flightSummary: flightSummaryProp,
  onSelectHotspot,
  onOpenGuide,
  pageSize = DEFAULT_PAGE_SIZE,
}) {
  const [{ appData }] = React.useContext(Context);
  const isAppRouter = appData?.nextjsRouter === ROUTER.App;

  const computedFlightSummary = React.useMemo(
    () =>
      isAppRouter && flightSummaryProp === undefined
        ? summarizeFlightData(appData?.nextjsPageData)
        : null,
    [isAppRouter, flightSummaryProp, appData?.nextjsPageData]
  );
  const flightSummary = flightSummaryProp !== undefined ? flightSummaryProp : computedFlightSummary;

  const rootItems = React.useMemo(() => {
    if (isAppRouter) {
      if (!Array.isArray(appData?.nextjsPageData)) return [];
      return getLargestFlightChunks(appData.nextjsPageData, appData.nextjsPageData.length).map(
        (chunk) => {
          const rawChunk = appData.nextjsPageData[chunk.index];
          const { value, path, pathSegments, relativeSegments } = getChunkPayloadInfo(
            rawChunk,
            chunk.index
          );
          const hotspot = {
            ...chunk,
            pathSegments: [String(chunk.index)],
            relativeSegments: [],
          };
          return {
            id: `${chunk.key}-${chunk.index}`,
            label: chunk.label,
            crumbLabel: `Chunk #${chunk.key}`,
            bytes: chunk.bytes,
            percentage: chunk.percentage,
            value,
            drillable: isDrillableValue(value),
            path,
            pathSegments,
            relativeSegments,
            hotspot,
            isAppRouter: true,
            rootHotspot: hotspot,
          };
        }
      );
    }

    const rootHotspots = getLargestProps(appData?.nextjsPageData, Infinity) || [];
    const { target: rootTarget, hasPageProps } = getPagesHotspotRootTarget(appData?.nextjsPageData);
    return rootHotspots.map((hotspot) => {
      const value = rootTarget ? rootTarget[hotspot.key] : undefined;
      const pathSegments = hasPageProps ? ['pageProps', hotspot.key] : [hotspot.key];
      const enrichedHotspot = { ...hotspot, pathSegments };
      return {
        id: hotspot.path,
        label: hotspot.path,
        crumbLabel: hotspot.key,
        bytes: hotspot.bytes,
        percentage: hotspot.percentage,
        value,
        drillable: isDrillableValue(value),
        path: hotspot.path,
        pathSegments,
        hotspot: enrichedHotspot,
        isAppRouter: false,
        rootHotspot: enrichedHotspot,
      };
    });
  }, [isAppRouter, appData?.nextjsPageData]);

  const title = isAppRouter ? 'Largest Chunks' : 'Largest properties';
  const totalBytes = isAppRouter
    ? (flightSummary?.totalSize ?? 0)
    : appData?.pageDataSize || getValueByteSize(appData?.nextjsPageData) || 0;

  const [drillPath, setDrillPath] = React.useState([]);
  const [visibleCount, setVisibleCount] = React.useState(pageSize);
  const [selectedId, setSelectedId] = React.useState(null);
  const [activeView, setActiveView] = React.useState('payload');

  const rscBoundarySummary = React.useMemo(
    () => (isAppRouter ? extractRscBoundaries(appData?.nextjsPageData) : null),
    [isAppRouter, appData?.nextjsPageData]
  );

  const clientModulesCount = isAppRouter
    ? Math.max(
        rscBoundarySummary?.boundaries?.length || 0,
        flightSummary?.clientModules?.length || 0
      )
    : 0;

  React.useEffect(() => {
    setDrillPath([]);
    setVisibleCount(pageSize);
    setSelectedId(null);
    if (!isAppRouter) {
      setActiveView('payload');
    }
  }, [appData?.nextjsPageData, title, pageSize, isAppRouter]);

  const currentFrame = drillPath.length > 0 ? drillPath[drillPath.length - 1] : null;
  const allItems = React.useMemo(
    () => (currentFrame ? getLargestChildItems(currentFrame) : rootItems),
    [currentFrame, rootItems]
  );
  const displayItems = React.useMemo(
    () => allItems.slice(0, visibleCount),
    [allItems, visibleCount]
  );

  const hasMore = allItems.length > visibleCount;
  const canShowLess = visibleCount > pageSize;

  const handleItemClick = (item) => {
    setSelectedId(item.id);
    onSelectHotspot?.(item.hotspot);
    if (item.drillable) {
      setDrillPath((prev) => [
        ...prev,
        {
          label: item.crumbLabel,
          fullPath: item.path,
          value: item.value,
          bytes: getValueByteSize(item.value),
          hotspot: item.hotspot,
          path: item.path,
          pathSegments: item.pathSegments,
          relativeSegments: item.relativeSegments,
          isAppRouter: item.isAppRouter,
          rootHotspot: item.rootHotspot || item.hotspot,
        },
      ]);
      setVisibleCount(pageSize);
      setSelectedId(null);
    }
  };

  const handleLocateClick = (item) => {
    setSelectedId(item.id);
    onSelectHotspot?.(item.hotspot);
  };

  const handleDrillBack = () => {
    setDrillPath((prev) => {
      const next = prev.slice(0, -1);
      const target = next[next.length - 1];
      if (target?.hotspot) {
        onSelectHotspot?.(target.hotspot);
      }
      return next;
    });
    setVisibleCount(pageSize);
    setSelectedId(null);
  };

  const handleDrillRoot = () => {
    setDrillPath([]);
    setVisibleCount(pageSize);
    setSelectedId(null);
  };

  const handleDrillTo = (index) => {
    const target = drillPath[index];
    setDrillPath((prev) => prev.slice(0, index + 1));
    setVisibleCount(pageSize);
    setSelectedId(null);
    if (target?.hotspot) {
      onSelectHotspot?.(target.hotspot);
    }
  };

  const handleViewMore = () => {
    setVisibleCount((prev) => prev + pageSize);
  };

  const handleShowLess = () => {
    setVisibleCount(pageSize);
  };

  const noun = isAppRouter ? 'chunks' : 'properties';

  const treemapSegments = React.useMemo(() => {
    if (allItems.length === 0) return [];
    const scopeBytes = allItems.reduce((sum, item) => sum + (item.bytes || 0), 0);
    if (scopeBytes <= 0) return [];

    const maxSegments = 6;
    const top = allItems.slice(0, maxSegments).map((item, idx) => ({
      id: item.id,
      label: item.label,
      bytes: item.bytes,
      pct: Math.max(2, Number(((item.bytes / scopeBytes) * 100).toFixed(1))),
      toneIndex: idx % 6,
      item,
    }));

    const rest = allItems.slice(maxSegments);
    if (rest.length > 0) {
      const otherBytes = rest.reduce((sum, item) => sum + (item.bytes || 0), 0);
      if (otherBytes > 0) {
        top.push({
          id: '__other__',
          label: `Other (${rest.length})`,
          bytes: otherBytes,
          pct: Math.max(2, Number(((otherBytes / scopeBytes) * 100).toFixed(1))),
          toneIndex: 'other',
          item: null,
        });
      }
    }

    return top;
  }, [allItems]);

  return (
    <div className={styles.panel}>
      {isAppRouter && (
        <div
          className={styles.subtabs}
          role="group"
          aria-label="Tree views"
          data-tour="tree-subtabs"
        >
          <button
            type="button"
            className={classNames(styles.subtab, activeView === 'payload' && styles.subtabactive)}
            aria-pressed={activeView === 'payload'}
            onClick={() => setActiveView('payload')}
          >
            Payload
          </button>
          <button
            type="button"
            className={classNames(styles.subtab, activeView === 'modules' && styles.subtabactive)}
            aria-pressed={activeView === 'modules'}
            onClick={() => setActiveView('modules')}
          >
            <span>Client Modules</span>
            <span className={styles.subtabcount}>{clientModulesCount}</span>
          </button>
        </div>
      )}

      {isAppRouter && activeView === 'modules' ? (
        <section className={styles.section} aria-label="Client Modules">
          <div className={styles.summary}>
            <div className={styles.headingrow}>
              <h3 className={styles.heading}>Client Modules</h3>
              {onOpenGuide && (
                <button
                  type="button"
                  className={styles.helpbtn}
                  onClick={() => onOpenGuide('guide-modules')}
                  aria-label="Learn about Client Modules"
                  title="Open Client Modules in Guide"
                >
                  <HelpCircleIcon width="13" height="13" />
                </button>
              )}
            </div>
            <p className={styles.subtitle}>
              {rscBoundarySummary && rscBoundarySummary.boundaries.length > 0
                ? `${rscBoundarySummary.boundaries.length} Server → Client ${rscBoundarySummary.boundaries.length === 1 ? 'boundary' : 'boundaries'} · ${formatSize(rscBoundarySummary.totalClientPropsBytes)} serialized props${rscBoundarySummary.suspenseCount > 0 ? ` · ${rscBoundarySummary.suspenseCount} Suspense` : ''}`
                : "'use client' boundaries hydrated in the browser"}
            </p>
          </div>

          {rscBoundarySummary && rscBoundarySummary.boundaries.length > 0 ? (
            <ul className={styles.modules}>
              {rscBoundarySummary.boundaries.map((boundary) => {
                const pct =
                  rscBoundarySummary.totalClientPropsBytes > 0
                    ? Math.max(
                        4,
                        Math.round(
                          (boundary.totalPropsBytes / rscBoundarySummary.totalClientPropsBytes) *
                            100
                        )
                      )
                    : 0;
                const jumpHotspot =
                  boundary.hotspot ||
                  flightSummary?.clientModuleHotspots?.[boundary.moduleLabel] ||
                  null;
                const canJump = Boolean(jumpHotspot && onSelectHotspot);
                const cardBody = (
                  <>
                    <div className={styles.boundarytop}>
                      <span className={styles.boundaryname}>{boundary.moduleLabel}</span>
                      <span className={styles.boundarybytes}>
                        {formatSize(boundary.totalPropsBytes)}
                        {boundary.count > 1 ? ` ×${boundary.count}` : ''}
                      </span>
                    </div>
                    {boundary.propKeys.length > 0 && (
                      <div className={styles.boundaryprops} title={boundary.propKeys.join(', ')}>
                        props: {boundary.propKeys.slice(0, 4).join(', ')}
                        {boundary.propKeys.length > 4 ? ` +${boundary.propKeys.length - 4}` : ''}
                      </div>
                    )}
                    <div className={styles.boundarybar} aria-hidden="true">
                      <span className={styles.boundaryfill} style={{ width: `${pct}%` }} />
                    </div>
                  </>
                );

                return (
                  <li key={boundary.moduleLabel} className={styles.moduleitem}>
                    {canJump ? (
                      <button
                        type="button"
                        className={styles.boundarycard}
                        onClick={() => onSelectHotspot(jumpHotspot)}
                        aria-label={boundary.moduleLabel}
                        title={`Jump to ${boundary.moduleLabel} props in tree`}
                      >
                        {cardBody}
                      </button>
                    ) : (
                      <div className={styles.boundaryitem} title={boundary.moduleLabel}>
                        {cardBody}
                      </div>
                    )}
                  </li>
                );
              })}
              {(flightSummary?.clientModules || [])
                .filter(
                  (mod) => !rscBoundarySummary.boundaries.some((item) => item.moduleLabel === mod)
                )
                .map((mod) => {
                  const hotspot = flightSummary?.clientModuleHotspots?.[mod] || null;
                  const canJump = Boolean(hotspot && onSelectHotspot);
                  return (
                    <li key={mod} className={styles.moduleitem}>
                      {canJump ? (
                        <button
                          type="button"
                          className={styles.modulebtn}
                          onClick={() => onSelectHotspot(hotspot)}
                          aria-label={mod}
                          title={`Jump to ${mod} chunk in tree`}
                        >
                          <span className={styles.boundaryname}>{mod}</span>
                          <span className={styles.modulechevron} aria-hidden="true">
                            ›
                          </span>
                        </button>
                      ) : (
                        <div className={styles.moduleentry} title={mod}>
                          {mod}
                        </div>
                      )}
                    </li>
                  );
                })}
            </ul>
          ) : flightSummary?.clientModules?.length > 0 ? (
            <ul className={styles.modules}>
              {flightSummary.clientModules.map((mod) => {
                const hotspot = flightSummary?.clientModuleHotspots?.[mod] || null;
                const canJump = Boolean(hotspot && onSelectHotspot);
                return (
                  <li key={mod} className={styles.moduleitem}>
                    {canJump ? (
                      <button
                        type="button"
                        className={styles.modulebtn}
                        onClick={() => onSelectHotspot(hotspot)}
                        aria-label={mod}
                        title={`Jump to ${mod} chunk in tree`}
                      >
                        <span className={styles.boundaryname}>{mod}</span>
                        <span className={styles.modulechevron} aria-hidden="true">
                          ›
                        </span>
                      </button>
                    ) : (
                      <div className={styles.moduleentry} title={mod}>
                        {mod}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className={styles.empty}>No client modules detected on this page.</div>
          )}
        </section>
      ) : (
        <>
          <div className={styles.summary}>
            <div className={styles.headingrow}>
              <h3 className={styles.heading}>{title}</h3>
              {onOpenGuide && (
                <button
                  type="button"
                  className={styles.helpbtn}
                  onClick={() => onOpenGuide('guide-shortcuts')}
                  aria-label="Learn about Tree Inspector"
                  title="Open Tree Inspector tips in Guide"
                >
                  <HelpCircleIcon width="13" height="13" />
                </button>
              )}
            </div>
            <p className={styles.subtitle}>
              {rootItems.length > 0
                ? `${formatSize(totalBytes)} across ${rootItems.length} ${noun} · Click to drill down or {} to jump in JSON`
                : `No ${noun} available to inspect on this page.`}
            </p>
          </div>

          {rootItems.length === 0 ? (
            <div className={styles.empty}>No payload branches detected.</div>
          ) : (
            <section className={styles.section}>
              {drillPath.length > 0 && (
                <nav className={styles.drillbar} aria-label={`${title} drill-down navigation`}>
                  <button
                    type="button"
                    className={styles.drillback}
                    onClick={handleDrillBack}
                    aria-label="Go back one level"
                  >
                    ← Back
                  </button>
                  <ol className={styles.drillcrumbs}>
                    <li className={styles.drillcrumbitem}>
                      <button type="button" className={styles.drillcrumb} onClick={handleDrillRoot}>
                        Root
                      </button>
                    </li>
                    {drillPath.map((entry, idx) => {
                      const isCurrent = idx === drillPath.length - 1;
                      return (
                        <li key={`${entry.path}-${idx}`} className={styles.drillcrumbitem}>
                          <span className={styles.drillsep} aria-hidden="true">
                            ›
                          </span>
                          {isCurrent ? (
                            <button
                              type="button"
                              className={styles.drillcurrent}
                              aria-current="location"
                              title={`Select ${entry.fullPath || entry.label} in JSON`}
                              onClick={() => onSelectHotspot?.(entry.hotspot)}
                            >
                              {entry.label}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={styles.drillcrumb}
                              onClick={() => handleDrillTo(idx)}
                              title={entry.fullPath || entry.label}
                            >
                              {entry.label}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </nav>
              )}

              {treemapSegments.length > 0 && (
                <div className={styles.treemapwrap}>
                  <div
                    className={styles.treemapbar}
                    role="listbox"
                    aria-label="Payload distribution treemap"
                    aria-orientation="horizontal"
                  >
                    {treemapSegments.map((seg) =>
                      seg.item ? (
                        <div
                          key={seg.id}
                          role="option"
                          tabIndex={0}
                          aria-selected={selectedId === seg.id}
                          className={classNames(
                            styles.treemapseg,
                            styles.treemapseginteractive,
                            styles[`treemaptone${seg.toneIndex}`]
                          )}
                          style={{ flexGrow: Math.max(1, seg.bytes) }}
                          title={`${seg.label} — ${formatSize(seg.bytes)} (${seg.pct}%)`}
                          aria-label={`${seg.label} (${formatSize(seg.bytes)}, ${seg.pct}%)`}
                          onClick={() => handleItemClick(seg.item)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              handleItemClick(seg.item);
                            }
                          }}
                        >
                          <span className={styles.treemaplabel}>{seg.label}</span>
                        </div>
                      ) : (
                        <div
                          key={seg.id}
                          role="option"
                          aria-selected={false}
                          aria-disabled="true"
                          className={classNames(styles.treemapseg, styles.treemaptoneother)}
                          style={{ flexGrow: Math.max(1, seg.bytes) }}
                          title={`${seg.label} — ${formatSize(seg.bytes)} (${seg.pct}%)`}
                        >
                          <span className={styles.treemaplabel}>{seg.label}</span>
                        </div>
                      )
                    )}
                  </div>
                </div>
              )}

              <ul className={styles.hotspots}>
                {displayItems.map((item) => {
                  const barWidth = Math.max(4, Math.min(100, Number(item.percentage) || 0));
                  const isSelected = selectedId === item.id;
                  return (
                    <li
                      key={item.id}
                      className={classNames(
                        styles.hotspotrow,
                        isSelected && styles.hotspotrowselected
                      )}
                    >
                      <button
                        type="button"
                        className={styles.hotspot}
                        onClick={() => handleItemClick(item)}
                        data-drillable={item.drillable ? 'true' : 'false'}
                      >
                        <div className={styles.top}>
                          <span className={styles.path}>{item.label}</span>
                          <span className={styles.meta}>
                            <span>
                              {formatSize(item.bytes)} ({item.percentage}%)
                            </span>
                            {item.drillable && (
                              <span className={styles.chevron} aria-hidden="true">
                                ›
                              </span>
                            )}
                          </span>
                        </div>
                        <div className={styles.track} aria-hidden="true">
                          <div
                            className={`${styles.fill} ${getBarToneClass(item.bytes)}`}
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                      </button>
                      {item.drillable && (
                        <Tooltip content="Select in JSON" position={Position.LEFT}>
                          <button
                            type="button"
                            className={classNames(
                              styles.locate,
                              isSelected && styles.locateselected
                            )}
                            onClick={() => handleLocateClick(item)}
                            aria-label="Select in JSON"
                            data-locate-path={item.path}
                          >
                            {'{}'}
                          </button>
                        </Tooltip>
                      )}
                    </li>
                  );
                })}
              </ul>

              {(hasMore || canShowLess) && (
                <div className={styles.morebar}>
                  {hasMore && (
                    <button type="button" className={styles.morebtn} onClick={handleViewMore}>
                      View more ({displayItems.length} of {allItems.length})
                    </button>
                  )}
                  {canShowLess && (
                    <button type="button" className={styles.lessbtn} onClick={handleShowLess}>
                      Show less
                    </button>
                  )}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

export default TreeInspectorPanel;
