#!/usr/bin/env node
// Agent Office: a local server that finds your running coding agents and
// serves a living office floor for them. Node stdlib only, binds 127.0.0.1.
'use strict';

const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');

// ---------------------------------------------------------------- options
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
if (flag('--help') || flag('-h')) {
  console.log(`agentville [options]

  --port <n>             port to listen on (default 4800)
  --demo                 a synthetic crew instead of your real agents
  --no-actions           read-only: no attach, hire or saving
  --no-open              don't open the browser
  --protocol             print the optional STATUS block agents can write
  --install-autostart    run in the background and start at login
  --uninstall-autostart  undo --install-autostart
  --install-hooks        add Claude Code hooks for exact "needs you" alerts
  --uninstall-hooks      remove only Agentville's hooks`);
  process.exit(0);
}
if (flag('--protocol')) { console.log(PROTOCOL()); process.exit(0); }

const PORT = Number(opt('--port', process.env.AGENT_OFFICE_PORT || 4800));
const DEMO = flag('--demo');
const ACTIONS = !flag('--no-actions');
const HOME = os.homedir();
const IS_MAC = process.platform === 'darwin', IS_WIN = process.platform === 'win32', IS_LINUX = process.platform === 'linux';
const STATE_DIR = path.join(HOME, '.agent-office');
const PUBLIC = path.join(__dirname, 'public');
function readText(file) { try { return fs.readFileSync(file, 'utf8').trim(); } catch { return ''; } }
const STARTED = Date.now();
const { redact } = require('./bin/redact.js');

// ~/.agent-office is private to you (like ~/.claude): it holds prompts' folders,
// commands from hook records, and the login token.
function secureStateDir() {
  fs.mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
  if (IS_WIN) return;
  const fix = (dir) => {
    try { fs.chmodSync(dir, 0o700); } catch { }
    let names = []; try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch { }
    for (const d of names) {
      const f = path.join(dir, d.name);
      if (d.isDirectory()) fix(f); else if (d.isFile()) { try { fs.chmodSync(f, 0o600); } catch { } }
    }
  };
  fix(STATE_DIR);
}
secureStateDir();

