# Next.js Explorer v2.0.0 — Store Listing Copy & Publishing Guide

Ready-to-paste copy, review justifications, asset references, and publishing checklists for **Chrome Web Store (CWS)** and **Firefox Add-ons (AMO)**.

---

## 1. Chrome Web Store

### Extension Name
> **Length:** 44 / 75 characters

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

### Detailed Description
> Ready to paste directly into the Chrome Web Store **Description** field.

```text
Next.js Explorer is a fast, privacy-first developer tool for inspecting Next.js applications directly in your browser. Whether you are debugging an App Router RSC Flight stream or optimizing a Pages Router __NEXT_DATA__ payload, Next.js Explorer turns raw serialized page data into a structured, searchable, size-aware workspace.

APP ROUTER (RSC FLIGHT) — RAW & RESOLVED VIEWS
• Automatically detects App Router applications (including Next.js 16+ inline Flight script tags and window.__next_f).
• Switch seamlessly between Raw Flight chunks and a Resolved view that links references, client module imports, and streamed rows into a readable hierarchy.
• Inspect referenced client modules, chunk counts, and total Flight payload size at a glance.

PAGES ROUTER (__NEXT_DATA__)
• Instant visual status icon on the toolbar showing Pages Router detection and payload size health (highlighting oversized hydration payloads above 128 KB).
• Inspect page route, query parameters, buildId, assetPrefix, locale, and full pageProps without digging through View Source.

ALWAYS-OPEN RESIZABLE INSPECTOR & BUILT-IN GUIDE
• Non-blocking, docked side Inspector panel that stays open alongside your JSON tree and resizes smoothly to fit your workflow.
• Built-in Guide tab right inside the Inspector with quick explanations of Next.js payload concepts, toolbar actions, and keyboard shortcuts.

BUILD & FEATURES + SERVER TIMING DETECTION
• Detects Next.js and React versions, router architecture, build/runtime features, and page metadata.
• Surfaces HTTP Server-Timing metrics when available so you can correlate backend rendering timings with payload weight.

LARGEST CHUNKS & PROPERTY HOTSPOTS (CLICK-TO-JUMP)
• Highlights the top largest RSC chunks (App Router) and heaviest __NEXT_DATA__ properties (Pages Router) with exact byte sizes and share of payload.
• Click any hotspot to jump straight to that node in the tree and immediately see what is inflating hydration or Flight transfer size.

FAST VIRTUALIZED TREE WITH REGEX (.*) SEARCH & MATCH FILTER
• Virtualized flat-tree rendering handles massive payloads smoothly with default full-tree expansion (protected by an automatic large-tree safeguard).
• Sticky breadcrumb path bar, inline byte sizes, collapsed object/array previews, non-mutating sorting (Original, Largest, A-Z), and clickable URLs.
• Instant search (⌘K / Ctrl+K) with non-destructive full-tree highlighting, next/previous match cycling, Regex (.*) mode, and an optional Match Filter to isolate matching branches.

LIVE "NEW DATA AVAILABLE" REFRESH INDICATOR
• Detects when the inspected Next.js tab navigates or updates its payload and shows a "New data available" refresh indicator so you can reload fresh data in one click without reopening the explorer.

COPY & EXPORT JSON
• Copy the full payload or export formatted JSON to a file from the customizable toolbar.
• One-click row actions to copy individual values, subtrees as JSON, or exact JSONPath expressions.

7 BUILT-IN THEMES
• Work comfortably in any environment with 7 curated themes: System, Dark, Light, Midnight, Dracula, Gruvbox, and Warm Light.

100% PRIVATE & LOCAL
• Runs completely locally inside your browser—zero analytics, zero telemetry, zero remote network requests.
• Safe to use on localhost, staging environments, and authenticated internal applications.
```

### What's New in v2.0.0

```text
What's New in v2.0.0:
• Redesigned full-viewport explorer UI with an always-open, resizable Inspector panel and a built-in Guide tab.
• App Router RSC Flight insights with Raw & Resolved views, client module inspection, and Largest Chunks click-to-jump hotspots.
• Pages Router Top Property Hotspots with click-to-jump navigation and non-mutating key sorting (Original, Largest, A-Z).
• Build & Features and Server Timing detection right inside the Inspector.
• Upgraded virtualized JSON tree with sticky breadcrumbs, collapsed previews, clickable URLs, and row-level Copy Value / Copy JSON / Copy Path actions.
• Compact search bar with Regex (.*) mode, prev/next match navigation, and an optional Match Filter.
• Live "New data available" refresh indicator when the inspected tab updates.
• Customizable toolbar with pinned actions and 7 themes (System, Dark, Light, Midnight, Dracula, Gruvbox, Warm Light).
```

