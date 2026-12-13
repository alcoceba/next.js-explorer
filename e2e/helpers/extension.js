const fs = require('fs');
const path = require('path');

let puppeteerPromise;
function getPuppeteer() {
  if (!puppeteerPromise) {
    puppeteerPromise = import('puppeteer').then((mod) => mod.default || mod);
  }
  return puppeteerPromise;
}

const ROOT_DIR = path.resolve(__dirname, '../..');

function getBrowserName() {
  const browser = (process.env.E2E_BROWSER || 'chrome').toLowerCase();
  if (browser !== 'chrome' && browser !== 'firefox') {
    throw new Error(`Unsupported E2E_BROWSER "${browser}". Use "chrome" or "firefox".`);
  }
  return browser;
}

function getExtensionPath(browserName) {
  const extPath = path.join(ROOT_DIR, 'dist', browserName);
  const manifestPath = path.join(extPath, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(
      `Extension build not found at ${extPath}. Run "npm run build:e2e:${browserName}" first.`
    );
  }
  return extPath;
}

async function launchBrowserWithExtension(browserName = getBrowserName()) {
  const puppeteer = await getPuppeteer();
  const extensionPath = getExtensionPath(browserName);
  const headless = process.env.E2E_HEADED === 'true' ? false : true;

  if (browserName === 'chrome') {
    const browser = await puppeteer.launch({
      browser: 'chrome',
      headless,
      pipe: true,
      defaultViewport: { width: 1280, height: 800 },
      enableExtensions: [extensionPath],
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1280,800'],
    });
    await browser.waitForTarget((target) => target.type() === 'service_worker', {
      timeout: 15000,
    });
    return browser;
  }

  const browser = await puppeteer.launch({
    browser: 'firefox',
    headless,
    defaultViewport: null,
    args: ['--width=1280', '--height=800'],
    env: {
      ...process.env,
      // Allows WebDriver BiDi to interact with moz-extension:// tabs opened by browser.tabs.create
      MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1',
    },
  });
  await browser.installExtension(extensionPath);
  return browser;
}

async function postBridgeRequest(page, payload, timeoutMs) {
  return page.evaluate(
    ({ msgPayload, timeout }) =>
      new Promise((resolve, reject) => {
        const id = `e2e-${Date.now()}-${Math.random()}`;
        const timer = setTimeout(
          () => reject(new Error(`Timed out waiting for E2E bridge response (${msgPayload.type})`)),
          timeout
        );

        function handleMessage(event) {
          if (event.data?.source === 'nextjs-explorer-e2e-response' && event.data.id === id) {
            clearTimeout(timer);
            window.removeEventListener('message', handleMessage);
            if (event.data.error) {
              reject(new Error(event.data.error));
            } else {
              resolve(event.data.response);
            }
          }
        }

        window.addEventListener('message', handleMessage);
        window.postMessage({ source: 'nextjs-explorer-e2e', id, payload: msgPayload }, '*');
      }),
    { msgPayload: payload, timeout: timeoutMs }
  );
}

async function waitForE2EBridge(page, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await postBridgeRequest(page, { type: 'e2e:ping' }, 250);
      if (res?.ready) return;
    } catch {
      // Bridge script may still be initializing in the tab
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Timed out waiting for E2E bridge content script');
}

async function sendE2EMessage(page, payload, timeoutMs = 8000) {
  await waitForE2EBridge(page);
  return postBridgeRequest(page, payload, timeoutMs);
}

async function triggerExtensionAction(page) {
  return sendE2EMessage(page, { type: 'e2e:trigger-action' });
}

async function getExtensionState(page) {
  return sendE2EMessage(page, { type: 'e2e:get-state' });
}

function isBidiBrowser(browser) {
  return typeof browser?.connection?.send === 'function';
}

async function getExplorerUrls(browser) {
  const urls = new Set();

  if (isBidiBrowser(browser)) {
    const tree = await browser.connection.send('browsingContext.getTree', {});
    for (const ctx of tree.result?.contexts || []) {
      if (ctx.url?.includes('index.html?id=')) {
        urls.add(ctx.url);
      }
    }
    return urls;
  }

  const pages = await browser.pages();
  for (const page of pages) {
    const url = page.url();
    if (url.includes('index.html?id=')) {
      urls.add(url);
    }
  }
  return urls;
}

