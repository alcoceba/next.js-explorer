import React from 'react';
import { Context } from '../context/context';
import Badge, { Variant } from './core/badge/Badge';
import Tooltip, { Position } from './core/tooltip/Tooltip';
import { CHUNK_TYPE_DESCRIPTIONS } from './FlightHelp';
import CopyIcon from '../icons/CopyIcon';
import HelpCircleIcon from '../icons/HelpCircleIcon';
import { classNames } from '../utils/classNames';
import * as styles from './PageInfo.module.css';
import { DEFAULT_SIZE, ROUTER } from '../../helpers/constants';
import { deriveRenderingStrategy } from '../../background/utils/pageInsights';
import { copyToClipboard } from '../utils/copy';
import { summarizeFlightData } from '../utils/flightView';
import { formatSize } from '../utils/object';

const STRATEGY_VARIANT = {
  SSR: Variant.INFO,
  SSG: Variant.PRIMARY,
  'ISR / Fallback': Variant.ACCENT,
  CSR: Variant.DEFAULT,
};

const formatTimingDuration = (duration) => {
  const num = Number(duration);
  if (!Number.isFinite(num) || num <= 0) return '0 ms';
  return `${Number(num.toFixed(1))} ms`;
};

const FEATURE_DEFINITIONS = [
  {
    key: 'images',
    label: 'next/image',
    activeTitle: (count) =>
      `next/image: ${count} Next.js optimized ${count === 1 ? 'image' : 'images'} detected on this page`,
    inactiveTitle: 'next/image: 0 detected on this page (checks Next.js optimized <img> elements)',
  },
  {
    key: 'fonts',
    label: 'next/font',
    activeTitle: (count) =>
      `next/font: ${count} Next.js managed ${count === 1 ? 'font' : 'fonts'} detected on this page`,
    inactiveTitle:
      'next/font: 0 detected on this page (checks Next.js font preloads and generated font classes)',
  },
  {
    key: 'scripts',
    label: 'next/script',
    activeTitle: (count) =>
      `next/script: ${count} Next.js managed ${count === 1 ? 'script' : 'scripts'} detected on this page`,
    inactiveTitle: 'next/script: 0 detected on this page (checks <script data-nscript> elements)',
  },
];

const SERVER_TIMING_EMPTY_TITLE =
  'Reads HTTP Server-Timing response headers from server, CDN, or middleware';

const normalizeFeatureCount = (value) => {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
};

function SectionHelpButton({ onClick, label, title }) {
  return (
    <button
      type="button"
      className={styles.helpbtn}
      onClick={onClick}
      aria-label={label}
      title={title}
    >
      <HelpCircleIcon width="13" height="13" />
    </button>
  );
}

