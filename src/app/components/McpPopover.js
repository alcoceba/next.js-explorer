import React from 'react';
import browser from 'webextension-polyfill';
import { DEFAULT_MCP_PORT, MESSAGE_TYPE } from '../../helpers/constants';
import CheckIcon from '../icons/CheckIcon';
import CopyIcon from '../icons/CopyIcon';
import NetworkIcon from '../icons/NetworkIcon';
import PanelRightIcon from '../icons/PanelRightIcon';
import RefreshIcon from '../icons/RefreshIcon';
import SearchIcon from '../icons/SearchIcon';
import SparklesIcon from '../icons/SparklesIcon';
import ToolsIcon from '../icons/ToolsIcon';
import { getMcpConfig } from '../utils/config';
import { copyToClipboard } from '../utils/copy';
import Drawer from './core/drawer/Drawer';
import Portal from './core/portal/Portal';

import * as styles from './McpPopover.module.css';

export const MCP_SERVER_VERSION = '0.4.0';
export const MCP_PACKAGE_SPEC = `nextjs-explorer-mcp@${MCP_SERVER_VERSION}`;

const DRAWER_CLOSE_DURATION_MS = 250;

const VALID_STATUSES = new Set(['connected', 'connecting', 'disconnected']);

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
  {
    name: 'nextjs_explorer_get_chunk_graph',
    description: 'Inspect RSC chunk topology, duplicate client props, and Mermaid graph',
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
  const [sharedTabs, setSharedTabs] = React.useState([]);
  const [isRefreshingTabs, setIsRefreshingTabs] = React.useState(false);
  const [activeSetupTab, setActiveSetupTab] = React.useState(SETUP_TABS[0].id);
  const [error, setError] = React.useState(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState(null);

  const triggerRef = React.useRef(null);
  const copyTimeoutRef = React.useRef(null);
  const closeTimeoutRef = React.useRef(null);
  const openRafRef = React.useRef(null);
  const isMountedRef = React.useRef(true);

  const applyLiveStatus = React.useCallback((payload, { syncPort = false } = {}) => {
    if (!payload || typeof payload !== 'object') return;
    if (typeof payload.status === 'string' && VALID_STATUSES.has(payload.status)) {
      setStatus(payload.status);
    }
    if (typeof payload.enabled === 'boolean') {
      setEnabled(payload.enabled);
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
        setPortInput(String(resolvedPort));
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

  const requestConnect = async (rawPort = portInput) => {
    const validatedPort = parseValidatedPort(rawPort);
    if (!validatedPort) {
      setError('Port must be an integer between 1 and 65535.');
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
        config: { port: validatedPort },
      });

      if (response?.ok) {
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
      setError(null);
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      const response = await sendMessage({ type: MESSAGE_TYPE.MCP_DISCONNECT });
      if (response?.ok) {
        applyLiveStatus(response);
      } else {
        setStatus('disconnected');
        setEnabled(false);
      }
    } catch {
      setStatus('disconnected');
      setEnabled(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleEnabled = () => {
    if (isSubmitting) return;
    if (enabled || status === 'connected' || status === 'connecting') {
      requestDisconnect();
      return;
    }
    requestConnect(portInput);
  };

  const handlePortSubmit = (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    requestConnect(portInput);
  };

  const parsedPortForSnippet = parseValidatedPort(portInput);
  const activePort = parsedPortForSnippet || DEFAULT_MCP_PORT;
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

  const effectiveVisualStatus =
    status === 'connected' ? 'connected' : enabled ? 'connecting' : 'disconnected';
  const statusLabel = status === 'connected' ? 'Connected' : enabled ? 'Waiting for IDE' : 'Off';
  const dotStatusClass = styles[effectiveVisualStatus] || styles.disconnected;
  const badgeStatusClass = styles[`badge-${effectiveVisualStatus}`] || styles['badge-disconnected'];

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

  const renderPromptsList = () => (
    <ul className={styles['prompts-list']}>
      {PROMPT_IDEAS.map((prompt) => {
        const promptCopyKey = `prompt-${prompt.id}`;
        const isPromptCopied = copiedId === promptCopyKey;
        return (
          <li key={prompt.id} className={styles['prompt-item']}>
            <div className={styles['prompt-content']}>
              <span className={styles['prompt-category']}>{prompt.category}</span>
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
  );

  const renderSharedTabsList = () =>
    sharedTabs.length > 0 ? (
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
        Open any Next.js page in Next.js Explorer to share it with your local MCP agent.
      </p>
    );

  return (
    <div className={styles.wrapper}>
      <button
        ref={triggerRef}
        type="button"
        data-tour="mcp"
        className={`${styles.trigger} ${status === 'connected' ? styles['trigger-connected'] : ''} ${open ? styles.open : ''}`}
        data-status={status}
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
                      <SparklesIcon
                        width="15"
                        height="15"
                        className={styles['header-icon']}
                        aria-hidden="true"
                      />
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

                  <section className={`${styles.card} ${enabled ? styles['card-active'] : ''}`}>
                    <div className={styles['connected-strip']}>
                      <div className={styles['connected-meta']}>
                        <code className={styles['connected-addr']}>127.0.0.1:{activePort}</code>
                        <span className={styles['connected-sub']}>
                          {status === 'connected'
                            ? 'Multi-IDE · Read-only'
                            : enabled
                              ? 'Waiting for your AI IDE to start nextjs-explorer-mcp…'
                              : 'Toggle on to connect your local AI IDE'}
                        </span>
                      </div>
                      <div className={styles['connected-actions']}>
                        {enabled ? (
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
                            onClick={() => requestConnect(portInput)}
                            disabled={isSubmitting}
                          >
                            Connect
                          </button>
                        )}
                      </div>
                    </div>
                  </section>

                  {status === 'connected' ? (
                    <>
                      <section className={styles.card} aria-labelledby="mcp-shared-tabs-heading">
                        <div className={styles['section-header']}>
                          <div className={styles['section-title-group']}>
                            <PanelRightIcon
                              width="13"
                              height="13"
                              className={styles['section-icon']}
                              aria-hidden="true"
                            />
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

                        {renderSharedTabsList()}

                        <p className={styles['section-note']}>
                          Only open non-incognito Explorer tabs are shared.
                        </p>
                      </section>

                      <section className={styles.card} aria-labelledby="mcp-prompts-heading">
                        <div className={styles['section-header']}>
                          <div className={styles['section-title-group']}>
                            <SparklesIcon
                              width="13"
                              height="13"
                              className={styles['section-icon']}
                              aria-hidden="true"
                            />
                            <h3 id="mcp-prompts-heading" className={styles['section-title']}>
                              Try asking your AI
                            </h3>
                          </div>
                          <span className={styles['count-pill']}>Click to copy</span>
                        </div>
                        {renderPromptsList()}
                      </section>

                      <details className={styles.accordion}>
                        <summary className={styles['accordion-summary']}>
                          <span className={styles['accordion-left']}>
                            <span className={styles.chevron} aria-hidden="true">
                              ▸
                            </span>
                            <ToolsIcon
                              width="13"
                              height="13"
                              className={styles['section-icon']}
                              aria-hidden="true"
                            />
                            <span>IDE Setup Config</span>
                          </span>
                          <span className={styles['count-pill']}>{SETUP_TABS.length} clients</span>
                        </summary>
                        <div className={styles['accordion-body']}>{renderIdeSetupTabs()}</div>
                      </details>
                    </>
                  ) : (
                    <>
                      <section className={styles.card} aria-labelledby="mcp-setup-heading">
                        <div className={styles['section-header']}>
                          <div className={styles['section-title-group']}>
                            <ToolsIcon
                              width="13"
                              height="13"
                              className={styles['section-icon']}
                              aria-hidden="true"
                            />
                            <h3 id="mcp-setup-heading" className={styles['section-title']}>
                              Add to your AI agent (once)
                            </h3>
                          </div>
                        </div>
                        <p className={styles['step-sub']}>
                          Your IDE launches the local bridge automatically and shares it across
                          multiple windows — just toggle the switch above to connect.
                        </p>
                        {renderIdeSetupTabs()}
                      </section>

                      {sharedTabs.length > 0 && (
                        <details className={styles.accordion}>
                          <summary className={styles['accordion-summary']}>
                            <span className={styles['accordion-left']}>
                              <span className={styles.chevron} aria-hidden="true">
                                ▸
                              </span>
                              <PanelRightIcon
                                width="13"
                                height="13"
                                className={styles['section-icon']}
                                aria-hidden="true"
                              />
                              <span>Ready to Share</span>
                            </span>
                            <span className={styles['count-pill']}>
                              {sharedTabs.length} {sharedTabs.length === 1 ? 'tab' : 'tabs'}
                            </span>
                          </summary>
                          <div className={styles['accordion-body']}>{renderSharedTabsList()}</div>
                        </details>
                      )}

                      <details className={styles.accordion}>
                        <summary className={styles['accordion-summary']}>
                          <span className={styles['accordion-left']}>
                            <span className={styles.chevron} aria-hidden="true">
                              ▸
                            </span>
                            <SparklesIcon
                              width="13"
                              height="13"
                              className={styles['section-icon']}
                              aria-hidden="true"
                            />
                            <span>Once connected, try asking…</span>
                          </span>
                          <span className={styles['count-pill']}>
                            {PROMPT_IDEAS.length} prompts
                          </span>
                        </summary>
                        <div className={styles['accordion-body']}>{renderPromptsList()}</div>
                      </details>
                    </>
                  )}

                  <details className={styles.accordion}>
                    <summary className={styles['accordion-summary']}>
                      <span className={styles['accordion-left']}>
                        <span className={styles.chevron} aria-hidden="true">
                          ▸
                        </span>
                        <SearchIcon
                          width="13"
                          height="13"
                          className={styles['section-icon']}
                          aria-hidden="true"
                        />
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

                  <details className={styles.accordion}>
                    <summary className={styles['accordion-summary']}>
                      <span className={styles['accordion-left']}>
                        <span className={styles.chevron} aria-hidden="true">
                          ▸
                        </span>
                        <NetworkIcon
                          width="13"
                          height="13"
                          className={styles['section-icon']}
                          aria-hidden="true"
                        />
                        <span>Advanced (Custom Port)</span>
                      </span>
                      <span className={styles['count-pill']}>{activePort}</span>
                    </summary>
                    <div className={styles['accordion-body']}>
                      <form className={styles['edit-form']} onSubmit={handlePortSubmit} noValidate>
                        <div className={styles['form-row']}>
                          <div className={`${styles.field} ${styles['port-field']}`}>
                            <label className={styles['field-label']} htmlFor="mcp-bridge-port">
                              Loopback Port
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
                          <div className={styles['form-actions']}>
                            <button type="submit" disabled={isSubmitting} className={styles.action}>
                              Apply Port
                            </button>
                          </div>
                        </div>
                      </form>
                    </div>
                  </details>

                  <p className={styles.privacy}>Read-only · Never incognito</p>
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
