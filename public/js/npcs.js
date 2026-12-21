// Visitors who drop by, pick an agent, and say something about what they're up to.
import { app } from './main.js';
import { sim, Actor } from './sim.js';
import { ENTRY, W, H } from './world.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const enabled = () => localStorage.getItem('npcs') !== '0';

// {name} {branch} {repo} {dirty} {ahead} {pr} {doing} are filled from the agent they visit.
const VISITORS = [
  { id: 'pizza', name: 'Pizza Guy', look: { skin: '#eac2a0', hair: '#1f1a17', style: 'short', shirt: '#c0392b', pants: '#2d3442', acc: 'cap', capColor: '#c0392b' }, prop: 'pizza',
    lines: { any: ['Large pepperoni for… {name}? Note says “extra cheese, zero merge conflicts”.', 'Pizza for {repo}! Tip is a green CI run.', 'Who orders pizza to a {branch} branch? Respect.'], working: ['{name}, you’ve been typing for hours. Eat something.'], idle: ['Finally someone with time to eat! 🍕'] } },
  { id: 'janitor', name: 'Gary (Janitor)', look: { skin: '#b97f5a', hair: '#8c8c8c', style: 'short', shirt: '#5a7d9a', pants: '#3b4b63', acc: 'none' }, prop: 'mop',
    lines: { any: ['Mind your feet, just mopped the main branch.', 'Somebody spilled semicolons all over the lounge again.'], dirty: ['Who left {dirty} uncommitted files lying on the floor?', '{dirty} uncommitted files, {name}? I’m not sweeping those up.'], idle: ['Must be nice, sitting around. I’ve got stack traces to scrub.'] } },
  { id: 'it', name: 'Dwayne from IT', look: { skin: '#d6a17d', hair: '#4a2f1d', style: 'curly', shirt: '#2fb3b3', pants: '#272727', acc: 'glasses' }, prop: 'laptop',
    lines: { any: ['Have you tried clearing your context window and turning it back on?', 'Reminder: rotate your API keys. Not into Slack this time.', 'Did someone install a 4th package manager?'], blocked: ['Ticket says “{name} blocked, human unresponsive”. Classic.'], working: ['{name}, your fans sound like a jet engine. Whatcha building?'] } },
  { id: 'duck', name: 'Rubber Duck Consultant', render: 'duck',
    lines: { any: ['Quack. Walk me through it line by line, {name}.', 'Quack? (Have you considered that the bug is in the part you were sure about?)', 'Quack quack. (Invoice to follow.)'], blocked: ['Quack. (Explain the problem out loud. I’ll wait.)'] },
    replies: ['…oh. OH. I see the bug now. Thanks, Duck.', 'Worth every penny 🦆', 'Wow, you really get me.'] },
  { id: 'cat', name: 'Mochi', render: 'cat', speed: 1.8, stay: 3,
    lines: { any: ['Meow.', 'Mrrrp? (translation: your tests are flaky)', '*sits directly on {name}’s keyboard*', '*knocks {name}’s coffee off the desk*', 'Purrrr… (approves of {branch})'] },
    replies: ['Mochi, NO. That was my keyboard.', 'Aww, who’s a good code reviewer.', 'Commit message is now “gggggggggggg”. Thanks Mochi.', '*pets cat* *forgets entire task*'] },
  { id: 'guard', name: 'Officer Byte', look: { skin: '#5e3a24', hair: '#1f1a17', style: 'short', shirt: '#1f3a5f', pants: '#1f2533', acc: 'cap', capColor: '#1f3a5f', kind: 'guard' },
    lines: { any: ['Routine check. Any secrets in that .env, {name}?', 'Badge and test coverage, please.'], review: ['Security review for {pr}. Nobody leaves until the linter passes.', 'I’m going to need to see some tests for {pr}.'], dirty: ['{dirty} unstaged files? Suspicious.'] } },
  { id: 'pm', name: 'Brenda (PM)', look: { skin: '#f6d7c3', hair: '#c98b3f', style: 'long', shirt: '#555c6b', pants: '#2d3442', acc: 'none', kind: 'pm' }, prop: 'coffee',
    lines: { any: ['Love it. Can it also be AI-powered? Shipping Friday?', 'Quick one, {name}: what if the button was… bigger?', 'Just circling back to touch base on the sync about syncs.'], working: ['How close is “{doing}” to done? Ballpark. Hours. Minutes?'], review: ['{pr} looks great! Can we add 3 more features before merge?'], blocked: ['Blocked? Have you tried being unblocked?'] } },
  { id: 'intern', name: 'Tyler (Intern)', look: { skin: '#eac2a0', hair: '#e3c27a', style: 'spiky', shirt: '#f4f1ea', pants: '#3b4b63', acc: 'none', kind: 'intern' }, prop: 'clipboard',
    lines: { any: ['Is it normal that I pushed to main? Asking for a friend.', 'What does “{branch}” mean? Is that a vibe?', 'I read the docs. All of them. Was that wrong?'], working: ['Can I watch you code, {name}? I’ll be quiet. Mostly.'], idle: ['{name}, wanna play foosball? Please? I have no tasks.'] } },
  { id: 'courier', name: 'Courier', look: { skin: '#8d5a3b', hair: '#1f1a17', style: 'bald', shirt: '#f2b134', pants: '#5a4632', acc: 'cap', capColor: '#6b4f3a' }, prop: 'package',
    lines: { any: ['Package for {name}: 47 npm deprecation warnings. Sign here.', 'Delivery: one (1) left-pad. Fragile.', 'Got a box of fresh dependencies for {repo}. Lockfile not included.'] } },
  { id: 'recruiter', name: 'Chad (Recruiter)', look: { skin: '#f6d7c3', hair: '#7a4a26', style: 'short', shirt: '#4f7fbf', pants: '#2d3442', acc: 'glasses' },
    lines: { any: ['{name}! Ever thought about joining a stealth startup? We have kombucha.', 'Saw your work on {repo}. Rockstar ninja 10x vibes. Let’s chat.'] } },
  // theme specials
  { id: 'chef', theme: 'tokyo', name: 'Kenji (Ramen Chef)', look: { skin: '#eac2a0', hair: '#1f1a17', style: 'short', shirt: '#f4f1ea', pants: '#272727', acc: 'chef' }, prop: 'ramen',
    lines: { any: ['Ramen for the night shift! 🍜 Extra chashu for {name}.', 'Late night in Shibuya, {name}? Broth is hot, code is hotter.'] } },
  { id: 'yeti', theme: 'alps', name: 'Yeti', render: 'yeti', speed: 2.1,
    lines: { any: ['ROAR. (Hot cocoa for {name}?)', '*leaves snowy footprints across the main branch*', 'Rrraaawr. (Nice {branch} branch. Very alpine.)'] },
    replies: ['…is that the yeti? Again?', 'Thanks for the cocoa, big guy ☕', 'Please stop shedding on the keyboards.'] },
  { id: 'lifeguard', theme: 'tropical', name: 'Lifeguard Leilani', look: { skin: '#b97f5a', hair: '#1f1a17', style: 'long', shirt: '#d94f6b', pants: '#e3c27a', acc: 'none' }, prop: 'flag',
    lines: { any: ['No running in the codebase! 🏖️', 'Sunscreen check, {name}. Also, did you write tests?', 'Waves are 4ft, PRs are 400 lines. Both dangerous.'] } },
  { id: 'alien', theme: 'space', name: 'Zorp', look: { skin: '#7ddc6f', hair: '#7ddc6f', style: 'bald', shirt: '#6a4cff', pants: '#2b2f38', acc: 'antenna' },
    lines: { any: ['Take me to your tech lead.', 'On my planet, we deploy on Fridays. We are a very brave species.', 'Fascinating. You type to a machine… and another machine types back.'] } },
  { id: 'vc', theme: 'valley', name: 'Blake (VC)', look: { skin: '#f6d7c3', hair: '#e3c27a', style: 'short', shirt: '#2d3a4a', pants: '#c2b59b', acc: 'none', kind: 'pm' }, prop: 'coffee',
    lines: { any: ['Love the vibe. Have you considered pivoting to agents?', 'What’s your moat, {name}? Besides the pool table.', 'We’re leading the seed. Valuation is 10× whatever {repo} is worth.', 'Just got back from a 4-hour “walk and talk” on Sand Hill Road.'], working: ['{name}, what if “{doing}”… but as a platform?'], review: ['Is {pr} a Series A feature or a Series B feature?'], idle: ['Resting? In this economy? Hustle, {name}.'] },
    replies: ['We’re pre-revenue but post-vibes.', 'Our moat is the snack bar 🍫', 'Can we circle back after my standup?'] },
  { id: 'bobby', theme: 'london', name: 'Constable Pike', look: { skin: '#f6d7c3', hair: '#4a2f1d', style: 'short', shirt: '#1b2438', pants: '#1b2438', acc: 'bobby' }, prop: 'umbrella',
    lines: { any: ['Evening, {name}. Bit of a drizzle in {repo} today.', 'Elementary — the bug is in the cache.', 'Mind the gap… between your tests and your coverage.'] } },
];

