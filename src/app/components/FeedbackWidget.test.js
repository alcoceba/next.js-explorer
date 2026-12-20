jest.mock('webextension-polyfill', () => ({
  runtime: {
    getManifest: jest.fn(() => ({ version: '2.1.0' })),
    getURL: jest.fn(() => 'chrome-extension://abcdefghijklmnop/'),
  },
}));

jest.mock('../utils/config', () => ({
  saveFeedbackVote: jest.fn().mockResolvedValue(undefined),
  dismissFeedbackPrompt: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../utils/feedback', () => {
  const actual = jest.requireActual('../utils/feedback');
  return {
    ...actual,
    submitAnonymousFeedback: jest.fn().mockResolvedValue({ sent: false, skipped: true }),
  };
});

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FEEDBACK_RATINGS, STORE_REVIEW_URLS } from '../../helpers/constants';
import { dismissFeedbackPrompt, saveFeedbackVote } from '../utils/config';
import { submitAnonymousFeedback } from '../utils/feedback';
import FeedbackWidget from './FeedbackWidget';

describe('FeedbackWidget', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders a visible pill trigger with icon and Feedback label and stays closed by default', () => {
    render(<FeedbackWidget />);

    const trigger = screen.getByRole('button', { name: 'Send anonymous feedback' });
    expect(trigger).toBeInTheDocument();
    expect(trigger).toHaveTextContent('Feedback');
    expect(trigger.querySelector('svg')).toBeInTheDocument();
    expect(trigger).toHaveAttribute('title', 'Rate Next.js Explorer');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens automatically when autoOpen is true and has not been submitted', () => {
    render(<FeedbackWidget autoOpen />);

    expect(screen.getByRole('dialog', { name: 'Anonymous feedback' })).toBeInTheDocument();
    expect(screen.getByText('Enjoying Next.js Explorer?')).toBeInTheDocument();
    expect(screen.getByText('100% anonymous · no personal data or URLs sent')).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'Great' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Good' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Okay' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Poor' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('does not auto-open when already submitted', () => {
    render(<FeedbackWidget autoOpen submitted initialRating={FEEDBACK_RATINGS.GREAT} />);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('calls dismissFeedbackPrompt and onDismiss when clicking dismiss on an auto-opened prompt', async () => {
    const user = userEvent.setup();
    const onDismiss = jest.fn();

    render(<FeedbackWidget autoOpen onDismiss={onDismiss} />);

    await user.click(screen.getByRole('button', { name: 'Dismiss feedback prompt' }));

    expect(dismissFeedbackPrompt).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not call dismissFeedbackPrompt or onDismiss when closing a manually opened prompt', async () => {
    const user = userEvent.setup();
    const onDismiss = jest.fn();

    render(<FeedbackWidget autoOpen={false} onDismiss={onDismiss} />);

    await user.click(screen.getByRole('button', { name: 'Send anonymous feedback' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Dismiss feedback prompt' }));
    expect(dismissFeedbackPrompt).not.toHaveBeenCalled();
    expect(onDismiss).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes on Escape key and on clicking outside', async () => {
    const user = userEvent.setup();

    render(
      <div>
        <button type="button">Outside target</button>
        <FeedbackWidget />
      </div>
    );

    const trigger = screen.getByRole('button', { name: 'Send anonymous feedback' });
    await user.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole('button', { name: 'Outside target' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('submits vote and shows store review CTA only for Great rating (Chrome and Firefox)', async () => {
    const user = userEvent.setup();
    const onVote = jest.fn();

    const { unmount } = render(
      <FeedbackWidget version="2.1.0" browserTarget="chrome" onVote={onVote} />
    );

    await user.click(screen.getByRole('button', { name: 'Send anonymous feedback' }));
    await user.click(screen.getByRole('button', { name: 'Great' }));

    expect(saveFeedbackVote).toHaveBeenCalledWith(FEEDBACK_RATINGS.GREAT);
    expect(submitAnonymousFeedback).toHaveBeenCalledWith({
      rating: FEEDBACK_RATINGS.GREAT,
      version: '2.1.0',
      browserTarget: 'chrome',
    });
    expect(onVote).toHaveBeenCalledWith(FEEDBACK_RATINGS.GREAT);
    expect(screen.getByText('Thanks for your feedback!')).toBeInTheDocument();
    expect(screen.getByText(/so glad you love next\.js explorer/i)).toBeInTheDocument();

    const reviewLink = screen.getByRole('link', { name: 'Rate on Chrome Web Store' });
    expect(reviewLink).toHaveAttribute('href', STORE_REVIEW_URLS.chrome);
    expect(reviewLink).toHaveAttribute('target', '_blank');
    expect(reviewLink).toHaveAttribute('rel', 'noreferrer');
    expect(reviewLink.querySelector('svg')).toBeInTheDocument();

    unmount();

    render(<FeedbackWidget version="2.1.0" browserTarget="firefox" />);
    await user.click(screen.getByRole('button', { name: 'Send anonymous feedback' }));
    await user.click(screen.getByRole('button', { name: 'Great' }));

    const firefoxLink = screen.getByRole('link', { name: 'Rate on Firefox Add-ons' });
    expect(firefoxLink).toHaveAttribute('href', STORE_REVIEW_URLS.firefox);
    expect(firefoxLink).toHaveAttribute('target', '_blank');
    expect(firefoxLink).toHaveAttribute('rel', 'noreferrer');
  });

  it('shows grateful confirmation without store review CTA or form for Good, Okay, and Poor ratings', async () => {
    const user = userEvent.setup();

    for (const [label, rating] of [
      ['Good', FEEDBACK_RATINGS.GOOD],
      ['Okay', FEEDBACK_RATINGS.OKAY],
      ['Poor', FEEDBACK_RATINGS.BAD],
    ]) {
      const { unmount } = render(<FeedbackWidget browserTarget="chrome" />);
      await user.click(screen.getByRole('button', { name: 'Send anonymous feedback' }));
      await user.click(screen.getByRole('button', { name: label }));

      expect(saveFeedbackVote).toHaveBeenCalledWith(rating);
      expect(screen.getByText('Thanks for your feedback!')).toBeInTheDocument();
      expect(screen.getByText(/truly appreciate you taking a moment/i)).toBeInTheDocument();
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
      unmount();
    }
  });

  it('reopens manually in post-vote state after already having voted', async () => {
    const user = userEvent.setup();

    render(
      <FeedbackWidget submitted initialRating={FEEDBACK_RATINGS.GREAT} browserTarget="chrome" />
    );

    await user.click(screen.getByRole('button', { name: 'Send anonymous feedback' }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Thanks for your feedback!')).toBeInTheDocument();
    expect(screen.getByText('Rated Great')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Rate on Chrome Web Store' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Great' })).not.toBeInTheDocument();
  });
});
