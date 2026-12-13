import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ControlBar from './ControlBar';
import { Context } from '../context/context';
import { ROUTER, SORT_MODE } from '../../helpers/constants';
import { SetShowSizes, SetSortMode } from '../context/actions';
import { getShowSizes, setShowSizes } from '../utils/config';

jest.mock('../utils/config', () => ({
  getShowSizes: jest.fn().mockResolvedValue({ sizes: true }),
  setShowSizes: jest.fn(),
}));

describe('ControlBar Component', () => {
  const mockDispatch = jest.fn();
  const mockContextValue = {
    theme: 'dark',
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
    isSearching: false,
  };

  const renderWithContext = (component, contextValue = mockContextValue) => {
    return render(
      <Context.Provider value={[contextValue, mockDispatch]}>{component}</Context.Provider>
    );
  };

  beforeEach(() => {
    jest.clearAllMocks();
    getShowSizes.mockResolvedValue({ sizes: false });
  });

  it('should render actions container and load initial showSizes config', async () => {
    getShowSizes.mockResolvedValueOnce({ sizes: true });
    renderWithContext(<ControlBar onCopy={jest.fn()} onExport={jest.fn()} />);

    expect(screen.getByRole('button', { name: /show sizes|hide sizes/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith(SetShowSizes(true));
    });
  });

  it('should render show sizes button when showSizes is false', () => {
    renderWithContext(<ControlBar onCopy={jest.fn()} onExport={jest.fn()} />);
    expect(screen.getByRole('button', { name: /show sizes/i })).toBeInTheDocument();
  });

  it('should render hide sizes button when showSizes is true', () => {
    const contextValue = { ...mockContextValue, showSizes: true };
    renderWithContext(<ControlBar onCopy={jest.fn()} onExport={jest.fn()} />, contextValue);
    expect(screen.getByRole('button', { name: /hide sizes/i })).toBeInTheDocument();
  });

  it('should render Inspector toggle button for both App Router and Pages Router when onShowInfo is provided', async () => {
    const onShowInfo = jest.fn();
    const user = userEvent.setup();

    const { rerender } = renderWithContext(
      <ControlBar onCopy={jest.fn()} onExport={jest.fn()} onShowInfo={onShowInfo} />
    );
    const appInfoButton = screen.getByRole('button', { name: /toggle inspector/i });
    expect(appInfoButton).toBeInTheDocument();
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

    const pagesInfoButton = screen.getByRole('button', { name: /toggle inspector/i });
    expect(pagesInfoButton).toBeInTheDocument();
    expect(pagesInfoButton).toHaveAttribute('aria-expanded', 'true');
    await user.click(pagesInfoButton);
    expect(onShowInfo).toHaveBeenCalledTimes(2);

    rerender(
      <Context.Provider value={[pagesContext, mockDispatch]}>
        <ControlBar onCopy={jest.fn()} onExport={jest.fn()} />
      </Context.Provider>
    );
    expect(screen.queryByRole('button', { name: /toggle inspector/i })).not.toBeInTheDocument();
  });

  it('should call onCollapseAll when collapse is clicked', async () => {
    const onCollapseAll = jest.fn();
    const user = userEvent.setup();
    renderWithContext(
      <ControlBar onCopy={jest.fn()} onExport={jest.fn()} onCollapseAll={onCollapseAll} />
    );

    await user.click(screen.getByRole('button', { name: /collapse all/i }));
    expect(onCollapseAll).toHaveBeenCalledTimes(1);
  });

  it('should call onExpandAll when expand is clicked', async () => {
    const onExpandAll = jest.fn();
    const user = userEvent.setup();
    renderWithContext(
      <ControlBar onCopy={jest.fn()} onExport={jest.fn()} onExpandAll={onExpandAll} />
    );

    await user.click(screen.getByRole('button', { name: /expand all/i }));
    expect(onExpandAll).toHaveBeenCalledTimes(1);
  });

  it('should disable collapse and expand buttons while searching', () => {
    const searchingContext = { ...mockContextValue, isSearching: true };
    renderWithContext(<ControlBar onCopy={jest.fn()} onExport={jest.fn()} />, searchingContext);

    expect(screen.getByRole('button', { name: /collapse all/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /expand all/i })).toBeDisabled();
  });

  it('should persist and dispatch SetShowSizes when show sizes is clicked', async () => {
    const user = userEvent.setup();
    renderWithContext(<ControlBar onCopy={jest.fn()} onExport={jest.fn()} />);

    await user.click(screen.getByRole('button', { name: /show sizes/i }));
    expect(setShowSizes).toHaveBeenCalledWith(true);
    expect(mockDispatch).toHaveBeenCalledWith(SetShowSizes(true));
  });

  it('should call onCopy when copy JSON is clicked', async () => {
    const handleCopy = jest.fn();
    const user = userEvent.setup();

    renderWithContext(<ControlBar onCopy={handleCopy} onExport={jest.fn()} />);

    await user.click(screen.getByRole('button', { name: /copy JSON/i }));
    expect(handleCopy).toHaveBeenCalledTimes(1);
  });

  it('should call onExport with 0 when export raw is clicked', async () => {
    const handleExport = jest.fn();
    const user = userEvent.setup();

    renderWithContext(<ControlBar onCopy={jest.fn()} onExport={handleExport} />);

    await user.click(screen.getByText('export raw'));
    expect(handleExport).toHaveBeenCalledWith(0);
  });

  it('should call onExport with 2 when export formatted is clicked', async () => {
    const handleExport = jest.fn();
    const user = userEvent.setup();

    renderWithContext(<ControlBar onCopy={jest.fn()} onExport={handleExport} />);

    await user.click(screen.getByText('export formatted'));
    expect(handleExport).toHaveBeenCalledWith(2);
  });

  it('should render Refresh button, invoke onRefresh, and disable while refreshing', async () => {
    const onRefresh = jest.fn();
    const user = userEvent.setup();

    const { rerender } = renderWithContext(
      <ControlBar onCopy={jest.fn()} onExport={jest.fn()} onRefresh={onRefresh} />
    );

    const refreshButton = screen.getByRole('button', { name: /refresh page data/i });
    expect(refreshButton).toBeEnabled();
    await user.click(refreshButton);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    rerender(
      <Context.Provider value={[mockContextValue, mockDispatch]}>
        <ControlBar
          onCopy={jest.fn()}
          onExport={jest.fn()}
          onRefresh={onRefresh}
          isRefreshing={true}
        />
      </Context.Provider>
    );
    expect(screen.getByRole('button', { name: /refresh page data/i })).toBeDisabled();
  });

  it('should cycle sort mode from original -> size -> alpha -> original with descriptive labels', async () => {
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
});
