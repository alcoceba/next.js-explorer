import React from 'react';

import { classNames } from '../../../utils/classNames';
import * as styles from './Tooltip.module.css';

export const Position = {
  TOP: 'top',
  BOTTOM: 'bottom',
  LEFT: 'left',
  RIGHT: 'right',
};

const Tooltip = ({ children, content, position = Position.TOP }) => (
  <span className={styles.wrapper}>
    {children}
    <span className={classNames(styles.tooltip, styles[position])}>{content}</span>
  </span>
);

export default Tooltip;
