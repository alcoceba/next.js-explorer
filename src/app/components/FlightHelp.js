import React from 'react';
import { FEATURE_FLAGS } from '../../helpers/constants';
import AuditIcon from '../icons/AuditIcon';
import BookOpenIcon from '../icons/BookOpenIcon';
import ChunkMapIcon from '../icons/ChunkMapIcon';
import DiffIcon from '../icons/DiffIcon';
import ExternalLinkIcon from '../icons/ExternalLinkIcon';
import InfoIcon from '../icons/InfoIcon';
import InspectorIcon from '../icons/InspectorIcon';
import NetworkIcon from '../icons/NetworkIcon';
import PanelRightIcon from '../icons/PanelRightIcon';
import SizesIcon from '../icons/SizesIcon';
import SparklesIcon from '../icons/SparklesIcon';
import ToolsIcon from '../icons/ToolsIcon';
import { classNames } from '../utils/classNames';

import * as styles from './FlightHelp.module.css';

const FLIGHT_TOKENS = [
  { token: '$L', label: 'Lazy chunk ref' },
  { token: '$', label: 'React element' },
  { token: '$@', label: 'Streamed promise' },
  { token: '$F', label: 'Server Action ref' },
  { token: '$D', label: 'Serialized Date' },
  { token: 'I', label: 'Client module' },
  { token: 'T', label: 'Text chunk' },
  { token: 'HL', label: 'Preload hint' },
];

export const CHUNK_TYPES = [
  {
    type: 'Data',
    label: 'Serialized React trees, props, and JSON payloads',
  },
  {
    type: 'Instance',
    label: "Client component import ('use client' boundary)",
  },
  {
    type: 'Module',
    label: 'Lazy-loaded client module descriptor',
  },
  {
    type: 'Symbol',
    label: 'React symbol ref (Fragment, Suspense, etc.)',
  },
  {
    type: 'Text',
    label: 'Streamed long text or HTML string',
  },
  {
    type: 'Hints',
    label: 'Preload hints for CSS, fonts, or scripts',
  },
  {
    type: 'List',
    label: 'Serialized array/list payload',
  },
  {
    type: 'Object',
    label: 'Serialized plain object payload',
  },
  {
    type: 'Binary',
    label: 'Binary or blob chunk (Next.js 16+)',
  },
  {
    type: 'Error',
    label: 'Serialized RSC error digest or boundary failure',
  },
  {
    type: 'Postpone',
    label: 'Partial Prerendering (PPR) postponed boundary',
  },
  {
    type: 'Debug',
    label: 'React dev-mode component owner and debug metadata',
  },
  {
    type: 'Console',
    label: 'Server-side console output replayed to the browser',
  },
  {
    type: 'Timing',
    label: 'Server-side React Flight timestamp / perf marker',
  },
  {
    type: 'Unknown',
    label: 'Unparsed or newer Flight protocol row',
  },
];

export const CHUNK_TYPE_DESCRIPTIONS = Object.fromEntries(
  CHUNK_TYPES.map(({ type, label }) => [type, label])
);

const PAGES_STRATEGIES = [
  {
    name: 'SSR',
    label: 'Server-rendered per request via getServerSideProps',
  },
  {
    name: 'SSG',
    label: 'Pre-rendered at build time via getStaticProps',
  },
  {
    name: 'ISR / Fallback',
    label: 'Incremental static page rendered in fallback mode',
  },
  {
    name: 'CSR',
    label: 'No server-side data props detected on this page',
  },
];

const FEATURE_CHECKS = [
  {
    name: 'Environment',
    label: 'Development vs Production detected from Next.js dev runtime markers or build ID',
  },
  {
    name: 'Build ID',
    label: 'Deployment identifier read from __NEXT_DATA__ or /_next/static/ manifests',
  },
  {
    name: 'next/image',
    label: 'Counts optimized <img> elements (data-nimg or /_next/image). 0 means none on this view',
  },
  {
    name: 'next/font',
    label:
      'Checks Next.js font preloads, style[data-next-font], or font classes. 0 means none found',
  },
  {
    name: 'next/script',
    label: 'Counts scripts injected with next/script (data-nscript). 0 means none on this page',
  },
  {
    name: 'Bundler / PPR',
    label:
      'Detects Turbopack vs Webpack chunks, Partial Prerendering (PPR) markers, and React Compiler signals',
  },
];

