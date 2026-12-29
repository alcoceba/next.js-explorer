# Next.js Explorer v2.2.0 — Store Listing Copy & Publishing Guide

Ready-to-paste copy, permission justifications, privacy compliance answers, asset references, and publishing checklists for **Chrome Web Store (CWS)** and **Firefox Add-ons (AMO)**.

---

## 1. Chrome Web Store

### Extension Name
> **Length:** 44 / 75 characters — matches `name` in `manifest.chrome.json` exactly.

```text
Next.js Explorer - NextJS App & Pages Router
```

### Short Description
> **Length:** 125 / 132 characters — matches `description` in `manifest.chrome.json` and `manifest.firefox.json` exactly.

```text
Inspect Next.js App Router (RSC Flight) & Pages Router (__NEXT_DATA__) payloads, sizes, client modules, and runtime insights.
```

### Store Metadata

- **Category:** `Developer Tools`
- **Language:** `English`
- **Homepage / Support URL:** `https://github.com/alcoceba/next.js-explorer`
- **Privacy Policy URL:** `https://github.com/alcoceba/next.js-explorer/blob/main/PRIVACY.md`

### Detailed Description
> Ready to paste directly into the Chrome Web Store **Description** field.

```text
Next.js Explorer is a fast, privacy-first developer tool for inspecting Next.js applications directly in your browser. Whether you are debugging an App Router RSC Flight stream or optimizing a Pages Router __NEXT_DATA__ payload, Next.js Explorer turns raw serialized page data into a structured, searchable, size-aware workspace.

INTERACTIVE RSC CHUNK MAP (APP ROUTER)
• Visualize how App Router React Server Component (RSC) Flight chunks flow across 4 stages: Server Entry → Server Data → Client UI ('use client' boundaries) → optional Browser JS bundles.
• Spot the heaviest Client Component boundary automatically with one-click Focus Path isolation, switch between Key Flow, Clients, Streams, and All views, and click any card to inspect serialized props, upstream callers, and loaded JS files.
• Switch seamlessly between Raw Flight, Resolved (inline $ references), and Chunk Map views (preference persisted automatically).

TREE INSPECTOR & CLICKABLE CLIENT MODULES
• Proportional treemap and recursive drill-down into the largest RSC chunks (App Router) and heaviest __NEXT_DATA__ properties (Pages Router) with exact byte sizes and share of total payload.
• Dedicated Client Modules view lists every 'use client' boundary with serialized prop weights—click any module card to jump straight to it in the JSON tree or Chunk Map.

OPT-IN LOCAL MCP BRIDGE FOR AI AGENTS
• Connect Claude Code, Cursor, Codex, OpenCode, Antigravity, or Windsurf directly to your open Next.js tabs over loopback 127.0.0.1 with a 1-click toggle.
• Strictly read-only, multi-IDE (Leader/Follower), excludes incognito/private tabs, and exposes 7 structured MCP tools (page summary, payload hotspots, bounded JSON query, regex search, resource timings, and snapshot diff).

AUTOMATED PAYLOAD AUDIT (10 CHECKS)
• Audits every page locally for common performance and hygiene issues: oversized payloads (>128 KB / >256 KB), inline Base64/SVG blobs, duplicate chunks or props, large unpaginated arrays, deep nesting, high client-module counts, excessive RSC chunks, and development mode running on non-local hosts.
• Click any finding to jump directly to the offending path in the JSON tree, or copy/export a Markdown audit report.

SUMMARY, SNAPSHOT DIFF & NETWORK WATERFALL
• Unified Summary sidebar combines Page Info (Build & Features, Turbopack/Webpack, PPR, React Compiler, Server Timing, Chunk Breakdown) with Snapshot Diff (pin baselines, compare refreshes, or import JSON snapshots).
• Passive Network & Resource Timing waterfall inspects Next.js static chunks, images, CSS, and fetch/XHR calls with transfer vs. decoded size, CACHE / CDN HIT / HTTP/2 & HTTP/3 badges, and slow request warnings—with zero extra permissions.

SINGLE-TAB WORKSPACE MODE (DEFAULT)
• Manage all your inspected Next.js tabs from a single Explorer window using the header switcher dropdown, complete with router badges, payload sizes, quick search, and one-click return to any browser tab (toggleable anytime from the footer).

FAST VIRTUALIZED TREE, GUIDE, ONBOARDING TOUR & 7 THEMES
• Smooth virtualized rendering handles massive payloads with sticky JSONPath breadcrumbs, inline byte sizes, non-mutating sorting (Original, Largest, A-Z), clickable URLs, multi-token Path Search (e.g. "product price"), Regex (.*) search, Match Filter, and Copy/Export actions.
• Card-based slide-over Guide drawer, quick first-run Onboarding Tour (replayable from the footer), and 7 built-in themes (System, Dark, Light, Midnight, Dracula, Gruvbox, and Warm Light).

100% PRIVATE & LOCAL
• All page inspection runs completely locally inside your browser—zero analytics, zero background tracking, and zero page data ever leaves your device.
• Safe to use on localhost, staging environments, and authenticated internal applications.
```

