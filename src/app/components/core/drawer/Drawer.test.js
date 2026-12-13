import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Drawer from './Drawer';

describe('Drawer Component', () => {
  const originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1280,
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: originalInnerWidth,
    });
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
  });

  it('renders nothing when closed', () => {
    render(
      <Drawer open={false} onClose={jest.fn()} title="Page Inspector">
        <div>Inspector content</div>
      </Drawer>
    );

    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(screen.queryByText('Inspector content')).not.toBeInTheDocument();
  });

  it('renders complementary landmark with title and children when open', () => {
    render(
      <Drawer open onClose={jest.fn()} title="RSC Inspector" width={360}>
        <div>RSC metrics</div>
      </Drawer>
    );

    const aside = screen.getByRole('complementary', { name: 'RSC Inspector' });
    expect(aside).toBeInTheDocument();
    expect(aside).toHaveStyle('--drawer-width: 360px');
    expect(screen.getByRole('heading', { name: 'RSC Inspector' })).toBeInTheDocument();
    expect(screen.getByText('RSC metrics')).toBeInTheDocument();
    expect(screen.queryByRole('separator')).not.toBeInTheDocument();
  });

  it('calls onClose when clicking the close button', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();

    render(
      <Drawer open onClose={onClose} title="Page Inspector">
        <div>Details</div>
      </Drawer>
    );

    await user.click(screen.getByRole('button', { name: /close inspector/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose when clicking the narrow-viewport backdrop', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();

    const { container } = render(
      <Drawer open onClose={onClose} title="Page Inspector">
        <div>Details</div>
      </Drawer>
    );

    const backdrop = container.querySelector('[aria-hidden="true"]');
    expect(backdrop).toBeInTheDocument();
    await user.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose when pressing Escape while open', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();

    render(
      <Drawer open onClose={onClose} title="Page Inspector">
        <div>Details</div>
      </Drawer>
    );

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not call onClose on Escape when closed', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();

    render(
      <Drawer open={false} onClose={onClose} title="Page Inspector">
        <div>Details</div>
      </Drawer>
    );

    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('supports string width values', () => {
    render(
      <Drawer open onClose={jest.fn()} title="Page Inspector" width="400px">
        <div>Details</div>
      </Drawer>
    );

    expect(screen.getByRole('complementary')).toHaveStyle('--drawer-width: 400px');
  });

  it('renders permanent docked mode without close button, backdrop, or Escape dismissal when onClose is omitted', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Drawer open title="Page Inspector">
        <div>Permanent details</div>
      </Drawer>
    );

    const aside = screen.getByRole('complementary', { name: 'Page Inspector' });
    expect(aside).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /close inspector/i })).not.toBeInTheDocument();
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.getByRole('complementary', { name: 'Page Inspector' })).toBeInTheDocument();
  });

  it('supports horizontal drag resizing with clamping, body cursor/selection lock, and commit on release', () => {
    const onWidthChange = jest.fn();
    const onWidthCommit = jest.fn();

    render(
      <Drawer
        open
        title="Page Inspector"
        resizable
        width={340}
        minWidth={240}
        maxWidth={640}
        defaultWidth={340}
        onWidthChange={onWidthChange}
        onWidthCommit={onWidthCommit}
      >
        <div>Details</div>
      </Drawer>
    );

    const handle = screen.getByRole('separator', { name: 'Resize inspector panel' });
    expect(handle).toHaveAttribute('tabindex', '0');
    expect(handle).toHaveAttribute('aria-orientation', 'vertical');
    expect(handle).toHaveAttribute('aria-valuemin', '240');
    expect(handle).toHaveAttribute('aria-valuemax', '640');
    expect(handle).toHaveAttribute('aria-valuenow', '340');

    // Drag left by 80px -> widens from 340 to 420
    fireEvent.mouseDown(handle, { button: 0, clientX: 800 });
    expect(document.body.style.userSelect).toBe('none');
    expect(document.body.style.cursor).toBe('col-resize');

    fireEvent.mouseMove(window, { clientX: 720 });
    expect(onWidthChange).toHaveBeenLastCalledWith(420);

    // Drag right past minWidth -> clamps to 240
    fireEvent.mouseMove(window, { clientX: 1100 });
    expect(onWidthChange).toHaveBeenLastCalledWith(240);

    // Drag left past maxWidth -> clamps to 640
    fireEvent.mouseMove(window, { clientX: 200 });
    expect(onWidthChange).toHaveBeenLastCalledWith(640);

    fireEvent.mouseUp(window);
    expect(onWidthCommit).toHaveBeenCalledTimes(1);
    expect(onWidthCommit).toHaveBeenCalledWith(640);
    expect(document.body.style.userSelect).toBe('');
    expect(document.body.style.cursor).toBe('');
  });

  it('caps maximum resize width at 60% of window.innerWidth on narrower viewports', () => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 900,
    });
    const onWidthChange = jest.fn();
    const onWidthCommit = jest.fn();

    render(
      <Drawer
        open
        title="Page Inspector"
        resizable
        width={340}
        minWidth={240}
        maxWidth={640}
        onWidthChange={onWidthChange}
        onWidthCommit={onWidthCommit}
      >
        <div>Details</div>
      </Drawer>
    );

    const handle = screen.getByRole('separator', { name: 'Resize inspector panel' });
    expect(handle).toHaveAttribute('aria-valuemax', '540');

    fireEvent(handle, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 600 }));
    fireEvent(window, new MouseEvent('pointermove', { bubbles: true, clientX: 100 }));
    expect(onWidthChange).toHaveBeenLastCalledWith(540);
    fireEvent(window, new MouseEvent('pointerup', { bubbles: true, clientX: 100 }));
    expect(onWidthCommit).toHaveBeenCalledWith(540);
  });

  it('resets width to defaultWidth on double-click and supports ArrowLeft, ArrowRight, and Home keys', async () => {
    const user = userEvent.setup();
    const onWidthChange = jest.fn();
    const onWidthCommit = jest.fn();

    render(
      <Drawer
        open
        title="Page Inspector"
        resizable
        width={400}
        minWidth={240}
        maxWidth={640}
        defaultWidth={340}
        onWidthChange={onWidthChange}
        onWidthCommit={onWidthCommit}
      >
        <div>Details</div>
      </Drawer>
    );

    const handle = screen.getByRole('separator', { name: 'Resize inspector panel' });
    handle.focus();

    await user.keyboard('{ArrowLeft}');
    expect(onWidthChange).toHaveBeenLastCalledWith(416);
    expect(onWidthCommit).toHaveBeenLastCalledWith(416);

    await user.keyboard('{ArrowRight}');
    expect(onWidthChange).toHaveBeenLastCalledWith(384);
    expect(onWidthCommit).toHaveBeenLastCalledWith(384);

    await user.keyboard('{Home}');
    expect(onWidthChange).toHaveBeenLastCalledWith(340);
    expect(onWidthCommit).toHaveBeenLastCalledWith(340);

    onWidthChange.mockClear();
    onWidthCommit.mockClear();

    fireEvent.doubleClick(handle);
    expect(onWidthChange).toHaveBeenCalledWith(340);
    expect(onWidthCommit).toHaveBeenCalledWith(340);
  });

  it('restores document.body styles if unmounted mid-drag', () => {
    const { unmount } = render(
      <Drawer open title="Page Inspector" resizable width={340} onWidthChange={jest.fn()}>
        <div>Details</div>
      </Drawer>
    );

    const handle = screen.getByRole('separator', { name: 'Resize inspector panel' });
    fireEvent.mouseDown(handle, { button: 0, clientX: 600 });
    expect(document.body.style.userSelect).toBe('none');
    expect(document.body.style.cursor).toBe('col-resize');

    unmount();
    expect(document.body.style.userSelect).toBe('');
    expect(document.body.style.cursor).toBe('');
  });

  it('renders custom headerContent instead of title heading while preserving aside aria-label and close button', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();

    render(
      <Drawer
        open
        onClose={onClose}
        title="RSC Inspector"
        headerContent={
          <div role="tablist" aria-label="Inspector views">
            <button type="button" role="tab" aria-selected="true">
              Inspector
            </button>
            <button type="button" role="tab" aria-selected="false">
              Guide
            </button>
          </div>
        }
      >
        <div>Panel content</div>
      </Drawer>
    );

    expect(screen.getByRole('complementary', { name: 'RSC Inspector' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'RSC Inspector' })).not.toBeInTheDocument();
    expect(screen.getByRole('tablist', { name: 'Inspector views' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Inspector' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Guide' })).toHaveAttribute('aria-selected', 'false');

    await user.click(screen.getByRole('button', { name: /close inspector/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
