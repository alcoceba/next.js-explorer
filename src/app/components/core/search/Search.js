import PropTypes from 'prop-types';
import React from 'react';

import * as styles from './Search.module.css';
import Input from '../input/Input';
import Button, { Variant } from '../button/Button';
import Popover from '../popover/Popover';
import Tooltip, { Position } from '../tooltip/Tooltip';
import ChevronDownIcon from '../../../icons/ChevronDownIcon';
import FilterIcon from '../../../icons/FilterIcon';
import RegexIcon from '../../../icons/RegexIcon';
import SearchIcon from '../../../icons/SearchIcon';
import Spinner from '../spinner';

const Search = React.memo(
  React.forwardRef(
    (
      {
        value,
        onChange,
        placeholder = 'Search keys, values, or path (e.g. "model price")...',
        totalResults,
        activeMatchIndex,
        onNextMatch,
        onPrevMatch,
        filterOptions,
        filterValue,
        onFilterChange,
        filterMatches = false,
        onFilterMatchesChange,
        useRegex = false,
        onUseRegexChange,
        searchError = null,
        isSearching = false,
      },
      ref
    ) => {
      const [isFocused, setIsFocused] = React.useState(false);
      const [isClearing, setIsClearing] = React.useState(false);
      const [scopeOpen, setScopeOpen] = React.useState(false);

      const handleClear = React.useCallback(() => {
        setIsClearing(true);
        onChange('');
      }, [onChange]);

      const handleCloseScope = React.useCallback(() => setScopeOpen(false), []);

      React.useEffect(() => {
        if (isClearing && !value) {
          const timer = setTimeout(() => setIsClearing(false), 300);
          return () => clearTimeout(timer);
        }
        return undefined;
      }, [isClearing, value]);

      const handleFocus = () => setIsFocused(true);
      const handleBlur = () => setIsFocused(false);

      const hasError = Boolean(searchError);

      const handleKeyDown = React.useCallback(
        (e) => {
          if (e.key === 'Enter' && !e.isComposing && !hasError && totalResults > 0) {
            const handler = e.shiftKey ? onPrevMatch : onNextMatch;
            if (handler) {
              e.preventDefault();
              handler();
            }
          }
        },
        [hasError, totalResults, onNextMatch, onPrevMatch]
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
      const isZeroResults = Boolean(value) && totalResults === 0;
      let resultText = '';
      if (hasActiveNavigation) {
        resultText = `${clampedActiveIndex + 1} / ${totalResults}`;
      } else if (totalResults === 0) {
        resultText = '0 / 0';
      } else if (totalResults !== undefined) {
        resultText = `${totalResults} result${totalResults === 1 ? '' : 's'}`;
      }

      const inlineControls = value && (
        <div className={styles.inline}>
          {!isSearching && hasError && (
            <div className={styles.error} role="alert" title={searchError}>
              <span>Invalid regex</span>
            </div>
          )}
          {!isSearching && !hasError && totalResults !== undefined && (
            <div
              className={`${styles.count} ${isZeroResults ? styles.zero : ''}`}
              role="status"
              aria-live="polite"
            >
              <span>{resultText}</span>
            </div>
          )}
          {!isSearching && !hasError && totalResults > 0 && (onPrevMatch || onNextMatch) && (
            <div className={styles.nav}>
              {onPrevMatch && (
                <Tooltip content="Previous match (Shift+Enter)" position={Position.BOTTOM}>
                  <button
                    type="button"
                    onClick={onPrevMatch}
                    aria-label="Previous match"
                    className={styles.step}
                  >
                    ↑
                  </button>
                </Tooltip>
              )}
              {onNextMatch && (
                <Tooltip content="Next match (Enter)" position={Position.BOTTOM}>
                  <button
                    type="button"
                    onClick={onNextMatch}
                    aria-label="Next match"
                    className={styles.step}
                  >
                    ↓
                  </button>
                </Tooltip>
              )}
            </div>
          )}
        </div>
      );

      const activeScopeOption =
        filterOptions?.find((opt) => opt.value === filterValue) || filterOptions?.[0];
      const activeScopeLabel = activeScopeOption?.label || 'All';

      return (
        <div className={styles.container}>
          <div className={styles.input}>
            <Input
              ref={ref}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onFocus={handleFocus}
              onBlur={handleBlur}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              contentLeft={searchIcon}
              contentRight={inlineControls}
              isFocused={isFocused || !!value}
              hasError={hasError}
            />
          </div>

          {filterOptions && filterOptions.length > 0 && onFilterChange && (
            <Popover
              open={scopeOpen}
              onClose={handleCloseScope}
              align="left"
              ariaLabel="Search scope"
              trigger={
                <Button
                  onClick={() => setScopeOpen((prev) => !prev)}
                  ariaLabel={`Search scope: ${activeScopeLabel}`}
                  className={styles.scope}
                >
                  <span>{activeScopeLabel}</span>
                  <ChevronDownIcon />
                </Button>
              }
            >
              <div className={styles.menu}>
                {filterOptions.map((option) => {
                  const isSelected = option.value === activeScopeOption?.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isSelected}
                      title={option.tooltip}
                      className={`${styles.option} ${isSelected ? styles.selected : ''}`}
                      onClick={() => {
                        onFilterChange(option.value);
                        setScopeOpen(false);
                      }}
                    >
                      <span>{option.label}</span>
                      {isSelected && (
                        <span className={styles.check} aria-hidden="true">
                          ✓
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </Popover>
          )}

          {onUseRegexChange && (
            <Tooltip
              content={
                useRegex
                  ? 'Regular expression enabled (click to disable)'
                  : 'Use regular expression (case-insensitive)'
              }
              position={Position.BOTTOM}
            >
              <Button
                onClick={() => onUseRegexChange(!useRegex)}
                ariaLabel="Use regular expression"
                aria-pressed={Boolean(useRegex)}
                variant={useRegex ? Variant.ACCENT : Variant.DEFAULT}
                className={styles.regex}
              >
                <RegexIcon />
              </Button>
            </Tooltip>
          )}

          {onFilterMatchesChange && (
            <Tooltip
              content={
                filterMatches ? 'Show full tree with highlights' : 'Filter tree to matches only'
              }
              position={Position.BOTTOM}
            >
              <Button
                onClick={() => onFilterMatchesChange(!filterMatches)}
                ariaLabel="Filter tree to matches only"
                aria-pressed={Boolean(filterMatches)}
                variant={filterMatches ? Variant.ACCENT : Variant.DEFAULT}
                className={styles.filter}
              >
                <FilterIcon />
              </Button>
            </Tooltip>
          )}

          {value && (
            <Tooltip content="Clear search (Esc)" position={Position.BOTTOM}>
              <button
                type="button"
                onClick={handleClear}
                aria-label="Clear search"
                className={styles.clear}
              >
                ✕
              </button>
            </Tooltip>
          )}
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
  filterMatches: PropTypes.bool,
  onFilterMatchesChange: PropTypes.func,
  useRegex: PropTypes.bool,
  onUseRegexChange: PropTypes.func,
  searchError: PropTypes.string,
  isSearching: PropTypes.bool,
};

Search.displayName = 'Search';

export default Search;
