// Side panel: Chat (the server's chat page), Terminal (dev server output + the AI's commands) and Project
// (open or new folder, recent projects, run the dev server, open the live preview). Works on every page, Chrome's own included.
const BASE = 'http://localhost:4820/__studio';
const $ = (id) => document.getElementById(id);
const chat = $('chat'), off = $('off'), log = $('log');
let key = '', st = { running: false, cmd: '', url: '' }, previewTab = null, stream = null;

const call = (p, body) => fetch(BASE + p, body === undefined ? { headers: { 'x-studio-token': key } }
  : { method: 'POST', headers: { 'x-studio-token': key, 'content-type': 'application/json' }, body: JSON.stringify(body) });

// views
for (const t of document.querySelectorAll('.tab')) t.onclick = () => {
  for (const x of document.querySelectorAll('.tab')) x.classList.toggle('on', x === t);
  for (const v of document.querySelectorAll('.view')) v.classList.toggle('on', v.id === 'v-' + t.dataset.v);
  if (t.dataset.v === 'proj') paintProject();
};

// connection: a restarted server (or another project) has a new key, so everything reconnects
async function connect() {
  let k = '';
  try { k = (await chrome.runtime.sendMessage({ type: 'studio-key' })) || ''; } catch {}
  document.querySelector('.bar').style.display = k ? '' : 'none';
  off.style.display = k ? 'none' : 'flex';
  if (!k) off.innerHTML = Date.now() - opened < 20000 ? 'Starting dev-studio…' : 'dev-studio is not running.<br>Open dev-studio from its desktop icon; this panel connects by itself.';
  for (const v of document.querySelectorAll('.view')) v.style.visibility = k ? '' : 'hidden';
  if (!k) { key = ''; return; }
  if (k === key) return;
  key = k; chat.src = `${BASE}/?t=${k}`;
  const r = await (await call('/run')).json().catch(() => null); if (r) { log.textContent = ''; addLines(r.log); setRun(r); }
  listen(); paintProject();
}
const opened = Date.now();
off.onclick = connect; connect(); setInterval(connect, 1000); // every second: a starting dev-studio is picked up at once

// live events: terminal lines, dev server state, finished chat turns
async function listen() {
  stream?.abort(); const ac = new AbortController(); stream = ac;
  try {
    const r = await fetch(BASE + '/events', { signal: ac.signal, headers: { 'x-studio-token': key } });
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i;
      while ((i = buf.indexOf('\n\n')) > -1) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2);
        const ev = /^event: (.*)$/m.exec(block)?.[1], data = /^data: (.*)$/m.exec(block)?.[1]; if (!data) continue;
        const d = JSON.parse(data);
        if (ev === 'term') addLines(d.l);
        if (ev === 'run') setRun(d);
        if (ev === 'done' && d.commit && previewTab != null) chrome.tabs.reload(previewTab).catch(() => {}); // a saved change: refresh the preview
      }
    }
  } catch {}
}

function addLines(text) {
  if (!text) return;
  const atEnd = log.scrollTop + log.clientHeight >= log.scrollHeight - 30;
  for (const l of String(text).split('\n')) { const s = document.createElement('div'); if (l.startsWith('[AI]')) s.className = 'ai'; s.textContent = l; log.appendChild(s); }
  while (log.childNodes.length > 3000) log.firstChild.remove();
  if (atEnd) log.scrollTop = log.scrollHeight;
}
$('tclear').onclick = () => { log.textContent = ''; };

function setRun(r) {
  const was = st.url; st = r;
  $('tstate').textContent = r.running ? `Dev server: running (${r.cmd})${r.url ? ' at ' + r.url : ''}` : 'Dev server: off';
  $('pstate').innerHTML = `<span class="dot${r.running ? ' up' : ''}"></span>${r.running ? 'Running' + (r.url ? '' : ', waiting for its address…') : 'Not running'}`;
  if (!$('pcmd').value || !r.running) $('pcmd').value = r.cmd || '';
  $('prevrow').style.display = r.url ? '' : 'none'; $('purl').textContent = r.url || '';
  if (r.url && r.url !== was && r.running) openPreview(); // first time the app is up: show it
}
async function openPreview() {
  if (!st.url) return;
  if (previewTab != null) { try { await chrome.tabs.update(previewTab, { url: st.url, active: true }); return; } catch { previewTab = null; } }
  const t = await chrome.tabs.create({ url: st.url, active: true }); previewTab = t.id;
}
chrome.tabs.onRemoved.addListener((id) => { if (id === previewTab) previewTab = null; });
$('pprev').onclick = openPreview;
$('prun').onclick = async () => {
  const r = await call('/run', { cmd: $('pcmd').value });
  if (!r.ok) { addLines('[' + await r.text() + ']'); document.querySelector('[data-v=term]').click(); return; }
  document.querySelector('[data-v=term]').click();
};
$('pstop').onclick = () => call('/stop', {});

async function paintProject() {
  if (!key) return;
  const i = await (await call('/info')).json().catch(() => null); if (!i) return;
  const s = i.server || {};
  $('ppath').textContent = s.repo || '-'; $('pbranch').textContent = s.branch ? `branch: ${s.branch}` : '';
  const ul = $('precent'); ul.textContent = '';
  const list = (s.recent || []).filter((d) => d !== s.repo);
  if (!list.length) { const li = document.createElement('li'); li.className = 'muted'; li.style.cursor = 'default'; li.textContent = 'None yet'; ul.appendChild(li); }
  for (const d of list) { const li = document.createElement('li'); li.textContent = d; li.title = 'Open this project'; li.onclick = () => call('/openproject', { dir: d }); ul.appendChild(li); }
}
$('popen').onclick = () => call('/pickfolder', {});

chrome.runtime.onMessage.addListener((m) => { if (m?.type === 'studio-mark-failed') { const b = $('mark'); b.textContent = 'Not on Chrome pages'; setTimeout(() => { b.textContent = 'Mark on page'; }, 2500); } });
$('mark').onclick = async () => { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); chrome.runtime.sendMessage({ type: 'studio-mark', tabId: t?.id }); };
