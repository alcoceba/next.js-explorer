import PropTypes from 'prop-types';
import React from 'react';

import * as styles from './Search.module.css';
import Input from '../input/Input';
import RadioGroup from '../radio-group/RadioGroup';
import Button, { Variant, Size } from '../button/Button';
import Tooltip, { Position } from '../tooltip/Tooltip';
import SearchIcon from '../../../icons/SearchIcon';
import Spinner from '../spinner';

const Search = React.memo(
  React.forwardRef(
    (
      {
        value,
        onChange,
        placeholder = 'Search...',
        totalResults,
        activeMatchIndex,
        onNextMatch,
        onPrevMatch,
        filterOptions,
        filterValue,
        onFilterChange,
        isSearching = false,
      },
      ref
    ) => {
      const [isFocused, setIsFocused] = React.useState(false);
      const [isClearing, setIsClearing] = React.useState(false);

      const handleClear = React.useCallback(() => {
        setIsClearing(true);
        onChange('');
      }, [onChange]);

      React.useEffect(() => {
        if (isClearing && !value) {
          const timer = setTimeout(() => setIsClearing(false), 300);
          return () => clearTimeout(timer);
        }
      }, [isClearing, value]);

      const handleFocus = () => setIsFocused(true);
      const handleBlur = () => setIsFocused(false);

      const handleKeyDown = React.useCallback(
        (e) => {
          if (e.key === 'Enter' && !e.isComposing && totalResults > 0) {
            const handler = e.shiftKey ? onPrevMatch : onNextMatch;
            if (handler) {
              e.preventDefault();
              handler();
            }
          }
        },
        [totalResults, onNextMatch, onPrevMatch]
      );

      const showSpinner = isSearching || isClearing;
      const searchIcon = showSpinner ? (
        <span className={styles.icon} aria-hidden="true">
          <Spinner />
        </span>
      ) : (
        <span className={styles.icon} aria-hidden="true">
          <SearchIcon />
        </span>
      );

      const hasActiveNavigation =
        totalResults > 0 && typeof activeMatchIndex === 'number' && activeMatchIndex >= 0;
      const clampedActiveIndex = hasActiveNavigation
        ? Math.min(activeMatchIndex, totalResults - 1)
        : 0;
      const resultText = hasActiveNavigation
        ? `${clampedActiveIndex + 1} / ${totalResults}`
        : `${totalResults} result${totalResults === 1 ? '' : 's'} found`;

      const controls = value && (
        <div className={styles.controls}>
          {totalResults !== undefined && (
            <div className={styles.resultCount} role="status" aria-live="polite">
              <span>{resultText}</span>
            </div>
          )}
          {totalResults > 0 && (onPrevMatch || onNextMatch) && (
            <div className={styles.navButtons}>
              {onPrevMatch && (
                <Tooltip content="Previous match (Shift+Enter)" position={Position.BOTTOM}>
                  <Button
                    onClick={onPrevMatch}
                    ariaLabel="Previous match"
                    className={styles.navButton}
                    size={Size.SMALL}
                  >
                    ↑
                  </Button>
                </Tooltip>
              )}
              {onNextMatch && (
                <Tooltip content="Next match (Enter)" position={Position.BOTTOM}>
                  <Button
                    onClick={onNextMatch}
                    ariaLabel="Next match"
                    className={styles.navButton}
                    size={Size.SMALL}
                  >
                    ↓
                  </Button>
                </Tooltip>
              )}
            </div>
          )}
          {filterOptions && onFilterChange && (
            <RadioGroup
              options={filterOptions}
              value={filterValue}
              onChange={onFilterChange}
              compact
            />
          )}

          <Tooltip content="Clear search" position={Position.BOTTOM}>
            <Button
              onClick={handleClear}
              ariaLabel="Clear search"
              variant={Variant.ACCENT}
              size={Size.SMALL}
            >
              ✕
            </Button>
          </Tooltip>
        </div>
      );

      return (
        <div className={styles.container}>
          <Input
            ref={ref}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            contentLeft={searchIcon}
            contentRight={controls}
            isFocused={isFocused || !!value}
          />
        </div>
      );
    }
  )
);

Search.propTypes = {
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  placeholder: PropTypes.string,
  totalResults: PropTypes.number,
  activeMatchIndex: PropTypes.number,
  onNextMatch: PropTypes.func,
  onPrevMatch: PropTypes.func,
  filterOptions: PropTypes.arrayOf(
    PropTypes.shape({
      value: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      tooltip: PropTypes.string,
    })
  ),
  filterValue: PropTypes.string,
  onFilterChange: PropTypes.func,
  isSearching: PropTypes.bool,
};

Search.displayName = 'Search';

export default Search;
