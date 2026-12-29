const fs = require('fs');
const path = require('path');
const { startFixtureServer, PAGES_ROUTER_DATA } = require('./fixtures/server');
const {
  getBrowserName,
  launchBrowserWithExtension,
  triggerExtensionAction,
  getExplorerUrls,
  waitForExplorerPage,
  openFixtureAndTrigger,
  reloadExplorerPage,
  waitForText,
  waitForNoText,
  clickByAriaLabel,
  clickByText,
} = require('./helpers/extension');

const browserName = getBrowserName();
const TOAST_HOST_ID = 'nextjs-explorer-toast-host';
const TOAST_HOST_SELECTOR = `#${TOAST_HOST_ID}`;
const RESET_STORAGE_KEYS = [
  'feedbackOpenCount',
  'feedbackSubmitted',
  'feedbackDismissed',
  'feedbackRating',
  'inspectorTab',
  'sidebarTabs',
  'inspectorWidth',
  'singleTabMode',
  'singleTabBannerDismissed',
  'flightViewMode',
  'mapShowBundles',
];

describe(`Next.js Explorer E2E (${browserName})`, () => {
  let server;
  let browser;
  const openPages = [];

  const trackPage = (page) => {
    if (page) openPages.push(page);
    return page;
  };

  const scrollTreeToBottom = (explorerPage) =>
    explorerPage.evaluate(() => {
      const container = document.querySelector('[data-testid="flat-tree-container"]');
      if (container) container.scrollTop = container.scrollHeight;
    });

  const getInspectorState = (explorerPage, expectedLabel) =>
    explorerPage.evaluate((label) => {
      const aside = document.querySelector(`aside[aria-label="${label}"]`);
      const tablist = aside?.querySelector('[role="tablist"][aria-label="Inspector views"]');
      const tabs = Array.from(tablist?.querySelectorAll('[role="tab"]') || []).map((tab) => ({
        text: tab.textContent.trim(),
        selected: tab.getAttribute('aria-selected'),
      }));
      const tabpanel = aside?.querySelector('[role="tabpanel"]');
      return {
        hasDrawer: Boolean(aside),
        hasTablist: Boolean(tablist),
        tabs,
        panelLabel: tabpanel?.getAttribute('aria-label') || null,
        drawerText: aside?.innerText || '',
      };
    }, expectedLabel);

  const clickToolAction = async (explorerPage, ariaLabel) => {
    const isDirectButton = await explorerPage.evaluate(
      (label) => !!document.querySelector(`[aria-label="${label}"]`),
      ariaLabel
    );
    if (!isDirectButton) {
      await clickByAriaLabel(explorerPage, 'Tools menu');
    }
    await clickByAriaLabel(explorerPage, ariaLabel);
  };

  beforeAll(async () => {
    server = await startFixtureServer();
    browser = await launchBrowserWithExtension(browserName);

    // Mark onboarding completed before the main suite so the first-run spotlight tour
    // does not intercept clicks in unrelated E2E tests (the tour itself is tested explicitly).
    const { page, previousExplorerUrls } = await openFixtureAndTrigger(
      browser,
      server.baseUrl,
      '/pages-router'
    );
    const explorerPage = await waitForExplorerPage(browser, previousExplorerUrls);
    await explorerPage.evaluate(async () => {
      const storageApi = globalThis.browser?.storage || globalThis.chrome?.storage;
      if (storageApi?.local?.set) {
        await storageApi.local.set({ onboardingCompleted: true });
      }
    });
    await explorerPage.close().catch(() => {});
    await page.close().catch(() => {});
  });

  afterEach(async () => {
    for (const page of openPages) {
      if (page.isClosed()) continue;
      const cleared = await page
        .evaluate(async (keys) => {
          const storageApi = globalThis.browser?.storage || globalThis.chrome?.storage;
          if (!storageApi?.local?.remove) return false;
          await storageApi.local.remove(keys);
          if (storageApi.local.set) {
            await storageApi.local.set({ onboardingCompleted: true });
          }
          return true;
        }, RESET_STORAGE_KEYS)
        .catch(() => false);
      if (cleared) break;
    }

    while (openPages.length > 0) {
      const page = openPages.pop();
      try {
        if (!page.isClosed()) {
          await page.close();
        }
      } catch {
        // Ignore already-closed pages
      }
    }
  });

  afterAll(async () => {
    if (browser) {
      await browser.close();
    }
    if (server) {
      await server.close();
    }
  });

  describe('Detection & Router Modes', () => {
    it('detects Pages Router, sets ok icon, and renders full Explorer metadata & JSON', async () => {
      const { page, actionResult, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(page);

      expect(actionResult).toMatchObject({
        ok: true,
        icon: 'ok',
        hasData: true,
        router: 'pages',
      });

      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      const explorerUrl = await explorerPage.evaluate(() => window.location.href);
      expect(explorerUrl).toMatch(
        browserName === 'chrome'
          ? /^chrome-extension:\/\/.+\/index\.html\?id=\d+$/
          : /^moz-extension:\/\/.+\/index\.html\?id=\d+$/
      );

      await waitForText(explorerPage, 'Welcome to Next.js Pages');

      const headerInfo = await explorerPage.evaluate(() => ({
        title: document.querySelector('h1')?.textContent,
        bodyText: document.body.innerText,
        links: Array.from(document.querySelectorAll('a')).map((a) => ({
          text: a.textContent.trim(),
          href: a.getAttribute('href'),
        })),
      }));

      expect(headerInfo.title).toContain('Next.js Explorer');
      expect(headerInfo.bodyText).toContain('Pages Router');
      expect(headerInfo.bodyText).toContain('v15.2.0');
      expect(headerInfo.bodyText).toContain('v19.1.0');
      expect(headerInfo.bodyText).toContain('Ada Lovelace');
      expect(headerInfo.bodyText).toContain('alpha');
      expect(headerInfo.links).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            href: 'https://nextjs.org/docs/pages',
          }),
          expect.objectContaining({
            href: 'https://github.com/alcoceba/next.js-explorer',
          }),
        ])
      );
    });

    it('detects oversized Pages Router payload (>128 KB), sets ko icon, and shows red indicator in PageInfo', async () => {
      const { page, actionResult, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router-large'
      );
      trackPage(page);

      expect(actionResult).toMatchObject({
        ok: true,
        icon: 'ko',
        hasData: true,
        router: 'pages',
      });

      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'Heavy Page');
      await clickByText(explorerPage, 'button[role="tab"]', 'Summary');
      await waitForText(explorerPage, '/heavy');

      const inspector = await getInspectorState(explorerPage, 'Page Summary');
      expect(inspector.hasDrawer).toBe(true);
      expect(inspector.hasTablist).toBe(true);
      expect(inspector.tabs).toEqual([
        { text: 'Tree', selected: 'false' },
        { text: expect.stringMatching(/^Summary/), selected: 'true' },
        { text: expect.stringMatching(/^Audit/), selected: 'false' },
        { text: expect.stringMatching(/^Network/), selected: 'false' },
      ]);
      expect(inspector.panelLabel).toBe('Page Summary');
      expect(inspector.drawerText).toContain('🔴');
      expect(inspector.drawerText).toContain('{"large":"true"}');
      expect(inspector.drawerText).toContain('/heavy-assets');
    });

    it('detects App Router v15 (window.__next_f), sets ok icon, decodes flight chunks, and shows RSC details + Resolved view toggle', async () => {
      const { page, actionResult, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/app-router-v15'
      );
      trackPage(page);

      expect(actionResult).toMatchObject({
        ok: true,
        icon: 'ok',
        hasData: true,
        router: 'app',
      });

      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'App Router v15 Page');

      const state = await explorerPage.evaluate(() => ({
        bodyText: document.body.innerText,
        hasInspectorButton: !!document.querySelector('[aria-label="Toggle inspector"]'),
        hasInspectorClose: !!document.querySelector('[aria-label="Close inspector"]'),
        docsLink: document.querySelector('a[href*="nextjs.org/docs"]')?.getAttribute('href'),
      }));

      expect(state.bodyText).toContain('APP Router');
      expect(state.bodyText).toContain('v15.1.0');
      expect(state.bodyText).toContain('v19.0.0');
      expect(state.bodyText).toContain('$Sreact.fragment');
      expect(state.bodyText).toContain('./components/Header.js');
      expect(state.bodyText).toContain('first-item');
      expect(state.bodyText).toContain('Raw Flight');
      expect(state.bodyText).toContain('Resolved');
      expect(state.hasInspectorButton).toBe(false);
      expect(state.hasInspectorClose).toBe(false);
      expect(state.docsLink).toBe('https://nextjs.org/docs/app');

      await scrollTreeToBottom(explorerPage);
      await waitForText(explorerPage, 'Legacy text chunk');

      // RSC Summary drawer is always open with Tree Inspector selected by default
      await waitForText(explorerPage, 'Largest Chunks');
      const inspector = await getInspectorState(explorerPage, 'RSC Summary');
      expect(inspector.hasDrawer).toBe(true);
      expect(inspector.hasTablist).toBe(true);
      expect(inspector.tabs).toEqual([
        { text: 'Tree', selected: 'true' },
        { text: expect.stringMatching(/^Summary/), selected: 'false' },
        { text: expect.stringMatching(/^Audit/), selected: 'false' },
        { text: expect.stringMatching(/^Network/), selected: 'false' },
      ]);
      expect(inspector.panelLabel).toBe('Tree Inspector');
      expect(inspector.drawerText).toContain('Largest Chunks');

      // Client Modules sub-view inside Tree tab
      await explorerPage.click('[data-tour="tree-subtabs"] button:nth-child(2)');
      await waitForText(explorerPage, './components/Header.js');

      // Switch to Summary tab for Payload Size, Build & Features, and Chunk Breakdown
      await explorerPage.click('#inspector-tab');
      await waitForText(explorerPage, 'Payload Size');
      const inspectorDetails = await getInspectorState(explorerPage, 'RSC Summary');
      expect(inspectorDetails.panelLabel).toBe('RSC Summary');
      expect(inspectorDetails.drawerText).toMatch(/\d+(\.\d+)?\s+(bytes|Kb)/);
      expect(inspectorDetails.drawerText).toContain('Total Chunks');
      expect(inspectorDetails.drawerText).toContain('5');
      expect(inspectorDetails.drawerText).toContain('Build & Features');
      expect(inspectorDetails.drawerText).toContain('Production');
      expect(inspectorDetails.drawerText).toContain('app-e2e-build');
      expect(inspectorDetails.drawerText).toContain('Chunk Breakdown');
      expect(inspectorDetails.drawerText).toContain('Data: 1');
      expect(inspectorDetails.drawerText).toContain('Instance: 1');

      // Toggle from Raw Flight to Resolved view -> $3 and $L4 references resolve inline & are searchable
      await clickByText(explorerPage, 'label, span, button', 'Resolved');
      await waitForNoText(explorerPage, '"$3"');
      await waitForText(explorerPage, 'first-item');
      await waitForText(explorerPage, 'Legacy text chunk');

      const searchSelector = 'input[placeholder^="Search keys, values, or path"]';
      await explorerPage.type(searchSelector, 'Legacy text chunk');
      await waitForText(explorerPage, '1 / 1');
      await waitForText(explorerPage, 'Legacy text chunk');
      await clickByAriaLabel(explorerPage, 'Clear search');

      // Toggle back to Raw Flight -> raw pointer "$3" reappears
      await clickByText(explorerPage, 'label, span, button', 'Raw Flight');
      await waitForText(explorerPage, '"$3"');
    });

    it('detects App Router v16+ script tag pushes including base64 binary chunks and hex-length text', async () => {
      const { page, actionResult, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/app-router-v16'
      );
      trackPage(page);

      expect(actionResult).toMatchObject({
        ok: true,
        icon: 'ok',
        hasData: true,
        router: 'app',
      });

      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'Next.js 16 binary payload — català');

      const bodyText = await explorerPage.evaluate(() => document.body.innerText);
      expect(bodyText).toContain('APP Router');
      expect(bodyText).toContain('v16.0.0');
      expect(bodyText).toContain('v19.2.0');
      expect(bodyText).toContain('$SR19');
      expect(bodyText).toContain('https://cdn.example.com/font.woff2');
      expect(bodyText).toContain('./lazy.js');
      expect(bodyText).toContain('Hello Next16');
      expect(bodyText).toContain('Next.js 16 binary payload — català');

      const fontLink = await explorerPage.evaluate(() => {
        const anchor = document.querySelector('a[href="https://cdn.example.com/font.woff2"]');
        return anchor
          ? {
              href: anchor.getAttribute('href'),
              target: anchor.getAttribute('target'),
              rel: anchor.getAttribute('rel'),
            }
          : null;
      });
      expect(fontLink).toEqual({
        href: 'https://cdn.example.com/font.woff2',
        target: '_blank',
        rel: 'noopener noreferrer',
      });

      await clickByText(explorerPage, 'button[role="tab"]', 'Summary');
      await waitForText(explorerPage, 'Payload Size');
      const drawerText = await explorerPage.evaluate(() => document.body.innerText);
      expect(drawerText).toContain('./lazy.js');
      expect(drawerText).toContain('Module: 1');
    });

    it('shows "No data was found" when App Router has empty flight payload', async () => {
      const { page, actionResult, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/app-router-empty'
      );
      trackPage(page);

      expect(actionResult).toMatchObject({
        ok: true,
        icon: 'ok',
        hasData: true,
        router: 'app',
      });

      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'No data was found');
    });

    it('injects isolated on-demand notification toast on non-Next.js pages without passive DOM injection', async () => {
      const sourceManifestPath = path.resolve(__dirname, `../manifest.${browserName}.json`);
      const sourceManifest = JSON.parse(fs.readFileSync(sourceManifestPath, 'utf8'));
      expect(sourceManifest.content_scripts).toBeUndefined();

      const page = trackPage(await browser.newPage());
      await page.goto(`${server.baseUrl}/non-nextjs`, { waitUntil: 'load' });
      await page.bringToFront();

      const passiveState = await page.evaluate(
        (hostId) => ({
          toastHost: document.getElementById(hostId),
          bodyDivCount: document.querySelectorAll('body > div').length,
        }),
        TOAST_HOST_ID
      );
      expect(passiveState.toastHost).toBeNull();
      expect(passiveState.bodyDivCount).toBe(0);

      const actionResult = await triggerExtensionAction(page);
      expect(actionResult).toMatchObject({
        ok: true,
        icon: null,
        hasData: false,
      });

      await page.waitForSelector(TOAST_HOST_SELECTOR, { timeout: 5000 });
      const toastInfo = await page.evaluate((hostId) => {
        const host = document.getElementById(hostId);
        const root = host?.shadowRoot?.querySelector('[data-testid="popup-root"]');
        return {
          hasShadowRoot: !!host?.shadowRoot,
          text: root?.textContent || '',
        };
      }, TOAST_HOST_ID);
      expect(toastInfo.hasShadowRoot).toBe(true);
      expect(toastInfo.text).toContain("This page doesn't appear to be using Next.js");

      // Repeated clicks must replace the existing toast rather than stacking duplicates
      await triggerExtensionAction(page);
      const hostCount = await page.evaluate(
        (selector) => document.querySelectorAll(selector).length,
        TOAST_HOST_SELECTOR
      );
      expect(hostCount).toBe(1);

      await page.evaluate((hostId) => {
        const host = document.getElementById(hostId);
        const closeBtn = host?.shadowRoot?.querySelector('button[aria-label="Close notification"]');
        closeBtn?.click();
      }, TOAST_HOST_ID);

      await page.waitForFunction(
        (hostId) => !document.getElementById(hostId),
        { timeout: 5000 },
        TOAST_HOST_ID
      );

      // Re-trigger and verify auto-dismiss removes the toast cleanly (~3.25s)
      await triggerExtensionAction(page);
      await page.waitForSelector(TOAST_HOST_SELECTOR, { timeout: 5000 });
      await page.waitForFunction(
        (hostId) => !document.getElementById(hostId),
        { timeout: 6000 },
        TOAST_HOST_ID
      );
    });
  });

  describe('Explorer UI Interactions', () => {
    it('keeps Page Inspector always open with insights, supports horizontal resize and double-click reset, and persists width across reload', async () => {
      const { page, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(page);
      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'Welcome to Next.js Pages');
      await waitForText(explorerPage, 'Largest properties');

      const initialState = await explorerPage.evaluate(() => ({
        bodyText: document.body.innerText,
        hasInspectorButton: !!document.querySelector('[aria-label="Toggle inspector"]'),
        hasCloseButton: !!document.querySelector('[aria-label="Close inspector"]'),
        hasFeedbackDialog: !!document.querySelector(
          '[role="dialog"][aria-label="Anonymous feedback"]'
        ),
        handleValue: document
          .querySelector('[role="separator"][aria-label="Resize inspector panel"]')
          ?.getAttribute('aria-valuenow'),
      }));
      const inspector = await getInspectorState(explorerPage, 'Page Summary');
      expect(initialState.hasInspectorButton).toBe(false);
      expect(initialState.hasCloseButton).toBe(false);
      expect(initialState.hasFeedbackDialog).toBe(false);
      expect(initialState.handleValue).toBe('420');
      expect(inspector.hasDrawer).toBe(true);
      expect(inspector.hasTablist).toBe(true);
      expect(inspector.tabs).toEqual([
        { text: 'Tree', selected: 'true' },
        { text: expect.stringMatching(/^Summary/), selected: 'false' },
        { text: expect.stringMatching(/^Audit/), selected: 'false' },
        { text: expect.stringMatching(/^Network/), selected: 'false' },
      ]);
      expect(inspector.panelLabel).toBe('Tree Inspector');
      expect(inspector.drawerText).toContain('Largest properties');
      expect(initialState.bodyText).not.toContain('Raw Flight');
      expect(initialState.bodyText).not.toContain('Resolved');

      // Switch to Summary (Page Info + Diff), Audit, Network, and back to Summary inside the docked drawer, plus header Guide drawer
      await explorerPage.click('#inspector-tab');
      await waitForText(explorerPage, 'Build & Features');
      const infoState = await getInspectorState(explorerPage, 'Page Summary');
      expect(infoState.panelLabel).toBe('Page Summary');
      expect(infoState.drawerText).toContain('🟢');
      expect(infoState.drawerText).toContain('Build & Features');
      expect(infoState.drawerText).toContain('Production');
      expect(infoState.drawerText).toContain('SSR');
      expect(infoState.drawerText).toContain('e2e-build-123');
      expect(infoState.drawerText).toContain('next/image · 1');
      expect(infoState.drawerText).toContain('next/script · 1');
      expect(infoState.drawerText).toContain('/dashboard/[slug]');
      expect(infoState.drawerText).toContain('{"slug":"overview","tab":"metrics"}');
      expect(infoState.drawerText).toContain('https://cdn.example.com/static');

      await clickByText(explorerPage, 'button', 'Diff');
      await waitForText(explorerPage, 'Pin current as baseline');
      const diffState = await getInspectorState(explorerPage, 'Page Summary');
      expect(diffState.panelLabel).toBe('Diff');

      await clickByText(explorerPage, '[role="tab"]', 'Audit');
      await waitForText(explorerPage, 'checks passed');
      const auditState = await getInspectorState(explorerPage, 'Page Summary');
      expect(auditState.tabs).toEqual([
        { text: 'Tree', selected: 'false' },
        { text: expect.stringMatching(/^Summary/), selected: 'false' },
        { text: expect.stringMatching(/^Audit/), selected: 'true' },
        { text: expect.stringMatching(/^Network/), selected: 'false' },
      ]);
      expect(auditState.panelLabel).toBe('Audit');

      await explorerPage.click('#network-tab');
      await explorerPage.waitForSelector('[role="tabpanel"][aria-label="Network"]');
      const networkState = await getInspectorState(explorerPage, 'Page Summary');
      expect(networkState.panelLabel).toBe('Network');

      await clickByAriaLabel(explorerPage, 'Guide');
      await waitForText(explorerPage, '128 KB Threshold');
      const guideText = await explorerPage.evaluate(
        () => document.querySelector('[role="dialog"][aria-label="Guide"]')?.innerText || ''
      );
      expect(guideText).toContain('__NEXT_DATA__');
      expect(guideText).toContain('128 KB Threshold');
      await explorerPage.keyboard.press('Escape');
      await explorerPage.waitForFunction(
        () => !document.querySelector('[role="dialog"][aria-label="Guide"]'),
        { timeout: 5000 }
      );

      await clickByText(explorerPage, '[role="tab"]', 'Summary');
      await clickByText(explorerPage, 'button', 'Page Info');
      await waitForText(explorerPage, '/dashboard/[slug]');

      // Drag left edge of Inspector left by 100px -> widens from 420px to ~520px
      const handleSelector = '[role="separator"][aria-label="Resize inspector panel"]';
      const handleBox = await explorerPage.$eval(handleSelector, (el) => {
        const rect = el.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      });
      await explorerPage.mouse.move(handleBox.x, handleBox.y);
      await explorerPage.mouse.down();
      await explorerPage.mouse.move(handleBox.x - 100, handleBox.y, { steps: 5 });
      await explorerPage.mouse.up();

      await explorerPage.waitForFunction(
        (selector) => Number(document.querySelector(selector)?.getAttribute('aria-valuenow')) > 480,
        { timeout: 5000 },
        handleSelector
      );
      const resizedWidth = await explorerPage.$eval(handleSelector, (el) =>
        Number(el.getAttribute('aria-valuenow'))
      );
      expect(resizedWidth).toBeGreaterThanOrEqual(500);

      // Reload verifies resized width persists via browser.storage.local
      await reloadExplorerPage(explorerPage);
      await waitForText(explorerPage, 'Welcome to Next.js Pages');
      await explorerPage.waitForFunction(
        (selector, expected) =>
          Number(document.querySelector(selector)?.getAttribute('aria-valuenow')) === expected,
        { timeout: 5000 },
        handleSelector,
        resizedWidth
      );

      // Double-click handle resets width to 420px and persists default
      const updatedBox = await explorerPage.$eval(handleSelector, (el) => {
        const rect = el.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      });
      await explorerPage.mouse.click(updatedBox.x, updatedBox.y, { count: 2 });
      await explorerPage.waitForFunction(
        (selector) => document.querySelector(selector)?.getAttribute('aria-valuenow') === '420',
        { timeout: 5000 },
        handleSelector
      );
    });

    it('collapses all, toggles individual nodes, and expands all in the JSON tree', async () => {
      const { page, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(page);
      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'Ada Lovelace');

      await clickToolAction(explorerPage, 'Collapse all');
      await waitForNoText(explorerPage, 'Ada Lovelace');

      // Expand pageProps, then expand user individually
      await clickByText(explorerPage, 'span', 'pageProps');
      await waitForText(explorerPage, 'Welcome to Next.js Pages');
      expect(await explorerPage.evaluate(() => document.body.innerText)).not.toContain(
        'Ada Lovelace'
      );

      await clickByText(explorerPage, 'span', 'user');
      await waitForText(explorerPage, 'Ada Lovelace');

      await clickToolAction(explorerPage, 'Collapse all');
      await waitForNoText(explorerPage, 'Ada Lovelace');

      await clickToolAction(explorerPage, 'Expand all');
      await waitForText(explorerPage, 'Ada Lovelace');
    });

    it('searches non-destructively by default, switches scope via compact dropdown, and filters when funnel toggle is enabled', async () => {
      const { page, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(page);
      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'Ada Lovelace');

      const searchSelector = 'input[placeholder^="Search keys, values, or path"]';
      await explorerPage.waitForSelector(searchSelector);
      await explorerPage.type(searchSelector, 'search');

      await waitForText(explorerPage, '1 / 2');

      // Default non-destructive mode keeps unrelated sibling rows visible and highlights matches
      let bodyText = await explorerPage.evaluate(() => document.body.innerText);
      expect(bodyText).toContain('Ada Lovelace');
      const highlightCount = await explorerPage.evaluate(
        () => document.querySelectorAll('mark').length
      );
      expect(highlightCount).toBeGreaterThan(0);

      // Enable funnel filter toggle -> hides non-matching branches and disables Collapse/Expand
      await clickByAriaLabel(explorerPage, 'Filter tree to matches only');
      await waitForNoText(explorerPage, 'Ada Lovelace');

      await clickByAriaLabel(explorerPage, 'Tools menu');
      await explorerPage.waitForFunction(
        () =>
          document.querySelector('[aria-label="Collapse all"]')?.disabled === true &&
          document.querySelector('[aria-label="Expand all"]')?.disabled === true,
        { timeout: 5000 }
      );
      await explorerPage.keyboard.press('Escape');

      // Scope dropdown: Keys only -> matches searchKeyOnly
      await clickByAriaLabel(explorerPage, 'Search scope: All');
      await clickByText(explorerPage, '[role="menuitemradio"]', 'Keys');
      await waitForText(explorerPage, '1 / 1');
      bodyText = await explorerPage.evaluate(() => document.body.innerText);
      expect(bodyText).toContain('unrelatedValue');
      expect(bodyText).not.toContain('searchValueOnly');

      // Scope dropdown: Values only -> matches searchValueOnly
      await clickByAriaLabel(explorerPage, 'Search scope: Keys');
      await clickByText(explorerPage, '[role="menuitemradio"]', 'Values');
      await waitForText(explorerPage, '1 / 1');
      bodyText = await explorerPage.evaluate(() => document.body.innerText);
      expect(bodyText).toContain('unrelatedKey');
      expect(bodyText).not.toContain('unrelatedValue');

      // Searching "object" must not falsely match container objects
      await explorerPage.click(searchSelector, { count: 3 });
      await explorerPage.type(searchSelector, 'object');
      await waitForText(explorerPage, '0 / 0');
      await waitForText(explorerPage, 'No matches in current filter');

      // Turn off filter -> tree reappears immediately while search stays at 0 / 0
      await clickByAriaLabel(explorerPage, 'Filter tree to matches only');
      await waitForText(explorerPage, 'Ada Lovelace');

      // Clear search -> clears query and keeps tree controls enabled
      await clickByAriaLabel(explorerPage, 'Clear search');
      await waitForText(explorerPage, 'Ada Lovelace');
      await clickByAriaLabel(explorerPage, 'Tools menu');
      const reenabled = await explorerPage.evaluate(
        () => document.querySelector('[aria-label="Collapse all"]')?.disabled
      );
      expect(reenabled).toBe(false);
      await explorerPage.keyboard.press('Escape');
    });

    it('selects theme from popover and persists preference in browser.storage.local across tabs', async () => {
      const { page: page1, previousExplorerUrls: prev1 } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(page1);
      const explorer1 = trackPage(await waitForExplorerPage(browser, prev1));
      await waitForText(explorer1, 'Welcome to Next.js Pages');

      const initialTheme = await explorer1.evaluate(() => document.body.dataset.theme);
      expect(['dark', 'light']).toContain(initialTheme);

      await clickByAriaLabel(explorer1, 'Theme');
      await clickByText(explorer1, '[role="menuitemradio"]', 'Gruvbox');
      await explorer1.waitForFunction(() => document.body.dataset.theme === 'gruvbox', {
        timeout: 5000,
      });

      // Open a second Explorer tab and verify the theme persisted in storage
      const { page: page2, previousExplorerUrls: prev2 } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(page2);
      const explorer2 = trackPage(await waitForExplorerPage(browser, prev2));
      await waitForText(explorer2, 'Welcome to Next.js Pages');

      const persistedTheme = await explorer2.evaluate(() => document.body.dataset.theme);
      expect(persistedTheme).toBe('gruvbox');

      // Switch back to System so storage stays clean for subsequent tests
      await clickByAriaLabel(explorer2, 'Theme');
      await clickByText(explorer2, '[role="menuitemradio"]', 'System');
      await explorer2.waitForFunction(
        () => ['dark', 'light'].includes(document.body.dataset.theme),
        { timeout: 5000 }
      );
    });

    it('toggles Show/Hide sizes in tree and persists setting in browser.storage.local', async () => {
      const { page: page1, previousExplorerUrls: prev1 } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(page1);
      const explorer1 = trackPage(await waitForExplorerPage(browser, prev1));
      await waitForText(explorer1, 'Welcome to Next.js Pages');

      await clickByAriaLabel(explorer1, 'Tools menu');
      await clickByAriaLabel(explorer1, 'Show sizes');
      await explorer1.waitForSelector('[aria-label="Hide sizes"]', { timeout: 5000 });
      await explorer1.keyboard.press('Escape');
      await waitForText(explorer1, '6 keys');

      // Open a new Explorer tab and verify sizes remain enabled
      const { page: page2, previousExplorerUrls: prev2 } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(page2);
      const explorer2 = trackPage(await waitForExplorerPage(browser, prev2));
      await waitForText(explorer2, 'Welcome to Next.js Pages');
      await waitForText(explorer2, '6 keys');

      // Toggle back off so storage is clean for subsequent tests
      await clickByAriaLabel(explorer2, 'Tools menu');
      await clickByAriaLabel(explorer2, 'Hide sizes');
      await explorer2.waitForSelector('[aria-label="Show sizes"]', { timeout: 5000 });
      await explorer2.keyboard.press('Escape');
      await waitForNoText(explorer2, '6 keys');
    });

    it('shows toast messages when copying full JSON and individual string values', async () => {
      const { page, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(page);
      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'Welcome to Next.js Pages');

      await clickToolAction(explorerPage, 'Copy JSON');
      await waitForText(explorerPage, 'JSON copied to clipboard!');

      const copyValueButtons = await explorerPage.$$('[aria-label="Copy value"]');
      expect(copyValueButtons.length).toBeGreaterThan(0);
      await copyValueButtons[0].click();
      await waitForText(explorerPage, 'Value copied to clipboard!');
    });

    it('copies primitive values, nested objects without collapsing, and formatted JSONPaths', async () => {
      const { page, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(page);
      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'Ada Lovelace');

      await explorerPage.evaluate(() => {
        window.__copiedTexts = [];
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: {
            writeText: (text) => {
              window.__copiedTexts.push(text);
              return Promise.resolve();
            },
          },
        });
      });

      const clickRowAction = (rowNeedle, ariaLabel) =>
        explorerPage.evaluate(
          ({ needle, label }) => {
            const viewport = document.querySelector('[data-testid="flat-tree-viewport"]');
            const row = Array.from(viewport?.children || []).find((el) =>
              el.textContent.includes(needle)
            );
            const btn = row?.querySelector(`[aria-label="${label}"]`);
            if (!btn) throw new Error(`Button "${label}" not found on row "${needle}"`);
            btn.click();
          },
          { needle: rowNeedle, label: ariaLabel }
        );

      const actionLabels = await explorerPage.evaluate(() => {
        const viewport = document.querySelector('[data-testid="flat-tree-viewport"]');
        const rows = Array.from(viewport?.children || []);
        const userRow = rows.find((el) => el.textContent.includes('user:{'));
        const countRow = rows.find((el) => el.textContent.includes('count:42'));
        return {
          objectCopy: userRow?.querySelector('[aria-label="Copy value"]')?.textContent?.trim(),
          objectPath: userRow?.querySelector('[aria-label="Copy path"]')?.textContent?.trim(),
          primitiveCopy: countRow?.querySelector('[aria-label="Copy value"]')?.textContent?.trim(),
          primitivePath: countRow?.querySelector('[aria-label="Copy path"]')?.textContent?.trim(),
        };
      });
      expect(actionLabels).toEqual({
        objectCopy: 'copy json',
        objectPath: 'copy path',
        primitiveCopy: 'copy value',
        primitivePath: 'copy path',
      });

      // Copy string verbatim, number primitive, and nested object container without collapsing
      await clickRowAction('"Welcome to Next.js Pages"', 'Copy value');
      await waitForText(explorerPage, 'Value copied to clipboard!');

      await clickRowAction('count:42', 'Copy value');

      await clickRowAction('user:{', 'Copy value');
      await explorerPage.waitForFunction(() => window.__copiedTexts.length === 3, {
        timeout: 5000,
      });
      await waitForText(explorerPage, 'Ada Lovelace');

      // Copy nested object path & array element path
      await clickRowAction('"Ada Lovelace"', 'Copy path');
      await waitForText(explorerPage, 'Path copied to clipboard!');

      await clickRowAction('"alpha"', 'Copy path');
      await explorerPage.waitForFunction(() => window.__copiedTexts.length === 5, {
        timeout: 5000,
      });

      const copied = await explorerPage.evaluate(() => window.__copiedTexts);
      expect(copied[0]).toBe('Welcome to Next.js Pages');
      expect(copied[1]).toBe('42');
      const parsedUser = JSON.parse(copied[2]);
      expect(parsedUser).toEqual({ name: 'Ada Lovelace', role: 'admin', active: true });
      expect(copied[2]).toBe(JSON.stringify(parsedUser, null, 2));
      expect(copied[2]).toContain('\n  ');
      expect(copied[3]).toBe('pageProps.user.name');
      expect(copied[4]).toBe('pageProps.items[0]');
    });

    it('exports raw and formatted JSON blobs with valid content and cleans up temporary anchors', async () => {
      const { page, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(page);
      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'Welcome to Next.js Pages');

      // Capture clicked download anchors before exportJson removes them from the DOM
      await explorerPage.evaluate(() => {
        window.__capturedExports = [];
        HTMLAnchorElement.prototype.click = function () {
          const filename = this.getAttribute('download');
          const href = this.href;
          window.__capturedExports.push(
            fetch(href)
              .then((r) => r.text())
              .then((content) => ({ filename, content }))
          );
        };
      });

      await clickToolAction(explorerPage, 'Export raw');
      await clickToolAction(explorerPage, 'Export formatted JSON');

      const { exports, remainingAnchors } = await explorerPage.evaluate(async () => ({
        exports: await Promise.all(window.__capturedExports),
        remainingAnchors: document.querySelectorAll('a[download^="nextPageData_"]').length,
      }));

      expect(remainingAnchors).toBe(0);
      expect(exports).toHaveLength(2);
      expect(exports[0].filename).toMatch(/^nextPageData_\d+\.json$/);
      expect(exports[1].filename).toMatch(/^nextPageData_\d+\.json$/);

      const rawParsed = JSON.parse(exports[0].content);
      const formattedParsed = JSON.parse(exports[1].content);

      expect(rawParsed).toEqual(PAGES_ROUTER_DATA.props);
      expect(formattedParsed).toEqual(PAGES_ROUTER_DATA.props);
      expect(exports[0].content).toBe(JSON.stringify(rawParsed));
      expect(exports[0].content).not.toContain('\n');
      expect(exports[1].content).toBe(JSON.stringify(formattedParsed, null, 2));
      expect(exports[1].content).toContain('\n  ');
    });

    it('opens large trees fully expanded by default while keeping virtualized DOM rows bounded', async () => {
      const { page, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router-virtualized'
      );
      trackPage(page);
      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'deep-nested-leaf');

      const expandedMetrics = await explorerPage.evaluate(() => {
        const container = document.querySelector('[data-testid="flat-tree-container"]');
        const viewport = document.querySelector('[data-testid="flat-tree-viewport"]');
        return {
          mountedRows: viewport?.children.length || 0,
          scrollHeight: container?.scrollHeight || 0,
        };
      });
      expect(expandedMetrics.mountedRows).toBeGreaterThan(10);
      expect(expandedMetrics.mountedRows).toBeLessThan(100);
      expect(expandedMetrics.scrollHeight).toBeGreaterThan(50000);

      await scrollTreeToBottom(explorerPage);
      await waitForText(explorerPage, 'product_1499');

      const scrolledState = await explorerPage.evaluate(() => {
        const viewport = document.querySelector('[data-testid="flat-tree-viewport"]');
        const rows = Array.from(viewport?.children || []);
        const targetRow = rows.find((r) => r.textContent.includes('product_1499'));
        const lineNum = Number(targetRow?.querySelector('span')?.textContent);
        return {
          mountedRows: rows.length,
          lineNum,
          hasTopLeaf: document.body.innerText.includes('deep-nested-leaf'),
        };
      });
      expect(scrolledState.mountedRows).toBeLessThan(100);
      expect(scrolledState.lineNum).toBeGreaterThan(5000);
      expect(scrolledState.hasTopLeaf).toBe(false);

      const searchSelector = 'input[placeholder^="Search keys, values, or path"]';
      await explorerPage.type(searchSelector, 'deep-nested-leaf');
      await waitForText(explorerPage, '1 / 1');
      await waitForText(explorerPage, 'deep-nested-leaf');

      await clickByAriaLabel(explorerPage, 'Clear search');
      await clickByAriaLabel(explorerPage, 'Tools menu');
      await explorerPage.waitForFunction(
        () => document.querySelector('[aria-label="Collapse all"]')?.disabled === false,
        { timeout: 5000 }
      );
      await clickByAriaLabel(explorerPage, 'Collapse all');
      await waitForText(explorerPage, 'pageProps');
      await waitForNoText(explorerPage, 'deep-nested-leaf');

      await clickToolAction(explorerPage, 'Expand all');
      await waitForText(explorerPage, 'deep-nested-leaf');
    });

    it('refreshes page data in place from source tab and handles closed source tab gracefully', async () => {
      const { page, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(page);
      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'Welcome to Next.js Pages');

      // Mutate source page __NEXT_DATA__ (simulating SPA state/route change)
      await page.evaluate(() => {
        const script = document.getElementById('__NEXT_DATA__');
        const current = JSON.parse(script.textContent);
        current.props.pageProps.title = 'Live Refreshed Next.js Title';
        script.textContent = JSON.stringify(current);
      });

      await clickToolAction(explorerPage, 'Refresh page data');
      await waitForText(explorerPage, 'Live Refreshed Next.js Title');
      await waitForText(explorerPage, 'Page data refreshed!');

      await page.close();
      await clickToolAction(explorerPage, 'Refresh page data');
      await waitForText(explorerPage, 'Unable to refresh');
      await waitForText(explorerPage, 'Live Refreshed Next.js Title');
    });

    it('extracts fresh data on demand when page data mutates before clicking extension action', async () => {
      const previousExplorerUrls = await getExplorerUrls(browser);
      const page = trackPage(await browser.newPage());
      await page.goto(`${server.baseUrl}/pages-router`, { waitUntil: 'load' });
      await page.bringToFront();

      await page.evaluate(() => {
        const script = document.getElementById('__NEXT_DATA__');
        const current = JSON.parse(script.textContent);
        current.props.pageProps.title = 'Mutated Before Icon Click';
        script.textContent = JSON.stringify(current);
      });

      const triggerResult = await triggerExtensionAction(page);
      expect(triggerResult).toMatchObject({ ok: true, hasData: true, router: 'pages' });

      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'Mutated Before Icon Click');
    });

    it('auto-expands collapsed search matches, restores state on clear, and supports keyboard shortcuts', async () => {
      const { page, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(page);
      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'Ada Lovelace');

      await clickToolAction(explorerPage, 'Collapse all');
      await waitForNoText(explorerPage, 'Ada Lovelace');

      await explorerPage.keyboard.press('/');
      const focusedAfterSlash = await explorerPage.evaluate(() =>
        document.activeElement?.getAttribute('placeholder')
      );
      expect(focusedAfterSlash).toBe('Search keys, values, or path (e.g. "model price")...');

      await explorerPage.keyboard.type('Ada Lovelace');
      await waitForText(explorerPage, '1 / 1');
      await waitForText(explorerPage, 'Ada Lovelace');

      // Escape immediately clears search and restores collapsed tree while Inspector stays visible
      await waitForText(explorerPage, 'Largest properties');
      await explorerPage.keyboard.press('Escape');
      await waitForNoText(explorerPage, 'Ada Lovelace');
      await waitForText(explorerPage, 'Largest properties');

      await explorerPage.keyboard.down('Control');
      await explorerPage.keyboard.press('KeyK');
      await explorerPage.keyboard.up('Control');
      const focusedAfterCtrlK = await explorerPage.evaluate(() =>
        document.activeElement?.getAttribute('placeholder')
      );
      expect(focusedAfterCtrlK).toBe('Search keys, values, or path (e.g. "model price")...');
    });

    it('navigates multiple matches with Enter / Shift+Enter and scrolls virtualized tree to active match', async () => {
      const { page, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router-virtualized'
      );
      trackPage(page);
      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'aaaSummary');

      const searchSelector = 'input[placeholder^="Search keys, values, or path"]';
      await explorerPage.click(searchSelector);
      await explorerPage.type(searchSelector, 'product_14');
      await waitForText(explorerPage, '1 / 111');
      await waitForText(explorerPage, 'product_14');

      // Ensure Prev/Next arrows have visible contrast against the search input background without hover
      const navContrast = await explorerPage.evaluate(() => {
        const inputWrapper = document.querySelector(
          'input[placeholder^="Search keys, values, or path"]'
        )?.parentElement;
        const prevBtn = document.querySelector('[aria-label="Previous match"]');
        const nextBtn = document.querySelector('[aria-label="Next match"]');
        return {
          bg: inputWrapper ? getComputedStyle(inputWrapper).backgroundColor : null,
          prevColor: prevBtn ? getComputedStyle(prevBtn).color : null,
          nextColor: nextBtn ? getComputedStyle(nextBtn).color : null,
        };
      });
      expect(navContrast.prevColor).not.toBe(navContrast.bg);
      expect(navContrast.nextColor).not.toBe(navContrast.bg);

      await explorerPage.keyboard.press('Enter');
      await waitForText(explorerPage, '2 / 111');

      // Exercise Shift+Enter directly while the search input still has focus
      await explorerPage.keyboard.down('Shift');
      await explorerPage.keyboard.press('Enter');
      await explorerPage.keyboard.up('Shift');
      await waitForText(explorerPage, '1 / 111');

      // Wrap backwards to the last match (product_1499) at the bottom of the virtualized tree
      await explorerPage.keyboard.down('Shift');
      await explorerPage.keyboard.press('Enter');
      await explorerPage.keyboard.up('Shift');
      await waitForText(explorerPage, '111 / 111');
      await waitForText(explorerPage, 'product_1499');

      const bottomMatchState = await explorerPage.evaluate(() => {
        const activeRow = document.querySelector('[data-active-match="true"]');
        const container = document.querySelector('[data-testid="flat-tree-container"]');
        return {
          activeText: activeRow?.textContent || '',
          scrollTop: container?.scrollTop || 0,
        };
      });
      expect(bottomMatchState.activeText).toContain('product_1499');
      expect(bottomMatchState.scrollTop).toBeGreaterThan(500);

      // Exercise toolbar Previous / Next buttons including wrap forward back to first match
      await clickByAriaLabel(explorerPage, 'Previous match');
      await waitForText(explorerPage, '110 / 111');

      await clickByAriaLabel(explorerPage, 'Next match');
      await waitForText(explorerPage, '111 / 111');

      await clickByAriaLabel(explorerPage, 'Next match');
      await waitForText(explorerPage, '1 / 111');
      await waitForText(explorerPage, 'product_14');
    });

    it('isolates storage across multiple Explorer tabs and shows inspected page URL and title', async () => {
      const { page: pageA, previousExplorerUrls: prevA } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(pageA);
      const explorerA = trackPage(await waitForExplorerPage(browser, prevA));
      await waitForText(explorerA, 'Welcome to Next.js Pages');

      // Disable Single-Tab Mode (enabled by default) to test multi-tab Explorer isolation
      await clickByText(explorerA, 'button', 'Single-Tab: On');
      await waitForText(explorerA, 'Single-Tab: Off');

      const expectedUrlA = `${server.baseUrl}/pages-router`;
      await waitForText(explorerA, expectedUrlA);
      const linkAttrsA = await explorerA.evaluate((url) => {
        const link = Array.from(document.querySelectorAll('a')).find((el) => el.href === url);
        return link
          ? { href: link.href, title: link.title, target: link.target, rel: link.rel }
          : null;
      }, expectedUrlA);
      expect(linkAttrsA).toEqual({
        href: expectedUrlA,
        title: `View tab: ${expectedUrlA}`,
        target: '_blank',
        rel: 'noreferrer',
      });
      expect(await explorerA.title()).toBe('Next.js Explorer — Next.js Pages Router Fixture');

      const { page: pageB, previousExplorerUrls: prevB } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/app-router-v15'
      );
      trackPage(pageB);
      const explorerB = trackPage(await waitForExplorerPage(browser, prevB));
      await waitForText(explorerB, 'App Router v15 Page');

      const expectedUrlB = `${server.baseUrl}/app-router-v15`;
      await waitForText(explorerB, expectedUrlB);
      expect(await explorerB.title()).toBe('Next.js Explorer — App Router v15 Fixture');

      // Reload Explorer A after inspecting Tab B -> Tab A snapshot must remain intact
      await reloadExplorerPage(explorerA);
      await waitForText(explorerA, 'Welcome to Next.js Pages');
      await waitForText(explorerA, expectedUrlA);
      expect(await explorerA.title()).toBe('Next.js Explorer — Next.js Pages Router Fixture');

      // Close source Tab A while Explorer A is open -> wait for onRemoved then reload
      const tabIdA = new URL(explorerA.url()).searchParams.get('id');
      await pageA.close();
      await new Promise((resolve) => setTimeout(resolve, 250));
      await reloadExplorerPage(explorerA);
      await waitForText(explorerA, 'Welcome to Next.js Pages');

      // Close Explorer A as well -> orphaned context_<tabIdA> is pruned from storage
      await explorerA.close();
      await explorerB.waitForFunction(
        async (key) => {
          const storageApi = globalThis.browser?.storage || globalThis.chrome?.storage;
          const storedLocal = await storageApi.local.get(key);
          const storedSession = storageApi.session?.get ? await storageApi.session.get(key) : null;
          return (
            (!storedLocal || !(key in storedLocal)) && (!storedSession || !(key in storedSession))
          );
        },
        { timeout: 5000 },
        `context_${tabIdA}`
      );
    });

    it('cycles sort modes (size, alpha, original) without mutating exports and navigates PageInfo hotspots', async () => {
      const { page: page1, previousExplorerUrls: prev1 } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(page1);
      const explorer1 = trackPage(await waitForExplorerPage(browser, prev1));
      await waitForText(explorer1, 'Welcome to Next.js Pages');

      const getPagePropsChildKeys = () =>
        explorer1.evaluate(() => {
          const viewport = document.querySelector('[data-testid="flat-tree-viewport"]');
          const rows = Array.from(viewport?.children || []);
          const keys = [];
          for (const row of rows) {
            const text = row.textContent || '';
            const match = text.match(/(title|user|items|searchKeyOnly|unrelatedKey|count):/);
            if (match) keys.push(match[1]);
          }
          return keys;
        });

      const initialKeys = await getPagePropsChildKeys();

      // Cycle Original -> Size (heaviest first: user object is largest, count=42 is smallest)
      await clickByAriaLabel(explorer1, 'Tools menu');
      await clickByAriaLabel(explorer1, 'Sort: Original (click for Largest first)');
      await explorer1.waitForSelector('[aria-label="Sort: Largest first (click for A-Z)"]', {
        timeout: 5000,
      });
      await explorer1.keyboard.press('Escape');
      const sizeOrderedKeys = await getPagePropsChildKeys();
      expect(sizeOrderedKeys[0]).toBe('user');
      expect(sizeOrderedKeys[sizeOrderedKeys.length - 1]).toBe('count');

      // Verify array indices stay ordered 0, 1, 2 while sorting by size
      const arrayOrder = await explorer1.evaluate(() => {
        const text = document.body.innerText;
        return [text.indexOf('"alpha"'), text.indexOf('"beta"'), text.indexOf('"gamma"')];
      });
      expect(arrayOrder[0]).toBeLessThan(arrayOrder[1]);
      expect(arrayOrder[1]).toBeLessThan(arrayOrder[2]);

      // Verify exported JSON remains valid and unmutated while sort mode is active
      await explorer1.evaluate(() => {
        window.__sortedExport = null;
        HTMLAnchorElement.prototype.click = function () {
          window.__sortedExport = fetch(this.href).then((r) => r.text());
        };
      });
      await clickToolAction(explorer1, 'Export raw');
      const exportedJson = await explorer1.evaluate(async () =>
        JSON.parse(await window.__sortedExport)
      );
      expect(exportedJson).toEqual(PAGES_ROUTER_DATA.props);

      // Cycle Size -> A-Z -> Original
      await clickByAriaLabel(explorer1, 'Tools menu');
      await clickByAriaLabel(explorer1, 'Sort: Largest first (click for A-Z)');
      await explorer1.waitForSelector('[aria-label="Sort: A-Z (click for Original)"]', {
        timeout: 5000,
      });
      await explorer1.keyboard.press('Escape');
      const alphaKeys = await getPagePropsChildKeys();
      expect(alphaKeys).toEqual([
        'count',
        'items',
        'searchKeyOnly',
        'title',
        'unrelatedKey',
        'user',
      ]);

      await clickByAriaLabel(explorer1, 'Tools menu');
      await clickByAriaLabel(explorer1, 'Sort: A-Z (click for Original)');
      await explorer1.waitForSelector('[aria-label="Sort: Original (click for Largest first)"]', {
        timeout: 5000,
      });
      await explorer1.keyboard.press('Escape');
      expect(await getPagePropsChildKeys()).toEqual(initialKeys);

      // Open Tree tab on /pages-router-large and click Top hotspot largePayload
      const { page: pageLarge, previousExplorerUrls: prevLarge } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router-large'
      );
      trackPage(pageLarge);
      const explorerLarge = trackPage(await waitForExplorerPage(browser, prevLarge));
      await waitForText(explorerLarge, 'Heavy Page');

      await explorerLarge.click('#tree-tab');
      await waitForText(explorerLarge, 'Largest properties');
      const drawerText = await explorerLarge.evaluate(() => document.body.innerText);
      expect(drawerText).toContain('pageProps.largePayload');
      expect(drawerText).toMatch(/140\.0 Kb\s*\((9\d\.\d|100)%\)/);

      await explorerLarge.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((el) =>
          el.textContent.includes('pageProps.largePayload')
        );
        btn?.click();
      });
      await explorerLarge.waitForFunction(() => {
        const nav = document.querySelector('nav[aria-label="JSON path breadcrumb"]');
        return Boolean(nav && nav.textContent.includes('largePayload'));
      });
      // Docked drawer stays open alongside the tree without populating search
      const stillOpen = await explorerLarge.evaluate(
        () => !!document.querySelector('aside[aria-label="Page Summary"]')
      );
      expect(stillOpen).toBe(true);
    });

    it('declutters toolbar behind Tools menu and persists pinned tools across reload', async () => {
      const { page, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(page);
      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'Welcome to Next.js Pages');

      // Default toolbar shows only Refresh and Tools menu (Sort/Sizes/Copy stay inside Tools; no Inspector toggle)
      const initialToolbar = await explorerPage.evaluate(() => ({
        hasRefresh: !!document.querySelector('[aria-label="Refresh page data"]'),
        hasSort: !!document.querySelector('[aria-label^="Sort:"]'),
        hasSizes: !!document.querySelector('[aria-label="Show sizes"], [aria-label="Hide sizes"]'),
        hasTools: !!document.querySelector('[aria-label="Tools menu"]'),
        hasInspector: !!document.querySelector('[aria-label="Toggle inspector"]'),
        hasCopyDirect: !!document.querySelector('[aria-label="Copy JSON"]'),
      }));
      expect(initialToolbar).toEqual({
        hasRefresh: true,
        hasSort: false,
        hasSizes: false,
        hasTools: true,
        hasInspector: false,
        hasCopyDirect: false,
      });

      // Open Tools menu: export tools have no pin option; pin Expand all and Show byte sizes
      await clickByAriaLabel(explorerPage, 'Tools menu');
      await waitForText(explorerPage, 'Copy full JSON');
      const hasExportPin = await explorerPage.evaluate(
        () => !!document.querySelector('[aria-label="Pin Copy full JSON to toolbar"]')
      );
      expect(hasExportPin).toBe(false);
      await clickByAriaLabel(explorerPage, 'Pin Expand all to toolbar');
      await clickByAriaLabel(explorerPage, 'Pin Show byte sizes to toolbar');
      await explorerPage.keyboard.press('Escape');

      await explorerPage.waitForFunction(
        () =>
          !!document.querySelector('[aria-label="Expand all"]') &&
          !!document.querySelector('[aria-label="Show sizes"], [aria-label="Hide sizes"]'),
        { timeout: 5000 }
      );

      // Reload Explorer page -> customized pins persist via browser.storage.local
      await reloadExplorerPage(explorerPage);
      await waitForText(explorerPage, 'Welcome to Next.js Pages');
      await explorerPage.waitForFunction(
        () =>
          !!document.querySelector('[aria-label="Expand all"]') &&
          !!document.querySelector('[aria-label="Show sizes"], [aria-label="Hide sizes"]'),
        { timeout: 5000 }
      );

      // Restore defaults so subsequent tests see default pinned tools
      await clickByAriaLabel(explorerPage, 'Tools menu');
      await clickByAriaLabel(explorerPage, 'Unpin Expand all from toolbar');
      await clickByAriaLabel(explorerPage, 'Unpin Show byte sizes from toolbar');
      await explorerPage.keyboard.press('Escape');
    });

    it('updates sticky JSONPath breadcrumb and renders collapsed preview pills', async () => {
      const { page, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/pages-router'
      );
      trackPage(page);
      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'Ada Lovelace');

      // Click a nested leaf value to focus it in the sticky breadcrumb
      await clickByText(explorerPage, 'span', '"Ada Lovelace"');
      await explorerPage.waitForFunction(() => {
        const nav = document.querySelector('nav[aria-label="JSON path breadcrumb"]');
        return nav && nav.textContent.includes('pageProps') && nav.textContent.includes('name');
      });

      const breadcrumbState = await explorerPage.evaluate(() => {
        const nav = document.querySelector('nav[aria-label="JSON path breadcrumb"]');
        return {
          segments: Array.from(nav.querySelectorAll('button')).map((b) => b.textContent.trim()),
          hasCopyBtn: !!document.querySelector('button[aria-label="Copy breadcrumb path"]'),
        };
      });
      expect(breadcrumbState.segments).toEqual(['$', 'pageProps', 'user', 'name']);
      expect(breadcrumbState.hasCopyBtn).toBe(true);

      // Clicking an ancestor segment jumps the breadcrumb to that ancestor
      await explorerPage.evaluate(() => {
        const nav = document.querySelector('nav[aria-label="JSON path breadcrumb"]');
        const userBtn = Array.from(nav.querySelectorAll('button')).find(
          (b) => b.textContent.trim() === 'user'
        );
        userBtn?.click();
      });
      await explorerPage.waitForFunction(() => {
        const nav = document.querySelector('nav[aria-label="JSON path breadcrumb"]');
        return nav && nav.textContent.includes('user') && !nav.textContent.includes('name');
      });

      // Collapse all -> pageProps shows { 6 keys }; expand pageProps -> user shows { 3 keys } and items shows [ 3 items ]
      await clickToolAction(explorerPage, 'Collapse all');
      await waitForText(explorerPage, '{ 6 keys }');

      await clickByText(explorerPage, 'span', 'pageProps');
      await waitForText(explorerPage, '{ 3 keys }');
      await waitForText(explorerPage, '[ 3 items ]');
    });

    it('auto-opens the 4-step OnboardingTour on first visit, persists skip, and replays from footer', async () => {
      const { page, previousExplorerUrls } = await openFixtureAndTrigger(
        browser,
        server.baseUrl,
        '/app-router-v15'
      );
      trackPage(page);
      const explorerPage = trackPage(await waitForExplorerPage(browser, previousExplorerUrls));
      await waitForText(explorerPage, 'Interactive Chunk Map').catch(() => {});

      // Reset onboardingCompleted and reload to simulate first visit
      await explorerPage.evaluate(async () => {
        const storageApi = globalThis.browser?.storage || globalThis.chrome?.storage;
        await storageApi?.local?.set?.({ onboardingCompleted: false });
      });
      await reloadExplorerPage(explorerPage);

      await waitForText(explorerPage, 'Interactive Chunk Map');
      await waitForText(explorerPage, '1 / 4');

      await clickByText(explorerPage, 'button', 'Next');
      await waitForText(explorerPage, 'Local MCP Bridge');
      await waitForText(explorerPage, '2 / 4');

      await clickByAriaLabel(explorerPage, 'Skip feature tour');
      await waitForNoText(explorerPage, 'Local MCP Bridge');

      // Replay anytime from footer Tour button
      await clickByAriaLabel(explorerPage, 'Replay feature tour');
      await waitForText(explorerPage, 'Interactive Chunk Map');
      await clickByAriaLabel(explorerPage, 'Skip feature tour');
    });
  });
});
