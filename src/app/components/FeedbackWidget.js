import PropTypes from 'prop-types';
import React from 'react';
import browser from 'webextension-polyfill';
import { FEEDBACK_RATINGS } from '../../helpers/constants';
import ExternalLinkIcon from '../icons/ExternalLinkIcon';
import FeedbackIcon from '../icons/FeedbackIcon';
import { dismissFeedbackPrompt, saveFeedbackVote } from '../utils/config';
import { detectBrowserTarget, getStoreReviewUrl, submitAnonymousFeedback } from '../utils/feedback';

import * as styles from './FeedbackWidget.module.css';

const RATING_OPTIONS = [
  { value: FEEDBACK_RATINGS.GREAT, emoji: '😄', label: 'Great' },
  { value: FEEDBACK_RATINGS.GOOD, emoji: '🙂', label: 'Good' },
  { value: FEEDBACK_RATINGS.OKAY, emoji: '😐', label: 'Okay' },
  { value: FEEDBACK_RATINGS.BAD, emoji: '😕', label: 'Poor' },
];

const getManifestVersion = () => {
  try {
    return browser?.runtime?.getManifest?.()?.version || '';
  } catch {
    return '';
  }
};

function FeedbackWidget({
  align = 'right',
  placement = 'bottom',
  autoOpen = false,
  submitted = false,
  initialRating = null,
  version = '',
  browserTarget,
  onVote,
  onDismiss,
}) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [isAutoOpened, setIsAutoOpened] = React.useState(false);
  const [hasVoted, setHasVoted] = React.useState(Boolean(submitted || initialRating));
  const [selectedRating, setSelectedRating] = React.useState(initialRating || null);
  const [shiftX, setShiftX] = React.useState(0);

  const rootRef = React.useRef(null);
  const panelRef = React.useRef(null);
  const triggerRef = React.useRef(null);
  const autoOpenConsumedRef = React.useRef(false);

  React.useEffect(() => {
    if (submitted || initialRating) {
      setHasVoted(true);
      if (initialRating) {
        setSelectedRating(initialRating);
      }
    }
  }, [submitted, initialRating]);

  React.useEffect(() => {
    if (autoOpen && !hasVoted && !submitted && !autoOpenConsumedRef.current) {
      autoOpenConsumedRef.current = true;
      setIsOpen(true);
      setIsAutoOpened(true);
    }
  }, [autoOpen, hasVoted, submitted]);

  React.useLayoutEffect(() => {
    if (!isOpen) {
      setShiftX(0);
      return undefined;
    }

    const updateShift = () => {
      const panel = panelRef.current;
      if (!panel || typeof window === 'undefined' || !window.innerWidth) return;
      const rect = panel.getBoundingClientRect();
      if (!rect || rect.width === 0) return;

      const padding = 12;
      const maxRight = window.innerWidth - padding;
      setShiftX((currentShift) => {
        const naturalLeft = rect.left - currentShift;
        const naturalRight = rect.right - currentShift;
        let nextShift = 0;
        if (naturalRight > maxRight) {
          nextShift = maxRight - naturalRight;
        }
        if (naturalLeft + nextShift < padding) {
          nextShift = padding - naturalLeft;
        }
        return Math.round(nextShift);
      });
    };

    updateShift();
    window.addEventListener('resize', updateShift);
    return () => window.removeEventListener('resize', updateShift);
  }, [isOpen, hasVoted]);

  React.useEffect(() => {
    if (!isOpen) return undefined;

    const handleMouseDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        setIsOpen(false);
        setIsAutoOpened(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        event.stopImmediatePropagation();
        setIsOpen(false);
        setIsAutoOpened(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen]);

  const resolvedBrowserTarget = React.useMemo(
    () => browserTarget || detectBrowserTarget(),
    [browserTarget]
  );

  const handleToggle = () => {
    setIsOpen((prev) => {
      const next = !prev;
      setIsAutoOpened(false);
      return next;
    });
  };

  const handleClose = () => {
    setIsOpen(false);
    setIsAutoOpened(false);
    triggerRef.current?.focus();
  };

  const handleDismiss = () => {
    const shouldDismiss = isAutoOpened;
    setIsOpen(false);
    setIsAutoOpened(false);
    if (shouldDismiss) {
      Promise.resolve(dismissFeedbackPrompt()).catch(() => {});
      onDismiss?.();
    }
    triggerRef.current?.focus();
  };

  const handleSelectRating = (rating) => {
    setSelectedRating(rating);
    setHasVoted(true);
    setIsAutoOpened(false);

    Promise.resolve(saveFeedbackVote(rating)).catch(() => {});
    Promise.resolve(
      submitAnonymousFeedback({
        rating,
        version: version || getManifestVersion(),
        browserTarget: resolvedBrowserTarget,
      })
    ).catch(() => {});
    onVote?.(rating);
  };

  const selectedOption = RATING_OPTIONS.find((option) => option.value === selectedRating) || null;
  const showReviewCta = selectedRating === FEEDBACK_RATINGS.GREAT;
  const reviewUrl = getStoreReviewUrl(resolvedBrowserTarget);
  const reviewLabel =
    resolvedBrowserTarget === 'firefox' ? 'Rate on Firefox Add-ons' : 'Rate on Chrome Web Store';

  return (
    <div ref={rootRef} className={styles.wrapper}>
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.trigger} ${isOpen ? styles.open : ''}`}
        onClick={handleToggle}
        aria-label="Send anonymous feedback"
        title="Rate Next.js Explorer"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
      >
        <FeedbackIcon width="12" height="12" />
        <span>Feedback</span>
      </button>

      {isOpen && (
        <div
          ref={panelRef}
          className={`${styles.panel} ${placement === 'bottom' ? styles.below : styles.above} ${align === 'center' ? styles.centered : ''}`}
          role="dialog"
          aria-label="Anonymous feedback"
          style={
            align === 'center'
              ? { transform: `translateX(calc(-50% + ${shiftX}px))` }
              : shiftX
                ? { transform: `translateX(${shiftX}px)` }
                : undefined
          }
        >
          {hasVoted ? (
            <div className={styles.body}>
              <div className={styles.header}>
                <p className={styles.title}>Thanks for your feedback!</p>
                <button
                  type="button"
                  className={styles.close}
                  onClick={handleClose}
                  aria-label="Close feedback"
                  title="Close"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>

              {selectedOption && (
                <p className={styles.selected}>
                  <span aria-hidden="true">{selectedOption.emoji}</span>
                  <span>Rated {selectedOption.label}</span>
                </p>
              )}

              <p className={styles.thanks}>
                {showReviewCta
                  ? 'So glad you love Next.js Explorer! Your support means a lot — a quick store review helps other developers discover it.'
                  : 'We truly appreciate you taking a moment to rate Next.js Explorer. Every vote helps us make it better!'}
              </p>

              {showReviewCta && (
                <a className={styles.review} href={reviewUrl} target="_blank" rel="noreferrer">
                  <span>{reviewLabel}</span>
                  <ExternalLinkIcon width="13" height="13" />
                </a>
              )}
            </div>
          ) : (
            <div className={styles.body}>
              <div className={styles.header}>
                <p className={styles.title}>Enjoying Next.js Explorer?</p>
                <button
                  type="button"
                  className={styles.close}
                  onClick={handleDismiss}
                  aria-label="Dismiss feedback prompt"
                  title="Dismiss"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>

              <div className={styles.ratings} role="group" aria-label="Rate Next.js Explorer">
                {RATING_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={styles.rating}
                    onClick={() => handleSelectRating(option.value)}
                  >
                    <span className={styles.emoji} aria-hidden="true">
                      {option.emoji}
                    </span>
                    <span className={styles.label}>{option.label}</span>
                  </button>
                ))}
              </div>

              <p className={styles.privacy}>100% anonymous · no personal data or URLs sent</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

FeedbackWidget.propTypes = {
  align: PropTypes.oneOf(['right', 'center']),
  placement: PropTypes.oneOf(['top', 'bottom']),
  autoOpen: PropTypes.bool,
  submitted: PropTypes.bool,
  initialRating: PropTypes.oneOf(Object.values(FEEDBACK_RATINGS)),
  version: PropTypes.string,
  browserTarget: PropTypes.oneOf(['chrome', 'firefox']),
  onVote: PropTypes.func,
  onDismiss: PropTypes.func,
};

export default FeedbackWidget;
