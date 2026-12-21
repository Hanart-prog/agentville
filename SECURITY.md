# Security

Agentville runs on your own machine and can open terminals for you, so it is
built to be reachable only by you.

## What it protects against

- **Other machines.** The server listens on `127.0.0.1` only. Nothing on your
  network or the internet can connect to it.
- **Websites you visit.** A page in your browser can't read your agents or use
  Attach, Hire or the editor:
  - every action needs a random token that only Agentville's own page receives,
    and requests from other origins are refused;
  - requests that arrive under any other host name are refused, which stops
    DNS-rebinding tricks;
  - the page can't be framed by other sites (no clickjacking), and a strict
    Content-Security-Policy only lets Agentville's own scripts run.
- **Repos you don't fully trust.** Agentville reads `git` status in every
  agent's folder with `core.fsmonitor` disabled, so a repo's config can't make it
  run a program. Prompts, branch names, PR titles and review comments are always
  shown as text, never as HTML.
- **Your settings.** Saved layouts and looks are checked before they're written,
  and `--install-hooks` backs up `~/.claude/settings.json` first. The hook script
  never prints anything and always exits 0, so it can't block or steer Claude.

Agentville has **no npm dependencies**. The bundled three.js is a pinned,
unmodified MIT release.

## What it doesn't protect against

Programs already running as your user can do anything you can, including talk
to Agentville. That's true of every local tool. Use `--no-actions` for a
read-only office.

## Reporting a vulnerability

Please report privately through **GitHub → Security → Report a vulnerability**
on [Hanart-prog/agentville](https://github.com/Hanart-prog/agentville/security),
not in a public issue. You'll get a reply within a few days.
