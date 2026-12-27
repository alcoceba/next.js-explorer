export const DEFAULT_SIZE = 128000;

export const THRESHOLD_MODEL_SIZE = {
  CRITICAL: DEFAULT_SIZE,
  ALERT: DEFAULT_SIZE * 0.5,
  WARN: DEFAULT_SIZE * 0.2,
};

export const THEME = {
  System: 'system',
  Dark: 'dark',
  Light: 'light',
  Midnight: 'midnight',
  Dracula: 'dracula',
  Gruvbox: 'gruvbox',
  WarmLight: 'warm-light',
};

export const THEME_OPTIONS = [
  {
    id: THEME.System,
    label: 'System',
    group: 'auto',
    swatches: ['#0a0a0a', '#f8fafc', '#10b981'],
  },
  {
    id: THEME.Dark,
    label: 'Dark',
    group: 'dark',
    swatches: ['#0a0a0a', '#10b981', '#f59e0b'],
  },
  {
    id: THEME.Light,
    label: 'Light',
    group: 'light',
    swatches: ['#f8fafc', '#047857', '#b45309'],
  },
  {
    id: THEME.Midnight,
    label: 'Midnight',
    group: 'dark',
    swatches: ['#16161e', '#73daca', '#e0af68'],
  },
  {
    id: THEME.Dracula,
    label: 'Dracula',
    group: 'dark',
    swatches: ['#21222c', '#50fa7b', '#bd93f9'],
  },
  {
    id: THEME.Gruvbox,
    label: 'Gruvbox',
    group: 'dark',
    swatches: ['#1d2021', '#b8bb26', '#fabd2f'],
  },
  {
    id: THEME.WarmLight,
    label: 'Warm Light',
    group: 'light',
    swatches: ['#f7f3eb', '#2f6f4e', '#b45309'],
  },
];

export const ROUTER = {
  Pages: 'pages',
  App: 'app',
};

export const MESSAGE_TYPE = {
  REFRESH_TAB_DATA: 'refresh-tab-data',
  SOURCE_TAB_UPDATED: 'source-tab-updated',
  CHECK_TAB_UPDATES: 'check-tab-updates',
  MCP_GET_STATUS: 'mcp-get-status',
  MCP_CONNECT: 'mcp-connect',
  MCP_DISCONNECT: 'mcp-disconnect',
  MCP_STATUS_CHANGED: 'mcp-status-changed',
  WORKSPACE_ACTIVATE_TAB: 'workspace-activate-tab',
  WORKSPACE_GET_TABS: 'workspace-get-tabs',
  LIVE_ACTIONS_GET: 'live-actions-get',
  LIVE_ACTIONS_CLEAR: 'live-actions-clear',
  LIVE_ACTION_CAPTURED: 'live-action-captured',
};

export const DEFAULT_MCP_PORT = 19372;

export const SORT_MODE = {
  ORIGINAL: 'original',
  SIZE: 'size',
  ALPHA: 'alpha',
};

export const FEATURE_FLAGS = {
  MCP_BRIDGE: true,
};

export const FEEDBACK_RATINGS = {
  GREAT: 'great',
  GOOD: 'good',
  OKAY: 'okay',
  BAD: 'bad',
};

export const FEEDBACK_TRIGGER_OPEN_COUNT = 5;

export const FEEDBACK_ENDPOINT = 'https://nextjs-explorer-feedback.megatxi.workers.dev/vote';

export const STORE_REVIEW_URLS = {
  chrome:
    'https://chromewebstore.google.com/detail/nextjs-explorer-nextjs-ap/iiekmbomdcmddchlplbdlkkpdgncgpdg/reviews',
  firefox: 'https://addons.mozilla.org/en-US/firefox/addon/nextjs/reviews/',
};
