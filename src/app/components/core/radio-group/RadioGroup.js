import PropTypes from 'prop-types';
import React from 'react';
import * as styles from './RadioGroup.module.css';
import Tooltip, { Position } from '../tooltip/Tooltip';

function RadioGroup({ options, value, onChange, label, name, ariaLabel, compact = false }) {
  const generatedId = React.useId();
  const groupName = name || label || generatedId;

  return (
    <div className={styles.container}>
      {label && <span className={styles.label}>{label}</span>}
      <div
        className={`${styles.group} ${compact ? styles.compact : ''}`}
        role="radiogroup"
        aria-label={ariaLabel || label}
      >
        {options.map((option) => {
          const buttonContent = <span className={styles.button}>{option.label}</span>;

          const isChecked = value === option.value;
          return (
            <label
              key={option.value}
              className={`${styles.option} ${isChecked ? styles.checked : ''}`}
            >
              <input
                type="radio"
                name={groupName}
                value={option.value}
                checked={isChecked}
                onChange={(e) => onChange(e.target.value)}
                className={styles.input}
              />
              {option.tooltip ? (
                <Tooltip content={option.tooltip} position={Position.BOTTOM}>
                  {buttonContent}
                </Tooltip>
              ) : (
                buttonContent
              )}
            </label>
          );
        })}
      </div>
    </div>
  );
}

RadioGroup.propTypes = {
  options: PropTypes.arrayOf(
    PropTypes.shape({
      value: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      tooltip: PropTypes.string,
    })
  ).isRequired,
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  label: PropTypes.string,
  name: PropTypes.string,
  ariaLabel: PropTypes.string,
  compact: PropTypes.bool,
};

export default RadioGroup;
