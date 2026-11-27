#!/usr/bin/env node
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const PRAGMA = "allowlist-secret";

const IGNORE = [
  /^node_modules\//,
  /^dist\//,
  /(^|\/)package-lock\.json$/,
  /(^|\/)scan-secrets\.mjs$/,
  /\.(png|jpg|jpeg|gif|ico|pdf|zip|gz)$/i,
];

const SAFE_EMAIL_DOMAINS = new Set([
  "example.com", "example.org", "example.net", "localhost",
  "controld.com",
  "users.noreply.github.com",
]);

const RULES = [
  { name: "Bearer credential", re: /Bearer\s+[A-Za-z0-9._~+/=-]{16,}/g, skip: (m) => /YOUR_|<[^>]+>|\$\{|\$[A-Z_]+|REDACTED/.test(m) },
  { name: "private key block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  {
    name: "hardcoded secret assignment",
    re: /\b(?:api[_-]?key|secret|password|passwd|token)\b\s*[:=]\s*["'`][A-Za-z0-9_\-.]{16,}["'`]/gi,
    skip: (m) => /\$\{|process\.env|YOUR_|your-|REDACTED|example|placeholder|x{6,}|0{6,}|changeme|<[^>]+>|test-/i.test(m),
  },
  {
    name: "token value in config",
    re: /\bCONTROLD_API_TOKEN(?:_READ|_WRITE)?["']?\s*[=:]\s*["']?[A-Za-z0-9._-]{12,}/g,
    skip: (m) => /YOUR_API_TOKEN/.test(m),
  },
  {
    name: "private network IP",
    re: /\b(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/g,
  },
  {
    name: "personal Windows path",
    re: /[A-Za-z]:[\\/]+Users[\\/]+[A-Za-z0-9._-]+/g,
    skip: (m) => /Users[\\/]+(?:you|YOU|user|USER|<[^>]+>)$/.test(m),
  },
];

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

function loadLocalDenylist() {
  const path = ".secret-scan-local.txt";
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
}

function historyEntries() {
  const log = execSync("git log --branches -p --no-color --format=\"@@COMMIT %h %ae %ce\"", { encoding: "utf8", maxBuffer: 512 * 1024 * 1024 });
  const entries = [];
  let commit = "";
  let file = "";
  for (const line of log.split("\n")) {
    if (line.startsWith("@@COMMIT ")) {
      const [, hash, author, committer] = line.split(" ");
      commit = hash;
      entries.push({ file: `commit ${hash}`, lineNo: 0, line: `${author} ${committer}` });
    } else if (line.startsWith("+++ b/")) {
      file = line.slice(6);
    } else if (line.startsWith("+") && !line.startsWith("+++")) {
      if (!IGNORE.some((re) => re.test(file))) entries.push({ file: `${commit}:${file}`, lineNo: 0, line: line.slice(1) });
    }
  }
  return entries;
}

function* lines() {
  const mode = process.argv[2];
  if (mode === "--history") {
    yield* historyEntries();
    return;
  }
  const files = mode === "--all"
    ? [...new Set(execSync("git ls-files -z --cached --others --exclude-standard", { encoding: "utf8" }).split("\0").filter(Boolean))]
    : process.argv.slice(2);
  for (const file of files) {
    if (IGNORE.some((re) => re.test(file))) continue;
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") findings.push({ file, lineNo: 0, rule: `unreadable: ${error.code ?? "error"}` });
      continue;
    }
    if (/\x00/.test(text)) continue;
    const all = text.split("\n");
    for (let i = 0; i < all.length; i++) yield { file, lineNo: i + 1, line: all[i] };
  }
}

const denylist = loadLocalDenylist();
const findings = [];

for (const { file, lineNo, line } of lines()) {
  for (const bad of denylist) {
    if (line.toLowerCase().includes(bad.toLowerCase())) findings.push({ file, lineNo, rule: "local denylist match" });
  }
  if (line.includes(PRAGMA)) continue;
  for (const rule of RULES) {
    for (const m of line.match(rule.re) || []) {
      if (rule.skip && rule.skip(m)) continue;
      findings.push({ file, lineNo, rule: rule.name });
    }
  }
  for (const e of line.match(EMAIL_RE) || []) {
    const domain = e.split("@")[1].toLowerCase();
    if (!SAFE_EMAIL_DOMAINS.has(domain)) findings.push({ file, lineNo, rule: "possible personal email" });
  }
}

if (findings.length === 0) {
  console.log("secret/PII scan clean");
  process.exit(0);
}
console.error(`\nsecret/PII scan found ${findings.length} issue(s):\n`);
for (const f of findings) console.error(`  ${f.file}:${f.lineNo}  [${f.rule}]`);
console.error(`
Matched values are never printed. If a match is an invented value, append the marker "${PRAGMA}" to that line.
If it is a real token or personal datum, remove it. If it was ever committed,
revoke the token in the Control D dashboard.
`);
process.exit(1);