const AUDIT_RULES = [
  {
    name: 'dev-mode-non-localhost',
    category: 'Security',
    label:
      'Critical: flags Next.js development mode running on a non-local http/https host (outside localhost, 127.0.0.1, [::1], .local, or .localhost).',
  },
  {
    name: 'oversized-payload',
    category: 'Size',
    label:
      'Flags payloads above 128 KB (warn) or 256 KB (critical). Trim unused server props or paginate large datasets.',
  },
  {
    name: 'giant-inline-string',
    category: 'Size',
    label:
      'Detects inline Base64 images (> 10 KB, critical > 32 KB), large inline SVGs, and > 15 KB HTML/text blobs. Serve media as static assets or via next/image.',
  },
  {
    name: 'duplicate-payload',
    category: 'Size',
    label:
      'Finds identical strings or serialized objects/arrays (>= 2 KB) repeated across chunks or branches. Deduplicate shared data before serialization.',
  },
  {
    name: 'dominant-hotspot',
    category: 'Size',
    label:
      'Highlights a single prop or Flight chunk taking > 55% (info) or > 75% (warn) of a > 32 KB payload. Split, trim, or lazy-load heavy branches.',
  },
  {
    name: 'large-unpaginated-array',
    category: 'Performance',
    label:
      'Warn: detects arrays with > 100 items (or > 50 items and > 25 KB serialized). Paginate, cap, or stream large lists on the server.',
  },
  {
    name: 'high-client-modules',
    category: 'Performance',
    label:
      "App Router only: flags > 25 (warn) or > 50 (critical) 'use client' modules. Push 'use client' boundaries down to leaf components.",
  },
  {
    name: 'excessive-rsc-chunks',
    category: 'Performance',
    label:
      'App Router only: flags > 150 (warn) or > 400 (critical) streamed RSC Flight chunks. Consolidate overly granular Suspense or client boundaries.',
  },
  {
    name: 'deep-nesting',
    category: 'Structure',
    label:
      'Info: flags object/array nesting deeper than 14 levels. Flatten deeply nested structures to simplify serialization and hydration.',
  },
  {
    name: 'null-empty-bloat',
    category: 'Structure',
    label:
      'Info: when payloads > 16 KB have >= 40 leaf properties and > 40% are null, empty strings, or empty []/{}, suggests ORM select or DTO projection.',
  },
];

const MCP_TOOLS = [
  {
    name: 'nextjs_explorer_list_tabs',
    label: 'List open non-incognito Explorer tabs, router types, versions, and payload sizes',
  },
  {
    name: 'nextjs_explorer_get_page_summary',
    label:
      'Router, build features, Server-Timing headers, client modules, and Payload Audit findings',
  },
  {
    name: 'nextjs_explorer_get_payload_hotspots',
    label: 'Top largest RSC Flight chunks (App Router) or root props (Pages Router)',
  },
  {
    name: 'nextjs_explorer_query_page_data',
    label: 'Read a bounded JSON slice at a specific path with maxDepth and maxBytes caps',
  },
  {
    name: 'nextjs_explorer_search_page_data',
    label: 'Search keys, values, or multi-token paths with text or regex and pagination',
  },
  {
    name: 'nextjs_explorer_get_resource_timings',
    label: 'Passive Next.js asset and fetch/XHR PerformanceResourceTiming waterfall summary',
  },
  {
    name: 'nextjs_explorer_get_snapshot_diff',
    label: 'Compare the current payload against the previous refresh snapshot in session memory',
  },
  {
    name: 'nextjs_explorer_get_chunk_graph',
    label:
      'Inspect App Router RSC chunk topology, duplicated client props, and optional Mermaid diagram',
  },
];

