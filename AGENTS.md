# AGENTS.md

## Local checkout for development and validation

Always develop and validate this MCP server against the local checkout, using its configured local MCP entry. Rebuild when needed and reconnect after code changes.

If that local server fails or is unavailable, report the local error. You may use its deployed MCP Hub counterpart for read-only information or debugging. Clearly state that Hub was used, why, and which findings came from it. Hub results do not validate the local build: keep the local failure unresolved until it is fixed and retested locally, or explicitly handed back as blocked. Never report local success based on Hub results.

This exception permits no Hub writes and does not bypass existing account, sandbox, permission or deliberate-disable restrictions. Other Hub services remain available under their normal rules.

## What this is

An MCP server wrapping the Control D REST API. See [README.md](README.md) for
scope. Published to npm as `mcp-controld`. Repo model: own repo, no vendor
code. [PLAN.md](PLAN.md) holds the dated research plan and endpoint inventory;
it is history, and the code wins where they differ.

## Repository policy

**THIS REPO IS PUBLIC** (github.com/Fundryi/MCP-ControlD, MIT).

**Treat every commit as already public.** Git history is forever: a secret
committed and then deleted is still in the history, and it is exposed the moment
it is pushed. There is no "clean it up later" step that works.

- **Releases are cut by hand, not from CI. Do not add a release workflow.** One
  maintainer publishing a few versions a year does not need a CI job, an npm
  token to rotate, and a tag ritual. `prepublishOnly` runs the tests and
  `prepare` rebuilds `dist/`, which covers what a release job would have
  protected. CI runs the tests on pushes to `main` and on pull requests. The publish procedure itself is
  maintainer-only and lives in `CLAUDE.local.md`.
- Own repo: every tracked file is ours. No upstream, no fork ledger.

## Secrets and placeholders

Before writing anything to a tracked file:

**Never commit**

- API tokens, of any scope, in any form — including partial or "expired" ones
- Your Control D account or organization IDs
- Real profile IDs, resolver IDs, device IDs, or device names
- Real IP addresses from an account (home IP, known-IPs responses, resolver IPs)
- Real domains from anyone's block/allow lists
- MCP client config files (`claude_desktop_config.json`, `.mcp.json`) — they embed tokens
- Raw API responses captured from a live account
- Personal notes, scratch files, or TODOs about your own network

**In docs, examples, tests, and error messages, use placeholders:**

| Real thing | Use instead |
|---|---|
| token | `YOUR_API_TOKEN` |
| profile ID | `1234567890` |
| device/resolver ID | `abcdefghij` |
| IP | `203.0.113.10` (RFC 5737 / TEST-NET) |
| domain | `example.com` |

**Real values go in `CLAUDE.local.md`.** That file is gitignored and Claude Code
loads it alongside this one, so it is the correct home for account IDs, profile
IDs, device names, home IPs, personal test domains, and any maintainer-only
procedure. Read from it freely; never copy a value out of it into a tracked
file. If you learn a real account detail during a session, write it there — not
here, and not in code comments.

**Fixtures must be hand-written or scrubbed.** If you capture a real response to
understand a shape, scrub every ID, IP, domain, and name before it lands in a
tracked file. Live captures go in `fixtures/live/` (gitignored) and stay there.

**Secrets only come from the environment.** `CONTROLD_API_TOKEN_READ` and the
optional `CONTROLD_API_TOKEN_WRITE`, read at runtime (`CONTROLD_API_TOKEN` is
still accepted for older setups). Never a default value in code, never a config
file, never a CLI arg (it shows up in process lists and shell history).

**Never log or echo a token.** Not at debug level, not in a stack trace, not in
an MCP error response, not in a "check your config" message. If an error needs
to reference a token, name the variable and nothing else. Redact `authorization`
headers before logging any request.

If you are unsure whether a value is personal, it is. Use a placeholder.

