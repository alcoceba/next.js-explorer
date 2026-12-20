import PropTypes from 'prop-types';
import React from 'react';
import browser from 'webextension-polyfill';
import { FEATURE_FLAGS, ROUTER, THEME_OPTIONS } from '../../helpers/constants';
import { SetTheme } from '../context/actions';
import { Context } from '../context/context';
import { classNames } from '../utils/classNames';
import { formatSize } from '../utils/object';

import * as styles from './Header.module.css';
import Badge, { Variant as BadgeVariant } from './core/badge/Badge';
import BookOpenIcon from '../icons/BookOpenIcon';
import BrandLogo from '../icons/BrandLogo';
import CheckIcon from '../icons/CheckIcon';
import ChevronDownIcon from '../icons/ChevronDownIcon';
import PaletteIcon from '../icons/PaletteIcon';
import RefreshIcon from '../icons/RefreshIcon';
import Popover from './core/popover/Popover';
import McpPopover from './McpPopover';
import { formatTabLabel } from './WorkspaceTabStrip';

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

const getSourceTabId = () => {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('id');
  if (!raw || !/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

const parseNumericTabId = (tabId) => {
  if (typeof tabId === 'number') {
    return Number.isInteger(tabId) && tabId > 0 ? tabId : null;
  }
  if (typeof tabId === 'string' && /^\d+$/.test(tabId)) {
    const parsed = Number(tabId);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
};

const focusBrowserTab = async (tabId, fallbackUrl) => {
  const numericTabId = parseNumericTabId(tabId);
  const safeUrl = parseSafeHttpUrl(fallbackUrl);

  if (numericTabId && typeof browser?.tabs?.update === 'function') {
    try {
      const updatedTab = await browser.tabs.update(numericTabId, { active: true });
      if (updatedTab?.windowId && typeof browser?.windows?.update === 'function') {
        await browser.windows.update(updatedTab.windowId, { focused: true }).catch(() => {});
      }
      return true;
    } catch {
      if (safeUrl && typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(safeUrl, '_blank', 'noopener,noreferrer');
      }
      return false;
    }
  }

  if (safeUrl && typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(safeUrl, '_blank', 'noopener,noreferrer');
  }
  return false;
};

function Header({
  onRefresh,
  isRefreshing = false,
  hasNewData = false,
  onOpenGuide,
  isGuideOpen = false,
  sourceTabId = null,
  singleTabMode = false,
  workspaceTabs = [],
  onSelectWorkspaceTab,
  onCloseWorkspaceTab,
  onToggleSingleTabMode,
}) {
  const [{ theme, appData }, dispatch] = React.useContext(Context);
  const [themeMenuOpen, setThemeMenuOpen] = React.useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = React.useState(false);
  const [workspaceQuery, setWorkspaceQuery] = React.useState('');
  const router = appData.nextjsRouter;
  const version = appData.nextjsVersion;
  const react = appData.reactVersion;
  const pageUrl = parseSafeHttpUrl(appData.pageUrl);
  const isAppRouter = router === ROUTER.App;
  const isRefreshStale = Boolean(hasNewData && !isRefreshing && onRefresh);

  const activeThemeOption = THEME_OPTIONS.find((option) => option.id === theme) || THEME_OPTIONS[0];
  const resolvedSourceTabId = parseNumericTabId(sourceTabId) ?? getSourceTabId();
  const activeTabKey =
    sourceTabId !== null && sourceTabId !== undefined
      ? String(sourceTabId)
      : resolvedSourceTabId !== null
        ? String(resolvedSourceTabId)
        : null;

  const effectiveWorkspaceTabs = React.useMemo(() => {
    if (workspaceTabs.length > 0) return workspaceTabs;
    if (!singleTabMode || !pageUrl) return [];
    return [
      {
        tabId: activeTabKey || 'current',
        url: pageUrl,
        title: appData.pageTitle || '',
        router,
        size: appData.pageDataSize || 0,
        hasNewData,
      },
    ];
  }, [
    workspaceTabs,
    singleTabMode,
    pageUrl,
    activeTabKey,
    appData.pageTitle,
    appData.pageDataSize,
    router,
    hasNewData,
  ]);

  const activeWorkspaceTab = React.useMemo(
    () =>
      effectiveWorkspaceTabs.find((tab) => activeTabKey && String(tab.tabId) === activeTabKey) ||
      effectiveWorkspaceTabs[0] ||
      null,
    [effectiveWorkspaceTabs, activeTabKey]
  );

  const filteredWorkspaceTabs = React.useMemo(() => {
    const query = workspaceQuery.trim().toLowerCase();
    if (!query) return effectiveWorkspaceTabs;
    return effectiveWorkspaceTabs.filter((tab) => {
      const label = formatTabLabel(tab.url, tab.title, tab.tabId).toLowerCase();
      const fullUrl = (tab.url || '').toLowerCase();
      const title = (tab.title || '').toLowerCase();
      return label.includes(query) || fullUrl.includes(query) || title.includes(query);
    });
  }, [effectiveWorkspaceTabs, workspaceQuery]);

  const hasInactiveUpdates = React.useMemo(
    () =>
      effectiveWorkspaceTabs.some(
        (tab) => tab.hasNewData && (!activeTabKey || String(tab.tabId) !== activeTabKey)
      ),
    [effectiveWorkspaceTabs, activeTabKey]
  );

  const activeTabLabel = formatTabLabel(
    pageUrl || activeWorkspaceTab?.url,
    appData.pageTitle || activeWorkspaceTab?.title,
    activeTabKey || activeWorkspaceTab?.tabId || ''
  );

  const handleCloseThemeMenu = React.useCallback(() => setThemeMenuOpen(false), []);
  const handleCloseWorkspaceMenu = React.useCallback(() => {
    setWorkspaceMenuOpen(false);
    setWorkspaceQuery('');
  }, []);

  React.useEffect(() => {
    if (!singleTabMode) {
      setWorkspaceMenuOpen(false);
      setWorkspaceQuery('');
    }
  }, [singleTabMode]);

  const handleSelectTheme = (nextTheme) => {
    dispatch(SetTheme(nextTheme));
    setThemeMenuOpen(false);
  };

  const handleSourceUrlClick = async (event) => {
    if (!resolvedSourceTabId || typeof browser?.tabs?.update !== 'function') {
      return;
    }

    event.preventDefault();
    await focusBrowserTab(resolvedSourceTabId, pageUrl);
  };

  const handleSelectWorkspaceItem = (tabId) => {
    setWorkspaceMenuOpen(false);
    setWorkspaceQuery('');
    onSelectWorkspaceTab?.(tabId);
  };

  const handleToggleWorkspaceMode = (nextEnabled) => {
    if (!nextEnabled) {
      setWorkspaceMenuOpen(false);
      setWorkspaceQuery('');
    }
    onToggleSingleTabMode?.(nextEnabled);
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
        {singleTabMode && effectiveWorkspaceTabs.length > 0 ? (
          <div className={styles.switcher}>
            <Popover
              open={workspaceMenuOpen}
              onClose={handleCloseWorkspaceMenu}
              role="dialog"
              align="left"
              ariaLabel="Workspace tabs"
              trigger={
                <button
                  type="button"
                  className={classNames(
                    styles['switcher-trigger'],
                    workspaceMenuOpen && styles['switcher-open']
                  )}
                  onClick={() => setWorkspaceMenuOpen((prev) => !prev)}
                  aria-label={`Switch inspected tab (${effectiveWorkspaceTabs.length} ${
                    effectiveWorkspaceTabs.length === 1 ? 'tab' : 'tabs'
                  })`}
                  title={
                    pageUrl
                      ? `${pageUrl} — Click to switch inspected tabs`
                      : 'Click to switch inspected tabs'
                  }
                >
                  {hasInactiveUpdates && (
                    <span
                      className={styles['switcher-dot']}
                      aria-label="Other tabs have new data"
                      title="Other tabs have new data"
                    />
                  )}
                  <span className={styles.text}>{activeTabLabel}</span>
                  <span className={styles['switcher-count']}>
                    {effectiveWorkspaceTabs.length}{' '}
                    {effectiveWorkspaceTabs.length === 1 ? 'tab' : 'tabs'}
                  </span>
                  <ChevronDownIcon width="11" height="11" className={styles.chevron} />
                </button>
              }
            >
              <div className={styles['ws-menu']}>
                <div className={styles['ws-header']}>
                  <span className={styles['ws-title']}>Workspace Tabs</span>
                  <span className={styles['ws-badge']}>
                    {effectiveWorkspaceTabs.length}{' '}
                    {effectiveWorkspaceTabs.length === 1 ? 'tab' : 'tabs'}
                  </span>
                </div>

                {effectiveWorkspaceTabs.length >= 4 && (
                  <div className={styles['ws-search']}>
                    <input
                      type="search"
                      className={styles['ws-search-input']}
                      value={workspaceQuery}
                      onChange={(event) => setWorkspaceQuery(event.target.value)}
                      placeholder="Filter tabs by URL or title..."
                      aria-label="Filter workspace tabs"
                    />
                  </div>
                )}

                <div className={styles['ws-list']} role="list" aria-label="Inspected Next.js tabs">
                  {filteredWorkspaceTabs.length === 0 ? (
                    <div className={styles['ws-empty']}>No matching tabs</div>
                  ) : (
                    filteredWorkspaceTabs.map((tab) => {
                      const isActive = Boolean(activeTabKey && String(tab.tabId) === activeTabKey);
                      const isTabAppRouter = tab.router === ROUTER.App;
                      const label = formatTabLabel(tab.url, tab.title, tab.tabId);
                      const canClose =
                        effectiveWorkspaceTabs.length > 1 &&
                        typeof onCloseWorkspaceTab === 'function';

                      return (
                        <div
                          key={tab.tabId}
                          role="listitem"
                          className={classNames(
                            styles['ws-item'],
                            isActive && styles['ws-item-active']
                          )}
                        >
                          <button
                            type="button"
                            className={styles['ws-select']}
                            aria-current={isActive ? 'true' : undefined}
                            onClick={() => handleSelectWorkspaceItem(tab.tabId)}
                            title={tab.url || tab.title || label}
                          >
                            <span className={styles['ws-item-body']}>
                              <span className={styles['ws-item-top']}>
                                <span className={styles['ws-item-label']}>{label}</span>
                                {tab.hasNewData && (
                                  <span className={styles['ws-stale']}>Updated</span>
                                )}
                              </span>
                              <span className={styles['ws-item-meta']}>
                                <span
                                  className={classNames(
                                    styles['ws-router'],
                                    isTabAppRouter
                                      ? styles['ws-router-app']
                                      : styles['ws-router-pages']
                                  )}
                                >
                                  {isTabAppRouter ? 'APP' : 'Pages'}
                                </span>
                                {tab.size > 0 && (
                                  <span className={styles['ws-item-size']}>
                                    {formatSize(tab.size)}
                                  </span>
                                )}
                                {tab.size > 0 && tab.title && <span aria-hidden="true">·</span>}
                                {tab.title && (
                                  <span className={styles['ws-item-title']}>{tab.title}</span>
                                )}
                              </span>
                            </span>
                            {isActive && (
                              <span className={styles['ws-check']} aria-hidden="true">
                                <CheckIcon width="13" height="13" />
                              </span>
                            )}
                          </button>

                          <div className={styles['ws-item-actions']}>
                            <button
                              type="button"
                              className={styles['ws-icon-btn']}
                              onClick={() => focusBrowserTab(tab.tabId, tab.url)}
                              aria-label={`View browser tab for ${label}`}
                              title="Switch to browser tab"
                            >
                              ↗
                            </button>
                            {canClose && (
                              <button
                                type="button"
                                className={styles['ws-icon-btn']}
                                onClick={() => onCloseWorkspaceTab(tab.tabId)}
                                aria-label={`Remove ${label} from workspace`}
                                title="Remove from workspace (keeps browser tab open)"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {typeof onToggleSingleTabMode === 'function' && (
                  <div className={styles['ws-footer']}>
                    <label
                      className={styles['ws-toggle']}
                      title="Reuse one Explorer window for all inspected Next.js tabs"
                    >
                      <span className={styles['ws-toggle-label']}>Single-Tab Mode</span>
                      <span className={styles['ws-switch']}>
                        <input
                          type="checkbox"
                          role="switch"
                          aria-label="Single-Tab Mode"
                          aria-checked={singleTabMode}
                          checked={singleTabMode}
                          onChange={(event) => handleToggleWorkspaceMode(event.target.checked)}
                          className={styles['ws-switch-input']}
                        />
                        <span className={styles['ws-switch-track']} aria-hidden="true">
                          <span className={styles['ws-switch-thumb']} />
                        </span>
                      </span>
                    </label>
                  </div>
                )}
              </div>
            </Popover>
            {pageUrl && (
              <a
                className={styles['switcher-visit']}
                href={pageUrl}
                target="_blank"
                rel="noreferrer"
                title={`View tab: ${pageUrl}`}
                aria-label={`View tab: ${pageUrl}`}
                onClick={handleSourceUrlClick}
              >
                View tab ↗
              </a>
            )}
          </div>
        ) : (
          pageUrl && (
            <a
              className={styles.url}
              href={pageUrl}
              target="_blank"
              rel="noreferrer"
              title={`View tab: ${pageUrl}`}
              aria-label={`View tab: ${pageUrl}`}
              onClick={handleSourceUrlClick}
            >
              <span className={styles.text}>{pageUrl}</span>
              <span className={styles.action} aria-hidden="true">
                View tab ↗
              </span>
            </a>
          )
        )}
      </div>

      <div className={styles.actions}>
        {FEATURE_FLAGS.MCP_BRIDGE && <McpPopover />}
        {onRefresh && (
          <button
            type="button"
            className={`${styles.refresh} ${isRefreshStale ? styles['refresh-stale'] : ''}`}
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label={
              isRefreshStale ? 'Refresh page data — New data available' : 'Refresh page data'
            }
            title={
              isRefreshing
                ? 'Refreshing page data & network...'
                : isRefreshStale
                  ? 'New data available — click to refresh page data & network'
                  : 'Refresh page data & network'
            }
          >
            <RefreshIcon
              width="14"
              height="14"
              className={`${styles.icon} ${isRefreshing ? styles.spinning : ''}`}
            />
            {isRefreshStale ? (
              <span className={styles['refresh-status']} role="status" aria-live="polite">
                <span className={styles['refresh-dot']} aria-hidden="true" />
                <span>New data available</span>
              </span>
            ) : (
              <span className={styles['refresh-label']}>
                {isRefreshing ? 'Refreshing…' : 'Refresh'}
              </span>
            )}
          </button>
        )}
        {onOpenGuide && (
          <button
            type="button"
            className={`${styles.guide} ${isGuideOpen ? styles.open : ''}`}
            onClick={onOpenGuide}
            aria-label="Guide"
            aria-haspopup="dialog"
            aria-expanded={isGuideOpen}
            title="Open Explorer Guide"
          >
            <BookOpenIcon width="14" height="14" className={styles.icon} />
            <span className={styles['guide-label']}>Guide</span>
          </button>
        )}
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

Header.propTypes = {
  onRefresh: PropTypes.func,
  isRefreshing: PropTypes.bool,
  hasNewData: PropTypes.bool,
  onOpenGuide: PropTypes.func,
  isGuideOpen: PropTypes.bool,
  sourceTabId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  singleTabMode: PropTypes.bool,
  workspaceTabs: PropTypes.arrayOf(
    PropTypes.shape({
      tabId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
      url: PropTypes.string,
      title: PropTypes.string,
      router: PropTypes.string,
      size: PropTypes.number,
      hasNewData: PropTypes.bool,
    })
  ),
  onSelectWorkspaceTab: PropTypes.func,
  onCloseWorkspaceTab: PropTypes.func,
  onToggleSingleTabMode: PropTypes.func,
};

export default Header;
