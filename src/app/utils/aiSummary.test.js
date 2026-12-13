import { DEFAULT_SIZE, ROUTER } from '../../helpers/constants';
import {
  AI_COPY_BUDGET,
  AI_COPY_BUDGET_OPTIONS,
  buildAiSummary,
  buildAiSummaryResult,
  buildSchemaSummary,
  estimateTokens,
  formatTokenCount,
  pruneJsonForBudget,
} from './aiSummary';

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

describe('AI copy budget utilities', () => {
  it('exposes budget constants, options, token estimation, and token formatting', () => {
    expect(AI_COPY_BUDGET).toEqual({
      COMPACT: 'compact',
      BALANCED: 'balanced',
      DETAILED: 'detailed',
    });

    expect(AI_COPY_BUDGET_OPTIONS).toEqual([
      expect.objectContaining({
        id: 'compact',
        label: 'Compact',
        approxTokens: '~500 tok',
        maxChars: 2000,
      }),
      expect.objectContaining({
        id: 'balanced',
        label: 'Balanced',
        approxTokens: '~2k tok',
        maxChars: 8000,
      }),
      expect.objectContaining({
        id: 'detailed',
        label: 'Detailed',
        approxTokens: '~8k tok',
        maxChars: 32000,
      }),
    ]);

    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens(null)).toBe(0);
    expect(estimateTokens(undefined)).toBe(0);
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);

    expect(formatTokenCount(0)).toBe('~0 tok');
    expect(formatTokenCount(-10)).toBe('~0 tok');
    expect(formatTokenCount(Number.NaN)).toBe('~0 tok');
    expect(formatTokenCount(420)).toBe('~420 tok');
    expect(formatTokenCount(1000)).toBe('~1k tok');
    expect(formatTokenCount(1840)).toBe('~1.8k tok');
    expect(formatTokenCount(2000)).toBe('~2k tok');
  });

  it('buildSchemaSummary outlines nested types, array lengths, large string sizes, and enforces limits', () => {
    expect(buildSchemaSummary(null)).toBe('');
    expect(buildSchemaSummary(undefined)).toBe('');
    expect(buildSchemaSummary({ a: 1 }, { maxChars: 0 })).toBe('');

    const schema = buildSchemaSummary({
      title: 'Hello',
      count: 42,
      active: true,
      empty: null,
      'special-key': {},
      emptyList: [],
      products: Array.from({ length: 48 }, (_, i) => ({
        id: `p-${i}`,
        html: 'x'.repeat(4200),
      })),
    });

    expect(schema).toContain('title: string');
    expect(schema).toContain('count: number');
    expect(schema).toContain('active: boolean');
    expect(schema).toContain('empty: null');
    expect(schema).toContain('"special-key": {}');
    expect(schema).toContain('emptyList: Array(0)');
    expect(schema).toContain('products: Array(48) [{ id: string, html: string (4.2 Kb) }]');

    // Circular reference safety
    const circular = { name: 'loop' };
    circular.self = circular;
    expect(buildSchemaSummary(circular)).toContain('self: [Circular]');

    // Depth and key caps + maxChars clamp
    const wide = {};
    for (let i = 0; i < 30; i++) {
      wide[`field${i}`] = { nested: { deep: { leaf: 'val' } } };
    }
    const cappedSchema = buildSchemaSummary(wide, { maxDepth: 2, maxKeys: 5, maxChars: 180 });
    expect(cappedSchema.length).toBeLessThanOrEqual(180);
  });

  it('pruneJsonForBudget truncates long strings, caps arrays/keys, and respects maxChars strictly', () => {
    expect(pruneJsonForBudget(null)).toEqual({ text: '', truncated: false });
    expect(pruneJsonForBudget({ a: 1 }, { maxChars: 0 })).toEqual({ text: '', truncated: true });

    const data = {
      bio: 'a'.repeat(1400),
      items: [
        { id: 1, label: 'first' },
        { id: 2, label: 'second' },
        { id: 3, label: 'third' },
        { id: 4, label: 'fourth' },
      ],
      nested: { a: { b: { c: { d: 'too deep' } } } },
    };

    const pruned = pruneJsonForBudget(data, {
      maxChars: 4000,
      maxDepth: 3,
      maxArrayItems: 2,
      maxStringLen: 20,
    });

    expect(pruned.truncated).toBe(true);
    expect(pruned.text).toContain(`${'a'.repeat(20)}... [1.4 Kb total]`);
    expect(pruned.text).toContain('... (+2 more items)');
    expect(pruned.text).not.toContain('"third"');
    expect(pruned.text).toContain('{1 keys}');
    expect(pruned.text.length).toBeLessThanOrEqual(4000);

    // Huge payload strictly bounded by maxChars
    const huge = {};
    for (let i = 0; i < 200; i++) {
      huge[`prop${i}`] = { text: `value-${i}-${'z'.repeat(100)}` };
    }
    const bounded = pruneJsonForBudget(huge, {
      maxChars: 500,
      maxDepth: 5,
      maxArrayItems: 2,
      maxStringLen: 80,
      maxObjectKeys: 10,
    });
    expect(bounded.truncated).toBe(true);
    expect(bounded.text.length).toBeLessThanOrEqual(500);
  });

  it('pruneJsonForBudget supports focusPaths for expanded nodes and search matches', () => {
    const data = {
      pageProps: {
        title: 'Storefront',
        user: { name: 'Ada Lovelace', role: 'admin' },
        catalog: [
          { id: 0, title: 'Zero' },
          { id: 1, title: 'One' },
          { id: 2, title: 'Needle Product' },
        ],
      },
      extra: { a: 1, b: 2 },
    };

    // Expanded nodes mode: keeps primitives in expanded branch, collapses non-expanded subtrees
    const expandedPruned = pruneJsonForBudget(data, {
      maxChars: 4000,
      focusPaths: new Set(['pageProps', 'pageProps.user']),
    });
    expect(expandedPruned.text).toContain('"title": "Storefront"');
    expect(expandedPruned.text).toContain('"name": "Ada Lovelace"');
    expect(expandedPruned.text).toContain('"catalog": "[3 items]"');
    expect(expandedPruned.text).toContain('"extra": "{2 keys}"');

    // Search focus mode: includes deep array match beyond maxArrayItems and collapses unrelated subtrees
    const searchPruned = pruneJsonForBudget(data, {
      maxChars: 4000,
      maxArrayItems: 2,
      focusPaths: new Set([
        'pageProps',
        'pageProps.catalog',
        'pageProps.catalog.2',
        'pageProps.catalog.2.title',
      ]),
      directMatchPaths: new Set(['pageProps.catalog.2.title']),
      isSearchFocus: true,
    });
    expect(searchPruned.text).toContain('"Needle Product"');
    expect(searchPruned.text).toContain('"user": "{2 keys}"');
    expect(searchPruned.text).toContain('"extra": "{2 keys}"');
    expect(searchPruned.text).not.toContain('"Ada Lovelace"');
    expect(searchPruned.text).toContain('... (+2 more items)');
  });
});

