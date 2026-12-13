import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Viewer from './Viewer';
import { Context } from '../context/context';
import { ROUTER } from '../../helpers/constants';
import { SetShowPageInfo, SetIsSearching } from '../context/actions';
import * as config from '../utils/config';

jest.mock('../utils/config', () => {
  const actual = jest.requireActual('../utils/config');
  return {
    ...actual,
    getShowSizes: jest.fn().mockResolvedValue({ sizes: false }),
    setShowSizes: jest.fn(),
    getShowInspector: jest.fn().mockResolvedValue({}),
    setShowInspector: jest.fn(),
    getPinnedTools: jest.fn().mockResolvedValue(['refresh', 'sort', 'sizes']),
    setPinnedTools: jest.fn(),
    getSearchRegex: jest.fn().mockResolvedValue({ searchRegex: false }),
    setSearchRegex: jest.fn().mockResolvedValue(),
    getAiCopyBudget: jest.fn().mockResolvedValue('balanced'),
    setAiCopyBudget: jest.fn().mockResolvedValue(),
  };
});

const renderWithContext = (component, contextValue = {}, mockDispatch = jest.fn()) => {
  const defaultContext = {
    theme: 'dark',
    showSizes: false,
    isCollapsed: false,
    showPageInfo: false,
    appData: {
      nextjsRouter: ROUTER.App,
      nextjsVersion: '16.0.0',
      reactVersion: '18.0.0',
      nextjsPagePath: '/test',
      nextjsPageQuery: { id: '42' },
      nextjsPageAssetPrefix: '/assets',
      pageDataSize: 1000,
      pageDataKeys: 5,
    },
    isSearching: false,
  };
  return {
    mockDispatch,
    ...render(
      <Context.Provider value={[{ ...defaultContext, ...contextValue }, mockDispatch]}>
        {component}
      </Context.Provider>
    ),
  };
};

