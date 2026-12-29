import React from 'react';
import Modal from './core/modal/Modal';
import * as styles from './ShortcutsModal.module.css';

const SHORTCUT_ITEMS = [
  { keys: 'Alt + Shift + N', description: 'Open Next.js Explorer on the active browser tab' },
  {
    keys: 'Ctrl + Shift + P / ⌘ + Shift + P',
    description: 'Open Command Palette (views, actions, themes)',
  },
  { keys: 'Ctrl + K / ⌘ + K', description: 'Focus JSON search input' },
  { keys: '/', description: 'Quick-focus search input' },
  { keys: 'Esc', description: 'Clear active search or close open modal/drawer' },
  { keys: '?', description: 'Open or close this keyboard shortcuts cheatsheet' },
  { keys: '← / → / Home / End', description: 'Navigate sidebar tabs or diff filter pills' },
  { keys: 'Double-click value', description: 'Copy primitive JSON value to clipboard' },
];

function ShortcutsModal({ open, onClose }) {
  return (
    <Modal open={open} onClose={onClose}>
      <div className={styles.container} role="dialog" aria-label="Keyboard shortcuts">
        <h3 className={styles.title}>Keyboard Shortcuts</h3>
        <ul className={styles.list}>
          {SHORTCUT_ITEMS.map((item) => (
            <li key={item.keys} className={styles.row}>
              <kbd className={styles.kbd}>{item.keys}</kbd>
              <span className={styles.desc}>{item.description}</span>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}

export default ShortcutsModal;
