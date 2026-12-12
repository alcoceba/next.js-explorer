import browser from 'webextension-polyfill';

const reply = (id, payload) => {
  window.postMessage({ source: 'nextjs-explorer-e2e-response', id, ...payload }, '*');
};

window.addEventListener('message', async (event) => {
  if (event.source !== window || event.data?.source !== 'nextjs-explorer-e2e') {
    return;
  }

  if (event.data.payload?.type === 'e2e:ping') {
    reply(event.data.id, { response: { ready: true } });
    return;
  }

  try {
    const response = await browser.runtime.sendMessage(event.data.payload);
    reply(event.data.id, { response });
  } catch (error) {
    reply(event.data.id, { error: error?.message || String(error) });
  }
});
