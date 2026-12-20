import fs from 'fs';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PageInfo from './PageInfo';
import { Context } from '../context/context';
import { DEFAULT_SIZE, ROUTER } from '../../helpers/constants';
import { copyToClipboard } from '../utils/copy';

jest.mock('../utils/copy', () => ({
  ...jest.requireActual('../utils/copy'),
  copyToClipboard: jest.fn().mockResolvedValue(true),
}));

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
    expect(screen.queryByText('Flight, Chunks & Client Modules Guide')).not.toBeInTheDocument();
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
    const dataChip = screen.getByText(/Data:\s*1/);
    const instanceChip = screen.getByText(/Instance:\s*1/);
    expect(dataChip).not.toHaveAttribute('title');
    expect(instanceChip).not.toHaveAttribute('title');
    expect(
      within(dataChip.parentElement).getByText('Serialized React trees, props, and JSON payloads')
    ).toBeInTheDocument();
    expect(
      within(instanceChip.parentElement).getByText(
        "Client component import ('use client' boundary)"
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Client Modules' })).toBeInTheDocument();
    expect(screen.getByText("'use client' boundaries hydrated in the browser")).toBeInTheDocument();
    expect(screen.getByText('./components/Header.js')).toBeInTheDocument();
    expect(screen.getByText('./lazy.js')).toBeInTheDocument();
    expect(screen.queryByText('Flight, Chunks & Client Modules Guide')).not.toBeInTheDocument();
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

  it('should render Build & Features on Pages Router with env, strategy, Build ID copy, locale, features, and server timing', async () => {
    const user = userEvent.setup();
    const onCopy = jest.fn().mockResolvedValue(true);

    render(
      <Context.Provider
        value={[
          {
            appData: {
              nextjsRouter: ROUTER.Pages,
              pageDataSize: 4000,
              pageDataKeys: 8,
              nextjsPagePath: '/products/[id]',
              nextjsPageQuery: { id: '9' },
              nextjsPageAssetPrefix: '',
              buildId: 'prod-build-42',
              gssp: true,
              locale: 'ca',
              defaultLocale: 'en',
              insights: {
                env: 'production',
                buildId: 'prod-build-42',
                features: { images: 3, fonts: 2, scripts: 1 },
                serverTiming: [
                  { name: 'db', duration: 14.2, description: 'Postgres' },
                  { name: 'render', duration: 8.5, description: '' },
                ],
              },
            },
          },
          jest.fn(),
        ]}
      >
        <PageInfo onCopy={onCopy} />
      </Context.Provider>
    );

    expect(screen.getByText('Build & Features')).toBeInTheDocument();
    expect(screen.getByText('Production')).toBeInTheDocument();
    expect(screen.getByText('SSR')).toBeInTheDocument();
    expect(screen.getByText('prod-build-42')).toBeInTheDocument();
    expect(screen.getByText('ca')).toBeInTheDocument();
    expect(screen.getByText('en')).toBeInTheDocument();
    const imageChip = screen.getByText('next/image · 3');
    const fontChip = screen.getByText('next/font · 2');
    const scriptChip = screen.getByText('next/script · 1');
    expect(imageChip).not.toHaveAttribute('title');
    expect(
      within(imageChip.parentElement).getByText(
        'next/image: 3 Next.js optimized images detected on this page'
      )
    ).toBeInTheDocument();
    expect(imageChip).not.toHaveAttribute('data-inactive');
    expect(fontChip).not.toHaveAttribute('title');
    expect(
      within(fontChip.parentElement).getByText(
        'next/font: 2 Next.js managed fonts detected on this page'
      )
    ).toBeInTheDocument();
    expect(scriptChip).not.toHaveAttribute('title');
    expect(
      within(scriptChip.parentElement).getByText(
        'next/script: 1 Next.js managed script detected on this page'
      )
    ).toBeInTheDocument();
    expect(screen.getByText('Server Timing')).toBeInTheDocument();
    expect(screen.queryByText('None reported')).not.toBeInTheDocument();
    expect(screen.getByText('db')).toBeInTheDocument();
    expect(screen.getByText('14.2 ms')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /copy build id/i }));
    expect(onCopy).toHaveBeenCalledWith({ value: 'prod-build-42' });
    expect(screen.getByText('Copied')).toBeInTheDocument();
  });

  it('should render SSG, ISR / Fallback, and CSR rendering strategies and copy Build ID directly when onCopy is omitted', async () => {
    const user = userEvent.setup();
    copyToClipboard.mockClear();

    const { rerender } = renderPageInfo({
      nextjsRouter: ROUTER.Pages,
      buildId: 'ssg-build-1',
      gsp: true,
      insights: { env: 'development', buildId: 'ssg-build-1', features: {}, serverTiming: [] },
    });

    expect(screen.getByText('Development')).toBeInTheDocument();
    expect(screen.getByText('SSG')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /copy build id/i }));
    expect(copyToClipboard).toHaveBeenCalledWith('ssg-build-1');

    rerender(
      <Context.Provider
        value={[
          {
            appData: {
              nextjsRouter: ROUTER.Pages,
              gsp: true,
              isFallback: true,
            },
          },
          jest.fn(),
        ]}
      >
        <PageInfo />
      </Context.Provider>
    );
    expect(screen.getByText('ISR / Fallback')).toBeInTheDocument();

    rerender(
      <Context.Provider
        value={[
          {
            appData: {
              nextjsRouter: ROUTER.Pages,
            },
          },
          jest.fn(),
        ]}
      >
        <PageInfo />
      </Context.Provider>
    );
    expect(screen.getByText('CSR')).toBeInTheDocument();
  });

  it('should render Build & Features on App Router with feature chips and empty Server Timing', () => {
    render(
      <Context.Provider
        value={[
          {
            appData: {
              nextjsRouter: ROUTER.App,
              insights: {
                env: 'production',
                buildId: 'app-build-99',
                features: { images: 2, fonts: 0, scripts: 1 },
                serverTiming: [],
              },
              nextjsPageData: [
                { type: 'Symbol', key: '0', value: '$Sreact.fragment' },
                { type: 'Data', key: 'big', content: { payload: 'a'.repeat(3000) } },
                { type: 'List', key: '2', content: ['item-1', 'item-2'] },
              ],
            },
          },
          jest.fn(),
        ]}
      >
        <PageInfo />
      </Context.Provider>
    );

    expect(screen.getByText('Build & Features')).toBeInTheDocument();
    expect(screen.getByText('Production')).toBeInTheDocument();
    expect(screen.getByText('app-build-99')).toBeInTheDocument();
    const imageChip = screen.getByText('next/image · 2');
    const fontChip = screen.getByText('next/font · 0');
    const scriptChip = screen.getByText('next/script · 1');
    expect(imageChip).not.toHaveAttribute('data-inactive');
    expect(fontChip).toHaveAttribute('data-inactive', 'true');
    expect(fontChip).not.toHaveAttribute('title');
    expect(
      within(fontChip.parentElement).getByText(
        'next/font: 0 detected on this page (checks Next.js font preloads and generated font classes)'
      )
    ).toBeInTheDocument();
    expect(scriptChip).not.toHaveAttribute('data-inactive');

    expect(screen.getByText('Server Timing')).toBeInTheDocument();
    const noneReported = screen.getByText('None reported');
    expect(noneReported).toBeInTheDocument();
    expect(noneReported.closest('[title]')).toHaveAttribute(
      'title',
      'Reads HTTP Server-Timing response headers from server, CDN, or middleware'
    );
    expect(screen.queryByText('Largest Chunks')).not.toBeInTheDocument();
  });

  it('should render Copy AI context split button in both Pages Router and App Router when onCopyAiSummary is provided', async () => {
    const user = userEvent.setup();
    const onCopyAiSummary = jest.fn();

    const { rerender } = render(
      <Context.Provider
        value={[
          {
            appData: {
              nextjsRouter: ROUTER.Pages,
              pageDataSize: 1000,
              pageDataKeys: 2,
              nextjsPagePath: '/docs',
            },
          },
          jest.fn(),
        ]}
      >
        <PageInfo onCopyAiSummary={onCopyAiSummary} aiEstimatedTokens={1840} />
      </Context.Provider>
    );

    const copyButton = screen.getByRole('button', { name: /copy ai context/i });
    expect(copyButton).toHaveTextContent('~1.8k tok');
    await user.click(copyButton);
    expect(onCopyAiSummary).toHaveBeenCalledTimes(1);

    rerender(
      <Context.Provider
        value={[
          {
            appData: {
              nextjsRouter: ROUTER.App,
              nextjsPageData: [{ type: 'Data', key: '0', content: { hello: 'world' } }],
            },
          },
          jest.fn(),
        ]}
      >
        <PageInfo onCopyAiSummary={onCopyAiSummary} aiEstimatedTokens={420} />
      </Context.Provider>
    );

    const appCopyButton = screen.getByRole('button', { name: /copy ai context/i });
    expect(appCopyButton).toHaveTextContent('~420 tok');
    await user.click(appCopyButton);
    expect(onCopyAiSummary).toHaveBeenCalledTimes(2);

    rerender(
      <Context.Provider
        value={[
          {
            appData: {
              nextjsRouter: ROUTER.Pages,
              pageDataSize: 1000,
              pageDataKeys: 2,
            },
          },
          jest.fn(),
        ]}
      >
        <PageInfo />
      </Context.Provider>
    );

    expect(screen.queryByRole('button', { name: /copy ai context/i })).not.toBeInTheDocument();
  });

  it('should open AI copy options popover, select budget presets, and toggle focus context label', async () => {
    const user = userEvent.setup();
    const onCopyAiSummary = jest.fn();
    const onAiCopyBudgetChange = jest.fn();
    const onAiCopyFocusContextChange = jest.fn();

    const { rerender } = render(
      <Context.Provider
        value={[
          {
            appData: {
              nextjsRouter: ROUTER.Pages,
              pageDataSize: 1000,
              pageDataKeys: 2,
            },
          },
          jest.fn(),
        ]}
      >
        <PageInfo
          onCopyAiSummary={onCopyAiSummary}
          aiCopyBudget="balanced"
          onAiCopyBudgetChange={onAiCopyBudgetChange}
          aiCopyFocusContext={false}
          onAiCopyFocusContextChange={onAiCopyFocusContextChange}
          aiEstimatedTokens={1200}
          hasActiveSearch={false}
        />
      </Context.Provider>
    );

    await user.click(screen.getByRole('button', { name: 'AI copy options' }));
    const dialog = screen.getByRole('dialog', { name: 'AI copy options' });
    expect(dialog).toBeInTheDocument();

    const compactBtn = screen.getByRole('button', { name: /Compact · ~500 tok/i });
    const balancedBtn = screen.getByRole('button', { name: /Balanced · ~2k tok/i });
    const detailedBtn = screen.getByRole('button', { name: /Detailed · ~8k tok/i });

    expect(compactBtn).toHaveAttribute('aria-pressed', 'false');
    expect(balancedBtn).toHaveAttribute('aria-pressed', 'true');
    expect(detailedBtn).toHaveAttribute('aria-pressed', 'false');

    await user.click(detailedBtn);
    expect(onAiCopyBudgetChange).toHaveBeenCalledWith('detailed');

    const focusCheckbox = screen.getByRole('checkbox', { name: 'Only expanded nodes' });
    expect(focusCheckbox).not.toBeChecked();
    await user.click(focusCheckbox);
    expect(onAiCopyFocusContextChange).toHaveBeenCalledWith(true);

    rerender(
      <Context.Provider
        value={[
          {
            appData: {
              nextjsRouter: ROUTER.Pages,
              pageDataSize: 1000,
              pageDataKeys: 2,
            },
          },
          jest.fn(),
        ]}
      >
        <PageInfo
          onCopyAiSummary={onCopyAiSummary}
          aiCopyBudget="detailed"
          onAiCopyBudgetChange={onAiCopyBudgetChange}
          aiCopyFocusContext={true}
          onAiCopyFocusContextChange={onAiCopyFocusContextChange}
          aiEstimatedTokens={4200}
          hasActiveSearch={true}
        />
      </Context.Provider>
    );

    const searchCheckbox = screen.getByRole('checkbox', { name: 'Only search matches' });
    expect(searchCheckbox).toBeChecked();
  });

  it('should render contextual guide help buttons when onOpenGuide is provided and invoke it with section IDs', async () => {
    const user = userEvent.setup();
    const onOpenGuide = jest.fn();

    render(
      <Context.Provider
        value={[
          {
            appData: {
              nextjsRouter: ROUTER.App,
              insights: {
                env: 'production',
                buildId: 'app-build-1',
                features: { images: 0, fonts: 0, scripts: 0 },
                serverTiming: [],
              },
              nextjsPageData: [{ type: 'Data', key: '0', content: { hello: 'world' } }],
            },
          },
          jest.fn(),
        ]}
      >
        <PageInfo onOpenGuide={onOpenGuide} />
      </Context.Provider>
    );

    expect(screen.getByText('next/image · 0')).toHaveAttribute('data-inactive', 'true');
    expect(screen.getByText('next/font · 0')).toHaveAttribute('data-inactive', 'true');
    expect(screen.getByText('next/script · 0')).toHaveAttribute('data-inactive', 'true');

    await user.click(screen.getByRole('button', { name: 'Learn about Build & Features' }));
    expect(onOpenGuide).toHaveBeenLastCalledWith('guide-features');

    await user.click(screen.getByRole('button', { name: 'Learn about Server Timing' }));
    expect(onOpenGuide).toHaveBeenLastCalledWith('guide-timing');

    await user.click(screen.getByRole('button', { name: 'Learn about Chunk Breakdown' }));
    expect(onOpenGuide).toHaveBeenLastCalledWith('guide-chunks');

    await user.click(screen.getByRole('button', { name: 'Learn about Client Modules' }));
    expect(onOpenGuide).toHaveBeenLastCalledWith('guide-modules');
  });

  it('should not render embedded Payload Audit section on either router', () => {
    const { rerender } = renderPageInfo({
      nextjsRouter: ROUTER.Pages,
      pageDataSize: 260000,
      pageDataKeys: 4,
      nextjsPageData: { pageProps: { title: 'Heavy page' } },
    });

    expect(screen.queryByRole('heading', { name: 'Payload Audit' })).not.toBeInTheDocument();

    rerender(
      <Context.Provider
        value={[
          {
            appData: {
              nextjsRouter: ROUTER.App,
              nextjsPageData: [{ type: 'Data', key: '0', content: { hello: 'world' } }],
            },
          },
          jest.fn(),
        ]}
      >
        <PageInfo />
      </Context.Provider>
    );

    expect(screen.queryByRole('heading', { name: 'Payload Audit' })).not.toBeInTheDocument();
  });

  it('should render custom instant Tooltips on Build & Features and Chunk Breakdown chips without native title or cursor: help', async () => {
    const user = userEvent.setup();

    renderPageInfo({
      nextjsRouter: ROUTER.App,
      insights: {
        env: 'production',
        buildId: 'tooltip-build',
        features: { images: 1, fonts: 0, scripts: 2 },
        serverTiming: [],
      },
      nextjsPageData: [
        { type: 'Data', key: '0', content: { hello: 'world' } },
        { type: 'Hints', key: '1', content: ['preload'] },
      ],
    });

    const imageChip = screen.getByText('next/image · 1');
    const fontChip = screen.getByText('next/font · 0');
    const scriptChip = screen.getByText('next/script · 2');
    const dataChip = screen.getByText(/Data:\s*1/);
    const hintsChip = screen.getByText(/Hints:\s*1/);

    [imageChip, fontChip, scriptChip, dataChip, hintsChip].forEach((chip) => {
      expect(chip).not.toHaveAttribute('title');
      expect(chip).toHaveAttribute('tabindex', '0');
    });

    await user.hover(imageChip);
    expect(
      within(imageChip.parentElement).getByText(
        'next/image: 1 Next.js optimized image detected on this page'
      )
    ).toBeInTheDocument();

    await user.hover(scriptChip);
    expect(
      within(scriptChip.parentElement).getByText(
        'next/script: 2 Next.js managed scripts detected on this page'
      )
    ).toBeInTheDocument();

    await user.hover(hintsChip);
    expect(
      within(hintsChip.parentElement).getByText('Preload hints for CSS, fonts, or scripts')
    ).toBeInTheDocument();

    const pageInfoCss = fs.readFileSync('src/app/components/PageInfo.module.css', 'utf8');
    expect(pageInfoCss).not.toMatch(/cursor:\s*help/i);
  });
});
