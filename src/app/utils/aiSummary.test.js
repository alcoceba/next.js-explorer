import { DEFAULT_SIZE, ROUTER } from '../../helpers/constants';
import { buildAiSummary } from './aiSummary';

describe('buildAiSummary', () => {
  it('generates a complete compact Markdown snapshot for Pages Router', () => {
    const json = {
      pageProps: {
        title: 'Product Details',
        catalog: 'a'.repeat(5000),
        reviews: 'b'.repeat(1200),
      },
    };

    const summary = buildAiSummary({
      appData: {
        pageUrl: 'https://shop.example.com/products/42',
        nextjsRouter: ROUTER.Pages,
        nextjsVersion: '15.2.0',
        reactVersion: '19.0.0',
        buildId: 'prod-build-42',
        gssp: true,
        locale: 'es',
        pageDataSize: 6400,
        nextjsPagePath: '/products/[id]',
        nextjsPageQuery: { id: '42', tab: 'specs' },
        nextjsPageAssetPrefix: 'https://cdn.example.com',
        nextjsPageData: json,
        insights: {
          env: 'production',
          buildId: 'prod-build-42',
          features: { images: 4, fonts: 2, scripts: 0 },
        },
      },
      json,
    });

    expect(summary).toContain('# Next.js Page Snapshot');
    expect(summary).toContain('- **URL:** https://shop.example.com/products/42');
    expect(summary).toContain('- **Router:** Pages Router');
    expect(summary).toContain('- **Versions:** Next.js v15.2.0 · React v19.0.0');
    expect(summary).toContain('- **Environment:** Production');
    expect(summary).toContain('- **Build ID:** `prod-build-42`');
    expect(summary).toContain('- **Rendering:** SSR · Locale: es');
    expect(summary).toContain('- **Payload Size:** 6.4 Kb (Within 128 Kb budget)');
    expect(summary).toContain('- **Features:** next/image (4), next/font (2)');
    expect(summary).not.toContain('next/script');
    expect(summary).toContain('## Top Payload Hotspots');
    expect(summary).toContain('`pageProps.catalog`');
    expect(summary).toContain('## Structure Summary');
    expect(summary).toContain('- **Page:** `/products/[id]`');
    expect(summary).toContain('- **Query:** `{"id":"42","tab":"specs"}`');
    expect(summary).toContain('- **Asset Prefix:** `https://cdn.example.com`');
    expect(summary).toContain('- **pageProps Keys (3):** `title`, `catalog`, `reviews`');
    expect(summary.length).toBeLessThan(2048);
  });

  it('reports SSG, ISR / Fallback, CSR, Development environment, and oversized budget on Pages Router', () => {
    const ssgSummary = buildAiSummary({
      appData: {
        nextjsRouter: ROUTER.Pages,
        gsp: true,
        buildId: 'development',
        pageDataSize: DEFAULT_SIZE + 5000,
        nextjsPageQuery: {},
        nextjsPageAssetPrefix: '',
      },
      json: { alpha: 1, beta: 2 },
    });

    expect(ssgSummary).toContain('- **Environment:** Development');
    expect(ssgSummary).toContain('- **Rendering:** SSG');
    expect(ssgSummary).toContain('(Exceeds 128 Kb budget)');
    expect(ssgSummary).not.toContain('**Query:**');
    expect(ssgSummary).not.toContain('**Asset Prefix:**');
    expect(ssgSummary).toContain('- **Root Keys (2):** `alpha`, `beta`');

    const isrSummary = buildAiSummary({
      appData: { nextjsRouter: ROUTER.Pages, gsp: true, isFallback: true },
    });
    expect(isrSummary).toContain('- **Rendering:** ISR / Fallback');

    const csrSummary = buildAiSummary({
      appData: { nextjsRouter: ROUTER.Pages },
    });
    expect(csrSummary).toContain('- **Rendering:** CSR');
  });

  it('generates an App Router snapshot for Raw Flight and Resolved views', () => {
    const chunks = [
      { type: 'Symbol', key: '0', value: '$Sreact.fragment' },
      { type: 'Instance', key: '1', content: ['./components/Header.js', ['c1'], 'default'] },
      {
        type: 'Module',
        key: '2',
        content: { id: './components/Cart.js', exportName: 'CartDrawer' },
      },
      { type: 'Data', key: '3', content: { title: 'Home', body: 'x'.repeat(2400) } },
    ];

    const appData = {
      pageUrl: 'https://app.example.com/',
      nextjsRouter: ROUTER.App,
      nextjsVersion: 'v16.0.0',
      reactVersion: '19.1.0',
      nextjsPageData: chunks,
      insights: {
        env: 'production',
        buildId: 'app-build-9',
        features: { images: 1, fonts: 0, scripts: 2 },
      },
    };

    const rawSummary = buildAiSummary({ appData, json: chunks, flightViewMode: 'raw' });
    expect(rawSummary).toContain('- **Router:** App Router (View: Raw Flight)');
    expect(rawSummary).toContain('- **Versions:** Next.js v16.0.0 · React v19.1.0');
    expect(rawSummary).toContain('- **Features:** next/image (1), next/script (2)');
    expect(rawSummary).toContain('## Top Payload Hotspots');
    expect(rawSummary).toContain('`Chunk #3 (Data)`');
    expect(rawSummary).toContain('## Structure Summary');
    expect(rawSummary).toContain(
      '- **RSC Chunks:** 4 (Symbol: 1, Instance: 1, Module: 1, Data: 1)'
    );
    expect(rawSummary).toContain(
      '- **Client Modules (2):** `./components/Header.js`, `./components/Cart.js#CartDrawer`'
    );
    expect(rawSummary).not.toContain('**Root Keys');

    const resolvedJson = { 0: '$Sreact.fragment', 3: { title: 'Home' } };
    const resolvedSummary = buildAiSummary({
      appData,
      json: resolvedJson,
      flightViewMode: 'resolved',
    });
    expect(resolvedSummary).toContain('- **Router:** App Router (View: Resolved)');
    expect(resolvedSummary).toContain('- **Root Keys (2):** `0`, `3`');
    expect(resolvedSummary.length).toBeLessThan(2048);
  });

  it('truncates client modules beyond 20 and root keys beyond 25 while staying compact', () => {
    const chunks = Array.from({ length: 24 }, (_, idx) => ({
      type: 'Module',
      key: String(idx),
      content: { id: `./components/Mod${idx}.js` },
    }));
    const resolvedObj = {};
    for (let i = 0; i < 30; i++) {
      resolvedObj[`rootKey${i}`] = i;
    }

    const appSummary = buildAiSummary({
      appData: {
        nextjsRouter: ROUTER.App,
        nextjsPageData: chunks,
      },
      json: resolvedObj,
      flightViewMode: 'resolved',
    });

    expect(appSummary).toContain('- **Client Modules (24):**');
    expect(appSummary).toContain('`./components/Mod19.js`, ...and 4 more');
    expect(appSummary).not.toContain('./components/Mod20.js');
    expect(appSummary).toContain('- **Root Keys (30):**');
    expect(appSummary).toContain('`rootKey24`, ...and 5 more');
    expect(appSummary).not.toContain('`rootKey25`');
    expect(appSummary.length).toBeLessThan(2048);

    const pagesSummary = buildAiSummary({
      appData: { nextjsRouter: ROUTER.Pages },
      json: { pageProps: resolvedObj },
    });
    expect(pagesSummary).toContain('- **pageProps Keys (30):**');
    expect(pagesSummary).toContain('`rootKey24`, ...and 5 more');
    expect(pagesSummary).not.toContain('`rootKey25`');
  });

  it('handles null, empty, and partial inputs gracefully without throwing', () => {
    expect(buildAiSummary()).toBe('# Next.js Page Snapshot');
    expect(buildAiSummary(null)).toBe('# Next.js Page Snapshot');
    expect(buildAiSummary({})).toBe('# Next.js Page Snapshot');
    expect(buildAiSummary({ appData: null, json: null })).toBe('# Next.js Page Snapshot');

    const partialNext = buildAiSummary({
      appData: { nextjsVersion: '15.0.0', pageDataSize: 0 },
    });
    expect(partialNext).toContain('- **Versions:** Next.js v15.0.0');
    expect(partialNext).toContain('- **Payload Size:** 0 bytes (Within 128 Kb budget)');
    expect(partialNext).not.toContain('## Top Payload Hotspots');
    expect(partialNext).not.toContain('## Structure Summary');

    const partialReact = buildAiSummary({
      appData: { reactVersion: '19.0.0', nextjsPageData: { fallbackKey: 'ok' } },
    });
    expect(partialReact).toContain('- **Versions:** React v19.0.0');
    expect(partialReact).toContain('- **Root Keys (1):** `fallbackKey`');
  });

  it('handles App Router fallbacks, circular queries, and inline markdown sanitization', () => {
    const circularQuery = {};
    circularQuery.self = circularQuery;

    const pagesWithBadQuery = buildAiSummary({
      appData: {
        nextjsRouter: ROUTER.Pages,
        nextjsPagePath: '/weird/`path`\nline',
        nextjsPageQuery: circularQuery,
      },
      json: { 'key`with\nnewline': 'x'.repeat(200) },
    });
    expect(pagesWithBadQuery).not.toContain('**Query:**');
    expect(pagesWithBadQuery).toContain("- **Page:** `/weird/'path' line`");
    expect(pagesWithBadQuery).toContain("`key'with newline`");

    const appWithSizeOnly = buildAiSummary({
      appData: {
        nextjsRouter: ROUTER.App,
        pageDataSize: 450,
        nextjsPageData: [],
      },
      json: [],
    });
    expect(appWithSizeOnly).toContain('- **Payload Size:** 450 bytes (Within 128 Kb budget)');
    expect(appWithSizeOnly).not.toContain('## Top Payload Hotspots');
    expect(appWithSizeOnly).not.toContain('## Structure Summary');

    const appWithJsonOnly = buildAiSummary({
      appData: { nextjsRouter: ROUTER.App },
      json: { resolvedRoot: { ok: true } },
      flightViewMode: 'resolved',
    });
    expect(appWithJsonOnly).toContain('- **Payload Size:**');
    expect(appWithJsonOnly).toContain('- **Root Keys (1):** `resolvedRoot`');

    const appWithJsonArray = buildAiSummary({
      appData: { nextjsRouter: ROUTER.App },
      json: [{ type: 'Data', key: '7', content: { ok: true } }],
    });
    expect(appWithJsonArray).toContain('`Chunk #7 (Data)`');

    const longQuery = { token: 'z'.repeat(300) };
    const truncatedQuerySummary = buildAiSummary({
      appData: {
        nextjsRouter: ROUTER.Pages,
        nextjsPageQuery: longQuery,
      },
    });
    expect(truncatedQuerySummary).toContain('...');

    const appWithNoData = buildAiSummary({
      appData: { nextjsRouter: ROUTER.App },
      json: null,
    });
    expect(appWithNoData).toContain('- **Router:** App Router (View: Raw Flight)');
    expect(appWithNoData).not.toContain('**Payload Size:**');

    const appWithEmptyResolved = buildAiSummary({
      appData: { nextjsRouter: ROUTER.App },
      json: {},
      flightViewMode: 'resolved',
    });
    expect(appWithEmptyResolved).not.toContain('## Structure Summary');

    const pagesWithEmptyJson = buildAiSummary({
      appData: { nextjsRouter: ROUTER.Pages },
      json: {},
    });
    expect(pagesWithEmptyJson).not.toContain('## Structure Summary');
  });
});
