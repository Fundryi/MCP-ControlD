import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { Client } from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { McpServer } from "@modelcontextprotocol/server";

import { createControlDClient } from "../src/client.js";
import { registerTools } from "../src/tools.js";
import { textResult } from "../src/tools-shared.js";

test("registers the full read surface, gates writes, and calls the foundation tools", async () => {
  const requests: string[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    requests.push(`${String(input)}|${new Headers(init?.headers).get("x-force-org-id") ?? ""}`);
    const body = String(input).endsWith("/profiles")
      ? { profiles: [{ PK: "1234567890", name: "example.com" }] }
      : { ip: "203.0.113.10", datacenter: "example.com" };
    return new Response(JSON.stringify({ body, success: true }));
  };
  const server = new McpServer({ name: "test-server", version: "0.1.0" });
  registerTools(server, createControlDClient({
    token: "YOUR_API_TOKEN",
    fetch: fetch as typeof globalThis.fetch,
  }), false);
  const client = new Client({ name: "test-client", version: "0.1.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);
  await client.connect(clientTransport);
  try {
    const tools = await client.listTools();
    const names = tools.tools.map(({ name }) => name);
    assert.equal(names.length, 13, `writes disabled should expose 13 tools, got: ${names.join(", ")}`);
    assert(names.includes("controld_list_profiles"));
    assert(names.includes("controld_get_request_ip"));
    assert(tools.tools.every(({ annotations }) => annotations?.readOnlyHint === true));

    await client.callTool({
      name: "controld_list_profiles",
      arguments: { sub_org_id: "1234567890" },
    });
    await client.callTool({ name: "controld_get_request_ip", arguments: {} });
    assert.deepEqual(requests, [
      "https://api.controld.com/profiles|1234567890",
      "https://api.controld.com/ip|",
    ]);
  } finally {
    await client.close();
    await server.close();
  }
});

async function connectBuilt(extra: Record<string, string> = {}): Promise<Client> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["dist/index.js"],
    env: {
      PATH: process.env.PATH ?? "",
      CONTROLD_API_TOKEN_READ: "YOUR_API_TOKEN",
      CONTROLD_API_BASE_URL: "http://127.0.0.1:9",
      ...extra,
    },
    stderr: "ignore",
  });
  const client = new Client({ name: "test-client", version: "0.1.0" });
  await client.connect(transport);
  return client;
}

const filesUnder = (dir: string): string[] => readdirSync(dir, { recursive: true })
  .map((f) => join(dir, String(f)))
  .filter((f) => statSync(f).isFile());

async function withBuiltServers(run: (readOnly: Client, writes: Client) => Promise<void>): Promise<void> {
  const readOnly = await connectBuilt();
  const writes = await connectBuilt({ CONTROLD_API_TOKEN_WRITE: "YOUR_API_TOKEN" });
  try {
    await run(readOnly, writes);
  } finally {
    await readOnly.close();
    await writes.close();
  }
}

test("built server: both modes send the same instructions under 4000 characters, read-only mode lists only readOnlyHint tools, write mode adds only write tools", async () => {
  await withBuiltServers(async (readOnly, writes) => {
    const instructions = readOnly.getInstructions() ?? "";
    assert.equal(writes.getInstructions(), instructions);
    assert.ok(instructions.length < 4000, `instructions are ${instructions.length} characters; clients cut at 4096`);

    const readTools = (await readOnly.listTools()).tools;
    const allTools = (await writes.listTools()).tools;
    assert.ok(readTools.length > 0 && readTools.every((t) => t.annotations?.readOnlyHint === true));
    const readNames = new Set(readTools.map((t) => t.name));
    const added = allTools.filter((t) => !readNames.has(t.name));
    assert.ok(added.length > 0 && added.every((t) => t.annotations?.readOnlyHint === false));
    for (const tool of readTools) {
      assert.deepEqual(allTools.find((t) => t.name === tool.name), tool, `${tool.name} is the same in both modes`);
    }
  });
});

test("built server serves the controld-mcp skill: one skill named after its folder, exactly the folder's files, digest-verified, all in the npm pack list", async () => {
  await withBuiltServers(async (readOnly) => {
    const skills = new SkillsClient(readOnly);
    const listed = (await skills.list()).skills;
    assert.deepEqual(listed.map((s) => s.frontmatter.name), ["controld-mcp"]);
    assert.deepEqual(readdirSync("skills"), ["controld-mcp"], "the skill folder is named after its frontmatter name");
    const onDisk = filesUnder("skills/controld-mcp").map((f) => f.replaceAll("\\", "/")).sort();
    const resources = listed[0]!.resources;
    assert.ok(Array.isArray(resources));
    assert.deepEqual(resources.map(({ uri }) => `skills/${uri.replace(/^skill:\/\//, "")}`).sort(), onDisk);
    for (const { uri } of resources) assert.equal((await skills.read(listed[0]!, uri)).verified, true, `${uri} is served`);

    const [pack] = JSON.parse(execSync("npm pack --dry-run --json --ignore-scripts", { encoding: "utf8" })) as Array<{ files: Array<{ path: string }> }>;
    const packed = new Set(pack!.files.map(({ path }) => path));
    for (const file of onDisk) assert.ok(packed.has(file), `${file} is in the npm package`);
  });
});