### What's New in v2.2.0

```text
What's New in v2.2.0:
• Interactive RSC Chunk Map: visualize Server Entry → Server Data → Client UI → Browser JS flow, isolate heavy client bottlenecks (Focus path), and inspect serialized props & callers in a slide-over node inspector.
• Opt-in Local MCP Bridge: connect Claude Code, Cursor, Codex, OpenCode, Antigravity, or Windsurf over 127.0.0.1 (read-only, multi-IDE) with 7 structured MCP tools and copy-ready IDE setup snippets.
• 100% Clickable Client Modules in the Tree sidebar—click any 'use client' module card to jump straight to its props or chunk in the JSON tree or Chunk Map.
• Streamlined 4-tab sidebar (Tree, Summary [Page Info + Diff], Audit, Network) and Single-Tab Workspace enabled by default.
• Upgraded card-based Explorer Guide with section icons and a quick 4-step Onboarding Tour (replayable anytime from the footer).
• Persistent Flight view mode (Raw Flight / Resolved / Chunk Map) and Firefox MV3 CSP support for loopback MCP WebSockets.
```

### Single Purpose Statement
> Paste into the Chrome Web Store **Privacy → Single purpose** field.

```text
Next.js Explorer detects whether the active webpage is built with Next.js and lets developers inspect, visualize, audit, diff, search, and export its client-side Next.js App Router (RSC Flight), Pages Router (__NEXT_DATA__), and passive resource timing data locally in a dedicated explorer tab.
```

### Permission Justifications
> Paste each justification into the corresponding permission prompt in the Chrome Web Store **Privacy** tab.

- **`activeTab`**
  ```text
  Used when the user clicks the extension toolbar icon to read the active tab's Next.js payload (__NEXT_DATA__ or RSC Flight data), URL, and title, or to display a brief on-page notification if the active page is not a Next.js application.
  ```

- **`scripting`**
  ```text
  Used via chrome.scripting.executeScript (in the page's MAIN world) to read read-only Next.js metadata already present in the page DOM and window globals (document.getElementById('__NEXT_DATA__'), window.__next_f / inline RSC script tags, window.next.version, React version, Server-Timing entries, and passive PerformanceResourceTiming entries), and to inject a lightweight isolated Shadow DOM toast notification if the user clicks the icon on a non-Next.js page. No remote scripts are ever loaded or executed.
  ```

- **`storage`**
  ```text
  Used exclusively with local extension storage (chrome.storage.local for UI preferences such as selected theme, Flight view mode, pinned toolbar tools, sidebar tab layout, Single-Tab Mode, and onboarding completion; and in-memory chrome.storage.session to pass the inspected tab's extracted Next.js snapshot to the explorer tab, automatically cleared when tabs or the browser session close). chrome.storage.sync is not used.
  ```

