#!/usr/bin/env node

import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { McpServer } from "@modelcontextprotocol/server";
import { loadSkills } from "@modelcontextprotocol/server/ext/skills/node";
import { serveStdio } from "@modelcontextprotocol/server/stdio";

import { createControlDClient, redact, resolveConfig } from "./client.js";
import type { ControlDClient, ResolvedConfig } from "./client.js";
import { INSTRUCTIONS } from "./instructions.js";
import { registerTools } from "./tools.js";

// package.json ships in the npm tarball, so `npm version` is the only place to bump.
const { version } = createRequire(import.meta.url)("../package.json") as { version: string };

let config: ResolvedConfig;
let client: ControlDClient;
try {
  config = resolveConfig();
  client = createControlDClient(config);
} catch (error) {
  // Config errors name the variable, never its value.
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const skills = await loadSkills(fileURLToPath(new URL("../skills", import.meta.url)), {
  onWarning: (warning) => console.error(`mcp-controld skill ${warning.path}: ${warning.message}`),
}).catch((error: unknown) => {
  console.error(`mcp-controld: skills not served: ${error instanceof Error ? error.message : String(error)}`);
  return undefined;
});

// serveStdio may build more than one server per process (a probe it throws
// away, then the real one), so keep state at module level, not on the server.
function buildServer(): McpServer {
  const server = new McpServer(
    { name: "mcp-controld", version },
    { instructions: INSTRUCTIONS, extensions: skills ? [skills] : [] },
  );
  registerTools(server, client, config.writeToken !== undefined);
  return server;
}

// Serves protocol 2026-07-28 and the 2024-10-07 to 2025-11-25 revisions.
serveStdio(buildServer, {
  onerror: (error) => console.error(
    `mcp-controld transport error: ${redact(error.message, [config.readToken, config.writeToken])}`,
  ),
});
