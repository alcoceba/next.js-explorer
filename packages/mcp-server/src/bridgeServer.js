import crypto from 'node:crypto';
import http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

export const LOOPBACK_HOST = '127.0.0.1';
export const DEFAULT_PORT = 19372;
export const AUTH_PROTOCOL_VERSION = 2;
export const AUTH_TIMEOUT_MS = 5000;
export const REQUEST_TIMEOUT_MS = 10000;
export const MAX_PRE_AUTH_PAYLOAD_BYTES = 4096;
export const MAX_AUTH_PAYLOAD_BYTES = 8 * 1024 * 1024;
export const MAX_UNAUTH_CONNECTIONS = 8;
export const MAX_FAILED_AUTH_PER_WINDOW = 10;
export const FAILED_AUTH_WINDOW_MS = 60_000;

export const CLOSE_CODE_UNAUTHORIZED = 4401;
export const CLOSE_CODE_REPLACED = 4409;
export const CLOSE_CODE_RATE_LIMITED = 4429;

const HEX_NONCE_REGEX = /^[0-9a-f]{32,128}$/i;
const HEX_HMAC_REGEX = /^[0-9a-f]{64}$/i;

const ALLOWED_EXTENSION_ORIGIN_PREFIXES = [
  'chrome-extension://',
  'moz-extension://',
  'safari-web-extension://',
];

export function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function generateNonce() {
  return crypto.randomBytes(32).toString('hex');
}

export function computeClientAuthHmac(token, serverNonce, clientNonce) {
  return crypto
    .createHmac('sha256', token)
    .update(`nextjs-explorer-mcp:v${AUTH_PROTOCOL_VERSION}:client:${serverNonce}:${clientNonce}`)
    .digest('hex');
}

export function computeServerAuthHmac(token, clientNonce, serverNonce) {
  return crypto
    .createHmac('sha256', token)
    .update(`nextjs-explorer-mcp:v${AUTH_PROTOCOL_VERSION}:server:${clientNonce}:${serverNonce}`)
    .digest('hex');
}

/**
 * Compares two secrets in constant time without leaking length differences.
 */
export function tokensEqual(candidate, expected) {
  if (typeof candidate !== 'string' || typeof expected !== 'string') {
    return false;
  }
  if (expected.length === 0 || candidate.length === 0) {
    return false;
  }

  const candidateDigest = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  const expectedDigest = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(candidateDigest, expectedDigest);
}

/**
 * Only browser extension origins or missing origins (local CLI/test clients) are allowed,
 * preventing Cross-Site WebSocket Hijacking from arbitrary web pages.
 */
export function isAllowedOrigin(origin) {
  if (origin === undefined || origin === null || origin === '') {
    return true;
  }
  if (typeof origin !== 'string') {
    return false;
  }
  return ALLOWED_EXTENSION_ORIGIN_PREFIXES.some((prefix) => origin.startsWith(prefix));
}

