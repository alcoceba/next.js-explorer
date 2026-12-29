import { ROUTER } from '../../helpers/constants';
import { clearSnapshotHistory, handleIconClick, refreshTabData } from './handlers';
import {
  HELLO_HANDSHAKE_TIMEOUT_MS,
  MCP_BRIDGE_CLIENT_ID,
  MCP_BRIDGE_PROTOCOL_VERSION,
  MCP_CLOSE_CODE_PROTOCOL_ERROR,
  MCP_STATUS,
  computeSnapshotDiff,
  createMcpBridgeClient,
  isPotentiallyUnsafeRegex,
  parseDataPath,
  pruneDataForBudget,
  redactSensitiveUrl,
  resolveDataPath,
  validateLoopbackEndpoint,
} from './mcpClient';

const realSetTimeout = globalThis.setTimeout;

const flushMicrotasks = async () => {
  await new Promise((resolve) => realSetTimeout(resolve, 10));
};

const waitForCondition = async (predicate, timeoutMs = 1000) => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for async MCP condition');
    }
    await new Promise((resolve) => realSetTimeout(resolve, 2));
  }
};

const completeHandshake = async (ws) => {
  ws.emitOpen();
  await waitForCondition(() => ws.sent.length >= 1);
  const hello = ws.sent[0];
  ws.emitMessage({
    type: 'welcome',
    ok: true,
    version: MCP_BRIDGE_PROTOCOL_VERSION,
    serverVersion: '0.3.0',
  });
  await flushMicrotasks();
  return hello;
};

const EXTENSION_BASE_URL = 'chrome-extension://test-ext/index.html';

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;

  constructor(url) {
    this.url = url;
    this.readyState = FakeWebSocket.CONNECTING;
    this.sent = [];
    this.listeners = {
      open: [],
      message: [],
      close: [],
      error: [],
    };
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type, fn) {
    this.listeners[type]?.push(fn);
  }

  send(data) {
    if (this.readyState !== FakeWebSocket.OPEN) {
      throw new Error('Socket is not open');
    }
    this.sent.push(JSON.parse(data));
  }

  close(code = 1000, reason = '') {
    this.readyState = FakeWebSocket.CLOSED;
    this.closeArgs = { code, reason };
  }

  emitOpen() {
    this.readyState = FakeWebSocket.OPEN;
    this.listeners.open.forEach((fn) => fn({}));
  }

  emitMessage(payload) {
    const data = typeof payload === 'string' ? payload : JSON.stringify(payload);
    this.listeners.message.forEach((fn) => fn({ data }));
  }

  emitClose(code = 1006, reason = '') {
    this.readyState = FakeWebSocket.CLOSED;
    this.listeners.close.forEach((fn) => fn({ code, reason }));
  }
}

FakeWebSocket.instances = [];

const appRouterModel = {
  data: {
    next: {
      router: ROUTER.App,
      isAppRouter: true,
      v: '15.2.0',
      insights: {
        env: 'production',
        buildId: 'build-app-123',
        features: { images: 2, fonts: 1, scripts: 0 },
        serverTiming: [{ name: 'edge', duration: 12.5, description: 'Edge cache' }],
      },
      data: [
        {
          key: '0',
          type: 'Model',
          content: {
            product: '$1',
            variants: [
              { sku: 'SKU-1', price: 49 },
              { sku: 'SKU-2', price: 79 },
            ],
            nested: { a: { b: { c: { d: { e: 'too-deep' } } } } },
            longNote: 'A'.repeat(320),
          },
        },
        {
          key: '1',
          type: 'Model',
          content: {
            id: 'prod-1',
            title: 'Trail Running Shoes',
            description: 'Lightweight cushioned trail shoes for rocky terrain',
          },
        },
        {
          key: '2',
          type: 'Module',
          content: { id: './components/AddToCart.js', exportName: 'AddToCart' },
        },
      ],
    },
    react: { v: '19.0.0' },
    page: {
      url: 'https://shop.example.com/products/1',
      title: 'Trail Running Shoes | Shop',
    },
  },
};

const pagesRouterModel = {
  data: {
    next: {
      router: ROUTER.Pages,
      isAppRouter: false,
      v: '14.2.5',
      insights: {
        env: 'development',
        buildId: 'development',
        features: { images: 1, fonts: 0, scripts: 2 },
        serverTiming: [],
      },
      data: {
        page: '/blog/[slug]',
        query: { slug: 'hello-world' },
        buildId: 'development',
        gssp: true,
        props: {
          pageProps: {
            article: {
              title: 'Hello World',
              body: 'B'.repeat(2500),
              tags: ['nextjs', 'mcp'],
            },
            sidebar: { count: 3 },
          },
        },
      },
    },
    react: { v: '18.3.1' },
    page: {
      url: 'https://blog.example.com/blog/hello-world',
      title: 'Hello World | Blog',
    },
  },
};

