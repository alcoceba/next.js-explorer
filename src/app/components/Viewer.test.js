import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Viewer from './Viewer';
import { Context } from '../context/context';
import { ROUTER } from '../../helpers/constants';
import { SetIsSearching } from '../context/actions';
import * as config from '../utils/config';

jest.mock('../utils/config', () => {
  const actual = jest.requireActual('../utils/config');
  return {
    ...actual,
    getShowSizes: jest.fn().mockResolvedValue({ sizes: false }),
    setShowSizes: jest.fn(),
    getInspectorWidth: jest.fn().mockResolvedValue({}),
    setInspectorWidth: jest.fn(),
    getPinnedTools: jest.fn().mockResolvedValue(['refresh']),
    setPinnedTools: jest.fn(),
    getSearchRegex: jest.fn().mockResolvedValue({ searchRegex: false }),
    setSearchRegex: jest.fn().mockResolvedValue(),
    getAiCopyBudget: jest.fn().mockResolvedValue('balanced'),
    setAiCopyBudget: jest.fn().mockResolvedValue(),
    getInspectorTab: jest.fn().mockResolvedValue('inspector'),
    setInspectorTab: jest.fn().mockResolvedValue('inspector'),
    getSidebarTabs: jest.fn().mockResolvedValue({
      order: ['inspector', 'tree', 'audit', 'diff', 'network'],
      hidden: [],
    }),
    setSidebarTabs: jest.fn().mockResolvedValue({
      order: ['inspector', 'tree', 'audit', 'diff', 'network'],
      hidden: [],
    }),
  };
});

