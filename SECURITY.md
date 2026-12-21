# Security

Agentville runs on your own machine and can open terminals for you, so it is
built to be reachable only by you.

## What it protects against

- **Other people on the same computer.** Agentville is private to your user
  account:
  - every page and API call needs a login cookie. The secret behind it lives in
    `~/.agent-office/token`, readable only by you, and is never put in the page.
    The `agentville` command opens your browser with a one-time link that sets
    an `HttpOnly`, `SameSite=Strict` cookie and removes the secret from the URL;
  - only processes that belong to you can show up as agents, and Attach only
    opens apps owned by you or the system;
  - `~/.agent-office` is `0700` and everything in it `0600`, like `~/.claude`.
    Hook records have passwords, API keys and tokens blanked out, and
    `--install-hooks` never loosens the permissions of `~/.claude/settings.json`.
- **Other machines.** The server listens on `127.0.0.1` only.
- **Websites you visit.** A page in your browser can't read your agents or use
  Attach, Hire or the editor: it has no cookie (`SameSite=Strict`), cross-site
  requests are refused outright, actions need a custom header that can't be
  sent cross-site, requests under any other host name are refused (DNS
  rebinding), the page can't be framed (clickjacking), and a strict
  Content-Security-Policy only runs Agentville's own scripts.
- **Repos you don't fully trust.** Agentville reads `git` with the repo's
  `core.fsmonitor`, signature and pager settings overridden (also for the git
  commands `gh` runs), and skips `git status` in repos that define their own
  clean/smudge filters, so a repo's config can't make it run a program. Status
  files are read only if they're small regular files (no symlinks or FIFOs).
  Prompts, branch names, PR titles and review comments are always shown as text,
  and branch names from repo files can't be passed to `gh` as options.

Agentville has **no npm dependencies**. The bundled three.js is a pinned,
unmodified MIT release, and CI actions are pinned to commit SHAs.

## What it doesn't protect against

Programs already running as **your** user can read your files, so they can do
anything you can, including use Agentville. That's true of every local tool.
Use `--no-actions` for a read-only office.

## Reporting a vulnerability

Please report privately through **GitHub → Security → Report a vulnerability**
on [Hanart-prog/agentville](https://github.com/Hanart-prog/agentville/security),
not in a public issue. You'll get a reply within a few days.
