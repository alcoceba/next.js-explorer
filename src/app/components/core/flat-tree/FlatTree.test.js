import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FlatTree from './FlatTree';
import { getInitialExpandedPaths } from './utils';

describe('FlatTree Component', () => {
  const mockData = {
    name: 'John',
    age: 30,
    user: {
      email: 'john@example.com',
    },
  };

  it('should render container', () => {
    const { container } = render(<FlatTree data={mockData} />);
    expect(container.querySelector('div')).toBeInTheDocument();
  });

  it('should render all keys from data', () => {
    render(<FlatTree data={mockData} expandedPaths={new Set(['user'])} />);
    expect(screen.getByText('name')).toBeInTheDocument();
    expect(screen.getByText('age')).toBeInTheDocument();
    expect(screen.getByText('user')).toBeInTheDocument();
  });

  it('should render line numbers', () => {
    render(<FlatTree data={mockData} expandedPaths={new Set()} />);
    expect(screen.getByText('1')).toBeInTheDocument();
  });

  it('should render values', () => {
    render(<FlatTree data={mockData} expandedPaths={new Set()} />);
    expect(screen.getByText('30')).toBeInTheDocument();
  });

  it('should expand nested objects when path is in expandedPaths', () => {
    render(<FlatTree data={mockData} expandedPaths={new Set(['user'])} />);
    expect(screen.getByText('email')).toBeInTheDocument();
  });

  it('should not expand nested objects when path is not in expandedPaths', () => {
    render(<FlatTree data={mockData} expandedPaths={new Set()} />);
    expect(screen.queryByText('email')).not.toBeInTheDocument();
  });

  it('should keep full tree visible by default during search and highlight matches without hiding siblings', () => {
    const { container } = render(
      <FlatTree data={mockData} search="name" expandedPaths={new Set()} />
    );
    expect(screen.getByText('name')).toBeInTheDocument();
    expect(screen.getByText('age')).toBeInTheDocument();
    expect(container.querySelectorAll('mark').length).toBeGreaterThan(0);
  });

  it('should filter rows when filterMatches is true', () => {
    render(<FlatTree data={mockData} search="name" filterMatches expandedPaths={new Set()} />);
    expect(screen.getByText('name')).toBeInTheDocument();
    expect(screen.queryByText('age')).not.toBeInTheDocument();
  });

  it('should show parent when child matches search in filter mode', () => {
    render(
      <FlatTree data={mockData} search="email" filterMatches expandedPaths={new Set(['user'])} />
    );
    expect(screen.getByText('user')).toBeInTheDocument();
    expect(screen.getByText('email')).toBeInTheDocument();
  });

  it('should call onTogglePath when an expandable row is clicked', async () => {
    const user = userEvent.setup();
    const mockOnTogglePath = jest.fn();
    render(
      <FlatTree
        data={mockData}
        onTogglePath={mockOnTogglePath}
        expandedPaths={new Set()}
        copyableTypes={['str']}
      />
    );

    await user.click(screen.getByText('user'));
    expect(mockOnTogglePath).toHaveBeenCalledWith('user');
  });

  it('should call onCopy when copy button is clicked', async () => {
    const user = userEvent.setup();
    const mockOnCopy = jest.fn();
    render(
      <FlatTree
        data={mockData}
        onCopy={mockOnCopy}
        expandedPaths={new Set()}
        copyableTypes={['str', 'num']}
      />
    );

    const copyButtons = screen.getAllByLabelText('Copy value');
    expect(copyButtons.length).toBeGreaterThan(0);
    await user.click(copyButtons[0]);
    expect(mockOnCopy).toHaveBeenCalledWith({ value: 'John' });
  });

  it('should show descendants when parent key matches search', () => {
    render(<FlatTree data={mockData} search="user" expandedPaths={new Set(['user'])} />);
    expect(screen.getByText('user')).toBeInTheDocument();
    expect(screen.getByText('email')).toBeInTheDocument();
  });

  it('should not match container objects when searching for "object" in values', () => {
    render(
      <FlatTree
        data={mockData}
        search="object"
        searchType="values"
        filterMatches
        expandedPaths={new Set(['user'])}
      />
    );
    expect(screen.queryByText('user')).not.toBeInTheDocument();
    expect(screen.queryByText('email')).not.toBeInTheDocument();
  });

  it('should display sizes when showSizes is true', () => {
    const getSize = jest.fn().mockReturnValue(1000);
    render(
      <FlatTree
        data={mockData}
        showSizes={true}
        getSize={getSize}
        formatSize={(size) => `${size} bytes`}
        expandedPaths={new Set(['user'])}
      />
    );
    expect(screen.getByText(/bytes/)).toBeInTheDocument();
  });

  it('should search case-insensitively', () => {
    render(<FlatTree data={mockData} search="NAME" expandedPaths={new Set()} />);
    expect(screen.getByText('name')).toBeInTheDocument();
  });

  it('should search in values', () => {
    render(
      <FlatTree
        data={mockData}
        search="john"
        searchType="values"
        expandedPaths={new Set(['user'])}
      />
    );
    // Should find the user object because email contains john-like data
    expect(screen.getByText('user')).toBeInTheDocument();
  });

  it('should handle empty data', () => {
    const { container } = render(<FlatTree data={{}} expandedPaths={new Set()} />);
    expect(container).toBeInTheDocument();
  });

  it('should handle array data', () => {
    const arrayData = ['item1', 'item2', 'item3'];
    const { container } = render(<FlatTree data={arrayData} expandedPaths={new Set()} />);
    // Check for the array structure rather than exact text
    expect(container.textContent).toContain('item1');
    expect(container.textContent).toContain('item2');
  });

  it('should show closing bracket for expanded objects', () => {
    render(<FlatTree data={mockData} expandedPaths={new Set(['user'])} />);
    expect(screen.getByText('}')).toBeInTheDocument();
  });

  it('should keep full tree visible when search has no matches in default mode and hide rows in filterMatches mode', () => {
    const { rerender } = render(
      <FlatTree data={mockData} search="xyz123" expandedPaths={new Set()} />
    );
    expect(screen.getByText('name')).toBeInTheDocument();

    rerender(<FlatTree data={mockData} search="xyz123" filterMatches expandedPaths={new Set()} />);
    expect(screen.queryByText('name')).not.toBeInTheDocument();
  });

  it('should search by keys and values when searchType is "both"', () => {
    render(<FlatTree data={mockData} search="30" searchType="both" expandedPaths={new Set()} />);
    expect(screen.getByText('age')).toBeInTheDocument();
  });

  describe('Virtualization', () => {
    const createLargeData = (count) => {
      const obj = {};
      for (let i = 0; i < count; i++) {
        obj[`item_${i}`] = `value_${i}`;
      }
      return obj;
    };

    it('should render only a windowed slice of rows for large datasets', () => {
      const largeData = createLargeData(500);
      render(<FlatTree data={largeData} expandedPaths={new Set()} rowHeight={22} overscan={5} />);

      expect(screen.getByText('item_0')).toBeInTheDocument();
      expect(screen.queryByText('item_499')).not.toBeInTheDocument();

      const renderedItems = screen.getAllByText(/^item_\d+$/);
      expect(renderedItems.length).toBeLessThan(100);
    });

    it('should keep fewer than 100 mounted DOM rows when a 10,000-row tree opens fully expanded', () => {
      const hugeData = {
        items: Array.from({ length: 2500 }, (_, i) => ({
          id: i,
          name: `item_${i}`,
        })),
      };
      const expandedPaths = getInitialExpandedPaths(hugeData);
      expect(expandedPaths.has('items')).toBe(true);
      expect(expandedPaths.has('items.2499')).toBe(true);

      const onRowCountChange = jest.fn();
      render(
        <FlatTree
          data={hugeData}
          expandedPaths={expandedPaths}
          rowHeight={22}
          overscan={10}
          onRowCountChange={onRowCountChange}
        />
      );

      expect(onRowCountChange).toHaveBeenLastCalledWith(10002);
      const viewport = screen.getByTestId('flat-tree-viewport');
      expect(viewport.children.length).toBeGreaterThan(10);
      expect(viewport.children.length).toBeLessThan(100);
    });

    it('should reveal distant rows with accurate line numbers when scrolled', () => {
      const largeData = createLargeData(500);
      render(<FlatTree data={largeData} expandedPaths={new Set()} rowHeight={22} overscan={5} />);

      const scrollContainer = screen.getByTestId('flat-tree-container');
      // Scroll to row index 250 (250 * 22 = 5500px)
      fireEvent.scroll(scrollContainer, { target: { scrollTop: 5500 } });

      expect(screen.getByText('item_250')).toBeInTheDocument();
      expect(screen.getByText('251')).toBeInTheDocument();
      expect(screen.queryByText('item_0')).not.toBeInTheDocument();
    });

    it('should reset scroll to top when search changes and when row count shrinks below scroll offset', () => {
      const largeData = createLargeData(500);
      const { rerender } = render(
        <FlatTree data={largeData} expandedPaths={new Set()} rowHeight={22} overscan={5} />
      );

      const scrollContainer = screen.getByTestId('flat-tree-container');
      fireEvent.scroll(scrollContainer, { target: { scrollTop: 5500 } });
      expect(screen.getByText('item_250')).toBeInTheDocument();

      rerender(
        <FlatTree
          data={largeData}
          search="item_0"
          expandedPaths={new Set()}
          rowHeight={22}
          overscan={5}
        />
      );
      expect(screen.getByText('item_0')).toBeInTheDocument();

      rerender(<FlatTree data={largeData} expandedPaths={new Set()} rowHeight={22} overscan={5} />);
      fireEvent.scroll(scrollContainer, { target: { scrollTop: 5500 } });
      rerender(
        <FlatTree
          data={{ onlyKey: 'visible' }}
          expandedPaths={new Set()}
          rowHeight={22}
          overscan={5}
        />
      );
      expect(screen.getByText('onlyKey')).toBeInTheDocument();
    });
  });

  describe('search auto-expand and match navigation', () => {
    it('should auto-expand collapsed ancestors during search and restore collapsed state on clear', () => {
      const nestedData = {
        section: {
          deep: {
            secret: 'hidden-leaf-value',
          },
        },
        other: 'visible-root',
      };
      const collapsed = new Set();

      const { rerender } = render(<FlatTree data={nestedData} expandedPaths={collapsed} />);
      expect(screen.queryByText('"hidden-leaf-value"')).not.toBeInTheDocument();

      rerender(
        <FlatTree
          data={nestedData}
          expandedPaths={collapsed}
          search="hidden-leaf-value"
          activeMatchIndex={0}
        />
      );
      expect(screen.getByText('hidden-leaf-value')).toBeInTheDocument();
      expect(collapsed.size).toBe(0);

      rerender(<FlatTree data={nestedData} expandedPaths={collapsed} search="" />);
      expect(screen.queryByText('"hidden-leaf-value"')).not.toBeInTheDocument();
    });

    it('should highlight active match and scroll virtualized container to active match row', () => {
      const largeData = {};
      for (let i = 0; i < 120; i++) {
        largeData[`row_${i}`] = `needle-match-${i}`;
      }

      const { container, rerender } = render(
        <FlatTree
          data={largeData}
          expandedPaths={new Set()}
          search="needle-match"
          activeMatchIndex={0}
          rowHeight={22}
          overscan={5}
        />
      );

      const scrollContainer = screen.getByTestId('flat-tree-container');
      const viewport = screen.getByTestId('flat-tree-viewport');
      expect(within(viewport).getByText('row_0')).toBeInTheDocument();
      expect(within(viewport).queryByText('row_110')).not.toBeInTheDocument();
      let activeRow = container.querySelector('[data-active-match="true"]');
      expect(activeRow).toBeInTheDocument();
      expect(activeRow.textContent).toContain('row_0');
      expect(scrollContainer.scrollTop).toBe(0);

      rerender(
        <FlatTree
          data={largeData}
          expandedPaths={new Set()}
          search="needle-match"
          activeMatchIndex={110}
          rowHeight={22}
          overscan={5}
        />
      );

      expect(scrollContainer.scrollTop).toBeGreaterThan(1000);
      expect(within(viewport).getByText('row_110')).toBeInTheDocument();
      activeRow = container.querySelector('[data-active-match="true"]');
      expect(activeRow).toBeInTheDocument();
      expect(activeRow.textContent).toContain('row_110');
    });
  });

  describe('copy path support', () => {
    it('should invoke onCopyPath with formatted JSONPath for nested array elements', async () => {
      const user = userEvent.setup();
      const onCopyPath = jest.fn();
      const data = { pageProps: { items: [{ title: 'First' }] } };

      render(
        <FlatTree
          data={data}
          expandedPaths={new Set(['pageProps', 'pageProps.items', 'pageProps.items.0'])}
          onCopyPath={onCopyPath}
        />
      );

      const rowEl = screen.getByText('"First"').closest('div');
      const copyPathBtn = rowEl.querySelector('[aria-label="Copy path"]');
      await user.click(copyPathBtn);

      expect(onCopyPath).toHaveBeenCalledWith({ path: 'pageProps.items[0].title' });
    });
  });

  describe('sortMode display sorting', () => {
    it('reorders rendered object rows by size and alpha while keeping arrays in index order', () => {
      const data = {
        zebra: 'x'.repeat(200),
        items: ['small', 'much-longer-element'],
        alpha: 'a',
      };
      const expanded = new Set(['items']);
      const getSize = (v) => JSON.stringify(v).length;

      const { rerender } = render(
        <FlatTree data={data} expandedPaths={expanded} sortMode="size" getSize={getSize} />
      );
      const getKeysOrder = () =>
        Array.from(screen.getByTestId('flat-tree-viewport').children)
          .map((row) => row.textContent.match(/\d+(?:▶)?(zebra|items|alpha):/)?.[1])
          .filter(Boolean);
      const getArrayOrder = () =>
        Array.from(screen.getByTestId('flat-tree-viewport').children)
          .map((row) => row.textContent.match(/"(small|much-longer-element)"/)?.[1])
          .filter(Boolean);

      expect(getKeysOrder()).toEqual(['zebra', 'items', 'alpha']);
      expect(getArrayOrder()).toEqual(['small', 'much-longer-element']);

      rerender(
        <FlatTree data={data} expandedPaths={expanded} sortMode="alpha" getSize={getSize} />
      );
      expect(getKeysOrder()).toEqual(['alpha', 'items', 'zebra']);
      expect(getArrayOrder()).toEqual(['small', 'much-longer-element']);

      rerender(
        <FlatTree data={data} expandedPaths={expanded} sortMode="original" getSize={getSize} />
      );
      expect(getKeysOrder()).toEqual(['zebra', 'items', 'alpha']);
    });

    it('reports visible displayRows length via onRowCountChange', () => {
      const onRowCountChange = jest.fn();
      const data = { a: 1, nested: { b: 2 } };
      const { rerender } = render(
        <FlatTree data={data} expandedPaths={new Set()} onRowCountChange={onRowCountChange} />
      );
      expect(onRowCountChange).toHaveBeenLastCalledWith(2);

      rerender(
        <FlatTree
          data={data}
          expandedPaths={new Set(['nested'])}
          onRowCountChange={onRowCountChange}
        />
      );
      expect(onRowCountChange).toHaveBeenLastCalledWith(4);
    });
  });

  describe('sticky JSONPath breadcrumb', () => {
    it('updates on row hover/click, copies formatted path, and scrolls to clicked ancestor segments', async () => {
      const user = userEvent.setup();
      const onCopyPath = jest.fn();
      const largeNestedData = {
        section: {
          items: Array.from({ length: 60 }, (_, i) => ({
            title: `Entry ${i}`,
          })),
        },
      };
      const expandedPaths = new Set(['section', 'section.items', 'section.items.0']);

      render(
        <FlatTree
          data={largeNestedData}
          expandedPaths={expandedPaths}
          onCopyPath={onCopyPath}
          rowHeight={22}
          overscan={5}
        />
      );

      const nav = screen.getByRole('navigation', { name: 'JSON path breadcrumb' });
      expect(nav).toHaveTextContent('$');
      expect(
        screen.queryByRole('button', { name: 'Copy breadcrumb path' })
      ).not.toBeInTheDocument();

      await user.hover(screen.getByText('"Entry 0"'));

      expect(nav).toHaveTextContent('section');
      expect(nav).toHaveTextContent('items');
      expect(nav).toHaveTextContent('[0]');
      expect(nav).toHaveTextContent('title');

      const copyBreadcrumbBtn = screen.getByRole('button', { name: 'Copy breadcrumb path' });
      await user.click(copyBreadcrumbBtn);
      expect(onCopyPath).toHaveBeenCalledWith({ path: 'section.items[0].title' });

      // Scroll down far, then click the root "section" ancestor segment to jump back up
      const scrollContainer = screen.getByTestId('flat-tree-container');
      fireEvent.scroll(scrollContainer, { target: { scrollTop: 500 } });
      expect(scrollContainer.scrollTop).toBe(500);

      const sectionSegment = Array.from(nav.querySelectorAll('button')).find(
        (btn) => btn.textContent === 'section'
      );
      await user.click(sectionSegment);
      expect(scrollContainer.scrollTop).toBe(0);
      expect(nav).toHaveTextContent('$');
      expect(nav).not.toHaveTextContent('title');
    });

    it('defaults breadcrumb to the active search match path', () => {
      const data = {
        user: {
          profile: {
            bio: 'Frontend Engineer',
          },
        },
      };

      render(
        <FlatTree
          data={data}
          expandedPaths={new Set(['user', 'user.profile'])}
          search="Frontend"
          activeMatchIndex={0}
        />
      );

      const nav = screen.getByRole('navigation', { name: 'JSON path breadcrumb' });
      expect(nav).toHaveTextContent('user');
      expect(nav).toHaveTextContent('profile');
      expect(nav).toHaveTextContent('bio');
    });

    it('preserves scroll position when expanding a node and resolves dot-containing keys unambiguously', async () => {
      const user = userEvent.setup();
      const data = {
        'a.b': 'root-dotted-key',
        spacer: Array.from({ length: 50 }, (_, i) => `val_${i}`),
        a: {
          b: {
            c: 'nested-leaf',
          },
        },
      };
      const initialExpanded = new Set(['spacer', 'a', 'a.b']);

      const { rerender } = render(
        <FlatTree data={data} expandedPaths={initialExpanded} rowHeight={22} overscan={5} />
      );

      const scrollContainer = screen.getByTestId('flat-tree-container');
      fireEvent.scroll(scrollContainer, { target: { scrollTop: 500 } });
      expect(scrollContainer.scrollTop).toBe(500);

      // Expanding or collapsing another path must NOT reset scrollTop to 0
      const updatedExpanded = new Set(['spacer', 'a']);
      rerender(
        <FlatTree data={data} expandedPaths={updatedExpanded} rowHeight={22} overscan={5} />
      );
      expect(scrollContainer.scrollTop).toBe(500);

      // Re-expand a.b, focus nested leaf c, and verify clicking ancestor "b" does not collide with root "a.b"
      rerender(
        <FlatTree data={data} expandedPaths={initialExpanded} rowHeight={22} overscan={5} />
      );
      fireEvent.scroll(scrollContainer, { target: { scrollTop: 650 } });
      await user.hover(screen.getByText('"nested-leaf"'));

      const nav = screen.getByRole('navigation', { name: 'JSON path breadcrumb' });
      const bSegment = Array.from(nav.querySelectorAll('button')).find(
        (btn) => btn.textContent === 'b'
      );
      await user.click(bSegment);
      // Should stay near the nested a.b row (around row 54), NOT jump to top row 0 ("a.b")
      expect(scrollContainer.scrollTop).toBeGreaterThan(300);

      // Clicking "$" resets breadcrumb to root and scrolls to top
      const rootBtn = screen.getByRole('button', { name: 'Root (scroll to top)' });
      await user.click(rootBtn);
      expect(scrollContainer.scrollTop).toBe(0);
      expect(nav).not.toHaveTextContent('a');
    });
  });

  describe('regex search support', () => {
    it('should match and highlight rows using regular expressions when useRegex is true', () => {
      const data = {
        user_1: 'alpha',
        user_22: 'beta',
        admin: 'gamma',
      };

      const { container } = render(
        <FlatTree
          data={data}
          search={'^user_\\d+$'}
          searchType="keys"
          useRegex
          filterMatches
          expandedPaths={new Set()}
        />
      );

      const viewport = screen.getByTestId('flat-tree-viewport');
      expect(within(viewport).getByText('user_1')).toBeInTheDocument();
      expect(within(viewport).getByText('user_22')).toBeInTheDocument();
      expect(within(viewport).queryByText('admin')).not.toBeInTheDocument();
      const marks = Array.from(container.querySelectorAll('mark')).map((el) => el.textContent);
      expect(marks).toEqual(['user_1', 'user_22']);
    });
  });
});
