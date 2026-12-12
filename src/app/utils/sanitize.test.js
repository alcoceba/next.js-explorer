import { sanitize } from './sanitize';

describe('sanitize', () => {
  it('removes HTML and script tags from strings', () => {
    expect(sanitize('<script>alert(1)</script>abc')).toBe('alert(1)abc');
    expect(sanitize('<b>hello</b>')).toBe('hello');
  });

  it('returns non-string inputs unchanged', () => {
    expect(sanitize(null)).toBeNull();
    expect(sanitize(123)).toBe(123);
    expect(sanitize(undefined)).toBeUndefined();
  });
});