describe('buildAiSummaryResult budgets and focusContext', () => {
  const buildLargePayload = () => {
    const pageProps = {
      hero: { title: 'Welcome', description: 'd'.repeat(500) },
      products: Array.from({ length: 12 }, (_, idx) => ({
        id: idx + 1,
        name: `Item ${idx + 1}`,
        body: 'b'.repeat(400),
      })),
    };
    for (let i = 0; i < 12; i++) {
      pageProps[`section${i}`] = { summary: `Section ${i}`, blob: 'x'.repeat(300) };
    }
    return { pageProps };
  };

  it('generates compact (schema), balanced (pruned JSON), and detailed (deep JSON) outputs within budgets', () => {
    const json = buildLargePayload();
    const appData = {
      pageUrl: 'https://shop.example.com/catalog',
      nextjsRouter: ROUTER.Pages,
      nextjsVersion: '15.2.0',
      reactVersion: '19.0.0',
      pageDataSize: 18000,
      nextjsPagePath: '/catalog',
      nextjsPageData: json,
    };

    const compact = buildAiSummaryResult({ appData, json, budget: AI_COPY_BUDGET.COMPACT });
    expect(compact.budget).toBe('compact');
    expect(compact.markdown).toContain('## Data Schema');
    expect(compact.markdown).not.toContain('## Data Excerpt');
    expect(compact.markdown).toContain('products: Array(12)');
    expect(compact.markdown.length).toBeLessThanOrEqual(2000);
    expect(compact.estimatedTokens).toBe(estimateTokens(compact.markdown));

    const balanced = buildAiSummaryResult({ appData, json, budget: AI_COPY_BUDGET.BALANCED });
    expect(balanced.budget).toBe('balanced');
    expect(balanced.markdown).toContain('## Data Excerpt');
    expect(balanced.markdown).toContain('... (+10 more items)');
    expect(balanced.markdown).toContain('[400 bytes total]');
    expect(balanced.markdown.length).toBeLessThanOrEqual(8000);
    expect(balanced.truncated).toBe(true);

    const detailed = buildAiSummaryResult({ appData, json, budget: AI_COPY_BUDGET.DETAILED });
    expect(detailed.budget).toBe('detailed');
    expect(detailed.markdown).toContain('## Data Excerpt');
    expect(detailed.markdown).toContain('... (+7 more items)');
    expect(detailed.markdown.length).toBeLessThanOrEqual(32000);
    expect(detailed.markdown.length).toBeGreaterThan(balanced.markdown.length);

    // Invalid budget falls back cleanly to balanced
    const fallback = buildAiSummaryResult({ appData, json, budget: 'unknown-preset' });
    expect(fallback.budget).toBe('balanced');
  });

  it('adjusts client module limits per budget on App Router (10 / 20 / 40)', () => {
    const chunks = Array.from({ length: 45 }, (_, idx) => ({
      type: 'Module',
      key: String(idx),
      content: { id: `./components/Mod${idx}.js` },
    }));
    const appData = {
      nextjsRouter: ROUTER.App,
      nextjsPageData: chunks,
    };

    const compact = buildAiSummaryResult({ appData, json: chunks, budget: 'compact' });
    expect(compact.markdown).toContain('...and 35 more');

    const balanced = buildAiSummaryResult({ appData, json: chunks, budget: 'balanced' });
    expect(balanced.markdown).toContain('...and 25 more');

    const detailed = buildAiSummaryResult({ appData, json: chunks, budget: 'detailed' });
    expect(detailed.markdown).toContain('...and 5 more');
  });

  it('supports focusContext with active search matches and with expandedPaths', () => {
    const json = {
      pageProps: {
        hero: { title: 'Main Banner', subtitle: 'Sub' },
        catalog: { count: 10, items: ['a', 'b', 'c'] },
      },
      meta: { env: 'prod', version: 1 },
    };
    const appData = {
      nextjsRouter: ROUTER.Pages,
      nextjsPagePath: '/',
      nextjsPageData: json,
    };

    const searchFocused = buildAiSummaryResult({
      appData,
      json,
      budget: 'balanced',
      focusContext: true,
      searchMatchingPaths: new Set(['pageProps.hero.title']),
      searchAncestorPaths: new Set(['pageProps', 'pageProps.hero']),
    });
    expect(searchFocused.markdown).toContain('## Focused Data Excerpt');
    expect(searchFocused.markdown).toContain('"Main Banner"');
    expect(searchFocused.markdown).toContain('"catalog": "{2 keys}"');
    expect(searchFocused.markdown).toContain('"meta": "{2 keys}"');
    expect(searchFocused.markdown).not.toContain('"Sub"');

    const expandedFocused = buildAiSummaryResult({
      appData,
      json,
      budget: 'balanced',
      focusContext: true,
      expandedPaths: new Set(['pageProps']),
    });
    expect(expandedFocused.markdown).toContain('## Focused Data Excerpt');
    expect(expandedFocused.markdown).toContain('"hero": "{2 keys}"');
    expect(expandedFocused.markdown).toContain('"catalog": "{2 keys}"');
    expect(expandedFocused.markdown).toContain('"meta": "{2 keys}"');

    const compactFocused = buildAiSummaryResult({
      appData,
      json,
      budget: 'compact',
      focusContext: true,
      expandedPaths: new Set(['pageProps']),
    });
    expect(compactFocused.markdown).toContain('## Data Schema');
    expect(compactFocused.markdown).toContain('hero: {2 keys}');
  });
});
