import {
  SET_THEME,
  SET_SHOW_SIZES,
  SET_IS_COLLAPSED,
  SET_SHOW_PAGE_INFO,
  SET_IS_INIT,
  SET_APP_DATA,
  SET_SHOW_MESSAGE,
  TOGGLE_EXPANDED_PATH,
  SET_EXPANDED_PATHS,
  SET_IS_SEARCHING,
  SetTheme,
  SetShowSizes,
  SetIsCollapsed,
  SetShowPageInfo,
  SetIsInit,
  SetAppData,
  SetShowMessage,
  ToggleExpandedPath,
  SetExpandedPaths,
  SetIsSearching,
} from './actions';
import { THEME } from '../../helpers/constants';

describe('Context Actions', () => {
  it('should create SET_THEME action', () => {
    expect(SetTheme(THEME.Dark)).toEqual({
      type: SET_THEME,
      data: { theme: THEME.Dark },
    });
    expect(SetTheme(THEME.Light)).toEqual({
      type: SET_THEME,
      data: { theme: THEME.Light },
    });
  });

  it('should create SET_SHOW_SIZES action', () => {
    expect(SetShowSizes(true)).toEqual({
      type: SET_SHOW_SIZES,
      data: { showSizes: true },
    });
    expect(SetShowSizes(false)).toEqual({
      type: SET_SHOW_SIZES,
      data: { showSizes: false },
    });
  });

  it('should create SET_IS_COLLAPSED action', () => {
    expect(SetIsCollapsed(2)).toEqual({
      type: SET_IS_COLLAPSED,
      data: { isCollapsed: 2 },
    });
    expect(SetIsCollapsed(false)).toEqual({
      type: SET_IS_COLLAPSED,
      data: { isCollapsed: false },
    });
  });

  it('should create SET_SHOW_PAGE_INFO action', () => {
    expect(SetShowPageInfo(true)).toEqual({
      type: SET_SHOW_PAGE_INFO,
      data: { showPageInfo: true },
    });
  });

  it('should create SET_IS_INIT action', () => {
    expect(SetIsInit(true)).toEqual({
      type: SET_IS_INIT,
      data: { isInit: true },
    });
  });

  it('should create SET_APP_DATA action', () => {
    const appData = { nextjsVersion: '15.0.0' };
    expect(SetAppData(appData)).toEqual({
      type: SET_APP_DATA,
      data: { appData },
    });
  });

  it('should create SET_SHOW_MESSAGE action', () => {
    const showMessage = { id: 1, text: 'Copied!' };
    expect(SetShowMessage(showMessage)).toEqual({
      type: SET_SHOW_MESSAGE,
      data: { showMessage },
    });
  });

  it('should create TOGGLE_EXPANDED_PATH action', () => {
    expect(ToggleExpandedPath('user.profile')).toEqual({
      type: TOGGLE_EXPANDED_PATH,
      path: 'user.profile',
    });
  });

  it('should create SET_EXPANDED_PATHS action', () => {
    const paths = new Set(['a', 'a.b']);
    expect(SetExpandedPaths(paths)).toEqual({
      type: SET_EXPANDED_PATHS,
      data: { expandedPaths: paths },
    });
  });

  it('should create SET_IS_SEARCHING action', () => {
    expect(SetIsSearching(true)).toEqual({
      type: SET_IS_SEARCHING,
      data: { isSearching: true },
    });
  });
});
