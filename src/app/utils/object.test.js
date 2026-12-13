import {
  getObjSize,
  getValueByteSize,
  formatSize,
  getLargestProps,
  getObjKeysCount,
  isObjectAndNotEmpty,
  exportJson,
} from './object';

describe('object utils', () => {
  beforeAll(() => {
    globalThis.URL.createObjectURL = jest.fn(() => 'blob:url');
    globalThis.URL.revokeObjectURL = jest.fn();
  });

  it('getObjSize returns exact UTF-8 JSON byte length for nested, UTF-8, and edge-case objects', () => {
    const encoder = new TextEncoder();
    const cases = [
      { a: 1 },
      {},
      [],
      {
        title: 'Next.js — català 🚀 "quoted"\nline2',
        nested: { emptyObj: {}, emptyArr: [], flag: false, nil: null, num: 123.45 },
        list: ['a', 1, true, null, undefined, { deep: 'ok' }],
        omitted: undefined,
      },
      { createdAt: new Date('2026-01-01T00:00:00.000Z') },
      { hidden: { toJSON: () => undefined }, kept: 1 },
      [{ toJSON: () => undefined }, new String('hi'), new Number(7), new Boolean(true)],
    ];

    cases.forEach((sample) => {
      const expected = encoder.encode(JSON.stringify(sample)).length;
      expect(getObjSize(sample)).toBe(expected);
      expect(getObjSize(sample)).toBe(expected);
    });

    const nested = { payload: 'hello català' };
    const parent = { child: nested };
    expect(getObjSize(parent)).toBe(encoder.encode(JSON.stringify(parent)).length);
    expect(getObjSize(nested)).toBe(encoder.encode(JSON.stringify(nested)).length);
    expect(getObjSize(undefined)).toBeUndefined();
    expect(getObjSize(null)).toBeNull();
  });

  it('getObjSize computes nested object sizes without re-instantiating TextEncoder per call', () => {
    const OriginalTextEncoder = globalThis.TextEncoder;
    const encoderSpy = jest.fn((...args) => new OriginalTextEncoder(...args));
    globalThis.TextEncoder = encoderSpy;

    try {
      const child = { greeting: 'hello' };
      const parent = { a: child, b: [1, 2, 3] };
      expect(getObjSize(parent)).toBe(
        new OriginalTextEncoder().encode(JSON.stringify(parent)).length
      );
      expect(getObjSize(child)).toBe(
        new OriginalTextEncoder().encode(JSON.stringify(child)).length
      );
      expect(encoderSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.TextEncoder = OriginalTextEncoder;
    }
  });

  it('getObjKeysCount returns accurate count including empty objects', () => {
    expect(getObjKeysCount({ a: 1, b: { c: 2 } })).toBe(3);
    expect(getObjKeysCount({})).toBe(0);
    expect(getObjKeysCount(null)).toBeNull();
  });

  it('isObjectAndNotEmpty handles objects, empty objects, null, and primitives', () => {
    expect(isObjectAndNotEmpty({ a: 1 })).toBe(true);
    expect(isObjectAndNotEmpty({})).toBe(false);
    expect(isObjectAndNotEmpty(null)).toBe(false);
    expect(isObjectAndNotEmpty('string')).toBe(false);
    expect(isObjectAndNotEmpty(42)).toBe(false);
  });

  it('exportJson triggers download, removes temporary anchor, and revokes blob URL', () => {
    jest.useFakeTimers();
    globalThis.URL.revokeObjectURL.mockClear();

    let clickedAnchor = null;
    const clickSpy = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function () {
        clickedAnchor = {
          href: this.getAttribute('href'),
          download: this.getAttribute('download'),
          inDocument: document.body.contains(this),
        };
      });

    try {
      exportJson({ a: 1 }, 2);

      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(clickedAnchor).toEqual({
        href: 'blob:url',
        download: expect.stringMatching(/^nextPageData_\d+\.json$/),
        inDocument: true,
      });
      expect(document.querySelector('a[download^="nextPageData_"]')).not.toBeInTheDocument();

      jest.runAllTimers();
      expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:url');
    } finally {
      clickSpy.mockRestore();
      jest.useRealTimers();
    }
  });

  it('getValueByteSize returns accurate UTF-8 JSON byte sizes for all values including falsy primitives', () => {
    expect(getValueByteSize(0)).toBe(1);
    expect(getValueByteSize(false)).toBe(5);
    expect(getValueByteSize(null)).toBe(4);
    expect(getValueByteSize('')).toBe(2);
    expect(getValueByteSize('hello')).toBe(7);
    expect(getValueByteSize(undefined)).toBe(0);
    expect(formatSize(500)).toBe('500 bytes');
    expect(formatSize(2500)).toBe('2.5 Kb');
  });

  it('getLargestProps ranks top properties by byte size and percentage, respecting limit', () => {
    const data = {
      pageProps: {
        tiny: 1,
        huge: 'x'.repeat(1000),
        medium: 'm'.repeat(300),
        small: 's'.repeat(50),
        extraA: 'a'.repeat(20),
        extraB: 'b'.repeat(10),
      },
    };

    const top5 = getLargestProps(data, 5);
    expect(top5).toHaveLength(5);
    expect(top5[0].key).toBe('huge');
    expect(top5[0].path).toBe('pageProps.huge');
    expect(top5[0].bytes).toBe(1002);
    expect(top5[0].percentage).toBeGreaterThan(60);
    expect(top5[1].key).toBe('medium');
    expect(top5[2].key).toBe('small');

    const rootHotspots = getLargestProps({ a: 'short', 'my-prop': 'b'.repeat(100) }, 2);
    expect(rootHotspots[0]).toMatchObject({ key: 'my-prop', path: '["my-prop"]' });

    const bracketPageProps = getLargestProps(
      { pageProps: { 'a.b': 'x'.repeat(80), normal: 'y' } },
      2
    );
    expect(bracketPageProps[0]).toMatchObject({ key: 'a.b', path: 'pageProps["a.b"]' });

    // Empty pageProps falls back to root properties
    const emptyPageProps = getLargestProps({ pageProps: {}, fallbackProp: 'value' }, 2);
    expect(emptyPageProps[0]).toMatchObject({ key: 'fallbackProp', path: 'fallbackProp' });

    expect(getLargestProps(null)).toEqual([]);
    expect(getLargestProps([])).toEqual([]);
    expect(getLargestProps(data, 0)).toEqual([]);
  });
});
