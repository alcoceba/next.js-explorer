import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChunkMap from './ChunkMap';
import ChunkNodeInspector from './ChunkNodeInspector';
import { buildChunkGraph } from '../utils/chunkGraph';
import * as config from '../utils/config';
import { copyToClipboard } from '../utils/copy';

jest.mock('../utils/copy', () => ({
  copyToClipboard: jest.fn().mockResolvedValue(true),
}));

jest.mock('../utils/config', () => {
  const actual = jest.requireActual('../utils/config');
  return {
    ...actual,
    getMapShowBundles: jest.fn().mockResolvedValue(false),
    setMapShowBundles: jest.fn().mockResolvedValue(false),
  };
});

const sampleChunks = [
  {
    type: 'Data',
    key: '0',
    content: ['$', 'html', null, { children: '$2' }],
  },
  {
    type: 'Instance',
    key: '1',
    content: [1001, ['101', 'static/chunks/next-router.js'], 'OuterLayoutRouter'],
  },
  {
    type: 'Data',
    key: '2',
    content: [
      '$',
      'main',
      null,
      {
        children: [
          ['$', '$L4', null, { pricingMatrix: '$6', currency: 'EUR' }],
          ['$', '$Sreact.suspense', null, { fallback: 'Loading', children: '$@11' }],
        ],
      },
    ],
  },
  {
    type: 'Instance',
    key: '4',
    content: [7384, ['294', 'static/chunks/294-a1b2.js'], 'ProductGallery'],
  },
  {
    type: 'Object',
    key: '6',
    content: {
      pricingMatrix: {
        tiersEnterprise: 'A'.repeat(16000),
        discounts: 'B'.repeat(2000),
      },
    },
  },
  {
    type: 'Data',
    key: '11',
    content: { reviews: ['Great!'] },
  },
];

const sampleResources = {
  entries: [
    {
      id: 'res-0',
      url: 'https://acme.dev/_next/static/chunks/294-a1b2.js',
      pathname: '/_next/static/chunks/294-a1b2.js',
      category: 'next-chunk',
      transferSize: 54200,
      decodedBodySize: 150000,
      duration: 38,
      cacheStatus: 'network',
      isSlow: false,
    },
  ],
};