// The login secret. Kept in a file only you can read, never put in the page:
// the browser trades it once for an HttpOnly cookie.
const TOKEN_FILE = path.join(STATE_DIR, 'token');
let TOKEN = null;
function getToken() {
  if (TOKEN) return TOKEN;
  const t = readText(TOKEN_FILE);
  if (/^[a-f0-9]{48}$/.test(t)) return (TOKEN = t);
  TOKEN = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(TOKEN_FILE, TOKEN, { mode: 0o600 });
  return TOKEN;
}
function sameSecret(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ---------------------------------------------------------------- helpers
function run(cmd, args, { cwd, timeout = 4000, env } = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd, timeout, maxBuffer: 8 << 20, env: env ? { ...process.env, ...env } : undefined }, (err, stdout, stderr) => {
      resolve({ ok: !err, code: err ? err.code : 0, out: String(stdout || ''), err: String(stderr || '') });
    });
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
// Atomic write that never loosens permissions: keeps an existing file's mode
// (0600 for new files) and writes through symlinks (dotfile setups).
function writeJSON(file, data) {
  let target = file, mode = 0o600;
  try { target = fs.realpathSync(file); mode = fs.statSync(target).mode & 0o777; } catch { }
  const tmp = target + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode });
  try { fs.chmodSync(tmp, mode); } catch { }
  fs.renameSync(tmp, target);
}
function parseClock(s) { // "1-02:03:04" | "02:03:04" | "03:04" | "0:01.23"
  if (!s) return 0;
  let days = 0;
  if (s.includes('-')) { const [d, rest] = s.split('-'); days = Number(d); s = rest; }
  const parts = s.split(':').map(Number);
  let secs = 0;
  for (const p of parts) secs = secs * 60 + p;
  return days * 86400 + secs;
}
function clip(s, n = 280) {
  if (!s) return '';
  s = String(s).replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

// ---------------------------------------------------------------- persistence
const PREFS_FILE = path.join(STATE_DIR, 'prefs.json');
const LAYOUT_FILE = path.join(STATE_DIR, 'layout.json');
let prefs = readJSON(PREFS_FILE, {});
prefs.names = prefs.names || {};
prefs.looks = prefs.looks || {};
prefs.aliases = prefs.aliases || {};
function savePrefs() { try { writeJSON(PREFS_FILE, prefs); } catch (e) { console.error('prefs save failed', e.message); } }

const NAME_POOL = ['Pete', 'Maya', 'Jonah', 'Priya', 'Leo', 'Sofia', 'Kai', 'Zara', 'Omar', 'Nina', 'Theo', 'Ivy',
  'Rafa', 'Mina', 'Gus', 'Luna', 'Ezra', 'Hana', 'Milo', 'Rosa', 'Felix', 'Ada', 'Sam', 'Noor', 'Iris', 'Otto', 'Jade', 'Remy'];

// ---------------------------------------------------------------- process discovery
const AGENT_RE = /(?:^|\/)(claude|codex|aider|gemini|opencode|goose|amp|cursor-agent|crush|qwen)(?:\.exe|\.EXE|\.cmd|\.js)?$/;
// split a command line, keeping "quoted paths with spaces" together; backslashes become slashes
function tokenize(command) {
  return (String(command).match(/"[^"]*"|\S+/g) || []).map((t) => t.replace(/^"|"$/g, '').replace(/\\/g, '/'));
}
const KIND_LABEL = { claude: 'Claude Code', codex: 'Codex', aider: 'Aider', gemini: 'Gemini CLI', opencode: 'opencode',
  goose: 'Goose', amp: 'Amp', 'cursor-agent': 'Cursor Agent', crush: 'Crush', qwen: 'Qwen Code' };

function agentKind(command) {
  const toks = tokenize(command);
  // native binary, or `node /path/to/bin/claude`
  for (const t of toks.slice(0, 2)) {
    const m = t.match(AGENT_RE);
    if (m) return m[1];
    if (/@anthropic-ai\/claude-code/.test(t)) return 'claude';
    if (/@openai\/codex/.test(t)) return 'codex';
  }
  return null;
}

async function listProcesses() {
  if (IS_WIN) {
    const ps = 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,SessionId,CreationDate,KernelModeTime,UserModeTime,Name,CommandLine | ConvertTo-Json -Compress';
    const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 15000 });
    return parseWinProcs(r.out, Date.now());
  }
  // macOS: -ax lists everyone's processes (-e would mean "show environment" there)
  const r = await run('ps', IS_MAC ? ['-axo', 'uid=,pid=,ppid=,tty=,etime=,time=,pcpu=,command='] : ['-eo', 'uid=,pid=,ppid=,tty=,etime=,time=,pcpu=,args=']);
  return parsePs(r.out);
}
function parsePs(out) {
  const procs = new Map();
  for (const line of out.split('\n')) {
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(.*)$/);
    if (!m) continue;
    procs.set(Number(m[2]), {
      uid: Number(m[1]), pid: Number(m[2]), ppid: Number(m[3]), tty: m[4] === '??' || m[4] === '?' ? null : m[4],
      age: parseClock(m[5]), cpu: parseClock(m[6]), pcpu: Number(m[7]), command: m[8],
    });
  }
  return procs;
}
// Windows: Win32_Process as JSON. CreationDate comes as "/Date(ms)/" (PowerShell 5) or ISO (7+).
function parseWinProcs(out, now) {
  const procs = new Map();
  let list;
  try { list = JSON.parse(out); } catch { return procs; }
  if (!Array.isArray(list)) list = list ? [list] : [];
  for (const p of list) {
    if (!p || !p.ProcessId) continue;
    const d = String(p.CreationDate || '');
    const ms = /Date\((\d+)/.test(d) ? Number(d.match(/Date\((\d+)/)[1]) : Date.parse(d);
    procs.set(p.ProcessId, {
      pid: p.ProcessId, ppid: p.ParentProcessId || 0, tty: null, session: p.SessionId,
      age: ms ? Math.max(0, (now - ms) / 1000) : 0,
      cpu: ((Number(p.KernelModeTime) || 0) + (Number(p.UserModeTime) || 0)) / 1e7,
      pcpu: 0, command: p.CommandLine || p.Name || '',
    });
  }
  return procs;
}

async function cwdsOf(pids) {
  if (!pids.length) return {};
  if (IS_LINUX) {
    const out = {};
    for (const pid of pids) { try { out[pid] = fs.readlinkSync(`/proc/${pid}/cwd`); } catch { } }
    return out;
  }
  if (IS_WIN) return {}; // Windows doesn't expose another process's folder; transcripts fill it in
  const r = await run('lsof', ['-a', '-d', 'cwd', '-p', pids.join(','), '-Fpn']);
  const out = {}; let cur = null;
  for (const line of r.out.split('\n')) {
    if (line[0] === 'p') cur = Number(line.slice(1));
    else if (line[0] === 'n' && cur) out[cur] = line.slice(1);
  }
  return out;
}

// Terminals and editors on Linux / Windows, by executable name
const HOST_EXES = {
  'gnome-terminal-server': 'GNOME Terminal', konsole: 'Konsole', kitty: 'kitty', alacritty: 'Alacritty', 'wezterm-gui': 'WezTerm',
  ghostty: 'Ghostty', xterm: 'xterm', tilix: 'Tilix', terminator: 'Terminator', 'xfce4-terminal': 'Xfce Terminal', 'mate-terminal': 'MATE Terminal',
  code: 'Visual Studio Code', 'code-insiders': 'Visual Studio Code - Insiders', cursor: 'Cursor', windsurf: 'Windsurf', codium: 'VSCodium',
  windowsterminal: 'Windows Terminal', 'openconsole': 'Windows Terminal', conhost: 'Console', alacritty_exe: 'Alacritty',
};
function exeName(command) {
  const t = tokenize(command)[0] || '';
  return path.posix.basename(t).replace(/\.exe$/i, '').toLowerCase();
}
function hostApp(procs, pid) {
  let p = procs.get(pid), hops = 0;
  while (p && hops++ < 40) {
    const m = p.command.match(/^(\/.*?\.app)\//);
    if (m) {
      const name = path.basename(m[1], '.app');
      return { name, bundle: m[1] };
    }
    if (p.pid !== pid) {
      const exe = exeName(p.command);
      if (HOST_EXES[exe]) return { name: HOST_EXES[exe], bundle: null, exe, pid: p.pid };
    }
    if (/^tmux|\/tmux( |$)/.test(p.command)) return { name: 'tmux', bundle: null };
    if (/sshd/.test(p.command)) return { name: 'ssh', bundle: null };
    p = procs.get(p.ppid);
  }
  return { name: 'unknown', bundle: null };
}

function isMine(p, procs) {
  if (IS_WIN) { const me = procs.get(process.pid); return !me || me.session === undefined || p.session === me.session; }
  return p.uid === undefined || p.uid === process.getuid();
}
// Attach only ever launches apps that you or the system own
function trustedBundle(bundle) {
  try { const st = fs.statSync(bundle); return st.uid === 0 || st.uid === process.getuid(); } catch { return false; }
}

function descendants(procs, pid) {
  const kids = [];
  const stack = [pid];
  while (stack.length) {
    const cur = stack.pop();
    for (const p of procs.values()) if (p.ppid === cur) { kids.push(p); stack.push(p.pid); }
  }
  return kids;
}

// ---------------------------------------------------------------- git + PR facts
const gitCache = new Map();
// Agents run in repos you may not trust. A repo's own config can make `git status`
// run a program (core.fsmonitor), so switch that off and never take index locks.
const SAFE_GIT = [['core.fsmonitor', 'false'], ['log.showSignature', 'false'], ['status.submoduleSummary', 'false'], ['diff.external', ''], ['core.pager', 'cat']];
// the same overrides as environment, so they also apply to git commands that gh runs
const SAFE_GIT_ENV = { GIT_CONFIG_COUNT: String(SAFE_GIT.length), GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' };
SAFE_GIT.forEach(([k, v], i) => { SAFE_GIT_ENV['GIT_CONFIG_KEY_' + i] = k; SAFE_GIT_ENV['GIT_CONFIG_VALUE_' + i] = v; });
function git(args, cwd) { return run('git', ['-c', 'core.fsmonitor=false', '--no-optional-locks', ...args], { cwd, env: SAFE_GIT_ENV }); }
// A repo can define clean/smudge filters in its own config, and `git status` runs them.
async function repoDefinesFilters(cwd) {
  const r = await git(['config', '--show-scope', '--get-regexp', '^filter\\.'], cwd);
  return r.out.split('\n').some((l) => /^(local|worktree)\s/.test(l));
}
async function gitFacts(cwd) {
  const hit = gitCache.get(cwd);
  if (hit && Date.now() - hit.at < 6000) return hit.v;
  let v = null;
  const top = await git(['rev-parse', '--show-toplevel'], cwd);
  if (top.ok) {
    const root = top.out.trim();
    const [br, st, last, def] = await Promise.all([
      git(['rev-parse', '--abbrev-ref', 'HEAD'], cwd),
      repoDefinesFilters(cwd).then((risky) => (risky ? { ok: false, out: '', risky } : git(['status', '--porcelain', '--ignore-submodules=all'], cwd))),
      git(['log', '-1', '--format=%s%x09%cr'], cwd),
      git(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], cwd),
    ]);
    const branch = br.out.trim() || null;
    const base = def.ok ? def.out.trim() : null;
    let ahead = 0;
    if (base && branch && `origin/${branch}` !== base) {
      const a = await git(['rev-list', '--count', `${base}..HEAD`], cwd);
      ahead = Number(a.out.trim()) || 0;
    }
    const [subject, when] = last.out.trim().split('\t');
    v = {
      repo: path.basename(root), root, branch,
      dirty: st.risky ? undefined : st.out.split('\n').filter(Boolean).length, // unknown when the repo defines its own filters
      untrustedFilters: st.risky || undefined,
      ahead, base: base ? base.replace(/^origin\//, '') : null,
      lastCommit: subject ? { subject: clip(subject, 120), when } : null,
    };
  }
  gitCache.set(cwd, { at: Date.now(), v });
  return v;
}

let ghAvailable = null;
const prCache = new Map();
function prFacts(cwd, branch) {
  // Returns cached PR info immediately and refreshes in the background.
  if (!branch || ['main', 'master', 'dev', 'develop', 'HEAD', 'trunk'].includes(branch)) return null;
  const key = cwd + '@' + branch;
  const hit = prCache.get(key);
  if (!hit || (Date.now() - hit.at > 60000 && !hit.loading)) {
    const entry = hit || { v: null };
    entry.loading = true; entry.at = entry.at || 0;
    prCache.set(key, entry);
    (async () => {
      if (ghAvailable === null) ghAvailable = (await run('gh', ['--version'])).ok;
      if (ghAvailable) {
        // the branch can come from a repo file: never let it look like an option
        if (!/^[\w./@+-]{1,200}$/.test(branch) || branch.startsWith('-')) { entry.at = Date.now(); entry.loading = false; return; }
        const r = await run('gh', ['pr', 'view', '--json', 'number,title,url,state,isDraft,reviewDecision,mergedAt,statusCheckRollup,reviews', '--', branch], { cwd, timeout: 10000, env: SAFE_GIT_ENV });
        entry.v = r.ok ? summarizePR(JSON.parse(r.out)) : null;
      }
      entry.at = Date.now(); entry.loading = false;
    })().catch(() => { entry.loading = false; entry.at = Date.now(); });
  }
  return prCache.get(key).v;
}

// CI checks and the latest reviews, boiled down for the office.
const OK_STATES = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED']);
const BAD_STATES = new Set(['FAILURE', 'ERROR', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE']);
function summarizePR(p) {
  const roll = Array.isArray(p.statusCheckRollup) ? p.statusCheckRollup : [];
  let checks = null;
  if (roll.length) {
    checks = { passed: 0, failed: 0, pending: 0, failing: [] };
    for (const c of roll) {
      const st = String(c.conclusion || c.state || c.status || '').toUpperCase();
      if (OK_STATES.has(st)) checks.passed++;
      else if (BAD_STATES.has(st)) { checks.failed++; checks.failing.push(c.name || c.context || 'check'); }
      else checks.pending++;
    }
    checks.state = checks.failed ? 'failing' : checks.pending ? 'pending' : 'passing';
  }
  const reviews = (Array.isArray(p.reviews) ? p.reviews : []).filter((r) => r.body || r.state !== 'COMMENTED').slice(-3)
    .map((r) => ({ author: r.author && r.author.login, state: r.state, body: clip(r.body, 180), at: r.submittedAt }));
  return { number: p.number, title: p.title, url: p.url, state: p.state, isDraft: p.isDraft, reviewDecision: p.reviewDecision, mergedAt: p.mergedAt, checks, reviews };
}

// ---------------------------------------------------------------- transcripts
async function tailLines(file, bytes) {
  const fh = await fsp.open(file, 'r');
  try {
    const { size } = await fh.stat();
    const start = Math.max(0, size - bytes);
    const buf = Buffer.alloc(size - start);
    await fh.read(buf, 0, buf.length, start);
    const lines = buf.toString('utf8').split('\n');
    if (start > 0) lines.shift();
    return lines.filter(Boolean);
  } finally { await fh.close(); }
}
function parseLines(lines) {
  const out = [];
  for (const l of lines) { try { out.push(JSON.parse(l)); } catch { /* partial */ } }
  return out;
}

function describeTool(name, input) {
  input = input || {};
  const f = (p) => p ? path.basename(String(p)) : '';
  switch (name) {
    case 'Bash': return `▶ ${clip(input.command || input.description, 90)}`;
    case 'Edit': case 'MultiEdit': return `✏️ Editing ${f(input.file_path)}`;
    case 'Write': return `📝 Writing ${f(input.file_path)}`;
    case 'Read': return `📖 Reading ${f(input.file_path)}`;
    case 'Grep': return `🔎 Searching for "${clip(input.pattern, 40)}"`;
    case 'Glob': return `🗂️ Looking for ${clip(input.pattern, 40)}`;
    case 'WebFetch': case 'WebSearch': return `🌐 ${clip(input.query || input.url, 70)}`;
    case 'Task': case 'Agent': return `🤝 Delegating: ${clip(input.description || input.prompt, 70)}`;
    case 'TodoWrite': return '🗒️ Updating the todo list';
    case 'AskUserQuestion': return '❓ Asking you a question';
    case 'ExitPlanMode': return '📋 Proposing a plan';
    default: return `🔧 ${name}`;
  }
}
const LONG_TOOLS = new Set(['Task', 'Agent', 'WebFetch', 'WebSearch', 'Workflow']);

function userText(content) {
  if (typeof content === 'string') return content.startsWith('<') ? null : content;
  if (Array.isArray(content)) {
    const t = content.filter((c) => c.type === 'text' && c.text && !c.text.startsWith('<')).map((c) => c.text).join(' ');
    return t || null;
  }
  return null;
}

const transcriptCache = new Map();
async function parseClaudeTranscript(file) {
  const st = await fsp.stat(file);
  const hit = transcriptCache.get(file);
  if (hit && hit.mtime === st.mtimeMs) return hit.v;
  let entries = parseLines(await tailLines(file, 400 << 10)).filter((e) => (e.type === 'user' || e.type === 'assistant') && !e.isSidechain);
  let task = null;
  const findTask = (list) => { for (let i = list.length - 1; i >= 0; i--) { const e = list[i]; if (e.type === 'user') { const t = userText(e.message && e.message.content); if (t) return { text: t, at: e.timestamp }; } } return null; };
  task = findTask(entries);
  if (!task && st.size > 400 << 10) task = findTask(parseLines(await tailLines(file, 6 << 20)).filter((e) => e.type === 'user' && !e.isSidechain));

  const last = entries[entries.length - 1];
  let lastAction = null, lastSaid = null, pending = null, turn = 'unknown', model = null;
  const answered = new Set();
  for (const e of entries) {
    const c = e.message && e.message.content;
    if (e.type === 'user' && Array.isArray(c)) for (const b of c) if (b.type === 'tool_result') answered.add(b.tool_use_id);
  }
  let lastTool = null;
  for (const e of entries) {
    if (e.type !== 'assistant') continue;
    model = (e.message && e.message.model) || model;
    for (const b of (e.message.content || [])) {
      if (b.type === 'tool_use') {
        lastAction = { text: describeTool(b.name, b.input), at: e.timestamp };
        lastTool = { id: b.id, name: b.name, input: b.input, at: e.timestamp, text: lastAction.text };
      } else if (b.type === 'text' && b.text) lastSaid = { text: clip(b.text, 400), at: e.timestamp };
    }
  }
  if (lastTool && !answered.has(lastTool.id)) pending = lastTool;
  if (last) {
    const sr = last.type === 'assistant' && last.message && last.message.stop_reason;
    if (last.type === 'assistant' && sr === 'end_turn') turn = 'done';
    else if (last.type === 'assistant' && sr === null && !pending) turn = 'running';
    else turn = 'running';
    if (last.type === 'user' && Array.isArray(last.message.content) && last.message.content.some((b) => b.type === 'text' && /\[Request interrupted/.test(b.text || ''))) turn = 'done';
  }
  const v = {
    sessionId: (last && last.sessionId) || path.basename(file, '.jsonl'),
    task, lastAction, lastSaid, pending, turn, model, mtime: st.mtimeMs, birth: st.birthtimeMs,
    branchHint: last && last.gitBranch,
  };
  transcriptCache.set(file, { mtime: st.mtimeMs, v });
  return v;
}

// The folder is unknown (Windows can't tell us): take the newest sessions in any
// project and read the folder from the transcript itself.
async function claudeRecentTranscripts(count) {
  const root = path.join(HOME, '.claude', 'projects');
  let dirs; try { dirs = await fsp.readdir(root); } catch { return []; }
  const all = [];
  for (const d of dirs) {
    let files; try { files = await fsp.readdir(path.join(root, d)); } catch { continue; }
    for (const f of files) {
      if (!f.endsWith('.jsonl')) continue;
      try { const st = await fsp.stat(path.join(root, d, f)); if (Date.now() - st.mtimeMs < 2 * 86400000) all.push({ file: path.join(root, d, f), mtime: st.mtimeMs, birth: st.birthtimeMs }); } catch { }
    }
  }
  all.sort((a, b) => b.mtime - a.mtime);
  const out = all.slice(0, count);
  for (const t of out) t.cwd = await transcriptCwd(t.file);
  return out.filter((t) => t.cwd);
}
async function transcriptCwd(file) {
  try {
    const fh = await fsp.open(file, 'r'); const buf = Buffer.alloc(65536);
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0); await fh.close();
    for (const line of buf.toString('utf8', 0, bytesRead).split('\n')) {
      try { const o = JSON.parse(line); if (o && typeof o.cwd === 'string') return o.cwd; } catch { }
    }
  } catch { }
  return null;
}
async function claudeTranscriptsFor(cwd, count) {
  if (!cwd) return claudeRecentTranscripts(count);
  const dir = path.join(HOME, '.claude', 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  let files;
  try { files = await fsp.readdir(dir); } catch { return []; }
  const stats = [];
  for (const f of files) {
    if (!f.endsWith('.jsonl')) continue;
    try { const s = await fsp.stat(path.join(dir, f)); stats.push({ file: path.join(dir, f), mtime: s.mtimeMs, birth: s.birthtimeMs }); } catch { }
  }
  stats.sort((a, b) => b.mtime - a.mtime);
  return stats.slice(0, count);
}

// Codex: ~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl, first line holds cwd.
const codexMetaCache = new Map();
async function codexTranscriptsFor(cwd, count) {
  const base = path.join(HOME, '.codex', 'sessions');
  const found = [];
  for (let d = 0; d < 4; d++) {
    const day = new Date(Date.now() - d * 86400000);
    const dir = path.join(base, String(day.getFullYear()), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0'));
    let files; try { files = await fsp.readdir(dir); } catch { continue; }
    for (const f of files) {
      if (!f.endsWith('.jsonl')) continue;
      const file = path.join(dir, f);
      let meta = codexMetaCache.get(file);
      if (meta === undefined) {
        meta = null;
        try {
          const fh = await fsp.open(file, 'r'); const buf = Buffer.alloc(16384);
          const { bytesRead } = await fh.read(buf, 0, buf.length, 0); await fh.close();
          const first = buf.toString('utf8', 0, bytesRead).split('\n')[0];
          const o = JSON.parse(first); meta = o.payload && o.payload.cwd;
        } catch { }
        codexMetaCache.set(file, meta);
      }
      if (cwd === null ? !!meta : meta === cwd) { const s = await fsp.stat(file); found.push({ file, mtime: s.mtimeMs, birth: s.birthtimeMs, cwd: meta }); }
    }
  }
  found.sort((a, b) => b.mtime - a.mtime);
  return found.slice(0, count);
}

async function parseCodexTranscript(file) {
  const st = await fsp.stat(file);
  const hit = transcriptCache.get(file);
  if (hit && hit.mtime === st.mtimeMs) return hit.v;
  const entries = parseLines(await tailLines(file, 1 << 20));
  let task = null, lastAction = null, lastSaid = null, pending = null, turn = 'unknown', model = null, sessionId = null;
  for (const e of entries) {
    const p = e.payload || {};
    if (e.type === 'session_meta') sessionId = p.id;
    if (e.type === 'turn_context' && p.model) model = p.model;
    if (e.type === 'event_msg') {
      if (p.type === 'user_message' && p.message) task = { text: p.message, at: e.timestamp };
      else if (p.type === 'agent_message' && p.message) lastSaid = { text: clip(p.message, 400), at: e.timestamp };
      else if (p.type === 'task_started') { turn = 'running'; pending = null; }
      else if (p.type === 'task_complete' || p.type === 'turn_aborted') { turn = 'done'; pending = null; }
      else if (/approval_request/.test(p.type || '')) pending = { name: 'approval', text: '🔐 ' + clip(p.command ? [].concat(p.command).join(' ') : p.reason || 'Needs approval', 90), at: e.timestamp, approval: true };
      else if (/^(exec_command_end|patch_apply_end)$/.test(p.type || '')) pending = null;
    }
    if (e.type === 'response_item' && /call$/.test(p.type || '') && p.name) {
      let arg = p.arguments || p.input || '';
      const m = String(arg).match(/cmd\s*[:=]\s*\\?"([^"\\]{1,120})/) || String(arg).match(/"command"\s*:\s*\[?"([^"]{1,120})/);
      lastAction = { text: m ? `▶ ${clip(m[1], 90)}` : `🔧 ${p.name}`, at: e.timestamp };
    }
  }
  const v = { sessionId: sessionId || path.basename(file), task, lastAction, lastSaid, pending, turn, model, mtime: st.mtimeMs, birth: st.birthtimeMs };
  transcriptCache.set(file, { mtime: st.mtimeMs, v });
  return v;
}

// Read a small regular file from a repo you may not trust: no symlinks (could point
// at /dev/zero), no FIFOs (would hang), at most `max` bytes.
async function readSmallFile(file, max) {
  let fh;
  try {
    const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0);
    fh = await fsp.open(file, flags);
    const st = await fh.stat();
    if (!st.isFile() || st.size > max) return null;
    const buf = Buffer.alloc(st.size);
    const { bytesRead } = await fh.read(buf, 0, st.size, 0);
    return buf.toString('utf8', 0, bytesRead);
  } catch { return null; } finally { if (fh) await fh.close().catch(() => {}); }
}

// Optional self-reported STATUS block (OUTBOX.md / AGENT_STATUS.md)
async function statusBlock(cwd) {
  for (const f of ['AGENT_STATUS.md', 'OUTBOX.md', '.agent-office/status.md']) {
    const text = await readSmallFile(path.join(cwd, f), 65536);
    if (text === null) continue;
    const lines = text.split('\n');
    const idx = lines.map((l) => l.trim()).lastIndexOf('STATUS');
    if (idx < 0) continue;
    const out = {};
    for (const l of lines.slice(idx + 1)) {
      const m = l.match(/^\s*([a-z_]+)\s*:\s*(.*)$/i);
      if (!m) { if (l.trim()) break; continue; }
      out[m[1].toLowerCase()] = m[2].trim();
    }
    const meaningful = (v) => v && !/^(none|null|no|n\/a|-|false)$/i.test(v);
    return {
      file: f,
      branch: out.branch || null,
      ready_for_pr: /^true$/i.test(out.ready_for_pr || ''),
      done: /^true$/i.test(out.done || ''),
      blockers: meaningful(out.blockers) ? out.blockers : null,
      decision: meaningful(out.decision_needed) ? out.decision_needed : null,
      task: meaningful(out.task) ? out.task : null,
      next: meaningful(out.next) ? out.next : null,
    };
  }
  return null;
}

// ---------------------------------------------------------------- Claude Code hooks
const SESSIONS_DIR = path.join(STATE_DIR, 'sessions');
const CLAUDE_SETTINGS = path.join(HOME, '.claude', 'settings.json');
const HOOK_MARK = 'agentville-hook';
const HOOK_EVENTS = [['SessionStart'], ['UserPromptSubmit'], ['PreToolUse', '*'], ['PostToolUse', '*'], ['PermissionRequest', '*'], ['Notification'], ['Stop'], ['SessionEnd']];

function hookState(sessionId) {
  if (!sessionId) return null;
  try {
    const rec = JSON.parse(fs.readFileSync(path.join(SESSIONS_DIR, String(sessionId).replace(/[^\w-]/g, '') + '.json'), 'utf8'));
    return rec && rec.last ? rec : null;
  } catch { return null; }
}
// a fresh session has no transcript yet: find its hook record by folder instead
function hookStateByCwd(cwd, ageSec) {
  if (!cwd) return null;
  const since = Date.now() - (ageSec + 5) * 1000;
  let best = null;
  try {
    for (const n of fs.readdirSync(SESSIONS_DIR)) {
      if (!n.endsWith('.json')) continue;
      try {
        const rec = JSON.parse(fs.readFileSync(path.join(SESSIONS_DIR, n), 'utf8'));
        if (rec && rec.last && rec.cwd === cwd && rec.last.at >= since && (!best || rec.last.at > best.last.at)) best = rec;
      } catch { }
    }
  } catch { }
  return best;
}
function hooksInstalled() {
  const st = readJSON(CLAUDE_SETTINGS, {});
  return JSON.stringify(st.hooks || {}).includes(HOOK_MARK);
}
function stripOurHooks(st) {
  for (const ev of Object.keys(st.hooks || {})) {
    st.hooks[ev] = (st.hooks[ev] || []).map((g) => ({ ...g, hooks: (g.hooks || []).filter((h) => !String(h.command || '').includes(HOOK_MARK)) })).filter((g) => g.hooks.length);
    if (!st.hooks[ev].length) delete st.hooks[ev];
  }
  if (st.hooks && !Object.keys(st.hooks).length) delete st.hooks;
  return st;
}
function installHooks() {
  fs.mkdirSync(path.dirname(CLAUDE_SETTINGS), { recursive: true });
  const exists = fs.existsSync(CLAUDE_SETTINGS);
  let st;
  try { st = exists ? JSON.parse(fs.readFileSync(CLAUDE_SETTINGS, 'utf8')) : {}; } catch { console.error(`  ${CLAUDE_SETTINGS} is not valid JSON; fix it first.`); process.exit(1); }
  if (exists) { const bak = `${CLAUDE_SETTINGS}.agentville-bak-${Date.now()}`; fs.copyFileSync(CLAUDE_SETTINGS, bak); try { fs.chmodSync(bak, 0o600); } catch { } console.log(`  backup: ${bak}`); }
  stripOurHooks(st);
  st.hooks = st.hooks || {};
  const command = `"${process.execPath}" "${path.join(__dirname, 'bin', 'hook.js')}" # ${HOOK_MARK}`;
  for (const [ev, matcher] of HOOK_EVENTS) {
    const group = { hooks: [{ type: 'command', command, timeout: 5 }] };
    if (matcher) group.matcher = matcher;
    (st.hooks[ev] = st.hooks[ev] || []).push(group);
  }
  writeJSON(CLAUDE_SETTINGS, st);
  console.log(`  ✓ Claude Code hooks installed in ${CLAUDE_SETTINGS}\n    New and restarted Claude sessions now report exact status to Agentville.`);
}
function uninstallHooks() {
  if (!fs.existsSync(CLAUDE_SETTINGS)) { console.log('  nothing to remove'); return; }
  const st = stripOurHooks(readJSON(CLAUDE_SETTINGS, {}));
  writeJSON(CLAUDE_SETTINGS, st);
  console.log(`  ✓ Agentville hooks removed from ${CLAUDE_SETTINGS}`);
}

// Turn the latest hook events into an exact status.
function hookVerdict(rec) {
  const L = rec.last, H = rec.history || [];
  const req = H.find((e) => e.event === 'PermissionRequest' || e.event === 'PreToolUse');
  const what = req ? `${req.tool || ''}${req.detail ? ' — ' + req.detail : ''}`.trim() : '';
  if (L.event === 'PermissionRequest' || (L.event === 'Notification' && (L.type === 'permission_prompt' || (!L.type && /permission/i.test(L.message || ''))))) {
    return { blocked: `Waiting for your permission${what ? ': ' + what : ''}`, at: L.at };
  }
  if (L.event === 'Notification' && L.type === 'elicitation_dialog') return { blocked: 'Asking you a question — answer in the terminal', at: L.at };
  if (L.event === 'PreToolUse' && L.tool === 'AskUserQuestion') return { blocked: 'Asking you a question — answer in the terminal', at: L.at };
  if (L.event === 'PreToolUse' && L.tool === 'ExitPlanMode') return { blocked: 'Waiting for you to approve a plan', at: L.at };
  if (L.event === 'Stop' || (L.event === 'Notification' && L.type === 'idle_prompt') || L.event === 'SessionStart') return { done: true, at: L.at };
  if (L.event === 'UserPromptSubmit' || L.event === 'PreToolUse' || L.event === 'PostToolUse') return { working: true, at: L.at };
  return null;
}

// ---------------------------------------------------------------- state assembly
const cpuHistory = new Map(); // pid -> [{t, cpu}]
let lastState = null, building = null;

async function buildState() {
  const now = Date.now();
  const procs = await listProcesses();
  const candidates = [];
  for (const p of procs.values()) {
    if (p.pid === process.pid) continue;
    const kind = agentKind(p.command);
    if (!kind) continue;
    if (!isMine(p, procs)) continue; // other people's processes on a shared machine are not your agents
    if (/\s(mcp|--version|-v|update|doctor)(\s|$)/.test(p.command)) continue;
    candidates.push({ ...p, kind });
  }
  // drop agents whose ancestor is also an agent (helpers / subagents)
  const candSet = new Set(candidates.map((c) => c.pid));
  const agents = candidates.filter((c) => {
    let q = procs.get(c.ppid), hops = 0;
    while (q && hops++ < 40) { if (candSet.has(q.pid)) return false; q = procs.get(q.ppid); }
    return true;
  });
  const cwds = await cwdsOf(agents.map((a) => a.pid));

  // map transcripts: agents sharing a cwd+kind get the N most recent sessions
  const groups = {};
  for (const a of agents) { a.cwd = cwds[a.pid] || null; const k = a.kind + '|' + a.cwd; (groups[k] = groups[k] || []).push(a); }
  for (const list of Object.values(groups)) {
    const a0 = list[0];
    if (!a0.cwd && a0.kind !== 'codex' && !(a0.kind === 'claude' && IS_WIN)) continue;
    let files = [];
    if (a0.kind === 'claude') files = await claudeTranscriptsFor(a0.cwd, list.length);
    else if (a0.kind === 'codex') {
      files = await codexTranscriptsFor(a0.cwd, list.length);
      // the VS Code extension runs one shared app-server at "/": use its newest sessions
      if (!files.length && (a0.cwd === '/' || !a0.cwd)) {
        files = await codexTranscriptsFor(null, list.length);
      }
    }
    files.sort((x, y) => x.birth - y.birth);
    const byAge = [...list].sort((x, y) => y.age - x.age); // oldest process first
    byAge.forEach((a, i) => { if (files[i]) { a.transcriptFile = files[i].file; if (files[i].cwd) a.cwd = files[i].cwd; } });
  }

  const out = await Promise.all(agents.map(async (a) => {
    // CPU delta over the last ~10s
    const hist = cpuHistory.get(a.pid) || [];
    hist.push({ t: now, cpu: a.cpu });
    while (hist.length > 2 && now - hist[0].t > 12000) hist.shift();
    cpuHistory.set(a.pid, hist);
    const kids = descendants(procs, a.pid);
    const kidCpu = kids.reduce((s, k) => s + k.pcpu, 0);
    const cpuDelta = hist.length > 1 ? (a.cpu - hist[0].cpu) / Math.max(1, (now - hist[0].t) / 1000) : a.pcpu / 100;

    let ttyIdle = null;
    if (a.tty) { try { ttyIdle = (now - fs.statSync('/dev/' + a.tty).mtimeMs) / 1000; } catch { } }

    let tr = null;
    if (a.transcriptFile) {
      try { tr = a.kind === 'codex' ? await parseCodexTranscript(a.transcriptFile) : await parseClaudeTranscript(a.transcriptFile); } catch { tr = null; }
    }
    const git = a.cwd ? await gitFacts(a.cwd) : null;
    const sb = a.cwd ? await statusBlock(a.cwd) : null;
    const branch = (sb && sb.branch) || (git && git.branch) || null;
    const pr = a.cwd && git ? prFacts(a.cwd, branch) : null;

    // an editor extension's shared app-server with no recent session
    const dormant = !tr && a.cwd === '/';
    if (dormant) a.cwd = null;
    const trIdle = tr ? (now - tr.mtime) / 1000 : null;
    const busy = cpuDelta > 0.04 || kidCpu > 5 || (trIdle !== null && trIdle < 12) || (ttyIdle !== null && ttyIdle < 6);

    // ---- status precedence: blocked > working > review > idle
    let status = 'idle', blocked = null, why = '';
    if (tr && tr.pending) {
      const since = (now - Date.parse(tr.pending.at)) / 1000;
      const toolRunning = kids.some((k) => k.age < since + 2 && !/mcp|node_modules\/.+server/i.test(k.command));
      if (tr.pending.approval) blocked = `Waiting for your approval: ${tr.pending.text}`;
      else if (tr.pending.name === 'AskUserQuestion') blocked = 'Asking you a question — answer in the terminal';
      else if (tr.pending.name === 'ExitPlanMode') blocked = 'Waiting for you to approve a plan';
      else if (since > 6 && !toolRunning && !LONG_TOOLS.has(tr.pending.name) && cpuDelta < 0.04) blocked = `Probably waiting for your permission: ${tr.pending.text}`;
    }
    const hook = a.kind !== 'claude' ? null : tr ? hookState(tr.sessionId) : hookStateByCwd(a.cwd, a.age || 0);
    const verdict = hook ? hookVerdict(hook) : null;
    if (verdict) blocked = verdict.blocked || null; // hooks are exact: they replace the guess
    if (sb && sb.blockers) blocked = blocked || sb.blockers;
    if (sb && sb.decision) blocked = blocked || `Decision needed: ${sb.decision}`;

    const prOpen = pr && pr.state === 'OPEN';
    const readyInferred = git && !prOpen && git.ahead > 0 && git.dirty === 0 && branch && branch !== git.base;
    if (blocked) { status = 'blocked'; why = blocked; }
    else if (verdict ? verdict.working : ((tr && tr.turn === 'running' && (busy || (trIdle !== null && trIdle < 120))) || (!tr && busy && a.kind !== 'claude') || (sb && !sb.done && busy))) { status = 'working'; why = 'Turn in progress'; }
    else if ((sb && sb.ready_for_pr) || prOpen || readyInferred) {
      status = 'review';
      why = prOpen ? `PR #${pr.number} is open${pr.reviewDecision ? ' · ' + pr.reviewDecision.toLowerCase().replace(/_/g, ' ') : ''}` : sb && sb.ready_for_pr ? 'Reported ready for PR' : `${git.ahead} commit(s) ahead of ${git.base}, clean tree`;
    } else { status = 'idle'; why = dormant ? `${KIND_LABEL[a.kind]} is open in ${hostApp(procs, a.pid).name} with no active session` : tr && tr.turn === 'done' ? 'Finished the turn — waiting for you' : !tr && a.kind === 'claude' ? 'Ready for its first task' : 'Quiet'; }

    const key = stableKey(a, `${a.kind}:${a.cwd}#${tr ? tr.sessionId : a.tty || 'pid' + a.pid}`);
    return {
      id: String(a.pid), key, pid: a.pid, kind: a.kind, kindLabel: KIND_LABEL[a.kind] || a.kind,
      cwd: a.cwd, tty: a.tty, host: hostApp(procs, a.pid).name, uptime: a.age,
      cpu: Math.round(cpuDelta * 1000) / 10,
      status, why: redact(why), blocked: redact(blocked),
      task: redact((sb && sb.task) || (tr && tr.task ? clip(tr.task.text, 500) : null)),
      taskAt: tr && tr.task ? tr.task.at : null,
      doing: redact(tr && tr.lastAction ? tr.lastAction.text : null),
      said: redact(tr && tr.lastSaid ? tr.lastSaid.text : null),
      next: sb && sb.next,
      model: tr && tr.model,
      lastActivity: trIdle !== null ? Math.round(trIdle) : ttyIdle !== null ? Math.round(ttyIdle) : null,
      git: git ? { ...git, branch } : (branch ? { branch } : null),
      pr: pr || null,
      statusFile: sb ? sb.file : null,
      exact: !!verdict,
      dormant,
      transcript: a.transcriptFile ? path.basename(a.transcriptFile) : null,
      sessionId: tr ? tr.sessionId : null,
    };
  }));

  for (const pid of cpuHistory.keys()) if (!procs.has(pid)) cpuHistory.delete(pid);
  for (const id of procKeys.keys()) if (!procs.has(parseInt(id, 10))) procKeys.delete(id);
  assignNames(out);
  return { mode: 'live', generatedAt: now, agents: out };
}

// A session is keyed by its tty until Claude writes a transcript, then by its
// session id. Keep the first key for the life of the process (and remember the
// alias) so the agent's name and look don't change under you.
const procKeys = new Map();
function stableKey(a, raw) {
  if (prefs.aliases[raw]) return prefs.aliases[raw];
  const id = `${a.pid}:${a.kind}:${a.cwd}`;
  const first = procKeys.get(id);
  if (!first) { procKeys.set(id, raw); return raw; }
  if (first === raw) return raw;
  prefs.aliases[raw] = first;
  const ks = Object.keys(prefs.aliases);
  if (ks.length > 600) for (const k of ks.slice(0, ks.length - 600)) delete prefs.aliases[k];
  savePrefs();
  return first;
}

function assignNames(agents) {
  const used = new Set();
  let dirty = false;
  for (const a of agents) if (prefs.names[a.key]) used.add(prefs.names[a.key]);
  for (const a of agents) {
    if (!prefs.names[a.key]) {
      let i = hash(a.key) % NAME_POOL.length, n = 0;
      while (used.has(NAME_POOL[i]) && n++ < NAME_POOL.length) i = (i + 1) % NAME_POOL.length;
      let name = NAME_POOL[i];
      if (used.has(name)) name += ' ' + (used.size + 1);
      prefs.names[a.key] = name; dirty = true;
    }
    a.name = prefs.names[a.key];
    a.look = prefs.looks[a.key] || null;
    used.add(a.name);
  }
  const keys = Object.keys(prefs.names);
  if (keys.length > 600) { for (const k of keys.slice(0, keys.length - 600)) delete prefs.names[k]; dirty = true; }
  if (dirty) savePrefs();
}

async function getState() {
  if (lastState && Date.now() - lastState.generatedAt < 1500) return lastState;
  if (!building) building = buildState().then((s) => { lastState = s; return s; }).finally(() => { building = null; });
  return building;
}

// ---------------------------------------------------------------- demo crew
const DEMO_CREW = [
  ['Pete', 'claude', 'storefront', 'feat/checkout-v2', 'Rebuild the checkout flow with Stripe Elements and add tests for coupon codes', '✏️ Editing CheckoutForm.tsx'],
  ['Maya', 'codex', 'storefront', 'fix/cart-race', 'Fix the race condition when two tabs update the cart at once', '▶ npm test -- cart'],
  ['Jonah', 'claude', 'api-gateway', 'feat/rate-limits', 'Add per-tenant rate limiting to the gateway using a sliding window', '📖 Reading limiter.go'],
  ['Priya', 'claude', 'mobile-app', 'chore/upgrade-expo', 'Upgrade Expo SDK and fix the breaking navigation changes', '▶ npx expo-doctor'],
  ['Leo', 'codex', 'data-pipeline', 'feat/dedupe-events', 'Deduplicate late-arriving events in the nightly batch job', '🔎 Searching for "event_id"'],
  ['Sofia', 'claude', 'docs-site', 'docs/getting-started', 'Rewrite the getting started guide and add copyable snippets', '📝 Writing quickstart.mdx'],
  ['Kai', 'claude', 'auth-service', 'sec/rotate-keys', 'Rotate signing keys without logging users out', '🔐 Wants to run: kubectl apply -f secrets.yaml'],
  ['Zara', 'codex', 'storefront', 'perf/image-cdn', 'Move product images to the CDN and add responsive srcsets', '▶ npm run build'],
];
const DEMO_CYCLE = ['working', 'working', 'working', 'review', 'idle', 'working', 'blocked', 'idle'];
function demoState() {
  const t = Math.floor((Date.now() - STARTED) / 1000);
  const agents = DEMO_CREW.map(([name, kind, repo, branch, task, doing], i) => {
    const phase = Math.floor((t + i * 23) / (38 + i * 5));
    let status = DEMO_CYCLE[(phase + i) % DEMO_CYCLE.length];
    if (status === 'blocked' && i % 3 !== 1) status = 'working';
    const key = 'demo:' + name;
    // the phase right after review merges the PR, so the demo shows celebrations
    let prev = DEMO_CYCLE[(phase - 1 + i + DEMO_CYCLE.length * 4) % DEMO_CYCLE.length];
    if (prev === 'blocked' && i % 3 !== 1) prev = 'working';
    const num = 400 + i * 7 + phase * 3;
    const merged = status === 'idle' && prev === 'review';
    const prNum = merged ? num - 3 : num;
    const pr = status === 'review' || merged ? { number: prNum, title: task, url: 'https://github.com/example/' + repo + '/pull/' + prNum, state: merged ? 'MERGED' : 'OPEN', isDraft: false, reviewDecision: merged ? 'APPROVED' : i % 2 ? 'REVIEW_REQUIRED' : 'CHANGES_REQUESTED', mergedAt: merged ? new Date(STARTED + (phase * (38 + i * 5) - i * 23) * 1000).toISOString() : null,
      checks: merged ? { passed: 6, failed: 0, pending: 0, failing: [], state: 'passing' } : [
        { passed: 4, failed: 1, pending: 0, failing: ['test (node 20)'], state: 'failing' },
        { passed: 3, failed: 0, pending: 2, failing: [], state: 'pending' },
        { passed: 6, failed: 0, pending: 0, failing: [], state: 'passing' }][i % 3],
      reviews: i % 2 ? [] : [{ author: 'octo-reviewer', state: 'CHANGES_REQUESTED', body: 'Nice work! Can we add a test for the empty-cart case before merging?' }] } : null;
    return {
      id: 'demo-' + i, key, pid: 40000 + i * 13, kind, kindLabel: KIND_LABEL[kind], name: prefs.names[key] || name, look: prefs.looks[key] || null,
      cwd: `~/code/${repo}`, tty: 'ttys00' + i, host: i % 3 ? 'Terminal' : 'iTerm2', uptime: 600 + t + i * 400, cpu: status === 'working' ? 12 + (i * 7) % 30 : 0,
      status, why: status === 'blocked' ? 'Waiting for your approval' : status === 'review' ? `PR #${pr.number} is open` : status === 'working' ? 'Turn in progress' : 'Finished the turn — waiting for you',
      blocked: status === 'blocked' ? (i === 6 ? 'Waiting for your approval: kubectl apply -f secrets.yaml' : 'Asking you a question — which payment provider should be the default?') : null,
      task, taskAt: null, doing: status === 'idle' ? null : doing, said: status === 'idle' ? 'All done! Tests are green. Want me to open the PR?' : null,
      model: kind === 'claude' ? 'claude-opus-5-5' : 'gpt-6.1', lastActivity: status === 'working' ? 2 : 140,
      git: { repo, branch, dirty: status === 'working' ? (i * 3) % 9 + 1 : 0, ahead: (i % 4) + 1, base: 'main', lastCommit: { subject: 'wip: ' + task.toLowerCase().slice(0, 40), when: `${i + 2} minutes ago` } },
      pr, demo: true,
    };
  });
  return { mode: 'demo', generatedAt: Date.now(), agents };
}

// ---------------------------------------------------------------- actions
function asString(s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; }
function shQuote(s) { return "'" + String(s).replace(/'/g, `'\\''`) + "'"; }
const psQuote = (s) => "'" + String(s).replace(/'/g, "''") + "'";

// open a URL, file or folder with the system's default handler
function openWith(target) {
  if (IS_MAC) return run('open', [target]);
  if (IS_WIN) return run('powershell.exe', ['-NoProfile', '-Command', `Start-Process ${psQuote(target)}`]);
  return run('xdg-open', [target]);
}
async function which(cmd) {
  const r = await run(IS_WIN ? 'where.exe' : 'sh', IS_WIN ? [cmd] : ['-c', `command -v ${shQuote(cmd)}`]);
  return r.ok && r.out.trim() ? r.out.trim().split(/\r?\n/)[0] : null;
}
// Linux terminal emulators, in order of preference: how to run a command in a new window
const LINUX_TERMS = [
  ['x-terminal-emulator', (c) => ['-e', 'bash', '-lc', c]],
  ['gnome-terminal', (c) => ['--', 'bash', '-lc', c]],
  ['konsole', (c) => ['-e', 'bash', '-lc', c]],
  ['kitty', (c) => ['bash', '-lc', c]],
  ['alacritty', (c) => ['-e', 'bash', '-lc', c]],
  ['wezterm', (c) => ['start', '--', 'bash', '-lc', c]],
  ['ghostty', (c) => ['-e', 'bash', '-lc', c]],
  ['xfce4-terminal', (c) => ['-x', 'bash', '-lc', c]],
  ['tilix', (c) => ['-e', 'bash', '-lc', c]],
  ['xterm', (c) => ['-e', 'bash', '-lc', c]],
];
// Run a shell command in a new terminal window, in `dir`. Returns the app used.
async function newTerminal(dir, command) {
  if (IS_MAC) {
    const r = await run('osascript', ['-e', `tell application "Terminal" to do script ${asString('cd ' + shQuote(dir) + ' && ' + command)}`, '-e', 'tell application "Terminal" to activate']);
    return r.ok ? 'Terminal' : null;
  }
  if (IS_WIN) {
    // Windows Terminal if it's there, otherwise a classic console window
    const wt = await which('wt.exe');
    const args = wt ? ['-NoProfile', '-Command', `Start-Process wt.exe -ArgumentList ${psQuote(`-d "${dir.replace(/\\$/, '\\.').replace(/;/g, '\\;')}" cmd /k ${command.replace(/;/g, '\\;')}`)}`]
      : ['-NoProfile', '-Command', `Start-Process cmd.exe -WorkingDirectory ${psQuote(dir)} -ArgumentList ${psQuote('/k ' + command)}`];
    const r = await run('powershell.exe', args);
    return r.ok ? (wt ? 'Windows Terminal' : 'a console window') : null;
  }
  for (const [bin, argv] of LINUX_TERMS) {
    if (!(await which(bin))) continue;
    const child = require('child_process').spawn(bin, argv(`cd ${shQuote(dir)} && ${command}; exec bash`), { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
    return bin;
  }
  return null;
}
// Bring the window that owns `pid` to the front (Linux needs xdotool on X11).
async function focusPid(pid) {
  if (IS_WIN) {
    const r = await run('powershell.exe', ['-NoProfile', '-Command', `(New-Object -ComObject WScript.Shell).AppActivate(${Number(pid)})`]);
    return r.ok && /True/i.test(r.out);
  }
  if (IS_LINUX && (await which('xdotool'))) {
    const r = await run('xdotool', ['search', '--onlyvisible', '--pid', String(pid)]);
    const win = r.out.trim().split('\n').filter(Boolean).pop();
    if (win) return (await run('xdotool', ['windowactivate', win])).ok;
  }
  return false;
}

const EDITORS = {
  'Visual Studio Code': { scheme: 'vscode', storage: 'Code' },
  'Visual Studio Code - Insiders': { scheme: 'vscode-insiders', storage: 'Code - Insiders' },
  Cursor: { scheme: 'cursor', storage: 'Cursor' },
  Windsurf: { scheme: 'windsurf', storage: 'Windsurf' },
  VSCodium: { scheme: 'vscodium', storage: 'VSCodium' },
};
// Which open editor window contains this folder? (from the editor's own window state)
function editorWindowFor(storageName, cwd) {
  if (!cwd) return null;
  const base = IS_MAC ? path.join(HOME, 'Library', 'Application Support') : IS_WIN ? (process.env.APPDATA || path.join(HOME, 'AppData', 'Roaming')) : (process.env.XDG_CONFIG_HOME || path.join(HOME, '.config'));
  const st = readJSON(path.join(base, storageName, 'User', 'globalStorage', 'storage.json'), null);
  const ws = st && st.windowsState;
  if (!ws) return null;
  const folders = [ws.lastActiveWindow, ...(ws.openedWindows || [])].filter((w) => w && w.folder && w.folder.startsWith('file://'))
    .map((w) => fileUrlToPath(w.folder));
  const norm = (x) => (IS_WIN ? x.replace(/\\/g, '/').toLowerCase() : x);
  const c = norm(cwd);
  const hits = folders.filter((f) => { const n = norm(f); return c === n || c.startsWith(n.endsWith('/') ? n : n + '/'); });
  hits.sort((x, y) => y.length - x.length);
  return hits[0] || null;
}

function fileUrlToPath(u) {
  let p = decodeURIComponent(u.slice(7));
  if (/^\/[a-zA-Z]:/.test(p)) p = p.slice(1).replace(/\//g, '\\'); // file:///c:/code -> c:\code
  return p;
}

async function attach(agent) {
  const tty = agent.tty && /^(ttys?\d+|pts\/\d+)$/.test(agent.tty) ? '/dev/' + agent.tty : null;
  const host = agent.host;
  if (IS_MAC && tty && host === 'Terminal') {
    const r = await run('osascript', ['-e', `tell application "Terminal"
  repeat with w in windows
    try
      repeat with t in tabs of w
        if tty of t is ${asString(tty)} then
          set selected tab of w to t
          set index of w to 1
          activate
          return "ok"
        end if
      end repeat
    end try
  end repeat
end tell
return "missing"`]);
    if (r.out.trim() === 'ok') return { ok: true, message: `Opened ${agent.name}'s Terminal tab` };
    return { ok: false, message: r.err ? 'macOS blocked it: allow Automation for Terminal in System Settings › Privacy & Security.' : 'Could not find that Terminal tab.' };
  }
  if (IS_MAC && tty && /iTerm/.test(host)) {
    const r = await run('osascript', ['-e', `tell application "iTerm2"
  repeat with w in windows
    try
      repeat with t in tabs of w
        repeat with s in sessions of t
          if tty of s is ${asString(tty)} then
            select w
            select t
            select s
            activate
            return "ok"
          end if
        end repeat
      end repeat
    end try
  end repeat
end tell
return "missing"`]);
    if (r.out.trim() === 'ok') return { ok: true, message: `Opened ${agent.name}'s iTerm session` };
    return { ok: false, message: 'Could not find that iTerm session (check Automation permissions).' };
  }
  if (host === 'tmux' && tty) {
    const sess = await run('tmux', ['list-panes', '-a', '-F', '#{pane_tty} #{session_name}:#{window_index}.#{pane_index}']);
    const line = sess.out.split('\n').find((l) => l.startsWith(tty + ' '));
    if (line) {
      const target = line.split(' ')[1];
      const app = await newTerminal(agent.cwd || HOME, 'tmux attach -t ' + shQuote(target.split(':')[0]) + ' \\; select-pane -t ' + shQuote(target));
      if (app) return { ok: true, message: `Attached to tmux ${target} in a new ${app} window` };
      return { ok: false, message: `Couldn't open a terminal. Run: tmux attach -t ${target.split(':')[0]}` };
    }
  }
  // Editors and other terminals: bring the host app to the front.
  const procs = await listProcesses();
  const h = hostApp(procs, agent.pid);
  const editor = EDITORS[h.name];
  if ((h.bundle ? trustedBundle(h.bundle) : !IS_MAC) && editor) {
    // Focus the editor window that has the agent's folder open, then open the exact session.
    const folder = editorWindowFor(editor.storage, agent.cwd);
    if (IS_MAC) await run('open', folder ? ['-a', h.bundle, folder] : ['-a', h.bundle]);
    else if (folder) await openWith(`${editor.scheme}://file/${folder.replace(/\\/g, '/')}`);
    else if (h.pid) await focusPid(h.pid);
    if (agent.kind === 'claude' && agent.sessionId && /^[\w-]+$/.test(agent.sessionId)) {
      await sleep(folder ? 400 : 150);
      await openWith(`${editor.scheme}://anthropic.claude-code/open?session=${agent.sessionId}`);
      return { ok: true, message: `Opened ${agent.name}'s conversation in ${h.name}${folder ? ' (' + path.basename(folder) + ')' : ''}.` };
    }
    return { ok: true, message: `Brought ${h.name} to the front${folder ? ' on ' + path.basename(folder) : ''} — ${agent.name} is in the ${agent.kindLabel} panel.` };
  }
  if (h.bundle && !trustedBundle(h.bundle)) return { ok: false, message: `${agent.name} runs inside ${h.name}, which isn't owned by you, so Agentville won't open it.` };
  if (h.bundle) {
    await run('open', ['-a', h.bundle]);
    return { ok: true, message: `Brought ${h.name} to the front — that's where ${agent.name} is running.` };
  }
  if (!IS_MAC && h.pid) {
    if (await focusPid(h.pid)) return { ok: true, message: `Brought ${h.name} to the front — that's where ${agent.name} is running${agent.tty ? ' (' + agent.tty + ')' : ''}.` };
    const hint = IS_LINUX ? ' Install xdotool to let Agentville bring it forward (X11 only).' : '';
    return { ok: false, message: `${agent.name} is in a ${h.name} window${agent.tty ? ' on ' + agent.tty : ''}, but I couldn't bring it forward.${hint}` };
  }
  return { ok: false, message: `${agent.name} isn't attached to a terminal window I can open (host: ${host}).` };
}

const HIRE_CMDS = { claude: 'claude', codex: 'codex', aider: 'aider', gemini: 'gemini' };
function bundledClaude() {
  let best = null;
  for (const app of ['.vscode', '.cursor', '.windsurf', '.vscode-insiders']) {
    const dir = path.join(HOME, app, 'extensions');
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => n.startsWith('anthropic.claude-code-')); } catch { continue; }
    for (const n of names) {
      const bin = path.join(dir, n, 'resources', 'native-binary', IS_WIN ? 'claude.exe' : 'claude');
      try { const st = fs.statSync(bin); if (st.isFile() && (!best || st.mtimeMs > best.t)) best = { bin, t: st.mtimeMs }; } catch { }
    }
  }
  return best && best.bin;
}

async function hire({ dir, kind }) {
  let cmd = HIRE_CMDS[kind];
  if (!cmd) return { ok: false, message: 'Unknown agent type.' };
  // no `claude` on PATH? the VS Code / Cursor extension ships the same CLI
  const bundled = kind === 'claude' ? bundledClaude() : null;
  // decide inside the new terminal's own shell, which knows the user's full PATH
  if (bundled) cmd = IS_WIN ? `(where claude >nul 2>nul && claude || "${bundled}")` : `if command -v claude >/dev/null 2>&1; then claude; else ${shQuote(bundled)}; fi`;
  let full = String(dir || '').trim().replace(/^~(?=$|[\\/])/, HOME);
  if (!full || !path.isAbsolute(full)) return { ok: false, message: 'Give an absolute folder path (or start with ~/).' };
  try { if (!fs.statSync(full).isDirectory()) throw 0; } catch { return { ok: false, message: 'That folder does not exist.' }; }
  const app = await newTerminal(full, cmd);
  if (app) return { ok: true, message: `New ${KIND_LABEL[kind]} hire is setting up a desk in ${path.basename(full)} (${app})…` };
  return { ok: false, message: IS_LINUX ? 'No terminal emulator found (tried gnome-terminal, konsole, kitty, alacritty, xterm…).' : IS_MAC ? 'Terminal refused. Allow Automation for Terminal in System Settings › Privacy & Security.' : 'Could not open a terminal window.' };
}

// ---------------------------------------------------------------- http
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);

const COOKIE = `agentville_${PORT}`;
function authed(req) {
  const m = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]+)`));
  return !!m && sameSecret(m[1], getToken());
}
const LOGIN_PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Agentville</title>
<style>body{font:16px system-ui,sans-serif;background:#14161d;color:#e8e9ee;display:grid;place-items:center;height:100vh;margin:0}
div{max-width:520px;padding:28px 32px;background:#1d2029;border-radius:16px}code{background:#2a2e3a;padding:2px 7px;border-radius:6px}</style></head>
<body><div><h2>🏢 Agentville is private</h2><p>Open it with the command, which logs this browser in:</p><p><code>agentville</code> &nbsp;or&nbsp; <code>npx agentville-office</code></p>
<p style="opacity:.7">Or use the link it printed in your terminal. After that, this address and your bookmarks just work.</p></div></body></html>`;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// Saved data comes from the page; keep only what the app understands.
function cleanLook(look) {
  const out = {};
  for (const k of ['skin', 'hair', 'style', 'shirt', 'pants', 'acc']) {
    const v = look[k];
    if (typeof v === 'string' && /^[#\w -]{1,24}$/.test(v)) out[k] = v;
  }
  return out;
}
function cleanLayout(layout) {
  if (!layout || !Array.isArray(layout.items) || layout.items.length > 1000) return null;
  const items = [];
  for (const f of layout.items) {
    if (!f || typeof f.type !== 'string' || !/^\w{1,30}$/.test(f.type)) continue;
    const x = Number(f.x), y = Number(f.y), r = Number(f.r || 0);
    if (![x, y, r].every(Number.isFinite) || x < -5 || y < -5 || x > 100 || y > 100) continue;
    items.push({ id: String(f.id || '').slice(0, 20) || 'f' + items.length, type: f.type, x: Math.round(x), y: Math.round(y), r: ((Math.round(r) % 4) + 4) % 4 });
  }
  return { version: 1, items };
}
const BASE_HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin' };
function send(res, code, body, type = 'application/json', extra = {}) {
  res.writeHead(code, { 'Content-Type': type, ...BASE_HEADERS, ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 2e6) { reject(new Error('too big')); req.destroy(); } });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
  });
}

