import React from 'react';
import * as styles from './Button.module.css';
import { classNames } from '../../../utils/classNames';

export const Variant = {
  DEFAULT: 'default',
  CRITICAL: 'critical',
  SECONDARY: 'secondary',
  ACCENT: 'accent',
};

export const Size = {
  DEFAULT: 'default',
  SMALL: 'small',
};

function Button({
  children,
  onClick,
  title,
  ariaLabel,
  className,
  variant = Variant.DEFAULT,
  size = Size.DEFAULT,
  disabled = false,
  type = 'button',
  ...rest
}) {
  const variantClass = styles[`button_${variant}`] || '';
  const sizeClass = styles[`button_${size}`] || '';

  return (
    <button
      type={type}
      onClick={onClick}
      className={classNames(styles.button, variantClass, sizeClass, className)}
      title={title}
      aria-label={ariaLabel}
      disabled={disabled}
      {...rest}
    >
      {children}
    </button>
  );
}

export default Button;
