import PropTypes from 'prop-types';
import React from 'react';
import { SORT_MODE, THEME } from '../../helpers/constants';
import reducer from './reducer';

const InitialState = {
  /**
   * appData - Contains all Next.js application metadata and page data
   * Properties:
   * - nextjsVersion: string - Next.js framework version (e.g., "14.0.0")
   * - nextjsRouter: string - Router type: "app" (App Router) or "pages" (Pages Router)
   * - nextjsPageData: object - Page component props/data (props for Pages Router, component state for App Router)
   * - nextjsPagePath: string - Current page path (e.g., "/products/[id]")
   * - nextjsPageQuery: object - URL query parameters (Pages Router only)
   * - nextjsPageAssetPrefix: string - Asset prefix configuration
   * - buildId: string - Next.js build identifier
   * - gssp: boolean - Pages Router getServerSideProps flag
   * - gsp: boolean - Pages Router getStaticProps flag
   * - isFallback: boolean - Pages Router fallback/ISR flag
   * - locale: string - Active i18n locale (Pages Router)
   * - defaultLocale: string - Default i18n locale (Pages Router)
   * - locales: string[] - Configured i18n locales (Pages Router)
   * - customServer: boolean - Custom Next.js server flag
   * - insights: object - Passive page insights (env, buildId, features, serverTiming)
   * - reactVersion: string - React framework version (e.g., "18.2.0")
   * - pageDataKeys: number - Number of properties in page data
   * - pageDataSize: number - Size in bytes of page data
   * - pageUrl: string - Full URL of the inspected source page
   * - pageTitle: string - Document title of the inspected source page
   * - resources: object|null - Passive PerformanceResourceTiming snapshot
   */
  appData: {
    nextjsVersion: null,
    nextjsRouter: null,
    nextjsPageData: null,
    nextjsPagePath: null,
    nextjsPageQuery: null,
    nextjsPageAssetPrefix: null,
    buildId: null,
    gssp: false,
    gsp: false,
    isFallback: false,
    locale: null,
    defaultLocale: null,
    locales: null,
    customServer: false,
    insights: null,
    reactVersion: null,
    pageDataKeys: null,
    pageDataSize: null,
    pageUrl: null,
    pageTitle: null,
    resources: null,
  },

  expandedPaths: new Set(),

  theme: THEME.System,

  showSizes: false,
  sortMode: SORT_MODE.ORIGINAL,

  isCollapsed: false,
  isInit: false,
  isSearching: false,
};

export const Context = React.createContext();

const ContextProvider = ({ children }) => {
  const [state, dispatch] = React.useReducer(reducer, InitialState);
  const value = React.useMemo(() => [state, dispatch], [state]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
};

ContextProvider.propTypes = {
  children: PropTypes.node.isRequired,
};

export default ContextProvider;
