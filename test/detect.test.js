'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const S = require('../server.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agentville-'));
const write = (name, lines) => { const f = path.join(tmp, name); fs.writeFileSync(f, lines.map((l) => JSON.stringify(l)).join('\n') + '\n'); return f; };

test('parseClock handles ps time formats', () => {
  assert.strictEqual(S.parseClock('03:04'), 184);
  assert.strictEqual(S.parseClock('02:03:04'), 7384);
  assert.strictEqual(S.parseClock('1-00:00:10'), 86410);
  assert.strictEqual(S.parseClock('0:01.50'), 1.5);
});

test('agentKind recognises agent binaries and ignores look-alikes', () => {
  assert.strictEqual(S.agentKind('/Users/me/.vscode/extensions/anthropic.claude-code-2.1/resources/native-binary/claude --output-format stream-json'), 'claude');
  assert.strictEqual(S.agentKind('node /Users/me/.nvm/versions/node/v22/bin/claude'), 'claude');
  assert.strictEqual(S.agentKind('node /usr/lib/node_modules/@openai/codex/bin/codex.js'), 'codex');
  assert.strictEqual(S.agentKind('codex'), 'codex');
  assert.strictEqual(S.agentKind('/Applications/Claude.app/Contents/MacOS/Claude'), null);
  assert.strictEqual(S.agentKind('vim claude-notes.md'), null);
});

test('describeTool gives readable actions', () => {
  assert.match(S.describeTool('Edit', { file_path: '/a/b/App.tsx' }), /Editing App\.tsx/);
  assert.match(S.describeTool('Bash', { command: 'npm test' }), /npm test/);
});

test('userText skips tool results and system wrappers', () => {
  assert.strictEqual(S.userText('<command-name>/clear</command-name>'), null);
  assert.strictEqual(S.userText([{ type: 'tool_result', content: 'x' }]), null);
  assert.strictEqual(S.userText([{ type: 'text', text: 'fix the bug' }]), 'fix the bug');
});

test('Claude transcript: running turn with an answered tool', async () => {
  const f = write('a.jsonl', [
    { type: 'user', sessionId: 's1', message: { role: 'user', content: 'Add dark mode' }, timestamp: '2026-01-01T00:00:00Z' },
    { type: 'assistant', sessionId: 's1', message: { model: 'claude-x', stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'Edit', input: { file_path: '/x/theme.css' } }] }, timestamp: '2026-01-01T00:00:01Z' },
    { type: 'user', sessionId: 's1', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] }, timestamp: '2026-01-01T00:00:02Z' },
  ]);
  const t = await S.parseClaudeTranscript(f);
  assert.strictEqual(t.task.text, 'Add dark mode');
  assert.strictEqual(t.turn, 'running');
  assert.strictEqual(t.pending, null);
  assert.match(t.lastAction.text, /theme\.css/);
  assert.strictEqual(t.model, 'claude-x');
});

test('Claude transcript: unanswered tool is pending, end_turn is done', async () => {
  const pending = await S.parseClaudeTranscript(write('b.jsonl', [
    { type: 'user', message: { content: 'deploy it' } },
    { type: 'assistant', message: { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't9', name: 'Bash', input: { command: 'rm -rf build' } }] } },
  ]));
  assert.strictEqual(pending.pending.name, 'Bash');
  const done = await S.parseClaudeTranscript(write('c.jsonl', [
    { type: 'user', message: { content: 'hi' } },
    { type: 'assistant', message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'All done!' }] } },
  ]));
  assert.strictEqual(done.turn, 'done');
  assert.strictEqual(done.lastSaid.text, 'All done!');
});

test('Codex transcript: task, approval and completion', async () => {
  const base = [
    { type: 'session_meta', payload: { id: 'c1', cwd: '/x' } },
    { type: 'event_msg', payload: { type: 'task_started' } },
    { type: 'event_msg', payload: { type: 'user_message', message: 'speed up the build' } },
  ];
  const run = await S.parseCodexTranscript(write('d.jsonl', [...base, { type: 'event_msg', payload: { type: 'exec_approval_request', command: ['npm', 'publish'] } }]));
  assert.strictEqual(run.task.text, 'speed up the build');
  assert.ok(run.pending && run.pending.approval);
  const fin = await S.parseCodexTranscript(write('e.jsonl', [...base, { type: 'event_msg', payload: { type: 'task_complete' } }]));
  assert.strictEqual(fin.turn, 'done');
  assert.strictEqual(fin.pending, null);
});

test('STATUS block overrides', async () => {
  fs.writeFileSync(path.join(tmp, 'AGENT_STATUS.md'), 'Report...\n\nSTATUS\nbranch: feat/x\nready_for_pr: true\nblockers: none\ndecision_needed: Which DB?\ntask: build x\n');
  const s = await S.statusBlock(tmp);
  assert.strictEqual(s.branch, 'feat/x');
  assert.strictEqual(s.ready_for_pr, true);
  assert.strictEqual(s.blockers, null);
  assert.strictEqual(s.decision, 'Which DB?');
});

test('demo crew has every status', () => {
  const seen = new Set();
  for (const a of S.demoState().agents) { seen.add(a.status); assert.ok(a.name && a.git.branch); }
  assert.ok(seen.size >= 2);
});

test('hook verdicts: permission prompt blocks, tool use works, stop is done', () => {
  const at = Date.now();
  const v = (last, history = []) => S.hookVerdict({ last, history: [last, ...history] });
  assert.match(v({ event: 'PermissionRequest', tool: 'Bash', detail: 'rm -rf build', at }).blocked, /permission: Bash — rm -rf build/);
  assert.ok(v({ event: 'Notification', type: 'permission_prompt', at }, [{ event: 'PreToolUse', tool: 'Write', detail: '/a.txt' }]).blocked);
  assert.strictEqual(v({ event: 'Notification', type: 'idle_prompt', at }).done, true);
  assert.strictEqual(v({ event: 'PostToolUse', tool: 'Edit', at }).working, true);
  assert.strictEqual(v({ event: 'Stop', at }).done, true);
  assert.match(v({ event: 'PreToolUse', tool: 'AskUserQuestion', at }).blocked, /question/);
});

test('summarizePR counts checks and keeps recent reviews', () => {
  const p = S.summarizePR({ number: 7, state: 'OPEN', statusCheckRollup: [
    { __typename: 'CheckRun', name: 'lint', status: 'COMPLETED', conclusion: 'SUCCESS' },
    { __typename: 'CheckRun', name: 'test', status: 'COMPLETED', conclusion: 'FAILURE' },
    { __typename: 'CheckRun', name: 'build', status: 'IN_PROGRESS', conclusion: '' },
    { __typename: 'StatusContext', context: 'vercel', state: 'SUCCESS' },
  ], reviews: [{ author: { login: 'amy' }, state: 'CHANGES_REQUESTED', body: 'needs tests' }] });
  assert.deepStrictEqual([p.checks.passed, p.checks.failed, p.checks.pending], [2, 1, 1]);
  assert.strictEqual(p.checks.state, 'failing');
  assert.deepStrictEqual(p.checks.failing, ['test']);
  assert.strictEqual(p.reviews[0].author, 'amy');
});