async function waitForExplorerPage(browser, previousUrls = new Set(), timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;

  if (isBidiBrowser(browser)) {
    while (Date.now() < deadline) {
      const tree = await browser.connection.send('browsingContext.getTree', {});
      const extCtx = (tree.result?.contexts || []).find(
        (ctx) => ctx.url?.includes('index.html?id=') && !previousUrls.has(ctx.url)
      );

      if (extCtx) {
        const pages = await browser.pages();
        const matchingPage = pages.find((p) => p.mainFrame()?._id === extCtx.context);

        if (matchingPage) {
          await matchingPage.waitForSelector('h1', { timeout: 10000 });
          return matchingPage;
        }

        // Puppeteer BiDi can occasionally drop contextCreated on moz-extension:// process swaps.
        // Confirming extCtx in browsingContext.getTree proves the extension opened the tab;
        // attach a tracked page to that exact moz-extension:// URL and close the untracked tab.
        const trackedPage = await browser.newPage();
        await browser.connection.send('browsingContext.navigate', {
          context: trackedPage.mainFrame()._id,
          url: extCtx.url,
          wait: 'none',
        });
        await browser.connection
          .send('browsingContext.close', { context: extCtx.context })
          .catch(() => {});
        await trackedPage.waitForSelector('h1', { timeout: 10000 });
        return trackedPage;
      }

      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    throw new Error('Timed out waiting for Next.js Explorer tab to open in Firefox');
  }

  while (Date.now() < deadline) {
    const pages = await browser.pages();
    for (const page of pages) {
      const url = page.url();
      if (url.includes('index.html?id=') && !previousUrls.has(url)) {
        await page.waitForSelector('h1', { timeout: 10000 });
        return page;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  throw new Error('Timed out waiting for Next.js Explorer tab to open in Chrome');
}

async function openFixtureAndTrigger(browser, baseUrl, fixturePath) {
  const previousExplorerUrls = await getExplorerUrls(browser);
  const page = await browser.newPage();
  await page.goto(`${baseUrl}${fixturePath}`, { waitUntil: 'load' });
  await page.bringToFront();

  const actionResult = await triggerExtensionAction(page);
  return { page, actionResult, previousExplorerUrls };
}

async function reloadExplorerPage(page, timeoutMs = 10000) {
  await page.evaluate(() => {
    window.__e2eBeforeReload = true;
    setTimeout(() => window.location.reload(), 0);
  });

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const reloaded = await page.evaluate(() => !window.__e2eBeforeReload).catch(() => false);
    if (reloaded) {
      await page.waitForSelector('h1', { timeout: timeoutMs });
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  throw new Error('Timed out waiting for Explorer page reload');
}

async function waitForText(page, expectedText, timeoutMs = 5000) {
  await page.waitForFunction(
    (text) => document.body.innerText.includes(text),
    { timeout: timeoutMs },
    expectedText
  );
}

async function waitForNoText(page, unexpectedText, timeoutMs = 5000) {
  await page.waitForFunction(
    (text) => !document.body.innerText.includes(text),
    { timeout: timeoutMs },
    unexpectedText
  );
}

async function clickByAriaLabel(page, label) {
  const selector = `[aria-label="${label}"]`;
  await page.waitForSelector(selector, { timeout: 5000 });
  await page.click(selector);
}

async function clickByText(page, tagSelector, text) {
  const clicked = await page.evaluate(
    ({ selector, targetText }) => {
      const elements = Array.from(document.querySelectorAll(selector));
      const match = elements.find((el) => el.textContent.trim() === targetText);
      if (!match) return false;
      match.click();
      return true;
    },
    { selector: tagSelector, targetText: text }
  );

  if (!clicked) {
    throw new Error(`Could not find element "${tagSelector}" with text "${text}"`);
  }
}

module.exports = {
  getBrowserName,
  launchBrowserWithExtension,
  triggerExtensionAction,
  getExtensionState,
  getExplorerUrls,
  waitForExplorerPage,
  openFixtureAndTrigger,
  reloadExplorerPage,
  waitForText,
  waitForNoText,
  clickByAriaLabel,
  clickByText,
};
