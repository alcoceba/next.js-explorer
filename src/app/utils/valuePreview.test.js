import { detectValuePreview } from './valuePreview';

describe('valuePreview utilities', () => {
  it('detects Base64 raster images safely', () => {
    const dataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const result = detectValuePreview(dataUrl);
    expect(result).toEqual(
      expect.objectContaining({
        kind: 'image',
        label: 'Image',
        mime: 'image/png',
        dataUrl,
      })
    );
  });

  it('detects inline SVG as source preview without executing markup', () => {
    const svg = '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" /></svg>';
    const result = detectValuePreview(svg);
    expect(result).toEqual(
      expect.objectContaining({
        kind: 'svg',
        label: 'SVG',
        excerpt: svg,
        truncated: false,
      })
    );
  });

  it('decodes unverified JWT headers and payloads', () => {
    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).replace(/=+$/, '');
    const payload = btoa(JSON.stringify({ sub: 'user_42', exp: 1800000000 })).replace(/=+$/, '');
    const token = `${header}.${payload}.signature_part`;

    const result = detectValuePreview(token);
    expect(result).toEqual(
      expect.objectContaining({
        kind: 'jwt',
        label: 'JWT',
        header: { alg: 'HS256', typ: 'JWT' },
        payload: { sub: 'user_42', exp: 1800000000 },
        expiresAt: new Date(1800000000 * 1000).toISOString(),
      })
    );
  });

  it('detects ISO dates and numeric Unix epochs (seconds and milliseconds)', () => {
    expect(detectValuePreview('2026-06-15T10:30:00.000Z')).toEqual(
      expect.objectContaining({
        kind: 'timestamp',
        label: 'ISO Date',
        iso: '2026-06-15T10:30:00.000Z',
      })
    );

    expect(detectValuePreview(1781519400)).toEqual(
      expect.objectContaining({
        kind: 'timestamp',
        label: 'Epoch (s)',
      })
    );

    expect(detectValuePreview(1781519400000)).toEqual(
      expect.objectContaining({
        kind: 'timestamp',
        label: 'Epoch (ms)',
      })
    );
  });

  it('detects long HTML and plain text strings while returning null for short values', () => {
    expect(detectValuePreview('hello')).toBeNull();
    expect(detectValuePreview(42)).toBeNull();
    expect(detectValuePreview(null)).toBeNull();

    const html = `<article><p>${'Hello world '.repeat(30)}</p></article>`;
    expect(detectValuePreview(html)).toEqual(
      expect.objectContaining({
        kind: 'text',
        label: 'HTML',
        charCount: html.length,
      })
    );

    const plain = 'a'.repeat(300);
    expect(detectValuePreview(plain)).toEqual(
      expect.objectContaining({
        kind: 'text',
        label: 'Text',
        charCount: 300,
      })
    );
  });
});
