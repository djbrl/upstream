// The graph tools the Ask agent and the MCP server hand out, on a copy of the store, and the MCP
// server spoken to over stdio as a client would.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { Database } from "@relate/relate";
import { graphTools, TOOLS } from "../lib/tools.mjs";
import { storeCopy } from "./store.mjs";

const conn = Database.open(storeCopy()).connect();
const { run, links } = graphTools(conn);

test("find, open and path return links with ids and quotes", () => {
  const [berserk] = run.find({ name: "Berserk" });
  assert.equal(berserk.qid, "Q18558978");
  const dark = run.open({ qid: "Q1166232" });
  const drew = dark.drew_on.find((d) => d.qid === "Q18558978");
  assert.match(drew.id, /^L\d+$/);
  assert.match(links.get(drew.id).quote, /Berserk/);
  const p = run.path({ from: "Q18558978", to: "Q83495" });
  assert.ok(p.hops.length >= 1 && p.hops.every((h) => links.has(h.id)));
});

test("bad ids are refused, not run", () => {
  assert.ok(run.open({ qid: "Robert'); DROP" }).error);
  assert.ok(run.path({ from: "Q1", to: "x" }).error);
});

test("cypher reads, and refuses writes and unbounded walks", () => {
  const rows = run.cypher({ statement: "MATCH (e:Entity {qid: 'Q83495'}) RETURN e.title AS title" });
  assert.deepEqual(rows, [{ title: "The Matrix" }]);
  for (const statement of ["MATCH (e:Entity) SET e.title = 'x' RETURN e", "CREATE (x:Entity {qid: 'Q0'})", "MATCH (a)-[*]->(b) RETURN count(b)", "MATCH (a)-[*2..9]->(b) RETURN count(b)"])
    assert.ok(run.cypher({ statement }).error, statement);
  assert.equal(conn.query("MATCH (e:Entity {qid: 'Q83495'}) RETURN e.title AS t").rows[0].t, "The Matrix");
});

test("the MCP server lists the tools and answers a call", async () => {
  const child = spawn(process.execPath, [new URL("../server/mcp.mjs", import.meta.url).pathname, storeCopy()], { stdio: ["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const call = async (id, method, params) => {
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    return JSON.parse((await lines.next()).value);
  };
  try {
    const init = await call(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    assert.equal(init.result.serverInfo.name, "rabbit-hole");
    const list = await call(2, "tools/list", {});
    assert.deepEqual(list.result.tools.map((t) => t.name), TOOLS.map((t) => t.name));
    const found = await call(3, "tools/call", { name: "find", arguments: { name: "The Matrix" } });
    assert.equal(JSON.parse(found.result.content[0].text)[0].qid, "Q83495");
    const write = await call(4, "tools/call", { name: "cypher", arguments: { statement: "MATCH (e:Entity) DETACH DELETE e" } });
    assert.equal(write.result.isError, true);
  } finally {
    child.kill();
  }
});
