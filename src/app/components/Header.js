import React from 'react';
import { classNames } from '../utils/classNames';
import { ROUTER, THEME } from '../../helpers/constants';
import { SetTheme } from '../context/actions';
import { Context } from '../context/context';

import * as styles from './Header.module.css';
import Badge, { Variant as BadgeVariant } from './core/badge/Badge';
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

  const handleOnThemeToggle = () => {
    dispatch(SetTheme(theme === THEME.Light ? THEME.Dark : THEME.Light));
  };

  return (
    <div className={styles.header}>
      <div className={styles.h1}>
        <h1>Next.js 🚀 Explorer</h1>
      </div>

      <div className={styles.labels}>
        <Badge
          label="Using"
          variant={BadgeVariant.ACCENT}
          component="a"
          target="_blank"
          rel="noreferrer"
          href={`https://nextjs.org/docs/${router === ROUTER.App ? 'app' : 'pages'}`}
        >
          {router === ROUTER.App ? 'APP' : 'Pages'} Router
        </Badge>
        {version && (
          <Badge
            label="Next.js"
            component="a"
            target="_blank"
            rel="noreferrer"
            href={'https://nextjs.org/blog'}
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
            href={'https://react.dev/'}
          >
            v{react}
          </Badge>
        )}
        {pageUrl && (
          <a className={styles.url} href={pageUrl} target="_blank" rel="noreferrer" title={pageUrl}>
            {pageUrl}
          </a>
        )}
      </div>

      <div
        className={classNames(styles.theme)}
        onClick={handleOnThemeToggle}
        role="button"
        tabIndex={0}
        aria-label="Toggle theme"
      >
        {theme === THEME.Light ? <SunIcon /> : <MoonIcon />}
      </div>
    </div>
  );
}

export default Header;
