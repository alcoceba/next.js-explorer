import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import { WebSocket } from 'ws';
import {
  BRIDGE_CLIENT_ID,
  BRIDGE_PROTOCOL_VERSION,
  BRIDGE_WS_PATH,
  CLOSE_CODE_PROTOCOL_ERROR,
  CLOSE_CODE_REPLACED,
  IPC_HEADER_NAME,
  IPC_HEADER_VALUE,
  IPC_HEALTH_PATH,
  IPC_RPC_PATH,
  LOOPBACK_HOST,
  OFFICIAL_CHROME_EXTENSION_ORIGIN,
  createAutoBridge,
  createBridgeServer,
  isAllowedExtensionOrigin,
  isAllowedHost,
  sanitizeLogValue,
} from './bridgeServer.js';

const FIREFOX_TEST_ORIGIN = 'moz-extension://304632f1-cf1f-4def-a413-b594a1b08205';

function openClient(port, { path: wsPath = BRIDGE_WS_PATH, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://${LOOPBACK_HOST}:${port}${wsPath}`, {
      headers: {
        Origin: OFFICIAL_CHROME_EXTENSION_ORIGIN,
        ...headers,
      },
    });
    const messages = [];
    const waiters = [];

    ws.on('message', (data) => {
      const parsed = JSON.parse(data.toString('utf8'));
      if (waiters.length > 0) {
        waiters.shift()(parsed);
      } else {
        messages.push(parsed);
      }
    });

    ws._nextMessage = () =>
      new Promise((res, rej) => {
        if (messages.length > 0) {
          res(messages.shift());
          return;
        }
        waiters.push(res);
        ws.once('error', rej);
      });

    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

function waitForClose(ws) {
  return new Promise((resolve) => {
    if (ws.readyState === WebSocket.CLOSED) {
      resolve({ code: ws.closeCode ?? null, reason: '' });
      return;
    }
    ws.once('close', (code, reasonBuf) => {
      resolve({ code, reason: reasonBuf.toString('utf8') });
    });
  });
}

async function connectExtensionClient(port, meta = {}) {
  const ws = await openClient(port, {
    headers: {
      Origin: meta.origin ?? OFFICIAL_CHROME_EXTENSION_ORIGIN,
    },
  });

  ws.send(
    JSON.stringify({
      type: 'hello',
      client: BRIDGE_CLIENT_ID,
      version: BRIDGE_PROTOCOL_VERSION,
      extensionVersion: meta.extensionVersion ?? '2.1.0',
      browser: meta.browser ?? 'chrome',
    })
  );

  const welcome = await ws._nextMessage();
  assert.equal(welcome.type, 'welcome');
  assert.equal(welcome.ok, true);
  assert.equal(welcome.version, BRIDGE_PROTOCOL_VERSION);
  return ws;
}

