# nextjs-explorer-mcp

Standalone local, read-only [Model Context Protocol (MCP)](https://modelcontextprotocol.io) server (built on MCP SDK v2 — `@modelcontextprotocol/server`) for the **Next.js Explorer** browser extension.

It lets AI coding assistants (Cursor, Claude Code, Antigravity, Windsurf, Codex, OpenCode, and any other MCP `stdio` client) inspect Next.js App Router (RSC Flight) and Pages Router (`__NEXT_DATA__`) tabs that you explicitly open in Next.js Explorer — whether running on `localhost`, Vercel preview deployments, staging, or production.

## Requirements

- Node.js `>= 24.0.0`
- Next.js Explorer browser extension with **Local MCP Bridge** toggled on (opt-in, off by default)

## Quick Start (Zero Tokens, 1-Click Toggle)

1. **Add to your AI IDE / agent once** (zero credentials, zero terminal daemons — see [MCP Client Configuration](#mcp-client-configuration)).
2. **Toggle on in Next.js Explorer:** open any Next.js tab in Next.js Explorer, click **MCP** in the header, and flip **Enable Local MCP Bridge** ON.
3. **Works across multiple IDE windows & browsers:** if you open Cursor + Claude Code (or multiple project windows) at the same time, the first process acts as the loopback Leader on `127.0.0.1:19372` and additional windows seamlessly proxy through it as Followers (automatically promoting if the Leader closes). Chrome and Firefox extensions can also stay connected simultaneously — `nextjs_explorer_list_tabs` merges tabs from all connected browsers and tags each with `browser`.

### CLI Options & Environment Variables

| Option | Env Variable | Default | Description |
| --- | --- | --- | --- |
| `--port <n>` | `NEXTJS_EXPLORER_MCP_PORT` | `19372` | Loopback WebSocket port on `127.0.0.1` |
| — | `NEXTJS_EXPLORER_MCP_ALLOWED_ORIGINS` | All valid browser extension origins | Optional comma-separated exact `Origin` allowlist (e.g. `chrome-extension://iiekmbomdcmddchlplbdlkkpdgncgpdg`) |
| `--help`, `-h` | — | — | Print usage information |

---

## MCP Client Configuration

All snippets below pin the exact reviewed version (`nextjs-explorer-mcp@0.4.0`) and require **zero secrets or tokens**.

### Claude Code

```bash
claude mcp add nextjs-explorer -- npx -y nextjs-explorer-mcp@0.4.0
```

Or add to `.mcp.json`:

```json
{
  "mcpServers": {
    "nextjs-explorer": {
      "command": "npx",
      "args": ["-y", "nextjs-explorer-mcp@0.4.0"]
    }
  }
}
```

### Codex (OpenAI)

```bash
codex mcp add nextjs-explorer -- npx -y nextjs-explorer-mcp@0.4.0
```

### OpenCode

```bash
opencode mcp add nextjs-explorer --global -- npx -y nextjs-explorer-mcp@0.4.0
```

### Cursor

Add to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global):

```json
{
  "mcpServers": {
    "nextjs-explorer": {
      "command": "npx",
      "args": ["-y", "nextjs-explorer-mcp@0.4.0"]
    }
  }
}
```

### Antigravity

Add to `~/.gemini/config/mcp_config.json`:

```json
{
  "mcpServers": {
    "nextjs-explorer": {
      "command": "npx",
      "args": ["-y", "nextjs-explorer-mcp@0.4.0"]
    }
  }
}
```

### Windsurf

Add to `~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "nextjs-explorer": {
      "command": "npx",
      "args": ["-y", "nextjs-explorer-mcp@0.4.0"]
    }
  }
}
```

> **Custom port:** pass `"env": { "NEXTJS_EXPLORER_MCP_PORT": "19400" }` if `19372` is already used by another tool.

---

## Available Read-Only Tools

All 8 tools use the `nextjs_explorer_*` prefix, accept an optional `browser` (`"chrome" | "firefox" | "safari"`) parameter when multiple browsers are connected, return both `content` (JSON text) and `structuredContent` (with `outputSchema`), include OWASP ASI-02 untrusted-data framing (`_trustNotice`), and redact sensitive query parameters in returned URLs and `__NEXT_DATA__.query`.

| Tool | Parameters | Description |
| --- | --- | --- |
| `nextjs_explorer_list_tabs` | `{ browser? }` | Lists shared non-incognito Next.js tabs across all connected browsers with `tabId`, `browser`, title, redacted URL, router type, Next.js/React versions, and payload size. |
| `nextjs_explorer_get_page_summary` | `{ tabId, browser? }` | Returns a structured summary (router, versions, build features, server timing, client modules, and Payload Audit findings). |
| `nextjs_explorer_get_payload_hotspots` | `{ tabId, browser?, limit? }` | Returns top largest root props (Pages Router) or RSC Flight chunks (App Router) (`limit`: 1–50, default `10`). |
| `nextjs_explorer_query_page_data` | `{ tabId, browser?, path, viewMode?, maxDepth?, maxBytes? }` | Reads a bounded JSON slice at `path` (`viewMode`: `'resolved' \| 'raw'`, `maxDepth`: 1–12 default `4`, `maxBytes`: 256–65536 default `16384`). |
| `nextjs_explorer_search_page_data` | `{ tabId, browser?, query, scope?, useRegex?, viewMode?, limit?, offset? }` | Searches keys, values, or multi-token paths (e.g. `"model price"`), with ReDoS-guarded regex and pagination (`limit`: 1–100 default `25`, `offset`: default `0`). |
| `nextjs_explorer_get_resource_timings` | `{ tabId?, browser?, category?, limit?, offset? }` | Returns passive `PerformanceResourceTiming` transfer/cache summary and paginated filtered entries (`category`: `'all' \| 'next' \| 'fetch' \| 'slow' \| 'cached'`, `limit`: 1–100 default `30`). |
| `nextjs_explorer_get_snapshot_diff` | `{ tabId?, browser?, limit?, offset? }` | Compares the current tab snapshot against the previous same-origin snapshot captured on refresh, returning size deltas and paginated changed props/chunks (`limit`: 1–100 default `50`). |
| `nextjs_explorer_get_chunk_graph` | `{ tabId?, browser?, view?, limit?, includeMermaid? }` | Returns the App Router RSC Flight chunk topology graph, client-boundary prop costs, double-serialization findings (`duplicateProps`), and an optional Mermaid `flowchart LR` diagram (`view`: `'focus' \| 'client' \| 'heavy' \| 'stream' \| 'all'`, `limit`: 1–100 default `40`). |

---

## Security & Privacy

- **Loopback only (`127.0.0.1`) + CSWSH & DNS Rebinding protection:** Binds strictly to `127.0.0.1`, validates `Host` (`127.0.0.1:<port>` / `localhost:<port>`), and requires a valid browser extension `Origin` header (`chrome-extension://` / `moz-extension://` / `safari-web-extension://`) on WebSocket upgrades (`HTTP 403` pre-upgrade for all websites or missing origins).
- **Zero secrets & zero disk files:** No pairing tokens in IDE configs, shell history, `stderr`, or `~/.nextjs-explorer/`. Internal multi-IDE follower IPC (`/rpc`, `/health`) requires loopback `Host`, absent `Origin`, and custom header `X-Nextjs-Explorer-Ipc: 1` (unreachable from browsers).
- **Per-tab `(tabId, origin)` consent & snapshot isolation:** Incognito tabs are strictly excluded, navigating a tab to a new origin blocks MCP access until refreshed (without disclosing the unauthorized new origin), and `get_snapshot_diff` refuses cross-origin snapshot comparisons.
- **OWASP ASI-02 & ReDoS/OOM hygiene:** Sensitive URL/query parameters (`http`, `https`, `ws`, `wss`, relative URLs, and `__NEXT_DATA__.query`) are redacted, regex searches enforce structural backtracking + time limits, previews are byte-bounded, and every tool response carries `_trustNotice`.

## Development

```bash
cd packages/mcp-server
npm install
npm test
npm audit
```
