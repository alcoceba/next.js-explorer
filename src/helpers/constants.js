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
};

export const SORT_MODE = {
  ORIGINAL: 'original',
  SIZE: 'size',
  ALPHA: 'alpha',
};

export const FEATURE_FLAGS = {
  AI_COPY: false,
};
