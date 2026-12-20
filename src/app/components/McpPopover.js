import React from 'react';
import browser from 'webextension-polyfill';
import { DEFAULT_MCP_PORT, MESSAGE_TYPE } from '../../helpers/constants';
import CheckIcon from '../icons/CheckIcon';
import CopyIcon from '../icons/CopyIcon';
import RefreshIcon from '../icons/RefreshIcon';
import { getMcpConfig } from '../utils/config';
import { copyToClipboard } from '../utils/copy';
import Drawer from './core/drawer/Drawer';
import Portal from './core/portal/Portal';

import * as styles from './McpPopover.module.css';

export const MCP_SERVER_VERSION = '0.2.0';
export const MCP_PACKAGE_SPEC = `nextjs-explorer-mcp@${MCP_SERVER_VERSION}`;
export const PRINT_TOKEN_COMMAND = `npx ${MCP_PACKAGE_SPEC} --print-token`;

const DRAWER_CLOSE_DURATION_MS = 250;
const SAFE_TOKEN_REGEX = /^[A-Za-z0-9._-]{16,256}$/;

const STATUS_LABELS = {
  connected: 'Connected',
  connecting: 'Connecting',
  disconnected: 'Disconnected',
};

const VALID_STATUSES = new Set(Object.keys(STATUS_LABELS));

const buildJsonConfigSnippet = ({ customPort }) => {
  const serverConfig = {
    command: 'npx',
    args: ['-y', MCP_PACKAGE_SPEC],
    ...(customPort ? { env: { NEXTJS_EXPLORER_MCP_PORT: String(customPort) } } : {}),
  };

  return JSON.stringify(
    {
      mcpServers: {
        'nextjs-explorer': serverConfig,
      },
    },
    null,
    2
  );
};

const SETUP_TABS = [
  {
    id: 'claude-code',
    label: 'Claude Code',
    hint: 'Run once in terminal',
    buildSnippet: ({ customPort }) => {
      const portFlag = customPort ? ` -e NEXTJS_EXPLORER_MCP_PORT=${customPort}` : '';
      return `claude mcp add nextjs-explorer${portFlag} -- npx -y ${MCP_PACKAGE_SPEC}`;
    },
  },
  {
    id: 'codex',
    label: 'Codex',
    hint: 'Run once (~/.codex/config.toml)',
    buildSnippet: ({ customPort }) => {
      const portFlag = customPort ? ` --env NEXTJS_EXPLORER_MCP_PORT=${customPort}` : '';
      return `codex mcp add nextjs-explorer${portFlag} -- npx -y ${MCP_PACKAGE_SPEC}`;
    },
  },
  {
    id: 'opencode',
    label: 'OpenCode',
    hint: 'Run once (~/.config/opencode/opencode.json)',
    buildSnippet: ({ customPort }) => {
      const portFlag = customPort ? ` --env NEXTJS_EXPLORER_MCP_PORT=${customPort}` : '';
      return `opencode mcp add nextjs-explorer --global${portFlag} -- npx -y ${MCP_PACKAGE_SPEC}`;
    },
  },
  {
    id: 'cursor',
    label: 'Cursor',
    hint: '.cursor/mcp.json or ~/.cursor/mcp.json',
    buildSnippet: buildJsonConfigSnippet,
  },
  {
    id: 'antigravity',
    label: 'Antigravity',
    hint: '~/.gemini/config/mcp_config.json',
    buildSnippet: buildJsonConfigSnippet,
  },
  {
    id: 'windsurf',
    label: 'Windsurf',
    hint: '~/.codeium/windsurf/mcp_config.json',
    buildSnippet: buildJsonConfigSnippet,
  },
];

const MCP_TOOLS = [
  {
    name: 'nextjs_explorer_list_tabs',
    description: 'List shared Next.js tabs, versions, and payload sizes',
  },
  {
    name: 'nextjs_explorer_get_page_summary',
    description: 'Router, build insights, server timing, and payload audit',
  },
  {
    name: 'nextjs_explorer_get_payload_hotspots',
    description: 'Top largest RSC Flight chunks or page props',
  },
  {
    name: 'nextjs_explorer_query_page_data',
    description: 'Read a bounded JSON slice at a specific path',
  },
  {
    name: 'nextjs_explorer_search_page_data',
    description: 'Search keys, values, or paths with text or regex',
  },
  {
    name: 'nextjs_explorer_get_resource_timings',
    description: 'Inspect passive Next.js asset & fetch resource timings',
  },
  {
    name: 'nextjs_explorer_get_snapshot_diff',
    description: 'Compare current payload against the previous refresh snapshot',
  },
];