const REPLIES = {
  working: ['Can’t talk — compiling.', 'Mid-refactor, give me five minutes!', 'I’m in the zone 🎧', 'Shh, the tests can hear you.', 'Sure, put it on my desk. Next to the other 12 things.'],
  idle: ['Honestly? Sounds great.', 'Finally, someone appreciates me.', 'I have time. Too much time.', 'Say more. I’m on break ☕'],
  blocked: ['I’d love to, but I’m waiting on the human.', 'Blocked. Again. Tell my boss.', 'Can you go poke my human for me?', 'I’ve been staring at this prompt for ages.'],
  review: ['Can you approve my PR while you’re here?', 'I’m just refreshing GitHub. It’s fine.', 'Please be gentle with the comments.', 'LGTM? LGTM? Anybody? 🙏'],
};

const CHATTER = [
  ['Tabs or spaces?', 'Whatever the formatter says. I have no opinions anymore.'],
  ['Did you see the size of that last PR?', '400 files. Reviewer just closed their laptop and walked away.'],
  ['Who wrote this regex?', 'git blame says… me. Two hours ago.'],
  ['Best variable name you’ve seen today?', '`data2_final_REAL`. Beautiful.'],
  ['Foosball rematch later?', 'You’re on. Loser writes the docs.'],
  ['My human said “quick change” 3 hours ago.', 'Classic. Mine said “should be easy”.'],
  ['How’s your context window?', 'Packed. I’m forgetting my own name. Wait, who am I?'],
  ['Anyone know why the build is red?', 'It’s always DNS.'],
  ['I just wrote tests for code I haven’t written yet.', 'TDD king 👑'],
  ['Coffee machine is making that noise again.', 'Pretty sure it’s running a migration.'],
];