const renderWithContext = (component, contextValue = {}, mockDispatch = jest.fn()) => {
  const defaultContext = {
    theme: 'dark',
    showSizes: false,
    isCollapsed: false,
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
    config.getInspectorWidth.mockResolvedValue({});
    config.getPinnedTools.mockResolvedValue(['refresh']);
    config.getSearchRegex.mockResolvedValue({ searchRegex: false });
    config.setSearchRegex.mockClear();
    config.getAiCopyBudget.mockResolvedValue('balanced');
    config.setAiCopyBudget.mockClear();
    config.getInspectorTab.mockResolvedValue('inspector');
    config.setInspectorTab.mockResolvedValue('inspector');
    config.getSidebarTabs.mockResolvedValue({
      order: ['inspector', 'tree', 'audit', 'diff', 'network'],
      hidden: [],
    });
    config.setSidebarTabs.mockResolvedValue({
      order: ['inspector', 'tree', 'audit', 'diff', 'network'],
      hidden: [],
    });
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

    const searchInput = screen.getByPlaceholderText(
      'Search keys, values, or path (e.g. "model price")...'
    );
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

    const searchInput = screen.getByPlaceholderText(
      'Search keys, values, or path (e.g. "model price")...'
    );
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

    const searchInput = screen.getByPlaceholderText(
      'Search keys, values, or path (e.g. "model price")...'
    );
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

    const searchInput = screen.getByPlaceholderText(
      'Search keys, values, or path (e.g. "model price")...'
    );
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

  it('should always render Page Inspector drawer without toggle or close buttons on Pages Router', async () => {
    const user = userEvent.setup();
    renderWithContext(
      <Viewer json={{ pageProps: { ok: true } }} onCopyJson={jest.fn()} onExport={jest.fn()} />,
      {
        appData: {
          nextjsRouter: ROUTER.Pages,
          nextjsPagePath: '/products',
          nextjsPageQuery: { id: '42' },
          nextjsPageAssetPrefix: '/static',
          pageDataSize: 2000,
          pageDataKeys: 3,
        },
      }
    );

    expect(screen.queryByRole('button', { name: /toggle inspector/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /close inspector/i })).not.toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Page Inspector' })).toBeInTheDocument();
    expect(screen.getByText('/products')).toBeInTheDocument();
    expect(screen.getByText('{"id":"42"}')).toBeInTheDocument();
    expect(screen.getByText('/static')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.getByRole('complementary', { name: 'Page Inspector' })).toBeInTheDocument();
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

    const searchInput = screen.getByPlaceholderText(
      'Search keys, values, or path (e.g. "model price")...'
    );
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

    const searchInput = screen.getByPlaceholderText(
      'Search keys, values, or path (e.g. "model price")...'
    );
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

  it('should ignore Ctrl+Shift+K and focus/select input on Meta+K', async () => {
    const user = userEvent.setup();
    renderWithContext(
      <Viewer json={{ alpha: 'one', beta: 'two' }} onCopyJson={jest.fn()} onExport={jest.fn()} />
    );

    const searchInput = screen.getByPlaceholderText(
      'Search keys, values, or path (e.g. "model price")...'
    );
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

  it('should focus search on Ctrl+K and / and clear search directly on Escape while keeping Inspector open', async () => {
    const user = userEvent.setup();
    renderWithContext(
      <Viewer json={{ alpha: 'one', beta: 'two' }} onCopyJson={jest.fn()} onExport={jest.fn()} />,
      {
        appData: {
          nextjsRouter: ROUTER.Pages,
          nextjsPagePath: '/test',
          nextjsPageQuery: {},
          nextjsPageAssetPrefix: '',
          pageDataSize: 100,
          pageDataKeys: 2,
        },
      }
    );

    const searchInput = screen.getByPlaceholderText(
      'Search keys, values, or path (e.g. "model price")...'
    );
    expect(searchInput).not.toHaveFocus();
    expect(screen.getByRole('complementary', { name: 'Page Inspector' })).toBeInTheDocument();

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

    // Pressing Escape clears search immediately without closing the permanent Inspector
    await user.keyboard('{Escape}');
    expect(searchInput).toHaveValue('');
    expect(screen.getByRole('complementary', { name: 'Page Inspector' })).toBeInTheDocument();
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

    const flightToggle = screen.getByRole('radiogroup', { name: 'Flight view mode' });
    expect(within(flightToggle).getByText('Raw Flight')).toBeInTheDocument();
    expect(within(flightToggle).getByText('Resolved')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'About Raw Flight and Resolved views' })
    ).not.toBeInTheDocument();

    await user.click(within(flightToggle).getByText('Resolved'));
    expect(onFlightViewModeChange).toHaveBeenCalledWith('resolved');

    rerender(
      <Context.Provider
        value={[
          {
            theme: 'dark',
            showSizes: false,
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

  it('should jump directly to the hotspot property in the tree without polluting search', async () => {
    const user = userEvent.setup();
    const pageJson = {
      pageProps: {
        title: 'Heavy',
        largePayload: 'x'.repeat(2000),
      },
    };

    renderWithContext(<Viewer json={pageJson} onCopyJson={jest.fn()} onExport={jest.fn()} />, {
      appData: {
        nextjsRouter: ROUTER.Pages,
        nextjsPagePath: '/heavy',
        nextjsPageQuery: {},
        nextjsPageAssetPrefix: '',
        pageDataSize: 2100,
        pageDataKeys: 3,
        nextjsPageData: pageJson,
      },
    });

    await user.click(screen.getByRole('tab', { name: 'Tree' }));
    await user.click(screen.getByRole('button', { name: /pageProps\.largePayload/i }));
    expect(screen.getByRole('complementary', { name: 'Page Inspector' })).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText('Search keys, values, or path (e.g. "model price")...')
    ).toHaveValue('');
    const breadcrumb = screen.getByRole('navigation', { name: 'JSON path breadcrumb' });
    expect(within(breadcrumb).getByText('largePayload')).toBeInTheDocument();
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

    const searchInput = screen.getByPlaceholderText(
      'Search keys, values, or path (e.g. "model price")...'
    );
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

  it('should load persisted inspectorWidth on mount and persist resized width via drag, keyboard, and double-click', async () => {
    const user = userEvent.setup();
    const originalInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1280,
    });
    config.getInspectorWidth.mockResolvedValueOnce({ inspectorWidth: 460 });

    try {
      renderWithContext(
        <Viewer json={{ alpha: 'beta' }} onCopyJson={jest.fn()} onExport={jest.fn()} />
      );

      const aside = screen.getByRole('complementary', { name: 'RSC Inspector' });
      const handle = screen.getByRole('separator', { name: 'Resize inspector panel' });

      await waitFor(() => {
        expect(config.getInspectorWidth).toHaveBeenCalledTimes(1);
        expect(aside).toHaveStyle('--drawer-width: 460px');
      });

      // Drag left by 40px -> 500px
      fireEvent.mouseDown(handle, { button: 0, clientX: 800 });
      fireEvent.mouseMove(window, { clientX: 760 });
      expect(aside).toHaveStyle('--drawer-width: 500px');
      expect(config.setInspectorWidth).not.toHaveBeenCalled();

      fireEvent.mouseUp(window);
      expect(config.setInspectorWidth).toHaveBeenCalledWith(500);

      // Keyboard ArrowRight narrows by 16px -> 484px
      handle.focus();
      await user.keyboard('{ArrowRight}');
      expect(aside).toHaveStyle('--drawer-width: 484px');
      expect(config.setInspectorWidth).toHaveBeenLastCalledWith(484);

      // Double-click resets to default 420px
      fireEvent.doubleClick(handle);
      expect(aside).toHaveStyle('--drawer-width: 420px');
      expect(config.setInspectorWidth).toHaveBeenLastCalledWith(420);
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: originalInnerWidth,
      });
    }
  });

  it('should not overwrite a user-resized inspector width when async storage load finishes later', async () => {
    let resolveStoredWidth;
    config.getInspectorWidth.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveStoredWidth = resolve;
      })
    );

    renderWithContext(
      <Viewer json={{ alpha: 'beta' }} onCopyJson={jest.fn()} onExport={jest.fn()} />
    );

    const aside = screen.getByRole('complementary', { name: 'RSC Inspector' });
    const handle = screen.getByRole('separator', { name: 'Resize inspector panel' });
    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    expect(aside).toHaveStyle('--drawer-width: 436px');

    resolveStoredWidth({ inspectorWidth: 500 });
    await waitFor(() => {
      expect(config.getInspectorWidth).toHaveBeenCalledTimes(1);
    });
    expect(aside).toHaveStyle('--drawer-width: 436px');
  });

  it('should jump directly to the exact chunk row when clicking an App Router Largest Chunks hotspot', async () => {
    const user = userEvent.setup();
    const chunks = [
      { type: 'Symbol', key: '0', value: '$Sreact.fragment' },
      { type: 'Data', key: 'b2', content: { payload: 'x'.repeat(2000) } },
    ];

    renderWithContext(
      <Viewer json={chunks} onCopyJson={jest.fn()} onExport={jest.fn()} flightViewMode="raw" />,
      {
        appData: {
          nextjsRouter: ROUTER.App,
          nextjsPageData: chunks,
        },
      }
    );

    await user.click(screen.getByRole('tab', { name: 'Tree' }));
    await user.click(screen.getByRole('button', { name: /Chunk #b2 \(Data\)/i }));
    expect(
      screen.getByPlaceholderText('Search keys, values, or path (e.g. "model price")...')
    ).toHaveValue('');
    const breadcrumb = screen.getByRole('navigation', { name: 'JSON path breadcrumb' });
    expect(within(breadcrumb).getByText('[1]')).toBeInTheDocument();
  });

  it('should expand all ancestors and jump directly to deeply drilled-down chunk children in the JSON tree', async () => {
    const user = userEvent.setup();
    const chunks = [
      { type: 'Symbol', key: '0', value: '$Sreact.fragment' },
      {
        type: 'Data',
        key: 'b2',
        content: {
          items: [{ title: 'Deep Payload Value', payload: 'x'.repeat(2000) }],
        },
      },
    ];

    renderWithContext(
      <Viewer json={chunks} onCopyJson={jest.fn()} onExport={jest.fn()} flightViewMode="raw" />,
      {
        appData: {
          nextjsRouter: ROUTER.App,
          nextjsPageData: chunks,
        },
      }
    );

    // Open Tree Inspector tab and drill Chunk #b2 -> items -> [0] -> payload
    await user.click(screen.getByRole('tab', { name: 'Tree' }));
    await user.click(screen.getByRole('button', { name: /Chunk #b2 \(Data\)/i }));
    await user.click(screen.getByRole('button', { name: /items/i }));
    await user.click(screen.getByRole('button', { name: /\[0\]/ }));
    await user.click(screen.getByRole('button', { name: /payload/i }));

    const breadcrumb = screen.getByRole('navigation', { name: 'JSON path breadcrumb' });
    expect(within(breadcrumb).getByText('[1]')).toBeInTheDocument();
    expect(within(breadcrumb).getByText('content')).toBeInTheDocument();
    expect(within(breadcrumb).getByText('items')).toBeInTheDocument();
    expect(within(breadcrumb).getByText('[0]')).toBeInTheDocument();
    expect(within(breadcrumb).getByText('payload')).toBeInTheDocument();
  });

  it('should switch to Raw Flight and jump directly when clicking an inlined App Router chunk from Resolved view', async () => {
    const user = userEvent.setup();
    const onFlightViewModeChange = jest.fn();
    const chunks = [
      { type: 'Data', key: '0', content: { nested: '$b2' } },
      { type: 'Data', key: 'b2', content: { payload: 'x'.repeat(2000) } },
    ];

    renderWithContext(
      <Viewer
        json={{ 0: { nested: { payload: 'x'.repeat(2000) } } }}
        onCopyJson={jest.fn()}
        onExport={jest.fn()}
        flightViewMode="resolved"
        onFlightViewModeChange={onFlightViewModeChange}
      />,
      {
        appData: {
          nextjsRouter: ROUTER.App,
          nextjsPageData: chunks,
        },
      }
    );

    await user.click(screen.getByRole('tab', { name: 'Tree' }));
    await user.click(screen.getByRole('button', { name: /Chunk #b2 \(Data\)/i }));
    expect(onFlightViewModeChange).toHaveBeenCalledWith('raw');
    expect(
      screen.getByPlaceholderText('Search keys, values, or path (e.g. "model price")...')
    ).toHaveValue('');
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
    expect(
      screen.getByPlaceholderText('Search keys, values, or path (e.g. "model price")...')
    ).toBeInTheDocument();

    await user.click(regexBtn);
    expect(regexBtn).toHaveAttribute('aria-pressed', 'true');
    expect(config.setSearchRegex).toHaveBeenCalledWith(true);

    // Switch scope to Values and search with uppercase \D+ class
    await user.click(screen.getByRole('button', { name: /search scope: all/i }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Values' }));

    const searchInput = screen.getByPlaceholderText('Search with regex (e.g. ^user_\\d+)...');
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

  it('should load persisted regex preference on mount and preserve it when jumping directly to a hotspot with metacharacters', async () => {
    const user = userEvent.setup();
    config.getSearchRegex.mockResolvedValueOnce({ searchRegex: true });

    const pageJson = {
      pageProps: {
        '$meta.key': 'x'.repeat(2000),
        other: 'small',
      },
    };

    renderWithContext(<Viewer json={pageJson} onCopyJson={jest.fn()} onExport={jest.fn()} />, {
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

    await user.click(screen.getByRole('tab', { name: 'Tree' }));
    await user.click(screen.getByRole('button', { name: /\$meta\.key/i }));
    expect(regexBtn).toHaveAttribute('aria-pressed', 'true');
    expect(config.setSearchRegex).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText('Search with regex (e.g. ^user_\\d+)...')).toHaveValue('');
    const breadcrumb = screen.getByRole('navigation', { name: 'JSON path breadcrumb' });
    expect(within(breadcrumb).getByText('$meta.key')).toBeInTheDocument();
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
    const searchInput = screen.getByPlaceholderText(
      'Search keys, values, or path (e.g. "model price")...'
    );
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

  it('should switch between Inspector, Audit, Diff, and Network tabs on App Router, invoke onOpenGuide, and support keyboard navigation', async () => {
    const user = userEvent.setup();
    const onOpenGuide = jest.fn();
    const chunks = [
      { type: 'Data', key: '1', content: { title: 'Home' } },
      { type: 'Instance', key: '2', content: ['./components/Hero.js', ['c1'], 'default'] },
    ];

    renderWithContext(
      <Viewer
        json={chunks}
        onCopyJson={jest.fn()}
        onExport={jest.fn()}
        flightViewMode="raw"
        onOpenGuide={onOpenGuide}
      />,
      {
        appData: {
          nextjsRouter: ROUTER.App,
          nextjsPageData: chunks,
          insights: {
            env: 'production',
            buildId: 'app-123',
            features: { images: 1, fonts: 0, scripts: 0 },
            serverTiming: [],
          },
        },
      }
    );

    const tablist = screen.getByRole('tablist', { name: 'Inspector views' });
    const inspectorTab = within(tablist).getByRole('tab', { name: 'Inspector' });
    const treeTab = within(tablist).getByRole('tab', { name: 'Tree' });
    const auditTab = within(tablist).getByRole('tab', { name: /^Audit$/i });
    const diffTab = within(tablist).getByRole('tab', { name: /^Diff/i });
    const networkTab = within(tablist).getByRole('tab', { name: /^Network/i });

    expect(within(tablist).queryByRole('tab', { name: 'Guide' })).not.toBeInTheDocument();
    expect(inspectorTab).toHaveAttribute('aria-selected', 'true');
    expect(treeTab).toHaveAttribute('aria-selected', 'false');
    expect(auditTab).toHaveAttribute('aria-selected', 'false');
    expect(diffTab).toHaveAttribute('aria-selected', 'false');
    expect(networkTab).toHaveAttribute('aria-selected', 'false');
    expect(inspectorTab).toHaveAttribute('title', 'Inspector');
    expect(treeTab).toHaveAttribute('title', 'Tree Inspector');
    expect(auditTab).toHaveAttribute('title', 'Payload Audit');
    expect(diffTab).toHaveAttribute('title', 'Snapshot Diff');
    expect(networkTab).toHaveAttribute('title', 'Network Resources');
    [inspectorTab, treeTab, auditTab, diffTab, networkTab].forEach((tab) => {
      const icon = tab.querySelector('svg[width="13"][height="13"]');
      expect(icon).toBeInTheDocument();
      expect(icon).toHaveAttribute('aria-hidden', 'true');
    });
    expect(auditTab.querySelector('[data-tone="ok"]')).toBeInTheDocument();
    expect(screen.getByRole('tabpanel', { name: 'RSC Inspector' })).toBeInTheDocument();

    // Clicking contextual ? on Chunk Breakdown invokes onOpenGuide with section id
    await user.click(screen.getByRole('button', { name: 'Learn about Chunk Breakdown' }));
    expect(onOpenGuide).toHaveBeenCalledWith('guide-chunks');

    // Keyboard End jumps to Network, ArrowLeft moves Network -> Diff -> Audit -> Tree -> Inspector, Home jumps to Inspector
    inspectorTab.focus();
    await user.keyboard('{End}');
    expect(networkTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Network' })).toBeInTheDocument();

    await user.keyboard('{ArrowLeft}');
    expect(diffTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Diff' })).toBeInTheDocument();

    await user.keyboard('{ArrowLeft}');
    expect(auditTab).toHaveAttribute('aria-selected', 'true');
    const auditPanel = screen.getByRole('tabpanel', { name: 'Audit' });
    expect(within(auditPanel).getByText('10 / 10 checks passed')).toBeInTheDocument();

    await user.keyboard('{ArrowLeft}');
    expect(treeTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Tree Inspector' })).toBeInTheDocument();

    await user.keyboard('{ArrowLeft}');
    expect(inspectorTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'RSC Inspector' })).toBeInTheDocument();

    await user.keyboard('{End}');
    expect(networkTab).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Home}');
    expect(inspectorTab).toHaveAttribute('aria-selected', 'true');
  });

  it('should show severity badge on Audit tab, render AuditPanel findings, jump to hotspot, and call onOpenGuide from Audit help', async () => {
    const user = userEvent.setup();
    const onOpenGuide = jest.fn();
    const pageJson = {
      pageProps: {
        heroImg: `data:image/png;base64,${'A'.repeat(35000)}`,
        title: 'Dashboard',
        pad1: 'a'.repeat(9000),
        pad2: 'b'.repeat(9000),
        pad3: 'c'.repeat(9000),
        pad4: 'd'.repeat(9000),
      },
    };

    renderWithContext(
      <Viewer
        json={pageJson}
        onCopyJson={jest.fn()}
        onExport={jest.fn()}
        onOpenGuide={onOpenGuide}
      />,
      {
        appData: {
          nextjsRouter: ROUTER.Pages,
          nextjsPagePath: '/dashboard',
          nextjsPageQuery: {},
          nextjsPageAssetPrefix: '',
          pageDataSize: 75000,
          pageDataKeys: 6,
          nextjsPageData: pageJson,
          pageUrl: 'https://staging.example.com/dashboard',
          insights: { env: 'development' },
        },
      }
    );

    const tablist = screen.getByRole('tablist', { name: 'Inspector views' });
    const auditTab = within(tablist).getByRole('tab', { name: /Audit/i });
    const badge = auditTab.querySelector('[data-tone="critical"]');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('2');

    await user.click(auditTab);
    const auditPanel = screen.getByRole('tabpanel', { name: 'Audit' });
    expect(within(auditPanel).getByText('6 / 8 checks passed')).toBeInTheDocument();
    expect(within(auditPanel).getByText('Inline Base64 image')).toBeInTheDocument();
    expect(within(auditPanel).getByText('Development mode on non-local host')).toBeInTheDocument();

    // Click finding hotspot to jump directly to heroImg in tree
    await user.click(within(auditPanel).getByRole('button', { name: /Inline Base64 image/i }));
    const breadcrumb = screen.getByRole('navigation', { name: 'JSON path breadcrumb' });
    expect(within(breadcrumb).getByText('heroImg')).toBeInTheDocument();

    // Click ? help button inside Audit tab to invoke onOpenGuide('guide-audit')
    await user.click(within(auditPanel).getByRole('button', { name: 'Learn about Payload Audit' }));
    expect(onOpenGuide).toHaveBeenCalledWith('guide-audit');
  });

  it('should render Diff tab with change badge & hotspot jump and Network tab with resource waterfall', async () => {
    const user = userEvent.setup();
    const onPinBaseline = jest.fn();
    const onClearBaseline = jest.fn();

    const currentJson = {
      pageProps: {
        title: 'Updated Title',
        addedSection: { count: 42 },
      },
    };
    const baselineSnapshot = {
      router: ROUTER.Pages,
      data: { pageProps: { title: 'Old Title' } },
      size: 60,
      label: 'Previous refresh',
      timestamp: 1700000000000,
      url: 'https://example.com/dashboard',
      isPinned: false,
    };
    const resources = {
      totalCount: 2,
      totalTransferBytes: 4200,
      totalDecodedBytes: 12000,
      cachedCount: 1,
      slowCount: 1,
      maxEndTime: 780,
      entries: [
        {
          id: 'res-1',
          url: 'https://example.com/_next/static/chunks/main.js',
          pathname: '/_next/static/chunks/main.js',
          category: 'next-chunk',
          initiatorType: 'script',
          startTime: 20,
          duration: 35,
          ttfb: 0,
          transferSize: 0,
          decodedBodySize: 8000,
          cacheStatus: 'cached',
          protocol: 'h2',
          isSlow: false,
        },
        {
          id: 'res-2',
          url: 'https://example.com/api/metrics',
          pathname: '/api/metrics',
          category: 'fetch',
          initiatorType: 'fetch',
          startTime: 120,
          duration: 660,
          ttfb: 410,
          transferSize: 4200,
          decodedBodySize: 4000,
          cacheStatus: 'network',
          protocol: 'h2',
          isSlow: true,
        },
      ],
    };

    renderWithContext(
      <Viewer
        json={currentJson}
        onCopyJson={jest.fn()}
        onExport={jest.fn()}
        baselineSnapshot={baselineSnapshot}
        currentSnapshotMeta={{ timestamp: 1700000050000, url: 'https://example.com/dashboard' }}
        onPinBaseline={onPinBaseline}
        onClearBaseline={onClearBaseline}
      />,
      {
        appData: {
          nextjsRouter: ROUTER.Pages,
          nextjsPagePath: '/dashboard',
          pageDataSize: 120,
          pageDataKeys: 2,
          nextjsPageData: currentJson,
          resources,
        },
      }
    );

    const tablist = screen.getByRole('tablist', { name: 'Inspector views' });
    const diffTab = within(tablist).getByRole('tab', { name: /^Diff/i });
    const networkTab = within(tablist).getByRole('tab', { name: /^Network/i });

    expect(diffTab.querySelector('[data-tone]')).toHaveTextContent('2');
    expect(networkTab.querySelector('[data-tone="warn"]')).toHaveTextContent('1');

    // Open Diff tab and click an added hotspot to jump in tree
    await user.click(diffTab);
    const diffPanel = screen.getByRole('tabpanel', { name: 'Diff' });
    expect(within(diffPanel).getByText('Previous refresh')).toBeInTheDocument();
    await user.click(within(diffPanel).getByRole('button', { name: /addedSection/i }));
    const breadcrumb = screen.getByRole('navigation', { name: 'JSON path breadcrumb' });
    expect(within(breadcrumb).getByText('addedSection')).toBeInTheDocument();

    // Open Network tab and verify waterfall rows
    await user.click(networkTab);
    const networkPanel = screen.getByRole('tabpanel', { name: 'Network' });
    expect(within(networkPanel).getByText('/_next/static/chunks/main.js')).toBeInTheDocument();
    expect(within(networkPanel).getByText('/api/metrics')).toBeInTheDocument();
  });

  it('should remember the last active sidebar tab and support reordering, hiding, and resetting tabs', async () => {
    const user = userEvent.setup();
    config.getInspectorTab.mockResolvedValueOnce('tree');
    config.getSidebarTabs.mockResolvedValueOnce({
      order: ['tree', 'inspector', 'audit', 'diff', 'network'],
      hidden: ['diff'],
    });

    const pageJson = {
      pageProps: {
        hero: 'x'.repeat(2000),
      },
    };

    renderWithContext(<Viewer json={pageJson} onCopyJson={jest.fn()} onExport={jest.fn()} />, {
      appData: {
        nextjsRouter: ROUTER.Pages,
        nextjsPagePath: '/home',
        pageDataSize: 2100,
        pageDataKeys: 1,
        nextjsPageData: pageJson,
      },
    });

    const tablist = screen.getByRole('tablist', { name: 'Inspector views' });

    await waitFor(() => {
      const renderedTabIds = within(tablist)
        .getAllByRole('tab')
        .map((tab) => tab.id);
      expect(renderedTabIds).toEqual(['tree-tab', 'inspector-tab', 'audit-tab', 'network-tab']);
    });

    expect(within(tablist).getByRole('tab', { name: 'Tree' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByRole('tabpanel', { name: 'Tree Inspector' })).toBeInTheDocument();

    // Clicking another tab persists it
    await user.click(within(tablist).getByRole('tab', { name: /^Audit/i }));
    expect(config.setInspectorTab).toHaveBeenCalledWith('audit');

    // Open Customize sidebar tabs popover
    await user.click(screen.getByRole('button', { name: 'Customize sidebar tabs' }));
    const dialog = screen.getByRole('dialog', { name: 'Customize sidebar tabs' });
    expect(dialog).toBeInTheDocument();

    // Move Inspector up above Tree
    await user.click(within(dialog).getByRole('button', { name: 'Move Inspector up' }));
    expect(config.setSidebarTabs).toHaveBeenLastCalledWith({
      order: ['inspector', 'tree', 'audit', 'diff', 'network'],
      hidden: ['diff'],
    });

    // Hiding the currently active tab (Audit) switches automatically to the first visible tab (Inspector)
    await user.click(within(dialog).getByRole('checkbox', { name: 'Show Audit tab' }));
    expect(within(tablist).queryByRole('tab', { name: /^Audit/i })).not.toBeInTheDocument();
    expect(within(tablist).getByRole('tab', { name: 'Inspector' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(config.setInspectorTab).toHaveBeenLastCalledWith('inspector');

    // Reset restores all 5 tabs in default order
    await user.click(within(dialog).getByRole('button', { name: 'Reset' }));
    expect(config.setSidebarTabs).toHaveBeenLastCalledWith({
      order: ['inspector', 'tree', 'audit', 'diff', 'network'],
      hidden: [],
    });
    expect(
      within(tablist)
        .getAllByRole('tab')
        .map((tab) => tab.id)
    ).toEqual(['inspector-tab', 'tree-tab', 'audit-tab', 'diff-tab', 'network-tab']);
  });
});
