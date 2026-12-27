import React, { useEffect, useMemo, useState } from 'react';
import CheckIcon from '../icons/CheckIcon';
import ChevronDownIcon from '../icons/ChevronDownIcon';
import CopyIcon from '../icons/CopyIcon';
import DownloadIcon from '../icons/DownloadIcon';
import HelpCircleIcon from '../icons/HelpCircleIcon';
import { classNames } from '../utils/classNames';
import { formatSize } from '../utils/object';
import * as styles from './AuditPanel.module.css';

const SEVERITY_RANK = {
  critical: 0,
  warn: 1,
  info: 2,
};

const SEVERITY_LABEL = {
  critical: 'Critical',
  warn: 'Warn',
  info: 'Info',
};

const CATEGORY_LABEL = {
  security: 'Security',
  size: 'Size',
  performance: 'Performance',
  structure: 'Structure',
};

function AuditPanel({ auditResult, onSelectHotspot, onOpenGuide, onCopyReport, onExportReport }) {
  const [reportCopied, setReportCopied] = useState(false);
  const copyTimerRef = React.useRef(null);

  useEffect(() => () => clearTimeout(copyTimerRef.current), []);

  const handleCopyReport = async () => {
    if (!onCopyReport) return;
    await onCopyReport();
    setReportCopied(true);
    clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setReportCopied(false), 1500);
  };
  const findings = useMemo(
    () => (Array.isArray(auditResult?.findings) ? auditResult.findings : []),
    [auditResult]
  );
  const checks = useMemo(
    () => (Array.isArray(auditResult?.checks) ? auditResult.checks : []),
    [auditResult]
  );

  const hasFindings = findings.length > 0;
  const [passedOpen, setPassedOpen] = useState(!hasFindings);

  useEffect(() => {
    setPassedOpen(!hasFindings);
  }, [hasFindings]);

  const orderedFindings = useMemo(
    () =>
      [...findings].sort(
        (a, b) =>
          (SEVERITY_RANK[a.severity] ?? 99) - (SEVERITY_RANK[b.severity] ?? 99) ||
          (b.bytes || 0) - (a.bytes || 0)
      ),
    [findings]
  );

  const passedChecks = useMemo(() => checks.filter((check) => check.status === 'pass'), [checks]);

  if (!auditResult) return null;

  const counts = auditResult.counts || { critical: 0, warn: 0, info: 0 };
  const totalChecks =
    typeof auditResult.totalChecks === 'number' ? auditResult.totalChecks : checks.length;
  const passedCount =
    typeof auditResult.passedCount === 'number' ? auditResult.passedCount : passedChecks.length;

  const summaryTone = !hasFindings
    ? 'ok'
    : counts.critical > 0
      ? 'critical'
      : counts.warn > 0
        ? 'warn'
        : 'info';

  return (
    <div className={styles.panel} aria-label="Payload Audit">
      <section className={classNames(styles.summarycard, styles[`summarycard${summaryTone}`])}>
        <div className={styles.summarytop}>
          <div className={styles.summaryheadline}>
            <span className={classNames(styles.summaryratio, styles[`summaryratio${summaryTone}`])}>
              {passedCount} / {totalChecks} checks passed
            </span>
            <span className={styles.summarysub}>
              {hasFindings
                ? `${findings.length} ${findings.length === 1 ? 'finding' : 'findings'} across ${totalChecks - passedCount} ${totalChecks - passedCount === 1 ? 'check' : 'checks'}`
                : 'No serialization, security, or performance issues detected'}
            </span>
          </div>

          {onOpenGuide && (
            <button
              type="button"
              className={styles.helpbtn}
              onClick={() => onOpenGuide('guide-audit')}
              aria-label="Learn about Payload Audit"
              title="Open Payload Audit in Guide"
            >
              <HelpCircleIcon width="13" height="13" />
            </button>
          )}
        </div>

        <div className={styles.summaryfooter}>
          <div className={styles.pills}>
            {!hasFindings ? (
              <span className={classNames(styles.pill, styles.pillok)}>
                <CheckIcon width="11" height="11" aria-hidden="true" />
                <span>All clear</span>
              </span>
            ) : (
              <>
                {counts.critical > 0 && (
                  <span className={classNames(styles.pill, styles.pillcritical)}>
                    {counts.critical} critical
                  </span>
                )}
                {counts.warn > 0 && (
                  <span className={classNames(styles.pill, styles.pillwarn)}>
                    {counts.warn} {counts.warn === 1 ? 'warning' : 'warnings'}
                  </span>
                )}
                {counts.info > 0 && (
                  <span className={classNames(styles.pill, styles.pillinfo)}>
                    {counts.info} info
                  </span>
                )}
              </>
            )}
          </div>

          {(onCopyReport || onExportReport) && (
            <div className={styles.reportactions}>
              {onCopyReport && (
                <button
                  type="button"
                  className={styles.reportbtn}
                  onClick={handleCopyReport}
                  title="Copy audit report as Markdown"
                >
                  <CopyIcon width="12" height="12" aria-hidden="true" />
                  <span>{reportCopied ? 'Copied' : 'Copy .md'}</span>
                </button>
              )}
              {onExportReport && (
                <button
                  type="button"
                  className={styles.reportbtn}
                  onClick={onExportReport}
                  title="Download audit report as Markdown"
                >
                  <DownloadIcon width="12" height="12" aria-hidden="true" />
                  <span>Export .md</span>
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {hasFindings && (
        <section className={styles.section}>
          <h3 className={styles.heading}>Findings</h3>
          <ul className={styles.list}>
            {orderedFindings.map((finding, idx) => {
              const severity = finding.severity || 'info';
              const severityLabel = SEVERITY_LABEL[severity] || 'Info';
              const categoryKey = finding.category || '';
              const categoryLabel = CATEGORY_LABEL[categoryKey] || null;
              const hasBytes = typeof finding.bytes === 'number' && finding.bytes > 0;
              const hotspotLabel = finding.hotspot?.label || finding.hotspot?.path || null;

              const content = (
                <>
                  <div className={styles.cardtop}>
                    <span className={styles.titlegroup}>
                      <span
                        className={classNames(styles.dot, styles[`dot${severity}`])}
                        aria-hidden="true"
                      />
                      <span className={styles.title}>{finding.title}</span>
                    </span>
                    <span className={styles.meta}>
                      {hasBytes && (
                        <span className={styles.bytes}>{formatSize(finding.bytes)}</span>
                      )}
                      <span className={classNames(styles.sevpill, styles[`sevpill${severity}`])}>
                        {severityLabel}
                      </span>
                    </span>
                  </div>

                  {categoryLabel && (
                    <div className={styles.tags}>
                      <span className={classNames(styles.category, styles[`cat${categoryKey}`])}>
                        {categoryLabel}
                      </span>
                    </div>
                  )}

                  <span className={styles.detail}>{finding.detail}</span>

                  {finding.tip && (
                    <span className={styles.tip}>
                      <strong className={styles.tiplabel}>Tip:</strong> {finding.tip}
                    </span>
                  )}

                  {hotspotLabel && <span className={styles.jump}>Jump to {hotspotLabel} →</span>}
                </>
              );

              const cardClasses = classNames(
                styles.card,
                styles[`card${severity}`],
                finding.hotspot && styles.cardclickable
              );

              return (
                <li key={`${finding.id}-${idx}`}>
                  {finding.hotspot ? (
                    <button
                      type="button"
                      className={cardClasses}
                      onClick={() => onSelectHotspot?.(finding.hotspot)}
                      title={`Inspect ${hotspotLabel || finding.title}`}
                    >
                      {content}
                    </button>
                  ) : (
                    <div className={cardClasses}>{content}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {passedChecks.length > 0 && (
        <details
          className={styles.passeddetails}
          open={passedOpen}
          onToggle={(event) => setPassedOpen(event.currentTarget.open)}
        >
          <summary className={styles.passedsummary}>
            <span className={styles.passedtitle}>
              <ChevronDownIcon
                width="13"
                height="13"
                className={classNames(styles.chevron, passedOpen && styles.chevronopen)}
                aria-hidden="true"
              />
              <span>Passed checks ({passedChecks.length})</span>
            </span>
            <span className={styles.passedokcount}>
              <CheckIcon width="11" height="11" aria-hidden="true" />
              <span>
                {passedChecks.length}/{totalChecks}
              </span>
            </span>
          </summary>

          <ul className={styles.passedlist}>
            {passedChecks.map((check) => (
              <li key={check.id} className={styles.passeditem}>
                <span className={styles.passcheck} aria-hidden="true">
                  ✓
                </span>
                <div className={styles.passedbody}>
                  <span className={styles.passedlabel}>{check.label}</span>
                  <span className={styles.passeddesc}>{check.summary}</span>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export default AuditPanel;