**Secret scan.** `npm run scan:secrets` (`scripts/scan-secrets.mjs --all`) is a
heuristic scan of the tracked and untracked, not ignored text files in the
working tree (minus `node_modules/`, `dist/`, the lockfile and images) for bearer tokens, token values in config lines,
private keys, hard-coded secrets, private IPs, Windows user paths and e-mail
addresses outside placeholder domains. Personal values (IDs, device names, home
IP, user name) go one per line into the gitignored `.secret-scan-local.txt`;
copy `.secret-scan-local.txt.example` on a new clone. The local denylist
applies even on a line marked `allowlist-secret`. Findings name the file, line
and rule, never the matched value, so CI logs stay clean. `npm run scan:history`
heuristically checks author and committer e-mails and the text added in patches
reachable from local branches; it is not a complete history audit. CI runs
`scan:secrets` only; run it before every push. There are no git hooks. `.secret-scan-local.txt.example` and
`scripts/scan-secrets.mjs` are tracked templates and tooling, not secrets;
`.gitignore` re-includes them past its `*secret*` rule.

## Safety rules

- Write operations (anything that changes a profile, filter, rule, or endpoint)
  must be obviously named as such and must not be triggered as a side effect of
  a read tool. `controld_request_write` is the one deliberate exception: it is a
  generic escape hatch, so it is annotated destructive and gated on the write
  credential like every other write tool.
- **Two-token auth.** `CONTROLD_API_TOKEN_READ` signs GETs,
  `CONTROLD_API_TOKEN_WRITE` signs everything else, and write tools are not
  registered without a write credential. The older single-token setup still
  works and still needs `CONTROLD_ENABLE_WRITES=1`, so upgrading never silently
  grants write access. Never route a GET through the write credential.
- The server has no confirm step. The instructions and the skill tell the agent
  to get a clear yes before deleting a folder, device or profile, setting a
  Block or Redirect default rule, `controld_update_organization`, and creating,
  updating or deleting an internal domain.
- **Only GET is retried.** A write can take effect before the failure reaches
  us, and a 429 carries no promise the request was rejected before it ran.
- Any new path built from user input goes through `apiPath` or `segment`. Never
  hand a raw string to `client.request`, and never resolve a path with
  `new URL(path, base)` — that lets `//host` retarget the request and carry the
  token off-site.
- Before sending credentials to a caller-supplied whole URL, call
  `assertAllowedHost`.
- Both fetches in `src/client.ts` use `redirect: "manual"`, and
  `refuseRedirect` fails Fetch redirect statuses (301, 302, 303, 307, 308) and
  opaque redirects, naming the status when there is one. Following a redirect
  would send a write's body and `X-Force-Org-Id` to the target, or turn a write
  into a GET there that still reports success.
- The escape hatches check the path; `controld_request_write` also limits the
  method to POST, PUT, PATCH and DELETE and checks the body's shape and
  encoding. Nothing checks the body against the endpoint.

## The API

- Base URL: `https://api.controld.com`
- Auth: `authorization: Bearer <token>`
- Tokens are `read` or `write` scoped and can be IP-restricted
- Docs: https://docs.controld.com/reference/get-started
- Changelog: https://docs.controld.com/changelog (product releases; no separate
  API changelog found, so compare the reference against `PLAN.md` when checking
  for API changes)

Docs pages are JS-rendered, so plain fetching returns empty shells. Use
https://docs.controld.com/llms.txt for the page index, and fetch individual
`docs.controld.com/reference/<slug>` pages by the exact slug listed there.
Appending `.md` to a reference URL returns raw markdown with the full OpenAPI
fragment.

**Never guess an endpoint path, parameter name, or response shape.** Read the
doc page for it first. If the page can't be fetched, say so instead of inventing
a signature.

## Open questions

Design and endpoint inventory are settled — see [PLAN.md](PLAN.md).

- `controld_update_organization` is **unverified**. Control D documents the
  fields for `PUT /organizations` but no identifier parameter, so how the target
  organization is chosen is an inference. Confirming it needs a live
  organization account. The tool says so in its own description.
