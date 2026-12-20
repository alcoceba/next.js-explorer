import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import worker, {
  APP_ID,
  ALLOWED_BROWSERS,
  ALLOWED_RATINGS,
  CORS_HEADERS,
  MAX_BODY_BYTES,
  aggregateStats,
  buildCounterKeys,
  constantTimeEqual,
  formatUtcMonth,
  validateVotePayload,
} from './index.js';

function createMockKv(initialEntries = {}, { pageSize = 1000 } = {}) {
  const store = new Map(Object.entries(initialEntries));

  return {
    store,
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async put(key, value) {
      store.set(key, String(value));
    },
    async list({ prefix = '', cursor } = {}) {
      const matching = [...store.keys()].filter((key) => key.startsWith(prefix)).sort();
      const start = cursor ? Number.parseInt(cursor, 10) : 0;
      const slice = matching.slice(start, start + pageSize);
      const nextIndex = start + slice.length;
      const listComplete = nextIndex >= matching.length;

      return {
        keys: slice.map((name) => ({ name })),
        list_complete: listComplete,
        cursor: listComplete ? undefined : String(nextIndex),
      };
    },
  };
}

function createVoteRequest(body, { method = 'POST', headers = {} } = {}) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  return new Request('https://feedback.example.workers.dev/vote', {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: method === 'GET' || method === 'OPTIONS' ? undefined : payload,
  });
}

describe('pure helpers', () => {
  it('validates all valid combinations of rating, browser, and semver version', () => {
    for (const rating of ALLOWED_RATINGS) {
      for (const browser of ALLOWED_BROWSERS) {
        const result = validateVotePayload({ rating, version: '2.1.0', browser });
        assert.deepEqual(result, {
          ok: true,
          value: { rating, version: '2.1.0', browser },
        });
      }
    }
  });

  it('rejects non-object payloads, missing fields, and unknown fields', () => {
    assert.equal(validateVotePayload(null).ok, false);
    assert.equal(validateVotePayload([]).ok, false);
    assert.equal(validateVotePayload('great').ok, false);
    assert.equal(validateVotePayload(42).ok, false);
    assert.equal(validateVotePayload({ rating: 'great', version: '2.1.0' }).ok, false);
    assert.equal(
      validateVotePayload({
        rating: 'great',
        version: '2.1.0',
        browser: 'chrome',
        comment: 'free text not allowed',
      }).ok,
      false
    );

    const withProto = JSON.parse(
      '{"__proto__":{},"rating":"great","version":"2.1.0","browser":"chrome"}'
    );
    assert.equal(validateVotePayload(withProto).ok, false);
  });

  it('rejects invalid rating, browser, and version formats', () => {
    const invalidRatings = ['awesome', 'poor', 'GREAT', '', 123, null];
    for (const rating of invalidRatings) {
      assert.equal(validateVotePayload({ rating, version: '2.1.0', browser: 'chrome' }).ok, false);
    }

    const invalidBrowsers = ['safari', 'edge', 'Chrome', '', null];
    for (const browser of invalidBrowsers) {
      assert.equal(validateVotePayload({ rating: 'good', version: '2.1.0', browser }).ok, false);
    }

    const invalidVersions = [
      'v2.1.0',
      '2.1',
      '2.1.0-beta.1',
      '2.1.0.0',
      '2.1.x',
      '999.1.0',
      '1.2.100',
      '',
      210,
    ];
    for (const version of invalidVersions) {
      assert.equal(validateVotePayload({ rating: 'good', version, browser: 'firefox' }).ok, false);
    }
  });

  it('compares strings in constant time', () => {
    assert.equal(constantTimeEqual('secret-token', 'secret-token'), true);
    assert.equal(constantTimeEqual('secret-token', 'secret-tokeN'), false);
    assert.equal(constantTimeEqual('secret-token', 'short'), false);
    assert.equal(constantTimeEqual('secret-token', 'secret-token-longer'), false);
    assert.equal(constantTimeEqual('token-🚀', 'token-🚀'), true);
    assert.equal(constantTimeEqual('token-🚀', 'token-🔥'), false);
    assert.equal(constantTimeEqual('', ''), true);
    assert.equal(constantTimeEqual(null, 'secret'), false);
  });

  it('formats UTC month and builds app-namespaced aggregate counter keys', () => {
    const date = new Date('2026-01-01T00:05:00Z');
    assert.equal(APP_ID, 'nextjs-explorer');
    assert.equal(formatUtcMonth(date), '2026-01');
    assert.deepEqual(
      buildCounterKeys({ rating: 'great', version: '2.1.0', browser: 'chrome' }, date),
      {
        versionKey: 'v1:nextjs-explorer:2.1.0:chrome:great',
        monthKey: 'v1:nextjs-explorer:month:2026-01:great',
      }
    );
  });

  it('aggregates KV entries cleanly for this app and ignores other apps, legacy, or malformed keys', () => {
    const stats = aggregateStats([
      ['v1:nextjs-explorer:2.1.0:chrome:great', '5'],
      ['v1:nextjs-explorer:2.1.0:firefox:good', '2'],
      ['v1:nextjs-explorer:2.0.0:chrome:bad', '1'],
      ['v1:nextjs-explorer:month:2026-12:great', '5'],
      ['v1:nextjs-explorer:month:2026-12:good', '2'],
      ['v1:nextjs-explorer:month:2026-11:bad', '1'],
      ['v1:week-number:1.0.0:chrome:great', '99'],
      ['v1:week-number:month:2026-12:great', '99'],
      ['v1:2.1.0:chrome:great', '42'],
      ['v1:month:2026-12:great', '42'],
      ['v1:invalid:key', '9'],
      ['v1:nextjs-explorer:2.1.0:safari:great', '9'],
      ['v1:nextjs-explorer:2.1.0:chrome:great', 'not-a-number'],
      ['v1:nextjs-explorer:month:bad-month:great', '3'],
    ]);

    assert.deepEqual(stats, {
      app: 'nextjs-explorer',
      totals: { great: 5, good: 2, okay: 0, bad: 1, total: 8 },
      byVersion: {
        '2.0.0': {
          chrome: { great: 0, good: 0, okay: 0, bad: 1, total: 1 },
          total: 1,
        },
        '2.1.0': {
          chrome: { great: 5, good: 0, okay: 0, bad: 0, total: 5 },
          firefox: { great: 0, good: 2, okay: 0, bad: 0, total: 2 },
          total: 7,
        },
      },
      byMonth: {
        '2026-11': { great: 0, good: 0, okay: 0, bad: 1, total: 1 },
        '2026-12': { great: 5, good: 2, okay: 0, bad: 0, total: 7 },
      },
    });
  });
});

