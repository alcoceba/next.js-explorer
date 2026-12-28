import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ResourcesPanel from './ResourcesPanel';
import { normalizeResourceTimings } from '../../background/utils/resourceTiming';

const SAMPLE_PAGE_URL = 'https://shop.example.com/products/sneakers';

const buildSampleResources = () =>
  normalizeResourceTimings(
    [
      {
        name: 'https://shop.example.com/_next/static/chunks/app/layout-abc.js',
        initiatorType: 'script',
        startTime: 0,
        duration: 100,
        requestStart: 10,
        responseStart: 35,
        transferSize: 0,
        decodedBodySize: 42000,
        nextHopProtocol: 'h2',
      },
      {
        name: 'https://shop.example.com/_next/data/build-42/products.json',
        initiatorType: 'fetch',
        startTime: 100,
        duration: 200,
        requestStart: 120,
        responseStart: 220,
        transferSize: 12400,
        decodedBodySize: 38000,
        nextHopProtocol: 'h2',
      },
      {
        name: 'https://shop.example.com/_next/image?url=%2Fhero.jpg&w=1200&q=75',
        initiatorType: 'img',
        startTime: 250,
        duration: 600,
        requestStart: 260,
        responseStart: 420,
        transferSize: 84500,
        decodedBodySize: 84500,
        nextHopProtocol: 'h3',
      },
      {
        name: 'https://api.example.com/v1/recommendations?sku=SNK-1',
        initiatorType: 'fetch',
        startTime: 300,
        duration: 700,
        requestStart: 320,
        responseStart: 850,
        transferSize: 18500,
        decodedBodySize: 54000,
        nextHopProtocol: 'h2',
      },
      {
        name: 'https://cdn.analytics.io/tracker.js',
        initiatorType: 'script',
        startTime: 400,
        duration: 120,
        requestStart: 0,
        responseStart: 0,
        transferSize: 0,
        decodedBodySize: 0,
        nextHopProtocol: '',
      },
    ],
    SAMPLE_PAGE_URL
  );

