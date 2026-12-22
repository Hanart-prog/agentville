# 🏢 Agentville

**A living office for your AI coding agents.** Stop staring at a wall of terminals.
Every Claude Code, Codex, Gemini or Aider session you have running becomes a
coworker on an isometric office floor. They sit at their desks while they work, walk
to the review room when a PR is ready, and wander off to the lounge, the pool table
or the bar when they're done.

Click anyone to see what they're working on, what they're doing right now, which
branch they're on and whether they're blocked on you, then hit **Attach** to jump
straight into their terminal.

![Agentville office with an agent's inspector open](docs/office.png)

| Tokyo Night, with a visitor dropping by | Rearranging the office in the Swiss Alps |
|---|---|
| ![Tokyo Night theme](docs/tokyo.png) | ![Edit mode](docs/edit.png) |
| **Silicon Valley, with the Googleplex, Meta and Apple Park next door** | **The same office in orbit-able 3D (press `3`)** |
| ![Silicon Valley theme](docs/valley.png) | ![3D mode](docs/3d.png) |

![A PR just merged at sunset: confetti, and the team heads to the bar](docs/party.png)

## Quick start

```bash
npx agentville-office          # your real agents
npx agentville-office --demo   # a synthetic crew, to look around
```

Or from source:

```bash
git clone https://github.com/Hanart-prog/agentville.git
cd agentville
node server.js
```

Your browser opens and logs in automatically. Agentville is private to you: if you
open **http://127.0.0.1:4800** in a new browser, run `agentville` (or the npx
command) once to log it in. After that, the address and bookmarks just work.

Want it always on? Install the `agentville` command and let it start at login:

```bash
npm install -g agentville-office    # adds the `agentville` command (or `npm link` in a clone)
agentville --install-autostart      # runs in the background, starts at login (macOS, Linux, Windows)
agentville                          # opens the office (or starts it)
agentville --uninstall-autostart    # undo
```

All you need is Node 18+. No build step, no dependencies, no telemetry. The server
only listens on `127.0.0.1`.

## How it finds your agents

Agentville does not need you to change how you run your agents. Every couple of
seconds it:

1. Lists your processes and picks out `claude`, `codex`, `gemini`, `aider`,
   `opencode`, `goose`, `amp`, `cursor-agent` and friends. That covers agents in
   Terminal, iTerm2, tmux, VS Code, Cursor and others.
2. Finds each agent's working folder and reads its git state: branch,
   uncommitted files, commits ahead of the default branch, last commit.
3. Reads the agent's own transcript to learn what it is working on:
   - Claude Code: `~/.claude/projects/<folder>/<session>.jsonl`
   - Codex: `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`
4. If `gh` is installed and logged in, checks for an open pull request on the branch.

How it sees processes and folders depends on the system: `ps` and `lsof` on macOS,
`ps` and `/proc` on Linux, and on Windows the process list plus each Claude session's
transcript (Windows doesn't let one program see another's folder).

Everything stays on your machine.

### What each status means

| Status | Where they go | How it's decided |
|---|---|---|
| 💻 **Working** | Main workspace, at a desk | A turn is in progress, or the process is busy |
| 🙋 **Needs you** | Stays at their desk with a red **!** | Waiting for tool approval, asking you a question, or waiting on plan approval |
| 🔍 **Ready for review** | Review & security room | Open PR on the branch, or committed work ahead of `main` with a clean tree |
| ☕ **Chilling** | Lounge, rec room or bar | Finished the turn and waiting for your next message |

### Exact "needs you" alerts with Claude Code hooks

Out of the box, Agentville infers that an agent is waiting on you from its
transcript, which is usually right within a few seconds. For exact, instant status,
install the hooks:

```bash
agentville --install-hooks         # backs up ~/.claude/settings.json first
agentville --uninstall-hooks       # removes only Agentville's entries
```

Each hook is a tiny script that writes the session's latest event (permission
prompt, tool use, turn finished) to `~/.agent-office/sessions/`. It prints nothing
and never blocks Claude. Sessions started after installing show a **⚡ live** badge.

### Optional: let agents report their own status

Agents can also write an `AGENT_STATUS.md` (or `OUTBOX.md`) in their folder ending
with a `STATUS` block. It overrides what Agentville infers:

```text
STATUS
branch: feat/checkout-v2
ready_for_pr: true
decision_needed: none
done: false
blockers: none
task: Rebuild the checkout flow with Stripe Elements
next: Add coupon tests
```

