import React from 'react';

const BrandLogo = (props) => (
  <svg
    width="19"
    height="19"
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    {...props}
  >
    <path d="M7.6 13.4L3.2 20.8L10.6 16.4L7.6 13.4Z" fill="var(--color-accent)" />
    <path d="M9.6 7.5L5.2 8.2C4.6 8.3 4.3 9 4.7 9.5L7.1 11.9L9.6 7.5Z" fill="var(--color-info)" />
    <path
      d="M16.5 14.4L15.8 18.8C15.7 19.4 15 19.7 14.5 19.3L12.1 16.9L16.5 14.4Z"
      fill="var(--color-info)"
    />
    <path
      d="M14.5 3.2C17.4 2.5 19.7 2.8 20.6 3.4C21.2 4.3 21.5 6.6 20.8 9.5C19.9 13 17.5 15.8 14.2 17.5L10.7 14L6.5 9.8C8.2 6.5 11 4.1 14.5 3.2Z"
      fill="currentColor"
    />
    <circle cx="15.1" cy="8.9" r="2.15" fill="var(--color-bg-secondary)" />
    <circle cx="15.1" cy="8.9" r="1.2" fill="var(--color-primary)" />
  </svg>
);

export default BrandLogo;
