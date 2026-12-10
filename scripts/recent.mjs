// Brings new releases onto the map: each work given by qid is added, given its quick look, its
// lineage and credits, then a full read. Run with the server stopped; works already read are skipped.
//   node --env-file=.env scripts/recent.mjs data/recent.json [--no-read]
// list.json is an array of qids, or an object of arrays ({ film: [{ qid }], … }).
import { readFileSync } from "node:fs";
import { Database } from "@relate/relate";
import { liveStore } from "../lib/store.mjs";
import { describe, allSentences } from "../lib/wiki.mjs";
import { kindOf, writeEntities } from "../lib/graph.mjs";
import { glanceInto, lineageInto, creditsInto, readInto, canRead } from "./../server/read.mjs";

const args = process.argv.slice(2);
const raw = JSON.parse(readFileSync(args.find((a) => !a.startsWith("--")), "utf8"));
const qids = [...new Set((Array.isArray(raw) ? raw : Object.values(raw).flat()).map((x) => (typeof x === "string" ? x : x.qid)))];
const read = canRead() && !args.includes("--no-read");
const db = Database.open(liveStore());
const conn = db.connect();

const known = await describe(qids);
const add = [...known.values()].filter((e) => e.english);
writeEntities(conn, add.map((e) => ({ qid: e.qid, title: e.title, description: e.description, year: e.year, kind: kindOf(e.instanceOf, e.description), seed: true, read: false, fame: e.fame })));
conn.query("UNWIND $q AS q MATCH (e:Entity {qid: q}) SET e.seed = true", { q: add.map((e) => e.qid) });
db.checkpoint();
console.log(`${add.length} of ${qids.length} have an English page`);

const works = conn.query("UNWIND $q AS q MATCH (e:Entity {qid: q}) RETURN e.qid AS qid, e.title AS title, e.kind AS kind, e.year AS year, coalesce(e.read, false) AS read, coalesce(e.glanced, false) AS glanced", { q: add.map((e) => e.qid) }).rows;
for (let i = 0; i < works.length; i += 8)
  await Promise.all(works.slice(i, i + 8).map(async (w) => {
    const a = await allSentences(w.title).catch(() => null);
    Object.assign(w, { infobox: a?.infobox ?? [], guests: a?.guests ?? [], sentences: (a?.sentences ?? []).filter((s) => s.section === "Lead" || /recording|production|artwork|packaging|cast|development/i.test(s.section)) });
  }));
let lin = 0, cred = 0;
for (let i = 0; i < works.length; i += 48) {
  lin += await lineageInto(conn, works.slice(i, i + 48)).catch((e) => (console.error("lineage", e.message), 0));
  cred += await creditsInto(conn, works.slice(i, i + 48)).catch((e) => (console.error("credits", e.message), 0));
}
db.checkpoint();
console.log(`lineage ${lin}, credits ${cred}`);

let looked = 0;
const look = works.filter((w) => !w.glanced);
const glanceNext = async () => { for (let w; (w = look.shift()); ) { try { await glanceInto(conn, db, w.qid); } catch (e) { console.error(`${w.title}: ${e.message}`); } if (++looked % 25 === 0) console.log(`${looked} looked at`); } };
await Promise.all([glanceNext(), glanceNext(), glanceNext()]);
db.checkpoint();
console.log(`${looked} quick looks`);

if (read) {
  const todo = works.filter((w) => !w.read);
  let n = 0, kept = 0;
  const readNext = async () => { for (let w; (w = todo.shift()); ) { try { kept += (await readInto(conn, db, w.qid, () => {})) ?? 0; } catch (e) { console.error(`${w.title}: ${e.message}`); } if (++n % 10 === 0) console.log(`${n} read, ${kept} links kept`); } };
  await Promise.all([readNext(), readNext(), readNext(), readNext()]);
  console.log(`${n} read, ${kept} links kept`);
}
db.checkpoint();
