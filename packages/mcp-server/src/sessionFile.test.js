import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  SESSION_DIR_ENV,
  SESSION_DIR_NAME,
  SESSION_FILE_NAME,
  removeSessionFile,
  resolveSessionFilePath,
  writeSessionFile,
} from './sessionFile.js';

describe('sessionFile unit tests', () => {
  it('resolves session file path from explicit dir, env var, or home directory', () => {
    const explicit = resolveSessionFilePath({ sessionDir: '/tmp/my-session' });
    assert.equal(explicit.dir, '/tmp/my-session');
    assert.equal(explicit.filePath, path.join('/tmp/my-session', SESSION_FILE_NAME));

    const fromEnv = resolveSessionFilePath({ env: { [SESSION_DIR_ENV]: '/tmp/env-session' } });
    assert.equal(fromEnv.dir, '/tmp/env-session');
    assert.equal(fromEnv.filePath, path.join('/tmp/env-session', SESSION_FILE_NAME));

    const fallback = resolveSessionFilePath({ env: {} });
    assert.equal(fallback.dir, path.join(os.homedir(), SESSION_DIR_NAME));
    assert.equal(fallback.filePath, path.join(os.homedir(), SESSION_DIR_NAME, SESSION_FILE_NAME));
  });

  it('rejects invalid ports and writes non-secret 0600 metadata inside 0700 dir', async () => {
    const tmpBase = await mkdtemp(path.join(os.tmpdir(), 'nextjs-session-unit-'));
    const sessionDir = path.join(tmpBase, '.nextjs-explorer');

    try {
      await assert.rejects(() => writeSessionFile({ port: 0, sessionDir }), /Invalid session port/);
      await assert.rejects(
        () => writeSessionFile({ port: 70000, sessionDir }),
        /Invalid session port/
      );
      await assert.rejects(
        () => writeSessionFile({ port: '19372', sessionDir }),
        /Invalid session port/
      );

      const { filePath, session } = await writeSessionFile({
        port: 19372,
        pid: 12345,
        startedAt: '2026-12-20T00:00:00.000Z',
        sessionDir,
      });

      assert.deepEqual(session, {
        port: 19372,
        pid: 12345,
        startedAt: '2026-12-20T00:00:00.000Z',
      });
      assert.equal('token' in session, false);
      assert.equal((await stat(sessionDir)).mode & 0o777, 0o700);
      assert.equal((await stat(filePath)).mode & 0o777, 0o600);
      assert.deepEqual(JSON.parse(await readFile(filePath, 'utf8')), session);
    } finally {
      await rm(tmpBase, { recursive: true, force: true });
    }
  });

  it('removeSessionFile respects expectedPid, handles missing/empty paths, and refuses symlinks', async () => {
    const tmpBase = await mkdtemp(path.join(os.tmpdir(), 'nextjs-session-remove-'));
    const sessionDir = path.join(tmpBase, '.nextjs-explorer');

    try {
      assert.equal(await removeSessionFile(''), false);
      assert.equal(await removeSessionFile(path.join(sessionDir, 'missing.json')), false);

      const { filePath } = await writeSessionFile({ port: 19372, pid: 555, sessionDir });

      // Wrong pid leaves file untouched
      assert.equal(await removeSessionFile(filePath, { expectedPid: 999 }), false);
      assert.equal(JSON.parse(await readFile(filePath, 'utf8')).pid, 555);

      // Matching pid removes file cleanly
      assert.equal(await removeSessionFile(filePath, { expectedPid: 555 }), true);
      assert.equal(await removeSessionFile(filePath, { expectedPid: 555 }), false);

      // Refuses to unlink symlinked session file
      const decoy = path.join(tmpBase, 'decoy.json');
      await writeFile(decoy, JSON.stringify({ pid: 555 }));
      await symlink(decoy, filePath);
      assert.equal(await removeSessionFile(filePath, { expectedPid: 555 }), false);
      assert.equal(JSON.parse(await readFile(decoy, 'utf8')).pid, 555);
    } finally {
      await rm(tmpBase, { recursive: true, force: true });
    }
  });
});
