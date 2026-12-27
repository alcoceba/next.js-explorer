import React from 'react';

import * as styles from './Badge.module.css';

export const Variant = {
  DEFAULT: 'default',
  PRIMARY: 'primary',
  ACCENT: 'accent',
  INFO: 'info',
};

function Badge({
  label,
  children,
  component: Component = 'div',
  variant = Variant.DEFAULT,
  ...props
}) {
  const variantClass = styles[`badge_${variant}`] || '';

  return (
    <Component className={`${styles.badge} ${variantClass}`} {...props}>
      {label && <div className={styles.label}>{label}</div>}
      <div className={styles.children}>{children}</div>
    </Component>
  );
}

export default Badge;
