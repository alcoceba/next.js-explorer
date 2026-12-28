import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import OnboardingTour, { ONBOARDING_STEPS } from './OnboardingTour';

const renderWithTargets = (ui, { includeFlight = true, includeMcp = true } = {}) =>
  render(
    <div>
      {includeFlight && <div data-tour="flight-mode">Flight</div>}
      {includeMcp && <div data-tour="mcp">MCP</div>}
      <div data-tour="tree-subtabs">Tree Subtabs</div>
      <div data-tour="single-tab">Single Tab</div>
      {ui}
    </div>
  );

describe('OnboardingTour', () => {
  it('does not render when closed', () => {
    renderWithTargets(<OnboardingTour open={false} onClose={jest.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('navigates Chunk Map, MCP, Explore Payload & Chunk Map, and Single-Tab in order and finishes on Done', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();

    renderWithTargets(<OnboardingTour open onClose={onClose} />);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('1 / 4')).toBeInTheDocument();
    expect(screen.getByText(ONBOARDING_STEPS[0].title)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('2 / 4')).toBeInTheDocument();
    expect(screen.getByText(ONBOARDING_STEPS[1].title)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('3 / 4')).toBeInTheDocument();
    expect(screen.getByText(ONBOARDING_STEPS[2].title)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('2 / 4')).toBeInTheDocument();

    // Jump directly to last step via progress dot
    await user.click(screen.getByRole('tab', { name: /Step 4:/i }));
    expect(screen.getByText('4 / 4')).toBeInTheDocument();
    expect(screen.getByText(ONBOARDING_STEPS[3].title)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('dynamically skips Chunk Map step when not in the DOM (e.g. Pages Router)', () => {
    renderWithTargets(<OnboardingTour open onClose={jest.fn()} />, {
      includeFlight: false,
      includeMcp: true,
    });

    expect(screen.getByText('1 / 3')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Interactive Chunk Map/i })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Local MCP Bridge/i })).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: /Explore Payload & Client Modules/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Single-Tab Workspace/i })).toBeInTheDocument();
  });

  it('closes on Skip button, backdrop click, and Escape key, and supports Arrow keys', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();

    const { rerender } = renderWithTargets(<OnboardingTour open onClose={onClose} />);

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('2 / 4')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByText('1 / 4')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <div>
        <div data-tour="mcp">MCP</div>
        <OnboardingTour open onClose={onClose} />
      </div>
    );

    await user.click(screen.getByRole('button', { name: /skip feature tour/i }));
    expect(onClose).toHaveBeenCalledTimes(2);

    await user.click(screen.getByTestId('onboarding-tour-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
