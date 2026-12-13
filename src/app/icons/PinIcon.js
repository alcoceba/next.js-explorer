import PropTypes from 'prop-types';
import React from 'react';

const PinIcon = ({ filled = false, ...props }) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    {...props}
  >
    <path
      d="M11.2 2.8l4 4-1.2 1.2-1-.3-2.5 2.5.4 2.1-1.1 1.1-2.5-2.5-3.2 3.2-1-1 3.2-3.2-2.5-2.5 1.1-1.1 2.1.4 2.5-2.5-.3-1 1-1.4z"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

PinIcon.propTypes = {
  filled: PropTypes.bool,
};

export default PinIcon;
