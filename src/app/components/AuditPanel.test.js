import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AuditPanel from './AuditPanel';
import { ROUTER } from '../../helpers/constants';
import { auditPayload } from '../utils/payloadAudit';

describe('AuditPanel Component', () => {
  it('returns null when auditResult is not provided', () => {
    const { container } = render(<AuditPanel auditResult={null} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders clean summary card and expands passed checks checklist by default when 0 findings exist', () => {
    const cleanAudit = auditPayload({
      router: ROUTER.App,
      pageData: [{ type: 'Data', key: '0', content: { hello: 'world' } }],
      totalSize: 500,
      flightSummary: { totalSize: 500, totalChunks: 1, clientModules: [] },
    });

    const onOpenGuide = jest.fn();
    const { container } = render(<AuditPanel auditResult={cleanAudit} onOpenGuide={onOpenGuide} />);

    expect(screen.getByText('10 / 10 checks passed')).toBeInTheDocument();
    expect(screen.getByText('All clear')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Findings' })).not.toBeInTheDocument();

    const details = container.querySelector('details');
    expect(details).toBeInTheDocument();
    expect(details).toHaveAttribute('open');
    expect(screen.getByText('Passed checks (10)')).toBeInTheDocument();
    expect(screen.getByText('Production mode on public host')).toBeInTheDocument();
    expect(screen.getByText('RSC Flight chunk count')).toBeInTheDocument();
  });

  it('renders severity pills, ordered findings with category, tip, bytes, clickable hotspots, and collapsed passed checks when findings exist', async () => {
    const user = userEvent.setup();
    const onSelectHotspot = jest.fn();
    const onOpenGuide = jest.fn();

    const auditWithFindings = auditPayload({
      router: ROUTER.Pages,
      pageData: {
        pageProps: {
          heroImg: `data:image/png;base64,${'A'.repeat(35000)}`,
          items: Array.from({ length: 105 }, (_, i) => i),
          deep: Array.from({ length: 16 }).reduce((acc) => ({ n: acc }), 'leaf'),
          pad1: 'a'.repeat(9000),
          pad2: 'b'.repeat(9000),
          pad3: 'c'.repeat(9000),
          pad4: 'd'.repeat(9000),
        },
      },
      totalSize: 75000,
    });

    const { container } = render(
      <AuditPanel
        auditResult={auditWithFindings}
        onSelectHotspot={onSelectHotspot}
        onOpenGuide={onOpenGuide}
      />
    );

    expect(screen.getByText('5 / 8 checks passed')).toBeInTheDocument();
    expect(screen.getByText('1 critical')).toBeInTheDocument();
    expect(screen.getByText('1 warning')).toBeInTheDocument();
    expect(screen.getByText('1 info')).toBeInTheDocument();

    // Findings are ordered critical -> warn -> info
    const findingHeadings = screen
      .getAllByRole('button')
      .filter((btn) => !btn.getAttribute('aria-label'))
      .map((btn) => btn.textContent);
    expect(findingHeadings[0]).toContain('Inline Base64 image');
    expect(findingHeadings[0]).toContain('Size');
    expect(findingHeadings[0]).toContain('Tip:');
    expect(findingHeadings[1]).toContain('Large unpaginated array');
    expect(findingHeadings[1]).toContain('Performance');
    expect(findingHeadings[2]).toContain('Deeply nested payload');
    expect(findingHeadings[2]).toContain('Structure');

    // Clicking a clickable finding invokes onSelectHotspot with its hotspot
    await user.click(screen.getByRole('button', { name: /Inline Base64 image/i }));
    expect(onSelectHotspot).toHaveBeenCalledWith({
      key: 'heroImg',
      path: 'pageProps.heroImg',
    });

    // Clicking ? opens Guide at #guide-audit
    await user.click(screen.getByRole('button', { name: 'Learn about Payload Audit' }));
    expect(onOpenGuide).toHaveBeenCalledWith('guide-audit');

    // Passed checks checklist is collapsed by default when findings exist
    const details = container.querySelector('details');
    expect(details).toBeInTheDocument();
    expect(details).not.toHaveAttribute('open');
    expect(screen.getByText('Passed checks (5)')).toBeInTheDocument();
  });

  it('renders non-hotspot findings as non-button cards alongside clickable hotspot findings', async () => {
    const user = userEvent.setup();
    const onSelectHotspot = jest.fn();

    const auditRes = auditPayload({
      router: ROUTER.App,
      pageData: [{ type: 'Data', key: '7', content: { ok: true } }],
      totalSize: 300000,
      flightSummary: { totalSize: 300000, totalChunks: 450, clientModules: [] },
      insights: { env: 'development' },
      pageUrl: 'https://staging.example.com/',
    });

    render(<AuditPanel auditResult={auditRes} onSelectHotspot={onSelectHotspot} />);

    expect(screen.getByText('Development mode on non-local host')).toBeInTheDocument();
    expect(screen.getByText('Critically oversized payload')).toBeInTheDocument();
    expect(screen.getByText('Excessive RSC Flight chunks')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Critically oversized payload/i })
    ).not.toBeInTheDocument();

    // Toggling Passed checks summary opens the checklist
    await user.click(screen.getByText(/Passed checks \(7\)/));
    expect(screen.getByText('No oversized inline assets')).toBeInTheDocument();
  });

  it('triggers onCopyReport and onExportReport when Markdown report actions are provided', async () => {
    const user = userEvent.setup();
    const onCopyReport = jest.fn().mockResolvedValue();
    const onExportReport = jest.fn();

    render(
      <AuditPanel
        auditResult={{
          score: 'good',
          counts: { critical: 0, warn: 0, info: 0 },
          findings: [],
          totalChecks: 1,
          passedCount: 1,
          checks: [],
        }}
        onCopyReport={onCopyReport}
        onExportReport={onExportReport}
      />
    );

    await user.click(screen.getByRole('button', { name: /copy \.md/i }));
    expect(onCopyReport).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /export \.md/i }));
    expect(onExportReport).toHaveBeenCalledTimes(1);
  });
});
