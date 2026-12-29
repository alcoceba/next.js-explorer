jest.mock('webextension-polyfill', () => ({
  runtime: {
    getManifest: jest.fn(() => ({ version: '1.10.1' })),
  },
}));

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import browser from 'webextension-polyfill';
import { SORT_MODE } from '../../helpers/constants';
import { Context } from '../context/context';
import Footer from './Footer';

describe('Footer Component (Status Bar)', () => {
  const Hearts = ['❤️', '🧡', '💛', '💚', '💙', '💜', '❤️‍🔥', '🔥', '🍆'];

  const renderWithContext = (ui, stateOverrides = {}) => {
    const state = {
      sortMode: SORT_MODE.ORIGINAL,
      appData: {
        pageDataSize: 2048,
        nextjsPageData: { hello: 'world' },
      },
      ...stateOverrides,
    };
    return render(<Context.Provider value={[state, jest.fn()]}>{ui}</Context.Provider>);
  };

  const originalPlatform = Object.getOwnPropertyDescriptor(window.navigator, 'platform');
  const originalUserAgentData = Object.getOwnPropertyDescriptor(window.navigator, 'userAgentData');

  const setNavigatorPlatform = (platform, userAgentDataPlatform) => {
    Object.defineProperty(window.navigator, 'platform', {
      value: platform,
      configurable: true,
    });
    Object.defineProperty(window.navigator, 'userAgentData', {
      value: userAgentDataPlatform ? { platform: userAgentDataPlatform } : undefined,
      configurable: true,
    });
  };

  beforeEach(() => {
    browser.runtime.getManifest.mockReturnValue({ version: '1.10.1' });
    setNavigatorPlatform('Linux x86_64', 'Linux');
  });

  afterEach(() => {
    if (originalPlatform) {
      Object.defineProperty(window.navigator, 'platform', originalPlatform);
    } else {
      delete window.navigator.platform;
    }
    if (originalUserAgentData) {
      Object.defineProperty(window.navigator, 'userAgentData', originalUserAgentData);
    } else {
      delete window.navigator.userAgentData;
    }
  });

  it('should render status bar landmark with dynamic manifest version, platform shortcut hint, and Contribute pill', () => {
    render(<Footer />);
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByText('Ctrl+K Search')).toBeInTheDocument();
    expect(screen.getByText('v1.10.1')).toBeInTheDocument();

    const contributeLink = screen.getByTitle('Contribute or report issues on GitHub');
    expect(contributeLink).toHaveTextContent('Contribute');
    expect(contributeLink).toHaveAttribute('href', 'https://github.com/alcoceba/next.js-explorer');
    expect(contributeLink).toHaveAttribute('target', '_blank');
    expect(contributeLink).toHaveAttribute('rel', 'noreferrer');
    expect(contributeLink.querySelector('svg')).toBeInTheDocument();
  });

  it('should adapt search shortcut label for macOS, Linux, and Windows', () => {
    setNavigatorPlatform('MacIntel', 'macOS');
    const { rerender } = render(<Footer />);
    expect(screen.getByText('⌘K Search')).toBeInTheDocument();
    expect(screen.getByText('⌘⇧P Commands')).toBeInTheDocument();

    setNavigatorPlatform('Win32', 'Windows');
    rerender(<Footer />);
    expect(screen.getByText('Ctrl+K Search')).toBeInTheDocument();
    expect(screen.getByText('Ctrl+Shift+P Commands')).toBeInTheDocument();

    setNavigatorPlatform('Linux x86_64', undefined);
    rerender(<Footer />);
    expect(screen.getByText('Ctrl+K Search')).toBeInTheDocument();
    expect(screen.getByText('Ctrl+Shift+P Commands')).toBeInTheDocument();
  });

  it('should trigger onOpenCommandPalette when clicking the command palette footer shortcut', async () => {
    const user = userEvent.setup();
    const onOpenCommandPalette = jest.fn();
    render(<Footer onOpenCommandPalette={onOpenCommandPalette} />);

    await user.click(screen.getByRole('button', { name: 'Open Command Palette' }));
    expect(onOpenCommandPalette).toHaveBeenCalledTimes(1);
  });

  it('should omit the version segment gracefully when runtime manifest version is unavailable', () => {
    browser.runtime.getManifest.mockReturnValueOnce({});
    const { rerender } = render(<Footer />);
    expect(screen.queryByText(/^v\d+/)).not.toBeInTheDocument();
    expect(screen.getByText('Contribute')).toBeInTheDocument();

    browser.runtime.getManifest.mockImplementationOnce(() => {
      throw new Error('Runtime unavailable');
    });
    rerender(<Footer />);
    expect(screen.queryByText(/^v\d+/)).not.toBeInTheDocument();
  });

  it('should render line count, formatted size, and active sort mode from context', () => {
    renderWithContext(<Footer lineCount={1420} />, {
      sortMode: SORT_MODE.SIZE,
      appData: { pageDataSize: 2048 },
    });

    expect(screen.getByText(/1[,.]?420 lines/)).toBeInTheDocument();
    expect(screen.getByText(/2\.0 Kb/i)).toBeInTheDocument();
    expect(screen.getByText('Sort: Largest')).toBeInTheDocument();
  });

  it('should fall back to computing size from nextjsPageData when pageDataSize is absent', () => {
    renderWithContext(<Footer lineCount={12} />, {
      sortMode: SORT_MODE.ALPHA,
      appData: { pageDataSize: 0, nextjsPageData: { a: 'hello world' } },
    });

    expect(screen.getByText('12 lines')).toBeInTheDocument();
    expect(screen.getByText('Sort: A-Z')).toBeInTheDocument();
    expect(screen.getByText(/bytes|Kb/i)).toBeInTheDocument();
  });

  it('should initialize with first heart emoji and cycle on heart button click', async () => {
    const user = userEvent.setup();
    const randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.5);

    render(<Footer />);
    expect(screen.getByText(Hearts[0])).toBeInTheDocument();

    const heartButton = screen.getByRole('button', { name: /toggle heart emoji/i });
    await user.click(heartButton);

    expect(randomSpy).toHaveBeenCalled();
    expect(screen.getByText(Hearts[Math.floor(0.5 * Hearts.length)])).toBeInTheDocument();

    randomSpy.mockRestore();
  });

  it('should not trigger heart emoji change when clicking Contribute link', async () => {
    const user = userEvent.setup();
    const randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.5);

    render(<Footer />);
    const contributeLink = screen.getByTitle('Contribute or report issues on GitHub');
    await user.click(contributeLink);

    expect(randomSpy).not.toHaveBeenCalled();
    randomSpy.mockRestore();
  });

  it('should render Feedback trigger next to the heart and open its dialog manually', async () => {
    const user = userEvent.setup();
    render(<Footer />);

    const feedbackButton = screen.getByRole('button', { name: 'Send anonymous feedback' });
    expect(feedbackButton).toBeInTheDocument();
    expect(feedbackButton).toHaveTextContent('Feedback');
    expect(screen.queryByRole('dialog', { name: 'Anonymous feedback' })).not.toBeInTheDocument();

    await user.click(feedbackButton);
    expect(screen.getByRole('dialog', { name: 'Anonymous feedback' })).toBeInTheDocument();
    expect(screen.getByText('Enjoying Next.js Explorer?')).toBeInTheDocument();
  });

  it('should forward autoOpenFeedback and dismissal callback to FeedbackWidget in footer', async () => {
    const user = userEvent.setup();
    const onFeedbackDismiss = jest.fn();

    render(<Footer autoOpenFeedback onFeedbackDismiss={onFeedbackDismiss} />);

    expect(screen.getByRole('dialog', { name: 'Anonymous feedback' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dismiss feedback prompt' }));
    expect(onFeedbackDismiss).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: 'Anonymous feedback' })).not.toBeInTheDocument();
  });

  it('should render Single-Tab Mode toggle pill in both Off and On states', async () => {
    const user = userEvent.setup();
    const onToggleSingleTabMode = jest.fn();

    const { rerender } = render(
      <Footer singleTabMode={false} onToggleSingleTabMode={onToggleSingleTabMode} />
    );

    const offPill = screen.getByRole('button', { name: 'Single-Tab: Off' });
    expect(offPill).toHaveAttribute('aria-pressed', 'false');
    await user.click(offPill);
    expect(onToggleSingleTabMode).toHaveBeenCalledWith(true);

    rerender(<Footer singleTabMode={true} onToggleSingleTabMode={onToggleSingleTabMode} />);
    const onPill = screen.getByRole('button', { name: 'Single-Tab: On' });
    expect(onPill).toHaveAttribute('aria-pressed', 'true');
    await user.click(onPill);
    expect(onToggleSingleTabMode).toHaveBeenCalledWith(false);
  });

  it('should render Tour replay button when onStartTour is provided and call it on click', async () => {
    const user = userEvent.setup();
    const onStartTour = jest.fn();

    render(<Footer onStartTour={onStartTour} />);

    const tourButton = screen.getByRole('button', { name: 'Replay feature tour' });
    expect(tourButton).toHaveTextContent('Tour');
    await user.click(tourButton);
    expect(onStartTour).toHaveBeenCalledTimes(1);
  });
});
