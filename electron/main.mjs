// dev-studio as one desktop app: its own browser (with the AI box on every page) and the dev-studio server, in one package.
// Cookies, logins and chats are kept: the browser uses a saved profile ("persist:" session) and chats live in the work folder.
import { app, BaseWindow, BrowserWindow, WebContentsView, ipcMain, Menu, dialog, utilityProcess, session } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const PORT = +process.env.DEV_STUDIO_PORT || 4820, CDP = +process.env.DEV_STUDIO_CDP || 9370; // tests use other ports, so they never touch the user's running dev-studio
const DEFAULT_WORK = path.join(os.homedir(), 'dev-studio-projects');
const CONFIG = () => path.join(app.getPath('userData'), 'config.json');
const readCfg = () => { try { return JSON.parse(fs.readFileSync(CONFIG(), 'utf8')); } catch { return {}; } };
let WORK = process.env.DEV_STUDIO_WORK || DEFAULT_WORK;
const BASE = `http://localhost:${PORT}/__studio`, HOME_URL = `http://localhost:${PORT}/`;

app.setName('dev-studio');
if (process.env.DEV_STUDIO_USERDATA) app.setPath('userData', process.env.DEV_STUDIO_USERDATA); // tests: own settings and chats, never the user's (set before the one-copy lock)
if (!app.requestSingleInstanceLock()) app.quit();
if (process.platform === 'win32') app.setAppUserModelId('dev-studio');

