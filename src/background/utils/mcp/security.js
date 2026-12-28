import { DEFAULT_MCP_PORT } from '../../../helpers/constants';

export const MCP_LOOPBACK_HOST = '127.0.0.1';
export const MCP_BRIDGE_WS_PATH = '/bridge';
export const MCP_BRIDGE_PROTOCOL_VERSION = 3;
export const MAX_SEARCH_QUERY_LENGTH = 256;

const MAX_UNBOUNDED_QUANTIFIERS = 2;
const MAX_REPEAT_QUANTIFIERS = 3;
const MAX_BRANCHING_QUANTIFIERS = 6;
const MAX_BRACE_QUANTIFIER_BOUND = 100;

const ALWAYS_SENSITIVE_PARAM_WORDS = new Set([
  'token',
  'tokens',
  'secret',
  'secrets',
  'password',
  'passwords',
  'passwd',
  'pwd',
  'credential',
  'credentials',
  'signature',
  'sig',
  'jwt',
  'oauth',
  'apikey',
  'authorization',
  'auth',
  'bearer',
  'cookie',
  'cookies',
  'session',
  'sessionid',
  'sid',
  'jsessionid',
  'phpsessid',
  'otp',
  'totp',
  'csrf',
  'xsrf',
  'passcode',
]);

const SENSITIVE_KEY_QUALIFIERS = new Set([
  'api',
  'access',
  'auth',
  'aws',
  'bearer',
  'client',
  'encryption',
  'hmac',
  'master',
  'oauth',
  'private',
  'refresh',
  'sas',
  'secret',
  'session',
  'signing',
  'ssh',
  'stripe',
  'token',
  'webhook',
]);

const SENSITIVE_CODE_QUALIFIERS = new Set([
  'access',
  'auth',
  'invite',
  'login',
  'magic',
  'oauth',
  'onetime',
  'otp',
  'pass',
  'pin',
  'recovery',
  'refresh',
  'reset',
  'security',
  'session',
  'token',
  'totp',
  'verification',
  'verify',
]);

const SENSITIVE_BYPASS_QUALIFIERS = new Set(['auth', 'prerender', 'protection', 'token', 'vercel']);

const REDACTABLE_URL_PROTOCOLS = new Set(['http:', 'https:', 'ws:', 'wss:']);
const RELATIVE_URL_DUMMY_ORIGIN = 'https://nextjs-explorer.invalid';

export const createRpcError = (code, message) => {
  const err = new Error(message);
  err.code = code;
  return err;
};

const defineSafeProp = (target, key, value) => {
  if (key === '__proto__') {
    Object.defineProperty(target, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  } else {
    target[key] = value;
  }
};

const tokenizeParamName = (rawKey) => {
  if (typeof rawKey !== 'string' || !rawKey) return [];
  return rawKey
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
};

export const isSensitiveQueryParamName = (rawKey) => {
  if (typeof rawKey !== 'string') return false;
  const trimmed = rawKey.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower === 'key' || lower === 'code') return true;

  const words = tokenizeParamName(trimmed);
  if (words.length === 0) return false;

  for (let i = 0; i < words.length; i++) {
    if (ALWAYS_SENSITIVE_PARAM_WORDS.has(words[i])) {
      return true;
    }
  }

  if (words.includes('key') && words.some((w) => SENSITIVE_KEY_QUALIFIERS.has(w))) {
    return true;
  }

  if (
    words.includes('code') &&
    (words.some((w) => SENSITIVE_CODE_QUALIFIERS.has(w)) ||
      (words.includes('one') && words.includes('time')))
  ) {
    return true;
  }

  if (words.includes('bypass') && words.some((w) => SENSITIVE_BYPASS_QUALIFIERS.has(w))) {
    return true;
  }

  return false;
};

