// Tidies what the quick look and earlier reads left behind: charts, magazines, awards and consoles
// that Wikidata filed as works are refiled, and mentions of things not worth showing (reviewers,
// general ideas, whatever is no longer a work) are dropped. Run with the server stopped; --dry lists.
import { Database } from "@relate/relate";
import { aboutWorks } from "../lib/graph.mjs";
import { liveStore } from "../lib/store.mjs";
import { mentionable } from "../server/read.mjs";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const db = Database.open(args.find((a) => !a.startsWith("--")) ?? liveStore());
const conn = db.connect();
const WORKS = ["film", "game", "album", "song", "series", "book", "comic", "artwork", "franchise", "character"];

const refile = conn
  .query("MATCH (e:Entity) WHERE e.kind IN $works RETURN e.qid AS qid, e.title AS title, e.kind AS kind, e.description AS description", { works: WORKS })
  .rows.map((e) => ({ ...e, to: aboutWorks(e.description ?? "") }))
  .filter((e) => e.to);
for (const e of refile) console.log(`${e.kind} → ${e.to}\t${e.title}`);
if (!dry) conn.query("UNWIND $rows AS r MATCH (e:Entity {qid: r.qid}) SET e.kind = r.to", { rows: refile.map(({ qid, to }) => ({ qid, to })) });

const mentioned = conn.query("MATCH ()-[:MENTIONS]->(x:Entity) RETURN DISTINCT x.qid AS qid, x.title AS title, x.kind AS kind, x.description AS description").rows;
const drop = mentioned.filter((x) => !mentionable(x, x.kind));
for (const x of drop) console.log(`not mentioned\t${x.kind}\t${x.title}\t(${x.description})`);
if (!dry) conn.query("UNWIND $qids AS q MATCH ()-[m:MENTIONS]->(:Entity {qid: q}) DELETE m", { qids: drop.map((x) => x.qid) });
console.log(`${refile.length} refiled, mentions of ${drop.length} dropped${dry ? " (dry run)" : ""}`);
if (!dry) db.checkpoint();
