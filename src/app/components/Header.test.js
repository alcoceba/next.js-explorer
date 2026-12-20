import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import browser from 'webextension-polyfill';
import Header from './Header';
import { Context } from '../context/context';
import { FEATURE_FLAGS, ROUTER, THEME } from '../../helpers/constants';
import * as actions from '../context/actions';

describe('Header Component', () => {
  const mockDispatch = jest.fn();
  const mockContextValue = {
    theme: THEME.Dark,
    showSizes: false,
    isCollapsed: false,
    appData: {
      nextjsRouter: ROUTER.App,
      nextjsVersion: '16.0.0',
      reactVersion: '18.0.0',
      nextjsPagePath: '/test',
      nextjsPageQuery: {},
      nextjsPageAssetPrefix: '/',
      pageDataSize: 1000,
      pageDataKeys: 5,
    },
  };

  const renderWithContext = (component, contextValue = mockContextValue) => {
    return render(
      <Context.Provider value={[contextValue, mockDispatch]}>{component}</Context.Provider>
    );
  };

  beforeEach(() => {
    mockDispatch.mockClear();
  });

  describe('Header Rendering', () => {
    it('should render header title with BrandLogo', () => {
      const { container } = renderWithContext(<Header />);
      const heading = screen.getByRole('heading', { level: 1 });
      expect(heading).toHaveTextContent('Next.js Explorer');
      expect(heading.querySelector('svg')).toBeInTheDocument();
      expect(container.textContent).not.toContain('🚀');
    });
  });

  describe('Router Type Badges', () => {
    it('should render App Router badge when router is APP', () => {
      const contextApp = {
        ...mockContextValue,
        appData: {
          ...mockContextValue.appData,
          nextjsRouter: ROUTER.App,
          nextjsVersion: '14.0.0',
          reactVersion: '19.0.0',
        },
      };
      renderWithContext(<Header />, contextApp);
      const routerLink = screen.getByText('APP Router');
      expect(routerLink).toBeInTheDocument();
      const linkElement = routerLink.closest('a');
      expect(linkElement).toHaveAttribute('href', expect.stringContaining('app'));
      expect(linkElement).toHaveAttribute('title', 'Open Next.js App Router documentation');
      expect(linkElement.querySelector('svg')).toBeInTheDocument();
    });

    it('should render Pages Router badge when router is PAGES', () => {
      const contextPages = {
        ...mockContextValue,
        appData: {
          ...mockContextValue.appData,
          nextjsRouter: ROUTER.Pages,
          nextjsVersion: '14.0.0',
          reactVersion: '19.0.0',
        },
      };
      renderWithContext(<Header />, contextPages);
      const routerLink = screen.getByText('Pages Router');
      expect(routerLink).toBeInTheDocument();
      const linkElement = routerLink.closest('a');
      expect(linkElement).toHaveAttribute('href', expect.stringContaining('pages'));
      expect(linkElement).toHaveAttribute('title', 'Open Next.js Pages Router documentation');
      expect(linkElement.querySelector('svg')).toBeInTheDocument();
    });
  });

  describe('Version Badges', () => {
    it('should render Next.js version badge when provided', () => {
      const contextWithVersion = {
        ...mockContextValue,
        appData: { ...mockContextValue.appData, nextjsVersion: '14.0.0', reactVersion: '19.0.0' },
      };
      renderWithContext(<Header />, contextWithVersion);
      expect(screen.getByText('v14.0.0')).toBeInTheDocument();
      expect(screen.getByText('Next.js')).toBeInTheDocument();
      const versionLink = screen.getByText('v14.0.0').closest('a');
      expect(versionLink).toHaveAttribute('href', 'https://nextjs.org/blog');
      expect(versionLink).toHaveAttribute('title', 'Open Next.js release blog');
    });

    it('should not render Next.js version badge when not provided', () => {
      const contextNoVersion = {
        ...mockContextValue,
        appData: { ...mockContextValue.appData, nextjsVersion: null, reactVersion: '19.0.0' },
      };
      renderWithContext(<Header />, contextNoVersion);
      expect(screen.queryByText('Next.js')).not.toBeInTheDocument();
    });

    it('should render React version badge when provided', () => {
      const contextWithReact = {
        ...mockContextValue,
        appData: { ...mockContextValue.appData, nextjsVersion: '14.0.0', reactVersion: '19.0.0' },
      };
      renderWithContext(<Header />, contextWithReact);
      expect(screen.getByText('v19.0.0')).toBeInTheDocument();
      expect(screen.getByText('React')).toBeInTheDocument();
      const reactLink = screen.getByText('v19.0.0').closest('a');
      expect(reactLink).toHaveAttribute('href', 'https://react.dev/');
      expect(reactLink).toHaveAttribute('title', 'Open React documentation');
    });

    it('should render both version badges when all versions provided', () => {
      const contextBothVersions = {
        ...mockContextValue,
        appData: { ...mockContextValue.appData, nextjsVersion: '14.0.0', reactVersion: '19.0.0' },
      };
      renderWithContext(<Header />, contextBothVersions);
      expect(screen.getByText('v14.0.0')).toBeInTheDocument();
      expect(screen.getByText('v19.0.0')).toBeInTheDocument();
    });

    it('should render only router badge when no version provided', () => {
      const contextNoVersions = {
        ...mockContextValue,
        appData: { ...mockContextValue.appData, nextjsVersion: null, reactVersion: null },
      };
      renderWithContext(<Header />, contextNoVersions);
      const links = screen.getAllByRole('link');
      // Router badge only = 1 link
      expect(links.length).toBe(1);
    });
  });

  describe('Theme Selector', () => {
    it('should open theme menu, show all 7 options with divider, and mark active option checked', async () => {
      const user = userEvent.setup();
      renderWithContext(<Header />, { ...mockContextValue, theme: THEME.Dracula });

      const trigger = screen.getByRole('button', { name: 'Theme' });
      expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(trigger).toHaveTextContent('Dracula');

      await user.click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      const menu = screen.getByRole('menu', { name: 'Select theme' });
      expect(menu).toBeInTheDocument();
      expect(screen.getByRole('separator')).toBeInTheDocument();

      const items = screen.getAllByRole('menuitemradio');
      expect(items).toHaveLength(7);
      expect(items.map((item) => item.textContent)).toEqual([
        'System',
        'Dark',
        'Light',
        'Midnight',
        'Dracula',
        'Gruvbox',
        'Warm Light',
      ]);

      const activeItem = screen.getByRole('menuitemradio', { name: 'Dracula' });
      expect(activeItem).toHaveAttribute('aria-checked', 'true');
      expect(screen.getByRole('menuitemradio', { name: 'Dark' })).toHaveAttribute(
        'aria-checked',
        'false'
      );
    });

    it('should dispatch SetTheme and close menu when selecting a theme option', async () => {
      const user = userEvent.setup();
      renderWithContext(<Header />, { ...mockContextValue, theme: THEME.Dark });

      const trigger = screen.getByRole('button', { name: 'Theme' });
      await user.click(trigger);

      await user.click(screen.getByRole('menuitemradio', { name: 'Gruvbox' }));

      expect(mockDispatch).toHaveBeenCalledWith(actions.SetTheme(THEME.Gruvbox));
      expect(screen.queryByRole('menu', { name: 'Select theme' })).not.toBeInTheDocument();
    });

    it('should support keyboard navigation with ArrowDown/ArrowUp and close on Escape', async () => {
      const user = userEvent.setup();
      renderWithContext(<Header />, { ...mockContextValue, theme: THEME.System });

      const trigger = screen.getByRole('button', { name: 'Theme' });
      await user.click(trigger);

      await user.keyboard('{ArrowDown}');
      expect(screen.getByRole('menuitemradio', { name: 'System' })).toHaveFocus();

      await user.keyboard('{ArrowDown}');
      expect(screen.getByRole('menuitemradio', { name: 'Dark' })).toHaveFocus();

      await user.keyboard('{ArrowUp}');
      expect(screen.getByRole('menuitemradio', { name: 'System' })).toHaveFocus();

      await user.keyboard('{Escape}');
      expect(screen.queryByRole('menu', { name: 'Select theme' })).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();
    });
  });

  describe('External Links', () => {
    it('should have all external links with target="_blank" and noreferrer', () => {
      const contextWithVersions = {
        ...mockContextValue,
        appData: { ...mockContextValue.appData, nextjsVersion: '14.0.0', reactVersion: '19.0.0' },
      };
      renderWithContext(<Header />, contextWithVersions);

      const links = screen.getAllByRole('link');
      links.forEach((link) => {
        expect(link).toHaveAttribute('target', '_blank');
        expect(link).toHaveAttribute('rel', 'noreferrer');
      });
    });

    it('should have correct link counts for all versions', () => {
      const contextWithVersions = {
        ...mockContextValue,
        appData: { ...mockContextValue.appData, nextjsVersion: '14.0.0', reactVersion: '19.0.0' },
      };
      renderWithContext(<Header />, contextWithVersions);
      const links = screen.getAllByRole('link');
      // Router + Next.js + React = 3 links
      expect(links.length).toBe(3);
    });
  });

  describe('PropTypes Validation', () => {
    it('should render without optional version props', () => {
      const { container } = renderWithContext(<Header />);
      expect(container.querySelector('h1')).toBeInTheDocument();
    });

    it('should render with all provided props', () => {
      const contextFull = {
        ...mockContextValue,
        appData: { ...mockContextValue.appData, nextjsVersion: '14.0.0', reactVersion: '19.0.0' },
      };
      const { container } = renderWithContext(<Header />, contextFull);
      expect(container.querySelector('h1')).toBeInTheDocument();
    });
  });

  describe('Source Page URL', () => {
    it('should render a clickable truncated source URL link with full URL in title', () => {
      const longUrl = 'https://example.com/dashboard/projects/very-long-segment?tab=metrics';
      const contextWithUrl = {
        ...mockContextValue,
        appData: {
          ...mockContextValue.appData,
          pageUrl: longUrl,
          pageTitle: 'Dashboard',
        },
      };

      renderWithContext(<Header />, contextWithUrl);
      const urlLink = screen.getByRole('link', { name: `View tab: ${longUrl}` });
      expect(urlLink).toHaveAttribute('href', longUrl);
      expect(urlLink).toHaveAttribute('title', `View tab: ${longUrl}`);
      expect(urlLink).toHaveAttribute('target', '_blank');
      expect(urlLink).toHaveAttribute('rel', 'noreferrer');
      expect(urlLink).toHaveTextContent('View tab ↗');
    });

    it('should focus the original source tab when clicking the source URL with an ?id= query param and fall back to window.open if closed', async () => {
      const user = userEvent.setup();
      const originalTabs = browser.tabs;
      const originalWindows = browser.windows;
      const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
      window.history.pushState({}, '', '/index.html?id=77');

      browser.tabs = {
        update: jest.fn().mockResolvedValue({ id: 77, windowId: 9 }),
      };
      browser.windows = {
        update: jest.fn().mockResolvedValue({ id: 9 }),
      };

      try {
        const longUrl = 'https://example.com/dashboard';
        renderWithContext(<Header />, {
          ...mockContextValue,
          appData: { ...mockContextValue.appData, pageUrl: longUrl },
        });

        const urlLink = screen.getByRole('link', { name: `View tab: ${longUrl}` });
        await user.click(urlLink);

        expect(browser.tabs.update).toHaveBeenCalledWith(77, { active: true });
        expect(browser.windows.update).toHaveBeenCalledWith(9, { focused: true });
        expect(openSpy).not.toHaveBeenCalled();

        // Fallback to window.open if the source tab was closed
        browser.tabs.update.mockRejectedValueOnce(new Error('No tab with id: 77'));
        await user.click(urlLink);
        expect(openSpy).toHaveBeenCalledWith(longUrl, '_blank', 'noopener,noreferrer');
      } finally {
        browser.tabs = originalTabs;
        browser.windows = originalWindows;
        window.history.pushState({}, '', '/');
        openSpy.mockRestore();
      }
    });

    it('should ignore non-http(s) or empty pageUrl gracefully', () => {
      const contextUnsafe = {
        ...mockContextValue,
        appData: {
          ...mockContextValue.appData,
          pageUrl: 'javascript:alert(1)',
        },
      };

      renderWithContext(<Header />, contextUnsafe);
      expect(screen.queryByRole('link', { name: /javascript:/i })).not.toBeInTheDocument();
    });
  });

  describe('Local MCP Bridge Trigger', () => {
    it('hides the MCP trigger when FEATURE_FLAGS.MCP_BRIDGE is disabled', () => {
      expect(FEATURE_FLAGS.MCP_BRIDGE).toBe(false);
      renderWithContext(<Header />);

      expect(screen.queryByRole('button', { name: 'Local MCP Bridge' })).not.toBeInTheDocument();
    });

    it('renders the compact MCP trigger and opens its dialog when FEATURE_FLAGS.MCP_BRIDGE is enabled', async () => {
      const user = userEvent.setup();
      const prevFlag = FEATURE_FLAGS.MCP_BRIDGE;
      FEATURE_FLAGS.MCP_BRIDGE = true;

      try {
        renderWithContext(<Header />);

        const mcpButton = screen.getByRole('button', { name: 'Local MCP Bridge' });
        expect(mcpButton).toBeInTheDocument();
        expect(mcpButton).toHaveTextContent('MCP');
        expect(mcpButton).toHaveAttribute('aria-haspopup', 'dialog');
        expect(mcpButton).toHaveAttribute('aria-expanded', 'false');

        await user.click(mcpButton);

        expect(mcpButton).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByRole('dialog', { name: 'Local MCP Bridge' })).toBeInTheDocument();
      } finally {
        FEATURE_FLAGS.MCP_BRIDGE = prevFlag;
      }
    });
  });

  describe('Header Refresh Action', () => {
    it('renders Refresh button when onRefresh is provided, shows New data available status when stale, and disables while refreshing', async () => {
      const user = userEvent.setup();
      const onRefresh = jest.fn();

      const { rerender } = renderWithContext(<Header onRefresh={onRefresh} />);
      const refreshBtn = screen.getByRole('button', { name: 'Refresh page data' });
      expect(refreshBtn).toBeInTheDocument();
      expect(refreshBtn).toHaveTextContent('Refresh');

      await user.click(refreshBtn);
      expect(onRefresh).toHaveBeenCalledTimes(1);

      rerender(
        <Context.Provider value={[mockContextValue, mockDispatch]}>
          <Header onRefresh={onRefresh} hasNewData />
        </Context.Provider>
      );
      expect(screen.getByRole('status')).toHaveTextContent('New data available');

      rerender(
        <Context.Provider value={[mockContextValue, mockDispatch]}>
          <Header onRefresh={onRefresh} hasNewData isRefreshing />
        </Context.Provider>
      );
      expect(screen.getByRole('button', { name: 'Refresh page data' })).toBeDisabled();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
  });

  describe('Header Guide Action & Order', () => {
    it('orders header actions cleanly (Refresh, Guide, Theme) when MCP bridge is gated off and triggers onOpenGuide', async () => {
      const user = userEvent.setup();
      const onRefresh = jest.fn();
      const onOpenGuide = jest.fn();

      const { container } = renderWithContext(
        <Header onRefresh={onRefresh} onOpenGuide={onOpenGuide} isGuideOpen={false} />
      );

      const actionButtons = Array.from(container.querySelectorAll('header button')).map((btn) =>
        btn.getAttribute('aria-label')
      );
      expect(actionButtons).toEqual(['Refresh page data', 'Guide', 'Theme']);

      const guideBtn = screen.getByRole('button', { name: 'Guide' });
      expect(guideBtn).toHaveAttribute('aria-haspopup', 'dialog');
      expect(guideBtn).toHaveAttribute('aria-expanded', 'false');

      await user.click(guideBtn);
      expect(onOpenGuide).toHaveBeenCalledTimes(1);
    });
  });

  describe('Header Single-Tab Domain Dropdown Switcher', () => {
    const sampleTabs = [
      {
        tabId: 10,
        url: 'https://www.deporvillage.com/cycling',
        title: 'Cycling',
        router: ROUTER.App,
        size: 213900,
        hasNewData: false,
      },
      {
        tabId: 20,
        url: 'https://shop.example.com/cart',
        title: 'Cart',
        router: ROUTER.Pages,
        size: 48200,
        hasNewData: true,
      },
    ];

    it('renders domain dropdown switcher with inactive update dot, View tab link, tab selection, removal, and Single-Tab switch', async () => {
      const user = userEvent.setup();
      const onSelectWorkspaceTab = jest.fn();
      const onCloseWorkspaceTab = jest.fn();
      const onToggleSingleTabMode = jest.fn();

      const originalTabs = browser.tabs;
      const originalWindows = browser.windows;
      browser.tabs = {
        update: jest.fn().mockResolvedValue({ id: 20, windowId: 5 }),
      };
      browser.windows = {
        update: jest.fn().mockResolvedValue({ id: 5 }),
      };

      try {
        renderWithContext(
          <Header
            sourceTabId={10}
            singleTabMode={true}
            workspaceTabs={sampleTabs}
            onSelectWorkspaceTab={onSelectWorkspaceTab}
            onCloseWorkspaceTab={onCloseWorkspaceTab}
            onToggleSingleTabMode={onToggleSingleTabMode}
          />,
          {
            ...mockContextValue,
            appData: {
              ...mockContextValue.appData,
              pageUrl: 'https://www.deporvillage.com/cycling',
              pageTitle: 'Cycling',
            },
          }
        );

        const trigger = screen.getByRole('button', { name: 'Switch inspected tab (2 tabs)' });
        expect(trigger).toHaveTextContent('deporvillage.com/cycling');
        expect(trigger).toHaveTextContent('2 tabs');
        expect(screen.getByLabelText('Other tabs have new data')).toBeInTheDocument();
        expect(
          screen.getByRole('link', { name: 'View tab: https://www.deporvillage.com/cycling' })
        ).toBeInTheDocument();

        await user.click(trigger);

        const dialog = screen.getByRole('dialog', { name: 'Workspace tabs' });
        expect(dialog).toBeInTheDocument();
        expect(screen.getByText('Updated')).toBeInTheDocument();

        await user.click(
          screen.getByRole('button', { name: 'View browser tab for shop.example.com/cart' })
        );
        expect(browser.tabs.update).toHaveBeenCalledWith(20, { active: true });
        expect(browser.windows.update).toHaveBeenCalledWith(5, { focused: true });

        await user.click(
          screen.getByRole('button', { name: 'Remove shop.example.com/cart from workspace' })
        );
        expect(onCloseWorkspaceTab).toHaveBeenCalledWith(20);

        await user.click(screen.getByRole('button', { name: /shop\.example\.com\/cart.*Pages/i }));
        expect(onSelectWorkspaceTab).toHaveBeenCalledWith(20);
        expect(screen.queryByRole('dialog', { name: 'Workspace tabs' })).not.toBeInTheDocument();

        await user.click(trigger);
        const modeSwitch = screen.getByRole('switch', { name: 'Single-Tab Mode' });
        expect(modeSwitch).toBeChecked();
        await user.click(modeSwitch);
        expect(onToggleSingleTabMode).toHaveBeenCalledWith(false);
      } finally {
        browser.tabs = originalTabs;
        browser.windows = originalWindows;
      }
    });

    it('shows quick search filter when 4 or more workspace tabs are tracked', async () => {
      const user = userEvent.setup();
      const fourTabs = [
        ...sampleTabs,
        {
          tabId: 30,
          url: 'https://docs.nextjs.org/app',
          title: 'Docs',
          router: ROUTER.App,
          size: 12000,
          hasNewData: false,
        },
        {
          tabId: 40,
          url: 'https://vercel.com/dashboard',
          title: 'Vercel Dashboard',
          router: ROUTER.App,
          size: 32000,
          hasNewData: false,
        },
      ];

      renderWithContext(<Header sourceTabId={10} singleTabMode={true} workspaceTabs={fourTabs} />, {
        ...mockContextValue,
        appData: {
          ...mockContextValue.appData,
          pageUrl: 'https://www.deporvillage.com/cycling',
        },
      });

      await user.click(screen.getByRole('button', { name: 'Switch inspected tab (4 tabs)' }));

      const filterInput = screen.getByRole('searchbox', { name: 'Filter workspace tabs' });
      await user.type(filterInput, 'vercel');

      expect(screen.getByText('vercel.com/dashboard')).toBeInTheDocument();
      expect(screen.queryByText('shop.example.com/cart')).not.toBeInTheDocument();

      await user.clear(filterInput);
      await user.type(filterInput, 'nomatchxyz');
      expect(screen.getByText('No matching tabs')).toBeInTheDocument();
    });
  });
});
