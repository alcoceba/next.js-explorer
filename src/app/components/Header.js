import React from 'react';
import { ROUTER, THEME } from '../../helpers/constants';
import { SetTheme } from '../context/actions';
import { Context } from '../context/context';

import * as styles from './Header.module.css';
import Badge, { Variant as BadgeVariant } from './core/badge/Badge';
import BrandLogo from '../icons/BrandLogo';
import SunIcon from '../icons/SunIcon';
import MoonIcon from '../icons/MoonIcon';

const parseSafeHttpUrl = (url) => {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? trimmed : null;
  } catch {
    return null;
  }
};

function Header() {
  const [{ theme, appData }, dispatch] = React.useContext(Context);
  const router = appData.nextjsRouter;
  const version = appData.nextjsVersion;
  const react = appData.reactVersion;
  const pageUrl = parseSafeHttpUrl(appData.pageUrl);
  const isAppRouter = router === ROUTER.App;

  const handleOnThemeToggle = () => {
    dispatch(SetTheme(theme === THEME.Light ? THEME.Dark : THEME.Light));
  };

  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        <h1 className={styles.title}>
          <BrandLogo width="19" height="19" />
          <span>Next.js Explorer</span>
        </h1>
      </div>

      <div className={styles.labels}>
        <Badge
          variant={isAppRouter ? BadgeVariant.ACCENT : BadgeVariant.INFO}
          component="a"
          target="_blank"
          rel="noreferrer"
          href={`https://nextjs.org/docs/${isAppRouter ? 'app' : 'pages'}`}
        >
          {isAppRouter ? 'APP' : 'Pages'} Router
        </Badge>
        {version && (
          <Badge
            label="Next.js"
            component="a"
            target="_blank"
            rel="noreferrer"
            href="https://nextjs.org/blog"
          >
            v{version}
          </Badge>
        )}
        {react && (
          <Badge
            label="React"
            component="a"
            target="_blank"
            rel="noreferrer"
            href="https://react.dev/"
          >
            v{react}
          </Badge>
        )}
        {pageUrl && (
          <a
            className={styles.url}
            href={pageUrl}
            target="_blank"
            rel="noreferrer"
            title={pageUrl}
            aria-label={pageUrl}
          >
            <span className={styles.text}>{pageUrl}</span>
            <span className={styles.arrow} aria-hidden="true">
              ↗
            </span>
          </a>
        )}
      </div>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.theme}
          onClick={handleOnThemeToggle}
          tabIndex={0}
          aria-label="Toggle theme"
          title={theme === THEME.Light ? 'Switch to dark theme' : 'Switch to light theme'}
        >
          {theme === THEME.Light ? <SunIcon /> : <MoonIcon />}
        </button>
      </div>
    </header>
  );
}

export default Header;
