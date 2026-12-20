# Local MCP Bridge — Security & Threat Model

This document describes the security architecture, threat model, and implemented defenses for **Next.js Explorer's Local MCP Bridge** (`nextjs-explorer-mcp@0.2.0` / MCP SDK v2).

The Local MCP Bridge is **disabled by default** and strictly **opt-in**. No network listener is started by the browser extension, and no tab data leaves the browser unless you explicitly enable the bridge and pair it with a local MCP server process spawned by your AI IDE or agent.

---

## 1. Architecture & Trust Boundaries

```text
┌───────────────────────────┐        ┌─────────────────────────────────────────┐
│ Non-incognito Next.js Tab │ ──1──► │ Next.js Explorer Extension (Background) │
│ (__NEXT_DATA__ / __next_f │        │  • Read-only tab context cache          │
│  + ResourceTiming)        │        │  • Strictly excludes incognito tabs     │
└───────────────────────────┘        │  • Loopback-only WS client (127.0.0.1)  │
                                     │  • URL query redaction + ReDoS guard    │
                                     └───────────────────┬─────────────────────┘
                                                         │
                                     Boundary B: ws://127.0.0.1:19372
                                     (Host + Origin check + Mutual HMAC-SHA256)
                                                         │
                                     ┌───────────────────▼─────────────────────┐
                                     │ npx -y nextjs-explorer-mcp@0.2.0        │
                                     │  • Binds strictly to 127.0.0.1          │
                                     │  • 0600 ~/.nextjs-explorer/auth-token   │
                                     │  • 7 read-only nextjs_explorer_* tools  │
                                     └───────────────────┬─────────────────────┘
                                                         │
                                     Boundary C: Local stdio (JSON-RPC MCP v2)
                                                         │
                                     ┌───────────────────▼─────────────────────┐
                                     │ Local AI Agent / IDE (zero secrets in   │
                                     │ mcp.json or shell history)              │
                                     └─────────────────────────────────────────┘
```

### Trust Boundaries

