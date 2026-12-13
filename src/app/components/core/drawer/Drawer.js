import PropTypes from 'prop-types';
import React from 'react';
import { classNames } from '../../../utils/classNames';

import * as styles from './Drawer.module.css';

const KEYBOARD_RESIZE_STEP = 16;

const getEffectiveMaxWidth = (minWidth, maxWidth) => {
  const viewportLimit =
    typeof window !== 'undefined' && typeof window.innerWidth === 'number'
      ? Math.floor(window.innerWidth * 0.6)
      : 0;
  const cappedMax = viewportLimit > 0 ? Math.min(maxWidth, viewportLimit) : maxWidth;
  return Math.max(minWidth, cappedMax);
};

const clampWidth = (value, minWidth, maxWidth) => {
  const effectiveMax = getEffectiveMaxWidth(minWidth, maxWidth);
  return Math.round(Math.min(effectiveMax, Math.max(minWidth, value)));
};

function Drawer({
  open,
  onClose,
  title,
  headerContent = null,
  children,
  width = 340,
  closeLabel = 'Close inspector',
  resizable = false,
  minWidth = 240,
  maxWidth = 640,
  defaultWidth = 340,
  onWidthChange,
  onWidthCommit,
}) {
  const drawerRef = React.useRef(null);
  const previousFocusRef = React.useRef(null);
  const dragCleanupRef = React.useRef(null);
  const [isResizing, setIsResizing] = React.useState(false);

  const isClosable = Boolean(onClose);
  const numericWidth =
    typeof width === 'number' && Number.isFinite(width)
      ? width
      : Number.parseFloat(width) || defaultWidth;
  const effectiveMaxWidth = getEffectiveMaxWidth(minWidth, maxWidth);

  React.useEffect(() => {
    if (!isClosable) return undefined;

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
  }, [open, isClosable]);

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

  React.useEffect(
    () => () => {
      dragCleanupRef.current?.();
    },
    []
  );

  const handleClose = React.useCallback(() => {
    const active = document.activeElement;
    if (active && drawerRef.current && !drawerRef.current.contains(active)) {
      previousFocusRef.current = null;
    }
    onClose?.();
  }, [onClose]);

  const startResizeDrag = React.useCallback(
    (event, mode) => {
      if (!resizable) return;
      if (typeof event.button === 'number' && event.button !== 0) return;
      if (typeof event.clientX !== 'number') return;
      // Guard against duplicate start when a browser dispatches pointerdown followed by mousedown
      if (dragCleanupRef.current) return;

      const startX = event.clientX;
      const startWidth = numericWidth;
      let latestWidth = clampWidth(startWidth, minWidth, maxWidth);
      let hasMoved = false;

      const prevUserSelect = document.body.style.userSelect;
      const prevCursor = document.body.style.cursor;
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';
      setIsResizing(true);

      const moveEventName = mode === 'pointer' ? 'pointermove' : 'mousemove';
      const endEventNames = mode === 'pointer' ? ['pointerup', 'pointercancel'] : ['mouseup'];

      const handleMove = (moveEvent) => {
        if (typeof moveEvent.clientX !== 'number') return;
        hasMoved = true;
        const nextWidth = clampWidth(startWidth + (startX - moveEvent.clientX), minWidth, maxWidth);
        latestWidth = nextWidth;
        onWidthChange?.(nextWidth);
      };

      const cleanup = () => {
        window.removeEventListener(moveEventName, handleMove);
        endEventNames.forEach((name) => window.removeEventListener(name, handleEnd));
        document.body.style.userSelect = prevUserSelect;
        document.body.style.cursor = prevCursor;
        dragCleanupRef.current = null;
        setIsResizing(false);
      };

      const handleEnd = () => {
        cleanup();
        if (hasMoved) {
          onWidthCommit?.(latestWidth);
        }
      };

      dragCleanupRef.current = cleanup;
      window.addEventListener(moveEventName, handleMove);
      endEventNames.forEach((name) => window.addEventListener(name, handleEnd));
    },
    [resizable, numericWidth, minWidth, maxWidth, onWidthChange, onWidthCommit]
  );

  const handlePointerDown = React.useCallback(
    (event) => startResizeDrag(event, 'pointer'),
    [startResizeDrag]
  );

  const handleMouseDown = React.useCallback(
    (event) => startResizeDrag(event, 'mouse'),
    [startResizeDrag]
  );

  const handleResizeDoubleClick = React.useCallback(() => {
    if (!resizable) return;
    const resetWidth = clampWidth(defaultWidth, minWidth, maxWidth);
    onWidthChange?.(resetWidth);
    onWidthCommit?.(resetWidth);
  }, [resizable, defaultWidth, minWidth, maxWidth, onWidthChange, onWidthCommit]);

  const handleResizeKeyDown = React.useCallback(
    (event) => {
      if (!resizable) return;
      let nextWidth = null;

      if (event.key === 'ArrowLeft') {
        nextWidth = clampWidth(numericWidth + KEYBOARD_RESIZE_STEP, minWidth, maxWidth);
      } else if (event.key === 'ArrowRight') {
        nextWidth = clampWidth(numericWidth - KEYBOARD_RESIZE_STEP, minWidth, maxWidth);
      } else if (event.key === 'Home') {
        nextWidth = clampWidth(defaultWidth, minWidth, maxWidth);
      }

      if (nextWidth !== null) {
        event.preventDefault();
        onWidthChange?.(nextWidth);
        onWidthCommit?.(nextWidth);
      }
    },
    [resizable, numericWidth, minWidth, maxWidth, defaultWidth, onWidthChange, onWidthCommit]
  );

  if (!open) return null;

  const resolvedWidth = typeof width === 'number' ? `${width}px` : width;

  return (
    <>
      {isClosable && <div className={styles.backdrop} onClick={handleClose} aria-hidden="true" />}
      <aside
        ref={drawerRef}
        className={classNames(styles.drawer, !isClosable && styles.permanent)}
        aria-label={title}
        style={{ '--drawer-width': resolvedWidth }}
      >
        {resizable && (
          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="Resize inspector panel"
            aria-valuemin={minWidth}
            aria-valuemax={effectiveMaxWidth}
            aria-valuenow={Math.round(numericWidth)}
            title="Drag to resize (double-click to reset)"
            className={classNames(styles.handle, isResizing && styles.resizing)}
            onPointerDown={handlePointerDown}
            onMouseDown={handleMouseDown}
            onDoubleClick={handleResizeDoubleClick}
            onKeyDown={handleResizeKeyDown}
          />
        )}
        <div className={styles.header}>
          {headerContent !== null && headerContent !== undefined ? (
            <div className={styles.headercontent}>{headerContent}</div>
          ) : (
            <h2 className={styles.title}>{title}</h2>
          )}
          {isClosable && (
            <button
              type="button"
              className={styles.close}
              onClick={handleClose}
              aria-label={closeLabel}
              title={`${closeLabel} (Esc)`}
            >
              &times;
            </button>
          )}
        </div>
        <div className={styles.body}>{children}</div>
      </aside>
    </>
  );
}

Drawer.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func,
  title: PropTypes.string.isRequired,
  headerContent: PropTypes.node,
  children: PropTypes.node,
  width: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  closeLabel: PropTypes.string,
  resizable: PropTypes.bool,
  minWidth: PropTypes.number,
  maxWidth: PropTypes.number,
  defaultWidth: PropTypes.number,
  onWidthChange: PropTypes.func,
  onWidthCommit: PropTypes.func,
};

export default Drawer;
