# Privacy Policy — Next.js Explorer

_Last updated: 2026-12-20_

**Next.js Explorer** is built with a strict privacy-first architecture. All Next.js page inspection happens **100% locally in your browser**.

## 1. Page Inspection Data
- Next.js Explorer reads read-only client-side metadata already present in the webpage you inspect (`__NEXT_DATA__`, `window.__next_f` / inline RSC Flight scripts, Next.js/React versions, passive DOM feature counts, `Server-Timing` navigation entries, and `PerformanceResourceTiming` entries).
- **Zero page data, URLs, props, cookies, credentials, or browsing history ever leave your device.**
- Extracted snapshots are stored temporarily in in-memory browser extension session storage (`chrome.storage.session` / `browser.storage.session`) solely to render the Explorer tab and are cleared automatically when tabs or the browser session close. Incognito/private tab snapshots are never persisted to disk.

## 2. Optional User-Initiated Anonymous Rating
- Next.js Explorer includes **zero background telemetry, zero analytics SDKs, and zero passive tracking**.
- After 5 opens (or whenever the user clicks the footer **Feedback** button), the user may optionally choose one of 4 ratings (*Great*, *Good*, *Okay*, *Poor*).
- **Only when the user explicitly clicks a rating button**, a single anonymous `POST` request is sent to `https://nextjs-explorer-feedback.megatxi.workers.dev/vote` (hosted on Cloudflare Workers) containing **only**:
  - `rating`: `"great" | "good" | "okay" | "bad"`
  - `version`: extension version (e.g. `"2.1.0"`)
  - `browser`: `"chrome" | "firefox"`
- **No free-text input, IP address, User-Agent, cookies, user IDs, timestamps per vote, or inspected page URLs are ever collected, logged, or stored.** The server only increments aggregate integer counters.
- Dismissing or ignoring the feedback prompt sends zero network requests.

## 3. Local Preferences & Data Retention
- UI preferences (selected theme, pinned toolbar actions, sidebar width, active sidebar tab, sidebar tab order/visibility, regex search toggle, Single-Tab Mode preference, and local open/feedback prompt state) are stored exclusively in local browser extension storage (`chrome.storage.local` / `browser.storage.local`). `chrome.storage.sync` is not used.
- You can remove all locally stored preferences at any time by clearing extension storage or uninstalling the extension.

## 4. Third-Party Sharing & Sale of Data
- Next.js Explorer does **not** sell, rent, or share any user data with third parties, advertisers, or data brokers.
- No remote code is fetched or executed. All extension code is bundled inside the signed extension package.

## 5. Opt-In Local MCP Bridge
- Next.js Explorer includes an **opt-in Local MCP Bridge** (disabled by default until you explicitly toggle **Enable Local MCP Bridge** ON in the header **MCP** drawer).
- When disabled (default), zero loopback or WebSocket connections are opened.
- When explicitly enabled by the user, the extension connects strictly to `ws://127.0.0.1:19372/bridge` on your local machine to serve read-only Next.js inspection tools to your local AI IDE (Cursor, Claude Code, Antigravity, Windsurf, Codex, OpenCode). Incognito/private tabs are never shared, sensitive URL/query parameters are redacted, and no data is sent to any Next.js Explorer server.

## 6. Contact
- Support & issue tracker: [github.com/alcoceba/next.js-explorer](https://github.com/alcoceba/next.js-explorer)
- Privacy inquiries: `bitqat@gmail.com`
