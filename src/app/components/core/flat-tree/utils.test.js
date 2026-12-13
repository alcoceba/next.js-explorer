import {
  flattenJson,
  formatJsonPath,
  getAllPaths,
  getFirstLevelPaths,
  getInitialExpandedPaths,
  parseSafeHttpUrl,
  searchJson,
} from './utils';

describe('FlatTree Utils', () => {
  const mockData = {
    name: 'John',
    age: 30,
    user: {
      email: 'john@example.com',
      profile: {
        bio: 'Developer',
      },
    },
  };

  describe('flattenJson', () => {
    it('should flatten simple object', () => {
      const result = flattenJson({ name: 'John' });
      expect(result.length).toBeGreaterThan(0);
      expect(result[0].key).toBe('name');
      expect(result[0].value).toBe('John');
    });

    it('should include line depth information', () => {
      const result = flattenJson({ nested: { value: 'test' } }, new Set(['nested']));
      expect(result.some((row) => row.depth === 0)).toBe(true);
      expect(result.some((row) => row.depth === 1)).toBe(true);
    });

    it('should mark expandable objects', () => {
      const result = flattenJson({ obj: { nested: 'value' } });
      const objRow = result.find((row) => row.key === 'obj');
      expect(objRow.expandable).toBe(true);
    });

    it('should mark non-expandable values', () => {
      const result = flattenJson({ name: 'John' });
      const nameRow = result.find((row) => row.key === 'name');
      expect(nameRow.expandable).toBe(false);
    });

    it('should include child count', () => {
      const result = flattenJson({ obj: { a: 1, b: 2, c: 3 } });
      const objRow = result.find((row) => row.key === 'obj');
      expect(objRow.childCount).toBe(3);
    });

    it('should expand paths when in expandedPaths set', () => {
      const expandedPaths = new Set(['user']);
      const result = flattenJson(mockData, expandedPaths);
      expect(result.some((row) => row.key === 'email')).toBe(true);
    });

    it('should not expand paths when not in expandedPaths set', () => {
      const result = flattenJson(mockData, new Set());
      expect(result.some((row) => row.key === 'email')).toBe(false);
    });

    it('should add closing bracket for expanded objects', () => {
      const result = flattenJson(mockData, new Set(['user']));
      expect(result.some((row) => row.isClosing && row.closingBracket === '}')).toBe(true);
    });

    it('should handle arrays', () => {
      const result = flattenJson(['item1', 'item2']);
      expect(result.some((row) => row.key === '0')).toBe(true);
      expect(result.some((row) => row.key === '1')).toBe(true);
    });

    it('should detect value types correctly', () => {
      const result = flattenJson({
        str: 'hello',
        num: 42,
        bool: true,
        null: null,
        arr: [],
        obj: {},
      });

      expect(result.find((r) => r.key === 'str').type).toBe('str');
      expect(result.find((r) => r.key === 'num').type).toBe('num');
      expect(result.find((r) => r.key === 'bool').type).toBe('bool');
      expect(result.find((r) => r.key === 'null').type).toBe('null');
      expect(result.find((r) => r.key === 'arr').type).toBe('array');
      expect(result.find((r) => r.key === 'obj').type).toBe('object');
    });

    it('should handle empty objects', () => {
      const result = flattenJson({});
      expect(result.length).toBe(0);
    });

    it('should handle deeply nested structures', () => {
      const result = flattenJson(mockData, new Set(['user', 'user.profile']));
      expect(result.some((row) => row.key === 'bio')).toBe(true);
    });
  });

  describe('getAllPaths', () => {
    it('should return all expandable paths', () => {
      const result = getAllPaths(mockData);
      expect(result.has('user')).toBe(true);
      expect(result.has('user.profile')).toBe(true);
    });

    it('should not include non-expandable paths', () => {
      const result = getAllPaths(mockData);
      expect(result.has('name')).toBe(false);
      expect(result.has('age')).toBe(false);
    });

    it('should return empty set for empty object', () => {
      const result = getAllPaths({});
      expect(result.size).toBe(0);
    });

    it('should return empty set for null', () => {
      const result = getAllPaths(null);
      expect(result.size).toBe(0);
    });

    it('should handle arrays', () => {
      const data = [{ nested: { value: 'test' } }];
      const result = getAllPaths(data);
      expect(result.has('0')).toBe(true);
      expect(result.has('0.nested')).toBe(true);
    });

    it('should handle mixed nested structures', () => {
      const data = {
        users: [
          { name: 'John', profile: { bio: 'Dev' } },
          { name: 'Jane', profile: { bio: 'Designer' } },
        ],
      };
      const result = getAllPaths(data);
      expect(result.has('users')).toBe(true);
      expect(result.has('users.0')).toBe(true);
      expect(result.has('users.0.profile')).toBe(true);
    });
  });

  describe('getFirstLevelPaths', () => {
    it('should return only first level expandable paths', () => {
      const result = getFirstLevelPaths(mockData);
      expect(result.has('user')).toBe(true);
      expect(result.has('user.profile')).not.toBe(true);
    });

    it('should not include non-expandable first level paths', () => {
      const result = getFirstLevelPaths(mockData);
      expect(result.has('name')).toBe(false);
      expect(result.has('age')).toBe(false);
    });

    it('should return empty set for empty object', () => {
      const result = getFirstLevelPaths({});
      expect(result.size).toBe(0);
    });

    it('should return empty set for null', () => {
      const result = getFirstLevelPaths(null);
      expect(result.size).toBe(0);
    });

    it('should handle arrays', () => {
      const data = [{ nested: { value: 'test' } }];
      const result = getFirstLevelPaths(data);
      expect(result.has('0')).toBe(true);
      expect(result.has('0.nested')).not.toBe(true);
    });

    it('should handle single level objects', () => {
      const data = { name: 'John', age: 30 };
      const result = getFirstLevelPaths(data);
      expect(result.size).toBe(0);
    });

    it('should handle multiple first level expandable objects', () => {
      const data = {
        user: { name: 'John' },
        settings: { theme: 'dark' },
        data: { items: [] },
      };
      const result = getFirstLevelPaths(data);
      expect(result.size).toBe(3);
      expect(result.has('user')).toBe(true);
      expect(result.has('settings')).toBe(true);
      expect(result.has('data')).toBe(true);
    });
  });

  describe('getInitialExpandedPaths', () => {
    it('should expand all paths when node count is within threshold', () => {
      const result = getInitialExpandedPaths(mockData, 50);
      expect(result.has('user')).toBe(true);
      expect(result.has('user.profile')).toBe(true);
    });

    it('should expand only first-level paths when node count exceeds threshold', () => {
      const largeData = {
        sectionA: { nested: { leaf: 'hidden-initially' } },
        items: Array.from({ length: 600 }, (_, i) => ({ id: i })),
      };
      const result = getInitialExpandedPaths(largeData, 500);
      expect(result.has('sectionA')).toBe(true);
      expect(result.has('items')).toBe(true);
      expect(result.has('sectionA.nested')).toBe(false);
      expect(result.has('items.0')).toBe(false);
    });

    it('should return empty set for null or non-object data', () => {
      expect(getInitialExpandedPaths(null).size).toBe(0);
    });
  });

  describe('searchJson', () => {
    it('should return matchingPaths, ancestorPaths, and totalResults in a single pass', () => {
      const result = searchJson(mockData, 'developer', 'both');
      expect(result.totalResults).toBe(1);
      expect(result.matchingPaths).toEqual(new Set(['user.profile.bio']));
      expect(result.ancestorPaths).toEqual(new Set(['user', 'user.profile']));
    });

    it('should not match container objects or arrays when searching values for "object"', () => {
      const data = {
        user: { name: 'Ada', active: true, empty: null },
        items: ['alpha', 'beta'],
      };

      expect(searchJson(data, 'object', 'values').totalResults).toBe(0);
      expect(searchJson(data, 'object', 'both').totalResults).toBe(0);
      expect(searchJson(data, 'alpha,beta', 'values').totalResults).toBe(0);
      expect(
        searchJson({ fn: () => 'secret', undef: undefined }, 'secret', 'values').totalResults
      ).toBe(0);
      expect(searchJson({ undef: undefined }, 'undefined', 'values').totalResults).toBe(0);
    });

    it('should match primitive values including numbers, booleans, and null', () => {
      const data = { count: 42, enabled: true, empty: null };

      expect(searchJson(data, '42', 'values').matchingPaths).toEqual(new Set(['count']));
      expect(searchJson(data, 'true', 'values').matchingPaths).toEqual(new Set(['enabled']));
      expect(searchJson(data, 'null', 'values').matchingPaths).toEqual(new Set(['empty']));
    });

    it('should respect keys-only and values-only search types', () => {
      const data = { targetKey: 'alpha', otherKey: 'targetValue' };

      const keysOnly = searchJson(data, 'target', 'keys');
      expect(keysOnly.totalResults).toBe(1);
      expect(keysOnly.matchingPaths).toEqual(new Set(['targetKey']));

      const valuesOnly = searchJson(data, 'target', 'values');
      expect(valuesOnly.totalResults).toBe(1);
      expect(valuesOnly.matchingPaths).toEqual(new Set(['otherKey']));
    });

    it('should return empty sets and zero totalResults for empty search or null data', () => {
      expect(searchJson(mockData, '')).toEqual({
        matchingPaths: new Set(),
        ancestorPaths: new Set(),
        totalResults: 0,
      });
      expect(searchJson(null, 'test')).toEqual({
        matchingPaths: new Set(),
        ancestorPaths: new Set(),
        totalResults: 0,
      });
    });
  });

  describe('formatJsonPath and pathSegments', () => {
    it('formats root keys, nested identifiers, array indices, and special-character keys', () => {
      expect(formatJsonPath([{ key: 'pageProps', isIndex: false }])).toBe('pageProps');
      expect(
        formatJsonPath([
          { key: 'pageProps', isIndex: false },
          { key: 'user', isIndex: false },
          { key: 'name', isIndex: false },
        ])
      ).toBe('pageProps.user.name');
      expect(
        formatJsonPath([
          { key: 'pageProps', isIndex: false },
          { key: 'items', isIndex: false },
          { key: 0, isIndex: true },
          { key: 'sku', isIndex: false },
        ])
      ).toBe('pageProps.items[0].sku');
      expect(
        formatJsonPath([
          { key: 'pageProps', isIndex: false },
          { key: 'my-key', isIndex: false },
          { key: 'has space', isIndex: false },
          { key: 'a.b', isIndex: false },
          { key: '0numeric', isIndex: false },
        ])
      ).toBe('pageProps["my-key"]["has space"]["a.b"]["0numeric"]');
      expect(
        formatJsonPath([
          { key: 'root-hyphen', isIndex: false },
          { key: 'quote"key', isIndex: false },
        ])
      ).toBe('["root-hyphen"]["quote\\"key"]');
      expect(
        formatJsonPath([
          { key: 0, isIndex: true },
          { key: 'title', isIndex: false },
        ])
      ).toBe('[0].title');
      expect(formatJsonPath([])).toBe('');
    });

    it('attaches accurate pathSegments on flattenJson rows even when keys contain dots', () => {
      const data = {
        'a.b': {
          items: [{ 'my-prop': 'ok' }],
        },
      };
      const rows = flattenJson(data, getAllPaths(data));
      const leafRow = rows.find((r) => r.key === 'my-prop');
      expect(leafRow.pathSegments).toEqual([
        { key: 'a.b', isIndex: false },
        { key: 'items', isIndex: false },
        { key: 0, isIndex: true },
        { key: 'my-prop', isIndex: false },
      ]);
      expect(formatJsonPath(leafRow.pathSegments)).toBe('["a.b"].items[0]["my-prop"]');
    });
  });

  describe('flattenJson display sorting', () => {
    it('sorts object keys distinctly by size descending vs case-insensitive alpha without reordering arrays or mutating source', () => {
      const data = {
        zebra: { smallChild: 'a', bigChild: 'x'.repeat(200) },
        Beta: 'medium-text',
        alpha: 'a',
        items: ['tiny', 'much-larger-array-element', 'b'],
      };
      const originalKeys = Object.keys(data);
      const expanded = getAllPaths(data);
      const getSize = (val) => JSON.stringify(val).length;

      const sizeRows = flattenJson(data, expanded, { sortMode: 'size', getSize }).filter(
        (r) => !r.isClosing
      );
      const topSizeKeys = sizeRows.filter((r) => r.depth === 0).map((r) => r.key);
      expect(topSizeKeys).toEqual(['zebra', 'items', 'Beta', 'alpha']);

      // Nested object keys also sort by size descending
      const nestedSizeKeys = sizeRows.filter((r) => r.path.startsWith('zebra.')).map((r) => r.key);
      expect(nestedSizeKeys).toEqual(['bigChild', 'smallChild']);

      // Array element indices remain strictly 0, 1, 2
      const arrayKeys = sizeRows.filter((r) => r.path.startsWith('items.')).map((r) => r.key);
      expect(arrayKeys).toEqual(['0', '1', '2']);

      const alphaRows = flattenJson(data, expanded, { sortMode: 'alpha', getSize }).filter(
        (r) => !r.isClosing
      );
      const topAlphaKeys = alphaRows.filter((r) => r.depth === 0).map((r) => r.key);
      expect(topAlphaKeys).toEqual(['alpha', 'Beta', 'items', 'zebra']);

      expect(Object.keys(data)).toEqual(originalKeys);
    });
  });

  describe('parseSafeHttpUrl', () => {
    it('accepts valid standalone http and https URLs', () => {
      expect(parseSafeHttpUrl('https://nextjs.org/docs/app')).toBe('https://nextjs.org/docs/app');
      expect(parseSafeHttpUrl('http://localhost:3000/api?foo=bar#hash')).toBe(
        'http://localhost:3000/api?foo=bar#hash'
      );
      expect(parseSafeHttpUrl('https://cdn.example.com/font.woff2')).toBe(
        'https://cdn.example.com/font.woff2'
      );
    });

    it('rejects unsafe schemes, schemeless-authority strings, control chars, whitespace, and non-strings', () => {
      expect(parseSafeHttpUrl('javascript:alert(1)')).toBeNull();
      expect(parseSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
      expect(parseSafeHttpUrl('file:///etc/passwd')).toBeNull();
      expect(parseSafeHttpUrl('mailto:test@example.com')).toBeNull();
      expect(parseSafeHttpUrl('http:timeout')).toBeNull();
      expect(parseSafeHttpUrl('http:8080')).toBeNull();
      expect(parseSafeHttpUrl('https:error')).toBeNull();
      expect(parseSafeHttpUrl('http:///foo')).toBeNull();
      expect(parseSafeHttpUrl('https:\\\\example.com')).toBeNull();
      expect(parseSafeHttpUrl('\u0001https://example.com')).toBeNull();
      expect(parseSafeHttpUrl('https://example.com\u0000')).toBeNull();
      expect(parseSafeHttpUrl('https://example.com/path with spaces')).toBeNull();
      expect(parseSafeHttpUrl(' https://example.com')).toBeNull();
      expect(parseSafeHttpUrl('not a url')).toBeNull();
      expect(parseSafeHttpUrl('')).toBeNull();
      expect(parseSafeHttpUrl(null)).toBeNull();
      expect(parseSafeHttpUrl(123)).toBeNull();
    });
  });
});
