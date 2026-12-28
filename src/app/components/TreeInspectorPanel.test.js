import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Context } from '../context/context';
import { ROUTER } from '../../helpers/constants';
import TreeInspectorPanel from './TreeInspectorPanel';

const renderTreePanel = (appData, props = {}) =>
  render(
    <Context.Provider value={[{ appData }, jest.fn()]}>
      <TreeInspectorPanel {...props} />
    </Context.Provider>
  );

describe('TreeInspectorPanel Component', () => {
  it('renders Largest properties on Pages Router and invokes onSelectHotspot on click', async () => {
    const user = userEvent.setup();
    const onSelectHotspot = jest.fn();

    renderTreePanel(
      {
        nextjsRouter: ROUTER.Pages,
        pageDataSize: 5000,
        pageDataKeys: 10,
        nextjsPageData: {
          pageProps: {
            title: 'Heavy',
            largePayload: 'x'.repeat(3000),
            mediumProp: 'y'.repeat(500),
          },
        },
      },
      { onSelectHotspot }
    );

    expect(screen.getByText('Largest properties')).toBeInTheDocument();
    expect(screen.getByText(/across 3 properties/i)).toBeInTheDocument();
    const topButton = screen.getByRole('button', { name: /pageProps\.largePayload/i });
    await user.click(topButton);
    expect(onSelectHotspot).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'largePayload', path: 'pageProps.largePayload' })
    );
  });

  it('renders empty state when no payload branches are present and invokes onOpenGuide from help button', async () => {
    const user = userEvent.setup();
    const onOpenGuide = jest.fn();

    renderTreePanel(
      {
        nextjsRouter: ROUTER.Pages,
        pageDataSize: 0,
        nextjsPageData: {},
      },
      { onOpenGuide }
    );

    expect(screen.getByText('No payload branches detected.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Learn about Tree Inspector' }));
    expect(onOpenGuide).toHaveBeenCalledWith('guide-shortcuts');
  });

  it('supports recursive multi-level drill-down, breadcrumb navigation, and leaf jumps on Pages Router', async () => {
    const user = userEvent.setup();
    const onSelectHotspot = jest.fn();

    renderTreePanel(
      {
        nextjsRouter: ROUTER.Pages,
        pageDataSize: 6000,
        pageDataKeys: 12,
        nextjsPageData: {
          pageProps: {
            products: [
              {
                id: 1,
                details: {
                  description: 'x'.repeat(2500),
                  specs: 'y'.repeat(600),
                  a: '1',
                  b: '2',
                  c: '3',
                  d: '4',
                },
              },
              {
                id: 2,
                details: { description: 'short' },
              },
            ],
            title: 'Catalog',
            emptyObj: {},
          },
        },
      },
      { onSelectHotspot, pageSize: 5 }
    );

    const productsBtn = screen.getByRole('button', { name: /pageProps\.products/i });
    const titleBtn = screen.getByRole('button', { name: /pageProps\.title/i });
    const emptyBtn = screen.getByRole('button', { name: /pageProps\.emptyObj/i });

    expect(productsBtn).toHaveAttribute('data-drillable', 'true');
    expect(titleBtn).toHaveAttribute('data-drillable', 'false');
    expect(emptyBtn).toHaveAttribute('data-drillable', 'false');

    await user.click(titleBtn);
    expect(onSelectHotspot).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: 'title', path: 'pageProps.title' })
    );
    expect(
      screen.queryByRole('navigation', { name: /Largest properties drill-down navigation/i })
    ).not.toBeInTheDocument();

    await user.click(productsBtn);
    expect(onSelectHotspot).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: 'products', path: 'pageProps.products' })
    );

    const nav = screen.getByRole('navigation', {
      name: /Largest properties drill-down navigation/i,
    });
    expect(within(nav).getByRole('button', { name: 'Root' })).toBeInTheDocument();
    expect(within(nav).getByText('products')).toHaveAttribute('aria-current', 'location');

    await user.click(screen.getByRole('button', { name: /\[0\]/ }));
    expect(onSelectHotspot).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: '0', path: 'pageProps.products.0' })
    );

    await user.click(screen.getByRole('button', { name: /details/i }));
    expect(onSelectHotspot).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: 'details', path: 'pageProps.products.0.details' })
    );
    expect(screen.getAllByRole('button', { name: /%/ })).toHaveLength(5);

    const descBtn = screen.getByRole('button', { name: /description/i });
    expect(descBtn).toHaveAttribute('data-drillable', 'false');
    await user.click(descBtn);
    expect(onSelectHotspot).toHaveBeenLastCalledWith(
      expect.objectContaining({
        key: 'description',
        path: 'pageProps.products.0.details.description',
      })
    );

    await user.click(screen.getByRole('button', { name: 'Go back one level' }));
    expect(within(nav).getByText('[0]')).toHaveAttribute('aria-current', 'location');

    await user.click(within(nav).getByRole('button', { name: 'products' }));
    expect(within(nav).getByText('products')).toHaveAttribute('aria-current', 'location');

    await user.click(within(nav).getByRole('button', { name: 'Root' }));
    expect(
      screen.queryByRole('navigation', { name: /Largest properties drill-down navigation/i })
    ).not.toBeInTheDocument();
  });

  it('supports recursive multi-level drill-down on App Router Largest Chunks and resets when nextjsPageData changes', async () => {
    const user = userEvent.setup();
    const onSelectHotspot = jest.fn();

    const initialData = [
      { type: 'Symbol', key: '0', value: '$Sreact.fragment' },
      {
        type: 'Data',
        key: '4',
        content: {
          items: [{ title: 'a'.repeat(2000), meta: 'short' }, { title: 'b'.repeat(400) }],
          summary: 'z'.repeat(100),
        },
      },
    ];

    const { rerender } = renderTreePanel(
      {
        nextjsRouter: ROUTER.App,
        nextjsPageData: initialData,
      },
      { onSelectHotspot }
    );

    expect(screen.getByText('Largest Chunks')).toBeInTheDocument();

    const chunk4Btn = screen.getByRole('button', { name: /Chunk #4 \(Data\)/i });
    const chunk0Btn = screen.getByRole('button', { name: /Chunk #0 \(Symbol\)/i });
    expect(chunk4Btn).toHaveAttribute('data-drillable', 'true');
    expect(chunk0Btn).toHaveAttribute('data-drillable', 'false');

    await user.click(chunk0Btn);
    expect(onSelectHotspot).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: '0', type: 'Symbol', index: 0 })
    );

    await user.click(chunk4Btn);
    const nav = screen.getByRole('navigation', { name: /Largest Chunks drill-down navigation/i });
    expect(within(nav).getByText('Chunk #4')).toHaveAttribute('aria-current', 'location');

    await user.click(screen.getByRole('button', { name: /items/i }));
    await user.click(screen.getByRole('button', { name: /\[0\]/ }));
    await user.click(screen.getByRole('button', { name: /title/i }));
    expect(onSelectHotspot).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: '4', index: 1, path: '1.content.items.0.title' })
    );

    rerender(
      <Context.Provider
        value={[
          {
            appData: {
              nextjsRouter: ROUTER.App,
              nextjsPageData: [
                { type: 'Data', key: '9', content: { refreshed: 'r'.repeat(1500) } },
              ],
            },
          },
          jest.fn(),
        ]}
      >
        <TreeInspectorPanel onSelectHotspot={onSelectHotspot} />
      </Context.Provider>
    );

    expect(
      screen.queryByRole('navigation', { name: /Largest Chunks drill-down navigation/i })
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Chunk #9 \(Data\)/i })).toBeInTheDocument();
  });

  it('supports View more / Show less pagination and direct JSON selection without drilling down', async () => {
    const user = userEvent.setup();
    const onSelectHotspot = jest.fn();

    const chunks = Array.from({ length: 12 }, (_, idx) => ({
      type: 'Data',
      key: String(idx),
      content: { payload: 'x'.repeat((12 - idx) * 200) },
    }));

    renderTreePanel(
      {
        nextjsRouter: ROUTER.App,
        nextjsPageData: chunks,
      },
      { onSelectHotspot }
    );

    // Default pageSize is 10
    expect(screen.getAllByRole('button', { name: /%/ })).toHaveLength(10);
    expect(screen.getByRole('button', { name: 'View more (10 of 12)' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show less' })).not.toBeInTheDocument();

    // Direct JSON selection ({} button) selects without drilling down
    const locateButtons = screen.getAllByRole('button', { name: 'Select in JSON' });
    expect(locateButtons).toHaveLength(10);
    await user.click(locateButtons[0]);
    expect(onSelectHotspot).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: '0', index: 0, pathSegments: ['0'] })
    );
    expect(
      screen.queryByRole('navigation', { name: /Largest Chunks drill-down navigation/i })
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'View more (10 of 12)' }));
    expect(screen.getAllByRole('button', { name: /%/ })).toHaveLength(12);
    expect(screen.queryByRole('button', { name: /View more/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show less' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Show less' }));
    expect(screen.getAllByRole('button', { name: /%/ })).toHaveLength(10);
    expect(screen.getByRole('button', { name: 'View more (10 of 12)' })).toBeInTheDocument();
  });

  it('renders an interactive proportional treemap bar and drills down on segment click', async () => {
    const user = userEvent.setup();
    const onSelectHotspot = jest.fn();

    renderTreePanel(
      {
        nextjsRouter: ROUTER.Pages,
        nextjsPageData: {
          pageProps: {
            catalog: { items: Array.from({ length: 20 }, (_, i) => `item-${i}`) },
            meta: { title: 'Shop' },
          },
        },
      },
      { onSelectHotspot }
    );

    const treemap = screen.getByRole('listbox', { name: 'Payload distribution treemap' });
    expect(treemap).toBeInTheDocument();

    const catalogSegment = screen.getByRole('option', { name: /pageProps\.catalog/i });
    await user.click(catalogSegment);
    expect(onSelectHotspot).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'catalog', path: 'pageProps.catalog' })
    );
    expect(
      screen.getByRole('navigation', { name: /Largest properties drill-down navigation/i })
    ).toBeInTheDocument();
  });

  it('switches to Client Modules sub-view on App Router and jumps to RSC boundary props', async () => {
    const user = userEvent.setup();
    const onSelectHotspot = jest.fn();
    const onOpenGuide = jest.fn();

    renderTreePanel(
      {
        nextjsRouter: ROUTER.App,
        nextjsPageData: [
          {
            type: 'Instance',
            key: '1',
            content: ['./components/Checkout.js', ['c1'], 'Checkout'],
          },
          {
            type: 'Module',
            key: '2',
            content: { id: './components/StandaloneWidget.js' },
          },
          {
            type: 'Data',
            key: '0',
            content: ['$', '$L1', null, { cartTotal: 199 }],
          },
        ],
      },
      { onSelectHotspot, onOpenGuide }
    );

    const modulesBtn = screen.getByRole('button', { name: /Client Modules/i });
    await user.click(modulesBtn);

    const boundaryBtn = screen.getByRole('button', { name: './components/Checkout.js#Checkout' });
    await user.click(boundaryBtn);
    expect(onSelectHotspot).toHaveBeenCalledWith(
      expect.objectContaining({ label: './components/Checkout.js#Checkout' })
    );

    const standaloneBtn = screen.getByRole('button', { name: './components/StandaloneWidget.js' });
    await user.click(standaloneBtn);
    expect(onSelectHotspot).toHaveBeenCalledWith(
      expect.objectContaining({
        key: '2',
        index: 1,
        label: './components/StandaloneWidget.js',
        pathSegments: ['1'],
      })
    );

    await user.click(screen.getByRole('button', { name: 'Learn about Client Modules' }));
    expect(onOpenGuide).toHaveBeenCalledWith('guide-modules');
  });
});
