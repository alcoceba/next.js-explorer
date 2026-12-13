import React from 'react';
import { ROUTER, THEME_OPTIONS } from '../../helpers/constants';
import { SetTheme } from '../context/actions';
import { Context } from '../context/context';

import * as styles from './Header.module.css';
import Badge, { Variant as BadgeVariant } from './core/badge/Badge';
import BookOpenIcon from '../icons/BookOpenIcon';
import BrandLogo from '../icons/BrandLogo';
import CheckIcon from '../icons/CheckIcon';
import ChevronDownIcon from '../icons/ChevronDownIcon';
import PaletteIcon from '../icons/PaletteIcon';
import Popover from './core/popover/Popover';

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
          title={
            isAppRouter
              ? 'Open Next.js App Router documentation'
              : 'Open Next.js Pages Router documentation'
          }
        >
          <span className={styles.router}>
            <BookOpenIcon width="12" height="12" className={styles.book} />
            <span>{isAppRouter ? 'APP' : 'Pages'} Router</span>
          </span>
        </Badge>
        {version && (
          <Badge
            label="Next.js"
            component="a"
            target="_blank"
            rel="noreferrer"
            href="https://nextjs.org/blog"
            title="Open Next.js release blog"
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
            title="Open React documentation"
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
