'use strict';
// Name stability, hook matching and the bundled-CLI fallback. Runs against a
// throwaway HOME so it never touches your real ~/.agent-office.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'agentville-home-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.agent-office'), { recursive: true });
const S = require('../server.js');
const prefs = () => JSON.parse(fs.readFileSync(path.join(HOME, '.agent-office', 'prefs.json'), 'utf8'));

test('an agent keeps its first key when its session id appears', () => {
  const a = { pid: 4242, kind: 'claude', cwd: '/work/app' };
  const ttyKey = 'claude:/work/app#ttys009', sessKey = 'claude:/work/app#abc-123';
  assert.strictEqual(S.stableKey(a, ttyKey), ttyKey);
  assert.strictEqual(S.stableKey(a, sessKey), ttyKey);
  assert.strictEqual(prefs().aliases[sessKey], ttyKey, 'alias is saved so restarts agree');
  // after a restart there is no in-memory history, only the alias
  assert.strictEqual(S.stableKey({ pid: 9999, kind: 'claude', cwd: '/work/app' }, sessKey), ttyKey);
});

test('names stay put across the key change', () => {
  const ag = [{ key: 'claude:/x#ttys001' }];
  S.assignNames(ag);
  const first = ag[0].name;
  const a = { pid: 5151, kind: 'claude', cwd: '/x' };
  S.stableKey(a, 'claude:/x#ttys001');
  const later = [{ key: S.stableKey(a, 'claude:/x#sess-9') }];
  S.assignNames(later);
  assert.strictEqual(later[0].name, first);
});

test('the hook script records events and never prints', () => {
  const ev = { session_id: 'sess-1', hook_event_name: 'PreToolUse', cwd: '/work/app', tool_name: 'Bash', tool_input: { command: 'npm   test' } };
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'hook.js')], { input: JSON.stringify(ev), env: { ...process.env, HOME } });
  assert.strictEqual(r.status, 0);
  assert.strictEqual(r.stdout.length, 0);
  const rec = S.hookState('sess-1');
  assert.strictEqual(rec.last.tool, 'Bash');
  assert.strictEqual(rec.last.detail, 'npm test');
  assert.deepStrictEqual(S.hookVerdict(rec), { working: true, at: rec.last.at });
  // garbage in, still exit 0
  const bad = spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'hook.js')], { input: 'not json', env: { ...process.env, HOME } });
  assert.strictEqual(bad.status, 0);
});

test('a fresh session is found by folder before it has a transcript', () => {
  const ev = { session_id: 'fresh-1', hook_event_name: 'SessionStart', cwd: '/work/new' };
  spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'hook.js')], { input: JSON.stringify(ev), env: { ...process.env, HOME } });
  const rec = S.hookStateByCwd('/work/new', 60);
  assert.strictEqual(rec.session_id, 'fresh-1');
  assert.ok(S.hookVerdict(rec).done);
  assert.strictEqual(S.hookStateByCwd('/work/elsewhere', 60), null);
  assert.strictEqual(S.hookStateByCwd('/work/new', -3600), null, 'ignores records older than the process');
});

test('hire can fall back to the Claude CLI inside the editor extension', () => {
  assert.strictEqual(S.bundledClaude(), null);
  const bin = path.join(HOME, '.vscode', 'extensions', 'anthropic.claude-code-9.9.9-darwin-arm64', 'resources', 'native-binary');
  fs.mkdirSync(bin, { recursive: true });
  const exe = process.platform === 'win32' ? 'claude.exe' : 'claude';
  fs.writeFileSync(path.join(bin, exe), '');
  assert.strictEqual(S.bundledClaude(), path.join(bin, exe));
});

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));
