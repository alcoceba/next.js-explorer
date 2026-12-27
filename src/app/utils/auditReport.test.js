import { ROUTER } from '../../helpers/constants';
import { buildAuditMarkdownReport, downloadMarkdownReport } from './auditReport';

describe('auditReport utilities', () => {
  it('builds a Markdown report with audit findings, hotspots, and diff summary', () => {
    const markdown = buildAuditMarkdownReport({
      appData: {
        nextjsRouter: ROUTER.Pages,
        nextjsVersion: '15.2.0',
        reactVersion: '19.1.0',
        pageUrl: 'https://example.com/pricing',
        pageDataSize: 160000,
        insights: { env: 'production', bundler: 'turbopack', ppr: true },
        nextjsPageData: {
          pageProps: {
            plans: 'x'.repeat(2000),
            faq: 'y'.repeat(500),
          },
        },
      },
      auditResult: {
        score: 'warn',
        passedCount: 8,
        totalChecks: 10,
        counts: { critical: 0, warn: 1, info: 1 },
        findings: [
          {
            id: 'oversized-payload',
            severity: 'warn',
            title: 'Payload exceeds 128 KB budget',
            detail: 'Payload is 160.0 Kb.',
            tip: 'Trim unused props.',
            bytes: 160000,
          },
        ],
      },
      diffResult: {
        beforeSize: 120000,
        afterSize: 160000,
        sizeDelta: 40000,
        counts: { added: 1, changed: 2, removed: 0 },
        items: [{ kind: 'added', path: 'pageProps.plans', bytesDelta: 40000 }],
      },
    });

    expect(markdown).toContain('# Next.js Explorer — Payload Audit Report');
    expect(markdown).toContain('https://example.com/pricing');
    expect(markdown).toContain('Next.js v15.2.0 · React v19.1.0');
    expect(markdown).toContain('production · turbopack · PPR');
    expect(markdown).toContain('8/10 checks passed');
    expect(markdown).toContain('[WARN] Payload exceeds 128 KB budget');
    expect(markdown).toContain('## Largest Props');
    expect(markdown).toContain('`pageProps.plans`');
    expect(markdown).toContain('## Snapshot Diff');
    expect(markdown).toContain('+40.0 Kb');
  });

  it('downloads Markdown report via object URL', () => {
    const createObjectURL = jest.fn(() => 'blob:report');
    const revokeObjectURL = jest.fn();
    globalThis.URL.createObjectURL = createObjectURL;
    globalThis.URL.revokeObjectURL = revokeObjectURL;
    const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    downloadMarkdownReport('# Report\n', 'audit.md');

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();
  });
});
