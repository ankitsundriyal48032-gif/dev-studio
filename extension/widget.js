// dev-studio: floating AI box over any web page (proxied local app, or any site in the AI browser). Styled after the Claude Code panel.
// Tabs = several chats working at once; History = every saved chat; Changes = each saved edit with Undo; Sandbox = saves held back.
(() => {
  // one box per page: the page's own copy and the extension's copy run in separate script worlds, so check the page itself
  if (window.__studio || document.getElementById('live-edit-root')) return; window.__studio = true;
  // API base = where this script came from (works same-origin behind the proxy, and on any site in the AI browser)
  const apiFrom = (src) => (src ? src.replace(/\/widget\.js(\?.*)?$/, '') : '/__studio');
  const API = new URL(apiFrom(document.currentScript?.src || window.__studioSrc || ''), location.href).href.replace(/\/$/, '');
  // the secret key arrives in this script's own URL (?t=); every call to the server carries it, so other sites cannot drive the AI
  const TK = new URL(document.currentScript?.src || window.__studioSrc || location.href, location.href).searchParams.get('t') || window.__studioToken || '';
  window.__studioToken = TK;
  // inside the extension, calls go through it: Chrome stops websites from talking to programs on this computer
  const relay = window.__studioRelay && typeof chrome !== 'undefined' && chrome.runtime?.id;
  // inside the dev-studio app, calls go straight to the app (no network, no website rules)
  const bridge = window.__studioBridge;
  const sf = (u, o = {}) => bridge ? bridge.api({ url: u, method: o.method || 'GET', body: o.body ?? null }).then((x) => new Response(x.text, { status: x.status, headers: { 'content-type': x.type || 'text/plain' } }))
    : !relay ? fetch(u, { ...o, headers: { ...(o.headers || {}), 'x-studio-token': TK } })
    : chrome.runtime.sendMessage({ type: 'studio-api', url: u, method: o.method || 'GET', body: o.body ?? null })
      .then((x) => { if (!x) throw new Error('dev-studio is not running'); return new Response(x.text, { status: x.status, headers: { 'content-type': x.type || 'text/plain' } }); });
  // live events: EventSource, or a stream relayed by the extension
  const events = (u) => { if (bridge) { const fns = {}; bridge.events(u, (ev, data) => (fns[ev] || []).forEach((f) => f({ data }))); return { addEventListener: (t, f) => (fns[t] = fns[t] || []).push(f) }; }
    if (!relay) return new EventSource(u); const fns = {}, port = chrome.runtime.connect({ name: 'studio-events' });
    port.onMessage.addListener((m) => (fns[m.event] || []).forEach((f) => f({ data: m.data }))); port.postMessage({ url: u });
    return { addEventListener: (t, f) => (fns[t] = fns[t] || []).push(f) }; };
  const SA = location.origin + location.pathname === API + '/'; // the chat in its own window: it keeps running when the app tab reloads
  // outside <body>: when docked, the body is shrunk and must not take the box with it
  const host = document.createElement('div'); host.id = 'live-edit-root'; document.documentElement.appendChild(host);
  if (SA) host.className = window.parent !== window ? 'sa framed' : 'sa';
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
  .title{font-weight:650;flex:none;font-size:13px;letter-spacing:.2px;margin-right:auto}
  .ib{border:0;background:none;color:#6B6860;cursor:pointer;font-size:12.5px;padding:4px 7px;border-radius:6px}.ib:hover,.ib.on{background:#EFECE4;color:#1F1E1D}
  .tabs{display:flex;gap:2px;padding:6px 8px 0;border-bottom:1px solid #ECE9E1;overflow-x:auto;scrollbar-width:none}
  .tab{display:flex;align-items:center;gap:5px;max-width:150px;font-size:12px;padding:5px 8px;border-radius:7px 7px 0 0;color:#6B6860;cursor:pointer;white-space:nowrap}
  .tab span{overflow:hidden;text-overflow:ellipsis}.tab.on{background:#fff;color:#1F1E1D;border:1px solid #ECE9E1;border-bottom-color:#fff;margin-bottom:-1px}
  .work{color:#B5654A;font-size:12.5px;margin:8px 2px;animation:p 1.4s infinite}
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
  .ai{margin:6px 0}.ai p{margin:0 0 8px}.ai ul,.ai ol{margin:0 0 8px;padding-left:20px}.ai li{margin:2px 0}.ai .h{font-weight:700;margin:10px 0 4px}:host(.framed) .ai code:hover{text-decoration:underline;cursor:pointer}.ai a{color:#B4572F}
  .pv{display:none;max-height:180px;overflow:auto;margin:0 0 6px;padding:6px 8px;border:1px dashed #DDD9CF;border-radius:10px;background:#fff;font-size:12.5px}
  .ai .tw{overflow-x:auto;margin:0 0 10px}.ai table{border-collapse:collapse;font-size:12.5px;width:100%}.ai th,.ai td{border:1px solid #E5E2DA;padding:5px 7px;text-align:left;vertical-align:top}.ai th{background:#F6F4EE;font-weight:600}.ai code{background:#EFECE4;padding:0 4px;border-radius:4px;font-family:ui-monospace,Consolas,monospace;font-size:12.5px}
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
  .queue{margin:0 0 6px}.qi{display:flex;align-items:center;gap:6px;font-size:12px;background:#F6E9DA;border-radius:8px;padding:4px 6px;margin-bottom:4px}.qi span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#7A5A2F}.qi .chip{padding:1px 7px}
  :host(.dock) .panel{left:auto!important;top:0!important;right:0!important;bottom:0!important;height:100vh!important;border-width:0 0 0 1px;border-radius:0;box-shadow:none}:host(.dock) .head{cursor:default}:host(.dock) .rz:not(.l){display:none}
  .panel.full{left:0!important;top:0!important;right:0!important;bottom:0!important;width:100vw!important;height:100vh!important;border-radius:0!important}.panel.full .rz{display:none}
  :host(.sa) .fab,:host(.sa) .sbx,:host(.sa) .tool-btn,:host(.sa) .rz,:host(.sa) [data-a=min],:host(.sa) [data-a=popout]{display:none!important}:host(.sa) .head{cursor:default}
  :host(.sa) .panel{left:0;top:0;right:0;bottom:0;width:auto;height:auto;border:0;border-radius:0;box-shadow:none}
  .ib.rf{display:none}:host(.sa) .ib.rf{display:inline-block}
  </style>
  <div class="sbx" title="Click to switch">Sandbox on: saves are not kept</div>
  <button class="fab">✳ dev-studio</button>
  <div class="panel">
    <div class="head"><button class="ib title" data-a="settings" title="Settings: model, context, server">✳ dev-studio ▾</button>
      <button class="ib" data-a="history" title="All chats">History</button><button class="ib" data-a="changes" title="Every saved edit, with undo">Changes</button><button class="ib" data-a="restart" title="Restart the dev-studio server so it runs its newest code. It waits until no chat is working; chats stay.">Restart</button>
      <button class="ib" data-a="full" title="Full-screen chat (Ctrl+Shift+F); again to go back">⤢</button><button class="ib" data-a="popout" title="Dock to the right side of this tab, or float again">⧉</button><button class="ib rf" data-a="refresh" title="Reload this chat window only">↻</button>
      <button class="ib" data-a="min" title="Hide">—</button></div>
    <div class="tabs"></div>
    <div class="body"></div>
    <div class="sheet"></div>
    <div class="foot">
      <div class="queue"></div><div class="picked"></div><div class="thumbs"></div><div class="pv ai" title="How your message reads"></div>
      <div class="box"><textarea placeholder="Ask the AI to change this page… (paste a screenshot with Ctrl+V)"></textarea>
        <div class="row"><button class="chip tool-btn" data-m="pick" title="Click elements on the page">⌖ Element</button><button class="chip tool-btn" data-m="box" title="Drag a box over an area">▭ Box</button><button class="chip tool-btn" data-m="pen" title="Draw or circle on the page">✎ Pen</button>
          <button class="chip mic" title="Speak">🎙</button>
          <select class="chip model"></select>
          <select class="chip effort"><option>low</option><option selected>medium</option><option>high</option></select>
          <span class="sp"></span><button class="go stop stopb" title="Stop" style="display:none;margin-right:4px">■</button><button class="go" title="Send (Enter)">↑</button></div></div>
    </div>
  </div>`;
  const $ = (s) => root.querySelector(s);
  const panel = $('.panel'), body = $('.body'), sheet = $('.sheet'), tabsEl = $('.tabs'), ta = $('textarea'), go = $('.go'), pickedEl = $('.picked'), thumbs = $('.thumbs');
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  // AI replies are Markdown: tables, lists, headings, code blocks, links, bold and code (no library on this page).
  const inl = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  // pasted HTML -> Markdown: tables, lists, bold, code, links, headings; everything else is its text
  const toMd = (html) => { const cell = (n) => walk(n).replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|').trim();
    const walk = (n) => { if (n.nodeType === 3) return n.nodeValue.replace(/\s+/g, ' '); if (n.nodeType !== 1) return ''; const t = n.tagName, kids = () => [...n.childNodes].map(walk).join('');
      if (/^(STYLE|SCRIPT|META)$/.test(t)) return '';
      if (t === 'TABLE') { const rows = [...n.querySelectorAll('tr')].map((r) => '| ' + [...r.children].map(cell).join(' | ') + ' |'); if (!rows.length) return '';
        const w = n.querySelector('tr').children.length; return '\n' + [rows[0], '|' + ' --- |'.repeat(w), ...rows.slice(1)].join('\n') + '\n'; }
      if (t === 'UL' || t === 'OL') return '\n' + [...n.children].filter((c) => c.tagName === 'LI').map((li, i) => `${t === 'OL' ? i + 1 + '.' : '-'} ${walk(li).trim()}`).join('\n') + '\n';
      if (t === 'B' || t === 'STRONG') { const s = kids().trim(); return s ? `**${s}**` : ''; }
      if (t === 'CODE') return '`' + n.textContent + '`';
      if (t === 'A' && /^https?:/.test(n.getAttribute('href') || '')) return `[${kids().trim()}](${n.getAttribute('href')})`;
      if (/^H\d$/.test(t)) return `\n## ${kids().trim()}\n`;
      if (t === 'BR') return '\n';
      if (/^(P|DIV|PRE|LI|SECTION|TR)$/.test(t)) return '\n' + kids() + '\n';
      return kids(); };
    return walk(new DOMParser().parseFromString(html, 'text/html').body).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(); };
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const md = (s) => { const L = s.split('\n'), out = []; let i = 0;
    while (i < L.length) { const l = L[i];
      if (/^```/.test(l)) { const b = []; for (i++; i < L.length && !/^```/.test(L[i]); i++) b.push(L[i]); i++; out.push(`<pre>${esc(b.join('\n'))}</pre>`); continue; }
      if (/^\s*\|/.test(l)) { const rows = []; for (; i < L.length && /^\s*\|/.test(L[i]); i++) rows.push(L[i]);
        const sep = rows.findIndex((r) => /^\s*\|?\s*:?-{2,}/.test(r)); const head = sep === 1 ? cells(rows[0]) : null;
        const body = rows.filter((_, k) => k !== sep && !(head && k === 0));
        out.push(`<div class="tw"><table>${head ? `<tr>${head.map((c) => `<th>${inl(c)}</th>`).join('')}</tr>` : ''}${body.map((r) => `<tr>${cells(r).map((c) => `<td>${inl(c)}</td>`).join('')}</tr>`).join('')}</table></div>`); continue; }
      const h = /^(#{1,4})\s+(.*)/.exec(l); if (h) { out.push(`<div class="h">${inl(h[2])}</div>`); i++; continue; }
      if (/^\s*([-*]|\d+\.)\s/.test(l)) { const ol = /^\s*\d+\./.test(l), it = [];
        for (; i < L.length && /^\s*([-*]|\d+\.)\s/.test(L[i]); i++) it.push(`<li>${inl(L[i].replace(/^\s*([-*]|\d+\.)\s/, ''))}</li>`);
        out.push(`<${ol ? 'ol' : 'ul'}>${it.join('')}</${ol ? 'ol' : 'ul'}>`); continue; }
      const p = []; for (; i < L.length && L[i].trim() && !/^(```|\s*\||#{1,4}\s|\s*([-*]|\d+\.)\s)/.test(L[i]); i++) p.push(inl(L[i]));
      if (p.length) out.push(`<p>${p.join('<br>')}</p>`); else i++; }
    return out.join(''); };
  const post = (p, o) => sf(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o || {}) });
  const scroll = () => (body.scrollTop = body.scrollHeight);
  // Inside VS Code (the chat in a frame): a file path in a reply opens that file there.
  const PATH = /^[\w.@-]+([\\/][\w.@ -]+)+\.\w+(:\d+)?$/;
  if (window.parent !== window) body.addEventListener('click', (e) => { const c = e.target.closest('code'); if (c && PATH.test(c.textContent.trim())) window.parent.postMessage({ studioOpen: c.textContent.trim() }, '*'); });

  // open / hide, drag
  // Docked: a full-height side panel in this tab; the page's body is narrowed (and made the frame for its own fixed pop-ups) so nothing hides under it.
  const docked = () => host.classList.contains('dock');
  const squeeze = () => { const w = docked() && panel.classList.contains('open') ? panel.getBoundingClientRect().width : 0;
    Object.assign(document.body.style, w ? { width: `calc(100vw - ${w}px)`, height: '100vh', overflow: 'auto', transform: 'translateZ(0)' } : { width: '', height: '', overflow: '', transform: '' }); };
  const dock = (v) => { host.classList.toggle('dock', v); localStorage.studioDock = v ? '1' : '';
    if (v) panel.style.width = (+localStorage.studioDockW || 440) + 'px'; else { panel.style.cssText = ''; try { if (localStorage.studioBox) fit(JSON.parse(localStorage.studioBox)); } catch {} }
    squeeze(); };
  const open = (v) => { panel.classList.toggle('open', v); $('.fab').style.display = v ? 'none' : 'block'; localStorage.liveEditOpen = v ? '1' : ''; squeeze(); };
  $('.fab').onclick = () => open(true); root.querySelector('[data-a=min]').onclick = () => open(false); open(SA || !!localStorage.liveEditOpen);
  // full-screen chat: fills the window; pressing again puts the box back exactly where and how big it was
  const full = () => { panel.classList.toggle('full'); root.querySelector('[data-a=full]').textContent = panel.classList.contains('full') ? '⤡' : '⤢'; if (!panel.classList.contains('open')) open(true); };
  root.querySelector('[data-a=full]').onclick = full;
  addEventListener('studio-full', full); // a page guard that keeps keys from the page (e.g. a dev-server sandbox) hands the shortcut over this way
  addEventListener('keydown', (e) => { if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'f' && !e.composedPath().includes(host)) { e.preventDefault(); e.stopImmediatePropagation(); full(); } }, true);
  root.querySelector('[data-a=popout]').onclick = () => dock(!docked());
  root.querySelector('[data-a=refresh]').onclick = () => location.reload();
  const restartB = root.querySelector('[data-a=restart]');
  restartB.onclick = async () => { const r = await post('/restart').catch(() => null);
    if (!r?.ok) return alert('The dev-studio server did not answer. Start it again with the dev-studio command.');
    const { waiting } = await r.json(); restartB.textContent = waiting.length ? `Restart after ${waiting.length} chat${waiting.length > 1 ? 's' : ''} finish` : 'Restarting…'; };
  // the window's page for the AI = the page last seen by the in-page box (standalone has no page of its own)
  const pageNow = () => location.href; // full address: the box runs on any site
  if (!SA) { let last = ''; const ping = () => { if (pageNow() !== last) { last = pageNow(); post('/page', { page: last }); } }; ping(); setInterval(ping, 1500); }
  $('.head').onmousedown = (e) => { if (SA || docked() || e.target.closest('button')) return; const r = panel.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const mv = (ev) => { panel.style.left = ev.clientX - dx + 'px'; panel.style.top = ev.clientY - dy + 'px'; panel.style.right = 'auto'; panel.style.bottom = 'auto'; };
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', () => { document.removeEventListener('mousemove', mv); keepBox(); }, { once: true }); };
  // Ctrl+Shift+H hides the whole box (button, panel, banner) and brings it back; remembered
  const hideAll = (v) => { host.style.display = v ? 'none' : ''; localStorage.studioHidden = v ? '1' : ''; };
  hideAll(!!localStorage.studioHidden); addEventListener('studio-toggle', () => hideAll(host.style.display !== 'none'));
  addEventListener('keydown', (e) => { if (e.ctrlKey && e.shiftKey && (e.key === 'H' || e.key === 'h')) { e.preventDefault(); hideAll(host.style.display !== 'none'); } }, true);
  // resize from any edge or corner; size and place are remembered
  const keepBox = () => { const r = panel.getBoundingClientRect(); if (docked()) { localStorage.studioDockW = Math.round(r.width); return squeeze(); } localStorage.studioBox = JSON.stringify([r.left, r.top, r.width, r.height]); };
  const fit = ([x, y, w, h]) => { w = Math.min(Math.max(w, 320), innerWidth - 16); h = Math.min(Math.max(h, 260), innerHeight - 16);
    x = Math.min(Math.max(x, 8), innerWidth - w - 8); y = Math.min(Math.max(y, 8), innerHeight - h - 8);
    Object.assign(panel.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', right: 'auto', bottom: 'auto' }); };
  try { if (!SA && localStorage.studioBox) fit(JSON.parse(localStorage.studioBox)); } catch {}
  addEventListener('resize', () => { if (!SA && !docked() && panel.style.width) fit([parseFloat(panel.style.left), parseFloat(panel.style.top), parseFloat(panel.style.width), parseFloat(panel.style.height)]); });
  for (const s of ['l', 't', 'tl', 'r', 'b', 'br']) { const g = document.createElement('div'); g.className = 'rz ' + s; panel.appendChild(g);
    g.onmousedown = (e) => { e.preventDefault(); const r0 = panel.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
      const mv = (ev) => { const dx = ev.clientX - x0, dy = ev.clientY - y0; let { left: x, top: y, width: w, height: h } = r0;
        if (s.includes('l')) { x += dx; w -= dx; } if (s.includes('r')) w += dx; if (s.includes('t')) { y += dy; h -= dy; } if (s.includes('b')) h += dy;
        fit([x, y, w, h]); squeeze(); };
      document.addEventListener('mousemove', mv); document.addEventListener('mouseup', () => { document.removeEventListener('mousemove', mv); keepBox(); }, { once: true }); }; }
  if (!SA && localStorage.studioDock) dock(true);

  // sandbox banner
  const sb = window.__studioSandbox; const sbx = $('.sbx');
  const paintSbx = (n = sb?.count() || 0) => { if (!sb) { sbx.style.display = 'none'; return; } const on = sb.on(); sbx.classList.toggle('off', !on);
    sbx.innerHTML = on ? `Sandbox on: saves are not kept${n ? ` · ${n} held back · <u data-r>reset</u>` : ''} · <u data-t>turn off</u>` : 'Sandbox OFF: saves go to the live database · <u data-t>turn on</u>'; };
  sbx.onclick = (e) => { if (e.target.dataset.r !== undefined && confirm('Forget the held-back saves? The page reloads; your dev-studio text is kept.')) return sb.reset();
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
  let chatsList = [], openTabs = window.__studioState ? window.__studioState.tabs : JSON.parse(localStorage.studioTabs || '[]'), cur = window.__studioState ? window.__studioState.cur : sessionStorage.studioCur || null; // per browser tab: a new tab starts a new chat, two tabs never share one by accident
  const views = new Map(); // chat id -> { el, aiEl, thinkEl, tools, busy }
  const saveTabs = () => { localStorage.studioTabs = JSON.stringify(openTabs); sessionStorage.studioCur = cur || ''; if (relay) chrome.runtime.sendMessage({ type: 'studio-state', tabs: openTabs, cur: cur || null }); };
  const view = (id) => { if (!views.has(id)) { const el = document.createElement('div'); views.set(id, { el, aiEl: null, thinkEl: null, tools: new Map(), busy: false }); } return views.get(id); };
  const toolLabel = (n, i) => { const f = (p) => String(p || '').split(/[\\/]/).slice(-2).join('/');
    return ({ Read: ['Read', f(i.file_path)], Edit: ['Edit', f(i.file_path)], MultiEdit: ['Edit', f(i.file_path)], Write: ['Write', f(i.file_path)], Grep: ['Search', i.pattern], Glob: ['Find', i.pattern], Bash: ['Run', i.command],
      Agent: ['Subagent', i.description], Task: ['Subagent', i.description], TodoWrite: ['Tasks', i.todos ? `${i.todos.filter((t) => t.status === 'completed').length} of ${i.todos.length} done` : ''] }[n] || [n, '']); };
  const diff = (i) => Array.isArray(i.todos) ? i.todos.map((t) => `${t.status === 'completed' ? '✓' : t.status === 'in_progress' ? '▸' : '○'} ${esc(t.content)}`).join('\n')
    : i.prompt && i.description ? esc(i.prompt.slice(0, 1500)) : i.old_string != null ? `<span class="del">${esc(i.old_string).replace(/^/gm, '- ')}</span><span class="add">${esc(i.new_string).replace(/^/gm, '+ ')}</span>` : esc(JSON.stringify(i, null, 1).slice(0, 1500));
  function apply(ev) {
    const v = view(ev.chat), el = v.el;
    const stick = ev.type === 'me' || body.scrollHeight - body.scrollTop - body.clientHeight < 80;
    if (ev.type === 'me') { const d = document.createElement('div'); d.className = 'me'; d.innerHTML = (ev.marks ? `<span class="pickchip">${ev.marks} mark${ev.marks > 1 ? 's' : ''}</span>` : '') + (ev.images ? `<span class="pickchip">${ev.images} image${ev.images > 1 ? 's' : ''}</span>` : '') + (ev.marks || ev.images ? '<br>' : '') + esc(ev.text); el.appendChild(d); v.aiEl = v.thinkEl = v.group = null; v.busy = true; }
    const group = () => { if (!v.group) { v.group = document.createElement('details'); v.group.className = 'steps'; v.group.innerHTML = '<summary></summary><div class="in"></div>'; v.group._n = 0; el.appendChild(v.group); } return v.group; };
    const count = (g) => { g._n++; g.querySelector('summary').textContent = g._n + (g._n > 1 ? ' steps' : ' step'); };
    if (ev.type === 'think') { if (!v.thinkEl) { const g = group(); v.thinkEl = document.createElement('details'); v.thinkEl.innerHTML = '<summary>Thinking</summary><pre></pre>'; g.querySelector('.in').appendChild(v.thinkEl); count(g); v.aiEl = null; } v.thinkEl.querySelector('pre').textContent += ev.t; }
    if (ev.type === 'text') { if (!v.aiEl) { v.aiEl = document.createElement('div'); v.aiEl.className = 'ai'; v.aiEl._raw = ''; el.appendChild(v.aiEl); v.thinkEl = null; v.group = null; } v.aiEl._raw += ev.t; v.aiEl.innerHTML = md(v.aiEl._raw); }
    // a subagent's steps and words go inside its own block (open while it works), not in the main list
    const sub = (id) => { const p = v.tools.get(id); if (!p) return null; let s = p.querySelector(':scope > .in'); if (!s) { s = document.createElement('div'); s.className = 'in'; p.appendChild(s); p.open = true; } return s; };
    if (ev.type === 'subText') { const s = sub(ev.parent); if (s) { const d = document.createElement('div'); d.className = 'ai'; d.innerHTML = md(ev.t); s.appendChild(d); } }
    if (ev.type === 'tool') { const [a, b] = toolLabel(ev.name, ev.input || {}); const d = document.createElement('details'); d.className = 'tool run';
      d.innerHTML = `<summary><b>${esc(a)}</b> ${esc(String(b).slice(0, 70))}</summary><pre>${diff(ev.input || {})}</pre>`;
      const s = ev.parent && sub(ev.parent); if (s) s.appendChild(d); else { const g = group(); g.querySelector('.in').appendChild(d); count(g); v.aiEl = v.thinkEl = null; }
      if (ev.name === 'TodoWrite') d.open = true; v.tools.set(ev.id, d); }
    if (ev.type === 'toolDone') { const d = v.tools.get(ev.id); if (d?.querySelector(':scope > .in')) d.open = false; }
    if (ev.type === 'toolDone') { const d = v.tools.get(ev.id); if (d) d.className = 'tool ' + (ev.error ? 'err' : 'ok'); }
    if (ev.type === 'done') { v.busy = !!ev.more; const m = document.createElement('div'); m.className = 'meta';
      m.innerHTML = [ev.commit ? `saved as ${ev.commit} · <a href="#" data-undo="${ev.commit}">undo</a>` : ev.error ? 'stopped' : 'no code change', ev.secs != null ? `${ev.secs}s` : '', ev.cost != null ? `$${ev.cost.toFixed(2)}` : ''].filter(Boolean).join(' · ');
      el.appendChild(m); v.aiEl = v.thinkEl = v.group = null; }
    if (ev.type === 'done' && !ev.more && !replaying && getQ(ev.chat).length) { const [p] = getQ(ev.chat).splice(0, 1); keepQ(ev.chat); v.busy = true; deliver(p); if (ev.chat === cur) paintQueue(); }
    // a clear "working" line at the bottom while the AI has not finished, so a slow reply never looks dead
    if (ev.type === 'me' && !replaying) { v.busy = true; v.t0 = Date.now(); }
    let wk = el.querySelector(':scope > .work');
    if (v.busy && !replaying) { if (!wk) { wk = document.createElement('div'); wk.className = 'work'; } wk.dataset.t0 = v.t0 || Date.now(); wk.textContent = `Working… ${Math.round((Date.now() - wk.dataset.t0) / 1000)}s`; el.appendChild(wk); } else wk?.remove();
    if (ev.chat === cur) { if (stick) scroll(); paintBusy(); }
  }
  setInterval(() => { for (const wk of root.querySelectorAll('.work')) wk.textContent = `Working… ${Math.round((Date.now() - wk.dataset.t0) / 1000)}s`; }, 1000);
  let replaying = false; // reopening a chat replays its old "done" events; they must not send the queue
  async function loadChat(id) { const r = await sf(API + '/chat?id=' + id); if (!r.ok) return false; const c = await r.json(); const v = view(id); v.el.innerHTML = ''; v.tools.clear(); v.aiEl = v.thinkEl = v.group = null; replaying = true; try { c.events.forEach(apply); } finally { replaying = false; } if (c.busy) { v.busy = true; v.t0 = Date.now(); apply({ type: 'busy', chat: id }); } /* opened while the AI still works: show it */ v.busy = c.busy; v.model = c.model; v.effort = c.effort; v.n = c.n || c.events.length;
    for (const ev of (v.held || []).splice(0)) if (!ev.n || ev.n > v.n) { v.n = ev.n || v.n; apply(ev); }
    return true; }
  async function show(id) {
    if (id && !openTabs.includes(id)) openTabs.push(id); cur = id; saveTabs();
    if (id && !view(id).loaded) { view(id).loaded = await loadChat(id); }
    body.innerHTML = ''; if (id) body.appendChild(view(id).el); else body.innerHTML = '<div class="empty">Mark the page (Element, Box or Pen), paste a screenshot,<br>then say what to change.<br>Each finished request is saved as one commit on a studio branch (Changes, undo).<br>Open more tabs to run several agents at once.</div>';
    if (id) { $('.model').value = view(id).model || $('.model').options[0]?.value || ''; $('.effort').value = view(id).effort || 'medium'; }
    loadDraft(); paintQueue(); sheet.classList.remove('show'); body.style.display = 'block'; root.querySelectorAll('.ib').forEach((b) => b.classList.remove('on')); paintTabs(); paintBusy(); scroll();
  }
  function paintTabs() {
    const title = (id) => chatsList.find((c) => c.id === id)?.title || 'New chat';
    openTabs = openTabs.filter((id) => chatsList.some((c) => c.id === id) || id === cur);
    tabsEl.innerHTML = openTabs.map((id) => `<div class="tab ${id === cur ? 'on' : ''}" data-id="${id}"><i class="${chatsList.find((c) => c.id === id)?.busy ? 'busy' : ''}"></i><span>${esc(title(id))}</span><b data-x title="Close tab">×</b></div>`).join('') + '<div class="tab" data-new title="New chat (runs alongside the others)">＋</div>';
    tabsEl.onclick = (e) => { const t = e.target.closest('.tab'); if (!t) return; if (t.dataset.new !== undefined) return show(null);
      if (e.target.dataset.x !== undefined) { openTabs = openTabs.filter((x) => x !== t.dataset.id); if (cur === t.dataset.id) cur = openTabs.at(-1) || null; saveTabs(); return show(cur); } show(t.dataset.id); };
  }
  const stopB = $('.stopb'); stopB.onclick = () => cur && post('/stop', { chat: cur });
  const paintBusy = () => { const b = cur && view(cur).busy; stopB.style.display = b ? '' : 'none'; go.title = b ? 'Queue this message; it goes when the AI finishes (Enter)' : 'Send (Enter)'; };

  // History and Changes sheets
  const openSheet = (which, html) => { const btn = root.querySelector(`[data-a=${which}]`); if (btn.classList.contains('on')) return show(cur);
    root.querySelectorAll('.ib').forEach((b) => b.classList.toggle('on', b === btn)); body.style.display = 'none'; sheet.innerHTML = html; sheet.classList.add('show'); };
  const histRows = (list) => list.map((c) => `<div class="item" data-id="${c.id}"><span class="t">${c.busy ? '● ' : ''}${esc(c.title)}</span><span class="w">${new Date(c.created).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span><b class="w" data-del title="Delete">×</b></div>`).join('') || '<div class="empty">No chats found.</div>';
  root.querySelector('[data-a=history]').onclick = () => { openSheet('history', `<h4>All chats (${chatsList.length})</h4><input class="find" placeholder="Search chats…" style="width:100%;margin:0 0 8px;padding:6px 9px;border:1px solid #DDD9CF;border-radius:8px;font-size:13px;outline:0"><div class="hl">${histRows(chatsList)}</div>`);
    const find = sheet.querySelector('.find'), hl = sheet.querySelector('.hl'); let t; find.focus();
    find.oninput = () => { clearTimeout(t); t = setTimeout(async () => { const q = find.value.trim(); hl.innerHTML = histRows(q ? await (await sf(API + '/chats?q=' + encodeURIComponent(q))).json() : chatsList); }, 200); };
    sheet.onclick = async (e) => { const it = e.target.closest('.item'); if (!it) return; if (e.target.dataset.del !== undefined) { if (confirm('Delete this chat? Its code changes stay.')) { await post('/delete', { chat: it.dataset.id }); it.remove(); } return; } show(it.dataset.id); }; };
  const paintChanges = (list) => openSheet('changes', `<h4>Saved edits on this studio branch (${list.length})</h4>` + (list.map((c) => `<div class="item"><span class="t" title="${esc(c.s)}">${esc(c.s.replace(/^studio\([^)]*\): /, ''))}</span><span class="w">${c.h} · ${c.when}</span><a href="#" class="w" data-undo="${c.h}">undo</a></div>`).join('') || '<div class="empty">No edits yet.</div>') + '<p class="w" style="font-size:11.5px;color:#9A968C;margin-top:12px">Full log: .dev-studio/LOG.md in your repo</p>');
  root.querySelector('[data-a=changes]').onclick = async () => paintChanges(await (await sf(API + '/changes')).json());
  // Settings: this chat's model, provider and context use, and the server (what the provider reports; nothing guessed)
  root.querySelector('[data-a=settings]').onclick = async () => {
    const r = await sf(API + '/info?id=' + (cur || '')).catch(() => null);
    if (!r?.ok) return openSheet('settings', '<h4>Settings</h4><div class="empty">The dev-studio server did not answer.</div>');
    const { chat: c, server: s } = await r.json(); const k = (n) => (n == null ? 'not known yet' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n));
    const row = (a, b) => `<div class="item"><span class="t">${esc(a)}</span><span class="w">${esc(String(b))}</span></div>`;
    const pct = c?.ctx && c?.window ? ` (${Math.round((c.ctx / c.window) * 100)}%)` : '';
    const pick = bridge?.pickFolder || s.canPick ? ' <a href="#" data-pickfolder>Change</a>' : '';
    openSheet('settings', `<h4>Folder the AI works in</h4><div class="item"><span class="t" title="${esc(s.repo || '')}">${esc(s.repo || '-')}</span><span class="w">${esc(s.branch || '')}${pick}</span></div>` + '<h4>This chat</h4>' + (c ? [
      row('Provider', s.provider), row('Model', c.info?.model || c.model), row('Effort', c.effort),
      row('Context used', `${k(c.ctx)} of ${k(c.window)} tokens${pct}`), row('Cost so far (this run)', c.cost != null ? '$' + c.cost.toFixed(2) : 'not known yet'),
      ...(s.provider === 'claude' ? [row('Claude Code version', c.info?.version || 'not known yet'), row('Edit permission', c.info?.permissionMode || 'not known yet'), row('Tools', c.info ? c.info.tools : 'not known yet'),
      row('Connected services (MCP)', c.info?.mcp.join(', ') || 'none')] : []), row('State', c.busy ? 'working' : c.running ? 'ready' : 'asleep (starts on next message)'), row('Session', c.sessionId || 'new'),
    ].join('') + '<p class="w" style="font-size:11.5px;color:#9A968C">Model and effort are changed at the bottom of the chat. Context and version fill in after the first reply since the server started.</p>' : '<div class="empty">Open or start a chat.</div>')
      + '<h4>dev-studio server</h4>' + [row('Code', s.stale ? 'OLD: changed since start, press Restart' : 'current'), row('Started', new Date(s.started).toLocaleString()),
        row('Node', s.node), row('Process', s.pid)].join(''));
    sheet.querySelector('[data-pickfolder]')?.addEventListener('click', async (e) => { e.preventDefault(); bridge?.pickFolder ? await bridge.pickFolder() : await sf(API + '/pickfolder', { method: 'POST' }); });
  };
  root.addEventListener('click', async (e) => { const h = e.target.dataset?.undo; if (!h) return; e.preventDefault(); if (!confirm(`Undo edit ${h}? A new commit reverses it and the page reloads.`)) return;
    const r = await (await post('/undo', { commit: h })).json(); if (/conflict|error/i.test(r.out)) alert('Could not undo cleanly:\n' + r.out.slice(0, 400)); });

  // images: paste or drop
  let images = [];
  const paintThumbs = () => { thumbs.innerHTML = images.map((s, i) => `<img src="${s}" data-i="${i}" title="Click to remove">`).join(''); thumbs.onclick = (e) => { if (e.target.dataset.i) { images.splice(+e.target.dataset.i, 1); paintThumbs(); } }; };
  const addFile = (f) => { if (!f?.type.startsWith('image/')) return; const r = new FileReader(); r.onload = () => { images.push(r.result); paintThumbs(); }; r.readAsDataURL(f); };
  ta.addEventListener('paste', (e) => { for (const it of e.clipboardData.items) if (it.type.startsWith('image/')) { addFile(it.getAsFile()); e.preventDefault(); }
    // a copied table, list or bold text arrives as Markdown (what the AI reads), not loose text; the preview above shows it drawn
    const h = e.defaultPrevented ? '' : e.clipboardData.getData('text/html');
    if (/<(table|ul|ol|b|strong|code|h\d)[\s>]/i.test(h)) { e.preventDefault(); ta.setRangeText(toMd(h), ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); } });
  panel.addEventListener('dragover', (e) => e.preventDefault()); panel.addEventListener('drop', (e) => { e.preventDefault(); [...e.dataTransfer.files].forEach(addFile); });

  // voice (browser speech recognition, English India)
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; let rec = null;
  $('.mic').onclick = () => { if (!SR) return alert('Voice needs Chrome or Edge.'); if (rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = navigator.language || 'en-US'; rec.interimResults = true; rec.continuous = true; const base = ta.value;
    rec.onresult = (e) => { ta.value = base + [...e.results].map((r) => r[0].transcript).join(' '); };
    rec.onend = () => { rec = null; $('.mic').classList.remove('on'); }; rec.start(); $('.mic').classList.add('on'); };

  // model / effort per chat
  const cfg = () => { if (!cur) return; view(cur).model = $('.model').value; view(cur).effort = $('.effort').value; post('/config', { chat: cur, model: $('.model').value, effort: $('.effort').value }); };
  $('.model').onchange = cfg; $('.effort').onchange = cfg;

  // Send while the AI is busy = the message waits in a queue above the box, with Edit and Send now; it goes by itself when it finishes.
  const queues = new Map(), queueEl = $('.queue');
  const getQ = (id) => { if (!queues.has(id)) { try { queues.set(id, JSON.parse(localStorage.getItem('studioQ:' + id) || '[]')); } catch { queues.set(id, []); } } return queues.get(id); };
  // shortcut: a queued pasted image can be too big to keep, so that queue then lives only until the window reloads
  const keepQ = (id) => { try { localStorage.setItem('studioQ:' + id, JSON.stringify(getQ(id))); } catch { /* storage full */ } };
  const paintQueue = () => { const q = cur ? getQ(cur) : []; queueEl.innerHTML = q.map((p, i) => `<div class="qi"><span title="${esc(p.text)}">Queued: ${esc(p.text)}</span><button class="chip" data-qe="${i}">Edit</button><button class="chip" data-qn="${i}">Send now</button></div>`).join('');
    queueEl.onclick = (e) => { const ed = e.target.dataset.qe, nw = e.target.dataset.qn; if (ed === undefined && nw === undefined) return; const [p] = getQ(cur).splice(+(ed ?? nw), 1); keepQ(cur); paintQueue();
      if (nw !== undefined) return deliver(p); ta.value = p.text; paintPv(); images = p.images || []; paintThumbs(); localStorage.setItem(draftKey(), ta.value); ta.focus(); }; };
  async function deliver(payload) {
    const r = await post('/send', payload).catch(() => null);
    // A refused or failed send is never dropped: it goes back to the front of the queue (or the box, for a new chat).
    if (!r?.ok) { if (payload.chat) { getQ(payload.chat).unshift(payload); keepQ(payload.chat); paintQueue(); } else { ta.value = payload.text; }
      return alert('Not sent: the dev-studio server did not take it' + (r ? ` (${r.status})` : ' (not running?)') + '. It is back in the queue; press Send now to try again.'); }
    const { id } = await r.json(); if (id !== cur) await show(id); // show() loads the chat, including the message just sent
  }
  async function send() {
    const text = ta.value.trim(); if (!text && !images.length) return;
    const payload = { chat: cur, text: text || '(see image)', model: $('.model').value, effort: $('.effort').value, page: SA ? (await (await sf(API + '/page')).text()) : pageNow(), images, screen: [innerWidth, innerHeight],
      marks: marks.map(({ kind, rect, els }) => ({ kind, rect: rect && { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) }, elements: els })) };
    localStorage.removeItem('studioDraft:' + (payload.chat || 'new')); ta.value = ''; paintPv(); images = []; paintThumbs(); marks = []; keepMarks(); chips(); redraw(); setMode(null);
    if (cur && view(cur).busy) { getQ(cur).push(payload); keepQ(cur); return paintQueue(); }
    await deliver(payload);
  }
  go.onclick = send; addEventListener('studio-enter', () => send());
  // without the sandbox script (extension on any site), keep typed keys away from the page's own shortcuts here
  for (const t of ['keydown', 'keypress', 'keyup']) { // a page guard loaded earlier (a dev-server sandbox) stops the event first, so keys are never handled twice
    const stop = (e) => { if (!e.composedPath().includes(host)) return; e.stopImmediatePropagation();
      if (t === 'keydown' && e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'h') { e.preventDefault(); hideAll(true); return; }
      if (t === 'keydown' && e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); full(); return; } // cursor in the box: handled here, the page-level shortcut skips it
      if (t === 'keydown' && e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.composedPath()[0] === ta) { e.preventDefault(); send(); } };
    addEventListener(t, stop, true); host.addEventListener(t, (e) => e.stopPropagation());
  }
  // the extension's toolbar icon shows / hides the box
  addEventListener('studio-show', (e) => { hideAll(!e.detail); if (e.detail) open(true); });
  // some sites rebuild the page: put the box back if it gets removed
  new MutationObserver(() => { if (!host.isConnected) (document.body || document.documentElement).appendChild(host); }).observe(document.documentElement, { childList: true, subtree: true });
  // keep the typed draft (per tab) through reloads and tab switches
  const draftKey = () => 'studioDraft:' + (cur || 'new');
  // preview of the draft, only when it holds a table, list or heading (plain sentences need none)
  const pv = $('.pv'); const paintPv = () => { const s = ta.value; const rich = /^\s*(\|.*\||[-*]\s|\d+\.\s|#{1,4}\s)/m.test(s); pv.innerHTML = rich ? md(s) : ''; pv.style.display = rich ? 'block' : 'none'; };
  ta.addEventListener('input', () => { localStorage.setItem(draftKey(), ta.value); paintPv(); });
  const loadDraft = () => { ta.value = localStorage.getItem(draftKey()) || ''; paintPv(); };

  // live events from the server (all chats; each goes to its own tab)
  const es = events(API + '/events?t=' + TK);
  let restarted = false;
  es.addEventListener('chats', (e) => { chatsList = JSON.parse(e.data); paintTabs(); if (restarted) { restarted = false; for (const id of openTabs) view(id).loaded = false; show(cur); } });
  // the server restarts (new code): the stream reconnects by itself; then each open chat is read again
  es.addEventListener('restart', () => { restarted = true; restartB.textContent = 'Restarting…'; setTimeout(() => (restartB.textContent = 'Restart'), 4000); });
  // live events: a chat not opened yet keeps them aside; once opened, only events after what it loaded are played (none lost, none twice)
  for (const t of ['me', 'think', 'text', 'tool', 'toolDone', 'subText', 'done']) es.addEventListener(t, (e) => { const ev = JSON.parse(e.data), v = view(ev.chat);
    if (!v.loaded) { (v.held = v.held || []).push(ev); return; }
    if (ev.n && v.n && ev.n <= v.n) return; if (ev.n) v.n = ev.n; apply(ev); });
  es.addEventListener('changes', () => { if (root.querySelector('[data-a=changes]').classList.contains('on')) root.querySelector('[data-a=changes]').click(), root.querySelector('[data-a=changes]').click(); });
  sf(API + '/info').then((r) => r.json()).then((i) => { const keep = $('.model').value;
    $('.model').innerHTML = i.models.map((m) => `<option value="${m}">${m || 'default'}</option>`).join('') || '<option value="">default</option>'; if (keep) $('.model').value = keep; else if (cur) $('.model').value = view(cur).model || $('.model').options[0]?.value || '';
    $('.effort').style.display = i.efforts ? '' : 'none';
    $('.fab').title = 'dev-studio · ' + i.provider; ta.placeholder = 'Ask ' + ({ claude: 'Claude', gemini: 'Gemini', codex: 'Codex' }[i.provider] || 'the AI') + ' to change this page… (paste a screenshot with Ctrl+V)';
  }).catch(() => {});
  show(cur && cur !== '' ? cur : null);
})();
