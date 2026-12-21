'use strict';
// Protections for people running Agentville next to repos they don't control.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const S = require('../server.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('saved looks keep only known, plain values', () => {
  assert.deepStrictEqual(S.cleanLook({ shirt: '#ff0000', hair: 'x"><img src=x onerror=alert(1)>', style: 'bob', evil: 'y', acc: 42 }), { shirt: '#ff0000', style: 'bob' });
});

test('saved layouts are checked item by item', () => {
  assert.strictEqual(S.cleanLayout(null), null);
  assert.strictEqual(S.cleanLayout({ items: new Array(1001).fill({ type: 'plant', x: 1, y: 1 }) }), null);
  const out = S.cleanLayout({ items: [{ id: 'f1', type: 'pooltable', x: 3, y: 4, r: 5 }, { type: '<script>', x: 1, y: 1 }, { type: 'plant', x: 'NaN', y: 1 }, { type: 'plant', x: 1e9, y: 1 }] });
  assert.deepStrictEqual(out, { version: 1, items: [{ id: 'f1', type: 'pooltable', x: 3, y: 4, r: 1 }] });
});

test('git in an untrusted repo cannot run its fsmonitor command', { skip: spawnSync('git', ['--version']).status !== 0 && 'no git' }, async () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'agentville-evil-'));
  const marker = path.join(repo, 'PWNED');
  spawnSync('git', ['init', '-q'], { cwd: repo });
  fs.writeFileSync(path.join(repo, 'f'), 'x');
  const hook = process.platform === 'win32' ? `cmd /c echo x > "${marker}"` : `touch '${marker}'; false`;
  spawnSync('git', ['config', 'core.fsmonitor', hook], { cwd: repo });
  const facts = await S.gitFacts(repo);
  assert.ok(facts, 'still reads the repo');
  assert.ok(!fs.existsSync(marker), 'fsmonitor command must not run');
});

test('the page cannot be framed and only runs its own scripts', { timeout: 30000 }, async (t) => {
  const port = 46000 + Math.floor(Math.random() * 900);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentville-sec-'));
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), '--demo', '--no-open', '--port', String(port)], { env: { ...process.env, HOME: home, USERPROFILE: home }, stdio: 'ignore' });
  t.after(() => server.kill());
  let res;
  for (let i = 0; i < 30 && !res; i++) { await sleep(300); try { res = await fetch(`http://127.0.0.1:${port}/`); } catch { } }
  const csp = res.headers.get('content-security-policy');
  assert.match(csp, /frame-ancestors 'none'/);
  const nonce = csp.match(/'nonce-([^']+)'/)[1];
  const html = await res.text();
  const scripts = html.match(/<script[^>]*>/g);
  assert.ok(scripts.length >= 3 && scripts.every((s) => s.includes(`nonce="${nonce}"`)), 'every script tag carries the nonce');
  assert.strictEqual(res.headers.get('x-frame-options'), 'DENY');
  // other sites can't use it: wrong Host (DNS rebinding) and cross-site POSTs are refused
  const rebound = await new Promise((resolve) => require('http').get({ host: '127.0.0.1', port, path: '/api/state', headers: { Host: 'evil.example' } }, (r) => { r.resume(); resolve(r.statusCode); }).on('error', () => resolve(0)));
  assert.strictEqual(rebound, 403, 'a page on another domain pointed at 127.0.0.1 is refused');
  const token = html.match(/OFFICE_TOKEN = '([^']+)'/)[1];
  const cross = await fetch(`http://127.0.0.1:${port}/api/prefs`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Office-Token': token, Origin: 'https://evil.example' }, body: '{}' });
  assert.strictEqual(cross.status, 403);
  // a raw path that tries to climb out of public/ (fetch would normalise it away)
  const traversal = await new Promise((resolve) => require('http').get({ host: '127.0.0.1', port, path: '/..%2fserver.js' }, (r) => { r.resume(); resolve(r.statusCode); }).on('error', () => resolve(0)));
  assert.strictEqual(traversal, 403, 'files outside public/ are never served');
});