- **`host_permissions` (`*://*/*`)**
  ```text
  Next.js websites can be hosted on any domain—including localhost development servers, preview deployments, staging URLs, and production domains. Broad HTTP/HTTPS host access is required so the background service worker can detect Next.js on tab navigation to update the toolbar badge icon automatically (indicating App Router, Pages Router, or >128 KB payload warning) and refresh inspected payload data when the user clicks Refresh. All inspection happens 100% locally and no page data is ever transmitted off the user's device.
  ```

### Chrome Web Store — Privacy Practices & Anti-Rejection Guide
> **Important:** CWS reviewers cross-check your code, `PRIVACY.md`, and the Privacy Practices form. Follow these exact settings so the submission passes cleanly:

| Dashboard Field | Recommended Answer / Setting | Why (Anti-Rejection Note) |
| :--- | :--- | :--- |
| **Privacy Policy URL** | `https://github.com/alcoceba/next.js-explorer/blob/main/PRIVACY.md` | Must be live (HTTP 200), match your code, and include a contact email (`bitqat@gmail.com`). Push `PRIVACY.md` to `main` **before** submitting! |
| **Data Usage Disclosures** | **None selected** (do **not** check PII, Web history, Website content, Location, Auth, etc.) | Zero page data, URLs, cookies, IP addresses, or personal data are collected. All page inspection happens strictly on-device (`storage.session`). |
| **Remote Code** | **No, I am not using remote code.** | All JS/CSS is compiled and bundled locally inside the ZIP via Webpack. Zero `eval`, `new Function`, or external `<script>` loads. |
| **Optional Feedback Endpoint Disclosure** | Documented transparently in `PRIVACY.md` §2 and Reviewer Notes below | The bundle contains one `fetch()` to `https://nextjs-explorer-feedback.megatxi.workers.dev/vote`, triggered **only** if a user explicitly clicks a rating button in the footer Feedback dialog, sending `{ rating, version, browser }` with zero PII, zero IP storage, and zero page/URL data. |
| **Certifications** | Check **all 3** CWS data-use certifications | Required for every extension regardless of data collection. |

#### Optional "Notes to Reviewer" for CWS (paste if prompted in Dashboard → Review notes)
```text
All Next.js inspection happens 100% locally in the browser and page snapshots are stored only in in-memory chrome.storage.session (cleared when tabs close; never persisted to disk for incognito tabs).

The Local MCP Bridge is strictly opt-in (OFF by default), connects only to loopback ws://127.0.0.1 (read-only), and excludes private/incognito tabs.

The only external network call in the bundle is an optional, user-initiated rating button in the footer Feedback popover that sends a single anonymous POST to https://nextjs-explorer-feedback.megatxi.workers.dev/vote containing strictly { rating, version, browser } (no IP logging, no cookies, no user IDs, no inspected URLs, and zero background requests).

To test quickly: visit any Next.js site (e.g. https://nextjs.org) and click the Next.js Explorer toolbar icon to open the Explorer tab.
```

---

## 2. Firefox Add-ons (AMO)

### Name
> **Length:** 44 / 50 characters — matches `name` in `manifest.firefox.json` exactly.

```text
Next.js Explorer - NextJS App & Pages Router
```

### Summary
> **Length:** 238 / 250 characters

```text
Inspect Next.js App Router (RSC Flight, Resolved & interactive Chunk Map) and Pages Router (__NEXT_DATA__) payloads with a Tree Inspector, clickable Client Modules, 10-check Payload Audit, Snapshot Diff, Network waterfall & Local MCP Bridge.
```

### Full Description
> Ready to paste into the AMO **Description** field.

