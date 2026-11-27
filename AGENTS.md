# AGENTS.md

## Local checkout for development and validation

Always develop and validate this MCP server against the local checkout, using its configured local MCP entry. Rebuild when needed and reconnect after code changes.

If that local server fails or is unavailable, report the local error. You may use its deployed MCP Hub counterpart for read-only information or debugging. Clearly state that Hub was used, why, and which findings came from it. Hub results do not validate the local build: keep the local failure unresolved until it is fixed and retested locally, or explicitly handed back as blocked. Never report local success based on Hub results.

This exception permits no Hub writes and does not bypass existing account, sandbox, permission or deliberate-disable restrictions. Other Hub services remain available under their normal rules.

## What this is

An MCP server wrapping the Control D REST API. See [README.md](README.md) for scope.
Published to npm as `mcp-controld`.

## THIS REPO IS PUBLIC

**Treat every commit as already public.** Git history is forever: a secret
committed and then deleted is still in the history, and it is exposed the moment
it is pushed. There is no "clean it up later" step that works.

So, before writing anything to a tracked file:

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

## Ground rules

- Write operations (anything that changes a profile, filter, rule, or endpoint)
  must be obviously named as such and must not be triggered as a side effect of
  a read tool. `controld_request_write` is the one deliberate exception: it is a
  generic escape hatch, so it is annotated destructive and gated on the write
  credential like every other write tool.
- Reads use the read token, writes use the write token. Never route a GET
  through the write credential.
- Any new path built from user input goes through `apiPath` or `segment`. Never
  hand a raw string to `client.request`, and never resolve a path with
  `new URL(path, base)` — that lets `//host` retarget the request and carry the
  token off-site.
- Anything that attaches a credential to a whole URL must check the hostname
  first. See `assertAllowedHost`.
- No tests that mutate a live account. Fixtures only.

## Decisions made

- **TypeScript + `@modelcontextprotocol/server` (SDK v2), stdio transport.**
  See [MCP protocol and SDK](#mcp-protocol-and-sdk).
- **Two-token auth.** `CONTROLD_API_TOKEN_READ` signs GETs,
  `CONTROLD_API_TOKEN_WRITE` signs everything else, and write tools are not
  registered without a write credential. The older single-token setup still
  works and still needs `CONTROLD_ENABLE_WRITES=1`, so upgrading never silently
  grants write access.
- **Releases are cut by hand, not from CI. Do not add a release workflow.** One
  maintainer publishing a few versions a year does not need a CI job, an npm
  token to rotate, and a tag ritual. `prepublishOnly` runs the tests and
  `prepare` rebuilds `dist/`, which covers what a release job would have
  protected. CI still runs tests on every push. The publish procedure itself is
  maintainer-only and lives in `CLAUDE.local.md`.
- **Only GET is retried.** A write can take effect before the failure reaches
  us, and a 429 carries no promise the request was rejected before it ran.

## MCP protocol and SDK

The server speaks MCP 2026-07-28 (stateless, no `initialize`) and the older
revisions 2024-10-07 to 2025-11-25 on one stdio command. That needs SDK v2.

- Use `@modelcontextprotocol/server` at runtime and `@modelcontextprotocol/client`
  in tests. Never add `@modelcontextprotocol/sdk`. v1 stops at 2025-11-25,
  1.30.x included.
- `src/index.ts` starts with `serveStdio(buildServer)`. Do not go back to
  `server.connect(new StdioServerTransport())`: that serves only the 2025 era.
- `serveStdio` may call `buildServer` more than once per process. Keep state
  at module level, never on the server object.
- A tool fails by throwing. `registerTool` in `src/tools.ts` redacts the
  message, and `McpServer` turns the throw into an `isError: true` result. The
  SDK rejects an unknown tool with -32602. Do not build error results by hand.
- A Control D error keeps its HTTP status and code in the message text
  (`src/client.ts`). Control D answers an unknown path with 403 / 40301
  "no access", so without them a wrong path reads as a token problem. README
  and `INSTRUCTIONS` describe that format.
- `readOnlyHint` comes from the list a tool is in: `readAnnotations` for read
  and diagnostic tools, write or destructive annotations for write tools.
  `registerTools` refuses to start if one is wrong. A wrong hint tells hosts a
  write is safe.
- `INSTRUCTIONS` in `src/tools.ts` goes to every client on connect. If you
  change the first calls, the error shape, or the read/write split, update it.
- `skills/controld-mcp/SKILL.md` is served to clients through the Skills
  extension (`loadSkills` in `src/index.ts`) and ships in the npm package.
  `INSTRUCTIONS` is a summary of it, and some clients show the skill instead
  of the instructions, so the skill must hold every claim `INSTRUCTIONS`
  makes. When a tool's name, inputs or behavior changes, update the skill in
  the same commit. The skill is public: placeholders only.
- To check a protocol change for real, connect the built server with the v2
  client three ways (`versionNegotiation` mode `"legacy"`,
  `{ pin: "2026-07-28" }`, `"auto"`) and once with a v1 client.

## Open questions

Design and endpoint inventory are settled — see [PLAN.md](PLAN.md).

- `controld_update_organization` is **unverified**. Control D documents the
  fields for `PUT /organizations` but no identifier parameter, so how the target
  organization is chosen is an inference. Confirming it needs a live
  organization account. The tool says so in its own description.

## Shared knowledge base

If the shared KB is configured and `../../knowledge-base/AGENTS.md` exists, search it before domain answers or code changes and follow its operating rules.

- Tool ownership: `../../knowledge-base/wiki/_global/Claude and Codex MCP Tool Ownership.md`
- Freshness: when a registered source path changes, follow `../../knowledge-base/wiki/meta/knowledge-freshness.md`.

If the shared KB is unavailable, state that access is unavailable and do not invent its contents.
