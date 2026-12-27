# Next.js Explorer - Application Architecture

This document describes the architecture, modules, and component structure of the Next.js Explorer browser extension.  
**For setup, installation, build, and workflow details, see [README.md](README.md) and [AGENTS.md](AGENTS.md).**

For practical development guidance aimed at AI coding agents, see [AGENTS.md](AGENTS.md).

## Overview

The Next.js Explorer monorepo is composed of four areas:

1. **Background Script (`src/background/`)** — Service worker (Chrome MV3) / event page (Firefox MV3) that inspects Next.js tabs, parses Flight / `__NEXT_DATA__` payloads, manages workspace tabs, injects on-demand toasts, and bridges the opt-in Local MCP Bridge.
2. **Explorer App (`src/app/`)** — Full-tab interactive React 19 explorer UI with virtualized JSON tree, RSC Boundary Map, Server Actions inspector, Tree Inspector treemap, Payload Audit, Snapshot Diff, Network Waterfall, and Guide drawer.
3. **Local MCP Server (`packages/mcp-server/`)** — Standalone CLI (`nextjs-explorer-mcp`) exposing 7 read-only MCP tools over stdio + authenticated loopback WebSocket (`127.0.0.1`).
4. **Anonymous Feedback Worker (`packages/feedback-worker/`)** — Minimal Cloudflare Worker storing strictly anonymous 4-state ratings.

---

## Background Script

**Location:** [src/background/index.js](src/background/index.js)

### Responsibilities
- **Data Extraction:** Inspects the active webpage in `MAIN` world via `browser.scripting.executeScript()` (`getRawData()`).
- **Version & Build Detection:** Identifies Next.js and React versions, environment (`development`/`production`), Build ID, bundler (`Turbopack` vs `Webpack`), PPR / Postpone markers, React Compiler signals, `next/image`, `next/font`, `next/script`, and `Server-Timing` headers.
- **Router & Flight Decoding:** Distinguishes App Router (`window.__next_f` / inline push scripts) and Pages Router (`__NEXT_DATA__`), decoding React 19 / Next.js 13–16+ Flight streams (`decode.js`, `parseFlightPushData.js`).
- **Passive & Live Server Actions / Resource Timing:** Scans DOM `<form>` `$ACTION_ID_*` / `$ACTION_REF_*` metadata and `performance.getEntriesByType('resource')`, plus runs a read-only `webRequest` observer (`liveActions.js`) scoped strictly to inspected tabs for live `Next-Action` and `RSC: 1` requests — without monkey-patching `window.fetch`.
- **Single-Tab Workspace & Stale Detection:** Coordinates shared Explorer workspace tabs, fingerprints snapshots, and notifies Explorer when a source tab updates.
- **Local MCP Bridge (`src/background/utils/mcpClient.js`, `mcp/security.js`):** Opt-in loopback WebSocket client with mutual HMAC-SHA256 authentication and URL/query secret redaction.

---

## Explorer App

**Location:** [src/app/](src/app/)

### Component Organization

Components follow atomic design principles across three layers:

**Core Atomic Components (`src/app/components/core/`):**
- Self-contained, reusable building blocks with CSS Modules, Jest tests, and Storybook stories:
  `badge`, `button`, `drawer`, `flat-tree` (virtualized JSON viewer with search, breadcrumbs, copy, value preview), `highlighted-text`, `input`, `loading`, `message`, `modal`, `popover`, `portal`, `radio-group`, `search`, `spinner`, `switch`, `tooltip`.
- SVG icons live in `src/app/icons/`.

**Composite Components (`src/app/components/`):**
- **Header** — Version/router badges, Single-Tab Workspace switcher, Local MCP Bridge popover, Refresh button, Guide toggle, Theme selector
- **WorkspaceTabStrip** — Single-Tab Mode onboarding banner
- **ControlBar** — Customizable pinnable toolbar (Refresh, Sort, Sizes, Expand/Collapse, Copy/Export JSON)
- **Viewer** — Main split workspace orchestrating `FlatTree`, customizable sidebar tabs (`Inspector`, `Tree`, `Audit`, `Diff`, `Network`), `ValuePreviewModal`, and `ShortcutsModal`
- **PageInfo** — Inspector panel: metrics, Build & Features (bundler, PPR, Server Timing), Flight Chunk Breakdown, Client Modules / RSC Boundaries with prop weights, and passive Server Actions
- **TreeInspectorPanel** — Interactive proportional treemap bar + recursive weight drill-down
- **AuditPanel** — 10-rule deterministic Payload Audit with click-to-jump and Markdown report copy/export
- **DiffPanel** — Snapshot Diff with pin baseline, session history picker, and imported JSON comparison
- **ResourcesPanel** — Passive `PerformanceResourceTiming` waterfall (`CACHE`/`NET`/`CORS`, protocol, slow highlighting)
- **GuideDrawer / FlightHelp** — Contextual reference drawer for Flight tokens, chunks, audit rules, diff, network, MCP, and shortcuts
- **McpPopover** — Local MCP Bridge connection & setup UI
- **Footer / FeedbackWidget** — Line count, Single-Tab Mode toggle, anonymous 4-state feedback popover

**Root & State (`src/app/context/`):**
- **App** — Root orchestrator managing tab contexts, snapshot history, refresh, and workspace routing
- **Theme** — 7-theme CSS variable provider (`System`, `Dark`, `Light`, `Midnight`, `Dracula`, `Gruvbox`, `Warm Light`)
- **Context / Reducer** — React Context API global state

---

## On-Demand Toast Notification

**Location:** [src/background/utils/showToast.js](src/background/utils/showToast.js)

Lightweight vanilla-DOM Shadow DOM toast injected on demand via `browser.scripting.executeScript` only when the user clicks the extension icon (or triggers `Alt+Shift+N`) on a non-Next.js page — zero passive content scripts on regular browsing.

---

## Application Communication Flow

```
┌─────────────────────────┐          ┌──────────────────────────┐
│ Background Script       │◄──WS────►│ packages/mcp-server      │
│  - Data Extraction      │ 127.0.0.1│  - 7 Read-Only MCP Tools │
│  - Flight Decoding      │ + HMAC   │  - AI Agents (stdio)     │
│  - Workspace & MCP      │          └──────────────────────────┘
└────────────┬────────────┘
             │ browser.runtime messaging + storage.session
             ▼
┌─────────────────────────┐
│ Explorer App (Full Tab) │
│  - FlatTree + Previews  │
│  - Inspector / RSC / SA │
│  - Tree / Audit / Diff  │
│  - Network / Guide      │
└─────────────────────────┘
```

---

## Configuration & Technologies

- **React 19** (`react`, `react-dom`) for UI
- **webextension-polyfill** for Chrome & Firefox MV3 compatibility
- **Webpack 5** + **Babel** + **CSS Modules** (production builds omit source maps)
- **Jest** + **Testing Library** + **Puppeteer** (cross-browser Chrome + Firefox E2E)
- **Storybook 11** for atomic component documentation

---

## License

This project is licensed under the Creative Commons Attribution-NonCommercial 4.0 International (CC BY-NC 4.0) License — see [LICENSE.md](LICENSE.md) for details.
