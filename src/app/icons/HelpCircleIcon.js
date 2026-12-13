import React from 'react';

const HelpCircleIcon = (props) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    {...props}
  >
    <circle cx="9" cy="9" r="7" stroke="currentColor" strokeWidth="1.5" />
    <path
      d="M7.15 7.15C7.42 6.32 8.15 5.75 9.05 5.75C10.18 5.75 11 6.46 11 7.42C11 8.32 10.35 8.78 9.65 9.18C9.24 9.42 9 9.76 9 10.25V10.5"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="9" cy="12.75" r="0.85" fill="currentColor" />
  </svg>
);

export default HelpCircleIcon;
