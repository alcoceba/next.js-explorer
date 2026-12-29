import { buildChunkGraph, layoutChunkGraph } from './chunkGraph';
import {
  exportChunkMapToMermaid,
  exportChunkMapToSvg,
  resolveExportThemeColors,
} from './chunkMapExport';

const createFixture = () => {
  const chunks = [
    {
      type: 'Data',
      key: '0',
      content: [
        '$',
        'main',
        null,
        {
          children: [
            ['$', '$L2', null, { pricing: '$3', label: 'Hero "Banner" [v2]\nLine2' }],
            ['$', '$Sreact.suspense', null, { fallback: 'Loading', children: '$@4' }],
          ],
        },
      ],
    },
    {
      type: 'Instance',
      key: '2',
      content: [700, ['100', 'static/chunks/hero.js'], 'Hero<Banner> & "Quotes"'],
    },
    {
      type: 'Object',
      key: '3',
      content: { tiers: 'A'.repeat(2500) },
    },
    {
      type: 'Data',
      key: '4',
      content: { reviews: ['Great!'] },
    },
  ];
  const graph = buildChunkGraph(chunks);
  const layout = layoutChunkGraph(graph, { filterMode: 'all', showBundles: false });
  return { graph, layout };
};

describe('chunkMapExport', () => {
  it('exports Mermaid flowchart LR with subgraphs, sizes, $L and $@ edges, and escaped labels', () => {
    const { graph, layout } = createFixture();
    const mermaid = exportChunkMapToMermaid(layout, graph);

    expect(mermaid).toMatch(/^flowchart LR\n/);
    expect(mermaid).toContain('subgraph section_roots["1. Server Entry"]');
    expect(mermaid).toContain('subgraph section_client["3. Client UI"]');
    expect(mermaid).toContain('==>');
    expect(mermaid).toContain('-.->');
    // Quotes, brackets, and newlines inside titles must be escaped/sanitized
    expect(mermaid).not.toContain('\nLine2');
    expect(mermaid).not.toContain('"Quotes"');
    expect(mermaid).toContain('#2');
  });

  it('exports standalone SVG with lane headers, edge paths, node cards, XML-escaped text, and zero var(-- tokens', () => {
    const { graph, layout } = createFixture();
    const svg = exportChunkMapToSvg(layout, graph);

    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    expect(svg).toContain('</svg>');
    expect(svg).toContain('Server Entry');
    expect(svg).toContain('Client UI');
    expect(svg).toContain('<path ');
    expect(svg).toContain('Hero&lt;Banner&gt;');
    expect(svg).toContain('&amp;');
    expect(svg).toContain('&quot;Quotes&quot;');
    expect(svg).not.toContain('var(--');
  });

  it('falls back to valid hex theme colors when getComputedStyle returns empty values', () => {
    const colors = resolveExportThemeColors(null);

    expect(colors.bg).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(colors.surface).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(colors.text).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(colors.accent).toMatch(/^#[0-9a-fA-F]{6}$/);
    Object.values(colors).forEach((val) => {
      expect(val).not.toContain('var(--');
    });
  });
});