```text
Next.js Explorer helps developers inspect, visualize, audit, and debug Next.js applications directly in Firefox. Automatically detect App Router or Pages Router sites and open a fast, searchable, size-aware explorer workspace—100% locally with zero tracking.

Key Features:

• Interactive RSC Chunk Map (App Router): Visualize how Server Entry, Server Data, Client UI ('use client' boundaries), and optional Browser JS bundles connect across the RSC Flight stream. Isolate heavy client bottlenecks with Focus Path and click any card to inspect serialized props and callers.
• App Router (RSC Flight) & Pages Router (__NEXT_DATA__): Switch seamlessly between Raw Flight, Resolved, and Chunk Map views (App Router), or inspect routes, query params, buildId, rendering strategy (SSR/SSG/ISR/CSR), and pageProps (Pages Router).
• Tree Inspector & Clickable Client Modules: Drill down recursively into the heaviest RSC chunks or __NEXT_DATA__ properties with proportional treemap bars, or switch to Client Modules and click any 'use client' card to jump straight to its props in the JSON tree or Chunk Map.
• Opt-in Local MCP Bridge: Connect Claude Code, Cursor, Codex, OpenCode, Antigravity, or Windsurf over loopback 127.0.0.1 (read-only, multi-IDE, never incognito) with 7 structured MCP tools.
• Automated 10-Check Payload Audit: Flags >128 KB payloads, inline Base64/SVG blobs, duplicate payloads, large unpaginated arrays, deep nesting, high client-module counts, excessive RSC chunks, and development mode running on non-local hosts, with Markdown report export.
• Summary (Page Info + Snapshot Diff) & Passive Network Waterfall: Compare snapshots with byte deltas, inspect Build & Features and Server Timing, and review Next.js static chunks and fetch/XHR timings with CACHE / CDN HIT / HTTP/2 & HTTP/3 badges—with zero extra permissions.
• Single-Tab Workspace (Default), Upgraded Guide & Onboarding Tour: Manage all inspected Next.js tabs from one Explorer window, browse the card-based Guide drawer, replay the quick 4-step Onboarding Tour from the footer, and pick from 7 built-in themes.
• 100% Private & Local: All page inspection runs completely on your device with zero background telemetry and zero page data transmitted externally.
```

### v2.2.0 Release Notes
> Paste into the AMO **Release notes for this version** field.

```text
v2.2.0 — Interactive RSC Chunk Map, Local MCP Bridge, Clickable Client Modules & Onboarding Tour

• Added an interactive RSC Chunk Map view (Server Entry → Server Data → Client UI → Browser JS) with Key Flow / Clients / Streams / All filters, Focus Path bottleneck isolation, and a slide-over node inspector.
• Added an opt-in Local MCP Bridge (127.0.0.1 loopback, read-only, multi-IDE, never incognito) with 7 read-only MCP tools and copy-ready setup snippets for Claude Code, Cursor, Codex, OpenCode, Antigravity, and Windsurf.
• Made all Client Modules in the Tree sidebar 100% clickable to jump directly to their props or chunk in the JSON tree or Chunk Map.
• Consolidated the sidebar into 4 tabs (Tree, Summary [Page Info + Diff], Audit, Network), enabled Single-Tab Mode by default, and persisted the selected Flight view mode.
• Upgraded the Explorer Guide UI with icon-badged section cards and added a quick 4-step Onboarding Tour (replayable from the footer).
• Added explicit MV3 content_security_policy in manifest.firefox.json allowing loopback ws://127.0.0.1:* for the opt-in Local MCP Bridge and blob: for JSON exports.
```

### Firefox AMO — Privacy & Compliance Checklist
> **Important for AMO (Firefox 140+ policy):**
- [x] `manifest.firefox.json` declares `browser_specific_settings.gecko.strict_min_version: "140.0"` and `data_collection_permissions: { "required": ["none"] }` (mandatory for AMO submissions since Nov 2025).
- [x] **AMO Listing → Privacy Policy:** Paste the contents of `PRIVACY.md` (or link `https://github.com/alcoceba/next.js-explorer/blob/main/PRIVACY.md`).
- [x] **Source Code Submission:** Always select **Yes** ("Your submission uses a bundler/transpiler") and upload `dist/next-js-explorer-source-2.2.0.zip` generated via `git archive`.

### Notes to Reviewer (AMO)
> Paste into the AMO **Notes to reviewer** field when uploading the built ZIP and source code archive.

