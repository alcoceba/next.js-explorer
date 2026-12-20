import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { WebSocket } from 'ws';
import {
  AUTH_PROTOCOL_VERSION,
  LOOPBACK_HOST,
  computeClientAuthHmac,
  computeServerAuthHmac,
  createBridgeServer,
  generateNonce,
  generateToken,
} from './bridgeServer.js';
import { parseCliArgs } from './cli.js';
import {
  SERVER_VERSION,
  TOOL_NAMES,
  UNTRUSTED_DATA_NOTICE,
  createMcpServer,
} from './mcpServer.js';

const execFileAsync = promisify(execFile);
const CLI_PATH = fileURLToPath(new URL('./cli.js', import.meta.url));
const PKG_JSON = JSON.parse(
  await readFile(new URL('../package.json', import.meta.url), 'utf8')
);

function connectMockExtension(port, token, handler) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://${LOOPBACK_HOST}:${port}`, {
      headers: { Origin: 'chrome-extension://mock-nextjs-explorer' },
    });

    let stage = 'challenge';
    let clientNonce = null;
    let serverNonce = null;

    ws.once('error', reject);
    ws.on('message', async (raw) => {
      const msg = JSON.parse(raw.toString('utf8'));

      if (stage === 'challenge') {
        if (msg.type !== 'auth_challenge' || msg.version !== AUTH_PROTOCOL_VERSION) {
          reject(new Error(`Unexpected auth challenge: ${raw}`));
          return;
        }
        serverNonce = msg.serverNonce;
        clientNonce = generateNonce();
        stage = 'ack';
        ws.send(
          JSON.stringify({
            type: 'auth_response',
            version: AUTH_PROTOCOL_VERSION,
            clientNonce,
            hmac: computeClientAuthHmac(token, serverNonce, clientNonce),
            extensionVersion: '2.3.0',
            browser: 'chrome',
          })
        );
        return;
      }

      if (stage === 'ack') {
        const expectedServerHmac = computeServerAuthHmac(token, clientNonce, serverNonce);
        if (msg.type !== 'auth_ok' || msg.ok !== true || msg.serverHmac !== expectedServerHmac) {
          reject(new Error(`Unexpected auth ack: ${raw}`));
          return;
        }
        stage = 'ready';
        resolve(ws);
        return;
      }

      try {
        const result = await handler(msg.method, msg.params);
        ws.send(JSON.stringify({ id: msg.id, ok: true, result }));
      } catch (error) {
        ws.send(
          JSON.stringify({
            id: msg.id,
            ok: false,
            error: {
              code: error.code || 'EXTENSION_ERROR',
              message: error.message || String(error),
            },
          })
        );
      }
    });
  });
}

