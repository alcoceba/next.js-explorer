# Local MCP Bridge — Security & Threat Model

This document describes the security architecture, threat model, and implemented defenses for **Next.js Explorer's Local MCP Bridge** (`nextjs-explorer-mcp@0.4.0` / MCP SDK v2).

The Local MCP Bridge follows the same zero-token localhost model used by **Next.js (`/_next/mcp` + `next-devtools-mcp`)**, **Figma Desktop MCP (`127.0.0.1:3845/mcp`)**, and the official **MCP TypeScript SDK** (`127.0.0.1` loopback + strict `Host` & `Origin` validation + explicit browser UI opt-in). No network listener is started by the browser extension, and no tab data leaves the browser unless you explicitly toggle **Enable Local MCP Bridge** ON.

---

## 1. Architecture & Trust Boundaries

```text
┌───────────────────────────┐        ┌─────────────────────────────────────────┐
│ Non-incognito Next.js Tab │ ──1──► │ Next.js Explorer Extension (Background) │
│ (__NEXT_DATA__ / __next_f │        │  • Read-only tab context cache          │
│  + ResourceTiming)        │        │  • Strictly excludes incognito tabs     │
└───────────────────────────┘        │  • Per-tab (tabId, origin) consent      │
                                     │  • Loopback-only WS client (127.0.0.1)  │
                                     └───────────────────┬─────────────────────┘
                                                         │
                                     Boundary B: ws://127.0.0.1:19372/bridge
                                     (Strict Host + mandatory Extension Origin
                                      + v3 hello/welcome + 20s MV3 heartbeat)
                                                         │
                                     ┌───────────────────▼─────────────────────┐
                                     │ npx -y nextjs-explorer-mcp@0.4.0        │
                                     │  • Leader binds 127.0.0.1:19372         │
                                     │  • Follower IDEs proxy via POST /rpc    │
                                     │    (no Origin + X-Nextjs-Explorer-Ipc)  │
                                     │  • 8 read-only nextjs_explorer_* tools  │
                                     └───────────────────┬─────────────────────┘
                                                         │
                                     Boundary C: Local stdio (JSON-RPC MCP v2)
                                                         │
                                     ┌───────────────────▼─────────────────────┐
                                     │ Local AI Agents / IDEs (multi-window,   │
                                     │ zero tokens in mcp.json or on disk)     │
                                     └─────────────────────────────────────────┘
```

### Trust Boundaries

1. **Web Page → Extension (Boundary A):** Untrusted web pages expose serialized Next.js payloads (`window.__NEXT_DATA__`, `window.__next_f`) and `PerformanceResourceTiming` entries. The extension extracts read-only JSON snapshots, redacts sensitive URL and `__NEXT_DATA__.query` parameters, and never evaluates page-provided code or mutates the DOM.
2. **Browser Extension ↔ Local MCP Server (Boundary B):** Loopback WebSocket (`ws://127.0.0.1:19372/bridge`, configurable port). The server requires a loopback `Host` header and a mandatory browser extension `Origin` header (`chrome-extension://[a-p]{32}`, `moz-extension://<uuid>`, or `safari-web-extension://<uuid>`; optionally narrowed via `NEXTJS_EXPLORER_MCP_ALLOWED_ORIGINS`), rejecting all web origins and missing origins with `HTTP 403` pre-upgrade.
3. **Follower CLI ↔ Leader CLI (Multi-IDE Loopback IPC):** Additional IDE windows that encounter `EADDRINUSE` transparently proxy tool calls over `POST http://127.0.0.1:19372/rpc`. `/rpc` and `/health` reject any request carrying an `Origin` header, lacking `X-Nextjs-Explorer-Ipc: 1`, or presenting a non-loopback `Host` header (`HTTP 403`), making them unreachable from browsers via CORS, forms, or DNS rebinding.
4. **Local MCP Server ↔ AI Agent / IDE (Boundary C):** Standard MCP `stdio` pipe built on `@modelcontextprotocol/server` v2. All 8 `nextjs_explorer_*` tools are read-only, schema-validated (`z.strictObject` + `outputSchema`), paginated, byte/depth-bounded, and carry OWASP ASI-02 untrusted-data framing (`_trustNotice`).

---

## 2. Threat Matrix (`mcp@0.4.0`)

