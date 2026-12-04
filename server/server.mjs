// Serves the map: the page, and a small JSON API over the Relate file. This process is the only
// writer, because the live reader adds to the same file while people walk it.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { Database } from "@relate/relate";
import { room, search, chain } from "../lib/graph.mjs";
import { summaryOf } from "../lib/wiki.mjs";
import { readInto, canRead } from "./read.mjs";

const PORT = Number(process.env.PORT ?? 4500);
const db = Database.open(new URL("../graph/upstream.rl", import.meta.url).pathname);
const conn = db.connect();
const PUBLIC = new URL("../public/", import.meta.url);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body, (_, v) => (typeof v === "bigint" ? Number(v) : v)));
};
const QID = /^Q\d+$/;

// Summaries and free images are fetched the first time a room opens, then kept in the file.
async function withSummary(r) {
  if (r.work.summary == null) {
    const s = await summaryOf(r.work.title).catch(() => null);
    r.work.summary = s?.summary ?? "";
    r.work.image = s?.image ?? null;
    r.work.url = s?.url ?? null;
    conn.query("MATCH (e:Entity {qid: $qid}) SET e.summary = $summary, e.image = $image, e.url = $url", { qid: r.work.qid, summary: r.work.summary, image: r.work.image, url: r.work.url });
  }
  return r;
}

async function api(req, res, url) {
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[1] === "search") return json(res, 200, search(conn, url.searchParams.get("q") ?? ""));
  if (parts[1] === "room" && QID.test(parts[2] ?? "")) {
    const r = room(conn, parts[2]);
    return r ? json(res, 200, { ...(await withSummary(r)), canRead: canRead() }) : json(res, 404, { error: "Not on the map yet." });
  }
  if (parts[1] === "chain") {
    const [a, b] = [url.searchParams.get("a"), url.searchParams.get("b")];
    if (!QID.test(a ?? "") || !QID.test(b ?? "")) return json(res, 400, { error: "Pick two works." });
    return json(res, 200, chain(conn, a, b) ?? { nodes: [], hops: [] });
  }
  if (parts[1] === "random") {
    const rows = conn.query("MATCH (e:Entity {seed: true})-[r]-() WHERE type(r) <> 'CREDITS' WITH e, count(r) AS n WHERE n >= 6 RETURN e.qid AS qid").rows;
    return json(res, 200, rows[Math.floor(Math.random() * rows.length)]);
  }
  if (parts[1] === "read" && QID.test(parts[2] ?? "")) {
    if (!canRead()) return json(res, 503, { error: "Reading needs ANTHROPIC_API_KEY in .env." });
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
    const say = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
    try {
      await readInto(conn, db, parts[2], say);
    } catch (error) {
      console.error("[read]", error);
      say({ stage: "error", message: error instanceof Error ? error.message : "The reader stopped." });
    }
    return res.end();
  }
  return json(res, 404, { error: "Unknown route." });
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  try {
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    const file = url.pathname.startsWith("/static/") ? url.pathname.slice(8) : "index.html";
    if (file.includes("..")) return json(res, 400, { error: "Bad path." });
    const body = await readFile(new URL(file, PUBLIC));
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch (error) {
    if (error?.code === "ENOENT") return json(res, 404, { error: "Not found." });
    console.error(error);
    json(res, 500, { error: "Something broke." });
  }
}).listen(PORT, () => console.log(`Upstream → http://localhost:${PORT}  (live reading ${canRead() ? "on" : "off: no ANTHROPIC_API_KEY"})`));
