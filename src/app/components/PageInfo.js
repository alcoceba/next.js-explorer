import PropTypes from 'prop-types';
import React from 'react';
import { Context } from '../context/context';
import Badge, { Variant } from './core/badge/Badge';
import Popover from './core/popover/Popover';
import { CHUNK_TYPE_DESCRIPTIONS } from './FlightHelp';
import CheckIcon from '../icons/CheckIcon';
import ChevronDownIcon from '../icons/ChevronDownIcon';
import CopyIcon from '../icons/CopyIcon';
import HelpCircleIcon from '../icons/HelpCircleIcon';
import SparklesIcon from '../icons/SparklesIcon';
import { classNames } from '../utils/classNames';
import * as styles from './PageInfo.module.css';
import { DEFAULT_SIZE, ROUTER, THRESHOLD_MODEL_SIZE } from '../../helpers/constants';
import { deriveRenderingStrategy } from '../../background/utils/pageInsights';
import { AI_COPY_BUDGET, AI_COPY_BUDGET_OPTIONS, formatTokenCount } from '../utils/aiSummary';
import { copyToClipboard } from '../utils/copy';
import { getLargestFlightChunks, summarizeFlightData } from '../utils/flightView';
import { formatSize, getLargestProps } from '../utils/object';

const STRATEGY_VARIANT = {
  SSR: Variant.INFO,
  SSG: Variant.PRIMARY,
  'ISR / Fallback': Variant.ACCENT,
  CSR: Variant.DEFAULT,
};

