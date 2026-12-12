import { getObjSize, getObjKeysCount, isObjectAndNotEmpty, exportJson } from './object';

describe('object utils', () => {
  beforeAll(() => {
    globalThis.URL.createObjectURL = jest.fn(() => 'blob:url');
  });

  it('getObjSize returns byte length for object and falsy for undefined', () => {
    expect(getObjSize({ a: 1 })).toBe(7);
    expect(getObjSize(undefined)).toBeUndefined();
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

  it('exportJson creates a downloadable json anchor and triggers click', () => {
    const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    exportJson({ a: 1 }, 2);

    const anchor = document.querySelector('a[download^="nextPageData_"]');
    expect(anchor).toBeInTheDocument();
    expect(anchor.getAttribute('href')).toBe('blob:url');
    expect(anchor.getAttribute('download')).toMatch(/^nextPageData_\d+\.json$/);
    expect(clickSpy).toHaveBeenCalledTimes(1);

    anchor.remove();
    clickSpy.mockRestore();
  });
});
