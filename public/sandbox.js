// dev-studio sandbox: loads before the app. While ON (default), saves are held back and answered with a fake success:
// every PATCH/PUT/DELETE, and every POST except those matching config sandbox.allowPost (reads done with POST).
// Supabase: table writes on /rest/v1/<table>; functions /rest/v1/rpc/<name> only if listed in sandbox.rpcWrites (else treated as reads).
// Held-back edits are replayed onto later reads of the same rows, so the screen shows the change until "Reset sandbox".
(() => {
  const API = '/__studio';
  const TK = new URL(document.currentScript?.src || location.href, location.href).searchParams.get('t') || '';
  const KEY = 'studioSandbox';
  const on = () => localStorage.getItem(KEY) !== 'off';
  const store = () => JSON.parse(sessionStorage.getItem('studioSandboxEdits') || '[]');
  const keep = (x) => { const a = store(); a.push(x); sessionStorage.setItem('studioSandboxEdits', JSON.stringify(a)); window.dispatchEvent(new CustomEvent('studio-sandbox', { detail: a.length })); };
  let cfg = { rpcWrites: null, allowPost: [] };
  // shortcut: synchronous config load so the first request is already covered; fine on localhost only
  try { const x = new XMLHttpRequest(); x.open('GET', API + '/sandbox.json?t=' + TK, false); x.send(); cfg = { ...cfg, ...JSON.parse(x.responseText) }; } catch {}
  const writes = cfg.rpcWrites ? new Set(cfg.rpcWrites) : null;
  const allowPost = (cfg.allowPost || []).map((p) => new RegExp(p));
  const real = window.fetch.bind(window);
  const filters = (u) => { const f = {}; for (const [k, v] of u.searchParams) { const m = /^eq\.(.*)$/.exec(v); if (m) f[k] = m[1]; } return f; };
  const fake = (status, body) => new Response(body == null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'content-range': '0-0/*' } });
  const tell = (what) => { real(API + '/sandbox-log?t=' + TK, { method: 'POST', body: JSON.stringify({ page: location.pathname, what }) }).catch(() => {}); };

  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    const method = (init.method || (typeof input !== 'string' && input.method) || 'GET').toUpperCase();
    const rest = /\/rest\/v1\/(rpc\/)?([^/?]+)/.exec(url.pathname);
    if (!on() || url.pathname.startsWith(API) || /^(GET|HEAD|OPTIONS)$/.test(method) && !rest) return real(input, init);
    let body = init.body; try { body = typeof body === 'string' ? JSON.parse(body) : body; } catch {}
    // 1. write functions
    if (rest && rest[1] && method === 'POST' && (writes ? writes.has(rest[2]) : false)) {
      keep({ kind: 'rpc', name: rest[2], args: body }); tell(`function ${rest[2]}`); return fake(200, null);
    }
    // 2. table writes
    if (rest && !rest[1] && method !== 'GET' && method !== 'HEAD') {
      const table = rest[2], f = filters(url);
      keep({ kind: method, table, filter: f, body }); tell(`${method} ${table} ${JSON.stringify(f)}`);
      const rows = Array.isArray(body) ? body : body ? [{ ...f, ...body }] : [f];
      return fake(method === 'DELETE' ? 204 : 201, method === 'DELETE' ? null : rows);
    }
    // 3. gateway and email
    if (!rest && method !== 'GET' && method !== 'HEAD' && !allowPost.some((r) => r.test(url.href))) { keep({ kind: 'api', method, path: url.pathname, body }); tell(`${method} ${url.pathname}`); return fake(200, { ok: true, sandbox: true }); }
    const res = await real(input, init);
    // 4. reads of a table: replay held-back PATCH/DELETE on the same rows
    if (rest && !rest[1] && method === 'GET' && res.ok) {
      const edits = store().filter((e) => e.table === rest[2] && (e.kind === 'PATCH' || e.kind === 'DELETE'));
      if (!edits.length) return res;
      try {
        let data = await res.clone().json(); const single = !Array.isArray(data); let rows = single ? [data] : data;
        const match = (r, f) => Object.entries(f).every(([k, v]) => String(r[k]) === v);
        for (const e of edits) rows = e.kind === 'DELETE' ? rows.filter((r) => !match(r, e.filter)) : rows.map((r) => (match(r, e.filter) ? { ...r, ...e.body } : r));
        return new Response(JSON.stringify(single ? rows[0] : rows), { status: res.status, headers: res.headers });
      } catch { return res; }
    }
    return res;
  };
  // Keys typed inside dev-studio must never reach the app's shortcuts (k, ?, /, Esc...). Registered before the app loads,
  // in the capture phase on window, so it runs first. Enter is handed to Studio by a custom event.
  for (const t of ['keydown', 'keypress', 'keyup']) window.addEventListener(t, (e) => {
    if (!e.composedPath().some((n) => n.id === 'live-edit-root')) return;
    e.stopImmediatePropagation();
    if (t === 'keydown' && e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'h') { e.preventDefault(); window.dispatchEvent(new CustomEvent('studio-toggle')); return; }
    if (t === 'keydown' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); window.dispatchEvent(new CustomEvent('studio-enter')); }
  }, true);
  window.__studioSandbox = { on, count: () => store().length, reset: () => { sessionStorage.removeItem('studioSandboxEdits'); location.reload(); }, set: (v) => { localStorage.setItem(KEY, v ? 'on' : 'off'); location.reload(); } };
})();
