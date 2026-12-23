// Toolbar icon: show or hide the dev-studio box on this tab. The tab keeps it while you move between pages.
// The box's code and the secret key come from the dev-studio server on this computer (only an extension may ask it for the key).
const PORT = 4820; // shortcut: fixed port; make it a setting if someone runs dev-studio on another port
const BASE = `http://localhost:${PORT}/__studio`;
let key = null;
const newKey = async () => (await (await fetch(BASE + '/key', { headers: { 'x-dev-studio-ext': '1' } })).text()).trim();

async function show(tabId, on) {
  // the key is asked for each time, so a restarted dev-studio still works; only an extension may ask for it
  if (on || !key) { const r = await fetch(BASE + '/key', { headers: { 'x-dev-studio-ext': '1' } }); if (!r.ok) throw new Error('dev-studio is not running'); key = (await r.text()).trim(); }
  const target = { tabId };
  await chrome.scripting.executeScript({ target, func: (src, token, state) => { window.__studioSrc = src; window.__studioToken = token; window.__studioRelay = true; window.__studioState = state;
    // a page whose dev server adds the dev-studio sandbox (holds back saves): give the box its banner and switch, read from the sandbox's own storage
    if (!window.__studioSandbox && performance.getEntriesByType('resource').some((r) => /\/sandbox\.js(\?|$)/.test(r.name) && r.responseStatus === 200)) window.__studioSandbox = { on: () => localStorage.getItem('studioSandbox') !== 'off',
      count: () => JSON.parse(sessionStorage.getItem('studioSandboxEdits') || '[]').length, reset: () => { sessionStorage.removeItem('studioSandboxEdits'); location.reload(); },
      set: (v) => { localStorage.setItem('studioSandbox', v ? 'on' : 'off'); location.reload(); } }; }, args: [`${BASE}/widget.js?t=${key}`, key, await state(tabId)] });
  if (on) await chrome.scripting.executeScript({ target, files: ['widget.js'] }); // runs once per page; widget.js skips itself if already there
  await chrome.scripting.executeScript({ target, func: (on) => window.dispatchEvent(new CustomEvent('studio-show', { detail: on })), args: [on] });
}

// the box's open chat tabs (shared by all sites) and each browser tab's current chat live here, not in a site's own storage,
// so opening another site in the same tab keeps the conversation
const state = async (tabId) => ({ tabs: (await chrome.storage.local.get('studioTabs')).studioTabs || [], cur: (await chrome.storage.session.get('cur' + tabId))['cur' + tabId] || null });
chrome.runtime.onMessage.addListener((m, sender) => {
  if (m?.type !== 'studio-state' || !sender.tab) return;
  chrome.storage.local.set({ studioTabs: m.tabs }); chrome.storage.session.set({ ['cur' + sender.tab.id]: m.cur || null });
});
const isOn = async (tabId) => (await chrome.storage.session.get(String(tabId)))[tabId] === true; // off by default: the chat lives in the side panel; "Mark on page" turns the box on for a tab
const setOn = (tabId, v) => chrome.storage.session.set({ [tabId]: v });
const badge = (tabId, on) => chrome.action.setBadgeText({ tabId, text: on ? 'on' : '' });

async function toggle(tab) {
  const on = !(await isOn(tab.id));
  try { await show(tab.id, on); await setOn(tab.id, on); badge(tab.id, on); }
  catch (e) { chrome.action.setBadgeText({ tabId: tab.id, text: '!' }); chrome.action.setTitle({ tabId: tab.id, title: 'dev-studio is not running on this computer, or this page cannot be changed (Chrome pages, the web store). Start it with: npx github:ankitsundriyal48032-gif/dev-studio' }); }
}
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
// the side panel gets the key from here (the same way the page box does), so both always agree
chrome.runtime.onMessage.addListener((m, _s, reply) => { if (m?.type !== 'studio-key') return; newKey().then((k) => { key = k; reply(k); }, () => reply('')); return true; });
chrome.runtime.onMessage.addListener((m) => { if (m?.type === 'studio-mark' && m.tabId) chrome.tabs.get(m.tabId).then(toggle).catch(() => {}); });
// tell the server which page the user is looking at, so "this page" in the chat means the active tab
const report = async () => { try { const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); if (!t || !/^https?:/.test(t.url || '')) return;
  if (!key) key = await newKey(); await fetch(BASE + '/page', { method: 'POST', headers: { 'x-studio-token': key, 'content-type': 'application/json' }, body: JSON.stringify({ page: `${t.title} (${t.url})` }) }); } catch {} };
chrome.tabs.onActivated.addListener(report); chrome.tabs.onUpdated.addListener((_id, i) => { if (i.status === 'complete') report(); });
chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  if (info.status === 'complete' && (await isOn(tabId))) { show(tabId, true).then(() => badge(tabId, true)).catch(() => {}); }
});
chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove(String(tabId)));

// the box's calls, relayed: only to this computer's dev-studio, with the key added here
const ours = (u) => u.startsWith(BASE + '/');
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m?.type !== 'studio-api' || !ours(m.url)) return;
  (async () => {
    // a restarted server has a new key: on a refusal, fetch the key again and retry once
    const call = () => fetch(m.url, { method: m.method, body: m.body, headers: { 'x-studio-token': key, 'content-type': 'application/json' } });
    if (!key) key = await newKey();
    let r = await call(); if (r.status === 403) { key = await newKey(); r = await call(); }
    return { status: r.status, type: r.headers.get('content-type'), text: await r.text() };
  })().then(reply, () => reply(null));
  return true;
});
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'studio-events') return;
  const stop = new AbortController();
  port.onDisconnect.addListener(() => stop.abort());
  port.onMessage.addListener(async ({ url }) => {
    if (!ours(url)) return port.disconnect();
    try {
      if (!key) key = await newKey();
      let r = await fetch(url, { signal: stop.signal, headers: { 'x-studio-token': key } });
      if (r.status === 403) { key = await newKey(); r = await fetch(url, { signal: stop.signal, headers: { 'x-studio-token': key } }); }
      const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
      for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i;
        while ((i = buf.indexOf('\n\n')) > -1) { const block = buf.slice(0, i); buf = buf.slice(i + 2);
          const ev = /^event: (.*)$/m.exec(block)?.[1] || 'message', data = /^data: (.*)$/m.exec(block)?.[1]; if (data != null) port.postMessage({ event: ev, data }); } }
    } catch {}
  });
});
