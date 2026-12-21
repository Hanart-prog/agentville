#!/usr/bin/env node
// Claude Code hook: records what each session is doing so Agentville knows the
// exact moment an agent needs you. It never blocks Claude: no output, always exit 0.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { redact } = require('./redact.js');

const DIR = path.join(os.homedir(), '.agent-office', 'sessions');
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { input += c; if (input.length > 1e6) process.exit(0); });
process.stdin.on('end', () => {
  try {
    const e = JSON.parse(input);
    const id = String(e.session_id || '').replace(/[^\w-]/g, '');
    if (!id) return;
    // private to you: these records hold commands and file paths
    fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
    try { fs.chmodSync(DIR, 0o700); fs.chmodSync(path.dirname(DIR), 0o700); } catch { }
    const file = path.join(DIR, id + '.json');
    let rec = {};
    try { rec = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { }
    const ev = {
      event: e.hook_event_name,
      at: Date.now(),
      tool: e.tool_name || undefined,
      type: e.notification_type || undefined,
      message: typeof e.message === 'string' ? redact(e.message.slice(0, 300)) : undefined,
      detail: e.tool_input ? summarize(e.tool_name, e.tool_input) : undefined,
    };
    rec.session_id = id;
    rec.cwd = e.cwd || rec.cwd;
    rec.transcript_path = e.transcript_path || rec.transcript_path;
    rec.last = ev;
    rec.history = [ev, ...(rec.history || [])].slice(0, 8);
    const tmp = file + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(rec), { mode: 0o600 });
    fs.renameSync(tmp, file);
    if (e.hook_event_name === 'SessionEnd') setTimeout(() => { try { fs.unlinkSync(file); } catch { } }, 0);
  } catch { /* never get in Claude's way */ }
});

function summarize(tool, input) {
  if (!input || typeof input !== 'object') return undefined;
  const v = input.command || input.file_path || input.pattern || input.url || input.query || input.description || '';
  return redact(String(v).replace(/\s+/g, ' ')).slice(0, 120) || undefined;
}
