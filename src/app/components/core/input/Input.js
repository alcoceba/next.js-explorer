import React from 'react';
import * as styles from './Input.module.css';
import { classNames } from '../../../utils/classNames';

const Input = React.memo(
  React.forwardRef(
    (
      {
        value,
        onChange,
        onFocus,
        onBlur,
        onKeyDown,
        placeholder,
        contentLeft,
        contentRight,
        isFocused,
        hasError = false,
      },
      ref
    ) => (
      <div
        className={classNames(
          styles.container,
          isFocused && styles.focused,
          hasError && styles.error
        )}
      >
        {contentLeft && contentLeft}
        <input
          ref={ref}
          type="text"
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          onFocus={onFocus}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          aria-invalid={hasError ? 'true' : undefined}
          className={styles.input}
        />
        {contentRight && contentRight}
      </div>
    )
  )
);

Input.displayName = 'Input';

export default Input;
