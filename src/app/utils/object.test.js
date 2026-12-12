import { getObjSize, getObjKeysCount, isObjectAndNotEmpty, exportJson } from './object';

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
});
