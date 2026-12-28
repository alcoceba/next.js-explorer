/**
 * Utility functions for flattening JSON data into a flat tree structure
 */

const getValueType = (value) => {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  const type = typeof value;
  if (type === 'number' || type === 'bigint') return 'num';
  if (type === 'string' || type === 'symbol') return 'str';
  if (type === 'boolean') return 'bool';
  if (type === 'object') return 'object';
  return 'unknown';
};

const isExpandable = (value) => {
  if (value === null) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return false;
};

const getChildCount = (value) => {
  if (value === null) return 0;
  if (Array.isArray(value)) return value.length;
  if (typeof value === 'object') return Object.keys(value).length;
  return 0;
};

export const DEFAULT_COPYABLE_TYPES = ['str', 'num', 'bool', 'null', 'object', 'array'];

const IDENTIFIER_REGEX = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

const SAFE_HTTP_URL_PREFIX_REGEX = /^https?:\/\/[^/\s\\]/i;
// eslint-disable-next-line no-control-regex
const UNSAFE_URL_CHAR_REGEX = /[\s\u0000-\u001f\u007f]/;

/**
 * Validates whether a string value is a safe standalone http(s) URL suitable for rendering as a link.
 * @param {*} value
 * @returns {string|null}
 */
export function parseSafeHttpUrl(value) {
  if (
    typeof value !== 'string' ||
    !SAFE_HTTP_URL_PREFIX_REGEX.test(value) ||
    UNSAFE_URL_CHAR_REGEX.test(value)
  ) {
    return null;
  }
  try {
    const parsed = new URL(value);
    if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname) {
      return value;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Formats an array of path segments into a valid JavaScript / JSONPath expression.
 * @param {Array<{ key: string|number, isIndex: boolean }>} pathSegments
 * @returns {string}
 */
export function formatJsonPath(pathSegments) {
  if (!Array.isArray(pathSegments) || pathSegments.length === 0) return '';

  let result = '';
  for (let i = 0; i < pathSegments.length; i++) {
    const { key, isIndex } = pathSegments[i];
    if (isIndex) {
      result += `[${key}]`;
    } else if (IDENTIFIER_REGEX.test(String(key))) {
      result += i === 0 ? String(key) : `.${key}`;
    } else {
      result += `[${JSON.stringify(String(key))}]`;
    }
  }
  return result;
}

const compareKeys = (keyA, keyB) =>
  keyA.localeCompare(keyB, undefined, { sensitivity: 'base' }) || keyA.localeCompare(keyB);

/**
 * Flattens JSON data into an array of row objects
 * @param {object|array} data - The JSON data to flatten
 * @param {Set} expandedPaths - Set of paths that are expanded
 * @param {{ sortMode?: 'original'|'size'|'alpha', getSize?: Function }} [options] - Optional display sorting
 * @returns {Array} Array of row objects
 */
export function flattenJson(data, expandedPaths = new Set(), options = {}) {
  const { sortMode = 'original', getSize } = options;
  const rows = [];

  const traverse = (obj, depth = 0, parentPath = '', parentSegments = []) => {
    if (!obj || typeof obj !== 'object') return;

    const isArray = Array.isArray(obj);
    let entries;
    if (isArray) {
      entries = obj.map((v, i) => [i, v]);
    } else {
      entries = Object.entries(obj);
      if (sortMode === 'alpha') {
        entries.sort(([keyA], [keyB]) => compareKeys(keyA, keyB));
      } else if (sortMode === 'size' && typeof getSize === 'function') {
        entries = entries
          .map(([key, value]) => [key, value, Number(getSize(value)) || 0])
          .sort((a, b) => b[2] - a[2] || compareKeys(a[0], b[0]))
          .map(([key, value]) => [key, value]);
      }
    }

    entries.forEach(([key, value]) => {
      const path = parentPath ? `${parentPath}.${key}` : String(key);
      const pathSegments = [
        ...parentSegments,
        { key: isArray ? key : String(key), isIndex: isArray },
      ];
      const type = getValueType(value);
      const expandable = isExpandable(value);
      const childCount = getChildCount(value);
      const isExpanded = expandedPaths.has(path);

      rows.push({
        path,
        pathSegments,
        key: String(key),
        value,
        depth,
        type,
        expandable,
        childCount,
        isExpanded,
        isClosing: false,
      });

      if (expandable && isExpanded) {
        traverse(value, depth + 1, path, pathSegments);
        rows.push({
          path: `${path}.__closing`,
          key: '',
          value: null,
          depth,
          type: type === 'array' ? 'arrayClose' : 'objectClose',
          expandable: false,
          childCount: 0,
          isExpanded: false,
          isClosing: true,
          closingBracket: type === 'array' ? ']' : '}',
        });
      }
    });
  };

  traverse(data);
  return rows;
}

/**
 * Get all expandable paths from data
 * @param {object|array} data - The JSON data
 * @returns {Set} Set of all expandable paths
 */
export function getAllPaths(data) {
  const paths = new Set();

  const traverse = (obj, parentPath = '') => {
    if (!obj || typeof obj !== 'object') return;

    const entries = Array.isArray(obj) ? obj.map((v, i) => [i, v]) : Object.entries(obj);

    entries.forEach(([key, value]) => {
      const path = parentPath ? `${parentPath}.${key}` : String(key);
      if (isExpandable(value)) {
        paths.add(path);
        traverse(value, path);
      }
    });
  };

  traverse(data);
  return paths;
}

/**
 * Get first level paths only (for default collapsed state)
 * @param {object|array} data - The JSON data
 * @returns {Set} Set of first level expandable paths
 */
export function getFirstLevelPaths(data) {
  const paths = new Set();

  if (!data || typeof data !== 'object') return paths;

  const entries = Array.isArray(data) ? data.map((v, i) => [i, v]) : Object.entries(data);

  entries.forEach(([key, value]) => {
    if (isExpandable(value)) {
      paths.add(String(key));
    }
  });

  return paths;
}

export const DEFAULT_AUTO_EXPAND_MAX_NODES = 50000;
const MAX_AUTO_EXPAND_DEPTH = 256;

/**
 * Returns all expandable paths by default so normal and large Next.js payloads open fully expanded,
 * falling back safely only on extreme payloads (node count > maxNodes or pathological nesting depth).
 * Uses an iterative stack and single-pass key inspection to avoid stack overflows and extra allocations.
 * @param {object|array} data - The JSON data
 * @param {number} maxNodes - Maximum total nodes before falling back
 * @returns {Set} Set of initial expanded paths
 */
export function getInitialExpandedPaths(data, maxNodes = DEFAULT_AUTO_EXPAND_MAX_NODES) {
  if (!data || typeof data !== 'object') return new Set();

  const limit = Number.isFinite(maxNodes) ? maxNodes : DEFAULT_AUTO_EXPAND_MAX_NODES;
  const rootIsArray = Array.isArray(data);
  const rootKeys = rootIsArray ? null : Object.keys(data);
  const rootLength = rootIsArray ? data.length : rootKeys.length;

  if (rootLength === 0) return new Set();
  if (rootLength > limit) {
    return limit <= 0 ? getFirstLevelPaths(data) : new Set();
  }

  const paths = new Set();
  let count = 0;
  const stack = [{ obj: data, parentPath: '', depth: 0, keys: rootKeys, isArray: rootIsArray }];

  while (stack.length > 0) {
    const { obj, parentPath, depth, keys, isArray } = stack.pop();
    const len = isArray ? obj.length : keys.length;
    const childrenToPush = [];

    for (let i = 0; i < len; i++) {
      count++;
      if (count > limit) {
        return getFirstLevelPaths(data);
      }

      const key = isArray ? i : keys[i];
      const val = obj[key];
      if (val !== null && typeof val === 'object') {
        const valIsArray = Array.isArray(val);
        const valKeys = valIsArray ? null : Object.keys(val);
        const valLen = valIsArray ? val.length : valKeys.length;
        if (valLen > 0) {
          if (depth + 1 > MAX_AUTO_EXPAND_DEPTH) {
            return getFirstLevelPaths(data);
          }
          const path = parentPath ? `${parentPath}.${key}` : String(key);
          paths.add(path);
          childrenToPush.push({
            obj: val,
            parentPath: path,
            depth: depth + 1,
            keys: valKeys,
            isArray: valIsArray,
          });
        }
      }
    }

    for (let i = childrenToPush.length - 1; i >= 0; i--) {
      stack.push(childrenToPush[i]);
    }
  }

  return paths;
}

const isSearchablePrimitive = (value) =>
  value === null ||
  typeof value === 'string' ||
  typeof value === 'number' ||
  typeof value === 'bigint' ||
  typeof value === 'boolean';

/**
 * Safely compiles a regular expression pattern for search/highlighting without throwing.
 * @param {string} pattern - Regular expression pattern string
 * @param {{ global?: boolean }} [options] - Compilation flags
 * @returns {{ regex: RegExp|null, error: string|null }}
 */
export function compileSearchRegex(pattern, { global = false } = {}) {
  if (!pattern || typeof pattern !== 'string') {
    return { regex: null, error: null };
  }
  try {
    return { regex: new RegExp(pattern, global ? 'gi' : 'i'), error: null };
  } catch (err) {
    return { regex: null, error: err?.message || 'Invalid regular expression' };
  }
}

const PATH_TOKEN_REGEX = /\[\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')\s*\]|[^\s.[\]]+/g;

/**
 * Splits a literal search query into lowercased path tokens when it expresses a multi-segment
 * path query (whitespace-separated tokens or dot/bracket path notation). Returns null for
 * single-token queries.
 * @param {string} search
 * @returns {string[]|null}
 */
export function parsePathSearchTokens(search) {
  if (!search || typeof search !== 'string') return null;

  const trimmed = search.trim();
  if (!trimmed) return null;

  const tokens = [];
  PATH_TOKEN_REGEX.lastIndex = 0;
  let match;
  while ((match = PATH_TOKEN_REGEX.exec(trimmed)) !== null) {
    const raw =
      match[1] !== undefined
        ? match[1].replace(/\\(.)/g, '$1')
        : match[2] !== undefined
          ? match[2].replace(/\\(.)/g, '$1')
          : match[0];
    if (raw.length > 0) {
      tokens.push(raw.toLowerCase());
    }
  }

  return tokens.length >= 2 ? tokens : null;
}

const matchesPathSegment = (segmentLower, isIndex, token) =>
  isIndex ? segmentLower === token : segmentLower.includes(token);

const matchesPathTokens = (ancestorKeysLower, ancestorIsIndex, keyLower, isIndex, pathTokens) => {
  const precedingCount = pathTokens.length - 1;
  if (ancestorKeysLower.length < precedingCount) {
    return false;
  }

  const lastToken = pathTokens[precedingCount];
  if (!matchesPathSegment(keyLower, isIndex, lastToken)) {
    return false;
  }

  let tokenIdx = 0;
  for (let i = 0; i < ancestorKeysLower.length && tokenIdx < precedingCount; i++) {
    if (matchesPathSegment(ancestorKeysLower[i], ancestorIsIndex[i], pathTokens[tokenIdx])) {
      tokenIdx++;
    }
  }

  return tokenIdx === precedingCount;
};

/**
 * Determines the search substring to highlight inside a row's key cell.
 * Preserves literal and regex highlighting while highlighting the matched leaf token
 * for multi-token path queries only on rows whose path satisfies all preceding tokens.
 * @param {string} search
 * @param {{ key?: string, path?: string, pathSegments?: Array<{ key: string|number, isIndex: boolean }> }} row
 * @param {boolean} [useRegex]
 * @returns {string}
 */
export function getKeyHighlightTerm(search, row, useRegex = false) {
  if (!search || !row) return '';
  if (useRegex) return search;

  const keyLower = String(row.key ?? '').toLowerCase();
  if (keyLower.includes(search.toLowerCase())) {
    return search;
  }

  const pathTokens = parsePathSearchTokens(search);
  if (!pathTokens) return '';

  let ancestorKeysLower;
  let ancestorIsIndex;
  let currentIsIndex = false;

  if (Array.isArray(row.pathSegments) && row.pathSegments.length > 0) {
    const ancestorCount = row.pathSegments.length - 1;
    ancestorKeysLower = new Array(ancestorCount);
    ancestorIsIndex = new Array(ancestorCount);
    for (let i = 0; i < ancestorCount; i++) {
      ancestorKeysLower[i] = String(row.pathSegments[i].key).toLowerCase();
      ancestorIsIndex[i] = Boolean(row.pathSegments[i].isIndex);
    }
    currentIsIndex = Boolean(row.pathSegments[ancestorCount].isIndex);
  } else if (typeof row.path === 'string' && row.path) {
    const parts = row.path.split('.');
    const ancestorCount = Math.max(0, parts.length - 1);
    ancestorKeysLower = new Array(ancestorCount);
    ancestorIsIndex = new Array(ancestorCount);
    for (let i = 0; i < ancestorCount; i++) {
      ancestorKeysLower[i] = parts[i].toLowerCase();
      ancestorIsIndex[i] = false;
    }
  } else {
    return '';
  }

  if (matchesPathTokens(ancestorKeysLower, ancestorIsIndex, keyLower, currentIsIndex, pathTokens)) {
    return pathTokens[pathTokens.length - 1];
  }

  return '';
}

/**
 * Single-pass search over JSON data returning matching paths, their ancestor paths, match count, and any regex error.
 * Value matching only inspects primitive leaf values to avoid false positives on stringified objects/arrays.
 * In literal mode, multi-token queries (whitespace or dot/bracket paths) also match nodes whose
 * key matches the final token and whose ancestors contain all preceding tokens in order.
 * @param {object|array} data - The JSON data
 * @param {string} search - Search term or regular expression pattern
 * @param {string} searchType - 'keys', 'values', or 'both'
 * @param {{ useRegex?: boolean }} [options] - Optional search configuration
 * @returns {{ matchingPaths: Set<string>, ancestorPaths: Set<string>, totalResults: number, error: string|null }}
 */
export function searchJson(data, search, searchType = 'both', options = {}) {
  const matchingPaths = new Set();
  const ancestorPaths = new Set();
  if (!search || !data || typeof data !== 'object') {
    return { matchingPaths, ancestorPaths, totalResults: 0, error: null };
  }

  const {
    useRegex = false,
    maxNodes = Infinity,
    maxValueLength = Infinity,
    maxDurationMs = Infinity,
  } = options || {};
  const checkKeys = searchType === 'keys' || searchType === 'both';
  const checkValues = searchType === 'values' || searchType === 'both';
  const deadline =
    Number.isFinite(maxDurationMs) && maxDurationMs > 0 ? Date.now() + maxDurationMs : Infinity;
  let timedOut = false;
  let regex = null;
  let searchLower = '';
  let pathTokens = null;

  if (useRegex) {
    const compiled = compileSearchRegex(search, { global: false });
    if (compiled.error || !compiled.regex) {
      return { matchingPaths, ancestorPaths, totalResults: 0, error: compiled.error };
    }
    regex = compiled.regex;
  } else {
    searchLower = search.toLowerCase();
    if (checkKeys) {
      pathTokens = parsePathSearchTokens(search);
    }
  }

  const ancestors = [];
  const ancestorKeysLower = [];
  const ancestorIsIndex = [];
  let visitedNodes = 0;

  const traverse = (obj, parentPath = '') => {
    if (visitedNodes >= maxNodes || timedOut) return;
    const isArray = Array.isArray(obj);
    const entries = isArray ? obj.map((v, i) => [i, v]) : Object.entries(obj);

    for (let i = 0; i < entries.length; i++) {
      if (visitedNodes >= maxNodes) break;
      if ((visitedNodes & 63) === 0 && deadline !== Infinity && Date.now() > deadline) {
        timedOut = true;
        break;
      }
      visitedNodes += 1;
      const [key, value] = entries[i];
      const keyStr = String(key);
      const path = parentPath ? `${parentPath}.${key}` : keyStr;
      const keyLower = !useRegex && checkKeys ? keyStr.toLowerCase() : '';

      let matches = false;
      if (checkKeys) {
        if (useRegex) {
          matches = regex.test(
            keyStr.length > maxValueLength ? keyStr.slice(0, maxValueLength) : keyStr
          );
        } else {
          matches =
            keyLower.includes(searchLower) ||
            (pathTokens !== null &&
              matchesPathTokens(ancestorKeysLower, ancestorIsIndex, keyLower, isArray, pathTokens));
        }
      }
      if (!matches && checkValues && isSearchablePrimitive(value)) {
        const rawValueStr = String(value);
        const valueStr =
          rawValueStr.length > maxValueLength ? rawValueStr.slice(0, maxValueLength) : rawValueStr;
        matches = useRegex ? regex.test(valueStr) : valueStr.toLowerCase().includes(searchLower);
      }

      if (matches) {
        matchingPaths.add(path);
        for (let a = 0; a < ancestors.length; a++) {
          ancestorPaths.add(ancestors[a]);
        }
      }

      if (value !== null && typeof value === 'object' && isExpandable(value)) {
        ancestors.push(path);
        if (pathTokens !== null) {
          ancestorKeysLower.push(keyLower);
          ancestorIsIndex.push(isArray);
        }
        traverse(value, path);
        if (pathTokens !== null) {
          ancestorKeysLower.pop();
          ancestorIsIndex.pop();
        }
        ancestors.pop();
      }
    }
  };

  traverse(data);
  if (timedOut) {
    return {
      matchingPaths: new Set(),
      ancestorPaths: new Set(),
      totalResults: 0,
      error: 'Search exceeded time budget.',
    };
  }
  return { matchingPaths, ancestorPaths, totalResults: matchingPaths.size, error: null };
}
