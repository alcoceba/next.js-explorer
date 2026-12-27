import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ROUTER } from '../../helpers/constants';
import { diffSnapshots } from '../utils/snapshotDiff';
import DiffPanel from './DiffPanel';

describe('DiffPanel Component', () => {
  it('renders empty state with Pin current as baseline button when diffResult is null', async () => {
    const user = userEvent.setup();
    const onPinBaseline = jest.fn();
    const onOpenGuide = jest.fn();

    render(<DiffPanel diffResult={null} onPinBaseline={onPinBaseline} onOpenGuide={onOpenGuide} />);

    expect(screen.getByText('No baseline to compare yet')).toBeInTheDocument();
    const pinButton = screen.getByRole('button', { name: /Pin current as baseline/i });
    await user.click(pinButton);
    expect(onPinBaseline).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Learn about Snapshot Diff' }));
    expect(onOpenGuide).toHaveBeenCalledWith('guide-diff');
  });

  it('renders summary delta, counters, filters, previews, and hotspot clicks for Pages Router diff', async () => {
    const user = userEvent.setup();
    const onPinBaseline = jest.fn();
    const onClearBaseline = jest.fn();
    const onSelectHotspot = jest.fn();

    const diffResult = diffSnapshots({
      router: ROUTER.Pages,
      beforeData: {
        page: '/products',
        pageProps: {
          title: 'Catalog',
          deprecatedBanner: 'Old announcement banner',
        },
      },
      afterData: {
        page: '/products',
        pageProps: {
          title: 'Summer Catalog',
          featuredProducts: ['a', 'b', 'c', 'd'],
        },
      },
      beforeSize: 20000,
      afterSize: 34200,
    });

    render(
      <DiffPanel
        diffResult={diffResult}
        baselineMeta={{
          label: 'Previous refresh',
          timestamp: 1700000000000,
          url: 'https://example.com/products?page=1',
        }}
        currentMeta={{
          timestamp: 1700000030000,
          url: 'https://example.com/products?page=2',
        }}
        isPinned={false}
        onPinBaseline={onPinBaseline}
        onClearBaseline={onClearBaseline}
        onSelectHotspot={onSelectHotspot}
      />
    );

    const deltaEl = screen.getByText('+14.2 KB');
    expect(deltaEl).toHaveAttribute('data-tone', 'warn');
    expect(screen.getByText('Previous refresh')).toBeInTheDocument();
    expect(screen.getByText('/products?page=1 → /products?page=2')).toBeInTheDocument();
    expect(screen.getByText('+1 added')).toBeInTheDocument();
    expect(screen.getByText('~1 changed')).toBeInTheDocument();
    expect(screen.getByText('-1 removed')).toBeInTheDocument();

    // Preview text for changed item
    expect(screen.getByText('"Catalog"')).toBeInTheDocument();
    expect(screen.getByText('"Summer Catalog"')).toBeInTheDocument();

    // Added & changed items are clickable buttons, removed item is not clickable
    const addedButton = screen.getByRole('button', { name: /pageProps\.featuredProducts/i });
    await user.click(addedButton);
    expect(onSelectHotspot).toHaveBeenCalledWith({
      key: 'featuredProducts',
      path: 'pageProps.featuredProducts',
    });

    expect(
      screen.queryByRole('button', { name: /pageProps\.deprecatedBanner/i })
    ).not.toBeInTheDocument();
    expect(screen.getByText('pageProps.deprecatedBanner')).toBeInTheDocument();
    expect(screen.getByText('Removed from current snapshot')).toBeInTheDocument();

    // Filter to Added only
    await user.click(screen.getByRole('button', { name: /^Added/i }));
    expect(screen.getByText('pageProps.featuredProducts')).toBeInTheDocument();
    expect(screen.queryByText('pageProps.title')).not.toBeInTheDocument();
    expect(screen.queryByText('pageProps.deprecatedBanner')).not.toBeInTheDocument();

    // Filter to Removed only
    await user.click(screen.getByRole('button', { name: /^Removed/i }));
    expect(screen.getByText('pageProps.deprecatedBanner')).toBeInTheDocument();
    expect(screen.queryByText('pageProps.featuredProducts')).not.toBeInTheDocument();

    // Pin & Clear controls
    await user.click(screen.getByRole('button', { name: /Pin current/i }));
    expect(onPinBaseline).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onClearBaseline).toHaveBeenCalledTimes(1);
  });

  it('supports keyboard navigation across filter buttons', async () => {
    const user = userEvent.setup();
    const diffResult = diffSnapshots({
      router: ROUTER.Pages,
      beforeData: { pageProps: { a: 1, b: 2 } },
      afterData: { pageProps: { a: 3, c: 4 } },
    });

    render(<DiffPanel diffResult={diffResult} />);

    const allBtn = screen.getByRole('button', { name: /^All/i });
    const addedBtn = screen.getByRole('button', { name: /^Added/i });
    const removedBtn = screen.getByRole('button', { name: /^Removed/i });

    allBtn.focus();
    await user.keyboard('{ArrowRight}');
    expect(addedBtn).toHaveFocus();
    expect(addedBtn).toHaveAttribute('aria-pressed', 'true');

    await user.keyboard('{End}');
    expect(removedBtn).toHaveFocus();
    expect(removedBtn).toHaveAttribute('aria-pressed', 'true');

    await user.keyboard('{Home}');
    expect(allBtn).toHaveFocus();
    expect(allBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('uses primary tone for negative size delta and handles App Router hotspots', async () => {
    const user = userEvent.setup();
    const onSelectHotspot = jest.fn();

    const diffResult = diffSnapshots({
      router: ROUTER.App,
      beforeData: [
        { key: '0', type: 'Data', content: { a: 'x'.repeat(200) } },
        { key: '1', type: 'Text', content: 'old' },
      ],
      afterData: [{ key: '1', type: 'Text', content: 'new' }],
      beforeSize: 18400,
      afterSize: 10000,
    });

    render(
      <DiffPanel
        diffResult={diffResult}
        baselineMeta={{ label: 'Pinned baseline', timestamp: 1700000000000 }}
        isPinned
        onSelectHotspot={onSelectHotspot}
      />
    );

    const deltaEl = screen.getByText('-8.4 KB');
    expect(deltaEl).toHaveAttribute('data-tone', 'primary');
    expect(screen.getByText('Pinned baseline')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Chunk #1 \(Text\)/i }));
    expect(onSelectHotspot).toHaveBeenCalledWith({ key: '1', index: 0 });
  });

  it('renders critical tone for large positive delta and shows truncation banner', () => {
    const diffResult = {
      hasChanges: true,
      beforeSize: 10000,
      afterSize: 55000,
      sizeDelta: 45000,
      counts: { added: 220, removed: 0, changed: 0 },
      truncated: true,
      items: [
        {
          kind: 'added',
          path: 'pageProps.bigBlob',
          label: 'pageProps.bigBlob',
          beforePreview: null,
          afterPreview: '"large payload…"',
          bytesDelta: 12000,
          hotspot: { key: 'bigBlob', path: 'pageProps.bigBlob' },
        },
      ],
    };

    render(<DiffPanel diffResult={diffResult} />);

    expect(screen.getByText('+45.0 KB')).toHaveAttribute('data-tone', 'critical');
    expect(screen.getByRole('status')).toHaveTextContent(/truncated at 200 items/i);
  });

  it('renders muted 0 B state when snapshots have no changes', () => {
    const diffResult = diffSnapshots({
      router: ROUTER.Pages,
      beforeData: { pageProps: { ok: true } },
      afterData: { pageProps: { ok: true } },
      beforeSize: 500,
      afterSize: 500,
    });

    render(<DiffPanel diffResult={diffResult} />);

    expect(screen.getByText('0 B')).toHaveAttribute('data-tone', 'muted');
    expect(screen.getByText('No changes')).toBeInTheDocument();
    expect(
      screen.getByText('No structural or value changes detected between snapshots.')
    ).toBeInTheDocument();
  });

  it('supports selecting from snapshotHistory and importing a JSON baseline file', async () => {
    const user = userEvent.setup();
    const onSelectBaselineSnapshot = jest.fn();
    const onImportBaselineJson = jest.fn();
    const history = [
      {
        id: 'snap-2',
        label: '/checkout',
        url: 'https://example.com/checkout',
        timestamp: 2000,
        size: 1200,
      },
      {
        id: 'snap-1',
        label: '/products',
        url: 'https://example.com/products',
        timestamp: 1000,
        size: 900,
      },
    ];

    render(
      <DiffPanel
        diffResult={null}
        snapshotHistory={history}
        onPinBaseline={jest.fn()}
        onSelectBaselineSnapshot={onSelectBaselineSnapshot}
        onImportBaselineJson={onImportBaselineJson}
      />
    );

    const select = screen.getByLabelText('Compare against snapshot');
    await user.selectOptions(select, 'snap-1');
    expect(onSelectBaselineSnapshot).toHaveBeenCalledWith(history[1]);

    const fileInput = screen.getByLabelText('Import baseline JSON file');
    const jsonFile = new File([JSON.stringify({ pageProps: { a: 1 } })], 'baseline.json', {
      type: 'application/json',
    });
    jsonFile.text = jest.fn().mockResolvedValue(JSON.stringify({ pageProps: { a: 1 } }));

    await user.upload(fileInput, jsonFile);
    expect(onImportBaselineJson).toHaveBeenCalledWith({ pageProps: { a: 1 } }, 'baseline.json');
  });
});
