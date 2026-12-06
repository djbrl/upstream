// One-off, Wikidata only (no model): fixes years that lost their BC sign, and gives every read or
// seed work the adaptations Wikidata states ("based on", P144) as ADAPTS links marked as facts, so
// Dune (2021) leads to the novel even where its article never says so in a quotable sentence.
// Run with the server stopped; --dry prints what would change.
import { Database } from "@relate/relate";
import { liveStore } from "../lib/store.mjs";
import { kindOf, isHub, writeEntities } from "../lib/graph.mjs";
import { classes, describe } from "../lib/wiki.mjs";

const args = process.argv.slice(2);
const db = Database.open(args.find((a) => !a.startsWith("--")) ?? liveStore());
const conn = db.connect();
const dry = args.includes("--dry");
const WORKS = ["film", "game", "album", "song", "series", "book", "comic", "artwork", "franchise"];

const odd = conn.query("MATCH (e:Entity) WHERE e.year < 1000 OR e.year > 2030 RETURN e.qid AS qid, e.title AS title, e.year AS year").rows;
const fresh = await describe(odd.map((e) => e.qid));
const years = odd.map((e) => ({ ...e, to: fresh.get(e.qid)?.year ?? null })).filter((e) => e.to !== e.year);
for (const e of years) console.log(`year ${e.title}: ${e.year} → ${e.to}`);

const works = conn.query("MATCH (e:Entity) WHERE e.kind IN $works AND (e.read OR e.seed) RETURN e.qid AS qid, e.title AS title", { works: WORKS }).rows;
const info = await classes(works.map((w) => w.qid));
const pairs = works.flatMap((w) => (info.get(w.qid)?.basedOn ?? []).map((src) => ({ from: w.qid, to: src, title: w.title })));
const sources = await describe(pairs.map((p) => p.to));
const entities = [...sources.values()].filter((e) => e.english).map((e) => {
  const kind = kindOf(e.instanceOf, e.description);
  return { qid: e.qid, title: e.title, description: e.description, year: e.year, kind, hub: isHub({ ...e, kind }), seed: false, read: false, fame: e.fame };
});
const known = new Set(entities.map((e) => e.qid));
const links = pairs.filter((p) => known.has(p.to) && p.to !== p.from);
for (const l of links) console.log(`${l.title} ADAPTS ${sources.get(l.to).title}`);
console.log(`${years.length} years fixed, ${links.length} based-on links`);

if (!dry) {
  conn.query("UNWIND $rows AS r MATCH (e:Entity {qid: r.qid}) SET e.year = r.to", { rows: years.map(({ qid, to }) => ({ qid, to })) });
  writeEntities(conn, entities);
  conn.query(
    `UNWIND $rows AS r MATCH (a:Entity {qid: r.from}), (b:Entity {qid: r.to})
     MERGE (a)-[l:ADAPTS]->(b) ON CREATE SET l.fact = true, l.evidence = ['fact'], l.quotes = []`,
    { rows: links.map(({ from, to }) => ({ from, to })) },
  );
  db.checkpoint();
}
