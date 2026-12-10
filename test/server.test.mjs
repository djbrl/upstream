// The server end to end on its own port and its own copy of the store, with live reading off.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { storeCopy } from "./store.mjs";

const PORT = 4590 + Math.floor(Math.random() * 300);
const base = `http://localhost:${PORT}`;
let server;

before(async () => {
  const env = { ...process.env, PORT: String(PORT), STORE: storeCopy() };
  delete env.ANTHROPIC_API_KEY;
  server = spawn(process.execPath, [new URL("../server/server.mjs", import.meta.url).pathname], { env, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((resolve, reject) => {
    server.stdout.on("data", (d) => String(d).includes("localhost") && resolve());
    server.on("exit", (code) => reject(new Error(`server exited ${code}`)));
  });
});
after(() => server?.kill());

test("every screen's address serves the app", async () => {
  for (const path of ["/", "/work/Q83495", "/motif/organized-crime", "/themes", "/picks/Q83495,Q662"]) {
    const res = await fetch(base + path);
    assert.equal(res.status, 200, path);
    assert.match(await res.text(), /\/static\/js\/main\.js/);
  }
});

test("the app's scripts and styles are served", async () => {
  for (const path of ["/static/js/main.js", "/static/js/graph.js", "/static/app.css"]) assert.equal((await fetch(base + path)).status, 200, path);
});

test("old concept links are sent to the app", async () => {
  const res = await fetch(`${base}/static/concept/index.html?q=Q83495`, { redirect: "manual" });
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("location"), "/?q=Q83495");
});

test("picks need at least one real work", async () => {
  assert.equal((await fetch(`${base}/api/taste?q=nonsense`)).status, 400);
  const t = await (await fetch(`${base}/api/taste?q=Q83495,Q184843`)).json();
  assert.ok(t.recs.length > 0);
});

test("paths outside the app are refused", async () => {
  for (const path of ["/static/..%2f..%2fpackage.json", "/static//etc/hosts", "/static/%2fetc%2fhosts"])
    assert.notEqual((await fetch(base + path)).status, 200, path);
});

test("other sites cannot call the API", async () => {
  assert.equal((await fetch(`${base}/api/popular`, { headers: { "sec-fetch-site": "cross-site" } })).status, 403);
  assert.equal((await fetch(`${base}/api/popular`, { headers: { "sec-fetch-site": "same-origin" } })).status, 200);
});

test("reading is off without a key", async () => {
  assert.equal((await fetch(`${base}/api/read/Q83495`)).status, 503);
});

test("asking is off without a key, and says so", async () => {
  assert.deepEqual(await (await fetch(`${base}/api/ask/on`)).json(), { on: false });
  assert.equal((await fetch(`${base}/api/ask?q=hi`)).status, 400);
  assert.equal((await fetch(`${base}/api/ask?q=${encodeURIComponent("Why does Dark Souls feel like Berserk?")}`)).status, 503);
  assert.equal((await fetch(`${base}/ask/${encodeURIComponent("Why?")}`)).status, 200);
});
