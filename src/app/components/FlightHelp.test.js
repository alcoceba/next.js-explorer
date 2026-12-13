import { render, screen } from '@testing-library/react';
import FlightHelp, { CHUNK_TYPES, CHUNK_TYPE_DESCRIPTIONS } from './FlightHelp';

describe('FlightHelp Component', () => {
  it('exports CHUNK_TYPES and CHUNK_TYPE_DESCRIPTIONS', () => {
    expect(CHUNK_TYPES.length).toBeGreaterThanOrEqual(10);
    expect(CHUNK_TYPE_DESCRIPTIONS.Data).toBe('Serialized React trees, props, and JSON payloads');
    expect(CHUNK_TYPE_DESCRIPTIONS.Unknown).toBe('Unparsed or newer Flight protocol row');
  });

  it('renders App Router explanations for Raw Flight, Resolved, tokens, chunks, and client modules', () => {
    const { container } = render(<FlightHelp />);

    expect(container.querySelector('#guide-flight')).toBeInTheDocument();
    expect(container.querySelector('#guide-chunks')).toBeInTheDocument();
    expect(container.querySelector('#guide-modules')).toBeInTheDocument();
    expect(container.querySelector('#guide-pages')).not.toBeInTheDocument();

    expect(screen.getByText('Raw Flight')).toBeInTheDocument();
    expect(screen.getByText('Resolved')).toBeInTheDocument();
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
    expect(container.querySelector('#guide-chunks')).not.toBeInTheDocument();
    expect(container.querySelector('#guide-modules')).not.toBeInTheDocument();

    expect(screen.getByText('__NEXT_DATA__')).toBeInTheDocument();
    expect(screen.getByText('Rendering Strategies')).toBeInTheDocument();
    expect(screen.getByText('SSR')).toBeInTheDocument();
    expect(screen.getByText('SSG')).toBeInTheDocument();
    expect(screen.getByText('ISR / Fallback')).toBeInTheDocument();
    expect(screen.getByText('CSR')).toBeInTheDocument();
    expect(screen.getByText('128 KB Threshold')).toBeInTheDocument();
    expect(screen.getByText(/largest properties/i)).toBeInTheDocument();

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

  it('renders shared Build & Features, Server Timing, and Shortcuts & Tips sections for both routers', () => {
    const { container, rerender } = render(<FlightHelp isAppRouter={true} />);

    for (const isApp of [true, false]) {
      rerender(<FlightHelp isAppRouter={isApp} />);
      expect(container.querySelector('#guide-features')).toBeInTheDocument();
      expect(container.querySelector('#guide-timing')).toBeInTheDocument();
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

      expect(screen.getByText('Shortcuts & Tips')).toBeInTheDocument();
      expect(screen.getByText('Ctrl+K / ⌘K')).toBeInTheDocument();
      expect(screen.getByText('.* Regex')).toBeInTheDocument();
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

  it('scrolls to activeSection smoothly when matching element supports scrollIntoView', () => {
    const scrollIntoView = jest.fn();
    const { container, rerender } = render(<FlightHelp compact activeSection={null} />);

    const chunksSection = container.querySelector('#guide-chunks');
    chunksSection.scrollIntoView = scrollIntoView;

    rerender(<FlightHelp compact activeSection="guide-chunks" scrollNonce={1} />);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });

    // Re-scrolls when scrollNonce increments for repeated clicks on the same section
    rerender(<FlightHelp compact activeSection="guide-chunks" scrollNonce={2} />);
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });
});
