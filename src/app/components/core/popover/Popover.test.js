import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Popover from './Popover';

describe('Popover Component', () => {
  it('renders only the trigger with menu ARIA attributes when closed and updates aria-expanded when open', () => {
    const { rerender } = render(
      <Popover open={false} onClose={jest.fn()} trigger={<button type="button">Tools</button>}>
        <div>Menu content</div>
      </Popover>
    );

    const trigger = screen.getByRole('button', { name: 'Tools' });
    expect(trigger).toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    rerender(
      <Popover open onClose={jest.fn()} trigger={<button type="button">Tools</button>}>
        <div>Menu content</div>
      </Popover>
    );
    expect(screen.getByRole('button', { name: 'Tools' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('renders menu content when open and closes on outside click', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();

    render(
      <div>
        <button type="button">Outside</button>
        <Popover
          open
          onClose={onClose}
          ariaLabel="Tools options"
          trigger={<button type="button">Tools</button>}
        >
          <button type="button" role="menuitem">
            Action 1
          </button>
        </Popover>
      </div>
    );

    expect(screen.getByRole('menu', { name: 'Tools options' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Outside' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not close when clicking inside the popover panel', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();

    render(
      <Popover open onClose={onClose} trigger={<button type="button">Tools</button>}>
        <button type="button" role="menuitem">
          Inside action
        </button>
      </Popover>
    );

    await user.click(screen.getByRole('menuitem', { name: 'Inside action' }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on Escape and stops propagation to lower-priority Escape handlers', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const outerEscape = jest.fn();
    window.addEventListener('keydown', outerEscape);

    try {
      render(
        <Popover open onClose={onClose} trigger={<button type="button">Tools</button>}>
          <button type="button" role="menuitem">
            Action
          </button>
        </Popover>
      );

      await user.keyboard('{Escape}');
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(outerEscape).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', outerEscape);
    }
  });

  it('supports ArrowDown/ArrowUp keyboard navigation, align="left", and restores focus on Escape close', async () => {
    const user = userEvent.setup();

    function ControlledPopover() {
      const [open, setOpen] = React.useState(false);
      return (
        <Popover
          open={open}
          onClose={() => setOpen(false)}
          align="left"
          trigger={
            <button type="button" onClick={() => setOpen((prev) => !prev)}>
              Tools
            </button>
          }
        >
          <button type="button" role="menuitem">
            First
          </button>
          <button type="button" role="menuitem">
            Second
          </button>
        </Popover>
      );
    }

    render(<ControlledPopover />);
    const trigger = screen.getByRole('button', { name: 'Tools' });
    await user.click(trigger);

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'First' })).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Second' })).toHaveFocus();

    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'First' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
