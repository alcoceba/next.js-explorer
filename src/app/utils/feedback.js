import browser from 'webextension-polyfill';
import { FEEDBACK_ENDPOINT, FEEDBACK_RATINGS, STORE_REVIEW_URLS } from '../../helpers/constants';

const VALID_RATINGS = new Set(Object.values(FEEDBACK_RATINGS));
const FEEDBACK_REQUEST_TIMEOUT_MS = 4000;

export const detectBrowserTarget = () => {
  try {
    const extensionUrl = browser?.runtime?.getURL?.('');
    if (typeof extensionUrl === 'string' && extensionUrl.startsWith('moz-extension://')) {
      return 'firefox';
    }
  } catch {
    // Ignore runtime errors outside extension context
  }

  if (typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string') {
    if (navigator.userAgent.includes('Firefox')) {
      return 'firefox';
    }
  }

  return 'chrome';
};

export const getStoreReviewUrl = (browserTarget = detectBrowserTarget()) =>
  browserTarget === 'firefox' ? STORE_REVIEW_URLS.firefox : STORE_REVIEW_URLS.chrome;

export const submitAnonymousFeedback = async ({
  rating,
  version,
  browserTarget,
  endpoint = FEEDBACK_ENDPOINT,
} = {}) => {
  if (typeof rating !== 'string' || !VALID_RATINGS.has(rating)) {
    return { sent: false, skipped: true };
  }

  const trimmedEndpoint = typeof endpoint === 'string' ? endpoint.trim() : '';
  if (!trimmedEndpoint) {
    return { sent: false, skipped: true };
  }

  if (typeof fetch !== 'function') {
    return { sent: false };
  }

  const resolvedBrowser =
    browserTarget === 'firefox' || browserTarget === 'chrome'
      ? browserTarget
      : detectBrowserTarget();

  const payload = {
    rating,
    version: typeof version === 'string' ? version : '',
    browser: resolvedBrowser,
  };

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller
    ? setTimeout(() => controller.abort(), FEEDBACK_REQUEST_TIMEOUT_MS)
    : null;

  try {
    const response = await fetch(trimmedEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      credentials: 'omit',
      body: JSON.stringify(payload),
      ...(controller ? { signal: controller.signal } : {}),
    });

    return { sent: Boolean(response?.ok) };
  } catch {
    return { sent: false };
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
  }
};
