import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ControlBar from './ControlBar';
import { Context } from '../context/context';
import { ROUTER, SORT_MODE } from '../../helpers/constants';
import { SetShowSizes, SetSortMode } from '../context/actions';
import { getPinnedTools, getShowSizes, setPinnedTools, setShowSizes } from '../utils/config';

jest.mock('../utils/config', () => {
  const actual = jest.requireActual('../utils/config');
  return {
    ...actual,
    getShowSizes: jest.fn().mockResolvedValue({ sizes: false }),
    setShowSizes: jest.fn(),
    getPinnedTools: jest.fn().mockResolvedValue(['refresh', 'sort', 'sizes']),
    setPinnedTools: jest.fn(),
  };
});

describe('ControlBar Component', () => {
  const mockDispatch = jest.fn();
  const mockContextValue = {
    theme: 'dark',
    showSizes: false,
    showPageInfo: false,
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
    isSearching: false,
  };

  const renderWithContext = (component, contextValue = mockContextValue) =>
    render(<Context.Provider value={[contextValue, mockDispatch]}>{component}</Context.Provider>);

  beforeEach(() => {
    jest.clearAllMocks();
    getShowSizes.mockResolvedValue({ sizes: false });
    getPinnedTools.mockResolvedValue(['refresh', 'sort', 'sizes']);
  });

  it('renders only default pinned tools (Refresh, Sort, Sizes), Tools menu, and Inspector on toolbar', async () => {
    getShowSizes.mockResolvedValueOnce({ sizes: true });
    renderWithContext(
      <ControlBar
        onCopy={jest.fn()}
        onExport={jest.fn()}
        onShowInfo={jest.fn()}
        onRefresh={jest.fn()}
      />
    );

    expect(screen.getByRole('button', { name: /refresh page data/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sort: original/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /show sizes|hide sizes/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /tools menu/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /toggle inspector/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /copy JSON/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /export raw/i })).not.toBeInTheDocument();

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith(SetShowSizes(true));
    });
  });

  it('renders show/hide sizes pinned button and persists preference on click', async () => {
    const user = userEvent.setup();
    const { rerender } = renderWithContext(<ControlBar onCopy={jest.fn()} onExport={jest.fn()} />);

    const showBtn = screen.getByRole('button', { name: /show sizes/i });
    await user.click(showBtn);
    expect(setShowSizes).toHaveBeenCalledWith(true);
    expect(mockDispatch).toHaveBeenCalledWith(SetShowSizes(true));

    rerender(
      <Context.Provider value={[{ ...mockContextValue, showSizes: true }, mockDispatch]}>
        <ControlBar onCopy={jest.fn()} onExport={jest.fn()} />
      </Context.Provider>
    );
    expect(screen.getByRole('button', { name: /hide sizes/i })).toBeInTheDocument();
  });

  it('renders Inspector toggle button for both routers when onShowInfo is provided', async () => {
    const onShowInfo = jest.fn();
    const user = userEvent.setup();

    const { rerender } = renderWithContext(
      <ControlBar onCopy={jest.fn()} onExport={jest.fn()} onShowInfo={onShowInfo} />
    );
    const appInfoButton = screen.getByRole('button', { name: /toggle inspector/i });
    expect(appInfoButton).toHaveAttribute('aria-expanded', 'false');
    await user.click(appInfoButton);
    expect(onShowInfo).toHaveBeenCalledTimes(1);

    const pagesContext = {
      ...mockContextValue,
      showPageInfo: true,
      appData: { ...mockContextValue.appData, nextjsRouter: ROUTER.Pages },
    };
    rerender(
      <Context.Provider value={[pagesContext, mockDispatch]}>
        <ControlBar onCopy={jest.fn()} onExport={jest.fn()} onShowInfo={onShowInfo} />
      </Context.Provider>
    );
    expect(screen.getByRole('button', { name: /toggle inspector/i })).toHaveAttribute(
      'aria-expanded',
      'true'
    );

    rerender(
      <Context.Provider value={[pagesContext, mockDispatch]}>
        <ControlBar onCopy={jest.fn()} onExport={jest.fn()} />
      </Context.Provider>
    );
    expect(screen.queryByRole('button', { name: /toggle inspector/i })).not.toBeInTheDocument();
  });

  it('opens Tools menu and executes tree, copy, export, and refresh actions', async () => {
    const user = userEvent.setup();
    const onCollapseAll = jest.fn();
    const onExpandAll = jest.fn();
    const onCopy = jest.fn();
    const onExport = jest.fn();
    const onRefresh = jest.fn();

    renderWithContext(
      <ControlBar
        onCopy={onCopy}
        onExport={onExport}
        onCollapseAll={onCollapseAll}
        onExpandAll={onExpandAll}
        onRefresh={onRefresh}
      />
    );

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    expect(screen.getByRole('menu', { name: 'Tools' })).toBeInTheDocument();

    await user.click(screen.getByRole('menuitem', { name: /refresh page data/i }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /collapse all/i }));
    expect(onCollapseAll).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /expand all/i }));
    expect(onExpandAll).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /copy JSON/i }));
    expect(onCopy).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /export raw/i }));
    expect(onExport).toHaveBeenCalledWith(0);

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /export formatted JSON/i }));
    expect(onExport).toHaveBeenCalledWith(2);
  });

  it('disables collapse/expand while searching and disables refresh while refreshing', async () => {
    const user = userEvent.setup();
    renderWithContext(
      <ControlBar onCopy={jest.fn()} onExport={jest.fn()} onRefresh={jest.fn()} isRefreshing />,
      { ...mockContextValue, isSearching: true }
    );

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    expect(screen.getByRole('menuitem', { name: /collapse all/i })).toBeDisabled();
    expect(screen.getByRole('menuitem', { name: /expand all/i })).toBeDisabled();
    expect(screen.getByRole('menuitem', { name: /refresh page data/i })).toBeDisabled();
  });

  it('pins and unpins tree tools from Tools menu, omits pin buttons for export tools, and persists pinnedTools', async () => {
    const user = userEvent.setup();
    renderWithContext(<ControlBar onCopy={jest.fn()} onExport={jest.fn()} onRefresh={jest.fn()} />);

    await user.click(screen.getByRole('button', { name: /tools menu/i }));

    // Export tools must not expose pin buttons
    expect(
      screen.queryByRole('button', { name: /pin copy full json to toolbar/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /pin export raw/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /pin export formatted/i })).not.toBeInTheDocument();

    // Pin Expand all (tree tool)
    const pinExpand = screen.getByRole('button', { name: /pin expand all to toolbar/i });
    expect(pinExpand).toHaveAttribute('aria-pressed', 'false');
    await user.click(pinExpand);

    expect(setPinnedTools).toHaveBeenCalledWith(['refresh', 'sort', 'sizes', 'expand']);
    expect(screen.getByRole('button', { name: /^expand all$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /unpin expand all from toolbar/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    // Unpin Show byte sizes
    await user.click(screen.getByRole('button', { name: /unpin show byte sizes from toolbar/i }));
    expect(setPinnedTools).toHaveBeenLastCalledWith(['refresh', 'sort', 'expand']);
    expect(screen.queryByRole('button', { name: /show sizes/i })).not.toBeInTheDocument();
  });

  it('loads custom pinned tree tools from storage on mount and strips legacy export IDs', async () => {
    getPinnedTools.mockResolvedValueOnce(['refresh', 'copy', 'collapse', 'exportRaw']);
    renderWithContext(<ControlBar onCopy={jest.fn()} onExport={jest.fn()} onRefresh={jest.fn()} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /refresh page data/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /collapse all/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /copy JSON/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /export raw/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sort: original/i })).not.toBeInTheDocument();
  });

  it('cycles sort mode from original -> size -> alpha -> original', async () => {
    const user = userEvent.setup();
    const { rerender } = renderWithContext(<ControlBar onCopy={jest.fn()} onExport={jest.fn()} />, {
      ...mockContextValue,
      sortMode: SORT_MODE.ORIGINAL,
    });

    await user.click(screen.getByRole('button', { name: /sort: original/i }));
    expect(mockDispatch).toHaveBeenCalledWith(SetSortMode(SORT_MODE.SIZE));

    rerender(
      <Context.Provider value={[{ ...mockContextValue, sortMode: SORT_MODE.SIZE }, mockDispatch]}>
        <ControlBar onCopy={jest.fn()} onExport={jest.fn()} />
      </Context.Provider>
    );
    await user.click(screen.getByRole('button', { name: /sort: largest first/i }));
    expect(mockDispatch).toHaveBeenCalledWith(SetSortMode(SORT_MODE.ALPHA));

    rerender(
      <Context.Provider value={[{ ...mockContextValue, sortMode: SORT_MODE.ALPHA }, mockDispatch]}>
        <ControlBar onCopy={jest.fn()} onExport={jest.fn()} />
      </Context.Provider>
    );
    await user.click(screen.getByRole('button', { name: /sort: a-z/i }));
    expect(mockDispatch).toHaveBeenCalledWith(SetSortMode(SORT_MODE.ORIGINAL));
  });

  it('renders Copy AI summary (.md) right after Copy full JSON without a pin button when onCopyAiSummary is provided', async () => {
    const user = userEvent.setup();
    const onCopyAiSummary = jest.fn();

    const { rerender } = renderWithContext(
      <ControlBar onCopy={jest.fn()} onExport={jest.fn()} onCopyAiSummary={onCopyAiSummary} />
    );

    await user.click(screen.getByRole('button', { name: /tools menu/i }));

    const menuItems = screen.getAllByRole('menuitem');
    const copyIndex = menuItems.findIndex((el) => /copy full json/i.test(el.textContent));
    const copyAiIndex = menuItems.findIndex((el) =>
      /copy ai summary \(\.md\)/i.test(el.textContent)
    );
    expect(copyIndex).toBeGreaterThanOrEqual(0);
    expect(copyAiIndex).toBe(copyIndex + 1);

    expect(screen.queryByRole('button', { name: /pin copy ai summary/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('menuitem', { name: /copy ai summary/i }));
    expect(onCopyAiSummary).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    rerender(
      <Context.Provider value={[mockContextValue, mockDispatch]}>
        <ControlBar onCopy={jest.fn()} onExport={jest.fn()} />
      </Context.Provider>
    );

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    expect(screen.queryByRole('menuitem', { name: /copy ai summary/i })).not.toBeInTheDocument();
  });

  it('highlights pinned Refresh button, updates tooltip, renders clickable mini callout, and shows New badge when hasNewData is true', async () => {
    const user = userEvent.setup();
    const onRefresh = jest.fn();

    const { rerender } = renderWithContext(
      <ControlBar
        onCopy={jest.fn()}
        onExport={jest.fn()}
        onRefresh={onRefresh}
        hasNewData={false}
      />
    );

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /refresh page data/i })).not.toHaveAttribute(
      'data-stale'
    );

    rerender(
      <Context.Provider value={[mockContextValue, mockDispatch]}>
        <ControlBar onCopy={jest.fn()} onExport={jest.fn()} onRefresh={onRefresh} hasNewData />
      </Context.Provider>
    );

    const refreshBtn = screen.getByRole('button', { name: /refresh page data/i });
    expect(refreshBtn).toHaveAttribute('data-stale', 'true');
    expect(refreshBtn.querySelector('[data-stale-indicator="true"]')).toBeInTheDocument();
    expect(screen.getByText('New data available — click to refresh')).toBeInTheDocument();

    const statusCallout = screen.getByRole('status');
    expect(statusCallout).toHaveAttribute('data-anchor', 'refresh');
    expect(statusCallout).toHaveTextContent('New data available');
    await user.click(screen.getByRole('button', { name: /new data available/i }));
    expect(onRefresh).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /tools menu/i }));
    const refreshItem = screen.getByRole('menuitem', { name: /refresh page data/i });
    expect(refreshItem).toHaveTextContent('New');
    expect(refreshItem).toHaveAttribute('title', 'New data available — click to refresh');

    // While refreshing, stale highlight and mini callout disappear
    rerender(
      <Context.Provider value={[mockContextValue, mockDispatch]}>
        <ControlBar
          onCopy={jest.fn()}
          onExport={jest.fn()}
          onRefresh={onRefresh}
          hasNewData
          isRefreshing
        />
      </Context.Provider>
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /refresh page data/i })).not.toHaveAttribute(
      'data-stale'
    );
  });

  it('anchors New data available callout below Tools button when Refresh is unpinned', async () => {
    const user = userEvent.setup();
    const onRefresh = jest.fn();
    getPinnedTools.mockResolvedValueOnce(['sort', 'sizes']);

    renderWithContext(
      <ControlBar onCopy={jest.fn()} onExport={jest.fn()} onRefresh={onRefresh} hasNewData />
    );

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /refresh page data/i })).not.toBeInTheDocument();
    });

    const toolsButton = screen.getByRole('button', { name: /tools menu/i });
    expect(toolsButton.querySelector('[data-stale-indicator="true"]')).toBeInTheDocument();

    const statusCallout = screen.getByRole('status');
    expect(statusCallout).toHaveTextContent('New data available');
    expect(statusCallout).toHaveAttribute('data-anchor', 'tools');

    await user.click(screen.getByRole('button', { name: /new data available/i }));
    expect(onRefresh).toHaveBeenCalledTimes(1);

    // Opening Tools menu hides floating callout so it does not overlap menu, while showing New badge
    await user.click(toolsButton);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /refresh page data/i })).toHaveTextContent('New');
  });
});
