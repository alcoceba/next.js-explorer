import React from 'react';
import { renderHook, waitFor } from '@testing-library/react';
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
    theme: THEME.Dark,
    showSizes: false,
    isCollapsed: false,
  };

  const renderHookWithContext = (hook, contextValue = mockContextValue) => {
    const wrapper = ({ children }) => (
      <Context.Provider value={[contextValue, mockDispatch]}>{children}</Context.Provider>
    );
    return renderHook(hook, { wrapper });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    configModule.getTheme.mockResolvedValue({ theme: THEME.Dark });
    document.body.removeAttribute('data-theme');
  });

  it('should load saved theme from config and persist body attribute', async () => {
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

  it('should detect browser dark preference when config is empty', async () => {
    configModule.getTheme.mockResolvedValueOnce({});
    window.matchMedia = jest.fn().mockReturnValue({ matches: true });

    renderHookWithContext(() => useTheme());

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith(SetTheme(THEME.Dark));
    });
  });

  it('should detect browser light preference when config is empty', async () => {
    configModule.getTheme.mockResolvedValueOnce({});
    window.matchMedia = jest.fn().mockReturnValue({ matches: false });

    renderHookWithContext(() => useTheme());

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith(SetTheme(THEME.Light));
    });
  });

  it('should handle missing browser matchMedia gracefully', async () => {
    configModule.getTheme.mockResolvedValueOnce(null);
    window.matchMedia = undefined;

    renderHookWithContext(() => useTheme());

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith(SetTheme(THEME.Light));
    });
  });

  it('should not save theme before initialization completes', () => {
    renderHookWithContext(() => useTheme());
    expect(configModule.setTheme).not.toHaveBeenCalled();
  });
});