const server = http.createServer(async (req, res) => {
  try {
    if (!ALLOWED_HOSTS.has(req.headers.host)) return send(res, 403, { error: 'bad host' });
    // other websites never get anything, not even a "yes, it's running"
    if (req.headers['sec-fetch-site'] === 'cross-site') return send(res, 403, { error: 'cross-site' });
    let url;
    try { url = new URL(req.url, `http://${req.headers.host}`); } catch { return send(res, 400, { error: 'bad url' }); }

    // Login: the `agentville` command opens /?token=… once; we trade it for an HttpOnly
    // cookie and drop the token from the address bar. Everything else needs that cookie,
    // so other people on this computer (and other websites) can't see or do anything.
    const tok = url.searchParams.get('token');
    if (tok !== null) {
      if (!sameSecret(tok, getToken())) return send(res, 403, LOGIN_PAGE, MIME['.html']);
      res.writeHead(303, { ...BASE_HEADERS, Location: '/', 'Set-Cookie': `${COOKIE}=${getToken()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000` });
      return res.end();
    }
    if (!authed(req)) return send(res, 401, url.pathname.startsWith('/api/') ? { error: 'login required' } : LOGIN_PAGE, url.pathname.startsWith('/api/') ? 'application/json' : MIME['.html']);

    if (req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin && !ALLOWED_HOSTS.has(origin.replace(/^https?:\/\//, ''))) return send(res, 403, { error: 'bad origin' });
      // a custom header can't be sent cross-site without a CORS preflight, which we never allow
      if (req.headers['x-agentville'] !== '1') return send(res, 403, { error: 'missing header' });
      const body = await readBody(req);
      const isDemo = DEMO || body.demo;
      if (url.pathname === '/api/layout') {
        if (!ACTIONS) return send(res, 403, { error: 'read-only' });
        const layout = cleanLayout(body.layout);
        if (!layout) return send(res, 400, { ok: false, message: 'Bad layout.' });
        writeJSON(LAYOUT_FILE, layout); return send(res, 200, { ok: true });
      }
      if (url.pathname === '/api/prefs') {
        if (UNSAFE_KEYS.has(body.key)) return send(res, 400, { ok: false });
        if (typeof body.theme === 'string' && /^[a-z0-9-]{1,30}$/.test(body.theme)) prefs.theme = body.theme;
        if (typeof body.key === 'string' && body.key.length <= 600 && typeof body.name === 'string' && body.name.trim()) prefs.names[body.key] = body.name.trim().slice(0, 24);
        if (typeof body.key === 'string' && body.key.length <= 600 && body.look && typeof body.look === 'object') prefs.looks[body.key] = cleanLook(body.look);
        if (body.key && body.look === null) delete prefs.looks[body.key];
        if (body.npcs !== undefined) prefs.npcs = !!body.npcs;
        savePrefs(); lastState = null; return send(res, 200, { ok: true });
      }
      if (url.pathname === '/api/attach') {
        if (!ACTIONS) return send(res, 403, { ok: false, message: 'Started with --no-actions.' });
        if (isDemo) return send(res, 200, { ok: false, message: 'Demo crew lives in your imagination — run without --demo to attach to real agents.' });
        const state = await getState();
        const agent = state.agents.find((a) => a.id === String(body.id));
        if (!agent) return send(res, 404, { ok: false, message: 'That agent has left the office.' });
        return send(res, 200, await attach(agent));
      }
      if (url.pathname === '/api/open-folder') {
        if (!ACTIONS || isDemo) return send(res, 200, { ok: false, message: 'Not available here.' });
        const state = await getState();
        const agent = state.agents.find((a) => a.id === String(body.id));
        if (!agent || !agent.cwd) return send(res, 404, { ok: false, message: 'Unknown agent.' });
        if (IS_MAC) await run('open', ['-R', agent.cwd]); else await openWith(agent.cwd); // -R: reveal, never launch a .app
        return send(res, 200, { ok: true, message: IS_MAC ? 'Opened in Finder' : IS_WIN ? 'Opened in Explorer' : 'Opened in your file manager' });
      }
      if (url.pathname === '/api/hire') {
        if (!ACTIONS) return send(res, 403, { ok: false, message: 'Started with --no-actions.' });
        return send(res, 200, await hire(body));
      }
      return send(res, 404, { error: 'not found' });
    }

    if (url.pathname === '/api/state') {
      const s = DEMO || url.searchParams.get('demo') === '1' ? demoState() : await getState();
      return send(res, 200, s);
    }
    if (url.pathname === '/api/config') {
      return send(res, 200, { hooks: hooksInstalled(), layout: readJSON(LAYOUT_FILE, null), theme: prefs.theme || null, npcs: prefs.npcs !== false, demo: DEMO, actions: ACTIONS, platform: process.platform, home: HOME });
    }

    // static
    let p = decodeURIComponent(url.pathname);
    if (p === '/') p = '/index.html';
    const file = path.normalize(path.join(PUBLIC, p));
    if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'no', 'text/plain');
    let data;
    try { data = await fsp.readFile(file); } catch { return send(res, 404, 'not found', 'text/plain'); }
    if (p === '/index.html') {
      // only our own scripts run: the two inline ones carry a fresh nonce, nothing can frame the page
      const nonce = crypto.randomBytes(16).toString('base64');
      data = Buffer.from(data.toString('utf8').replace(/<script(?=[ >])/g, `<script nonce="${nonce}"`));
      const csp = [`default-src 'self'`, `script-src 'self' 'nonce-${nonce}'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob:`,
        `connect-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, `frame-ancestors 'none'`].join('; ');
      return send(res, 200, data, MIME['.html'], { 'Content-Security-Policy': csp });
    }
    return send(res, 200, data, MIME[path.extname(file)] || 'application/octet-stream');
  } catch (e) {
    console.error(e);
    send(res, 500, { error: 'internal error' });
  }
});

// ---------------------------------------------------------------- run at login
// macOS: launchd agent. Linux: systemd user service. Windows: hidden launcher in Startup.
const PLIST = path.join(HOME, 'Library', 'LaunchAgents', 'com.agentville.office.plist');
const UNIT = path.join(process.env.XDG_CONFIG_HOME || path.join(HOME, '.config'), 'systemd', 'user', 'agentville.service');
const STARTUP_VBS = path.join(process.env.APPDATA || path.join(HOME, 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'agentville.vbs');
const serverArgs = () => [process.execPath, path.join(__dirname, 'server.js'), '--no-open', '--port', String(PORT)];
const ready = () => console.log(`  ✓ Agentville now starts at login and is running → http://127.0.0.1:${PORT}`);

async function installAutostart() {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  if (IS_LINUX) {
    const q = (a) => (/[\s"\\]/.test(a) ? '"' + a.replace(/(["\\])/g, '\\$1') + '"' : a);
    fs.mkdirSync(path.dirname(UNIT), { recursive: true });
    fs.writeFileSync(UNIT, `[Unit]
Description=Agentville, an office for your AI coding agents

[Service]
ExecStart=${serverArgs().map(q).join(' ')}
Restart=on-failure
UMask=0077
StandardOutput=append:${path.join(STATE_DIR, 'server.log')}
StandardError=append:${path.join(STATE_DIR, 'server.log')}

[Install]
WantedBy=default.target
`);
    await run('systemctl', ['--user', 'daemon-reload']);
    const r = await run('systemctl', ['--user', 'enable', '--now', 'agentville.service']);
    if (r.ok) ready(); else console.log(`  wrote ${UNIT}, but systemctl said: ${r.err.trim() || 'no systemd user session'}`);
    return;
  }
  if (IS_WIN) {
    // wscript runs node with no console window; the log goes to ~/.agent-office/server.log
    const cmd = `cmd /c ""${process.execPath}" "${path.join(__dirname, 'server.js')}" --no-open --port ${PORT} >> "${path.join(STATE_DIR, 'server.log')}" 2>&1"`;
    fs.mkdirSync(path.dirname(STARTUP_VBS), { recursive: true });
    fs.writeFileSync(STARTUP_VBS, `' Agentville: start the office at login\r\nCreateObject("WScript.Shell").Run "${cmd.replace(/"/g, '""')}", 0, False\r\n`);
    const r = await run('wscript.exe', [STARTUP_VBS]);
    if (r.ok) ready(); else console.log(`  wrote ${STARTUP_VBS}; it will start at next login`);
    return;
  }
  if (!IS_MAC) { console.log('  auto-start is set up for macOS, Linux (systemd) and Windows'); return; }
  const xml = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const args = serverArgs();
  const pathEnv = [...new Set([path.dirname(process.execPath), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'])].join(':');
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.agentville.office</string>
  <key>ProgramArguments</key><array>${args.map((a) => `<string>${xml(a)}</string>`).join('')}</array>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml(pathEnv)}</string></dict>
  <key>Umask</key><integer>63</integer>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>${xml(path.join(STATE_DIR, 'server.log'))}</string>
  <key>StandardErrorPath</key><string>${xml(path.join(STATE_DIR, 'server.log'))}</string>
</dict></plist>
`;
  fs.mkdirSync(path.dirname(PLIST), { recursive: true });
  await run('launchctl', ['bootout', `gui/${process.getuid()}`, PLIST]);
  fs.writeFileSync(PLIST, plist);
  const r = await run('launchctl', ['bootstrap', `gui/${process.getuid()}`, PLIST]);
  if (r.ok) ready(); else console.log(`  launchctl said: ${r.err.trim()}`);
}
async function uninstallAutostart() {
  if (IS_LINUX) {
    await run('systemctl', ['--user', 'disable', '--now', 'agentville.service']);
    try { fs.unlinkSync(UNIT); await run('systemctl', ['--user', 'daemon-reload']); console.log('  ✓ auto-start removed and the background server stopped'); } catch { console.log('  auto-start was not installed'); }
    return;
  }
  if (IS_WIN) {
    try { fs.unlinkSync(STARTUP_VBS); } catch { console.log('  auto-start was not installed'); return; }
    // stop the background server: the pid it wrote, else a node process listening on our port
    const pidFile = path.join(STATE_DIR, `server-${PORT}.pid`);
    const pid = Number(readText(pidFile));
    if (pid) await run('powershell.exe', ['-NoProfile', '-Command', `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -eq 'node') { Stop-Process -Id ${pid} -Force; $p.WaitForExit(5000) | Out-Null }`]);
    try { fs.unlinkSync(pidFile); } catch { }
    await run('powershell.exe', ['-NoProfile', '-Command', `Get-NetTCPConnection -LocalPort ${PORT} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -eq 'node') { Stop-Process -Id $p.Id -Force } }`]);
    console.log('  ✓ auto-start removed and the background server stopped');
    return;
  }
  await run('launchctl', ['bootout', `gui/${process.getuid()}`, PLIST]);
  try { fs.unlinkSync(PLIST); console.log('  ✓ auto-start removed and the background server stopped'); } catch { console.log('  auto-start was not installed'); }
}

const loginUrl = () => `http://127.0.0.1:${PORT}/?token=${getToken()}`;
function openBrowser() {
  if (flag('--no-open') || !process.stdout.isTTY) return;
  const url = loginUrl();
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  execFile(cmd, [url], () => {});
}

// npx runs from a cache npm may clear, so anything that saves our path needs a real install
const FROM_NPX = /[\\/]_npx[\\/]/.test(__dirname);
if (require.main === module && FROM_NPX && (flag('--install-autostart') || flag('--install-hooks'))) {
  console.error('That saves the path to Agentville, but npx runs it from a temporary cache.\nInstall it first:  npm install -g agentville-office   then run  agentville ' + process.argv.slice(2).join(' '));
  process.exit(1);
}
else if (require.main === module && flag('--install-autostart')) installAutostart().then(() => process.exit(0));
else if (require.main === module && flag('--uninstall-autostart')) uninstallAutostart().then(() => process.exit(0));
else if (require.main === module && flag('--install-hooks')) { installHooks(); process.exit(0); }
else if (require.main === module && flag('--uninstall-hooks')) { uninstallHooks(); process.exit(0); }
else if (require.main === module) {
  server.on('error', async (e) => {
    if (e.code !== 'EADDRINUSE') throw e;
    // Already running? Then just open it.
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/api/config`, { headers: { Cookie: `${COOKIE}=${getToken()}` } });
      if (r.ok && 'layout' in (await r.json())) { console.log(`\n  🏢  Agentville is already running → http://127.0.0.1:${PORT}\n`); openBrowser(); process.exit(0); }
    } catch { }
    console.error(`\n  Port ${PORT} is taken by something else. Try: agentville --port 4801\n`); process.exit(1);
  });
  server.listen(PORT, '127.0.0.1', () => {
    getToken();
    console.log(`\n  🏢  Agentville is open → http://127.0.0.1:${PORT}${DEMO ? '   (demo crew)' : ''}`);
    if (process.stdout.isTTY) console.log(`     first time in this browser? log in with: ${loginUrl()}\n`); else console.log('');
    // so --uninstall-autostart can stop exactly this process
    try { fs.mkdirSync(STATE_DIR, { recursive: true }); fs.writeFileSync(path.join(STATE_DIR, `server-${PORT}.pid`), String(process.pid), { mode: 0o600 }); } catch { }
    if (!ACTIONS) console.log('  read-only mode: attach, hire and layout saving are off\n');
    openBrowser();
  });
}

module.exports = { writeJSON, isMine, gitFacts, cleanLook, cleanLayout, fileUrlToPath, parsePs, parseWinProcs, hostApp, tokenize, transcriptCwd, stableKey, hookStateByCwd, hookState, bundledClaude, assignNames, summarizePR, editorWindowFor, hookVerdict, parseClock, agentKind, describeTool, userText, statusBlock, parseClaudeTranscript, parseCodexTranscript, demoState, clip };

function PROTOCOL() {
  return `## Agent Office status (optional)
When you finish a chunk of work, end AGENT_STATUS.md in the repo root with:

STATUS
branch: <your working branch>
ready_for_pr: true|false
decision_needed: <short question, or none>
done: true|false
blockers: <one line, or none>
task: <what you are doing>
next: <one line>
`;
}
