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

const RSC_DOCS_URL =
  'https://nextjs.org/docs/app/building-your-application/rendering/server-components';

function FlightHelp({ compact = false }) {
  return (
    <div
      className={classNames(styles.container, compact && styles.compact)}
      data-compact={compact ? 'true' : 'false'}
    >
      <div className={styles.modes}>
        <div className={styles.mode}>
          <div className={styles.title}>Raw Flight</div>
          <p className={styles.description}>
            Exact <code className={styles.code}>window.__next_f</code> wire chunks, IDs, module
            descriptors, and <code className={styles.code}>$L</code> refs — best for payload size
            &amp; serialization auditing.
          </p>
        </div>

        <div className={styles.mode}>
          <div className={styles.title}>Resolved</div>
          <p className={styles.description}>
            Inlines <code className={styles.code}>$</code> cross-references into a readable nested
            tree of props and components.
          </p>
        </div>
      </div>

      <div className={styles.legend}>
        <div className={styles.heading}>Flight Token Legend</div>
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

      <div className={styles.legend}>
        <div className={styles.heading}>Chunk Types</div>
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
      </div>

      <div className={styles.mode}>
        <div className={styles.title}>Client Modules</div>
        <p className={styles.description}>
          Unique <code className={styles.code}>&apos;use client&apos;</code> bundles referenced by
          Server Components (extracted from <code className={styles.code}>Instance</code> and{' '}
          <code className={styles.code}>Module</code> chunks) that the browser downloads and
          hydrates. Shown as bundler IDs in production or file paths in development.
        </p>
      </div>

      <a className={styles.docs} href={RSC_DOCS_URL} target="_blank" rel="noreferrer">
        <span>Learn more in Next.js Server Components docs</span>
        <ExternalLinkIcon width="12" height="12" />
      </a>
    </div>
  );
}

FlightHelp.propTypes = {
  compact: PropTypes.bool,
};

export default FlightHelp;
