import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CommandPalette, { fuzzyMatchScore } from './CommandPalette';

const createCommands = () => [
  {
    id: 'view-map',
    group: 'Views',
    label: 'Switch to Chunk Map',
    keywords: 'rsc graph map',
    shortcut: 'Map',
    onSelect: jest.fn(),
  },
  {
    id: 'action-refresh',
    group: 'Actions',
    label: 'Refresh page snapshot',
    keywords: 'reload data',
    onSelect: jest.fn(),
  },
  {
    id: 'theme-dracula',
    group: 'Theme',
    label: 'Theme: Dracula',
    keywords: 'dark color',
    onSelect: jest.fn(),
  },
];

describe('CommandPalette', () => {
  it('scores exact, substring, and subsequence fuzzy matches safely even with regex metacharacters', () => {
    expect(fuzzyMatchScore('Chunk Map', 'chunk')).toBeGreaterThan(0);
    expect(fuzzyMatchScore('Switch to Chunk Map', 'scm')).toBeGreaterThan(0);
    expect(fuzzyMatchScore('Switch to Chunk Map', 'zzz')).toBe(-1);
    expect(() => fuzzyMatchScore('Header [v2] (beta)', '[(*\\?+')).not.toThrow();
  });

  it('renders nothing when closed, and renders grouped commands when open', () => {
    const commands = createCommands();
    const { rerender } = render(
      <CommandPalette open={false} onClose={jest.fn()} commands={commands} />
    );
    expect(screen.queryByRole('dialog', { name: 'Command Palette' })).not.toBeInTheDocument();

    rerender(<CommandPalette open onClose={jest.fn()} commands={commands} />);
    expect(screen.getByRole('dialog', { name: 'Command Palette' })).toBeInTheDocument();
    expect(screen.getByText('Views')).toBeInTheDocument();
    expect(screen.getByText('Switch to Chunk Map')).toBeInTheDocument();
    expect(screen.getByText('Theme: Dracula')).toBeInTheDocument();
  });

  it('filters commands, navigates with ArrowDown/ArrowUp, executes on Enter, and closes on Escape', async () => {
    const user = userEvent.setup();
    const commands = createCommands();
    const onClose = jest.fn();

    render(<CommandPalette open onClose={onClose} commands={commands} />);

    const input = screen.getByRole('combobox', { name: 'Filter commands' });
    await user.keyboard('{ArrowDown}{Enter}');

    expect(commands[1].onSelect).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    // Filter down to Theme: Dracula and press Enter
    await user.type(input, 'drac');
    expect(screen.queryByText('Switch to Chunk Map')).not.toBeInTheDocument();
    expect(screen.getByText('Theme: Dracula')).toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(commands[2].onSelect).toHaveBeenCalledTimes(1);

    // Non-matching query shows empty state
    await user.clear(input);
    await user.type(input, 'not-a-command-[[*(');
    expect(screen.getByText(/No matching commands/i)).toBeInTheDocument();

    // Valid fuzzy match on keywords/group must not be dropped by tier penalty
    await user.clear(input);
    await user.type(input, 'vs');
    expect(screen.getByText('Switch to Chunk Map')).toBeInTheDocument();

    // Escape closes the palette even in capture phase (preventing underlying capture listeners)
    const underlyingEscapeSpy = jest.fn();
    window.addEventListener('keydown', underlyingEscapeSpy, false);
    await user.keyboard('{Escape}');
    window.removeEventListener('keydown', underlyingEscapeSpy, false);
    expect(onClose).toHaveBeenCalledTimes(3);
    expect(underlyingEscapeSpy).not.toHaveBeenCalled();
  });
});