describe('ChunkMap and ChunkNodeInspector', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    config.getMapShowBundles.mockResolvedValue(false);
    config.setMapShowBundles.mockResolvedValue(false);
  });

  it('renders empty state when graph has no chunks', () => {
    render(<ChunkMap graph={buildChunkGraph([])} />);
    expect(screen.getByTestId('chunk-map-empty')).toBeInTheDocument();
  });

  it('renders TL;DR insight banner, folds Next.js internals in App Focus, supports goal modes, search MATCH, and interactions', async () => {
    const user = userEvent.setup();
    const graph = buildChunkGraph(sampleChunks, sampleResources);
    const onSelectNode = jest.fn();
    const onJumpToJson = jest.fn();

    render(
      <ChunkMap
        graph={graph}
        selectedNodeId="chunk-3"
        onSelectNode={onSelectNode}
        onJumpToJson={onJumpToJson}
        matchingChunkIndices={new Set([4])}
        activeMatchChunkIndex={4}
      />
    );

    expect(screen.getByTestId('chunk-map-canvas')).toBeInTheDocument();

    // TL;DR diagnosis banner explains the #1 bottleneck immediately
    const banner = screen.getByTestId('chunk-map-insight-banner');
    expect(banner).toHaveTextContent(/Biggest bottleneck/i);
    expect(banner).toHaveTextContent(/<ProductGallery \/>/);

    // Next.js internal OuterLayoutRouter is folded by default in App Focus mode
    expect(screen.queryByText('<OuterLayoutRouter />')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /\+1 Next\.js internals hidden/i })
    ).toBeInTheDocument();

    // Built-in slide-over drawer opens for selectedNodeId="chunk-3" (<ProductGallery />)
    expect(screen.getByTestId('chunk-node-inspector')).toBeInTheDocument();

    expect(screen.getAllByText('<ProductGallery />').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('294-a1b2.js').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('MATCH')).toBeInTheDocument();
    expect(screen.getByTestId('chunk-map-match-count')).toHaveTextContent('1 chunk match');

    // Click Focus path CTA selects the bottleneck node and switches to Exit focus toggle
    await user.click(within(banner).getByRole('button', { name: /Focus path/i }));
    expect(onSelectNode).toHaveBeenCalledWith('chunk-4');
    expect(within(banner).getByRole('button', { name: /Exit focus/i })).toBeInTheDocument();

    // Double-click node triggers onJumpToJson with chunk hotspot
    await user.dblClick(screen.getByRole('button', { name: /#4 · Client Component/i }));
    expect(onJumpToJson).toHaveBeenCalledWith(
      expect.objectContaining({ key: '4', index: 3, pathSegments: ['3'] })
    );

    // Heaviest Path mode hides unrelated stream chunk #11; clicking Exit focus restores Key Flow
    expect(screen.queryByRole('button', { name: /#11/i })).not.toBeInTheDocument();
    await user.click(within(banner).getByRole('button', { name: /Exit focus/i }));
    expect(within(banner).getByRole('button', { name: /Focus path/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /#11/i })).toBeInTheDocument();

    // Switching to All reveals Next.js internal OuterLayoutRouter
    await user.click(screen.getByRole('button', { name: /^All/i }));
    expect(screen.getByText('<OuterLayoutRouter />')).toBeInTheDocument();

    // JS Bundles are hidden by default on the map canvas; toggling ON shows the bundle card and persists
    expect(screen.queryByRole('button', { name: /JS.*294-a1b2\.js/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /JS Bundles/i }));
    expect(config.setMapShowBundles).toHaveBeenCalledWith(true);
    expect(screen.getByRole('button', { name: /JS.*294-a1b2\.js/i })).toBeInTheDocument();

    // Toggling JS Bundles off hides the bundle card again and persists false
    await user.click(screen.getByRole('button', { name: /JS Bundles/i }));
    expect(config.setMapShowBundles).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole('button', { name: /JS.*294-a1b2\.js/i })).not.toBeInTheDocument();

    // Zoom in updates zoom indicator
    const zoomEl = screen.getByTestId('chunk-map-zoom');
    const beforeZoom = zoomEl.textContent;
    await user.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(zoomEl.textContent).not.toBe(beforeZoom);
  });

  it('renders ChunkNodeInspector with client boundary warning, breakdown bars, JS chunks, and interactive callbacks', async () => {
    const user = userEvent.setup();
    const graph = buildChunkGraph(sampleChunks, sampleResources);
    const pricingNode = graph.chunkNodes.find((n) => n.key === '6');
    const galleryNode = graph.chunkNodes.find((n) => n.key === '4');

    const onClearSelection = jest.fn();
    const onSelectNode = jest.fn();
    const onToggleIsolate = jest.fn();
    const onJumpToJson = jest.fn();

    const { rerender } = render(
      <ChunkNodeInspector
        graph={graph}
        node={pricingNode}
        isIsolated={false}
        onClearSelection={onClearSelection}
        onSelectNode={onSelectNode}
        onToggleIsolate={onToggleIsolate}
        onJumpToJson={onJumpToJson}
      />
    );

    const inspector = screen.getByTestId('chunk-node-inspector');
    expect(within(inspector).getByRole('status')).toHaveTextContent(
      /serialized across \$L4 client boundary/i
    );
    expect(within(inspector).getByText('tiersEnterprise')).toBeInTheDocument();

    await user.click(within(inspector).getByRole('button', { name: /Jump to JSON/i }));
    expect(onJumpToJson).toHaveBeenCalledWith(expect.objectContaining({ key: '6', index: 4 }));

    await user.click(within(inspector).getByRole('button', { name: /Isolate Path/i }));
    expect(onToggleIsolate).toHaveBeenCalledWith(pricingNode.id);

    await user.click(within(inspector).getByRole('button', { name: /Close node details/i }));
    expect(onClearSelection).toHaveBeenCalled();

    rerender(
      <ChunkNodeInspector
        graph={graph}
        node={galleryNode}
        isIsolated
        onClearSelection={onClearSelection}
        onSelectNode={onSelectNode}
        onToggleIsolate={onToggleIsolate}
        onJumpToJson={onJumpToJson}
      />
    );

    expect(screen.getByText('<ProductGallery />')).toBeInTheDocument();
    expect(screen.getByText('Loaded JS Chunks')).toBeInTheDocument();
    expect(screen.getByText('294-a1b2.js')).toBeInTheDocument();
    expect(screen.getByText('Serialized Props Preview')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /294-a1b2\.js/i }));
    expect(onSelectNode).toHaveBeenCalledWith('bundle-1');
  });

  it('unifies minor chunk visibility under Key Flow vs All and toggles Next.js internals in place', async () => {
    const user = userEvent.setup();
    const manyChunks = [
      {
        type: 'Data',
        key: '0',
        content: [
          '$',
          'main',
          null,
          { children: Array.from({ length: 12 }, (_, i) => `$${i + 2}`) },
        ],
      },
      {
        type: 'Instance',
        key: '1',
        content: [1001, ['101', 'static/chunks/next-router.js'], 'OuterLayoutRouter'],
      },
      ...Array.from({ length: 12 }, (_, i) => ({
        type: 'Data',
        key: String(i + 2),
        content: { label: `Section ${i}`, body: 'x'.repeat((12 - i) * 600) },
      })),
    ];

    const graph = buildChunkGraph(manyChunks, []);
    render(<ChunkMap graph={graph} />);

    // Reveal and hide Next.js internals in place
    await user.click(screen.getByRole('button', { name: /\+1 Next\.js internals hidden/i }));
    expect(screen.getByText('<OuterLayoutRouter />')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /\+1 Next\.js internals shown/i }));
    expect(screen.queryByText('<OuterLayoutRouter />')).not.toBeInTheDocument();

    // Summary reflects visible/total chunks; switching to All shows everything and Key Flow reverts
    expect(screen.getByTestId('chunk-map-visible-summary')).toHaveTextContent(/\d+\/14 chunks/);
    expect(screen.queryByRole('button', { name: /minor hidden/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^All \(14\)$/i }));
    expect(screen.getByTestId('chunk-map-visible-summary')).toHaveTextContent(/14 chunks ·/);

    await user.click(screen.getByRole('button', { name: /^Key Flow$/i }));
    expect(screen.getByTestId('chunk-map-visible-summary')).toHaveTextContent(/\d+\/14 chunks/);
  });

  it('hides the Focus path button when the RSC payload is healthy (no bottleneck)', () => {
    const healthyChunks = [
      { type: 'Data', key: '0', content: ['$', 'main', null, { children: '$1' }] },
      { type: 'Data', key: '1', content: { title: 'Small healthy page' } },
    ];
    const graph = buildChunkGraph(healthyChunks, []);
    render(<ChunkMap graph={graph} />);

    const banner = screen.getByTestId('chunk-map-insight-banner');
    expect(banner).toHaveTextContent(/Healthy RSC payload/i);
    expect(within(banner).queryByRole('button', { name: /Focus path/i })).not.toBeInTheDocument();
  });

  it('dims non-matching nodes and shows Filtered pill when filterMatches is true with matches, and does not dim when matches are null', () => {
    const graph = buildChunkGraph(sampleChunks, sampleResources);
    const { rerender } = render(
      <ChunkMap graph={graph} matchingChunkIndices={new Set([4])} filterMatches />
    );

    expect(screen.getByTestId('chunk-map-match-count')).toHaveTextContent('Filtered: 1 match');

    const matchingBtn = screen.getByRole('button', { name: /#6 ·/i });
    const nonMatchingBtn = screen.getByRole('button', { name: /#4 · Client Component/i });
    expect(matchingBtn).not.toHaveAttribute('data-dimmed', 'true');
    expect(nonMatchingBtn).toHaveAttribute('data-dimmed', 'true');

    rerender(<ChunkMap graph={graph} matchingChunkIndices={null} filterMatches />);
    expect(screen.queryByTestId('chunk-map-match-count')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /#4 · Client Component/i })).not.toHaveAttribute(
      'data-dimmed',
      'true'
    );
  });

  it('shows DUP ×N badge, banner duplicate waste hint, and clickable Duplicated Props sibling links in ChunkNodeInspector', async () => {
    const user = userEvent.setup();
    const sharedConfig = { theme: 'dark', catalog: 'A'.repeat(4500) };
    const dupChunks = [
      {
        type: 'Instance',
        key: '1',
        content: ['components/Header.tsx', ['static/chunks/header.js'], 'Header'],
      },
      {
        type: 'Instance',
        key: '2',
        content: ['components/Footer.tsx', ['static/chunks/footer.js'], 'Footer'],
      },
      {
        type: 'Data',
        key: '0',
        content: [
          '$',
          'div',
          null,
          {
            children: [
              ['$', '$L1', null, { config: sharedConfig }],
              ['$', '$L2', null, { config: sharedConfig }],
            ],
          },
        ],
      },
    ];

    const graph = buildChunkGraph(dupChunks);
    const onSelectNode = jest.fn();

    render(<ChunkMap graph={graph} selectedNodeId="chunk-0" onSelectNode={onSelectNode} />);

    // Both client cards show DUP ×2 badge
    expect(screen.getAllByText('DUP ×2').length).toBeGreaterThanOrEqual(2);

    // Banner shows secondary duplicate-serialization hint when wasted >= 4 KB
    expect(screen.getByTestId('chunk-map-duplicate-hint')).toHaveTextContent(/duplicate prop/i);

    // Inspector shows Duplicated Props section with clickable sibling client button
    const inspector = screen.getByTestId('chunk-node-inspector');
    expect(within(inspector).getByText('Duplicated Props')).toBeInTheDocument();
    expect(within(inspector).getAllByText('config').length).toBeGreaterThanOrEqual(1);

    const siblingBtn = within(inspector).getByRole('button', { name: /<Footer \/>/i });
    await user.click(siblingBtn);
    expect(onSelectNode).toHaveBeenCalledWith('chunk-1');
  });

  it('opens Export menu with Copy Mermaid, Download SVG, and Download PNG and copies Mermaid flowchart', async () => {
    const user = userEvent.setup();
    const graph = buildChunkGraph(sampleChunks, sampleResources);
    render(<ChunkMap graph={graph} />);

    await user.click(screen.getByRole('button', { name: /Export/i }));

    expect(screen.getByRole('menuitem', { name: /Copy Mermaid/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Download SVG/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Download PNG/i })).toBeInTheDocument();

    await user.click(screen.getByRole('menuitem', { name: /Copy Mermaid/i }));
    expect(copyToClipboard).toHaveBeenCalledWith(expect.stringMatching(/^flowchart LR\n/));
  });

  it('shows failure feedback when Copy Mermaid clipboard write returns false', async () => {
    const user = userEvent.setup();
    copyToClipboard.mockResolvedValueOnce(false);
    const graph = buildChunkGraph(sampleChunks, sampleResources);
    render(<ChunkMap graph={graph} />);

    await user.click(screen.getByRole('button', { name: /Export/i }));
    await user.click(screen.getByRole('menuitem', { name: /Copy Mermaid/i }));

    expect(screen.getByRole('button', { name: /Copy failed/i })).toBeInTheDocument();
  });
});
