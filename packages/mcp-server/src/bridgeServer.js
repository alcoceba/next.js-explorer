import http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

export const LOOPBACK_HOST = '127.0.0.1';
export const DEFAULT_PORT = 19372;
export const BRIDGE_PROTOCOL_VERSION = 3;
export const BRIDGE_CLIENT_ID = 'nextjs-explorer';
export const BRIDGE_WS_PATH = '/bridge';
export const IPC_RPC_PATH = '/rpc';
export const IPC_HEALTH_PATH = '/health';
export const IPC_HEADER_NAME = 'x-nextjs-explorer-ipc';
export const IPC_HEADER_VALUE = '1';
export const OFFICIAL_CHROME_EXTENSION_ORIGIN =
  'chrome-extension://iiekmbomdcmddchlplbdlkkpdgncgpdg';

export const HELLO_TIMEOUT_MS = 5000;
export const REQUEST_TIMEOUT_MS = 10_000;
export const HEARTBEAT_INTERVAL_MS = 20_000;
export const HEARTBEAT_TIMEOUT_MS = 45_000;
export const FAILOVER_WAIT_MS = 2500;
export const MAX_PRE_HELLO_PAYLOAD_BYTES = 4096;
export const MAX_RPC_BODY_BYTES = 65_536;
export const MAX_AUTH_PAYLOAD_BYTES = 8 * 1024 * 1024;
export const MAX_UNAUTH_CONNECTIONS = 8;
export const MAX_ACTIVE_SESSIONS = 4;
export const MAX_PENDING_REQUESTS = 32;
export const MAX_PEER_ERROR_MESSAGE_LENGTH = 1024;

export const CLOSE_CODE_PROTOCOL_ERROR = 4400;
export const CLOSE_CODE_REPLACED = 4409;

// Matches signed Chrome Web Store IDs (including iiekmbomdcmddchlplbdlkkpdgncgpdg) + unpacked
// Chromium IDs ([a-p]{32}), per-install Firefox UUIDs, and Safari Web Extension UUIDs.
const DEFAULT_EXTENSION_ORIGIN_REGEX =
  /^(?:chrome-extension:\/\/[a-p]{32}|moz-extension:\/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|safari-web-extension:\/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

const ALLOWED_WS_PATHS = new Set(['/', BRIDGE_WS_PATH]);
const LOOPBACK_REMOTE_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function sanitizeLogValue(value, maxLength = 200) {
  if (value === undefined || value === null) return '';
  // Strip both C0 (\x00-\x1f, \x7f) and C1 (\x80-\x9f, including 8-bit CSI \x9b) terminal control bytes.
  // eslint-disable-next-line no-control-regex
  return String(value).replace(/[\x00-\x1f\x7f-\x9f]/g, '').slice(0, maxLength);
}

/**
 * Validates the HTTP Host header against the bound loopback port to block DNS rebinding.
 * Fails closed when Host is missing or empty.
 */
export function isAllowedHost(hostHeader, port) {
  if (typeof hostHeader !== 'string' || hostHeader.trim() === '') {
    return false;
  }
  const normalized = hostHeader.trim().toLowerCase();
  return (
    normalized === `${LOOPBACK_HOST}:${port}` ||
    normalized === `localhost:${port}` ||
    normalized === `[::1]:${port}`
  );
}

/**
 * Requires an explicit browser extension Origin header on WebSocket upgrades.
 * Browsers forbid websites from spoofing or stripping Origin, blocking CSWSH and DNS rebinding.
 */
export function isAllowedExtensionOrigin(origin, allowedOrigins = null) {
  if (typeof origin !== 'string' || origin.trim() === '') {
    return false;
  }
  const trimmed = origin.trim();
  if (Array.isArray(allowedOrigins) && allowedOrigins.length > 0) {
    return allowedOrigins.includes(trimmed);
  }
  return DEFAULT_EXTENSION_ORIGIN_REGEX.test(trimmed);
}

export function isLoopbackAddress(remoteAddress) {
  return typeof remoteAddress === 'string' && LOOPBACK_REMOTE_ADDRESSES.has(remoteAddress);
}

/**
 * Validates internal loopback IPC calls (/health and POST /rpc) from sibling stdio CLI followers.
 * Rejects any request carrying an Origin header or lacking the custom IPC header so browsers
 * cannot reach /rpc via simple CORS POSTs, form submissions, or DNS rebinding.
 */
export function isAllowedLocalIpcRequest(req, port) {
  if (!req || !req.headers) return false;
  if (!isAllowedHost(req.headers.host, port)) return false;
  if (req.headers.origin !== undefined) return false;
  if (req.headers[IPC_HEADER_NAME] !== IPC_HEADER_VALUE) return false;
  if (req.socket?.remoteAddress && !isLoopbackAddress(req.socket.remoteAddress)) {
    return false;
  }
  return true;
}

function readBoundedJsonBody(req, maxBytes = MAX_RPC_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const fail = (statusCode, message) => {
      if (settled) return;
      settled = true;
      const err = new Error(message);
      err.statusCode = statusCode;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        fail(413, 'Request payload too large');
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(text));
      } catch {
        const err = new Error('Malformed JSON body');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', () => {
      fail(400, 'Request stream error');
    });
  });
}

