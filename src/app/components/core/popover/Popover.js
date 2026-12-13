import PropTypes from 'prop-types';
import React from 'react';

import * as styles from './Popover.module.css';

function Popover({
  open,
  onClose,
  trigger,
  children,
  align = 'right',
  ariaLabel = 'Menu',
  role = 'menu',
}) {
  const rootRef = React.useRef(null);
  const previousFocusRef = React.useRef(null);
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  React.useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement;
      return undefined;
    }

    const previous = previousFocusRef.current;
    previousFocusRef.current = null;
    const active = document.activeElement;
    const shouldRestoreFocus =
      !active || active === document.body || rootRef.current?.contains(active);
    if (
      shouldRestoreFocus &&
      previous &&
      typeof previous.focus === 'function' &&
      document.contains(previous)
    ) {
      previous.focus();
    }
    return undefined;
  }, [open]);

  React.useEffect(() => {
    if (!open) return undefined;

    const handleMouseDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        previousFocusRef.current = null;
        onCloseRef.current?.();
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        event.stopImmediatePropagation();
        onCloseRef.current?.();
        return;
      }

      if (role === 'menu' && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        const items = Array.from(
          rootRef.current?.querySelectorAll(
            '[role="menuitem"]:not(:disabled), [role="menuitemradio"]:not(:disabled)'
          ) || []
        );
        if (items.length === 0) return;
        event.preventDefault();
        const currentIndex = items.indexOf(document.activeElement);
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        const nextIndex =
          currentIndex < 0
            ? delta > 0
              ? 0
              : items.length - 1
            : (currentIndex + delta + items.length) % items.length;
        items[nextIndex]?.focus();
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, role]);

  const alignClass = align === 'left' ? styles.left : styles.right;
  const triggerNode = React.isValidElement(trigger)
    ? React.cloneElement(trigger, {
        'aria-haspopup': trigger.props['aria-haspopup'] ?? (role === 'menu' ? 'menu' : 'dialog'),
        'aria-expanded': trigger.props['aria-expanded'] ?? open,
      })
    : trigger;

  return (
    <div ref={rootRef} className={styles.wrapper}>
      {triggerNode}
      {open && (
        <div className={`${styles.panel} ${alignClass}`} role={role} aria-label={ariaLabel}>
          {children}
        </div>
      )}
    </div>
  );
}

Popover.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  trigger: PropTypes.node.isRequired,
  children: PropTypes.node.isRequired,
  align: PropTypes.oneOf(['left', 'right']),
  ariaLabel: PropTypes.string,
  role: PropTypes.oneOf(['menu', 'dialog', 'region']),
};

export default Popover;
