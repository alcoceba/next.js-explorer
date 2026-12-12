import React from 'react';
import ReactDOM from 'react-dom/client';
import browser from 'webextension-polyfill';
import App from './App';

const div = document.createElement('div');
document.body.appendChild(div);

const root = ReactDOM.createRoot(div);
root.render(<App />);

if (typeof __E2E__ !== 'undefined' && __E2E__) {
  window.addEventListener('message', async (event) => {
    if (event.source !== window || event.data?.source !== 'nextjs-explorer-e2e') {
      return;
    }

    try {
      const response = await browser.runtime.sendMessage(event.data.payload);
      window.postMessage(
        { source: 'nextjs-explorer-e2e-response', id: event.data.id, response },
        '*'
      );
    } catch (error) {
      window.postMessage(
        {
          source: 'nextjs-explorer-e2e-response',
          id: event.data.id,
          error: error?.message || String(error),
        },
        '*'
      );
    }
  });
}
