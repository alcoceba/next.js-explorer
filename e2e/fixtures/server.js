const http = require('http');

const PAGES_ROUTER_DATA = {
  props: {
    pageProps: {
      title: 'Welcome to Next.js Pages',
      user: {
        name: 'Ada Lovelace',
        role: 'admin',
        active: true,
      },
      items: ['alpha', 'beta', 'gamma'],
      searchKeyOnly: 'unrelatedValue',
      unrelatedKey: 'searchValueOnly',
      count: 42,
    },
  },
  page: '/dashboard/[slug]',
  query: { slug: 'overview', tab: 'metrics' },
  buildId: 'e2e-build-123',
  gssp: true,
  assetPrefix: 'https://cdn.example.com/static',
};

const LARGE_PAGES_ROUTER_DATA = {
  props: {
    pageProps: {
      title: 'Heavy Page',
      largePayload: 'x'.repeat(140000),
    },
  },
  page: '/heavy',
  query: { large: 'true' },
  assetPrefix: '/heavy-assets',
};

const MANY_NODES_PAGES_ROUTER_DATA = {
  props: {
    pageProps: {
      aaaSummary: {
        initiallyCollapsedMarker: 'deep-nested-leaf',
      },
      catalog: Array.from({ length: 1500 }, (_, i) => ({
        sku: `product_${i}`,
        price: i * 10,
      })),
    },
  },
  page: '/catalog',
  query: {},
  assetPrefix: '',
};

const APP_ROUTER_V15_CHUNKS = [
  [0],
  [1, '0:"$Sreact.fragment"\n'],
  [1, '1:I["./components/Header.js",["chunk-1"],"default"]\n'],
  [
    1,
    '2:{"title":"App Router v15 Page","section":"hero","featured":true,"items":"$3","note":"$L4"}\n',
  ],
  [1, '3:L["first-item","second-item"]\n'],
  [1, '4:T"Legacy text chunk"\n'],
];

// Next.js 16+ flight chunks including base64 binary payload [3, ...], hex-length T, H, and M rows
const UTF8_BINARY_CHUNK = Buffer.from(
  'b2:{"decodedFromBase64":"Next.js 16 binary payload — català"}\n',
  'utf-8'
).toString('base64');

const FIXTURES = {
  '/pages-router': `<!doctype html>
<html lang="en">
  <head><title>Next.js Pages Router Fixture</title></head>
  <body>
    <h1>Pages Router Fixture</h1>
    <img data-nimg="1" alt="fixture" />
    <script data-nscript="afterInteractive"></script>
    <script>
      window.next = { version: '15.2.0' };
      window.React = { version: '19.1.0' };
    </script>
    <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(PAGES_ROUTER_DATA)}</script>
  </body>
</html>`,

  '/pages-router-large': `<!doctype html>
<html lang="en">
  <head><title>Large Pages Router Fixture</title></head>
  <body>
    <h1>Large Pages Router Fixture</h1>
    <script>
      window.next = { version: '15.2.0' };
      window.React = { version: '19.1.0' };
    </script>
    <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(LARGE_PAGES_ROUTER_DATA)}</script>
  </body>
</html>`,

  '/pages-router-virtualized': `<!doctype html>
<html lang="en">
  <head><title>Many Nodes Pages Router Fixture</title></head>
  <body>
    <h1>Many Nodes Pages Router Fixture</h1>
    <script>
      window.next = { version: '15.2.0' };
      window.React = { version: '19.1.0' };
    </script>
    <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(MANY_NODES_PAGES_ROUTER_DATA)}</script>
  </body>
</html>`,

  '/app-router-v15': `<!doctype html>
<html lang="en">
  <head>
    <title>App Router v15 Fixture</title>
    <link rel="alternate" href="/_next/static/app-e2e-build/_buildManifest.js" />
  </head>
  <body>
    <h1>App Router v15 Fixture</h1>
    <script>
      window.next = { version: '15.1.0' };
      window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
        renderers: new Map([[1, { version: '19.0.0' }]])
      };
      window.__next_f = ${JSON.stringify(APP_ROUTER_V15_CHUNKS)};
    </script>
  </body>
</html>`,

  '/app-router-v16': `<!doctype html>
<html lang="en">
  <head><title>App Router v16 Fixture</title></head>
  <body>
    <h1>App Router v16 Fixture</h1>
    <script>
      window.next = { version: '16.0.0' };
      window.React = { version: '19.2.0' };
      // Simulate Next.js 16 consuming/clearing __next_f while script tags remain in DOM
      self.__next_f = [];
      self.__next_f.push = function () {};
    </script>
    <script>self.__next_f.push([0]);self.__next_f.push([1,"0:\\"$SR19\\"\\n1:H[\\"https://cdn.example.com/font.woff2\\",\\"font\\"]\\n2:M{\\"id\\":\\"./lazy.js\\"}\\n3:Tc,Hello Next16\\n"]);</script>
    <script>self.__next_f.push([3,"${UTF8_BINARY_CHUNK}"]);</script>
  </body>
</html>`,

  '/app-router-empty': `<!doctype html>
<html lang="en">
  <head><title>App Router Empty Fixture</title></head>
  <body>
    <h1>App Router Empty Fixture</h1>
    <script>
      window.next = { version: '15.0.0' };
      window.__next_f = [];
    </script>
  </body>
</html>`,

  '/non-nextjs': `<!doctype html>
<html lang="en">
  <head><title>Plain HTML Fixture</title></head>
  <body>
    <h1>Plain Website Without Next.js</h1>
    <p>Just static HTML.</p>
  </body>
</html>`,
};

async function startFixtureServer() {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    const html = FIXTURES[pathname];
    if (!html) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

module.exports = {
  PAGES_ROUTER_DATA,
  LARGE_PAGES_ROUTER_DATA,
  startFixtureServer,
};
