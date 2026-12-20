import { ROUTER } from '../../helpers/constants';
import { diffSnapshots } from '../utils/snapshotDiff';
import DiffPanel from './DiffPanel';

const noop = () => {};

const pagesDiff = diffSnapshots({
  router: ROUTER.Pages,
  beforeData: {
    page: '/products',
    query: { page: '1' },
    buildId: 'build-2026-01',
    pageProps: {
      user: { name: 'Ana', role: 'viewer' },
      legacyBanner: 'Spring campaign ended',
      items: Array.from({ length: 12 }, (_, i) => ({ id: i, title: `Product ${i}` })),
    },
  },
  afterData: {
    page: '/products',
    query: { page: '2' },
    buildId: 'build-2026-02',
    pageProps: {
      user: { name: 'Ana', role: 'admin', plan: 'pro' },
      items: Array.from({ length: 24 }, (_, i) => ({ id: i, title: `Product ${i}` })),
      recommendations: { total: 8, items: ['a', 'b', 'c'] },
    },
  },
  beforeSize: 42000,
  afterSize: 56200,
});

const appFlightDiff = diffSnapshots({
  router: ROUTER.App,
  beforeData: [
    { key: '0', type: 'Data', content: { route: '/dashboard', hero: 'x'.repeat(240) } },
    { key: '1', type: 'Module', content: ['charts.js', [], 'default'] },
    { key: '2', type: 'Text', content: 'Welcome back, guest' },
    { key: '3', type: 'Hint', content: { href: '/old-hero.webp' } },
  ],
  afterData: [
    { key: '0', type: 'Data', content: { route: '/dashboard', hero: 'x'.repeat(240) } },
    { key: '1', type: 'Module', content: ['charts.js', [], 'default'] },
    { key: '2', type: 'Text', content: 'Welcome back, Ana' },
    { key: '4', type: 'Data', content: { notifications: 3 } },
  ],
  beforeSize: 38400,
  afterSize: 30000,
});

const noChangesDiff = diffSnapshots({
  router: ROUTER.Pages,
  beforeData: { pageProps: { ok: true } },
  afterData: { pageProps: { ok: true } },
  beforeSize: 12400,
  afterSize: 12400,
});

export default {
  title: 'Components/DiffPanel',
  component: DiffPanel,
  parameters: {
    layout: 'padded',
  },
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <div style={{ maxWidth: '380px' }}>
        <Story />
      </div>
    ),
  ],
};

export const EmptyState = {
  args: {
    diffResult: null,
    isPinned: false,
    onPinBaseline: noop,
    onOpenGuide: noop,
  },
};

export const PagesRouterDiff = {
  args: {
    diffResult: pagesDiff,
    baselineMeta: {
      label: 'Previous refresh',
      timestamp: 1734648000000,
      url: 'https://shop.example.com/products?page=1',
    },
    currentMeta: {
      timestamp: 1734648045000,
      url: 'https://shop.example.com/products?page=2',
    },
    isPinned: false,
    onPinBaseline: noop,
    onClearBaseline: noop,
    onSelectHotspot: noop,
    onOpenGuide: noop,
  },
};

export const AppRouterFlightDiff = {
  args: {
    diffResult: appFlightDiff,
    baselineMeta: {
      label: 'Pinned baseline',
      timestamp: 1734647800000,
      url: 'https://app.example.com/dashboard',
    },
    currentMeta: {
      timestamp: 1734648100000,
      url: 'https://app.example.com/dashboard',
    },
    isPinned: true,
    onPinBaseline: noop,
    onClearBaseline: noop,
    onSelectHotspot: noop,
    onOpenGuide: noop,
  },
};

export const NoChanges = {
  args: {
    diffResult: noChangesDiff,
    baselineMeta: {
      label: 'Previous refresh',
      timestamp: 1734648000000,
    },
    currentMeta: {
      timestamp: 1734648012000,
    },
    isPinned: false,
    onPinBaseline: noop,
    onClearBaseline: noop,
    onSelectHotspot: noop,
  },
};

export const TruncatedLargeDiff = {
  args: {
    diffResult: {
      ...pagesDiff,
      sizeDelta: 48600,
      beforeSize: 32000,
      afterSize: 80600,
      counts: { added: 180, changed: 45, removed: 12 },
      truncated: true,
    },
    baselineMeta: {
      label: 'Pinned baseline',
      timestamp: 1734647000000,
    },
    isPinned: true,
    onPinBaseline: noop,
    onClearBaseline: noop,
    onSelectHotspot: noop,
  },
};
