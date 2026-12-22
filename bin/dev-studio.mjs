#!/usr/bin/env node
// dev-studio: open your local web app with an AI coding box floating on it. Mark things on the page, ask, watch it change.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { spawn, execFileSync } from 'node:child_process';
import { PROVIDERS } from '../src/providers.mjs';
import { startServer } from '../src/server.mjs';

const HELP = `dev-studio [options]

  --app <url>        your app is already running here (e.g. http://localhost:5173)
  --run "<command>"  start your app with this command (e.g. "npm run dev"); its URL is read from its output
  --repo <path>      the code folder (default: current folder)
  --git <url>        clone this repo first (into ./<name>), then work in it
  --provider <name>  claude (default) | gemini | codex | cmd
  --cmd "<command>"  with --provider cmd: any CLI that edits code, prompt on stdin or as {prompt}
  --port <n>         dev-studio address port (default 4810)
  --host <ip>        listen address (default 127.0.0.1; use 0.0.0.0 on a VM, then tunnel or firewall it)
  --browser          open a Chrome with its own saved profile that the AI can also see and drive (port 9360)
  --no-branch        stay on the current branch (default: leave main/master for a studio/<date> branch)

Settings can also live in dev-studio.json in the repo (same names, plus "sandbox": { "allowPost": [...], "rpcWrites": [...] }).
Missing answers are asked for when run in a terminal.`;

const argv = process.argv.slice(2);
if (argv.includes('-h') || argv.includes('--help')) { console.log(HELP); process.exit(0); }
const opt = {};
for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === '--no-branch') opt.noBranch = true; else if (a === '--browser') opt.browser = true; else if (a.startsWith('--')) opt[a.slice(2)] = argv[++i]; }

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

// 3. what to run
if (!opt.app && !opt.run) {
  const pkg = fs.existsSync(path.join(repo, 'package.json')) ? JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')) : null;
  const guess = pkg?.scripts?.dev ? 'npm run dev' : pkg?.scripts?.start ? 'npm start' : '';
  const a = await q('Your app: a URL if it is already running, or the command that starts it', guess);
  if (!a) { console.error('Nothing to open. Pass --app <url> or --run "<command>".'); process.exit(1); }
  if (/^https?:\/\//.test(a)) opt.app = a; else opt.run = a;
}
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

const port = Number(opt.port || 4810);
opt.browser ??= cfg.browser;
const cdp = opt.browser ? 9360 : null;
await startServer({ repo, app: opt.app, port, host: opt.host || '127.0.0.1', provider: opt.provider, cmd: opt.cmd, sandbox: cfg.sandbox || {}, base, cdp });
if (cdp) {
  // one saved profile (logins kept), reused every time; the AI reaches it on the debugging port
  const os = await import('node:os');
  const chrome = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((c) => c && fs.existsSync(c));
  if (!chrome) console.log('No Chrome found for --browser (set CHROME=path).');
  else spawn(chrome, [`--remote-debugging-port=${cdp}`, '--remote-debugging-address=127.0.0.1', `--user-data-dir=${path.join(os.homedir(), '.dev-studio-browser')}`, '--no-first-run', `http://localhost:${port}`], { detached: true, stdio: 'ignore' }).unref();
}
console.log(`\n  dev-studio is ready: open http://localhost:${port}\n  app ${opt.app} · AI ${opt.provider} · code ${repo}\n  log: ${path.join(repo, '.dev-studio', 'LOG.md')}\n`);
