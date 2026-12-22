// Runs in every web page of the app, in its own isolated world: adds the dev-studio box and connects it to the app.
const { ipcRenderer } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { port } = ipcRenderer.sendSync('studio-config');

if (/^https?:$/.test(location.protocol) && !location.href.startsWith(`http://localhost:${port}/__studio`)) { // every page, but not the chat window itself
  const subs = {}; let n = 0;
  window.__studioBridge = {
    api: (m) => ipcRenderer.invoke('studio-api', m),
    pickFolder: () => ipcRenderer.invoke('pick-folder'),
    events: (url, cb) => { const id = ++n; subs[id] = cb; ipcRenderer.send('studio-events', id, url); },
  };
  ipcRenderer.on('studio-ev', (_e, id, ev, data) => subs[id]?.(ev, data));
  ipcRenderer.on('studio-toggle', () => window.dispatchEvent(new CustomEvent('studio-toggle')));
  window.__studioSrc = `http://localhost:${port}/__studio/widget.js`;
  const code = fs.readFileSync(path.join(__dirname, '..', 'public', 'widget.js'), 'utf8');
  // a page that already carries its own dev-studio box (e.g. a dev server that adds one) keeps just that one
  const go = () => { if (!document.getElementById('live-edit-root')) new Function(code)(); }; // eslint-disable-line no-new-func -- our own file, in the isolated world
  document.readyState === 'loading' ? window.addEventListener('DOMContentLoaded', go) : go();
}