```text
This extension is built from JavaScript/React source code using Webpack 5 and Babel. Below are the exact steps to reproduce the submitted Firefox build from the attached source archive.

Build Environment:
- Node.js 24+ (see .nvmrc and engines.node >=24.0.0 in package.json)
- npm (bundled with Node.js 24+)

Exact Reproducible Build Steps:
1. Extract the source archive and navigate into the project root directory.
2. Install exact locked dependencies:
   npm ci
3. Build the production Firefox extension bundle:
   npm run build:firefox
4. The compiled extension output is generated in:
   dist/firefox/

Build & Privacy Notes:
- webpack.config.js compiles src/background/index.js -> dist/firefox/background.js and src/app/index.js -> dist/firefox/app.js, generates dist/firefox/index.html, copies manifest.firefox.json -> dist/firefox/manifest.json, and copies static assets into dist/firefox/public/.
- manifest.firefox.json declares content_security_policy.extension_pages with "script-src 'self'; object-src 'self'; connect-src 'self' blob: ws://127.0.0.1:* https://nextjs-explorer-feedback.megatxi.workers.dev" solely to allow local JSON blob exports, the opt-in loopback MCP WebSocket bridge (preventing Firefox MV3's default upgrade-insecure-requests from upgrading ws://127.0.0.1 to wss://), and the optional user-initiated feedback button.
- All Next.js inspection runs strictly locally via browser.scripting.executeScript (MAIN world, read-only). Temporary page snapshots are stored in in-memory browser.storage.session and never written to disk for private/incognito tabs.
- The Local MCP Bridge is strictly opt-in (toggled OFF by default in the header MCP drawer — zero WebSocket connections unless the user explicitly enables it), connects strictly to loopback 127.0.0.1, is read-only, and strictly excludes private/incognito tabs.
- Zero background telemetry or analytics are collected (declared via data_collection_permissions: { required: ["none"] }). The only optional outbound request is a strictly user-initiated click inside the footer Feedback dialog that sends an anonymous aggregate counter increment ({ rating, version, browser }) to https://nextjs-explorer-feedback.megatxi.workers.dev/vote with zero PII, zero IP logging, and zero page URLs.
- No remote code is fetched or executed.
```

---

## 3. Screenshots & Promotional Assets Reference

Upload the following refreshed `v2.2.0` assets to the Chrome Web Store Developer Dashboard (screenshots + promo tiles) and Firefox AMO Developer Hub (screenshots):

| File Path | Dimensions | Asset Type | Suggested Caption / Alt Text |
| :--- | :---: | :--- | :--- |
| `store-assets/screenshots/01-rsc-chunk-map.png` | 1280×800 | Screenshot 1 (CWS + AMO) | Interactive RSC Chunk Map visualizes Server Entry → Server Data → Client UI flow with Focus Path bottleneck detection, slide-over Client Component inspector, and Largest Chunks treemap. |
| `store-assets/screenshots/02-tree-and-client-modules.png` | 1280×800 | Screenshot 2 (CWS + AMO) | Resolved RSC view paired with the Tree Inspector's clickable Client Modules panel showing every 'use client' boundary and serialized prop weight. |
| `store-assets/screenshots/03-local-mcp-bridge.png` | 1280×800 | Screenshot 3 (CWS + AMO) | Opt-in Local MCP Bridge connects Claude Code, Cursor, Codex, and Windsurf over loopback 127.0.0.1 with shared tabs, 7 read-only tools, and starter AI prompts. |
| `store-assets/screenshots/04-payload-audit.png` | 1280×800 | Screenshot 4 (CWS + AMO) | Automated 10-check Payload Audit flags >128 KB payloads, inline Base64 blobs, duplicate data, large unpaginated arrays, and dev-mode leaks with click-to-jump and Markdown export. |
| `store-assets/screenshots/05-single-tab-guide-and-themes.png` | 1280×800 | Screenshot 5 (CWS + AMO) | Single-Tab Workspace (enabled by default), upgraded card-based Explorer Guide with Flight/Chunk Map/MCP docs, and 7 built-in themes. |
| `store-assets/promo/small-promo-440x280.png` | 440×280 | Small Promo Tile (CWS) | Next.js Explorer v2.2 — App Router (RSC) & Pages Router Inspector (Chunk Map, Tree & Audit, Local MCP). |
| `store-assets/promo/marquee-1400x560.png` | 1400×560 | Marquee Promo Tile (CWS) | Next.js Explorer v2.2 — Visualize RSC Chunk Maps, inspect App & Pages Router payloads, run audits, and connect AI agents via Local MCP. |
| `store-assets/promo/nextjs-explorer-v2-promo.mp4` | 1280×720 (30fps, 20s) | Promo Walkthrough Video (CWS / YouTube) | Live interactive walkthrough: Resolved RSC, Interactive Chunk Map & node inspector, jump to JSON, clickable Client Modules, Local MCP Bridge, and Single-Tab Workspace switcher. |

