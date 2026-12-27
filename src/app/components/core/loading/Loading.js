import React from 'react';

import * as styles from './Loading.module.css';

function Loading({ isLoading, children }) {
  return (
    <>
      {isLoading && (
        <div className={styles.loading}>
          <div className={styles.rocket} role="img" aria-label="Rocket">
            🚀
          </div>
          <div className={styles.text}>loading ...</div>
        </div>
      )}
      {children}
    </>
  );
}

export default Loading;
