// Serves the map: the page, and a small JSON API over the Relate file. This process is the only
// writer, because the live reader adds to the same file while people walk it.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { Database } from "@relate/relate";
import { room, search, chain, roots, kin, like, visit, likes, liked, suggest, validViewer, motifsOf, twinsOf, peers, reach, motifsAround, motif, themes, clusters, topTwins, taste, popular } from "../lib/graph.mjs";
import { summaryOf, mediaOf, posterOf } from "../lib/wiki.mjs";
import { readInto, canRead } from "./read.mjs";

const PORT = Number(process.env.PORT ?? 4500);
// STORE points the tests at a copy, so they never write to the real file.
const db = Database.open(process.env.STORE ?? new URL("../graph/upstream.rl", import.meta.url).pathname);
const conn = db.connect();
const PUBLIC = new URL("../public/", import.meta.url);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body, (_, v) => (typeof v === "bigint" ? Number(v) : v)));
};
const QID = /^Q\d+$/;
const MOTIF_ID = /^[a-z0-9-]{1,60}$/;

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
    const q = parts[2];
    return json(res, 200, { ...full, roots: roots(conn, q), kin: kin(conn, q), motifs: motifsOf(conn, q), twins: twinsOf(conn, q), peers: peers(conn, q), liked: validViewer(viewer) ? liked(conn, viewer, q) : false, canRead: canRead() });
  }
  // What sits around a work, by medium, and the motifs running through it: asked for separately
  // because walking three steps out takes longer than the room itself.
  if (parts[1] === "around" && QID.test(parts[2] ?? "")) return json(res, 200, { reach: reach(conn, parts[2]), motifs: motifsAround(conn, parts[2]) });
  if (parts[1] === "motif" && MOTIF_ID.test(parts[2] ?? "")) {
    const m = motif(conn, parts[2]);
    return m ? json(res, 200, m) : json(res, 404, { error: "No such motif." });
  }
  if (parts[1] === "taste") {
    const qids = [...new Set((url.searchParams.get("q") ?? "").split(",").filter((q) => QID.test(q)))].slice(0, 12);
    const t = qids.length ? taste(conn, qids) : null;
    return t ? json(res, 200, t) : json(res, 400, { error: "Pick a few works first." });
  }
  if (parts[1] === "popular") return json(res, 200, popular(conn));
  if (parts[1] === "themes") return json(res, 200, { themes: themes(conn), clusters: clusters(conn), twins: topTwins(conn) });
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
  if (parts[1] === "posters") {
    const qids = (url.searchParams.get("q") ?? "").split(",").filter((q) => QID.test(q)).slice(0, 80);
    const rows = conn.query("UNWIND $qids AS q MATCH (e:Entity {qid: q}) RETURN e.qid AS qid, e.title AS title, e.poster AS poster", { qids }).rows;
    // Fetched once per work and kept in the file, a few at a time to stay polite to Wikipedia.
    const missing = rows.filter((r) => r.poster == null);
    for (let i = 0; i < missing.length; i += 4) {
      await Promise.all(
        missing.slice(i, i + 4).map(async (r) => {
          r.poster = await posterOf(r.title, r.qid);
          conn.query("MATCH (e:Entity {qid: $qid}) SET e.poster = $poster", { qid: r.qid, poster: r.poster });
        }),
      );
    }
    return json(res, 200, Object.fromEntries(rows.map((r) => [r.qid, r.poster || null])));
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
      await readInto(conn, db, parts[2], say, { more: url.searchParams.get("more") === "1" });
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
    // Links shared while the app was a concept page still arrive; the page itself rewrites them.
    if (url.pathname.startsWith("/static/concept/")) return res.writeHead(301, { location: `/${url.search}` }).end();
    // Every other address is a screen of the app, drawn in the browser from the same page.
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
}).listen(PORT, () => console.log(`rabbit hole → http://localhost:${PORT}  (live reading ${canRead() ? "on" : "off: no ANTHROPIC_API_KEY"})`));
