import browser from 'webextension-polyfill';
import { showToastInPage, injectToast, TOAST_HOST_ID, TOAST_MESSAGES } from './showToast';

jest.mock('webextension-polyfill', () => ({
  scripting: {
    executeScript: jest.fn(),
  },
}));

describe('showToastInPage', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    jest.useRealTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('mounts an isolated Shadow DOM toast with the given message', () => {
    showToastInPage("This page doesn't appear to be using Next.js");

    const host = document.getElementById(TOAST_HOST_ID);
    expect(host).toBeInTheDocument();
    expect(host.shadowRoot).not.toBeNull();

    const root = host.shadowRoot.querySelector('[data-testid="popup-root"]');
    expect(root).not.toBeNull();
    expect(root.textContent).toContain("This page doesn't appear to be using Next.js");
    expect(host.shadowRoot.querySelector('style')).not.toBeNull();
  });

  it('removes the host completely when the close button is clicked', () => {
    jest.useFakeTimers();
    showToastInPage('Dismiss me');

    const host = document.getElementById(TOAST_HOST_ID);
    const closeBtn = host.shadowRoot.querySelector('button[aria-label="Close notification"]');
    expect(closeBtn).not.toBeNull();

    closeBtn.click();
    expect(document.getElementById(TOAST_HOST_ID)).toBeNull();

    jest.advanceTimersByTime(5000);
    expect(document.getElementById(TOAST_HOST_ID)).toBeNull();
  });

  it('adds exit class after timeout and removes host after animation delay', () => {
    jest.useFakeTimers();
    showToastInPage('Auto dismiss', 1000);

    const host = document.getElementById(TOAST_HOST_ID);
    const root = host.shadowRoot.querySelector('[data-testid="popup-root"]');

    expect(root.classList.contains('exit')).toBe(false);

    jest.advanceTimersByTime(1000);
    expect(root.classList.contains('exit')).toBe(true);
    expect(document.getElementById(TOAST_HOST_ID)).toBe(host);

    jest.advanceTimersByTime(250);
    expect(document.getElementById(TOAST_HOST_ID)).toBeNull();
  });

  it('replaces existing toast cleanly on repeated calls without duplicating hosts or leaking timers', () => {
    jest.useFakeTimers();
    showToastInPage('First toast', 1000);
    jest.advanceTimersByTime(800);

    showToastInPage('Second toast', 1000);

    const hosts = document.querySelectorAll(`#${TOAST_HOST_ID}`);
    expect(hosts).toHaveLength(1);
    expect(hosts[0].shadowRoot.textContent).toContain('Second toast');

    // Advance past when the first toast would have expired -> second toast must remain mounted
    jest.advanceTimersByTime(500);
    expect(document.getElementById(TOAST_HOST_ID)).not.toBeNull();

    // Advance past second toast's full lifetime -> removed cleanly
    jest.advanceTimersByTime(800);
    expect(document.getElementById(TOAST_HOST_ID)).toBeNull();
  });

  it('does nothing when message is empty', () => {
    showToastInPage('');
    showToastInPage(null);
    expect(document.getElementById(TOAST_HOST_ID)).toBeNull();
  });
});

describe('injectToast', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('injects showToastInPage with resolved message via browser.scripting.executeScript', async () => {
    browser.scripting.executeScript.mockResolvedValueOnce([]);
    await injectToast(42, 'no-next');

    expect(browser.scripting.executeScript).toHaveBeenCalledWith({
      target: { tabId: 42 },
      func: showToastInPage,
      args: [TOAST_MESSAGES['no-next'], 3000, TOAST_HOST_ID],
    });
  });

  it('skips injection for missing tabId or unknown message key', async () => {
    await injectToast(null, 'no-next');
    await injectToast(42, 'unknown-key');
    expect(browser.scripting.executeScript).not.toHaveBeenCalled();
  });

  it('handles restricted pages silently when executeScript rejects', async () => {
    browser.scripting.executeScript.mockRejectedValueOnce(new Error('Cannot access chrome:// URL'));
    await expect(injectToast(42, 'no-next')).resolves.toBeUndefined();
  });
});
