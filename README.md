# Control D MCP Server

Manage your [Control D](https://controld.com) DNS setup by talking to an AI assistant. `mcp-controld` wraps the Control D REST API as MCP tools and speaks stdio, so it works with Claude Code, Claude Desktop, Codex CLI, Cursor, and any other MCP client that can start a local stdio server.

[![CI](https://github.com/Fundryi/MCP-ControlD/actions/workflows/ci.yml/badge.svg)](https://github.com/Fundryi/MCP-ControlD/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Node](https://img.shields.io/badge/node-%3E%3D26-brightgreen)

**Status:** working, pre-1.0.

## What you can ask for

Read-only, out of the box:

- "List my Control D profiles and show which filters are on for the main one."
- "Why would `example.com` be blocked on profile 1234567890?"
- "What IPs have been talking to device `abcdefghij` lately?"
- "Is the Control D network having problems right now?"

With writes enabled:

- "Block `example.com` on my kids profile."
- "Create a rule folder called Work and put these five domains in it."
- "Turn on the malware filter for every profile."

## Requirements

- Node.js 26 or newer.
- A Control D account and an API token

## Get an API token

Create a token in the Control D dashboard. Tokens are scoped **read** or **write**, and they can be locked to specific IP addresses. See the [Control D API docs](https://docs.controld.com/reference/get-started) for details.

Start with a read token. That alone is enough to run the server, and it cannot change anything. Add a separate write token later if you want the server to make changes.

## Configuration

Everything comes from environment variables, supplied by your MCP client. The server reads no config files and accepts no command-line flags for secrets, because flags show up in process lists and shell history.

| Variable | Required | What it does |
|---|---|---|
| `CONTROLD_API_TOKEN_READ` | yes | Read token. Every GET uses it. The server will not start without it. |
| `CONTROLD_API_TOKEN_WRITE` | no | Write token. Without a write credential, write tools are never registered and the server cannot change anything. |
| `CONTROLD_ORG_ID` | no | Sent as `X-Force-Org-Id` on every request. Organization accounts only. A per-call `sub_org_id` overrides it. |
| `CONTROLD_API_BASE_URL` | no | Defaults to `https://api.controld.com`. Must be https, unless it points at a loopback host for local testing. |
| `CONTROLD_API_TOKEN` | no | Older single-token setup. Still works. On its own it grants reads only. Add `CONTROLD_ENABLE_WRITES=1` to also allow writes. |

Splitting the tokens is the point: reads keep using a read-scoped credential even on a server that can write, so a read tool cannot mutate anything even if something goes wrong upstream of it.

### Every option of the two-token setup, shown

This is the full `env` block of the two-token setup with every variable set. The older single-token setup is shown below it. Copy the lines you want and delete the rest. Nothing here is required except the first.

```json
"env": {
  "CONTROLD_API_TOKEN_READ": "YOUR_API_TOKEN",
  "CONTROLD_API_TOKEN_WRITE": "YOUR_API_TOKEN",
  "CONTROLD_ORG_ID": "1234567890",
  "CONTROLD_API_BASE_URL": "https://api.controld.com"
}
```

The same thing in TOML, for Codex CLI:

```toml
[mcp_servers.controld.env]
CONTROLD_API_TOKEN_READ = "YOUR_API_TOKEN"
CONTROLD_API_TOKEN_WRITE = "YOUR_API_TOKEN"
CONTROLD_ORG_ID = "1234567890"
CONTROLD_API_BASE_URL = "https://api.controld.com"
```

And on the Claude Code command line:

```sh
claude mcp add controld \
  -e CONTROLD_API_TOKEN_READ=YOUR_API_TOKEN \
  -e CONTROLD_API_TOKEN_WRITE=YOUR_API_TOKEN \
  -e CONTROLD_ORG_ID=1234567890 \
  -- npx -y mcp-controld
```

Do not copy that block whole. Each optional line has a reason to leave it out:

- **`CONTROLD_API_TOKEN_WRITE`** turns on 25 tools that can change your DNS. Leave it out until you want that.
- **`CONTROLD_ORG_ID`** only applies to organization accounts. It sends an org header on every request, and a personal account rejects it.
- **`CONTROLD_API_BASE_URL`** is shown set to its own default, so including it changes nothing. It is there so you know the format if you ever need to point at a proxy.

Using the older single token instead of the pair looks like this:

```json
"env": {
  "CONTROLD_API_TOKEN": "YOUR_API_TOKEN",
  "CONTROLD_ENABLE_WRITES": "1"
}
```

## Setup

There is nothing to install and no setup command to run. Point your MCP client at `npx mcp-controld` and it fetches and starts the server for you.

Every example below sets up **read-only** access, using one token. That is the safe default and it cannot change anything in your account. For the version with every option filled in, see [every option, shown](#every-option-shown) above.

### Claude Code

```sh
claude mcp add controld -e CONTROLD_API_TOKEN_READ=YOUR_API_TOKEN -- npx -y mcp-controld
```

### Claude Desktop

In `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "controld": {
      "command": "npx",
      "args": ["-y", "mcp-controld"],
      "env": {
        "CONTROLD_API_TOKEN_READ": "YOUR_API_TOKEN"
      }
    }
  }
}
```

### Codex CLI

In `~/.codex/config.toml` or a project `.codex/config.toml`:

```toml
[mcp_servers.controld]
command = "npx"
args = ["-y", "mcp-controld"]

[mcp_servers.controld.env]
CONTROLD_API_TOKEN_READ = "YOUR_API_TOKEN"
```

### Cursor

In `mcp.json`:

```json
{
  "mcpServers": {
    "controld": {
      "command": "npx",
      "args": ["-y", "mcp-controld"],
      "env": {
        "CONTROLD_API_TOKEN_READ": "YOUR_API_TOKEN"
      }
    }
  }
}
```

Keep these config files out of version control. They contain your token.

### Running from a clone instead

If you would rather pin a local copy or you want to change the code:

```sh
git clone https://github.com/Fundryi/MCP-ControlD.git
cd MCP-ControlD
npm install
```

`npm install` builds the server for you. Then swap the command in any config above for `"command": "node"` with the absolute path to `dist/index.js` as the only argument.

## Turning on write tools

There are two tokens, not one. The read token is required and signs every GET. The write token is optional and signs everything that changes your account. Keeping them separate means a read tool cannot mutate anything, even on a server that is allowed to write.

Create a second, write-scoped token in the Control D dashboard, then add it alongside the first:

```json
"env": {
  "CONTROLD_API_TOKEN_READ": "YOUR_API_TOKEN",
  "CONTROLD_API_TOKEN_WRITE": "YOUR_API_TOKEN"
}
```

With no write token the write tools do not exist. Your client cannot list them and a prompt cannot call them, so a bad prompt cannot change your DNS setup.

## Protocol support

The server speaks MCP 2026-07-28 and every older revision from 2024-10-07 to 2025-11-25, on the same command. Your client picks the revision when it connects. There is nothing to configure.

On connect the server sends short instructions: the first calls (`controld_list_profiles`, `controld_list_devices`, then `controld_get_profile_config` with section `all`), where to start when a site is blocked, how writes are gated, and the error format.

The server also serves a skill, `controld-mcp`, through the MCP [Skills extension](https://modelcontextprotocol.io/extensions/skills/overview): how Control D picks an action, the rule and log codes, and recipes such as finding out why a site is blocked. A client that supports the extension can load it from the server, so the skill matches the server version and there is nothing to install. If the skill folder cannot be loaded, the server logs a warning to stderr and runs without it; the tools and instructions still work.

A failed call to a listed tool returns a normal result with `isError: true` and a short plain-text message. When Control D rejects a request, the message is Control D's own text followed by the HTTP status and, when Control D sends one, its error code, for example `This profile does not exist (HTTP 404, code 40401)`. Network errors, timeouts and malformed responses may carry no status. A bad argument gets an input validation message that names the argument. Tokens never appear in that text. Calling a tool name that does not exist is rejected with JSON-RPC error -32602.

Every tool carries MCP annotations. The 14 read and diagnostic tools have `readOnlyHint: true`. Write tools have `readOnlyHint: false`. The delete tools, `controld_deauthorize_ips`, and `controld_request_write` also have `destructiveHint: true`.

## Tool reference

Every tool with its top-level parameters and annotation flags is in [docs/TOOLS.md](docs/TOOLS.md), generated from the server; the server's own tool list carries the full schemas.

Profile, device, access, log, internal-domain, and organization write tools accept an optional `sub_org_id` when you are acting on a sub-organization.

### Read tools

| Tool | Description |
|---|---|
| `controld_list_profiles` | List profiles. |
| `controld_get_profile_config` | Read filters, external filters, services, folders, rules, the default rule, or the enabled restrictions (Safe Search, Restricted YouTube) for a profile. Section `all` returns every section in one call. |
| `controld_list_catalog` | List Control D metadata such as profile options, restrictions, device types, services, proxies, and analytics options. |
| `controld_list_devices` | List devices. |
| `controld_get_account` | Read account information. |
| `controld_get_billing` | Read products, subscriptions, or payments. |
| `controld_get_organization` | Read organization information, members, or sub-organizations. |
| `controld_list_internal_domains` | List an organization's Internal Domains, the domains managed `ctrld` resolves outside Control D. |

### Diagnostic tools

| Tool | Description |
|---|---|
| `controld_list_known_ips` | List known IPs for a device. |
| `controld_get_request_ip` | Get the caller IP address and handling datacenter. |
| `controld_get_network_status` | Get Control D network incident status. |
| `controld_export_dns_query_logs` | Export a bounded window of DNS query logs as CSV. |
| `controld_explain_domain` | Walk a profile's rules, services, native filters, and external filters and list what could apply to a domain. |
| `controld_request_read` | Escape hatch. GET any Control D path, including ones no named tool covers, such as `/devices/users`. |

### Write tools

Registered only when a write credential is configured: either `CONTROLD_API_TOKEN_WRITE`, or the older `CONTROLD_API_TOKEN` together with `CONTROLD_ENABLE_WRITES=1`.

| Tool | Description |
|---|---|
| `controld_create_profile` | Create a profile. |
| `controld_update_profile` | Update a profile. |
| `controld_delete_profile` | Delete an orphaned profile. |
| `controld_set_profile_option` | Set a profile option. |
| `controld_set_profile_restriction` | Turn Safe Search or Restricted YouTube on or off for a profile. |
| `controld_set_filters` | Set profile filters in a batch. |
| `controld_set_service_rule` | Set a service rule. |
| `controld_set_default_rule` | Set a profile's default rule. |
| `controld_create_custom_rules` | Create custom rules in bulk. |
| `controld_update_custom_rules` | Update custom rules, selected by hostname. |
| `controld_delete_custom_rule` | Delete a custom rule. |
| `controld_create_rule_folder` | Create a rule folder. |
| `controld_update_rule_folder` | Update a rule folder. |
| `controld_delete_rule_folder` | Delete a rule folder and every rule in it. |
| `controld_create_device` | Create a device. |
| `controld_update_device` | Update a device. |
| `controld_delete_device` | Delete a device, which can break its DNS resolution. |
| `controld_authorize_ips` | Authorize IP addresses. |
| `controld_deauthorize_ips` | Deauthorize IP addresses. |
| `controld_create_suborg` | Create a sub-organization. |
| `controld_update_organization` | Modify an organization's contact and policy details. |
| `controld_create_internal_domain` | Add an Internal Domain to an organization. |
| `controld_update_internal_domain` | Modify an organization's Internal Domain. |
| `controld_delete_internal_domain` | Delete an organization's Internal Domain. |
| `controld_request_write` | Escape hatch. Send a POST, PUT, PATCH or DELETE to a Control D API path. |

## Limits and caveats

`controld_export_dns_query_logs` uses Control D's CSV analytics endpoint, because there is no documented JSON REST API for dashboard query logs. It needs Full Analytics on the device, takes a bounded time window, and caps the response size. It works on personal accounts, where the analytics endpoint is discovered from the account record.

`controld_explain_domain` walks your configuration; it does not resolve DNS. It reads the root folder and up to 99 other folders (`folder_walk.truncated` says when more exist) and sorts what it finds into buckets: custom rules that name the domain exactly, custom rules on a parent domain or a matching wildcard (disabled rules included), then the enabled services, filters and default rule as configured. It does not rank the matches or pick the rule that wins; Control D's [documented matching order](https://docs.controld.com/docs/advanced-rules-creation-guide) decides that. It also says outright which sections it could not evaluate: services and filters are listed, not matched against the domain. For the action Control D actually took, use the query logs.

`controld_update_organization` covers `PUT /organizations`. Control D documents the fields but no identifier parameter, and does not say how the target organization is chosen. This tool has not been verified against a live organization account. Treat the target as unconfirmed and check what changed afterwards. If that is not acceptable, make the change in the Control D dashboard instead.

The four Internal Domains tools need an organization account. They are built from Control D's documentation and have not been verified against a live organization. A change reaches every endpoint that receives the organization's list, so list the entries again afterwards.

The two escape hatches, `controld_request_read` and `controld_request_write`, exist because Control D has endpoints no named tool covers. They check the path, `controld_request_write` accepts only POST, PUT, PATCH and DELETE, and its body must be a set of named fields in the chosen encoding. Nothing checks the body against what the endpoint expects. The named tools check their inputs against the documented schema; the escape hatches hand your fields straight to the API. Reach for them last.

## Safety

- Reads and writes use separate credentials when you set both tokens. A GET always uses the read credential, so with a read-scoped token it cannot mutate anything even if the server also holds a write token. The older single token fills both roles.
- Write tools are not registered without a write token. There is nothing for a prompt to call.
- Delete tools have their own names, need explicit identifiers, and carry destructive MCP annotations so your client can prompt you. `controld_request_write` is annotated destructive too, because it can be.
- No read tool can trigger a write as a side effect. The server checks its own annotations at startup and refuses to run if a tool is labeled wrong.
- Tokens are read from the environment only. They are never logged, never returned in an MCP error, and authorization headers are redacted before any error text is passed on.
- Paths are host-relative and validated. A path such as `//example.com/x` cannot retarget the request at another host. The CSV export checks the hostname before sending credentials, so the server only sends the token to Control D or to a host you configured yourself in `CONTROLD_API_BASE_URL`. The server never follows API redirects: a redirect fails the call with its HTTP status, and nothing goes to the redirect target. If a proxy in `CONTROLD_API_BASE_URL` redirects, point the variable at the final trusted URL.
- Successful tool output is capped at 1 MiB, with a truncation notice, so a huge response cannot flood your client's context.
- Every request has a timeout, so a hung API call cannot stall your session. Only GET is ever retried. A write is never replayed, because a failure can arrive after the change already took effect.
- Every published version is built from source and gated on the full test suite at publish time, so a release cannot contain a stale build or a failing test.

Found a security problem? See [SECURITY.md](SECURITY.md).

## Troubleshooting

**`CONTROLD_API_TOKEN_READ (or CONTROLD_API_TOKEN) is required.`** The server started without a token. Check that your client config sets it in the `env` block, not in your shell.

**Write tools are missing.** Set `CONTROLD_API_TOKEN_WRITE` and restart your MCP client. Clients cache the tool list from startup, so a restart is required. On the older single-token setup, set `CONTROLD_ENABLE_WRITES=1` instead.

**A write fails with a permission error.** The token in `CONTROLD_API_TOKEN_WRITE` is read-scoped. The server cannot tell the two apart, so Control D rejects it at request time instead. Create a write token in the dashboard.

**Organization tools return an error.** Personal accounts have no organization. Those endpoints only work on org accounts, and on a personal account they fail with a 404 (code 40401).

**`This token does not have access to this endpoint (HTTP 403, code 40301)`.** Control D sends this for a path that does not exist, too, not only for a token without access. If you called `controld_request_read` or `controld_request_write`, check the path first. The same token still works for any path that exists.

## Development

```sh
npm test                # build, check docs/TOOLS.md is current, run the test suite
npm run build           # compile to dist/
npm run gen:tool-docs   # regenerate docs/TOOLS.md after a tool change (build first)
npm run scan:secrets    # scan tracked files for tokens and personal data
```

Tests use fixtures, a stubbed `fetch` and loopback HTTP servers. Nothing in the suite touches a live account.

## License

[MIT](LICENSE)
