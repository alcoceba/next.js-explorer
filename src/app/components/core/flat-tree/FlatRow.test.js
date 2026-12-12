import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FlatRow from './FlatRow';

describe('FlatRow Component', () => {
  const mockRow = {
    path: 'test.key',
    key: 'test',
    value: 'test value',
    depth: 0,
    type: 'str',
    expandable: false,
    childCount: 0,
    isExpanded: false,
    isClosing: false,
  };

  const mockExpandableRow = {
    path: 'test.obj',
    key: 'obj',
    value: { nested: 'data' },
    depth: 0,
    type: 'object',
    expandable: true,
    childCount: 1,
    isExpanded: false,
    isClosing: false,
  };

  it('should render row with line number', () => {
    render(<FlatRow lineNumber={1} row={mockRow} />);
    expect(screen.getByText('1')).toBeInTheDocument();
  });

  it('should render key text', () => {
    render(<FlatRow lineNumber={1} row={mockRow} />);
    expect(screen.getByText('test')).toBeInTheDocument();
  });

  it('should render value for string type', () => {
    render(<FlatRow lineNumber={1} row={mockRow} />);
    expect(screen.getByText('"test value"')).toBeInTheDocument();
  });

  it('should render colon separator', () => {
    const { container } = render(<FlatRow lineNumber={1} row={mockRow} />);
    expect(container.textContent).toContain(':');
  });

  it('should render expandable row with arrow', () => {
    render(<FlatRow lineNumber={1} row={mockExpandableRow} />);
    expect(screen.getByText('▶')).toBeInTheDocument();
  });

  it('should call onToggle when expandable row is clicked', async () => {
    const user = userEvent.setup();
    const mockOnToggle = jest.fn();
    const { container } = render(
      <FlatRow lineNumber={1} row={mockExpandableRow} onToggle={mockOnToggle} />
    );

    const row = container.querySelector('div');
    await user.click(row);

    expect(mockOnToggle).toHaveBeenCalledWith(mockExpandableRow.path);
  });

  it('should show copy button for copyable types', () => {
    render(<FlatRow lineNumber={1} row={mockRow} copyableTypes={['str']} onCopy={jest.fn()} />);
    expect(screen.getByLabelText('Copy value')).toBeInTheDocument();
  });

  it('should call onCopy when copy button is clicked', async () => {
    const user = userEvent.setup();
    const mockOnCopy = jest.fn();
    render(<FlatRow lineNumber={1} row={mockRow} copyableTypes={['str']} onCopy={mockOnCopy} />);

    const copyButton = screen.getByLabelText('Copy value');
    await user.click(copyButton);

    expect(mockOnCopy).toHaveBeenCalledWith({ value: mockRow.value });
  });

  it('should render object opening bracket', () => {
    const objectRow = {
      ...mockExpandableRow,
      type: 'object',
      isExpanded: true,
    };
    render(<FlatRow lineNumber={1} row={objectRow} />);
    expect(screen.getByText('{')).toBeInTheDocument();
  });

  it('should render array opening bracket', () => {
    const arrayRow = {
      ...mockExpandableRow,
      type: 'array',
      isExpanded: true,
    };
    render(<FlatRow lineNumber={1} row={arrayRow} />);
    expect(screen.getByText('[')).toBeInTheDocument();
  });

  it('should display child count when not expanded', () => {
    const collapsedRow = {
      ...mockExpandableRow,
      childCount: 5,
      isExpanded: false,
    };
    const { container } = render(<FlatRow lineNumber={1} row={collapsedRow} />);
    expect(container.textContent).toContain('{5');
  });

  it('should render closing bracket row', () => {
    const closingRow = {
      path: 'test.obj.__closing',
      key: '',
      value: null,
      depth: 0,
      type: 'objectClose',
      expandable: false,
      childCount: 0,
      isExpanded: false,
      isClosing: true,
      closingBracket: '}',
    };
    render(<FlatRow lineNumber={4} row={closingRow} />);
    expect(screen.getByText('}')).toBeInTheDocument();
  });

  it('should render size info when showSizes is true and expandable', () => {
    const { container } = render(
      <FlatRow
        lineNumber={1}
        row={mockExpandableRow}
        showSizes={true}
        getSize={() => 1500}
        formatSize={(size) => `${(size / 1000).toFixed(1)} Kb`}
      />
    );
    expect(container.textContent).toContain('keys');
    expect(container.textContent).toContain('1.5 Kb');
  });

  it('should not render copy button for non-copyable types', () => {
    render(<FlatRow lineNumber={1} row={mockRow} copyableTypes={['obj']} onCopy={jest.fn()} />);
    expect(screen.queryByLabelText('Copy value')).not.toBeInTheDocument();
  });

  it('should highlight text when search matches key', () => {
    const { container } = render(
      <FlatRow lineNumber={1} row={mockRow} search="test" searchType="keys" />
    );
    const mark = container.querySelector('mark');
    expect(mark).toBeInTheDocument();
  });

  it('should not highlight when search does not match', () => {
    const { container } = render(
      <FlatRow lineNumber={1} row={mockRow} search="xyz" searchType="keys" />
    );
    const mark = container.querySelector('mark');
    expect(mark).not.toBeInTheDocument();
  });

  it('should format boolean, null, empty array, empty object, and unknown types', () => {
    const cases = [
      { type: 'bool', value: true, expected: 'true' },
      { type: 'bool', value: false, expected: 'false' },
      { type: 'null', value: null, expected: 'null' },
      { type: 'array', value: [], expected: '[]' },
      { type: 'object', value: {}, expected: '{}' },
      { type: 'str', value: '', expected: '""' },
    ];

    cases.forEach(({ type, value, expected }) => {
      const { unmount } = render(
        <FlatRow lineNumber={1} row={{ ...mockRow, type, value, expandable: false }} />
      );
      expect(screen.getByText(expected)).toBeInTheDocument();
      unmount();
    });
  });

  it('should call onCopy on double-click of non-expandable row', async () => {
    const user = userEvent.setup();
    const mockOnCopy = jest.fn();
    render(<FlatRow lineNumber={1} row={mockRow} onCopy={mockOnCopy} />);

    await user.dblClick(screen.getByText('"test value"'));
    expect(mockOnCopy).toHaveBeenCalledWith({ value: 'test value' });
  });

  it('should format bytes and Kb with defaultFormatSize', () => {
    const { container, unmount } = render(
      <FlatRow lineNumber={1} row={mockExpandableRow} showSizes={true} getSize={() => 256} />
    );
    expect(container.textContent).toContain('256 bytes');
    unmount();

    const { container: kbContainer } = render(
      <FlatRow lineNumber={1} row={mockExpandableRow} showSizes={true} getSize={() => 2500} />
    );
    expect(kbContainer.textContent).toContain('2.5 Kb');
  });

  it('should mark active match row and re-render when isActiveMatch changes', () => {
    const { container, rerender } = render(
      <FlatRow lineNumber={1} row={mockRow} search="test" isActiveMatch={false} />
    );
    expect(container.firstChild).not.toHaveAttribute('data-active-match');

    rerender(<FlatRow lineNumber={1} row={mockRow} search="test" isActiveMatch={true} />);
    expect(container.firstChild).toHaveAttribute('data-active-match', 'true');
  });

  it('should copy value and copy formatted path on container rows without toggling expansion', async () => {
    const user = userEvent.setup();
    const mockOnToggle = jest.fn();
    const mockOnCopy = jest.fn();
    const mockOnCopyPath = jest.fn();

    const containerRow = {
      ...mockExpandableRow,
      path: 'pageProps.my-section',
      pathSegments: [
        { key: 'pageProps', isIndex: false },
        { key: 'my-section', isIndex: false },
      ],
    };

    render(
      <FlatRow
        lineNumber={1}
        row={containerRow}
        onToggle={mockOnToggle}
        onCopy={mockOnCopy}
        onCopyPath={mockOnCopyPath}
        copyableTypes={['str', 'num', 'bool', 'null', 'object', 'array']}
      />
    );

    const copyBtn = screen.getByRole('button', { name: 'Copy value' });
    expect(copyBtn).toHaveTextContent('copy json');
    await user.click(copyBtn);
    expect(mockOnCopy).toHaveBeenCalledWith({ value: containerRow.value });
    expect(mockOnToggle).not.toHaveBeenCalled();

    const copyPathBtn = screen.getByRole('button', { name: 'Copy path' });
    expect(copyPathBtn).toHaveTextContent('copy path');
    await user.click(copyPathBtn);
    expect(mockOnCopyPath).toHaveBeenCalledWith({ path: 'pageProps["my-section"]' });
    expect(mockOnToggle).not.toHaveBeenCalled();
  });

  it('should label primitive copy buttons as "copy value" and array/object copy buttons as "copy json"', () => {
    const { rerender } = render(
      <FlatRow lineNumber={1} row={mockRow} onCopy={jest.fn()} onCopyPath={jest.fn()} />
    );
    expect(screen.getByRole('button', { name: 'Copy value' })).toHaveTextContent('copy value');
    expect(screen.getByRole('button', { name: 'Copy path' })).toHaveTextContent('copy path');

    rerender(
      <FlatRow
        lineNumber={1}
        row={{ ...mockRow, type: 'array', value: [1, 2], expandable: true, childCount: 2 }}
        onCopy={jest.fn()}
        onCopyPath={jest.fn()}
      />
    );
    expect(screen.getByRole('button', { name: 'Copy value' })).toHaveTextContent('copy json');
  });
});
