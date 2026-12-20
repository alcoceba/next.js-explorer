import crypto from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { chmod, lstat, mkdir, open, rename, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const SESSION_DIR_NAME = '.nextjs-explorer';
export const AUTH_TOKEN_FILE_NAME = 'auth-token';
export const SESSION_DIR_ENV = 'NEXTJS_EXPLORER_MCP_SESSION_DIR';

const SAFE_TOKEN_REGEX = /^[A-Za-z0-9._-]{16,256}$/;

export function generateAuthToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function isValidAuthToken(candidate) {
  return typeof candidate === 'string' && SAFE_TOKEN_REGEX.test(candidate);
}

export function resolveAuthTokenPath({ sessionDir, env = process.env } = {}) {
  const dir = sessionDir || env[SESSION_DIR_ENV] || path.join(os.homedir(), SESSION_DIR_NAME);
  return {
    dir,
    filePath: path.join(dir, AUTH_TOKEN_FILE_NAME),
  };
}

export async function assertNotSymlink(targetPath) {
  try {
    const stats = await lstat(targetPath);
    if (stats.isSymbolicLink()) {
      throw new Error(`Refusing to read or write symlinked path: ${targetPath}`);
    }
    return stats;
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

export function assertOwnedByCurrentUser(stats, targetPath) {
  if (typeof process.getuid === 'function' && typeof stats?.uid === 'number') {
    if (stats.uid !== process.getuid()) {
      throw new Error(`Refusing to trust path owned by another user: ${targetPath}`);
    }
  }
}

export async function verifySafePrivateDir(dir, { create = false } = {}) {
  if (create) {
    await mkdir(dir, { recursive: true, mode: 0o700 });
  }
  const dirStats = await assertNotSymlink(dir);
  if (!dirStats) {
    return null;
  }
  if (!dirStats.isDirectory()) {
    throw new Error(`Session directory path is not a directory: ${dir}`);
  }
  assertOwnedByCurrentUser(dirStats, dir);
  if (process.platform !== 'win32') {
    await chmod(dir, 0o700);
  }
  return dirStats;
}

export async function readPrivateFileNoFollow(filePath) {
  const flags = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW || 0);
  let handle;
  try {
    handle = await open(filePath, flags);
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return null;
    }
    if (error && (error.code === 'ELOOP' || error.code === 'EMLINK')) {
      throw new Error(`Refusing to read symlinked path: ${filePath}`);
    }
    throw error;
  }

  try {
    const stats = await handle.stat();
    if (!stats.isFile()) {
      throw new Error(`Private file path is not a regular file: ${filePath}`);
    }
    assertOwnedByCurrentUser(stats, filePath);
    const content = await handle.readFile({ encoding: 'utf8' });
    if (process.platform !== 'win32') {
      await handle.chmod(0o600);
    }
    return content;
  } finally {
    await handle.close().catch(() => {});
  }
}

export async function atomicWritePrivateFile(dir, filePath, content) {
  await verifySafePrivateDir(dir, { create: true });
  await assertNotSymlink(filePath);

  const tmpName = `.${path.basename(filePath)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  const tmpPath = path.join(dir, tmpName);

  try {
    await writeFile(tmpPath, content, {
      encoding: 'utf8',
      mode: 0o600,
      flag: 'wx',
    });
    if (process.platform !== 'win32') {
      await chmod(tmpPath, 0o600);
    }
    await rename(tmpPath, filePath);
    if (process.platform !== 'win32') {
      await chmod(filePath, 0o600);
    }
  } catch (error) {
    await unlink(tmpPath).catch(() => {});
    throw error;
  }
}

export async function writeAuthToken(token, { sessionDir, env = process.env } = {}) {
  if (!isValidAuthToken(token)) {
    throw new Error(
      'Auth token must be 16-256 characters using only letters, digits, ".", "_", or "-".'
    );
  }
  const { dir, filePath } = resolveAuthTokenPath({ sessionDir, env });
  await atomicWritePrivateFile(dir, filePath, `${token}\n`);
  return { dir, filePath, token };
}

export async function loadOrCreateAuthToken({ sessionDir, env = process.env } = {}) {
  const { dir, filePath } = resolveAuthTokenPath({ sessionDir, env });
  const dirStats = await verifySafePrivateDir(dir, { create: false });

  if (dirStats) {
    const content = await readPrivateFileNoFollow(filePath);
    if (content !== null) {
      const raw = content.trim();
      if (isValidAuthToken(raw)) {
        return { dir, filePath, token: raw, created: false };
      }
    }
  }

  const token = generateAuthToken();
  await writeAuthToken(token, { sessionDir, env });
  return { dir, filePath, token, created: true };
}

export async function rotateAuthToken({ sessionDir, env = process.env } = {}) {
  const token = generateAuthToken();
  const written = await writeAuthToken(token, { sessionDir, env });
  return { ...written, rotated: true };
}