- The four internal-domain tools (`/network-settings/internal-domains`) are
  **unverified** too: built from the reference pages, never run against a live
  organization. Each says so in its own description.

## Always the latest version

Everything tracks its latest release: Node LTS, every npm package, the MCP
SDK. Before pinning or bumping anything, check the live source
(`npm view <pkg> version`, `https://nodejs.org/dist/index.json`) on the day.
Never copy a version number from a sibling repo, an old note or memory. Run
`npm outdated` before closing a change.

Node: 26 (active LTS since 2026-10-28). `engines`, `@types/node` and the CI
matrix follow it; move them together when the next LTS starts.

One exception: `@modelcontextprotocol/server` and `client` are held to one
minor (`~`) and move together. The SDK says the `extensions` wiring that serves
our skill may change in a minor release, and a caret range hands that release to
every new install untested. Take each new SDK minor promptly: `~` also holds
back security fixes that ship only there.

## MCP protocol and SDK

The server speaks MCP 2026-07-28 (stateless, no `initialize`) and the older
revisions 2024-10-07 to 2025-11-25 on one stdio command. That needs SDK v2.

- **TypeScript + `@modelcontextprotocol/server` (SDK v2), stdio transport.**
  Use `@modelcontextprotocol/server` at runtime and `@modelcontextprotocol/client`
  in tests. Never add `@modelcontextprotocol/sdk`. v1 stops at 2025-11-25,
  1.30.x included.
- `src/index.ts` starts with `serveStdio(buildServer)`. Do not go back to
  `server.connect(new StdioServerTransport())`: that serves only the 2025 era.
- `serveStdio` may call `buildServer` more than once per process. Keep state
  at module level, never on the server object.
- A tool fails by throwing. `registerTool` in `src/tools.ts` redacts the
  message, and `McpServer` turns the throw into an `isError: true` result. The
  SDK rejects an unknown tool with -32602. Do not build error results by hand.
- A Control D error keeps its HTTP status, and its code when Control D sends
  one, in the message text (`src/client.ts`). Control D answers an unknown path
  with 403 / 40301 "no access", so without them a wrong path reads as a token
  problem.
- `readOnlyHint` comes from the list a tool is in: `readAnnotations` for read
  and diagnostic tools, write or destructive annotations for write tools.
  `registerTools` refuses to start if one is wrong. A wrong hint tells hosts a
  write is safe.
- `INSTRUCTIONS` in `src/instructions.ts` goes to every client on connect. It
  stays under 4000 characters (clients cut at 4096) and stays an orientation,
  not a catalog. A test enforces the budget. Update it when the first calls,
  the error shape or the read/write split change.
- Some clients show only the instructions, others only the skill. Each carries
  the stand-alone set on its own (see the mcp-blueprint skill). When a tool's
  name, inputs or behavior change, update the skill in the same change.
- `skills/controld-mcp/` is served to clients that request the Skills
  extension: `src/index.ts` loads it once with `loadSkills` and passes it to
  `McpServer` in the `extensions` option in `buildServer`. If the load fails, it logs to stderr and the server runs with
  its tools and instructions but without the extension. It ships in the npm
  package (`files`). The skill is public: placeholders only.
- To check a protocol change for real, connect the built server with the v2
  client three ways (`versionNegotiation` mode `"legacy"`,
  `{ pin: "2026-07-28" }`, `"auto"`) and once with a v1 client.

## Code rules

- Tool definitions live in `src/tools-read.ts`, `src/tools-diagnostics.ts` and
  `src/tools-write.ts`; `src/tools.ts` registers them, write tools only with a
  write credential. Shared schemas and annotations are in `src/tools-shared.ts`.
- Tool names are `controld_<verb>_<thing>`. Arguments are snake_case. Input
  schemas are strict Zod objects.