export function sanitizeLogValue(value, maxLength = 200) {
  if (value === undefined || value === null) return '';
  // eslint-disable-next-line no-control-regex
  return String(value).replace(/[\x00-\x1f\x7f]/g, '').slice(0, maxLength);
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

export function createBridgeServer({
  port = DEFAULT_PORT,
  token = generateToken(),
  authTimeoutMs = AUTH_TIMEOUT_MS,
  requestTimeoutMs = REQUEST_TIMEOUT_MS,
  maxUnauthConnections = MAX_UNAUTH_CONNECTIONS,
  maxPreAuthPayloadBytes = MAX_PRE_AUTH_PAYLOAD_BYTES,
  maxAuthPayloadBytes = MAX_AUTH_PAYLOAD_BYTES,
  maxFailedAuthPerWindow = MAX_FAILED_AUTH_PER_WINDOW,
  failedAuthWindowMs = FAILED_AUTH_WINDOW_MS,
  onLog = () => {},
} = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid port: ${port}. Expected an integer between 0 and 65535.`);
  }
  if (typeof token !== 'string' || token.length === 0) {
    throw new Error('Bridge token must be a non-empty string.');
  }

  let httpServer = null;
  let wss = null;
  let actualPort = port;
  let activeSocket = null;
  let clientInfo = null;
  let nextRequestId = 0;
  let closed = false;

  const pendingRequests = new Map();
  const pendingAuthTimers = new Set();
  const pendingUnauthSockets = new Set();
  const failedAuthTimestamps = [];

  function pruneFailedAuthWindow(now = Date.now()) {
    const cutoff = now - failedAuthWindowMs;
    while (failedAuthTimestamps.length > 0 && failedAuthTimestamps[0] < cutoff) {
      failedAuthTimestamps.shift();
    }
  }

  function isAuthRateLimited(now = Date.now()) {
    pruneFailedAuthWindow(now);
    return failedAuthTimestamps.length >= maxFailedAuthPerWindow;
  }

  function recordAuthFailure(now = Date.now()) {
    pruneFailedAuthWindow(now);
    failedAuthTimestamps.push(now);
  }

  function rejectAllPending(message, code = 'BRIDGE_DISCONNECTED') {
    for (const [id, pending] of pendingRequests.entries()) {
      clearTimeout(pending.timer);
      const err = new Error(message);
      err.code = code;
      pending.reject(err);
      pendingRequests.delete(id);
    }
  }

  // Never include the raw pairing token or shell commands to read it in error messages returned to LLMs.
  function buildDisconnectedError() {
    const err = new Error(
      `Next.js Explorer extension is not connected to the Local MCP Bridge (ws://${LOOPBACK_HOST}:${actualPort}). ` +
        `Ask the user to open Next.js Explorer on any Next.js tab, open the MCP drawer, and complete the manual pairing steps.`
    );
    err.code = 'EXTENSION_NOT_CONNECTED';
    return err;
  }

  function handleAuthenticatedMessage(socket, rawData) {
    if (socket !== activeSocket) {
      return;
    }
    let message;
    try {
      message = JSON.parse(rawData.toString('utf8'));
    } catch {
      onLog('Ignoring malformed JSON message from connected extension.');
      return;
    }

    if (
      !message ||
      typeof message !== 'object' ||
      message.id === undefined ||
      message.id === null
    ) {
      return;
    }

    const requestId = String(message.id);
    const pending = pendingRequests.get(requestId);
    if (!pending) {
      return;
    }

    clearTimeout(pending.timer);
    pendingRequests.delete(requestId);

    if (message.ok === true) {
      pending.resolve(message.result);
      return;
    }

    const errorMessage =
      message.error && typeof message.error.message === 'string'
        ? message.error.message
        : `Extension rejected request "${pending.method}"`;
    const err = new Error(errorMessage);
    if (message.error && message.error.code !== undefined) {
      err.code = message.error.code;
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

  function handleConnection(socket) {
    let authenticated = false;
    let rejected = false;
    const serverNonce = generateNonce();
    pendingUnauthSockets.add(socket);

    const clearAuthState = () => {
      pendingUnauthSockets.delete(socket);
      if (pendingAuthTimers.has(authTimer)) {
        clearTimeout(authTimer);
        pendingAuthTimers.delete(authTimer);
      }
    };

    const failPreAuth = (logMessage, closeCode = CLOSE_CODE_UNAUTHORIZED, closeReason = 'Unauthorized') => {
      if (rejected) return;
      rejected = true;
      clearAuthState();
      recordAuthFailure();
      if (logMessage) onLog(logMessage);
      try {
        socket.close(closeCode, closeReason);
      } catch {
        // Ignore close errors
      }
      // Terminate after close frame flush so no second pre-auth frame can ever be processed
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

    const authTimer = setTimeout(() => {
      pendingAuthTimers.delete(authTimer);
      pendingUnauthSockets.delete(socket);
      if (!authenticated && !rejected && socket.readyState === WebSocket.OPEN) {
        failPreAuth('Closing unauthenticated connection after handshake timeout.');
      }
    }, authTimeoutMs);
    authTimer.unref?.();
    pendingAuthTimers.add(authTimer);

    try {
      socket.send(
        JSON.stringify({
          type: 'auth_challenge',
          version: AUTH_PROTOCOL_VERSION,
          serverNonce,
        })
      );
    } catch {
      rejected = true;
      clearAuthState();
      try {
        socket.terminate();
      } catch {
        // Ignore
      }
      return;
    }

    socket.on('message', (rawData) => {
      if (rejected) {
        return;
      }
      if (authenticated) {
        handleAuthenticatedMessage(socket, rawData);
        return;
      }

      clearAuthState();

      const byteLength = Buffer.isBuffer(rawData)
        ? rawData.length
        : Buffer.byteLength(String(rawData), 'utf8');
      if (byteLength > maxPreAuthPayloadBytes) {
        failPreAuth('Rejected oversized pre-authentication WebSocket payload.');
        return;
      }

      let message;
      try {
        message = JSON.parse(rawData.toString('utf8'));
      } catch {
        failPreAuth('Rejected connection with malformed authentication JSON.');
        return;
      }

      if (
        !message ||
        typeof message !== 'object' ||
        message.type !== 'auth_response' ||
        message.version !== AUTH_PROTOCOL_VERSION ||
        typeof message.clientNonce !== 'string' ||
        !HEX_NONCE_REGEX.test(message.clientNonce) ||
        typeof message.hmac !== 'string' ||
        !HEX_HMAC_REGEX.test(message.hmac)
      ) {
        failPreAuth('Rejected connection with invalid authentication handshake payload.');
        return;
      }

      const expectedClientHmac = computeClientAuthHmac(token, serverNonce, message.clientNonce);
      if (!tokensEqual(message.hmac.toLowerCase(), expectedClientHmac)) {
        failPreAuth('Rejected connection with invalid HMAC authentication digest.');
        return;
      }

      authenticated = true;
      // Raise maxPayload from 4 KiB pre-auth cap to full 8 MiB post-auth cap
      if (socket._receiver && typeof socket._receiver._maxPayload === 'number') {
        socket._receiver._maxPayload = maxAuthPayloadBytes;
      }

      if (activeSocket && activeSocket !== socket) {
        const previousSocket = activeSocket;
        activeSocket = null;
        clientInfo = null;
        rejectAllPending(
          'Extension connection was replaced by a newer authenticated session.',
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

      activeSocket = socket;
      clientInfo = {
        extensionVersion:
          typeof message.extensionVersion === 'string'
            ? sanitizeLogValue(message.extensionVersion, 64)
            : null,
        browser:
          typeof message.browser === 'string' ? sanitizeLogValue(message.browser, 32) : null,
        connectedAt: new Date().toISOString(),
      };

      onLog(
        `Extension authenticated via mutual HMAC-SHA256 (${clientInfo.browser ?? 'unknown browser'}, v${clientInfo.extensionVersion ?? 'unknown'}).`
      );

      if (socket.readyState === WebSocket.OPEN) {
        const serverHmac = computeServerAuthHmac(token, message.clientNonce, serverNonce);
        socket.send(
          JSON.stringify({
            type: 'auth_ok',
            ok: true,
            version: AUTH_PROTOCOL_VERSION,
            serverHmac,
          })
        );
      }
    });

    socket.on('close', () => {
      clearAuthState();
      if (activeSocket === socket) {
        activeSocket = null;
        clientInfo = null;
        rejectAllPending('Next.js Explorer extension disconnected while request was in flight.');
        onLog('Extension disconnected from Local MCP Bridge.');
      }
    });

    socket.on('error', (error) => {
      clearAuthState();
      onLog(`WebSocket client error: ${sanitizeLogValue(error?.message)}`);
    });
  }

  async function start() {
    if (wss) {
      return { host: LOOPBACK_HOST, port: actualPort };
    }
    if (closed) {
      throw new Error('Bridge server has already been closed.');
    }

    await new Promise((resolve, reject) => {
      const server = http.createServer((_req, res) => {
        res.writeHead(426, { 'Content-Type': 'text/plain' });
        res.end('Upgrade Required');
      });

      const wsServer = new WebSocketServer({
        noServer: true,
        maxPayload: maxPreAuthPayloadBytes,
      });

      wsServer.on('connection', handleConnection);
      wsServer.on('error', (error) => {
        onLog(`Bridge server error: ${sanitizeLogValue(error?.message)}`);
      });

      server.on('upgrade', (request, rawSocket, head) => {
        const hostHeader = request?.headers?.host;
        if (!isAllowedHost(hostHeader, actualPort)) {
          onLog(
            `Rejected WebSocket connection with disallowed Host header: ${sanitizeLogValue(hostHeader)}`
          );
          rejectUpgrade(rawSocket, 403, 'Forbidden');
          return;
        }

        const origin = request?.headers?.origin;
        if (!isAllowedOrigin(origin)) {
          onLog(
            `Rejected WebSocket connection from disallowed origin: ${sanitizeLogValue(origin)}`
          );
          rejectUpgrade(rawSocket, 403, 'Forbidden');
          return;
        }

        if (isAuthRateLimited()) {
          onLog('Rejected WebSocket connection due to repeated authentication failures.');
          rejectUpgrade(rawSocket, 429, 'Too Many Requests');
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
    return Boolean(activeSocket && activeSocket.readyState === WebSocket.OPEN);
  }

  function getClientInfo() {
    if (!isConnected() || !clientInfo) {
      return null;
    }
    return { ...clientInfo };
  }

  function request(method, params = {}) {
    if (!isConnected()) {
      return Promise.reject(buildDisconnectedError());
    }

    const id = String(++nextRequestId);

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingRequests.delete(id);
        const err = new Error(
          `Request "${method}" timed out after ${requestTimeoutMs} ms waiting for the Next.js Explorer extension.`
        );
        err.code = 'REQUEST_TIMEOUT';
        reject(err);
      }, requestTimeoutMs);
      timer.unref?.();

      pendingRequests.set(id, { method, resolve, reject, timer });

      try {
        activeSocket.send(JSON.stringify({ id, method, params }), (sendError) => {
          if (sendError && pendingRequests.has(id)) {
            clearTimeout(timer);
            pendingRequests.delete(id);
            reject(sendError);
          }
        });
      } catch (error) {
        clearTimeout(timer);
        pendingRequests.delete(id);
        reject(error);
      }
    });
  }

  async function close() {
    if (closed) return;
    closed = true;

    for (const timer of pendingAuthTimers) {
      clearTimeout(timer);
    }
    pendingAuthTimers.clear();
    pendingUnauthSockets.clear();

    rejectAllPending('Local MCP Bridge server is shutting down.', 'BRIDGE_CLOSED');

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
      activeSocket = null;
      clientInfo = null;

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
    getHost: () => LOOPBACK_HOST,
    getPort: () => actualPort,
  };
}
