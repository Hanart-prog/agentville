'use strict';
// Installs and removes start-at-login for real, so it only runs in CI
// (AGENTVILLE_AUTOSTART_TEST=1), against a throwaway HOME / APPDATA.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const enabled = process.env.AGENTVILLE_AUTOSTART_TEST === '1' && ['win32', 'linux'].includes(process.platform);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('start at login installs and uninstalls', { skip: !enabled && 'set AGENTVILLE_AUTOSTART_TEST=1 (CI only)', timeout: 90000 }, async () => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agentville-auto-')));
  const env = { ...process.env, HOME: home, USERPROFILE: home, APPDATA: path.join(home, 'AppData', 'Roaming'), XDG_CONFIG_HOME: path.join(home, '.config') };
  const port = String(48000 + Math.floor(Math.random() * 1000));
  const server = path.join(__dirname, '..', 'server.js');
  const inst = spawnSync(process.execPath, [server, '--install-autostart', '--port', port], { env, encoding: 'utf8' });
  assert.strictEqual(inst.status, 0, inst.stderr);

  if (process.platform === 'linux') {
    const unit = path.join(home, '.config', 'systemd', 'user', 'agentville.service');
    const text = fs.readFileSync(unit, 'utf8');
    assert.match(text, /ExecStart=.*server\.js --no-open --port \d+/);
    const v = spawnSync('systemd-analyze', ['verify', unit], { encoding: 'utf8' });
    assert.ok(!/error|invalid|unknown/i.test(v.stderr), v.stderr);
  } else {
    const vbs = path.join(home, 'AppData', 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'agentville.vbs');
    assert.ok(fs.existsSync(vbs));
    let ok = false;
    const cookie = () => `agentville_${port}=${fs.readFileSync(path.join(home, '.agent-office', 'token'), 'utf8').trim()}`;
    for (let i = 0; i < 30 && !ok; i++) { await sleep(1000); try { ok = (await fetch(`http://127.0.0.1:${port}/api/config`, { headers: { Cookie: cookie() } })).ok; } catch { } }
    assert.ok(ok, 'the launcher started the server in the background');
  }

  const un = spawnSync(process.execPath, [server, '--uninstall-autostart', '--port', port], { env, encoding: 'utf8' });
  assert.strictEqual(un.status, 0, un.stderr);
  assert.match(un.stdout, /removed/);
  if (process.platform === 'win32') {
    let up = true;
    for (let i = 0; i < 20 && up; i++) {
      await sleep(500);
      try { await fetch(`http://127.0.0.1:${port}/api/config`, { headers: { Connection: 'close' } }); } catch { up = false; }
    }
    assert.strictEqual(up, false, 'background server stopped');
  }
});
