import { DEFAULT_MCP_PORT } from '../../../helpers/constants';

export const MCP_LOOPBACK_HOST = '127.0.0.1';
export const MCP_AUTH_PROTOCOL_VERSION = 2;
export const MAX_SEARCH_QUERY_LENGTH = 256;

const MAX_UNBOUNDED_QUANTIFIERS = 3;

// Matches delimited and camelCase/compound sensitive parameter names (e.g. accessToken, id_token, AWSAccessKeyId, sessionId).
const SENSITIVE_QUERY_PARAM_REGEX =
  /(?:^|[_-])(?:token|code|key|sig|signature|auth|jwt|oauth|session|secret|password|passwd|credential)(?:$|[_-])|(?:access|id|refresh|auth|reset|verify|csrf|xsrf|session|api|client|private|bearer|aws|oauth)(?:[_-]?)(?:token|key|secret|id|code|sig|signature)|(?:api[_-]?key|pass(?:word|wd)|secret|jwt|credential)/i;

const textEncoder = new TextEncoder();

export const createRpcError = (code, message) => {
  const err = new Error(message);
  err.code = code;
  return err;
};

const bytesToHex = (bytes) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

export const constantTimeHexEqual = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length === 0) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
};

export const generateClientNonce = () => {
  if (typeof globalThis.crypto?.getRandomValues !== 'function') {
    throw createRpcError('CRYPTO_UNAVAILABLE', 'Web Crypto getRandomValues is unavailable.');
  }
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
};

export async function computeHmacSha256Hex(secret, message) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || typeof subtle.importKey !== 'function' || typeof subtle.sign !== 'function') {
    throw createRpcError('CRYPTO_UNAVAILABLE', 'Web Crypto SubtleCrypto HMAC is unavailable.');
  }
  const key = await subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await subtle.sign('HMAC', key, textEncoder.encode(message));
  return bytesToHex(new Uint8Array(signature));
}

export const computeClientAuthHmac = (secret, serverNonce, clientNonce) =>
  computeHmacSha256Hex(
    secret,
    `nextjs-explorer-mcp:v${MCP_AUTH_PROTOCOL_VERSION}:client:${serverNonce}:${clientNonce}`
  );

export const computeServerAuthHmac = (secret, clientNonce, serverNonce) =>
  computeHmacSha256Hex(
    secret,
    `nextjs-explorer-mcp:v${MCP_AUTH_PROTOCOL_VERSION}:server:${clientNonce}:${serverNonce}`
  );

// Structural linear-time regex safety analyzer (rejects nested quantifiers at any depth,
// quantified alternations, backreferences, lookarounds, and consecutive unbounded quantifiers).
export const isPotentiallyUnsafeRegex = (pattern) => {
  if (typeof pattern !== 'string') return false;
  if (pattern.length > MAX_SEARCH_QUERY_LENGTH) return true;

  const groupStack = [];
  let inCharClass = false;
  let totalUnboundedQuantifiers = 0;
  let prevWasUnboundedQuantifier = false;

  const parseBraceQuantifier = (startIdx) => {
    const closeIdx = pattern.indexOf('}', startIdx + 1);
    if (closeIdx === -1) return null;
    const body = pattern.slice(startIdx + 1, closeIdx);
    if (!/^\d+(?:,\d*)?$/.test(body)) return null;
    const [minStr, maxStr] = body.split(',');
    const isUnbounded = maxStr === '' || Number(maxStr) > 20 || Number(minStr) > 20;
    return { endIdx: closeIdx, isUnbounded };
  };

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];

    if (ch === '\\') {
      const next = pattern[i + 1];
      if (!next) break;
      if (!inCharClass && ((next >= '1' && next <= '9') || next === 'k')) {
        return true;
      }
      i += 1;
      prevWasUnboundedQuantifier = false;
      continue;
    }

    if (inCharClass) {
      if (ch === ']') {
        inCharClass = false;
        prevWasUnboundedQuantifier = false;
      }
      continue;
    }

    if (ch === '[') {
      inCharClass = true;
      prevWasUnboundedQuantifier = false;
      continue;
    }

    if (ch === '(') {
      if (pattern[i + 1] === '?') {
        const afterQ = pattern[i + 2];
        if (afterQ === '=' || afterQ === '!' || afterQ === '<') {
          if (afterQ !== '<' || pattern[i + 3] === '=' || pattern[i + 3] === '!') {
            return true;
          }
        }
      }
      groupStack.push({ hasQuantifier: false, hasAlternation: false });
      prevWasUnboundedQuantifier = false;
      continue;
    }

    if (ch === '|') {
      if (groupStack.length > 0) {
        groupStack[groupStack.length - 1].hasAlternation = true;
      }
      prevWasUnboundedQuantifier = false;
      continue;
    }

    if (ch === ')') {
      const closedGroup = groupStack.pop();
      const nextCh = pattern[i + 1];
      let hasFollowingQuantifier = false;

      if (nextCh === '+' || nextCh === '*') {
        hasFollowingQuantifier = true;
      } else if (nextCh === '{') {
        if (parseBraceQuantifier(i + 1)) {
          hasFollowingQuantifier = true;
        }
      }

      if (closedGroup) {
        if (hasFollowingQuantifier && (closedGroup.hasQuantifier || closedGroup.hasAlternation)) {
          return true;
        }
        if (groupStack.length > 0) {
          if (closedGroup.hasQuantifier || hasFollowingQuantifier) {
            groupStack[groupStack.length - 1].hasQuantifier = true;
          }
          if (closedGroup.hasAlternation) {
            groupStack[groupStack.length - 1].hasAlternation = true;
          }
        }
      }
      if (!hasFollowingQuantifier) {
        prevWasUnboundedQuantifier = false;
      }
      continue;
    }

    if (ch === '+' || ch === '*') {
      if (prevWasUnboundedQuantifier) return true;
      totalUnboundedQuantifiers += 1;
      if (totalUnboundedQuantifiers > MAX_UNBOUNDED_QUANTIFIERS) return true;
      prevWasUnboundedQuantifier = true;
      if (groupStack.length > 0) {
        groupStack[groupStack.length - 1].hasQuantifier = true;
      }
      if (pattern[i + 1] === '?') i += 1;
      continue;
    }

    if (ch === '{') {
      const brace = parseBraceQuantifier(i);
      if (brace) {
        if (brace.isUnbounded) {
          if (prevWasUnboundedQuantifier) return true;
          totalUnboundedQuantifiers += 1;
          if (totalUnboundedQuantifiers > MAX_UNBOUNDED_QUANTIFIERS) return true;
          prevWasUnboundedQuantifier = true;
        } else {
          prevWasUnboundedQuantifier = false;
        }
        if (groupStack.length > 0) {
          groupStack[groupStack.length - 1].hasQuantifier = true;
        }
        i = brace.endIdx;
        if (pattern[i + 1] === '?') i += 1;
        continue;
      }
    }

    if (ch === '?') {
      if (groupStack.length > 0 && pattern[i - 1] !== '(') {
        groupStack[groupStack.length - 1].hasQuantifier = true;
      }
      prevWasUnboundedQuantifier = false;
      continue;
    }

    if (
      ch === '.' &&
      prevWasUnboundedQuantifier &&
      (pattern[i + 1] === '*' || pattern[i + 1] === '+')
    ) {
      return true;
    }

    if (pattern[i + 1] !== '*' && pattern[i + 1] !== '+') {
      prevWasUnboundedQuantifier = false;
    }
  }

  return false;
};