describe('ResourcesPanel Component', () => {
  it('renders an informative empty state when resources is null', async () => {
    const user = userEvent.setup();
    const onOpenGuide = jest.fn();

    render(<ResourcesPanel resources={null} onOpenGuide={onOpenGuide} />);

    expect(screen.getByText('No resource timing data available')).toBeInTheDocument();
    expect(screen.getByText(/Refresh the page snapshot/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Learn about Network Waterfall' }));
    expect(onOpenGuide).toHaveBeenCalledWith('guide-network');
  });

  it('renders an empty state when resources has zero entries', () => {
    render(<ResourcesPanel resources={normalizeResourceTimings([])} />);

    expect(screen.getByText('No network resources recorded')).toBeInTheDocument();
  });

  it('renders summary metrics, badges, opaque note, and proportional waterfall bars', async () => {
    const user = userEvent.setup();
    const onOpenGuide = jest.fn();
    const resources = buildSampleResources();

    render(<ResourcesPanel resources={resources} onOpenGuide={onOpenGuide} />);

    expect(screen.getByText('5 resources captured')).toBeInTheDocument();
    expect(screen.getByText('115.4 Kb')).toBeInTheDocument();
    expect(screen.getByText('218.5 Kb decoded')).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
    expect(screen.getByText('1/4 measurable')).toBeInTheDocument();
    expect(screen.getByText('Slow (≥ 500 ms)')).toBeInTheDocument();

    // Opaque CORS note is visible when opaque entries are present
    const note = screen.getByRole('note');
    expect(note).toHaveTextContent(/Timing-Allow-Origin/i);
    expect(note).toHaveTextContent(/1 cross-origin resource lacks/i);

    // Check pathnames and full URL tooltips
    const chunkPath = screen.getByText('/_next/static/chunks/app/layout-abc.js');
    expect(chunkPath).toHaveAttribute(
      'title',
      'https://shop.example.com/_next/static/chunks/app/layout-abc.js'
    );

    const apiPath = screen.getByText('api.example.com/v1/recommendations');
    expect(apiPath).toHaveAttribute(
      'title',
      'https://api.example.com/v1/recommendations?sku=SNK-1'
    );

    // Category and cache badges inside the waterfall list
    const list = screen.getByRole('list');
    expect(within(list).getByText('_next/static')).toBeInTheDocument();
    expect(within(list).getByText('_next/data')).toBeInTheDocument();
    expect(within(list).getByText('_next/image')).toBeInTheDocument();
    expect(within(list).getByText('fetch')).toBeInTheDocument();
    expect(within(list).getByText('CACHE')).toBeInTheDocument();
    expect(within(list).getAllByText('NET')).toHaveLength(3);
    expect(within(list).getByText('CORS')).toBeInTheDocument();
    expect(within(list).getAllByText('HTTP/2')).toHaveLength(3);
    expect(within(list).getByText('HTTP/3')).toHaveAttribute(
      'title',
      'Network protocol: HTTP/3 over QUIC (h3)'
    );

    // Proportional waterfall bars (maxEndTime = 1000 ms)
    const bars = screen.getAllByTestId('waterfall-bar');
    expect(bars).toHaveLength(5);
    expect(bars[0]).toHaveStyle({ left: '0%', width: '10%' });
    expect(bars[1]).toHaveStyle({ left: '10%', width: '20%' });
    expect(bars[2]).toHaveStyle({ left: '25%', width: '60%' });
    expect(bars[3]).toHaveStyle({ left: '30%', width: '70%' });
    expect(bars[4]).toHaveStyle({ left: '40%', width: '12%' });

    // Guide button opens guide-network
    await user.click(screen.getByRole('button', { name: 'Learn about Network Waterfall' }));
    expect(onOpenGuide).toHaveBeenCalledWith('guide-network');
  });

  it('hides the opaque CORS note when no opaque resources exist', () => {
    const cleanResources = normalizeResourceTimings(
      [
        {
          name: 'https://shop.example.com/_next/static/chunks/main.js',
          initiatorType: 'script',
          startTime: 0,
          duration: 60,
          transferSize: 15000,
          decodedBodySize: 45000,
          nextHopProtocol: 'h2',
        },
      ],
      SAMPLE_PAGE_URL
    );

    render(<ResourcesPanel resources={cleanResources} />);
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('filters resources by category/status pills and quick search, and supports resetting filters', async () => {
    const user = userEvent.setup();
    const resources = buildSampleResources();

    render(<ResourcesPanel resources={resources} />);

    const filterGroup = screen.getByRole('group', { name: 'Filter resources' });

    // Filter: Next.js (3 items: _next/static, _next/data, _next/image)
    await user.click(within(filterGroup).getByRole('button', { name: /Next\.js/i }));
    expect(within(filterGroup).getByRole('button', { name: /Next\.js/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getAllByTestId('waterfall-bar')).toHaveLength(3);

    // Filter: Fetch/XHR (2 items: _next/data with fetch initiator + api fetch)
    await user.click(within(filterGroup).getByRole('button', { name: /Fetch\/XHR/i }));
    expect(screen.getAllByTestId('waterfall-bar')).toHaveLength(2);

    // Filter: Cached (1 item)
    await user.click(within(filterGroup).getByRole('button', { name: /Cached/i }));
    expect(screen.getAllByTestId('waterfall-bar')).toHaveLength(1);
    expect(screen.getByText('/_next/static/chunks/app/layout-abc.js')).toBeInTheDocument();

    // Filter: Slow (2 items >= 500 ms)
    await user.click(within(filterGroup).getByRole('button', { name: /Slow/i }));
    expect(screen.getAllByTestId('waterfall-bar')).toHaveLength(2);

    // Combine with quick search by URL query param
    const searchInput = screen.getByRole('searchbox', {
      name: 'Filter resources by URL or pathname',
    });
    await user.type(searchInput, 'sku=SNK-1');
    expect(screen.getAllByTestId('waterfall-bar')).toHaveLength(1);
    expect(screen.getByText('api.example.com/v1/recommendations')).toBeInTheDocument();

    // No matches + Reset filters
    await user.clear(searchInput);
    await user.type(searchInput, 'does-not-exist');
    expect(screen.getByText('No resources match the current filter.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(screen.getAllByTestId('waterfall-bar')).toHaveLength(5);
    expect(searchInput).toHaveValue('');
  });

  it('displays CDN edge cache badges (e.g. Cloudflare CF HIT / CF MISS) and combined browser + CDN breakdown', async () => {
    const user = userEvent.setup();
    const resources = normalizeResourceTimings(
      [
        {
          name: 'https://www.deporvillage.com/_next/static/chunks/app.js',
          initiatorType: 'script',
          startTime: 10,
          duration: 35,
          transferSize: 18000,
          decodedBodySize: 52000,
          nextHopProtocol: 'h3',
          serverTiming: [{ name: 'cfCacheStatus', duration: 0, description: 'HIT' }],
        },
        {
          name: 'https://www.deporvillage.com/_next/static/css/main.css',
          initiatorType: 'link',
          startTime: 20,
          duration: 5,
          transferSize: 0,
          decodedBodySize: 14000,
          deliveryType: 'cache',
          nextHopProtocol: 'h3',
        },
        {
          name: 'https://www.deporvillage.com/api/stock',
          initiatorType: 'fetch',
          startTime: 40,
          duration: 120,
          transferSize: 2200,
          decodedBodySize: 4400,
          nextHopProtocol: 'h3',
          serverTiming: [{ name: 'cfCacheStatus', duration: 0, description: 'MISS' }],
        },
      ],
      'https://www.deporvillage.com/'
    );

    render(<ResourcesPanel resources={resources} />);

    expect(screen.getByText('Cache HIT')).toBeInTheDocument();
    expect(screen.getByText('67%')).toBeInTheDocument();
    expect(screen.getByText('1 browser · 1 CDN')).toBeInTheDocument();

    const list = screen.getByRole('list');
    expect(within(list).getByText('CF HIT')).toHaveAttribute(
      'title',
      'Cloudflare Edge Cache: HIT (via Server-Timing: cfCacheStatus)'
    );
    expect(within(list).getByText('CF MISS')).toBeInTheDocument();

    // Cached filter includes both local browser cache and CDN edge HITs
    const filterGroup = screen.getByRole('group', { name: 'Filter resources' });
    await user.click(within(filterGroup).getByRole('button', { name: /Cached/i }));
    expect(screen.getAllByTestId('waterfall-bar')).toHaveLength(2);
  });
});
