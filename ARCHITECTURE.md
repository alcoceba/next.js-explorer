# Next.js Explorer - Application Architecture

This document describes the architecture, modules, and component structure of the Next.js Explorer browser extension.  
**For setup, installation, build, and workflow details, see [README.md](README.md) and [AGENTS.md](AGENTS.md).**

For practical development guidance aimed at AI coding agents, see [AGENTS.md](AGENTS.md).

## Overview

The Next.js Explorer extension is composed of two main applications:

1. **Background Script** - Service worker that manages extension logic, page data inspection, and on-demand page notifications
2. **App** - Main interface for exploring Next.js data

---

## Background Script

**Location:** [src/background/index.js](src/background/index.js)

The background script is the core service worker that runs continuously and handles:

### Responsibilities
- **Data Extraction:** Inspects the current webpage to extract Next.js application data using `executeScript()`
- **Version Detection:** Identifies Next.js version and React version running on the page
- **Router Detection:** Distinguishes between App Router and Pages Router
- **Data Processing:** Decodes and parses Flight data from Next.js streaming responses
- **State Management:** Maintains badge icons indicating page analysis status
- **Message Handling:** Communicates with popup and app via message passing

### Key Functions
- `getRawData()` - Extracts raw Next.js data from the page
- `getIcon()` - Determines the extension badge icon based on router type and data size
- Context management using the helper functions

### Data Extraction Strategy
- Accesses `window.__next_f` for App Router data
- Accesses `document.getElementById("__NEXT_DATA__")` for Pages Router data
- Retrieves React version from `window.React` or React DevTools hook
- Uses web extension scripting API with `world: 'MAIN'` for main context access

---

## App

**Location:** [src/app/](src/app/)

Main interface for exploring Next.js data.

### Component Organization

Components are organized by atomic design principles with three layers:

**Core Atomic Components** (`src/app/components/core/`):
- Self-contained, reusable components with no external dependencies
- Each folder contains: component, CSS module, test, and Storybook story
- Examples: badge, button, input, loading, message, modal, portal, radio-group, switch, tooltip, flat-tree
- All components documented in Storybook (`npm run storybook`)
- Icons in `src/app/icons/` as SVG components

**Composite Components** (`src/app/components/`):
- Combine atomic components with feature-specific functionality
- Examples: Header, Footer, ControlBar, PageInfo

**Root/Layout Components**:
- App (root, manages global state)
- Theme (provides CSS theme variables)

---

## On-Demand Toast Notification

**Location:** [src/background/utils/showToast.js](src/background/utils/showToast.js)

Lightweight vanilla-DOM Shadow DOM toast injected on demand via `browser.scripting.executeScript` only when the user clicks the extension icon on a non-Next.js page (zero passive content scripts injected on regular browsing).

---

## Helper Modules

**Location:** [src/helpers/](src/helpers/)

Shared utilities for data parsing, context, tabs, object utilities, config, and more.

---

## Application Communication Flow

```
┌─────────────────────┐
│ Background Script   │  (Service Worker)
│  - Data Extraction  │
│  - Page Inspection  │
└──────────┬──────────┘
           │
           │ Message Passing
           │
    ┌──────┴──────┐
    │             │
┌───▼────────┐  ┌─▼────────────┐
│    App     │  │    Popup     │
│ (Full UI)  │  │ (Quick View) │
└────────────┘  └──────────────┘
```

---


## Configuration & Technologies

- **react** (v19+) for UI
- **react-dom** for DOM rendering
- **prop-types** for runtime type checking
- **webextension-polyfill** for browser API
- **Webpack** for bundling
- **CSS Modules** for styling
- **Storybook** for component documentation and development

---

## Component Documentation

All core atomic components are documented using Storybook. Run `npm run storybook` to start the documentation server.

Story files are co-located with components using the `.stories.js` suffix. The Storybook configuration in `.storybook/` includes:

- CSS Modules support matching the main webpack config
- Global styles from `index.css`
- Theme switching (dark/light) via decorators

---

## File Structure

See [README.md](README.md) and [AGENTS.md](AGENTS.md) for up-to-date file/folder structure and development workflow.

---

## License

This project is licensed under the BSD 3-Clause License - see the [LICENSE](LICENSE) file for details.
