# Next.js Explorer v2.1.0 — Store Listing Copy & Publishing Guide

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

APP ROUTER (RSC FLIGHT) — RAW & RESOLVED VIEWS
• Automatically detects App Router applications (including Next.js 16+ inline Flight script tags and window.__next_f).
• Switch seamlessly between Raw Flight chunks and a Resolved view that links references, client module imports, and streamed rows into a readable hierarchy.
• Inspect referenced client modules, chunk breakdowns, and total Flight payload size at a glance.

DEDICATED TREE INSPECTOR (RECURSIVE DRILL-DOWN)
• Highlights the largest RSC chunks (App Router) and heaviest __NEXT_DATA__ properties (Pages Router) with exact byte sizes and share of total payload.
• Drill down recursively into nested arrays and objects with interactive breadcrumbs, or click {} to jump straight to that exact node in the JSON tree.

AUTOMATED PAYLOAD AUDIT (10 CHECKS)
• Audits every page locally for common performance and hygiene issues: oversized payloads (>128 KB / >256 KB), inline Base64/SVG blobs, duplicate chunks or props, large unpaginated arrays, deep nesting, high client-module counts, and development mode running on non-local hosts.
• Click any finding to jump directly to the offending path in the JSON tree.

NETWORK & RESOURCE TIMING WATERFALL
• Passively inspects Next.js static chunks, images, CSS, and fetch/XHR calls with zero extra browser permissions.
• Displays transfer vs. decoded size, browser cache and edge CDN cache hits (CACHE / CF HIT / Vercel HIT), HTTP/2 & HTTP/3 protocols, CORS transparency indicators, and slow request warnings.

SNAPSHOT DIFF & LIVE REFRESH
• Pin a baseline snapshot or compare against your previous refresh to see added, changed, and removed keys plus exact byte deltas.
• Detects when the inspected Next.js tab updates and shows a "New data available" indicator in the header so you can refresh payload and network data in one click.

SINGLE-TAB WORKSPACE MODE (OPT-IN)
• Manage all your inspected Next.js tabs from a single Explorer window using the header domain dropdown switcher, complete with router badges, payload sizes, quick search, and one-click return to any browser tab.

FAST VIRTUALIZED TREE & MULTI-TOKEN PATH / REGEX SEARCH
• Smooth virtualized rendering handles massive payloads with sticky JSONPath breadcrumbs, inline byte sizes, collapsed previews, non-mutating sorting (Original, Largest, A-Z), clickable URLs, and one-click Copy Value / Copy JSON / Copy Path / Export actions.
• Search instantly (⌘K / Ctrl+K) by key, value, multi-token nested path (e.g. "product price"), or Regex (.*) with optional Match Filter.

CUSTOMIZABLE WORKSPACE & BUILT-IN GUIDE
• Always-open resizable sidebar that remembers your last active tab and lets you reorder or hide tabs, plus a slide-over Guide and 7 built-in themes (System, Dark, Light, Midnight, Dracula, Gruvbox, and Warm Light).