### Single Purpose Statement
> Paste into the Chrome Web Store **Privacy → Single purpose** field.

```text
Next.js Explorer detects whether the active webpage is built with Next.js and lets developers inspect, search, analyze payload sizes, and export its client-side Next.js App Router (RSC Flight) or Pages Router (__NEXT_DATA__) data locally in a dedicated explorer tab.
```

### Permission Justifications
> Paste each justification into the corresponding permission prompt in the Chrome Web Store **Privacy** tab.

- **`activeTab`**
  ```text
  Used when the user clicks the extension toolbar icon to read the active tab's Next.js payload (__NEXT_DATA__ or RSC Flight data), URL, and title, or to display a brief on-page notification if the active page is not a Next.js application.
  ```

- **`scripting`**
  ```text
  Used via chrome.scripting.executeScript (in the page's MAIN world) to read read-only Next.js metadata already present in the page DOM and window globals (document.getElementById('__NEXT_DATA__'), window.__next_f / inline RSC script tags, window.next.version, React version, and Server-Timing entries), and to inject a lightweight isolated Shadow DOM toast notification if the user clicks the icon on a non-Next.js page. No remote scripts are ever loaded or executed.
  ```

- **`storage`**
  ```text
  Used exclusively with local extension storage to persist user UI preferences (selected theme, pinned toolbar tools, inspector layout, and display options) and to temporarily pass the inspected tab's extracted Next.js payload to the extension's explorer tab (automatically cleaned up when the explorer tab is closed).
  ```

- **`host_permissions` (`*://*/*`)**
  ```text
  Next.js websites can be hosted on any domain—including localhost development servers, preview deployments, staging URLs, and production domains. Broad HTTP/HTTPS host access is required so the background service worker can detect Next.js on tab navigation to update the toolbar badge icon automatically (indicating App Router, Pages Router, or >128 KB payload warning) and refresh inspected payload data when the user clicks Refresh. All inspection happens 100% locally and no page data is ever transmitted off the user's device.
  ```

### Privacy Practices Answers
> Use these selections in the Chrome Web Store **Privacy** tab.

| Field | Answer / Selection |
| --- | --- |
| **Do you collect or use user data?** | **No** — The extension does not collect, store remotely, transmit, or share any user data. |
| **Data Usage Disclosures** | None selected (Zero data collected). |
| **Remote Code** | **No, I am not using remote code.** All JavaScript and CSS are bundled locally inside the extension package via Webpack. |
| **Telemetry / Analytics** | None. Zero network requests are made by the extension. |
| **Certifications** | Confirm all three standard CWS certifications: (1) Do not sell/transfer data to third parties, (2) Do not use/transfer data for purposes unrelated to the single purpose, (3) Do not use/transfer data for creditworthiness or lending. |

---

## 2. Firefox Add-ons (AMO)

### Name
> **Length:** 44 / 50 characters

```text
Next.js Explorer - NextJS App & Pages Router
```

### Summary
> **Length:** 223 / 250 characters

```text
Inspect Next.js App Router (RSC Flight Raw & Resolved) and Pages Router (__NEXT_DATA__) payloads with a fast virtualized tree, regex search, payload hotspots, client modules, Server Timing, 7 themes, and 100% local privacy.
```

### Full Description
> Ready to paste into the AMO **Description** field.

