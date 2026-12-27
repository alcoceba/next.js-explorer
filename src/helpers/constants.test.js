import {
  DEFAULT_MCP_PORT,
  DEFAULT_SIZE,
  FEATURE_FLAGS,
  FEEDBACK_ENDPOINT,
  FEEDBACK_RATINGS,
  FEEDBACK_TRIGGER_OPEN_COUNT,
  MESSAGE_TYPE,
  ROUTER,
  STORE_REVIEW_URLS,
  THEME,
  THEME_OPTIONS,
} from './constants';

describe('constants', () => {
  it('DEFAULT_SIZE is a number', () => {
    expect(typeof DEFAULT_SIZE).toBe('number');
  });

  it('THEME defines all 7 supported theme values', () => {
    expect(THEME).toEqual({
      System: 'system',
      Dark: 'dark',
      Light: 'light',
      Midnight: 'midnight',
      Dracula: 'dracula',
      Gruvbox: 'gruvbox',
      WarmLight: 'warm-light',
    });
  });

  it('THEME_OPTIONS lists all themes in display order with valid groups and 3 hex swatches', () => {
    expect(THEME_OPTIONS.map((option) => option.id)).toEqual([
      THEME.System,
      THEME.Dark,
      THEME.Light,
      THEME.Midnight,
      THEME.Dracula,
      THEME.Gruvbox,
      THEME.WarmLight,
    ]);

    THEME_OPTIONS.forEach((option) => {
      expect(typeof option.label).toBe('string');
      expect(option.label.length).toBeGreaterThan(0);
      expect(['auto', 'dark', 'light']).toContain(option.group);
      expect(Array.isArray(option.swatches)).toBe(true);
      expect(option.swatches).toHaveLength(3);
      option.swatches.forEach((hex) => {
        expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
      });
    });
  });

  it('ROUTER is an object with App/Pages', () => {
    expect(ROUTER).toHaveProperty('App');
    expect(ROUTER).toHaveProperty('Pages');
  });

  it('defines feedback ratings, trigger threshold, endpoint, and store review URLs', () => {
    expect(FEEDBACK_RATINGS).toEqual({
      GREAT: 'great',
      GOOD: 'good',
      OKAY: 'okay',
      BAD: 'bad',
    });
    expect(FEEDBACK_TRIGGER_OPEN_COUNT).toBe(5);
    expect(FEEDBACK_ENDPOINT).toBe('https://nextjs-explorer-feedback.megatxi.workers.dev/vote');
    expect(STORE_REVIEW_URLS).toEqual({
      chrome:
        'https://chromewebstore.google.com/detail/nextjs-explorer-nextjs-ap/iiekmbomdcmddchlplbdlkkpdgncgpdg/reviews',
      firefox: 'https://addons.mozilla.org/en-US/firefox/addon/nextjs/reviews/',
    });
  });

  it('defines MCP message types, default loopback port, and feature flags', () => {
    expect(DEFAULT_MCP_PORT).toBe(19372);
    expect(MESSAGE_TYPE.MCP_GET_STATUS).toBe('mcp-get-status');
    expect(MESSAGE_TYPE.MCP_CONNECT).toBe('mcp-connect');
    expect(MESSAGE_TYPE.MCP_DISCONNECT).toBe('mcp-disconnect');
    expect(MESSAGE_TYPE.MCP_STATUS_CHANGED).toBe('mcp-status-changed');
    expect(FEATURE_FLAGS.MCP_BRIDGE).toBe(true);
    expect(FEATURE_FLAGS).not.toHaveProperty('AI_COPY');
  });
});
