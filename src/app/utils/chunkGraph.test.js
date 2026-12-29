import {
  HEAVY_CHUNK_BYTES,
  buildChunkGraph,
  getConnectedSubgraph,
  layoutChunkGraph,
} from './chunkGraph';

const createSampleFlightChunks = () => [
  {
    type: 'Data',
    key: '0',
    content: ['$', 'html', null, { children: '$1' }],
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
          ['$', '$L4', null, { images: ['a.jpg', 'b.jpg'], pricing: '$6', currency: 'EUR' }],
          ['$', '$Sreact.suspense', null, { fallback: 'Loading...', children: '$@11' }],
        ],
      },
    ],
  },
  {
    type: 'Instance',
    key: '4',
    content: [
      7384,
      ['294', 'static/chunks/294-a1b2.js', '812', 'static/chunks/gallery-9f8e.js'],
      'ProductGallery',
    ],
  },
  {
    type: 'Object',
    key: '6',
    content: {
      pricingMatrix: {
        tiersEnterprise: 'x'.repeat(14000),
        historicalRates: 'y'.repeat(4000),
        discounts: 'z'.repeat(1200),
      },
    },
  },
  {
    type: 'Data',
    key: '11',
    content: { reviews: [{ id: 1, rating: 5 }] },
  },
  {
    type: 'Hints',
    key: '15',
    content: ['/_next/static/media/inter.woff2', 'font'],
  },
  {
    type: 'Data',
    key: '0b',
    content: ['$', '$L1', null, { children: '$2' }],
  },
];

const createSampleResources = () => ({
  entries: [
    {
      id: 'res-0',
      url: 'https://store.acme.dev/_next/static/chunks/294-a1b2.js',
      pathname: '/_next/static/chunks/294-a1b2.js',
      category: 'next-chunk',
      transferSize: 54200,
      decodedBodySize: 162000,
      duration: 38,
      cacheStatus: 'network',
      isSlow: false,
    },
    {
      id: 'res-1',
      url: 'https://store.acme.dev/_next/static/chunks/gallery-9f8e.js',
      pathname: '/_next/static/chunks/gallery-9f8e.js',
      category: 'next-chunk',
      transferSize: 37800,
      decodedBodySize: 112000,
      duration: 24,
      cacheStatus: 'cached',
      isSlow: false,
    },
  ],
});