const SHORTCUT_TIPS = [
  {
    key: 'Alt+Shift+N',
    label: 'Global browser shortcut to open Next.js Explorer on the active tab',
  },
  {
    key: '⌘⇧P / Ctrl+Shift+P',
    label: 'Open Command Palette to switch views, run actions, or change theme from the keyboard',
  },
  {
    key: 'Ctrl+K / ⌘K',
    label: 'Focus search input (Esc clears active search)',
  },
  {
    key: '?',
    label: 'Open the keyboard shortcuts cheatsheet modal anywhere inside Explorer',
  },
  {
    key: 'Path Search',
    label:
      'Multi-token path matching: type space-separated tokens like "model price" to match nested paths such as model.items[2].price',
  },
  {
    key: '.* Regex',
    label: 'Toggle regex matching and filter tree to matches only',
  },
  {
    key: 'Tree Inspector',
    label:
      'Open the Tree tab in the sidebar to drill down recursively into Largest Chunks or Largest properties, or click {} to jump straight to that JSON node',
  },
  {
    key: 'Sidebar Tabs',
    label:
      'Remembers your last active sidebar tab automatically; click the sliders button next to the tabs to reorder or hide tabs',
  },
  {
    key: 'Resize',
    label: 'Drag the left edge of the panel to resize (double-click to reset width)',
  },
  {
    key: 'Pin Tools',
    label: 'Pin frequently used actions to the toolbar from the Tools menu',
  },
  {
    key: 'Single-Tab Mode',
    label:
      'Enabled by default (toggleable from the footer or header dropdown) to inspect all Next.js tabs inside one Explorer window',
  },
];

const CHUNK_MAP_SECTIONS = [
  {
    name: '1. Server Entry',
    label: 'Root HTML/layout chunks that kick off the RSC Flight stream',
  },
  {
    name: '2. Server Data',
    label: 'Serialized server payloads, lists, objects, and async Suspense streams ($@)',
  },
  {
    name: '3. Client UI',
    label:
      "'use client' component boundaries crossed via $L refs, showing total serialized props sent to the browser",
  },
  {
    name: '4. Browser JS',
    label:
      'Optional _next/static/chunks JS bundles loaded by each Client Component (toggle with JS Bundles)',
  },
];

const CHUNK_MAP_VIEWS = [
  {
    name: 'Key Flow',
    label: 'Default focused graph showing the highest-impact chunks while folding minor noise',
  },
  {
    name: 'Clients',
    label: "Only 'use client' boundaries sorted by serialized props cost",
  },
  {
    name: 'Streams',
    label: 'Highlights async Suspense boundaries and $@ streamed chunks',
  },
  {
    name: 'All',
    label: 'Every raw Flight chunk, including minor payloads and Next.js framework internals',
  },
  {
    name: 'Focus path',
    label:
      'Shown in the top banner when a heavy bottleneck is detected — isolates the heaviest Server → Client chain',
  },
];

const APP_GUIDE_SECTIONS = [
  { id: 'guide-views', label: 'Views' },
  { id: 'guide-map', label: 'Chunk Map' },
  { id: 'guide-tokens', label: 'Tokens' },
  { id: 'guide-chunks', label: 'Chunks' },
  { id: 'guide-modules', label: 'Modules' },
  { id: 'guide-features', label: 'Features' },
  { id: 'guide-timing', label: 'Timing' },
  { id: 'guide-audit', label: 'Audit' },
  { id: 'guide-diff', label: 'Diff' },
  { id: 'guide-network', label: 'Network' },
  { id: 'guide-mcp', label: 'MCP' },
  { id: 'guide-shortcuts', label: 'Shortcuts' },
];

