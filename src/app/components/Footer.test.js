import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

  it('should render status bar landmark with version, shortcut hint, and GitHub link', () => {
    render(<Footer />);
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByText(/⌘K Search/)).toBeInTheDocument();
    expect(screen.getByText(/v1\.10\.0 \/ 1\.4\.0/)).toBeInTheDocument();

    const githubLink = screen.getByTitle('Next.js Explorer GitHub Repository');
    expect(githubLink).toHaveAttribute('href', 'https://github.com/alcoceba/next.js-explorer');
    expect(githubLink).toHaveAttribute('target', '_blank');
    expect(githubLink).toHaveAttribute('rel', 'noreferrer');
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

  it('should not trigger heart emoji change when clicking GitHub link', async () => {
    const user = userEvent.setup();
    const randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.5);

    render(<Footer />);
    const githubLink = screen.getByTitle('Next.js Explorer GitHub Repository');
    await user.click(githubLink);

    expect(randomSpy).not.toHaveBeenCalled();
    randomSpy.mockRestore();
  });
});
