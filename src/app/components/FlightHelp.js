import PropTypes from 'prop-types';
import React from 'react';
import ExternalLinkIcon from '../icons/ExternalLinkIcon';
import { classNames } from '../utils/classNames';

import * as styles from './FlightHelp.module.css';

const FLIGHT_TOKENS = [
  { token: '$L', label: 'Lazy chunk ref' },
  { token: '$', label: 'React element' },
  { token: '$@', label: 'Streamed promise' },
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
];

const SHORTCUT_TIPS = [
  {
    key: 'Ctrl+K / ⌘K',
    label: 'Focus search input (Esc clears active search)',
  },
  {
    key: '.* Regex',
    label: 'Toggle regex matching and filter tree to matches only',
  },
  {
    key: 'Hotspots',
    label: 'Click any Largest Chunk or Largest property to jump straight to that tree node',
  },
  {
    key: 'Resize',
    label: 'Drag the left edge of the panel to resize (double-click to reset width)',
  },
  {
    key: 'Pin Tools',
    label: 'Pin frequently used actions to the toolbar from the Tools menu',
  },
];

const RSC_DOCS_URL =
  'https://nextjs.org/docs/app/building-your-application/rendering/server-components';
const PAGES_DOCS_URL = 'https://nextjs.org/docs/pages/building-your-application/data-fetching';

function FlightHelp({
  compact = false,
  isAppRouter = true,
  activeSection = null,
  scrollNonce = 0,
}) {
  const containerRef = React.useRef(null);

  React.useEffect(() => {
    if (!activeSection || typeof activeSection !== 'string') return;
    const container = containerRef.current;
    const target =
      Array.from(container?.querySelectorAll('[id]') || []).find((el) => el.id === activeSection) ||
      document.getElementById(activeSection);
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [activeSection, scrollNonce, isAppRouter]);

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
      {isAppRouter ? (
        <>
          <section id="guide-flight" className={styles.section}>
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
            </div>

            <div className={styles.legend}>
              <h3 className={styles.heading}>Flight Token Legend</h3>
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

          <section id="guide-chunks" className={styles.section}>
            <h3 className={styles.heading}>Chunk Types</h3>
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

          <section id="guide-modules" className={styles.section}>
            <div className={styles.mode}>
              <h3 className={styles.title}>Client Modules</h3>
              <p className={styles.description}>
                Unique <code className={styles.code}>&apos;use client&apos;</code> bundles
                referenced by Server Components (extracted from{' '}
                <code className={styles.code}>Instance</code> and{' '}
                <code className={styles.code}>Module</code> chunks) that the browser downloads and
                hydrates. Shown as bundler IDs in production or file paths in development.
              </p>
            </div>
          </section>
        </>
      ) : (
        <section id="guide-pages" className={styles.section}>
          <div className={styles.mode}>
            <h3 className={styles.title}>
              <code className={styles.code}>__NEXT_DATA__</code> Payload
            </h3>
            <p className={styles.description}>
              Server-serialized props and route metadata embedded in{' '}
              <code className={styles.code}>&lt;script id=&quot;__NEXT_DATA__&quot;&gt;</code> for
              client-side hydration.
            </p>
          </div>

          <div className={styles.legend}>
            <h3 className={styles.heading}>Rendering Strategies</h3>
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

          <div className={styles.mode}>
            <h3 className={styles.title}>128 KB Threshold</h3>
            <p className={styles.description}>
              Next.js flags payloads above 128 KB because oversized JSON delays HTML download and
              hydration. Click any entry in <strong>Largest properties</strong> to jump straight to
              heavy props in the tree.
            </p>
          </div>
        </section>
      )}

      <section id="guide-features" className={styles.section}>
        <h3 className={styles.heading}>Build &amp; Features</h3>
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

      <section id="guide-timing" className={styles.section}>
        <div className={styles.mode}>
          <h3 className={styles.title}>Server Timing</h3>
          <p className={styles.description}>
            Reads HTTP <code className={styles.code}>Server-Timing</code> response headers exposed
            by the server, CDN, or middleware via{' '}
            <code className={styles.code}>PerformanceNavigationTiming</code>.{' '}
            <strong>None reported</strong> means the response did not include{' '}
            <code className={styles.code}>Server-Timing</code> headers.
          </p>
        </div>
      </section>

      <section id="guide-shortcuts" className={styles.section}>
        <h3 className={styles.heading}>Shortcuts &amp; Tips</h3>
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
        <ExternalLinkIcon width="12" height="12" />
      </a>
    </div>
  );
}

FlightHelp.propTypes = {
  compact: PropTypes.bool,
  isAppRouter: PropTypes.bool,
  activeSection: PropTypes.string,
  scrollNonce: PropTypes.number,
};

export default FlightHelp;
