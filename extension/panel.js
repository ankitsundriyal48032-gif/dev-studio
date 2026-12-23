// Side panel: the dev-studio chat on every page (Chrome's own pages included). It shows the server's chat page;
// the tab you look at is reported to the server so the AI knows "this page".
const BASE = 'http://localhost:4820/__studio';
const chat = document.getElementById('chat'), off = document.getElementById('off');
let key = '';
async function load() {
  try {
    const k = (await (await fetch(BASE + '/key', { headers: { 'x-dev-studio-ext': '1' } })).text()).trim();
    if (k !== key) { key = k; chat.src = `${BASE}/?t=${k}`; } // a restarted server has a new key: reload the chat (typed text is kept as a draft)
    chat.style.display = ''; off.style.display = 'none';
  } catch { chat.style.display = 'none'; off.style.display = 'flex'; key = ''; }
}
off.onclick = load; load(); setInterval(load, 5000);
async function showTab() { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); document.getElementById('page').textContent = t ? (t.title || t.url) : ''; }
chrome.tabs.onActivated.addListener(showTab); chrome.tabs.onUpdated.addListener(showTab); showTab();
document.getElementById('mark').onclick = async () => { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); chrome.runtime.sendMessage({ type: 'studio-mark', tabId: t?.id }); };
