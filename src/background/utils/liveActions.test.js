import {
  MAX_LIVE_EVENTS_PER_TAB,
  createLiveActionsTracker,
  summarizeRequestBody,
} from './liveActions';

describe('liveActions tracker (read-only webRequest observer)', () => {
  it('captures Server Actions via Next-Action header with redacted request body and allowlisted response headers', () => {
    let clock = 1000;
    const emitted = [];
    const tracker = createLiveActionsTracker({
      isTabTracked: (id) => id === 42,
      onEvent: (tabId, event) => emitted.push({ tabId, event }),
      now: () => clock,
    });

    const payloadBytes = new TextEncoder().encode(
      JSON.stringify([{ email: 'user@example.com', password: 'super-secret-value' }])
    );

    tracker.onBeforeRequest({
      requestId: 'req-1',
      tabId: 42,
      method: 'POST',
      type: 'xmlhttprequest',
      url: 'https://shop.example.com/checkout?token=secret123&step=2',
      requestBody: { raw: [{ bytes: payloadBytes.buffer }] },
    });

    tracker.onBeforeSendHeaders({
      requestId: 'req-1',
      tabId: 42,
      method: 'POST',
      url: 'https://shop.example.com/checkout?token=secret123&step=2',
      requestHeaders: [
        { name: 'Next-Action', value: '40abcdef0123456789abcdef0123456789abcdef' },
        { name: 'Content-Type', value: 'text/plain;charset=UTF-8' },
        {
          name: 'Next-Router-State-Tree',
          value: encodeURIComponent(
            JSON.stringify(['', { children: ['checkout', { children: [['step', '2', 'd'], {}] }] }])
          ),
        },
        { name: 'Cookie', value: 'session=should-never-appear' },
      ],
    });

    expect(emitted).toHaveLength(1);
    expect(emitted[0].event.status).toBe('pending');
    expect(emitted[0].event.kind).toBe('server-action');
    expect(emitted[0].event.argsCount).toBe(1);
    expect(emitted[0].event.requestContentType).toBe('text/plain');
    expect(emitted[0].event.routerTree).toBe('/checkout/step=2');
    expect(emitted[0].event.bodyPreview).toContain('user@example.com');
    expect(emitted[0].event.bodyPreview).toContain('[REDACTED]');
    expect(emitted[0].event.bodyPreview).not.toContain('super-secret-value');
    expect(emitted[0].event.url).not.toContain('secret123');

    clock = 1145;
    tracker.onCompleted({
      requestId: 'req-1',
      tabId: 42,
      statusCode: 303,
      responseHeaders: [
        { name: 'X-Action-Redirect', value: '/orders/99?auth_token=abc;replace' },
        { name: 'X-Action-Revalidated', value: JSON.stringify([['/cart', '/checkout'], 1, 0]) },
        { name: 'X-Nextjs-Cache', value: 'MISS' },
        { name: 'Set-Cookie', value: 'sid=secret-cookie' },
        { name: 'Server-Timing', value: 'db;dur=42, auth;dur=8.4' },
      ],
    });

    const events = tracker.getEvents(42);
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual(
      expect.objectContaining({
        kind: 'server-action',
        actionId: '40abcdef0123456789abcdef0123456789abcdef',
        status: 'completed',
        statusCode: 303,
        durationMs: 145,
        bodyKind: 'json',
        requestContentType: 'text/plain',
        routerTree: '/checkout/step=2',
        redirect: {
          target: '/orders/99?auth_token=%5BREDACTED%5D',
          mode: 'replace',
        },
        revalidation: {
          revalidated: true,
          paths: ['/cart', '/checkout'],
          tagRevalidated: true,
          cookieRevalidated: false,
        },
        serverTiming: [
          { name: 'db', duration: 42 },
          { name: 'auth', duration: 8.4 },
        ],
      })
    );
    expect(events[0].responseHeaders).toEqual({
      'x-action-redirect': '/orders/99?auth_token=%5BREDACTED%5D;replace',
      'x-action-revalidated': '[["/cart","/checkout"],1,0]',
      'x-nextjs-cache': 'MISS',
      'server-timing': 'db;dur=42, auth;dur=8.4',
    });
    expect(events[0].responseHeaders['set-cookie']).toBeUndefined();
  });

  it('distinguishes RSC navigation vs RSC prefetch and ignores ordinary non-Next requests or untracked tabs', () => {
    let clock = 2000;
    const tracker = createLiveActionsTracker({
      isTabTracked: (id) => id === 10,
      now: () => clock,
    });

    // Untracked tab ignored
    tracker.onBeforeRequest({
      requestId: 'untracked',
      tabId: 99,
      method: 'POST',
      type: 'xmlhttprequest',
      url: 'https://example.com/',
    });
    tracker.onBeforeSendHeaders({
      requestId: 'untracked',
      tabId: 99,
      method: 'POST',
      url: 'https://example.com/',
      requestHeaders: [{ name: 'Next-Action', value: 'abc' }],
    });
    expect(tracker.getEvents(99)).toEqual([]);

    // Ordinary API request without Next-Action or RSC header ignored
    tracker.onBeforeRequest({
      requestId: 'plain-api',
      tabId: 10,
      method: 'GET',
      type: 'xmlhttprequest',
      url: 'https://example.com/api/ping',
    });
    tracker.onBeforeSendHeaders({
      requestId: 'plain-api',
      tabId: 10,
      method: 'GET',
      url: 'https://example.com/api/ping',
      requestHeaders: [{ name: 'Accept', value: 'application/json' }],
    });
    tracker.onCompleted({
      requestId: 'plain-api',
      tabId: 10,
      statusCode: 200,
      responseHeaders: [],
    });
    expect(tracker.getEvents(10)).toEqual([]);

    // RSC soft navigation
    tracker.onBeforeRequest({
      requestId: 'rsc-nav',
      tabId: 10,
      method: 'GET',
      type: 'xmlhttprequest',
      url: 'https://example.com/pricing?_rsc=123',
    });
    tracker.onBeforeSendHeaders({
      requestId: 'rsc-nav',
      tabId: 10,
      method: 'GET',
      url: 'https://example.com/pricing?_rsc=123',
      requestHeaders: [{ name: 'RSC', value: '1' }],
    });
    clock = 2080;
    tracker.onCompleted({ requestId: 'rsc-nav', tabId: 10, statusCode: 200, responseHeaders: [] });

    // RSC prefetch
    tracker.onBeforeRequest({
      requestId: 'rsc-pref',
      tabId: 10,
      method: 'GET',
      type: 'xmlhttprequest',
      url: 'https://example.com/about?_rsc=456',
    });
    tracker.onBeforeSendHeaders({
      requestId: 'rsc-pref',
      tabId: 10,
      method: 'GET',
      url: 'https://example.com/about?_rsc=456',
      requestHeaders: [
        { name: 'RSC', value: '1' },
        { name: 'Next-Router-Prefetch', value: '1' },
      ],
    });
    clock = 2110;
    tracker.onErrorOccurred({ requestId: 'rsc-pref', tabId: 10, error: 'net::ERR_ABORTED' });

    const events = tracker.getEvents(10);
    expect(events).toHaveLength(2);
    expect(events[0]).toEqual(
      expect.objectContaining({
        kind: 'rsc-prefetch',
        status: 'error',
        error: 'net::ERR_ABORTED',
      })
    );
    expect(events[1]).toEqual(
      expect.objectContaining({
        kind: 'rsc-navigation',
        status: 'completed',
        statusCode: 200,
        durationMs: 80,
      })
    );
  });

  it('caps per-tab history at MAX_LIVE_EVENTS_PER_TAB and clears cleanly on clearEvents / removeTab', () => {
    const tracker = createLiveActionsTracker({ isTabTracked: () => true });
    for (let i = 0; i < MAX_LIVE_EVENTS_PER_TAB + 10; i++) {
      tracker.onBeforeSendHeaders({
        requestId: `req-${i}`,
        tabId: 7,
        method: 'POST',
        url: `https://example.com/action/${i}`,
        requestHeaders: [{ name: 'Next-Action', value: `act-${i}` }],
      });
    }

    expect(tracker.getEvents(7)).toHaveLength(MAX_LIVE_EVENTS_PER_TAB);
    tracker.clearEvents(7);
    expect(tracker.getEvents(7)).toEqual([]);

    tracker.onBeforeSendHeaders({
      requestId: 'after-clear',
      tabId: 7,
      method: 'POST',
      url: 'https://example.com/a',
      requestHeaders: [{ name: 'Next-Action', value: 'act-after' }],
    });
    tracker.removeTab(7);
    expect(tracker.getEvents(7)).toEqual([]);
  });

  it('summarizes and redacts formData request bodies safely', () => {
    const summary = summarizeRequestBody({
      formData: {
        username: ['alice'],
        api_key: ['secret-999'],
      },
    });
    expect(summary.bodyKind).toBe('form-data');
    expect(summary.bodyPreview).toContain('alice');
    expect(summary.bodyPreview).toContain('[REDACTED]');
    expect(summary.bodyPreview).not.toContain('secret-999');
  });
});
