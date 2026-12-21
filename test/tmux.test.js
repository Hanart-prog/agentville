'use strict';
// Agents inside tmux: detected with host "tmux", and Attach finds the right
// session. CI only (it starts a tmux session): AGENTVILLE_TMUX_TEST=1.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const hasTmux = process.platform !== 'win32' && spawnSync('tmux', ['-V']).status === 0;
const enabled = process.env.AGENTVILLE_TMUX_TEST === '1' && hasTmux;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('an agent in tmux is found and Attach targets its session', { skip: !enabled && 'set AGENTVILLE_TMUX_TEST=1 with tmux installed (CI only)', timeout: 90000 }, async (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agentville-tmux-')));
  const home = path.join(root, 'home'), project = path.join(root, 'api'), bin = path.join(root, 'bin');
  for (const d of [home, project, bin]) fs.mkdirSync(d, { recursive: true });
  const fake = path.join(bin, 'claude');
  fs.writeFileSync(fake, 'setInterval(() => {}, 1000);\n');

  const session = 'agentville-ci-' + process.pid;
  const r = spawnSync('tmux', ['new-session', '-d', '-s', session, '-c', project, `${process.execPath} ${fake}`]);
  assert.strictEqual(r.status, 0, String(r.stderr));
  t.after(() => spawnSync('tmux', ['kill-session', '-t', session]));

  const port = 49000 + Math.floor(Math.random() * 900);
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), '--no-open', '--port', String(port)], {
    env: { ...process.env, HOME: home }, stdio: 'ignore',
  });
  t.after(() => server.kill());

  const cookie = () => `agentville_${port}=${fs.readFileSync(path.join(home, '.agent-office', 'token'), 'utf8').trim()}`;
  let agent = null;
  for (let i = 0; i < 40 && !agent; i++) {
    await sleep(1000);
    try {
      const st = await (await fetch(`http://127.0.0.1:${port}/api/state`, { headers: { Cookie: cookie() } })).json();
      agent = st.agents.find((a) => a.cwd === project);
    } catch { }
  }
  assert.ok(agent, 'agent inside tmux was found');
  assert.strictEqual(agent.host, 'tmux');
  assert.match(agent.tty || '', /^(pts\/\d+|ttys\d+)$/);

  // Attach: opens a terminal running `tmux attach` on that session. CI has no
  // terminal app, so the reply names the session to attach to instead.
  const res = await (await fetch(`http://127.0.0.1:${port}/api/attach`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Agentville': '1', Cookie: cookie(), Origin: `http://127.0.0.1:${port}` },
    body: JSON.stringify({ id: agent.id }),
  })).json();
  assert.match(res.message, new RegExp(session), JSON.stringify(res));
});
