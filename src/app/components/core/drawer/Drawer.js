import PropTypes from 'prop-types';
import React from 'react';

import * as styles from './Drawer.module.css';

function Drawer({ open, onClose, title, children, width = 340, closeLabel = 'Close inspector' }) {
  const drawerRef = React.useRef(null);
  const previousFocusRef = React.useRef(null);

  React.useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement;
      return undefined;
    }

    const previous = previousFocusRef.current;
    previousFocusRef.current = null;
    if (previous && typeof previous.focus === 'function' && document.contains(previous)) {
      previous.focus();
    }
    return undefined;
  }, [open]);

  React.useEffect(() => {
    if (!open || !onClose) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const handleClose = React.useCallback(() => {
    const active = document.activeElement;
    if (active && drawerRef.current && !drawerRef.current.contains(active)) {
      previousFocusRef.current = null;
    }
    onClose?.();
  }, [onClose]);

  if (!open) return null;

  const resolvedWidth = typeof width === 'number' ? `${width}px` : width;

  return (
    <>
      <div className={styles.backdrop} onClick={handleClose} aria-hidden="true" />
      <aside
        ref={drawerRef}
        className={styles.drawer}
        aria-label={title}
        style={{ '--drawer-width': resolvedWidth }}
      >
        <div className={styles.header}>
          <h2 className={styles.title}>{title}</h2>
          <button
            type="button"
            className={styles.close}
            onClick={handleClose}
            aria-label={closeLabel}
            title={`${closeLabel} (Esc)`}
          >
            &times;
          </button>
        </div>
        <div className={styles.body}>{children}</div>
      </aside>
    </>
  );
}

Drawer.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  title: PropTypes.string.isRequired,
  children: PropTypes.node,
  width: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  closeLabel: PropTypes.string,
};

export default Drawer;
