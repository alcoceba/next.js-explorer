import PropTypes from 'prop-types';
import React from 'react';
import * as styles from './WorkspaceTabStrip.module.css';

export const formatTabLabel = (url, title, tabId) => {
  if (typeof url === 'string' && url.trim()) {
    try {
      const parsed = new URL(url.trim());
      const host = parsed.host.replace(/^www\./i, '');
      const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
      return `${host}${path}`;
    } catch {
      return url.trim();
    }
  }
  if (typeof title === 'string' && title.trim()) {
    return title.trim();
  }
  return `Tab #${tabId}`;
};

function WorkspaceTabStrip({
  singleTabMode = false,
  showOnboardingBanner = false,
  onToggleSingleTabMode,
  onDismissOnboarding,
}) {
  if (singleTabMode || !showOnboardingBanner) {
    return null;
  }

  return (
    <div className={styles.banner} role="region" aria-label="New feature: Single-Tab Mode">
      <div className={styles['banner-copy']}>
        <span className={styles['new-pill']}>NEW</span>
        <span className={styles['banner-text']}>
          <strong>Single-Tab Mode</strong> — Inspect all your Next.js tabs from one Explorer window
          and switch them from the header dropdown.
        </span>
      </div>
      <div className={styles['banner-actions']}>
        <button
          type="button"
          className={styles['enable-btn']}
          onClick={() => onToggleSingleTabMode?.(true)}
        >
          Enable
        </button>
        <button
          type="button"
          className={styles['dismiss-btn']}
          onClick={() => onDismissOnboarding?.()}
        >
          Not now
        </button>
      </div>
    </div>
  );
}

WorkspaceTabStrip.propTypes = {
  singleTabMode: PropTypes.bool,
  showOnboardingBanner: PropTypes.bool,
  onToggleSingleTabMode: PropTypes.func,
  onDismissOnboarding: PropTypes.func,
};

export default WorkspaceTabStrip;
