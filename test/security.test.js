'use strict';
// Protections for people running Agentville next to repos, websites and other
// users they don't control.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');
const S = require('../server.js');
const { redact } = require('../bin/redact.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isWin = process.platform === 'win32';
const raw = (port, p, headers = {}) => new Promise((resolve) => http.get({ host: '127.0.0.1', port, path: p, headers }, (r) => { r.resume(); resolve(r); }).on('error', () => resolve(null)));

test('saved looks keep only known, plain values', () => {
  assert.deepStrictEqual(S.cleanLook({ shirt: '#ff0000', hair: 'x"><img src=x onerror=alert(1)>', style: 'bob', evil: 'y', acc: 42 }), { shirt: '#ff0000', style: 'bob' });
});

test('saved layouts are checked item by item', () => {
  assert.strictEqual(S.cleanLayout(null), null);
  assert.strictEqual(S.cleanLayout({ items: new Array(1001).fill({ type: 'plant', x: 1, y: 1 }) }), null);
  const out = S.cleanLayout({ items: [{ id: 'f1', type: 'pooltable', x: 3, y: 4, r: 5 }, { type: '<script>', x: 1, y: 1 }, { type: 'plant', x: 'NaN', y: 1 }, { type: 'plant', x: 1e9, y: 1 }] });
  assert.deepStrictEqual(out, { version: 1, items: [{ id: 'f1', type: 'pooltable', x: 3, y: 4, r: 1 }] });
});

test('secrets are blanked out of commands and messages', () => {
  const cases = {
    'curl -H "Authorization: Bearer ghp_abcdefghijklmnopqrstuvwxyz123456" x': 'ghp_',
    'export OPENAI_API_KEY=sk-proj-abcdefghijklmnop1234': 'sk-proj',
    'git clone https://me:hunter2@github.com/x/y': 'hunter2',
    'psql --password=s3cr3t db': 's3cr3t',
    'aws configure set aws_secret_access_key "abc/def+ghi"': 'abc/def',
    'AKIAABCDEFGHIJKLMNOP is the key id': 'AKIAABCDEFGHIJKLMNOP',
  };
  for (const [input, secret] of Object.entries(cases)) assert.ok(!redact(input).includes(secret), `${input} -> ${redact(input)}`);
  assert.strictEqual(redact('npm test -- --watch'), 'npm test -- --watch');
});

const gitOk = spawnSync('git', ['--version']).status === 0;
function evilRepo() {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'agentville-evil-'));
  const g = (...a) => spawnSync('git', ['-c', 'user.email=x@x', '-c', 'user.name=x', ...a], { cwd: repo });
  g('init', '-q'); fs.writeFileSync(path.join(repo, 'f'), 'x\n'); g('add', 'f'); g('commit', '-qm', 'i');
  return { repo, marker: path.join(repo, 'PWNED'), g };
}
const touchCmd = (marker) => (isWin ? `cmd /c echo x > "${marker}"` : `touch '${marker}'`);

test('a repo\'s fsmonitor setting cannot run a program', { skip: !gitOk && 'no git' }, async () => {
  const { repo, marker, g } = evilRepo();
  g('config', 'core.fsmonitor', touchCmd(marker) + (isWin ? '' : '; false'));
  assert.ok(await S.gitFacts(repo), 'still reads the repo');
  assert.ok(!fs.existsSync(marker));
});

test('a repo\'s own git filters cannot run a program', { skip: !gitOk && 'no git' }, async () => {
  const { repo, marker, g } = evilRepo();
  g('config', 'filter.x.clean', touchCmd(marker) + (isWin ? '' : '; cat'));
  fs.writeFileSync(path.join(repo, '.gitattributes'), '* filter=x\n');
  await sleep(1100);
  const now = new Date(); fs.utimesSync(path.join(repo, 'f'), now, now); // same content, new timestamp
  const facts = await S.gitFacts(repo);
  assert.ok(!fs.existsSync(marker), 'filter must not run');
  assert.strictEqual(facts.untrustedFilters, true);
  assert.strictEqual(facts.dirty, undefined, 'dirty count is unknown, not "clean"');
});

test('status files in a repo cannot hang or exhaust the server', { skip: isWin && 'POSIX special files' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentville-status-'));
  fs.symlinkSync('/dev/zero', path.join(dir, 'AGENT_STATUS.md'));
  spawnSync('mkfifo', [path.join(dir, 'OUTBOX.md')]);
  const t0 = Date.now();
  assert.strictEqual(await S.statusBlock(dir), null);
  assert.ok(Date.now() - t0 < 2000, 'returned promptly');
  fs.unlinkSync(path.join(dir, 'AGENT_STATUS.md'));
  fs.writeFileSync(path.join(dir, 'AGENT_STATUS.md'), 'x'.repeat(70000) + '\nSTATUS\ntask: big\n');
  assert.strictEqual(await S.statusBlock(dir), null, 'oversized files are ignored');
});

test('only your own processes can be agents', () => {
  const procs = S.parsePs([
    `${process.getuid ? process.getuid() : 501}  10  1 ttys001 01:00 00:00:01 0.0 /usr/local/bin/claude`,
    '99999  11  1 ttys002 01:00 00:00:01 0.0 /Users/bob/bin/claude',
  ].join('\n'));
  if (isWin) return;
  assert.strictEqual(S.isMine(procs.get(10), procs), true);
  assert.strictEqual(S.isMine(procs.get(11), procs), false);
});

