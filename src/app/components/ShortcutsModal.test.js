import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ShortcutsModal from './ShortcutsModal';

describe('ShortcutsModal', () => {
  it('renders keyboard shortcuts when open and closes on close button click', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();

    render(<ShortcutsModal open={true} onClose={onClose} />);

    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument();
    expect(screen.getByText('Alt + Shift + N')).toBeInTheDocument();
    expect(screen.getByText('Ctrl + K / ⌘ + K')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Close modal' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
