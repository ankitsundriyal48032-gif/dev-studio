// Each provider turns one user message into events: text, think, tool, toolDone, session, result.
// claude keeps one process per chat (fast, prompt cache reused). The others run one process per message and resume by session id.
import { spawn } from 'node:child_process';

const win = process.platform === 'win32';
const lines = (stream, onLine) => { let buf = ''; stream.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) > -1) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) onLine(l); } }); stream.on('end', () => buf.trim() && onLine(buf)); };
const json = (l) => { try { return JSON.parse(l); } catch { return null; } };
const quote = (s) => (win ? `"${String(s).replace(/"/g, '\\"')}"` : `'${String(s).replace(/'/g, `'\\''`)}'`);

// Claude Code: persistent stream-json process.
export function claudeParse(j, emit) {
  if (j.session_id) emit('session', { id: j.session_id });
  // for the settings sheet: what Claude Code reports about itself, and how full the context is
  if (j.type === 'system' && j.subtype === 'init') emit('meta', { info: { model: j.model, version: j.claude_code_version, permissionMode: j.permissionMode, tools: j.tools?.length ?? 0, mcp: (j.mcp_servers || []).map((m) => `${m.name} (${m.status})`) } });
  if (j.type === 'assistant' && j.message?.usage) { const u = j.message.usage; emit('meta', { ctx: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0) }); }
  if (j.type === 'result' && j.modelUsage) emit('meta', { window: Object.values(j.modelUsage)[0]?.contextWindow ?? null, cost: j.total_cost_usd ?? null });
  const ev = j.type === 'stream_event' && !j.parent_tool_use_id ? j.event : null; // only the main chat streams; a subagent's words come whole
  const parent = j.parent_tool_use_id || undefined;
  if (ev?.type === 'content_block_delta' && ev.delta?.type === 'text_delta') emit('text', { t: ev.delta.text });
  if (ev?.type === 'content_block_delta' && ev.delta?.type === 'thinking_delta') emit('think', { t: ev.delta.thinking });
  if (j.type === 'assistant') for (const b of j.message?.content || []) {
    if (b.type === 'tool_use') emit('tool', { id: b.id, name: b.name, input: b.input, parent });
    if (b.type === 'text' && parent && b.text) emit('subText', { parent, t: b.text }); }
  if (j.type === 'user') for (const b of j.message?.content || []) if (b.type === 'tool_result') emit('toolDone', { id: b.tool_use_id, error: !!b.is_error });
  if (j.type === 'result') emit('result', { text: j.result, secs: j.duration_ms ? Math.round(j.duration_ms / 1000) : null, cost: j.total_cost_usd ?? null, error: !!j.is_error });
}

// Gemini CLI: --output-format stream-json (init / message / tool_use / tool_result / result).
export function geminiParse(j, emit) {
  if (j.session_id) emit('session', { id: j.session_id });
  if (j.type === 'message' && j.role === 'assistant' && j.content) emit('text', { t: j.content });
  if (j.type === 'tool_use') emit('tool', { id: j.tool_id, name: j.tool_name, input: j.parameters || {} });
  if (j.type === 'tool_result') emit('toolDone', { id: j.tool_id, error: j.status === 'error' });
  if (j.type === 'result') emit('result', { secs: j.stats?.duration_ms ? Math.round(j.stats.duration_ms / 1000) : null, error: j.status === 'error' });
}

// Codex CLI: codex exec --json (thread.started / item.* / turn.completed).
export function codexParse(j, emit) {
  if (j.type === 'thread.started' && j.thread_id) emit('session', { id: j.thread_id });
  const it = j.item;
  if (j.type === 'item.completed' && it?.type === 'agent_message') emit('text', { t: it.text + '\n' });
  if (j.type === 'item.completed' && it?.type === 'reasoning') emit('think', { t: it.text });
  if (j.type === 'item.started' && it?.type === 'command_execution') emit('tool', { id: it.id, name: 'Bash', input: { command: it.command } });
  if (j.type === 'item.completed' && it?.type === 'command_execution') emit('toolDone', { id: it.id, error: it.exit_code ? true : false });
  if (j.type === 'item.completed' && it?.type === 'file_change') for (const c of it.changes || []) { emit('tool', { id: it.id + c.path, name: 'Edit', input: { file_path: c.path } }); emit('toolDone', { id: it.id + c.path }); }
  if (j.type === 'turn.completed') emit('result', {});
  if (j.type === 'turn.failed' || j.type === 'error') emit('result', { text: j.error?.message || j.message, error: true });
}

export const PROVIDERS = {
  claude: { models: ['sonnet', 'opus', 'haiku', 'fable'], efforts: ['low', 'medium', 'high', 'xhigh', 'max'], persistent: true, exe: 'claude' },
  gemini: { models: ['gemini-2.5-pro', 'gemini-2.5-flash'], exe: 'gemini' },
  codex: { models: ['', 'gpt-5-codex', 'gpt-5'], exe: 'codex' },
  cmd: { models: [] }, // any other tool (Open Design, aider, a local model...): --cmd "tool --flag {prompt}", plain text out
};

/** Start a provider session. Returns { send(textAndImages), stop() }. onEvent(type, data) receives the parsed events. */
export function session({ provider, cmd, cwd, model, effort, sessionId, rules, rulesFile, addDirs = [], env = {}, onEvent, onExit }) {
  env = { ...process.env, ...env };
  const p = PROVIDERS[provider];
  const emit = (t, d = {}) => onEvent(t, d);
  if (provider === 'claude') {
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
      '--permission-mode', 'acceptEdits', '--append-system-prompt-file', rulesFile,
      '--allowedTools', 'Read', 'Edit', 'Write', 'MultiEdit', 'Glob', 'Grep', 'Agent', 'Task', 'TodoWrite', 'TaskCreate', 'TaskUpdate', 'TaskList', 'Bash(npx tsc*)', 'Bash(npx vitest*)', 'Bash(npm test*)', 'Bash(npm install*)', 'Bash(npm i *)', 'Bash(npm run *)', 'Bash(npm create *)', 'Bash(npm init *)', 'Bash(npx create-*)', 'Bash(git diff*)', 'Bash(git status*)', 'Bash(git log*)', 'Bash(node *)'];
    if (model) args.push('--model', model);
    if (effort) args.push('--effort', effort);
    if (sessionId) args.push('--resume', sessionId);
    for (const d of addDirs) args.push('--add-dir', d); // extra read access, e.g. past transcripts
    const proc = spawn(process.env.CLAUDE_EXE || p.exe, args.map((a) => (win && /[\s()*]/.test(a) ? quote(a) : a)), { cwd, env, shell: win, windowsHide: true });
    lines(proc.stdout, (l) => { const j = json(l); if (j) claudeParse(j, emit); });
    proc.stderr.on('data', (d) => console.error('[claude]', String(d).slice(0, 300)));
    proc.on('close', (code) => onExit(code));
    return {
      send: (content) => proc.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n'),
      stop: () => proc.kill(),
    };
  }
  // one process per message
  let proc = null;
  return {
    send: (content) => {
      const text = content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'); // shortcut: images are only sent to claude; add file attachments for other CLIs when needed
      const prompt = `${rules}\n\n${text}`;
      // the prompt goes in on stdin: multi-line text survives every shell
      let args, parse = null, exe;
      if (provider === 'gemini') { exe = p.exe; parse = geminiParse; args = ['-p', 'Do-the-request-above.', '-o', 'stream-json', '--approval-mode', 'auto_edit']; if (model) args.push('-m', model); if (sessionId) args.push('--resume', sessionId); }
      else if (provider === 'codex') { exe = p.exe; parse = codexParse; args = sessionId ? ['exec', 'resume', sessionId, '--json', '--full-auto', '-'] : ['exec', '--json', '--full-auto', '-']; if (model) args.splice(1, 0, '-m', model); }
      else { exe = cmd.replace('{prompt}', quote(text.replace(/\s+/g, ' '))); args = []; }
      proc = spawn(exe, args, { cwd, env, shell: win || provider === 'cmd', windowsHide: true });
      proc.stdin.end(prompt);
      lines(proc.stdout, (l) => { if (!parse) return emit('text', { t: l + '\n' }); const j = json(l); if (j) parse(j, (t, d) => { if (t === 'session') sessionId = d.id; emit(t, d); }); });
      proc.stderr.on('data', (d) => console.error(`[${provider}]`, String(d).slice(0, 300)));
      const t0 = Date.now();
      proc.on('close', (code) => { emit('result', { secs: Math.round((Date.now() - t0) / 1000), error: code !== 0, final: true }); proc = null; });
    },
    stop: () => proc?.kill(),
  };
}
