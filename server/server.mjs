// Serves the map: the page, and a small JSON API over the Relate file. This process is the only
// writer, because the live reader adds to the same file while people walk it.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { Database } from "@relate/relate";
import { room, search, chain, roots, kin, like, visit, likes, liked, suggest, validViewer } from "../lib/graph.mjs";
import { summaryOf, mediaOf } from "../lib/wiki.mjs";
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
async function withMedia(r) {
  if (r.work.media == null) {
    const media = await mediaOf(r.work.title).catch(() => []);
    r.work.media = JSON.stringify(media);
    conn.query("MATCH (e:Entity {qid: $qid}) SET e.media = $media", { qid: r.work.qid, media: r.work.media });
  }
  return { ...r, work: { ...r.work, media: JSON.parse(r.work.media) } };
}

async function body(req) {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 4096) throw new Error("too big");
  }
  return text ? JSON.parse(text) : {};
}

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
    if (!r) return json(res, 404, { error: "Not on the map yet." });
    const viewer = req.headers["x-viewer"];
    const full = await withMedia(await withSummary(r));
    return json(res, 200, { ...full, roots: roots(conn, parts[2]), kin: kin(conn, parts[2]), liked: validViewer(viewer) ? liked(conn, viewer, parts[2]) : false, canRead: canRead() });
  }
  if (parts[1] === "chain") {
    const [a, b] = [url.searchParams.get("a"), url.searchParams.get("b")];
    if (!QID.test(a ?? "") || !QID.test(b ?? "")) return json(res, 400, { error: "Pick two works." });
    return json(res, 200, chain(conn, a, b) ?? { nodes: [], hops: [] });
  }
  if (["like", "visit", "for-you", "likes"].includes(parts[1])) {
    const viewer = req.headers["x-viewer"];
    if (!validViewer(viewer)) return json(res, 400, { error: "No viewer." });
    if (parts[1] === "for-you") return json(res, 200, suggest(conn, viewer));
    if (parts[1] === "likes") return json(res, 200, likes(conn, viewer));
    if (req.method !== "POST") return json(res, 405, { error: "Use POST." });
    const b = await body(req);
    if (!QID.test(b.qid ?? "")) return json(res, 400, { error: "Which work?" });
    if (parts[1] === "like") like(conn, viewer, b.qid, Boolean(b.on));
    else visit(conn, viewer, b.qid, QID.test(b.from ?? "") ? b.from : null);
    return json(res, 200, { ok: true });
  }
  if (parts[1] === "random") {
    const rows = conn.query("MATCH (e:Entity {seed: true})-[r:INSPIRED_BY|ADAPTS|SUCCEEDS|REFERENCES]-() WITH e, count(r) AS n WHERE n >= 6 RETURN e.qid AS qid").rows;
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
