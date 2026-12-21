'use strict';
// Process discovery on Linux and Windows, from captured command output.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const S = require('../server.js');

test('Linux ps output: pts ttys, "?" for none, args with spaces', () => {
  const out = [
    '    0     1       0 ?        3-01:02:03 00:00:09  0.0 /sbin/init splash',
    ' 1000  2210    2190 ?           05:12 00:00:31  1.2 /usr/libexec/gnome-terminal-server',
    ' 1000  2230    2210 pts/0       05:10 00:00:00  0.0 bash',
    ' 1000  2301    2230 pts/0       04:55 00:01:12 14.5 node /home/me/.npm-global/bin/claude --model opus',
  ].join('\n');
  const procs = S.parsePs(out);
  const c = procs.get(2301);
  assert.strictEqual(c.tty, 'pts/0');
  assert.strictEqual(c.uid, 1000);
  assert.strictEqual(procs.get(1).uid, 0);
  assert.strictEqual(c.age, 295);
  assert.strictEqual(c.cpu, 72);
  assert.strictEqual(procs.get(1).tty, null);
  assert.strictEqual(S.agentKind(c.command), 'claude');
  assert.deepStrictEqual(S.hostApp(procs, 2301), { name: 'GNOME Terminal', bundle: null, exe: 'gnome-terminal-server', pid: 2210 });
});

test('Windows process JSON from PowerShell 5 and 7', () => {
  const now = Date.parse('2026-12-21T12:00:00Z');
  const json = JSON.stringify([
    { ProcessId: 500, ParentProcessId: 4, CreationDate: '/Date(' + (now - 3600e3) + ')/', KernelModeTime: 1e7, UserModeTime: 2e7, Name: 'WindowsTerminal.exe', CommandLine: '"C:\\Program Files\\WindowsApps\\Microsoft.WindowsTerminal_1.21\\WindowsTerminal.exe"' },
    { ProcessId: 610, ParentProcessId: 500, CreationDate: new Date(now - 60e3).toISOString(), KernelModeTime: 0, UserModeTime: 5e6, Name: 'pwsh.exe', CommandLine: 'pwsh.exe' },
    { ProcessId: 700, ParentProcessId: 610, CreationDate: new Date(now - 30e3).toISOString(), KernelModeTime: 0, UserModeTime: 0, Name: 'node.exe', CommandLine: '"C:\\Program Files\\nodejs\\node.exe" "C:\\Users\\me\\AppData\\Roaming\\npm\\node_modules\\@anthropic-ai\\claude-code\\cli.js"' },
    { ProcessId: 800, ParentProcessId: 610, CreationDate: null, Name: 'claude.exe', CommandLine: 'C:\\Users\\me\\.local\\bin\\claude.exe --resume' },
    { ProcessId: 4, ParentProcessId: 0, Name: 'System', CommandLine: null },
  ]);
  const procs = S.parseWinProcs(json, now);
  assert.strictEqual(procs.get(500).age, 3600);
  assert.strictEqual(procs.get(500).cpu, 3);
  assert.strictEqual(procs.get(610).age, 60);
  assert.strictEqual(procs.get(4).command, 'System');
  assert.strictEqual(S.agentKind(procs.get(700).command), 'claude');
  assert.strictEqual(S.agentKind(procs.get(800).command), 'claude');
  assert.strictEqual(S.agentKind('"C:\\Program Files\\nodejs\\node.exe" C:\\tools\\codex.cmd'), 'codex');
  assert.strictEqual(S.agentKind('C:\\Windows\\System32\\notepad.exe claude.txt'), null);
  // a single process comes back as an object, not an array
  assert.strictEqual(S.parseWinProcs(JSON.stringify({ ProcessId: 9, ParentProcessId: 1, Name: 'x.exe' }), now).size, 1);
  assert.strictEqual(S.parseWinProcs('garbage', now).size, 0);
});

test('tokenize keeps quoted Windows paths together', () => {
  assert.deepStrictEqual(S.tokenize('"C:\\Program Files\\a b\\x.exe" --flag "two words"'), ['C:/Program Files/a b/x.exe', '--flag', 'two words']);
});

test('the folder can be read from a Claude transcript', async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'agentville-tr-')), 's.jsonl');
  fs.writeFileSync(f, [JSON.stringify({ type: 'summary', summary: 'x' }), JSON.stringify({ type: 'user', cwd: 'C:\\code\\shop' })].join('\n'));
  assert.strictEqual(await S.transcriptCwd(f), 'C:\\code\\shop');
});

test('editor window folders become paths on every OS', () => {
  assert.strictEqual(S.fileUrlToPath('file:///Users/me/code/my%20app'), '/Users/me/code/my app');
  assert.strictEqual(S.fileUrlToPath('file:///c%3A/Users/me/code/shop'), 'c:\\Users\\me\\code\\shop');
});
