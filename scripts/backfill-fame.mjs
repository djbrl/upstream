// One-off: gives every stored item its fame (how many Wikipedia editions cover it) and removes items
// with no English name, which were stored under their Wikidata id. New reads fill fame themselves.
// Run with the server stopped.
import { Database } from "@relate/relate";
import { fameOf } from "../lib/wiki.mjs";

const db = Database.open(process.argv[2] ?? new URL("../graph/upstream.rl", import.meta.url).pathname);
const conn = db.connect();
const unnamed = conn.query("MATCH (e:Entity) WHERE e.title =~ 'Q[0-9]+' RETURN e.qid AS qid").rows.map((r) => r.qid);
conn.query("UNWIND $qids AS q MATCH (e:Entity {qid: q}) DETACH DELETE e", { qids: unnamed });
const qids = conn.query("MATCH (e:Entity) WHERE e.fame IS NULL RETURN e.qid AS qid").rows.map((r) => r.qid);
for (let i = 0; i < qids.length; i += 500) {
  const part = qids.slice(i, i + 500);
  const fame = await fameOf(part);
  conn.query("UNWIND $rows AS r MATCH (e:Entity {qid: r.qid}) SET e.fame = r.fame", { rows: part.map((qid) => ({ qid, fame: fame.get(qid) ?? 0 })) });
  console.log(`${Math.min(i + 500, qids.length)}/${qids.length}`);
}
db.checkpoint();
console.log(`removed ${unnamed.length} unnamed, fame for ${qids.length}`);
