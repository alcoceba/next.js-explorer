import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  AUTH_TOKEN_FILE_NAME,
  SESSION_DIR_ENV,
  SESSION_DIR_NAME,
  assertNotSymlink,
  atomicWritePrivateFile,
  generateAuthToken,
  isValidAuthToken,
  loadOrCreateAuthToken,
  resolveAuthTokenPath,
  rotateAuthToken,
  writeAuthToken,
} from './authToken.js';

describe('authToken unit tests', () => {
  it('generates cryptographically random 64-char hex tokens and validates formats strictly', () => {
    const a = generateAuthToken();
    const b = generateAuthToken();
    assert.match(a, /^[0-9a-f]{64}$/);
    assert.match(b, /^[0-9a-f]{64}$/);
    assert.notEqual(a, b);

    assert.equal(isValidAuthToken(a), true);
    assert.equal(isValidAuthToken('valid_token-1234.abcd'), true);
    assert.equal(isValidAuthToken('short-123'), false);
    assert.equal(isValidAuthToken('a'.repeat(257)), false);
    assert.equal(isValidAuthToken('bad token with spaces 123456'), false);
    assert.equal(isValidAuthToken('bad;token$(evil)123456'), false);
    assert.equal(isValidAuthToken(null), false);
    assert.equal(isValidAuthToken(1234567890123456), false);
  });

  it('resolves auth token path using explicit sessionDir, env override, or homedir default', () => {
    const explicit = resolveAuthTokenPath({ sessionDir: '/tmp/explicit-dir' });
    assert.equal(explicit.dir, '/tmp/explicit-dir');
    assert.equal(explicit.filePath, path.join('/tmp/explicit-dir', AUTH_TOKEN_FILE_NAME));

    const fromEnv = resolveAuthTokenPath({ env: { [SESSION_DIR_ENV]: '/tmp/env-dir' } });
    assert.equal(fromEnv.dir, '/tmp/env-dir');
    assert.equal(fromEnv.filePath, path.join('/tmp/env-dir', AUTH_TOKEN_FILE_NAME));

    const fallback = resolveAuthTokenPath({ env: {} });
    assert.equal(fallback.dir, path.join(os.homedir(), SESSION_DIR_NAME));
    assert.equal(fallback.filePath, path.join(os.homedir(), SESSION_DIR_NAME, AUTH_TOKEN_FILE_NAME));
  });

  it('assertNotSymlink returns null for missing path, stats for regular file, and throws on symlinks', async () => {
    const tmpBase = await mkdtemp(path.join(os.tmpdir(), 'nextjs-auth-symlink-'));
    try {
      const missing = path.join(tmpBase, 'missing');
      assert.equal(await assertNotSymlink(missing), null);

      const realFile = path.join(tmpBase, 'real.txt');
      await writeFile(realFile, 'ok');
      const stats = await assertNotSymlink(realFile);
      assert.equal(stats.isFile(), true);

      const linkPath = path.join(tmpBase, 'link.txt');
      await symlink(realFile, linkPath);
      await assert.rejects(() => assertNotSymlink(linkPath), /Refusing.*symlink/);
    } finally {
      await rm(tmpBase, { recursive: true, force: true });
    }
  });

  it('writeAuthToken rejects invalid tokens and writes valid tokens atomically with 0700/0600 permissions', async () => {
    const tmpBase = await mkdtemp(path.join(os.tmpdir(), 'nextjs-auth-write-'));
    const sessionDir = path.join(tmpBase, '.nextjs-explorer');
    try {
      await assert.rejects(() => writeAuthToken('too-short', { sessionDir }), /16-256 characters/);
      await assert.rejects(
        () => writeAuthToken('bad$(cmd)injection12345', { sessionDir }),
        /16-256 characters/
      );

      const token = generateAuthToken();
      const written = await writeAuthToken(token, { sessionDir });
      assert.equal(written.token, token);
      assert.equal((await readFile(written.filePath, 'utf8')).trim(), token);
      assert.equal((await stat(sessionDir)).mode & 0o777, 0o700);
      assert.equal((await stat(written.filePath)).mode & 0o777, 0o600);
    } finally {
      await rm(tmpBase, { recursive: true, force: true });
    }
  });

  it('loadOrCreateAuthToken creates once, reuses valid token, regenerates corrupt token, and rejects directories/symlinks', async () => {
    const tmpBase = await mkdtemp(path.join(os.tmpdir(), 'nextjs-auth-load-'));
    const sessionDir = path.join(tmpBase, '.nextjs-explorer');
    try {
      const created = await loadOrCreateAuthToken({ sessionDir });
      assert.equal(created.created, true);
      assert.match(created.token, /^[0-9a-f]{64}$/);

      const loaded = await loadOrCreateAuthToken({ sessionDir });
      assert.equal(loaded.created, false);
      assert.equal(loaded.token, created.token);

      // Corrupt file content triggers clean regeneration
      await writeFile(created.filePath, 'corrupt\n', { mode: 0o600 });
      const regenerated = await loadOrCreateAuthToken({ sessionDir });
      assert.equal(regenerated.created, true);
      assert.notEqual(regenerated.token, created.token);

      // Rotate creates a brand-new token
      const rotated = await rotateAuthToken({ sessionDir });
      assert.equal(rotated.rotated, true);
      assert.notEqual(rotated.token, regenerated.token);
      assert.equal((await readFile(rotated.filePath, 'utf8')).trim(), rotated.token);

      // Non-regular file (directory at auth-token path) is rejected
      await rm(rotated.filePath);
      await mkdir(rotated.filePath);
      await assert.rejects(() => loadOrCreateAuthToken({ sessionDir }), /not a regular file/);
    } finally {
      await rm(tmpBase, { recursive: true, force: true });
    }
  });

  it('atomicWritePrivateFile rejects a non-directory sessionDir path', async () => {
    const tmpBase = await mkdtemp(path.join(os.tmpdir(), 'nextjs-auth-notdir-'));
    const fileAsDir = path.join(tmpBase, 'not-a-dir');
    try {
      await writeFile(fileAsDir, 'file');
      await assert.rejects(
        () => atomicWritePrivateFile(fileAsDir, path.join(fileAsDir, 'auth-token'), 'data'),
        /EEXIST|not a directory/
      );
    } finally {
      await rm(tmpBase, { recursive: true, force: true });
    }
  });
});
