import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Search from './Search';

const DEFAULT_PLACEHOLDER = 'Search keys, values, or path (e.g. "model price")...';

describe('Search Component', () => {
  it('should render search input with default placeholder', () => {
    render(<Search value="" onChange={jest.fn()} />);
    expect(screen.getByPlaceholderText(DEFAULT_PLACEHOLDER)).toBeInTheDocument();
  });

  it('should render search input with custom placeholder', () => {
    render(<Search value="" onChange={jest.fn()} placeholder="Find items..." />);
    expect(screen.getByPlaceholderText('Find items...')).toBeInTheDocument();
  });

  it('should display value in input and call onChange when typing', async () => {
    const user = userEvent.setup();
    const handleChange = jest.fn();
    render(<Search value="" onChange={handleChange} />);

    const input = screen.getByPlaceholderText(DEFAULT_PLACEHOLDER);
    await user.type(input, 'search');

    expect(handleChange).toHaveBeenCalledTimes(6);
  });

  it('should show subtle clear button when value exists and clear on click', async () => {
    const user = userEvent.setup();
    const handleChange = jest.fn();
    const { rerender } = render(<Search value="" onChange={handleChange} />);

    expect(screen.queryByRole('button', { name: /clear search/i })).not.toBeInTheDocument();

    rerender(<Search value="test" onChange={handleChange} />);
    const clearButton = screen.getByRole('button', { name: /clear search/i });
    expect(clearButton).toBeInTheDocument();

    await user.click(clearButton);
    expect(handleChange).toHaveBeenCalledWith('');
  });

  it('should display result count and 0 / 0 when totalResults is 0', () => {
    const { rerender } = render(<Search value="test" onChange={jest.fn()} totalResults={3} />);
    expect(screen.getByText('3 results')).toBeInTheDocument();

    rerender(<Search value="test" onChange={jest.fn()} totalResults={1} />);
    expect(screen.getByText('1 result')).toBeInTheDocument();

    rerender(
      <Search
        value="empty"
        onChange={jest.fn()}
        totalResults={0}
        activeMatchIndex={-1}
        onNextMatch={jest.fn()}
        onPrevMatch={jest.fn()}
      />
    );
    expect(screen.getByText('0 / 0')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /next match/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /previous match/i })).not.toBeInTheDocument();
  });

  it('should open compact scope dropdown and update scope selection', async () => {
    const user = userEvent.setup();
    const onFilterChange = jest.fn();
    const filterOptions = [
      { value: 'both', label: 'All', tooltip: 'Search keys and values' },
      { value: 'keys', label: 'Keys', tooltip: 'Search keys only' },
      { value: 'values', label: 'Values', tooltip: 'Search values only' },
    ];

    render(
      <Search
        value=""
        onChange={jest.fn()}
        filterOptions={filterOptions}
        filterValue="both"
        onFilterChange={onFilterChange}
      />
    );

    const scopeButton = screen.getByRole('button', { name: /search scope: all/i });
    expect(scopeButton).toBeInTheDocument();

    await user.click(scopeButton);
    const allRadio = screen.getByRole('menuitemradio', { name: 'All' });
    const keysRadio = screen.getByRole('menuitemradio', { name: 'Keys' });
    expect(allRadio).toHaveAttribute('aria-checked', 'true');

    await user.keyboard('{ArrowDown}');
    expect(allRadio).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(keysRadio).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(allRadio).toHaveFocus();

    await user.click(keysRadio);

    expect(onFilterChange).toHaveBeenCalledWith('keys');
    expect(screen.queryByRole('menu', { name: 'Search scope' })).not.toBeInTheDocument();
  });

  it('should render filter mode toggle button and toggle filterMatches state', async () => {
    const user = userEvent.setup();
    const onFilterMatchesChange = jest.fn();

    const { rerender } = render(
      <Search
        value="foo"
        onChange={jest.fn()}
        filterMatches={false}
        onFilterMatchesChange={onFilterMatchesChange}
      />
    );

    const filterBtn = screen.getByRole('button', { name: /filter tree to matches only/i });
    expect(filterBtn).toHaveAttribute('aria-pressed', 'false');
    await user.click(filterBtn);
    expect(onFilterMatchesChange).toHaveBeenCalledWith(true);

    rerender(
      <Search
        value="foo"
        onChange={jest.fn()}
        filterMatches={true}
        onFilterMatchesChange={onFilterMatchesChange}
      />
    );
    const activeFilterBtn = screen.getByRole('button', { name: /filter tree to matches only/i });
    expect(activeFilterBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('should render active match position, prev/next buttons, and handle Enter / Shift+Enter', async () => {
    const user = userEvent.setup();
    const onNextMatch = jest.fn();
    const onPrevMatch = jest.fn();
    const inputRef = React.createRef();

    render(
      <Search
        ref={inputRef}
        value="match"
        onChange={jest.fn()}
        totalResults={3}
        activeMatchIndex={1}
        onNextMatch={onNextMatch}
        onPrevMatch={onPrevMatch}
      />
    );

    expect(screen.getByText('2 / 3')).toBeInTheDocument();
    expect(inputRef.current).toBeInstanceOf(HTMLInputElement);

    await user.click(screen.getByRole('button', { name: /previous match/i }));
    expect(onPrevMatch).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /next match/i }));
    expect(onNextMatch).toHaveBeenCalledTimes(1);

    const input = screen.getByPlaceholderText(DEFAULT_PLACEHOLDER);
    await user.click(input);
    await user.keyboard('{Enter}');
    expect(onNextMatch).toHaveBeenCalledTimes(2);

    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(onPrevMatch).toHaveBeenCalledTimes(2);
  });

  it('should render regex toggle button with accessible state and toggle callback', async () => {
    const user = userEvent.setup();
    const onUseRegexChange = jest.fn();

    const { rerender } = render(
      <Search
        value="foo"
        onChange={jest.fn()}
        useRegex={false}
        onUseRegexChange={onUseRegexChange}
      />
    );

    const regexBtn = screen.getByRole('button', { name: 'Use regular expression' });
    expect(regexBtn).toHaveAttribute('aria-pressed', 'false');
    await user.click(regexBtn);
    expect(onUseRegexChange).toHaveBeenCalledWith(true);

    rerender(
      <Search
        value="foo"
        onChange={jest.fn()}
        useRegex={true}
        onUseRegexChange={onUseRegexChange}
      />
    );
    const activeRegexBtn = screen.getByRole('button', { name: 'Use regular expression' });
    expect(activeRegexBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('should show Invalid regex alert badge and error input state instead of 0 / 0 when searchError is set', () => {
    const errorMsg = 'Invalid regular expression: /[unclosed/i: Unterminated character class';
    render(
      <Search
        value="[unclosed"
        onChange={jest.fn()}
        totalResults={0}
        useRegex={true}
        onUseRegexChange={jest.fn()}
        searchError={errorMsg}
      />
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Invalid regex');
    expect(alert).toHaveAttribute('title', errorMsg);
    expect(screen.queryByText('0 / 0')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText(DEFAULT_PLACEHOLDER)).toHaveAttribute(
      'aria-invalid',
      'true'
    );
  });
});
