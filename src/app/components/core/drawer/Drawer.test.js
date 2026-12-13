import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Drawer from './Drawer';

describe('Drawer Component', () => {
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
});
