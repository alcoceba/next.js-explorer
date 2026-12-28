#!/usr/bin/env node

import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  BRIDGE_WS_PATH,
  DEFAULT_PORT,
  LOOPBACK_HOST,
  createAutoBridge,
  sanitizeLogValue,
} from './bridgeServer.js';
import { SERVER_NAME, SERVER_VERSION, startStdioMcpServer } from './mcpServer.js';

export const PORT_ENV = 'NEXTJS_EXPLORER_MCP_PORT';
export const ALLOWED_ORIGINS_ENV = 'NEXTJS_EXPLORER_MCP_ALLOWED_ORIGINS';

export function formatHelpText() {
  return [
    `${SERVER_NAME} v${SERVER_VERSION} — Local read-only MCP bridge for Next.js Explorer`,
    '',
    'Usage:',
    '  nextjs-explorer-mcp [options]',
    '',
    'Options:',
    `  --port <number>   Loopback WebSocket port on ${LOOPBACK_HOST} (default: ${DEFAULT_PORT}, env: ${PORT_ENV})`,
    '  --help, -h        Show this help message',
    '',
    'Security & Multi-IDE:',
    `  Listens strictly on ${LOOPBACK_HOST} (loopback only), enforces Host and browser extension Origin`,
    '  validation (zero tokens, zero config), exposes read-only tools, and automatically shares the',
    '  bridge across multiple simultaneous IDE windows (Leader/Follower mode).',
  ].join('\n');
}

function formatRejectedValueForError(rawValue, sourceLabel) {
  if (sourceLabel === PORT_ENV) {
    return '<redacted>';
  }
  return sanitizeLogValue(rawValue, 32);
}

function parsePortValue(rawValue, sourceLabel) {
  if (typeof rawValue !== 'string' || !/^\d+$/.test(rawValue.trim())) {
    throw new Error(
      `Invalid ${sourceLabel} "${formatRejectedValueForError(rawValue, sourceLabel)}". Expected an integer between 0 and 65535.`
    );
  }
  const parsed = Number.parseInt(rawValue.trim(), 10);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new Error(
      `Invalid ${sourceLabel} "${formatRejectedValueForError(rawValue, sourceLabel)}". Expected an integer between 0 and 65535.`
    );
  }
  return parsed;
}

function parseAllowedOriginsEnv(env) {
  const raw = env?.[ALLOWED_ORIGINS_ENV];
  if (typeof raw !== 'string' || !raw.trim()) {
    return null;
  }
  const list = raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return list.length > 0 ? list : null;
}

export function parseCliArgs(argv = process.argv.slice(2), env = process.env) {
  let port =
    env[PORT_ENV] !== undefined && env[PORT_ENV] !== ''
      ? parsePortValue(env[PORT_ENV], PORT_ENV)
      : DEFAULT_PORT;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--help' || arg === '-h') {
      help = true;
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

    const eqIdx = arg.indexOf('=');
    const safeArgLabel =
      eqIdx !== -1
        ? `${sanitizeLogValue(arg.slice(0, eqIdx), 64)}=<redacted>`
        : sanitizeLogValue(arg, 64);
    throw new Error(`Unknown argument: ${safeArgLabel}. Run with --help for usage.`);
  }

  return {
    help,
    port,
    allowedOrigins: parseAllowedOriginsEnv(env),
  };
}

function logStderr(message) {
  process.stderr.write(`[${SERVER_NAME}] ${sanitizeLogValue(message, 512)}\n`);
}

export async function runCli(argv = process.argv.slice(2), env = process.env) {
  const options = parseCliArgs(argv, env);

  if (options.help) {
    process.stderr.write(`${formatHelpText()}\n`);
    return { exited: true, code: 0 };
  }

  const bridge = createAutoBridge({
    port: options.port,
    allowedOrigins: options.allowedOrigins,
    packageVersion: SERVER_VERSION,
    onLog: logStderr,
  });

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
    const started = await bridge.start();
    if (started.mode === 'leader') {
      logStderr(
        `Bridge listening on ws://${started.host}:${started.port}${BRIDGE_WS_PATH} (loopback only, extension Origin validated)`
      );
    } else {
      logStderr(
        `Attached to existing Local MCP Bridge leader on ${started.host}:${started.port} (multi-IDE follower mode)`
      );
    }

    mcpHandle = await startStdioMcpServer(bridge);

    process.stdin.once('end', () => {
      void shutdown('stdin-end').finally(() => process.exit(0));
    });
  } catch (error) {
    await shutdown();
    throw error;
  }

  return { bridge, mcpHandle, shutdown };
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
