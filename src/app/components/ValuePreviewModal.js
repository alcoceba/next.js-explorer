import React from 'react';
import Modal from './core/modal/Modal';
import CopyIcon from '../icons/CopyIcon';
import { formatSize } from '../utils/object';
import * as styles from './ValuePreviewModal.module.css';

function ValuePreviewModal({ preview, onClose, onCopy }) {
  if (!preview) return null;

  const { path, value, info } = preview;

  return (
    <Modal open={true} onClose={onClose}>
      <div className={styles.container} role="dialog" aria-label="Value preview">
        <div className={styles.header}>
          <div className={styles.titlegroup}>
            <span className={styles.badge}>{info.label}</span>
            <h3 className={styles.path} title={path}>
              {path}
            </h3>
          </div>
          {onCopy && (
            <button
              type="button"
              className={styles.copybtn}
              onClick={() => onCopy({ value })}
              aria-label="Copy previewed value"
            >
              <CopyIcon width="12" height="12" />
              <span>Copy value</span>
            </button>
          )}
        </div>

        {info.kind === 'image' && (
          <div className={styles.imagebox}>
            <img src={info.dataUrl} alt={path} className={styles.image} />
            <div className={styles.meta}>
              <span>{info.mime}</span>
              <span>{formatSize(info.bytes)}</span>
            </div>
          </div>
        )}

        {info.kind === 'jwt' && (
          <div className={styles.sections}>
            <p className={styles.note}>
              Decoded locally (signature not verified).
              {info.expiresAt ? ` Expires: ${info.expiresAt}` : ''}
            </p>
            <div className={styles.block}>
              <span className={styles.blocklabel}>Header</span>
              <pre className={styles.code}>{JSON.stringify(info.header, null, 2)}</pre>
            </div>
            <div className={styles.block}>
              <span className={styles.blocklabel}>Payload</span>
              <pre className={styles.code}>{JSON.stringify(info.payload, null, 2)}</pre>
            </div>
          </div>
        )}

        {info.kind === 'timestamp' && (
          <dl className={styles.dl}>
            <div className={styles.dlrow}>
              <dt className={styles.dt}>ISO 8601</dt>
              <dd className={styles.dd}>{info.iso}</dd>
            </div>
            <div className={styles.dlrow}>
              <dt className={styles.dt}>UTC</dt>
              <dd className={styles.dd}>{info.utc}</dd>
            </div>
            <div className={styles.dlrow}>
              <dt className={styles.dt}>Epoch (ms)</dt>
              <dd className={styles.dd}>{info.epochMs}</dd>
            </div>
          </dl>
        )}

        {(info.kind === 'svg' || info.kind === 'text') && (
          <div className={styles.sections}>
            <div className={styles.meta}>
              <span>{info.charCount.toLocaleString()} chars</span>
              <span>{formatSize(info.bytes)}</span>
              {info.truncated && <span>Showing first 4,000 chars</span>}
            </div>
            <pre className={styles.code}>{info.excerpt}</pre>
          </div>
        )}
      </div>
    </Modal>
  );
}

export default ValuePreviewModal;
