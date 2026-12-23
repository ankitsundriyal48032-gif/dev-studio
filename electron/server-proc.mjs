// The dev-studio server in its own process, so slow work (git on a big folder, the AI) never freezes the app window.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let server, opts;
async function boot() {
  const { startServer } = await import(pathToFileURL(path.join(ROOT, 'src', 'server.mjs')).href + `?v=${Date.now()}`);
  server = await startServer({ ...opts, onPickFolder: () => process.parentPort.postMessage({ pickFolder: true }), onOpenProject: (dir) => process.parentPort.postMessage({ openProject: dir }), onRestart: () => { server.close(); server.closeAllConnections?.(); setTimeout(boot, 300); } });
  process.parentPort.postMessage({ ready: true, token: server.token });
}
process.parentPort.on('message', (e) => {
  // quit: close properly, so the project's dev server (started by this server) stops too
  if (e.data?.quit) { try { server?.close(); server?.closeAllConnections?.(); } catch {} return setTimeout(() => process.exit(0), 800); }
  opts = e.data; boot().catch((err) => process.parentPort.postMessage({ error: err.message }));
});
