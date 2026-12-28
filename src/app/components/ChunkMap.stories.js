import React, { useMemo, useState } from 'react';
import ChunkMap from './ChunkMap';
import { buildChunkGraph } from '../utils/chunkGraph';
import { normalizeResourceTimings } from '../../background/utils/resourceTiming';

const SAMPLE_CHUNKS = [
  {
    type: 'Data',
    key: '0',
    content: ['$', 'html', null, { children: '$2' }],
  },
  {
    type: 'Instance',
    key: '1',
    content: [1001, ['101', 'static/chunks/next-layout-router.js'], 'OuterLayoutRouter'],
  },
  {
    type: 'Data',
    key: '2',
    content: [
      '$',
      'main',
      null,
      {
        children: [
          [
            '$',
            '$L4',
            null,
            {
              images: Array.from({ length: 18 }, (_, i) => `https://cdn.acme.dev/cam-${i}.webp`),
              variants: ['Matte Black', 'Silver', 'Titanium'],
              catalog: '$6',
            },
          ],
          ['$', '$L8', null, { open: false, currency: 'EUR' }],
          ['$', '$Sreact.suspense', null, { fallback: 'Loading reviews...', children: '$@11' }],
        ],
      },
    ],
  },
  {
    type: 'Instance',
    key: '4',
    content: [
      7384,
      ['294', 'static/chunks/294-a1b2.js', '812', 'static/chunks/gallery-9f8e.js'],
      'ProductGallery',
    ],
  },
  {
    type: 'Object',
    key: '6',
    content: {
      pricingMatrix: {
        tiersEnterprise: 'tier-data-'.repeat(2400),
        historicalRates: 'rate-data-'.repeat(900),
        discounts: 'disc-'.repeat(400),
      },
    },
  },
  {
    type: 'Instance',
    key: '8',
    content: [9120, ['512', 'static/chunks/cart-drawer-4c1a.js'], 'CartDrawer'],
  },
  {
    type: 'Data',
    key: '11',
    content: {
      reviewsStream: [
        { author: 'Ada', rating: 5, text: 'Crystal clear optics.' },
        { author: 'Linus', rating: 5, text: 'Fast autofocus.' },
      ],
    },
  },
  {
    type: 'Hints',
    key: '15',
    content: ['/_next/static/media/inter.woff2', 'font'],
  },
];

const SAMPLE_RESOURCES = normalizeResourceTimings(
  [
    {
      name: 'https://store.acme.dev/_next/static/chunks/294-a1b2.js',
      initiatorType: 'script',
      startTime: 20,
      duration: 38,
      requestStart: 22,
      responseStart: 42,
      transferSize: 54200,
      decodedBodySize: 164000,
      nextHopProtocol: 'h3',
    },
    {
      name: 'https://store.acme.dev/_next/static/chunks/gallery-9f8e.js',
      initiatorType: 'script',
      startTime: 30,
      duration: 24,
      requestStart: 32,
      responseStart: 46,
      transferSize: 37800,
      decodedBodySize: 112000,
      nextHopProtocol: 'h3',
    },
    {
      name: 'https://store.acme.dev/_next/static/chunks/cart-drawer-4c1a.js',
      initiatorType: 'script',
      startTime: 44,
      duration: 19,
      requestStart: 46,
      responseStart: 58,
      transferSize: 18400,
      decodedBodySize: 51200,
      nextHopProtocol: 'h3',
    },
  ],
  'https://store.acme.dev/products/camera'
);

export default {
  title: 'Composite/ChunkMap',
  component: ChunkMap,
  parameters: {
    layout: 'fullscreen',
  },
};

function InteractiveDemo({ initialSelectedId = null, matchingChunkIndices = null }) {
  const graph = useMemo(() => buildChunkGraph(SAMPLE_CHUNKS, SAMPLE_RESOURCES), []);
  const [selectedNodeId, setSelectedNodeId] = useState(initialSelectedId);
  const [isolatedNodeId, setIsolatedNodeId] = useState(null);

  return (
    <div style={{ display: 'flex', height: '640px', width: '100%' }}>
      <ChunkMap
        graph={graph}
        selectedNodeId={selectedNodeId}
        onSelectNode={setSelectedNodeId}
        isolatedNodeId={isolatedNodeId}
        onToggleIsolateNode={setIsolatedNodeId}
        matchingChunkIndices={matchingChunkIndices}
      />
    </div>
  );
}

export const GuidedAppFocus = {
  render: () => <InteractiveDemo initialSelectedId={null} />,
};

export const SelectedClientBoundary = {
  render: () => <InteractiveDemo initialSelectedId="chunk-3" />,
};

export const SearchMatchAndHotspot = {
  render: () => <InteractiveDemo initialSelectedId="chunk-4" matchingChunkIndices={new Set([4])} />,
};