function httpRawRequest({ port, method = 'GET', path = '/', headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: LOOPBACK_HOST,
        port,
        method,
        path,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

describe('bridgeServer helpers', () => {
  it('requires valid browser extension Origins (Chrome, Firefox, Safari) and blocks websites or missing Origins', () => {
    assert.equal(isAllowedExtensionOrigin(OFFICIAL_CHROME_EXTENSION_ORIGIN), true);
    assert.equal(isAllowedExtensionOrigin('chrome-extension://abcdefghijklmnopabcdefghijklmnop'), true);
    assert.equal(isAllowedExtensionOrigin(FIREFOX_TEST_ORIGIN), true);
    assert.equal(
      isAllowedExtensionOrigin('safari-web-extension://304632f1-cf1f-4def-a413-b594a1b08205'),
      true
    );

    // Missing, web, null, or malformed origins MUST be rejected
    assert.equal(isAllowedExtensionOrigin(undefined), false);
    assert.equal(isAllowedExtensionOrigin(''), false);
    assert.equal(isAllowedExtensionOrigin('null'), false);
    assert.equal(isAllowedExtensionOrigin('https://evil.example'), false);
    assert.equal(isAllowedExtensionOrigin('http://localhost:3000'), false);
    assert.equal(isAllowedExtensionOrigin('chrome-extension://short'), false);
    assert.equal(isAllowedExtensionOrigin('chrome-extension://evil.com/path'), false);
    assert.equal(isAllowedExtensionOrigin('moz-extension://not-a-uuid'), false);

    // Explicit allowlist narrows to exact origins
    assert.equal(
      isAllowedExtensionOrigin(OFFICIAL_CHROME_EXTENSION_ORIGIN, [OFFICIAL_CHROME_EXTENSION_ORIGIN]),
      true
    );
    assert.equal(
      isAllowedExtensionOrigin(FIREFOX_TEST_ORIGIN, [OFFICIAL_CHROME_EXTENSION_ORIGIN]),
      false
    );
  });

  it('validates Host headers strictly (fail-closed) against the bound loopback port and sanitizes C0/C1 logs', () => {
    assert.equal(isAllowedHost('127.0.0.1:19372', 19372), true);
    assert.equal(isAllowedHost('localhost:19372', 19372), true);
    assert.equal(isAllowedHost('[::1]:19372', 19372), true);
    assert.equal(isAllowedHost('', 19372), false);
    assert.equal(isAllowedHost(undefined, 19372), false);
    assert.equal(isAllowedHost(null, 19372), false);
    assert.equal(isAllowedHost('127.0.0.1:9999', 19372), false);
    assert.equal(isAllowedHost('evil.example:19372', 19372), false);
    assert.equal(isAllowedHost('127.0.0.1.evil.com:19372', 19372), false);
    assert.equal(sanitizeLogValue('evil\x1b[31m\x9b31m\r\nfake-log'), 'evil[31m31mfake-log');
  });
});

describe('createBridgeServer (zero-token v3)', () => {
  it('binds strictly on 127.0.0.1 and completes v3 hello/welcome handshake and JSON-RPC round trips', async () => {
    const bridge = createBridgeServer({ port: 0, heartbeatIntervalMs: 0 });
    const { host, port } = await bridge.start();
    assert.equal(host, '127.0.0.1');
    assert.ok(port > 0);
    assert.equal(bridge.isConnected(), false);

    let ws;
    try {
      await assert.rejects(
        () => bridge.request('nextjs_explorer_list_tabs', {}),
        (err) => {
          assert.equal(err.code, 'EXTENSION_NOT_CONNECTED');
          assert.match(err.message, /Local MCP Bridge/);
          return true;
        }
      );

      ws = await connectExtensionClient(port, {
        origin: FIREFOX_TEST_ORIGIN,
        extensionVersion: '2.1.0',
        browser: 'firefox',
      });

      assert.equal(bridge.isConnected(), true);
      const info = bridge.getClientInfo();
      assert.equal(info.browser, 'firefox');
      assert.equal(info.extensionVersion, '2.1.0');
      assert.equal(info.origin, FIREFOX_TEST_ORIGIN);

      ws.on('message', (raw) => {
        const req = JSON.parse(raw.toString('utf8'));
        if (req.method === 'nextjs_explorer_get_page_summary') {
          ws.send(
            JSON.stringify({
              id: req.id,
              ok: true,
              result: { tabId: req.params.tabId, router: 'app', totalSizeBytes: 4096 },
            })
          );
        } else if (req.method === 'failing_method') {
          ws.send(
            JSON.stringify({
              id: req.id,
              ok: false,
              error: { code: 'TAB_NOT_FOUND', message: 'Tab 99 is not shared.' },
            })
          );
        }
      });

      const summary = await bridge.request('nextjs_explorer_get_page_summary', { tabId: 7 });
      assert.deepEqual(summary, { tabId: 7, router: 'app', totalSizeBytes: 4096 });

      await assert.rejects(
        () => bridge.request('failing_method', { tabId: 99 }),
        (err) => {
          assert.equal(err.code, 'TAB_NOT_FOUND');
          assert.equal(err.message, 'Tab 99 is not shared.');
          return true;
        }
      );
    } finally {
      ws?.terminate();
      await bridge.close();
    }
  });

  it('blocks websites, DNS rebinding, missing Origin, unknown paths, bad hello, and oversized pre-hello frames', async () => {
    const bridge = createBridgeServer({
      port: 0,
      helloTimeoutMs: 120,
      maxPreHelloPayloadBytes: 512,
      heartbeatIntervalMs: 0,
    });
    const { port } = await bridge.start();

    try {
      // Missing Origin rejected pre-upgrade with HTTP 403
      await assert.rejects(
        () =>
          new Promise((resolve, reject) => {
            const ws = new WebSocket(`ws://${LOOPBACK_HOST}:${port}${BRIDGE_WS_PATH}`);
            ws.once('open', () => resolve(ws));
            ws.once('error', reject);
          }),
        /403/
      );

      // Web Origin (CSWSH) rejected with HTTP 403
      await assert.rejects(
        () => openClient(port, { headers: { Origin: 'https://evil.example' } }),
        /403/
      );

      // Disallowed Host (DNS rebinding) rejected with HTTP 403
      await assert.rejects(
        () => openClient(port, { headers: { Host: `evil.example:${port}` } }),
        /403/
      );

      // Disallowed path rejected with HTTP 404
      await assert.rejects(() => openClient(port, { path: '/unknown' }), /404/);

      // Invalid hello payload closed with 4400
      const badHello = await openClient(port);
      const badClose = waitForClose(badHello);
      badHello.send(JSON.stringify({ type: 'auth', token: 'legacy' }));
      assert.equal((await badClose).code, CLOSE_CODE_PROTOCOL_ERROR);

      // Oversized pre-hello payload rejected at WS layer with 1009
      const bigWs = await openClient(port);
      const bigClose = waitForClose(bigWs);
      bigWs.send('x'.repeat(1024));
      assert.equal((await bigClose).code, 1009);

      // Idle connection closed after helloTimeoutMs
      const idleWs = await openClient(port);
      assert.equal((await waitForClose(idleWs)).code, CLOSE_CODE_PROTOCOL_ERROR);

      // Browser-origin or missing-IPC-header HTTP requests to /rpc and /health are rejected with 403
      const corsRpc = await httpRawRequest({
        port,
        method: 'POST',
        path: IPC_RPC_PATH,
        headers: {
          Host: `${LOOPBACK_HOST}:${port}`,
          Origin: 'https://evil.example',
          [IPC_HEADER_NAME]: IPC_HEADER_VALUE,
        },
        body: JSON.stringify({ method: 'nextjs_explorer_list_tabs', params: {} }),
      });
      assert.equal(corsRpc.statusCode, 403);

      const noHeaderHealth = await httpRawRequest({
        port,
        method: 'GET',
        path: IPC_HEALTH_PATH,
        headers: { Host: `${LOOPBACK_HOST}:${port}` },
      });
      assert.equal(noHeaderHealth.statusCode, 403);

      const dnsRebindHealth = await httpRawRequest({
        port,
        method: 'GET',
        path: IPC_HEALTH_PATH,
        headers: {
          Host: `rebind.evil:${port}`,
          [IPC_HEADER_NAME]: IPC_HEADER_VALUE,
        },
      });
      assert.equal(dnsRebindHealth.statusCode, 403);
    } finally {
      await bridge.close();
    }
  });

  it('sends MV3 keepalive pings, caps concurrent RPCs, and replaces stale sessions with 4409', async () => {
    const bridge = createBridgeServer({
      port: 0,
      heartbeatIntervalMs: 60,
      heartbeatTimeoutMs: 500,
      maxPendingRequests: 2,
      requestTimeoutMs: 5000,
    });
    const { port } = await bridge.start();

    let ws1;
    let ws2;
    try {
      ws1 = await connectExtensionClient(port, { browser: 'chrome' });

      // Receives periodic ping frames to keep MV3 service workers alive
      const ping = await ws1._nextMessage();
      assert.equal(ping.type, 'ping');
      ws1.send(JSON.stringify({ type: 'pong', ts: ping.ts }));

      // Caps concurrent pending requests
      const p1 = bridge.request('hold_1', {});
      const p2 = bridge.request('hold_2', {});
      await assert.rejects(
        () => bridge.request('hold_3', {}),
        (err) => {
          assert.equal(err.code, 'TOO_MANY_REQUESTS');
          return true;
        }
      );
      p1.catch(() => {});
      p2.catch(() => {});

      // Reconnecting from the same extension origin cleanly replaces old session with 4409
      const ws1Closed = waitForClose(ws1);
      ws2 = await connectExtensionClient(port, {
        browser: 'chrome',
        origin: OFFICIAL_CHROME_EXTENSION_ORIGIN,
      });
      assert.equal((await ws1Closed).code, CLOSE_CODE_REPLACED);
      assert.equal(bridge.getClientInfo().browser, 'chrome');
    } finally {
      ws1?.terminate();
      ws2?.terminate();
      await bridge.close();
    }
  });

  it('coexists simultaneously with Chrome and Firefox, fans out list_tabs, routes by tabId, and disambiguates duplicate tabIds via browser', async () => {
    const bridge = createBridgeServer({
      port: 0,
      heartbeatIntervalMs: 0,
      requestTimeoutMs: 5000,
    });
    const { port } = await bridge.start();

    let chromeWs;
    let firefoxWs;
    let failFirefoxList = false;

    try {
      chromeWs = await connectExtensionClient(port, {
        browser: 'chrome',
        origin: OFFICIAL_CHROME_EXTENSION_ORIGIN,
      });
      firefoxWs = await connectExtensionClient(port, {
        browser: 'firefox',
        origin: FIREFOX_TEST_ORIGIN,
      });

      assert.equal(bridge.isConnected(), true);
      assert.equal(bridge.getConnectedClients().length, 2);

      const healthRes = await httpRawRequest({
        port,
        method: 'GET',
        path: IPC_HEALTH_PATH,
        headers: {
          Host: `${LOOPBACK_HOST}:${port}`,
          [IPC_HEADER_NAME]: IPC_HEADER_VALUE,
        },
      });
      assert.equal(healthRes.statusCode, 200);
      const healthJson = JSON.parse(healthRes.body);
      assert.deepEqual(healthJson.connectedBrowsers.sort(), ['chrome', 'firefox']);

      chromeWs.on('message', (raw) => {
        const msg = JSON.parse(raw.toString('utf8'));
        if (!msg.id) return;
        if (msg.method === 'nextjs_explorer_list_tabs') {
          chromeWs.send(
            JSON.stringify({
              id: msg.id,
              ok: true,
              result: [
                { tabId: 10, url: 'https://chrome-only.example' },
                { tabId: 42, url: 'https://shared-id-chrome.example' },
              ],
            })
          );
          return;
        }
        chromeWs.send(
          JSON.stringify({
            id: msg.id,
            ok: true,
            result: { from: 'chrome', tabId: msg.params.tabId },
          })
        );
      });

      firefoxWs.on('message', (raw) => {
        const msg = JSON.parse(raw.toString('utf8'));
        if (!msg.id) return;
        if (msg.method === 'nextjs_explorer_list_tabs') {
          if (failFirefoxList) {
            firefoxWs.send(
              JSON.stringify({
                id: msg.id,
                ok: false,
                error: { code: 'TEMP_FAIL', message: 'Firefox busy' },
              })
            );
            return;
          }
          firefoxWs.send(
            JSON.stringify({
              id: msg.id,
              ok: true,
              result: [
                { tabId: 20, url: 'https://firefox-only.example' },
                { tabId: 42, url: 'https://shared-id-firefox.example' },
              ],
            })
          );
          return;
        }
        firefoxWs.send(
          JSON.stringify({
            id: msg.id,
            ok: true,
            result: { from: 'firefox', tabId: msg.params.tabId },
          })
        );
      });

      // Fan-out merges tabs from both browsers and tags each with browser
      const tabs = await bridge.request('nextjs_explorer_list_tabs', {});
      assert.equal(tabs.length, 4);
      assert.equal(tabs.find((t) => t.tabId === 10)?.browser, 'chrome');
      assert.equal(tabs.find((t) => t.tabId === 20)?.browser, 'firefox');

      // Unique tabIds auto-route to the owning browser
      const chromeRes = await bridge.request('nextjs_explorer_get_page_summary', { tabId: 10 });
      assert.deepEqual(chromeRes, { from: 'chrome', tabId: 10 });

      const firefoxRes = await bridge.request('nextjs_explorer_get_page_summary', { tabId: 20 });
      assert.deepEqual(firefoxRes, { from: 'firefox', tabId: 20 });

      // Ambiguous tabId (42 in both Chrome & Firefox) rejects without browser param
      await assert.rejects(
        () => bridge.request('nextjs_explorer_get_page_summary', { tabId: 42 }),
        (err) => {
          assert.equal(err.code, 'AMBIGUOUS_TAB_ID');
          return true;
        }
      );

      // Passing browser disambiguates cleanly
      const disambiguated = await bridge.request('nextjs_explorer_get_page_summary', {
        tabId: 42,
        browser: 'firefox',
      });
      assert.deepEqual(disambiguated, { from: 'firefox', tabId: 42 });

      // Partial failure during list_tabs fan-out still returns healthy browser tabs
      failFirefoxList = true;
      const partialTabs = await bridge.request('nextjs_explorer_list_tabs', {});
      assert.equal(partialTabs.length, 2);
      assert.equal(partialTabs[0].browser, 'chrome');

      // Reconnecting Chrome from the same origin closes old Chrome with 4409 while Firefox stays open & routable
      const oldChromeClosed = waitForClose(chromeWs);
      const chromeWs2 = await connectExtensionClient(port, {
        browser: 'chrome',
        origin: OFFICIAL_CHROME_EXTENSION_ORIGIN,
      });
      assert.equal((await oldChromeClosed).code, CLOSE_CODE_REPLACED);
      assert.equal(bridge.getConnectedClients().length, 2);
      const ffStillAlive = await bridge.request('nextjs_explorer_get_page_summary', {
        tabId: 20,
        browser: 'firefox',
      });
      assert.deepEqual(ffStillAlive, { from: 'firefox', tabId: 20 });

      // Requesting an unconnected browser rejects with BROWSER_NOT_CONNECTED
      await assert.rejects(
        () => bridge.request('nextjs_explorer_get_page_summary', { tabId: 10, browser: 'safari' }),
        (err) => {
          assert.equal(err.code, 'BROWSER_NOT_CONNECTED');
          return true;
        }
      );

      // Two same-family ('chrome') origins route by tabOwnership even when browser='chrome' is passed
      const secondChromeOrigin = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
      const chromeWs3 = await connectExtensionClient(port, {
        browser: 'chrome',
        origin: secondChromeOrigin,
      });
      chromeWs2.on('message', (raw) => {
        const msg = JSON.parse(raw.toString('utf8'));
        if (!msg.id) return;
        if (msg.method === 'nextjs_explorer_list_tabs') {
          chromeWs2.send(JSON.stringify({ id: msg.id, ok: true, result: [{ tabId: 101 }] }));
          return;
        }
        chromeWs2.send(
          JSON.stringify({ id: msg.id, ok: true, result: { from: 'chrome-1', tabId: msg.params.tabId } })
        );
      });
      chromeWs3.on('message', (raw) => {
        const msg = JSON.parse(raw.toString('utf8'));
        if (!msg.id) return;
        if (msg.method === 'nextjs_explorer_list_tabs') {
          chromeWs3.send(JSON.stringify({ id: msg.id, ok: true, result: [{ tabId: 202 }] }));
          return;
        }
        chromeWs3.send(
          JSON.stringify({ id: msg.id, ok: true, result: { from: 'chrome-2', tabId: msg.params.tabId } })
        );
      });

      await bridge.request('nextjs_explorer_list_tabs', { browser: 'chrome' });
      const secondChromeRes = await bridge.request('nextjs_explorer_get_page_summary', {
        tabId: 202,
        browser: 'chrome',
      });
      assert.deepEqual(secondChromeRes, { from: 'chrome-2', tabId: 202 });

      chromeWs2.terminate();
      chromeWs3.terminate();
    } finally {
      chromeWs?.terminate();
      firefoxWs?.terminate();
      await bridge.close();
    }
  });
});

describe('createAutoBridge multi-IDE Leader/Follower mode', () => {
  it('shares one extension connection across Leader and Follower instances and promotes Follower when Leader exits', async () => {
    const leaderBridge = createAutoBridge({ port: 0, failoverWaitMs: 1500 });
    const startedLeader = await leaderBridge.start();
    assert.equal(startedLeader.mode, 'leader');

    const followerBridge = createAutoBridge({ port: startedLeader.port, failoverWaitMs: 1500 });
    const startedFollower = await followerBridge.start();
    assert.equal(startedFollower.mode, 'follower');

    const attachMockResponder = async () => {
      const ws = await connectExtensionClient(startedLeader.port);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString('utf8'));
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', ts: msg.ts }));
          return;
        }
        if (msg.id) {
          ws.send(
            JSON.stringify({
              id: msg.id,
              ok: true,
              result: { method: msg.method, tabId: msg.params?.tabId ?? 1 },
            })
          );
        }
      });
      return ws;
    };

    let extWs = await attachMockResponder();
    try {
      // Both Leader (IDE 1) and Follower (IDE 2) invoke tools simultaneously with zero EADDRINUSE
      const [res1, res2] = await Promise.all([
        leaderBridge.request('nextjs_explorer_list_tabs', { tabId: 10 }),
        followerBridge.request('nextjs_explorer_get_page_summary', { tabId: 20 }),
      ]);
      assert.deepEqual(res1, { method: 'nextjs_explorer_list_tabs', tabId: 10 });
      assert.deepEqual(res2, { method: 'nextjs_explorer_get_page_summary', tabId: 20 });

      // Close Leader (IDE 1 exits) -> Follower promotes to Leader and serves after extension reconnects
      extWs.terminate();
      await leaderBridge.close();

      const failoverPromise = followerBridge.request('nextjs_explorer_list_tabs', { tabId: 30 });
      await new Promise((resolve) => setTimeout(resolve, 100));
      extWs = await attachMockResponder();

      const resAfterFailover = await failoverPromise;
      assert.equal(followerBridge.getMode(), 'leader');
      assert.deepEqual(resAfterFailover, { method: 'nextjs_explorer_list_tabs', tabId: 30 });
    } finally {
      extWs?.terminate();
      await leaderBridge.close();
      await followerBridge.close();
    }
  });
});
