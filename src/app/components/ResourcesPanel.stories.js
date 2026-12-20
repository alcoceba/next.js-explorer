import ResourcesPanel from './ResourcesPanel';
import { normalizeResourceTimings } from '../../background/utils/resourceTiming';

const PAGE_URL = 'https://store.example.com/catalog/shoes';

const defaultResources = normalizeResourceTimings(
  [
    {
      name: 'https://store.example.com/_next/static/chunks/webpack-9a1b2c.js',
      initiatorType: 'script',
      startTime: 12,
      duration: 28,
      requestStart: 14,
      responseStart: 22,
      transferSize: 0,
      decodedBodySize: 8400,
      nextHopProtocol: 'h3',
    },
    {
      name: 'https://store.example.com/_next/static/chunks/app/layout-f31e2.js',
      initiatorType: 'script',
      startTime: 24,
      duration: 95,
      requestStart: 30,
      responseStart: 62,
      transferSize: 0,
      decodedBodySize: 64200,
      nextHopProtocol: 'h3',
    },
    {
      name: 'https://store.example.com/_next/data/prod-2026/catalog.json',
      initiatorType: 'fetch',
      startTime: 90,
      duration: 185,
      requestStart: 100,
      responseStart: 210,
      transferSize: 16800,
      decodedBodySize: 52100,
      nextHopProtocol: 'h2',
    },
    {
      name: 'https://store.example.com/_next/image?url=%2Fhero-banner.webp&w=1200&q=75',
      initiatorType: 'img',
      startTime: 160,
      duration: 540,
      requestStart: 175,
      responseStart: 340,
      transferSize: 94300,
      decodedBodySize: 94300,
      nextHopProtocol: 'h3',
    },
    {
      name: 'https://api.example.com/v2/inventory?category=shoes',
      initiatorType: 'fetch',
      startTime: 220,
      duration: 640,
      requestStart: 240,
      responseStart: 760,
      transferSize: 22400,
      decodedBodySize: 71000,
      nextHopProtocol: 'h2',
    },
    {
      name: 'https://cdn.analytics.example.net/sdk.js',
      initiatorType: 'script',
      startTime: 310,
      duration: 130,
      requestStart: 0,
      responseStart: 0,
      transferSize: 0,
      decodedBodySize: 0,
      nextHopProtocol: '',
    },
  ],
  PAGE_URL
);

const cachedResources = normalizeResourceTimings(
  [
    {
      name: 'https://store.example.com/_next/static/chunks/framework-123.js',
      initiatorType: 'script',
      startTime: 10,
      duration: 18,
      requestStart: 11,
      responseStart: 15,
      transferSize: 0,
      decodedBodySize: 45200,
      nextHopProtocol: 'h3',
    },
    {
      name: 'https://store.example.com/_next/static/css/main-987.css',
      initiatorType: 'link',
      startTime: 18,
      duration: 24,
      requestStart: 20,
      responseStart: 28,
      transferSize: 0,
      decodedBodySize: 18900,
      nextHopProtocol: 'h3',
    },
    {
      name: 'https://store.example.com/catalog/shoes?_rsc=ab12cd',
      initiatorType: 'fetch',
      startTime: 40,
      duration: 82,
      requestStart: 45,
      responseStart: 105,
      transferSize: 6400,
      decodedBodySize: 21500,
      nextHopProtocol: 'h3',
    },
  ],
  PAGE_URL
);

const slowResources = normalizeResourceTimings(
  [
    {
      name: 'https://store.example.com/_next/static/chunks/heavy-chart-bundle.js',
      initiatorType: 'script',
      startTime: 40,
      duration: 680,
      requestStart: 50,
      responseStart: 220,
      transferSize: 215000,
      decodedBodySize: 690000,
      nextHopProtocol: 'h2',
    },
    {
      name: 'https://api.example.com/v2/reports/export',
      initiatorType: 'fetch',
      startTime: 180,
      duration: 1240,
      requestStart: 195,
      responseStart: 1180,
      transferSize: 48200,
      decodedBodySize: 184000,
      nextHopProtocol: 'h2',
    },
  ],
  PAGE_URL
);

export default {
  title: 'Components/ResourcesPanel',
  component: ResourcesPanel,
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

export const Default = {
  args: {
    resources: defaultResources,
  },
};

export const HighCacheHit = {
  args: {
    resources: cachedResources,
  },
};

export const SlowWaterfall = {
  args: {
    resources: slowResources,
  },
};

export const Empty = {
  args: {
    resources: null,
  },
};
