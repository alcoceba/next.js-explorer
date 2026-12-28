# Next.js Explorer

[![License: CC BY-NC 4.0](https://img.shields.io/badge/License-CC%20BY--NC%204.0-lightgrey.svg)](https://creativecommons.org/licenses/by-nc/4.0/)
[![CI](https://github.com/alcoceba/next.js-explorer/actions/workflows/ci.yml/badge.svg)](https://github.com/alcoceba/next.js-explorer/actions/workflows/ci.yml)
[![code style: prettier](https://img.shields.io/badge/code_style-prettier-ff69b4.svg?style=flat)](https://prettier.io/)
[![Coverage Status](https://img.shields.io/badge/coverage-auto-informational?style=flat)](./)

Next.js Explorer is a browser extension for Google Chrome and Firefox designed to help developers explore and visualize the structure and data of their Next.js applications.

[![Chome Web Store](public/chrome-store.png)](https://chromewebstore.google.com/detail/nextjs-explorer-nextjs-ap/iiekmbomdcmddchlplbdlkkpdgncgpdg)
[![Firefox Add-On](public/get-the-add-on.png)](https://addons.mozilla.org/en-US/firefox/addon/nextjs/)

## Features (v2.2)

- **App Router (RSC Flight) & Pages Router (`__NEXT_DATA__`):** Automatically detects Next.js apps and inspects both App Router Flight payloads (with **Raw Flight**, **Resolved**, and interactive **Chunk Map** views) and Pages Router `__NEXT_DATA__` payloads.
- **Interactive RSC Chunk Map:** Visualizes the Server Entry → Server Data → Client UI → Browser JS pipeline, highlights the heaviest Client Component boundary (`Focus path →`), and lets you click any node to inspect serialized props, callers, and loaded JS bundles.
- **Tree Inspector & Clickable Client Modules:** Proportional treemap and recursive drill-down into the heaviest RSC chunks and `__NEXT_DATA__` properties, plus 100% clickable **Client Modules** (RSC boundaries with prop weights) that jump straight to the JSON tree or Chunk Map.
- **Always-Open Resizable Sidebar (`Tree`, `Summary`, `Audit`, `Network`) & Guide:** Non-blocking, resizable, customizable side panel with **Page Info & Snapshot Diff** (`Summary`), **Build & Features**, **Server Timing**, **Payload Audit**, **Network Resource Timing Waterfall**, a slide-over **Guide** drawer, and an interactive **Onboarding Tour** (replayable anytime from the footer).
- **Local Deterministic Payload Audit:** Automatically flags oversized payloads (>128 KB / >256 KB), giant inline Base64/SVG/HTML blobs, duplicate serialized payloads across chunks, dominant hotspots, large unpaginated arrays, high client-module counts, excessive RSC chunks, and deep nesting — with one-click jump directly to the offending node and Markdown report export.
- **Snapshot Diff & Pinned Baselines:** Automatically compares your payload against the previous snapshot on **Refresh** (or a manually pinned baseline) with byte deltas, `Added / Changed / Removed` filters, and one-click jump to changed nodes.
- **Passive Network & Resource Timing Waterfall:** Inspects native `PerformanceResourceTiming` entries for `/_next/static/`, `/_next/data/`, `/_next/image`, and `fetch`/XHR calls with transfer vs decoded sizes, `CACHE / CF HIT / NET / CORS` badges, and proportional timeline bars — zero extra permissions and zero fetch monkey-patching.
- **Single-Tab Workspace (Default):** Inspect all your open Next.js tabs from a single Explorer window via the header switcher dropdown (toggleable anytime from the footer).
- **Fast Virtualized Tree with Regex Search & Match Filter:** Smoothly browse large payloads with sticky breadcrumbs, inline byte sizes, non-mutating sorting, clickable URLs, `.*` regex search, match navigation, and an optional match-only filter.
- **Opt-In Local MCP Bridge (`packages/mcp-server`):** Connect AI coding agents (Cursor, Claude Code, Antigravity, Windsurf, Codex, OpenCode) to any open Next.js tab (localhost, preview, staging, or production) over loopback `127.0.0.1` with a 1-click toggle (multi-IDE Leader/Follower) and 7 read-only MCP tools (including `get_resource_timings` and `get_snapshot_diff`).
- **Live Data Refresh:** Detects updates on the inspected page and displays a **"New data available"** indicator for one-click reload.
- **Copy & Export:** Copy formatted JSON, export payloads to file, or copy individual row values and JSONPaths.
- **7 Built-in Themes:** Choose from **System**, **Dark**, **Light**, **Midnight**, **Dracula**, **Gruvbox**, and **Warm Light**.
- **100% Private & Local:** All inspection runs locally in your browser with zero background telemetry (see [PRIVACY.md](PRIVACY.md)).

### Companion Packages

- **[packages/mcp-server](packages/mcp-server/README.md)** (`nextjs-explorer-mcp`): Standalone stdio MCP server bridging AI agents to your browser's Next.js Explorer tabs over `127.0.0.1`.
- **[packages/feedback-worker](packages/feedback-worker/README.md)**: Optional zero-dependency Cloudflare Worker for 100% anonymous 4-rating aggregate counters (`{ rating, version, browser }`).

## Getting Started

To get started with Next.js Explorer, follow the steps below.

### Prerequisites

Make sure you have the following installed:

- Node.js (v24+)
- npm or yarn
- Chrome or Firefox for testing the extension

### Installation

Clone the repository to your local machine:

```bash
git clone https://github.com/alcoceba/next.js-explorer.git
cd next.js-explorer
```

Install the necessary dependencies:

```bash
npm install
# or
yarn install
```

### Development

To bundle the project and load it as a Google Chrome extension or Firefox addon:

- **For Chrome:**

  ```bash
  npm run watch:chrome
  ```

  This command will bundle the project and watch for changes, allowing you to load it as an extension in Chrome.

- **For Firefox:**

  ```bash
  npm run watch:firefox
  ```

  This command will bundle the project and watch for changes, allowing you to load it as an addon in Firefox.

After running one of these commands, follow the steps below to load the extension/addon:

#### For Chrome:

1. Open Chrome and go to `chrome://extensions/`.
2. Enable "Developer mode" (toggle switch in the top-right corner).
3. Click on "Load unpacked" and select the `dist/chrome` directory.

#### For Firefox:

1. Open Firefox and go to `about:debugging`.
2. Click on "This Firefox" in the sidebar.
3. Click on "Load Temporary Add-on" and select the `dist/firefox/manifest.json` file.

### Code Quality

Before committing changes, ensure your code meets the project's quality standards:

#### Formatting

Prettier is configured to ensure consistent code style:

```bash
npm run format          # Format all files
npm run format:check    # Check if files are formatted (CI)
```

#### Linting

ESLint and StyleLint check code quality:

```bash
npm run lint            # Check code quality
npm run lint:fix        # Fix linting issues automatically
npm run stylelint       # Check CSS
npm run stylelint:fix   # Fix CSS issues automatically
```

#### Testing

A comprehensive test suite using Jest and React Testing Library covers all components, and an end-to-end (E2E) suite using Puppeteer tests the built extension in both Chrome and Firefox:

```bash
npm test                # Run all unit tests once
npm run test:watch      # Run unit tests in watch mode during development
npm run test:coverage   # Generate unit test coverage reports

npm run test:e2e:install # Download Puppeteer Chrome & Firefox binaries (one-time)
npm run test:e2e         # Run E2E tests on both Chrome and Firefox
npm run test:e2e:chrome  # Run E2E tests on Chrome only
npm run test:e2e:firefox # Run E2E tests on Firefox only
```

Unit tests are located alongside their corresponding components with the `.test.js` suffix, and E2E tests live in `e2e/`.

#### Component Documentation (Storybook)

Browse and develop UI components in isolation using Storybook:

```bash
npm run storybook       # Start Storybook dev server on port 6006
npm run build-storybook # Build static documentation site
```

All core components have stories located alongside them with the `.stories.js` suffix.

### Building for Production

To build the project for production:

- **For Chrome:**

  ```bash
  npm run build:chrome
  ```

  This command will create a production-ready bundle for Chrome in the `dist/chrome` directory.

- **For Firefox:**

  ```bash
  npm run build:firefox
  ```

  This command will create a production-ready bundle for Firefox in the `dist/firefox` directory.
  
## License

This project is licensed under the CC BY-NC 4.0 License - see the [LICENSE](LICENSE.md) file for details.
