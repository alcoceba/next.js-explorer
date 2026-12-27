import { ROUTER } from '../../helpers/constants';
import { getLargestFlightChunks, summarizeFlightData } from './flightView';
import { formatSize, getLargestProps } from './object';

const SEVERITY_EMOJI = {
  critical: '🔴',
  warn: '🟠',
  info: '🔵',
};

const formatSignedBytes = (delta) => {
  if (!Number.isFinite(delta) || delta === 0) return '0 bytes';
  const sign = delta > 0 ? '+' : '-';
  return `${sign}${formatSize(Math.abs(delta))}`;
};

export function buildAuditMarkdownReport({
  appData = {},
  auditResult = null,
  diffResult = null,
  flightSummary = null,
} = {}) {
  const isAppRouter = appData?.nextjsRouter === ROUTER.App;
  const routerLabel = isAppRouter ? 'App Router (RSC Flight)' : 'Pages Router (__NEXT_DATA__)';
  const resolvedSummary =
    isAppRouter && !flightSummary ? summarizeFlightData(appData?.nextjsPageData) : flightSummary;
  const totalBytes = isAppRouter
    ? (resolvedSummary?.totalSize ?? 0)
    : Number(appData?.pageDataSize) || 0;

  const lines = [];
  lines.push('# Next.js Explorer — Payload Audit Report');
  lines.push('');

  const pageLabel = appData?.pageUrl || appData?.nextjsPagePath || 'Unknown page';
  lines.push(`- **Page:** ${pageLabel}`);
  lines.push(`- **Router:** ${routerLabel}`);

  const versionParts = [];
  if (appData?.nextjsVersion) versionParts.push(`Next.js v${appData.nextjsVersion}`);
  if (appData?.reactVersion) versionParts.push(`React v${appData.reactVersion}`);
  if (versionParts.length > 0) {
    lines.push(`- **Versions:** ${versionParts.join(' · ')}`);
  }

  const insights = appData?.insights || null;
  if (insights?.env || insights?.bundler || insights?.ppr) {
    const buildParts = [];
    if (insights.env) buildParts.push(insights.env);
    if (insights.bundler) buildParts.push(insights.bundler);
    if (insights.ppr) buildParts.push('PPR');
    if (insights.reactCompiler) buildParts.push('React Compiler');
    lines.push(`- **Build:** ${buildParts.join(' · ')}`);
  }

  lines.push(`- **Payload Size:** ${formatSize(totalBytes)}`);
  lines.push('');

  if (auditResult) {
    const counts = auditResult.counts || { critical: 0, warn: 0, info: 0 };
    const passedCount =
      typeof auditResult.passedCount === 'number'
        ? auditResult.passedCount
        : (auditResult.checks || []).filter((c) => c.status === 'pass').length;
    const totalChecks =
      typeof auditResult.totalChecks === 'number'
        ? auditResult.totalChecks
        : (auditResult.checks || []).length;

    lines.push('## Audit Summary');
    lines.push('');
    lines.push(
      `- **Status:** \`${auditResult.score || 'good'}\` (${passedCount}/${totalChecks} checks passed)`
    );
    lines.push(
      `- **Findings:** ${counts.critical || 0} critical · ${counts.warn || 0} warnings · ${counts.info || 0} info`
    );
    lines.push('');

    const findings = Array.isArray(auditResult.findings) ? auditResult.findings : [];
    if (findings.length > 0) {
      lines.push('### Findings');
      lines.push('');
      findings.forEach((finding) => {
        const badge = SEVERITY_EMOJI[finding.severity] || '•';
        const sizeSuffix =
          typeof finding.bytes === 'number' && finding.bytes > 0
            ? ` (${formatSize(finding.bytes)})`
            : '';
        lines.push(
          `- ${badge} **[${(finding.severity || 'info').toUpperCase()}] ${finding.title}**${sizeSuffix}`
        );
        if (finding.detail) {
          lines.push(`  - ${finding.detail}`);
        }
        if (finding.tip) {
          lines.push(`  - _Tip:_ ${finding.tip}`);
        }
      });
      lines.push('');
    }
  }

  const hotspots = isAppRouter
    ? getLargestFlightChunks(appData?.nextjsPageData, 5).map((item) => ({
        label: item.label,
        bytes: item.bytes,
        percentage: item.percentage,
      }))
    : getLargestProps(appData?.nextjsPageData, 5).map((item) => ({
        label: item.path || item.key,
        bytes: item.bytes,
        percentage: item.percentage,
      }));

  if (hotspots.length > 0) {
    lines.push(isAppRouter ? '## Largest RSC Chunks' : '## Largest Props');
    lines.push('');
    lines.push('| Branch | Size | Share |');
    lines.push('| :--- | ---: | ---: |');
    hotspots.forEach((item) => {
      lines.push(`| \`${item.label}\` | ${formatSize(item.bytes)} | ${item.percentage}% |`);
    });
    lines.push('');
  }

  if (diffResult) {
    const counts = diffResult.counts || { added: 0, changed: 0, removed: 0 };
    lines.push('## Snapshot Diff');
    lines.push('');
    lines.push(
      `- **Size Delta:** ${formatSignedBytes(diffResult.sizeDelta)} (${formatSize(diffResult.beforeSize || 0)} → ${formatSize(diffResult.afterSize || 0)})`
    );
    lines.push(
      `- **Changes:** +${counts.added} added · ~${counts.changed} changed · -${counts.removed} removed`
    );

    const items = Array.isArray(diffResult.items) ? diffResult.items.slice(0, 10) : [];
    if (items.length > 0) {
      lines.push('');
      items.forEach((item) => {
        const prefix = item.kind === 'added' ? '+' : item.kind === 'removed' ? '-' : '~';
        lines.push(`- \`${prefix}\` \`${item.path}\` (${formatSignedBytes(item.bytesDelta)})`);
      });
    }
    lines.push('');
  }

  return lines.join('\n').trimEnd() + '\n';
}

export function downloadMarkdownReport(markdown, filename = `nextjs-audit-${Date.now()}.md`) {
  if (typeof markdown !== 'string') return;
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const element = document.createElement('a');
  element.href = url;
  element.download = filename;
  document.body.appendChild(element);
  element.click();
  element.remove();
  setTimeout(() => {
    URL.revokeObjectURL?.(url);
  }, 1000);
}