- stdout carries only MCP messages. Logs go to stderr.
- Regeneration: `npm run build`, then `npm run gen:tool-docs` for
  `docs/TOOLS.md` after any tool change.

## Tests

- `npm test`: builds, checks `docs/TOOLS.md` with `gen-tool-docs.mjs --check`,
  then runs the `test/*.test.ts` files with `node:test` through `tsx`. Fixtures, a
  stubbed `fetch` and loopback HTTP servers only. No test touches a live account.
- The drift guards live in `test/tools.test.ts`, in the three tests titled
  "built server: ...", "built server serves the controld-mcp skill: ..." and
  "agent texts: ...". They start `dist/index.js` with an invented token and a
  loopback base URL in read-only and write mode, and check: the same
  instructions in both modes under 4000 characters; the read/write split of the
  tool lists; the skill's name, exact served files, digests and presence in
  `npm pack --dry-run`; every `controld_` name (or prefix) in the agent texts
  against the write-mode list; README's tool tables against that list; and a
  short list of must-carry phrases. The phrases only prove the words are there,
  not that the sentence around them is true. Extend these tests.
- Control D error codes come from Control D, not from a fixed set in the code,
  so there is no error-code guard.
- Only a live run proves a tool works against Control D. Live checks are
  gitignored scripts under `scratch/` and read-only unless the owner says
  otherwise.

## Agent texts are part of every change

Every change runs the mcp-blueprint change workflow.

Every text is ours (own repo).

| Text | Path | Generated or hand-written | Guarded by |
|---|---|---|---|
| Tool definitions: name, description, schema, annotations | `src/tools-read.ts`, `src/tools-diagnostics.ts`, `src/tools-write.ts`, `src/tools-shared.ts` | hand-written | startup annotation check in `registerTools`; tool tests |
| Error messages | `src/client.ts`, `src/tools.ts`, `src/index.ts`, tool handlers | hand-written | client and tool tests |
| Connect instructions | `src/instructions.ts` | hand-written | name guard, budget, must-carry words |
| Served skill | `skills/controld-mcp/SKILL.md` | hand-written | skill served, name guard, must-carry words |
| Tool reference | `docs/TOOLS.md`; intro prose in `scripts/gen-tool-docs.mjs` | generated (intro hand-written) | `gen-tool-docs.mjs --check` in `npm test`; name guard |
| Agent index | `llms.txt` | hand-written | name guard |
| Setup and settings | `README.md`, `.env.example` | hand-written | name guard |
| Security | `SECURITY.md` | hand-written | name guard |
| Plan and history | `PLAN.md` | hand-written, dated | name guard |
| Package metadata | `package.json` (`description`, `files` with `skills`) | hand-written | skill-shipped check |
| Repo rules | `AGENTS.md`, `CLAUDE.md` stub | hand-written | name guard (AGENTS.md) |
| Outside the repo | the `local_controld` MCP entry in CC Switch, knowledge-base notes | owner's | not editable from here |

## CI

`.github/workflows/ci.yml` runs on every push to `main` and every pull
request, on `ubuntu-latest` with Node 26: `npm ci`, `npm test` (build, reference
freshness, all tests) and `npm run scan:secrets`. The same commands are the
local gate before a push. No release workflow (see "Repository policy").

## House style

- npm, ESM, TypeScript, `node:test` via `tsx`. No other test framework.
- Prose for humans goes through the humanizer skill. Coding follows ponytail.
- After `npm run build`, reconnect the server in its MCP host to reload `dist/`.

## Shared knowledge base

If the shared KB is configured and `../../knowledge-base/AGENTS.md` exists, search it before domain answers or code changes and follow its operating rules.

- Tool ownership: `../../knowledge-base/wiki/_global/Claude and Codex MCP Tool Ownership.md`
- Freshness: when a registered source path changes, follow `../../knowledge-base/wiki/meta/knowledge-freshness.md`.

If the shared KB is unavailable, state that access is unavailable and do not invent its contents.
