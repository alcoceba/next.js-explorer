# nextjs-explorer-mcp

Standalone local, read-only [Model Context Protocol (MCP)](https://modelcontextprotocol.io) server (built on MCP SDK v2 — `@modelcontextprotocol/server`) for the **Next.js Explorer** browser extension.

It lets AI coding assistants (Cursor, Claude Code, Antigravity, Windsurf, and any other MCP `stdio` client) inspect Next.js App Router (RSC Flight) and Pages Router (`__NEXT_DATA__`) tabs that you explicitly share from your browser — whether running on `localhost`, Vercel preview deployments, staging, or production.

## Requirements

- Node.js `>= 24.0.0`
- Next.js Explorer browser extension (`v2.3.0+`) with **Local MCP Bridge** enabled (opt-in, disabled by default)

## Quick Start ("Configure Once, Use Anywhere")

1. **Add to your AI IDE / agent once** (pinned exact version, **zero secrets** in IDE configs — see [MCP Client Configuration](#mcp-client-configuration)).
2. **Read your persistent local pairing token** (`0600` file at `~/.nextjs-explorer/auth-token`, created automatically on first run):

   ```bash
   npx nextjs-explorer-mcp@0.2.0 --print-token
   ```

3. **Pair once in Next.js Explorer:** open the **MCP** drawer in the Explorer header, paste the token, and click **Connect to Local Bridge**. Your IDE starts and reconnects automatically on future sessions without ever storing secrets in `.cursor/mcp.json` or shell history.

### CLI Options & Environment Variables

| Option | Env Variable | Default | Description |
| --- | --- | --- | --- |
| `--port <n>` | `NEXTJS_EXPLORER_MCP_PORT` | `19372` | Loopback WebSocket port on `127.0.0.1` |
| `--print-token` | — | — | Print (or initialize) `~/.nextjs-explorer/auth-token` (`0600`) to `stdout` and exit |
| `--rotate-token` | — | — | Generate and atomically save a fresh pairing token to `~/.nextjs-explorer/auth-token` and exit |
| `--token <str>` | `NEXTJS_EXPLORER_MCP_TOKEN` | `~/.nextjs-explorer/auth-token` | Deprecated override (prefer the `0600` auth-token file) |
| `--help`, `-h` | — | — | Print usage information |

---

## MCP Client Configuration

All snippets below pin the exact reviewed version (`nextjs-explorer-mcp@0.2.0`) and store **zero credentials** in config files or shell history.

### Claude Code

Register via the CLI:

```bash
claude mcp add nextjs-explorer -- npx -y nextjs-explorer-mcp@0.2.0
```

Or add to `.mcp.json`:

```json
{
  "mcpServers": {
    "nextjs-explorer": {
      "command": "npx",
      "args": ["-y", "nextjs-explorer-mcp@0.2.0"]
    }
  }
}
```

### Codex (OpenAI)

Register via the CLI (writes to `~/.codex/config.toml`):

```bash
codex mcp add nextjs-explorer -- npx -y nextjs-explorer-mcp@0.2.0
```

### OpenCode

Register globally via the CLI (writes to `~/.config/opencode/opencode.json`):

```bash
opencode mcp add nextjs-explorer --global -- npx -y nextjs-explorer-mcp@0.2.0
```

### Cursor

Add to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global):

```json
{
  "mcpServers": {
    "nextjs-explorer": {
      "command": "npx",
      "args": ["-y", "nextjs-explorer-mcp@0.2.0"]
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
      "args": ["-y", "nextjs-explorer-mcp@0.2.0"]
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
      "args": ["-y", "nextjs-explorer-mcp@0.2.0"]
    }
  }
}
```

> **Custom port:** pass `"env": { "NEXTJS_EXPLORER_MCP_PORT": "19400" }` (never put tokens in `env` or `args`).

---

## Available Read-Only Tools

All 7 tools use the `nextjs_explorer_*` prefix, return both `content` (JSON text) and `structuredContent` (with `outputSchema`), include OWASP ASI-02 untrusted-data framing (`_trustNotice`), and redact sensitive query parameters in returned URLs.

| Tool | Parameters | Description |
| --- | --- | --- |
| `nextjs_explorer_list_tabs` | `{}` | Lists shared non-incognito Next.js tabs with `tabId`, title, redacted URL, router type, Next.js/React versions, and payload size. |
| `nextjs_explorer_get_page_summary` | `{ tabId }` | Returns a structured summary (router, versions, build features, server timing, client modules, and Payload Audit findings). |
| `nextjs_explorer_get_payload_hotspots` | `{ tabId, limit? }` | Returns top largest root props (Pages Router) or RSC Flight chunks (App Router) (`limit`: 1–50, default `10`). |
| `nextjs_explorer_query_page_data` | `{ tabId, path, viewMode?, maxDepth?, maxBytes? }` | Reads a bounded JSON slice at `path` (`viewMode`: `'resolved' \| 'raw'`, `maxDepth`: 1–12 default `4`, `maxBytes`: 256–65536 default `16384`). |
| `nextjs_explorer_search_page_data` | `{ tabId, query, scope?, useRegex?, viewMode?, limit?, offset? }` | Searches keys, values, or multi-token paths (e.g. `"model price"`), with ReDoS-guarded regex and pagination (`limit`: 1–100 default `25`, `offset`: default `0`). |
| `nextjs_explorer_get_resource_timings` | `{ tabId?, category?, limit?, offset? }` | Returns passive `PerformanceResourceTiming` transfer/cache summary and paginated filtered entries (`category`: `'all' \| 'next' \| 'fetch' \| 'slow' \| 'cached'`, `limit`: 1–100 default `30`). |
| `nextjs_explorer_get_snapshot_diff` | `{ tabId?, limit?, offset? }` | Compares the current tab snapshot against the previous in-memory snapshot captured on refresh, returning size deltas and paginated changed props/chunks (`limit`: 1–100 default `50`). |

---

## Security & Privacy

- **Loopback only (`127.0.0.1`) + DNS Rebinding protection:** Binds strictly to `127.0.0.1` and validates both `Host` (`127.0.0.1:<port>` / `localhost:<port>`) and `Origin` (extension origins only) headers.
- **Mutual HMAC-SHA256 challenge-response:** Neither peer ever transmits the raw pairing token over WebSocket. Both server and extension exchange 32-byte random nonces and verify constant-time HMAC-SHA256 digests (`4401` on failure, `4429` on repeated failures or pending-socket flood, 4 KiB pre-auth frame cap).
- **Zero secrets in IDE configs, shell history, `stderr`, or LLM errors:** The persistent pairing token lives exclusively in `0600` `~/.nextjs-explorer/auth-token` (inside a `0700` directory, written atomically with symlink rejection). `mcp-session.json` stores only `{ port, pid, startedAt }`.
- **OWASP ASI-02 & ReDoS hygiene:** Sensitive URL query parameters (`token`, `code`, `api_key`, `sig`, `session`, etc.) are redacted, regex searches reject nested-quantifier ReDoS patterns and cap query length at 256 chars, and every response marks web page data as untrusted content.
- **100% opt-in & read-only:** Bridge is disabled by default, incognito tabs are strictly excluded, and all 7 MCP tools are read-only with `z.strictObject` schemas.

## Development

```bash
cd packages/mcp-server
npm install
npm test
npm audit
```
