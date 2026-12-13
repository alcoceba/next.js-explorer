import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PageInfo from './PageInfo';
import { Context } from '../context/context';
import { DEFAULT_SIZE, ROUTER } from '../../helpers/constants';

describe('PageInfo Component', () => {
  const renderPageInfo = (appData) =>
    render(
      <Context.Provider value={[{ appData }, jest.fn()]}>
        <PageInfo />
      </Context.Provider>
    );

  it('should render green indicator and page metadata when size is within threshold', () => {
    renderPageInfo({
      pageDataSize: 5000,
      pageDataKeys: 10,
      nextjsPagePath: '/home',
      nextjsPageQuery: { id: '123' },
      nextjsPageAssetPrefix: '/_next/',
    });

    expect(screen.getByText(/🟢/)).toBeInTheDocument();
    expect(screen.getByText(/5 Kb/)).toBeInTheDocument();
    expect(screen.getByText('10 keys')).toBeInTheDocument();
    expect(screen.getByText('/home')).toBeInTheDocument();
    expect(screen.getByText('{"id":"123"}')).toBeInTheDocument();
    expect(screen.getByText('/_next/')).toBeInTheDocument();
    expect(screen.queryByText('About Raw Flight vs Resolved')).not.toBeInTheDocument();
  });

  it('should render red indicator when size exceeds DEFAULT_SIZE threshold', () => {
    const largeSize = DEFAULT_SIZE + 1000;
    renderPageInfo({
      pageDataSize: largeSize,
      pageDataKeys: 50,
      nextjsPagePath: '/heavy',
      nextjsPageQuery: {},
      nextjsPageAssetPrefix: '',
    });

    expect(screen.getByText(/🔴/)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`${largeSize / 1000} Kb`))).toBeInTheDocument();
    expect(screen.getByText('50 keys')).toBeInTheDocument();
  });

  it('should handle null metadata values gracefully', () => {
    renderPageInfo({
      pageDataSize: 0,
      pageDataKeys: 0,
      nextjsPagePath: null,
      nextjsPageQuery: null,
      nextjsPageAssetPrefix: null,
    });

    expect(screen.getByText('Size')).toBeInTheDocument();
    expect(screen.getByText('Page')).toBeInTheDocument();
    expect(screen.getByText('Query')).toBeInTheDocument();
    expect(screen.getByText('Assets')).toBeInTheDocument();
  });

  it('should render App Router RSC summary with payload size, chunk breakdown, and client modules', () => {
    renderPageInfo({
      nextjsRouter: ROUTER.App,
      nextjsPageData: [
        { type: 'Symbol', key: '0', value: '$Sreact.fragment' },
        { type: 'Instance', key: '1', content: ['./components/Header.js', ['c1'], 'default'] },
        { type: 'Module', key: '2', content: { id: './lazy.js' } },
        { type: 'Data', key: '3', content: { title: 'RSC Page' } },
      ],
    });

    expect(screen.getByText('Payload Size')).toBeInTheDocument();
    expect(screen.getByText('Total Chunks')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('Chunk Breakdown')).toBeInTheDocument();
    expect(screen.getByText(/Data:\s*1/)).toBeInTheDocument();
    expect(screen.getByText(/Instance:\s*1/)).toBeInTheDocument();
    expect(screen.getByText('Client Modules')).toBeInTheDocument();
    expect(screen.getByText('./components/Header.js')).toBeInTheDocument();
    expect(screen.getByText('./lazy.js')).toBeInTheDocument();
    expect(screen.getByText('About Raw Flight vs Resolved')).toBeInTheDocument();
    expect(screen.getByText('Flight Token Legend')).toBeInTheDocument();
  });

  it('should render graceful fallback when App Router payload has no client modules or chunks', () => {
    const { rerender } = renderPageInfo({
      nextjsRouter: ROUTER.App,
      nextjsPageData: [{ type: 'Data', key: '0', content: { hello: 'world' } }],
    });

    expect(screen.getByText('None detected')).toBeInTheDocument();

    rerender(
      <Context.Provider
        value={[
          {
            appData: {
              nextjsRouter: ROUTER.App,
              nextjsPageData: [],
            },
          },
          jest.fn(),
        ]}
      >
        <PageInfo />
      </Context.Provider>
    );
    expect(screen.getByText('None')).toBeInTheDocument();
  });

  it('should render red indicator for oversized App Router RSC payload', () => {
    renderPageInfo({
      nextjsRouter: ROUTER.App,
      nextjsPageData: [
        { type: 'Data', key: '0', content: { big: 'x'.repeat(DEFAULT_SIZE + 500) } },
      ],
    });

    expect(screen.getByText('🔴')).toBeInTheDocument();
  });

  it('should render Top 5 Largest properties on Pages Router and invoke onSelectHotspot on click', async () => {
    const user = userEvent.setup();
    const onSelectHotspot = jest.fn();

    render(
      <Context.Provider
        value={[
          {
            appData: {
              nextjsRouter: ROUTER.Pages,
              pageDataSize: 5000,
              pageDataKeys: 10,
              nextjsPagePath: '/heavy',
              nextjsPageQuery: {},
              nextjsPageAssetPrefix: '',
              nextjsPageData: {
                pageProps: {
                  title: 'Heavy',
                  largePayload: 'x'.repeat(3000),
                  mediumProp: 'y'.repeat(500),
                },
              },
            },
          },
          jest.fn(),
        ]}
      >
        <PageInfo onSelectHotspot={onSelectHotspot} />
      </Context.Provider>
    );

    expect(screen.getByText('Largest properties')).toBeInTheDocument();
    const topButton = screen.getByRole('button', { name: /pageProps\.largePayload/i });
    expect(topButton).toBeInTheDocument();
    await user.click(topButton);
    expect(onSelectHotspot).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'largePayload', path: 'pageProps.largePayload' })
    );
  });
});