const getBarToneClass = (bytes) => {
  if (bytes > THRESHOLD_MODEL_SIZE.CRITICAL) return styles.critical;
  if (bytes > THRESHOLD_MODEL_SIZE.ALERT) return styles.alert;
  if (bytes > THRESHOLD_MODEL_SIZE.WARN) return styles.warn;
  return styles.normal;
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

SectionHelpButton.propTypes = {
  onClick: PropTypes.func.isRequired,
  label: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
};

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

  const hasBadges = Boolean(env || strategy);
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
            <span
              key={chip.key}
              className={classNames(
                styles.chip,
                styles.chiphelp,
                chip.count === 0 && styles.chipinactive
              )}
              title={chip.title}
              data-inactive={chip.count === 0 ? 'true' : undefined}
            >
              {chip.text}
            </span>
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

BuildFeaturesSection.propTypes = {
  appData: PropTypes.object.isRequired,
  isAppRouter: PropTypes.bool.isRequired,
  onCopy: PropTypes.func,
  onOpenGuide: PropTypes.func,
};

function AiCopySplitButton({
  onCopyAiSummary,
  aiCopyBudget = AI_COPY_BUDGET.BALANCED,
  onAiCopyBudgetChange,
  aiCopyFocusContext = false,
  onAiCopyFocusContextChange,
  aiEstimatedTokens = null,
  hasActiveSearch = false,
}) {
  const [optionsOpen, setOptionsOpen] = React.useState(false);
  const handleCloseOptions = React.useCallback(() => setOptionsOpen(false), []);

  const tokenLabel =
    typeof aiEstimatedTokens === 'number' && Number.isFinite(aiEstimatedTokens)
      ? formatTokenCount(aiEstimatedTokens)
      : null;

  return (
    <div className={styles.actions}>
      <div className={styles.aisplit}>
        <button
          type="button"
          className={styles.aimain}
          onClick={onCopyAiSummary}
          title="Copy Markdown context for LLMs"
        >
          <SparklesIcon width="15" height="15" />
          <span>Copy AI context</span>
          {tokenLabel && <span className={styles.aitokens}>{tokenLabel}</span>}
        </button>

        <Popover
          open={optionsOpen}
          onClose={handleCloseOptions}
          role="dialog"
          align="right"
          ariaLabel="AI copy options"
          trigger={
            <button
              type="button"
              className={`${styles.aicaret} ${optionsOpen ? styles.aicaretopen : ''}`}
              onClick={() => setOptionsOpen((prev) => !prev)}
              aria-label="AI copy options"
              title="AI copy options"
            >
              <ChevronDownIcon width="14" height="14" />
            </button>
          }
        >
          <div className={styles.aipopover}>
            <span className={styles.aipopovertitle}>Token budget</span>
            {AI_COPY_BUDGET_OPTIONS.map((option) => {
              const isActive = option.id === aiCopyBudget;
              return (
                <button
                  key={option.id}
                  type="button"
                  className={`${styles.budgetoption} ${isActive ? styles.budgetactive : ''}`}
                  aria-pressed={isActive}
                  onClick={() => onAiCopyBudgetChange?.(option.id)}
                >
                  <span className={styles.budgettop}>
                    <span className={styles.budgetlabel}>
                      {option.label} · {option.approxTokens}
                    </span>
                    {isActive && (
                      <CheckIcon width="14" height="14" className={styles.budgetcheck} />
                    )}
                  </span>
                  <span className={styles.budgetdesc}>{option.description}</span>
                </button>
              );
            })}

            <div className={styles.aidivider} role="separator" />

            <label className={styles.focustoggle}>
              <input
                type="checkbox"
                className={styles.focuscheckbox}
                checked={Boolean(aiCopyFocusContext)}
                onChange={(event) => onAiCopyFocusContextChange?.(event.target.checked)}
              />
              <span>{hasActiveSearch ? 'Only search matches' : 'Only expanded nodes'}</span>
            </label>
          </div>
        </Popover>
      </div>
    </div>
  );
}

AiCopySplitButton.propTypes = {
  onCopyAiSummary: PropTypes.func.isRequired,
  aiCopyBudget: PropTypes.oneOf(Object.values(AI_COPY_BUDGET)),
  onAiCopyBudgetChange: PropTypes.func,
  aiCopyFocusContext: PropTypes.bool,
  onAiCopyFocusContextChange: PropTypes.func,
  aiEstimatedTokens: PropTypes.number,
  hasActiveSearch: PropTypes.bool,
};

function PageInfo({
  onSelectHotspot,
  onCopy,
  onOpenGuide,
  onCopyAiSummary,
  aiCopyBudget = AI_COPY_BUDGET.BALANCED,
  onAiCopyBudgetChange,
  aiCopyFocusContext = false,
  onAiCopyFocusContextChange,
  aiEstimatedTokens = null,
  hasActiveSearch = false,
}) {
  const [{ appData }] = React.useContext(Context);
  const isAppRouter = appData.nextjsRouter === ROUTER.App;

  const flightSummary = React.useMemo(
    () => (isAppRouter ? summarizeFlightData(appData.nextjsPageData) : null),
    [isAppRouter, appData.nextjsPageData]
  );

  const largestChunks = React.useMemo(
    () => (isAppRouter ? getLargestFlightChunks(appData.nextjsPageData, 5) : []),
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

        <BuildFeaturesSection
          appData={appData}
          isAppRouter={true}
          onCopy={onCopy}
          onOpenGuide={onOpenGuide}
        />

        {largestChunks.length > 0 && (
          <section className={styles.section}>
            <h3 className={styles.heading}>Largest Chunks</h3>
            <ul className={styles.hotspots}>
              {largestChunks.map((chunk) => {
                const barWidth = Math.max(4, Math.min(100, Number(chunk.percentage) || 0));
                return (
                  <li key={`${chunk.key}-${chunk.index}`}>
                    <button
                      type="button"
                      className={styles.hotspot}
                      onClick={() => onSelectHotspot?.(chunk)}
                      title={`Inspect ${chunk.label}`}
                    >
                      <div className={styles.top}>
                        <span className={styles.path}>{chunk.label}</span>
                        <span className={styles.meta}>
                          {formatSize(chunk.bytes)} ({chunk.percentage}%)
                        </span>
                      </div>
                      <div className={styles.track} aria-hidden="true">
                        <div
                          className={`${styles.fill} ${getBarToneClass(chunk.bytes)}`}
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
              {breakdownEntries.map(([type, count]) => (
                <span
                  key={type}
                  className={classNames(styles.chip, styles.chiphelp)}
                  title={CHUNK_TYPE_DESCRIPTIONS[type] || CHUNK_TYPE_DESCRIPTIONS.Unknown}
                >
                  {type}: {count}
                </span>
              ))}
            </div>
          ) : (
            <p className={styles.empty}>None</p>
          )}
        </section>

        <section className={styles.section}>
          <div className={styles.sectionheader}>
            <div className={styles.headingrow}>
              <h3 className={styles.heading}>Client Modules</h3>
              {onOpenGuide && (
                <SectionHelpButton
                  onClick={() => onOpenGuide('guide-modules')}
                  label="Learn about Client Modules"
                  title="Open Client Modules in Guide"
                />
              )}
            </div>
            <span className={styles.hint}>
              &apos;use client&apos; boundaries hydrated in the browser
            </span>
          </div>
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

        {onCopyAiSummary && (
          <AiCopySplitButton
            onCopyAiSummary={onCopyAiSummary}
            aiCopyBudget={aiCopyBudget}
            onAiCopyBudgetChange={onAiCopyBudgetChange}
            aiCopyFocusContext={aiCopyFocusContext}
            onAiCopyFocusContextChange={onAiCopyFocusContextChange}
            aiEstimatedTokens={aiEstimatedTokens}
            hasActiveSearch={hasActiveSearch}
          />
        )}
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

      {onCopyAiSummary && (
        <AiCopySplitButton
          onCopyAiSummary={onCopyAiSummary}
          aiCopyBudget={aiCopyBudget}
          onAiCopyBudgetChange={onAiCopyBudgetChange}
          aiCopyFocusContext={aiCopyFocusContext}
          onAiCopyFocusContextChange={onAiCopyFocusContextChange}
          aiEstimatedTokens={aiEstimatedTokens}
          hasActiveSearch={hasActiveSearch}
        />
      )}
    </div>
  );
}

PageInfo.propTypes = {
  onSelectHotspot: PropTypes.func,
  onCopy: PropTypes.func,
  onOpenGuide: PropTypes.func,
  onCopyAiSummary: PropTypes.func,
  aiCopyBudget: PropTypes.oneOf(Object.values(AI_COPY_BUDGET)),
  onAiCopyBudgetChange: PropTypes.func,
  aiCopyFocusContext: PropTypes.bool,
  onAiCopyFocusContextChange: PropTypes.func,
  aiEstimatedTokens: PropTypes.number,
  hasActiveSearch: PropTypes.bool,
};

export default PageInfo;