describe('mcpClient helpers', () => {
  it('validateLoopbackEndpoint accepts 127.0.0.1 with integer ports 1..65535 and rejects non-loopback hosts', () => {
    expect(validateLoopbackEndpoint({ host: '127.0.0.1', port: 19372 })).toEqual({
      host: '127.0.0.1',
      port: 19372,
      url: 'ws://127.0.0.1:19372/bridge',
    });

    expect(() => validateLoopbackEndpoint({ host: 'localhost', port: 19372 })).toThrow(
      /non-loopback/i
    );
    expect(() => validateLoopbackEndpoint({ host: '0.0.0.0', port: 19372 })).toThrow(
      /non-loopback/i
    );
    expect(() => validateLoopbackEndpoint({ host: 'example.com', port: 19372 })).toThrow(
      /non-loopback/i
    );
    expect(() => validateLoopbackEndpoint({ host: '127.0.0.1', port: 0 })).toThrow(/Invalid port/i);
    expect(() => validateLoopbackEndpoint({ host: '127.0.0.1', port: 65536 })).toThrow(
      /Invalid port/i
    );
    expect(() => validateLoopbackEndpoint({ host: '127.0.0.1', port: 19372.5 })).toThrow(
      /Invalid port/i
    );
  });

  it('parseDataPath and resolveDataPath support dot, array bracket, and quoted paths safely', () => {
    const sample = {
      0: {
        variants: [{ price: 49 }, { price: 79 }],
        'special.key': { ok: true },
      },
    };

    expect(parseDataPath('0.variants[1].price')).toEqual(['0', 'variants', '1', 'price']);
    expect(resolveDataPath(sample, '')).toEqual({ found: true, value: sample });
    expect(resolveDataPath(sample, '0.variants[1].price')).toEqual({ found: true, value: 79 });
    expect(resolveDataPath(sample, '0["special.key"].ok')).toEqual({ found: true, value: true });
    expect(resolveDataPath(sample, '0.variants[9].price')).toEqual({
      found: false,
      value: undefined,
    });
    expect(resolveDataPath(sample, 'toString')).toEqual({ found: false, value: undefined });
  });

  it('pruneDataForBudget enforces both maxDepth and strict UTF-8 maxBytes bounds', () => {
    const deep = { a: { b: { c: { d: 'leaf' } } } };
    const depthPruned = pruneDataForBudget(deep, { maxDepth: 2, maxBytes: 4096 });
    expect(depthPruned.truncated).toBe(true);
    expect(depthPruned.data).toEqual({ a: { b: '[Truncated]' } });

    const huge = {
      items: Array.from({ length: 100 }, (_, i) => ({
        id: i,
        text: 'X'.repeat(200),
      })),
    };
    const bytePruned = pruneDataForBudget(huge, { maxDepth: 6, maxBytes: 300 });
    expect(bytePruned.truncated).toBe(true);
    const serializedBytes = new TextEncoder().encode(JSON.stringify(bytePruned.data)).length;
    expect(serializedBytes).toBeLessThanOrEqual(300);
  });

  it('computeSnapshotDiff compares Pages Router props/metadata, App Router chunks, circular refs, and enforces limit', () => {
    const pagesDiff = computeSnapshotDiff({
      beforeContext: {
        router: ROUTER.Pages,
        isAppRouter: false,
        pagesMeta: { page: '/blog/a', query: { slug: 'a' }, buildId: 'b1' },
        pageData: {
          pageProps: {
            article: { title: 'Old Title', body: 'same' },
            removedProp: { data: 'X'.repeat(500) },
          },
        },
      },
      afterContext: {
        router: ROUTER.Pages,
        isAppRouter: false,
        pagesMeta: { page: '/blog/b', query: { slug: 'b' }, buildId: 'b1' },
        pageData: {
          pageProps: {
            article: { title: 'New Title', body: 'same' },
            addedProp: { banner: 'Y'.repeat(100) },
          },
        },
      },
      limit: 3,
    });

    expect(pagesDiff.hasChanges).toBe(true);
    expect(pagesDiff.counts).toEqual({ added: 1, removed: 1, changed: 3 });
    expect(pagesDiff.totalChanges).toBe(5);
    expect(pagesDiff.truncated).toBe(true);
    expect(pagesDiff.items).toHaveLength(3);
    expect(pagesDiff.items[0].path).toBe('pageProps.removedProp');
    expect(pagesDiff.items[0].kind).toBe('removed');
    expect(pagesDiff.items[0].bytesDelta).toBeLessThan(0);

    // App Router ignores chunk reordering and detects added/removed/changed chunks by key
    const appDiff = computeSnapshotDiff({
      beforeContext: {
        router: ROUTER.App,
        isAppRouter: true,
        pagesMeta: null,
        pageData: [
          { key: '0', type: 'Model', content: { count: 1 } },
          { key: '1', type: 'Model', content: { stable: true } },
          { key: '2', type: 'Module', content: { id: 'old.js' } },
        ],
      },
      afterContext: {
        router: ROUTER.App,
        isAppRouter: true,
        pagesMeta: null,
        pageData: [
          { key: '1', type: 'Model', content: { stable: true } },
          { key: '0', type: 'Model', content: { count: 2, extra: 'Z'.repeat(200) } },
          { key: '3', type: 'Model', content: { fresh: true } },
        ],
      },
    });

    expect(appDiff.hasChanges).toBe(true);
    expect(appDiff.counts).toEqual({ added: 1, removed: 1, changed: 1 });
    expect(appDiff.items.map((i) => i.key)).toEqual(['0', '2', '3']);
    expect(appDiff.items.find((i) => i.key === '1')).toBeUndefined();

    // Circular objects never throw
    const circularA = { label: 'a' };
    circularA.self = circularA;
    const circularB = { label: 'b' };
    circularB.self = circularB;
    const circularDiff = computeSnapshotDiff({
      beforeContext: {
        router: ROUTER.Pages,
        isAppRouter: false,
        pagesMeta: null,
        pageData: { pageProps: circularA },
      },
      afterContext: {
        router: ROUTER.Pages,
        isAppRouter: false,
        pagesMeta: null,
        pageData: { pageProps: circularB },
      },
    });
    expect(circularDiff.hasChanges).toBe(true);
    expect(circularDiff.items.some((i) => i.path === 'pageProps.label')).toBe(true);
  });
});

