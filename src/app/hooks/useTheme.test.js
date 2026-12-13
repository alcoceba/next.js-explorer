import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import useTheme from './useTheme';
import { Context } from '../context/context';
import { THEME } from '../../helpers/constants';
import { SetTheme } from '../context/actions';
import * as configModule from '../utils/config';

jest.mock('../utils/config', () => ({
  getTheme: jest.fn().mockResolvedValue({ theme: 'dark' }),
  setTheme: jest.fn(),
}));

describe('useTheme Hook', () => {
  const mockDispatch = jest.fn();
  const mockContextValue = {
    theme: THEME.System,
    showSizes: false,
    isCollapsed: false,
  };
  let originalMatchMedia;

  const renderHookWithContext = (hook, contextValue = mockContextValue) => {
    const wrapper = ({ children }) => (
      <Context.Provider value={[contextValue, mockDispatch]}>{children}</Context.Provider>
    );
    return renderHook(hook, { wrapper });
  };

  const createMockMediaQuery = (matches) => {
    const listeners = new Set();
    return {
      matches,
      addEventListener: jest.fn((event, handler) => {
        if (event === 'change') listeners.add(handler);
      }),
      removeEventListener: jest.fn((event, handler) => {
        if (event === 'change') listeners.delete(handler);
      }),
      triggerChange(nextMatches) {
        this.matches = nextMatches;
        listeners.forEach((handler) => handler({ matches: nextMatches }));
      },
    };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    originalMatchMedia = window.matchMedia;
    configModule.getTheme.mockResolvedValue({ theme: THEME.Dark });
    document.body.removeAttribute('data-theme');
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  it('should load saved explicit theme from config and persist body attribute', async () => {
    configModule.getTheme.mockResolvedValueOnce({ theme: THEME.Light });
    const { result } = renderHookWithContext(() => useTheme(), {
      ...mockContextValue,
      theme: THEME.Light,
    });

    expect(result.current).toBe(THEME.Light);
    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith(SetTheme(THEME.Light));
      expect(document.body.dataset.theme).toBe(THEME.Light);
      expect(configModule.setTheme).toHaveBeenCalledWith(THEME.Light);
    });
  });

  it('should support all explicit preset themes (midnight, dracula, gruvbox, warm-light)', async () => {
    const presets = [THEME.Midnight, THEME.Dracula, THEME.Gruvbox, THEME.WarmLight];

    for (const preset of presets) {
      jest.clearAllMocks();
      document.body.removeAttribute('data-theme');
      configModule.getTheme.mockResolvedValueOnce({ theme: preset });

      const { unmount } = renderHookWithContext(() => useTheme(), {
        ...mockContextValue,
        theme: preset,
      });

      await waitFor(() => {
        expect(mockDispatch).toHaveBeenCalledWith(SetTheme(preset));
        expect(document.body.dataset.theme).toBe(preset);
        expect(configModule.setTheme).toHaveBeenCalledWith(preset);
      });

      unmount();
    }
  });

  it('should default to THEME.System when config is empty or contains an invalid theme', async () => {
    const mql = createMockMediaQuery(true);
    window.matchMedia = jest.fn().mockReturnValue(mql);
    configModule.getTheme.mockResolvedValueOnce({});

    const { unmount } = renderHookWithContext(() => useTheme(), {
      ...mockContextValue,
      theme: THEME.System,
    });

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith(SetTheme(THEME.System));
      expect(document.body.dataset.theme).toBe(THEME.Dark);
      expect(configModule.setTheme).toHaveBeenCalledWith(THEME.System);
    });

    unmount();
    jest.clearAllMocks();

    configModule.getTheme.mockResolvedValueOnce({ theme: 'invalid-theme' });
    renderHookWithContext(() => useTheme(), {
      ...mockContextValue,
      theme: THEME.System,
    });

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith(SetTheme(THEME.System));
    });
  });

  it('should resolve System theme reactively when prefers-color-scheme changes and clean up listener', async () => {
    const mql = createMockMediaQuery(false);
    window.matchMedia = jest.fn().mockReturnValue(mql);
    configModule.getTheme.mockResolvedValueOnce({ theme: THEME.System });

    const { unmount } = renderHookWithContext(() => useTheme(), {
      ...mockContextValue,
      theme: THEME.System,
    });

    await waitFor(() => {
      expect(document.body.dataset.theme).toBe(THEME.Light);
      expect(mql.addEventListener).toHaveBeenCalledWith('change', expect.any(Function));
    });

    act(() => {
      mql.triggerChange(true);
    });
    expect(document.body.dataset.theme).toBe(THEME.Dark);

    act(() => {
      mql.triggerChange(false);
    });
    expect(document.body.dataset.theme).toBe(THEME.Light);

    unmount();
    expect(mql.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
  });

  it('should handle missing matchMedia and missing addEventListener gracefully', async () => {
    configModule.getTheme.mockResolvedValueOnce(null);
    window.matchMedia = undefined;

    const { unmount } = renderHookWithContext(() => useTheme(), {
      ...mockContextValue,
      theme: THEME.System,
    });

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith(SetTheme(THEME.System));
      expect(document.body.dataset.theme).toBe(THEME.Light);
    });

    unmount();
    jest.clearAllMocks();

    configModule.getTheme.mockResolvedValueOnce({ theme: THEME.System });
    window.matchMedia = jest.fn().mockReturnValue({ matches: true });

    renderHookWithContext(() => useTheme(), {
      ...mockContextValue,
      theme: THEME.System,
    });

    await waitFor(() => {
      expect(document.body.dataset.theme).toBe(THEME.Dark);
    });
  });

  it('should not save theme before initialization completes', () => {
    renderHookWithContext(() => useTheme());
    expect(configModule.setTheme).not.toHaveBeenCalled();
  });
});
