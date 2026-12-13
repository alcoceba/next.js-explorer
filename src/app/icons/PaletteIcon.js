import React from 'react';

const PaletteIcon = (props) => (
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
      d="M9 2.25a6.75 6.75 0 0 0 0 13.5 1.125 1.125 0 0 0 1.125-1.125c0-.3-.11-.57-.29-.78a1.125 1.125 0 0 1 .84-1.845H12a3.75 3.75 0 0 0 3.75-3.75c0-3.31-3.02-6-6.75-6Z"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="5.75" cy="8.5" r="0.75" fill="currentColor" />
    <circle cx="7.75" cy="5.75" r="0.75" fill="currentColor" />
    <circle cx="11.25" cy="5.75" r="0.75" fill="currentColor" />
    <circle cx="12.75" cy="8.5" r="0.75" fill="currentColor" />
  </svg>
);

export default PaletteIcon;