const PAGES_GUIDE_SECTIONS = [
  { id: 'guide-pages', label: 'Pages' },
  { id: 'guide-features', label: 'Features' },
  { id: 'guide-timing', label: 'Timing' },
  { id: 'guide-audit', label: 'Audit' },
  { id: 'guide-diff', label: 'Diff' },
  { id: 'guide-network', label: 'Network' },
  { id: 'guide-mcp', label: 'MCP' },
  { id: 'guide-shortcuts', label: 'Shortcuts' },
];

const AUDIT_CATEGORY_CLASS = {
  Security: 'cat-security',
  Size: 'cat-size',
  Performance: 'cat-performance',
  Structure: 'cat-structure',
};

const resolveChipId = (sectionId, sections) => {
  if (!sectionId || typeof sectionId !== 'string') {
    return sections[0]?.id || null;
  }
  const normalized = sectionId === 'guide-flight' ? 'guide-views' : sectionId;
  return sections.some((section) => section.id === normalized)
    ? normalized
    : sections[0]?.id || null;
};

const RSC_DOCS_URL =
  'https://nextjs.org/docs/app/building-your-application/rendering/server-components';
const PAGES_DOCS_URL = 'https://nextjs.org/docs/pages/building-your-application/data-fetching';

function SectionHeader({ icon: Icon, title, count, asHeading = true }) {
  const HeadingTag = asHeading ? 'h3' : 'div';
  return (
    <div className={styles.sectionheader}>
      <div className={styles.sectiontitlegroup}>
        {Icon && (
          <span className={styles.sectionicon} aria-hidden="true">
            <Icon width="13" height="13" />
          </span>
        )}
        <HeadingTag className={styles.heading}>{title}</HeadingTag>
      </div>
      {count && <span className={styles.countpill}>{count}</span>}
    </div>
  );
}

