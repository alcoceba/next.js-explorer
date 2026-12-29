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

  it('normalizes <Component /> labels without stray slashes and strips ASCII control chars in Mermaid', () => {
    const chunks = [
      {
        type: 'Instance',
        key: '1',
        content: ['components/Header.tsx', ['static/chunks/header.js'], 'Header'],
      },
      {
        type: 'Data',
        key: '0',
        content: ['$', 'div', null, { children: ['$', '$L1', null, { title: 'Hi\x00\x07' }] }],
      },
    ];
    const graph = buildChunkGraph(chunks);
    const layout = layoutChunkGraph(graph, { filterMode: 'all', showBundles: false });
    const mermaid = exportChunkMapToMermaid(layout, graph);

    expect(mermaid).toContain('#1 Header (');
    expect(mermaid).not.toContain('Header /');
  });

  it('resolves --color-critical and --color-warn from getComputedStyle', () => {
    const spy = jest.spyOn(window, 'getComputedStyle').mockReturnValue({
      getPropertyValue: (prop) => {
        if (prop === '--color-critical') return ' #dc2626 ';
        if (prop === '--color-warn') return ' #d97706 ';
        if (prop === '--color-bg-editor') return ' #ffffff ';
        return '';
      },
    });

    const colors = resolveExportThemeColors(document.documentElement);
    expect(colors.danger).toBe('#dc2626');
    expect(colors.warn).toBe('#d97706');
    expect(colors.bg).toBe('#ffffff');
    spy.mockRestore();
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
