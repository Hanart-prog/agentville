'use strict';
// Blank out things that look like secrets before text is stored or shown:
// API keys and tokens, bearer headers, password=... style assignments, URL credentials.
const PATTERNS = [
  [/\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g, '[redacted]'],
  [/\b(sk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,})/g, '[redacted]'],
  [/\b(xox[abprs]-[A-Za-z0-9-]{10,})/g, '[redacted]'],
  [/\b(AKIA[0-9A-Z]{16})\b/g, '[redacted]'],
  [/\b(AIza[0-9A-Za-z_-]{30,})/g, '[redacted]'],
  [/\b(npm_[A-Za-z0-9]{30,})/g, '[redacted]'],
  [/(bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[redacted]'],
  [/(:\/\/[^\s/:@]+:)[^\s/@]+@/g, '$1[redacted]@'],
  [/(\b[\w-]*(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|auth)[\w-]*\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s"']+)/gi, '$1[redacted]'],
  // `--password hunter2`, `aws_secret_access_key "..."`: clearly secret names followed by a space
  [/(\b[\w-]*(?:password|passwd|secret|api[_-]?key|access[_-]?key)[\w-]*\s+)(?!\[redacted\])("[^"]*"|'[^']*'|[^\s"'-][^\s"']*)/gi, '$1[redacted]'],
];

function redact(text) {
  if (typeof text !== 'string' || !text) return text;
  let s = text;
  for (const [re, to] of PATTERNS) s = s.replace(re, to);
  return s;
}

module.exports = { redact };