100% PRIVATE & LOCAL
• All page inspection runs completely locally inside your browser—zero analytics, zero background tracking, and zero page data ever leaves your device.
• Safe to use on localhost, staging environments, and authenticated internal applications.
```

### What's New in v2.1.0

```text
What's New in v2.1.0:
• Dedicated Tree tab for recursive drill-down into Largest Chunks (App Router) and Largest Properties (Pages Router) with breadcrumbs, pagination, and one-click {} jump to JSON.
• Automated 10-check Payload Audit tab flagging >128 KB payloads, inline Base64/SVG blobs, duplicate payloads, large unpaginated arrays, deep nesting, and dev-mode leaks.
• Passive Network & Resource Timing waterfall for Next.js assets and fetch/XHR calls with CACHE / CDN HIT / HTTP/2 & HTTP/3 badges and zero extra permissions.
• Snapshot Diff tab with baseline pinning and live "New data available" header refresh.
• Opt-in Single-Tab Mode with a header domain dropdown to inspect multiple Next.js tabs inside one Explorer window.
• Multi-token Path Search (e.g. "model price") alongside Regex (.*) and Match Filter.
• Customizable sidebar tabs (reorder, show/hide, remembers last active tab) and a slide-over Guide drawer in the header.
```

### Single Purpose Statement
> Paste into the Chrome Web Store **Privacy → Single purpose** field.

```text
Next.js Explorer detects whether the active webpage is built with Next.js and lets developers inspect, audit, diff, search, and export its client-side Next.js App Router (RSC Flight), Pages Router (__NEXT_DATA__), and passive resource timing data locally in a dedicated explorer tab.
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
  Used exclusively with local extension storage (chrome.storage.local for UI preferences such as selected theme, pinned toolbar tools, sidebar tab layout, and Single-Tab Mode; and in-memory chrome.storage.session to pass the inspected tab's extracted Next.js snapshot to the explorer tab, automatically cleared when tabs or the browser session close). chrome.storage.sync is not used.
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

The only outbound network call in the bundle is an optional, user-initiated rating button in the footer Feedback popover that sends a single anonymous POST to https://nextjs-explorer-feedback.megatxi.workers.dev/vote containing strictly { rating, version, browser } (no IP logging, no cookies, no user IDs, no inspected URLs, and zero background requests).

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
> **Length:** 236 / 250 characters

```text
Inspect Next.js App Router (RSC Flight Raw & Resolved) and Pages Router (__NEXT_DATA__) payloads with a recursive Tree Inspector, 10-check Payload Audit, Network waterfall, Snapshot Diff, Single-Tab workspace, path/regex search & 100% local privacy.
```

### Full Description
> Ready to paste into the AMO **Description** field.

```text
Next.js Explorer helps developers inspect, audit, and debug Next.js applications directly in Firefox. Automatically detect App Router or Pages Router sites and open a fast, searchable, size-aware explorer workspace—100% locally with zero tracking.

Key Features:

• App Router (RSC Flight) — Raw & Resolved Views: Automatically reads window.__next_f and Next.js 16+ inline Flight script tags. Toggle between Raw Flight chunks and Resolved hierarchies, inspect referenced client modules, and track total Flight transfer size.
• Pages Router (__NEXT_DATA__): Inspect page routes, query parameters, buildId, assetPrefix, locale, rendering strategy (SSR/SSG/ISR/CSR), and full pageProps, with toolbar icon indicators when payloads exceed the 128 KB hydration threshold.
• Dedicated Tree Inspector: Drill down recursively into the heaviest RSC chunks or __NEXT_DATA__ properties with interactive breadcrumbs, exact byte percentages, and one-click {} navigation directly into the JSON tree.
• Automated 10-Check Payload Audit: Flags >128 KB payloads, inline Base64/SVG blobs, duplicate payloads, large unpaginated arrays, deep nesting, high client-module counts, and development mode running on non-local hosts.
• Passive Network & Resource Timing Waterfall: Inspect Next.js chunks, images, CSS, and fetch/XHR calls with CACHE / CDN HIT / HTTP/2 & HTTP/3 badges and slow-request highlights—with zero extra permissions.
• Snapshot Diff & Live Refresh: Pin a baseline or compare against your previous refresh to inspect added, changed, and removed keys with byte deltas, plus a live "New data available" refresh indicator in the header.
• Opt-in Single-Tab Mode: Manage all inspected Next.js tabs inside one Explorer window from the header domain dropdown switcher.
• Fast Virtualized Tree & Path / Regex Search: Browse massive payloads with sticky JSONPath breadcrumbs, inline byte sizes, collapsed previews, non-mutating sorting (Original, Largest, A-Z), multi-token path search (e.g. "model price"), Regex (.*) mode, Match Filter, and Copy / Export actions.
• Customizable Sidebar, Built-in Guide & 7 Themes: Reorder or hide sidebar tabs (automatically remembers your last active tab), open the slide-over Guide anytime, and pick from 7 built-in themes.
• 100% Private & Local: All page inspection runs completely on your device with zero background telemetry and zero page data transmitted externally.
```

### v2.1.0 Release Notes
> Paste into the AMO **Release notes for this version** field.

```text
v2.1.0 — Tree Inspector, Payload Audit, Network Waterfall, Snapshot Diff & Single-Tab Mode

• Added a dedicated Tree tab for recursive drill-down into Largest Chunks (App Router) and Largest Properties (Pages Router) with breadcrumbs and one-click {} jump to JSON.
• Added an automated 10-check Payload Audit tab with severity badges and click-to-jump navigation.
• Added a passive Network & Resource Timing waterfall for Next.js assets and fetch/XHR calls with CACHE / CDN HIT / HTTP/2 & HTTP/3 badges (zero new permissions).
• Added a Snapshot Diff tab with baseline pinning and a live "New data available" header refresh indicator.
• Added opt-in Single-Tab Mode with a header domain dropdown switcher to manage multiple inspected Next.js tabs in one window.
• Added multi-token Path Search (e.g. "model price"), customizable sidebar tab order/visibility, persistent active sidebar tab, and a slide-over Guide drawer.
• Added Firefox data_collection_permissions manifest declaration (required: ["none"]) and moved temporary page snapshots to in-memory browser.storage.session.
```

### Firefox AMO — Privacy & Compliance Checklist
> **Important for AMO (Firefox 140+ policy):**
- [x] `manifest.firefox.json` declares `browser_specific_settings.gecko.strict_min_version: "140.0"` and `data_collection_permissions: { "required": ["none"] }` (mandatory for AMO submissions since Nov 2025).
- [x] **AMO Listing → Privacy Policy:** Paste the contents of `PRIVACY.md` (or link `https://github.com/alcoceba/next.js-explorer/blob/main/PRIVACY.md`).
- [x] **Source Code Submission:** Always select **Yes** ("Your submission uses a bundler/transpiler") and upload `next-js-explorer-source-2.1.0.zip` generated via `git archive`.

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
- All Next.js inspection runs strictly locally via browser.scripting.executeScript (MAIN world, read-only). Temporary page snapshots are stored in in-memory browser.storage.session and never written to disk for private/incognito tabs.
- The Local MCP Bridge is strictly opt-in (toggled OFF by default in the header MCP drawer — zero WebSocket connections unless the user explicitly enables it), connects strictly to loopback 127.0.0.1, is read-only, and strictly excludes private/incognito tabs.
- Zero background telemetry or analytics are collected (declared via data_collection_permissions: { required: ["none"] }). The only optional outbound request is a strictly user-initiated click inside the footer Feedback dialog that sends an anonymous aggregate counter increment ({ rating, version, browser }) to https://nextjs-explorer-feedback.megatxi.workers.dev/vote with zero PII, zero IP logging, and zero page URLs.
- No remote code is fetched or executed.
```

---

## 3. Screenshots & Promotional Assets Reference

Upload the following refreshed `v2.1.0` assets to the Chrome Web Store Developer Dashboard (screenshots + promo tiles) and Firefox AMO Developer Hub (screenshots):

| File Path | Dimensions | Asset Type | Suggested Caption / Alt Text |
| :--- | :---: | :--- | :--- |
| `store-assets/screenshots/01-app-router-rsc-tree.png` | 1280×800 | Screenshot 1 (CWS + AMO) | Inspect Next.js App Router RSC Flight payloads (Raw & Resolved) and drill down recursively into Largest Chunks in the dedicated Tree Inspector with one-click `{}` jump to JSON. |
| `store-assets/screenshots/02-payload-audit.png` | 1280×800 | Screenshot 2 (CWS + AMO) | Automated 10-check Payload Audit flags >128 KB payloads, inline Base64 blobs, duplicate chunks, large unpaginated arrays, and dev-mode leaks with click-to-jump navigation. |
| `store-assets/screenshots/03-network-waterfall.png` | 1280×800 | Screenshot 3 (CWS + AMO) | Passive Network & Resource Timing waterfall for Next.js static chunks and fetch/XHR calls showing transfer sizes, CACHE / CDN HIT / HTTP/3 badges, and slow API calls with zero extra permissions. |
| `store-assets/screenshots/04-single-tab-and-search.png` | 1280×800 | Screenshot 4 (CWS + AMO) | Opt-in Single-Tab Workspace dropdown to manage all inspected Next.js tabs in one window, paired with multi-token Path / Regex Search and Snapshot Diff. |
| `store-assets/screenshots/05-inspector-guide-and-themes.png` | 1280×800 | Screenshot 5 (CWS + AMO) | Page Inspector with Build & Features, HTTP Server Timing, Client Modules, customizable sidebar tabs, built-in Guide, and 7 built-in themes. |
| `store-assets/promo/small-promo-440x280.png` | 440×280 | Small Promo Tile (CWS) | Next.js Explorer v2.1 — App Router (RSC) & Pages Router Inspector. |
| `store-assets/promo/marquee-1400x560.png` | 1400×560 | Marquee Promo Tile (CWS) | Next.js Explorer v2.1 — Inspect App Router RSC Flight & Pages Router payloads, audits, diffs & network timings in one click. |
| `store-assets/promo/nextjs-explorer-v2-promo.mp4` | 1280×720 (30fps, 28s) | Promo Walkthrough Video (CWS / YouTube) | Live walkthrough: App Router RSC Flight, Tree Inspector drill-down, Multi-Token Path Search, Single-Tab Workspace switcher, Payload Audit, Network waterfall & Sidebar tab customization. |

---

## 4. Manual Publishing Checklist (v2.1.0)

### Pre-Release Build & Verification
- [x] Confirm `version` is `2.1.0` in `manifest.chrome.json`, `manifest.firefox.json`, and `package.json`.
- [x] Confirm `npm run lint`, `npm run format:check`, `npm test`, `npm run test:e2e`, and `npm run build` all pass cleanly on Node.js 24+.
- [ ] Push `main` so the updated `PRIVACY.md` is live at `https://github.com/alcoceba/next.js-explorer/blob/main/PRIVACY.md` **before** submitting to CWS/AMO.

### Chrome Web Store Developer Dashboard
- [ ] Create the upload archive from the contents of `dist/chrome/` (so `manifest.json` is at the ZIP root):
  ```bash
  (cd dist/chrome && zip -r ../../next-js-explorer-chrome-2.1.0.zip .)
  ```
- [ ] Open the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) and select **Next.js Explorer - NextJS App & Pages Router**.
- [ ] **Package tab:** Upload `next-js-explorer-chrome-2.1.0.zip` and verify version `2.1.0` is detected.
- [ ] **Store Listing tab:**
  - [ ] Paste the updated **Detailed Description** and **What's New in v2.1.0** from Section 1.
  - [ ] Replace screenshots with the 5 new PNGs (`1280×800`) from `store-assets/screenshots/`.
  - [ ] Replace Small Promo Tile (`440×280`) and Marquee Promo Tile (`1400×560`) from `store-assets/promo/`.
