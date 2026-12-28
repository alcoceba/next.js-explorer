import React from 'react';

import { classNames } from '../../../utils/classNames';
import * as styles from './Tooltip.module.css';

export const Position = {
  TOP: 'top',
  BOTTOM: 'bottom',
  BOTTOM_START: 'bottomstart',
  BOTTOM_END: 'bottomend',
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
