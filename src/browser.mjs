// The AI browser: Chrome with its own saved profile (logins kept, reused every run), opened on the dev-studio home page.
// The AI drives it over the DevTools port. It is Google's Chrome for Testing (downloaded by `dev-studio install`): unlike normal Chrome
// it loads the dev-studio extension by itself, so the box and its toolbar icon are there with no setup.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const HOME = path.join(os.homedir(), '.dev-studio');
const EXT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../extension');
export const findTestingChrome = () => { const base = path.join(HOME, 'browser', 'chrome'); if (!fs.existsSync(base)) return null;
  for (const v of fs.readdirSync(base).sort().reverse()) for (const exe of ['chrome-win64/chrome.exe', 'chrome-linux64/chrome', 'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing']) { const p = path.join(base, v, exe); if (fs.existsSync(p)) return p; } return null; };
const CHROMES = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  path.join(os.homedir(), 'AppData/Local/Google/Chrome/Application/chrome.exe'), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function openBrowser({ cdp = 9370, start }) {
  const up = async () => fetch(`http://127.0.0.1:${cdp}/json/version`).then((r) => r.json()).catch(() => null);
  let v = await up();
  if (!v) {
    const testing = findTestingChrome();
    const chrome = testing || CHROMES.find((c) => c && fs.existsSync(c));
    if (!chrome) { console.log('No Chrome found for the AI browser (set CHROME=path). The box still works at the address above.'); return null; }
    spawn(chrome, [`--remote-debugging-port=${cdp}`, '--remote-debugging-address=127.0.0.1', `--user-data-dir=${process.env.DEV_STUDIO_PROFILE || path.join(os.homedir(), '.dev-studio-browser')}`,
      '--no-first-run', '--no-default-browser-check', ...(testing ? [`--load-extension=${EXT}`] : []), start], { detached: true, stdio: 'ignore' }).unref();
    for (let i = 0; i < 40 && !(v = await up()); i++) await sleep(250);
    if (!v) { console.log('The AI browser did not start.'); return null; }
  }
  if (!findTestingChrome()) console.log('  Normal Chrome cannot load the box by itself. Run `dev-studio install` once, or load the extension folder by hand.');
  return { cdp };
}
