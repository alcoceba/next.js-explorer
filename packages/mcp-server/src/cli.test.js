import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { PORT_ENV, TOKEN_ENV, formatHelpText, parseCliArgs, runCli } from './cli.js';
import { SERVER_NAME, SERVER_VERSION } from './mcpServer.js';

const execFileAsync = promisify(execFile);
const CLI_PATH = fileURLToPath(new URL('./cli.js', import.meta.url));

describe('cli unit tests', () => {
  it('formatHelpText includes server name, dynamic version, and security options', () => {
    const text = formatHelpText();
    assert.match(text, new RegExp(`${SERVER_NAME} v${SERVER_VERSION}`));
    assert.match(text, /--port <number>/);
    assert.match(text, /--print-token/);
    assert.match(text, /--rotate-token/);
    assert.match(text, /HMAC-SHA256/);
  });

  it('parseCliArgs handles all flags, equals forms, env vars, and validation errors', () => {
    assert.deepEqual(parseCliArgs([], {}), {
      help: false,
      printToken: false,
      rotateToken: false,
      port: 19372,
      token: null,
      tokenFromCliFlag: false,
    });

    assert.deepEqual(
      parseCliArgs(['-p', '19500', '-t', 'override-token-123456'], {
        [PORT_ENV]: '19400',
        [TOKEN_ENV]: 'env-token-1234567890',
      }),
      {
        help: false,
        printToken: false,
        rotateToken: false,
        port: 19500,
        token: 'override-token-123456',
        tokenFromCliFlag: true,
      }
    );

    assert.deepEqual(parseCliArgs(['--port=19600', '--token=eq-token-12345678', '-h'], {}), {
      help: true,
      printToken: false,
      rotateToken: false,
      port: 19600,
      token: 'eq-token-12345678',
      tokenFromCliFlag: true,
    });

    assert.throws(() => parseCliArgs(['--port'], {}), /Missing value for --port/);
    assert.throws(() => parseCliArgs(['--port=99999'], {}), /Invalid --port/);
    assert.throws(() => parseCliArgs(['--token='], {}), /Missing value for --token/);
    assert.throws(() => parseCliArgs([], { [PORT_ENV]: 'invalid' }), /Invalid NEXTJS_EXPLORER_MCP_PORT/);
    assert.throws(() => parseCliArgs(['--bogus'], {}), /Unknown argument/);
  });

  it('runCli handles --help, --print-token, --rotate-token, and rejects invalid override tokens', async () => {
    const tmpBase = await mkdtemp(path.join(os.tmpdir(), 'nextjs-cli-unit-'));
    const sessionDir = path.join(tmpBase, '.nextjs-explorer');
    const env = { ...process.env, NEXTJS_EXPLORER_MCP_SESSION_DIR: sessionDir };

    try {
      const helpRes = await execFileAsync(process.execPath, [CLI_PATH, '--help'], { env });
      assert.equal(helpRes.stdout, '');
      assert.match(helpRes.stderr, /Usage:/);

      const print1 = await execFileAsync(process.execPath, [CLI_PATH, '--print-token'], { env });
      const tok1 = print1.stdout.trim();
      assert.match(tok1, /^[0-9a-f]{64}$/);
      assert.equal(print1.stderr, '');
      assert.equal((await stat(path.join(sessionDir, 'auth-token'))).mode & 0o777, 0o600);

      const rotate1 = await execFileAsync(process.execPath, [CLI_PATH, '--rotate-token'], { env });
      const tok2 = rotate1.stdout.trim();
      assert.match(tok2, /^[0-9a-f]{64}$/);
      assert.notEqual(tok2, tok1);
      assert.equal((await readFile(path.join(sessionDir, 'auth-token'), 'utf8')).trim(), tok2);

      // Invalid token format passed via env/flag fails cleanly
      await assert.rejects(
        () => runCli(['--port', '0', '--token', 'bad;shell'], env),
        /Invalid pairing token format/
      );
    } finally {
      await rm(tmpBase, { recursive: true, force: true });
    }
  });
});
