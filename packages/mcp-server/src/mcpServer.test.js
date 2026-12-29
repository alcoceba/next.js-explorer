import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { WebSocket } from 'ws';
import {
  BRIDGE_CLIENT_ID,
  BRIDGE_PROTOCOL_VERSION,
  BRIDGE_WS_PATH,
  LOOPBACK_HOST,
  OFFICIAL_CHROME_EXTENSION_ORIGIN,
  createBridgeServer,
} from './bridgeServer.js';
import { parseCliArgs } from './cli.js';
import {
  SERVER_VERSION,
  TOOL_NAMES,
  UNTRUSTED_DATA_NOTICE,
  createMcpServer,
} from './mcpServer.js';

const CLI_PATH = fileURLToPath(new URL('./cli.js', import.meta.url));
const PKG_JSON = JSON.parse(
  await readFile(new URL('../package.json', import.meta.url), 'utf8')
);

function connectMockExtension(port, handler) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://${LOOPBACK_HOST}:${port}${BRIDGE_WS_PATH}`, {
      headers: { Origin: OFFICIAL_CHROME_EXTENSION_ORIGIN },
    });

    let ready = false;
    ws.once('error', reject);
    ws.once('open', () => {
      ws.send(
        JSON.stringify({
          type: 'hello',
          client: BRIDGE_CLIENT_ID,
          version: BRIDGE_PROTOCOL_VERSION,
          extensionVersion: '2.1.0',
          browser: 'chrome',
        })
      );
    });

    ws.on('message', async (raw) => {
      const msg = JSON.parse(raw.toString('utf8'));

      if (!ready) {
        if (msg.type !== 'welcome' || msg.ok !== true || msg.version !== BRIDGE_PROTOCOL_VERSION) {
          reject(new Error(`Unexpected handshake welcome: ${raw}`));
          return;
        }
        ready = true;
        resolve(ws);
        return;
      }

      if (msg.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', ts: msg.ts }));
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

describe('parseCliArgs zero-config CLI', () => {
  it('supports default port, flags, equals syntax, and env vars', () => {
    const defaults = parseCliArgs([], {});
    assert.equal(defaults.port, 19372);
    assert.equal(defaults.help, false);

    const fromEnv = parseCliArgs([], { NEXTJS_EXPLORER_MCP_PORT: '19400' });
    assert.equal(fromEnv.port, 19400);

    const fromFlags = parseCliArgs(['--port', '0'], { NEXTJS_EXPLORER_MCP_PORT: '19400' });
    assert.equal(fromFlags.port, 0);
  });

  it('rejects invalid ports and unknown flags', () => {
    assert.throws(() => parseCliArgs(['--port', '70000'], {}), /Invalid --port/);
    assert.throws(() => parseCliArgs(['--port', 'abc'], {}), /Invalid --port/);
    assert.throws(() => parseCliArgs(['--unknown'], {}), /Unknown argument/);
  });
});

describe('createMcpServer v2 end-to-end with zero-token loopback WebSocket bridge', () => {
  it('syncs SERVER_VERSION dynamically with package.json', () => {
    assert.equal(SERVER_VERSION, PKG_JSON.version);
  });

  it('registers all 8 unified nextjs_explorer_* read-only tools with outputSchema, structuredContent, and pagination', async () => {
    const bridge = createBridgeServer({ port: 0, heartbeatIntervalMs: 0 });
    const { port } = await bridge.start();

    const receivedCalls = [];
    const mockWs = await connectMockExtension(port, (method, params) => {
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
        case TOOL_NAMES.GET_CHUNK_GRAPH:
          return {
            available: true,
            tabId: params.tabId ?? 12,
            router: 'app',
            view: params.view,
            truncated: false,
            totalVisibleNodes: 2,
            summary: {
              totalPayloadBytes: 54200,
              totalBundleBytes: 12000,
              counts: { chunks: 2, client: 1 },
              headline: null,
            },
            nodes: [{ id: 'chunk-0', nodeType: 'chunk', key: '0', kind: 'root', title: 'Root' }],
            edges: [],
            duplicateProps: [],
            duplicateSummary: { groupCount: 0, totalWastedBytes: 0, crossComponentCount: 0 },
            ...(params.includeMermaid ? { mermaid: 'flowchart LR\n  chunk_0["#0 Root"]\n' } : {}),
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
        'nextjs_explorer_get_chunk_graph',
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

      const tabsRes = await client.callTool({ name: TOOL_NAMES.LIST_TABS, arguments: {} });
      assert.notEqual(tabsRes.isError, true);
      assert.equal(tabsRes.structuredContent._trustNotice, UNTRUSTED_DATA_NOTICE);
      assert.equal(tabsRes.structuredContent.totalCount, 1);
      assert.equal(tabsRes.structuredContent.tabs[0].tabId, 12);

      const summaryRes = await client.callTool({
        name: TOOL_NAMES.GET_PAGE_SUMMARY,
        arguments: { tabId: 12, browser: 'chrome' },
      });
      assert.notEqual(summaryRes.isError, true);
      assert.equal(summaryRes.structuredContent.router, 'app');

      const hotspotsRes = await client.callTool({
        name: TOOL_NAMES.GET_PAYLOAD_HOTSPOTS,
        arguments: { tabId: 12 },
      });
      assert.notEqual(hotspotsRes.isError, true);
      assert.equal(hotspotsRes.structuredContent.hotspots.length, 1);

      const queryRes = await client.callTool({
        name: TOOL_NAMES.QUERY_PAGE_DATA,
        arguments: { tabId: 12, path: '0.product', maxDepth: 2, maxBytes: 1024 },
      });
      assert.notEqual(queryRes.isError, true);
      assert.deepEqual(queryRes.structuredContent.data, { id: 1, title: 'Sneakers' });

      const searchRes = await client.callTool({
        name: TOOL_NAMES.SEARCH_PAGE_DATA,
        arguments: { tabId: 12, query: 'product title', limit: 1, offset: 1 },
      });
      assert.notEqual(searchRes.isError, true);
      assert.equal(searchRes.structuredContent.offset, 1);
      assert.equal(searchRes.structuredContent.hasMore, true);
      assert.equal(searchRes.structuredContent.nextOffset, 2);

      const timingsRes = await client.callTool({
        name: TOOL_NAMES.GET_RESOURCE_TIMINGS,
        arguments: { category: 'slow', limit: 10, offset: 0 },
      });
      assert.notEqual(timingsRes.isError, true);
      assert.equal(timingsRes.structuredContent.available, true);

      const diffRes = await client.callTool({
        name: TOOL_NAMES.GET_SNAPSHOT_DIFF,
        arguments: { tabId: 12, limit: 20, offset: 0 },
      });
      assert.notEqual(diffRes.isError, true);
      assert.equal(diffRes.structuredContent.hasChanges, true);

      const graphRes = await client.callTool({
        name: TOOL_NAMES.GET_CHUNK_GRAPH,
        arguments: { tabId: 12, browser: 'chrome', view: 'focus', limit: 25, includeMermaid: true },
      });
      assert.notEqual(graphRes.isError, true);
      assert.equal(graphRes.structuredContent.available, true);
      assert.match(graphRes.structuredContent.mermaid, /^flowchart LR\n/);

      assert.equal(receivedCalls.length, 8);
    } finally {
      await client.close();
      await mcpServer.close();
      mockWs.terminate();
      await bridge.close();
    }
  });

  it('enforces strict schema validation, query length cap, and actionable isError when disconnected', async () => {
    const bridge = createBridgeServer({ port: 0, heartbeatIntervalMs: 0 });
    await bridge.start();

    const mcpServer = createMcpServer(bridge);
    const client = new Client({ name: 'test-mcp-client', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    try {
      await Promise.all([mcpServer.connect(serverTransport), client.connect(clientTransport)]);

      const disconnectedRes = await client.callTool({ name: TOOL_NAMES.LIST_TABS, arguments: {} });
      assert.equal(disconnectedRes.isError, true);
      assert.match(disconnectedRes.content[0].text, /not connected/i);

      const longQueryRes = await client.callTool({
        name: TOOL_NAMES.SEARCH_PAGE_DATA,
        arguments: { tabId: 1, query: 'a'.repeat(300) },
      });
      assert.equal(longQueryRes.isError, true);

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

  it('runs zero-config CLI over stdio cleanly with zero disk token files', async () => {
    const stderrChunks = [];

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [CLI_PATH, '--port', '0'],
      stderr: 'pipe',
    });

    transport.stderr?.on('data', (chunk) => {
      stderrChunks.push(chunk.toString('utf8'));
    });

    const client = new Client({ name: 'stdio-test-client', version: '1.0.0' });

    try {
      await client.connect(transport);
      const { tools } = await client.listTools();
      assert.equal(tools.length, 8);

      const disconnectedRes = await client.callTool({ name: TOOL_NAMES.LIST_TABS, arguments: {} });
      assert.equal(disconnectedRes.isError, true);
      assert.match(disconnectedRes.content[0].text, /Local MCP Bridge/i);

      const stderrText = stderrChunks.join('');
      assert.match(stderrText, /Bridge listening on ws:\/\/127\.0\.0\.1:\d+\/bridge/);
    } finally {
      await client.close();
    }
  });
});