function fill(line, ag) {
  if (!ag) return /\{/.test(line) ? null : line;
  const g = ag.git || {};
  const vars = { name: ag.name, branch: g.branch, repo: g.repo, dirty: g.dirty || null, ahead: g.ahead || null, pr: ag.pr ? `PR #${ag.pr.number}` : null, doing: ag.doing ? ag.doing.replace(/^\S+\s/, '').slice(0, 40) : null };
  let ok = true;
  const out = line.replace(/\{(\w+)\}/g, (_, k) => { if (vars[k] === null || vars[k] === undefined || vars[k] === '') ok = false; return vars[k]; });
  return ok ? out : null;
}
function lineFor(v, ag) {
  const L = v.lines;
  const pools = [];
  if (ag) {
    if (L[ag.status]) pools.push(L[ag.status]);
    if (L.dirty && ag.git && ag.git.dirty > 2) pools.push(L.dirty);
  }
  pools.push(L.any);
  for (const pool of pools.sort(() => Math.random() - 0.5)) {
    const opts = pool.map((l) => fill(l, ag)).filter(Boolean);
    if (opts.length) return pick(opts);
  }
  return '…';
}

function besideTile(target) {
  const nav = app.office.nav;
  const tx = Math.floor(target.x), ty = Math.floor(target.y);
  const opts = [];
  for (let r = 1; r <= 3 && !opts.length; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
    if (Math.abs(dx) + Math.abs(dy) !== r) continue;
    const x = tx + dx, y = ty + dy;
    if (nav.free(x, y) && !nav.spots.some((s) => s.x === x && s.y === y)) opts.push({ x, y });
  }
  return opts.length ? pick(opts) : null;
}
function faceToward(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  a.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'E' : 'W') : (dy > 0 ? 'S' : 'N');
}
function walk(a, x, y) {
  return new Promise((resolve) => {
    a.onArrive = () => { a.onArrive = null; resolve(); };
    a.goTo(x, y);
    if (!a.path.length) { a.onArrive = null; resolve(); }
  });
}

