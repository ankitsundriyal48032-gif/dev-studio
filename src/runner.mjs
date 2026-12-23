// The project's own dev server, run by dev-studio (hidden, no terminal window): start command from package.json,
// the preview address read from its output, and every line kept for the Terminal view and for the AI (.dev-studio/devserver.log).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

export function runner({ repo, dir, onLine, onState }) {
  const LOG = path.join(dir, 'devserver.log');
  let proc = null, cmd = '', url = '';
  const lines = [];
  const guess = () => {
    try { const s = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).scripts || {}; const n = ['dev', 'start', 'serve', 'preview'].find((k) => s[k]); if (n) return `npm run ${n}`; } catch {}
    return '';
  };
  const state = () => ({ running: !!proc, cmd: cmd || guess(), url });
  const note = (text) => {
    for (const raw of String(text).split(/\r?\n/)) {
      const l = raw.replace(ANSI, ''); if (!l.trim()) continue;
      lines.push(l); if (lines.length > 2000) lines.shift();
      fs.appendFile(LOG, l + '\n', () => {}); onLine(l);
      const m = proc && !url && /(https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0):\d+)/.exec(l);
      if (m) { url = m[1].replace('0.0.0.0', 'localhost') + '/'; onState(state()); }
    }
  };
  return {
    state, note,
    log: () => lines.join('\n'),
    start(c) {
      if (proc) return state();
      cmd = String(c || '').trim() || guess();
      if (!cmd) throw new Error('No start command found: add a "dev" or "start" script to package.json, or type the command.');
      url = ''; try { fs.writeFileSync(LOG, ''); } catch {}
      note(`$ ${cmd}`);
      proc = spawn(cmd, { cwd: repo, shell: true, windowsHide: true, env: { ...process.env, BROWSER: 'none', FORCE_COLOR: '0' } });
      proc.stdout.on('data', note); proc.stderr.on('data', note);
      proc.on('error', (e) => note(`[could not start: ${e.message}]`));
      proc.on('exit', (code) => { proc = null; note(`[dev server stopped, exit code ${code}]`); onState(state()); });
      onState(state()); return state();
    },
    stop() {
      if (!proc) return;
      // the shell started child processes (node, vite...): end the whole tree
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(proc.pid), '/t', '/f'], { windowsHide: true }); else proc.kill();
    },
  };
}
