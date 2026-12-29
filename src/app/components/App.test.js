jest.mock('webextension-polyfill', () => ({
  runtime: {
    getManifest: jest.fn(() => ({ version: '1.10.1' })),
    onMessage: {
      addListener: jest.fn(),
      removeListener: jest.fn(),
    },
  },
}));

import { render, screen, waitFor, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import browser from 'webextension-polyfill';
import App from './App';
import * as helpers from '../utils/context';
import * as objectHelpers from '../utils/object';
import * as copyHelper from '../utils/copy';
import * as config from '../utils/config';
import { MESSAGE_TYPE, ROUTER } from '../../helpers/constants';
import { computeDataFingerprint } from '../../helpers/fingerprint';

jest.mock('../utils/context');
jest.mock('../utils/object', () => ({
  ...jest.requireActual('../utils/object'),
  getObjKeysCount: jest.fn(),
  getObjSize: jest.fn(),
  exportJson: jest.fn(),
}));
jest.mock('../utils/copy', () => ({
  ...jest.requireActual('../utils/copy'),
  copyToClipboard: jest.fn().mockResolvedValue(true),
}));
jest.mock('../utils/config', () => {
  const actual = jest.requireActual('../utils/config');
  return {
    ...actual,
    getShowSizes: jest.fn().mockResolvedValue({ sizes: false }),
    setShowSizes: jest.fn(),
    getInspectorWidth: jest.fn().mockResolvedValue({}),
    setInspectorWidth: jest.fn(),
    getTheme: jest.fn().mockResolvedValue({ theme: 'dark' }),
    setTheme: jest.fn(),
    getPinnedTools: jest.fn().mockResolvedValue(['refresh']),
    setPinnedTools: jest.fn(),
    getSearchRegex: jest.fn().mockResolvedValue({ searchRegex: false }),
    setSearchRegex: jest.fn().mockResolvedValue(),
    getAiCopyBudget: jest.fn().mockResolvedValue('balanced'),
    setAiCopyBudget: jest.fn().mockResolvedValue(),
    getFeedbackState: jest.fn().mockResolvedValue({
      openCount: 1,
      submitted: false,
      dismissed: false,
      rating: null,
    }),
    incrementOpenCount: jest.fn().mockResolvedValue({
      openCount: 1,
      submitted: false,
      dismissed: false,
      rating: null,
    }),
    saveFeedbackVote: jest.fn().mockResolvedValue(),
    dismissFeedbackPrompt: jest.fn().mockResolvedValue(),
    getFlightViewMode: jest.fn().mockResolvedValue('raw'),
    setFlightViewMode: jest.fn().mockResolvedValue('raw'),
    getSingleTabMode: jest.fn().mockResolvedValue(true),
    setSingleTabMode: jest.fn().mockResolvedValue(true),
    getOnboardingCompleted: jest.fn().mockResolvedValue(true),
    setOnboardingCompleted: jest.fn().mockResolvedValue(true),
  };
});

const mockContextData = {
  next: {
    v: '14.0.0',
    router: ROUTER.Pages,
    data: {
      page: '/dashboard',
      query: { tab: 'overview' },
      assetPrefix: '/cdn',
      props: {
        pageProps: {
          title: 'Test Page',
          content: 'Test content',
        },
      },
    },
  },
  react: {
    v: '19.0.0',
  },
};

describe('App Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    helpers.getContext.mockResolvedValue(mockContextData);
    helpers.checkTabContextUpdates.mockResolvedValue({ ok: true, hasChanges: false });
    config.incrementOpenCount.mockResolvedValue({
      openCount: 1,
      submitted: false,
      dismissed: false,
      rating: null,
    });
    objectHelpers.getObjKeysCount.mockReturnValue(3);
    objectHelpers.getObjSize.mockReturnValue(1000);
    objectHelpers.exportJson.mockImplementation(() => JSON.stringify(mockContextData.next));

    window.history.replaceState({}, '', '/?id=123');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should render loading state initially and load context by tab id', async () => {
    render(<App />);
    expect(screen.getByText(/loading/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
    });

    expect(helpers.getContext).toHaveBeenCalledWith('123');
    expect(objectHelpers.getObjKeysCount).toHaveBeenCalledWith(mockContextData.next.data.props);
    expect(objectHelpers.getObjSize).toHaveBeenCalledWith(mockContextData.next.data.props);
  });

  it('should render Header, ControlBar, Viewer, and Footer after loading', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Next.js Explorer/i)).toBeInTheDocument();
    });

    expect(screen.getByText('Pages Router')).toBeInTheDocument();
    expect(screen.getByText('v14.0.0')).toBeInTheDocument();
    expect(screen.getByText('v19.0.0')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /refresh page data/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /tools menu/i })).toBeInTheDocument();
    expect(screen.getByText('pageProps')).toBeInTheDocument();
    expect(screen.getByText('"Test Page"')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(/\d+ lines/i)).toBeInTheDocument();
    });
  });

  it('should copy full JSON and clear notification message after timeout', async () => {
    jest.useFakeTimers();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /tools menu/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /copy JSON/i }));

    await waitFor(() => {
      expect(copyHelper.copyToClipboard).toHaveBeenCalledWith(
        JSON.stringify(mockContextData.next.data.props)
      );
      expect(screen.getByText('JSON copied to clipboard!')).toBeInTheDocument();
    });

    act(() => {
      jest.advanceTimersByTime(2100);
    });

    expect(screen.queryByText('JSON copied to clipboard!')).not.toBeInTheDocument();
  });

  it('should copy single string value and show value copied notification', async () => {
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('"Test Page"')).toBeInTheDocument();
    });

    const titleRow = screen.getByText('"Test Page"').closest('div');
    await user.click(titleRow.querySelector('[aria-label="Copy value"]'));

    await waitFor(() => {
      expect(copyHelper.copyToClipboard).toHaveBeenCalledWith('Test Page');
      expect(screen.getByText('Value copied to clipboard!')).toBeInTheDocument();
    });
  });

  it('should collapse all, expand all, and toggle individual tree paths', async () => {
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('"Test Page"')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /collapse all/i }));
    expect(screen.queryByText('"Test Page"')).not.toBeInTheDocument();

    await user.click(screen.getByText('pageProps'));
    expect(screen.getByText('"Test Page"')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /collapse all/i }));
    expect(screen.queryByText('"Test Page"')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /expand all/i }));
    expect(screen.getByText('"Test Page"')).toBeInTheDocument();
  });

  it('should handle raw and formatted JSON export actions', async () => {
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /tools menu/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /export raw/i }));
    expect(objectHelpers.exportJson).toHaveBeenCalledWith(mockContextData.next.data.props, 0);

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /export formatted JSON/i }));
    expect(objectHelpers.exportJson).toHaveBeenCalledWith(mockContextData.next.data.props, 2);
  });

  it('should render unpack error notice for App Router when json data is missing', async () => {
    helpers.getContext.mockResolvedValueOnce({
      next: {
        v: '15.0.0',
        router: ROUTER.App,
        data: null,
      },
      react: {
        v: '19.0.0',
      },
    });

    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByText(/Sorry, but we have not been able to unpack the bundles/i)
      ).toBeInTheDocument();
    });
    expect(screen.queryByPlaceholderText('Search keys and values...')).not.toBeInTheDocument();
  });

  it('should expand all nested paths initially for small payloads', async () => {
    helpers.getContext.mockResolvedValueOnce({
      next: {
        v: '15.0.0',
        router: ROUTER.Pages,
        data: {
          page: '/profile',
          query: {},
          assetPrefix: '',
          props: {
            pageProps: {
              profile: {
                details: {
                  deepLeaf: 'expanded-by-default',
                },
              },
            },
          },
        },
      },
      react: { v: '19.0.0' },
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('"expanded-by-default"')).toBeInTheDocument();
    });
  });

  it('should initially expand large realistic payloads fully by default and support Collapse/Expand All', async () => {
    const user = userEvent.setup();
    helpers.getContext.mockResolvedValueOnce({
      next: {
        v: '15.0.0',
        router: ROUTER.Pages,
        data: {
          page: '/catalog',
          query: {},
          assetPrefix: '',
          props: {
            pageProps: {
              summary: { deepMarker: 'visible-on-load' },
              catalog: Array.from({ length: 600 }, (_, i) => ({ id: i })),
            },
          },
        },
      },
      react: { v: '19.0.0' },
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('"visible-on-load"')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /collapse all/i }));
    expect(screen.queryByText('"visible-on-load"')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /expand all/i }));
    expect(screen.getByText('"visible-on-load"')).toBeInTheDocument();
  });

  it('should refresh page data in place and show confirmation toast on success', async () => {
    const user = userEvent.setup();
    helpers.refreshTabContext.mockResolvedValueOnce({
      ok: true,
      data: {
        next: {
          v: '15.5.0',
          router: ROUTER.Pages,
          data: {
            page: '/updated',
            query: {},
            assetPrefix: '',
            props: {
              pageProps: {
                title: 'Refreshed Title',
              },
            },
          },
        },
        react: { v: '19.1.0' },
      },
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('"Test Page"')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /refresh page data/i }));

    await waitFor(() => {
      expect(helpers.refreshTabContext).toHaveBeenCalledWith('123');
      expect(screen.getByText('"Refreshed Title"')).toBeInTheDocument();
      expect(screen.getByText('v15.5.0')).toBeInTheDocument();
      expect(screen.getByText('Page data refreshed!')).toBeInTheDocument();
    });

    // Switch to Summary tab to verify refreshed page metadata
    await user.click(screen.getByRole('tab', { name: /^Summary/i }));
    expect(screen.getByText('/updated')).toBeInTheDocument();
  });

  it('should prevent duplicate concurrent refreshes while a refresh is in progress', async () => {
    const user = userEvent.setup();
    let resolveRefresh;
    helpers.refreshTabContext.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRefresh = resolve;
      })
    );

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('"Test Page"')).toBeInTheDocument();
    });

    const refreshButton = screen.getByRole('button', { name: /refresh page data/i });
    await user.click(refreshButton);
    expect(refreshButton).toBeDisabled();
    await user.click(refreshButton);
    expect(helpers.refreshTabContext).toHaveBeenCalledTimes(1);

    resolveRefresh({
      ok: true,
      data: {
        next: {
          v: '15.6.0',
          router: ROUTER.Pages,
          data: {
            page: '/concurrent',
            query: {},
            assetPrefix: '',
            props: { pageProps: { title: 'After Concurrent Guard' } },
          },
        },
        react: { v: '19.1.0' },
      },
    });

    await waitFor(() => {
      expect(screen.getByText('"After Concurrent Guard"')).toBeInTheDocument();
      expect(refreshButton).toBeEnabled();
    });
  });

  it('should preserve existing data and show failure toast when refresh fails', async () => {
    const user = userEvent.setup();
    helpers.refreshTabContext.mockResolvedValueOnce({ ok: false, reason: 'tab-closed' });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('"Test Page"')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /refresh page data/i }));

    await waitFor(() => {
      expect(screen.getByText(/unable to refresh/i)).toBeInTheDocument();
    });
    expect(screen.getByText('"Test Page"')).toBeInTheDocument();
  });

  it('should display source page URL in Header and update document.title with page metadata', async () => {
    helpers.getContext.mockResolvedValueOnce({
      next: {
        v: '15.2.0',
        router: ROUTER.Pages,
        data: {
          page: '/dashboard',
          query: {},
          assetPrefix: '',
          props: { pageProps: { title: 'Dashboard Props' } },
        },
      },
      react: { v: '19.0.0' },
      page: {
        url: 'https://app.example.com/dashboard',
        title: 'Acme Dashboard',
      },
    });

    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByRole('link', { name: 'View tab: https://app.example.com/dashboard' })
      ).toBeInTheDocument();
    });
    expect(document.title).toBe('Next.js Explorer — Acme Dashboard');
  });

  it('should fall back to URL pathname or default title when pageTitle is absent', async () => {
    helpers.getContext.mockResolvedValueOnce({
      next: {
        v: '15.2.0',
        router: ROUTER.Pages,
        data: {
          page: '/settings',
          query: {},
          assetPrefix: '',
          props: { pageProps: { ok: true } },
        },
      },
      react: { v: '19.0.0' },
      page: {
        url: 'https://app.example.com/settings/profile',
        title: '',
      },
    });

    const { unmount } = render(<App />);
    await waitFor(() => {
      expect(document.title).toBe('Next.js Explorer — /settings/profile');
    });
    unmount();

    helpers.getContext.mockResolvedValueOnce({
      next: {
        v: '15.2.0',
        router: ROUTER.Pages,
        data: {
          page: '/',
          query: {},
          assetPrefix: '',
          props: { pageProps: { ok: true } },
        },
      },
      react: { v: '19.0.0' },
      page: {
        url: 'https://app.example.com/',
        title: '',
      },
    });

    const { unmount: unmountHost } = render(<App />);
    await waitFor(() => {
      expect(document.title).toBe('Next.js Explorer — app.example.com');
    });
    unmountHost();

    helpers.getContext.mockResolvedValueOnce({
      next: {
        v: '15.2.0',
        router: ROUTER.Pages,
        data: {
          page: '/',
          query: {},
          assetPrefix: '',
          props: { pageProps: { ok: true } },
        },
      },
      react: { v: '19.0.0' },
      page: {
        url: 'javascript:alert(1)',
        title: '',
      },
    });

    render(<App />);
    await waitFor(() => {
      expect(document.title).toBe('Next.js Explorer');
    });
  });

  it('should copy numbers, booleans, null, sub-objects, and JSONPath with distinct toasts', async () => {
    const user = userEvent.setup();
    helpers.getContext.mockResolvedValueOnce({
      next: {
        v: '15.2.0',
        router: ROUTER.Pages,
        data: {
          page: '/copy',
          query: {},
          assetPrefix: '',
          props: {
            pageProps: {
              count: 42,
              active: true,
              empty: null,
              nested: { label: 'hello' },
            },
          },
        },
      },
      react: { v: '19.0.0' },
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('42')).toBeInTheDocument();
    });

    const getRowButton = (text, label) => {
      const el = screen.getByText(text);
      const row = el.closest('div');
      return row.querySelector(`[aria-label="${label}"]`);
    };

    await user.click(getRowButton('42', 'Copy value'));
    expect(copyHelper.copyToClipboard).toHaveBeenCalledWith('42');
    expect(screen.getByText('Value copied to clipboard!')).toBeInTheDocument();

    await user.click(getRowButton('true', 'Copy value'));
    expect(copyHelper.copyToClipboard).toHaveBeenCalledWith('true');

    await user.click(getRowButton('null', 'Copy value'));
    expect(copyHelper.copyToClipboard).toHaveBeenCalledWith('null');

    await user.click(getRowButton('nested', 'Copy value'));
    expect(copyHelper.copyToClipboard).toHaveBeenCalledWith(
      JSON.stringify({ label: 'hello' }, null, 2)
    );

    await user.click(getRowButton('42', 'Copy path'));
    expect(copyHelper.copyToClipboard).toHaveBeenCalledWith('pageProps.count');
    expect(screen.getByText('Path copied to clipboard!')).toBeInTheDocument();
  });

  it('should toggle App Router between Raw Flight and Resolved views and copy/export active view', async () => {
    const user = userEvent.setup();
    helpers.getContext.mockResolvedValueOnce({
      next: {
        v: '15.2.0',
        router: ROUTER.App,
        data: [
          { type: 'Data', key: '1', content: { title: 'RSC Title', items: '$2' } },
          { type: 'List', key: '2', content: ['resolved-item'] },
        ],
      },
      react: { v: '19.0.0' },
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('"RSC Title"')).toBeInTheDocument();
    });

    // Default Raw Flight view displays raw pointer "$2"
    expect(screen.getByText('"$2"')).toBeInTheDocument();

    const flightToggle = screen.getByRole('radiogroup', { name: /flight view mode/i });
    await user.click(within(flightToggle).getByText('Resolved'));
    await waitFor(() => {
      expect(screen.queryByText('"$2"')).not.toBeInTheDocument();
      expect(screen.getByText('"resolved-item"')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /copy json/i }));
    expect(copyHelper.copyToClipboard).toHaveBeenCalledWith(
      JSON.stringify({ 1: { title: 'RSC Title', items: ['resolved-item'] } })
    );

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /export raw/i }));
    expect(objectHelpers.exportJson).toHaveBeenCalledWith(
      { 1: { title: 'RSC Title', items: ['resolved-item'] } },
      0
    );

    await user.click(within(flightToggle).getByText('Raw Flight'));
    await waitFor(() => {
      expect(screen.getByText('"$2"')).toBeInTheDocument();
    });
  });

  it('should open Inspector Drawer by default and preserve Pages Router metadata and insights in appData', async () => {
    const user = userEvent.setup();
    helpers.getContext.mockResolvedValueOnce({
      next: {
        v: '15.2.0',
        router: ROUTER.Pages,
        data: {
          page: '/insights',
          query: {},
          assetPrefix: '',
          buildId: 'build-xyz',
          gssp: true,
          locale: 'es',
          defaultLocale: 'en',
          locales: ['en', 'es'],
          customServer: true,
          props: {
            pageProps: {
              heading: 'Insights Ready',
            },
          },
        },
        insights: {
          env: 'production',
          buildId: 'build-xyz',
          features: { images: 2, fonts: 1, scripts: 0 },
          serverTiming: [{ name: 'ssr', duration: 25, description: 'SSR Render' }],
        },
      },
      react: { v: '19.0.0' },
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('"Insights Ready"')).toBeInTheDocument();
    });

    expect(screen.getByRole('complementary', { name: 'Page Summary' })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Summary' }));
    expect(screen.getByText('Build & Features')).toBeInTheDocument();
    expect(screen.getByText('Production')).toBeInTheDocument();
    expect(screen.getByText('SSR')).toBeInTheDocument();
    expect(screen.getByText('build-xyz')).toBeInTheDocument();
    expect(screen.getByText('es')).toBeInTheDocument();
    expect(screen.getByText('en')).toBeInTheDocument();
    expect(screen.getByText('next/image · 2')).toBeInTheDocument();
    expect(screen.getByText('next/font · 1')).toBeInTheDocument();
    expect(screen.getByText('25 ms')).toBeInTheDocument();
  });

  it('shows stale indicator on SOURCE_TAB_UPDATED with changed fingerprint, ignores same/other-tab updates, and clears on refresh', async () => {
    const user = userEvent.setup();
    const initialFingerprint = computeDataFingerprint(mockContextData);
    const updatedRawData = {
      next: {
        v: '15.0.0',
        router: ROUTER.Pages,
        data: {
          page: '/dashboard-v2',
          query: {},
          assetPrefix: '',
          props: { pageProps: { title: 'Updated Via Banner' } },
        },
      },
      react: { v: '19.0.0' },
    };
    const updatedFingerprint = computeDataFingerprint(updatedRawData);
    helpers.refreshTabContext.mockResolvedValueOnce({ ok: true, data: updatedRawData });

    const { unmount } = render(<App />);
    await waitFor(() => {
      expect(screen.getByText('"Test Page"')).toBeInTheDocument();
    });

    expect(browser.runtime.onMessage.addListener).toHaveBeenCalledTimes(1);
    const runtimeListener = browser.runtime.onMessage.addListener.mock.calls[0][0];

    // Different tab ID is ignored
    act(() => {
      runtimeListener({
        type: MESSAGE_TYPE.SOURCE_TAB_UPDATED,
        tabId: 999,
        fingerprint: updatedFingerprint,
      });
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    // Same tab ID with identical fingerprint does not trigger false positive
    act(() => {
      runtimeListener({
        type: MESSAGE_TYPE.SOURCE_TAB_UPDATED,
        tabId: 123,
        fingerprint: initialFingerprint,
      });
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    // Same tab ID with changed fingerprint triggers stale indicator
    act(() => {
      runtimeListener({
        type: MESSAGE_TYPE.SOURCE_TAB_UPDATED,
        tabId: 123,
        fingerprint: updatedFingerprint,
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('New data available');

    // Clicking the mini callout refreshes data and clears the stale indicator
    await user.click(screen.getByRole('button', { name: /new data available/i }));

    await waitFor(() => {
      expect(helpers.refreshTabContext).toHaveBeenCalledWith('123');
      expect(screen.getByText('"Updated Via Banner"')).toBeInTheDocument();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    unmount();
    expect(browser.runtime.onMessage.removeListener).toHaveBeenCalledWith(runtimeListener);
  });

  it('checks for tab updates on focus and visibilitychange with throttling', async () => {
    const initialFingerprint = computeDataFingerprint(mockContextData);
    const nowSpy = jest.spyOn(Date, 'now');
    nowSpy.mockReturnValue(10_000);

    helpers.checkTabContextUpdates
      .mockResolvedValueOnce({ ok: true, hasChanges: false, fingerprint: initialFingerprint })
      .mockResolvedValueOnce({ ok: true, hasChanges: true, fingerprint: 'new-fp:42' });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('"Test Page"')).toBeInTheDocument();
    });

    // First focus check runs and reports no changes
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(helpers.checkTabContextUpdates).toHaveBeenCalledTimes(1);
    expect(helpers.checkTabContextUpdates).toHaveBeenCalledWith('123', initialFingerprint);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    // Immediate second check within 1500ms is throttled
    nowSpy.mockReturnValue(10_500);
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(helpers.checkTabContextUpdates).toHaveBeenCalledTimes(1);

    // After throttle window, visibilitychange -> visible triggers check and displays stale indicator
    nowSpy.mockReturnValue(12_000);
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(helpers.checkTabContextUpdates).toHaveBeenCalledTimes(2);
      expect(screen.getByRole('status')).toHaveTextContent('New data available');
    });

    nowSpy.mockRestore();
  });

  describe('anonymous feedback prompt', () => {
    it('increments openCount once on mount and stays closed when openCount is below 5', async () => {
      config.incrementOpenCount.mockResolvedValueOnce({
        openCount: 4,
        submitted: false,
        dismissed: false,
        rating: null,
      });

      render(<App />);
      await waitFor(() => {
        expect(screen.getByText('"Test Page"')).toBeInTheDocument();
      });

      expect(config.incrementOpenCount).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('dialog', { name: 'Anonymous feedback' })).not.toBeInTheDocument();
    });

    it('auto-opens feedback popover at 5 uses and persists dismissal on dismiss click', async () => {
      const user = userEvent.setup();
      config.incrementOpenCount.mockResolvedValueOnce({
        openCount: 5,
        submitted: false,
        dismissed: false,
        rating: null,
      });

      render(<App />);

      await waitFor(() => {
        expect(screen.getByRole('dialog', { name: 'Anonymous feedback' })).toBeInTheDocument();
      });

      await user.click(screen.getByRole('button', { name: 'Dismiss feedback prompt' }));
      expect(config.dismissFeedbackPrompt).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('dialog', { name: 'Anonymous feedback' })).not.toBeInTheDocument();
    });

    it('never auto-opens when already dismissed or submitted', async () => {
      config.incrementOpenCount.mockResolvedValueOnce({
        openCount: 8,
        submitted: false,
        dismissed: true,
        rating: null,
      });

      const { unmount } = render(<App />);
      await waitFor(() => {
        expect(screen.getByText('"Test Page"')).toBeInTheDocument();
      });
      expect(screen.queryByRole('dialog', { name: 'Anonymous feedback' })).not.toBeInTheDocument();
      unmount();

      config.incrementOpenCount.mockResolvedValueOnce({
        openCount: 9,
        submitted: true,
        dismissed: false,
        rating: 'great',
      });

      render(<App />);
      await waitFor(() => {
        expect(screen.getByText('"Test Page"')).toBeInTheDocument();
      });
      expect(screen.queryByRole('dialog', { name: 'Anonymous feedback' })).not.toBeInTheDocument();
    });

    it('saves vote and allows manually reopening confirmation with store review CTA', async () => {
      const user = userEvent.setup();
      config.incrementOpenCount.mockResolvedValueOnce({
        openCount: 5,
        submitted: false,
        dismissed: false,
        rating: null,
      });

      render(<App />);

      await waitFor(() => {
        expect(screen.getByRole('dialog', { name: 'Anonymous feedback' })).toBeInTheDocument();
      });

      await user.click(screen.getByRole('button', { name: 'Great' }));
      expect(config.saveFeedbackVote).toHaveBeenCalledWith('great');
      expect(screen.getByText('Thanks for your feedback!')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /rate on/i })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Close feedback' }));
      expect(screen.queryByRole('dialog', { name: 'Anonymous feedback' })).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Send anonymous feedback' }));
      expect(screen.getByText('Thanks for your feedback!')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /rate on/i })).toBeInTheDocument();
    });
  });

  it('restores and persists the selected Flight view mode (Raw Flight / Resolved / Chunk Map) and enables Single-Tab by default', async () => {
    const user = userEvent.setup();
    const appChunks = [
      { type: 'Data', key: '0', content: ['$', 'main', null, { children: '$1' }] },
      { type: 'Data', key: '1', content: { title: 'Saved Map View' } },
    ];
    helpers.getContext.mockResolvedValueOnce({
      next: { v: '15.0.0', router: ROUTER.App, data: appChunks },
      react: { v: '19.0.0' },
      page: { url: 'https://acme.dev/app', title: 'App' },
    });
    config.getFlightViewMode.mockResolvedValueOnce('map');

    render(<App />);

    expect(await screen.findByTestId('chunk-map-canvas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Single-Tab: On' })).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: /Resolved/i }));
    expect(config.setFlightViewMode).toHaveBeenCalledWith('resolved');
  });

  describe('onboarding tour', () => {
    it('auto-opens on first visit, persists completion on skip, and can be replayed from footer', async () => {
      const user = userEvent.setup();
      config.getOnboardingCompleted.mockResolvedValueOnce(false);

      render(<App />);

      await waitFor(() => {
        expect(screen.getByText('"Test Page"')).toBeInTheDocument();
      });

      await waitFor(() => {
        expect(screen.getByText('Local MCP Bridge')).toBeInTheDocument();
      });

      await user.click(screen.getByRole('button', { name: /skip feature tour/i }));
      expect(config.setOnboardingCompleted).toHaveBeenCalledWith(true);
      expect(screen.queryByText('Local MCP Bridge')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Replay feature tour' }));
      expect(screen.getByText('Local MCP Bridge')).toBeInTheDocument();
    });
  });

  describe('side panel mode (sidepanel.html / ?mode=sidepanel)', () => {
    afterEach(() => {
      window.history.pushState({}, '', '/index.html?id=123');
    });

    it('loads active tab context on sidepanel.html, renders clean non-Next.js state, and recovers on ACTIVE_TAB_UPDATED', async () => {
      window.history.pushState({}, '', '/sidepanel.html');
      helpers.getActiveTabContext.mockResolvedValueOnce({
        ok: true,
        isNextJs: false,
        tabId: 55,
        url: 'https://example.com',
      });

      render(<App />);

      expect(await screen.findByTestId('sidepanel-non-nextjs')).toBeInTheDocument();
      expect(screen.getByText(/Not a Next\.js page/i)).toBeInTheDocument();

      // Simulate user switching to a Next.js tab -> Side Panel recovers live
      const listener = browser.runtime.onMessage.addListener.mock.calls.at(-1)?.[0];
      act(() => {
        listener?.({
          type: MESSAGE_TYPE.ACTIVE_TAB_UPDATED,
          tabId: 77,
          isNextJs: true,
          url: 'https://acme.dev/live',
          data: {
            next: {
              v: '15.0.0',
              router: ROUTER.Pages,
              data: { props: { pageProps: { liveTitle: 'Live Side Panel' } } },
            },
            react: { v: '19.0.0' },
            page: { url: 'https://acme.dev/live', title: 'Live' },
          },
        });
      });

      expect(await screen.findByText('"Live Side Panel"')).toBeInTheDocument();
      expect(screen.queryByTestId('sidepanel-non-nextjs')).not.toBeInTheDocument();
    });
  });

  describe('command palette (Cmd+Shift+P / Ctrl+Shift+P)', () => {
    it('opens on Ctrl+Shift+P, filters commands, exports formatted JSON with 2-space indent, and executes actions', async () => {
      const user = userEvent.setup();
      render(<App />);

      await waitFor(() => {
        expect(screen.getByText('"Test Page"')).toBeInTheDocument();
      });

      await user.keyboard('{Control>}{Shift>}P{/Shift}{/Control}');
      expect(screen.getByRole('dialog', { name: 'Command Palette' })).toBeInTheDocument();

      const input = screen.getByRole('combobox', { name: 'Filter commands' });
      await user.type(input, 'Export formatted');
      await user.keyboard('{Enter}');
      expect(objectHelpers.exportJson).toHaveBeenCalledWith(expect.anything(), 2);

      await user.keyboard('{Control>}{Shift>}P{/Shift}{/Control}');
      await user.type(screen.getByRole('combobox', { name: 'Filter commands' }), 'Open Guide');
      await user.keyboard('{Enter}');

      expect(screen.queryByRole('dialog', { name: 'Command Palette' })).not.toBeInTheDocument();
      expect(screen.getByRole('navigation', { name: 'Guide sections' })).toBeInTheDocument();
    });
  });
});
