import { getLargestFlightChunks, resolveFlightData, summarizeFlightData } from './flightView';

describe('flightView utilities', () => {
  const sampleChunks = [
    { type: 'Symbol', key: '0', value: '$Sreact.fragment' },
    {
      type: 'Instance',
      key: '1',
      content: ['./components/Header.js', ['chunk-1'], 'default'],
    },
    {
      type: 'Module',
      key: '2',
      content: { id: './components/Button.js', name: 'PrimaryButton' },
    },
    {
      type: 'Data',
      key: '3',
      content: {
        title: 'Dashboard',
        items: '$4',
        note: '$L5',
        asyncRef: '$@6',
        missing: '$999',
        symbol: '$Sreact.suspense',
      },
    },
    { type: 'List', key: '4', content: ['alpha', 'beta'] },
    { type: 'Text', key: '5', value: 'Hello RSC' },
    { type: 'Object', key: '6', content: { ready: true, shared: '$4' } },
  ];

  describe('summarizeFlightData', () => {
    it('returns empty summary for invalid or empty inputs', () => {
      const empty = { totalSize: 0, totalChunks: 0, countsByType: {}, clientModules: [] };
      expect(summarizeFlightData(null)).toEqual(empty);
      expect(summarizeFlightData(undefined)).toEqual(empty);
      expect(summarizeFlightData({})).toEqual(empty);
      expect(summarizeFlightData([])).toEqual(empty);
    });

    it('computes totalSize, totalChunks, countsByType, and deduplicated clientModules', () => {
      const chunksWithDup = [
        ...sampleChunks,
        {
          type: 'Instance',
          key: '7',
          content: ['./components/Header.js', ['chunk-1'], 'default'],
        },
        { type: 'Binary', key: '8', raw: 'B0102' },
        { type: 'Hints', key: '9', content: ['https://cdn.example.com/font.woff2', 'font'] },
        { type: 'Module', key: '10', raw: 'M{"broken":' },
      ];

      const summary = summarizeFlightData(chunksWithDup);
      expect(summary.totalSize).toBeGreaterThan(0);
      expect(summary.totalChunks).toBe(11);
      expect(summary.countsByType).toEqual({
        Symbol: 1,
        Instance: 2,
        Module: 2,
        Data: 1,
        List: 1,
        Text: 1,
        Object: 1,
        Binary: 1,
        Hints: 1,
      });
      expect(summary.clientModules).toEqual([
        './components/Header.js',
        './components/Button.js#PrimaryButton',
        'M{"broken":',
      ]);
    });

    it('extracts module export names when id is 0 or specifier is used and handles prototype keys safely', () => {
      const summary = summarizeFlightData([
        { type: 'Module', key: '0', content: { id: 0, name: 'ZeroModule' } },
        { type: 'Module', key: '1', content: { specifier: './Card.js', name: 'Card' } },
        { type: 'constructor', key: 'toString', value: 'safe' },
      ]);

      expect(summary.clientModules).toEqual(['0#ZeroModule', './Card.js#Card']);
      expect(summary.countsByType.constructor).toBe(1);
    });
  });

  describe('getLargestFlightChunks', () => {
    it('returns empty array for empty, non-array, or non-positive limit inputs', () => {
      expect(getLargestFlightChunks(null)).toEqual([]);
      expect(getLargestFlightChunks(undefined)).toEqual([]);
      expect(getLargestFlightChunks({})).toEqual([]);
      expect(getLargestFlightChunks([])).toEqual([]);
      expect(getLargestFlightChunks(sampleChunks, 0)).toEqual([]);
      expect(getLargestFlightChunks(sampleChunks, -2)).toEqual([]);
    });

    it('ranks chunks descending by byte size with labels, percentages, and respects limit', () => {
      const chunks = [
        { type: 'Symbol', key: '0', value: '$S' },
        { type: 'Data', key: 'heavy', content: { payload: 'x'.repeat(2000) } },
        { type: 'List', key: '2', content: ['a'.repeat(400)] },
        { type: 'Text', key: '3', value: 'b'.repeat(200) },
        { type: 'Object', key: '4', content: { c: 'c'.repeat(100) } },
        { type: 'Module', key: '5', content: { id: './small.js' } },
      ];

      const top5 = getLargestFlightChunks(chunks);
      expect(top5).toHaveLength(5);
      expect(top5[0]).toEqual(
        expect.objectContaining({
          key: 'heavy',
          type: 'Data',
          label: 'Chunk #heavy (Data)',
        })
      );
      expect(top5[0].bytes).toBeGreaterThan(top5[1].bytes);
      expect(top5[1].key).toBe('2');
      expect(top5[1].label).toBe('Chunk #2 (List)');
      expect(top5[0].percentage).toBeGreaterThan(50);
      expect(top5[0].percentage).toBeLessThanOrEqual(100);

      expect(getLargestFlightChunks(chunks, 2)).toHaveLength(2);
    });

    it('falls back to index key and Unknown type when fields are omitted', () => {
      const result = getLargestFlightChunks([{ content: { hello: 'world' } }], 5);
      expect(result).toEqual([
        expect.objectContaining({
          key: '0',
          type: 'Unknown',
          label: 'Chunk #0 (Unknown)',
          index: 0,
        }),
      ]);
    });
  });

  describe('resolveFlightData', () => {
    it('returns empty object for empty or non-array inputs', () => {
      expect(resolveFlightData(null)).toEqual({});
      expect(resolveFlightData({})).toEqual({});
      expect(resolveFlightData([])).toEqual({});
    });

    it('resolves $key, $Lkey, $@key references including shared DAG targets without mutating input', () => {
      const snapshot = JSON.stringify(sampleChunks);
      const resolved = resolveFlightData(sampleChunks);

      expect(JSON.stringify(sampleChunks)).toBe(snapshot);

      // Referenced chunks 4, 5, 6 are inlined into chunk 3 and omitted as duplicate root keys
      expect(resolved['4']).toBeUndefined();
      expect(resolved['5']).toBeUndefined();
      expect(resolved['6']).toBeUndefined();

      expect(resolved['0']).toBe('$Sreact.fragment');
      expect(resolved['1']).toEqual(['./components/Header.js', ['chunk-1'], 'default']);
      expect(resolved['3']).toEqual({
        title: 'Dashboard',
        items: ['alpha', 'beta'],
        note: 'Hello RSC',
        asyncRef: { ready: true, shared: ['alpha', 'beta'] },
        missing: '$999',
        symbol: '$Sreact.suspense',
      });
    });

    it('guards against direct and mutual circular references even when coexisting with root chunks', () => {
      const cyclicChunks = [
        { type: 'Symbol', key: '0', value: '$Sreact.fragment' },
        { type: 'Data', key: '1', content: { next: '$2' } },
        { type: 'Data', key: '2', content: { back: '$1', self: '$2' } },
      ];

      const resolved = resolveFlightData(cyclicChunks);
      expect(resolved['0']).toBe('$Sreact.fragment');
      expect(resolved['1']).toEqual({
        next: {
          back: '$1',
          self: '$2',
        },
      });
    });

    it('respects maxDepth safely and retains un-inlined tail chunks and duplicate keys', () => {
      const chain = [];
      for (let i = 0; i < 8; i++) {
        chain.push({
          type: 'Data',
          key: String(i),
          content: i < 7 ? { child: `$${i + 1}` } : { leaf: 'done' },
        });
      }
      chain.push({ type: 'Data', key: '1', content: { duplicate: true } });

      const resolved = resolveFlightData(chain, 3);
      expect(resolved['0'].child.child.child).toEqual({ child: '$4' });
      // Un-inlined tail starting at chunk 4 and duplicate key 1 must remain accessible
      expect(resolved['4']).toEqual({
        child: { child: { child: { leaf: 'done' } } },
      });
      expect(resolved['1']).toEqual({ duplicate: true });
    });

    it('caps total resolved nodes to prevent exponential DAG expansion', () => {
      const dag = [
        { type: 'Data', key: '0', content: ['$1', '$1', '$1'] },
        { type: 'Data', key: '1', content: ['$2', '$2', '$2'] },
        { type: 'Data', key: '2', content: { leaf: 'heavy' } },
      ];

      const resolved = resolveFlightData(dag, 12, 4);
      expect(resolved['0']).toBeDefined();
      expect(JSON.stringify(resolved)).toContain('$');
    });
  });
});