```text
Next.js Explorer helps developers inspect and debug Next.js applications directly in Firefox. Automatically detect whether a site runs on the App Router or Pages Router and open a fast, searchable, size-aware explorer tab—100% locally with zero telemetry.

Key Features:

• App Router (RSC Flight) — Raw & Resolved Views: Automatically reads window.__next_f and Next.js 16+ inline Flight script tags. Toggle between Raw Flight chunks and Resolved hierarchies, inspect referenced client modules, and track total Flight transfer size.
• Pages Router (__NEXT_DATA__): Inspect page routes, query parameters, buildId, assetPrefix, and full pageProps, with toolbar icon indicators when payloads exceed the 128 KB hydration threshold.
• Always-Open Resizable Inspector & Built-in Guide: Keep a non-blocking, resizable side panel open alongside the JSON tree for instant summaries, plus a built-in Guide tab covering shortcuts and Next.js payload concepts.
• Build & Features + Server Timing Detection: Surface Next.js & React versions, build/runtime capabilities, and HTTP Server-Timing metrics in one place.
• Largest Chunks & Property Hotspots: Identify the heaviest RSC chunks and __NEXT_DATA__ properties with exact byte sizes and click-to-jump navigation directly into the tree.
• Fast Virtualized Tree with Regex (.*) Search & Match Filter: Browse large payloads effortlessly with sticky breadcrumbs, inline sizes, collapsed previews, clickable URLs, non-mutating sorting (Original, Largest, A-Z), regex search, prev/next navigation, and an optional Match Filter.
• Live "New data available" Refresh: Automatically detects when the inspected tab updates so you can reload fresh payload data in one click.
• Copy & Export JSON: Copy the entire payload, export formatted JSON to a file, or copy individual row values, subtrees, and JSONPaths.
• 7 Themes: Choose from System, Dark, Light, Midnight, Dracula, Gruvbox, and Warm Light.
• 100% Private & Local: Runs entirely on your machine with no analytics, no tracking, and no external network requests.
```

### v2.0.0 Release Notes
> Paste into the AMO **Release notes for this version** field.

```text
v2.0.0 — Major UI & Inspection Upgrade

• New full-viewport explorer layout with an always-open, resizable Inspector panel and built-in Guide tab.
• App Router RSC Flight Raw & Resolved views, client module insights, and Largest Chunks click-to-jump hotspots.
• Pages Router Top Property Hotspots with click-to-jump navigation and non-mutating sorting (Original, Largest, A-Z).
• Build & Features and HTTP Server-Timing detection inside the Inspector.
• Upgraded virtualized tree with sticky breadcrumbs, collapsed previews, clickable URLs, and row-level Copy Value / Copy JSON / Copy Path actions.
• Redesigned compact search bar supporting Regex (.*) search, prev/next cycling, and an optional Match Filter.
• Live "New data available" refresh indicator when the inspected tab changes.
• Customizable toolbar with pinned tools and 7 themes (System, Dark, Light, Midnight, Dracula, Gruvbox, Warm Light).
```

### Notes to Reviewer
> Paste into the AMO **Notes to reviewer** field when uploading the built XPI/ZIP and source code archive.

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

