import {
  MAX_RESOURCE_ENTRIES,
  SLOW_RESOURCE_THRESHOLD_MS,
  classifyResourceCategory,
  deriveCacheStatus,
  extractCdnCacheInfo,
  normalizeResourceTimings,
} from './resourceTiming';

describe('resourceTiming utilities', () => {
  describe('constants', () => {
    it('exports expected entry cap and slow threshold', () => {
      expect(MAX_RESOURCE_ENTRIES).toBe(250);
      expect(SLOW_RESOURCE_THRESHOLD_MS).toBe(500);
    });
  });

  describe('classifyResourceCategory', () => {
    it('classifies Next.js data, chunk, and image URLs', () => {
      expect(
        classifyResourceCategory('https://example.com/_next/data/build-1/posts.json', 'fetch')
      ).toBe('next-data');
      expect(classifyResourceCategory('https://example.com/blog?_rsc=a1b2c', 'fetch')).toBe(
        'next-data'
      );
      expect(
        classifyResourceCategory('https://example.com/blog?tab=latest&_rsc=99x', 'fetch')
      ).toBe('next-data');
      expect(
        classifyResourceCategory('https://example.com/_next/static/chunks/app/page.js', 'script')
      ).toBe('next-chunk');
      expect(
        classifyResourceCategory('https://example.com/_next/static/css/abc123.css', 'link')
      ).toBe('next-chunk');
      expect(
        classifyResourceCategory('https://example.com/_next/image?url=%2Fhero.png&w=1200', 'img')
      ).toBe('next-image');
      expect(
        classifyResourceCategory('https://example.com/app/_next/image?url=%2Fhero.png', 'img')
      ).toBe('next-image');
    });

    it('classifies fetch, script, style, font, and other resources', () => {
      expect(classifyResourceCategory('https://api.example.com/v1/users', 'fetch')).toBe('fetch');
      expect(classifyResourceCategory('https://api.example.com/v1/orders', 'XMLHttpRequest')).toBe(
        'fetch'
      );
      expect(classifyResourceCategory('https://cdn.example.com/analytics.js', 'script')).toBe(
        'script'
      );
      expect(classifyResourceCategory('https://cdn.example.com/module.mjs', 'other')).toBe(
        'script'
      );
      expect(classifyResourceCategory('https://cdn.example.com/theme.css', 'link')).toBe('style');
      expect(classifyResourceCategory('https://fonts.gstatic.com/inter.woff2', 'css')).toBe('font');
      expect(classifyResourceCategory('https://cdn.example.com/font-file', 'font')).toBe('font');
      expect(classifyResourceCategory('https://cdn.example.com/bg.png', 'css')).toBe('other');
      expect(classifyResourceCategory('https://cdn.example.com/hero.webp', 'img')).toBe('other');
    });

    it('handles empty, null, or malformed inputs safely', () => {
      expect(classifyResourceCategory('', '')).toBe('other');
      expect(classifyResourceCategory(null, undefined)).toBe('other');
      expect(classifyResourceCategory('::not-a-url::', 'other')).toBe('other');
      expect(classifyResourceCategory('/_next/static/chunks/webpack.js', 'script')).toBe(
        'next-chunk'
      );
    });
  });

  describe('deriveCacheStatus', () => {
    it('distinguishes network, cached, and opaque resources', () => {
      expect(deriveCacheStatus({ transferSize: 1200, decodedBodySize: 3400 })).toBe('network');
      expect(deriveCacheStatus({ transferSize: 300, decodedBodySize: 0 })).toBe('network');
      expect(deriveCacheStatus({ transferSize: 0, decodedBodySize: 4200 })).toBe('cached');
      expect(deriveCacheStatus({ transferSize: 0, decodedBodySize: 0 })).toBe('opaque');
    });

    it('sanitizes negative, NaN, and missing sizes safely', () => {
      expect(deriveCacheStatus(null)).toBe('opaque');
      expect(deriveCacheStatus({})).toBe('opaque');
      expect(deriveCacheStatus({ transferSize: -50, decodedBodySize: NaN })).toBe('opaque');
      expect(deriveCacheStatus({ transferSize: -10, decodedBodySize: 512 })).toBe('cached');
      expect(deriveCacheStatus({ transferSize: Infinity, decodedBodySize: 100 })).toBe('cached');
      expect(
        deriveCacheStatus({ deliveryType: 'cache', transferSize: 0, decodedBodySize: 0 })
      ).toBe('cached');
    });
  });

  describe('extractCdnCacheInfo', () => {
    it('extracts Cloudflare, Vercel, and generic CDN cache statuses from Server-Timing', () => {
      expect(
        extractCdnCacheInfo([
          { name: 'cfEdge', duration: 3, description: '' },
          { name: 'cfCacheStatus', duration: 0, description: 'HIT' },
        ])
      ).toEqual({
        provider: 'CF',
        status: 'HIT',
        isHit: true,
        rawName: 'cfCacheStatus',
      });

      expect(
        extractCdnCacheInfo([{ name: 'cfCacheStatus', duration: 0, description: 'MISS' }])
      ).toEqual({
        provider: 'CF',
        status: 'MISS',
        isHit: false,
        rawName: 'cfCacheStatus',
      });

      expect(
        extractCdnCacheInfo([{ name: 'vercel-cache', duration: 0, description: 'STALE' }])
      ).toEqual({
        provider: 'Vercel',
        status: 'STALE',
        isHit: true,
        rawName: 'vercel-cache',
      });

      expect(extractCdnCacheInfo([{ name: 'cdn-cache', description: 'REVALIDATED' }])).toEqual({
        provider: 'CDN',
        status: 'REVALIDATED',
        isHit: true,
        rawName: 'cdn-cache',
      });

      expect(extractCdnCacheInfo([{ name: 'db', duration: 12, description: 'ok' }])).toBeNull();
      expect(extractCdnCacheInfo(null)).toBeNull();
    });
  });

  describe('normalizeResourceTimings', () => {
    it('returns an empty summary for null, undefined, non-array, or empty inputs', () => {
      const empty = {
        totalCount: 0,
        totalTransferBytes: 0,
        totalDecodedBytes: 0,
        cachedCount: 0,
        cdnHitCount: 0,
        cdnReportedCount: 0,
        slowCount: 0,
        maxEndTime: 0,
        entries: [],
      };

      expect(normalizeResourceTimings(null)).toEqual(empty);
      expect(normalizeResourceTimings(undefined)).toEqual(empty);
      expect(normalizeResourceTimings({})).toEqual(empty);
      expect(normalizeResourceTimings([])).toEqual(empty);
    });

    it('normalizes entries, computes TTFB, cache status, slow flag, pathnames, and aggregates', () => {
      const raw = [
        {
          name: 'https://api.other.com/v1/feed?limit=10',
          initiatorType: 'fetch',
          startTime: 200.126,
          duration: 620.456,
          requestStart: 220,
          responseStart: 400.5,
          transferSize: 15000,
          decodedBodySize: 48000,
          nextHopProtocol: 'h2',
        },
        {
          name: 'https://app.example.com/_next/static/chunks/main.js',
          initiatorType: 'script',
          startTime: 40,
          duration: 85.2,
          requestStart: 45,
          responseStart: 70,
          transferSize: 0,
          decodedBodySize: 32000,
          nextHopProtocol: 'h3',
        },
        {
          name: 'https://cdn.thirdparty.io/pixel.png',
          initiatorType: 'img',
          startTime: 110,
          duration: 40,
          requestStart: 0,
          responseStart: 0,
          transferSize: 0,
          decodedBodySize: 0,
          nextHopProtocol: '',
        },
      ];

      const result = normalizeResourceTimings(raw, 'https://app.example.com/dashboard');

      expect(result).toEqual({
        totalCount: 3,
        totalTransferBytes: 15000,
        totalDecodedBytes: 80000,
        cachedCount: 1,
        cdnHitCount: 0,
        cdnReportedCount: 0,
        slowCount: 1,
        maxEndTime: 820.59,
        entries: [
          {
            id: 'res-0',
            url: 'https://app.example.com/_next/static/chunks/main.js',
            pathname: '/_next/static/chunks/main.js',
            category: 'next-chunk',
            initiatorType: 'script',
            startTime: 40,
            duration: 85.2,
            ttfb: 25,
            transferSize: 0,
            decodedBodySize: 32000,
            cacheStatus: 'cached',
            protocol: 'h3',
            isSlow: false,
          },
          {
            id: 'res-1',
            url: 'https://cdn.thirdparty.io/pixel.png',
            pathname: 'cdn.thirdparty.io/pixel.png',
            category: 'other',
            initiatorType: 'img',
            startTime: 110,
            duration: 40,
            ttfb: 0,
            transferSize: 0,
            decodedBodySize: 0,
            cacheStatus: 'opaque',
            protocol: '',
            isSlow: false,
          },
          {
            id: 'res-2',
            url: 'https://api.other.com/v1/feed?limit=10',
            pathname: 'api.other.com/v1/feed',
            category: 'fetch',
            initiatorType: 'fetch',
            startTime: 200.13,
            duration: 620.46,
            ttfb: 180.5,
            transferSize: 15000,
            decodedBodySize: 48000,
            cacheStatus: 'network',
            protocol: 'h2',
            isSlow: true,
          },
        ],
      });
    });

    it('is resilient to negative numbers, NaN, malformed URLs, and invalid array items', () => {
      const raw = [
        null,
        undefined,
        'not-an-object',
        { name: '   ' },
        {
          name: 'ht!tp://[broken url?foo=1#bar',
          initiatorType: null,
          startTime: -25,
          duration: NaN,
          requestStart: -10,
          responseStart: -5,
          transferSize: -100,
          decodedBodySize: Infinity,
          nextHopProtocol: 42,
        },
        {
          name: '/_next/data/abc/home.json',
          initiatorType: 'fetch',
          startTime: 10,
          duration: 500,
          requestStart: 0,
          responseStart: 900, // exceeds duration -> clamped
          transferSize: 2048.9,
          decodedBodySize: 4096.2,
          protocol: 'http/1.1',
        },
      ];

      const result = normalizeResourceTimings(raw, 'not-a-valid-page-url');

      expect(result.totalCount).toBe(2);
      expect(result.slowCount).toBe(1);
      expect(result.entries[0]).toEqual({
        id: 'res-0',
        url: 'ht!tp://[broken url?foo=1#bar',
        pathname: 'ht!tp://[broken url',
        category: 'other',
        initiatorType: 'other',
        startTime: 0,
        duration: 0,
        ttfb: 0,
        transferSize: 0,
        decodedBodySize: 0,
        cacheStatus: 'opaque',
        protocol: '',
        isSlow: false,
      });
      expect(result.entries[1]).toEqual({
        id: 'res-1',
        url: '/_next/data/abc/home.json',
        pathname: '/_next/data/abc/home.json',
        category: 'next-data',
        initiatorType: 'fetch',
        startTime: 10,
        duration: 500,
        ttfb: 500,
        transferSize: 2048,
        decodedBodySize: 4096,
        cacheStatus: 'network',
        protocol: 'http/1.1',
        isSlow: true,
      });
    });

    it('caps output to MAX_RESOURCE_ENTRIES (250) prioritizing fetch/XHR/Next.js data (newest first) over static assets', () => {
      const staticChunks = Array.from({ length: 260 }, (_, i) => ({
        name: `https://example.com/_next/static/chunks/chunk-${i}.js`,
        initiatorType: 'script',
        startTime: i + 1,
        duration: 15,
        transferSize: 1000,
        decodedBodySize: 1000,
      }));

      const priorityEntries = [
        {
          name: 'https://example.com/_next/data/build1/page.json',
          initiatorType: 'fetch',
          startTime: 510,
          duration: 30,
          transferSize: 4000,
          decodedBodySize: 12000,
        },
        {
          name: 'https://example.com/api/products',
          initiatorType: 'fetch',
          startTime: 520,
          duration: 120,
          transferSize: 8000,
          decodedBodySize: 24000,
        },
        {
          name: 'https://example.com/api/cart-update',
          initiatorType: 'xmlhttprequest',
          startTime: 900,
          duration: 85,
          transferSize: 1200,
          decodedBodySize: 3400,
        },
      ];

      const input = [...staticChunks, ...priorityEntries];
      const firstRun = normalizeResourceTimings(input, 'https://example.com/');
      const secondRun = normalizeResourceTimings(input, 'https://example.com/');

      expect(firstRun).toEqual(secondRun);
      expect(firstRun.totalCount).toBe(MAX_RESOURCE_ENTRIES);
      expect(firstRun.entries).toHaveLength(MAX_RESOURCE_ENTRIES);

      const urls = new Set(firstRun.entries.map((entry) => entry.url));
      expect(urls.has('https://example.com/_next/data/build1/page.json')).toBe(true);
      expect(urls.has('https://example.com/api/products')).toBe(true);
      expect(urls.has('https://example.com/api/cart-update')).toBe(true);

      // Final list is sorted chronologically by startTime
      for (let i = 1; i < firstRun.entries.length; i++) {
        expect(firstRun.entries[i].startTime).toBeGreaterThanOrEqual(
          firstRun.entries[i - 1].startTime
        );
      }
    });

    it('tracks CDN cache hits reported via per-resource Server-Timing alongside browser cache', () => {
      const result = normalizeResourceTimings(
        [
          {
            name: 'https://www.deporvillage.com/_next/static/chunks/app.js',
            initiatorType: 'script',
            startTime: 10,
            duration: 30,
            transferSize: 18000,
            decodedBodySize: 52000,
            nextHopProtocol: 'h3',
            serverTiming: [{ name: 'cfCacheStatus', duration: 0, description: 'HIT' }],
          },
          {
            name: 'https://www.deporvillage.com/api/cart',
            initiatorType: 'fetch',
            startTime: 50,
            duration: 90,
            transferSize: 2400,
            decodedBodySize: 6000,
            nextHopProtocol: 'h3',
            serverTiming: [{ name: 'cfCacheStatus', duration: 0, description: 'DYNAMIC' }],
          },
          {
            name: 'https://www.deporvillage.com/_next/static/css/main.css',
            initiatorType: 'link',
            startTime: 5,
            duration: 4,
            transferSize: 0,
            decodedBodySize: 12000,
            deliveryType: 'cache',
            nextHopProtocol: 'h3',
          },
        ],
        'https://www.deporvillage.com/'
      );

      expect(result.cachedCount).toBe(1);
      expect(result.cdnHitCount).toBe(1);
      expect(result.cdnReportedCount).toBe(2);
      expect(result.entries[1].cdnCache).toEqual({
        provider: 'CF',
        status: 'HIT',
        isHit: true,
        rawName: 'cfCacheStatus',
      });
      expect(result.entries[2].cdnCache).toEqual({
        provider: 'CF',
        status: 'DYNAMIC',
        isHit: false,
        rawName: 'cfCacheStatus',
      });
    });
  });
});