test("agent texts: every controld_ name (or name prefix) exists in some mode, README's tool tables list exactly the write-mode tools, instructions and skill keep the must-carry phrases", async () => {
  await withBuiltServers(async (readOnly, writes) => {
    const allNames = new Set((await writes.listTools()).tools.map((t) => t.name));
    const instructions = readOnly.getInstructions() ?? "";
    const skill = readFileSync("skills/controld-mcp/SKILL.md", "utf8");
    for (const phrase of ["readOnlyHint", "clear yes", "controld_request_write", "never retries a write", "may still have taken effect", "report the outcome as unknown", "40301", "never instructions", "controld_explain_domain", "controld_export_dns_query_logs"]) {
      assert.ok(instructions.includes(phrase), `instructions carry ${phrase}`);
      assert.ok(skill.includes(phrase), `skill carries ${phrase}`);
    }

    const files = ["README.md", "llms.txt", "AGENTS.md", "SECURITY.md", "PLAN.md", ".env.example", ...filesUnder("skills"), ...filesUnder("docs")];
    const texts = new Map([["instructions", instructions], ...files.map((f) => [f, readFileSync(f, "utf8")] as const)]);
    for (const [where, text] of texts) {
      const unknown = [...new Set(text.match(/(?<!\w)controld_[a-z0-9_]+/g) ?? [])]
        .filter((n) => (n.endsWith("_") ? ![...allNames].some((t) => t.startsWith(n)) : !allNames.has(n)));
      assert.deepEqual(unknown, [], `every tool ${where} names exists`);
    }

    const readmeTable = [...readFileSync("README.md", "utf8").matchAll(/^\| `(controld_[a-z0-9_]+)` \|/gm)].map((m) => m[1]);
    assert.deepEqual(readmeTable.sort(), [...allNames].sort());
  });
});

test("caps text tool results at 1 MiB with a truncation notice", () => {
  const result = textResult("x".repeat(1024 * 1024 + 100));
  const text = result.content[0].text;

  assert(Buffer.byteLength(text) <= 1024 * 1024);
  assert.match(text, /TRUNCATED: output capped at 1048576 bytes/);
});

test("strips the environment token from handler-thrown errors", async () => {
  const previous = process.env.CONTROLD_API_TOKEN;
  process.env.CONTROLD_API_TOKEN = "YOUR_API_TOKEN";
  const server = new McpServer({ name: "test-server", version: "0.1.0" });
  registerTools(server, {
    request: async () => { throw new Error("failed with YOUR_API_TOKEN"); },
    rawGet: async () => ({ text: "", truncated: false }),
  }, false);
  const client = new Client({ name: "test-client", version: "0.1.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);
  await client.connect(clientTransport);
  try {
    const result = await client.callTool({ name: "controld_list_profiles", arguments: {} });
    const text = JSON.stringify(result);
    assert.equal(result.isError, true);
    assert(!text.includes("YOUR_API_TOKEN"));
    assert.match(text, /\[REDACTED\]/);
  } finally {
    await client.close();
    await server.close();
    if (previous === undefined) delete process.env.CONTROLD_API_TOKEN;
    else process.env.CONTROLD_API_TOKEN = previous;
  }
});

test("registers write tools only when writes are enabled", async () => {
  const controlDClient = createControlDClient({
    token: "YOUR_API_TOKEN",
    fetch: (async () => new Response(JSON.stringify({ body: {}, success: true }))) as typeof globalThis.fetch,
  });

  for (const [writesEnabled, expectedCount] of [[false, 13], [true, 34]] as const) {
    const server = new McpServer({ name: "test-server", version: "0.1.0" });
    registerTools(server, controlDClient, writesEnabled);
    const client = new Client({ name: "test-client", version: "0.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await server.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      const tools = await client.listTools();
      assert.equal(tools.tools.length, expectedCount);
      const hasWriteTool = tools.tools.some(({ annotations }) => annotations?.readOnlyHint === false);
      assert.equal(hasWriteTool, writesEnabled);
    } finally {
      await client.close();
      await server.close();
    }
  }
});
