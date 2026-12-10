// Rabbit Hole as an MCP server, so any agent (Claude Code, Claude Desktop, Cursor) can walk the
// culture graph with the same tools the Ask page uses. It speaks MCP over stdio and opens the
// shipped graph read-only, so it can run beside the app, which writes only to its own copy.
//
//   node server/mcp.mjs [path/to/store.rl]
import { createInterface } from "node:readline";
import { Database } from "@relate/relate";
import { TOOLS, graphTools } from "../lib/tools.mjs";
import { SHIPPED } from "../lib/store.mjs";

// Only protocol messages may reach stdout.
console.log = console.error;

const db = Database.open(process.argv[2] ?? process.env.STORE ?? SHIPPED, { readOnly: true });
const { run } = graphTools(db.connect(), { readOnly: true });

const INSTRUCTIONS = `Rabbit Hole is a graph of what films, games, albums, books and series drew on and what they led to, built from Wikipedia sentences. Find a work or person with find, then open it, walk a path between two, or look for works with shared sources; use cypher for counts and patterns. Every link a tool returns has an id (L1, L2, …) and the verbatim Wikipedia quote that proves it: when you tell someone about a link, give its quote, and don't claim links the tools didn't return.`;

const send = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);
const reply = (id, result) => send({ jsonrpc: "2.0", id, result });
const fail = (id, code, message) => send({ jsonrpc: "2.0", id, error: { code, message } });

function handle(msg) {
  const { id, method, params } = msg;
  if (method === "initialize")
    return reply(id, {
      protocolVersion: params?.protocolVersion ?? "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "rabbit-hole", version: "1.0.0" },
      instructions: INSTRUCTIONS,
    });
  if (method === "tools/list") return reply(id, { tools: TOOLS.map(({ name, description, input_schema }) => ({ name, description, inputSchema: input_schema, annotations: { readOnlyHint: true } })) });
  if (method === "tools/call") {
    const f = run[params?.name];
    if (!f) return fail(id, -32602, `Unknown tool: ${params?.name}`);
    let out;
    try {
      out = f(params.arguments ?? {});
    } catch (error) {
      out = { error: String(error?.message ?? error) };
    }
    return reply(id, { content: [{ type: "text", text: JSON.stringify(out) }], isError: Boolean(out?.error) });
  }
  if (method === "ping") return reply(id, {});
  // Notifications (no id) need no answer; anything else we don't offer.
  if (id !== undefined) fail(id, -32601, `Method not found: ${method}`);
}

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
  handle(msg);
});