// problems never pop up a box: a quiet Windows notification (none in test runs) and a line in the log
const LOG = () => path.join(app.getPath('userData'), 'dev-studio.log');
const logLine = (s) => { try { fs.appendFileSync(LOG(), `${new Date().toISOString()} ${s}\n`); } catch {} };
const problem = (msg) => { logLine('PROBLEM ' + msg); if (process.env.DEV_STUDIO_HEADLESS) return; import('electron').then(({ Notification }) => { if (Notification.isSupported()) new Notification({ title: 'dev-studio', body: String(msg).slice(0, 250), silent: true }).show(); }); };
process.on('uncaughtException', (e) => logLine('CRASH ' + (e?.stack || e)));
process.on('unhandledRejection', (e) => logLine('CRASH ' + (e?.stack || e)));
const has = (exe) => { try { execFileSync(process.platform === 'win32' ? 'where' : 'which', [exe], { stdio: 'ignore' }); return true; } catch { return false; } };
const git = (...a) => { try { return execFileSync('git', a, { cwd: WORK, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };

let server, token, win, bar, view;

async function startServer() {
  fs.mkdirSync(WORK, { recursive: true });
  if (WORK === DEFAULT_WORK && has('git') && !fs.existsSync(path.join(WORK, '.git'))) { git('init', '-q'); git('commit', '-q', '--allow-empty', '-m', 'dev-studio start'); }
  const provider = ['claude', 'gemini', 'codex'].find(has) || null;
  await stopServer();
  server = utilityProcess.fork(path.join(HERE, 'server-proc.mjs'), [], { serviceName: 'dev-studio server', stdio: 'inherit' });
  server.on('message', (msg) => { if (msg.pickFolder) chooseFolder(); if (msg.openProject) chooseFolder(msg.openProject); });
  const ready = new Promise((ok, no) => server.once('message', (msg) => (msg.ready ? ok(msg) : no(new Error(msg.error)))));
  server.postMessage({ recent: readCfg().recent || [], chatsDir: path.join(app.getPath('userData'), 'chats'), repo: WORK, app: null, port: PORT, provider: provider || 'cmd', cmd: provider ? '' : 'echo No AI found: install Claude Code from https://claude.com/claude-code then restart dev-studio',
    sandbox: {}, sandboxOn: false, base: git('rev-parse', 'HEAD') || 'HEAD', cdp: CDP });
  token = (await ready).token; logLine(`server ready for ${WORK}`);
}

// pick the code folder the AI works in; a folder on main/master moves to a studio branch first (asked), so main is never edited
// stop the server properly (it stops the project's dev server), then make sure it is gone
async function stopServer() {
  if (!server) return; const s = server; server = null;
  try { s.postMessage({ quit: true }); } catch {}
  await new Promise((ok) => { const t = setTimeout(() => { try { s.kill(); } catch {} ok(); }, 2000); s.once('exit', () => { clearTimeout(t); ok(); }); });
}
const RECENT = 8;
async function chooseFolder(given) {
  const top = new BrowserWindow({ show: false, alwaysOnTop: true }); // keeps the dialogs in front of Chrome
  try {
  const pick = given ? { filePaths: [given] } : await dialog.showOpenDialog(top, { title: 'Open a project folder, or make a new one', buttonLabel: 'Open project', properties: ['openDirectory', 'createDirectory', 'promptToCreate'], defaultPath: WORK });
  if (pick.canceled || !pick.filePaths[0]) return;
  const dir = pick.filePaths[0];
  const g = (...a) => { try { return execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
  const br = g('branch', '--show-current');
  // a brand-new project (one commit, nothing to protect yet) works on its own branch without asking
  if ((br === 'main' || br === 'master') && g('rev-list', '--count', 'HEAD') !== '1') {
    const nb = `studio/${new Date().toISOString().slice(0, 10)}`;
    const { response } = process.env.DEV_STUDIO_TEST_AUTOCLOSE ? { response: 0 } : await dialog.showMessageBox(top, { type: 'question', buttons: [`Switch to ${nb}`, 'Cancel'], defaultId: 0, cancelId: 1, title: 'dev-studio',
      message: `This folder is on ${br}.`, detail: `dev-studio never edits ${br}. It will switch this folder to a new branch, ${nb}, and save each change there. Your unsaved files come along unchanged.\n\nOther programs using this folder will also see the new branch.` });
    if (response !== 0) return;
    if (g('switch', '-c', nb) === null && g('switch', nb) === null) return problem(`Could not switch to ${nb}.`);
  }
  // a new, empty folder gets its own git history, so every change can be undone from the first one
  fs.mkdirSync(dir, { recursive: true });
  if (has('git') && !fs.readdirSync(dir).length) { const g0 = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'ignore', windowsHide: true }); g0('init', '-q'); g0('commit', '-q', '--allow-empty', '-m', 'dev-studio: new project'); }
  WORK = dir; const cfg = readCfg(); fs.writeFileSync(CONFIG(), JSON.stringify({ ...cfg, work: dir, recent: [dir, ...(cfg.recent || []).filter((d) => d !== dir)].slice(0, RECENT) }));
  await startServer(); return dir;
  } finally { top.destroy(); }
}

function layout() { const { width, height } = win.getContentBounds(); bar.setBounds({ x: 0, y: 0, width, height: 44 }); view.setBounds({ x: 0, y: 44, width, height: height - 44 }); }
function navState() {
  const w = view.webContents, url = w.getURL();
  bar.webContents.send('nav', { folder: path.basename(WORK), folderPath: WORK, url, home: url.startsWith(HOME_URL), back: w.navigationHistory.canGoBack(), forward: w.navigationHistory.canGoForward() });
  win.setTitle(`${w.getTitle() || 'dev-studio'} - dev-studio`);
}
const toUrl = (v) => !v ? HOME_URL : /^https?:\/\//.test(v) ? v : /^(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?(\/|$)/.test(v) ? `http${v.startsWith('localhost') ? '' : 's'}://${v}` : `https://www.google.com/search?q=${encodeURIComponent(v)}`;

function createWindow() {
  win = new BaseWindow({ width: 1400, height: 900, title: 'dev-studio', backgroundColor: '#FAF9F5', icon: path.join(HERE, 'icon.png') });
  bar = new WebContentsView({ webPreferences: { preload: path.join(HERE, 'bar-preload.cjs') } });
  view = new WebContentsView({ webPreferences: { preload: path.join(HERE, 'preload.cjs'), contextIsolation: true, sandbox: false, partition: 'persist:dev-studio' } });
  view.webContents.setUserAgent(view.webContents.getUserAgent() + ' dev-studio-app');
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
    else if (i.key === 'F5') w.reload(); else if (i.key === 'F12') w.toggleDevTools(); else if (i.control && i.key.toLowerCase() === 'l') bar.webContents.focus();
  });
  win.on('closed', () => app.quit());
}

// the box's calls: only to this app's own server, with the key added here
ipcMain.handle('pick-folder', () => chooseFolder());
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
  // only a real page load ends the stream; in-page route changes and frames loading must not cut the box off
  const nav = (e) => { if (e.isMainFrame && !e.isSameDocument) { stop.abort(); sender.off('did-start-navigation', nav); } };
  sender.on('did-start-navigation', nav); sender.once('destroyed', () => stop.abort());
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
  else if (cmd === 'go') w.loadURL(toUrl(arg)); else if (cmd === 'folder') chooseFolder(); else if (cmd === 'menu') {
    // browser menu; "clear cache" never touches cookies, logins or saved site data, and chats live in the work folder
    const z = (d) => w.setZoomLevel(d === 0 ? 0 : w.getZoomLevel() + d);
    Menu.buildFromTemplate([
      { label: 'Zoom in', accelerator: 'CmdOrCtrl+=', click: () => z(0.5) }, { label: 'Zoom out', accelerator: 'CmdOrCtrl+-', click: () => z(-0.5) }, { label: 'Actual size', accelerator: 'CmdOrCtrl+0', click: () => z(0) },
      { type: 'separator' },
      { label: 'Developer tools', accelerator: 'F12', click: () => w.toggleDevTools() },
      { type: 'separator' },
      { label: 'Clear cache (keeps logins and chats)', click: async () => { await w.session.clearCache(); dialog.showMessageBox(win, { message: 'Cache cleared. Logins, cookies and chats are kept.' }); } },
      { label: 'Change the folder the AI works in…', click: () => chooseFolder() },
      { label: 'Open the chats and log folder', click: () => import('electron').then(({ shell }) => shell.openPath(path.join(WORK, '.dev-studio'))) },
    ]).popup({ window: win, x: win.getContentBounds().width - 120, y: 44 });
  } else if (cmd === 'toggle') w.send('studio-toggle');
});

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
// Real Chrome (all its settings, extensions, passwords), with the dev-studio box loaded through our extension.
// Chrome 137+ ignores --load-extension, so the extension is loaded over Chrome's control pipe; Chrome lives as long as that pipe.
const PROFILE = process.env.DEV_STUDIO_PROFILE || path.join(app.getPath('userData'), 'browser'); // dev-studio's own fresh browser profile: its logins and cookies are kept between runs
const CHROMES = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', path.join(os.homedir(), 'AppData/Local/Google/Chrome/Application/chrome.exe')];
const EXT = process.env.DEV_STUDIO_EXT || (app.isPackaged ? path.join(process.resourcesPath, 'extension') : path.join(ROOT, 'extension'));
// the AI browser's profile can be open in only one Chrome; that Chrome must be ours (it holds the box's extension)
function profileChromes() {
  try { return execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | ? { $_.CommandLine -like '*${PROFILE.replace(/'/g, "''")}*' } | % ProcessId`], { encoding: 'utf8', windowsHide: true }).split(/\s+/).filter(Boolean); } catch { return []; }
}
async function openChrome() {
  const open = profileChromes();
  if (open.length) {
    const top = new BrowserWindow({ show: false, alwaysOnTop: true });
    const { response } = await dialog.showMessageBox(top, { type: 'question', buttons: ['Close it and reopen with the AI box', 'Cancel'], defaultId: 0, cancelId: 1, title: 'dev-studio',
      message: 'The AI browser is already open.', detail: 'dev-studio has to open it itself to add the AI box to every tab. Your logins and open sites are kept by Chrome; unsaved typing in its pages is lost.' });
    top.destroy();
    if (response !== 0) return app.quit();
    for (const pid of open) { try { process.kill(+pid); } catch {} }
    for (let i = 0; i < 20 && profileChromes().length; i++) await new Promise((r) => setTimeout(r, 300));
  }
  const exe = CHROMES.find((p) => fs.existsSync(p));
  if (!exe) { problem('Google Chrome is not installed. Install Chrome, then open dev-studio again.'); return app.quit(); }
  const { spawn } = await import('node:child_process');
  // no start URL: Chrome opens its own new-tab page, like any fresh browser
  const ch = spawn(exe, [`--user-data-dir=${PROFILE}`, '--remote-debugging-pipe', `--remote-debugging-port=${CDP}`, '--remote-debugging-address=127.0.0.1',
    '--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check', ...(process.env.DEV_STUDIO_HEADLESS ? ['--headless=new'] : []), ...(readCfg().startUrl ? [readCfg().startUrl] : [])], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const toChrome = ch.stdio[3], fromChrome = ch.stdio[4]; let buf = '';
  const loaded = new Promise((ok) => { fromChrome.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\0')) > -1) { const msg = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); if (msg.id === 1) ok(msg); } }); setTimeout(() => ok(null), 15000); });
  toChrome.write(JSON.stringify({ id: 1, method: 'Extensions.loadUnpacked', params: { path: EXT } }) + '\0');
  ch.on('exit', () => app.quit()); // Chrome closed: dev-studio closes too
  const r = await loaded; logLine(`chrome opened, box ${r?.result ? 'loaded' : 'NOT loaded'}`);
  if (!r?.result) problem('Chrome opened, but the AI box could not be added.\nIf the AI browser was already open (for example from the old shortcut), close it and open dev-studio again.');
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  // optional start-up script from the config (e.g. a project's dev servers), run hidden: no terminal window
  const before = readCfg().beforeStart;
  if (before && fs.existsSync(before)) { const { spawn } = await import('node:child_process'); spawn('cmd.exe', ['/c', before], { cwd: path.dirname(before), windowsHide: true, detached: true, stdio: 'ignore' }).unref(); }
  const saved = readCfg().work; if (!process.env.DEV_STUDIO_WORK && saved && fs.existsSync(saved)) WORK = saved;
  try { await startServer(); } catch (e) {
    const { dialog } = await import('electron');
    problem(`Could not start: ${e.message}\nIs another dev-studio already running on port ${PORT}?`); app.quit(); return;
  }
  session.fromPartition('persist:dev-studio').webRequest.onBeforeRequest({ urls: ['http://localhost:4810/widget.js*'] }, (_d, cb) => cb({ cancel: true }));
  await openChrome();
});
app.on('window-all-closed', () => {}); // no windows of our own: the app runs until Chrome closes
let quitting = false;
app.on('will-quit', (e) => { if (quitting || !server) return; e.preventDefault(); quitting = true; stopServer().finally(() => app.exit(0)); });
app.on('web-contents-created', (_e, c) => c.on('will-attach-webview', (ev) => ev.preventDefault()));