describe('createMcpBridgeClient', () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
  });

  afterEach(() => {
    clearSnapshotHistory();
    jest.useRealTimers();
  });

  const createTestClient = (overrides = {}) => {
    const statusHistory = [];
    const tabs = overrides.tabs || [
      { id: 10, url: 'https://shop.example.com/products/1', title: 'Shop', incognito: false },
      { id: 11, url: `${EXTENSION_BASE_URL}?id=10`, incognito: false },
      { id: 20, url: 'https://blog.example.com/blog/hello-world', title: 'Blog', incognito: false },
      { id: 21, url: `${EXTENSION_BASE_URL}?id=20`, incognito: false },
      { id: 30, url: 'https://unshared.example.com', title: 'Unshared', incognito: false },
      { id: 40, url: 'https://secret.example.com', title: 'Private', incognito: true },
      { id: 41, url: `${EXTENSION_BASE_URL}?id=40`, incognito: false },
    ];

    const inspectTab =
      overrides.inspectTab ||
      jest.fn(async (tabId) => {
        if (tabId === 10) return { tabId: 10, model: appRouterModel, icon: 'ok' };
        if (tabId === 20) return { tabId: 20, model: pagesRouterModel, icon: 'ok' };
        return { tabId, model: null, icon: null };
      });

    const client = createMcpBridgeClient({
      WebSocketImpl: FakeWebSocket,
      getManifest: () => ({ version: '2.1.0' }),
      detectBrowser: () => 'chrome',
      queryTabs: overrides.queryTabs || jest.fn(async () => tabs),
      getExtensionBaseUrl: () => EXTENSION_BASE_URL,
      inspectTab,
      onStatusChange: (next) => statusHistory.push(next),
      ...overrides,
    });

    return { client, statusHistory, inspectTab };
  };

  it('stays completely idle with zero sockets or timers by default', () => {
    const { client } = createTestClient();
    expect(client.getStatus()).toEqual({
      status: MCP_STATUS.DISCONNECTED,
      enabled: false,
      port: 19372,
      error: null,
    });
    expect(FakeWebSocket.instances).toHaveLength(0);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('rejects non-loopback hosts and invalid ports without opening a socket', () => {
    const { client } = createTestClient();

    expect(() => client.connect({ host: 'evil.example', port: 19372 })).toThrow(/non-loopback/i);
    expect(() => client.connect({ port: 99999 })).toThrow(/Invalid port/i);

    expect(FakeWebSocket.instances).toHaveLength(0);
    expect(client.getStatus().enabled).toBe(false);
    expect(client.getStatus().status).toBe(MCP_STATUS.DISCONNECTED);
  });

  it('completes zero-token v3 hello/welcome handshake and responds to MV3 keepalive pings', async () => {
    const { client } = createTestClient();

    client.connect({ port: 19372 });
    expect(FakeWebSocket.instances).toHaveLength(1);
    const ws = FakeWebSocket.instances[0];
    expect(ws.url).toBe('ws://127.0.0.1:19372/bridge');
    expect(client.getStatus().status).toBe(MCP_STATUS.CONNECTING);

    ws.emitOpen();
    expect(ws.sent).toEqual([
      {
        type: 'hello',
        client: MCP_BRIDGE_CLIENT_ID,
        version: MCP_BRIDGE_PROTOCOL_VERSION,
        extensionVersion: '2.1.0',
        browser: 'chrome',
      },
    ]);

    // RPC messages arriving before welcome must be ignored
    ws.emitMessage({ id: 'pre-hello', method: 'nextjs_explorer_list_tabs', params: {} });
    await flushMicrotasks();
    expect(ws.sent).toHaveLength(1);

    ws.emitMessage({
      type: 'welcome',
      ok: true,
      version: MCP_BRIDGE_PROTOCOL_VERSION,
      serverVersion: '0.3.0',
    });
    await waitForCondition(() => client.getStatus().status === MCP_STATUS.CONNECTED);

    expect(client.getStatus()).toEqual({
      status: MCP_STATUS.CONNECTED,
      enabled: true,
      port: 19372,
      error: null,
    });

    // Responds to server MV3 heartbeat ping with pong
    ws.emitMessage({ type: 'ping', ts: 12345 });
    expect(ws.sent[1]).toEqual({ type: 'pong', ts: 12345 });
  });

  it('handles handshake timeout, protocol mismatch (4400), unexpected welcome, and close code 4409 cleanly', () => {
    const { client } = createTestClient();
    client.connect({ port: 19372 });
    const ws1 = FakeWebSocket.instances[0];
    ws1.emitOpen();

    // Server never sends welcome -> handshake timeout closes socket and schedules reconnect
    jest.advanceTimersByTime(HELLO_HANDSHAKE_TIMEOUT_MS);
    expect(client.getStatus()).toMatchObject({
      status: MCP_STATUS.DISCONNECTED,
      enabled: true,
      error: 'MCP bridge handshake timed out (expected v3 welcome).',
    });

    // Close code 4409 (replaced by another window) stops auto-reconnect loop cleanly
    client.connect({ port: 19372 });
    const wsReplaced = FakeWebSocket.instances[1];
    wsReplaced.emitOpen();
    wsReplaced.emitClose(4409, 'Replaced by newer connection');
    expect(client.getStatus()).toMatchObject({
      status: MCP_STATUS.DISCONNECTED,
      enabled: false,
      error: 'Disconnected — another Next.js Explorer window or profile took over the MCP bridge.',
    });
    expect(jest.getTimerCount()).toBe(0);

    // Close code 4400 (protocol mismatch) stops auto-reconnect cleanly
    client.connect({ port: 19372 });
    const wsMismatch = FakeWebSocket.instances[2];
    wsMismatch.emitOpen();
    wsMismatch.emitClose(MCP_CLOSE_CODE_PROTOCOL_ERROR, 'Invalid handshake');
    expect(client.getStatus()).toMatchObject({
      status: MCP_STATUS.DISCONNECTED,
      enabled: false,
      error: expect.stringMatching(/protocol mismatch/i),
    });
    expect(jest.getTimerCount()).toBe(0);

    // Malformed welcome version disconnects immediately
    client.connect({ port: 19372 });
    const ws3 = FakeWebSocket.instances[3];
    ws3.emitOpen();
    ws3.emitMessage({ type: 'welcome', ok: true, version: 1 });
    expect(client.getStatus()).toMatchObject({
      status: MCP_STATUS.DISCONNECTED,
      enabled: false,
      error: expect.stringMatching(/Unexpected local listener/i),
    });
  });

  it('blocks F-02 ReDoS bypass patterns, redacts F-05 URL/hash/credentials/camelCase/query secrets, and enforces F-04 origin binding', async () => {
    // F-02: structural ReDoS analyzer blocks all bypass patterns while allowing safe patterns
    expect(isPotentiallyUnsafeRegex('((a+))+')).toBe(true);
    expect(isPotentiallyUnsafeRegex('(a|a)+$')).toBe(true);
    expect(isPotentiallyUnsafeRegex('(a|aa)+$')).toBe(true);
    expect(isPotentiallyUnsafeRegex('.*.*.*.*.*.*x')).toBe(true);
    expect(isPotentiallyUnsafeRegex('(a+)\\1+b')).toBe(true);
    expect(isPotentiallyUnsafeRegex('^product_\\d+$')).toBe(false);
    expect(isPotentiallyUnsafeRegex('price|discount')).toBe(false);

    // F-05: redacts credentials, camelCase query params, and hash fragment secrets
    const redacted = redactSensitiveUrl(
      'https://alice:s3cr3t@app.example.com/cb?accessToken=tok1&AWSAccessKeyId=AKIA123&page=2#id_token=jwt123&refreshToken=ref456&tab=overview'
    );
    expect(redacted).not.toContain('alice');
    expect(redacted).not.toContain('s3cr3t');
    expect(redacted).not.toContain('tok1');
    expect(redacted).not.toContain('AKIA123');
    expect(redacted).not.toContain('jwt123');
    expect(redacted).not.toContain('ref456');
    expect(redacted).toContain('page=2');
    expect(redacted).toContain('tab=overview');

    // F-04: rejects tab if it navigated to a different origin than the authorized Explorer origin
    const { client } = createTestClient({
      tabs: [
        { id: 100, url: `${EXTENSION_BASE_URL}?id=5`, incognito: false },
        { id: 5, url: 'https://admin.internal.example/secrets', title: 'Admin', incognito: false },
      ],
      getAuthorizedOrigin: jest.fn().mockResolvedValue('http://localhost:3000'),
    });

    client.connect({ port: 19372 });
    const ws = FakeWebSocket.instances[0];
    await completeHandshake(ws);
    await waitForCondition(() => client.getStatus().status === MCP_STATUS.CONNECTED);

    // list_tabs skips the origin-changed tab
    ws.emitMessage({ id: 'req-list', method: 'nextjs_explorer_list_tabs', params: {} });
    await waitForCondition(() => ws.sent.length >= 2);
    expect(ws.sent[1]).toEqual({ id: 'req-list', ok: true, result: [] });

    // direct query on tab 5 returns TAB_ORIGIN_CHANGED without disclosing the unauthorized new origin
    ws.emitMessage({
      id: 'req-summary',
      method: 'nextjs_explorer_get_page_summary',
      params: { tabId: 5 },
    });
    await waitForCondition(() => ws.sent.length >= 3);
    expect(ws.sent[2]).toMatchObject({
      id: 'req-summary',
      ok: false,
      error: { code: 'TAB_ORIGIN_CHANGED' },
    });
    expect(ws.sent[2].error.message).not.toContain('admin.internal.example');
  });

  it('fails closed when getAuthorizedOrigin returns null or throws (e.g. restored session)', async () => {
    const getAuthorizedOrigin = jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('storage.session unavailable'));

    const { client } = createTestClient({
      tabs: [
        { id: 100, url: `${EXTENSION_BASE_URL}?id=5`, incognito: false },
        { id: 5, url: 'https://shop.example.com/products', title: 'Shop', incognito: false },
      ],
      getAuthorizedOrigin,
    });

    client.connect({ port: 19372 });
    const ws = FakeWebSocket.instances[0];
    await completeHandshake(ws);

    ws.emitMessage({ id: 'list-null', method: 'nextjs_explorer_list_tabs', params: {} });
    ws.emitMessage({
      id: 'summary-null',
      method: 'nextjs_explorer_get_page_summary',
      params: { tabId: 5 },
    });
    ws.emitMessage({
      id: 'summary-throw',
      method: 'nextjs_explorer_get_page_summary',
      params: { tabId: 5 },
    });
    await flushMicrotasks();

    const listRes = ws.sent.find((m) => m.id === 'list-null');
    const summaryNull = ws.sent.find((m) => m.id === 'summary-null');
    const summaryThrow = ws.sent.find((m) => m.id === 'summary-throw');

    expect(listRes).toEqual({ id: 'list-null', ok: true, result: [] });
    expect(summaryNull).toMatchObject({
      id: 'summary-null',
      ok: false,
      error: {
        code: 'TAB_ORIGIN_CHANGED',
        message: expect.stringMatching(/Refresh Next\.js Explorer to re-authorize/i),
      },
    });
    expect(summaryThrow).toMatchObject({
      id: 'summary-throw',
      ok: false,
      error: {
        code: 'TAB_ORIGIN_CHANGED',
        message: expect.stringMatching(/Refresh Next\.js Explorer to re-authorize/i),
      },
    });
  });

  it('uses exponential backoff (1s, 2s, 4s, 8s, max 15s) when enabled and clears timers on disconnect', () => {
    const { client } = createTestClient();

    client.connect({ port: 19372 });
    expect(FakeWebSocket.instances).toHaveLength(1);

    const expectedDelays = [1000, 2000, 4000, 8000, 15000, 15000];
    for (let i = 0; i < expectedDelays.length; i++) {
      const currentWs = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
      currentWs.emitClose(1006, 'Server unavailable');
      expect(client.getStatus().status).toBe(MCP_STATUS.DISCONNECTED);

      const countBefore = FakeWebSocket.instances.length;
      jest.advanceTimersByTime(expectedDelays[i] - 1);
      expect(FakeWebSocket.instances).toHaveLength(countBefore);

      jest.advanceTimersByTime(1);
      expect(FakeWebSocket.instances).toHaveLength(countBefore + 1);
    }

    // Disconnecting cancels pending reconnects and closes active socket
    const activeWs = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
    activeWs.emitClose(1006);
    expect(jest.getTimerCount()).toBe(1);

    client.disconnect();
    expect(jest.getTimerCount()).toBe(0);
    expect(client.getStatus().enabled).toBe(false);

    jest.advanceTimersByTime(60000);
    expect(FakeWebSocket.instances).toHaveLength(expectedDelays.length + 1);
  });

  it('handles nextjs_explorer_list_tabs strictly excluding unshared and incognito tabs', async () => {
    const { client } = createTestClient();
    client.connect({ port: 19372 });
    const ws = FakeWebSocket.instances[0];
    await completeHandshake(ws);

    ws.emitMessage({ id: '1', method: 'nextjs_explorer_list_tabs', params: {} });
    await flushMicrotasks();

    const response = ws.sent[1];
    expect(response.id).toBe('1');
    expect(response.ok).toBe(true);
    expect(response.result).toHaveLength(2);
    expect(response.result.map((t) => t.tabId)).toEqual([10, 20]);
    expect(response.result[0]).toMatchObject({
      tabId: 10,
      title: 'Trail Running Shoes | Shop',
      url: 'https://shop.example.com/products/1',
      router: ROUTER.App,
      nextVersion: '15.2.0',
      reactVersion: '19.0.0',
    });
    expect(response.result[0].payloadSizeBytes).toBeGreaterThan(0);
    expect(response.result[1]).toMatchObject({
      tabId: 20,
      router: ROUTER.Pages,
      nextVersion: '14.2.5',
      reactVersion: '18.3.1',
    });
  });

  it('rejects non-shared and incognito tabs with TAB_NOT_SHARED across all tab-scoped RPC methods', async () => {
    const { client, inspectTab } = createTestClient();
    client.connect({ port: 19372 });
    const ws = FakeWebSocket.instances[0];
    await completeHandshake(ws);

    const methods = [
      { method: 'nextjs_explorer_get_page_summary', params: { tabId: 30 } },
      { method: 'nextjs_explorer_get_page_summary', params: { tabId: 40 } },
      { method: 'nextjs_explorer_get_payload_hotspots', params: { tabId: 30, limit: 5 } },
      { method: 'nextjs_explorer_query_page_data', params: { tabId: 40, path: '' } },
      { method: 'nextjs_explorer_search_page_data', params: { tabId: 30, query: 'test' } },
      { method: 'nextjs_explorer_get_resource_timings', params: { tabId: 30 } },
      { method: 'nextjs_explorer_get_resource_timings', params: { tabId: 40 } },
      { method: 'nextjs_explorer_get_snapshot_diff', params: { tabId: 30 } },
      { method: 'nextjs_explorer_get_snapshot_diff', params: { tabId: 40 } },
    ];

    for (let i = 0; i < methods.length; i++) {
      ws.emitMessage({ id: `req-${i}`, ...methods[i] });
    }
    await flushMicrotasks();

    const responses = ws.sent.slice(1);
    expect(responses).toHaveLength(methods.length);
    responses.forEach((res) => {
      expect(res.ok).toBe(false);
      expect(res.error.code).toBe('TAB_NOT_SHARED');
    });
    expect(inspectTab).not.toHaveBeenCalled();
  });

  it('handles get_page_summary for both App Router and Pages Router tabs', async () => {
    const { client } = createTestClient();
    client.connect({ port: 19372 });
    const ws = FakeWebSocket.instances[0];
    await completeHandshake(ws);

    ws.emitMessage({
      id: 'app',
      method: 'nextjs_explorer_get_page_summary',
      params: { tabId: 10 },
    });
    ws.emitMessage({
      id: 'pages',
      method: 'nextjs_explorer_get_page_summary',
      params: { tabId: 20 },
    });
    await flushMicrotasks();

    const appRes = ws.sent.find((m) => m.id === 'app');
    expect(appRes.ok).toBe(true);
    expect(appRes.result).toMatchObject({
      tabId: 10,
      url: 'https://shop.example.com/products/1',
      title: 'Trail Running Shoes | Shop',
      router: ROUTER.App,
      nextVersion: '15.2.0',
      reactVersion: '19.0.0',
      buildId: 'build-app-123',
      env: 'production',
      renderingStrategy: null,
      features: { images: 2, fonts: 1, scripts: 0 },
      serverTiming: [{ name: 'edge', duration: 12.5, description: 'Edge cache' }],
      chunkSummary: {
        totalChunks: 3,
        countsByType: { Model: 2, Module: 1 },
      },
      clientModules: ['./components/AddToCart.js#AddToCart'],
    });
    expect(appRes.result.audit).toHaveProperty('score');
    expect(appRes.result.audit).toHaveProperty('findings');

    const pagesRes = ws.sent.find((m) => m.id === 'pages');
    expect(pagesRes.ok).toBe(true);
    expect(pagesRes.result).toMatchObject({
      tabId: 20,
      router: ROUTER.Pages,
      buildId: 'development',
      env: 'development',
      renderingStrategy: 'SSR',
      chunkSummary: null,
      clientModules: [],
    });
    expect(pagesRes.result.totalSizeBytes).toBeGreaterThan(2500);
  });

  it('handles get_payload_hotspots for both App Router chunks and Pages Router props', async () => {
    const { client } = createTestClient();
    client.connect({ port: 19372 });
    const ws = FakeWebSocket.instances[0];
    await completeHandshake(ws);

    ws.emitMessage({
      id: 'h-app',
      method: 'nextjs_explorer_get_payload_hotspots',
      params: { tabId: 10, limit: 2 },
    });
    ws.emitMessage({
      id: 'h-pages',
      method: 'nextjs_explorer_get_payload_hotspots',
      params: { tabId: 20, limit: 1 },
    });
    await flushMicrotasks();

    const appHotspots = ws.sent.find((m) => m.id === 'h-app');
    expect(appHotspots.ok).toBe(true);
    expect(appHotspots.result.router).toBe(ROUTER.App);
    expect(appHotspots.result.hotspots).toHaveLength(2);
    expect(appHotspots.result.hotspots[0].bytes).toBeGreaterThanOrEqual(
      appHotspots.result.hotspots[1].bytes
    );

    const pagesHotspots = ws.sent.find((m) => m.id === 'h-pages');
    expect(pagesHotspots.ok).toBe(true);
    expect(pagesHotspots.result.router).toBe(ROUTER.Pages);
    expect(pagesHotspots.result.hotspots).toHaveLength(1);
    expect(pagesHotspots.result.hotspots[0].key).toBe('article');
    expect(pagesHotspots.result.hotspots[0].path).toBe('pageProps.article');
  });

  it('handles query_page_data with resolved Flight refs, path traversal, maxDepth, and maxBytes', async () => {
    const { client } = createTestClient();
    client.connect({ port: 19372 });
    const ws = FakeWebSocket.instances[0];
    await completeHandshake(ws);

    ws.emitMessage({
      id: 'q1',
      method: 'nextjs_explorer_query_page_data',
      params: { tabId: 10, path: '0.product', viewMode: 'resolved' },
    });
    ws.emitMessage({
      id: 'q2',
      method: 'nextjs_explorer_query_page_data',
      params: { tabId: 10, path: '0.variants[1].price', viewMode: 'resolved' },
    });
    ws.emitMessage({
      id: 'q3',
      method: 'nextjs_explorer_query_page_data',
      params: { tabId: 10, path: '0.nested', viewMode: 'resolved', maxDepth: 2 },
    });
    ws.emitMessage({
      id: 'q4',
      method: 'nextjs_explorer_query_page_data',
      params: { tabId: 10, path: '0.missing', viewMode: 'resolved' },
    });
    ws.emitMessage({
      id: 'q5',
      method: 'nextjs_explorer_query_page_data',
      params: { tabId: 20, path: 'pageProps.article', maxBytes: 256 },
    });
    await flushMicrotasks();

    const q1 = ws.sent.find((m) => m.id === 'q1');
    expect(q1.ok).toBe(true);
    expect(q1.result).toMatchObject({
      tabId: 10,
      path: '0.product',
      viewMode: 'resolved',
      found: true,
      truncated: false,
      data: {
        id: 'prod-1',
        title: 'Trail Running Shoes',
        description: 'Lightweight cushioned trail shoes for rocky terrain',
      },
    });

    const q2 = ws.sent.find((m) => m.id === 'q2');
    expect(q2.result).toMatchObject({ found: true, truncated: false, data: 79 });

    const q3 = ws.sent.find((m) => m.id === 'q3');
    expect(q3.result.found).toBe(true);
    expect(q3.result.truncated).toBe(true);
    expect(q3.result.data).toEqual({ a: { b: '[Truncated]' } });

    const q4 = ws.sent.find((m) => m.id === 'q4');
    expect(q4.result).toEqual({
      tabId: 10,
      path: '0.missing',
      viewMode: 'resolved',
      found: false,
      truncated: false,
      data: null,
    });

    const q5 = ws.sent.find((m) => m.id === 'q5');
    expect(q5.result.found).toBe(true);
    expect(q5.result.truncated).toBe(true);
    expect(new TextEncoder().encode(JSON.stringify(q5.result.data)).length).toBeLessThanOrEqual(
      256
    );
  });

  it('handles search_page_data with literal, regex, scope, limit, and preview truncation', async () => {
    const { client } = createTestClient();
    client.connect({ port: 19372 });
    const ws = FakeWebSocket.instances[0];
    await completeHandshake(ws);

    ws.emitMessage({
      id: 's1',
      method: 'nextjs_explorer_search_page_data',
      params: { tabId: 10, query: '^SKU-\\d+$', scope: 'values', useRegex: true, limit: 1 },
    });
    ws.emitMessage({
      id: 's2',
      method: 'nextjs_explorer_search_page_data',
      params: { tabId: 10, query: 'longNote', scope: 'keys', useRegex: false },
    });
    ws.emitMessage({
      id: 's3',
      method: 'nextjs_explorer_search_page_data',
      params: { tabId: 10, query: '[unclosed', useRegex: true },
    });
    ws.emitMessage({
      id: 's4',
      method: 'unknown_rpc_method',
      params: {},
    });
    await flushMicrotasks();

    const s1 = ws.sent.find((m) => m.id === 's1');
    expect(s1.ok).toBe(true);
    expect(s1.result).toEqual({
      tabId: 10,
      query: '^SKU-\\d+$',
      scope: 'values',
      useRegex: true,
      viewMode: 'resolved',
      totalMatches: 2,
      offset: 0,
      hasMore: true,
      nextOffset: 1,
      matches: [
        {
          path: '0.variants.0.sku',
          key: 'sku',
          matchType: 'value',
          preview: 'SKU-1',
        },
      ],
    });

    const s2 = ws.sent.find((m) => m.id === 's2');
    expect(s2.ok).toBe(true);
    expect(s2.result.matches).toHaveLength(1);
    expect(s2.result.matches[0].matchType).toBe('key');
    expect(s2.result.matches[0].preview.length).toBeLessThanOrEqual(200);
    expect(s2.result.matches[0].preview.endsWith('...')).toBe(true);

    const s3 = ws.sent.find((m) => m.id === 's3');
    expect(s3.ok).toBe(false);
    expect(s3.error.code).toBe('INVALID_REGEX');

    const s4 = ws.sent.find((m) => m.id === 's4');
    expect(s4.ok).toBe(false);
    expect(s4.error.code).toBe('METHOD_NOT_FOUND');
  });

  it('getSharedTabsSummary returns lightweight shared non-incognito tabs without calling inspectTab', async () => {
    const { client, inspectTab } = createTestClient();

    const sharedTabs = await client.getSharedTabsSummary();

    expect(sharedTabs).toEqual([
      {
        tabId: 10,
        title: 'Shop',
        url: 'https://shop.example.com/products/1',
      },
      {
        tabId: 20,
        title: 'Blog',
        url: 'https://blog.example.com/blog/hello-world',
      },
    ]);
    expect(inspectTab).not.toHaveBeenCalled();
  });

  it('handles get_resource_timings with graceful unavailable response, category filters, limit, and optional tabId', async () => {
    const sampleResources = {
      totalCount: 5,
      totalTransferBytes: 84000,
      totalDecodedBytes: 210000,
      cachedCount: 2,
      slowCount: 2,
      maxEndTime: 1240,
      entries: [
        {
          id: 'res-1',
          url: 'https://shop.example.com/_next/static/chunks/main.js',
          pathname: '/_next/static/chunks/main.js',
          category: 'next-chunk',
          initiatorType: 'script',
          startTime: 10,
          duration: 120,
          ttfb: 20,
          transferSize: 0,
          decodedBodySize: 60000,
          cacheStatus: 'cached',
          protocol: 'h2',
          isSlow: false,
        },
        {
          id: 'res-2',
          url: 'https://shop.example.com/api/products?page=1',
          pathname: '/api/products',
          category: 'fetch',
          initiatorType: 'fetch',
          startTime: 140,
          duration: 620,
          ttfb: 480,
          transferSize: 12000,
          decodedBodySize: 40000,
          cacheStatus: 'network',
          protocol: 'h2',
          isSlow: true,
        },
        {
          id: 'res-3',
          url: 'https://shop.example.com/_next/image?url=%2Fhero.jpg',
          pathname: '/_next/image',
          category: 'next-image',
          initiatorType: 'img',
          startTime: 80,
          duration: 920,
          ttfb: 200,
          transferSize: 72000,
          decodedBodySize: 72000,
          cacheStatus: 'network',
          protocol: 'h2',
          isSlow: true,
        },
        {
          id: 'res-4',
          url: 'https://shop.example.com/_next/data/build-1/products.json',
          pathname: '/_next/data/build-1/products.json',
          category: 'next-data',
          initiatorType: 'fetch',
          startTime: 25,
          duration: 45,
          ttfb: 10,
          transferSize: 0,
          decodedBodySize: 8000,
          cacheStatus: 'cached',
          protocol: 'h2',
          isSlow: false,
        },
        {
          id: 'res-5',
          url: 'https://cdn.other.example/font.woff2',
          pathname: '/font.woff2',
          category: 'font',
          initiatorType: 'link',
          startTime: 200,
          duration: 90,
          ttfb: 30,
          transferSize: 0,
          decodedBodySize: 0,
          cacheStatus: 'opaque',
          protocol: 'h2',
          isSlow: false,
        },
      ],
    };

    const appModelWithResources = {
      data: {
        ...appRouterModel.data,
        resources: sampleResources,
      },
    };

    const { client } = createTestClient({
      inspectTab: jest.fn(async (tabId) => {
        if (tabId === 10) return { tabId: 10, model: appModelWithResources, icon: 'ok' };
        if (tabId === 20) return { tabId: 20, model: pagesRouterModel, icon: 'ok' };
        return { tabId, model: null, icon: null };
      }),
    });

    client.connect({ port: 19372 });
    const ws = FakeWebSocket.instances[0];
    await completeHandshake(ws);

    ws.emitMessage({
      id: 'missing',
      method: 'nextjs_explorer_get_resource_timings',
      params: { tabId: 20 },
    });
    ws.emitMessage({
      id: 'all-default',
      method: 'nextjs_explorer_get_resource_timings',
      params: {},
    });
    ws.emitMessage({
      id: 'next-only',
      method: 'nextjs_explorer_get_resource_timings',
      params: { tabId: 10, category: 'next', limit: 2 },
    });
    ws.emitMessage({
      id: 'fetch-only',
      method: 'nextjs_explorer_get_resource_timings',
      params: { tabId: 10, category: 'fetch' },
    });
    ws.emitMessage({
      id: 'slow-only',
      method: 'nextjs_explorer_get_resource_timings',
      params: { tabId: 10, category: 'slow' },
    });
    ws.emitMessage({
      id: 'cached-only',
      method: 'nextjs_explorer_get_resource_timings',
      params: { tabId: 10, category: 'cached' },
    });
    await flushMicrotasks();

    const missing = ws.sent.find((m) => m.id === 'missing');
    expect(missing.ok).toBe(true);
    expect(missing.result.available).toBe(false);
    expect(missing.result.tabId).toBe(20);
    expect(missing.result.reason).toMatch(/No resource timing data/i);

    const allDefault = ws.sent.find((m) => m.id === 'all-default');
    expect(allDefault.ok).toBe(true);
    expect(allDefault.result.available).toBe(true);
    expect(allDefault.result.tabId).toBe(10);
    expect(allDefault.result.category).toBe('all');
    expect(allDefault.result.limit).toBe(30);
    expect(allDefault.result.summary).toEqual({
      totalCount: 5,
      totalTransferBytes: 84000,
      totalDecodedBytes: 210000,
      cachedCount: 2,
      slowCount: 2,
      maxEndTime: 1240,
    });
    expect(allDefault.result.entries.map((e) => e.id)).toEqual([
      'res-1',
      'res-4',
      'res-3',
      'res-2',
      'res-5',
    ]);

    const nextOnly = ws.sent.find((m) => m.id === 'next-only');
    expect(nextOnly.ok).toBe(true);
    expect(nextOnly.result.matchedCount).toBe(3);
    expect(nextOnly.result.truncated).toBe(true);
    expect(nextOnly.result.entries).toHaveLength(2);
    expect(nextOnly.result.entries.every((e) => e.category.startsWith('next-'))).toBe(true);

    const fetchOnly = ws.sent.find((m) => m.id === 'fetch-only');
    expect(fetchOnly.result.entries.map((e) => e.id)).toEqual(['res-4', 'res-2']);

    // Slow category sorts slowest first
    const slowOnly = ws.sent.find((m) => m.id === 'slow-only');
    expect(slowOnly.result.entries.map((e) => e.id)).toEqual(['res-3', 'res-2']);

    const cachedOnly = ws.sent.find((m) => m.id === 'cached-only');
    expect(cachedOnly.result.entries.map((e) => e.id)).toEqual(['res-1', 'res-4']);
  });

  it('handles get_snapshot_diff returning available=false when absent and structured diff after refresh via handlers', async () => {
    const refreshedPagesModel = {
      data: {
        ...pagesRouterModel.data,
        next: {
          ...pagesRouterModel.data.next,
          data: {
            ...pagesRouterModel.data.next.data,
            props: {
              pageProps: {
                article: {
                  title: 'Hello World Updated',
                  body: 'B'.repeat(2500),
                  tags: ['nextjs', 'mcp', 'diff'],
                },
                footerBanner: { text: 'Promo' },
              },
            },
          },
        },
      },
    };

    let currentPagesModel = pagesRouterModel;

    const { client } = createTestClient({
      inspectTab: jest.fn(async (tabId) => {
        if (tabId === 10) return { tabId: 10, model: appRouterModel, icon: 'ok' };
        if (tabId === 20) return { tabId: 20, model: currentPagesModel, icon: 'ok' };
        return { tabId, model: null, icon: null };
      }),
    });

    client.connect({ port: 19372 });
    const ws = FakeWebSocket.instances[0];
    await completeHandshake(ws);

    // Before any refresh: graceful available: false
    ws.emitMessage({
      id: 'diff-empty',
      method: 'nextjs_explorer_get_snapshot_diff',
      params: { tabId: 20 },
    });
    await flushMicrotasks();

    const emptyRes = ws.sent.find((m) => m.id === 'diff-empty');
    expect(emptyRes.ok).toBe(true);
    expect(emptyRes.result).toEqual({
      available: false,
      tabId: 20,
      reason:
        'No previous snapshot recorded yet. Refresh the page in Next.js Explorer to capture a diff.',
    });

    // Simulate real extension lifecycle: initial icon click + refresh in Explorer
    await handleIconClick(
      { id: 20, incognito: false },
      {
        inspectTab: jest.fn().mockResolvedValue({ tabId: 20, model: pagesRouterModel, icon: 'ok' }),
        saveContext: jest.fn().mockResolvedValue(),
        createTab: jest.fn().mockResolvedValue({ id: 21 }),
        showToast: jest.fn(),
      }
    );

    currentPagesModel = refreshedPagesModel;
    await refreshTabData(20, {
      getTab: jest.fn().mockResolvedValue({ id: 20, incognito: false }),
      inspectTab: jest
        .fn()
        .mockResolvedValue({ tabId: 20, model: refreshedPagesModel, icon: 'ok' }),
      saveContext: jest.fn().mockResolvedValue(),
    });

    ws.emitMessage({
      id: 'diff-after',
      method: 'nextjs_explorer_get_snapshot_diff',
      params: { tabId: 20, limit: 10 },
    });
    await flushMicrotasks();

    const diffRes = ws.sent.find((m) => m.id === 'diff-after');
    expect(diffRes.ok).toBe(true);
    expect(diffRes.result.available).toBe(true);
    expect(diffRes.result.tabId).toBe(20);
    expect(diffRes.result.router).toBe(ROUTER.Pages);
    expect(diffRes.result.hasChanges).toBe(true);
    expect(diffRes.result.counts).toEqual({ added: 1, removed: 1, changed: 2 });
    expect(diffRes.result.truncated).toBe(false);
    expect(diffRes.result.items.map((item) => item.path)).toEqual(
      expect.arrayContaining([
        'pageProps.footerBanner',
        'pageProps.sidebar',
        'pageProps.article.title',
        'pageProps.article.tags',
      ])
    );
  });

  it('rejects omitted tabId with TAB_NOT_SHARED when no shared non-incognito tabs are open', async () => {
    const { client, inspectTab } = createTestClient({
      tabs: [
        { id: 40, url: 'https://secret.example.com', title: 'Private', incognito: true },
        { id: 41, url: `${EXTENSION_BASE_URL}?id=40`, incognito: false },
      ],
    });

    client.connect({ port: 19372 });
    const ws = FakeWebSocket.instances[0];
    await completeHandshake(ws);

    ws.emitMessage({ id: 'rt-none', method: 'nextjs_explorer_get_resource_timings', params: {} });
    ws.emitMessage({ id: 'diff-none', method: 'nextjs_explorer_get_snapshot_diff', params: {} });
    await flushMicrotasks();

    const rtRes = ws.sent.find((m) => m.id === 'rt-none');
    const diffRes = ws.sent.find((m) => m.id === 'diff-none');
    expect(rtRes.ok).toBe(false);
    expect(rtRes.error.code).toBe('TAB_NOT_SHARED');
    expect(diffRes.ok).toBe(false);
    expect(diffRes.error.code).toBe('TAB_NOT_SHARED');
    expect(inspectTab).not.toHaveBeenCalled();
  });

  it('redacts sensitive query parameters in URLs, blocks ReDoS regexes, and supports offset pagination', async () => {
    expect(
      redactSensitiveUrl(
        'https://shop.example.com/callback?code=oauth-secret&token=jwt123&page=2&api_key=sk_test'
      )
    ).toBe(
      'https://shop.example.com/callback?code=%5BREDACTED%5D&token=%5BREDACTED%5D&page=2&api_key=%5BREDACTED%5D'
    );
    expect(isPotentiallyUnsafeRegex('(a+)+$')).toBe(true);
    expect(isPotentiallyUnsafeRegex('((a|a))+b')).toBe(true);
    expect(isPotentiallyUnsafeRegex('(a?a?)+b')).toBe(true);
    expect(isPotentiallyUnsafeRegex('(?:foo|bar)')).toBe(false);
    expect(isPotentiallyUnsafeRegex('^SKU-\\d+$')).toBe(false);

    const sensitiveModel = {
      ...appRouterModel,
      data: {
        ...appRouterModel.data,
        page: {
          url: 'https://shop.example.com/products/1?access_token=super-secret&tab=overview',
          title: 'Product',
        },
      },
    };
    const { client } = createTestClient({
      inspectTab: jest.fn(async () => ({ tabId: 10, model: sensitiveModel, icon: 'ok' })),
    });

    client.connect({ port: 19372 });
    const ws = FakeWebSocket.instances[0];
    await completeHandshake(ws);

    ws.emitMessage({
      id: 'sum',
      method: 'nextjs_explorer_get_page_summary',
      params: { tabId: 10 },
    });
    ws.emitMessage({
      id: 'redos',
      method: 'nextjs_explorer_search_page_data',
      params: { tabId: 10, query: '(a+)+$', useRegex: true },
    });
    ws.emitMessage({
      id: 'page2',
      method: 'nextjs_explorer_search_page_data',
      params: {
        tabId: 10,
        query: '^SKU-\\d+$',
        scope: 'values',
        useRegex: true,
        limit: 1,
        offset: 1,
      },
    });
    await flushMicrotasks();

    const sumRes = ws.sent.find((m) => m.id === 'sum');
    expect(sumRes.ok).toBe(true);
    expect(sumRes.result.url).toBe(
      'https://shop.example.com/products/1?access_token=%5BREDACTED%5D&tab=overview'
    );

    const redosRes = ws.sent.find((m) => m.id === 'redos');
    expect(redosRes.ok).toBe(false);
    expect(redosRes.error.code).toBe('UNSAFE_REGEX');

    const page2Res = ws.sent.find((m) => m.id === 'page2');
    expect(page2Res.ok).toBe(true);
    expect(page2Res.result.offset).toBe(1);
    expect(page2Res.result.hasMore).toBe(false);
    expect(page2Res.result.nextOffset).toBeNull();
    expect(page2Res.result.matches).toEqual([
      {
        path: '0.variants.1.sku',
        key: 'sku',
        matchType: 'value',
        preview: 'SKU-2',
      },
    ]);
  });

  it('prevents cross-origin snapshot diff leakage, ReDoS quantifier-chain bypasses, query/relative/wss leaks, and pre-auth rogue frames', async () => {
    clearSnapshotHistory();

    // 1. ReDoS quantifier-chain, adjacent-repeat, and oversized-brace bypasses are rejected
    expect(isPotentiallyUnsafeRegex(`${'a?'.repeat(25)}b`)).toBe(true);
    expect(isPotentiallyUnsafeRegex(`${'[a-z]{1,20}'.repeat(10)}!`)).toBe(true);
    expect(isPotentiallyUnsafeRegex('[a-z]+[a-z]+!')).toBe(true);
    expect(isPotentiallyUnsafeRegex('([a-z]+)([a-z]+)!')).toBe(true);
    expect(isPotentiallyUnsafeRegex('[a-z]+\\B[a-z]+!')).toBe(true);
    expect(isPotentiallyUnsafeRegex('a{999999}')).toBe(true);
    expect(isPotentiallyUnsafeRegex('a{5,2}')).toBe(true);
    expect(isPotentiallyUnsafeRegex('-?\\d+')).toBe(false);
    expect(isPotentiallyUnsafeRegex('([a-z]+)_([a-z]+)')).toBe(false);
    expect(
      isPotentiallyUnsafeRegex('\\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\b')
    ).toBe(false);

    // 2. Redacts relative URLs, wss:// URLs, camelCase *Token/*Code, authorization/cookie/bypass, and spares benign names
    expect(
      redactSensitiveUrl(
        '/api/cb?loginToken=tok_1&recoveryCode=rec_2&authorization=Bearer+xyz&countryCode=ES&author=Ada'
      )
    ).toBe(
      '/api/cb?loginToken=%5BREDACTED%5D&recoveryCode=%5BREDACTED%5D&authorization=%5BREDACTED%5D&countryCode=ES&author=Ada'
    );
    expect(
      redactSensitiveUrl(
        'wss://realtime.example.com/ws?magicToken=mag_1&x-vercel-protection-bypass=byp_2&keyword=nextjs'
      )
    ).toBe(
      'wss://realtime.example.com/ws?magicToken=%5BREDACTED%5D&x-vercel-protection-bypass=%5BREDACTED%5D&keyword=nextjs'
    );

    // 3. Cross-origin snapshot diff isolation across navigation on the same tabId
    const originAV1 = {
      data: {
        ...pagesRouterModel.data,
        next: {
          ...pagesRouterModel.data.next,
          data: {
            page: '/internal',
            query: { slug: 'v1' },
            buildId: 'b1',
            props: { pageProps: { internalSecretProp: 'CORP_SECRET_V1' } },
          },
        },
        page: { url: 'https://internal.corp.example/admin', title: 'Internal' },
      },
    };
    const originAV2 = {
      data: {
        ...originAV1.data,
        next: {
          ...originAV1.data.next,
          data: {
            ...originAV1.data.next.data,
            props: { pageProps: { internalSecretProp: 'CORP_SECRET_V2' } },
          },
        },
      },
    };
    const originB = {
      data: {
        next: {
          router: ROUTER.Pages,
          isAppRouter: false,
          v: '14.2.5',
          data: {
            page: '/callback',
            query: { loginToken: 'SECRET_QUERY_TOKEN', countryCode: 'CAT' },
            buildId: 'b2',
          },
        },
        react: { v: '18.3.1' },
        page: {
          url: 'https://public-demo.example.org/callback?loginToken=SECRET_QUERY_TOKEN',
          title: 'X'.repeat(600),
        },
      },
    };

    await handleIconClick(
      { id: 30, incognito: false },
      {
        inspectTab: jest.fn().mockResolvedValue({ tabId: 30, model: originAV1, icon: 'ok' }),
        saveContext: jest.fn().mockResolvedValue(),
        createTab: jest.fn().mockResolvedValue({ id: 31 }),
        showToast: jest.fn(),
      }
    );
    await refreshTabData(30, {
      getTab: jest.fn().mockResolvedValue({ id: 30, incognito: false }),
      inspectTab: jest.fn().mockResolvedValue({ tabId: 30, model: originAV2, icon: 'ok' }),
      saveContext: jest.fn().mockResolvedValue(),
    });
    // Now tab 30 navigates to Origin B and user refreshes Explorer on Origin B
    await refreshTabData(30, {
      getTab: jest.fn().mockResolvedValue({ id: 30, incognito: false }),
      inspectTab: jest.fn().mockResolvedValue({ tabId: 30, model: originB, icon: 'ok' }),
      saveContext: jest.fn().mockResolvedValue(),
    });

    const { client } = createTestClient({
      tabs: [
        { id: 31, url: `${EXTENSION_BASE_URL}?id=30`, incognito: false },
        {
          id: 30,
          url: 'https://public-demo.example.org/callback?loginToken=SECRET_QUERY_TOKEN',
          title: 'Public',
          active: true,
          incognito: false,
        },
      ],
      getAuthorizedOrigin: jest.fn().mockResolvedValue('https://public-demo.example.org'),
      inspectTab: jest.fn(async () => ({ tabId: 30, model: originB, icon: 'ok' })),
    });

    // 4. Rogue local listener sending oversized pre-auth frame immediately disables reconnects
    client.connect({ port: 19372 });
    const rogueWs = FakeWebSocket.instances[0];
    rogueWs.emitOpen();
    rogueWs.emitMessage('x'.repeat(5000));
    expect(client.getStatus()).toMatchObject({
      status: MCP_STATUS.DISCONNECTED,
      enabled: false,
    });
    expect(rogueWs.closeArgs?.code).toBe(MCP_CLOSE_CODE_PROTOCOL_ERROR);

    // Reconnect to legitimate server
    client.connect({ port: 19372 });
    const ws = FakeWebSocket.instances[1];
    await completeHandshake(ws);

    // Cross-origin snapshot history must NOT be exposed on Origin B
    ws.emitMessage({
      id: 'diff-cross-origin',
      method: 'nextjs_explorer_get_snapshot_diff',
      params: { tabId: 30 },
    });
    // Fallback __NEXT_DATA__ (without .props) must redact sensitive query params in query_page_data & search_page_data
    ws.emitMessage({
      id: 'query-fallback',
      method: 'nextjs_explorer_query_page_data',
      params: { tabId: 30, path: 'query' },
    });
    ws.emitMessage({
      id: 'rt-trunc',
      method: 'nextjs_explorer_get_resource_timings',
      params: { tabId: 30 },
    });
    await flushMicrotasks();

    const diffCross = ws.sent.find((m) => m.id === 'diff-cross-origin');
    expect(diffCross.ok).toBe(true);
    expect(diffCross.result.available).toBe(false);
    expect(JSON.stringify(diffCross.result)).not.toContain('CORP_SECRET');

    const queryFallback = ws.sent.find((m) => m.id === 'query-fallback');
    expect(queryFallback.ok).toBe(true);
    expect(queryFallback.result.data).toEqual({
      loginToken: '[REDACTED]',
      countryCode: 'CAT',
    });

    const rtTrunc = ws.sent.find((m) => m.id === 'rt-trunc');
    expect(rtTrunc.ok).toBe(true);
    expect(rtTrunc.result.title.length).toBeLessThanOrEqual(256);
    expect(rtTrunc.result.url).not.toContain('SECRET_QUERY_TOKEN');
  });

  it('serves compact RSC chunk graph with duplicateProps and optional Mermaid for App Router, and available: false for Pages Router', async () => {
    const sharedPayload = { catalog: 'A'.repeat(1400) };
    const appGraphModel = {
      data: {
        page: {
          url: 'https://shop.example.com/products?token=secret123',
          title: 'Products',
        },
        next: {
          router: ROUTER.App,
          isAppRouter: true,
          data: [
            {
              type: 'Instance',
              key: '1',
              content: ['components/Header.tsx', ['static/chunks/header.js'], 'Header'],
            },
            {
              type: 'Instance',
              key: '2',
              content: ['components/Footer.tsx', ['static/chunks/footer.js'], 'Footer'],
            },
            {
              type: 'Data',
              key: '0',
              content: [
                '$',
                'main',
                null,
                {
                  children: [
                    ['$', '$L1', null, { config: sharedPayload }],
                    ['$', '$L2', null, { config: sharedPayload }],
                  ],
                },
              ],
            },
          ],
        },
      },
    };

    const { client } = createTestClient({
      inspectTab: jest.fn(async (tabId) => {
        if (tabId === 10) return { tabId: 10, model: appGraphModel, icon: 'ok' };
        if (tabId === 20) return { tabId: 20, model: pagesRouterModel, icon: 'ok' };
        return { tabId, model: null, icon: null };
      }),
    });

    client.connect({ port: 19372 });
    const ws = FakeWebSocket.instances[0];
    await completeHandshake(ws);

    ws.emitMessage({
      id: 'cg-app',
      method: 'nextjs_explorer_get_chunk_graph',
      params: { tabId: 10, view: 'focus', limit: 20, includeMermaid: true },
    });
    ws.emitMessage({
      id: 'cg-pages',
      method: 'nextjs_explorer_get_chunk_graph',
      params: { tabId: 20 },
    });
    await flushMicrotasks();

    const appRes = ws.sent.find((m) => m.id === 'cg-app');
    expect(appRes.ok).toBe(true);
    expect(appRes.result.available).toBe(true);
    expect(appRes.result.tabId).toBe(10);
    expect(appRes.result.router).toBe(ROUTER.App);
    expect(appRes.result.url).not.toContain('secret123');
    expect(appRes.result.summary.totalPayloadBytes).toBeGreaterThan(0);
    expect(appRes.result.nodes.length).toBeGreaterThan(0);
    appRes.result.nodes.forEach((n) => {
      expect(n.payload).toBeUndefined();
      expect(n.content).toBeUndefined();
    });
    expect(appRes.result.duplicateProps).toHaveLength(1);
    expect(appRes.result.duplicateProps[0].crossComponent).toBe(true);
    expect(appRes.result.duplicateSummary.groupCount).toBe(1);
    expect(appRes.result.mermaid).toMatch(/^flowchart LR\n/);

    const pagesRes = ws.sent.find((m) => m.id === 'cg-pages');
    expect(pagesRes.ok).toBe(true);
    expect(pagesRes.result.available).toBe(false);
    expect(pagesRes.result.tabId).toBe(20);
    expect(pagesRes.result.router).toBe(ROUTER.Pages);

    // Sliced limit applies to Mermaid output and oversized chunk keys are bounded
    const longKey = 'K'.repeat(400);
    const boundedModel = {
      data: {
        page: { url: 'https://shop.example.com/bounded', title: 'Bounded' },
        next: {
          router: ROUTER.App,
          isAppRouter: true,
          data: [
            { type: 'Data', key: longKey, content: ['$', 'main', null, { children: '$2' }] },
            { type: 'Data', key: '2', content: { label: 'SecondNode' } },
          ],
        },
      },
    };
    const { client: boundedClient } = createTestClient({
      inspectTab: jest.fn(async () => ({ tabId: 10, model: boundedModel, icon: 'ok' })),
    });
    boundedClient.connect({ port: 19372 });
    const boundedWs = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
    await completeHandshake(boundedWs);

    boundedWs.emitMessage({
      id: 'cg-bounded',
      method: 'nextjs_explorer_get_chunk_graph',
      params: { tabId: 10, view: 'all', limit: 1, includeMermaid: true },
    });
    await flushMicrotasks();

    const boundedRes = boundedWs.sent.find((m) => m.id === 'cg-bounded');
    expect(boundedRes.ok).toBe(true);
    expect(boundedRes.result.nodes).toHaveLength(1);
    expect(boundedRes.result.nodes[0].key.length).toBeLessThanOrEqual(256);
    expect(boundedRes.result.mermaid).not.toContain('SecondNode');
  });
});
