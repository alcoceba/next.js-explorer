import { DEFAULT_SIZE, THEME, THEME_OPTIONS, ROUTER } from './constants';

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
});
