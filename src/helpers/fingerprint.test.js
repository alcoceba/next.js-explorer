import { ROUTER } from './constants';
import { computeDataFingerprint } from './fingerprint';

describe('computeDataFingerprint', () => {
  const baseData = {
    next: {
      router: ROUTER.Pages,
      v: '15.2.0',
      data: {
        page: '/products',
        props: { pageProps: { count: 3, title: 'Catalog' } },
      },
    },
    page: {
      url: 'https://example.com/products',
      title: 'Catalog',
    },
  };

  it('returns null for null, undefined, non-object, or missing next.data', () => {
    expect(computeDataFingerprint(null)).toBeNull();
    expect(computeDataFingerprint(undefined)).toBeNull();
    expect(computeDataFingerprint('invalid')).toBeNull();
    expect(computeDataFingerprint({})).toBeNull();
    expect(computeDataFingerprint({ next: { router: ROUTER.Pages, data: null } })).toBeNull();
    expect(computeDataFingerprint({ next: { router: ROUTER.Pages } })).toBeNull();
  });

  it('returns a deterministic fingerprint for identical structured payloads', () => {
    const clone = JSON.parse(JSON.stringify(baseData));
    const fpA = computeDataFingerprint(baseData);
    const fpB = computeDataFingerprint(clone);

    expect(typeof fpA).toBe('string');
    expect(fpA).toMatch(/^[0-9a-f]{8}:\d+$/);
    expect(fpA).toBe(fpB);
  });

  it('changes when router, page URL, Next.js version, or next.data changes', () => {
    const original = computeDataFingerprint(baseData);

    const diffRouter = computeDataFingerprint({
      ...baseData,
      next: { ...baseData.next, router: ROUTER.App },
    });
    const diffUrl = computeDataFingerprint({
      ...baseData,
      page: { ...baseData.page, url: 'https://example.com/cart' },
    });
    const diffVersion = computeDataFingerprint({
      ...baseData,
      next: { ...baseData.next, v: '15.3.0' },
    });
    const diffPayload = computeDataFingerprint({
      ...baseData,
      next: {
        ...baseData.next,
        data: {
          ...baseData.next.data,
          props: { pageProps: { count: 4, title: 'Catalog' } },
        },
      },
    });

    expect(diffRouter).not.toBe(original);
    expect(diffUrl).not.toBe(original);
    expect(diffVersion).not.toBe(original);
    expect(diffPayload).not.toBe(original);
  });

  it('handles circular references, BigInt values, and throwing getters without throwing', () => {
    const circular = { name: 'node' };
    circular.self = circular;
    const fpCircular = computeDataFingerprint({
      next: { router: ROUTER.App, v: '15.0.0', data: circular },
      page: { url: 'https://example.com' },
    });
    expect(typeof fpCircular).toBe('string');
    expect(fpCircular).toMatch(/^[0-9a-f]{8}:\d+$/);

    const fpBigInt = computeDataFingerprint({
      next: { router: ROUTER.Pages, v: '15.0.0', data: { id: BigInt(42) } },
    });
    expect(typeof fpBigInt).toBe('string');
    expect(fpBigInt).toMatch(/^[0-9a-f]{8}:\d+$/);

    const throwingObj = {};
    Object.defineProperty(throwingObj, 'boom', {
      enumerable: true,
      get() {
        throw new Error('getter exploded');
      },
    });
    const fpThrowing = computeDataFingerprint({
      next: { router: ROUTER.Pages, v: '15.0.0', data: throwingObj },
    });
    expect(typeof fpThrowing).toBe('string');
    expect(fpThrowing).toMatch(/^[0-9a-f]{8}:0$/);
  });
});