describe('chunkGraph', () => {
  it('returns an empty graph for empty or invalid input', () => {
    const empty = buildChunkGraph([]);
    expect(empty.nodes).toEqual([]);
    expect(empty.chunkNodes).toEqual([]);
    expect(empty.edges).toEqual([]);
    expect(empty.counts.chunks).toBe(0);
    expect(empty.insights.headline).toBeNull();

    const layout = layoutChunkGraph(empty);
    expect(layout.nodes).toEqual([]);
    expect(layout.columns).toEqual([]);
    expect(layout.boundaryX).toBeNull();
  });

  it('extracts RSC chunks, classifies Next.js internals, detects client crossings, links JS bundles, and builds insights', () => {
    const graph = buildChunkGraph(createSampleFlightChunks(), createSampleResources());

    expect(graph.counts.chunks).toBe(8);
    expect(graph.counts.internals).toBe(1);
    expect(graph.counts.appClient).toBe(1);
    expect(graph.counts.heavy).toBe(1);
    expect(graph.counts.stream).toBeGreaterThanOrEqual(1);
    expect(graph.counts.bundles).toBe(3);
    expect(graph.counts.noise).toBe(1);

    const internalRouter = graph.chunkNodes.find((n) => n.key === '1');
    const galleryNode = graph.chunkNodes.find((n) => n.key === '4');
    const pricingNode = graph.chunkNodes.find((n) => n.key === '6');
    const streamNode = graph.chunkNodes.find((n) => n.key === '11');

    expect(internalRouter.isNextInternal).toBe(true);
    expect(internalRouter.roleLabel).toBe('Next.js Internal');

    expect(galleryNode.isNextInternal).toBe(false);
    expect(galleryNode.roleLabel).toBe('Client Component');
    expect(galleryNode.title).toBe('<ProductGallery />');
    expect(galleryNode.bundleCount).toBe(2);
    expect(galleryNode.bundleBytes).toBe(92000);
    expect(galleryNode.totalClientCost).toBeGreaterThan(92000);

    expect(pricingNode.crossesClientBoundary).toBe(true);
    expect(pricingNode.ownBytes).toBeGreaterThan(HEAVY_CHUNK_BYTES);
    expect(pricingNode.clientConsumers).toEqual([
      expect.objectContaining({
        clientKey: '4',
        clientTitle: '<ProductGallery />',
        propName: 'pricing',
      }),
    ]);

    expect(streamNode.kind).toBe('stream');
    expect(streamNode.roleLabel).toBe('Async Stream');

    // Diagnostic insights automatically spotlight Chunk #6 -> <ProductGallery />
    expect(graph.insights.headline).toEqual(
      expect.objectContaining({
        badge: 'Biggest bottleneck',
        focusNodeId: pricingNode.id,
      })
    );
    expect(graph.insights.headline.message).toMatch(/<ProductGallery \/>/);
    expect(graph.insights.hotspots.length).toBeGreaterThanOrEqual(3);
    expect(graph.insights.heaviestPathNodeIds.has(pricingNode.id)).toBe(true);
    expect(graph.insights.heaviestPathNodeIds.has(galleryNode.id)).toBe(true);
  });

  it('computes upstream and downstream connected subgraphs safely even with cyclic references', () => {
    const cyclicChunks = [
      { type: 'Data', key: '0', content: { next: '$1' } },
      { type: 'Data', key: '1', content: { next: '$2', back: '$0' } },
      {
        type: 'Instance',
        key: '2',
        content: ['./components/Card.tsx', ['chunks/card.js'], 'default'],
      },
      { type: 'Data', key: '99', content: { orphan: true } },
    ];

    const graph = buildChunkGraph(cyclicChunks);
    const cardNode = graph.chunkNodes.find((n) => n.key === '2');
    const orphanNode = graph.chunkNodes.find((n) => n.key === '99');

    const subgraph = getConnectedSubgraph(graph, cardNode.id);
    expect(subgraph.nodeIds.has(cardNode.id)).toBe(true);
    expect(subgraph.upstreamNodeIds.size).toBe(2);
    expect(subgraph.downstreamNodeIds.size).toBe(1);
    expect(subgraph.nodeIds.has(orphanNode.id)).toBe(false);
  });

  it('folds Next.js internals in Focus mode, bridges edges cleanly, and supports Heaviest Path & Full Graph modes', () => {
    const graph = buildChunkGraph(createSampleFlightChunks(), createSampleResources());

    // Default 'focus' mode hides OuterLayoutRouter (#1) and Hints (#15)
    const focusLayout = layoutChunkGraph(graph, { filterMode: 'focus', showBundles: true });
    expect(focusLayout.boundaryX).not.toBeNull();
    expect(focusLayout.hiddenInternalsCount).toBe(1);
    expect(focusLayout.nodes.some((n) => n.key === '1')).toBe(false);
    expect(focusLayout.nodes.some((n) => n.key === '15')).toBe(false);
    expect(focusLayout.nodes.some((n) => n.key === '4')).toBe(true);
    // Internal router's JS bundle is not shown when internal router is folded
    expect(focusLayout.nodes.some((n) => n.shortName === 'next-router.js')).toBe(false);
    expect(focusLayout.nodes.some((n) => n.shortName === '294-a1b2.js')).toBe(true);

    // 'heaviest' mode isolates only the bottleneck chain (#6 -> <ProductGallery /> + upstream/bundles), excluding #11 stream
    const heaviestLayout = layoutChunkGraph(graph, { filterMode: 'heaviest', showBundles: true });
    expect(heaviestLayout.nodes.some((n) => n.key === '6')).toBe(true);
    expect(heaviestLayout.nodes.some((n) => n.key === '4')).toBe(true);
    expect(heaviestLayout.nodes.some((n) => n.key === '11')).toBe(false);

    // 'all' mode reveals Next.js internal router and Hints
    const fullLayout = layoutChunkGraph(graph, {
      filterMode: 'all',
      showBundles: true,
      showNoise: true,
    });
    expect(fullLayout.nodes.some((n) => n.key === '1')).toBe(true);
    expect(fullLayout.nodes.some((n) => n.key === '15')).toBe(true);

    // Hide bundles removes browser JS column
    const withoutBundles = layoutChunkGraph(graph, { filterMode: 'focus', showBundles: false });
    expect(withoutBundles.columns.some((c) => c.role === 'bundles')).toBe(false);
  });

  it('caps large pages in App Focus mode to the highest-impact chunks and reports foldedMinorCount', () => {
    const manyChunks = [
      {
        type: 'Data',
        key: '0',
        content: Array.from({ length: 18 }, (_, i) => `$${i + 1}`),
      },
      ...Array.from({ length: 18 }, (_, i) => ({
        type: 'Object',
        key: String(i + 1),
        content: { payload: 'x'.repeat(i === 17 ? 20000 : 120) },
      })),
    ];

    const graph = buildChunkGraph(manyChunks);
    const focusLayout = layoutChunkGraph(graph, { filterMode: 'focus' });

    expect(focusLayout.nodes.length).toBeLessThanOrEqual(6);
    expect(focusLayout.foldedMinorCount).toBeGreaterThan(0);
    // Heaviest chunk (#18) and Root (#0) are always retained in Focus mode
    expect(focusLayout.nodes.some((n) => n.key === '0')).toBe(true);
    expect(focusLayout.nodes.some((n) => n.key === '18')).toBe(true);

    const fullLayout = layoutChunkGraph(graph, { filterMode: 'all' });
    expect(fullLayout.nodes.length).toBe(19);
    expect(fullLayout.foldedMinorCount).toBe(0);
  });

  it('infers readable labels and prop signatures for minified production default-export client modules', () => {
    const prodChunks = [
      {
        type: 'Data',
        key: '0',
        content: [
          '$',
          'div',
          null,
          {
            children: [
              [
                '$',
                '$L1',
                null,
                { className: 'ProductGallery_root__a1b2c', images: ['1.jpg'], currency: 'EUR' },
              ],
              ['$', '$L2', null, { locale: 'ca', messages: { hello: 'hola' } }],
              ['$', '$L3', null, { 'data-testid': 'cart-drawer', items: [1, 2] }],
            ],
          },
        ],
      },
      {
        type: 'Instance',
        key: '1',
        content: [908728, ['294', 'static/chunks/294-a1b2c3d4.js'], 'default'],
      },
      {
        type: 'Instance',
        key: '2',
        content: [704629, ['812', 'static/chunks/app/products/page-9f8e1a2b.js'], 'default'],
      },
      {
        type: 'Instance',
        key: '3',
        content: [511200, ['110', 'static/chunks/110-deadbeef.js'], 'default'],
      },
    ];

    const graph = buildChunkGraph(prodChunks);
    const mod1 = graph.chunkNodes.find((n) => n.key === '1');
    const mod2 = graph.chunkNodes.find((n) => n.key === '2');
    const mod3 = graph.chunkNodes.find((n) => n.key === '3');

    // Inferred from Next.js CSS Module class name + prop signature
    expect(mod1.title).toBe('<ProductGallery /> (#908728)');
    expect(mod1.propsSignature).toBe('props: images, currency');

    // Inferred from App Router route JS chunk path + prop signature
    expect(mod2.title).toBe('products/page (#704629)');
    expect(mod2.propsSignature).toBe('props: locale, messages');

    // Inferred from data-testid + prop signature
    expect(mod3.title).toBe('<CartDrawer /> (#511200)');
    expect(mod3.propsSignature).toBe('props: data-testid, items');
  });

  it('treats $L references to Server Data chunks as direct refs (not Client boundaries) and sums propsBytes for Client section header', () => {
    const chunks = [
      { type: 'Data', key: '6', content: ['$L9'] },
      { type: 'Data', key: '9', content: ['$', '$L4', null, { model: 'x'.repeat(8000) }] },
      {
        type: 'Instance',
        key: '4',
        content: [908728, ['294', 'static/chunks/294-a1b2.js'], 'default'],
      },
    ];

    const graph = buildChunkGraph(chunks);
    const serverLazyEdge = graph.edges.find(
      (e) => e.source === 'chunk-0' && e.target === 'chunk-1'
    );
    const clientEdge = graph.edges.find((e) => e.source === 'chunk-1' && e.target === 'chunk-2');

    expect(serverLazyEdge.refType).toBe('direct');
    expect(clientEdge.refType).toBe('client');

    const layout = layoutChunkGraph(graph, { filterMode: 'focus' });
    const clientSection = layout.sections.find((s) => s.role === 'client');
    expect(clientSection.totalBytes).toBeGreaterThan(8000);
    expect(clientSection.bytesSuffix).toBe('props');
  });

  describe('double-serialization detection', () => {
    it('detects identical >= 1 KB props passed across different client components', () => {
      const sharedConfig = { flags: 'enabled-flag-'.repeat(120), region: 'eu-west-1' };
      const chunks = [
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
                ['$', '$L1', null, { config: { ...sharedConfig } }],
                ['$', '$L2', null, { siteConfig: { ...sharedConfig } }],
              ],
            },
          ],
        },
      ];

      const graph = buildChunkGraph(chunks);
      expect(graph.duplicateProps).toHaveLength(1);
      expect(graph.duplicateProps[0]).toMatchObject({
        count: 2,
        distinctClients: 2,
        crossComponent: true,
      });
      expect(graph.duplicateProps[0].bytes).toBeGreaterThanOrEqual(1024);
      expect(graph.duplicateProps[0].wastedBytes).toBe(graph.duplicateProps[0].bytes);
      expect(graph.duplicateSummary).toEqual({
        groupCount: 1,
        totalWastedBytes: graph.duplicateProps[0].wastedBytes,
        crossComponentCount: 1,
      });

      const headerNode = graph.chunkNodes.find((n) => n.key === '1');
      const footerNode = graph.chunkNodes.find((n) => n.key === '2');
      expect(headerNode.duplicateProps).toHaveLength(1);
      expect(footerNode.duplicateProps).toHaveLength(1);
      expect(headerNode.duplicateWastedBytes).toBe(graph.duplicateProps[0].wastedBytes);
    });

    it('detects identical >= 1 KB props repeated across multiple instances of the same client component', () => {
      const themePayload = { palette: 'token-value-'.repeat(120) };
      const chunks = [
        {
          type: 'Instance',
          key: '1',
          content: ['components/ProductCard.tsx', ['static/chunks/card.js'], 'ProductCard'],
        },
        {
          type: 'Data',
          key: '0',
          content: [
            '$',
            'ul',
            null,
            {
              children: [
                ['$', '$L1', null, { themeConfig: { ...themePayload } }],
                ['$', '$L1', null, { themeConfig: { ...themePayload } }],
                ['$', '$L1', null, { themeConfig: { ...themePayload } }],
              ],
            },
          ],
        },
      ];

      const graph = buildChunkGraph(chunks);
      expect(graph.duplicateProps).toHaveLength(1);
      expect(graph.duplicateProps[0]).toMatchObject({
        propKey: 'themeConfig',
        count: 3,
        distinctClients: 1,
        crossComponent: false,
      });
      expect(graph.duplicateProps[0].wastedBytes).toBe(graph.duplicateProps[0].bytes * 2);
      expect(graph.duplicateSummary.crossComponentCount).toBe(0);
    });

    it('ignores repeated props smaller than 1 KB and skips unserializable values safely', () => {
      const throwingProp = {
        label: 'x'.repeat(1500),
        toJSON() {
          throw new Error('Cannot serialize');
        },
      };
      const chunks = [
        {
          type: 'Instance',
          key: '1',
          content: ['components/Badge.tsx', ['static/chunks/badge.js'], 'Badge'],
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
                ['$', '$L1', null, { locale: 'en-US', bad: throwingProp, big: BigInt(42) }],
                ['$', '$L1', null, { locale: 'en-US', bad: throwingProp, big: BigInt(42) }],
              ],
            },
          ],
        },
      ];

      const graph = buildChunkGraph(chunks);
      expect(graph.duplicateProps).toEqual([]);
      expect(graph.duplicateSummary).toEqual({
        groupCount: 0,
        totalWastedBytes: 0,
        crossComponentCount: 0,
      });
    });

    it('does not collide raw JSON strings with equivalent objects and handles cyclic prop objects safely', () => {
      const objVal = { data: 'Z'.repeat(1200) };
      const strVal = JSON.stringify(objVal);
      const cyclic = { label: 'C'.repeat(1200) };
      cyclic.self = cyclic;

      const chunks = [
        {
          type: 'Instance',
          key: '1',
          content: ['components/Alpha.tsx', ['static/chunks/a.js'], 'Alpha'],
        },
        {
          type: 'Instance',
          key: '2',
          content: ['components/Beta.tsx', ['static/chunks/b.js'], 'Beta'],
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
                ['$', '$L1', null, { payload: objVal, cyclic }],
                ['$', '$L2', null, { payload: strVal, cyclic }],
              ],
            },
          ],
        },
      ];

      const graph = buildChunkGraph(chunks);
      expect(graph.duplicateProps).toEqual([]);
      expect(graph.duplicateSummary.totalWastedBytes).toBe(0);
    });
  });

  describe('search filter mode in layoutChunkGraph', () => {
    it('promotes matching folded noise/internal chunks when filterMatches is true', () => {
      const chunks = [
        { type: 'Data', key: '0', content: ['$', 'main', null, { children: '$2' }] },
        { type: 'Hints', key: '1', content: ['/_next/static/css/app.css', 'style'] },
        { type: 'Data', key: '2', content: { heading: 'Hello' } },
      ];
      const graph = buildChunkGraph(chunks);

      const withoutFilter = layoutChunkGraph(graph, {
        filterMode: 'focus',
        showNoise: false,
      });
      expect(withoutFilter.nodes.some((n) => n.key === '1')).toBe(false);

      const withFilter = layoutChunkGraph(graph, {
        filterMode: 'focus',
        showNoise: false,
        matchingChunkIndices: new Set([1]),
        filterMatches: true,
      });
      expect(withFilter.nodes.some((n) => n.key === '1')).toBe(true);
    });
  });
});
