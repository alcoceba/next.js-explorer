import browser from 'webextension-polyfill';

export const TOAST_HOST_ID = 'nextjs-explorer-toast-host';

export const TOAST_MESSAGES = {
  'no-next': "This page doesn't appear to be using Next.js",
};

// Must stay self-contained (no outer-scope references) because browser.scripting.executeScript
// serializes this function and runs it inside the target tab.
export function showToastInPage(message, timeout = 3000, hostId = 'nextjs-explorer-toast-host') {
  if (!message || !document.body) return;

  const existing = document.getElementById(hostId);
  if (existing) {
    if (typeof existing.__cleanupToast === 'function') {
      existing.__cleanupToast();
    } else {
      existing.remove();
    }
  }

  // Custom tag avoids host stylesheet selectors targeting generic <div> elements
  const host = document.createElement('nextjs-explorer-toast');
  host.id = hostId;
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    :host {
      all: initial !important;
      display: block !important;
    }
    .toast {
      font-family: Arial, Helvetica, sans-serif;
      display: flex;
      align-items: center;
      position: fixed;
      top: -10px;
      right: 10px;
      background: #295;
      color: #dfe;
      padding: 8px 16px;
      font-size: 12px;
      line-height: 1.2;
      border-radius: 2px;
      transition: all 0.2s ease-out;
      opacity: 0;
      z-index: 2147483647;
      box-sizing: border-box;
    }
    .show {
      animation: slide-down 0.25s ease-in-out forwards;
    }
    .exit {
      animation: slide-fade 0.25s ease-in-out forwards;
    }
    .close {
      background: none;
      border: none;
      padding: 0;
      margin-right: 14px;
      color: #fff;
      cursor: pointer;
      font-size: 14px;
      line-height: 1;
    }
    .close:hover {
      font-weight: bold;
    }
    @keyframes slide-down {
      from { top: -10px; opacity: 0; }
      to { top: 10px; opacity: 1; }
    }
    @keyframes slide-fade {
      from { top: 10px; opacity: 1; }
      to { top: 40px; opacity: 0; }
    }
  `;

  const root = document.createElement('div');
  root.className = 'toast show';
  root.setAttribute('data-testid', 'popup-root');

  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'close';
  closeButton.setAttribute('aria-label', 'Close notification');
  closeButton.textContent = '\u00d7';

  const textSpan = document.createElement('span');
  textSpan.textContent = message;

  root.appendChild(closeButton);
  root.appendChild(textSpan);
  shadow.appendChild(style);
  shadow.appendChild(root);

  let exitTimer = null;
  let removeTimer = null;

  const cleanup = () => {
    clearTimeout(exitTimer);
    clearTimeout(removeTimer);
    host.remove();
  };

  host.__cleanupToast = cleanup;
  closeButton.addEventListener('click', cleanup);

  exitTimer = setTimeout(() => {
    root.classList.add('exit');
  }, timeout);

  removeTimer = setTimeout(cleanup, timeout + 250);

  document.body.appendChild(host);
}

export async function injectToast(tabId, messageKey) {
  const message = TOAST_MESSAGES[messageKey];
  if (!tabId || !message) return;

  try {
    await browser.scripting.executeScript({
      target: { tabId },
      func: showToastInPage,
      args: [message, 3000, TOAST_HOST_ID],
    });
    // eslint-disable-next-line no-unused-vars,no-empty
  } catch (e) {}
}
