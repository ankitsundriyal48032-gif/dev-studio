// dev-studio: floating AI box over any local web app. Styled after the Claude Code panel.
// Tabs = several chats working at once; History = every saved chat; Changes = each saved edit with Undo; Sandbox = saves held back.
(() => {
  if (window.__studio) return; window.__studio = true;
  const API = '/__studio';
  const host = document.createElement('div'); host.id = 'live-edit-root'; document.body.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
  :host{all:initial}
  *{box-sizing:border-box;font-family:-apple-system,"Segoe UI",system-ui,sans-serif}
  .fab{position:fixed;right:20px;bottom:20px;z-index:2147483646;height:44px;padding:0 16px 0 14px;border-radius:22px;border:0;background:#D97757;color:#fff;font-size:14px;font-weight:600;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.18)}
  .fab .n{background:#fff;color:#D97757;border-radius:9px;padding:0 6px;margin-left:6px;font-size:12px}
  .sbx u{cursor:pointer}.sbx{cursor:default!important;position:fixed;left:50%;transform:translateX(-50%);top:8px;z-index:2147483646;font-size:12px;border-radius:14px;padding:4px 12px;background:#FFF4E5;color:#8A5300;border:1px solid #F3D19C;box-shadow:0 2px 8px rgba(0,0,0,.08);cursor:pointer}
  .sbx.off{background:#FDECEC;color:#9B1C1C;border-color:#F5B5B5}
  .rz{position:absolute;z-index:3}.rz.l{left:0;top:10px;bottom:10px;width:6px;cursor:ew-resize}.rz.t{top:0;left:10px;right:10px;height:5px;cursor:ns-resize}.rz.tl{left:0;top:0;width:12px;height:12px;cursor:nwse-resize}.rz.r{right:0;top:10px;bottom:10px;width:6px;cursor:ew-resize}.rz.b{bottom:0;left:10px;right:10px;height:5px;cursor:ns-resize}.rz.br{right:0;bottom:0;width:12px;height:12px;cursor:nwse-resize}
  .panel{position:fixed;right:20px;bottom:20px;z-index:2147483646;width:440px;height:min(680px,calc(100vh - 40px));background:#FAF9F5;color:#1F1E1D;border:1px solid #E5E2DA;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.16);display:none;flex-direction:column;overflow:hidden;font-size:13.5px;line-height:1.55}
  .panel.open{display:flex}
  .head{display:flex;align-items:center;gap:6px;padding:8px 10px 0;cursor:move;user-select:none}
  .title{font-weight:650;flex:1;font-size:13px;letter-spacing:.2px}
  .ib{border:0;background:none;color:#6B6860;cursor:pointer;font-size:12.5px;padding:4px 7px;border-radius:6px}.ib:hover,.ib.on{background:#EFECE4;color:#1F1E1D}
  .tabs{display:flex;gap:2px;padding:6px 8px 0;border-bottom:1px solid #ECE9E1;overflow-x:auto;scrollbar-width:none}
  .tab{display:flex;align-items:center;gap:5px;max-width:150px;font-size:12px;padding:5px 8px;border-radius:7px 7px 0 0;color:#6B6860;cursor:pointer;white-space:nowrap}
  .tab span{overflow:hidden;text-overflow:ellipsis}.tab.on{background:#fff;color:#1F1E1D;border:1px solid #ECE9E1;border-bottom-color:#fff;margin-bottom:-1px}
  .tab i{width:7px;height:7px;border-radius:50%;background:#C9C5BB;flex:none}.tab i.busy{background:#D97757;animation:p 1s infinite}@keyframes p{50%{opacity:.3}}
  .tab b{font-weight:400;color:#9A968C;padding:0 2px}.tab b:hover{color:#1F1E1D}
  .body{flex:1;overflow:auto;padding:12px 14px 6px;background:#fff}
  .sheet{display:none;flex:1;overflow:auto;padding:10px 14px;background:#fff}.sheet.show{display:block}
  .sheet h4{margin:4px 0 8px;font-size:12px;color:#6B6860;font-weight:600;text-transform:uppercase;letter-spacing:.5px}
  .item{display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:8px;cursor:pointer}.item:hover{background:#F5F3EE}
  .item .t{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.item .w{color:#9A968C;font-size:11.5px}
  .me{background:#F0EEE6;border-radius:10px;padding:8px 11px;margin:10px 0 10px 40px;white-space:pre-wrap}
  .me img{max-width:100%;border-radius:6px;margin-top:6px;display:block}
  .pickchip{display:inline-block;font-size:11.5px;color:#7A5A2F;background:#F6E9DA;border-radius:5px;padding:1px 6px;margin:0 3px 3px 0}
  .ai{margin:6px 0;white-space:pre-wrap}.ai code{background:#EFECE4;padding:0 4px;border-radius:4px;font-family:ui-monospace,Consolas,monospace;font-size:12.5px}
  details.steps>.in{padding-left:12px;border-left:2px solid #EDEAE3;margin:2px 0 6px 5px}details.steps>summary{color:#9A968C}details{margin:3px 0;color:#6B6860;font-size:12.5px}summary{cursor:pointer;list-style:none;padding:2px 0;outline:none}summary::-webkit-details-marker{display:none}
  summary:before{content:"›";display:inline-block;width:12px;transition:transform .15s}details[open] summary:before{transform:rotate(90deg)}
  .tool b{color:#1F1E1D;font-weight:600}.tool.ok summary:after{content:" ✓";color:#5C8A4E}.tool.err summary:after{content:" ✕";color:#B5453A}.tool.run summary:after{content:" …"}
  pre{white-space:pre-wrap;background:#F7F6F2;border-radius:6px;padding:6px 8px;margin:4px 0 4px 12px;max-height:200px;overflow:auto;font:12px ui-monospace,Consolas,monospace;color:#3D3B37}
  pre .del{color:#A3362C;background:#FBEAEA;display:block}pre .add{color:#2F6B2F;background:#EAF5E6;display:block}
  .meta{font-size:11.5px;color:#9A968C;margin:2px 0 12px}.meta a{color:#9A968C}
  .foot{border-top:1px solid #ECE9E1;padding:8px 10px 10px}
  .box{border:1px solid #DDD9CF;border-radius:12px;background:#fff;padding:6px 8px}.box:focus-within{border-color:#C9A58A}
  textarea{width:100%;border:0;outline:0;resize:none;font-size:13.5px;min-height:40px;max-height:160px;background:none;color:inherit}
  .row{display:flex;align-items:center;gap:5px;margin-top:4px;flex-wrap:wrap}.sp{flex:1}
  .chip{font-size:12px;border:1px solid #E5E2DA;background:#FAF9F5;color:#4A4842;border-radius:7px;padding:3px 8px;cursor:pointer}.chip.on{background:#F6E9DA;border-color:#E3C4A6;color:#7A5A2F}
  select.chip{appearance:none}
  .go{width:30px;height:30px;border-radius:8px;border:0;background:#D97757;color:#fff;cursor:pointer;font-size:15px}.go.stop{background:#1F1E1D}
  .picked{font-size:12px;color:#7A5A2F;margin:0 2px 6px;display:none}.picked.show{display:block}
  .thumbs{display:flex;gap:6px;margin-bottom:6px}.thumbs img{height:44px;border-radius:6px;border:1px solid #E5E2DA}
  .empty{color:#9A968C;text-align:center;margin-top:28%;font-size:13px;line-height:1.7}
  .mic.on{background:#FDECEC;border-color:#F5B5B5;color:#9B1C1C}
  </style>
  <div class="sbx" title="Click to switch">Sandbox on: saves are not kept</div>
  <button class="fab">✳ dev-studio</button>
  <div class="panel">
    <div class="head"><span class="title">✳ dev-studio</span>
      <button class="ib" data-a="history" title="All chats">History</button><button class="ib" data-a="changes" title="Every saved edit, with undo">Changes</button>
      <button class="ib" data-a="min" title="Hide">—</button></div>
    <div class="tabs"></div>
    <div class="body"></div>
    <div class="sheet"></div>
    <div class="foot">
      <div class="picked"></div><div class="thumbs"></div>
      <div class="box"><textarea placeholder="Ask the AI to change this page… (paste a screenshot with Ctrl+V)"></textarea>
        <div class="row"><button class="chip tool-btn" data-m="pick" title="Click elements on the page">⌖ Element</button><button class="chip tool-btn" data-m="box" title="Drag a box over an area">▭ Box</button><button class="chip tool-btn" data-m="pen" title="Draw or circle on the page">✎ Pen</button>
          <button class="chip mic" title="Speak">🎙</button>
          <select class="chip model"></select>
          <select class="chip effort"><option>low</option><option selected>medium</option><option>high</option></select>
          <span class="sp"></span><button class="go" title="Send (Enter)">↑</button></div></div>
    </div>
  </div>`;
  const $ = (s) => root.querySelector(s);
  const panel = $('.panel'), body = $('.body'), sheet = $('.sheet'), tabsEl = $('.tabs'), ta = $('textarea'), go = $('.go'), pickedEl = $('.picked'), thumbs = $('.thumbs');
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const md = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  const post = (p, o) => fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o || {}) });
  const scroll = () => (body.scrollTop = body.scrollHeight);

  // open / hide, drag
  const open = (v) => { panel.classList.toggle('open', v); $('.fab').style.display = v ? 'none' : 'block'; localStorage.liveEditOpen = v ? '1' : ''; };
  $('.fab').onclick = () => open(true); root.querySelector('[data-a=min]').onclick = () => open(false); open(!!localStorage.liveEditOpen);
  $('.head').onmousedown = (e) => { if (e.target.closest('button')) return; const r = panel.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const mv = (ev) => { panel.style.left = ev.clientX - dx + 'px'; panel.style.top = ev.clientY - dy + 'px'; panel.style.right = 'auto'; panel.style.bottom = 'auto'; };
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', () => { document.removeEventListener('mousemove', mv); keepBox(); }, { once: true }); };
  // Ctrl+Shift+H hides the whole box (button, panel, banner) and brings it back; remembered
  const hideAll = (v) => { host.style.display = v ? 'none' : ''; localStorage.studioHidden = v ? '1' : ''; };
  hideAll(!!localStorage.studioHidden); addEventListener('studio-toggle', () => hideAll(true));
  addEventListener('keydown', (e) => { if (e.ctrlKey && e.shiftKey && (e.key === 'H' || e.key === 'h')) { e.preventDefault(); hideAll(host.style.display !== 'none'); } }, true);
  // resize from any edge or corner; size and place are remembered
  const keepBox = () => { const r = panel.getBoundingClientRect(); localStorage.studioBox = JSON.stringify([r.left, r.top, r.width, r.height]); };
  const fit = ([x, y, w, h]) => { w = Math.min(Math.max(w, 320), innerWidth - 16); h = Math.min(Math.max(h, 260), innerHeight - 16);
    x = Math.min(Math.max(x, 8), innerWidth - w - 8); y = Math.min(Math.max(y, 8), innerHeight - h - 8);
    Object.assign(panel.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', right: 'auto', bottom: 'auto' }); };
  try { if (localStorage.studioBox) fit(JSON.parse(localStorage.studioBox)); } catch {}
  addEventListener('resize', () => { if (panel.style.width) fit([parseFloat(panel.style.left), parseFloat(panel.style.top), parseFloat(panel.style.width), parseFloat(panel.style.height)]); });
  for (const s of ['l', 't', 'tl', 'r', 'b', 'br']) { const g = document.createElement('div'); g.className = 'rz ' + s; panel.appendChild(g);
    g.onmousedown = (e) => { e.preventDefault(); const r0 = panel.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
      const mv = (ev) => { const dx = ev.clientX - x0, dy = ev.clientY - y0; let { left: x, top: y, width: w, height: h } = r0;
        if (s.includes('l')) { x += dx; w -= dx; } if (s.includes('r')) w += dx; if (s.includes('t')) { y += dy; h -= dy; } if (s.includes('b')) h += dy;
        fit([x, y, w, h]); };
      document.addEventListener('mousemove', mv); document.addEventListener('mouseup', () => { document.removeEventListener('mousemove', mv); keepBox(); }, { once: true }); }; }

  // sandbox banner
  const sb = window.__studioSandbox; const sbx = $('.sbx');
  const paintSbx = (n = sb?.count() || 0) => { if (!sb) { sbx.style.display = 'none'; return; } const on = sb.on(); sbx.classList.toggle('off', !on);
    sbx.innerHTML = on ? `Sandbox on: saves are not kept${n ? ` · ${n} held back · <u data-r>reset</u>` : ''} · <u data-t>turn off</u>` : 'Sandbox OFF: saves go to the live database · <u data-t>turn on</u>'; };
  sbx.onclick = (e) => { if (e.target.dataset.r !== undefined && confirm('Forget the held-back saves? The page reloads; your Studio text is kept.')) return sb.reset();
    if (e.target.dataset.t !== undefined && (sb.on() ? confirm('Turn the sandbox off? Saves will go to the LIVE database.') : true)) sb.set(!sb.on()); };
  addEventListener('studio-sandbox', (e) => paintSbx(e.detail)); paintSbx();

  // Pointing tools: Element (click), Box (drag a rectangle), Pen (draw freehand). Marks stay drawn until sent or cleared.
  const describe = (el) => ({ tag: el.tagName.toLowerCase(), components: comps(el), classes: String(el.className?.baseVal ?? el.className ?? '').slice(0, 120), text: (el.innerText || '').trim().slice(0, 160), testid: el.getAttribute('data-testid') || undefined });
  const comps = (el) => { const k = Object.keys(el).find((x) => x.startsWith('__reactFiber$')); const out = []; let f = k && el[k];
    while (f && out.length < 6) { const t = f.type; const n = typeof t === 'function' ? t.displayName || t.name : t && typeof t === 'object' ? t.displayName || t.render?.name : null; if (n && !out.includes(n) && /^[A-Z]/.test(n) && !/^(Motion|Presence|Animate|LayoutGroup|Suspense|Fragment|StrictMode|Router|Routes?|Outlet)|Provider$|Context$/.test(n)) out.push(n); f = f.return; } return out.reverse(); };
  const under = (x, y) => document.elementsFromPoint(x, y).find((e) => e !== host && e !== canvas && !e.contains(host) && e !== document.body && e !== document.documentElement);
  const canvas = document.createElement('canvas'); canvas.style.cssText = 'position:fixed;inset:0;z-index:2147483644;pointer-events:none';
  document.body.appendChild(canvas); const ctx = canvas.getContext('2d');
  const size = () => { canvas.width = innerWidth; canvas.height = innerHeight; redraw(); }; addEventListener('resize', () => size());
  const outline = document.createElement('div'); outline.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483645;border:2px solid #D97757;background:rgba(217,119,87,.08);border-radius:3px;display:none';
  document.body.appendChild(outline);
  let marks = [], mode = null, drag = null;
  function redraw() { ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.lineWidth = 3; ctx.strokeStyle = '#D97757'; ctx.fillStyle = 'rgba(217,119,87,.10)'; ctx.font = 'bold 12px Segoe UI';
    const all = drag ? [...marks, drag] : marks;
    all.forEach((m, i) => { const r = m.rect;
      if (m.kind === 'pen') { ctx.beginPath(); m.pts.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
      else if (r) { ctx.fillRect(r.x, r.y, r.w, r.h); ctx.strokeRect(r.x, r.y, r.w, r.h); }
      if (r && m !== drag) { ctx.fillStyle = '#D97757'; ctx.beginPath(); ctx.arc(r.x, r.y, 10, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(String(i + 1), r.x - 4, r.y + 4); ctx.fillStyle = 'rgba(217,119,87,.10)'; } }); }
  const bbox = (pts) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); const x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };
  const inside = (r) => { const seen = new Set(), out = []; for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const el = under(r.x + (r.w * i) / 4, r.y + (r.h * j) / 4); if (el && !seen.has(el)) { seen.add(el); out.push(describe(el)); } } return out.slice(0, 8); };
  const chips = () => { pickedEl.innerHTML = marks.map((m, i) => `<span class="pickchip">${i + 1} · ${m.kind} ${esc((m.els[0]?.components.slice(-1)[0] || m.els[0]?.tag || ''))}</span> `).join('') + (marks.length ? '<a href="#" style="color:#9A968C;font-size:12px">clear</a>' : '');
    pickedEl.classList.toggle('show', !!marks.length); const a = pickedEl.querySelector('a'); if (a) a.onclick = (e) => { e.preventDefault(); marks = []; keepMarks(); chips(); redraw(); }; };
  const marksKey = () => 'studioMarks:' + location.pathname;
  const keepMarks = () => sessionStorage.setItem(marksKey(), JSON.stringify(marks));
  const addMark = (m) => { marks.push(m); keepMarks(); chips(); redraw(); };
  try { marks = JSON.parse(sessionStorage.getItem(marksKey()) || '[]'); } catch { marks = []; }
  const setMode = (m) => { mode = mode === m ? null : m; root.querySelectorAll('.tool-btn').forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
    canvas.style.pointerEvents = mode === 'box' || mode === 'pen' ? 'auto' : 'none'; canvas.style.cursor = mode ? 'crosshair' : ''; outline.style.display = 'none'; };
  root.querySelectorAll('.tool-btn').forEach((b) => (b.onclick = () => setMode(b.dataset.m)));
  document.addEventListener('mouseover', (e) => { if (mode !== 'pick' || e.target === host) return; const r = e.target.getBoundingClientRect(); Object.assign(outline.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); }, true);
  document.addEventListener('click', (e) => { if (mode !== 'pick' || e.target === host) return; e.preventDefault(); e.stopPropagation(); const r = e.target.getBoundingClientRect();
    addMark({ kind: 'element', rect: { x: r.left, y: r.top, w: r.width, h: r.height }, els: [describe(e.target)] }); outline.style.display = 'none'; ta.focus(); }, true);
  canvas.addEventListener('mousedown', (e) => { drag = { kind: mode, pts: [[e.clientX, e.clientY]], rect: null }; });
  canvas.addEventListener('mousemove', (e) => { if (!drag) return; if (drag.kind === 'box') drag.pts[1] = [e.clientX, e.clientY]; else drag.pts.push([e.clientX, e.clientY]); drag.rect = bbox(drag.pts); redraw(); });
  canvas.addEventListener('mouseup', () => { if (!drag) return; const d = drag; drag = null; if (!d.rect || d.rect.w + d.rect.h < 8) return redraw();
    canvas.style.pointerEvents = 'none'; d.els = inside(d.rect); canvas.style.pointerEvents = 'auto'; addMark(d); ta.focus(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && mode) setMode(null); });
  size(); chips();

  // ---- chats: tabs (several agents at once), history, replay ----
  let chatsList = [], openTabs = JSON.parse(localStorage.studioTabs || '[]'), cur = localStorage.studioCur || null;
  const views = new Map(); // chat id -> { el, aiEl, thinkEl, tools, busy }
  const saveTabs = () => { localStorage.studioTabs = JSON.stringify(openTabs); localStorage.studioCur = cur || ''; };
  const view = (id) => { if (!views.has(id)) { const el = document.createElement('div'); views.set(id, { el, aiEl: null, thinkEl: null, tools: new Map(), busy: false }); } return views.get(id); };
  const toolLabel = (n, i) => { const f = (p) => String(p || '').split(/[\\/]/).slice(-2).join('/');
    return ({ Read: ['Read', f(i.file_path)], Edit: ['Edit', f(i.file_path)], MultiEdit: ['Edit', f(i.file_path)], Write: ['Write', f(i.file_path)], Grep: ['Search', i.pattern], Glob: ['Find', i.pattern], Bash: ['Run', i.command] }[n] || [n, '']); };
  const diff = (i) => i.old_string != null ? `<span class="del">${esc(i.old_string).replace(/^/gm, '- ')}</span><span class="add">${esc(i.new_string).replace(/^/gm, '+ ')}</span>` : esc(JSON.stringify(i, null, 1).slice(0, 1500));
  function apply(ev) {
    const v = view(ev.chat), el = v.el;
    const stick = ev.type === 'me' || body.scrollHeight - body.scrollTop - body.clientHeight < 80;
    if (ev.type === 'me') { const d = document.createElement('div'); d.className = 'me'; d.innerHTML = (ev.marks ? `<span class="pickchip">${ev.marks} mark${ev.marks > 1 ? 's' : ''}</span>` : '') + (ev.images ? `<span class="pickchip">${ev.images} image${ev.images > 1 ? 's' : ''}</span>` : '') + (ev.marks || ev.images ? '<br>' : '') + esc(ev.text); el.appendChild(d); v.aiEl = v.thinkEl = v.group = null; v.busy = true; }
    const group = () => { if (!v.group) { v.group = document.createElement('details'); v.group.className = 'steps'; v.group.innerHTML = '<summary></summary><div class="in"></div>'; v.group._n = 0; el.appendChild(v.group); } return v.group; };
    const count = (g) => { g._n++; g.querySelector('summary').textContent = g._n + (g._n > 1 ? ' steps' : ' step'); };
    if (ev.type === 'think') { if (!v.thinkEl) { const g = group(); v.thinkEl = document.createElement('details'); v.thinkEl.innerHTML = '<summary>Thinking</summary><pre></pre>'; g.querySelector('.in').appendChild(v.thinkEl); count(g); v.aiEl = null; } v.thinkEl.querySelector('pre').textContent += ev.t; }
    if (ev.type === 'text') { if (!v.aiEl) { v.aiEl = document.createElement('div'); v.aiEl.className = 'ai'; v.aiEl._raw = ''; el.appendChild(v.aiEl); v.thinkEl = null; v.group = null; } v.aiEl._raw += ev.t; v.aiEl.innerHTML = md(v.aiEl._raw); }
    if (ev.type === 'tool') { const [a, b] = toolLabel(ev.name, ev.input || {}); const d = document.createElement('details'); d.className = 'tool run';
      d.innerHTML = `<summary><b>${esc(a)}</b> ${esc(String(b).slice(0, 70))}</summary><pre>${diff(ev.input || {})}</pre>`; const g = group(); g.querySelector('.in').appendChild(d); count(g); v.tools.set(ev.id, d); v.aiEl = v.thinkEl = null; }
    if (ev.type === 'toolDone') { const d = v.tools.get(ev.id); if (d) d.className = 'tool ' + (ev.error ? 'err' : 'ok'); }
    if (ev.type === 'done') { v.busy = false; const m = document.createElement('div'); m.className = 'meta';
      m.innerHTML = [ev.commit ? `saved as ${ev.commit} · <a href="#" data-undo="${ev.commit}">undo</a>` : ev.error ? 'stopped' : 'no code change', ev.secs != null ? `${ev.secs}s` : '', ev.cost != null ? `$${ev.cost.toFixed(2)}` : ''].filter(Boolean).join(' · ');
      el.appendChild(m); v.aiEl = v.thinkEl = v.group = null; }
    if (ev.chat === cur) { if (stick) scroll(); paintBusy(); }
  }
  async function loadChat(id) { const r = await fetch(API + '/chat?id=' + id); if (!r.ok) return false; const c = await r.json(); const v = view(id); v.el.innerHTML = ''; v.tools.clear(); v.aiEl = v.thinkEl = v.group = null; c.events.forEach(apply); v.busy = c.busy; v.model = c.model; v.effort = c.effort; return true; }
  async function show(id) {
    if (id && !openTabs.includes(id)) openTabs.push(id); cur = id; saveTabs();
    if (id && !view(id).loaded) { view(id).loaded = await loadChat(id); }
    body.innerHTML = ''; if (id) body.appendChild(view(id).el); else body.innerHTML = '<div class="empty">Mark the page (Element, Box or Pen), paste a screenshot,<br>then say what to change.<br>Each finished request is saved as one commit on a studio branch (Changes, undo).<br>Open more tabs to run several agents at once.</div>';
    if (id) { $('.model').value = view(id).model || $('.model').options[0]?.value || ''; $('.effort').value = view(id).effort || 'medium'; }
    loadDraft(); sheet.classList.remove('show'); body.style.display = 'block'; root.querySelectorAll('.ib').forEach((b) => b.classList.remove('on')); paintTabs(); paintBusy(); scroll();
  }
  function paintTabs() {
    const title = (id) => chatsList.find((c) => c.id === id)?.title || 'New chat';
    openTabs = openTabs.filter((id) => chatsList.some((c) => c.id === id) || id === cur);
    tabsEl.innerHTML = openTabs.map((id) => `<div class="tab ${id === cur ? 'on' : ''}" data-id="${id}"><i class="${chatsList.find((c) => c.id === id)?.busy ? 'busy' : ''}"></i><span>${esc(title(id))}</span><b data-x title="Close tab">×</b></div>`).join('') + '<div class="tab" data-new title="New chat (runs alongside the others)">＋</div>';
    tabsEl.onclick = (e) => { const t = e.target.closest('.tab'); if (!t) return; if (t.dataset.new !== undefined) return show(null);
      if (e.target.dataset.x !== undefined) { openTabs = openTabs.filter((x) => x !== t.dataset.id); if (cur === t.dataset.id) cur = openTabs.at(-1) || null; saveTabs(); return show(cur); } show(t.dataset.id); };
  }
  const paintBusy = () => { const b = cur && view(cur).busy; go.classList.toggle('stop', !!b); go.textContent = b ? '■' : '↑'; go.title = b ? 'Stop' : 'Send (Enter)'; };

  // History and Changes sheets
  const openSheet = (which, html) => { const btn = root.querySelector(`[data-a=${which}]`); if (btn.classList.contains('on')) return show(cur);
    root.querySelectorAll('.ib').forEach((b) => b.classList.toggle('on', b === btn)); body.style.display = 'none'; sheet.innerHTML = html; sheet.classList.add('show'); };
  root.querySelector('[data-a=history]').onclick = () => { openSheet('history', `<h4>All chats (${chatsList.length})</h4>` + (chatsList.map((c) => `<div class="item" data-id="${c.id}"><span class="t">${c.busy ? '● ' : ''}${esc(c.title)}</span><span class="w">${new Date(c.created).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span><b class="w" data-del title="Delete">×</b></div>`).join('') || '<div class="empty">No chats yet.</div>'));
    sheet.onclick = async (e) => { const it = e.target.closest('.item'); if (!it) return; if (e.target.dataset.del !== undefined) { if (confirm('Delete this chat? Its code changes stay.')) { await post('/delete', { chat: it.dataset.id }); it.remove(); } return; } show(it.dataset.id); }; };
  const paintChanges = (list) => openSheet('changes', `<h4>Saved edits on this studio branch (${list.length})</h4>` + (list.map((c) => `<div class="item"><span class="t" title="${esc(c.s)}">${esc(c.s.replace(/^studio\([^)]*\): /, ''))}</span><span class="w">${c.h} · ${c.when}</span><a href="#" class="w" data-undo="${c.h}">undo</a></div>`).join('') || '<div class="empty">No edits yet.</div>') + '<p class="w" style="font-size:11.5px;color:#9A968C;margin-top:12px">Full log: .dev-studio/LOG.md in your repo</p>');
  root.querySelector('[data-a=changes]').onclick = async () => paintChanges(await (await fetch(API + '/changes')).json());
  root.addEventListener('click', async (e) => { const h = e.target.dataset?.undo; if (!h) return; e.preventDefault(); if (!confirm(`Undo edit ${h}? A new commit reverses it and the page reloads.`)) return;
    const r = await (await post('/undo', { commit: h })).json(); if (/conflict|error/i.test(r.out)) alert('Could not undo cleanly:\n' + r.out.slice(0, 400)); });

  // images: paste or drop
  let images = [];
  const paintThumbs = () => { thumbs.innerHTML = images.map((s, i) => `<img src="${s}" data-i="${i}" title="Click to remove">`).join(''); thumbs.onclick = (e) => { if (e.target.dataset.i) { images.splice(+e.target.dataset.i, 1); paintThumbs(); } }; };
  const addFile = (f) => { if (!f?.type.startsWith('image/')) return; const r = new FileReader(); r.onload = () => { images.push(r.result); paintThumbs(); }; r.readAsDataURL(f); };
  ta.addEventListener('paste', (e) => { for (const it of e.clipboardData.items) if (it.type.startsWith('image/')) { addFile(it.getAsFile()); e.preventDefault(); } });
  panel.addEventListener('dragover', (e) => e.preventDefault()); panel.addEventListener('drop', (e) => { e.preventDefault(); [...e.dataTransfer.files].forEach(addFile); });

  // voice (browser speech recognition, English India)
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; let rec = null;
  $('.mic').onclick = () => { if (!SR) return alert('Voice needs Chrome or Edge.'); if (rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = 'en-IN'; rec.interimResults = true; rec.continuous = true; const base = ta.value;
    rec.onresult = (e) => { ta.value = base + [...e.results].map((r) => r[0].transcript).join(' '); };
    rec.onend = () => { rec = null; $('.mic').classList.remove('on'); }; rec.start(); $('.mic').classList.add('on'); };

  // model / effort per chat
  const cfg = () => { if (!cur) return; view(cur).model = $('.model').value; view(cur).effort = $('.effort').value; post('/config', { chat: cur, model: $('.model').value, effort: $('.effort').value }); };
  $('.model').onchange = cfg; $('.effort').onchange = cfg;

  async function send() {
    if (cur && view(cur).busy) return post('/stop', { chat: cur });
    const text = ta.value.trim(); if (!text && !images.length) return;
    const payload = { chat: cur, text: text || '(see image)', model: $('.model').value, effort: $('.effort').value, page: location.pathname + location.search, images, screen: [innerWidth, innerHeight],
      marks: marks.map(({ kind, rect, els }) => ({ kind, rect: rect && { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) }, elements: els })) };
    const r = await post('/send', payload); if (!r.ok) return;
    const { id } = await r.json(); if (id !== cur) { view(id).loaded = true; await show(id); }
    localStorage.removeItem('studioDraft:' + (payload.chat || 'new')); ta.value = ''; images = []; paintThumbs(); marks = []; keepMarks(); chips(); redraw(); setMode(null);
  }
  go.onclick = send; addEventListener('studio-enter', () => send());
  // keep the typed draft (per tab) through reloads and tab switches
  const draftKey = () => 'studioDraft:' + (cur || 'new');
  ta.addEventListener('input', () => localStorage.setItem(draftKey(), ta.value));
  const loadDraft = () => { ta.value = localStorage.getItem(draftKey()) || ''; };

  // live events from the server (all chats; each goes to its own tab)
  const es = new EventSource(API + '/events');
  es.addEventListener('chats', (e) => { chatsList = JSON.parse(e.data); paintTabs(); });
  for (const t of ['me', 'think', 'text', 'tool', 'toolDone', 'done']) es.addEventListener(t, (e) => { const ev = JSON.parse(e.data); if (view(ev.chat).loaded) apply(ev); });
  es.addEventListener('changes', () => { if (root.querySelector('[data-a=changes]').classList.contains('on')) root.querySelector('[data-a=changes]').click(), root.querySelector('[data-a=changes]').click(); });
  fetch(API + '/info').then((r) => r.json()).then((i) => {
    $('.model').innerHTML = i.models.map((m) => `<option value="${m}">${m}</option>`).join('') || '<option value="">default</option>';
    $('.effort').style.display = i.efforts ? '' : 'none';
    for (const el of root.querySelectorAll('.fab')) el.title = 'dev-studio · ' + i.provider; ta.placeholder = 'Ask ' + ({ claude: 'Claude', gemini: 'Gemini', codex: 'Codex' }[i.provider] || 'the AI') + ' to change this page… (paste a screenshot with Ctrl+V)';
  }).catch(() => {});
  show(cur && cur !== '' ? cur : null);
})();
