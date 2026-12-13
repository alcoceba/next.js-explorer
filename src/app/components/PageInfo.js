import PropTypes from 'prop-types';
import React from 'react';
import { Context } from '../context/context';
import FlightHelp from './FlightHelp';
import * as styles from './PageInfo.module.css';
import { DEFAULT_SIZE, ROUTER, THRESHOLD_MODEL_SIZE } from '../../helpers/constants';
import { summarizeFlightData } from '../utils/flightView';
import { formatSize, getLargestProps } from '../utils/object';

const getBarToneClass = (bytes) => {
  if (bytes > THRESHOLD_MODEL_SIZE.CRITICAL) return styles.critical;
  if (bytes > THRESHOLD_MODEL_SIZE.ALERT) return styles.alert;
  if (bytes > THRESHOLD_MODEL_SIZE.WARN) return styles.warn;
  return styles.normal;
};

function PageInfo({ onSelectHotspot }) {
  const [{ appData }] = React.useContext(Context);
  const isAppRouter = appData.nextjsRouter === ROUTER.App;

  const flightSummary = React.useMemo(
    () => (isAppRouter ? summarizeFlightData(appData.nextjsPageData) : null),
    [isAppRouter, appData.nextjsPageData]
  );

  const hotspots = React.useMemo(
    () => (!isAppRouter ? getLargestProps(appData.nextjsPageData, 5) || [] : []),
    [isAppRouter, appData.nextjsPageData]
  );

  if (isAppRouter && flightSummary) {
    const breakdownEntries = Object.entries(flightSummary.countsByType);
    const isOversized = flightSummary.totalSize > DEFAULT_SIZE;

    return (
      <div className={styles.inspector}>
        <div className={styles.metrics}>
          <div className={styles.card}>
            <span className={styles.label}>Payload Size</span>
            <span className={styles.value}>
              <span aria-hidden="true">{isOversized ? '🔴' : '🟢'}</span>{' '}
              {formatSize(flightSummary.totalSize)}
            </span>
            <span className={styles.hint}>Total RSC payload</span>
          </div>
          <div className={styles.card}>
            <span className={styles.label}>Total Chunks</span>
            <span className={styles.value}>{flightSummary.totalChunks}</span>
            <span className={styles.hint}>Flight stream entries</span>
          </div>
        </div>

        <section className={styles.section}>
          <h3 className={styles.heading}>Chunk Breakdown</h3>
          {breakdownEntries.length > 0 ? (
            <div className={styles.breakdown}>
              {breakdownEntries.map(([type, count]) => (
                <span key={type} className={styles.chip}>
                  {type}: {count}
                </span>
              ))}
            </div>
          ) : (
            <p className={styles.empty}>None</p>
          )}
        </section>

        <section className={styles.section}>
          <h3 className={styles.heading}>Client Modules</h3>
          {flightSummary.clientModules.length > 0 ? (
            <ul className={styles.modules}>
              {flightSummary.clientModules.map((mod) => (
                <li key={mod} className={styles.entry} title={mod}>
                  {mod}
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.empty}>None detected</p>
          )}
        </section>

        <details className={styles.guide}>
          <summary className={styles.summary}>About Raw Flight vs Resolved</summary>
          <div className={styles.body}>
            <FlightHelp compact />
          </div>
        </details>
      </div>
    );
  }

  const size = appData.pageDataSize || 0;
  const keys = appData.pageDataKeys || 0;
  const page = appData.nextjsPagePath;
  const query = appData.nextjsPageQuery;
  const assetPrefix = appData.nextjsPageAssetPrefix;
  const isOversized = size > DEFAULT_SIZE;

  return (
    <div className={styles.inspector}>
      <div className={styles.metrics}>
        <div className={styles.card}>
          <span className={styles.label}>Size</span>
          <span className={styles.value}>
            <span aria-hidden="true">{isOversized ? '🔴' : '🟢'}</span> {size / 1000} Kb
          </span>
          <span className={styles.hint}>{keys} keys</span>
        </div>
        <div className={styles.card}>
          <span className={styles.label}>Root Keys</span>
          <span className={styles.value}>{keys}</span>
          <span className={styles.hint}>Top-level props</span>
        </div>
      </div>

      <section className={styles.section}>
        <h3 className={styles.heading}>Page Metadata</h3>
        <dl className={styles.list}>
          <div className={styles.row}>
            <dt className={styles.term}>Page</dt>
            <dd className={styles.detail}>{page || '—'}</dd>
          </div>
          <div className={styles.row}>
            <dt className={styles.term}>Query</dt>
            <dd className={styles.detail}>{query ? JSON.stringify(query) : '—'}</dd>
          </div>
          <div className={styles.row}>
            <dt className={styles.term}>Assets</dt>
            <dd className={styles.detail}>{assetPrefix || '—'}</dd>
          </div>
        </dl>
      </section>

      {hotspots.length > 0 && (
        <section className={styles.section}>
          <h3 className={styles.heading}>Largest properties</h3>
          <ul className={styles.hotspots}>
            {hotspots.map((hotspot) => {
              const barWidth = Math.max(4, Math.min(100, Number(hotspot.percentage) || 0));
              return (
                <li key={hotspot.path}>
                  <button
                    type="button"
                    className={styles.hotspot}
                    onClick={() => onSelectHotspot?.(hotspot)}
                    title={`Inspect ${hotspot.path}`}
                  >
                    <div className={styles.top}>
                      <span className={styles.path}>{hotspot.path}</span>
                      <span className={styles.meta}>
                        {formatSize(hotspot.bytes)} ({hotspot.percentage}%)
                      </span>
                    </div>
                    <div className={styles.track} aria-hidden="true">
                      <div
                        className={`${styles.fill} ${getBarToneClass(hotspot.bytes)}`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

PageInfo.propTypes = {
  onSelectHotspot: PropTypes.func,
};

export default PageInfo;
