// dev-studio server: one port. /__studio/* = the box's API; everything else is proxied to your app,
// with the box (widget.js) and the sandbox (sandbox.js) injected into every HTML page. No change to your app's code.
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { runner } from './runner.mjs';
import { PROVIDERS, session } from './providers.mjs';

const PUB = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public');

export function inject(html, token = '', withSandbox = true) {
  const TAGS = withSandbox ? `<script src="/__studio/sandbox.js?t=${token}"></script>` : '', BODY = `<script src="/__studio/widget.js?t=${token}" defer></script>`;
  const h = /<head[^>]*>/i.exec(html);
  html = h ? html.slice(0, h.index + h[0].length) + TAGS + html.slice(h.index + h[0].length) : TAGS + html;
  return /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, BODY + '</body>') : html + BODY;
}

export function startServer({ onOpenProject, recent = [], onPickFolder, chatsDir, sandboxOn = true,  repo, app, port = 4820, host = '127.0.0.1', provider = 'claude', cmd = '', sandbox = {}, base, cdp, onRestart }) {
  const DIR = path.join(repo, '.dev-studio');
  const CHATS = chatsDir || path.join(DIR, 'chats'); // the app keeps all chats in one place, whatever folder is chosen
  const LOG = path.join(DIR, 'LOG.md');
  const RULES_FILE = path.join(DIR, 'rules.md');
  fs.mkdirSync(DIR, { recursive: true }); // the project's own .dev-studio folder (key, rules, logs): a new project has none yet
  fs.mkdirSync(CHATS, { recursive: true });
  // secret key per install: every API call must carry it, so no other website can drive the AI
  const TOKEN_FILE = path.join(DIR, 'token');
  if (!fs.existsSync(TOKEN_FILE)) fs.writeFileSync(TOKEN_FILE, crypto.randomBytes(18).toString('hex'));
  const TOKEN = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
  const STARTED = Date.now();
  const SELF = fileURLToPath(import.meta.url).replace(/\?.*$/, '');
  let lastPage = '';
  const P = PROVIDERS[provider];
  const git = (...a) => { try { return execFileSync('git', a, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch (e) { return String(e.stdout || e.message).trim(); } };
  const isGit = git('rev-parse', '--is-inside-work-tree') === 'true';
  let gitLock = Promise.resolve(); // two chats finishing together must not commit at the same time
  const locked = (fn) => (gitLock = gitLock.then(fn, fn));

  const RULES = `You are working in dev-studio: the user watches ${app ? `this app live in a browser at ${app}` : 'the project in a browser'}, with your edits hot-reloading.
The project's dev server is run by dev-studio, not by you: do not start or stop it. Its output (build errors, warnings) is in .dev-studio/devserver.log; read it after a change.
Other dev-studio chats may be editing other parts at the same time: touch only what this request needs.
A message may list numbered marks the user made on the page (element = clicked, box = dragged rectangle, pen = drawn) with the components and text under each, and may carry pasted images. Find the code with search tools in this repo and change it.
Follow this repo's own rules (CLAUDE.md, AGENTS.md, GEMINI.md or similar) if present.
Make the change, then say in one short line what changed and in which file.
${cdp ? `The user is watching a browser you can use. To open, click, type, read or screenshot pages in it, run: node "${path.join(path.dirname(fileURLToPath(import.meta.url)), 'browse.mjs').replace(/\\/g, '/')}" goto|click|type|eval|shot|tabs ... (goto takes a full URL such as http://localhost:3000/ or a path on the current site; shot prints a PNG path, read it to see the page). Use it whenever the user asks to open or check something, and after a UI change. Never click Save, Delete, Send or Pay unless asked.\n` : ''}Never write to a live database, never run migrations, never git commit or push (dev-studio commits each finished request for you). Small focused edits only.`;
  fs.writeFileSync(RULES_FILE, RULES);

  /* chat = { id, title, model, effort, sessionId, created, events[], sess, busy, turn } — events are replayed to reopen a chat */
  const chats = new Map();
  const clients = new Set();
  const file = (id) => path.join(CHATS, id + '.json');
  const save = (c) => fs.writeFileSync(file(c.id), JSON.stringify({ id: c.id, title: c.title, model: c.model, effort: c.effort, sessionId: c.sessionId, provider: c.provider, created: c.created, events: c.events }));
  for (const f of fs.readdirSync(CHATS)) { try { const c = JSON.parse(fs.readFileSync(path.join(CHATS, f), 'utf8')); chats.set(c.id, { ...c, sess: null, busy: false, turn: null }); } catch {} }

  const list = () => [...chats.values()].sort((a, b) => b.created - a.created).map((c) => ({ id: c.id, title: c.title, busy: c.busy, created: c.created }));
  // the project's dev server (Project tab) and the Terminal view
  const run = runner({ repo, dir: DIR, onLine: (l) => broadcast('term', { l }), onState: (st) => broadcast('run', st) });
  const broadcast = (type, data) => { const s = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`; for (const r of clients) r.write(s); };
  function push(c, type, data = {}) {
    if (type === 'tool' && data.name === 'Bash' && data.input?.command) run.note(`[AI] $ ${data.input.command}`); // the AI's commands show in the Terminal view
    const ev = { type, chat: c.id, ...data };
    if (type === 'tool' && ['Edit', 'Write', 'MultiEdit', 'write_file', 'replace', 'edit'].includes(data.name) && c.turn) { const f = data.input?.file_path || data.input?.path; if (f) c.turn.files.add(path.resolve(repo, f)); }
    c.events.push(ev); if (type === 'done' || type === 'me') save(c);
    broadcast(type, { ...ev, n: c.events.length }); // n = position in the chat, so a box that opens the chat mid-way plays only what it has not seen
  }

  function newChat(model, effort) {
    const id = Date.now().toString(36);
    const c = { id, title: 'New chat', provider, model: P.models.includes(model) ? model : P.models[0] || '', effort: P.efforts?.includes(effort) ? effort : P.efforts ? 'medium' : '', sessionId: null, created: Date.now(), events: [], sess: null, busy: false, turn: null };
    chats.set(id, c); save(c); broadcast('chats', list()); return c;
  }

  function open(c) {
    const s = session({
      provider, cmd, cwd: repo, model: c.model, effort: c.effort, sessionId: c.provider === provider ? c.sessionId : null, rules: RULES, rulesFile: RULES_FILE,
      onEvent: (t, d) => {
        if (t === 'session') { if (d.id !== c.sessionId) { c.sessionId = d.id; c.provider = provider; save(c); } return; }
        if (t === 'meta') { Object.assign(c, d); return; }
        if (t === 'result') return c.busy && finish(c, d);
        if (t === 'text' && c.turn) c.turn.text += d.t;
        push(c, t, d);
      },
      onExit: () => { if (c.sess !== s) return; c.sess = null; if (c.busy) finish(c, { text: '(stopped)', error: true }); },
    });
    c.sess = s;
  }

  function finish(c, r) {
    c.busy = false;
    if (!P.persistent) c.sess = null;
    const t = c.turn; c.turn = null;
    return locked(() => {
      let commit = '';
      // commit only the files this chat edited, so parallel chats get separate commits (and separate undo)
      if (isGit && t) {
        // never sweep in other changes in the folder (another window's work): only files this chat's own Edit/Write touched
        // shortcut: files changed only through a shell command are not committed; track them if that is ever needed
        const touched = [...t.files];
        const mine = touched.map((f) => path.relative(repo, f).replace(/\\/g, '/')).filter((f) => !f.startsWith('.dev-studio') && git('status', '--porcelain', '--', f));
        if (mine.length) {
          const before = git('rev-parse', '--short', 'HEAD');
          git('add', '--', ...mine);
          git('commit', '-q', '-m', `studio(${c.id}): ${t.ask.slice(0, 70)}`, '--', ...mine);
          const after = git('rev-parse', '--short', 'HEAD'); commit = after !== before ? after : '';
        }
      }
      if (t) {
        const files = commit ? git('show', '--stat', '--format=', commit) : 'no code change';
        if (!fs.existsSync(LOG)) fs.writeFileSync(LOG, '# dev-studio log\n\nOne entry per request.\n');
        fs.appendFileSync(LOG, `\n## ${new Date().toISOString()} · chat ${c.id} · ${commit || 'no commit'}\n- **Asked:** ${t.ask}\n- **Page:** ${t.page || '-'}\n- **Marks:** ${t.marks || '-'}\n- **Images:** ${t.images}\n- **Provider:** ${provider} ${c.model} ${c.effort}\n- **Reply:** ${String(r.text || t.text).replace(/\n+/g, ' ').slice(0, 600)}\n- **Files:**\n\`\`\`\n${files}\n\`\`\`\n`);
      }
      push(c, 'done', { commit, secs: r.secs ?? null, cost: r.cost ?? null, error: !!r.error });
      broadcast('chats', list()); broadcast('changes', changes());
    });
  }

  function send(c, msg) {
    if (!c.sess) open(c);
    c.busy = true;
    const marks = (msg.marks || []).map((m, i) => `${i + 1}. ${m.kind}: ${m.elements?.[0]?.components?.join(' > ') || m.elements?.[0]?.tag || ''} "${(m.elements?.[0]?.text || '').slice(0, 60)}"`).join('; ');
    c.turn = { ask: msg.text, page: msg.page, marks, images: (msg.images || []).length, text: '', files: new Set() };
    if (c.title === 'New chat') c.title = msg.text.slice(0, 48);
    const parts = [`Page: ${msg.page}`];
    if (msg.marks?.length) parts.push(`The user marked ${msg.marks.length} place(s) on the page. Screen ${msg.screen}:\n${JSON.stringify(msg.marks)}`);
    parts.push(`User: ${msg.text}`);
    const content = [{ type: 'text', text: parts.join('\n') }];
    for (const img of msg.images || []) { const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(img); if (m) content.push({ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } }); }
    push(c, 'me', { text: msg.text, marks: (msg.marks || []).length, images: (msg.images || []).length });
    c.sess.send(content);
    broadcast('chats', list());
  }

  const changes = () => !isGit ? [] : git('log', '--format=%h\t%s\t%cr', `${base}..HEAD`).split('\n').filter((l) => l.includes('\t') && l.includes('studio('))
    .map((l) => { const [h, s, when] = l.split('\t'); return { h, s, when }; });
  const body = (req) => new Promise((ok) => { let s = ''; req.on('data', (d) => (s += d)); req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch { ok({}); } }); });

  async function api(req, res, p) {
    const u = new URL(req.url, 'http://x');
    const json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
    if (p === '/widget.js' || p === '/sandbox.js') { res.setHeader('content-type', 'text/javascript; charset=utf-8'); res.setHeader('cache-control', 'no-store'); return res.end(fs.readFileSync(path.join(PUB, p.slice(1)))); }
    if (p === '/sandbox.json') return json(sandbox);
    if (p === '/' || p === '') { res.setHeader('content-type', 'text/html; charset=utf-8'); return res.end(`<!doctype html><meta charset="utf-8"><title>dev-studio chat</title><body style="margin:0"><script src="/__studio/widget.js?t=${TOKEN}"></script>`); }
      if (p === '/run' && req.method !== 'POST') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ ...run.state(), log: run.log() })); }
      if (p === '/pickfolder' && onPickFolder) { onPickFolder(); return res.end('ok'); } // the desktop app shows the folder dialog
    if (p === '/info') { const c = chats.get(u.searchParams.get('id'));
      return json({ provider, models: P.models, efforts: P.efforts || null,
        chat: c && { title: c.title, model: c.model, effort: c.effort, sessionId: c.sessionId, info: c.info ?? null, ctx: c.ctx ?? null, window: c.window ?? null, cost: c.cost ?? null, running: !!c.sess, busy: c.busy },
        server: { provider, started: STARTED, pid: process.pid, canPick: !!onPickFolder, recent, repo, branch: isGit ? git('branch', '--show-current') || '-' : 'not a git folder', head: isGit ? (git('rev-parse', '--verify', '-q', '--short', 'HEAD').replace(/^(Command failed|fatal).*/s, '') || 'no commits yet') : '-', node: process.version, stale: fs.statSync(SELF).mtimeMs > STARTED } }); }
    if (p === '/page' && req.method !== 'POST') return res.end(lastPage);
    if (p === '/events') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' }); clients.add(res); res.write(`event: chats\ndata: ${JSON.stringify(list())}\n\n`); req.on('close', () => clients.delete(res)); return; }
    if (p === '/chats') { const q = (u.searchParams.get('q') || '').toLowerCase(); return json(!q ? list() : list().filter((x) => { const c = chats.get(x.id); return c.title.toLowerCase().includes(q) || c.events.some((e) => e.type === 'me' && e.text?.toLowerCase().includes(q)); })); }
    if (p === '/changes') return json(changes());
    if (p === '/chat') { const c = chats.get(u.searchParams.get('id')); if (!c) { res.statusCode = 404; return res.end(); } return json({ id: c.id, title: c.title, model: c.model, effort: c.effort, busy: c.busy, n: c.events.length, events: c.events }); }
    if (req.method !== 'POST') { res.statusCode = 404; return res.end(); }
    const m = await body(req);
    if (p === '/run') { try { const st = run.start(m.cmd); res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(st)); } catch (e) { res.statusCode = 400; return res.end(e.message); } }
    if (p === '/stop') { run.stop(); return res.end('ok'); }
    if (p === '/openproject') { if (!onOpenProject || !recent.includes(m.dir)) { res.statusCode = 403; return res.end('not a recent project'); } onOpenProject(m.dir); return res.end('ok'); }
    if (p === '/page') { if (m.page) lastPage = String(m.page).slice(0, 2000); return res.end('ok'); }
    if (p === '/restart') {
      // reload the server code in place once no chat is working; the app and the browser keep running
      json({ waiting: [...chats.values()].filter((c) => c.busy).map((c) => c.title) });
      const go = () => { if ([...chats.values()].some((c) => c.busy)) return setTimeout(go, 2000); broadcast('restart', {}); for (const c of chats.values()) c.sess?.stop(); onRestart?.(); };
      return go();
    }
    if (p === '/new') return json({ id: newChat(m.model, m.effort).id });
    if (p === '/send') { const c = chats.get(m.chat) || newChat(m.model, m.effort); if (c.busy) { res.statusCode = 409; return res.end('busy'); } send(c, m); return json({ id: c.id }); }
    if (p === '/stop') { chats.get(m.chat)?.sess?.stop(); return res.end('ok'); }
    if (p === '/config') {
      const c = chats.get(m.chat); if (!c) return res.end('ok');
      if (P.models.includes(m.model)) c.model = m.model; if (P.efforts?.includes(m.effort)) c.effort = m.effort; save(c);
      if (c.sess && !c.busy) { c.sess.stop(); c.sess = null; } // next message starts on the new model, same conversation
      return res.end('ok');
    }
    if (p === '/delete') { const c = chats.get(m.chat); if (c) { c.sess?.stop(); chats.delete(c.id); fs.rmSync(file(c.id), { force: true }); } broadcast('chats', list()); return res.end('ok'); }
    if (p === '/undo') {
      if (!/^[0-9a-f]{7,40}$/.test(m.commit || '')) { res.statusCode = 400; return res.end('bad commit'); }
      const out = await locked(() => git('revert', '--no-edit', m.commit));
      fs.appendFileSync(LOG, `\n## ${new Date().toISOString()} · UNDO ${m.commit}\n${out.slice(0, 300)}\n`);
      broadcast('changes', changes()); return json({ out });
    }
    if (p === '/sandbox-log') { fs.appendFileSync(path.join(DIR, 'SANDBOX.md'), `- ${new Date().toISOString()} · ${m.page} · held back: ${m.what}\n`); return res.end('ok'); }
    res.statusCode = 404; res.end();
  }

  // no app: a plain home page with a search box; the AI browser opens here
  const HOME = `<!doctype html><meta charset="utf-8"><title>dev-studio</title><body style="margin:0;font:15px system-ui;background:#FAF9F5;color:#1F1E1D;display:grid;place-items:center;height:100vh">
<form onsubmit="event.preventDefault();const v=this.q.value.trim();if(v)location.href=/^[\w-]+(\.[\w-]+)+(\/|$)|^https?:|^localhost/.test(v)?(/^https?:/.test(v)?v:'http://'+v):'https://www.google.com/search?q='+encodeURIComponent(v)" style="width:min(640px,90vw);text-align:center">
<div style="font-size:22px;font-weight:600;margin-bottom:18px">dev-studio</div>
<input name="q" autofocus placeholder="Search, or type an address (e.g. localhost:5173)" style="width:100%;padding:14px 18px;border:1px solid #E5E2DA;border-radius:24px;font-size:16px;outline:none">
<p style="color:#9A968C;font-size:13px">The AI box (bottom right) works on every page you open in this browser. Ctrl+Shift+H hides it.</p></form>`;
  const target = app ? new URL(app) : null;
  function proxy(req, res) {
    if (!target) { res.setHeader('content-type', 'text/html; charset=utf-8'); return res.end(HOME); } // the box comes from the extension on every page, this one included (a second copy here would go stale)
    const headers = { ...req.headers, host: target.host, 'accept-encoding': 'gzip, identity' };
    const up = http.request({ hostname: target.hostname, port: target.port || 80, path: req.url, method: req.method, headers }, (r) => {
      const isHtml = /text\/html/.test(r.headers['content-type'] || '');
      if (!isHtml) { res.writeHead(r.statusCode, r.headers); return r.pipe(res); }
      const chunks = []; r.on('data', (d) => chunks.push(d));
      r.on('end', () => {
        let buf = Buffer.concat(chunks);
        if (r.headers['content-encoding'] === 'gzip') buf = zlib.gunzipSync(buf);
        const out = Buffer.from(inject(buf.toString('utf8'), TOKEN, sandboxOn));
        const h = { ...r.headers, 'content-length': out.length }; delete h['content-encoding']; delete h['content-security-policy'];
        res.writeHead(r.statusCode, h); res.end(out);
      });
    });
    up.on('error', () => { res.statusCode = 502; res.end(`dev-studio: your app at ${app} is not answering yet. It may still be starting; reload in a moment.`); });
    req.pipe(up);
  }

  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/__studio/') || req.url === '/__studio') {
      const p = req.url.slice(9).split('?')[0];
      if (p === '/key') {
        // only the dev-studio Chrome extension may fetch the key (websites cannot fake this origin)
        // a website cannot send this header: browsers ask first (preflight), and that is refused below
        const o = req.headers.origin || '';
        if (req.method !== 'GET' || req.headers['x-dev-studio-ext'] !== '1' || (o && !o.startsWith('chrome-extension://'))) { res.statusCode = 403; return res.end(); }
        return res.end(TOKEN);
      }
      if (!['/', '', '/widget.js', '/sandbox.js'].includes(p)) {
        // the box also runs on other sites in the AI browser: cross-site calls are allowed, but only with the secret key
        res.setHeader('access-control-allow-origin', '*'); res.setHeader('access-control-allow-headers', 'content-type, x-studio-token'); res.setHeader('access-control-allow-private-network', 'true');
        if (req.method === 'OPTIONS') return res.end();
        const t = req.headers['x-studio-token'] || new URL(req.url, 'http://x').searchParams.get('t');
        if (t !== TOKEN) { res.statusCode = 403; return res.end('dev-studio: missing or wrong key'); }
      } else if (p === '/' || p === '') {
        // the chat page holds the key: never hand it to another site
        // (a caller that already holds the right key, e.g. the extension's side panel, may open it from anywhere)
        const o = req.headers.origin || req.headers['sec-fetch-site'] === 'cross-site' && 'x'; if (o && !/^http:\/\/(localhost|127\.0\.0\.1):/.test(o) && new URL(req.url, 'http://x').searchParams.get('t') !== TOKEN) { res.statusCode = 403; return res.end(); }
      }
      return api(req, res, p).catch((e) => { res.statusCode = 500; res.end(String(e)); });
    }
    proxy(req, res);
  });
  server.on('close', () => run.stop()); // the project's dev server ends with dev-studio's
  // websockets (hot reload) pass straight through to the app
  server.on('upgrade', (req, sock, head) => {
    if (!target) return sock.destroy();
    const up = net.connect(target.port || 80, target.hostname, () => {
      up.write(`${req.method} ${req.url} HTTP/1.1\r\n` + Object.entries({ ...req.headers, host: target.host }).map(([k, v]) => `${k}: ${v}`).join('\r\n') + '\r\n\r\n');
      up.write(head); up.pipe(sock); sock.pipe(up);
    });
    up.on('error', () => sock.destroy()); sock.on('error', () => up.destroy());
  });
  server.token = TOKEN;
  return new Promise((ok) => server.listen(port, host, () => ok(server)));
}