---

## 4. Manual Publishing Checklist (v2.2.0)

### Pre-Release Build & Verification
- [x] Confirm `version` is `2.2.0` in `manifest.chrome.json`, `manifest.firefox.json`, `package.json`, and `package-lock.json`.
- [x] Confirm `npm run lint`, `npm run format:check`, `npm run stylelint`, `npm test`, `npm run test:e2e`, and `npm run build` all pass cleanly on Node.js 24+.
- [x] Push `main` so `PRIVACY.md` is live at `https://github.com/alcoceba/next.js-explorer/blob/main/PRIVACY.md` **before** submitting to CWS/AMO.

### Chrome Web Store Developer Dashboard
- [x] Upload archive ready at `dist/next-js-explorer-chrome-2.2.0.zip` (`manifest.json` at ZIP root).
- [ ] Open the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) and select **Next.js Explorer - NextJS App & Pages Router**.
- [ ] **Package tab:** Upload `dist/next-js-explorer-chrome-2.2.0.zip` and verify version `2.2.0` is detected.
- [ ] **Store Listing tab:**
  - [ ] Paste the updated **Detailed Description** and **What's New in v2.2.0** from Section 1.
  - [ ] Replace screenshots with the 5 new PNGs (`1280×800`) from `store-assets/screenshots/`.
  - [ ] Replace Small Promo Tile (`440×280`) and Marquee Promo Tile (`1400×560`) from `store-assets/promo/`.
- [ ] **Privacy Practices tab:**
  - [ ] Confirm **Privacy Policy URL** (`https://github.com/alcoceba/next.js-explorer/blob/main/PRIVACY.md`).
  - [ ] Confirm **Single Purpose Statement**, permission justifications, **No user data collected**, **No remote code**, and check all 3 certifications.
- [ ] Save draft, review preview, and submit for review.

### Firefox Add-ons (AMO) Developer Hub
- [x] Built extension archive ready at `dist/next-js-explorer-firefox-2.2.0.zip` (`manifest.json` at ZIP root).
- [x] Clean source code archive ready at `dist/next-js-explorer-source-2.2.0.zip` (generated via `git archive HEAD`).
- [ ] Open the [Firefox Add-on Developer Hub](https://addons.mozilla.org/developers/) and select **Next.js Explorer - NextJS App & Pages Router**.
- [ ] **Upload New Version:**
  - [ ] Upload `dist/next-js-explorer-firefox-2.2.0.zip` and confirm AMO validator passes with `data_collection_permissions: { required: ["none"] }`.
  - [ ] Select **Yes** for source code submission and upload `dist/next-js-explorer-source-2.2.0.zip`.
  - [ ] Paste **v2.2.0 Release Notes** and **Notes to Reviewer** from Section 2.
- [ ] **Manage Listing:**
  - [ ] Update **Summary**, **Full Description**, and **Privacy Policy** (`PRIVACY.md`).
  - [ ] Replace screenshots with the 5 new PNGs (`1280×800`) from `store-assets/screenshots/`.
- [ ] Submit for AMO review.