Build Output Notes:
- webpack.config.js compiles src/background/index.js -> dist/firefox/background.js and src/app/index.js -> dist/firefox/app.js, generates dist/firefox/index.html, copies manifest.firefox.json -> dist/firefox/manifest.json, and copies static assets into dist/firefox/public/.
- Cross-browser API compatibility is provided by webextension-polyfill.
- The extension performs all Next.js payload inspection locally using browser.scripting.executeScript in the MAIN world to read read-only DOM/window data (__NEXT_DATA__, window.__next_f, inline RSC script tags, Next.js/React versions, and Server-Timing entries).
- No remote code is fetched or executed, and zero network requests or telemetry are sent by the extension.
```

---

## 3. Screenshots & Promotional Assets Reference

Upload the following assets to the Chrome Web Store Developer Dashboard (screenshots + promo tiles) and Firefox AMO Developer Hub (screenshots):

| File Path | Dimensions | Asset Type | Suggested Caption / Alt Text |
| --- | --- | --- | --- |
| `store-assets/screenshots/01-app-router-rsc-inspector.png` | 1280×800 | Screenshot 1 (CWS + AMO) | Inspect Next.js App Router RSC Flight payloads (Raw & Resolved views) alongside the always-open resizable Inspector showing client modules, build features, and Server Timing. |
| `store-assets/screenshots/02-pages-router-hotspots.png` | 1280×800 | Screenshot 2 (CWS + AMO) | Analyze Pages Router `__NEXT_DATA__` payloads with Largest Property Hotspots, exact byte sizes, non-mutating sorting, and one-click jump directly into the tree. |
| `store-assets/screenshots/03-regex-search-and-filter.png` | 1280×800 | Screenshot 3 (CWS + AMO) | Search large Next.js payloads fast with Regex (`.*`) mode, Match Filter, sticky breadcrumbs, inline sizes, and one-click Copy Value, Copy JSON, or Copy Path actions. |
| `store-assets/screenshots/04-guide-and-themes.png` | 1280×800 | Screenshot 4 (CWS + AMO) | Built-in Inspector Guide tab and 7 curated themes (System, Dark, Light, Midnight, Dracula, Gruvbox, and Warm Light). |
| `store-assets/screenshots/05-instant-detection-and-privacy.png` | 1280×800 | Screenshot 5 (CWS + AMO) | Instant toolbar payload status (green ≤ 128 KB, red > 128 KB), live "New data available" refresh indicator, and 100% local privacy with zero telemetry. |
| `store-assets/promo/small-promo-440x280.png` | 440×280 | Small Promo Tile (CWS) | Next.js Explorer v2.0 — App Router RSC Flight & Pages Router `__NEXT_DATA__` Inspector. |
| `store-assets/promo/marquee-1400x560.png` | 1400×560 | Marquee Promo Tile (CWS) | Next.js Explorer v2.0 — Inspect Next.js App Router & Pages Router payloads, sizes, client modules, hotspots, and runtime insights locally in your browser. |

---

## 4. Manual Publishing Checklist

### Pre-Release Build & Verification
- [ ] Confirm `version` is `2.0.0` in `manifest.chrome.json`, `manifest.firefox.json`, `package.json`, and `package-lock.json`.
- [ ] Confirm `npm run lint`, `npm run format:check`, `npm test`, and `npm run build` all pass cleanly on Node.js 24+.
- [ ] Verify `dist/chrome/manifest.json` and `dist/firefox/manifest.json` both report `"version": "2.0.0"` and the updated 125-char `"description"`.
- [ ] Smoke-test both unpacked bundles manually in Chrome (`dist/chrome/`) and Firefox (`dist/firefox/manifest.json`) on at least one App Router page, one Pages Router page, and one non-Next.js page.

### Chrome Web Store Developer Dashboard
- [ ] Create the upload archive from the contents of `dist/chrome/` (so `manifest.json` is at the ZIP root):
  ```bash
  (cd dist/chrome && zip -r ../../next-js-explorer-chrome-2.0.0.zip .)
  ```
- [ ] Open the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) and select **Next.js Explorer - NextJS App & Pages Router**.
- [ ] **Package tab:** Upload `next-js-explorer-chrome-2.0.0.zip` and verify version `2.0.0` is detected.
- [ ] **Store Listing tab:**
  - [ ] Confirm Extension Name (`Next.js Explorer - NextJS App & Pages Router`) and Short Description (125 chars, auto-populated from manifest).
  - [ ] Paste the **Detailed Description** and **What's New in v2.0.0** copy from Section 1.
  - [ ] Confirm Category is **Developer Tools** and Language is **English**.
  - [ ] Upload all 5 screenshots (`1280×800`) from `store-assets/screenshots/`.
  - [ ] Upload Small Promo Tile (`440×280`) and Marquee Promo Tile (`1400×560`) from `store-assets/promo/`.
- [ ] **Privacy Practices tab:**
  - [ ] Paste the **Single Purpose Statement**.
  - [ ] Paste the justifications for `activeTab`, `scripting`, `storage`, and `host_permissions` (`*://*/*`).
  - [ ] Confirm **No user data collected**, **No remote code**, and check all three data usage certifications.
- [ ] Click **Save draft**, double-check the preview, and click **Submit for review**.

### Firefox Add-ons (AMO) Developer Hub
- [ ] Create the built extension archive from `dist/firefox/` (so `manifest.json` is at the ZIP root):
  ```bash
  (cd dist/firefox && zip -r ../../next-js-explorer-firefox-2.0.0.zip .)
  ```
- [ ] Create a clean source code archive (excluding `node_modules/`, `dist/`, `.git/`, and any `.zip` files) for AMO source verification:
  ```bash
  git archive --format=zip --output=next-js-explorer-source-2.0.0.zip HEAD
  ```
- [ ] Open the [Firefox Add-on Developer Hub](https://addons.mozilla.org/developers/) and select **Next.js Explorer - NextJS App & Pages Router**.
- [ ] **Upload New Version:**
  - [ ] Upload `next-js-explorer-firefox-2.0.0.zip` and confirm automated validation passes with version `2.0.0`.
  - [ ] Select **Yes** when asked if the build requires source code submission, and upload `next-js-explorer-source-2.0.0.zip`.
  - [ ] Paste **v2.0.0 Release Notes** and **Notes to Reviewer** from Section 2.
- [ ] **Manage Listing:**
  - [ ] Update **Summary** (223 / 250 chars) and **Full Description** from Section 2.
  - [ ] Upload all 4 screenshots (`1280×800`) from `store-assets/screenshots/` with the suggested captions from Section 3.
- [ ] Submit the new version for AMO review and monitor reviewer messages until approved.