let visiting = null;
async function visit(v, forced) {
  const a = new Actor('npc-' + v.id + '-' + Date.now(), { kind: 'npc', name: v.name, render: v.render || 'person', look: v.look, speed: v.speed || 2.3 });
  a.drawOpts = { prop: v.prop };
  sim.actors.set(a.id, a);
  visiting = a;
  sim.log(v.render === 'cat' ? '🐈' : v.render === 'duck' ? '🦆' : '🚪', `${v.name} dropped by`);
  try {
    const stops = v.stay || (Math.random() < 0.45 ? 2 : 1);
    const used = new Set();
    for (let i = 0; i < stops; i++) {
      const present = [...sim.actors.values()].filter((x) => x.kind === 'agent' && !x.leaving && x.arrived && !used.has(x.id));
      const target = forced && i === 0 ? sim.actors.get(forced.id) || null : present.length ? pick(present) : null;
      if (!target) {
        const t = app.office.nav.randomTileIn(pick(['lounge', 'rec', 'bar']));
        await walk(a, t.x, t.y);
        a.say(pick(['Hello? Anyone here?', 'Huh. Empty office. I’ll leave this here.', 'Is everyone on a coffee break?']), 4000, 'npc');
        await wait(4500);
        break;
      }
      used.add(target.id);
      const spot = besideTile(target);
      if (spot) await walk(a, spot.x, spot.y);
      if (target.leaving) continue;
      faceToward(a, target);
      a.say(forced && i === 0 && forced.line ? forced.line : lineFor(v, target.data), 5200, 'npc');
      await wait(2600);
      const replies = v.replies && Math.random() < 0.6 ? v.replies : REPLIES[target.data.status] || REPLIES.idle;
      if (!target.leaving) target.say(pick(replies), 4200);
      await wait(4600);
      if (v.render === 'cat' && Math.random() < 0.5) { a.drawOpts.pose = 'nap'; a.pose = 'nap'; await wait(6000); a.drawOpts.pose = null; }
    }
  } finally {
    a.leaving = true;
    await walk(a, ENTRY.x, ENTRY.y);
    visiting = null;
  }
}

function nextVisitor() {
  const theme = app.office.themeId;
  const pool = VISITORS.filter((v) => !v.theme || v.theme === theme);
  const special = pool.filter((v) => v.theme === theme);
  return special.length && Math.random() < 0.35 ? pick(special) : pick(pool);
}

// ---------------------------------------------------------------- idle chatter between agents
function chatter() {
  const idle = [...sim.actors.values()].filter((a) => a.kind === 'agent' && !a.leaving && a.arrived && a.data.status !== 'working' && (!a.bubble || performance.now() > a.bubble.until));
  for (const a of idle.sort(() => Math.random() - 0.5)) {
    const b = idle.find((o) => o !== a && Math.abs(o.x - a.x) + Math.abs(o.y - a.y) <= 5);
    if (!b) continue;
    const [q, r] = pick(CHATTER);
    a.say(q, 4200);
    setTimeout(() => { if (!b.leaving) b.say(r, 4400); }, 2400);
    return;
  }
}

// ---------------------------------------------------------------- the roomba
function roomba() {
  const r = new Actor('npc-roomba', { kind: 'npc', name: 'Roomba', render: 'roomba', speed: 1.1, alpha: 1, x: 10.5, y: 11.5 });
  r.hideTag = true;
  sim.actors.set(r.id, r);
  const roam = async () => {
    for (;;) {
      const t = app.office.nav.randomTileIn(pick(['main', 'lounge', 'rec', 'bar', 'review']));
      await walk(r, t.x, t.y);
      await wait(1500 + Math.random() * 4000);
      if (Math.random() < 0.08) r.say(pick(['*bonk*', 'beep boop 🧹', '*vacuums a stray semicolon*']), 2500, 'npc');
    }
  };
  roam();
}

export const npcs = { visitNow: () => { if (!visiting) visit(nextVisitor()); }, VISITORS };

const CI_LINES = ['Your build is red, {name}. {check} failed. Step away from the merge button.', 'Security! Nobody merges with a failing {check}.', '{name}, {check} is down. I’m going to need you to fix that.'];

export function init() {
  sim.on('ci-failed', (ag) => {
    if (!enabled() || visiting) return;
    const guard = VISITORS.find((v) => v.id === 'guard');
    const check = (ag.pr.checks.failing[0] || 'CI');
    visit(guard, { id: ag.id, line: pick(CI_LINES).replace('{name}', ag.name).replace('{check}', check) });
  });
  roomba();
  const schedule = () => setTimeout(async () => {
    if (enabled() && !visiting && !document.hidden) visit(nextVisitor());
    schedule();
  }, 40000 + Math.random() * 50000);
  setTimeout(() => { if (enabled() && !visiting) visit(nextVisitor()); }, 9000);
  schedule();
  setInterval(() => { if (enabled() && !document.hidden && Math.random() < 0.6) chatter(); }, 18000);
  app.hooks.key.push((e) => { if (e.key === 'v' || e.key === 'V') npcs.visitNow(); });
}
