import { copyToClipboard, serializeValueForCopy } from './copy';

globalThis.navigator = {};
globalThis.navigator.clipboard = {
  writeText: jest.fn(() => Promise.resolve()),
};

describe('copy util', () => {
  it('copyToClipboard is a function', () => {
    expect(typeof copyToClipboard).toBe('function');
  });

  it('copyToClipboard resolves true on success', async () => {
    const result = await copyToClipboard('test');
    expect(result).toBe(true);
  });

  it('copyToClipboard resolves false on error', async () => {
    globalThis.navigator.clipboard.writeText = jest.fn(() => Promise.reject(new Error('fail')));
    const result = await copyToClipboard('test');
    expect(result).toBe(false);
  });

  it('serializeValueForCopy formats strings verbatim, primitives as strings, and containers as formatted JSON', () => {
    expect(serializeValueForCopy('hello world')).toBe('hello world');
    expect(serializeValueForCopy(42)).toBe('42');
    expect(serializeValueForCopy(true)).toBe('true');
    expect(serializeValueForCopy(false)).toBe('false');
    expect(serializeValueForCopy(null)).toBe('null');
    expect(serializeValueForCopy({ a: 1, b: [2] })).toBe(JSON.stringify({ a: 1, b: [2] }, null, 2));
    expect(serializeValueForCopy(['x', 'y'])).toBe(JSON.stringify(['x', 'y'], null, 2));
    expect(serializeValueForCopy(BigInt('9007199254740993'))).toBe('9007199254740993');
    expect(serializeValueForCopy({ id: BigInt(123) })).toBe('{\n  "id": "123"\n}');

    const circular = {};
    circular.self = circular;
    expect(serializeValueForCopy(circular)).toBe('[object Object]');
    expect(serializeValueForCopy({ toJSON: () => undefined })).toBe('[object Object]');
  });
});