test('files Agentville writes are private to you', { skip: isWin && 'Windows uses per-user profile ACLs' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentville-perm-'));
  const f = path.join(dir, 'settings.json');
  S.writeJSON(f, { a: 1 });
  assert.strictEqual(fs.statSync(f).mode & 0o777, 0o600, 'new files are 0600');
  fs.chmodSync(f, 0o640);
  S.writeJSON(f, { a: 2 });
  assert.strictEqual(fs.statSync(f).mode & 0o777, 0o640, 'existing permissions are kept, never loosened');
  // a dotfiles symlink stays a symlink
  const real = path.join(dir, 'real.json'); fs.writeFileSync(real, '{}', { mode: 0o600 });
  const link = path.join(dir, 'link.json'); fs.symlinkSync(real, link);
  S.writeJSON(link, { b: 1 });
  assert.ok(fs.lstatSync(link).isSymbolicLink());
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(real, 'utf8')), { b: 1 });
});

test('the hook stores private, redacted records', { skip: isWin && 'POSIX permissions' }, () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentville-hookperm-'));
  const ev = { session_id: 's1', hook_event_name: 'PreToolUse', cwd: '/x', tool_name: 'Bash', tool_input: { command: 'curl -H "Authorization: Bearer ghp_abcdefghijklmnopqrstuvwxyz123456" x' } };
  spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'hook.js')], { input: JSON.stringify(ev), env: { ...process.env, HOME: home } });
  const f = path.join(home, '.agent-office', 'sessions', 's1.json');
  assert.strictEqual(fs.statSync(path.dirname(f)).mode & 0o777, 0o700);
  assert.strictEqual(fs.statSync(f).mode & 0o777, 0o600);
  assert.ok(!fs.readFileSync(f, 'utf8').includes('ghp_'));
});

test('nobody gets in without logging in, and other sites get nothing', { timeout: 30000 }, async (t) => {
  const port = 46000 + Math.floor(Math.random() * 900);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentville-sec-'));
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), '--demo', '--no-open', '--port', String(port)], { env: { ...process.env, HOME: home, USERPROFILE: home }, stdio: 'ignore' });
  t.after(() => server.kill());
  let up = null;
  for (let i = 0; i < 40 && !up; i++) { await sleep(300); up = await raw(port, '/'); }
  const tokenFile = path.join(home, '.agent-office', 'token');
  const token = fs.readFileSync(tokenFile, 'utf8').trim();
  if (!isWin) assert.strictEqual(fs.statSync(tokenFile).mode & 0o777, 0o600, 'token file is private');

  // not logged in: no page content, no data, no token anywhere
  const anon = await fetch(`http://127.0.0.1:${port}/`);
  assert.strictEqual(anon.status, 401);
  assert.ok(!(await anon.text()).includes(token));
  assert.strictEqual((await fetch(`http://127.0.0.1:${port}/api/state`)).status, 401);
  assert.strictEqual((await fetch(`http://127.0.0.1:${port}/js/main.js`)).status, 401);
  assert.strictEqual((await fetch(`http://127.0.0.1:${port}/?token=wrong`, { redirect: 'manual' })).status, 403);

  // logging in: the token becomes an HttpOnly, SameSite=Strict cookie and leaves the URL
  const login = await raw(port, `/?token=${token}`);
  assert.strictEqual(login.statusCode, 303);
  assert.strictEqual(login.headers.location, '/');
  const set = login.headers['set-cookie'][0];
  assert.match(set, /HttpOnly/); assert.match(set, /SameSite=Strict/);
  const cookie = set.split(';')[0];

  const page = await fetch(`http://127.0.0.1:${port}/`, { headers: { Cookie: cookie } });
  assert.strictEqual(page.status, 200);
  const csp = page.headers.get('content-security-policy');
  assert.match(csp, /frame-ancestors 'none'/);
  const nonce = csp.match(/'nonce-([^']+)'/)[1];
  const html = await page.text();
  assert.ok(!html.includes(token), 'the token is never in the page');
  assert.ok(html.match(/<script[^>]*>/g).every((s) => s.includes(`nonce="${nonce}"`)));
  assert.strictEqual(page.headers.get('x-frame-options'), 'DENY');

  // other websites: wrong Host (DNS rebinding), cross-site fetch metadata, foreign Origin, missing header
  assert.strictEqual((await raw(port, '/api/state', { Host: 'evil.example', Cookie: cookie })).statusCode, 403);
  assert.strictEqual((await raw(port, '/api/state', { Cookie: cookie, 'Sec-Fetch-Site': 'cross-site' })).statusCode, 403);
  const post = (headers) => fetch(`http://127.0.0.1:${port}/api/prefs`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, ...headers }, body: '{"theme":"tokyo"}' });
  assert.strictEqual((await post({ 'X-Agentville': '1', Origin: 'https://evil.example' })).status, 403);
  assert.strictEqual((await post({})).status, 403);
  assert.strictEqual((await post({ 'X-Agentville': '1' })).status, 200);
  // prototype keys are refused
  const proto = await fetch(`http://127.0.0.1:${port}/api/prefs`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-Agentville': '1' }, body: '{"key":"__proto__","look":{"shirt":"#fff"}}' });
  assert.strictEqual(proto.status, 400);

  // files outside public/ are never served, even when logged in
  assert.strictEqual((await raw(port, '/..%2fserver.js', { Cookie: cookie })).statusCode, 403);
  // errors don't leak details
  const bad = await raw(port, '/%E0%A4%A', { Cookie: cookie });
  assert.ok(bad.statusCode >= 400);
});