function sendJsonResponse(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    Connection: 'close',
  });
  res.end(body);
}

export function createBridgeServer({
  port = DEFAULT_PORT,
  allowedOrigins = null,
  packageVersion = '0.4.0',
  helloTimeoutMs = HELLO_TIMEOUT_MS,
  requestTimeoutMs = REQUEST_TIMEOUT_MS,
  heartbeatIntervalMs = HEARTBEAT_INTERVAL_MS,
  heartbeatTimeoutMs = HEARTBEAT_TIMEOUT_MS,
  maxUnauthConnections = MAX_UNAUTH_CONNECTIONS,
  maxActiveSessions = MAX_ACTIVE_SESSIONS,
  maxPendingRequests = MAX_PENDING_REQUESTS,
  maxPreHelloPayloadBytes = MAX_PRE_HELLO_PAYLOAD_BYTES,
  maxAuthPayloadBytes = MAX_AUTH_PAYLOAD_BYTES,
  onLog = () => {},
} = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid port: ${port}. Expected an integer between 0 and 65535.`);
  }

  let httpServer = null;
  let wss = null;
  let actualPort = port;
  let latestOrigin = null;
  let nextRequestId = 0;
  let closed = false;

  const sessions = new Map();
  const tabOwnership = new Map();
  const pendingHelloTimers = new Set();
  const pendingUnauthSockets = new Set();

  function getOpenSessions() {
    const open = [];
    for (const session of sessions.values()) {
      if (session.socket.readyState === WebSocket.OPEN) {
        open.push(session);
      }
    }
    return open;
  }

  function getTotalPendingRequests() {
    let total = 0;
    for (const session of sessions.values()) {
      total += session.pendingRequests.size;
    }
    return total;
  }

  function stopSessionHeartbeat(session) {
    if (session && session.heartbeatTimer !== null) {
      clearInterval(session.heartbeatTimer);
      session.heartbeatTimer = null;
    }
  }

  function startSessionHeartbeat(session) {
    stopSessionHeartbeat(session);
    if (!Number.isFinite(heartbeatIntervalMs) || heartbeatIntervalMs <= 0) {
      return;
    }
    session.lastActivityAt = Date.now();
    session.heartbeatTimer = setInterval(() => {
      if (sessions.get(session.origin) !== session || session.socket.readyState !== WebSocket.OPEN) {
        stopSessionHeartbeat(session);
        return;
      }
      if (Date.now() - session.lastActivityAt > heartbeatTimeoutMs) {
        onLog(
          `Closing unresponsive extension WebSocket (${session.browser ?? 'unknown'}) after heartbeat timeout.`
        );
        stopSessionHeartbeat(session);
        try {
          session.socket.terminate();
        } catch {
          // Ignore terminate errors
        }
        return;
      }
      try {
        session.socket.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
      } catch {
        // Ignore send errors; close handler cleans up
      }
    }, heartbeatIntervalMs);
    session.heartbeatTimer.unref?.();
  }

  function rejectSessionPending(session, message, code = 'BRIDGE_DISCONNECTED') {
    for (const [id, pending] of session.pendingRequests.entries()) {
      clearTimeout(pending.timer);
      const err = new Error(message);
      err.code = code;
      pending.reject(err);
      session.pendingRequests.delete(id);
    }
  }

  function clearOriginTabOwnership(origin) {
    for (const [tabId, origins] of tabOwnership.entries()) {
      origins.delete(origin);
      if (origins.size === 0) {
        tabOwnership.delete(tabId);
      }
    }
  }

  function updateOriginTabOwnership(origin, tabs) {
    clearOriginTabOwnership(origin);
    if (!Array.isArray(tabs)) return;
    for (let i = 0; i < tabs.length; i++) {
      const tabId = tabs[i]?.tabId;
      if (typeof tabId === 'number' && Number.isInteger(tabId)) {
        if (!tabOwnership.has(tabId)) {
          tabOwnership.set(tabId, new Set());
        }
        tabOwnership.get(tabId).add(origin);
      }
    }
  }

  function removeSession(session, disconnectMessage, code = 'BRIDGE_DISCONNECTED') {
    stopSessionHeartbeat(session);
    if (sessions.get(session.origin) === session) {
      sessions.delete(session.origin);
    }
    clearOriginTabOwnership(session.origin);
    if (latestOrigin === session.origin) {
      const remaining = getOpenSessions();
      latestOrigin = remaining.length > 0 ? remaining[remaining.length - 1].origin : null;
    }
    rejectSessionPending(session, disconnectMessage, code);
  }

  function buildDisconnectedError() {
    const err = new Error(
      `Next.js Explorer extension is not connected to the Local MCP Bridge (ws://${LOOPBACK_HOST}:${actualPort}${BRIDGE_WS_PATH}). ` +
        `Ask the user to open Next.js Explorer on any Next.js tab, click MCP in the header, and enable Local MCP Bridge.`
    );
    err.code = 'EXTENSION_NOT_CONNECTED';
    return err;
  }

  function handleConnectedMessage(session, rawData) {
    if (sessions.get(session.origin) !== session) {
      return;
    }
    session.lastActivityAt = Date.now();

    let message;
    try {
      message = JSON.parse(rawData.toString('utf8'));
    } catch {
      onLog('Ignoring malformed JSON message from connected extension.');
      return;
    }

    if (!message || typeof message !== 'object') {
      return;
    }

    if (message.type === 'pong') {
      return;
    }

    if (message.type === 'ping') {
      if (session.socket.readyState === WebSocket.OPEN) {
        try {
          session.socket.send(JSON.stringify({ type: 'pong', ts: message.ts ?? Date.now() }));
        } catch {
          // Ignore
        }
      }
      return;
    }

    if (typeof message.id !== 'string' && typeof message.id !== 'number') {
      return;
    }

    const requestId = String(message.id);
    const pending = session.pendingRequests.get(requestId);
    if (!pending) {
      return;
    }

    clearTimeout(pending.timer);
    session.pendingRequests.delete(requestId);

    if (message.ok === true) {
      pending.resolve(message.result);
      return;
    }

    const errorMessage =
      message.error && typeof message.error.message === 'string'
        ? sanitizeLogValue(message.error.message, MAX_PEER_ERROR_MESSAGE_LENGTH)
        : `Extension rejected request "${pending.method}"`;
    const err = new Error(errorMessage);
    if (message.error && typeof message.error.code === 'string') {
      err.code = sanitizeLogValue(message.error.code, 64);
    }
    pending.reject(err);
  }

  function rejectUpgrade(rawSocket, statusCode, statusText) {
    try {
      rawSocket.write(
        `HTTP/1.1 ${statusCode} ${statusText}\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: ${statusText.length}\r\n\r\n${statusText}`
      );
    } catch {
      // Ignore write failures on already-closed sockets
    } finally {
      try {
        rawSocket.destroy();
      } catch {
        // Ignore destroy errors
      }
    }
  }

  function handleConnection(socket, request) {
    let handshaked = false;
    let rejected = false;
    let currentSession = null;
    const origin = sanitizeLogValue(request?.headers?.origin, 160);
    pendingUnauthSockets.add(socket);

    const clearHelloState = () => {
      pendingUnauthSockets.delete(socket);
      if (pendingHelloTimers.has(helloTimer)) {
        clearTimeout(helloTimer);
        pendingHelloTimers.delete(helloTimer);
      }
    };

    const failPreHello = (
      logMessage,
      closeCode = CLOSE_CODE_PROTOCOL_ERROR,
      closeReason = 'Invalid handshake'
    ) => {
      if (rejected) return;
      rejected = true;
      clearHelloState();
      if (logMessage) onLog(logMessage);
      try {
        socket.close(closeCode, closeReason);
      } catch {
        // Ignore close errors
      }
      const terminateTimer = setTimeout(() => {
        try {
          if (socket.readyState !== WebSocket.CLOSED) {
            socket.terminate();
          }
        } catch {
          // Ignore terminate errors
        }
      }, 25);
      terminateTimer.unref?.();
    };

    const helloTimer = setTimeout(() => {
      pendingHelloTimers.delete(helloTimer);
      pendingUnauthSockets.delete(socket);
      if (!handshaked && !rejected && socket.readyState === WebSocket.OPEN) {
        failPreHello('Closing extension connection after hello handshake timeout.');
      }
    }, helloTimeoutMs);
    helloTimer.unref?.();
    pendingHelloTimers.add(helloTimer);

    socket.on('message', (rawData) => {
      if (rejected) {
        return;
      }
      if (handshaked && currentSession) {
        handleConnectedMessage(currentSession, rawData);
        return;
      }

      clearHelloState();

      const byteLength = Buffer.isBuffer(rawData)
        ? rawData.length
        : Buffer.byteLength(String(rawData), 'utf8');
      if (byteLength > maxPreHelloPayloadBytes) {
        failPreHello('Rejected oversized pre-handshake WebSocket payload.');
        return;
      }

      let message;
      try {
        message = JSON.parse(rawData.toString('utf8'));
      } catch {
        failPreHello('Rejected connection with malformed handshake JSON.');
        return;
      }

      if (
        !message ||
        typeof message !== 'object' ||
        message.type !== 'hello' ||
        message.client !== BRIDGE_CLIENT_ID ||
        message.version !== BRIDGE_PROTOCOL_VERSION
      ) {
        failPreHello('Rejected connection with unsupported bridge handshake payload.');
        return;
      }

      if (!sessions.has(origin) && sessions.size >= maxActiveSessions) {
        failPreHello(
          'Rejected extension connection: too many concurrent browser sessions.',
          CLOSE_CODE_PROTOCOL_ERROR,
          'Too many sessions'
        );
        return;
      }

      handshaked = true;
      // Raise maxPayload from 4 KiB pre-handshake cap to full 8 MiB active cap
      if (socket._receiver && typeof socket._receiver._maxPayload === 'number') {
        socket._receiver._maxPayload = maxAuthPayloadBytes;
      }

      const previousSession = sessions.get(origin);
      if (previousSession && previousSession.socket !== socket) {
        const previousSocket = previousSession.socket;
        removeSession(
          previousSession,
          'Extension connection was replaced by a newer session.',
          'BRIDGE_REPLACED'
        );
        if (previousSocket.readyState === WebSocket.OPEN) {
          previousSocket.close(CLOSE_CODE_REPLACED, 'Replaced by newer connection');
        }
        const termTimer = setTimeout(() => {
          try {
            if (previousSocket.readyState !== WebSocket.CLOSED) {
              previousSocket.terminate();
            }
          } catch {
            // Ignore
          }
        }, 25);
        termTimer.unref?.();
      }

      currentSession = {
        socket,
        origin,
        extensionVersion:
          typeof message.extensionVersion === 'string'
            ? sanitizeLogValue(message.extensionVersion, 64)
            : null,
        browser:
          typeof message.browser === 'string'
            ? sanitizeLogValue(message.browser, 32).toLowerCase()
            : null,
        connectedAt: new Date().toISOString(),
        heartbeatTimer: null,
        lastActivityAt: Date.now(),
        pendingRequests: new Map(),
      };
      sessions.set(origin, currentSession);
      latestOrigin = origin;
      startSessionHeartbeat(currentSession);

      onLog(
        `Extension connected (${currentSession.browser ?? 'unknown browser'}, v${currentSession.extensionVersion ?? 'unknown'}, ${origin}).`
      );

      if (socket.readyState === WebSocket.OPEN) {
        socket.send(
          JSON.stringify({
            type: 'welcome',
            ok: true,
            version: BRIDGE_PROTOCOL_VERSION,
            serverVersion: packageVersion,
          })
        );
      }
    });

    socket.on('close', () => {
      clearHelloState();
      if (currentSession && sessions.get(origin) === currentSession) {
        removeSession(
          currentSession,
          'Next.js Explorer extension disconnected while request was in flight.'
        );
        onLog(`Extension disconnected (${currentSession.browser ?? 'unknown browser'}, ${origin}).`);
      }
    });

    socket.on('error', (error) => {
      clearHelloState();
      onLog(`WebSocket client error: ${sanitizeLogValue(error?.message)}`);
    });
  }

  async function handleHttpRequest(req, res) {
    const pathname = (req.url || '/').split('?')[0];

    if (req.method === 'GET' && pathname === IPC_HEALTH_PATH) {
      if (!isAllowedLocalIpcRequest(req, actualPort)) {
        sendJsonResponse(res, 403, { ok: false, error: 'Forbidden' });
        return;
      }
      sendJsonResponse(res, 200, {
        ok: true,
        service: 'nextjs-explorer-mcp',
        version: packageVersion,
        protocolVersion: BRIDGE_PROTOCOL_VERSION,
        connected: isConnected(),
        connectedBrowsers: getConnectedClients().map((c) => c.browser || 'unknown'),
        pid: process.pid,
      });
      return;
    }

    if (req.method === 'POST' && pathname === IPC_RPC_PATH) {
      if (!isAllowedLocalIpcRequest(req, actualPort)) {
        sendJsonResponse(res, 403, { ok: false, error: 'Forbidden' });
        return;
      }

      let body;
      try {
        body = await readBoundedJsonBody(req, MAX_RPC_BODY_BYTES);
      } catch (err) {
        sendJsonResponse(res, err?.statusCode || 400, {
          ok: false,
          error: { code: 'INVALID_REQUEST', message: err?.message || 'Invalid JSON body' },
        });
        return;
      }

      if (!body || typeof body !== 'object' || typeof body.method !== 'string') {
        sendJsonResponse(res, 400, {
          ok: false,
          error: { code: 'INVALID_REQUEST', message: 'Expected { method, params } JSON payload.' },
        });
        return;
      }

      const params =
        body.params && typeof body.params === 'object' && !Array.isArray(body.params)
          ? body.params
          : {};

      try {
        const result = await request(body.method, params);
        sendJsonResponse(res, 200, { ok: true, result });
      } catch (err) {
        const code = typeof err?.code === 'string' ? err.code : 'BRIDGE_ERROR';
        const statusCode =
          code === 'EXTENSION_NOT_CONNECTED' ? 503 : code === 'TOO_MANY_REQUESTS' ? 429 : 500;
        sendJsonResponse(res, statusCode, {
          ok: false,
          error: {
            code,
            message: err instanceof Error ? err.message : String(err),
          },
        });
      }
      return;
    }

    res.writeHead(426, {
      'Content-Type': 'text/plain',
      Connection: 'close',
    });
    res.end('Upgrade Required');
  }

  async function start() {
    if (wss) {
      return { host: LOOPBACK_HOST, port: actualPort };
    }
    if (closed) {
      throw new Error('Bridge server has already been closed.');
    }

    await new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        void handleHttpRequest(req, res).catch(() => {
          if (!res.headersSent) {
            sendJsonResponse(res, 500, { ok: false, error: { code: 'INTERNAL_ERROR', message: 'Internal error' } });
          }
        });
      });
      server.headersTimeout = Math.max(1000, helloTimeoutMs);
      server.requestTimeout = Math.max(requestTimeoutMs + 2000, 12_000);
      server.keepAliveTimeout = 1000;

      const wsServer = new WebSocketServer({
        noServer: true,
        maxPayload: maxPreHelloPayloadBytes,
      });

      wsServer.on('connection', handleConnection);
      wsServer.on('error', (error) => {
        onLog(`Bridge server error: ${sanitizeLogValue(error?.message)}`);
      });

      server.on('upgrade', (request, rawSocket, head) => {
        rawSocket.on('error', () => {});

        const pathname = (request?.url || '/').split('?')[0];
        if (!ALLOWED_WS_PATHS.has(pathname)) {
          rejectUpgrade(rawSocket, 404, 'Not Found');
          return;
        }

        const hostHeader = request?.headers?.host;
        if (!isAllowedHost(hostHeader, actualPort)) {
          onLog(
            `Rejected WebSocket connection with disallowed Host header: ${sanitizeLogValue(hostHeader)}`
          );
          rejectUpgrade(rawSocket, 403, 'Forbidden');
          return;
        }

        const origin = request?.headers?.origin;
        if (!isAllowedExtensionOrigin(origin, allowedOrigins)) {
          onLog(
            `Rejected WebSocket connection from disallowed origin: ${sanitizeLogValue(origin || '<missing>')}`
          );
          rejectUpgrade(rawSocket, 403, 'Forbidden');
          return;
        }

        if (pendingUnauthSockets.size >= maxUnauthConnections) {
          onLog('Rejected WebSocket connection: too many concurrent unauthenticated sockets.');
          rejectUpgrade(rawSocket, 429, 'Too Many Requests');
          return;
        }

        wsServer.handleUpgrade(request, rawSocket, head, (ws) => {
          wsServer.emit('connection', ws, request);
        });
      });

      const onError = (error) => {
        server.removeListener('listening', onListening);
        reject(error);
      };

      const onListening = () => {
        server.removeListener('error', onError);
        const address = server.address();
        if (address && typeof address === 'object') {
          actualPort = address.port;
        }
        httpServer = server;
        wss = wsServer;
        resolve();
      };

      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, LOOPBACK_HOST);
    });

    return { host: LOOPBACK_HOST, port: actualPort };
  }

  function isConnected() {
    return getOpenSessions().length > 0;
  }

  function toPublicClientInfo(session) {
    return {
      origin: session.origin,
      extensionVersion: session.extensionVersion,
      browser: session.browser,
      connectedAt: session.connectedAt,
    };
  }

  function getConnectedClients() {
    return getOpenSessions().map(toPublicClientInfo);
  }

  function getClientInfo() {
    const open = getOpenSessions();
    if (open.length === 0) return null;
    const latest = latestOrigin ? sessions.get(latestOrigin) : null;
    if (latest && latest.socket.readyState === WebSocket.OPEN) {
      return toPublicClientInfo(latest);
    }
    return toPublicClientInfo(open[open.length - 1]);
  }

  function sendToSession(session, method, params = {}) {
    if (!session || session.socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(buildDisconnectedError());
    }

    if (getTotalPendingRequests() >= maxPendingRequests) {
      const err = new Error(
        `Too many concurrent in-flight MCP bridge requests (max ${maxPendingRequests}). Wait for pending calls to complete.`
      );
      err.code = 'TOO_MANY_REQUESTS';
      return Promise.reject(err);
    }

    const id = String(++nextRequestId);

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        session.pendingRequests.delete(id);
        const err = new Error(
          `Request "${method}" timed out after ${requestTimeoutMs} ms waiting for the Next.js Explorer extension.`
        );
        err.code = 'REQUEST_TIMEOUT';
        reject(err);
      }, requestTimeoutMs);
      timer.unref?.();

      session.pendingRequests.set(id, { method, resolve, reject, timer });

      try {
        session.socket.send(JSON.stringify({ id, method, params }), (sendError) => {
          if (sendError && session.pendingRequests.has(id)) {
            clearTimeout(timer);
            session.pendingRequests.delete(id);
            reject(sendError);
          }
        });
      } catch (error) {
        clearTimeout(timer);
        session.pendingRequests.delete(id);
        reject(error);
      }
    });
  }

  async function request(method, params = {}) {
    const openSessions = getOpenSessions();
    if (openSessions.length === 0) {
      throw buildDisconnectedError();
    }

    const safeParams = params && typeof params === 'object' && !Array.isArray(params) ? params : {};
    const requestedBrowser =
      typeof safeParams.browser === 'string' && safeParams.browser.trim()
        ? safeParams.browser.trim().toLowerCase()
        : null;
    const forwardParams = { ...safeParams };
    delete forwardParams.browser;

    if (method === 'nextjs_explorer_list_tabs') {
      const targets = requestedBrowser
        ? openSessions.filter((s) => s.browser === requestedBrowser)
        : openSessions;

      if (targets.length === 0) {
        const err = new Error(
          `No connected Next.js Explorer extension for browser "${requestedBrowser}".`
        );
        err.code = 'BROWSER_NOT_CONNECTED';
        throw err;
      }

      if (targets.length === 1) {
        const session = targets[0];
        const result = await sendToSession(session, method, forwardParams);
        if (!Array.isArray(result)) {
          return result;
        }
        updateOriginTabOwnership(session.origin, result);
        return result.map((tab) => ({
          ...tab,
          browser: tab.browser || session.browser || 'unknown',
        }));
      }

      const settled = await Promise.allSettled(
        targets.map(async (session) => {
          const result = await sendToSession(session, method, forwardParams);
          if (!Array.isArray(result)) {
            return [];
          }
          updateOriginTabOwnership(session.origin, result);
          return result.map((tab) => ({
            ...tab,
            browser: tab.browser || session.browser || 'unknown',
          }));
        })
      );

      const merged = [];
      let firstError = null;
      let anySuccess = false;
      for (let i = 0; i < settled.length; i++) {
        if (settled[i].status === 'fulfilled') {
          anySuccess = true;
          merged.push(...settled[i].value);
        } else if (!firstError) {
          firstError = settled[i].reason;
        }
      }

      if (!anySuccess && firstError) {
        throw firstError;
      }
      return merged;
    }

    if (requestedBrowser) {
      const target = openSessions.find((s) => s.browser === requestedBrowser);
      if (!target) {
        const err = new Error(
          `No connected Next.js Explorer extension for browser "${requestedBrowser}".`
        );
        err.code = 'BROWSER_NOT_CONNECTED';
        throw err;
      }
      return sendToSession(target, method, forwardParams);
    }

    if (openSessions.length === 1) {
      return sendToSession(openSessions[0], method, forwardParams);
    }

    if (typeof forwardParams.tabId === 'number' && Number.isInteger(forwardParams.tabId)) {
      const ownerOrigins = tabOwnership.get(forwardParams.tabId);
      const ownerSessions = ownerOrigins
        ? openSessions.filter((s) => ownerOrigins.has(s.origin))
        : [];

      if (ownerSessions.length === 1) {
        return sendToSession(ownerSessions[0], method, forwardParams);
      }

      if (ownerSessions.length > 1) {
        const browserList = ownerSessions.map((s) => s.browser || 'unknown').join(', ');
        const err = new Error(
          `Tab ID ${forwardParams.tabId} exists in multiple connected browsers (${browserList}). Pass the "browser" parameter to disambiguate.`
        );
        err.code = 'AMBIGUOUS_TAB_ID';
        throw err;
      }
    }

    const latest = latestOrigin ? sessions.get(latestOrigin) : null;
    const fallbackSession =
      latest && latest.socket.readyState === WebSocket.OPEN
        ? latest
        : openSessions[openSessions.length - 1];
    return sendToSession(fallbackSession, method, forwardParams);
  }

  async function close() {
    if (closed) return;
    closed = true;

    for (const timer of pendingHelloTimers) {
      clearTimeout(timer);
    }
    pendingHelloTimers.clear();
    pendingUnauthSockets.clear();

    for (const session of Array.from(sessions.values())) {
      removeSession(session, 'Local MCP Bridge server is shutting down.', 'BRIDGE_CLOSED');
    }
    sessions.clear();
    tabOwnership.clear();
    latestOrigin = null;

    if (wss) {
      for (const client of wss.clients) {
        try {
          client.terminate();
        } catch {
          // Ignore errors on already-closing sockets.
        }
      }
      const wsServerToClose = wss;
      const httpServerToClose = httpServer;
      wss = null;
      httpServer = null;

      await new Promise((resolve) => {
        wsServerToClose.close(() => resolve());
      });
      if (httpServerToClose) {
        await new Promise((resolve) => {
          httpServerToClose.close(() => resolve());
        });
      }
    }
  }

  return {
    start,
    close,
    request,
    isConnected,
    getClientInfo,
    getConnectedClients,
    getHost: () => LOOPBACK_HOST,
    getPort: () => actualPort,
  };
}

