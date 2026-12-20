import { DEFAULT_SIZE, ROUTER } from '../../helpers/constants';
import { AUDIT_THRESHOLDS, MAX_VISITED_NODES, auditPayload } from './payloadAudit';

describe('payloadAudit', () => {
  describe('empty, null, and unexpected inputs', () => {
    it('returns good score, zero findings, and full passing checks metadata for empty inputs', () => {
      const noArgs = auditPayload();
      expect(noArgs).toMatchObject({
        score: 'good',
        counts: { critical: 0, warn: 0, info: 0 },
        findings: [],
        totalChecks: 8,
        passedCount: 8,
      });
      expect(noArgs.checks).toHaveLength(8);
      expect(noArgs.checks.every((c) => c.status === 'pass' && c.findingCount === 0)).toBe(true);

      const pagesEmpty = auditPayload({
        router: ROUTER.Pages,
        pageData: null,
        totalSize: 0,
        flightSummary: null,
      });
      expect(pagesEmpty).toMatchObject({
        score: 'good',
        counts: { critical: 0, warn: 0, info: 0 },
        findings: [],
        totalChecks: 8,
        passedCount: 8,
      });
      expect(pagesEmpty.checks).toHaveLength(8);

      const appEmpty = auditPayload({
        router: ROUTER.App,
        pageData: [],
        totalSize: 0,
        flightSummary: { totalSize: 0, totalChunks: 0, countsByType: {}, clientModules: [] },
      });
      expect(appEmpty).toMatchObject({
        score: 'good',
        counts: { critical: 0, warn: 0, info: 0 },
        findings: [],
        totalChecks: 10,
        passedCount: 10,
      });
      expect(appEmpty.checks).toHaveLength(10);
      expect(appEmpty.checks.every((c) => c.status === 'pass' && c.findingCount === 0)).toBe(true);
    });

    it('handles primitive and unexpected pageData shapes safely', () => {
      expect(() =>
        auditPayload({ router: ROUTER.Pages, pageData: 'unexpected', totalSize: 10 })
      ).not.toThrow();
      expect(() =>
        auditPayload({ router: ROUTER.App, pageData: { notAnArray: true }, totalSize: 10 })
      ).not.toThrow();
      expect(() =>
        auditPayload({ router: ROUTER.Pages, pageData: 42, totalSize: NaN })
      ).not.toThrow();
    });

    it('handles circular references safely on both Pages and App routers', () => {
      const cyclicPages = { pageProps: { title: 'Cyclic' } };
      cyclicPages.pageProps.self = cyclicPages.pageProps;

      const pagesRes = auditPayload({
        router: ROUTER.Pages,
        pageData: cyclicPages,
        totalSize: 500,
      });
      expect(pagesRes.score).toBe('good');

      const cyclicContent = { name: 'cycle' };
      cyclicContent.loop = cyclicContent;
      const appRes = auditPayload({
        router: ROUTER.App,
        pageData: [{ type: 'Data', key: '0', content: cyclicContent }],
      });
      expect(appRes.score).toBe('good');
    });
  });

  describe('Rule 1: oversized-payload', () => {
    it('does not trigger at or below DEFAULT_SIZE (128000 bytes)', () => {
      const res = auditPayload({
        router: ROUTER.Pages,
        pageData: { pageProps: { ok: true } },
        totalSize: DEFAULT_SIZE,
      });
      expect(res.findings.find((f) => f.id === 'oversized-payload')).toBeUndefined();
      expect(res.score).toBe('good');
    });

    it('emits warn when totalSize exceeds 128000 bytes', () => {
      const res = auditPayload({
        router: ROUTER.Pages,
        pageData: { pageProps: { ok: true } },
        totalSize: AUDIT_THRESHOLDS.OVERSIZED_WARN_BYTES + 1,
      });
      const finding = res.findings.find((f) => f.id === 'oversized-payload');
      expect(finding).toBeDefined();
      expect(finding.severity).toBe('warn');
      expect(finding.bytes).toBe(AUDIT_THRESHOLDS.OVERSIZED_WARN_BYTES + 1);
      expect(finding.tip).toEqual(expect.any(String));
      expect(res.score).toBe('warn');
      expect(res.counts.warn).toBe(1);
    });

    it('emits critical when totalSize exceeds 256000 bytes on App Router', () => {
      const res = auditPayload({
        router: ROUTER.App,
        pageData: [{ type: 'Data', key: '0', content: { ok: true } }],
        totalSize: AUDIT_THRESHOLDS.OVERSIZED_CRITICAL_BYTES + 100,
        flightSummary: {
          totalSize: AUDIT_THRESHOLDS.OVERSIZED_CRITICAL_BYTES + 100,
          totalChunks: 1,
          clientModules: [],
        },
      });
      const finding = res.findings.find((f) => f.id === 'oversized-payload');
      expect(finding).toBeDefined();
      expect(finding.severity).toBe('critical');
      expect(res.score).toBe('critical');
      expect(res.counts.critical).toBe(1);
    });
  });

  describe('Rule 2: giant-inline-string', () => {
    it('classifies inline Base64 images as warn (>10KB) and critical (>32KB) with Pages hotspot', () => {
      const warnImg = `data:image/png;base64,${'A'.repeat(12000)}`;
      const warnRes = auditPayload({
        router: ROUTER.Pages,
        pageData: { pageProps: { avatar: warnImg } },
        totalSize: 15000,
      });
      const warnFinding = warnRes.findings.find((f) => f.id === 'giant-inline-string');
      expect(warnFinding).toMatchObject({
        id: 'giant-inline-string',
        severity: 'warn',
        title: 'Inline Base64 image',
        hotspot: { key: 'avatar', path: 'pageProps.avatar' },
      });

      const critImg = `data:image/jpeg;base64,${'B'.repeat(35000)}`;
      const critRes = auditPayload({
        router: ROUTER.Pages,
        pageData: { pageProps: { hero: { src: critImg } } },
        totalSize: 40000,
      });
      const critFinding = critRes.findings.find((f) => f.id === 'giant-inline-string');
      expect(critFinding).toMatchObject({
        id: 'giant-inline-string',
        severity: 'critical',
        title: 'Inline Base64 image',
        hotspot: { key: 'hero', path: 'pageProps.hero' },
      });
      expect(critFinding.detail).toContain('pageProps.hero.src');
    });

    it('classifies large inline SVG as warn with App Router chunk hotspot', () => {
      const svg = `<svg viewBox="0 0 100 100">${'<path d="M0 0h10v10z"/>'.repeat(600)}</svg>`;
      const res = auditPayload({
        router: ROUTER.App,
        pageData: [
          { type: 'Symbol', key: '0', value: '$Sreact.fragment' },
          { type: 'Data', key: '7', content: { icon: svg } },
        ],
        totalSize: 15000,
        flightSummary: { totalSize: 15000, totalChunks: 2, clientModules: [] },
      });

      const finding = res.findings.find((f) => f.id === 'giant-inline-string');
      expect(finding).toMatchObject({
        id: 'giant-inline-string',
        severity: 'warn',
        title: 'Large inline SVG',
        hotspot: {
          key: '7',
          index: 1,
          type: 'Data',
          label: 'Chunk #7 (Data)',
        },
      });
    });

    it('classifies large HTML (>10KB) and plain text (>15KB), ignoring 10-15KB plain text', () => {
      const htmlStr = `<article><p>${'Hello world '.repeat(900)}</p></article>`;
      const plainMid = 'x'.repeat(12000);
      const plainLarge = 'y'.repeat(16000);

      const res = auditPayload({
        router: ROUTER.Pages,
        pageData: {
          pageProps: {
            bodyHtml: htmlStr,
            midText: plainMid,
            longText: plainLarge,
          },
        },
        totalSize: 30000,
      });

      const giantFindings = res.findings.filter((f) => f.id === 'giant-inline-string');
      expect(giantFindings).toHaveLength(2);
      expect(giantFindings.map((f) => f.hotspot.key).sort()).toEqual(['bodyHtml', 'longText']);
      expect(giantFindings.every((f) => f.title === 'Large inline string / HTML')).toBe(true);
    });

    it('caps giant-inline-string findings at top 3 ordered by severity then size', () => {
      const res = auditPayload({
        router: ROUTER.Pages,
        pageData: {
          pageProps: {
            a: 'a'.repeat(16000),
            b: 'b'.repeat(25000),
            c: 'c'.repeat(20000),
            d: 'd'.repeat(18000),
            e: `data:image/png;base64,${'E'.repeat(35000)}`,
          },
        },
        totalSize: 120000,
      });

      const giantFindings = res.findings.filter((f) => f.id === 'giant-inline-string');
      expect(giantFindings).toHaveLength(3);
      expect(giantFindings[0].hotspot.key).toBe('e');
      expect(giantFindings[0].severity).toBe('critical');
      expect(giantFindings[1].hotspot.key).toBe('b');
      expect(giantFindings[2].hotspot.key).toBe('c');
    });
  });

  describe('Rule 3: duplicate-payload', () => {
    it('detects identical large strings (>= 2000 bytes) across chunks and computes wasted bytes', () => {
      const repeated = 'R'.repeat(3000);
      const res = auditPayload({
        router: ROUTER.App,
        pageData: [
          { type: 'Text', key: '1', value: repeated },
          { type: 'Data', key: '2', content: { copy: repeated } },
          { type: 'Data', key: '3', content: { again: repeated } },
        ],
        totalSize: 10000,
        flightSummary: { totalSize: 10000, totalChunks: 3, clientModules: [] },
      });

      const dup = res.findings.find((f) => f.id === 'duplicate-payload');
      expect(dup).toBeDefined();
      expect(dup.severity).toBe('warn');
      expect(dup.bytes).toBe(6000); // (3 - 1) * 3000
      expect(dup.detail).toContain('3×');
      expect(dup.hotspot).toEqual({
        key: '1',
        index: 0,
        type: 'Text',
        label: 'Chunk #1 (Text)',
      });
    });

    it('detects identical serialized objects (>= 2000 bytes) and suppresses redundant nested duplicates', () => {
      const makeHeavyNav = () => ({
        items: Array.from({ length: 40 }, (_, i) => ({
          id: `nav-item-${i}`,
          label: `Navigation Link Number ${i}`,
          href: `/category/subcategory/item-${i}`,
        })),
      });

      const res = auditPayload({
        router: ROUTER.Pages,
        pageData: {
          pageProps: {
            headerNav: makeHeavyNav(),
            footerNav: makeHeavyNav(),
          },
        },
        totalSize: 12000,
      });

      const dups = res.findings.filter((f) => f.id === 'duplicate-payload');
      expect(dups).toHaveLength(1);
      expect(dups[0].severity).toBe('warn');
      expect(dups[0].bytes).toBeGreaterThanOrEqual(2000);
      expect(dups[0].hotspot).toEqual({ key: 'headerNav', path: 'pageProps.headerNav' });
    });

    it('caps duplicate-payload findings at top 2 by wasted bytes', () => {
      const s1 = '1'.repeat(2200);
      const s2 = '2'.repeat(5000);
      const s3 = '3'.repeat(3500);
      const res = auditPayload({
        router: ROUTER.Pages,
        pageData: {
          pageProps: {
            a1: s1,
            a2: s1,
            b1: s2,
            b2: s2,
            c1: s3,
            c2: s3,
          },
        },
        totalSize: 25000,
      });

      const dups = res.findings.filter((f) => f.id === 'duplicate-payload');
      expect(dups).toHaveLength(2);
      expect(dups[0].bytes).toBe(5000);
      expect(dups[1].bytes).toBe(3500);
    });
  });

  describe('Rule 4: dominant-hotspot', () => {
    it('ignores payloads at or below 32000 bytes', () => {
      const res = auditPayload({
        router: ROUTER.Pages,
        pageData: {
          pageProps: {
            big: { items: Array.from({ length: 100 }, (_, i) => `item-${i}`) },
            small: 'ok',
          },
        },
        totalSize: AUDIT_THRESHOLDS.DOMINANT_MIN_TOTAL_BYTES,
      });
      expect(res.findings.find((f) => f.id === 'dominant-hotspot')).toBeUndefined();
    });

    it('emits info when a single prop accounts for 56%-75% of a >32KB payload', () => {
      const res = auditPayload({
        router: ROUTER.Pages,
        pageData: {
          pageProps: {
            catalog: { items: Array.from({ length: 1000 }, (_, i) => `product-${i}-description`) },
            other: { items: Array.from({ length: 500 }, (_, i) => `other-${i}-description`) },
          },
        },
        totalSize: 40000,
      });

      const finding = res.findings.find((f) => f.id === 'dominant-hotspot');
      expect(finding).toBeDefined();
      expect(finding.severity).toBe('info');
      expect(finding.hotspot).toEqual({ key: 'catalog', path: 'pageProps.catalog' });
    });

    it('emits warn when a single App Router chunk accounts for >75% of a >32KB payload', () => {
      const bigItems = Array.from({ length: 1200 }, (_, i) => ({ id: i, text: `row-${i}` }));
      const res = auditPayload({
        router: ROUTER.App,
        pageData: [
          { type: 'Symbol', key: '0', value: '$Sreact.fragment' },
          { type: 'Data', key: 'heavy', content: { items: bigItems } },
        ],
        totalSize: 40000,
        flightSummary: { totalSize: 40000, totalChunks: 2, clientModules: [] },
      });

      const finding = res.findings.find((f) => f.id === 'dominant-hotspot');
      expect(finding).toBeDefined();
      expect(finding.severity).toBe('warn');
      expect(finding.hotspot).toEqual({
        key: 'heavy',
        index: 1,
        type: 'Data',
        label: 'Chunk #heavy (Data)',
      });
    });
  });

  describe('Rule 5: high-client-modules', () => {
    it('emits warn for >25 and critical for >50 client modules on App Router only', () => {
      const makeModules = (n) => Array.from({ length: n }, (_, i) => `./client/Comp${i}.js`);

      const okRes = auditPayload({
        router: ROUTER.App,
        pageData: [],
        totalSize: 1000,
        flightSummary: { totalSize: 1000, totalChunks: 1, clientModules: makeModules(25) },
      });
      expect(okRes.findings.find((f) => f.id === 'high-client-modules')).toBeUndefined();

      const warnRes = auditPayload({
        router: ROUTER.App,
        pageData: [],
        totalSize: 1000,
        flightSummary: { totalSize: 1000, totalChunks: 1, clientModules: makeModules(26) },
      });
      expect(warnRes.findings.find((f) => f.id === 'high-client-modules')).toMatchObject({
        id: 'high-client-modules',
        severity: 'warn',
      });

      const critRes = auditPayload({
        router: ROUTER.App,
        pageData: [],
        totalSize: 1000,
        flightSummary: { totalSize: 1000, totalChunks: 1, clientModules: makeModules(51) },
      });
      expect(critRes.findings.find((f) => f.id === 'high-client-modules')).toMatchObject({
        id: 'high-client-modules',
        severity: 'critical',
      });

      // Must NOT fire on Pages Router even if flightSummary is accidentally provided
      const pagesRes = auditPayload({
        router: ROUTER.Pages,
        pageData: { pageProps: { ok: true } },
        totalSize: 1000,
        flightSummary: { totalSize: 1000, totalChunks: 500, clientModules: makeModules(60) },
      });
      expect(pagesRes.findings.find((f) => f.id === 'high-client-modules')).toBeUndefined();
    });
  });

  describe('Rule 6: deep-nesting', () => {
    const buildNested = (depth) => {
      let current = 'leaf';
      for (let i = 0; i < depth; i++) {
        current = { level: current };
      }
      return current;
    };

    it('does not trigger when max nesting depth is <= 14', () => {
      const res = auditPayload({
        router: ROUTER.Pages,
        pageData: buildNested(14),
        totalSize: 500,
      });
      expect(res.findings.find((f) => f.id === 'deep-nesting')).toBeUndefined();
    });

    it('emits info with deepest path and hotspot when depth > 14 on both routers', () => {
      const pagesRes = auditPayload({
        router: ROUTER.Pages,
        pageData: { pageProps: { tree: buildNested(15) } },
        totalSize: 500,
      });
      const pagesFinding = pagesRes.findings.find((f) => f.id === 'deep-nesting');
      expect(pagesFinding).toBeDefined();
      expect(pagesFinding.severity).toBe('info');
      expect(pagesFinding.detail).toContain('17 levels');
      expect(pagesFinding.hotspot).toEqual({ key: 'tree', path: 'pageProps.tree' });

      const appRes = auditPayload({
        router: ROUTER.App,
        pageData: [{ type: 'Data', key: '9', content: buildNested(16) }],
        totalSize: 500,
        flightSummary: { totalSize: 500, totalChunks: 1, clientModules: [] },
      });
      const appFinding = appRes.findings.find((f) => f.id === 'deep-nesting');
      expect(appFinding).toBeDefined();
      expect(appFinding.severity).toBe('info');
      expect(appFinding.detail).toContain('16 levels');
      expect(appFinding.hotspot).toEqual({
        key: '9',
        index: 0,
        type: 'Data',
        label: 'Chunk #9 (Data)',
      });
    });
  });

  describe('Rule 7: large-unpaginated-array', () => {
    it('flags arrays with length > 100 or (length > 50 and size > 25 KB), capped at top 2', () => {
      const over100 = Array.from({ length: 101 }, (_, i) => ({ id: i }));
      const mediumHeavy = Array.from({ length: 55 }, (_, i) => ({
        id: i,
        body: 'z'.repeat(600),
      }));
      const anotherOver100 = Array.from({ length: 120 }, (_, i) => `item-${i}`);
      const underThreshold = Array.from({ length: 50 }, (_, i) => ({
        id: i,
        body: 'a'.repeat(700),
      }));

      const res = auditPayload({
        router: ROUTER.Pages,
        pageData: {
          pageProps: {
            over100,
            mediumHeavy,
            anotherOver100,
            underThreshold,
          },
        },
        totalSize: 90000,
      });

      const arrFindings = res.findings.filter((f) => f.id === 'large-unpaginated-array');
      expect(arrFindings).toHaveLength(2);
      expect(arrFindings[0].severity).toBe('warn');
      expect(arrFindings[0].hotspot).toEqual({ key: 'mediumHeavy', path: 'pageProps.mediumHeavy' });
      expect(arrFindings[0].detail).toContain('55 items');
      expect(arrFindings[0].bytes).toBeGreaterThan(25000);
      expect(arrFindings[1].hotspot).toEqual({
        key: 'anotherOver100',
        path: 'pageProps.anotherOver100',
      });
      expect(arrFindings[1].detail).toContain('120 items');
    });

    it('does not flag App Router chunk array itself as an unpaginated user array', () => {
      const chunks = Array.from({ length: 110 }, (_, i) => ({
        type: 'Data',
        key: String(i),
        content: { id: i },
      }));
      const res = auditPayload({
        router: ROUTER.App,
        pageData: chunks,
        totalSize: 5000,
        flightSummary: { totalSize: 5000, totalChunks: 110, clientModules: [] },
      });

      expect(res.findings.find((f) => f.id === 'large-unpaginated-array')).toBeUndefined();
    });
  });

  describe('Rule 9: null-empty-bloat', () => {
    it('emits info when totalSize > 16KB, >= 40 leaf properties, and > 40% are null/empty', () => {
      const rows = Array.from({ length: 12 }, (_, i) => ({
        id: i,
        name: `User ${i}`,
        bio: null,
        avatar: '',
        tags: [],
        meta: {},
      }));

      const triggered = auditPayload({
        router: ROUTER.Pages,
        pageData: { pageProps: { rows } },
        totalSize: 20000,
      });
      const finding = triggered.findings.find((f) => f.id === 'null-empty-bloat');
      expect(finding).toBeDefined();
      expect(finding.severity).toBe('info');
      expect(finding.category).toBe('structure');
      expect(finding.detail).toContain('67%');
      expect(finding.tip).toMatch(/select|DTO/i);

      // Should not trigger if totalSize <= 16000
      const smallPayload = auditPayload({
        router: ROUTER.Pages,
        pageData: { pageProps: { rows } },
        totalSize: 16000,
      });
      expect(smallPayload.findings.find((f) => f.id === 'null-empty-bloat')).toBeUndefined();

      // Should not trigger if leaf count < 40
      const fewLeaves = auditPayload({
        router: ROUTER.Pages,
        pageData: { pageProps: { rows: rows.slice(0, 5) } },
        totalSize: 20000,
      });
      expect(fewLeaves.findings.find((f) => f.id === 'null-empty-bloat')).toBeUndefined();
    });
  });

  describe('Rule 10: dev-mode-non-localhost', () => {
    it('emits critical when env is development on a non-local http/https host', () => {
      const res = auditPayload({
        router: ROUTER.App,
        pageData: [{ type: 'Data', key: '0', content: { ok: true } }],
        totalSize: 500,
        flightSummary: { totalSize: 500, totalChunks: 1, clientModules: [] },
        insights: { env: 'development' },
        pageUrl: 'https://staging.example.com/dashboard',
      });

      const finding = res.findings.find((f) => f.id === 'dev-mode-non-localhost');
      expect(finding).toBeDefined();
      expect(finding.severity).toBe('critical');
      expect(finding.category).toBe('security');
      expect(finding.detail).toContain('staging.example.com');
      expect(res.score).toBe('critical');
    });

    it('does not trigger on localhost, 127.0.0.1, [::1], .local, .localhost, production, or non-http URLs', () => {
      const safeCases = [
        { insights: { env: 'development' }, pageUrl: 'http://localhost:3000/' },
        { insights: { env: 'development' }, pageUrl: 'http://127.0.0.1:3000/app' },
        { insights: { env: 'development' }, pageUrl: 'http://[::1]:3000/app' },
        { insights: { env: 'development' }, pageUrl: 'http://my-mac.local:3000/' },
        { insights: { env: 'development' }, pageUrl: 'http://app.localhost:3000/' },
        { insights: { env: 'production' }, pageUrl: 'https://example.com/' },
        { insights: { env: 'development' }, pageUrl: 'chrome-extension://abc/index.html' },
        { insights: { env: 'development' }, pageUrl: 'not-a-valid-url' },
        { insights: { env: 'development' }, pageUrl: null },
      ];

      for (const extra of safeCases) {
        const res = auditPayload({
          router: ROUTER.Pages,
          pageData: { pageProps: { ok: true } },
          totalSize: 200,
          ...extra,
        });
        expect(res.findings.find((f) => f.id === 'dev-mode-non-localhost')).toBeUndefined();
      }
    });
  });

  describe('Rule 11: excessive-rsc-chunks', () => {
    it('emits warn for >150 and critical for >400 Flight chunks on App Router only', () => {
      const okRes = auditPayload({
        router: ROUTER.App,
        pageData: [],
        totalSize: 2000,
        flightSummary: { totalSize: 2000, totalChunks: 150, clientModules: [] },
      });
      expect(okRes.findings.find((f) => f.id === 'excessive-rsc-chunks')).toBeUndefined();

      const warnRes = auditPayload({
        router: ROUTER.App,
        pageData: [],
        totalSize: 2000,
        flightSummary: { totalSize: 2000, totalChunks: 151, clientModules: [] },
      });
      expect(warnRes.findings.find((f) => f.id === 'excessive-rsc-chunks')).toMatchObject({
        id: 'excessive-rsc-chunks',
        severity: 'warn',
        category: 'performance',
      });

      const critRes = auditPayload({
        router: ROUTER.App,
        pageData: [],
        totalSize: 2000,
        flightSummary: { totalSize: 2000, totalChunks: 401, clientModules: [] },
      });
      expect(critRes.findings.find((f) => f.id === 'excessive-rsc-chunks')).toMatchObject({
        id: 'excessive-rsc-chunks',
        severity: 'critical',
        category: 'performance',
      });

      // Must NOT fire on Pages Router
      const pagesRes = auditPayload({
        router: ROUTER.Pages,
        pageData: { pageProps: { ok: true } },
        totalSize: 2000,
        flightSummary: { totalSize: 2000, totalChunks: 500, clientModules: [] },
      });
      expect(pagesRes.findings.find((f) => f.id === 'excessive-rsc-chunks')).toBeUndefined();
    });
  });

  describe('structured checks summary metadata', () => {
    it('reports accurate totalChecks, passedCount, and per-check status across both routers', () => {
      const res = auditPayload({
        router: ROUTER.App,
        pageData: [
          { type: 'Data', key: '1', content: { title: 'Dashboard' } },
          { type: 'Data', key: '2', content: { ok: true } },
        ],
        totalSize: 150000,
        flightSummary: { totalSize: 150000, totalChunks: 200, clientModules: [] },
        insights: { env: 'development' },
        pageUrl: 'https://staging.example.com/',
      });

      expect(res.totalChecks).toBe(10);
      expect(res.passedCount).toBe(7);
      expect(res.checks).toHaveLength(10);

      const devModeCheck = res.checks.find((c) => c.id === 'dev-mode-non-localhost');
      expect(devModeCheck).toMatchObject({
        category: 'security',
        status: 'critical',
        findingCount: 1,
      });

      const sizeCheck = res.checks.find((c) => c.id === 'oversized-payload');
      expect(sizeCheck).toMatchObject({
        category: 'size',
        status: 'warn',
        findingCount: 1,
      });

      const chunksCheck = res.checks.find((c) => c.id === 'excessive-rsc-chunks');
      expect(chunksCheck).toMatchObject({
        category: 'performance',
        status: 'warn',
        findingCount: 1,
      });

      const modulesCheck = res.checks.find((c) => c.id === 'high-client-modules');
      expect(modulesCheck).toMatchObject({
        category: 'performance',
        status: 'pass',
        findingCount: 0,
      });

      // Every finding must carry a non-empty actionable tip
      expect(res.findings.every((f) => typeof f.tip === 'string' && f.tip.length > 0)).toBe(true);
    });
  });

  describe('sorting, bounded traversal, and performance', () => {
    it('sorts findings by severity (critical -> warn -> info) then largest bytes descending', () => {
      let deep = 'leaf';
      for (let i = 0; i < 16; i++) {
        deep = { n: deep };
      }
      const dupStr = 'D'.repeat(2500);
      const res = auditPayload({
        router: ROUTER.App,
        pageData: [
          {
            type: 'Data',
            key: '0',
            content: { img: `data:image/png;base64,${'X'.repeat(35000)}` },
          },
          { type: 'Data', key: '1', content: { html: `<div>${'h'.repeat(12000)}</div>` } },
          { type: 'Data', key: '2', content: { a: dupStr, b: dupStr } },
          { type: 'Data', key: '3', content: deep },
        ],
        totalSize: 300000,
        flightSummary: {
          totalSize: 300000,
          totalChunks: 4,
          clientModules: Array.from({ length: 55 }, (_, i) => `./m${i}.js`),
        },
      });

      expect(res.score).toBe('critical');
      expect(res.counts.critical).toBeGreaterThanOrEqual(3);
      expect(res.counts.warn).toBeGreaterThanOrEqual(2);
      expect(res.counts.info).toBeGreaterThanOrEqual(1);

      const rank = { critical: 0, warn: 1, info: 2 };
      for (let i = 1; i < res.findings.length; i++) {
        const prev = res.findings[i - 1];
        const curr = res.findings[i];
        const rankDiff = rank[prev.severity] - rank[curr.severity];
        expect(rankDiff).toBeLessThanOrEqual(0);
        if (rankDiff === 0) {
          expect(prev.bytes || 0).toBeGreaterThanOrEqual(curr.bytes || 0);
        }
      }
    });

    it('bounds traversal at MAX_VISITED_NODES on massive payloads without freezing', () => {
      expect(MAX_VISITED_NODES).toBe(20000);

      // Build a ~500 KB payload with > 25,000 nodes
      const rows = Array.from({ length: 6500 }, (_, i) => ({
        id: i,
        name: `Product item ${i}`,
        slug: `product-item-${i}`,
        price: 19.99 + (i % 10),
      }));

      const start = performance.now();
      const res = auditPayload({
        router: ROUTER.Pages,
        pageData: { pageProps: { rows } },
        totalSize: 520000,
      });
      const elapsed = performance.now() - start;

      expect(res.score).toBe('critical');
      expect(res.findings.some((f) => f.id === 'oversized-payload')).toBe(true);
      expect(res.findings.some((f) => f.id === 'large-unpaginated-array')).toBe(true);
      expect(elapsed).toBeLessThan(250);
    });
  });
});
