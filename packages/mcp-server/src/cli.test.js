import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ALLOWED_ORIGINS_ENV, PORT_ENV, formatHelpText, parseCliArgs } from './cli.js';
import { SERVER_NAME, SERVER_VERSION } from './mcpServer.js';

const execFileAsync = promisify(execFile);
const CLI_PATH = fileURLToPath(new URL('./cli.js', import.meta.url));

describe('cli unit tests', () => {
  it('formatHelpText includes server name, dynamic version, and zero-config multi-IDE notes', () => {
    const text = formatHelpText();
    assert.match(text, new RegExp(`${SERVER_NAME} v${SERVER_VERSION}`));
    assert.match(text, /--port <number>/);
    assert.match(text, /Origin/);
    assert.match(text, /Leader\/Follower/);
  });

  it('parseCliArgs handles port flags, env vars, optional allowed origins, and redacted errors', () => {
    assert.deepEqual(parseCliArgs([], {}), {
      help: false,
      port: 19372,
      allowedOrigins: null,
    });

    assert.deepEqual(
      parseCliArgs(['-p', '19500'], {
        [PORT_ENV]: '19400',
        [ALLOWED_ORIGINS_ENV]: 'chrome-extension://iiekmbomdcmddchlplbdlkkpdgncgpdg',
      }),
      {
        help: false,
        port: 19500,
        allowedOrigins: ['chrome-extension://iiekmbomdcmddchlplbdlkkpdgncgpdg'],
      }
    );

    assert.deepEqual(parseCliArgs(['--port=19600', '-h'], {}), {
      help: true,
      port: 19600,
      allowedOrigins: null,
    });

    assert.throws(() => parseCliArgs(['--port'], {}), /Missing value for --port/);
    assert.throws(() => parseCliArgs(['--port=99999'], {}), /Invalid --port/);
    assert.throws(
      () => parseCliArgs([], { [PORT_ENV]: 'accidental-secret-value' }),
      (err) => {
        assert.match(err.message, /Invalid NEXTJS_EXPLORER_MCP_PORT/);
        assert.equal(err.message.includes('accidental-secret-value'), false);
        return true;
      }
    );
    assert.throws(
      () => parseCliArgs(['--unknown=super-secret-value'], {}),
      (err) => {
        assert.match(err.message, /Unknown argument: --unknown=<redacted>/);
        assert.equal(err.message.includes('super-secret-value'), false);
        return true;
      }
    );
  });

  it('runCli handles --help cleanly on stderr with empty stdout', async () => {
    const helpRes = await execFileAsync(process.execPath, [CLI_PATH, '--help']);
    assert.equal(helpRes.stdout, '');
    assert.match(helpRes.stderr, /Usage:/);
  });
});