function localIpcRequest({ port, method = 'GET', path: reqPath, body = null, timeoutMs = 5000 }) {
  return new Promise((resolve, reject) => {
    const serialized = body !== null ? JSON.stringify(body) : null;
    const headers = {
      Host: `${LOOPBACK_HOST}:${port}`,
      [IPC_HEADER_NAME]: IPC_HEADER_VALUE,
      Connection: 'close',
      ...(serialized !== null
        ? {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(serialized),
          }
        : {}),
    };

    const req = http.request(
      {
        host: LOOPBACK_HOST,
        port,
        method,
        path: reqPath,
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try {
            parsed = text ? JSON.parse(text) : null;
          } catch {
            parsed = null;
          }
          resolve({ statusCode: res.statusCode || 0, body: parsed });
        });
      }
    );

    req.on('timeout', () => {
      const err = new Error(`Local IPC request to ${reqPath} timed out after ${timeoutMs} ms.`);
      err.code = 'REQUEST_TIMEOUT';
      req.destroy(err);
    });
    req.on('error', reject);

    if (serialized !== null) {
      req.write(serialized);
    }
    req.end();
  });
}

async function probeLeaderHealth(port) {
  try {
    const res = await localIpcRequest({
      port,
      method: 'GET',
      path: IPC_HEALTH_PATH,
      timeoutMs: 1500,
    });
    if (res.statusCode === 200 && res.body?.ok === true && res.body?.service === 'nextjs-explorer-mcp') {
      return res.body;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Multi-IDE Leader/Follower bridge facade:
 * - First stdio process binds ws://127.0.0.1:<port>/bridge as the Leader.
 * - Additional IDE windows / agents hitting EADDRINUSE transparently attach as Followers
 *   and proxy tool calls over POST http://127.0.0.1:<port>/rpc.
 * - If the Leader exits, a Follower automatically promotes itself to Leader on demand.
 */
export function createAutoBridge({
  port = DEFAULT_PORT,
  allowedOrigins = null,
  packageVersion = '0.4.0',
  requestTimeoutMs = REQUEST_TIMEOUT_MS,
  failoverWaitMs = FAILOVER_WAIT_MS,
  onLog = () => {},
} = {}) {
  let leader = null;
  let mode = 'idle'; // 'idle' | 'leader' | 'follower' | 'closed'
  let actualPort = port;
  let promotingPromise = null;

  async function tryBecomeLeader() {
    const candidate = createBridgeServer({
      port: actualPort,
      allowedOrigins,
      packageVersion,
      requestTimeoutMs,
      onLog,
    });
    try {
      const started = await candidate.start();
      leader = candidate;
      actualPort = started.port;
      mode = 'leader';
      return { host: started.host, port: started.port, mode: 'leader' };
    } catch (error) {
      await candidate.close().catch(() => {});
      if (error && error.code === 'EADDRINUSE' && actualPort > 0) {
        const health = await probeLeaderHealth(actualPort);
        if (health) {
          mode = 'follower';
          return { host: LOOPBACK_HOST, port: actualPort, mode: 'follower', leaderPid: health.pid };
        }
        const conflict = new Error(
          `Port ${actualPort} on ${LOOPBACK_HOST} is already in use by another process. Pass --port <n> or NEXTJS_EXPLORER_MCP_PORT=<n> to choose a different port.`
        );
        conflict.code = 'EADDRINUSE';
        throw conflict;
      }
      throw error;
    }
  }

  async function start() {
    if (mode === 'closed') {
      throw new Error('Bridge has already been closed.');
    }
    if (mode === 'leader' || mode === 'follower') {
      return { host: LOOPBACK_HOST, port: actualPort, mode };
    }
    return tryBecomeLeader();
  }

  async function waitForExtensionAfterPromotion() {
    const deadline = Date.now() + failoverWaitMs;
    while (mode === 'leader' && leader && !leader.isConnected() && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 75));
    }
  }

  async function promoteFromFollower() {
    if (!promotingPromise) {
      promotingPromise = (async () => {
        const res = await tryBecomeLeader();
        if (res.mode === 'leader') {
          onLog(
            `Promoted to Local MCP Bridge leader on ws://${res.host}:${res.port}${BRIDGE_WS_PATH}.`
          );
          await waitForExtensionAfterPromotion();
        }
        return res;
      })().finally(() => {
        promotingPromise = null;
      });
    }
    return promotingPromise;
  }

  async function forwardAsFollower(method, params) {
    const res = await localIpcRequest({
      port: actualPort,
      method: 'POST',
      path: IPC_RPC_PATH,
      body: { method, params },
      timeoutMs: requestTimeoutMs + 1000,
    });

    if (res.statusCode === 200 && res.body?.ok === true) {
      return res.body.result;
    }

    const message =
      res.body?.error?.message ||
      `Local MCP Bridge leader returned HTTP ${res.statusCode} for "${method}".`;
    const err = new Error(message);
    if (typeof res.body?.error?.code === 'string') {
      err.code = res.body.error.code;
    }
    throw err;
  }

  async function request(method, params = {}) {
    if (mode === 'closed') {
      const err = new Error('Local MCP Bridge server is shutting down.');
      err.code = 'BRIDGE_CLOSED';
      throw err;
    }

    if (mode === 'leader' && leader) {
      return leader.request(method, params);
    }

    if (mode === 'follower') {
      try {
        return await forwardAsFollower(method, params);
      } catch (err) {
        if (err && (err.code === 'ECONNREFUSED' || err.code === 'ECONNRESET')) {
          const promoted = await promoteFromFollower();
          if (promoted.mode === 'leader' && leader) {
            return leader.request(method, params);
          }
          return forwardAsFollower(method, params);
        }
        throw err;
      }
    }

    const err = new Error('Local MCP Bridge has not been started.');
    err.code = 'BRIDGE_NOT_STARTED';
    throw err;
  }

  async function close() {
    if (mode === 'closed') return;
    mode = 'closed';
    if (leader) {
      const activeLeader = leader;
      leader = null;
      await activeLeader.close();
    }
  }

  return {
    start,
    close,
    request,
    isConnected: () => (mode === 'leader' && leader ? leader.isConnected() : false),
    getMode: () => mode,
    getHost: () => LOOPBACK_HOST,
    getPort: () => actualPort,
  };
}
