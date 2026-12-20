import { ROUTER } from '../../helpers/constants';
import { diffSnapshots, MAX_DEPTH, MAX_DIFF_ITEMS, MAX_PREVIEW_LENGTH } from './snapshotDiff';

describe('snapshotDiff', () => {
  describe('empty and null inputs', () => {
    it('handles missing arguments and null snapshots gracefully', () => {
      expect(diffSnapshots()).toEqual({
        hasChanges: false,
        beforeSize: 0,
        afterSize: 0,
        sizeDelta: 0,
        counts: { added: 0, removed: 0, changed: 0 },
        truncated: false,
        items: [],
      });

      expect(
        diffSnapshots({
          router: ROUTER.Pages,
          beforeData: null,
          afterData: null,
        })
      ).toEqual({
        hasChanges: false,
        beforeSize: 0,
        afterSize: 0,
        sizeDelta: 0,
        counts: { added: 0, removed: 0, changed: 0 },
        truncated: false,
        items: [],
      });

      expect(
        diffSnapshots({
          router: ROUTER.App,
          beforeData: [],
          afterData: [],
        })
      ).toMatchObject({
        hasChanges: false,
        counts: { added: 0, removed: 0, changed: 0 },
        truncated: false,
        items: [],
      });
    });

    it('respects explicit beforeSize and afterSize parameters', () => {
      const result = diffSnapshots({
        router: ROUTER.Pages,
        beforeData: { pageProps: { title: 'Hello' } },
        afterData: { pageProps: { title: 'World' } },
        beforeSize: 12000,
        afterSize: 15500,
      });

      expect(result.beforeSize).toBe(12000);
      expect(result.afterSize).toBe(15500);
      expect(result.sizeDelta).toBe(3500);
      expect(result.hasChanges).toBe(true);
    });
  });

  describe('Pages Router diffing', () => {
    it('returns hasChanges false for identical snapshots', () => {
      const snapshot = {
        page: '/products/[id]',
        query: { id: '42' },
        buildId: 'build-123',
        pageProps: {
          product: { id: 42, title: 'Keyboard', tags: ['mechanical', 'wireless'] },
          inStock: true,
        },
      };

      const clone = JSON.parse(JSON.stringify(snapshot));
      const result = diffSnapshots({
        router: ROUTER.Pages,
        beforeData: snapshot,
        afterData: clone,
      });

      expect(result.hasChanges).toBe(false);
      expect(result.sizeDelta).toBe(0);
      expect(result.counts).toEqual({ added: 0, removed: 0, changed: 0 });
      expect(result.items).toEqual([]);
      expect(result.truncated).toBe(false);
    });

    it('detects added, removed, and changed nested keys in pageProps and root metadata with compatible hotspots', () => {
      const beforeData = {
        page: '/dashboard',
        query: { tab: 'overview' },
        buildId: 'v1',
        pageProps: {
          user: { name: 'Ana', role: 'viewer' },
          legacyFlag: true,
          items: [1, 2, 3],
        },
      };

      const afterData = {
        page: '/dashboard',
        query: { tab: 'billing' },
        buildId: 'v2',
        pageProps: {
          user: { name: 'Ana', role: 'admin', avatar: 'https://cdn.example.com/a.png' },
          items: [1, 2, 3, 4, 5],
          recommendations: { count: 2, list: ['x', 'y'] },
        },
      };

      const result = diffSnapshots({
        router: ROUTER.Pages,
        beforeData,
        afterData,
      });

      expect(result.hasChanges).toBe(true);
      expect(result.counts).toEqual({ added: 2, removed: 1, changed: 4 });
      expect(result.truncated).toBe(false);

      const byPath = Object.fromEntries(result.items.map((item) => [item.path, item]));

      expect(byPath['pageProps.user.role']).toMatchObject({
        kind: 'changed',
        beforePreview: '"viewer"',
        afterPreview: '"admin"',
        hotspot: { key: 'user', path: 'pageProps.user.role' },
      });

      expect(byPath['pageProps.user.avatar']).toMatchObject({
        kind: 'added',
        beforePreview: null,
        afterPreview: '"https://cdn.example.com/a.png"',
        hotspot: { key: 'user', path: 'pageProps.user.avatar' },
      });
      expect(byPath['pageProps.user.avatar'].bytesDelta).toBeGreaterThan(0);

      expect(byPath['pageProps.recommendations']).toMatchObject({
        kind: 'added',
        beforePreview: null,
        afterPreview: '{ 2 keys }',
        hotspot: { key: 'recommendations', path: 'pageProps.recommendations' },
      });

      expect(byPath['pageProps.legacyFlag']).toMatchObject({
        kind: 'removed',
        beforePreview: 'true',
        afterPreview: null,
        hotspot: null,
      });
      expect(byPath['pageProps.legacyFlag'].bytesDelta).toBeLessThan(0);

      expect(byPath['pageProps.items']).toMatchObject({
        kind: 'changed',
        beforePreview: 'Array(3)',
        afterPreview: 'Array(5)',
        hotspot: { key: 'items', path: 'pageProps.items' },
      });

      expect(byPath['query.tab']).toMatchObject({
        kind: 'changed',
        beforePreview: '"overview"',
        afterPreview: '"billing"',
        hotspot: { key: 'query', path: 'query.tab' },
      });

      expect(byPath.buildId).toMatchObject({
        kind: 'changed',
        beforePreview: '"v1"',
        afterPreview: '"v2"',
        hotspot: { key: 'buildId', path: 'buildId' },
      });
    });

    it('formats non-identifier property keys using bracket notation', () => {
      const result = diffSnapshots({
        router: ROUTER.Pages,
        beforeData: { pageProps: {} },
        afterData: { pageProps: { 'hero-banner': 'promo' } },
      });

      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toMatchObject({
        kind: 'added',
        path: 'pageProps["hero-banner"]',
        hotspot: { key: 'hero-banner', path: 'pageProps["hero-banner"]' },
      });
    });

    it('stops recursing at MAX_DEPTH while still detecting deeper mutations', () => {
      const buildDeep = (leafValue) => {
        let node = { leaf: leafValue };
        for (let i = 0; i < MAX_DEPTH + 3; i++) {
          node = { level: node };
        }
        return { pageProps: { root: node } };
      };

      const result = diffSnapshots({
        router: ROUTER.Pages,
        beforeData: buildDeep('old'),
        afterData: buildDeep('new'),
      });

      expect(result.hasChanges).toBe(true);
      expect(result.counts.changed).toBe(1);
      expect(result.items[0].kind).toBe('changed');
      expect(result.items[0].hotspot?.key).toBe('root');
      expect(result.items[0].path.split('.').length).toBeLessThanOrEqual(MAX_DEPTH + 1);
    });
  });

  describe('App Router (RSC Flight) diffing', () => {
    it('ignores chunk streaming order changes when chunk keys and payloads are unchanged', () => {
      const beforeChunks = [
        { key: '0', type: 'Data', content: { route: '/home', items: [1, 2] } },
        { key: '1', type: 'Module', content: ['chunk-a.js', [], 'default'] },
        { key: '2', type: 'Text', content: 'Hello Flight' },
      ];
      const afterChunks = [beforeChunks[2], beforeChunks[0], beforeChunks[1]];

      const result = diffSnapshots({
        router: ROUTER.App,
        beforeData: beforeChunks,
        afterData: afterChunks,
      });

      expect(result.hasChanges).toBe(false);
      expect(result.counts).toEqual({ added: 0, removed: 0, changed: 0 });
      expect(result.items).toEqual([]);
    });

    it('detects added, removed, and changed chunks and generates afterIndex hotspots', () => {
      const beforeChunks = [
        { key: '0', type: 'Data', content: { count: 1 } },
        { key: '1', type: 'Text', content: 'old text' },
        { key: '2', type: 'Hint', content: { href: '/old.css' } },
      ];
      const afterChunks = [
        { key: '3', type: 'Data', content: { banner: 'new hero'.repeat(20) } },
        { key: '0', type: 'Data', content: { count: 1 } },
        { key: '1', type: 'Text', content: 'updated text content' },
      ];

      const result = diffSnapshots({
        router: ROUTER.App,
        beforeData: beforeChunks,
        afterData: afterChunks,
      });

      expect(result.hasChanges).toBe(true);
      expect(result.counts).toEqual({ added: 1, removed: 1, changed: 1 });

      const byPath = Object.fromEntries(result.items.map((item) => [item.path, item]));

      expect(byPath['Chunk #3']).toMatchObject({
        kind: 'added',
        label: 'Chunk #3 (Data)',
        beforePreview: null,
        afterPreview: '{ 1 key }',
        hotspot: { key: '3', index: 0 },
      });

      expect(byPath['Chunk #1']).toMatchObject({
        kind: 'changed',
        label: 'Chunk #1 (Text)',
        beforePreview: '"old text"',
        afterPreview: '"updated text content"',
        hotspot: { key: '1', index: 2 },
      });

      expect(byPath['Chunk #2']).toMatchObject({
        kind: 'removed',
        label: 'Chunk #2 (Hint)',
        beforePreview: '{ 1 key }',
        afterPreview: null,
        hotspot: null,
      });
    });

    it('falls back to index when chunk.key is missing and handles duplicate keys', () => {
      const beforeChunks = [
        { type: 'Text', content: 'first' },
        { key: 'dup', type: 'Data', content: { v: 1 } },
        { key: 'dup', type: 'Data', content: { v: 2 } },
      ];
      const afterChunks = [
        { type: 'Text', content: 'first-updated' },
        { key: 'dup', type: 'Data', content: { v: 1 } },
        { key: 'dup', type: 'Data', content: { v: 3 } },
      ];

      const result = diffSnapshots({
        router: ROUTER.App,
        beforeData: beforeChunks,
        afterData: afterChunks,
      });

      expect(result.counts.changed).toBe(2);
      const paths = result.items.map((i) => i.path);
      expect(paths).toContain('Chunk #0');
      expect(paths).toContain('Chunk #dup#2');
    });

    it('flags chunk type changes even when payload stays equal', () => {
      const result = diffSnapshots({
        router: ROUTER.App,
        beforeData: [{ key: '5', type: 'Data', content: 'same' }],
        afterData: [{ key: '5', type: 'Text', content: 'same' }],
      });

      expect(result.hasChanges).toBe(true);
      expect(result.items[0]).toMatchObject({
        kind: 'changed',
        label: 'Chunk #5 (Data → Text)',
        hotspot: { key: '5', index: 0 },
      });
    });
  });

  describe('ordering, truncation, and safe previews', () => {
    it('orders items by Math.abs(bytesDelta) descending and truncates at MAX_DIFF_ITEMS', () => {
      const beforeProps = {};
      const afterProps = {};
      const totalChanges = MAX_DIFF_ITEMS + 35;

      for (let i = 0; i < totalChanges; i++) {
        afterProps[`prop_${String(i).padStart(3, '0')}`] = 'x'.repeat(i * 5 + 1);
      }

      const result = diffSnapshots({
        router: ROUTER.Pages,
        beforeData: { pageProps: beforeProps },
        afterData: { pageProps: afterProps },
      });

      expect(result.truncated).toBe(true);
      expect(result.items).toHaveLength(MAX_DIFF_ITEMS);
      expect(result.counts.added).toBe(totalChanges);

      for (let i = 1; i < result.items.length; i++) {
        expect(Math.abs(result.items[i - 1].bytesDelta)).toBeGreaterThanOrEqual(
          Math.abs(result.items[i].bytesDelta)
        );
      }
    });

    it('truncates long string previews to 120 characters and summarizes arrays and objects', () => {
      const longStr = 'A'.repeat(500);
      const result = diffSnapshots({
        router: ROUTER.Pages,
        beforeData: {
          pageProps: {
            text: 'short',
            list: Array.from({ length: 42 }, (_, i) => i),
            obj: { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8 },
          },
        },
        afterData: {
          pageProps: {
            text: longStr,
            list: Array.from({ length: 10 }, (_, i) => i),
            obj: null,
          },
        },
      });

      const byPath = Object.fromEntries(result.items.map((item) => [item.path, item]));
      expect(byPath['pageProps.text'].afterPreview.length).toBeLessThanOrEqual(MAX_PREVIEW_LENGTH);
      expect(byPath['pageProps.text'].afterPreview.endsWith('…"')).toBe(true);
      expect(byPath['pageProps.list'].beforePreview).toBe('Array(42)');
      expect(byPath['pageProps.list'].afterPreview).toBe('Array(10)');
      expect(byPath['pageProps.obj'].beforePreview).toBe('{ 8 keys }');
      expect(byPath['pageProps.obj'].afterPreview).toBe('null');
    });
  });

  describe('circular references and performance', () => {
    it('handles circular references safely in both Pages Router and App Router', () => {
      const beforeCyclic = { pageProps: { label: 'before' } };
      beforeCyclic.pageProps.self = beforeCyclic.pageProps;

      const afterCyclic = { pageProps: { label: 'after' } };
      afterCyclic.pageProps.self = afterCyclic.pageProps;

      const pagesResult = diffSnapshots({
        router: ROUTER.Pages,
        beforeData: beforeCyclic,
        afterData: afterCyclic,
      });

      expect(pagesResult.hasChanges).toBe(true);
      expect(pagesResult.items.some((item) => item.path === 'pageProps.label')).toBe(true);

      const chunkBefore = { key: '1', type: 'Data', content: { name: 'a' } };
      chunkBefore.content.loop = chunkBefore.content;
      const chunkAfter = { key: '1', type: 'Data', content: { name: 'b' } };
      chunkAfter.content.loop = chunkAfter.content;

      const appResult = diffSnapshots({
        router: ROUTER.App,
        beforeData: [chunkBefore],
        afterData: [chunkAfter],
      });

      expect(appResult.hasChanges).toBe(true);
      expect(appResult.counts.changed).toBe(1);
    });

    it('completes large diffs well under 50 ms', () => {
      const beforeProps = {};
      const afterProps = {};
      for (let i = 0; i < 600; i++) {
        beforeProps[`key_${i}`] = { id: i, title: `Item ${i}`, active: i % 2 === 0 };
        afterProps[`key_${i}`] = {
          id: i,
          title: i % 5 === 0 ? `Updated Item ${i}` : `Item ${i}`,
          active: i % 2 === 0,
        };
      }

      const start = performance.now();
      const result = diffSnapshots({
        router: ROUTER.Pages,
        beforeData: { pageProps: beforeProps },
        afterData: { pageProps: afterProps },
      });
      const elapsedMs = performance.now() - start;

      expect(result.counts.changed).toBe(120);
      expect(elapsedMs).toBeLessThan(50);
    });
  });
});
