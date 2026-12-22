// The AI browser: Chrome with its own saved profile (logins kept, reused every run), opened on the dev-studio home page.
// Over the DevTools port, the floating box is added to every page you open, on any site. Only this Chrome is touched, never your normal one.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const CHROMES = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  path.join(os.homedir(), 'AppData/Local/Google/Chrome/Application/chrome.exe'), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const loader = (port, token) => `(() => { if (window.top !== window || location.protocol === 'chrome:' || window.__studio) return;
  const add = () => { if (document.getElementById('__studio_loader')) return; const s = document.createElement('script'); s.id = '__studio_loader';
    s.src = 'http://localhost:${port}/__studio/widget.js?t=${token}'; (document.head || document.documentElement).appendChild(s); };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', add) : add(); })();`;

export async function openBrowser({ port, token, cdp = 9360, start }) {
  const up = async () => fetch(`http://127.0.0.1:${cdp}/json/version`).then((r) => r.json()).catch(() => null);
  let v = await up();
  if (!v) {
    const chrome = CHROMES.find((c) => c && fs.existsSync(c));
    if (!chrome) { console.log('No Chrome found for the AI browser (set CHROME=path). The box still works at the address above.'); return null; }
    spawn(chrome, [`--remote-debugging-port=${cdp}`, '--remote-debugging-address=127.0.0.1', `--user-data-dir=${process.env.DEV_STUDIO_PROFILE || path.join(os.homedir(), '.dev-studio-browser')}`,
      '--no-first-run', '--no-default-browser-check', start], { detached: true, stdio: 'ignore' }).unref();
    for (let i = 0; i < 40 && !(v = await up()); i++) await sleep(250);
    if (!v) { console.log('The AI browser did not start.'); return null; }
  }
  const ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0;
  const send = (method, params = {}, sessionId) => ws.send(JSON.stringify({ id: ++id, method, params, ...(sessionId && { sessionId }) }));
  const src = loader(port, token);
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.method === 'Target.attachedToTarget' && d.params.targetInfo.type === 'page') {
      const s = d.params.sessionId;
      // sites' content rules would block the box's script: lifted only inside this AI browser
      send('Page.enable', {}, s); send('Page.setBypassCSP', { enabled: true }, s);
      send('Page.addScriptToEvaluateOnNewDocument', { source: src }, s);
      send('Runtime.evaluate', { expression: src }, s); // pages already open
      send('Runtime.runIfWaitingForDebugger', {}, s);
    }
  };
  send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  send('Target.setDiscoverTargets', { discover: true });
  ws.onclose = () => console.log('The AI browser was closed. Run dev-studio again to reopen it.');
  return { cdp };
}