describe('Viewer Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    config.getShowSizes.mockResolvedValue({ sizes: false });
    config.getShowInspector.mockResolvedValue({});
    config.getPinnedTools.mockResolvedValue(['refresh', 'sort', 'sizes']);
    config.getSearchRegex.mockResolvedValue({ searchRegex: false });
    config.setSearchRegex.mockClear();
    config.getAiCopyBudget.mockResolvedValue('balanced');
    config.setAiCopyBudget.mockClear();
  });

  it('should render tree structure when json is provided', () => {
    const mockJson = {
      prop1: 'value1',
      prop2: 'value2',
      prop3: 42,
    };
    renderWithContext(<Viewer json={mockJson} onCopyJson={jest.fn()} onExport={jest.fn()} />);

    expect(screen.getByText('prop1')).toBeInTheDocument();
    expect(screen.getByText('"value1"')).toBeInTheDocument();
    expect(screen.getByText('prop2')).toBeInTheDocument();
    expect(screen.getByText('prop3')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
  });

  it('should display no data message when json is empty, null, or undefined', () => {
    const { rerender } = renderWithContext(
      <Viewer json={{}} onCopyJson={jest.fn()} onExport={jest.fn()} />
    );
    expect(screen.getByText('No data was found')).toBeInTheDocument();

    rerender(
      <Context.Provider
        value={[
          {
            theme: 'dark',
            showSizes: false,
            showPageInfo: false,
            appData: { nextjsRouter: ROUTER.App },
            isSearching: false,
          },
          jest.fn(),
        ]}
      >
        <Viewer json={null} onCopyJson={jest.fn()} onExport={jest.fn()} />
      </Context.Provider>
    );
    expect(screen.getByText('No data was found')).toBeInTheDocument();
  });

  it('should call onCopy when a primitive row is double-clicked', async () => {
    const user = userEvent.setup();
    const handleCopy = jest.fn();
    renderWithContext(
      <Viewer
        json={{ key: 'hello' }}
        onCopy={handleCopy}
        onCopyJson={jest.fn()}
        onExport={jest.fn()}
      />
    );

    await user.dblClick(screen.getByText('"hello"'));
    expect(handleCopy).toHaveBeenCalledWith({ value: 'hello' });
  });

  it('should keep full tree visible by default during search and filter when filter toggle is enabled', async () => {
    const user = userEvent.setup();
    const mockJson = {
      name: 'John',
      age: 30,
      city: 'New York',
    };
    const { mockDispatch } = renderWithContext(
      <Viewer json={mockJson} onCopyJson={jest.fn()} onExport={jest.fn()} />
    );

    const searchInput = screen.getByPlaceholderText('Search keys and values...');
    await user.type(searchInput, 'john');

    await waitFor(
      () => {
        expect(screen.getByText('1 / 1')).toBeInTheDocument();
      },
      { timeout: 1500 }
    );

    // Default non-destructive mode keeps sibling rows visible and does not lock expand/collapse
    const viewport = screen.getByTestId('flat-tree-viewport');
    expect(within(viewport).getByText('name')).toBeInTheDocument();
    expect(within(viewport).getByText('age')).toBeInTheDocument();
    expect(mockDispatch).toHaveBeenLastCalledWith(SetIsSearching(false));

    // Enabling funnel filter hides non-matching branches
    await user.click(screen.getByRole('button', { name: /filter tree to matches only/i }));
    expect(within(viewport).getByText('name')).toBeInTheDocument();
    expect(within(viewport).queryByText('age')).not.toBeInTheDocument();
    expect(mockDispatch).toHaveBeenLastCalledWith(SetIsSearching(true));
  });

  it('should keep tree visible with 0 / 0 by default when search has zero matches, and show empty filter notice when filter is active', async () => {
    const user = userEvent.setup();
    renderWithContext(<Viewer json={{ foo: 'bar' }} onCopyJson={jest.fn()} onExport={jest.fn()} />);

    const searchInput = screen.getByPlaceholderText('Search keys and values...');
    await user.type(searchInput, 'notmatching');

    await waitFor(
      () => {
        expect(screen.getByText('0 / 0')).toBeInTheDocument();
      },
      { timeout: 1500 }
    );
    expect(screen.getByText('foo')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /filter tree to matches only/i }));
    expect(screen.getByText('No matches in current filter')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^show full tree$/i }));
    expect(screen.getByText('foo')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /filter tree to matches only/i }));
    expect(screen.getByText('No matches in current filter')).toBeInTheDocument();
    const clearButtons = screen.getAllByRole('button', { name: /^clear search$/i });
    await user.click(clearButtons[clearButtons.length - 1]);
    expect(searchInput).toHaveValue('');
    expect(screen.getByText('foo')).toBeInTheDocument();
  });

  it('should switch search scope between Keys and Values via compact scope dropdown', async () => {
    const user = userEvent.setup();
    const mockJson = {
      targetKey: 'alpha',
      otherKey: 'targetValue',
    };
    renderWithContext(<Viewer json={mockJson} onCopyJson={jest.fn()} onExport={jest.fn()} />);

    const searchInput = screen.getByPlaceholderText('Search keys and values...');
    await user.type(searchInput, 'target');

    await waitFor(
      () => {
        expect(screen.getByText('1 / 2')).toBeInTheDocument();
      },
      { timeout: 1500 }
    );

    await user.click(screen.getByRole('button', { name: /filter tree to matches only/i }));

    await user.click(screen.getByRole('button', { name: /search scope: all/i }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Keys' }));
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    expect(screen.getByText('"alpha"')).toBeInTheDocument();
    expect(screen.queryByText('"targetValue"')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /search scope: keys/i }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Values' }));
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    const viewport = screen.getByTestId('flat-tree-viewport');
    expect(within(viewport).getByText('otherKey')).toBeInTheDocument();
    expect(within(viewport).queryByText('"alpha"')).not.toBeInTheDocument();
  });

  it('should search case-insensitively and restore all rows when cleared', async () => {
    const user = userEvent.setup();
    const mockJson = {
      KeyName: 'ValueText',
      other: 'unrelated',
    };
    renderWithContext(<Viewer json={mockJson} onCopyJson={jest.fn()} onExport={jest.fn()} />);

    const searchInput = screen.getByPlaceholderText('Search keys and values...');
    await user.type(searchInput, 'KEYNAME');
    expect(searchInput).toHaveValue('KEYNAME');

    await waitFor(
      () => {
        expect(screen.getByText('1 / 1')).toBeInTheDocument();
      },
      { timeout: 1500 }
    );
    await user.click(screen.getByRole('button', { name: /filter tree to matches only/i }));
    expect(screen.queryByText('other')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /clear search/i }));
    expect(screen.getByText('other')).toBeInTheDocument();
  });

  it('should open and close Page Inspector drawer on Pages Router', async () => {
    const user = userEvent.setup();
    const mockDispatch = jest.fn();
    const { rerender } = renderWithContext(
      <Viewer json={{ pageProps: { ok: true } }} onCopyJson={jest.fn()} onExport={jest.fn()} />,
      {
        showPageInfo: false,
        appData: {
          nextjsRouter: ROUTER.Pages,
          nextjsPagePath: '/products',
          nextjsPageQuery: { id: '42' },
          nextjsPageAssetPrefix: '/static',
          pageDataSize: 2000,
          pageDataKeys: 3,
        },
      },
      mockDispatch
    );

    await user.click(screen.getByRole('button', { name: /toggle inspector/i }));
    expect(mockDispatch).toHaveBeenCalledWith(SetShowPageInfo(true));

    rerender(
      <Context.Provider
        value={[
          {
            theme: 'dark',
            showSizes: false,
            showPageInfo: true,
            isSearching: false,
            appData: {
              nextjsRouter: ROUTER.Pages,
              nextjsPagePath: '/products',
              nextjsPageQuery: { id: '42' },
              nextjsPageAssetPrefix: '/static',
              pageDataSize: 2000,
              pageDataKeys: 3,
            },
          },
          mockDispatch,
        ]}
      >
        <Viewer json={{ pageProps: { ok: true } }} onCopyJson={jest.fn()} onExport={jest.fn()} />
      </Context.Provider>
    );

    expect(screen.getByRole('complementary', { name: 'Page Inspector' })).toBeInTheDocument();
    expect(screen.getByText('/products')).toBeInTheDocument();
    expect(screen.getByText('{"id":"42"}')).toBeInTheDocument();
    expect(screen.getByText('/static')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(mockDispatch).toHaveBeenCalledWith(SetShowPageInfo(false));
  });

  it('should not falsely match container objects when searching for "object"', async () => {
    const user = userEvent.setup();
    renderWithContext(
      <Viewer
        json={{ user: { name: 'Ada' }, items: ['alpha', 'beta'] }}
        onCopyJson={jest.fn()}
        onExport={jest.fn()}
      />
    );

    const searchInput = screen.getByPlaceholderText('Search keys and values...');
    await user.type(searchInput, 'object');

    await waitFor(
      () => {
        expect(screen.getByText('0 / 0')).toBeInTheDocument();
      },
      { timeout: 1500 }
    );
    expect(screen.getByText('user')).toBeInTheDocument();
  });

  it('should format sizes across all threshold levels when showSizes is true', () => {
    const smallObj = { a: 'x' };
    const warnObj = { payload: 'a'.repeat(30000) };
    const alertObj = { payload: 'b'.repeat(70000) };
    const criticalObj = { payload: 'c'.repeat(130000) };

    const { container } = renderWithContext(
      <Viewer
        json={{ smallObj, warnObj, alertObj, criticalObj }}
        expandedPaths={new Set()}
        onCopyJson={jest.fn()}
        onExport={jest.fn()}
      />,
      { showSizes: true }
    );

    expect(container.textContent).toContain('bytes');
    expect(container.textContent).toContain('30.0 Kb');
    expect(container.textContent).toContain('70.0 Kb');
    expect(container.textContent).toContain('130.0 Kb');
  });

  it('should navigate matches with Enter, Shift+Enter, Next/Prev buttons, and wrap around', async () => {
    const user = userEvent.setup();
    const mockJson = {
      firstMatch: 'alpha',
      secondMatch: 'beta',
      thirdMatch: 'gamma',
    };
    renderWithContext(<Viewer json={mockJson} onCopyJson={jest.fn()} onExport={jest.fn()} />);

    const searchInput = screen.getByPlaceholderText('Search keys and values...');
    await user.type(searchInput, 'match');

    await waitFor(
      () => {
        expect(screen.getByText('1 / 3')).toBeInTheDocument();
      },
      { timeout: 1500 }
    );

    await user.keyboard('{Enter}');
    expect(screen.getByText('2 / 3')).toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(screen.getByText('3 / 3')).toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(screen.getByText('1 / 3')).toBeInTheDocument();

    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(screen.getByText('3 / 3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /previous match/i }));
    expect(screen.getByText('2 / 3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /next match/i }));
    expect(screen.getByText('3 / 3')).toBeInTheDocument();

    // Switching search scope resets active match index back to first match
    await user.click(screen.getByRole('button', { name: /search scope: all/i }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Keys' }));
    expect(screen.getByText('1 / 3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /search scope: keys/i }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Values' }));
    expect(screen.getByText('0 / 0')).toBeInTheDocument();
  });

  it('should ignore Ctrl+Shift+K and focus/select input on Meta+K when modal is closed', async () => {
    const user = userEvent.setup();
    renderWithContext(
      <Viewer json={{ alpha: 'one', beta: 'two' }} onCopyJson={jest.fn()} onExport={jest.fn()} />,
      { showPageInfo: false }
    );

    const searchInput = screen.getByPlaceholderText('Search keys and values...');
    await user.type(searchInput, 'alpha');
    await user.tab();
    expect(searchInput).not.toHaveFocus();

    await user.keyboard('{Control>}{Shift>}k{/Shift}{/Control}');
    expect(searchInput).not.toHaveFocus();

    await user.keyboard('{Meta>}k{/Meta}');
    expect(searchInput).toHaveFocus();
    expect(searchInput.selectionStart).toBe(0);
    expect(searchInput.selectionEnd).toBe(5);
  });

  it('should focus search on Ctrl+K and / even while drawer is open, and clear search on Escape only when drawer is closed', async () => {
    const user = userEvent.setup();
    const mockDispatch = jest.fn();
    const { rerender } = renderWithContext(
      <Viewer json={{ alpha: 'one', beta: 'two' }} onCopyJson={jest.fn()} onExport={jest.fn()} />,
      { showPageInfo: false },
      mockDispatch
    );

    const searchInput = screen.getByPlaceholderText('Search keys and values...');
    expect(searchInput).not.toHaveFocus();

    await user.keyboard('/');
    expect(searchInput).toHaveFocus();

    await user.type(searchInput, 'alpha');
    expect(searchInput).toHaveValue('alpha');

    // Typing '/' while already focused in input should insert '/' rather than prevent it
    await user.keyboard('/');
    expect(searchInput).toHaveValue('alpha/');

    await user.tab();
    expect(searchInput).not.toHaveFocus();

    await user.keyboard('{Control>}k{/Control}');
    expect(searchInput).toHaveFocus();

    // When drawer is open, Ctrl+K and / still focus search, while Escape closes drawer without clearing search
    rerender(
      <Context.Provider
        value={[
          {
            theme: 'dark',
            showSizes: false,
            showPageInfo: true,
            isSearching: true,
            appData: {
              nextjsRouter: ROUTER.Pages,
              nextjsPagePath: '/test',
              nextjsPageQuery: {},
              nextjsPageAssetPrefix: '',
              pageDataSize: 100,
              pageDataKeys: 2,
            },
          },
          mockDispatch,
        ]}
      >
        <Viewer json={{ alpha: 'one', beta: 'two' }} onCopyJson={jest.fn()} onExport={jest.fn()} />
      </Context.Provider>
    );

    searchInput.blur();
    await user.keyboard('{Control>}k{/Control}');
    expect(searchInput).toHaveFocus();

    searchInput.blur();
    await user.keyboard('/');
    expect(searchInput).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(searchInput).toHaveValue('alpha/');
    expect(mockDispatch).toHaveBeenCalledWith(SetShowPageInfo(false));

    // When drawer is closed, Escape clears the active search term
    rerender(
      <Context.Provider
        value={[
          {
            theme: 'dark',
            showSizes: false,
            showPageInfo: false,
            isSearching: true,
            appData: {
              nextjsRouter: ROUTER.Pages,
              nextjsPagePath: '/test',
              nextjsPageQuery: {},
              nextjsPageAssetPrefix: '',
              pageDataSize: 100,
              pageDataKeys: 2,
            },
          },
          mockDispatch,
        ]}
      >
        <Viewer json={{ alpha: 'one', beta: 'two' }} onCopyJson={jest.fn()} onExport={jest.fn()} />
      </Context.Provider>
    );

    await user.keyboard('{Escape}');
    expect(searchInput).toHaveValue('');
  });

  it('should show Raw Flight / Resolved toggle on App Router and hide it on Pages Router', async () => {
    const user = userEvent.setup();
    const onFlightViewModeChange = jest.fn();
    const chunks = [
      { type: 'Data', key: '1', content: { title: 'Home', list: '$2' } },
      { type: 'List', key: '2', content: ['one', 'two'] },
    ];

    const { rerender } = renderWithContext(
      <Viewer
        json={chunks}
        onCopyJson={jest.fn()}
        onExport={jest.fn()}
        flightViewMode="raw"
        onFlightViewModeChange={onFlightViewModeChange}
      />,
      { appData: { nextjsRouter: ROUTER.App } }
    );

    expect(screen.getByText('Raw Flight')).toBeInTheDocument();
    expect(screen.getByText('Resolved')).toBeInTheDocument();

    const helpButton = screen.getByRole('button', { name: 'About Raw Flight and Resolved views' });
    expect(helpButton).toBeInTheDocument();
    await user.click(helpButton);
    expect(
      screen.getByRole('dialog', { name: 'Understanding RSC Flight Views' })
    ).toBeInTheDocument();
    expect(screen.getByText('Flight Token Legend')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(
      screen.queryByRole('dialog', { name: 'Understanding RSC Flight Views' })
    ).not.toBeInTheDocument();

    await user.click(screen.getByText('Resolved'));
    expect(onFlightViewModeChange).toHaveBeenCalledWith('resolved');

    rerender(
      <Context.Provider
        value={[
          {
            theme: 'dark',
            showSizes: false,
            showPageInfo: false,
            isSearching: false,
            appData: { nextjsRouter: ROUTER.Pages },
          },
          jest.fn(),
        ]}
      >
        <Viewer
          json={{ pageProps: { ok: true } }}
          onCopyJson={jest.fn()}
          onExport={jest.fn()}
          flightViewMode="raw"
          onFlightViewModeChange={onFlightViewModeChange}
        />
      </Context.Provider>
    );

    expect(screen.queryByText('Raw Flight')).not.toBeInTheDocument();
    expect(screen.queryByText('Resolved')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'About Raw Flight and Resolved views' })
    ).not.toBeInTheDocument();
  });

  it('should keep Inspector Drawer open on desktop and close on narrow viewport when clicking a hotspot property', async () => {
    const user = userEvent.setup();
    const mockDispatch = jest.fn();
    const originalInnerWidth = window.innerWidth;
    const pageJson = {
      pageProps: {
        title: 'Heavy',
        largePayload: 'x'.repeat(2000),
      },
    };

    try {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: 1280,
      });

      const { unmount } = renderWithContext(
        <Viewer json={pageJson} onCopyJson={jest.fn()} onExport={jest.fn()} />,
        {
          showPageInfo: true,
          appData: {
            nextjsRouter: ROUTER.Pages,
            nextjsPagePath: '/heavy',
            nextjsPageQuery: {},
            nextjsPageAssetPrefix: '',
            pageDataSize: 2100,
            pageDataKeys: 3,
            nextjsPageData: pageJson,
          },
        },
        mockDispatch
      );

      await user.click(screen.getByRole('button', { name: /pageProps\.largePayload/i }));
      expect(mockDispatch).not.toHaveBeenCalledWith(SetShowPageInfo(false));
      expect(screen.getByPlaceholderText('Search keys and values...')).toHaveValue('largepayload');
      expect(screen.getByRole('button', { name: /search scope: keys/i })).toBeInTheDocument();

      unmount();
      mockDispatch.mockClear();

      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: 760,
      });

      renderWithContext(
        <Viewer json={pageJson} onCopyJson={jest.fn()} onExport={jest.fn()} />,
        {
          showPageInfo: true,
          appData: {
            nextjsRouter: ROUTER.Pages,
            nextjsPagePath: '/heavy',
            nextjsPageQuery: {},
            nextjsPageAssetPrefix: '',
            pageDataSize: 2100,
            pageDataKeys: 3,
            nextjsPageData: pageJson,
          },
        },
        mockDispatch
      );

      await user.click(screen.getByRole('button', { name: /pageProps\.largePayload/i }));
      expect(mockDispatch).toHaveBeenCalledWith(SetShowPageInfo(false));
      expect(config.setShowInspector).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: originalInnerWidth,
      });
    }
  });

  it('should report 0 rows via onRowCountChange when filter mode search has no matches', async () => {
    const user = userEvent.setup();
    const onRowCountChange = jest.fn();

    renderWithContext(
      <Viewer
        json={{ alpha: 'beta' }}
        onCopyJson={jest.fn()}
        onExport={jest.fn()}
        onRowCountChange={onRowCountChange}
      />
    );

    expect(onRowCountChange).toHaveBeenLastCalledWith(1);

    const searchInput = screen.getByPlaceholderText('Search keys and values...');
    await user.type(searchInput, 'nomatch');

    await waitFor(
      () => {
        expect(screen.getByText('0 / 0')).toBeInTheDocument();
      },
      { timeout: 1500 }
    );
    // Non-filtering default keeps the row visible
    expect(onRowCountChange).toHaveBeenLastCalledWith(1);

    await user.click(screen.getByRole('button', { name: /filter tree to matches only/i }));
    await waitFor(() => {
      expect(onRowCountChange).toHaveBeenLastCalledWith(0);
    });
  });

  it('should load persisted showInspector preference on mount and persist explicit toggle/close actions', async () => {
    const user = userEvent.setup();
    config.getShowInspector.mockResolvedValueOnce({ showInspector: false });

    const { mockDispatch } = renderWithContext(
      <Viewer json={{ alpha: 'beta' }} onCopyJson={jest.fn()} onExport={jest.fn()} />,
      { showPageInfo: true }
    );

    await waitFor(() => {
      expect(config.getShowInspector).toHaveBeenCalledTimes(1);
      expect(mockDispatch).toHaveBeenCalledWith(SetShowPageInfo(false));
    });

    await user.click(screen.getByRole('button', { name: /toggle inspector/i }));
    expect(config.setShowInspector).toHaveBeenCalledWith(false);
    expect(mockDispatch).toHaveBeenCalledWith(SetShowPageInfo(false));

    await user.keyboard('{Escape}');
    expect(config.setShowInspector).toHaveBeenLastCalledWith(false);
  });

  it('should focus and search App Router chunk key when clicking a Largest Chunks hotspot', async () => {
    const user = userEvent.setup();
    const chunks = [
      { type: 'Symbol', key: '0', value: '$Sreact.fragment' },
      { type: 'Data', key: 'b2', content: { payload: 'x'.repeat(2000) } },
    ];

    renderWithContext(
      <Viewer json={chunks} onCopyJson={jest.fn()} onExport={jest.fn()} flightViewMode="raw" />,
      {
        showPageInfo: true,
        appData: {
          nextjsRouter: ROUTER.App,
          nextjsPageData: chunks,
        },
      }
    );

    await user.click(screen.getByRole('button', { name: /Chunk #b2 \(Data\)/i }));
    expect(screen.getByPlaceholderText('Search keys and values...')).toHaveValue('b2');
    expect(screen.getByRole('button', { name: /search scope: all/i })).toBeInTheDocument();
  });

  it('should preserve pattern case for regex classes like \\D, show alert on invalid regex, and persist toggle', async () => {
    const user = userEvent.setup();
    const mockJson = {
      digitsOnly: '12345',
      lettersOnly: 'hello',
      mixed: 'abc123',
    };
    renderWithContext(<Viewer json={mockJson} onCopyJson={jest.fn()} onExport={jest.fn()} />);

    const regexBtn = screen.getByRole('button', { name: 'Use regular expression' });
    expect(regexBtn).toHaveAttribute('aria-pressed', 'false');

    await user.click(regexBtn);
    expect(regexBtn).toHaveAttribute('aria-pressed', 'true');
    expect(config.setSearchRegex).toHaveBeenCalledWith(true);

    // Switch scope to Values and search with uppercase \D+ class
    await user.click(screen.getByRole('button', { name: /search scope: all/i }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Values' }));

    const searchInput = screen.getByPlaceholderText('Search keys and values...');
    await user.type(searchInput, '^\\D+$');
    expect(searchInput).toHaveValue('^\\D+$');

    await waitFor(
      () => {
        expect(screen.getByText('1 / 1')).toBeInTheDocument();
      },
      { timeout: 1500 }
    );

    // Invalid regex displays alert badge instead of 0 / 0 without crashing
    await user.clear(searchInput);
    await user.type(searchInput, '[[unclosed');

    await waitFor(
      () => {
        expect(screen.getByRole('alert')).toHaveTextContent('Invalid regex');
      },
      { timeout: 1500 }
    );
    expect(screen.queryByText('0 / 0')).not.toBeInTheDocument();
    expect(searchInput).toHaveAttribute('aria-invalid', 'true');
  });

  it('should load persisted regex preference on mount and disable regex temporarily when clicking a hotspot with metacharacters', async () => {
    const user = userEvent.setup();
    config.getSearchRegex.mockResolvedValueOnce({ searchRegex: true });

    const pageJson = {
      pageProps: {
        '$meta.key': 'x'.repeat(2000),
        other: 'small',
      },
    };

    renderWithContext(<Viewer json={pageJson} onCopyJson={jest.fn()} onExport={jest.fn()} />, {
      showPageInfo: true,
      appData: {
        nextjsRouter: ROUTER.Pages,
        nextjsPagePath: '/special',
        nextjsPageQuery: {},
        nextjsPageAssetPrefix: '',
        pageDataSize: 2100,
        pageDataKeys: 3,
        nextjsPageData: pageJson,
      },
    });

    const regexBtn = screen.getByRole('button', { name: 'Use regular expression' });
    await waitFor(() => {
      expect(regexBtn).toHaveAttribute('aria-pressed', 'true');
    });

    await user.click(screen.getByRole('button', { name: /\$meta\.key/i }));
    expect(regexBtn).toHaveAttribute('aria-pressed', 'false');
    // Should not overwrite persisted preference
    expect(config.setSearchRegex).not.toHaveBeenCalled();
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
  });

  it('should forward AI copy summary result to both ControlBar Tools menu and PageInfo split button', async () => {
    const user = userEvent.setup();
    const onCopyAiSummary = jest.fn();

    renderWithContext(
      <Viewer
        json={{ pageProps: { ok: true } }}
        onCopyJson={jest.fn()}
        onCopyAiSummary={onCopyAiSummary}
        onExport={jest.fn()}
      />,
      {
        showPageInfo: true,
        appData: {
          nextjsRouter: ROUTER.Pages,
          nextjsPagePath: '/summary',
          pageDataSize: 500,
          pageDataKeys: 1,
        },
      }
    );

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /copy ai summary/i }));
    expect(onCopyAiSummary).toHaveBeenCalledTimes(1);
    expect(onCopyAiSummary).toHaveBeenLastCalledWith(
      expect.objectContaining({
        budget: 'balanced',
        markdown: expect.stringContaining('## Data Excerpt'),
        estimatedTokens: expect.any(Number),
      })
    );

    const splitCopyBtn = screen.getByRole('button', { name: /copy ai context/i });
    expect(splitCopyBtn).toHaveTextContent(/~\d+.*tok/);
    await user.click(splitCopyBtn);
    expect(onCopyAiSummary).toHaveBeenCalledTimes(2);
  });

  it('should load persisted aiCopyBudget, persist changes, and apply focusContext across split button and Tools menu', async () => {
    const user = userEvent.setup();
    const onCopyAiSummary = jest.fn();
    config.getAiCopyBudget.mockResolvedValueOnce('compact');

    const json = {
      pageProps: {
        hero: { title: 'Featured Banner', subtitle: 'Sub' },
        hiddenBranch: { secret: 'collapsed-value', count: 2 },
      },
    };

    renderWithContext(
      <Viewer
        json={json}
        expandedPaths={new Set(['pageProps', 'pageProps.hero'])}
        onCopyJson={jest.fn()}
        onCopyAiSummary={onCopyAiSummary}
        onExport={jest.fn()}
      />,
      {
        showPageInfo: true,
        appData: {
          nextjsRouter: ROUTER.Pages,
          nextjsPagePath: '/home',
          pageDataSize: 800,
          pageDataKeys: 2,
          nextjsPageData: json,
        },
      }
    );

    await waitFor(() => {
      expect(config.getAiCopyBudget).toHaveBeenCalledTimes(1);
    });

    await user.click(screen.getByRole('button', { name: /copy ai context/i }));
    expect(onCopyAiSummary).toHaveBeenLastCalledWith(
      expect.objectContaining({
        budget: 'compact',
        markdown: expect.stringContaining('## Data Schema'),
      })
    );

    // Switch budget to balanced and enable focus context (expanded nodes)
    await user.click(screen.getByRole('button', { name: 'AI copy options' }));
    await user.click(screen.getByRole('button', { name: /Balanced · ~2k tok/i }));
    expect(config.setAiCopyBudget).toHaveBeenCalledWith('balanced');

    await user.click(screen.getByRole('checkbox', { name: 'Only expanded nodes' }));

    // Trigger via ControlBar Tools menu to verify shared active budget & focus context
    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /copy ai summary/i }));

    const focusedResult = onCopyAiSummary.mock.calls[onCopyAiSummary.mock.calls.length - 1][0];
    expect(focusedResult.budget).toBe('balanced');
    expect(focusedResult.markdown).toContain('## Focused Data Excerpt');
    expect(focusedResult.markdown).toContain('"Featured Banner"');
    expect(focusedResult.markdown).toContain('"hiddenBranch": "{2 keys}"');
    expect(focusedResult.markdown).not.toContain('collapsed-value');

    // Type an active search and verify focus checkbox switches to "Only search matches"
    const searchInput = screen.getByPlaceholderText('Search keys and values...');
    await user.type(searchInput, 'collapsed-value');
    await waitFor(
      () => {
        expect(screen.getByText('1 / 1')).toBeInTheDocument();
      },
      { timeout: 1500 }
    );

    await user.click(screen.getByRole('button', { name: 'AI copy options' }));
    expect(screen.getByRole('checkbox', { name: 'Only search matches' })).toBeChecked();

    await user.click(screen.getByRole('button', { name: /copy ai context/i }));
    const searchFocusedResult =
      onCopyAiSummary.mock.calls[onCopyAiSummary.mock.calls.length - 1][0];
    expect(searchFocusedResult.markdown).toContain('## Focused Data Excerpt');
    expect(searchFocusedResult.markdown).toContain('"collapsed-value"');
    expect(searchFocusedResult.markdown).toContain('"hero": "{2 keys}"');
  });
});