Run `node server.js --protocol` to print instructions you can paste into a
`CLAUDE.md` or `AGENTS.md`.

## Things to do in the office

| | |
|---|---|
| **Click an agent** | Inspector with task, current action, last message, branch, PR, folder and uptime |
| **⌨️ Attach** | Focuses the exact Terminal or iTerm2 tab, attaches to tmux, or brings VS Code / Cursor to the front |
| **🙋 Needs you** (`N`) | Jumps to the next agent waiting on you; optional desktop notifications |
| **👥 Roster** (`R`) | Everyone at a glance, sorted by urgency |
| **🎨 Themes** (`T`) | HQ Daylight, Silicon Valley, Tokyo Night, Swiss Alps, Tropical Sunset, Orbital Station, Rainy London |
| **🧊 3D** (`3`) | Switch to a real 3D office: drag to orbit, right-drag to pan, scroll to zoom, click anyone |
| **🎉 Merges** | When an agent's PR merges: confetti, cheers, and the idle crew heads to the bar (`P` for a test party) |
| **🔊 Sound** (`M`) | Optional, off by default: typing, pool balls, the coffee machine, a chime when someone needs you |
| **🛠 Edit office** (`E`) | Place, drag, rotate (`R`), duplicate (`D`) and delete furniture: pool tables, foosball, bar counters, arcade cabinets, nap pods, fish tanks… |
| **➕ Hire** | Opens a new terminal window and starts an agent in the folder you pick |
| **🎨 Customize** | Rename agents and pick their hair, outfit and accessories |
| **Visitors** (`V`) | The pizza guy, the janitor, IT, a rubber duck consultant, Mochi the cat and theme guests drop by to comment on your agents' work |

Drag to pan, scroll to zoom, `C` to recenter, `Esc` to close things. The light
follows your clock, from golden hour to night with the lamps on. Agents that have
been idle for hours are hidden; show them from the roster footer.

## Where your stuff is saved

Everything lives in `~/.agent-office/`, readable only by you:

| File | What it is | To reset |
|---|---|---|
| `layout.json` | your furniture | delete it |
| `prefs.json` | theme, agent names and looks | delete it |
| `token` | the secret your browser logs in with | delete it and restart Agentville; every browser must log in again |
| `sessions/` | the latest event from each Claude session, written by the hooks | safe to delete any time |
| `server.log` | the background server's output, when autostart is on | safe to delete |

## Options

Run `agentville --help` (or `npx agentville-office --help`, or `node server.js --help`
in a clone) to see these:

```text
agentville [options]

  --port <n>             port to listen on (default 4800)
  --demo                 a synthetic crew instead of your real agents
  --no-actions           read-only: no attach, hire or saving
  --no-open              don't open the browser
  --protocol             print the optional STATUS block agents can write
  --install-autostart    run in the background and start at login
  --uninstall-autostart  undo --install-autostart
  --install-hooks        add Claude Code hooks for exact "needs you" alerts
  --uninstall-hooks      remove only Agentville's hooks
```

The `--install-…` options need the installed `agentville` command (`npm install -g
agentville-office`), since they point at files that must stay put; `npx` refuses them.

## Notes

- **Works on macOS, Linux and Windows.** What Attach can do depends on where the
  agent runs:

  | | macOS | Linux | Windows |
  |---|---|---|---|
  | Terminal app | exact tab (Terminal, iTerm2) | brings the window forward (needs `xdotool`, X11) | brings the window forward |
  | tmux | reattaches in a new window | reattaches in a new window | — |
  | VS Code / Cursor | opens the exact Claude conversation | same | same |

- **First Attach on macOS:** macOS asks whether Agentville may control Terminal or
  iTerm2. Allow it in System Settings › Privacy & Security › Automation.
- **Windows** can't see which folder another program is in, so Agentville reads
  it from each Claude session's transcript. Brand-new sessions show up once you
  send them a first message.
- **3D mode** uses [three.js](https://threejs.org) (MIT), bundled in
  `public/vendor/three`, so everything works offline.
- Two agents in the same folder are told apart by their transcripts. For clean
  status, give each agent its own git worktree:
  `git worktree add ../my-app-pete -b pete/feature`.

## Security

Agentville is private to your user account: it only listens on `127.0.0.1`,
needs a login cookie for everything, keeps its files readable only by you,
blanks secrets out of what it stores, refuses other websites and other users'
processes, and reads `git` in untrusted repos without running anything. See [SECURITY.md](SECURITY.md), which also explains how
to report a vulnerability privately.

## License

MIT
