import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { WebSocket } from 'ws';
import {
  isValidAuthToken,
  loadOrCreateAuthToken,
  resolveAuthTokenPath,
  rotateAuthToken,
} from './authToken.js';
import {
  AUTH_PROTOCOL_VERSION,
  CLOSE_CODE_RATE_LIMITED,
  CLOSE_CODE_REPLACED,
  CLOSE_CODE_UNAUTHORIZED,
  LOOPBACK_HOST,
  computeClientAuthHmac,
  computeServerAuthHmac,
  createBridgeServer,
  generateNonce,
  generateToken,
  isAllowedHost,
  isAllowedOrigin,
  sanitizeLogValue,
  tokensEqual,
} from './bridgeServer.js';
import { removeSessionFile, resolveSessionFilePath, writeSessionFile } from './sessionFile.js';

function openClient(port, options = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://${LOOPBACK_HOST}:${port}`, options);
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

async function connectAuthenticatedClient(port, token, meta = {}) {
  const ws = await openClient(port, meta.wsOptions);
  const challenge = await ws._nextMessage();
  assert.equal(challenge.type, 'auth_challenge');
  assert.equal(challenge.version, AUTH_PROTOCOL_VERSION);
  assert.match(challenge.serverNonce, /^[0-9a-f]{64}$/);

  const clientNonce = generateNonce();
  const hmac = computeClientAuthHmac(token, challenge.serverNonce, clientNonce);

  ws.send(
    JSON.stringify({
      type: 'auth_response',
      version: AUTH_PROTOCOL_VERSION,
      clientNonce,
      hmac,
      extensionVersion: meta.extensionVersion ?? '2.3.0',
      browser: meta.browser ?? 'chrome',
    })
  );

  const ack = await ws._nextMessage();
  assert.equal(ack.type, 'auth_ok');
  assert.equal(ack.ok, true);
  assert.equal(ack.version, AUTH_PROTOCOL_VERSION);
  assert.equal(ack.serverHmac, computeServerAuthHmac(token, clientNonce, challenge.serverNonce));
  return ws;
}

describe('bridgeServer helpers', () => {
  it('generates 32-byte hex session tokens and validates token format', () => {
    const t1 = generateToken();
    const t2 = generateToken();
    assert.match(t1, /^[0-9a-f]{64}$/);
    assert.match(t2, /^[0-9a-f]{64}$/);
    assert.notEqual(t1, t2);
    assert.equal(isValidAuthToken(t1), true);
    assert.equal(isValidAuthToken('short'), false);
    assert.equal(isValidAuthToken('bad;shell$(injection)token123'), false);
  });

  it('compares tokens in constant time without length leakage and rejects invalid inputs', () => {
    const token = generateToken();
    assert.equal(tokensEqual(token, token), true);
    assert.equal(tokensEqual(`${token.slice(0, -1)}0`, token), false);
    assert.equal(tokensEqual('short', token), false);
    assert.equal(tokensEqual('', ''), false);
    assert.equal(tokensEqual(null, token), false);
    assert.equal(tokensEqual(undefined, token), false);
  });

  it('allows extension or empty origins and blocks web page origins', () => {
    assert.equal(isAllowedOrigin(undefined), true);
    assert.equal(isAllowedOrigin(''), true);
    assert.equal(isAllowedOrigin('chrome-extension://abcdefghijklmnop'), true);
    assert.equal(isAllowedOrigin('moz-extension://1234-5678'), true);
    assert.equal(isAllowedOrigin('safari-web-extension://uuid'), true);
    assert.equal(isAllowedOrigin('https://evil.example'), false);
    assert.equal(isAllowedOrigin('http://localhost:3000'), false);
  });

  it('validates Host headers strictly (fail-closed) against the bound loopback port and sanitizes logs', () => {
    assert.equal(isAllowedHost('127.0.0.1:19372', 19372), true);
    assert.equal(isAllowedHost('localhost:19372', 19372), true);
    assert.equal(isAllowedHost('[::1]:19372', 19372), true);
    assert.equal(isAllowedHost('', 19372), false);
    assert.equal(isAllowedHost(undefined, 19372), false);
    assert.equal(isAllowedHost(null, 19372), false);
    assert.equal(isAllowedHost('127.0.0.1:9999', 19372), false);
    assert.equal(isAllowedHost('evil.example:19372', 19372), false);
    assert.equal(isAllowedHost('127.0.0.1.evil.com:19372', 19372), false);
    assert.equal(sanitizeLogValue('evil\x1b[31m\r\nfake-log'), 'evil[31mfake-log');
  });
});

describe('authToken & sessionFile', () => {
  it('creates, persists, and rotates a 0600 auth token inside a 0700 directory and refuses symlinks', async () => {
    const tmpBase = await mkdtemp(path.join(os.tmpdir(), 'nextjs-explorer-mcp-auth-'));
    const sessionDir = path.join(tmpBase, '.nextjs-explorer');

    try {
      const first = await loadOrCreateAuthToken({ sessionDir });
      assert.equal(first.created, true);
      assert.match(first.token, /^[0-9a-f]{64}$/);
      assert.equal(first.filePath, resolveAuthTokenPath({ sessionDir }).filePath);

      const dirStat = await stat(sessionDir);
      const fileStat = await stat(first.filePath);
      assert.equal(dirStat.mode & 0o777, 0o700);
      assert.equal(fileStat.mode & 0o777, 0o600);

      // Re-reading returns the exact same persistent token
      const second = await loadOrCreateAuthToken({ sessionDir });
      assert.equal(second.created, false);
      assert.equal(second.token, first.token);

      // Rotating atomically replaces with a new 0600 token
      const rotated = await rotateAuthToken({ sessionDir });
      assert.equal(rotated.rotated, true);
      assert.notEqual(rotated.token, first.token);
      assert.equal((await readFile(first.filePath, 'utf8')).trim(), rotated.token);

      // Symlinked auth-token path must be rejected
      const decoy = path.join(tmpBase, 'decoy.txt');
      await writeFile(decoy, 'decoy');
      await rm(first.filePath);
      await symlink(decoy, first.filePath);
      await assert.rejects(() => loadOrCreateAuthToken({ sessionDir }), /Refusing.*symlink/);
    } finally {
      await rm(tmpBase, { recursive: true, force: true });
    }
  });

  it('writes non-secret 0o600 session metadata inside 0o700 directory and cleans it up by pid', async () => {
    const tmpBase = await mkdtemp(path.join(os.tmpdir(), 'nextjs-explorer-mcp-session-'));
    const sessionDir = path.join(tmpBase, '.nextjs-explorer');

    try {
      const { filePath, session } = await writeSessionFile({
        port: 19372,
        pid: 4242,
        startedAt: '2026-01-01T00:00:00.000Z',
        sessionDir,
      });

      assert.equal(filePath, path.join(sessionDir, 'mcp-session.json'));
      assert.deepEqual(session, {
        port: 19372,
        pid: 4242,
        startedAt: '2026-01-01T00:00:00.000Z',
      });
      assert.equal('token' in session, false);

      const dirStat = await stat(sessionDir);
      const fileStat = await stat(filePath);
      assert.equal(dirStat.mode & 0o777, 0o700);
      assert.equal(fileStat.mode & 0o777, 0o600);

      const content = JSON.parse(await readFile(filePath, 'utf8'));
      assert.deepEqual(content, session);

      // Should NOT remove if expectedPid belongs to another process
      assert.equal(await removeSessionFile(filePath, { expectedPid: 9999 }), false);

      // Should remove when expectedPid matches
      assert.equal(await removeSessionFile(filePath, { expectedPid: 4242 }), true);
      assert.equal(await removeSessionFile(filePath, { expectedPid: 4242 }), false);
    } finally {
      await rm(tmpBase, { recursive: true, force: true });
    }
  });

  it('respects NEXTJS_EXPLORER_MCP_SESSION_DIR env override', () => {
    const resolved = resolveSessionFilePath({
      env: { NEXTJS_EXPLORER_MCP_SESSION_DIR: '/tmp/custom-nextjs-mcp' },
    });
    assert.equal(resolved.dir, '/tmp/custom-nextjs-mcp');
    assert.equal(resolved.filePath, '/tmp/custom-nextjs-mcp/mcp-session.json');
  });
});

describe('createBridgeServer', () => {
  it('binds strictly on 127.0.0.1 and NEVER leaks raw token in disconnected errors', async () => {
    const token = 'test-deterministic-token-12345678';
    const bridge = createBridgeServer({
      port: 0,
      token,
      packageVersion: '0.2.0',
    });

    try {
      const started = await bridge.start();
      assert.equal(started.host, '127.0.0.1');
      assert.equal(bridge.getHost(), '127.0.0.1');
      assert.ok(started.port > 0);
      assert.equal(bridge.isConnected(), false);
      assert.equal(bridge.getClientInfo(), null);

      await assert.rejects(
        () => bridge.request('nextjs_explorer_list_tabs', {}),
        (err) => {
          assert.equal(err.code, 'EXTENSION_NOT_CONNECTED');
          assert.match(err.message, /Local MCP Bridge/);
          assert.match(err.message, new RegExp(String(started.port)));
          assert.match(err.message, /manual pairing/i);
          assert.equal(err.message.includes('--print-token'), false);
          assert.equal(err.message.includes(token), false);
          return true;
        }
      );
    } finally {
      await bridge.close();
    }
  });

  it('authenticates via mutual HMAC-SHA256 challenge-response and completes JSON-RPC round trips', async () => {
    const token = generateToken();
    const bridge = createBridgeServer({ port: 0, token });
    const { port } = await bridge.start();

    let ws;
    try {
      ws = await connectAuthenticatedClient(port, token, {
        extensionVersion: '2.3.0',
        browser: 'firefox',
        wsOptions: { headers: { Origin: 'moz-extension://test-addon-id' } },
      });

      assert.equal(bridge.isConnected(), true);
      const info = bridge.getClientInfo();
      assert.equal(info.extensionVersion, '2.3.0');
      assert.equal(info.browser, 'firefox');
      assert.ok(typeof info.connectedAt === 'string');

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

  it('rejects cleartext v1 auth, wrong HMAC, oversized pre-auth frame, disallowed Origin/Host (HTTP 403), and auth timeout', async () => {
    const token = generateToken();
    const bridge = createBridgeServer({
      port: 0,
      token,
      authTimeoutMs: 120,
      maxPreAuthPayloadBytes: 512,
      maxFailedAuthPerWindow: 20,
    });
    const { port } = await bridge.start();

    try {
      // Legacy cleartext auth rejected
      const cleartextWs = await openClient(port);
      await cleartextWs._nextMessage();
      const cleartextClose = waitForClose(cleartextWs);
      cleartextWs.send(JSON.stringify({ type: 'auth', token }));
      assert.equal((await cleartextClose).code, CLOSE_CODE_UNAUTHORIZED);

      // Wrong HMAC rejected
      const badHmacWs = await openClient(port);
      const challenge = await badHmacWs._nextMessage();
      const badHmacClose = waitForClose(badHmacWs);
      const clientNonce = generateNonce();
      badHmacWs.send(
        JSON.stringify({
          type: 'auth_response',
          version: AUTH_PROTOCOL_VERSION,
          clientNonce,
          hmac: computeClientAuthHmac('wrong-secret-token-value', challenge.serverNonce, clientNonce),
        })
      );
      assert.equal((await badHmacClose).code, CLOSE_CODE_UNAUTHORIZED);

      // Oversized pre-auth frame rejected at WebSocket layer before buffering 8 MiB (1009 Message Too Big)
      const oversizedWs = await openClient(port);
      await oversizedWs._nextMessage();
      const oversizedClose = waitForClose(oversizedWs);
      oversizedWs.send('x'.repeat(1024));
      assert.equal((await oversizedClose).code, 1009);

      // Disallowed web Origin rejected pre-upgrade with HTTP 403
      await assert.rejects(
        () =>
          openClient(port, {
            headers: { Origin: 'https://evil.example' },
          }),
        /403/
      );

      // Disallowed Host (DNS rebinding) rejected pre-upgrade with HTTP 403
      await assert.rejects(
        () =>
          openClient(port, {
            headers: { Host: `evil.example:${port}` },
          }),
        /403/
      );

      // Auth timeout rejected
      const idleWs = await openClient(port);
      await idleWs._nextMessage();
      assert.equal((await waitForClose(idleWs)).code, CLOSE_CODE_UNAUTHORIZED);
    } finally {
      await bridge.close();
    }
  });

  it('enforces failed-auth rate limit and concurrent unauthenticated connection cap pre-upgrade with HTTP 429', async () => {
    const token = generateToken();
    const bridge = createBridgeServer({
      port: 0,
      token,
      maxUnauthConnections: 2,
      maxFailedAuthPerWindow: 2,
      authTimeoutMs: 5000,
    });
    const { port } = await bridge.start();

    const sockets = [];
    try {
      // Fill concurrent unauthenticated cap (2 sockets)
      const s1 = await openClient(port);
      await s1._nextMessage();
      const s2 = await openClient(port);
      await s2._nextMessage();
      sockets.push(s1, s2);

      // 3rd unauthenticated socket is immediately rejected pre-upgrade with HTTP 429
      await assert.rejects(() => openClient(port), /429/);

      // Sending multiple bad frames on a single socket must count only once
      const c1 = waitForClose(s1);
      s1.send('invalid-json');
      try {
        s1.send('second-frame-ignored');
      } catch {
        // socket may already be closing
      }
      assert.equal((await c1).code, CLOSE_CODE_UNAUTHORIZED);

      // Still below threshold (1 < 2), so a new connection is still accepted
      const s2b = await openClient(port);
      await s2b._nextMessage();
      sockets.push(s2b);

      const c2 = waitForClose(s2);
      s2.send('invalid-json');
      assert.equal((await c2).code, CLOSE_CODE_UNAUTHORIZED);

      // Now rate limit (2 failures) is reached -> next upgrade is rejected with HTTP 429
      await assert.rejects(() => openClient(port), /429/);
    } finally {
      for (const s of sockets) s.terminate();
      await bridge.close();
    }
  });

  it('keeps existing authenticated session alive if an unauthenticated client fails auth, and replaces only on valid auth', async () => {
    const token = generateToken();
    const bridge = createBridgeServer({ port: 0, token });
    const { port } = await bridge.start();

    let ws1;
    let ws2;
    try {
      ws1 = await connectAuthenticatedClient(port, token, { browser: 'chrome' });

      // Attacker with wrong HMAC should not disrupt ws1
      const attacker = await openClient(port);
      const challenge = await attacker._nextMessage();
      const attackerClose = waitForClose(attacker);
      const nonce = generateNonce();
      attacker.send(
        JSON.stringify({
          type: 'auth_response',
          version: AUTH_PROTOCOL_VERSION,
          clientNonce: nonce,
          hmac: computeClientAuthHmac('not-the-right-token', challenge.serverNonce, nonce),
        })
      );
      assert.equal((await attackerClose).code, CLOSE_CODE_UNAUTHORIZED);
      assert.equal(bridge.isConnected(), true);
      assert.equal(bridge.getClientInfo().browser, 'chrome');

      // Valid replacement session closes ws1 with 4409
      const ws1Closed = waitForClose(ws1);
      ws2 = await connectAuthenticatedClient(port, token, { browser: 'firefox' });
      assert.equal((await ws1Closed).code, CLOSE_CODE_REPLACED);
      assert.equal(bridge.isConnected(), true);
      assert.equal(bridge.getClientInfo().browser, 'firefox');
    } finally {
      ws1?.terminate();
      ws2?.terminate();
      await bridge.close();
    }
  });

  it('times out unresponsive requests and rejects in-flight requests on disconnect', async () => {
    const token = generateToken();
    const bridge = createBridgeServer({ port: 0, token, requestTimeoutMs: 100 });
    const { port } = await bridge.start();

    let ws;
    try {
      ws = await connectAuthenticatedClient(port, token);

      await assert.rejects(
        () => bridge.request('slow_method', {}),
        (err) => {
          assert.equal(err.code, 'REQUEST_TIMEOUT');
          return true;
        }
      );

      const inFlight = bridge.request('disconnect_mid_flight', {});
      ws.close();
      await assert.rejects(
        () => inFlight,
        (err) => {
          assert.equal(err.code, 'BRIDGE_DISCONNECTED');
          return true;
        }
      );
    } finally {
      ws?.terminate();
      await bridge.close();
    }
  });
});