// Structural linear-time regex safety analyzer (rejects nested quantifiers at any depth,
// quantified alternations, backreferences, lookarounds, oversized brace counts, adjacent
// multi-repeat quantifiers, and excessive branching/optional quantifier chains).
export const isPotentiallyUnsafeRegex = (pattern) => {
  if (typeof pattern !== 'string') return false;
  if (pattern.length > MAX_SEARCH_QUERY_LENGTH) return true;

  const createScope = (inheritedPrevRepeat = false) => ({
    hasQuantifier: false,
    hasAlternation: false,
    seenAtom: false,
    prevAtomHadRepeat: inheritedPrevRepeat,
    currentAtomHadRepeat: false,
    currentAtomQuantified: true,
  });

  const scopeStack = [createScope(false)];
  let inCharClass = false;
  let totalUnboundedQuantifiers = 0;
  let totalRepeatQuantifiers = 0;
  let totalBranchingQuantifiers = 0;

  const startAtom = () => {
    const top = scopeStack[scopeStack.length - 1];
    if (!top.seenAtom) {
      top.seenAtom = true;
    } else {
      top.prevAtomHadRepeat = top.currentAtomHadRepeat;
    }
    top.currentAtomHadRepeat = false;
    top.currentAtomQuantified = false;
  };

  const applyQuantifier = ({ isUnbounded, isRepeat, isBranching }) => {
    const top = scopeStack[scopeStack.length - 1];
    if (top.currentAtomQuantified) return true;
    top.currentAtomQuantified = true;

    if (isBranching) {
      totalBranchingQuantifiers += 1;
      if (totalBranchingQuantifiers > MAX_BRANCHING_QUANTIFIERS) return true;
      top.hasQuantifier = true;
    }

    if (isRepeat) {
      if (top.prevAtomHadRepeat) return true;
      totalRepeatQuantifiers += 1;
      if (totalRepeatQuantifiers > MAX_REPEAT_QUANTIFIERS) return true;
      top.currentAtomHadRepeat = true;
    }

    if (isUnbounded) {
      totalUnboundedQuantifiers += 1;
      if (totalUnboundedQuantifiers > MAX_UNBOUNDED_QUANTIFIERS) return true;
    }

    return false;
  };

  const parseBraceQuantifier = (startIdx) => {
    const closeIdx = pattern.indexOf('}', startIdx + 1);
    if (closeIdx === -1) return null;
    const body = pattern.slice(startIdx + 1, closeIdx);
    if (!/^\d+(?:,\d*)?$/.test(body)) return null;
    const hasComma = body.includes(',');
    const [minStr, maxStr] = body.split(',');
    const minVal = Number(minStr);
    if (!Number.isInteger(minVal) || minVal > MAX_BRACE_QUANTIFIER_BOUND) {
      return { endIdx: closeIdx, invalidBound: true };
    }
    if (!hasComma) {
      return {
        endIdx: closeIdx,
        invalidBound: false,
        isUnbounded: false,
        isRepeat: false,
        isBranching: false,
      };
    }
    if (maxStr === '') {
      return {
        endIdx: closeIdx,
        invalidBound: false,
        isUnbounded: true,
        isRepeat: true,
        isBranching: true,
      };
    }
    const maxVal = Number(maxStr);
    if (!Number.isInteger(maxVal) || maxVal < minVal || maxVal > MAX_BRACE_QUANTIFIER_BOUND) {
      return { endIdx: closeIdx, invalidBound: true };
    }
    const span = maxVal - minVal;
    return {
      endIdx: closeIdx,
      invalidBound: false,
      isUnbounded: false,
      isRepeat: span > 1,
      isBranching: span > 0,
    };
  };

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];

    if (ch === '\\') {
      const next = pattern[i + 1];
      if (!next) break;
      if (!inCharClass && ((next >= '1' && next <= '9') || next === 'k')) {
        return true;
      }
      if (!inCharClass) {
        if (next === 'b' || next === 'B') {
          scopeStack[scopeStack.length - 1].currentAtomQuantified = true;
        } else {
          startAtom();
        }
      }
      i += 1;
      continue;
    }

    if (inCharClass) {
      if (ch === ']') {
        inCharClass = false;
      }
      continue;
    }

    if (ch === '[') {
      startAtom();
      inCharClass = true;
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
      startAtom();
      const parentTop = scopeStack[scopeStack.length - 1];
      scopeStack.push(createScope(parentTop.prevAtomHadRepeat));
      if (pattern[i + 1] === '?') {
        if (pattern[i + 2] === ':') {
          i += 2;
        } else if (pattern[i + 2] === '<') {
          const closeAngle = pattern.indexOf('>', i + 3);
          if (closeAngle !== -1) {
            i = closeAngle;
          }
        }
      }
      continue;
    }

    if (ch === '|') {
      const top = scopeStack[scopeStack.length - 1];
      if (scopeStack.length > 1) {
        top.hasAlternation = true;
      }
      top.seenAtom = false;
      top.prevAtomHadRepeat = false;
      top.currentAtomHadRepeat = false;
      top.currentAtomQuantified = true;
      continue;
    }

    if (ch === ')') {
      if (scopeStack.length <= 1) {
        continue;
      }
      const closedGroup = scopeStack.pop();
      const parentTop = scopeStack[scopeStack.length - 1];
      const nextCh = pattern[i + 1];
      let hasFollowingQuantifier = false;

      if (nextCh === '+' || nextCh === '*' || nextCh === '?') {
        hasFollowingQuantifier = true;
      } else if (nextCh === '{') {
        if (parseBraceQuantifier(i + 1)) {
          hasFollowingQuantifier = true;
        }
      }

      if (hasFollowingQuantifier && (closedGroup.hasQuantifier || closedGroup.hasAlternation)) {
        return true;
      }
      if (closedGroup.hasQuantifier) {
        parentTop.hasQuantifier = true;
      }
      if (closedGroup.hasAlternation && scopeStack.length > 1) {
        parentTop.hasAlternation = true;
      }
      if (!hasFollowingQuantifier && closedGroup.currentAtomHadRepeat) {
        parentTop.currentAtomHadRepeat = true;
      }
      parentTop.currentAtomQuantified = false;
      continue;
    }

    if (ch === '+' || ch === '*') {
      if (applyQuantifier({ isUnbounded: true, isRepeat: true, isBranching: true })) {
        return true;
      }
      if (pattern[i + 1] === '?') i += 1;
      continue;
    }

    if (ch === '{') {
      const brace = parseBraceQuantifier(i);
      if (brace) {
        if (brace.invalidBound) return true;
        if (
          applyQuantifier({
            isUnbounded: brace.isUnbounded,
            isRepeat: brace.isRepeat,
            isBranching: brace.isBranching,
          })
        ) {
          return true;
        }
        i = brace.endIdx;
        if (pattern[i + 1] === '?') i += 1;
        continue;
      }
    }

    if (ch === '?') {
      if (applyQuantifier({ isUnbounded: false, isRepeat: false, isBranching: true })) {
        return true;
      }
      if (pattern[i + 1] === '?') i += 1;
      continue;
    }

    if (ch === '^' || ch === '$') {
      scopeStack[scopeStack.length - 1].currentAtomQuantified = true;
      continue;
    }

    startAtom();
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
    if (isSensitiveQueryParamName(key)) {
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
    defineSafeProp(sanitized, key, isSensitiveQueryParamName(key) ? '[REDACTED]' : value);
  }
  return sanitized;
};

