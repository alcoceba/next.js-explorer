export const DEFAULT_SIZE = 128000;

export const THRESHOLD_MODEL_SIZE = {
  CRITICAL: DEFAULT_SIZE,
  ALERT: DEFAULT_SIZE * 0.5,
  WARN: DEFAULT_SIZE * 0.2,
};

export const THEME = {
  Light: 'light',
  Dark: 'dark',
};

export const ROUTER = {
  Pages: 'pages',
  App: 'app',
};

export const MESSAGE_TYPE = {
  REFRESH_TAB_DATA: 'refresh-tab-data',
};

export const SORT_MODE = {
  ORIGINAL: 'original',
  SIZE: 'size',
  ALPHA: 'alpha',
};