1. **Web Page → Extension (Boundary A):** Untrusted web pages expose serialized Next.js payloads (`window.__NEXT_DATA__`, `window.__next_f`) and `PerformanceResourceTiming` entries. The extension extracts read-only JSON snapshots, redacts sensitive URL query parameters, and never evaluates page-provided code or mutates the DOM.
2. **Browser Extension ↔ Local MCP Server (Boundary B):** Mutually authenticated WebSocket over loopback (`ws://127.0.0.1:19372`, configurable port). The server sends a 32-byte `auth_challenge` nonce; the extension responds with `HMAC-SHA256(token, "nextjs-explorer-mcp:v2:client:" + serverNonce + ":" + clientNonce)` and verifies the server's `serverHmac` before accepting any RPC. The raw token never crosses the wire.
3. **Local MCP Server ↔ AI Agent / IDE (Boundary C):** Standard MCP `stdio` pipe built on `@modelcontextprotocol/server` v2. All 7 `nextjs_explorer_*` tools are read-only, schema-validated (`z.strictObject` + `outputSchema`), paginated, byte/depth-bounded, and carry OWASP ASI-02 untrusted-data framing (`_trustNotice`).
4. **Local OS User Boundary:** Both the browser and the spawned `nextjs-explorer-mcp` process execute under your local OS user account (see [Section 4](#4-os-user-trust-boundary)).

---

## 2. Why the Persistent `0600` Pairing Token Exists

Binding the WebSocket server to `127.0.0.1` blocks remote attackers on the network, but **loopback binding alone is not sufficient** for a browser-facing WebSocket server:

1. **Mitigating Cross-Site WebSocket Hijacking (CSWSH) & DNS Rebinding:** Any website you visit can attempt `new WebSocket('ws://127.0.0.1:19372')`. `bridgeServer.js` validates both `Host` (`127.0.0.1:<port>` / `localhost:<port>`) and `Origin` (extension origins only), and requires mutual HMAC-SHA256 authentication within 5 seconds.
2. **Mitigating Rogue Browser Extensions:** Other extensions installed in the same browser also send `chrome-extension://` or `moz-extension://` origins. Because Next.js Explorer keeps its pairing token inside its own isolated `browser.storage.local` namespace, another extension cannot authenticate to or displace your active session.
3. **Mitigating Rogue Local Listeners (Port `19372` Squatting):** Because the extension never sends the raw token and verifies `serverHmac` using Web Crypto `crypto.subtle` before activating the session, an unauthorized local process bound to port `19372` cannot capture your pairing token or impersonate the bridge.
4. **Zero Secrets in IDE Configs, Shell History, or LLM Context:** The persistent token lives exclusively in `~/.nextjs-explorer/auth-token` (`0700` dir, `0600` file, atomic write with symlink rejection). IDE configs contain only pinned `npx -y nextjs-explorer-mcp@0.2.0` with no embedded credentials; disconnected errors and `stderr` never print the raw token. Retrieve or rotate locally with `--print-token` and `--rotate-token`.

---

## 3. Threat Matrix (`v2.3.0` / `mcp@0.2.0`)

| Threat / Attack Vector | Risk | Implemented Mitigation | Status |
| :--- | :---: | :--- | :--- |
| **Hardcoded secrets in `.cursor/mcp.json` or shell history** (`MCP-01`, `MCP-03`) | Critical | Persistent `0600` `~/.nextjs-explorer/auth-token` (atomic temp write + symlink check). Generated IDE snippets and `claude mcp add` contain zero tokens and zero unquoted user input. | **Mitigated** |
| **Token leakage to LLM transcripts / `stderr` logs / `mcp-session.json`** (`MCP-02`) | High | `buildDisconnectedError()` (no literal `--print-token` command), `stderr` startup logs (ANSI/control-char sanitized), and `mcp-session.json` never contain the raw token. Out-of-band `--print-token` and `--rotate-token` CLI flags provided. | **Mitigated** |
| **Rogue local listener squatting on port `19372`** (`MCP-04`) | Medium | Mutual **HMAC-SHA256 challenge-response handshake** (`v2`). Raw token never crosses WebSocket; extension verifies `serverHmac` via `crypto.subtle`, closes immediately (`4401`), and persists `enabled: false` so MV3 worker restarts never reconnect to an untrusted listener. | **Mitigated** |
| **Malicious websites (CSWSH & DNS Rebinding)** (`MCP-07`) | High | Pre-upgrade HTTP validation rejects missing/disallowed `Host` (fail-closed) and disallowed `Origin` with HTTP `403` before completing the WebSocket 101 upgrade, plus mutual HMAC-SHA256 within 5 s (`4401`). | **Mitigated** |
| **Local WS flood / brute-force / oversized pre-auth frame** (`MCP-07`) | Medium | Pre-upgrade concurrency cap (max 8) and failed-auth rate limiter return HTTP `429`; `ws` enforces `4 KiB` `maxPayload` pre-auth before buffering; single-shot pre-auth rejection terminates sockets immediately; extension backs off on `4429` and stops reconnect loop on `4409`. | **Mitigated** |
| **Mutable `npx` package selector** (`MCP-05`) | Medium | All generated snippets, Guide UI, and docs pin the exact reviewed version (`nextjs-explorer-mcp@0.2.0`). | **Mitigated** |
| **OWASP ASI-02 prompt injection & sensitive URL/query leakage** (`MCP-06`) | Medium | `_trustNotice` is appended last (cannot be overwritten by untrusted payloads); URL credentials, camelCase/delimited query params, `#hash` secrets, and `__NEXT_DATA__.query` are redacted (`[REDACTED]`). | **Mitigated** |
| **ReDoS via `nextjs_explorer_search_page_data`** (`MCP-08`) | Medium | `query` capped at 256 chars; structural regex analyzer rejects nested quantifiers at any depth, quantified alternations, backreferences, lookarounds, and consecutive unbounded quantifiers; `searchJson` enforces node/value bounds (`25k` nodes / `4 KiB` per value). | **Mitigated** |
| **LAN / Wi-Fi / Remote network attackers** | High | Server binds strictly to `127.0.0.1`; extension `validateLoopbackEndpoint()` hard-refuses any non-`127.0.0.1` host. | **Mitigated** |
| **Incognito / cross-origin tab leakage** | High | `extractSharedSourceTabs()` skips all `tab.incognito === true` tabs, binds consent to `(tabId, origin)` (blocking MCP access if a tab navigates to a new origin until refreshed), and stores snapshots in in-memory `browser.storage.session`. | **Mitigated** |
| **Write actions / RCE / UXSS** | High | All 7 `nextjs_explorer_*` tools are read-only; page script extractor uses strict `JSON.parse` only on executable `<script>` tags (zero `eval`/`new Function`); runtime message listener verifies `sender.id` and extension origin. | **Mitigated** |

---

## 4. OS-User Trust Boundary (Honest Residual Scope)

The Local MCP Bridge runs on your local workstation under **your OS user account**. Like SSH agents, Docker sockets, and local IDE language servers, two residual boundaries remain inherent to local un-sandboxed tooling:

1. **Same OS User & Windows Permissions:** A malicious process already executing as your same OS user can read `~/.nextjs-explorer/auth-token` (`0600`) just as it can read `~/.ssh/*` or your browser profile directly. On POSIX (Linux/macOS), files are opened with `O_NOFOLLOW` + `fstat` ownership checks and restricted to `0700`/`0600` to isolate credentials from other OS users on shared machines. On **Windows**, POSIX `chmod(0o600)` is a no-op; isolation relies on the Windows user profile directory's default NTFS ACLs.
2. **Transitive `npx` Resolution:** Pinning `nextjs-explorer-mcp@0.2.0` fixes the direct package selector (passing `mcp-security-audit` Check 3), though transitive semver dependencies are resolved by npm at install time. Migrating to `@modelcontextprotocol/server` v2 minimizes the dependency tree to 17 total packages (`0` vulnerabilities in `npm audit`).
