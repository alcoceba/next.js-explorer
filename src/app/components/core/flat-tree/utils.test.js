import {
  DEFAULT_AUTO_EXPAND_MAX_NODES,
  compileSearchRegex,
  flattenJson,
  formatJsonPath,
  getAllPaths,
  getFirstLevelPaths,
  getInitialExpandedPaths,
  getKeyHighlightTerm,
  parsePathSearchTokens,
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
    it('should use 50000 as the default safety threshold and fully expand large realistic payloads', () => {
      expect(DEFAULT_AUTO_EXPAND_MAX_NODES).toBe(50000);

      const realisticLargeData = {
        sectionA: { nested: { leaf: 'visible-by-default' } },
        catalog: Array.from({ length: 1500 }, (_, i) => ({ sku: `item_${i}`, price: i })),
      };
      const result = getInitialExpandedPaths(realisticLargeData);
      expect(result.has('sectionA')).toBe(true);
      expect(result.has('sectionA.nested')).toBe(true);
      expect(result.has('catalog')).toBe(true);
      expect(result.has('catalog.0')).toBe(true);
      expect(result.has('catalog.1499')).toBe(true);
    });

    it('should expand all paths when node count is within custom threshold', () => {
      const result = getInitialExpandedPaths(mockData, 50);
      expect(result.has('user')).toBe(true);
      expect(result.has('user.profile')).toBe(true);
    });

    it('should fall back to first-level paths when node count exceeds maxNodes safety limit', () => {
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

    it('should match getAllPaths exactly across mixed objects, arrays, and empty containers', () => {
      const mixed = {
        emptyObj: {},
        emptyArr: [],
        nested: { list: [{ a: 1 }, []], leaf: 'ok' },
      };
      expect(getInitialExpandedPaths(mixed)).toEqual(getAllPaths(mixed));

      const topArray = [{ item: { x: 1 } }, []];
      expect(getInitialExpandedPaths(topArray)).toEqual(getAllPaths(topArray));
    });

    it('should respect the exact inclusive maxNodes boundary and maxNodes === 0', () => {
      // mockData has 6 total nodes: name, age, user, email, profile, bio
      expect(getInitialExpandedPaths(mockData, 6)).toEqual(getAllPaths(mockData));
      expect(getInitialExpandedPaths(mockData, 5)).toEqual(getFirstLevelPaths(mockData));
      expect(getInitialExpandedPaths(mockData, 0)).toEqual(getFirstLevelPaths(mockData));
      expect(getInitialExpandedPaths({}, 0).size).toBe(0);
      expect(getInitialExpandedPaths([], 0).size).toBe(0);
    });

    it('should fall back safely on extreme payloads (> 50000 nodes), wide roots, and deep nesting', () => {
      const extremePayload = {
        sectionA: { nested: { leaf: 'hidden' } },
        items: new Array(50001).fill(0),
      };
      const extremeResult = getInitialExpandedPaths(extremePayload);
      expect(extremeResult).toEqual(getFirstLevelPaths(extremePayload));

      const wideRoot = Array.from({ length: 12 }, (_, i) => ({ id: i }));
      expect(getInitialExpandedPaths(wideRoot, 10).size).toBe(0);

      let deep = { leaf: 'bottom' };
      for (let i = 0; i < 400; i++) {
        deep = { child: deep };
      }
      const deepResult = getInitialExpandedPaths(deep);
      expect(deepResult).toEqual(getFirstLevelPaths(deep));
    });

    it('should return empty set for null, primitives, and empty containers', () => {
      expect(getInitialExpandedPaths(null).size).toBe(0);
      expect(getInitialExpandedPaths(undefined).size).toBe(0);
      expect(getInitialExpandedPaths('str').size).toBe(0);
      expect(getInitialExpandedPaths(123).size).toBe(0);
      expect(getInitialExpandedPaths(true).size).toBe(0);
      expect(getInitialExpandedPaths({}).size).toBe(0);
      expect(getInitialExpandedPaths([]).size).toBe(0);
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
        error: null,
      });
      expect(searchJson(null, 'test')).toEqual({
        matchingPaths: new Set(),
        ancestorPaths: new Set(),
        totalResults: 0,
        error: null,
      });
    });

    it('should support case-insensitive regex matching when useRegex is true', () => {
      const data = {
        user_1: 'alpha123',
        user_20: 'beta',
        admin: {
          token: 'ABC-999',
          count: 42,
        },
        price$usd: '10.50',
      };

      const keyRegex = searchJson(data, '^user_\\d+$', 'keys', { useRegex: true });
      expect(keyRegex.error).toBeNull();
      expect(keyRegex.matchingPaths).toEqual(new Set(['user_1', 'user_20']));
      expect(keyRegex.totalResults).toBe(2);

      // Preserves uppercase shorthand classes like \D (non-digit)
      const nonDigitValues = searchJson(data, '^\\D+$', 'values', { useRegex: true });
      expect(nonDigitValues.error).toBeNull();
      expect(nonDigitValues.matchingPaths).toEqual(new Set(['user_20']));

      // Alternation across nested values populates ancestorPaths
      const nestedRegex = searchJson(data, 'abc-\\d+|10\\.50', 'values', { useRegex: true });
      expect(nestedRegex.error).toBeNull();
      expect(nestedRegex.matchingPaths).toEqual(new Set(['admin.token', 'price$usd']));
      expect(nestedRegex.ancestorPaths).toEqual(new Set(['admin']));
    });

    it('should return empty results and error message without throwing on invalid regex', () => {
      const result = searchJson(mockData, '[unclosed', 'both', { useRegex: true });
      expect(result.matchingPaths).toEqual(new Set());
      expect(result.ancestorPaths).toEqual(new Set());
      expect(result.totalResults).toBe(0);
      expect(typeof result.error).toBe('string');
      expect(result.error.length).toBeGreaterThan(0);
    });

    it('should treat regex metacharacters literally when useRegex is false', () => {
      const data = { price$usd: '10.50', other: '10X50' };
      const literalKey = searchJson(data, 'price$usd', 'keys', { useRegex: false });
      expect(literalKey.error).toBeNull();
      expect(literalKey.matchingPaths).toEqual(new Set(['price$usd']));

      const literalVal = searchJson(data, '10.50', 'values', { useRegex: false });
      expect(literalVal.error).toBeNull();
      expect(literalVal.matchingPaths).toEqual(new Set(['price$usd']));
    });

    it('should match multi-token whitespace path queries against key and ordered ancestors without matching descendants or unrelated branches', () => {
      const data = {
        model: {
          items: [
            { price: { pvr: 100, currency: 'EUR' } },
            { price: { pvr: 200, currency: 'USD' } },
            { price: { pvr: 300, currency: 'GBP', tax: 30 } },
          ],
        },
        other: {
          price: { pvr: 999 },
        },
      };

      const modelPrice = searchJson(data, 'model price', 'both');
      expect(modelPrice.error).toBeNull();
      expect(modelPrice.matchingPaths).toEqual(
        new Set(['model.items.0.price', 'model.items.1.price', 'model.items.2.price'])
      );
      expect(modelPrice.matchingPaths.has('other.price')).toBe(false);
      expect(modelPrice.matchingPaths.has('model.items.2.price.pvr')).toBe(false);
      expect(modelPrice.ancestorPaths).toEqual(
        new Set(['model', 'model.items', 'model.items.0', 'model.items.1', 'model.items.2'])
      );

      const modelPricePvr = searchJson(data, 'model price pvr', 'keys');
      expect(modelPricePvr.matchingPaths).toEqual(
        new Set(['model.items.0.price.pvr', 'model.items.1.price.pvr', 'model.items.2.price.pvr'])
      );

      const model2Pvr = searchJson(data, 'model 2 pvr', 'both');
      expect(model2Pvr.matchingPaths).toEqual(new Set(['model.items.2.price.pvr']));
      expect(model2Pvr.ancestorPaths).toEqual(
        new Set(['model', 'model.items', 'model.items.2', 'model.items.2.price'])
      );
    });

    it('should match dot and bracket path queries and match array indices accurately', () => {
      const items = Array.from({ length: 13 }, (_, idx) => ({
        price: { pvr: (idx + 1) * 10 },
      }));
      const data = {
        model: {
          price: { pvr: 5 },
          items,
        },
        pageProps: {
          'my-section': {
            title: 'Hero',
          },
        },
        'a.b': {
          leaf: 'exact-dot-key',
        },
      };

      const fullBracketPath = searchJson(data, 'model.items[2].price.pvr', 'both');
      expect(fullBracketPath.matchingPaths).toEqual(new Set(['model.items.2.price.pvr']));
      expect(fullBracketPath.matchingPaths.has('model.items.12.price.pvr')).toBe(false);

      const modelDotPrice = searchJson(data, 'model.price', 'keys');
      expect(modelDotPrice.matchingPaths.has('model.price')).toBe(true);
      expect(modelDotPrice.matchingPaths.has('model.items.2.price')).toBe(true);
      expect(modelDotPrice.matchingPaths.size).toBe(14);

      const quotedBracketPath = searchJson(data, 'pageProps["my-section"].title', 'keys');
      expect(quotedBracketPath.matchingPaths).toEqual(new Set(['pageProps.my-section.title']));

      const literalDotKey = searchJson(data, 'a.b', 'keys');
      expect(literalDotKey.matchingPaths).toEqual(new Set(['a.b']));
    });

    it('should support ancestor substring matching and require ordered distinct ancestors', () => {
      const data = {
        modelData: {
          unitPrice: 42,
        },
        price: {
          model: 'reversed',
        },
      };

      const matched = searchJson(data, 'model price', 'keys');
      expect(matched.matchingPaths).toEqual(new Set(['modelData.unitPrice']));
    });

    it('should preserve exact phrase matching in values and literal keys containing spaces', () => {
      const data = {
        'first name': 'Ada',
        greeting: 'say hello world!',
        hello: {
          world: 'nested',
        },
      };

      const spacedKey = searchJson(data, 'first name', 'keys');
      expect(spacedKey.matchingPaths).toEqual(new Set(['first name']));

      const phraseValue = searchJson(data, 'hello world', 'values');
      expect(phraseValue.matchingPaths).toEqual(new Set(['greeting']));

      const phraseBoth = searchJson(data, 'hello world', 'both');
      expect(phraseBoth.matchingPaths).toEqual(new Set(['greeting', 'hello.world']));
    });

    it('should keep regex mode untouched for space or dot patterns', () => {
      const data = {
        model: {
          price: 100,
        },
        'model price': 'exact',
      };

      const regexSpace = searchJson(data, 'model price', 'keys', { useRegex: true });
      expect(regexSpace.error).toBeNull();
      expect(regexSpace.matchingPaths).toEqual(new Set(['model price']));
      expect(regexSpace.matchingPaths.has('model.price')).toBe(false);
    });
  });

  describe('parsePathSearchTokens and getKeyHighlightTerm', () => {
    it('should parse multi-token path queries and return null for single-token queries', () => {
      expect(parsePathSearchTokens('model price')).toEqual(['model', 'price']);
      expect(parsePathSearchTokens('model.items[2].price.pvr')).toEqual([
        'model',
        'items',
        '2',
        'price',
        'pvr',
      ]);
      expect(parsePathSearchTokens('["a.b"].items[0]["my-prop"]')).toEqual([
        'a.b',
        'items',
        '0',
        'my-prop',
      ]);
      expect(parsePathSearchTokens('single')).toBeNull();
      expect(parsePathSearchTokens('   ')).toBeNull();
      expect(parsePathSearchTokens('')).toBeNull();
    });

    it('should return the matched leaf token only for rows matching the path query', () => {
      const matchingRow = {
        path: 'model.items.2.price',
        key: 'price',
        pathSegments: [
          { key: 'model', isIndex: false },
          { key: 'items', isIndex: false },
          { key: 2, isIndex: true },
          { key: 'price', isIndex: false },
        ],
      };
      const unrelatedRow = {
        path: 'other.price',
        key: 'price',
        pathSegments: [
          { key: 'other', isIndex: false },
          { key: 'price', isIndex: false },
        ],
      };

      expect(getKeyHighlightTerm('model price', matchingRow, false)).toBe('price');
      expect(getKeyHighlightTerm('model.items[2].price', matchingRow, false)).toBe('price');
      expect(getKeyHighlightTerm('model price', unrelatedRow, false)).toBe('');
      expect(getKeyHighlightTerm('model price', matchingRow, true)).toBe('model price');
    });
  });

  describe('compileSearchRegex', () => {
    it('should compile case-insensitive non-global and global regexes safely', () => {
      const single = compileSearchRegex('foo\\d+');
      expect(single.error).toBeNull();
      expect(single.regex).toBeInstanceOf(RegExp);
      expect(single.regex.flags).toBe('i');
      expect(single.regex.test('FOO42')).toBe(true);

      const global = compileSearchRegex('foo\\d+', { global: true });
      expect(global.error).toBeNull();
      expect(global.regex).toBeInstanceOf(RegExp);
      expect(global.regex.flags).toBe('gi');
    });

    it('should return null regex and error string on invalid syntax without throwing', () => {
      const invalid = compileSearchRegex('(unclosed');
      expect(invalid.regex).toBeNull();
      expect(typeof invalid.error).toBe('string');
      expect(invalid.error.length).toBeGreaterThan(0);
    });

    it('should return null regex and null error for empty or non-string pattern', () => {
      expect(compileSearchRegex('')).toEqual({ regex: null, error: null });
      expect(compileSearchRegex(null)).toEqual({ regex: null, error: null });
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
