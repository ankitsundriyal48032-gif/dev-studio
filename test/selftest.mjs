// End-to-end self-test: a tiny app + a fake AI CLI. Proves: injection, a request runs, the edit is committed on a studio branch, the log is written, undo works.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { claudeParse, geminiParse, codexParse } from '../src/providers.mjs';
import { inject } from '../src/server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const collect = (parse, lines) => { const out = []; for (const l of lines) parse(l, (t, d) => out.push([t, d])); return out; };

// parsers
assert.deepEqual(collect(claudeParse, [{ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'hi' } } }]), [['text', { t: 'hi' }]]);
assert.equal(collect(geminiParse, [{ type: 'tool_use', tool_id: 't1', tool_name: 'replace', parameters: { file_path: 'a' } }])[0][1].name, 'replace');
assert.equal(collect(codexParse, [{ type: 'thread.started', thread_id: 'x' }])[0][1].id, 'x');
assert.match(inject('<html><head></head><body>x</body></html>'), /<head><script src="\/__studio\/sandbox\.js"><\/script><\/head><body>x<script src="\/__studio\/widget\.js" defer><\/script><\/body>/);

// a throwaway repo with a tiny app and a fake AI that edits index.html
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-studio-'));
const g = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();
fs.writeFileSync(path.join(dir, 'index.html'), '<html><head><title>t</title></head><body><h1>Hello</h1></body></html>');
const appPort = 4900 + Math.floor(Math.random() * 90), port = appPort + 1000;
fs.writeFileSync(path.join(dir, 'app.mjs'), `import http from 'node:http'; import fs from 'node:fs';
http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(fs.readFileSync('index.html')); }).listen(${appPort}, () => console.log('Local: http://localhost:${appPort}/'));`);
fs.writeFileSync(path.join(dir, 'fake-ai.mjs'), `import fs from 'node:fs'; let s=''; process.stdin.on('data',d=>s+=d).on('end',()=>{ fs.writeFileSync('index.html', fs.readFileSync('index.html','utf8').replace('Hello','Hello bigger')); console.log('Changed the heading in index.html'); });`);
g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('add', '.'); g('commit', '-qm', 'init');

const cli = spawn(process.execPath, [path.join(ROOT, 'bin/dev-studio.mjs'), '--repo', dir, '--run', 'node app.mjs', '--provider', 'cmd', '--cmd', 'node fake-ai.mjs', '--port', String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; cli.stdout.on('data', (d) => (log += d)); cli.stderr.on('data', (d) => (log += d));
const until = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn().catch(() => null); if (v) return v; await new Promise((r) => setTimeout(r, 200)); } throw new Error('timeout\n' + log); };
try {
  await until(async () => log.includes('dev-studio is ready'));
  const html = await (await fetch(`http://localhost:${port}/`)).text();
  assert.match(html, /__studio\/sandbox\.js/); assert.match(html, /__studio\/widget\.js/); assert.match(html, /Hello/);
  assert.equal((await fetch(`http://localhost:${port}/__studio/widget.js`)).status, 200);
  assert.equal(g('branch', '--show-current').startsWith('studio/'), true, 'left main for a studio branch');
  const { id } = await (await fetch(`http://localhost:${port}/__studio/send`, { method: 'POST', body: JSON.stringify({ text: 'make the heading bigger', page: '/' }) })).json();
  const chat = await until(async () => { const c = await (await fetch(`http://localhost:${port}/__studio/chat?id=${id}`)).json(); return c.events.find((e) => e.type === 'done') && c; });
  const done = chat.events.find((e) => e.type === 'done');
  assert.ok(done.commit, 'the edit was committed');
  assert.match(g('log', '-1', '--format=%s'), /^studio\(.+\): make the heading bigger/);
  assert.match(chat.events.filter((e) => e.type === 'text').map((e) => e.t).join(''), /Changed the heading/);
  assert.match(fs.readFileSync(path.join(dir, '.dev-studio/LOG.md'), 'utf8'), /make the heading bigger/);
  assert.equal(g('show', 'main:index.html').includes('bigger'), false, 'main untouched');
  assert.equal((await (await fetch(`http://localhost:${port}/__studio/changes`)).json()).length, 1, 'Changes lists the edit');
  await fetch(`http://localhost:${port}/__studio/undo`, { method: 'POST', body: JSON.stringify({ commit: done.commit }) });
  assert.equal(fs.readFileSync(path.join(dir, 'index.html'), 'utf8').includes('bigger'), false, 'undo reverted the edit');
  console.log('PASS: parsers, injection, studio branch, request -> edit -> commit -> log, main untouched, undo');
} finally { cli.kill(); }
