// Serves the map: the page, and a small JSON API over the Relate file. This process is the only
// writer, because the live reader adds to the same file while people walk it.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Database } from "@relate/relate";
import { writeEntities, kindOf, staleSearch, link, room, search, roots, kin, like, visit, likes, liked, suggest, validViewer, motifsOf, twinsOf, peers, reach, motifsAround, motif, themes, topTwins, taste, themeWorks, popular, surprises, islands, chain, next, meet } from "../lib/graph.mjs";
import { summaryOf, mediaOf, posterOf, lookup, describe } from "../lib/wiki.mjs";
import { readInto, glanceInto, canRead } from "./read.mjs";
import { ask, canAsk } from "./ask.mjs";
import { liveStore } from "../lib/store.mjs";

const PORT = Number(process.env.PORT ?? 4500);
// The app works on a local copy of the shipped graph; STORE points the tests at their own copy.
const db = Database.open(process.env.STORE ?? liveStore());
const conn = db.connect();
let surprising = null;
// What search may offer to read from Wikipedia: works and the people and bands who make them.
const OFFER = new Set(["film", "game", "album", "song", "series", "book", "comic", "artwork", "franchise", "person", "band"]);
const looks = [];
function glances() {
  const now = Date.now();
  while (looks.length && now - looks[0] > 3_600_000) looks.shift();
  if (looks.length >= Number(process.env.GLANCES_PER_HOUR ?? 400)) return false;
  looks.push(now);
  return true;
}
const asks = [];
// Each question is a few model calls on the key's owner, so they are capped by the hour and the day.
function asking() {
  const now = Date.now();
  while (asks.length && now - asks[0] > 86_400_000) asks.shift();
  if (asks.length >= Number(process.env.ASKS_PER_DAY ?? 200)) return false;
  if (asks.filter((t) => now - t < 3_600_000).length >= Number(process.env.ASKS_PER_HOUR ?? 30)) return false;
  asks.push(now);
  return true;
}
const reads = [];
// Each read or added page costs the key's owner; a runaway page or script stops at a few dozen an hour.
function spend() {
  const now = Date.now();
  while (reads.length && now - reads[0] > 3_600_000) reads.shift();
  if (reads.length >= Number(process.env.READS_PER_HOUR ?? 40)) return false;
  reads.push(now);
  return true;
}
const ROOT = fileURLToPath(new URL("../public", import.meta.url));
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
    if (text.length > 4096) throw Object.assign(new Error("too big"), { code: "TOO_BIG" });
  }
  // A body that isn't JSON is treated as empty, so the route answers 400 for what's missing.
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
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
  // because walking two steps out takes longer than the room itself.
  if (parts[1] === "around" && QID.test(parts[2] ?? "")) return json(res, 200, { reach: reach(conn, parts[2]), motifs: motifsAround(conn, parts[2]) });
  if (parts[1] === "motif" && MOTIF_ID.test(parts[2] ?? "")) {
    const m = motif(conn, parts[2]);
    return m ? json(res, 200, m) : json(res, 404, { error: "No such motif." });
  }
  if (parts[1] === "taste") {
    const qids = [...new Set((url.searchParams.get("q") ?? "").split(",").filter((q) => QID.test(q)))].slice(0, 12);
    const t = qids.length ? taste(conn, qids) : null;
    return t ? json(res, 200, { ...t, map: islands(conn, t.picks, t.recs) }) : json(res, 400, { error: "Pick a few works first." });
  }
  if (parts[1] === "popular") return json(res, 200, popular(conn));
  // A search that misses the map asks Wikipedia. Adding is free: the quick look maps the page
  // without a model, and a reader, when there is one, fills in behind it.
  if (parts[1] === "lookup") {
    const q = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
    if (q.length < 2) return json(res, 200, []);
    const found = await lookup(q).catch(() => []);
    const known = new Set(conn.query("UNWIND $qids AS q MATCH (e:Entity {qid: q}) RETURN e.qid AS qid", { qids: found.map((f) => f.qid) }).rows.map((r) => r.qid));
    // Only pages whose title starts a word with what was typed, and never episodes or index pages:
    // each pick stays on the map.
    const fold = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    const want = fold(q);
    return json(
      res,
      200,
      found
        .map((f) => ({ ...f, kind: kindOf([], f.description) }))
        .filter((f) => !known.has(f.qid) && OFFER.has(f.kind) && !/\b(episode|discography|bibliography|filmography|videography)\b/i.test(`${f.title} ${f.description}`) && (` ${fold(f.title)}`).includes(` ${want}`)),
    );
  }
  // Puts a Wikipedia page on the map so it can be read; its kind comes from Wikidata's classes.
  if (parts[1] === "add") {
    if (req.method !== "POST") return json(res, 405, { error: "Use POST." });
    if (!glances()) return json(res, 429, { error: "That's enough adding for this hour." });
    const b = await body(req);
    if (!QID.test(b.qid ?? "")) return json(res, 400, { error: "Which page?" });
    const e = (await describe([b.qid]).catch(() => new Map())).get(b.qid);
    if (!e?.english) return json(res, 404, { error: "No English Wikipedia page." });
    writeEntities(conn, [{ qid: e.qid, title: e.title, description: e.description, year: e.year, kind: kindOf(e.instanceOf, e.description), seed: false, read: false, fame: e.fame }]);
    return json(res, 200, { qid: e.qid });
  }
  if (parts[1] === "surprise") {
    // Scoring walks every quoted link, so it runs at most once a minute; reads add links meanwhile.
    if (!surprising || Date.now() - surprising.at > 60_000) surprising = { at: Date.now(), list: surprises(conn) };
    return json(res, 200, surprising.list);
  }
  if (parts[1] === "theme" && /^[a-z-]+$/.test(parts[2] ?? "")) return json(res, 200, { works: themeWorks(conn, parts[2]) });
  if (parts[1] === "themes") return json(res, 200, { themes: themes(conn), twins: topTwins(conn) });
  if (parts[1] === "link") {
    const [a, b] = [url.searchParams.get("a"), url.searchParams.get("b")];
    if (!QID.test(a ?? "") || !QID.test(b ?? "")) return json(res, 400, { error: "Pick two works." });
    return json(res, 200, link(conn, a, b) ?? {});
  }
  // Where to go next from anything on the map, for the explorer.
  if (parts[1] === "next" && QID.test(parts[2] ?? "")) {
    const from = url.searchParams.get("from");
    const n = next(conn, parts[2], 24, true, QID.test(from ?? "") ? from : null);
    return n ? json(res, 200, n) : json(res, 404, { error: "Not on the map." });
  }
  // Where a list of bookmarks meet. Bookmarks live in the browser; the list is sent, used and forgotten.
  if (parts[1] === "meet") {
    const qids = [...new Set((url.searchParams.get("q") ?? "").split(","))].filter((q) => QID.test(q)).slice(0, 24);
    if (qids.length < 2) return json(res, 200, { marks: [], meetings: [] });
    return json(res, 200, meet(conn, qids));
  }
  // The shortest chain between any two things on the map, each hop with the line that proves it.
  if (parts[1] === "chain") {
    const [a, b] = [url.searchParams.get("a"), url.searchParams.get("b")];
    if (!QID.test(a ?? "") || !QID.test(b ?? "")) return json(res, 400, { error: "Pick two things." });
    return json(res, 200, chain(conn, a, b) ?? {});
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
  // The quick look at a page's links needs no key and costs nothing but Wikipedia's time, so it
  // has its own, looser limit.
  if (parts[1] === "glance" && QID.test(parts[2] ?? "") && req.method === "POST") {
    if (!glances(parts[2])) return json(res, 429, { error: "That's enough for this hour." });
    try {
      const n = await glanceInto(conn, db, parts[2]);
      staleSearch();
      return json(res, 200, { found: n });
    } catch (error) {
      if (error?.missing) return json(res, 404, { error: "Not on the map." });
      console.error("[glance]", error);
      return json(res, 502, { error: "Couldn't reach Wikipedia." });
    }
  }
  if (parts[1] === "read" && QID.test(parts[2] ?? "")) {
    if (!canRead()) return json(res, 503, { error: "Reading needs ANTHROPIC_API_KEY in .env." });
    if (!spend()) return json(res, 429, { error: "That's enough reading for this hour." });
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
    const say = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
    try {
      await readInto(conn, db, parts[2], say, { more: url.searchParams.get("more") === "1" });
      staleSearch();
    } catch (error) {
      console.error("[read]", error);
      say({ stage: "error", message: error instanceof Error ? error.message : "The reader stopped." });
    }
    return res.end();
  }
  // A question answered by an agent walking the graph; its steps stream as it takes them.
  if (parts[1] === "ask") {
    if (parts[2] === "on") return json(res, 200, { on: canAsk() });
    const q = (url.searchParams.get("q") ?? "").trim().slice(0, 300);
    if (q.length < 3) return json(res, 400, { error: "Ask a question." });
    if (!canAsk()) return json(res, 503, { error: "Asking needs ANTHROPIC_API_KEY in .env." });
    if (!asking()) return json(res, 429, { error: "That's enough questions for this hour." });
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
    const say = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
    try {
      // A visitor who leaves stops the agent, so nobody pays for answers no one reads.
      await ask(conn, q, say, () => res.destroyed);
    } catch (error) {
      console.error("[ask]", error);
      say({ stage: "error", message: "The agent stopped. Try again." });
    }
    return res.end();
  }
  return json(res, 404, { error: "Unknown route." });
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  try {
    if (url.pathname.startsWith("/api/")) {
      // Reads spend the owner's credit and most routes write to the file, so another site's page
      // must not be able to call them through the visitor's browser.
      const site = req.headers["sec-fetch-site"];
      if (site && site !== "same-origin" && site !== "none") return json(res, 403, { error: "Not from this site." });
      return await api(req, res, url);
    }
    // Links shared while the app was a concept page still arrive; the page itself rewrites them.
    if (url.pathname.startsWith("/static/concept/")) return res.writeHead(301, { location: `/${url.search}` }).end();
    // Every other address is a screen of the app, drawn in the browser from the same page.
    const file = url.pathname.startsWith("/static/") ? decodeURIComponent(url.pathname.slice(8)) : "index.html";
    // Resolved and checked against the folder, so "//etc/hosts" or encoded dots cannot leave it.
    const path = resolve(ROOT, file);
    if (!path.startsWith(ROOT + sep) || path.includes("\0")) return json(res, 400, { error: "Bad path." });
    const body = await readFile(path);
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch (error) {
    if (error?.code === "ENOENT") return json(res, 404, { error: "Not found." });
    if (error?.code === "TOO_BIG") return json(res, 413, { error: "Too large." });
    console.error(error);
    json(res, 500, { error: "Something broke." });
  }
// Local only unless HOST says otherwise: the file and the reader's key are the owner's.
}).listen(PORT, process.env.HOST ?? "127.0.0.1", () => console.log(`rabbit hole → http://localhost:${PORT}  (live reading ${canRead() ? "on" : "off: no ANTHROPIC_API_KEY"})`));
