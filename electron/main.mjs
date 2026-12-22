// dev-studio as one desktop app: its own browser (with the AI box on every page) and the dev-studio server, in one package.
// Cookies, logins and chats are kept: the browser uses a saved profile ("persist:" session) and chats live in the work folder.
import { app, BaseWindow, BrowserWindow, WebContentsView, ipcMain, shell, Menu } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const PORT = 4820, CDP = 9370;
const WORK = process.env.DEV_STUDIO_WORK || path.join(os.homedir(), 'dev-studio-projects');
const BASE = `http://localhost:${PORT}/__studio`, HOME_URL = `http://localhost:${PORT}/`;

if (!app.requestSingleInstanceLock()) app.quit();
app.setName('dev-studio');
app.commandLine.appendSwitch('remote-debugging-port', String(CDP)); // the AI can look at and drive this browser
app.commandLine.appendSwitch('remote-debugging-address', '127.0.0.1');

const has = (exe) => { try { execFileSync(process.platform === 'win32' ? 'where' : 'which', [exe], { stdio: 'ignore' }); return true; } catch { return false; } };
const git = (...a) => { try { return execFileSync('git', a, { cwd: WORK, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };

let server, token, win, bar, view;

async function startServer() {
  fs.mkdirSync(WORK, { recursive: true });
  if (has('git') && !fs.existsSync(path.join(WORK, '.git'))) { git('init', '-q'); git('commit', '-q', '--allow-empty', '-m', 'dev-studio start'); }
  const provider = ['claude', 'gemini', 'codex'].find(has) || null;
  const { startServer: start } = await import(pathToFileURL(path.join(ROOT, 'src', 'server.mjs')).href + `?v=${Date.now()}`);
  server = await start({ repo: WORK, app: null, port: PORT, provider: provider || 'cmd', cmd: provider ? '' : 'echo No AI found: install Claude Code from https://claude.com/claude-code then restart dev-studio',
    sandbox: {}, sandboxOn: false, base: git('rev-parse', 'HEAD') || 'HEAD', cdp: CDP,
    onRestart: () => { server.close(); server.closeAllConnections?.(); setTimeout(startServer, 300); } });
  token = server.token;
}

function layout() { const { width, height } = win.getContentBounds(); bar.setBounds({ x: 0, y: 0, width, height: 44 }); view.setBounds({ x: 0, y: 44, width, height: height - 44 }); }
function navState() {
  const w = view.webContents, url = w.getURL();
  bar.webContents.send('nav', { url, home: url.startsWith(HOME_URL), back: w.navigationHistory.canGoBack(), forward: w.navigationHistory.canGoForward() });
  win.setTitle(`${w.getTitle() || 'dev-studio'} - dev-studio`);
}
const toUrl = (v) => !v ? HOME_URL : /^https?:\/\//.test(v) ? v : /^(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?(\/|$)/.test(v) ? `http${v.startsWith('localhost') ? '' : 's'}://${v}` : `https://www.google.com/search?q=${encodeURIComponent(v)}`;

function createWindow() {
  win = new BaseWindow({ width: 1400, height: 900, title: 'dev-studio', backgroundColor: '#FAF9F5' });
  bar = new WebContentsView({ webPreferences: { preload: path.join(HERE, 'bar-preload.cjs') } });
  view = new WebContentsView({ webPreferences: { preload: path.join(HERE, 'preload.cjs'), contextIsolation: true, sandbox: false, partition: 'persist:dev-studio' } });
  win.contentView.addChildView(bar); win.contentView.addChildView(view);
  bar.webContents.loadFile(path.join(HERE, 'toolbar.html'));
  view.webContents.loadURL(HOME_URL);
  layout(); win.on('resize', layout);
  const w = view.webContents;
  for (const e of ['did-navigate', 'did-navigate-in-page', 'page-title-updated', 'did-finish-load']) w.on(e, navState);
  bar.webContents.on('did-finish-load', navState);
  // links that open a new window: the chat pop-out gets its own window, everything else opens here
  w.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(BASE)) { new BrowserWindow({ width: 480, height: 780, title: 'dev-studio chat' }).loadURL(url); return { action: 'deny' }; }
    w.loadURL(url); return { action: 'deny' };
  });
  w.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    if (i.alt && i.key === 'ArrowLeft') w.navigationHistory.goBack(); else if (i.alt && i.key === 'ArrowRight') w.navigationHistory.goForward();
    else if (i.key === 'F5') w.reload(); else if (i.control && i.key.toLowerCase() === 'l') bar.webContents.focus();
  });
  win.on('closed', () => app.quit());
}

// the box's calls: only to this app's own server, with the key added here
ipcMain.on('studio-config', (e) => { e.returnValue = { port: PORT }; });
ipcMain.handle('studio-api', async (_e, m) => {
  if (!String(m?.url).startsWith(BASE + '/')) throw new Error('not allowed');
  const r = await fetch(m.url, { method: m.method, body: m.body, headers: { 'x-studio-token': token, 'content-type': 'application/json' } });
  return { status: r.status, type: r.headers.get('content-type'), text: await r.text() };
});
const streams = new Map(); // web page id -> open event stream
ipcMain.on('studio-events', async (e, id, url) => {
  if (!String(url).startsWith(BASE + '/')) return;
  const sender = e.sender, stop = new AbortController();
  streams.get(sender.id)?.abort(); streams.set(sender.id, stop);
  sender.once('did-start-navigation', () => stop.abort()); sender.once('destroyed', () => stop.abort());
  try {
    const r = await fetch(url, { signal: stop.signal, headers: { 'x-studio-token': token } });
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i;
      while ((i = buf.indexOf('\n\n')) > -1) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2);
        const ev = /^event: (.*)$/m.exec(block)?.[1] || 'message', data = /^data: (.*)$/m.exec(block)?.[1];
        if (data != null && !sender.isDestroyed()) sender.send('studio-ev', id, ev, data);
      }
    }
  } catch {}
});
ipcMain.on('bar', (_e, cmd, arg) => {
  const w = view.webContents;
  if (cmd === 'back') w.navigationHistory.goBack(); else if (cmd === 'forward') w.navigationHistory.goForward();
  else if (cmd === 'reload') w.reload(); else if (cmd === 'home') w.loadURL(HOME_URL);
  else if (cmd === 'go') w.loadURL(toUrl(arg)); else if (cmd === 'toggle') w.send('studio-toggle');
});

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  try { await startServer(); } catch (e) {
    const { dialog } = await import('electron');
    dialog.showErrorBox('dev-studio', `Could not start: ${e.message}\nIs another dev-studio already running on port ${PORT}?`); app.quit(); return;
  }
  createWindow();
});
app.on('window-all-closed', () => app.quit());
app.on('web-contents-created', (_e, c) => c.on('will-attach-webview', (ev) => ev.preventDefault()));