const redactParsedUrl = (parsed) => {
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
    if (isSensitiveQueryParamName(key)) {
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

  return mutated;
};

export const redactSensitiveUrl = (rawUrl) => {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '';
  const trimmed = rawUrl.trim();
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed);

  try {
    if (hasExplicitScheme) {
      const parsed = new URL(trimmed);
      if (!REDACTABLE_URL_PROTOCOLS.has(parsed.protocol)) {
        return rawUrl;
      }
      return redactParsedUrl(parsed) ? parsed.toString() : rawUrl;
    }

    if (!trimmed.includes('?') && !trimmed.includes('#')) {
      return rawUrl;
    }

    const parsedRelative = new URL(trimmed, RELATIVE_URL_DUMMY_ORIGIN);
    if (!redactParsedUrl(parsedRelative)) {
      return rawUrl;
    }

    if (trimmed.startsWith('?')) {
      return `${parsedRelative.search}${parsedRelative.hash}`;
    }
    if (trimmed.startsWith('#')) {
      return parsedRelative.hash;
    }
    const rebuilt = `${parsedRelative.pathname}${parsedRelative.search}${parsedRelative.hash}`;
    return trimmed.startsWith('/') ? rebuilt : rebuilt.replace(/^\//, '');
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

  const url = `ws://${MCP_LOOPBACK_HOST}:${port}${MCP_BRIDGE_WS_PATH}`;
  const parsed = new URL(url);
  if (
    parsed.protocol !== 'ws:' ||
    parsed.hostname !== MCP_LOOPBACK_HOST ||
    Number(parsed.port) !== port ||
    parsed.pathname !== MCP_BRIDGE_WS_PATH
  ) {
    throw createRpcError('INVALID_ENDPOINT', `Invalid loopback WebSocket endpoint: ${url}`);
  }

  return { host: MCP_LOOPBACK_HOST, port, url };
}
