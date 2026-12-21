'use strict';
// End to end on whatever OS this runs on: a fake `claude` process in a project
// folder, a real Agentville server with a throwaway HOME, and /api/state must
// find the agent, its folder and its task.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('a running agent shows up with its folder and task', { timeout: 90000 }, async (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agentville-e2e-')));
  const home = path.join(root, 'home'), project = path.join(root, 'shop'), bin = path.join(root, 'bin');
  for (const d of [home, project, bin]) fs.mkdirSync(d, { recursive: true });

  // the fake agent: a node script literally named "claude" that just waits
  const fake = path.join(bin, 'claude');
  fs.writeFileSync(fake, 'setInterval(() => {}, 1000);\n');
  // start it through a launcher that exits, so it isn't a child of whatever runs
  // the tests (Agentville ignores agents started inside other agents)
  const launcher = spawn(process.execPath, ['-e', `const c = require('child_process').spawn(process.execPath, [${JSON.stringify(fake)}], { cwd: ${JSON.stringify(project)}, detached: true, stdio: 'ignore' }); c.unref(); console.log(c.pid);`]);
  let pidOut = '';
  launcher.stdout.on('data', (d) => (pidOut += d));
  await new Promise((r) => launcher.on('exit', r));
  const agent = { pid: Number(pidOut.trim()) };
  assert.ok(agent.pid > 0, 'fake agent started');
  t.after(() => { try { process.kill(agent.pid); } catch { } });

  // its transcript, where Claude Code would write it
  const enc = project.replace(/[^a-zA-Z0-9]/g, '-');
  const tdir = path.join(home, '.claude', 'projects', enc);
  fs.mkdirSync(tdir, { recursive: true });
  const at = new Date().toISOString();
  fs.writeFileSync(path.join(tdir, 'sess-e2e.jsonl'), [
    { type: 'user', cwd: project, sessionId: 'sess-e2e', timestamp: at, message: { role: 'user', content: 'Add dark mode to the checkout page' } },
    { type: 'assistant', cwd: project, sessionId: 'sess-e2e', timestamp: at, message: { role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done, dark mode is in.' }] } },
  ].map((l) => JSON.stringify(l)).join('\n') + '\n');

  const port = 47000 + Math.floor(Math.random() * 2000);
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), '--no-open', '--port', String(port)], {
    env: { ...process.env, HOME: home, USERPROFILE: home }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  server.stdout.on('data', (d) => (log += d)); server.stderr.on('data', (d) => (log += d));
  t.after(() => server.kill());

  let found = null, state = null, cookie = '';
  for (let i = 0; i < 40 && !found; i++) {
    await sleep(1000);
    try {
      cookie = `agentville_${port}=${fs.readFileSync(path.join(home, '.agent-office', 'token'), 'utf8').trim()}`;
      state = await (await fetch(`http://127.0.0.1:${port}/api/state`, { headers: { Cookie: cookie } })).json();
      found = state.agents.find((a) => a.pid === agent.pid);
    } catch { }
  }
  assert.ok(found, `agent pid ${agent.pid} not found.\nserver log:\n${log}\nstate: ${JSON.stringify(state && state.agents.map((a) => [a.pid, a.kind, a.cwd]))}`);
  assert.strictEqual(found.kind, 'claude');
  assert.strictEqual(path.resolve(found.cwd).toLowerCase(), path.resolve(project).toLowerCase());
  assert.match(found.task || '', /dark mode/);
  assert.ok(found.name, 'gets a name');

  // without the login cookie there's nothing to see; with it, POSTs still need the header
  assert.strictEqual((await fetch(`http://127.0.0.1:${port}/api/state`, { headers: {} })).status, 401);
  const denied = await fetch(`http://127.0.0.1:${port}/api/prefs`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: '{}' });
  assert.strictEqual(denied.status, 403);
});
