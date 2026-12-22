#!/usr/bin/env node
// dev-studio: open your local web app with an AI coding box floating on it. Mark things on the page, ask, watch it change.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { spawn, execFileSync } from 'node:child_process';
import { PROVIDERS } from '../src/providers.mjs';
import { openBrowser } from '../src/browser.mjs';

const HELP = `dev-studio [options]

  (no options)       open the AI browser on a search page; the AI box floats on every site you visit

  --app <url>        your app is already running here (e.g. http://localhost:5173)
  --run "<command>"  start your app with this command (e.g. "npm run dev"); its URL is read from its output
  --repo <path>      the code folder (default: current folder)
  --git <url>        clone this repo first (into ./<name>), then work in it
  --provider <name>  claude (default) | gemini | codex | cmd
  --cmd "<command>"  with --provider cmd: any CLI that edits code, prompt on stdin or as {prompt}
  --port <n>         dev-studio address port (default 4820)
  --host <ip>        listen address (default 127.0.0.1; use 0.0.0.0 on a VM, then tunnel or firewall it)
  --no-browser       do not open the AI browser (just serve the box at the address)
  --cdp <n>          AI browser control port (default 9370)
  --sandbox          hold back saves on every site (default: only for --app/--run)
  --no-branch        stay on the current branch (default: leave main/master for a studio/<date> branch)

Settings can also live in dev-studio.json in the repo (same names, plus "sandbox": { "allowPost": [...], "rpcWrites": [...] }).
Missing answers are asked for when run in a terminal.`;

const argv = process.argv.slice(2);
if (argv[0] === 'install') { await install(); process.exit(0); }

// One-time setup: a fixed copy of dev-studio, Google's Chrome for Testing (it loads the box by itself), and a desktop icon to run it.
async function install() {
  const os = await import('node:os');
  const { execSync } = await import('node:child_process');
  const HOME = path.join(os.homedir(), '.dev-studio'), APP = path.join(HOME, 'app'), WORK = path.join(os.homedir(), 'dev-studio-projects');
  const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  console.log('1/3 Copying dev-studio to ' + APP);
  if (path.resolve(SRC) !== path.resolve(APP)) { fs.rmSync(APP, { recursive: true, force: true }); for (const d of ['bin', 'src', 'public', 'extension', 'package.json']) fs.cpSync(path.join(SRC, d), path.join(APP, d), { recursive: true }); }
  fs.mkdirSync(WORK, { recursive: true });
  try { if (!fs.existsSync(path.join(WORK, '.git'))) execSync('git init -q', { cwd: WORK }); } catch {} // so every AI change can be undone
  console.log('2/3 Downloading the AI browser (Chrome for Testing, about 150 MB, once)');
  execSync(`npx -y @puppeteer/browsers install chrome@stable --path "${path.join(HOME, 'browser')}"`, { stdio: 'inherit' });
  console.log('3/3 Adding the dev-studio icon to your desktop');
  const run = `node "${path.join(APP, 'bin', 'dev-studio.mjs')}"`;
  let desktop = path.join(os.homedir(), 'Desktop');
  if (process.platform === 'win32') {
    try { desktop = execSync('powershell -NoProfile -Command "[Environment]::GetFolderPath(\'Desktop\')"', { encoding: 'utf8' }).trim() || desktop; } catch {}
    fs.writeFileSync(path.join(desktop, 'dev-studio.cmd'), `@echo off\r\ntitle dev-studio (close this window to stop)\r\ncd /d "${WORK}"\r\n${run}\r\npause\r\n`);
  } else if (process.platform === 'darwin') {
    const f = path.join(desktop, 'dev-studio.command'); fs.writeFileSync(f, `#!/bin/sh\ncd "${WORK}"\n${run}\n`); fs.chmodSync(f, 0o755);
  } else {
    const f = path.join(desktop, 'dev-studio.desktop'); fs.mkdirSync(desktop, { recursive: true });
    fs.writeFileSync(f, `[Desktop Entry]\nType=Application\nName=dev-studio\nTerminal=true\nPath=${WORK}\nExec=${run}\n`); fs.chmodSync(f, 0o755);
  }
  console.log(`\nDone. Double-click "dev-studio" on your desktop to start.\nThe AI works in ${WORK} (to use another folder, run dev-studio from inside it).`);
}
if (argv.includes('-h') || argv.includes('--help')) { console.log(HELP); process.exit(0); }
const opt = {};
for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === '--no-branch') opt.noBranch = true; else if (a === '--no-browser') opt.browser = false; else if (a === '--sandbox') opt.sandbox = true; else if (a.startsWith('--')) opt[a.slice(2)] = argv[++i]; }

const ask = process.stdin.isTTY ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null;
const q = async (question, def) => { if (!ask) return def; const a = (await ask.question(`${question}${def ? ` [${def}]` : ''}: `)).trim(); return a || def; };
const has = (exe) => { try { execFileSync(process.platform === 'win32' ? 'where' : 'which', [exe], { stdio: 'ignore' }); return true; } catch { return false; } };

