jest.mock('webextension-polyfill', () => ({
  runtime: {
    getURL: jest.fn(() => 'chrome-extension://abcdefghijklmnop/'),
  },
}));

import browser from 'webextension-polyfill';
import { FEEDBACK_RATINGS, STORE_REVIEW_URLS } from '../../helpers/constants';
import { detectBrowserTarget, getStoreReviewUrl, submitAnonymousFeedback } from './feedback';

describe('feedback utils', () => {
  const originalUserAgent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
  const originalFetch = globalThis.fetch;

  const setUserAgent = (ua) => {
    Object.defineProperty(window.navigator, 'userAgent', {
      value: ua,
      configurable: true,
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    browser.runtime.getURL.mockReturnValue('chrome-extension://abcdefghijklmnop/');
    setUserAgent(
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
    );
    globalThis.fetch = jest.fn();
  });

  afterEach(() => {
    jest.useRealTimers();
    if (originalUserAgent) {
      Object.defineProperty(window.navigator, 'userAgent', originalUserAgent);
    }
    globalThis.fetch = originalFetch;
  });

  describe('detectBrowserTarget', () => {
    it('returns firefox when runtime URL starts with moz-extension://', () => {
      browser.runtime.getURL.mockReturnValueOnce('moz-extension://1234-5678/');
      expect(detectBrowserTarget()).toBe('firefox');
    });

    it('returns firefox when navigator.userAgent contains Firefox', () => {
      browser.runtime.getURL.mockImplementationOnce(() => {
        throw new Error('Runtime unavailable');
      });
      setUserAgent('Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0');
      expect(detectBrowserTarget()).toBe('firefox');
    });

    it('defaults to chrome otherwise', () => {
      expect(detectBrowserTarget()).toBe('chrome');
    });
  });

  describe('getStoreReviewUrl', () => {
    it('returns Firefox AMO review URL for firefox and Chrome Web Store URL for chrome', () => {
      expect(getStoreReviewUrl('firefox')).toBe(STORE_REVIEW_URLS.firefox);
      expect(getStoreReviewUrl('chrome')).toBe(STORE_REVIEW_URLS.chrome);
      expect(getStoreReviewUrl('other')).toBe(STORE_REVIEW_URLS.chrome);
    });
  });

  describe('submitAnonymousFeedback', () => {
    it('skips cleanly without calling fetch when endpoint is empty', async () => {
      const result = await submitAnonymousFeedback({
        rating: FEEDBACK_RATINGS.GREAT,
        version: '2.0.0',
        browserTarget: 'chrome',
        endpoint: '',
      });

      expect(result).toEqual({ sent: false, skipped: true });
      expect(globalThis.fetch).not.toHaveBeenCalled();
    });

    it('skips cleanly without calling fetch when rating is invalid', async () => {
      const result = await submitAnonymousFeedback({
        rating: 'invalid',
        version: '2.0.0',
        browserTarget: 'chrome',
        endpoint: 'https://feedback.example.com/vote',
      });

      expect(result).toEqual({ sent: false, skipped: true });
      expect(globalThis.fetch).not.toHaveBeenCalled();
    });

    it('sends a single POST JSON request with exact 3-key payload and credentials omit', async () => {
      globalThis.fetch.mockResolvedValueOnce({ ok: true, status: 200 });

      const result = await submitAnonymousFeedback({
        rating: FEEDBACK_RATINGS.GREAT,
        version: '2.1.0',
        browserTarget: 'firefox',
        endpoint: 'https://feedback.example.com/vote',
      });

      expect(result).toEqual({ sent: true });
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);

      const [url, options] = globalThis.fetch.mock.calls[0];
      expect(url).toBe('https://feedback.example.com/vote');
      expect(options.method).toBe('POST');
      expect(options.headers).toEqual({ 'Content-Type': 'application/json' });
      expect(options.credentials).toBe('omit');
      expect(options.signal).toBeInstanceOf(AbortSignal);

      const parsedBody = JSON.parse(options.body);
      expect(Object.keys(parsedBody).sort()).toEqual(['browser', 'rating', 'version']);
      expect(parsedBody).toEqual({
        rating: 'great',
        version: '2.1.0',
        browser: 'firefox',
      });
    });

    it('returns { sent: false } on non-ok responses or network errors without throwing', async () => {
      globalThis.fetch.mockResolvedValueOnce({ ok: false, status: 500 });
      await expect(
        submitAnonymousFeedback({
          rating: FEEDBACK_RATINGS.GOOD,
          version: '2.1.0',
          browserTarget: 'chrome',
          endpoint: 'https://feedback.example.com/vote',
        })
      ).resolves.toEqual({ sent: false });

      globalThis.fetch.mockRejectedValueOnce(new Error('Network offline'));
      await expect(
        submitAnonymousFeedback({
          rating: FEEDBACK_RATINGS.BAD,
          version: '2.1.0',
          browserTarget: 'chrome',
          endpoint: 'https://feedback.example.com/vote',
        })
      ).resolves.toEqual({ sent: false });
    });

    it('aborts the request after 4000ms timeout and resolves silently with { sent: false }', async () => {
      jest.useFakeTimers();

      globalThis.fetch.mockImplementationOnce(
        (_url, { signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              reject(new Error('Aborted'));
            });
          })
      );

      const pending = submitAnonymousFeedback({
        rating: FEEDBACK_RATINGS.OKAY,
        version: '2.1.0',
        browserTarget: 'chrome',
        endpoint: 'https://feedback.example.com/vote',
      });

      jest.advanceTimersByTime(4000);
      await expect(pending).resolves.toEqual({ sent: false });
    });
  });
});