- [ ] **Privacy Practices tab:**
  - [ ] Confirm **Privacy Policy URL** (`https://github.com/alcoceba/next.js-explorer/blob/main/PRIVACY.md`).
  - [ ] Update **Single Purpose Statement** and justifications for `activeTab`, `scripting`, `storage`, and `host_permissions` (`*://*/*`).
  - [ ] Confirm **No user data collected**, **No remote code**, and check all 3 certifications.
- [ ] Save draft, review preview, and submit for review.

### Firefox Add-ons (AMO) Developer Hub
- [ ] Create the built extension archive from `dist/firefox/` (so `manifest.json` is at the ZIP root):
  ```bash
  (cd dist/firefox && zip -r ../../next-js-explorer-firefox-2.1.0.zip .)
  ```
- [ ] Create a clean source code archive for AMO source verification (after committing):
  ```bash
  git archive --format=zip --output=next-js-explorer-source-2.1.0.zip HEAD
  ```
- [ ] Open the [Firefox Add-on Developer Hub](https://addons.mozilla.org/developers/) and select **Next.js Explorer - NextJS App & Pages Router**.
- [ ] **Upload New Version:**
  - [ ] Upload `next-js-explorer-firefox-2.1.0.zip` and confirm AMO validator passes with `data_collection_permissions: { required: ["none"] }`.
  - [ ] Select **Yes** for source code submission and upload `next-js-explorer-source-2.1.0.zip`.
  - [ ] Paste **v2.1.0 Release Notes** and **Notes to Reviewer** from Section 2.
- [ ] **Manage Listing:**
  - [ ] Update **Summary**, **Full Description**, and **Privacy Policy** (`PRIVACY.md`).
  - [ ] Replace screenshots with the 5 new PNGs (`1280×800`) from `store-assets/screenshots/`.
- [ ] Submit for AMO review.
