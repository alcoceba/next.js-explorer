import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GuideDrawer from './GuideDrawer';

describe('GuideDrawer', () => {
  it('renders nothing when closed', () => {
    render(<GuideDrawer open={false} onClose={jest.fn()} isAppRouter={true} />);
    expect(screen.queryByRole('dialog', { name: 'Guide' })).not.toBeInTheDocument();
  });

  it('renders App Router guide content when open and calls onClose from close button or backdrop', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();

    render(<GuideDrawer open={true} onClose={onClose} isAppRouter={true} />);

    const dialog = screen.getByRole('dialog', { name: 'Guide' });
    expect(within(dialog).getByText('Flight Token Legend')).toBeInTheDocument();
    expect(within(dialog).getByText('Chunk Types')).toBeInTheDocument();
    expect(within(dialog).getByText('Client Modules')).toBeInTheDocument();

    await user.click(screen.getByTestId('guide-drawer-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Close Guide' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('renders Pages Router guide content when isAppRouter is false', () => {
    render(<GuideDrawer open={true} onClose={jest.fn()} isAppRouter={false} />);

    const dialog = screen.getByRole('dialog', { name: 'Guide' });
    expect(within(dialog).getByText('__NEXT_DATA__')).toBeInTheDocument();
    expect(within(dialog).getByText('Rendering Strategies')).toBeInTheDocument();
    expect(within(dialog).getByText('128 KB Threshold')).toBeInTheDocument();
    expect(within(dialog).queryByText('Flight Token Legend')).not.toBeInTheDocument();
  });
});
