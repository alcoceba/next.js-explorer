import { unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  SESSION_DIR_ENV,
  SESSION_DIR_NAME,
  assertNotSymlink,
  atomicWritePrivateFile,
  readPrivateFileNoFollow,
} from './authToken.js';

export { SESSION_DIR_ENV, SESSION_DIR_NAME };
export const SESSION_FILE_NAME = 'mcp-session.json';

export function resolveSessionFilePath({ sessionDir, env = process.env } = {}) {
  const dir = sessionDir || env[SESSION_DIR_ENV] || path.join(os.homedir(), SESSION_DIR_NAME);
  return {
    dir,
    filePath: path.join(dir, SESSION_FILE_NAME),
  };
}

/**
 * Persists non-secret bridge runtime metadata ({ port, pid, startedAt }) with 0600 permissions
 * inside a 0700 directory. The pairing token is stored separately in `~/.nextjs-explorer/auth-token`.
 */
export async function writeSessionFile({
  port,
  pid = process.pid,
  startedAt = new Date().toISOString(),
  sessionDir,
  env = process.env,
} = {}) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid session port: ${port}`);
  }

  const { dir, filePath } = resolveSessionFilePath({ sessionDir, env });
  const session = { port, pid, startedAt };

  await atomicWritePrivateFile(dir, filePath, `${JSON.stringify(session, null, 2)}\n`);

  return { dir, filePath, session };
}

export async function removeSessionFile(filePath, { expectedPid } = {}) {
  if (!filePath) return false;

  try {
    const stats = await assertNotSymlink(filePath);
    if (!stats) return false;
  } catch {
    return false;
  }

  if (expectedPid !== undefined) {
    try {
      const raw = await readPrivateFileNoFollow(filePath);
      if (raw === null) return false;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.pid === 'number' && parsed.pid !== expectedPid) {
        return false;
      }
    } catch (error) {
      if (error && error.code === 'ENOENT') {
        return false;
      }
      return false;
    }
  }

  try {
    await unlink(filePath);
    return true;
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}
