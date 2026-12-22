// dev-studio browser control: lets the AI use the browser the user is watching (the dev-studio app, or the AI browser).
// Every action shows on screen (glow, AI cursor, highlighted target); screenshots hide the AI box and land in .dev-studio/shots/.
//   node <dev-studio>/src/browse.mjs tabs
//   node <dev-studio>/src/browse.mjs goto http://localhost:5173/page     (or a path on the current site)
//   node <dev-studio>/src/browse.mjs type "<css selector>" "text"
//   node <dev-studio>/src/browse.mjs click "text=Save"                  (or a CSS selector)
//   node <dev-studio>/src/browse.mjs eval "document.title"
//   node <dev-studio>/src/browse.mjs shot [name]                        (prints the PNG path; read it to see it)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(process.cwd(), '.dev-studio', 'shots');
const CDP = `http://127.0.0.1:${process.env.DEV_STUDIO_CDP || 9370}`;
const [cmd, a1, a2] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
const bye = (code) => { try { ws?.close(); } catch { /* already closed */ } setTimeout(() => process.exit(code), 100); return new Promise(() => {}); };

const targets = await fetch(`${CDP}/json/list`).then((r) => r.json()).catch(() => null);
if (!targets) { console.error('The dev-studio browser is not running (control port ' + CDP + ').'); process.exit(1); }
const pages = targets.filter((t) => t.type === 'page' && /^https?:/.test(t.url));
if (cmd === 'tabs') { for (const t of pages) console.log(t.id, t.url, '|', t.title); process.exit(0); }
const tab = pages.find((t) => !t.url.includes('/__studio/')) ?? pages[0]; // the page the user is looking at, not the chat window
if (!tab) { console.error('No page is open in the AI browser.'); process.exit(1); }

ws = new WebSocket(tab.webSocketDebuggerUrl);
let id = 0; const pend = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } };
await new Promise((r) => (ws.onopen = r));
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'page error'); return r.result?.value; };

/* What makes the automation visible to the user (all class __claude_ui, hidden in shots): a green glow round the screen while
   Claude controls it, a pill, an AI cursor that glides to each target carrying a note of what it is doing, and a
   highlight on the element. It all clears 10s after the last action. */
const say = (text, sel) => ev(`(() => {
  const mk = (id, css) => { let e = document.getElementById(id); if (!e) { e = document.createElement('div'); e.id = id; e.className = '__claude_ui'; e.style.cssText = css; document.body.appendChild(e); } return e; };
  if (!document.getElementById('__claude_css')) { const s = document.createElement('style'); s.id = '__claude_css'; s.className = '__claude_ui';
    s.textContent = '@keyframes __cg{0%,100%{box-shadow:inset 0 0 0 3px #16A34A,inset 0 0 30px rgba(22,163,74,.45)}50%{box-shadow:inset 0 0 0 3px #16A34A,inset 0 0 12px rgba(22,163,74,.2)}}@keyframes __cr{from{transform:translate(-50%,-50%) scale(.3);opacity:.9}to{transform:translate(-50%,-50%) scale(1.6);opacity:0}}@media (prefers-reduced-motion:reduce){#__claude_glow{animation:none!important}#__claude_cursor{transition:none!important}}';
    document.head.appendChild(s); }
  mk('__claude_glow', 'position:fixed;inset:0;z-index:2147483644;pointer-events:none;animation:__cg 1.6s ease-in-out infinite');
  const pill = mk('__claude_pill', 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:2147483646;background:#15803D;color:#fff;font:600 13px system-ui;padding:6px 14px;border-radius:20px;box-shadow:0 4px 16px rgba(0,0,0,.25);pointer-events:none');
  pill.innerHTML = '<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#BBF7D0;margin-right:8px;vertical-align:1px"></span>Claude is controlling this browser';
  const cur = mk('__claude_cursor', 'position:fixed;left:' + innerWidth / 2 + 'px;top:' + innerHeight / 2 + 'px;z-index:2147483647;pointer-events:none;transition:left .45s cubic-bezier(.2,.8,.2,1),top .45s cubic-bezier(.2,.8,.2,1)');
  if (!cur.firstChild) cur.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" style="display:block;margin:-2px 0 0 -3px"><path d="M3 2l7.5 19 2.6-7.9L21 10.5z" fill="#16A34A" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg><div data-n style="margin:0 0 0 18px;background:#14532D;color:#fff;font:500 12.5px system-ui;padding:5px 9px;border-radius:8px;white-space:nowrap;max-width:340px;overflow:hidden;text-overflow:ellipsis;box-shadow:0 4px 14px rgba(0,0,0,.25)"></div>';
  cur.querySelector('[data-n]').textContent = ${JSON.stringify(text)};
  document.getElementById('__claude_box')?.remove();
  const el = ${sel ? `window.__claudeFind(${JSON.stringify(sel)})` : 'null'};
  if (el) { const r = el.getBoundingClientRect();
    mk('__claude_box', 'position:fixed;pointer-events:none;z-index:2147483645;border:2px solid #16A34A;border-radius:6px;background:rgba(22,163,74,.10);box-shadow:0 0 0 4px rgba(22,163,74,.18);left:' + (r.x - 3) + 'px;top:' + (r.y - 3) + 'px;width:' + (r.width + 6) + 'px;height:' + (r.height + 6) + 'px');
    cur.style.left = r.x + Math.min(r.width / 2, 40) + 'px'; cur.style.top = r.y + r.height / 2 + 'px'; }
  clearTimeout(window.__claudeT); window.__claudeT = setTimeout(() => document.querySelectorAll('.__claude_ui').forEach((e) => e.remove()), 10000);
})()`);
/* If the user's cursor is in the Studio box, remember it (and where the caret is) and put it back after Claude acts. */
const keep = () => ev(`(() => { const h = document.getElementById('live-edit-root'); const a = h && document.activeElement === h ? h.shadowRoot.activeElement : null;
  window.__claudeRestore = null; if (!a) return;
  let x = a.selectionStart, y = a.selectionEnd; a.addEventListener('blur', () => { x = a.selectionStart; y = a.selectionEnd; });
  window.__claudeRestore = () => { if (document.activeElement !== h || h.shadowRoot.activeElement !== a) { a.focus({ preventScroll: true }); try { a.setSelectionRange(x, y); } catch { /* not a text box */ } } }; })()`);