const PROMPT_IDEAS = [
  {
    id: 'audit',
    category: 'Payload Audit',
    text: 'Audit my open Next.js tab and list the top 3 payload bloat fixes to stay under 128 KB.',
  },
  {
    id: 'rsc',
    category: 'RSC Modules',
    text: "Which 'use client' modules are inflating hydration here and could stay Server Components?",
  },
  {
    id: 'hotspots',
    category: 'Hotspots',
    text: 'Find the largest payload hotspots on this Next.js page and explain what is causing them.',
  },
];

const parseValidatedPort = (rawPort) => {
  const str = String(rawPort ?? '').trim();
  if (!/^\d+$/.test(str)) return null;
  const num = Number(str);
  return Number.isInteger(num) && num >= 1 && num <= 65535 ? num : null;
};

function McpPopover() {
  const [open, setOpen] = React.useState(false);
  const [drawerMounted, setDrawerMounted] = React.useState(false);
  const [drawerVisible, setDrawerVisible] = React.useState(false);
  const [status, setStatus] = React.useState('disconnected');
  const [enabled, setEnabled] = React.useState(false);
  const [portInput, setPortInput] = React.useState(String(DEFAULT_MCP_PORT));
  const [tokenInput, setTokenInput] = React.useState('');
  const [showToken, setShowToken] = React.useState(false);
  const [hasConfiguredToken, setHasConfiguredToken] = React.useState(false);
  const [isEditingConnection, setIsEditingConnection] = React.useState(false);
  const [sharedTabs, setSharedTabs] = React.useState([]);
  const [isRefreshingTabs, setIsRefreshingTabs] = React.useState(false);
  const [activeSetupTab, setActiveSetupTab] = React.useState(SETUP_TABS[0].id);
  const [error, setError] = React.useState(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState(null);

  const triggerRef = React.useRef(null);
  const tokenInputRef = React.useRef(null);
  const copyTimeoutRef = React.useRef(null);
  const closeTimeoutRef = React.useRef(null);
  const openRafRef = React.useRef(null);
  const isMountedRef = React.useRef(true);

  const applyLiveStatus = React.useCallback((payload, { syncPort = false } = {}) => {
    if (!payload || typeof payload !== 'object') return;
    if (typeof payload.status === 'string' && VALID_STATUSES.has(payload.status)) {
      setStatus(payload.status);
      if (payload.status === 'connected') {
        setIsEditingConnection(false);
      }
    }
    if (typeof payload.enabled === 'boolean') {
      setEnabled(payload.enabled);
    }
    if (typeof payload.hasToken === 'boolean') {
      setHasConfiguredToken(payload.hasToken);
    }
    if ('error' in payload) {
      setError(typeof payload.error === 'string' && payload.error ? payload.error : null);
    }
    if (Array.isArray(payload.sharedTabs)) {
      setSharedTabs(payload.sharedTabs);
    }
    if (
      syncPort &&
      typeof payload.port === 'number' &&
      Number.isInteger(payload.port) &&
      payload.port >= 1 &&
      payload.port <= 65535
    ) {
      setPortInput(String(payload.port));
    }
  }, []);

  const fetchStatus = React.useCallback(
    async ({ syncPort = false } = {}) => {
      const sendMessage = browser?.runtime?.sendMessage;
      if (typeof sendMessage !== 'function') return;

      setIsRefreshingTabs(true);
      try {
        const response = await sendMessage({ type: MESSAGE_TYPE.MCP_GET_STATUS });
        if (isMountedRef.current && response?.ok) {
          applyLiveStatus(response, { syncPort });
        }
      } catch {
        // Ignore transient runtime messaging failures
      } finally {
        if (isMountedRef.current) {
          setIsRefreshingTabs(false);
        }
      }
    },
    [applyLiveStatus]
  );

  React.useEffect(() => {
    isMountedRef.current = true;
    let active = true;

    Promise.resolve(getMcpConfig())
      .then((saved) => {
        if (!active) return;
        const resolvedPort = saved?.port || DEFAULT_MCP_PORT;
        const resolvedToken = typeof saved?.token === 'string' ? saved.token.trim() : '';
        setPortInput(String(resolvedPort));
        setTokenInput(resolvedToken);
        if (resolvedToken) {
          setHasConfiguredToken(true);
        }
        setEnabled(Boolean(saved?.enabled));
      })
      .catch(() => {});

    if (typeof browser?.runtime?.sendMessage !== 'function') {
      return () => {
        active = false;
        isMountedRef.current = false;
      };
    }

    fetchStatus({ syncPort: true });

    const onMessage = browser?.runtime?.onMessage;
    const handleRuntimeMessage = (message) => {
      if (!active || message?.type !== MESSAGE_TYPE.MCP_STATUS_CHANGED) return;
      applyLiveStatus(message.status);
    };

    if (typeof onMessage?.addListener === 'function') {
      onMessage.addListener(handleRuntimeMessage);
    }

    return () => {
      active = false;
      isMountedRef.current = false;
      if (typeof onMessage?.removeListener === 'function') {
        onMessage.removeListener(handleRuntimeMessage);
      }
    };
  }, [applyLiveStatus, fetchStatus]);

  React.useEffect(() => {
    clearTimeout(closeTimeoutRef.current);
    if (openRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(openRafRef.current);
      openRafRef.current = null;
    }

    if (open) {
      setDrawerMounted(true);
      fetchStatus();
      if (typeof requestAnimationFrame === 'function') {
        openRafRef.current = requestAnimationFrame(() => {
          openRafRef.current = requestAnimationFrame(() => {
            openRafRef.current = null;
            if (isMountedRef.current) {
              setDrawerVisible(true);
            }
          });
        });
      } else {
        setDrawerVisible(true);
      }
    } else {
      setDrawerVisible(false);
      setShowToken(false);
      setIsEditingConnection(false);
      setCopiedId(null);
      closeTimeoutRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setDrawerMounted(false);
        }
      }, DRAWER_CLOSE_DURATION_MS);
    }
  }, [open, fetchStatus]);

  React.useEffect(
    () => () => {
      clearTimeout(copyTimeoutRef.current);
      clearTimeout(closeTimeoutRef.current);
      if (openRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(openRafRef.current);
      }
    },
    []
  );

  const handleClose = React.useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  const requestConnect = async (rawPort, rawToken) => {
    const validatedPort = parseValidatedPort(rawPort);
    if (!validatedPort) {
      setError('Port must be an integer between 1 and 65535.');
      return;
    }

    const trimmedToken = typeof rawToken === 'string' ? rawToken.trim() : '';
    if (!trimmedToken) {
      setError('Paste your local pairing token from --print-token before connecting.');
      tokenInputRef.current?.focus();
      return;
    }

    if (!SAFE_TOKEN_REGEX.test(trimmedToken)) {
      setError(
        'Invalid pairing token format. Expected 16-256 characters using only letters, digits, ".", "_", or "-".'
      );
      tokenInputRef.current?.focus();
      return;
    }

    const sendMessage = browser?.runtime?.sendMessage;
    if (typeof sendMessage !== 'function') {
      setError('Extension background messaging is unavailable.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      const response = await sendMessage({
        type: MESSAGE_TYPE.MCP_CONNECT,
        config: {
          port: validatedPort,
          token: trimmedToken,
        },
      });

      if (response?.ok) {
        setHasConfiguredToken(true);
        setIsEditingConnection(false);
        applyLiveStatus(response, { syncPort: true });
      } else {
        setStatus('disconnected');
        setEnabled(false);
        setError(response?.error || 'Failed to connect to Local MCP Bridge.');
      }
    } catch (err) {
      setStatus('disconnected');
      setEnabled(false);
      setError(err?.message || 'Failed to connect to Local MCP Bridge.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const requestDisconnect = async () => {
    const sendMessage = browser?.runtime?.sendMessage;
    if (typeof sendMessage !== 'function') {
      setStatus('disconnected');
      setEnabled(false);
      setIsEditingConnection(false);
      setError(null);
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      const response = await sendMessage({ type: MESSAGE_TYPE.MCP_DISCONNECT });
      setIsEditingConnection(false);
      if (response?.ok) {
        applyLiveStatus(response);
      } else {
        setStatus('disconnected');
        setEnabled(false);
      }
    } catch {
      setIsEditingConnection(false);
      setStatus('disconnected');
      setEnabled(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const isActiveConnection = status === 'connected' || status === 'connecting';

  const handleReconnect = () => {
    if (isSubmitting) return;
    if (tokenInput.trim() && parseValidatedPort(portInput)) {
      requestConnect(portInput, tokenInput);
    } else {
      setIsEditingConnection(true);
      tokenInputRef.current?.focus();
    }
  };

  const handleToggleEnabled = () => {
    if (isSubmitting) return;

    if (enabled || isActiveConnection) {
      requestDisconnect();
      return;
    }

    setEnabled(true);
    setError(null);

    if (tokenInput.trim() && parseValidatedPort(portInput)) {
      requestConnect(portInput, tokenInput);
    } else {
      if (hasConfiguredToken) {
        setIsEditingConnection(true);
      }
      tokenInputRef.current?.focus();
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    requestConnect(portInput, tokenInput);
  };

  const parsedPortForSnippet = parseValidatedPort(portInput);
  const customPort =
    parsedPortForSnippet && parsedPortForSnippet !== DEFAULT_MCP_PORT ? parsedPortForSnippet : null;
  const currentSetupTab = SETUP_TABS.find((tab) => tab.id === activeSetupTab) || SETUP_TABS[0];
  const activeSnippet = currentSetupTab.buildSnippet({ customPort });

  const handleCopyText = async (id, text) => {
    const didCopy = await copyToClipboard(text);
    if (!didCopy) return;
    setCopiedId(id);
    clearTimeout(copyTimeoutRef.current);
    copyTimeoutRef.current = setTimeout(() => setCopiedId(null), 1500);
  };

  const statusLabel = STATUS_LABELS[status] || STATUS_LABELS.disconnected;
  const dotStatusClass = styles[status] || styles.disconnected;
  const badgeStatusClass = styles[`badge-${status}`] || styles['badge-disconnected'];
  const isConfiguredView = isActiveConnection || hasConfiguredToken;

  const renderIdeSetupTabs = () => (
    <div className={styles['ide-setup-inner']}>
      <div className={styles.tablist} role="tablist" aria-label="IDE setup instructions">
        {SETUP_TABS.map((tab) => {
          const isSelected = tab.id === currentSetupTab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`mcp-setup-tab-${tab.id}`}
              aria-selected={isSelected}
              aria-controls={`mcp-setup-panel-${tab.id}`}
              className={`${styles.tab} ${isSelected ? styles['tab-active'] : ''}`}
              onClick={() => {
                setActiveSetupTab(tab.id);
                if (copiedId === 'setup-snippet') setCopiedId(null);
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`mcp-setup-panel-${currentSetupTab.id}`}
        aria-labelledby={`mcp-setup-tab-${currentSetupTab.id}`}
        className={styles['setup-panel']}
      >
        <div className={styles['snippet-header']}>
          <span className={styles['snippet-hint']}>{currentSetupTab.hint}</span>
          <button
            type="button"
            className={styles['copy-btn']}
            onClick={() => handleCopyText('setup-snippet', activeSnippet)}
            aria-label={`Copy ${currentSetupTab.label} snippet`}
            title={`Copy ${currentSetupTab.label} snippet`}
          >
            {copiedId === 'setup-snippet' ? (
              <>
                <CheckIcon width="12" height="12" />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <CopyIcon width="12" height="12" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
        <pre className={styles['snippet-box']}>
          <code className={styles['snippet-code']}>{activeSnippet}</code>
        </pre>
      </div>
    </div>
  );

  return (
    <div className={styles.wrapper}>
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.trigger} ${open ? styles.open : ''}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Local MCP Bridge"
        aria-haspopup="dialog"
        aria-expanded={open}
        title={`Local MCP Bridge: ${statusLabel}`}
      >
        <span className={`${styles.dot} ${dotStatusClass}`} aria-hidden="true" />
        <span className={styles['trigger-label']}>MCP</span>
      </button>

      <Portal>
        {drawerMounted && (
          <div
            className={`${styles.overlay} ${drawerVisible ? styles['overlay-open'] : styles['overlay-closing']}`}
            aria-hidden={!open || undefined}
          >
            <div
              className={styles.backdrop}
              onClick={open ? handleClose : undefined}
              aria-hidden="true"
              data-testid="mcp-drawer-backdrop"
            />
            <div
              className={styles['drawer-slot']}
              role={open ? 'dialog' : undefined}
              aria-modal={open ? 'true' : undefined}
              aria-label={open ? 'Local MCP Bridge' : undefined}
            >
              <Drawer
                open={drawerMounted}
                onClose={handleClose}
                title="Local MCP Bridge"
                width={420}
                closeLabel="Close MCP panel"
                headerContent={
                  <div className={styles['drawer-header']}>
                    <div className={styles['section-title-group']}>
                      <h2 className={styles['panel-title']}>Local MCP Bridge</h2>
                      <span className={`${styles.badge} ${badgeStatusClass}`}>
                        <span className={`${styles.dot} ${dotStatusClass}`} aria-hidden="true" />
                        <span>{statusLabel}</span>
                      </span>
                    </div>

                    <label className={styles['switch-wrap']} title="Enable Local MCP Bridge">
                      <span className={styles['sr-only']}>Enable Local MCP Bridge</span>
                      <span className={styles.switch}>
                        <input
                          id="mcp-bridge-enabled"
                          type="checkbox"
                          role="switch"
                          aria-label="Enable Local MCP Bridge"
                          aria-checked={enabled}
                          checked={enabled}
                          disabled={isSubmitting}
                          onChange={handleToggleEnabled}
                          className={styles['switch-input']}
                        />
                        <span className={styles['switch-track']} aria-hidden="true">
                          <span className={styles['switch-thumb']} />
                        </span>
                      </span>
                    </label>
                  </div>
                }
              >
                <div className={styles.content}>
                  {error && (
                    <p className={styles.error} role="alert">
                      {error}
                    </p>
                  )}

                  {isConfiguredView ? (
                    <>
                      <section
                        className={`${styles.card} ${isActiveConnection ? styles['card-active'] : ''}`}
                      >
                        <div className={styles['connected-strip']}>
                          <div className={styles['connected-meta']}>
                            <code className={styles['connected-addr']}>
                              127.0.0.1:{parsedPortForSnippet || DEFAULT_MCP_PORT}
                            </code>
                            <span className={styles['connected-sub']}>
                              {status === 'connected'
                                ? 'Mutual HMAC-SHA256 · Read-only'
                                : status === 'connecting'
                                  ? 'Connecting…'
                                  : status === 'error'
                                    ? 'Connection error · Mutual HMAC-SHA256'
                                    : 'Disconnected · Saved local pairing'}
                            </span>
                          </div>
                          <div className={styles['connected-actions']}>
                            <button
                              type="button"
                              className={`${styles['inline-btn']} ${isEditingConnection ? styles['inline-btn-active'] : ''}`}
                              onClick={() => setIsEditingConnection((prev) => !prev)}
                              aria-expanded={isEditingConnection}
                              disabled={isSubmitting}
                            >
                              Edit
                            </button>
                            {isActiveConnection ? (
                              <button
                                type="button"
                                className={`${styles['inline-btn']} ${styles['inline-btn-disconnect']}`}
                                onClick={requestDisconnect}
                                disabled={isSubmitting}
                              >
                                Disconnect
                              </button>
                            ) : (
                              <button
                                type="button"
                                className={`${styles['inline-btn']} ${styles['inline-btn-reconnect']}`}
                                onClick={handleReconnect}
                                disabled={isSubmitting}
                              >
                                Reconnect
                              </button>
                            )}
                          </div>
                        </div>

                        <div
                          className={`${styles['edit-panel']} ${isEditingConnection ? styles['edit-panel-open'] : ''}`}
                          aria-hidden={!isEditingConnection || undefined}
                        >
                          <div className={styles['edit-panel-inner']}>
                            <form
                              className={styles['edit-form']}
                              onSubmit={handleSubmit}
                              noValidate
                            >
                              <div className={styles['form-row']}>
                                <div className={`${styles.field} ${styles['port-field']}`}>
                                  <label
                                    className={styles['field-label']}
                                    htmlFor="mcp-bridge-edit-port"
                                  >
                                    Port
                                  </label>
                                  <input
                                    id="mcp-bridge-edit-port"
                                    type="number"
                                    min={1}
                                    max={65535}
                                    step={1}
                                    inputMode="numeric"
                                    tabIndex={isEditingConnection ? 0 : -1}
                                    value={portInput}
                                    onChange={(event) => {
                                      setPortInput(event.target.value);
                                      if (error) setError(null);
                                    }}
                                    className={styles.input}
                                  />
                                </div>

                                <div className={`${styles.field} ${styles['token-field']}`}>
                                  <label
                                    className={styles['field-label']}
                                    htmlFor="mcp-bridge-edit-token"
                                  >
                                    Pairing Token
                                  </label>
                                  <div className={styles['token-row']}>
                                    <input
                                      ref={tokenInputRef}
                                      id="mcp-bridge-edit-token"
                                      type={showToken ? 'text' : 'password'}
                                      autoComplete="off"
                                      spellCheck={false}
                                      tabIndex={isEditingConnection ? 0 : -1}
                                      placeholder="Paste token from --print-token"
                                      value={tokenInput}
                                      onChange={(event) => {
                                        setTokenInput(event.target.value);
                                        if (error) setError(null);
                                      }}
                                      className={`${styles.input} ${styles['token-input']}`}
                                    />
                                    <button
                                      type="button"
                                      className={styles['token-toggle']}
                                      tabIndex={isEditingConnection ? 0 : -1}
                                      onClick={() => setShowToken((prev) => !prev)}
                                      aria-label={showToken ? 'Hide token' : 'Show token'}
                                      aria-pressed={showToken}
                                      title={showToken ? 'Hide token' : 'Show token'}
                                    >
                                      {showToken ? 'Hide' : 'Show'}
                                    </button>
                                  </div>
                                </div>
                              </div>

                              <div className={styles['form-actions']}>
                                <button
                                  type="submit"
                                  disabled={isSubmitting}
                                  tabIndex={isEditingConnection ? 0 : -1}
                                  className={styles.action}
                                >
                                  Save &amp; Reconnect
                                </button>
                                <button
                                  type="button"
                                  className={styles['cancel-btn']}
                                  tabIndex={isEditingConnection ? 0 : -1}
                                  onClick={() => setIsEditingConnection(false)}
                                  disabled={isSubmitting}
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          </div>
                        </div>
                      </section>

                      <section className={styles.card} aria-labelledby="mcp-shared-tabs-heading">
                        <div className={styles['section-header']}>
                          <div className={styles['section-title-group']}>
                            <h3 id="mcp-shared-tabs-heading" className={styles['section-title']}>
                              Shared Tabs
                            </h3>
                            <span className={styles['count-pill']}>{sharedTabs.length}</span>
                          </div>
                          <button
                            type="button"
                            className={styles['refresh-btn']}
                            onClick={() => fetchStatus()}
                            disabled={isRefreshingTabs}
                            aria-label="Refresh shared tabs"
                            title="Refresh shared tabs"
                          >
                            <RefreshIcon width="12" height="12" />
                            <span>Refresh</span>
                          </button>
                        </div>

                        {sharedTabs.length > 0 ? (
                          <ul className={styles['tabs-list']}>
                            {sharedTabs.map((tab) => {
                              const displayTitle = tab.title || tab.url || `Tab #${tab.tabId}`;
                              return (
                                <li key={tab.tabId} className={styles['tab-item']}>
                                  <div className={styles['tab-info']}>
                                    <span className={styles['tab-title']} title={displayTitle}>
                                      {displayTitle}
                                    </span>
                                    {tab.url && (
                                      <span className={styles['tab-url']} title={tab.url}>
                                        {tab.url}
                                      </span>
                                    )}
                                  </div>
                                  <span className={styles['tab-id-badge']}>Tab #{tab.tabId}</span>
                                </li>
                              );
                            })}
                          </ul>
                        ) : (
                          <p className={styles['empty-state']}>
                            Open any Next.js page in Next.js Explorer to share it with your local
                            MCP agent.
                          </p>
                        )}

                        <p className={styles['section-note']}>
                          Only open non-incognito Explorer tabs are shared.
                        </p>
                      </section>

                      <section className={styles.card} aria-labelledby="mcp-prompts-heading">
                        <div className={styles['section-header']}>
                          <h3 id="mcp-prompts-heading" className={styles['section-title']}>
                            Try asking your AI
                          </h3>
                          <span className={styles['count-pill']}>Click to copy</span>
                        </div>

                        <ul className={styles['prompts-list']}>
                          {PROMPT_IDEAS.map((prompt) => {
                            const promptCopyKey = `prompt-${prompt.id}`;
                            const isPromptCopied = copiedId === promptCopyKey;
                            return (
                              <li key={prompt.id} className={styles['prompt-item']}>
                                <div className={styles['prompt-content']}>
                                  <span className={styles['prompt-category']}>
                                    {prompt.category}
                                  </span>
                                  <p className={styles['prompt-text']}>{prompt.text}</p>
                                </div>
                                <button
                                  type="button"
                                  className={styles['copy-btn']}
                                  onClick={() => handleCopyText(promptCopyKey, prompt.text)}
                                  aria-label={`Copy ${prompt.category} prompt`}
                                  title={`Copy ${prompt.category} prompt`}
                                >
                                  {isPromptCopied ? (
                                    <>
                                      <CheckIcon width="12" height="12" />
                                      <span>Copied!</span>
                                    </>
                                  ) : (
                                    <>
                                      <CopyIcon width="12" height="12" />
                                      <span>Copy</span>
                                    </>
                                  )}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </section>

                      <details className={styles.accordion}>
                        <summary className={styles['accordion-summary']}>
                          <span className={styles['accordion-left']}>
                            <span className={styles.chevron} aria-hidden="true">
                              ▸
                            </span>
                            <span>IDE Setup Config</span>
                          </span>
                          <span className={styles['count-pill']}>{SETUP_TABS.length} clients</span>
                        </summary>
                        <div className={styles['accordion-body']}>{renderIdeSetupTabs()}</div>
                      </details>
                    </>
                  ) : (
                    <>
                      <form className={styles.card} onSubmit={handleSubmit} noValidate>
                        <div className={styles['step-row']}>
                          <div className={styles['step-header']}>
                            <span className={styles['step-num']} aria-hidden="true">
                              1
                            </span>
                            <span className={styles['step-title']}>Add to your AI agent</span>
                          </div>
                          <div className={styles['step-body']}>
                            <p className={styles['step-sub']}>
                              Your IDE starts the MCP server automatically — if your AI agent was
                              already running, restart it after updating the config.
                            </p>
                            {renderIdeSetupTabs()}
                          </div>
                        </div>

                        <hr className={styles['step-divider']} />

                        <div className={styles['step-row']}>
                          <div className={styles['step-header']}>
                            <span className={styles['step-num']} aria-hidden="true">
                              2
                            </span>
                            <span className={styles['step-title']}>
                              Pair once with your local token
                            </span>
                          </div>
                          <div className={styles['step-body']}>
                            <p className={styles['step-sub']}>
                              Run once in a terminal to read your private local token (saved in{' '}
                              <code>~/.nextjs-explorer/auth-token</code>, never in IDE configs):
                            </p>
                            <div className={styles['setup-panel']}>
                              <div className={styles['snippet-header']}>
                                <span className={styles['snippet-hint']}>Run once in terminal</span>
                                <button
                                  type="button"
                                  className={styles['copy-btn']}
                                  onClick={() =>
                                    handleCopyText('print-token-cmd', PRINT_TOKEN_COMMAND)
                                  }
                                  aria-label="Copy print-token command"
                                  title="Copy print-token command"
                                >
                                  {copiedId === 'print-token-cmd' ? (
                                    <>
                                      <CheckIcon width="12" height="12" />
                                      <span>Copied!</span>
                                    </>
                                  ) : (
                                    <>
                                      <CopyIcon width="12" height="12" />
                                      <span>Copy</span>
                                    </>
                                  )}
                                </button>
                              </div>
                              <pre className={styles['snippet-box']}>
                                <code className={styles['snippet-code']}>
                                  {PRINT_TOKEN_COMMAND}
                                </code>
                              </pre>
                            </div>

                            <div className={styles['form-row']}>
                              <div className={`${styles.field} ${styles['port-field']}`}>
                                <label className={styles['field-label']} htmlFor="mcp-bridge-port">
                                  Port
                                </label>
                                <input
                                  id="mcp-bridge-port"
                                  type="number"
                                  min={1}
                                  max={65535}
                                  step={1}
                                  inputMode="numeric"
                                  value={portInput}
                                  onChange={(event) => {
                                    setPortInput(event.target.value);
                                    if (error) setError(null);
                                  }}
                                  className={styles.input}
                                />
                              </div>

                              <div className={`${styles.field} ${styles['token-field']}`}>
                                <label className={styles['field-label']} htmlFor="mcp-bridge-token">
                                  Pairing Token
                                </label>
                                <div className={styles['token-row']}>
                                  <input
                                    ref={tokenInputRef}
                                    id="mcp-bridge-token"
                                    type={showToken ? 'text' : 'password'}
                                    autoComplete="off"
                                    spellCheck={false}
                                    placeholder="Paste token from --print-token"
                                    value={tokenInput}
                                    onChange={(event) => {
                                      setTokenInput(event.target.value);
                                      if (error) setError(null);
                                    }}
                                    className={`${styles.input} ${styles['token-input']}`}
                                  />
                                  <button
                                    type="button"
                                    className={styles['token-toggle']}
                                    onClick={() => setShowToken((prev) => !prev)}
                                    aria-label={showToken ? 'Hide token' : 'Show token'}
                                    aria-pressed={showToken}
                                    title={showToken ? 'Hide token' : 'Show token'}
                                  >
                                    {showToken ? 'Hide' : 'Show'}
                                  </button>
                                </div>
                              </div>
                            </div>

                            <div className={styles['form-actions']}>
                              <button
                                type="submit"
                                disabled={isSubmitting}
                                className={styles.action}
                              >
                                Connect to Local Bridge
                              </button>
                            </div>
                          </div>
                        </div>
                      </form>

                      {sharedTabs.length > 0 && (
                        <details className={styles.accordion}>
                          <summary className={styles['accordion-summary']}>
                            <span className={styles['accordion-left']}>
                              <span className={styles.chevron} aria-hidden="true">
                                ▸
                              </span>
                              <span>Ready to Share</span>
                            </span>
                            <span className={styles['count-pill']}>
                              {sharedTabs.length} {sharedTabs.length === 1 ? 'tab' : 'tabs'}
                            </span>
                          </summary>
                          <div className={styles['accordion-body']}>
                            <ul className={styles['tabs-list']}>
                              {sharedTabs.map((tab) => {
                                const displayTitle = tab.title || tab.url || `Tab #${tab.tabId}`;
                                return (
                                  <li key={tab.tabId} className={styles['tab-item']}>
                                    <div className={styles['tab-info']}>
                                      <span className={styles['tab-title']} title={displayTitle}>
                                        {displayTitle}
                                      </span>
                                      {tab.url && (
                                        <span className={styles['tab-url']} title={tab.url}>
                                          {tab.url}
                                        </span>
                                      )}
                                    </div>
                                    <span className={styles['tab-id-badge']}>Tab #{tab.tabId}</span>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        </details>
                      )}

                      <details className={styles.accordion}>
                        <summary className={styles['accordion-summary']}>
                          <span className={styles['accordion-left']}>
                            <span className={styles.chevron} aria-hidden="true">
                              ▸
                            </span>
                            <span>Once connected, try asking…</span>
                          </span>
                          <span className={styles['count-pill']}>
                            {PROMPT_IDEAS.length} prompts
                          </span>
                        </summary>
                        <div className={styles['accordion-body']}>
                          <ul className={styles['prompts-list']}>
                            {PROMPT_IDEAS.map((prompt) => {
                              const promptCopyKey = `prompt-${prompt.id}`;
                              const isPromptCopied = copiedId === promptCopyKey;
                              return (
                                <li key={prompt.id} className={styles['prompt-item']}>
                                  <div className={styles['prompt-content']}>
                                    <span className={styles['prompt-category']}>
                                      {prompt.category}
                                    </span>
                                    <p className={styles['prompt-text']}>{prompt.text}</p>
                                  </div>
                                  <button
                                    type="button"
                                    className={styles['copy-btn']}
                                    onClick={() => handleCopyText(promptCopyKey, prompt.text)}
                                    aria-label={`Copy ${prompt.category} prompt`}
                                    title={`Copy ${prompt.category} prompt`}
                                  >
                                    {isPromptCopied ? (
                                      <>
                                        <CheckIcon width="12" height="12" />
                                        <span>Copied!</span>
                                      </>
                                    ) : (
                                      <>
                                        <CopyIcon width="12" height="12" />
                                        <span>Copy</span>
                                      </>
                                    )}
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      </details>
                    </>
                  )}

                  <details className={styles.accordion}>
                    <summary className={styles['accordion-summary']}>
                      <span className={styles['accordion-left']}>
                        <span className={styles.chevron} aria-hidden="true">
                          ▸
                        </span>
                        <span>What can the AI read?</span>
                      </span>
                      <span className={styles['count-pill']}>{MCP_TOOLS.length} tools</span>
                    </summary>

                    <div className={styles['accordion-body']}>
                      <ul className={styles['tools-list']}>
                        {MCP_TOOLS.map((tool) => (
                          <li key={tool.name} className={styles['tool-item']}>
                            <code className={styles['tool-name']}>{tool.name}</code>
                            <span className={styles['tool-desc']}>{tool.description}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </details>

                  <p className={styles.privacy}>
                    127.0.0.1 loopback only · Mutual HMAC-SHA256 · Read-only · Never incognito
                  </p>
                </div>
              </Drawer>
            </div>
          </div>
        )}
      </Portal>
    </div>
  );
}

export default McpPopover;