describe('parseCliArgs & CLI token commands', () => {
  it('supports default values, flags, equals syntax, --print-token, --rotate-token, and env vars', () => {
    const defaults = parseCliArgs([], {});
    assert.equal(defaults.port, 19372);
    assert.equal(defaults.help, false);
    assert.equal(defaults.printToken, false);
    assert.equal(defaults.rotateToken, false);
    assert.equal(defaults.token, null);

    const fromEnv = parseCliArgs([], {
      NEXTJS_EXPLORER_MCP_PORT: '19400',
      NEXTJS_EXPLORER_MCP_TOKEN: 'env-token-0123456789',
    });
    assert.equal(fromEnv.port, 19400);
    assert.equal(fromEnv.token, 'env-token-0123456789');
    assert.equal(fromEnv.tokenFromCliFlag, false);

    const fromFlags = parseCliArgs(['--port', '0', '--token', 'flag-token-0123456789'], {
      NEXTJS_EXPLORER_MCP_PORT: '19400',
      NEXTJS_EXPLORER_MCP_TOKEN: 'env-token-0123456789',
    });
    assert.equal(fromFlags.port, 0);
    assert.equal(fromFlags.token, 'flag-token-0123456789');
    assert.equal(fromFlags.tokenFromCliFlag, true);

    const tokenCmds = parseCliArgs(['--print-token', '--rotate-token', '--help'], {});
    assert.equal(tokenCmds.printToken, true);
    assert.equal(tokenCmds.rotateToken, true);
    assert.equal(tokenCmds.help, true);
  });

  it('rejects invalid ports and unknown flags', () => {
    assert.throws(() => parseCliArgs(['--port', '70000'], {}), /Invalid --port/);
    assert.throws(() => parseCliArgs(['--port', 'abc'], {}), /Invalid --port/);
    assert.throws(() => parseCliArgs(['--unknown'], {}), /Unknown argument/);
    assert.throws(() => parseCliArgs(['--token'], {}), /Missing value/);
  });

  it('supports --print-token and --rotate-token out-of-band CLI commands with 0600 permissions', async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'nextjs-explorer-mcp-token-cli-'));
    const sessionDir = path.join(tmpDir, '.nextjs-explorer');
    const env = { ...process.env, NEXTJS_EXPLORER_MCP_SESSION_DIR: sessionDir };

    try {
      const first = await execFileAsync(process.execPath, [CLI_PATH, '--print-token'], { env });
      const token1 = first.stdout.trim();
      assert.match(token1, /^[0-9a-f]{64}$/);
      assert.equal(first.stderr, '');

      const second = await execFileAsync(process.execPath, [CLI_PATH, '--print-token'], { env });
      assert.equal(second.stdout.trim(), token1);

      const rotated = await execFileAsync(process.execPath, [CLI_PATH, '--rotate-token'], { env });
      const token2 = rotated.stdout.trim();
      assert.match(token2, /^[0-9a-f]{64}$/);
      assert.notEqual(token2, token1);

      const fileStat = await stat(path.join(sessionDir, 'auth-token'));
      assert.equal(fileStat.mode & 0o777, 0o600);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('createMcpServer v2 end-to-end with real loopback WebSocket bridge', () => {
  it('syncs SERVER_VERSION dynamically with package.json', () => {
    assert.equal(SERVER_VERSION, PKG_JSON.version);
  });

  it('registers all 7 unified nextjs_explorer_* read-only tools with outputSchema, structuredContent, and pagination', async () => {
    const token = generateToken();
    const bridge = createBridgeServer({ port: 0, token });
    const { port } = await bridge.start();

    const receivedCalls = [];
    const mockWs = await connectMockExtension(port, token, (method, params) => {
      receivedCalls.push({ method, params });

      switch (method) {
        case TOOL_NAMES.LIST_TABS:
          return [
            {
              tabId: 12,
              title: 'Storefront | Acme',
              url: 'https://acme.example/products/1',
              router: 'app',
              nextVersion: '15.2.0',
              reactVersion: '19.0.0',
              payloadSizeBytes: 54200,
            },
          ];
        case TOOL_NAMES.GET_PAGE_SUMMARY:
          return {
            tabId: params.tabId,
            router: 'app',
            nextVersion: '15.2.0',
            totalSizeBytes: 54200,
            clientModules: ['Header'],
            audit: { score: 'good', findings: [] },
          };
        case TOOL_NAMES.GET_PAYLOAD_HOTSPOTS:
          return {
            tabId: params.tabId,
            router: 'app',
            totalSizeBytes: 54200,
            hotspots: [{ key: 'chunk[3]', bytes: 21000, percentage: 38.7 }],
          };
        case TOOL_NAMES.QUERY_PAGE_DATA:
          return {
            tabId: params.tabId,
            path: params.path,
            viewMode: params.viewMode,
            found: true,
            truncated: false,
            data: { id: 1, title: 'Sneakers' },
          };
        case TOOL_NAMES.SEARCH_PAGE_DATA:
          return {
            tabId: params.tabId,
            query: params.query,
            scope: params.scope,
            useRegex: params.useRegex,
            viewMode: params.viewMode,
            totalMatches: 3,
            offset: params.offset,
            hasMore: true,
            nextOffset: params.offset + 1,
            matches: [{ path: '0.product.title', key: 'title', preview: 'Sneakers' }],
          };
        case TOOL_NAMES.GET_RESOURCE_TIMINGS:
          return {
            available: true,
            tabId: params.tabId ?? 12,
            category: params.category,
            limit: params.limit,
            offset: params.offset,
            hasMore: false,
            nextOffset: null,
            summary: {
              totalCount: 4,
              totalTransferBytes: 32000,
              totalDecodedBytes: 98000,
              cachedCount: 2,
              slowCount: 1,
              maxEndTime: 640,
            },
            matchedCount: 1,
            truncated: false,
            entries: [
              {
                id: 'r-1',
                url: 'https://acme.example/_next/static/chunks/app.js',
                pathname: '/_next/static/chunks/app.js',
                category: 'next-chunk',
                duration: 540,
                cacheStatus: 'network',
                isSlow: true,
              },
            ],
          };
        case TOOL_NAMES.GET_SNAPSHOT_DIFF:
          return {
            available: true,
            tabId: params.tabId ?? 12,
            limit: params.limit,
            offset: params.offset,
            hasMore: false,
            nextOffset: null,
            hasChanges: true,
            beforeSizeBytes: 50000,
            afterSizeBytes: 54200,
            sizeDeltaBytes: 4200,
            counts: { added: 1, removed: 0, changed: 1 },
            totalChanges: 2,
            truncated: false,
            items: [
              {
                kind: 'changed',
                path: '0',
                key: '0',
                bytesDelta: 4200,
                beforePreview: '{ 2 keys }',
                afterPreview: '{ 3 keys }',
              },
            ],
          };
        default:
          throw new Error(`Unexpected method ${method}`);
      }
    });

    const mcpServer = createMcpServer(bridge);
    const client = new Client({ name: 'test-mcp-client', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    try {
      await Promise.all([mcpServer.connect(serverTransport), client.connect(clientTransport)]);

      const { tools } = await client.listTools();
      const toolNames = tools.map((t) => t.name).sort();
      assert.deepEqual(toolNames, [
        'nextjs_explorer_get_page_summary',
        'nextjs_explorer_get_payload_hotspots',
        'nextjs_explorer_get_resource_timings',
        'nextjs_explorer_get_snapshot_diff',
        'nextjs_explorer_list_tabs',
        'nextjs_explorer_query_page_data',
        'nextjs_explorer_search_page_data',
      ]);

      for (const tool of tools) {
        assert.equal(tool.annotations?.readOnlyHint, true);
        assert.equal(tool.annotations?.destructiveHint, false);
        assert.equal(tool.annotations?.idempotentHint, true);
        assert.equal(tool.annotations?.openWorldHint, false);
        assert.ok(tool.outputSchema, `Expected outputSchema on ${tool.name}`);
      }

      // 1. nextjs_explorer_list_tabs
      const tabsRes = await client.callTool({ name: TOOL_NAMES.LIST_TABS, arguments: {} });
      assert.notEqual(tabsRes.isError, true);
      assert.equal(tabsRes.structuredContent._trustNotice, UNTRUSTED_DATA_NOTICE);
      assert.equal(tabsRes.structuredContent.totalCount, 1);
      assert.equal(tabsRes.structuredContent.tabs[0].tabId, 12);

      // 2. nextjs_explorer_get_page_summary
      const summaryRes = await client.callTool({
        name: TOOL_NAMES.GET_PAGE_SUMMARY,
        arguments: { tabId: 12 },
      });
      assert.notEqual(summaryRes.isError, true);
      assert.equal(summaryRes.structuredContent.router, 'app');
      assert.equal(summaryRes.structuredContent._trustNotice, UNTRUSTED_DATA_NOTICE);

      // 3. nextjs_explorer_get_payload_hotspots
      const hotspotsRes = await client.callTool({
        name: TOOL_NAMES.GET_PAYLOAD_HOTSPOTS,
        arguments: { tabId: 12 },
      });
      assert.notEqual(hotspotsRes.isError, true);
      assert.equal(hotspotsRes.structuredContent.hotspots.length, 1);

      // 4. nextjs_explorer_query_page_data
      const queryRes = await client.callTool({
        name: TOOL_NAMES.QUERY_PAGE_DATA,
        arguments: { tabId: 12, path: '0.product', maxDepth: 2, maxBytes: 1024 },
      });
      assert.notEqual(queryRes.isError, true);
      assert.deepEqual(queryRes.structuredContent.data, { id: 1, title: 'Sneakers' });

      // 5. nextjs_explorer_search_page_data (with offset pagination)
      const searchRes = await client.callTool({
        name: TOOL_NAMES.SEARCH_PAGE_DATA,
        arguments: { tabId: 12, query: 'product title', limit: 1, offset: 1 },
      });
      assert.notEqual(searchRes.isError, true);
      assert.equal(searchRes.structuredContent.offset, 1);
      assert.equal(searchRes.structuredContent.hasMore, true);
      assert.equal(searchRes.structuredContent.nextOffset, 2);

      // 6. nextjs_explorer_get_resource_timings
      const timingsRes = await client.callTool({
        name: TOOL_NAMES.GET_RESOURCE_TIMINGS,
        arguments: { category: 'slow', limit: 10, offset: 0 },
      });
      assert.notEqual(timingsRes.isError, true);
      assert.equal(timingsRes.structuredContent.available, true);

      // 7. nextjs_explorer_get_snapshot_diff
      const diffRes = await client.callTool({
        name: TOOL_NAMES.GET_SNAPSHOT_DIFF,
        arguments: { tabId: 12, limit: 20, offset: 0 },
      });
      assert.notEqual(diffRes.isError, true);
      assert.equal(diffRes.structuredContent.hasChanges, true);

      assert.equal(receivedCalls.length, 7);
    } finally {
      await client.close();
      await mcpServer.close();
      mockWs.terminate();
      await bridge.close();
    }
  });

  it('enforces strict schema validation, query length cap, and sanitized isError when disconnected', async () => {
    const token = generateToken();
    const bridge = createBridgeServer({ port: 0, token });
    await bridge.start();

    const mcpServer = createMcpServer(bridge);
    const client = new Client({ name: 'test-mcp-client', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    try {
      await Promise.all([mcpServer.connect(serverTransport), client.connect(clientTransport)]);

      const disconnectedRes = await client.callTool({ name: TOOL_NAMES.LIST_TABS, arguments: {} });
      assert.equal(disconnectedRes.isError, true);
      assert.match(disconnectedRes.content[0].text, /not connected/i);
      assert.equal(disconnectedRes.content[0].text.includes(token), false);

      // Query > 256 chars rejected by Zod schema
      const longQueryRes = await client.callTool({
        name: TOOL_NAMES.SEARCH_PAGE_DATA,
        arguments: { tabId: 1, query: 'a'.repeat(300) },
      });
      assert.equal(longQueryRes.isError, true);

      // Extra unknown property rejected by z.strictObject
      const strictRes = await client.callTool({
        name: TOOL_NAMES.LIST_TABS,
        arguments: { unexpected: true },
      });
      assert.equal(strictRes.isError, true);
    } finally {
      await client.close();
      await mcpServer.close();
      await bridge.close();
    }
  });

  it('runs CLI over stdio without leaking token to stderr/session file, creates 0600 auth-token, and cleans up session on close', async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'nextjs-explorer-mcp-cli-'));
    const sessionDir = path.join(tmpDir, '.nextjs-explorer');
    const stderrChunks = [];

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [CLI_PATH, '--port', '0'],
      env: {
        ...process.env,
        NEXTJS_EXPLORER_MCP_SESSION_DIR: sessionDir,
      },
      stderr: 'pipe',
    });

    transport.stderr?.on('data', (chunk) => {
      stderrChunks.push(chunk.toString('utf8'));
    });

    const client = new Client({ name: 'stdio-test-client', version: '1.0.0' });

    try {
      await client.connect(transport);
      const { tools } = await client.listTools();
      assert.equal(tools.length, 7);

      const authTokenPath = path.join(sessionDir, 'auth-token');
      const token = (await readFile(authTokenPath, 'utf8')).trim();
      assert.match(token, /^[0-9a-f]{64}$/);
      assert.equal((await stat(authTokenPath)).mode & 0o777, 0o600);

      const sessionFilePath = path.join(sessionDir, 'mcp-session.json');
      const session = JSON.parse(await readFile(sessionFilePath, 'utf8'));
      assert.ok(session.port > 0);
      assert.equal('token' in session, false);

      // Verify raw token is NEVER logged to stderr
      const stderrText = stderrChunks.join('');
      assert.equal(stderrText.includes(token), false);

      // Disconnected tool call never exposes raw token
      const disconnectedRes = await client.callTool({ name: TOOL_NAMES.LIST_TABS, arguments: {} });
      assert.equal(disconnectedRes.isError, true);
      assert.equal(disconnectedRes.content[0].text.includes(token), false);
    } finally {
      await client.close();
    }

    // Wait briefly for child process shutdown cleanup
    await new Promise((resolve) => setTimeout(resolve, 150));
    await assert.rejects(() => access(path.join(sessionDir, 'mcp-session.json')));
    await rm(tmpDir, { recursive: true, force: true });
  });
});
