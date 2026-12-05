// One-off repair after the kind and picture fixes: re-reads the kind of anything whose description
// names a maker (people, studios, publishers) but was filed as a work, and forgets pictures that
// came from another page's redirect so they are looked up again. Run with the server stopped.
import { Database } from "@relate/relate";
import { kindOf, isHub } from "../lib/graph.mjs";

const STORE = process.argv[2] ?? new URL("../graph/upstream.rl", import.meta.url).pathname;
const dry = process.argv.includes("--dry");
const db = Database.open(STORE);
const conn = db.connect();
const WORKS = ["film", "game", "album", "song", "series", "book", "comic", "artwork", "franchise", "other"];

const rows = conn.query("MATCH (e:Entity) WHERE e.kind IN $works AND NOT coalesce(e.seed, false) RETURN e.qid AS qid, e.title AS title, e.kind AS kind, e.description AS description", { works: WORKS }).rows;
const changes = rows
  .map((e) => ({ ...e, to: kindOf([], e.description ?? "", e.kind) }))
  .filter((e) => e.to !== e.kind && ["person", "company", "band"].includes(e.to));
for (const c of changes) console.log(`${c.kind} → ${c.to}\t${c.title}\t(${c.description})`);

// Pictures shared by several items came through a redirect; people and groups are where that
// happens (relatives, members), so their pictures are checked again too.
const shared = conn.query("MATCH (e:Entity) WHERE e.poster IS NOT NULL AND e.poster <> '' WITH e.poster AS p, collect(e.qid) AS qids WHERE size(qids) > 1 UNWIND qids AS qid RETURN qid").rows.map((r) => r.qid);
const people = conn.query("MATCH (e:Entity) WHERE e.kind IN ['person','band','company','group','school','place','event','other'] AND e.poster IS NOT NULL RETURN e.qid AS qid").rows.map((r) => r.qid);
const forget = [...new Set([...shared, ...people, ...changes.map((c) => c.qid)])];
console.log(`${changes.length} kinds changed, ${shared.length} shared pictures, ${forget.length} pictures to look up again`);

if (!dry) {
  conn.query("UNWIND $rows AS r MATCH (e:Entity {qid: r.qid}) SET e.kind = r.to", { rows: changes.map(({ qid, to }) => ({ qid, to })) });
  for (const c of changes) conn.query("MATCH (e:Entity {qid: $qid}) SET e.hub = $hub", { qid: c.qid, hub: isHub({ ...c, kind: c.to }) });
  conn.query("UNWIND $qids AS q MATCH (e:Entity {qid: q}) REMOVE e.poster", { qids: forget });
  db.checkpoint();
}