const redactParamString = (rawParams) => {
  if (!rawParams || !rawParams.includes('=')) {
    return { value: rawParams, mutated: false };
  }
  const params = new URLSearchParams(rawParams);
  let mutated = false;
  const keys = Array.from(new Set(params.keys()));
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (SENSITIVE_QUERY_PARAM_REGEX.test(key)) {
      params.set(key, '[REDACTED]');
      mutated = true;
    }
  }
  return { value: mutated ? params.toString() : rawParams, mutated };
};

export const redactSensitiveQueryObject = (query) => {
  if (!query || typeof query !== 'object' || Array.isArray(query)) {
    return query;
  }
  const sanitized = {};
  for (const [key, value] of Object.entries(query)) {
    sanitized[key] = SENSITIVE_QUERY_PARAM_REGEX.test(key) ? '[REDACTED]' : value;
  }
  return sanitized;
};

export const redactSensitiveUrl = (rawUrl) => {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '';
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return rawUrl;
    }
    let mutated = false;

    if (parsed.username) {
      parsed.username = 'REDACTED';
      mutated = true;
    }
    if (parsed.password) {
      parsed.password = 'REDACTED';
      mutated = true;
    }

    const keys = Array.from(new Set(parsed.searchParams.keys()));
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (SENSITIVE_QUERY_PARAM_REGEX.test(key)) {
        parsed.searchParams.set(key, '[REDACTED]');
        mutated = true;
      }
    }

    if (parsed.hash && parsed.hash.length > 1) {
      const hashBody = parsed.hash.slice(1);
      const qIdx = hashBody.indexOf('?');
      if (qIdx !== -1) {
        const prefix = hashBody.slice(0, qIdx + 1);
        const { value: redactedTail, mutated: tailMutated } = redactParamString(
          hashBody.slice(qIdx + 1)
        );
        if (tailMutated) {
          parsed.hash = `#${prefix}${redactedTail}`;
          mutated = true;
        }
      } else {
        const { value: redactedHash, mutated: hashMutated } = redactParamString(hashBody);
        if (hashMutated) {
          parsed.hash = `#${redactedHash}`;
          mutated = true;
        }
      }
    }

    return mutated ? parsed.toString() : rawUrl;
  } catch {
    return rawUrl;
  }
};

export function validateLoopbackEndpoint({
  host = MCP_LOOPBACK_HOST,
  port = DEFAULT_MCP_PORT,
} = {}) {
  if (host !== MCP_LOOPBACK_HOST) {
    throw createRpcError(
      'INVALID_ENDPOINT',
      `Refusing non-loopback host "${String(host)}". Local MCP Bridge only connects to ${MCP_LOOPBACK_HOST}.`
    );
  }

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw createRpcError(
      'INVALID_ENDPOINT',
      `Invalid port "${String(port)}". Expected an integer between 1 and 65535.`
    );
  }

  const url = `ws://${MCP_LOOPBACK_HOST}:${port}`;
  const parsed = new URL(url);
  if (
    parsed.protocol !== 'ws:' ||
    parsed.hostname !== MCP_LOOPBACK_HOST ||
    Number(parsed.port) !== port
  ) {
    throw createRpcError('INVALID_ENDPOINT', `Invalid loopback WebSocket endpoint: ${url}`);
  }

  return { host: MCP_LOOPBACK_HOST, port, url };
}
