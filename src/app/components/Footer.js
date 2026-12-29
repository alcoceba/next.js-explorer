import React from 'react';
import browser from 'webextension-polyfill';
import { SORT_MODE } from '../../helpers/constants';
import { Context } from '../context/context';
import { formatSize, getObjSize } from '../utils/object';
import GitHubIcon from '../icons/GitHubIcon';
import FeedbackWidget from './FeedbackWidget';

import * as styles from './Footer.module.css';

const Hearts = ['❤️', '🧡', '💛', '💚', '💙', '💜', '❤️‍🔥', '🔥', '🍆'];

const SORT_LABELS = {
  [SORT_MODE.ORIGINAL]: 'Original',
  [SORT_MODE.SIZE]: 'Largest',
  [SORT_MODE.ALPHA]: 'A-Z',
};

const getExtensionVersion = () => {
  try {
    return browser.runtime?.getManifest?.()?.version || null;
  } catch {
    return null;
  }
};

const isMacPlatform = () => {
  if (typeof navigator === 'undefined') return false;
  const platform = navigator.userAgentData?.platform || navigator.platform || '';
  if (platform) {
    return /mac|iphone|ipad|ipod/i.test(platform);
  }
  return /macintosh|mac os x|iphone|ipad|ipod/i.test(navigator.userAgent || '');
};

function Footer({
  lineCount = 0,
  autoOpenFeedback = false,
  feedbackSubmitted = false,
  feedbackRating = null,
  onFeedbackVote,
  onFeedbackDismiss,
  singleTabMode = false,
  onToggleSingleTabMode,
  onStartTour,
  onOpenCommandPalette,
} = {}) {
  const contextValue = React.useContext(Context);
  const state = Array.isArray(contextValue) ? contextValue[0] : undefined;
  const appData = state?.appData;
  const sortMode = state?.sortMode || SORT_MODE.ORIGINAL;

  const [icon, setIcon] = React.useState(Hearts[0]);

  const totalBytes = React.useMemo(() => {
    if (typeof appData?.pageDataSize === 'number' && appData.pageDataSize > 0) {
      return appData.pageDataSize;
    }
    if (appData?.nextjsPageData) {
      return getObjSize(appData.nextjsPageData);
    }
    return 0;
  }, [appData?.pageDataSize, appData?.nextjsPageData]);

  const handleOnIconClick = () => {
    const index = Math.floor(Math.random() * Hearts.length);
    setIcon(Hearts[index]);
  };

  const sortLabel = SORT_LABELS[sortMode] || SORT_LABELS[SORT_MODE.ORIGINAL];
  const hasStats = lineCount > 0 || totalBytes > 0;
  const extensionVersion = getExtensionVersion();
  const isMac = isMacPlatform();
  const searchShortcut = isMac ? '⌘K Search' : 'Ctrl+K Search';
  const paletteShortcut = isMac ? '⌘⇧P Commands' : 'Ctrl+Shift+P Commands';

  return (
    <footer className={styles.footer} role="contentinfo">
      <div className={styles.stats}>
        {hasStats && (
          <>
            {lineCount > 0 && (
              <span className={styles.stat}>{lineCount.toLocaleString()} lines</span>
            )}
            {lineCount > 0 && totalBytes > 0 && (
              <span className={styles.divider} aria-hidden="true">
                ·
              </span>
            )}
            {totalBytes > 0 && <span className={styles.stat}>{formatSize(totalBytes)}</span>}
            <span className={styles.divider} aria-hidden="true">
              ·
            </span>
            <span className={styles.stat}>Sort: {sortLabel}</span>
          </>
        )}
      </div>

      <div className={styles.meta}>
        {onToggleSingleTabMode && (
          <>
            <button
              type="button"
              data-tour="single-tab"
              className={styles['workspace-pill']}
              aria-pressed={singleTabMode}
              onClick={() => onToggleSingleTabMode(!singleTabMode)}
              title={
                singleTabMode
                  ? 'Single-Tab Mode is enabled — click to return to one Explorer tab per page'
                  : 'Enable Single-Tab Mode to manage all inspected Next.js tabs from one Explorer window'
              }
            >
              {singleTabMode ? 'Single-Tab: On' : 'Single-Tab: Off'}
            </button>
            <span className={styles.divider} aria-hidden="true">
              ·
            </span>
          </>
        )}
        {onStartTour && (
          <>
            <button
              type="button"
              className={styles['tour-pill']}
              onClick={onStartTour}
              title="Replay the quick feature tour"
              aria-label="Replay feature tour"
            >
              Tour
            </button>
            <span className={styles.divider} aria-hidden="true">
              ·
            </span>
          </>
        )}
        <span className={styles.shortcut}>{searchShortcut}</span>
        <span className={styles.divider} aria-hidden="true">
          ·
        </span>
        {onOpenCommandPalette ? (
          <button
            type="button"
            className={styles['shortcut-btn']}
            onClick={onOpenCommandPalette}
            title="Open Command Palette"
            aria-label="Open Command Palette"
          >
            {paletteShortcut}
          </button>
        ) : (
          <span className={styles.shortcut}>{paletteShortcut}</span>
        )}
        <span className={styles.divider} aria-hidden="true">
          ·
        </span>
        {extensionVersion && (
          <>
            <span className={styles.version}>v{extensionVersion}</span>
            <span className={styles.divider} aria-hidden="true">
              ·
            </span>
          </>
        )}
        <a
          className={styles.contribute}
          href="https://github.com/alcoceba/next.js-explorer"
          target="_blank"
          rel="noreferrer"
          title="Contribute or report issues on GitHub"
        >
          <GitHubIcon width="12" height="12" />
          <span>Contribute</span>
        </a>
        <span className={styles.divider} aria-hidden="true">
          ·
        </span>
        <button
          type="button"
          className={styles.heart}
          onClick={handleOnIconClick}
          title="Made with love for all developers"
          aria-label="Toggle heart emoji"
        >
          <span>{icon}</span>
        </button>
        <span className={styles.divider} aria-hidden="true">
          ·
        </span>
        <FeedbackWidget
          placement="top"
          align="right"
          autoOpen={autoOpenFeedback}
          submitted={feedbackSubmitted}
          initialRating={feedbackRating}
          version={extensionVersion || ''}
          onVote={onFeedbackVote}
          onDismiss={onFeedbackDismiss}
        />
      </div>
    </footer>
  );
}

export default Footer;