| Threat / Attack Vector | Risk | Implemented Mitigation | Status |
| :--- | :---: | :--- | :--- |
| **Hardcoded secrets in `.cursor/mcp.json`, shell history, or disk** (`MCP-01`, `MCP-02`, `MCP-03`) | Critical | Zero-token design: no credentials exist in IDE configs, shell history, `stderr` logs (C0/C1 sanitized), or disk files. | **Mitigated** |
| **Malicious websites (CSWSH, CSRF & DNS Rebinding)** (`MCP-07`) | High | Pre-upgrade validation rejects missing/non-loopback `Host` (fail-closed) and any missing or non-extension `Origin` with `HTTP 403`. Internal `/rpc` and `/health` require `Origin === undefined`, loopback `Host`, and `X-Nextjs-Explorer-Ipc: 1`. | **Mitigated** |
| **LAN / Wi-Fi / Remote network attackers** | High | Server binds strictly to `127.0.0.1` and verifies loopback `remoteAddress`; extension `validateLoopbackEndpoint()` hard-refuses any non-`127.0.0.1` host. | **Mitigated** |
| **Incognito & cross-origin tab / snapshot diff leakage** | High | `extractSharedSourceTabs()` skips all `tab.incognito === true` tabs, binds consent to `(tabId, origin)` without disclosing unauthorized new origins in `TAB_ORIGIN_CHANGED`, purges/blocks cross-origin `previousSnapshotByTabId` history in `get_snapshot_diff`, and stores snapshots in in-memory `browser.storage.session`. | **Mitigated** |
| **OWASP ASI-02 prompt injection & sensitive URL/query leakage** (`MCP-06`) | Medium | `_trustNotice` is appended last (cannot be overwritten by untrusted payloads); URL credentials, camelCase/delimited query params, `#hash` secrets, relative/`ws(s):` URLs, and `__NEXT_DATA__.query` are redacted (`[REDACTED]`), and untrusted metadata/keys/paths are length-capped across all 8 tools. | **Mitigated** |
| **ReDoS & preview OOM via `nextjs_explorer_search_page_data`** (`MCP-08`) | Medium | `query` capped at 256 chars; structural regex analyzer rejects nested quantifiers, quantified alternations, backreferences, lookarounds, oversized `{m,n}` bounds, adjacent multi-repeat quantifiers, and long optional/branching chains; `searchJson` enforces node/value/time bounds (`25k` nodes / `4 KiB` / `300 ms`), and object previews prune depth/byte budgets before serialization. | **Mitigated** |
| **Local WS flood / oversized frame / RPC storm** (`MCP-07`) | Medium | Pre-handshake concurrency cap (max 8), `4 KiB` pre-handshake frame cap on both server and extension, `64 KiB` incoming RPC cap, and concurrent RPC caps (max 32 on server, max 16 in extension). | **Mitigated** |
| **Mutable `npx` package selector & runtime ranges** (`MCP-05`) | Medium | All generated snippets, Guide UI, and docs pin `nextjs-explorer-mcp@0.4.0`, and `packages/mcp-server/package.json` pins exact reviewed runtime dependency versions. | **Mitigated** |
| **Write actions / RCE / UXSS** | High | All 8 `nextjs_explorer_*` tools are strictly read-only; page script extractor uses `JSON.parse` only on executable `<script>` tags (zero `eval`/`new Function`); runtime message listener fails closed on `sender.id` and extension origin. | **Mitigated** |

---

## 3. OS-User Trust Boundary (Honest Residual Scope)

Just like Next.js's `/_next/mcp`, Figma Desktop's `127.0.0.1:3845/mcp`, SSH agents, and local IDE language servers, the Local MCP Bridge assumes a **single-user developer workstation**:

1. **Same OS User:** A malicious local process already running under your same OS user account can connect to loopback ports just as it can already read your browser profile, cookies, and `~/.ssh/*` directly. If you want to restrict WebSocket connections to one exact Chromium extension ID (for example the published Chrome Web Store build `chrome-extension://iiekmbomdcmddchlplbdlkkpdgncgpdg`), set `NEXTJS_EXPLORER_MCP_ALLOWED_ORIGINS`. Note that Firefox assigns a random per-install UUID to `moz-extension://<uuid>`, so Firefox requires either the default UUID matcher or your profile's UUID.
2. **Transitive `npx` Resolution:** Direct runtime dependencies (`@modelcontextprotocol/server`, `ws`, `zod`) are pinned to exact versions in `packages/mcp-server/package.json`, though transitive semver sub-dependencies are resolved by npm at install time (`0` vulnerabilities in `npm audit`).
