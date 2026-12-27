import {
  deriveRenderingStrategy,
  extractBuildIdFromUrls,
  normalizeEnvironment,
  normalizeFeatures,
  normalizeInsights,
  normalizeServerTiming,
} from './pageInsights';

describe('pageInsights utilities', () => {
  describe('extractBuildIdFromUrls', () => {
    it('extracts buildId from _buildManifest.js and _ssgManifest.js URLs', () => {
      expect(
        extractBuildIdFromUrls([
          'https://cdn.example.com/_next/static/chunks/main.js',
          'https://example.com/_next/static/abc123XYZ/_buildManifest.js',
        ])
      ).toBe('abc123XYZ');

      expect(extractBuildIdFromUrls(['/_next/static/release-2026-01/_ssgManifest.js?v=2'])).toBe(
        'release-2026-01'
      );
    });

    it('returns null for non-arrays, empty arrays, or unmatched URLs', () => {
      expect(extractBuildIdFromUrls(null)).toBeNull();
      expect(extractBuildIdFromUrls(undefined)).toBeNull();
      expect(extractBuildIdFromUrls([])).toBeNull();
      expect(
        extractBuildIdFromUrls([null, 42, '/_next/static/chunks/webpack.js', '/app.js'])
      ).toBeNull();
    });
  });

  describe('deriveRenderingStrategy', () => {
    it('returns null for invalid inputs', () => {
      expect(deriveRenderingStrategy(null)).toBeNull();
      expect(deriveRenderingStrategy(undefined)).toBeNull();
      expect(deriveRenderingStrategy([])).toBeNull();
    });

    it('derives ISR / Fallback, SSR, SSG, and CSR from __NEXT_DATA__ flags', () => {
      expect(deriveRenderingStrategy({ gsp: true, isFallback: true })).toBe('ISR / Fallback');
      expect(deriveRenderingStrategy({ isFallback: true })).toBe('ISR / Fallback');
      expect(deriveRenderingStrategy({ gssp: true })).toBe('SSR');
      expect(deriveRenderingStrategy({ gsp: true })).toBe('SSG');
      expect(deriveRenderingStrategy({ page: '/about' })).toBe('CSR');
    });
  });

  describe('normalizeFeatures', () => {
    it('normalizes feature counts to non-negative integers', () => {
      expect(normalizeFeatures({ images: 3.8, fonts: '2', scripts: -5 })).toEqual({
        images: 3,
        fonts: 2,
        scripts: 0,
      });
      expect(normalizeFeatures(null)).toEqual({ images: 0, fonts: 0, scripts: 0 });
      expect(normalizeFeatures({ images: NaN, fonts: Infinity })).toEqual({
        images: 0,
        fonts: 0,
        scripts: 0,
      });
    });
  });

  describe('normalizeServerTiming', () => {
    it('normalizes valid entries, caps at 5 by default, and filters invalid items', () => {
      const raw = [
        { name: '  db ', duration: 12.345, description: ' Postgres query ' },
        { name: '', duration: 5, description: 'ignored' },
        { name: 'cache', duration: -10, description: null },
        { name: 'render', duration: 40 },
        { name: 'edge', duration: 3.1, description: 'CDN' },
        { name: 'auth', duration: 2.5 },
        { name: 'extra1', duration: 1 },
        { name: 'extra2', duration: 1 },
      ];

      expect(normalizeServerTiming(raw)).toEqual([
        { name: 'db', duration: 12.35, description: 'Postgres query' },
        { name: 'cache', duration: 0, description: '' },
        { name: 'render', duration: 40, description: '' },
        { name: 'edge', duration: 3.1, description: 'CDN' },
        { name: 'auth', duration: 2.5, description: '' },
      ]);
    });

    it('returns empty array for null/invalid inputs or zero limit', () => {
      expect(normalizeServerTiming(null)).toEqual([]);
      expect(normalizeServerTiming(undefined)).toEqual([]);
      expect(normalizeServerTiming([{ name: 'db', duration: 1 }], 0)).toEqual([]);
    });
  });

  describe('normalizeEnvironment', () => {
    it('detects development from env or buildId and preserves production', () => {
      expect(normalizeEnvironment('development')).toBe('development');
      expect(normalizeEnvironment('production', 'development')).toBe('development');
      expect(normalizeEnvironment('production', 'prod-123')).toBe('production');
      expect(normalizeEnvironment('staging', 'prod-123')).toBeNull();
    });
  });

  describe('normalizeInsights', () => {
    it('returns null when neither rawInsights nor pagesMeta is provided', () => {
      expect(normalizeInsights(null, null)).toBeNull();
      expect(normalizeInsights(undefined, [])).toBeNull();
    });

    it('combines rawInsights and decoded Pages Router metadata cleanly', () => {
      expect(
        normalizeInsights(
          {
            env: 'production',
            assetUrls: ['/_next/static/from-manifest/_buildManifest.js'],
            features: { images: 4, fonts: 1, scripts: 2 },
            serverTiming: [{ name: 'ssr', duration: 18.4, description: 'Render' }],
          },
          { buildId: 'from-next-data', page: '/' }
        )
      ).toEqual({
        env: 'production',
        buildId: 'from-next-data',
        features: { images: 4, fonts: 1, scripts: 2 },
        serverTiming: [{ name: 'ssr', duration: 18.4, description: 'Render' }],
      });
    });

    it('falls back to assetUrls buildId and switches env to development if buildId is development', () => {
      expect(
        normalizeInsights({
          env: 'production',
          assetUrls: ['/_next/static/development/_ssgManifest.js'],
          features: {},
          serverTiming: [],
        })
      ).toEqual({
        env: 'development',
        buildId: 'development',
        features: { images: 0, fonts: 0, scripts: 0 },
        serverTiming: [],
      });
    });

    it('normalizes bundler, PPR (from raw or Postpone chunks), reactCompiler, and domServerActions', () => {
      expect(
        normalizeInsights(
          {
            env: 'production',
            buildId: 'turbo-1',
            bundler: 'turbopack',
            reactCompiler: true,
            domServerActions: [
              { id: 'act-1', formFields: 2, formAction: '/save', boundBytes: 40 },
              { id: 'act-1', formFields: 5, formAction: '/dup', boundBytes: 10 },
            ],
            features: { images: 1, fonts: 0, scripts: 0 },
            serverTiming: [],
          },
          [{ type: 'Postpone', key: 'p1', content: { reason: 'PPR' } }]
        )
      ).toEqual({
        env: 'production',
        buildId: 'turbo-1',
        bundler: 'turbopack',
        ppr: true,
        reactCompiler: true,
        domServerActions: [{ id: 'act-1', formFields: 2, formAction: '/save', boundBytes: 40 }],
        features: { images: 1, fonts: 0, scripts: 0 },
        serverTiming: [],
      });
    });
  });
});