// 1. where is the code
if (opt.git) {
  const dir = path.resolve(opt.repo || path.basename(opt.git).replace(/\.git$/, ''));
  if (!fs.existsSync(dir)) { console.log(`Cloning ${opt.git} ...`); execFileSync('git', ['clone', opt.git, dir], { stdio: 'inherit' }); }
  opt.repo = dir;
}
const repo = path.resolve(opt.repo || '.');
const cfgFile = path.join(repo, 'dev-studio.json');
const cfg = fs.existsSync(cfgFile) ? JSON.parse(fs.readFileSync(cfgFile, 'utf8')) : {};
for (const k of ['app', 'run', 'provider', 'cmd', 'port', 'host']) opt[k] ??= cfg[k];

// 2. which AI
const installed = Object.keys(PROVIDERS).filter((p) => p === 'cmd' || has(PROVIDERS[p].exe));
if (!opt.provider) opt.provider = installed.includes('claude') ? 'claude' : await q(`AI to use (${installed.join(' / ')})`, installed[0]);
if (!PROVIDERS[opt.provider]) { console.error(`Unknown provider "${opt.provider}". Use: ${Object.keys(PROVIDERS).join(', ')}`); process.exit(1); }
if (opt.provider !== 'cmd' && !has(PROVIDERS[opt.provider].exe)) { console.error(`"${PROVIDERS[opt.provider].exe}" is not installed or not on PATH.`); process.exit(1); }
if (opt.provider === 'cmd' && !opt.cmd) opt.cmd = await q('Command to run for each request (prompt arrives on stdin, or put {prompt})', '');
if (opt.provider === 'cmd' && !opt.cmd) { console.error('--provider cmd needs --cmd'); process.exit(1); }

// 3. what to run: nothing = the AI browser on any site; --app/--run = a local app behind the proxy
ask?.close();

// 4. keep main clean: work on a studio branch, so every change can be reviewed and undone
const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
let base = 'HEAD';
try {
  base = git('rev-parse', 'HEAD');
  const br = git('branch', '--show-current');
  if (!opt.noBranch && ['main', 'master'].includes(br)) { const nb = `studio/${new Date().toISOString().slice(0, 10)}`; try { git('switch', '-c', nb); } catch { git('switch', nb); } console.log(`On branch ${nb} (your ${br} is untouched).`); }
  const ex = path.join(repo, '.git', 'info', 'exclude');
  if (fs.existsSync(ex) && !fs.readFileSync(ex, 'utf8').includes('.dev-studio')) fs.appendFileSync(ex, '\n.dev-studio/\n');
} catch { console.log('Not a git repo: changes will not be committed or undoable.'); }

// 5. start the app if asked, and find its URL
if (opt.run) {
  const child = spawn(opt.run, { cwd: repo, shell: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, BROWSER: 'none', FORCE_COLOR: '0' } });
  process.on('exit', () => child.kill());
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit());
  opt.app ??= await new Promise((ok) => {
    const seen = (d) => { process.stdout.write(d); const m = /https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])(:\d+)?[^\s]*/.exec(String(d).replace(/\x1b\[[0-9;]*m/g, '')); if (m) ok(m[0].replace('0.0.0.0', 'localhost').replace(/\/$/, '')); };
    child.stdout.on('data', seen); child.stderr.on('data', seen);
    child.on('exit', (c) => { console.error(`Your app stopped (exit ${c}).`); process.exit(1); });
  });
}

const port = Number(opt.port || 4820);
opt.browser ??= cfg.browser ?? true;
const cdp = opt.browser ? Number(opt.cdp || cfg.cdp || 9370) : null;
const settings = { repo, app: opt.app, port, host: opt.host || '127.0.0.1', provider: opt.provider, cmd: opt.cmd, sandbox: cfg.sandbox || {}, sandboxOn: !!(opt.app || opt.sandbox), base, cdp };
// Restart reloads the server code in place: the app and the AI browser keep running
let server;
const boot = async () => {
  const { startServer } = await import(`../src/server.mjs?v=${Date.now()}`);
  server = await startServer({ ...settings, onRestart: () => { server.close(); server.closeAllConnections?.(); setTimeout(boot, 300); } });
  return server;
};
// the Chrome extension carries its own copy of the box (extensions may not run downloaded code): keep it current
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
try { fs.copyFileSync(path.join(ROOT, 'public/widget.js'), path.join(ROOT, 'extension/widget.js')); } catch {}
await boot();
if (cdp) await openBrowser({ cdp, start: `http://localhost:${port}/` });
console.log(`\n  dev-studio is ready: open http://localhost:${port}\n  app ${opt.app || 'any site in the AI browser'} · AI ${opt.provider} · code ${repo}\n  log: ${path.join(repo, '.dev-studio', 'LOG.md')}\n`);
