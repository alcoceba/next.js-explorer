import { fireEvent, render, screen, within } from '@testing-library/react';
import { FEATURE_FLAGS } from '../../helpers/constants';
import FlightHelp, { CHUNK_TYPES, CHUNK_TYPE_DESCRIPTIONS } from './FlightHelp';

const APP_CHIP_LABELS = [
  'Views',
  'Chunk Map',
  'Tokens',
  'Chunks',
  'Modules',
  'Features',
  'Timing',
  'Audit',
  'Diff',
  'Network',
  'MCP',
  'Shortcuts',
];

const PAGES_CHIP_LABELS = [
  'Pages',
  'Features',
  'Timing',
  'Audit',
  'Diff',
  'Network',
  'MCP',
  'Shortcuts',
];

const MCP_TOOL_NAMES = [
  'nextjs_explorer_list_tabs',
  'nextjs_explorer_get_page_summary',
  'nextjs_explorer_get_payload_hotspots',
  'nextjs_explorer_query_page_data',
  'nextjs_explorer_search_page_data',
  'nextjs_explorer_get_resource_timings',
  'nextjs_explorer_get_snapshot_diff',
];

describe('FlightHelp Component', () => {
  it('exports CHUNK_TYPES and CHUNK_TYPE_DESCRIPTIONS', () => {
    expect(CHUNK_TYPES.length).toBeGreaterThanOrEqual(10);
    expect(CHUNK_TYPE_DESCRIPTIONS.Data).toBe('Serialized React trees, props, and JSON payloads');
    expect(CHUNK_TYPE_DESCRIPTIONS.Unknown).toBe('Unparsed or newer Flight protocol row');
  });

  it('renders App Router explanations for Raw Flight, Resolved, tokens, chunks, and client modules', () => {
    const { container } = render(<FlightHelp />);

    expect(container.querySelector('#guide-flight')).toBeInTheDocument();
    expect(container.querySelector('#guide-views')).toBeInTheDocument();
    expect(container.querySelector('#guide-map')).toBeInTheDocument();
    expect(container.querySelector('#guide-tokens')).toBeInTheDocument();
    expect(container.querySelector('#guide-chunks')).toBeInTheDocument();
    expect(container.querySelector('#guide-modules')).toBeInTheDocument();
    expect(container.querySelector('#guide-pages')).not.toBeInTheDocument();

    expect(screen.getByText('Raw Flight')).toBeInTheDocument();
    expect(screen.getByText('Resolved')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Chunk Map' })).toBeInTheDocument();
    expect(screen.getByText('1. Server Entry')).toBeInTheDocument();
    expect(screen.getByText('3. Client UI')).toBeInTheDocument();
    expect(screen.getByText('Key Flow')).toBeInTheDocument();
    expect(screen.getByText('window.__next_f')).toBeInTheDocument();
    expect(screen.getByText(/payload size & serialization auditing/i)).toBeInTheDocument();
    expect(screen.getByText(/readable nested tree of props and components/i)).toBeInTheDocument();

    expect(screen.getByText('Flight Token Legend')).toBeInTheDocument();
    expect(screen.getByText('Lazy chunk ref')).toBeInTheDocument();
    expect(screen.getByText('React element')).toBeInTheDocument();
    expect(screen.getByText('Streamed promise')).toBeInTheDocument();
    expect(screen.getByText('Client module')).toBeInTheDocument();
    expect(screen.getByText('Text chunk')).toBeInTheDocument();
    expect(screen.getByText('Preload hint')).toBeInTheDocument();
    expect(screen.getByText('$@')).toBeInTheDocument();
    expect(screen.getByText('HL')).toBeInTheDocument();

    expect(screen.getByText('Chunk Types')).toBeInTheDocument();
    expect(screen.getByText('Data')).toBeInTheDocument();
    expect(
      screen.getByText(/serialized react trees, props, and json payloads/i)
    ).toBeInTheDocument();
    expect(screen.getByText('Hints')).toBeInTheDocument();
    expect(screen.getByText('Binary')).toBeInTheDocument();
    expect(screen.getByText('Client Modules')).toBeInTheDocument();
    expect(screen.getByText(/bundles referenced by server components/i)).toBeInTheDocument();
  });

  it('renders Pages Router guide with __NEXT_DATA__, rendering strategies, 128 KB threshold, and Pages docs link', () => {
    const { container } = render(<FlightHelp isAppRouter={false} />);

    expect(container.querySelector('#guide-pages')).toBeInTheDocument();
    expect(container.querySelector('#guide-flight')).not.toBeInTheDocument();
    expect(container.querySelector('#guide-views')).not.toBeInTheDocument();
    expect(container.querySelector('#guide-tokens')).not.toBeInTheDocument();
    expect(container.querySelector('#guide-chunks')).not.toBeInTheDocument();
    expect(container.querySelector('#guide-modules')).not.toBeInTheDocument();

    expect(screen.getByText('__NEXT_DATA__')).toBeInTheDocument();
    expect(screen.getByText('Rendering Strategies')).toBeInTheDocument();
    expect(screen.getByText('SSR')).toBeInTheDocument();
    expect(screen.getByText('SSG')).toBeInTheDocument();
    expect(screen.getByText('ISR / Fallback')).toBeInTheDocument();
    expect(screen.getByText('CSR')).toBeInTheDocument();
    expect(screen.getByText('128 KB Threshold')).toBeInTheDocument();
    expect(
      within(container.querySelector('#guide-pages')).getByText(/largest properties/i)
    ).toBeInTheDocument();

    const link = screen.getByRole('link', {
      name: /learn more in next\.js data fetching docs/i,
    });
    expect(link).toHaveAttribute(
      'href',
      'https://nextjs.org/docs/pages/building-your-application/data-fetching'
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer');
  });

  it('renders sticky quick-jump chip index for App Router and Pages Router and scrolls smoothly on click', () => {
    const { container, rerender } = render(<FlightHelp compact isAppRouter={true} />);

    const nav = screen.getByRole('navigation', { name: 'Guide sections' });
    const appButtons = within(nav).getAllByRole('button');
    expect(appButtons.map((btn) => btn.textContent)).toEqual(APP_CHIP_LABELS);
    expect(within(nav).getByRole('button', { name: 'Views' })).toHaveAttribute(
      'aria-current',
      'location'
    );

    const tokensScroll = jest.fn();
    container.querySelector('#guide-tokens').scrollIntoView = tokensScroll;
    fireEvent.click(within(nav).getByRole('button', { name: 'Tokens' }));
    expect(tokensScroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(within(nav).getByRole('button', { name: 'Tokens' })).toHaveAttribute(
      'aria-current',
      'location'
    );
    expect(within(nav).getByRole('button', { name: 'Views' })).not.toHaveAttribute('aria-current');

    const shortcutsScroll = jest.fn();
    container.querySelector('#guide-shortcuts').scrollIntoView = shortcutsScroll;
    fireEvent.click(within(nav).getByRole('button', { name: 'Shortcuts' }));
    expect(shortcutsScroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(within(nav).getByRole('button', { name: 'Shortcuts' })).toHaveAttribute(
      'aria-current',
      'location'
    );

    rerender(<FlightHelp compact isAppRouter={false} />);
    const pagesButtons = within(nav).getAllByRole('button');
    expect(pagesButtons.map((btn) => btn.textContent)).toEqual(PAGES_CHIP_LABELS);

    const pagesScroll = jest.fn();
    container.querySelector('#guide-pages').scrollIntoView = pagesScroll;
    fireEvent.click(within(nav).getByRole('button', { name: 'Pages' }));
    expect(pagesScroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(within(nav).getByRole('button', { name: 'Pages' })).toHaveAttribute(
      'aria-current',
      'location'
    );
  });

  it('renders shared Build & Features, Server Timing, Payload Audit, Network, Local MCP Bridge, and Shortcuts sections for both routers', () => {
    const { container, rerender } = render(<FlightHelp isAppRouter={true} />);

    for (const isApp of [true, false]) {
      rerender(<FlightHelp isAppRouter={isApp} />);
      expect(container.querySelector('#guide-features')).toBeInTheDocument();
      expect(container.querySelector('#guide-timing')).toBeInTheDocument();
      expect(container.querySelector('#guide-audit')).toBeInTheDocument();
      expect(container.querySelector('#guide-diff')).toBeInTheDocument();
      expect(container.querySelector('#guide-network')).toBeInTheDocument();
      expect(container.querySelector('#guide-mcp')).toBeInTheDocument();
      expect(container.querySelector('#guide-shortcuts')).toBeInTheDocument();

      expect(screen.getByText('Build & Features')).toBeInTheDocument();
      expect(screen.getByText('Environment')).toBeInTheDocument();
      expect(screen.getByText('Build ID')).toBeInTheDocument();
      expect(screen.getByText('next/image')).toBeInTheDocument();
      expect(screen.getByText('next/font')).toBeInTheDocument();
      expect(screen.getByText('next/script')).toBeInTheDocument();

      expect(screen.getByRole('heading', { name: 'Server Timing' })).toBeInTheDocument();
      expect(screen.getByText('PerformanceNavigationTiming')).toBeInTheDocument();
      expect(screen.getByText('None reported')).toBeInTheDocument();

      expect(screen.getByRole('heading', { name: 'Payload Audit' })).toBeInTheDocument();
      expect(screen.getByText('dev-mode-non-localhost')).toBeInTheDocument();
      expect(screen.getByText('oversized-payload')).toBeInTheDocument();
      expect(screen.getByText('giant-inline-string')).toBeInTheDocument();
      expect(screen.getByText('duplicate-payload')).toBeInTheDocument();
      expect(screen.getByText('dominant-hotspot')).toBeInTheDocument();
      expect(screen.getByText('large-unpaginated-array')).toBeInTheDocument();
      expect(screen.getByText('high-client-modules')).toBeInTheDocument();
      expect(screen.getByText('excessive-rsc-chunks')).toBeInTheDocument();
      expect(screen.getByText('deep-nesting')).toBeInTheDocument();
      expect(screen.getByText('null-empty-bloat')).toBeInTheDocument();

      expect(screen.getByRole('heading', { name: 'Snapshot Diff' })).toBeInTheDocument();

      const networkSection = container.querySelector('#guide-network');
      expect(
        within(networkSection).getByRole('heading', { name: 'Network & Resource Timing' })
      ).toBeInTheDocument();
      expect(within(networkSection).getByText('PerformanceResourceTiming')).toBeInTheDocument();
      expect(within(networkSection).getByText('CACHE')).toBeInTheDocument();
      expect(within(networkSection).getByText('NET')).toBeInTheDocument();
      expect(within(networkSection).getByText('CORS')).toBeInTheDocument();
      expect(within(networkSection).getByText('HTTP/2')).toBeInTheDocument();
      expect(within(networkSection).getByText('HTTP/3')).toBeInTheDocument();
      expect(within(networkSection).getByText('HTTP/1.1')).toBeInTheDocument();
      expect(within(networkSection).getByText(/capture newly triggered/i)).toBeInTheDocument();

      const shortcutsSection = container.querySelector('#guide-shortcuts');
      expect(within(shortcutsSection).getByText('Shortcuts & Tips')).toBeInTheDocument();
      expect(within(shortcutsSection).getByText('Ctrl+K / ⌘K')).toBeInTheDocument();
      expect(within(shortcutsSection).getByText('Path Search')).toBeInTheDocument();
      expect(within(shortcutsSection).getByText(/model\.items\[2\]\.price/i)).toBeInTheDocument();
      expect(within(shortcutsSection).getByText('.* Regex')).toBeInTheDocument();
      expect(within(shortcutsSection).getByText('Tree Inspector')).toBeInTheDocument();
      expect(within(shortcutsSection).getByText('Sidebar Tabs')).toBeInTheDocument();
      expect(
        within(shortcutsSection).getByText(/drill down recursively into Largest Chunks/i)
      ).toBeInTheDocument();
    }
  });

  it('renders App Router external documentation link with safe attributes', () => {
    render(<FlightHelp isAppRouter={true} />);

    const link = screen.getByRole('link', {
      name: /learn more in next\.js server components docs/i,
    });
    expect(link).toHaveAttribute(
      'href',
      'https://nextjs.org/docs/app/building-your-application/rendering/server-components'
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer');
    expect(link.querySelector('svg')).toBeInTheDocument();
  });

  it('supports compact layout mode for the inspector drawer', () => {
    const { container } = render(<FlightHelp compact />);
    expect(container.firstChild).toHaveAttribute('data-compact', 'true');
    expect(screen.getByText('Raw Flight')).toBeInTheDocument();
    expect(screen.getByText('Resolved')).toBeInTheDocument();
  });

  it('scrolls to activeSection smoothly and syncs active chip highlight', () => {
    const scrollIntoView = jest.fn();
    const { container, rerender } = render(<FlightHelp compact activeSection={null} />);
    const nav = screen.getByRole('navigation', { name: 'Guide sections' });

    const chunksSection = container.querySelector('#guide-chunks');
    chunksSection.scrollIntoView = scrollIntoView;

    rerender(<FlightHelp compact activeSection="guide-chunks" scrollNonce={1} />);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(within(nav).getByRole('button', { name: 'Chunks' })).toHaveAttribute(
      'aria-current',
      'location'
    );

    // Re-scrolls when scrollNonce increments for repeated clicks on the same section
    rerender(<FlightHelp compact activeSection="guide-chunks" scrollNonce={2} />);
    expect(scrollIntoView).toHaveBeenCalledTimes(2);

    // Maps legacy #guide-flight target to the Views chip
    const flightScroll = jest.fn();
    container.querySelector('#guide-flight').scrollIntoView = flightScroll;
    rerender(<FlightHelp compact activeSection="guide-flight" scrollNonce={3} />);
    expect(flightScroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(within(nav).getByRole('button', { name: 'Views' })).toHaveAttribute(
      'aria-current',
      'location'
    );
  });

  it('hides Local MCP Bridge chip and section when FEATURE_FLAGS.MCP_BRIDGE is disabled', () => {
    const prevFlag = FEATURE_FLAGS.MCP_BRIDGE;
    FEATURE_FLAGS.MCP_BRIDGE = false;

    try {
      const { container } = render(<FlightHelp compact isAppRouter={true} />);
      const nav = screen.getByRole('navigation', { name: 'Guide sections' });
      expect(within(nav).queryByRole('button', { name: 'MCP' })).not.toBeInTheDocument();
      expect(container.querySelector('#guide-mcp')).not.toBeInTheDocument();
    } finally {
      FEATURE_FLAGS.MCP_BRIDGE = prevFlag;
    }
  });

  it('renders Local MCP Bridge chip and section by default', () => {
    expect(FEATURE_FLAGS.MCP_BRIDGE).toBe(true);
    const { container } = render(<FlightHelp compact isAppRouter={true} />);
    const nav = screen.getByRole('navigation', { name: 'Guide sections' });
    expect(within(nav).getByRole('button', { name: 'MCP' })).toBeInTheDocument();

    const mcpSection = container.querySelector('#guide-mcp');
    expect(mcpSection).toBeInTheDocument();
    expect(
      within(mcpSection).getByRole('heading', { name: 'Local MCP Bridge' })
    ).toBeInTheDocument();
    expect(within(mcpSection).getByText('127.0.0.1')).toBeInTheDocument();
    expect(within(mcpSection).getByText('npx -y nextjs-explorer-mcp@0.4.0')).toBeInTheDocument();
    for (const toolName of MCP_TOOL_NAMES) {
      expect(within(mcpSection).getByText(toolName)).toBeInTheDocument();
    }
  });
});
