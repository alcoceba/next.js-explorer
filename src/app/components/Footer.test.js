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

  beforeEach(() => {
    browser.runtime.getManifest.mockReturnValue({ version: '1.10.1' });
  });

  it('should render status bar landmark with dynamic manifest version, shortcut hint, and Contribute pill', () => {
    render(<Footer />);
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByText(/⌘K Search/)).toBeInTheDocument();
    expect(screen.getByText('v1.10.1')).toBeInTheDocument();

    const contributeLink = screen.getByTitle('Contribute or report issues on GitHub');
    expect(contributeLink).toHaveTextContent('Contribute');
    expect(contributeLink).toHaveAttribute('href', 'https://github.com/alcoceba/next.js-explorer');
    expect(contributeLink).toHaveAttribute('target', '_blank');
    expect(contributeLink).toHaveAttribute('rel', 'noreferrer');
    expect(contributeLink.querySelector('svg')).toBeInTheDocument();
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
});