describe('HTTP routes', () => {
  it('GET /health returns 200 { ok: true } and rejects other methods', async () => {
    const res = await worker.fetch(new Request('https://feedback.example.workers.dev/health'), {});
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });

    const postRes = await worker.fetch(
      new Request('https://feedback.example.workers.dev/health', { method: 'POST' }),
      {}
    );
    assert.equal(postRes.status, 405);
    assert.equal(postRes.headers.get('Allow'), 'GET');
  });

  it('OPTIONS /vote returns 204 with minimal CORS headers', async () => {
    const res = await worker.fetch(
      new Request('https://feedback.example.workers.dev/vote', { method: 'OPTIONS' }),
      {}
    );
    assert.equal(res.status, 204);
    for (const [header, expected] of Object.entries(CORS_HEADERS)) {
      assert.equal(res.headers.get(header), expected);
    }
  });

  it('POST /vote accepts valid votes and increments both version and monthly KV counters', async () => {
    const kv = createMockKv();
    const env = { FEEDBACK_KV: kv };
    const month = formatUtcMonth();

    const first = await worker.fetch(
      createVoteRequest({ rating: 'great', version: '2.1.0', browser: 'chrome' }),
      env
    );
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), { ok: true });
    for (const [header, expected] of Object.entries(CORS_HEADERS)) {
      assert.equal(first.headers.get(header), expected);
    }

    const second = await worker.fetch(
      createVoteRequest(
        { rating: 'great', version: '2.1.0', browser: 'chrome' },
        { headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      ),
      env
    );
    assert.equal(second.status, 200);

    const third = await worker.fetch(
      createVoteRequest({ rating: 'okay', version: '2.1.0', browser: 'firefox' }),
      env
    );
    assert.equal(third.status, 200);

    assert.equal(kv.store.get('v1:nextjs-explorer:2.1.0:chrome:great'), '2');
    assert.equal(kv.store.get('v1:nextjs-explorer:2.1.0:firefox:okay'), '1');
    assert.equal(kv.store.get(`v1:nextjs-explorer:month:${month}:great`), '2');
    assert.equal(kv.store.get(`v1:nextjs-explorer:month:${month}:okay`), '1');
    assert.equal(kv.store.size, 4);
  });

  it('POST /vote never reads or persists IP, User-Agent, Referer, or Cookie headers', async () => {
    const kv = createMockKv();
    const accessedHeaders = [];
    const req = createVoteRequest(
      { rating: 'good', version: '2.1.0', browser: 'chrome' },
      {
        headers: {
          'CF-Connecting-IP': '203.0.113.42',
          'User-Agent': 'Mozilla/5.0 SecretBrowser',
          Referer: 'https://private.example.com/admin',
          Cookie: 'session=supersecret',
        },
      }
    );

    const originalGet = req.headers.get.bind(req.headers);
    req.headers.get = (name) => {
      accessedHeaders.push(name.toLowerCase());
      return originalGet(name);
    };

    const res = await worker.fetch(req, { FEEDBACK_KV: kv });
    assert.equal(res.status, 200);

    for (const forbidden of ['cf-connecting-ip', 'user-agent', 'referer', 'cookie']) {
      assert.equal(accessedHeaders.includes(forbidden), false);
    }

    const serializedStore = JSON.stringify([...kv.store.entries()]);
    assert.equal(serializedStore.includes('203.0.113.42'), false);
    assert.equal(serializedStore.includes('SecretBrowser'), false);
    assert.equal(serializedStore.includes('private.example.com'), false);
    assert.equal(serializedStore.includes('supersecret'), false);
  });

  it('POST /vote rejects unknown keys, invalid fields, and non-JSON requests with 400', async () => {
    const kv = createMockKv();
    const env = { FEEDBACK_KV: kv };

    const invalidCases = [
      createVoteRequest({
        rating: 'great',
        version: '2.1.0',
        browser: 'chrome',
        url: 'https://example.com',
      }),
      createVoteRequest({ rating: 'terrible', version: '2.1.0', browser: 'chrome' }),
      createVoteRequest({ rating: 'good', version: 'v2.1.0', browser: 'chrome' }),
      createVoteRequest({ rating: 'good', version: '2.1.0', browser: 'edge' }),
      createVoteRequest('{not-valid-json'),
      createVoteRequest(''),
      createVoteRequest(
        { rating: 'great', version: '2.1.0', browser: 'chrome' },
        { headers: { 'Content-Type': 'text/plain' } }
      ),
    ];

    for (const req of invalidCases) {
      const res = await worker.fetch(req, env);
      assert.equal(res.status, 400);
      assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
    }

    assert.equal(kv.store.size, 0);
  });

  it('POST /vote rejects payloads larger than 256 bytes with 413 and allows exact 256-byte payloads', async () => {
    const kv = createMockKv();
    const env = { FEEDBACK_KV: kv };

    const baseJson = JSON.stringify({ rating: 'great', version: '2.1.0', browser: 'chrome' });
    const exactPayload = baseJson + ' '.repeat(MAX_BODY_BYTES - baseJson.length);
    assert.equal(new TextEncoder().encode(exactPayload).byteLength, MAX_BODY_BYTES);

    const exactRes = await worker.fetch(createVoteRequest(exactPayload), env);
    assert.equal(exactRes.status, 200);

    const oversizedPayload = exactPayload + ' ';
    assert.equal(new TextEncoder().encode(oversizedPayload).byteLength, MAX_BODY_BYTES + 1);

    const oversizedRes = await worker.fetch(createVoteRequest(oversizedPayload), env);
    assert.equal(oversizedRes.status, 413);
    assert.equal(oversizedRes.headers.get('Access-Control-Allow-Origin'), '*');

    const spoofedLengthReq = createVoteRequest(oversizedPayload, {
      headers: { 'Content-Length': '10' },
    });
    const spoofedRes = await worker.fetch(spoofedLengthReq, env);
    assert.equal(spoofedRes.status, 413);

    const declaredOversizedReq = createVoteRequest(baseJson, {
      headers: { 'Content-Length': '1024' },
    });
    const declaredRes = await worker.fetch(declaredOversizedReq, env);
    assert.equal(declaredRes.status, 413);
  });

  it('POST /vote returns 503 when FEEDBACK_KV is not configured and 405 for unsupported methods', async () => {
    const missingKvRes = await worker.fetch(
      createVoteRequest({ rating: 'great', version: '2.1.0', browser: 'chrome' }),
      {}
    );
    assert.equal(missingKvRes.status, 503);

    const getRes = await worker.fetch(
      new Request('https://feedback.example.workers.dev/vote', { method: 'GET' }),
      {}
    );
    assert.equal(getRes.status, 405);
    assert.equal(getRes.headers.get('Allow'), 'POST, OPTIONS');
  });

  it('GET /stats enforces ADMIN_TOKEN configuration and Bearer auth', async () => {
    const kv = createMockKv();

    const noSecretRes = await worker.fetch(
      new Request('https://feedback.example.workers.dev/stats'),
      { FEEDBACK_KV: kv }
    );
    assert.equal(noSecretRes.status, 503);

    const env = { FEEDBACK_KV: kv, ADMIN_TOKEN: 'super-secret-admin-token' };

    const missingAuth = await worker.fetch(
      new Request('https://feedback.example.workers.dev/stats'),
      env
    );
    assert.equal(missingAuth.status, 401);
    assert.equal(missingAuth.headers.get('WWW-Authenticate'), 'Bearer');

    const wrongScheme = await worker.fetch(
      new Request('https://feedback.example.workers.dev/stats', {
        headers: { Authorization: 'Basic super-secret-admin-token' },
      }),
      env
    );
    assert.equal(wrongScheme.status, 401);

    const wrongToken = await worker.fetch(
      new Request('https://feedback.example.workers.dev/stats', {
        headers: { Authorization: 'Bearer wrong-token' },
      }),
      env
    );
    assert.equal(wrongToken.status, 401);

    const wrongMethod = await worker.fetch(
      new Request('https://feedback.example.workers.dev/stats', {
        method: 'POST',
        headers: { Authorization: 'Bearer super-secret-admin-token' },
      }),
      env
    );
    assert.equal(wrongMethod.status, 405);
    assert.equal(wrongMethod.headers.get('Allow'), 'GET');
  });

  it('GET /stats returns isolated aggregated app, totals, byVersion, and byMonth across paginated KV listings', async () => {
    const kv = createMockKv(
      {
        'v1:week-number:1.0.0:chrome:great': '50',
        'v1:week-number:month:2026-12:great': '50',
        'v1:2.1.0:chrome:great': '10',
      },
      { pageSize: 2 }
    );
    const env = { FEEDBACK_KV: kv, ADMIN_TOKEN: 'top-secret-token' };
    const month = formatUtcMonth();

    const votes = [
      { rating: 'great', version: '2.1.0', browser: 'chrome' },
      { rating: 'great', version: '2.1.0', browser: 'chrome' },
      { rating: 'good', version: '2.1.0', browser: 'firefox' },
      { rating: 'bad', version: '2.0.0', browser: 'chrome' },
    ];

    for (const vote of votes) {
      const res = await worker.fetch(createVoteRequest(vote), env);
      assert.equal(res.status, 200);
    }

    const statsRes = await worker.fetch(
      new Request('https://feedback.example.workers.dev/stats', {
        headers: { Authorization: 'Bearer top-secret-token' },
      }),
      env
    );
    assert.equal(statsRes.status, 200);
    assert.deepEqual(await statsRes.json(), {
      app: 'nextjs-explorer',
      totals: { great: 2, good: 1, okay: 0, bad: 1, total: 4 },
      byVersion: {
        '2.0.0': {
          chrome: { great: 0, good: 0, okay: 0, bad: 1, total: 1 },
          total: 1,
        },
        '2.1.0': {
          chrome: { great: 2, good: 0, okay: 0, bad: 0, total: 2 },
          firefox: { great: 0, good: 1, okay: 0, bad: 0, total: 1 },
          total: 3,
        },
      },
      byMonth: {
        [month]: { great: 2, good: 1, okay: 0, bad: 1, total: 4 },
      },
    });
  });

  it('returns 404 for unknown routes', async () => {
    const res = await worker.fetch(new Request('https://feedback.example.workers.dev/unknown'), {});
    assert.equal(res.status, 404);
  });

  it('bounds KV subrequests in GET /stats when key count exceeds MAX_STATS_KV_KEYS (F-07)', async () => {
    const initial = {};
    for (let i = 0; i < 60; i += 1) {
      initial[`v1:nextjs-explorer:${Math.floor(i / 10)}.${i % 10}.0:chrome:great`] = '1';
    }
    const kv = createMockKv(initial, { pageSize: 100 });
    const statsRes = await worker.fetch(
      new Request('https://feedback.example.workers.dev/stats', {
        headers: { Authorization: 'Bearer top-secret-token' },
      }),
      { FEEDBACK_KV: kv, ADMIN_TOKEN: 'top-secret-token' }
    );
    assert.equal(statsRes.status, 200);
    const body = await statsRes.json();
    assert.equal(body.truncated, true);
    assert.equal(body.totals.total, 45);
  });
});
