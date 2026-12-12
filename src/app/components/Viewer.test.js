import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Viewer from './Viewer';
import { Context } from '../context/context';
import { ROUTER } from '../../helpers/constants';
import { SetShowPageInfo, SetIsSearching } from '../context/actions';

jest.mock('../utils/config', () => ({
  getShowSizes: jest.fn().mockResolvedValue({ sizes: false }),
  setShowSizes: jest.fn(),
}));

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

  it('should filter results and display accurate count after search debounce', async () => {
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
        expect(screen.getByText('1 result found')).toBeInTheDocument();
      },
      { timeout: 1500 }
    );

    expect(screen.getByText('name')).toBeInTheDocument();
    expect(screen.queryByText('age')).not.toBeInTheDocument();
    expect(mockDispatch).toHaveBeenCalledWith(SetIsSearching(true));
  });

  it('should show "No data was found" when debounced search has zero matches', async () => {
    const user = userEvent.setup();
    renderWithContext(<Viewer json={{ foo: 'bar' }} onCopyJson={jest.fn()} onExport={jest.fn()} />);

    const searchInput = screen.getByPlaceholderText('Search keys and values...');
    await user.type(searchInput, 'notmatching');

    await waitFor(
      () => {
        expect(screen.getByText('No data was found')).toBeInTheDocument();
        expect(screen.getByText('0 results found')).toBeInTheDocument();
      },
      { timeout: 1500 }
    );
  });

  it('should filter by Keys only or Values only when switching search filter radio', async () => {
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
        expect(screen.getByText('2 results found')).toBeInTheDocument();
      },
      { timeout: 1500 }
    );

    await user.click(screen.getByText('Keys'));
    expect(screen.getByText('1 result found')).toBeInTheDocument();
    expect(screen.getByText('"alpha"')).toBeInTheDocument();
    expect(screen.queryByText('"targetValue"')).not.toBeInTheDocument();

    await user.click(screen.getByText('Values'));
    expect(screen.getByText('1 result found')).toBeInTheDocument();
    expect(screen.getByText('otherKey')).toBeInTheDocument();
    expect(screen.queryByText('"alpha"')).not.toBeInTheDocument();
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
    expect(searchInput).toHaveValue('keyname');

    await waitFor(
      () => {
        expect(screen.getByText('1 result found')).toBeInTheDocument();
      },
      { timeout: 1500 }
    );
    expect(screen.queryByText('other')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /clear search/i }));
    expect(screen.getByText('other')).toBeInTheDocument();
  });

  it('should open and close PageInfo modal on Pages Router', async () => {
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

    await user.click(screen.getByRole('button', { name: /show page details/i }));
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
        expect(screen.getByText('0 results found')).toBeInTheDocument();
        expect(screen.getByText('No data was found')).toBeInTheDocument();
      },
      { timeout: 1500 }
    );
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
});