function BuildFeaturesSection({ appData, isAppRouter, onCopy, onOpenGuide }) {
  const [copiedBuildId, setCopiedBuildId] = React.useState(false);
  const copyTimeoutRef = React.useRef(null);

  React.useEffect(() => () => clearTimeout(copyTimeoutRef.current), []);

  const insights = appData.insights || null;
  const buildId = appData.buildId || insights?.buildId || null;
  const env = insights?.env || (buildId === 'development' ? 'development' : null);
  const strategy = !isAppRouter
    ? deriveRenderingStrategy({
        gssp: appData.gssp,
        gsp: appData.gsp,
        isFallback: appData.isFallback,
      })
    : null;
  const locale = !isAppRouter ? appData.locale || null : null;
  const defaultLocale = !isAppRouter ? appData.defaultLocale || null : null;
  const features = insights?.features || null;
  const hasInsights = Boolean(insights);
  const showFeatureChips = Boolean(insights || features);

  const featureChips = showFeatureChips
    ? FEATURE_DEFINITIONS.map((def) => {
        const count = normalizeFeatureCount(features?.[def.key]);
        return {
          key: def.key,
          text: `${def.label} · ${count}`,
          count,
          title: count > 0 ? def.activeTitle(count) : def.inactiveTitle,
        };
      })
    : [];

  const serverTiming = Array.isArray(insights?.serverTiming)
    ? insights.serverTiming.filter((entry) => entry?.name)
    : [];

  const hasBadges = Boolean(
    env || strategy || insights?.bundler || insights?.ppr || insights?.reactCompiler
  );
  const hasMetadataRows = Boolean(buildId || locale || defaultLocale);
  const hasContent = hasBadges || hasMetadataRows || showFeatureChips || serverTiming.length > 0;

  if (!hasContent) return null;

  const handleCopyBuildId = async () => {
    if (!buildId) return;
    if (onCopy) {
      await onCopy({ value: buildId });
    } else {
      await copyToClipboard(buildId);
    }
    setCopiedBuildId(true);
    clearTimeout(copyTimeoutRef.current);
    copyTimeoutRef.current = setTimeout(() => setCopiedBuildId(false), 1500);
  };

  return (
    <section className={styles.section}>
      <div className={styles.headingrow}>
        <h3 className={styles.heading}>Build &amp; Features</h3>
        {onOpenGuide && (
          <SectionHelpButton
            onClick={() => onOpenGuide('guide-features')}
            label="Learn about Build & Features"
            title="Open Build & Features in Guide"
          />
        )}
      </div>

      {hasBadges && (
        <div className={styles.badges}>
          {env && (
            <Badge variant={env === 'development' ? Variant.ACCENT : Variant.PRIMARY}>
              {env === 'development' ? 'Development' : 'Production'}
            </Badge>
          )}
          {strategy && (
            <Badge variant={STRATEGY_VARIANT[strategy] || Variant.DEFAULT}>{strategy}</Badge>
          )}
          {insights?.bundler && (
            <Badge variant={Variant.INFO}>
              {insights.bundler === 'turbopack' ? 'Turbopack' : 'Webpack'}
            </Badge>
          )}
          {insights?.ppr && <Badge variant={Variant.ACCENT}>PPR</Badge>}
          {insights?.reactCompiler && <Badge variant={Variant.PRIMARY}>React Compiler</Badge>}
        </div>
      )}

      {hasMetadataRows && (
        <dl className={styles.list}>
          {buildId && (
            <div className={styles.row}>
              <dt className={styles.term}>Build ID</dt>
              <dd className={styles.action}>
                <span className={styles.buildid} title={buildId}>
                  {buildId}
                </span>
                <button
                  type="button"
                  className={styles.copy}
                  onClick={handleCopyBuildId}
                  aria-label="Copy Build ID"
                  title={copiedBuildId ? 'Copied!' : 'Copy Build ID'}
                >
                  <CopyIcon width="13" height="13" />
                  {copiedBuildId && <span className={styles.copied}>Copied</span>}
                </button>
              </dd>
            </div>
          )}
          {locale && (
            <div className={styles.row}>
              <dt className={styles.term}>Locale</dt>
              <dd className={styles.detail}>{locale}</dd>
            </div>
          )}
          {defaultLocale && (
            <div className={styles.row}>
              <dt className={styles.term}>Default Locale</dt>
              <dd className={styles.detail}>{defaultLocale}</dd>
            </div>
          )}
        </dl>
      )}

      {featureChips.length > 0 && (
        <div className={styles.breakdown}>
          {featureChips.map((chip) => (
            <Tooltip key={chip.key} content={chip.title} position={Position.TOP}>
              <span
                className={classNames(
                  styles.chip,
                  styles.chiphelp,
                  chip.count === 0 && styles.chipinactive
                )}
                tabIndex={0}
                aria-label={chip.title}
                data-inactive={chip.count === 0 ? 'true' : undefined}
              >
                {chip.text}
              </span>
            </Tooltip>
          ))}
        </div>
      )}

      {serverTiming.length > 0 ? (
        <div className={styles.timing}>
          <div className={styles.headingrow}>
            <span className={styles.subheading}>Server Timing</span>
            {onOpenGuide && (
              <SectionHelpButton
                onClick={() => onOpenGuide('guide-timing')}
                label="Learn about Server Timing"
                title="Open Server Timing in Guide"
              />
            )}
          </div>
          <dl className={styles.list}>
            {serverTiming.map((entry, idx) => (
              <div
                key={`${entry.name}-${idx}`}
                className={styles.row}
                title={entry.description || entry.name}
              >
                <dt className={styles.metric}>
                  <span>{entry.name}</span>
                  {entry.description && <span className={styles.desc}>{entry.description}</span>}
                </dt>
                <dd className={styles.detail}>{formatTimingDuration(entry.duration)}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        hasInsights && (
          <div className={styles.timingempty} title={SERVER_TIMING_EMPTY_TITLE}>
            <span className={styles.term}>Server Timing</span>
            <div className={styles.timingemptyend}>
              <span className={styles.timingemptyval}>None reported</span>
              {onOpenGuide && (
                <SectionHelpButton
                  onClick={() => onOpenGuide('guide-timing')}
                  label="Learn about Server Timing"
                  title="Open Server Timing in Guide"
                />
              )}
            </div>
          </div>
        )
      )}
    </section>
  );
}

function PageInfo({ flightSummary: flightSummaryProp, onCopy, onOpenGuide }) {
  const [{ appData }] = React.useContext(Context);
  const isAppRouter = appData.nextjsRouter === ROUTER.App;

  const computedFlightSummary = React.useMemo(
    () =>
      isAppRouter && flightSummaryProp === undefined
        ? summarizeFlightData(appData.nextjsPageData)
        : null,
    [isAppRouter, flightSummaryProp, appData.nextjsPageData]
  );
  const flightSummary = flightSummaryProp !== undefined ? flightSummaryProp : computedFlightSummary;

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

        <BuildFeaturesSection
          appData={appData}
          isAppRouter={true}
          onCopy={onCopy}
          onOpenGuide={onOpenGuide}
        />

        <section className={styles.section}>
          <div className={styles.sectionheader}>
            <div className={styles.headingrow}>
              <h3 className={styles.heading}>Chunk Breakdown</h3>
              {onOpenGuide && (
                <SectionHelpButton
                  onClick={() => onOpenGuide('guide-chunks')}
                  label="Learn about Chunk Breakdown"
                  title="Open Chunk Types in Guide"
                />
              )}
            </div>
            <span className={styles.hint}>
              RSC stream entries by protocol type (hover for details)
            </span>
          </div>
          {breakdownEntries.length > 0 ? (
            <div className={styles.breakdown}>
              {breakdownEntries.map(([type, count]) => {
                const description =
                  CHUNK_TYPE_DESCRIPTIONS[type] || CHUNK_TYPE_DESCRIPTIONS.Unknown;
                return (
                  <Tooltip key={type} content={description} position={Position.TOP}>
                    <span
                      className={classNames(styles.chip, styles.chiphelp)}
                      tabIndex={0}
                      aria-label={`${type}: ${count} — ${description}`}
                    >
                      {type}: {count}
                    </span>
                  </Tooltip>
                );
              })}
            </div>
          ) : (
            <p className={styles.empty}>None</p>
          )}
        </section>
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

      <BuildFeaturesSection
        appData={appData}
        isAppRouter={false}
        onCopy={onCopy}
        onOpenGuide={onOpenGuide}
      />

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
    </div>
  );
}

export default PageInfo;
