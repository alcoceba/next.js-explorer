import reducer from './reducer';
import {
  SetTheme,
  SetShowSizes,
  SetIsCollapsed,
  SetShowPageInfo,
  SetIsInit,
  SetAppData,
  ToggleExpandedPath,
  SetExpandedPaths,
  SetIsSearching,
  SetSortMode,
} from './actions';
import { SORT_MODE, THEME } from '../../helpers/constants';

describe('Context Reducer', () => {
  const initialState = {
    theme: THEME.Dark,
    showSizes: false,
    isCollapsed: false,
    showPageInfo: false,
    isInit: false,
    appData: {},
    expandedPaths: new Set(['root']),
    isSearching: false,
  };

  it('should throw error for unknown action', () => {
    expect(() => reducer(initialState, { type: 'UNKNOWN' })).toThrow('Invalid action');
  });

  it('should handle SET_THEME action without mutating original state', () => {
    const original = { ...initialState };
    const newState = reducer(initialState, SetTheme(THEME.Light));

    expect(newState.theme).toBe(THEME.Light);
    expect(initialState).toEqual(original);
  });

  it('should handle SET_SHOW_SIZES action', () => {
    const newState = reducer(initialState, SetShowSizes(true));
    expect(newState.showSizes).toBe(true);
  });

  it('should handle SET_IS_COLLAPSED action', () => {
    const newState = reducer(initialState, SetIsCollapsed(2));
    expect(newState.isCollapsed).toBe(2);
  });

  it('should handle SET_SHOW_PAGE_INFO, SET_IS_INIT, SET_APP_DATA, SET_IS_SEARCHING', () => {
    let state = reducer(initialState, SetShowPageInfo(true));
    expect(state.showPageInfo).toBe(true);

    state = reducer(state, SetIsInit(true));
    expect(state.isInit).toBe(true);

    state = reducer(state, SetAppData({ nextjsVersion: '15.0.0' }));
    expect(state.appData).toEqual({ nextjsVersion: '15.0.0' });

    state = reducer(state, SetIsSearching(true));
    expect(state.isSearching).toBe(true);

    state = reducer(state, SetSortMode(SORT_MODE.SIZE));
    expect(state.sortMode).toBe(SORT_MODE.SIZE);
  });

  it('should handle SET_EXPANDED_PATHS action', () => {
    const paths = new Set(['a', 'a.b']);
    const newState = reducer(initialState, SetExpandedPaths(paths));
    expect(newState.expandedPaths).toBe(paths);
  });

  it('should toggle paths on TOGGLE_EXPANDED_PATH without mutating existing Set', () => {
    const addedState = reducer(initialState, ToggleExpandedPath('user.profile'));
    expect(addedState.expandedPaths.has('user.profile')).toBe(true);
    expect(addedState.expandedPaths.has('root')).toBe(true);
    expect(initialState.expandedPaths.has('user.profile')).toBe(false);

    const removedState = reducer(addedState, ToggleExpandedPath('root'));
    expect(removedState.expandedPaths.has('root')).toBe(false);
    expect(removedState.expandedPaths.has('user.profile')).toBe(true);
  });
});
