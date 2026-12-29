import React from 'react';
import Portal from './core/portal/Portal';
import SearchIcon from '../icons/SearchIcon';
import { classNames } from '../utils/classNames';

import * as styles from './CommandPalette.module.css';

export function fuzzyMatchScore(text, rawQuery) {
  const query = String(rawQuery ?? '')
    .trim()
    .toLowerCase();
  if (!query) return 1;

  const haystack = String(text ?? '').toLowerCase();
  if (!haystack) return -1;

  if (haystack === query) return 1000;
  if (haystack.startsWith(query)) return 600 - (haystack.length - query.length);

  const subIndex = haystack.indexOf(query);
  if (subIndex !== -1) {
    return 400 - subIndex;
  }

  // Ordered subsequence fuzzy match (zero regexes, O(n))
  let qi = 0;
  let consecutive = 0;
  let score = 0;
  for (let i = 0; i < haystack.length && qi < query.length; i++) {
    if (haystack[i] === query[qi]) {
      consecutive++;
      const isBoundary = i === 0 || /[\s/_.:-]/.test(haystack[i - 1]);
      score += 10 + consecutive * 4 + (isBoundary ? 8 : 0);
      qi++;
    } else {
      consecutive = 0;
    }
  }

  return qi === query.length ? score : -1;
}

function CommandPalette({ open, onClose, commands = [] }) {
  const [query, setQuery] = React.useState('');
  const [activeIndex, setActiveIndex] = React.useState(0);
  const inputRef = React.useRef(null);
  const listRef = React.useRef(null);

  React.useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 0);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [open]);

  React.useEffect(() => {
    if (!open) return undefined;
    const handleCaptureKeyDown = (event) => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        event.stopImmediatePropagation();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleCaptureKeyDown, true);
    return () => window.removeEventListener('keydown', handleCaptureKeyDown, true);
  }, [open, onClose]);

  const filteredCommands = React.useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return commands;

    return commands
      .map((cmd, index) => {
        const labelScore = fuzzyMatchScore(cmd.label, trimmed);
        const keywordScore = cmd.keywords ? fuzzyMatchScore(cmd.keywords, trimmed) : -1;
        const groupScore = cmd.group ? fuzzyMatchScore(cmd.group, trimmed) : -1;
        const weightedKeyword = keywordScore > 0 ? Math.max(1, keywordScore - 50) : -1;
        const weightedGroup = groupScore > 0 ? Math.max(1, groupScore - 80) : -1;
        const best = Math.max(labelScore, weightedKeyword, weightedGroup);
        return { cmd, score: best, index };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .map((item) => item.cmd);
  }, [commands, query]);

  const safeActiveIndex =
    filteredCommands.length > 0 ? Math.min(activeIndex, filteredCommands.length - 1) : -1;

  React.useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  React.useEffect(() => {
    if (!open || safeActiveIndex < 0) return;
    const activeEl = listRef.current?.querySelector(`[data-command-index="${safeActiveIndex}"]`);
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [open, safeActiveIndex]);

  const executeCommand = React.useCallback(
    (cmd) => {
      if (!cmd) return;
      onClose?.();
      cmd.onSelect?.();
    },
    [onClose]
  );

  const handleKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose?.();
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (filteredCommands.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filteredCommands.length);
      }
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (filteredCommands.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filteredCommands.length) % filteredCommands.length);
      }
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      if (safeActiveIndex >= 0 && filteredCommands[safeActiveIndex]) {
        executeCommand(filteredCommands[safeActiveIndex]);
      }
    }
  };

  if (!open) return null;

  const groups = [];
  const groupIndexByName = new Map();
  filteredCommands.forEach((cmd, flatIndex) => {
    const groupName = cmd.group || 'Commands';
    let groupEntry;
    if (groupIndexByName.has(groupName)) {
      groupEntry = groups[groupIndexByName.get(groupName)];
    } else {
      groupEntry = { name: groupName, items: [] };
      groupIndexByName.set(groupName, groups.length);
      groups.push(groupEntry);
    }
    groupEntry.items.push({ cmd, flatIndex });
  });

  const activeCommandId =
    safeActiveIndex >= 0 && filteredCommands[safeActiveIndex]
      ? `cmd-opt-${filteredCommands[safeActiveIndex].id}`
      : undefined;

  return (
    <Portal>
      <div
        className={styles.backdrop}
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            onClose?.();
          }
        }}
      >
        <div
          className={styles.dialog}
          role="dialog"
          aria-modal="true"
          aria-label="Command Palette"
          onKeyDown={handleKeyDown}
        >
          <div className={styles.inputrow}>
            <SearchIcon width="15" height="15" className={styles.searchicon} />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-label="Filter commands"
              aria-expanded="true"
              aria-controls="command-palette-listbox"
              aria-activedescendant={activeCommandId}
              className={styles.input}
              placeholder="Type a command, view, or theme…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <kbd className={styles.esckbd}>Esc</kbd>
          </div>

          <div
            ref={listRef}
            id="command-palette-listbox"
            role="listbox"
            aria-label="Commands"
            className={styles.list}
          >
            {filteredCommands.length === 0 ? (
              <div className={styles.empty}>No matching commands</div>
            ) : (
              groups.map((group) => (
                <div key={group.name} className={styles.group}>
                  <div className={styles.grouplabel}>{group.name}</div>
                  {group.items.map(({ cmd, flatIndex }) => {
                    const isActive = flatIndex === safeActiveIndex;
                    return (
                      <button
                        key={cmd.id}
                        id={`cmd-opt-${cmd.id}`}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        data-command-index={flatIndex}
                        className={classNames(styles.item, isActive && styles.itemactive)}
                        onMouseEnter={() => setActiveIndex(flatIndex)}
                        onClick={() => executeCommand(cmd)}
                      >
                        <span className={styles.itemmain}>
                          <span className={styles.itemlabel}>{cmd.label}</span>
                          {cmd.description && (
                            <span className={styles.itemdesc}>{cmd.description}</span>
                          )}
                        </span>
                        {cmd.shortcut && <kbd className={styles.shortcut}>{cmd.shortcut}</kbd>}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          <div className={styles.footer}>
            <span>↑↓ Navigate</span>
            <span>↵ Run</span>
            <span>Esc Close</span>
          </div>
        </div>
      </div>
    </Portal>
  );
}

export default CommandPalette;
