import React from 'react';
import { THEME } from '../../helpers/constants';
import { getTheme, setTheme } from '../utils/config';
import { SetTheme } from '../context/actions';
import { Context } from '../context/context';

const VALID_THEMES = new Set(Object.values(THEME));

const isValidTheme = (value) => typeof value === 'string' && VALID_THEMES.has(value);

const getColorSchemeMediaQuery = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

function useTheme() {
  const [isInit, setIsInit] = React.useState(false);
  const [{ theme }, dispatch] = React.useContext(Context);

  React.useEffect(() => {
    if (!isInit) return undefined;

    const nextTheme = isValidTheme(theme) ? theme : THEME.System;
    setTheme(nextTheme);

    if (nextTheme === THEME.System) {
      const mediaQuery = getColorSchemeMediaQuery();
      const applySystemTheme = (event) => {
        document.body.dataset.theme = event?.matches ? THEME.Dark : THEME.Light;
      };

      applySystemTheme(mediaQuery);

      if (mediaQuery && typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', applySystemTheme);
        return () => {
          mediaQuery.removeEventListener('change', applySystemTheme);
        };
      }

      if (mediaQuery && typeof mediaQuery.addListener === 'function') {
        mediaQuery.addListener(applySystemTheme);
        return () => {
          mediaQuery.removeListener(applySystemTheme);
        };
      }

      return undefined;
    }

    document.body.dataset.theme = nextTheme;
    return undefined;
  }, [theme, isInit]);

  React.useEffect(() => {
    let mounted = true;
    const load = async () => {
      const themeConfig = await getTheme();
      if (!mounted) return;
      const storedTheme = themeConfig?.theme;
      dispatch(SetTheme(isValidTheme(storedTheme) ? storedTheme : THEME.System));
      setIsInit(true);
    };

    load();
    return () => {
      mounted = false;
    };
  }, [dispatch]);

  return theme;
}

export default useTheme;
