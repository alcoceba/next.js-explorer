import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WorkspaceTabStrip, { formatTabLabel } from './WorkspaceTabStrip';

describe('WorkspaceTabStrip (Onboarding Banner)', () => {
  it('formats tab labels cleanly from URL, title, or fallback tabId', () => {
    expect(formatTabLabel('https://www.deporvillage.com/cycling?foo=1', 'Cycling', 1)).toBe(
      'deporvillage.com/cycling'
    );
    expect(formatTabLabel('https://nextjs.org/', 'Next.js', 2)).toBe('nextjs.org');
    expect(formatTabLabel('', 'Dashboard', 3)).toBe('Dashboard');
    expect(formatTabLabel('', '', 4)).toBe('Tab #4');
  });

  it('renders the opt-in onboarding banner when singleTabMode is off and not dismissed', async () => {
    const user = userEvent.setup();
    const onToggleSingleTabMode = jest.fn();
    const onDismissOnboarding = jest.fn();

    render(
      <WorkspaceTabStrip
        singleTabMode={false}
        showOnboardingBanner={true}
        onToggleSingleTabMode={onToggleSingleTabMode}
        onDismissOnboarding={onDismissOnboarding}
      />
    );

    expect(screen.getByText(/Single-Tab Mode/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Enable' }));
    expect(onToggleSingleTabMode).toHaveBeenCalledWith(true);

    await user.click(screen.getByRole('button', { name: 'Not now' }));
    expect(onDismissOnboarding).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when singleTabMode is off and onboarding banner is dismissed', () => {
    const { container } = render(
      <WorkspaceTabStrip singleTabMode={false} showOnboardingBanner={false} />
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing when singleTabMode is already enabled', () => {
    const { container } = render(
      <WorkspaceTabStrip singleTabMode={true} showOnboardingBanner={true} />
    );
    expect(container.firstChild).toBeNull();
  });
});
