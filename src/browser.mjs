// The AI browser: Chrome with its own saved profile (logins kept, reused every run), opened on the dev-studio home page.
// The AI drives it over the DevTools port. The box comes from the dev-studio extension's toolbar icon (load it once).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const CHROMES = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  path.join(os.homedir(), 'AppData/Local/Google/Chrome/Application/chrome.exe'), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function openBrowser({ cdp = 9360, start }) {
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
  console.log(`  AI browser: Chrome profile ${process.env.DEV_STUDIO_PROFILE || path.join(os.homedir(), '.dev-studio-browser')}, AI control port ${cdp}.\n  First time only: chrome://extensions -> Developer mode -> Load unpacked -> ${path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../extension')}\n  then pin the dev-studio icon next to the three dots.`);
  return { cdp };
}