const giveBack = () => ev(`window.__claudeRestore?.()`);
/* A ring where the cursor clicks. */
const ripple = (x, y) => ev(`(() => { const d = document.createElement('div'); d.className = '__claude_ui'; d.style.cssText = 'position:fixed;left:${x}px;top:${y}px;width:36px;height:36px;border:3px solid #16A34A;border-radius:50%;z-index:2147483647;pointer-events:none;animation:__cr .5s ease-out forwards'; document.body.appendChild(d); setTimeout(() => d.remove(), 600); })()`);
await ev(`window.__claudeFind = (s) => { if (s.startsWith('text=')) { const t = s.slice(5); return [...document.querySelectorAll('button,a,[role=button],[role=tab],label,input,summary')].find((e) => (e.textContent || e.value || '').includes(t)) ?? null; } return document.querySelector(s); }`);

const center = async (sel) => { for (let i = 0; i < 8; i++) { const p = await centerOnce(sel); if (p) return p; await sleep(500); } return null; };
const centerOnce = (sel) => ev(`(() => { const e = window.__claudeFind(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
const key = async (k, text) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, text, windowsVirtualKeyCode: k === 'Backspace' ? 8 : undefined }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k }); };

if (cmd === 'goto') {
  const url = /^https?:/.test(a1) ? a1 : `${new URL(tab.url).origin}${a1.startsWith('/') ? '' : '/'}${a1}`;
  await say(`Opening ${a1}`); await send('Page.navigate', { url }); await sleep(2500);
  await say(`Opened ${a1}`).catch(() => {}); console.log('at', await ev('location.href'));
} else if (cmd === 'click') {
  const p = await center(a1); if (!p) { console.error('Nothing matches', a1); await bye(2); }
  await say(`Clicking ${a1.replace(/^text=/, '“') + (a1.startsWith('text=') ? '”' : '')}`, a1); await sleep(600); await ripple(p.x, p.y); await keep();
  for (const t of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type: t, x: p.x, y: p.y, button: 'left', clickCount: 1 });
  await sleep(1500); await giveBack(); console.log('clicked', a1);
} else if (cmd === 'type') {
  const where = await center(a1);
  if (!where) { console.error('Nothing matches', a1, JSON.stringify(where), await ev('typeof window.__claudeFind')); await bye(2); }
  await say(`Typing “${a2}”`, a1); await sleep(500);
  /* the user types in the Studio box in this same window, so Claude never takes the focus to type: it sets the value the way
     React reads it, letter by letter, and if the page moves the focus (a panel that focuses its own box) it goes back. */
  await keep();
  await ev(`(async () => { const e = window.__claudeFind(${JSON.stringify(a1)}); const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set;
    let v = ''; set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true }));
    for (const ch of ${JSON.stringify(a2 ?? '')}) { v += ch; set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 70)); window.__claudeRestore?.(); } })()`);
  await sleep(1500); await giveBack(); console.log('typed', a2);
} else if (cmd === 'eval') {
  await say('Reading the page'); console.log(JSON.stringify(await ev(a1)));
} else if (cmd === 'shot') {
  fs.mkdirSync(SHOTS, { recursive: true });
  const file = path.join(SHOTS, `${a1 || Date.now()}.png`);
  await say('Taking a screenshot'); await sleep(300);
  // the Studio box and Claude's own glow, cursor and marks must not cover what the AI reads: hide them for the capture only
  const vis = (v) => ev(`document.querySelectorAll('#live-edit-root, .__claude_ui:not(style)').forEach((e) => { e.style.visibility = '${v}'; })`);
  await vis('hidden');
  try { fs.writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); }
  finally { await vis(''); }
  console.log(file);
} else {
  console.error('Commands: tabs | goto <path> | type <selector> <text> | click <selector|text=...> | eval <js> | shot [name]'); await bye(1);
}
await bye(0);
