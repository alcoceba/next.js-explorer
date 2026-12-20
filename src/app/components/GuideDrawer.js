import PropTypes from 'prop-types';
import React from 'react';
import Drawer from './core/drawer/Drawer';
import Portal from './core/portal/Portal';
import FlightHelp from './FlightHelp';
import BookOpenIcon from '../icons/BookOpenIcon';
import * as styles from './GuideDrawer.module.css';

const DRAWER_CLOSE_DURATION_MS = 240;

function GuideDrawer({ open, onClose, isAppRouter = true, activeSection = null, scrollNonce = 0 }) {
  const [drawerMounted, setDrawerMounted] = React.useState(open);
  const [drawerVisible, setDrawerVisible] = React.useState(false);

  const closeTimeoutRef = React.useRef(null);
  const openRafRef = React.useRef(null);
  const isMountedRef = React.useRef(true);

  React.useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearTimeout(closeTimeoutRef.current);
      if (openRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(openRafRef.current);
      }
    };
  }, []);

  React.useEffect(() => {
    clearTimeout(closeTimeoutRef.current);
    if (openRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(openRafRef.current);
      openRafRef.current = null;
    }

    if (open) {
      setDrawerMounted(true);
      if (typeof requestAnimationFrame === 'function') {
        openRafRef.current = requestAnimationFrame(() => {
          openRafRef.current = requestAnimationFrame(() => {
            openRafRef.current = null;
            if (isMountedRef.current) {
              setDrawerVisible(true);
            }
          });
        });
      } else {
        setDrawerVisible(true);
      }
    } else {
      setDrawerVisible(false);
      closeTimeoutRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setDrawerMounted(false);
        }
      }, DRAWER_CLOSE_DURATION_MS);
    }
  }, [open]);

  if (!drawerMounted) {
    return null;
  }

  return (
    <Portal>
      <div
        className={`${styles.overlay} ${drawerVisible ? styles['overlay-open'] : styles['overlay-closing']}`}
        aria-hidden={!open || undefined}
      >
        <div
          className={styles.backdrop}
          onClick={open ? onClose : undefined}
          aria-hidden="true"
          data-testid="guide-drawer-backdrop"
        />
        <div
          className={styles['drawer-slot']}
          role={open ? 'dialog' : undefined}
          aria-modal={open ? 'true' : undefined}
          aria-label={open ? 'Guide' : undefined}
        >
          <Drawer
            open={drawerMounted}
            onClose={onClose}
            title="Guide"
            width={460}
            closeLabel="Close Guide"
            headerContent={
              <div className={styles['drawer-header']}>
                <BookOpenIcon width="15" height="15" className={styles.icon} />
                <h2 className={styles['panel-title']}>Guide</h2>
              </div>
            }
          >
            <div className={styles.content}>
              <FlightHelp
                compact
                isAppRouter={isAppRouter}
                activeSection={activeSection}
                scrollNonce={scrollNonce}
              />
            </div>
          </Drawer>
        </div>
      </div>
    </Portal>
  );
}

GuideDrawer.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  isAppRouter: PropTypes.bool,
  activeSection: PropTypes.string,
  scrollNonce: PropTypes.number,
};

export default GuideDrawer;