function FlightHelp({
  compact = false,
  isAppRouter = true,
  activeSection = null,
  scrollNonce = 0,
}) {
  const containerRef = React.useRef(null);
  const rawSections = isAppRouter ? APP_GUIDE_SECTIONS : PAGES_GUIDE_SECTIONS;
  const sections = React.useMemo(
    () =>
      FEATURE_FLAGS.MCP_BRIDGE
        ? rawSections
        : rawSections.filter((section) => section.id !== 'guide-mcp'),
    [rawSections]
  );
  const [selectedSection, setSelectedSection] = React.useState(() =>
    resolveChipId(activeSection, sections)
  );

  const scrollToSection = React.useCallback((sectionId) => {
    if (!sectionId || typeof sectionId !== 'string') return;
    const container = containerRef.current;
    const target =
      Array.from(container?.querySelectorAll('[id]') || []).find((el) => el.id === sectionId) ||
      document.getElementById(sectionId);
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  React.useEffect(() => {
    if (activeSection && typeof activeSection === 'string') {
      setSelectedSection(resolveChipId(activeSection, sections));
      scrollToSection(activeSection);
      return;
    }

    setSelectedSection((current) =>
      sections.some((section) => section.id === current) ? current : sections[0]?.id || null
    );
  }, [activeSection, scrollNonce, isAppRouter, sections, scrollToSection]);

  const handleJump = (sectionId) => {
    setSelectedSection(sectionId);
    scrollToSection(sectionId);
  };

  const docsUrl = isAppRouter ? RSC_DOCS_URL : PAGES_DOCS_URL;
  const docsLabel = isAppRouter
    ? 'Learn more in Next.js Server Components docs'
    : 'Learn more in Next.js Data Fetching docs';

  return (
    <div
      ref={containerRef}
      className={classNames(styles.container, compact && styles.compact)}
      data-compact={compact ? 'true' : 'false'}
    >
      <nav aria-label="Guide sections" className={styles.index}>
        {sections.map(({ id, label }) => {
          const isSelected = selectedSection === id;
          return (
            <button
              key={id}
              type="button"
              className={classNames(styles.chip, isSelected && styles.chipactive)}
              aria-current={isSelected ? 'location' : undefined}
              onClick={() => handleJump(id)}
            >
              {label}
            </button>
          );
        })}
      </nav>

      {isAppRouter ? (
        <>
          <section id="guide-flight" className={styles.sectiongroup}>
            <div id="guide-views" className={classNames(styles.card, styles.anchor)}>
              <SectionHeader icon={PanelRightIcon} title="Explorer Views" count="3 modes" />
              <div className={styles.modes}>
                <div className={styles.mode}>
                  <div className={styles.title}>Raw Flight</div>
                  <p className={styles.description}>
                    Exact <code className={styles.code}>window.__next_f</code> wire chunks, IDs,
                    module descriptors, and <code className={styles.code}>$L</code> refs — best for
                    payload size &amp; serialization auditing.
                  </p>
                </div>

                <div className={styles.mode}>
                  <div className={styles.title}>Resolved</div>
                  <p className={styles.description}>
                    Inlines <code className={styles.code}>$</code> cross-references into a readable
                    nested tree of props and components.
                  </p>
                </div>

                <div className={styles.mode}>
                  <div className={styles.title}>Chunk Map</div>
                  <p className={styles.description}>
                    Interactive pipeline graph from Server Entry to Client UI and optional Browser
                    JS bundles — click any card to inspect props and callers, or double-click to
                    jump to Raw Flight JSON.
                  </p>
                </div>
              </div>
            </div>

            <div id="guide-map" className={classNames(styles.card, styles.anchor)}>
              <SectionHeader icon={ChunkMapIcon} title="Chunk Map" count="4 stages" />
              <p className={styles.description}>
                Visualizes how App Router RSC Flight chunks flow left-to-right across the{' '}
                <code className={styles.code}>$L</code> Server → Client boundary. Click any card to
                open its slide-over details panel (upstream/downstream links, serialized props
                breakdown, and loaded JS files), or double-click to jump straight to that chunk in{' '}
                <strong>Raw Flight JSON</strong>.
              </p>
              <div className={styles.sublabel}>Pipeline Stages</div>
              <dl className={styles.chunks}>
                {CHUNK_MAP_SECTIONS.map(({ name, label }) => (
                  <div key={name} className={styles.chunk}>
                    <dt className={styles.term}>
                      <code className={styles.chunkbadge}>{name}</code>
                    </dt>
                    <dd className={styles.chunkdesc}>{label}</dd>
                  </div>
                ))}
              </dl>
              <div className={styles.sublabel}>View Filters</div>
              <dl className={styles.chunks}>
                {CHUNK_MAP_VIEWS.map(({ name, label }) => (
                  <div key={name} className={styles.chunk}>
                    <dt className={styles.term}>
                      <code className={styles.featurebadge}>{name}</code>
                    </dt>
                    <dd className={styles.chunkdesc}>{label}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div id="guide-tokens" className={classNames(styles.card, styles.anchor)}>
              <SectionHeader
                icon={BookOpenIcon}
                title="Flight Token Legend"
                count={`${FLIGHT_TOKENS.length} tokens`}
              />
              <dl className={styles.tokens}>
                {FLIGHT_TOKENS.map(({ token, label }) => (
                  <div key={token} className={styles.item}>
                    <dt className={styles.term}>
                      <code className={styles.badge}>{token}</code>
                    </dt>
                    <dd className={styles.desc}>{label}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          <section id="guide-chunks" className={styles.card}>
            <SectionHeader
              icon={InspectorIcon}
              title="Chunk Types"
              count={`${CHUNK_TYPES.length} types`}
            />
            <dl className={styles.chunks}>
              {CHUNK_TYPES.map(({ type, label }) => (
                <div key={type} className={styles.chunk}>
                  <dt className={styles.term}>
                    <code className={styles.chunkbadge}>{type}</code>
                  </dt>
                  <dd className={styles.chunkdesc}>{label}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section id="guide-modules" className={styles.card}>
            <SectionHeader icon={ToolsIcon} title="Client Modules" />
            <p className={styles.description}>
              Unique <code className={styles.code}>&apos;use client&apos;</code> bundles referenced
              by Server Components (extracted from <code className={styles.code}>Instance</code> and{' '}
              <code className={styles.code}>Module</code> chunks) that the browser downloads and
              hydrates. Shown as bundler IDs in production or file paths in development.
            </p>
          </section>
        </>
      ) : (
        <section id="guide-pages" className={styles.sectiongroup}>
          <div className={styles.card}>
            <SectionHeader
              icon={BookOpenIcon}
              title={
                <>
                  <code className={styles.code}>__NEXT_DATA__</code> Payload
                </>
              }
            />
            <p className={styles.description}>
              Server-serialized props and route metadata embedded in{' '}
              <code className={styles.code}>&lt;script id=&quot;__NEXT_DATA__&quot;&gt;</code> for
              client-side hydration.
            </p>
          </div>

          <div className={styles.card}>
            <SectionHeader
              icon={InspectorIcon}
              title="Rendering Strategies"
              count={`${PAGES_STRATEGIES.length} modes`}
            />
            <dl className={styles.chunks}>
              {PAGES_STRATEGIES.map(({ name, label }) => (
                <div key={name} className={styles.chunk}>
                  <dt className={styles.term}>
                    <code className={styles.chunkbadge}>{name}</code>
                  </dt>
                  <dd className={styles.chunkdesc}>{label}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className={styles.card}>
            <SectionHeader icon={SizesIcon} title="128 KB Threshold" />
            <p className={styles.description}>
              Next.js flags payloads above 128 KB because oversized JSON delays HTML download and
              hydration. Click any entry in <strong>Largest properties</strong> to jump straight to
              heavy props in the tree.
            </p>
          </div>
        </section>
      )}

      <section id="guide-features" className={styles.card}>
        <SectionHeader
          icon={InfoIcon}
          title="Build & Features"
          count={`${FEATURE_CHECKS.length} checks`}
        />
        <dl className={styles.chunks}>
          {FEATURE_CHECKS.map(({ name, label }) => (
            <div key={name} className={styles.chunk}>
              <dt className={styles.term}>
                <code className={styles.featurebadge}>{name}</code>
              </dt>
              <dd className={styles.chunkdesc}>{label}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="guide-timing" className={styles.card}>
        <SectionHeader icon={NetworkIcon} title="Server Timing" />
        <p className={styles.description}>
          Reads HTTP <code className={styles.code}>Server-Timing</code> response headers exposed by
          the server, CDN, or middleware via{' '}
          <code className={styles.code}>PerformanceNavigationTiming</code>.{' '}
          <strong>None reported</strong> means the response did not include{' '}
          <code className={styles.code}>Server-Timing</code> headers.
        </p>
      </section>

      <section id="guide-audit" className={styles.card}>
        <SectionHeader
          icon={AuditIcon}
          title="Payload Audit"
          count={`${AUDIT_RULES.length} rules`}
        />
        <p className={styles.description}>
          Runs 100% locally in the <strong>Audit</strong> tab with 10 deterministic checkpoints (8
          on Pages Router, 10 on App Router) covering security, size, performance, and structure.
          Click any finding with a hotspot to jump straight to that node in the tree.
        </p>
        <dl className={styles.auditrules}>
          {AUDIT_RULES.map(({ name, category, label }) => (
            <div key={name} className={styles.auditrule}>
              <dt className={styles.auditruletitle}>
                <code className={styles.auditrulebadge}>{name}</code>
                <span
                  className={classNames(
                    styles.auditrulecat,
                    styles[AUDIT_CATEGORY_CLASS[category]]
                  )}
                >
                  {category}
                </span>
              </dt>
              <dd className={styles.chunkdesc}>{label}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="guide-diff" className={styles.card}>
        <SectionHeader icon={DiffIcon} title="Snapshot Diff" />
        <p className={styles.description}>
          Compares your current payload against the previous snapshot saved automatically on{' '}
          <strong>Refresh</strong>, or against a manual <strong>Pinned baseline</strong>. Shows
          total byte delta plus added, changed, and removed keys or RSC Flight chunks — click any
          added or changed entry to jump straight to it in the tree.
        </p>
      </section>

      <section id="guide-network" className={styles.card}>
        <SectionHeader icon={NetworkIcon} title="Network & Resource Timing" />
        <p className={styles.description}>
          Passively reads the browser&apos;s native{' '}
          <code className={styles.code}>PerformanceResourceTiming</code> buffer (up to 250
          prioritized <code className={styles.code}>fetch</code>/XHR calls and Next.js assets, with
          zero extra permissions or monkey-patching). Click <strong>Refresh</strong> in the header
          anytime to capture newly triggered calls too.
        </p>
        <p className={styles.description}>
          Status badges: <span className={styles.inlinepill}>CACHE</span> (local browser
          disk/memory/SW cache — 0 transfer bytes or{' '}
          <code className={styles.code}>deliveryType: cache</code>),{' '}
          <span className={styles.inlinepill}>CF HIT / CDN HIT</span> (edge cache reported by{' '}
          <code className={styles.code}>Server-Timing</code> headers such as Cloudflare{' '}
          <code className={styles.code}>cfCacheStatus</code>),{' '}
          <span className={styles.inlinepill}>NET</span> (fetched over the network), and{' '}
          <span className={styles.inlinepill}>CORS</span> (cross-origin resource without{' '}
          <code className={styles.code}>Timing-Allow-Origin</code>). Protocol badges display the
          negotiated transport such as <span className={styles.inlinepill}>HTTP/2</span>,{' '}
          <span className={styles.inlinepill}>HTTP/3</span>, or{' '}
          <span className={styles.inlinepill}>HTTP/1.1</span> when reported by the browser.
        </p>
      </section>

      {FEATURE_FLAGS.MCP_BRIDGE && (
        <section id="guide-mcp" className={styles.card}>
          <SectionHeader
            icon={SparklesIcon}
            title="Local MCP Bridge"
            count={`${MCP_TOOLS.length} tools`}
          />
          <p className={styles.description}>
            Opt-in, zero-config local AI integration over loopback{' '}
            <code className={styles.code}>127.0.0.1</code> — strictly read-only, validated by
            browser extension <code className={styles.code}>Origin</code> &amp;{' '}
            <code className={styles.code}>Host</code> headers (no tokens to copy), and never shares
            incognito/private tabs.
          </p>
          <p className={styles.description}>
            Add the snippet from the header <strong>MCP</strong> button to Cursor, Claude Code,
            Antigravity, or Windsurf once, then toggle the bridge on: your IDE spawns{' '}
            <code className={styles.code}>npx -y nextjs-explorer-mcp@0.4.0</code> automatically and
            shares it across multiple IDE windows.
          </p>
          <dl className={styles.mcptools}>
            {MCP_TOOLS.map(({ name, label }) => (
              <div key={name} className={styles.mcptool}>
                <dt className={styles.term}>
                  <code className={styles.mcptoolbadge}>{name}</code>
                </dt>
                <dd className={styles.chunkdesc}>{label}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <section id="guide-shortcuts" className={styles.card}>
        <SectionHeader
          icon={ToolsIcon}
          title="Shortcuts & Tips"
          count={`${SHORTCUT_TIPS.length} tips`}
        />
        <dl className={styles.chunks}>
          {SHORTCUT_TIPS.map(({ key, label }) => (
            <div key={key} className={styles.chunk}>
              <dt className={styles.term}>
                <kbd className={styles.kbd}>{key}</kbd>
              </dt>
              <dd className={styles.chunkdesc}>{label}</dd>
            </div>
          ))}
        </dl>
      </section>

      <a className={styles.docs} href={docsUrl} target="_blank" rel="noreferrer">
        <span>{docsLabel}</span>
        <ExternalLinkIcon width="13" height="13" />
      </a>
    </div>
  );
}

export default FlightHelp;
