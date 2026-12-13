import React from 'react';
import { ROUTER, THEME_OPTIONS } from '../../helpers/constants';
import { SetTheme } from '../context/actions';
import { Context } from '../context/context';

import * as styles from './Header.module.css';
import Badge, { Variant as BadgeVariant } from './core/badge/Badge';
import Popover from './core/popover/Popover';
import ChevronDownIcon from '../icons/ChevronDownIcon';

const PaletteIcon = (props) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    {...props}
  >
    <path
      d="M9 2.25a6.75 6.75 0 0 0 0 13.5h.75a1.5 1.5 0 0 0 1.5-1.5c0-.38-.14-.72-.38-.98a1.48 1.48 0 0 1-.37-.99c0-.83.67-1.5 1.5-1.5h1.13a2.62 2.62 0 0 0 2.62-2.63C15.75 4.88 12.73 2.25 9 2.25Z"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="6.25" cy="7.5" r="0.85" fill="currentColor" />
    <circle cx="9" cy="5.75" r="0.85" fill="currentColor" />
    <circle cx="11.75" cy="7.5" r="0.85" fill="currentColor" />
    <circle cx="6.75" cy="10.75" r="0.85" fill="currentColor" />
  </svg>
);

const CheckIcon = (props) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    {...props}
  >
    <path
      d="M4 9.5l3.25 3.25L14 5.5"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const AUTO_THEME_OPTIONS = THEME_OPTIONS.filter((option) => option.group === 'auto');
const PRESET_THEME_OPTIONS = THEME_OPTIONS.filter((option) => option.group !== 'auto');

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
  const [themeMenuOpen, setThemeMenuOpen] = React.useState(false);
  const router = appData.nextjsRouter;
  const version = appData.nextjsVersion;
  const react = appData.reactVersion;
  const pageUrl = parseSafeHttpUrl(appData.pageUrl);
  const isAppRouter = router === ROUTER.App;

  const activeThemeOption = THEME_OPTIONS.find((option) => option.id === theme) || THEME_OPTIONS[0];

  const handleCloseThemeMenu = React.useCallback(() => setThemeMenuOpen(false), []);

  const handleSelectTheme = (nextTheme) => {
    dispatch(SetTheme(nextTheme));
    setThemeMenuOpen(false);
  };

  const renderThemeOption = (option) => {
    const isActive = activeThemeOption.id === option.id;
    return (
      <button
        key={option.id}
        type="button"
        role="menuitemradio"
        aria-checked={isActive}
        className={`${styles.option} ${isActive ? styles.active : ''}`}
        onClick={() => handleSelectTheme(option.id)}
      >
        <span className={styles.swatches} aria-hidden="true">
          {option.swatches.map((color, index) => (
            <span
              key={`${option.id}-${index}`}
              className={styles.dot}
              style={{ backgroundColor: color }}
            />
          ))}
        </span>
        <span className={styles.label}>{option.label}</span>
        <span className={styles.check} aria-hidden="true">
          {isActive && <CheckIcon width="14" height="14" />}
        </span>
      </button>
    );
  };

  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        <h1 className={styles.title}>Next.js 🚀 Explorer</h1>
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
        <Popover
          open={themeMenuOpen}
          onClose={handleCloseThemeMenu}
          role="menu"
          align="right"
          ariaLabel="Select theme"
          trigger={
            <button
              type="button"
              className={`${styles.theme} ${themeMenuOpen ? styles.open : ''}`}
              onClick={() => setThemeMenuOpen((prev) => !prev)}
              aria-label="Theme"
              title={`Theme: ${activeThemeOption.label}`}
            >
              <PaletteIcon width="15" height="15" className={styles.icon} />
              <span
                className={styles.swatch}
                style={{
                  background: `linear-gradient(135deg, ${activeThemeOption.swatches[0]} 50%, ${activeThemeOption.swatches[1]} 50%)`,
                }}
                aria-hidden="true"
              />
              <span className={styles.current}>{activeThemeOption.label}</span>
              <ChevronDownIcon width="13" height="13" className={styles.chevron} />
            </button>
          }
        >
          <div className={styles.menu}>
            {AUTO_THEME_OPTIONS.map(renderThemeOption)}
            <div className={styles.divider} role="separator" />
            {PRESET_THEME_OPTIONS.map(renderThemeOption)}
          </div>
        </Popover>
      </div>
    </header>
  );
}

export default Header;
