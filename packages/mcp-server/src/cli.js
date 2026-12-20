#!/usr/bin/env node

import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isValidAuthToken, loadOrCreateAuthToken, rotateAuthToken } from './authToken.js';
import { DEFAULT_PORT, LOOPBACK_HOST, createBridgeServer } from './bridgeServer.js';
import { SERVER_NAME, SERVER_VERSION, startStdioMcpServer } from './mcpServer.js';
import { removeSessionFile, writeSessionFile } from './sessionFile.js';

export const PORT_ENV = 'NEXTJS_EXPLORER_MCP_PORT';
export const TOKEN_ENV = 'NEXTJS_EXPLORER_MCP_TOKEN';

export function formatHelpText() {
  return [
    `${SERVER_NAME} v${SERVER_VERSION} — Local read-only MCP bridge for Next.js Explorer`,
    '',
    'Usage:',
    '  nextjs-explorer-mcp [options]',
    '',
    'Options:',
    `  --port <number>   Loopback WebSocket port on ${LOOPBACK_HOST} (default: ${DEFAULT_PORT}, env: ${PORT_ENV})`,
    '  --print-token     Print your persistent local pairing token (~/.nextjs-explorer/auth-token) and exit',
    '  --rotate-token    Generate and save a new local pairing token (~/.nextjs-explorer/auth-token) and exit',
    `  --token <string>  Deprecated override (visible in process list; prefer ~/.nextjs-explorer/auth-token or ${TOKEN_ENV})`,
    '  --help, -h        Show this help message',
    '',
    'Security:',
    `  Listens strictly on ${LOOPBACK_HOST} (loopback only), uses mutual HMAC-SHA256 auth, and exposes read-only tools.`,
  ].join('\n');
}

function parsePortValue(rawValue, sourceLabel) {
  if (typeof rawValue !== 'string' || !/^\d+$/.test(rawValue.trim())) {
    throw new Error(
      `Invalid ${sourceLabel} "${rawValue}". Expected an integer between 0 and 65535.`
    );
  }
  const parsed = Number.parseInt(rawValue.trim(), 10);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new Error(
      `Invalid ${sourceLabel} "${rawValue}". Expected an integer between 0 and 65535.`
    );
  }
  return parsed;
}

export function parseCliArgs(argv = process.argv.slice(2), env = process.env) {
  let port =
    env[PORT_ENV] !== undefined && env[PORT_ENV] !== ''
      ? parsePortValue(env[PORT_ENV], PORT_ENV)
      : DEFAULT_PORT;
  let token = env[TOKEN_ENV] || null;
  let tokenFromCliFlag = false;
  let help = false;
  let printToken = false;
  let rotateToken = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }

    if (arg === '--print-token') {
      printToken = true;
      continue;
    }

    if (arg === '--rotate-token') {
      rotateToken = true;
      continue;
    }

    if (arg === '--port' || arg === '-p') {
      const next = argv[i + 1];
      if (next === undefined) {
        throw new Error(`Missing value for ${arg}.`);
      }
      port = parsePortValue(next, arg);
      i += 1;
      continue;
    }

    if (arg.startsWith('--port=')) {
      port = parsePortValue(arg.slice('--port='.length), '--port');
      continue;
    }

    if (arg === '--token' || arg === '-t') {
      const next = argv[i + 1];
      if (next === undefined || next.length === 0) {
        throw new Error(`Missing value for ${arg}.`);
      }
      token = next;
      tokenFromCliFlag = true;
      i += 1;
      continue;
    }

    if (arg.startsWith('--token=')) {
      const value = arg.slice('--token='.length);
      if (value.length === 0) {
        throw new Error('Missing value for --token.');
      }
      token = value;
      tokenFromCliFlag = true;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}. Run with --help for usage.`);
  }

  return {
    help,
    printToken,
    rotateToken,
    port,
    token,
    tokenFromCliFlag,
  };
}

function logStderr(message) {
  process.stderr.write(`[${SERVER_NAME}] ${message}\n`);
}

export async function runCli(argv = process.argv.slice(2), env = process.env) {
  const options = parseCliArgs(argv, env);

  if (options.help) {
    process.stderr.write(`${formatHelpText()}\n`);
    return { exited: true, code: 0 };
  }

  if (options.rotateToken) {
    const rotated = await rotateAuthToken({ env });
    process.stdout.write(`${rotated.token}\n`);
    return { exited: true, code: 0, token: rotated.token, filePath: rotated.filePath };
  }

  if (options.printToken) {
    const loaded = await loadOrCreateAuthToken({ env });
    process.stdout.write(`${loaded.token}\n`);
    return { exited: true, code: 0, token: loaded.token, filePath: loaded.filePath };
  }

  if (options.tokenFromCliFlag) {
    logStderr(
      'Warning: --token exposes credentials in the OS process list. Prefer the persistent 0600 ~/.nextjs-explorer/auth-token file.'
    );
  }

  let resolvedToken = options.token;
  let tokenSourceNote = `env:${TOKEN_ENV}`;
  if (!resolvedToken) {
    const loaded = await loadOrCreateAuthToken({ env });
    resolvedToken = loaded.token;
    tokenSourceNote = loaded.filePath;
  } else if (!isValidAuthToken(resolvedToken)) {
    throw new Error(
      'Invalid pairing token format. Expected 16-256 characters using only letters, digits, ".", "_", or "-".'
    );
  }

  const bridge = createBridgeServer({
    port: options.port,
    token: resolvedToken,
    packageVersion: SERVER_VERSION,
    onLog: logStderr,
  });

  let sessionFilePath = null;
  let mcpHandle = null;
  let shuttingDown = false;

  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;

    if (signal) {
      logStderr(`Received ${signal}; shutting down...`);
    }

    try {
      if (mcpHandle) {
        await mcpHandle.server.close();
      }
    } catch {
      // Ignore shutdown errors when transport is already closed.
    }

    try {
      await bridge.close();
    } catch {
      // Ignore bridge shutdown errors.
    }

    if (sessionFilePath) {
      try {
        await removeSessionFile(sessionFilePath, { expectedPid: process.pid });
      } catch {
        // Ignore session file cleanup errors on exit.
      }
    }
  }

  const onSigInt = () => {
    void shutdown('SIGINT').finally(() => process.exit(0));
  };
  const onSigTerm = () => {
    void shutdown('SIGTERM').finally(() => process.exit(0));
  };

  process.once('SIGINT', onSigInt);
  process.once('SIGTERM', onSigTerm);

  try {
    const { host, port } = await bridge.start();
    const written = await writeSessionFile({ port, env });
    sessionFilePath = written.filePath;

    logStderr(`Bridge listening on ws://${host}:${port} (loopback only, mutual HMAC-SHA256 auth)`);
    logStderr(
      `Auth token loaded from ${tokenSourceNote} (run "npx nextjs-explorer-mcp@${SERVER_VERSION} --print-token" to display)`
    );
    logStderr(`Session metadata: ${sessionFilePath}`);

    mcpHandle = await startStdioMcpServer(bridge);

    process.stdin.once('end', () => {
      void shutdown('stdin-end').finally(() => process.exit(0));
    });
  } catch (error) {
    await shutdown();
    throw error;
  }

  return { bridge, mcpHandle, sessionFilePath, shutdown };
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  runCli().catch((error) => {
    logStderr(`Fatal error: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
