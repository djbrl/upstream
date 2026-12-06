// One pass over every work on the map for the lineage Wikidata and the infobox state outright:
// what it's based on, what it follows, what follows it. Wikipedia and Wikidata only, no model.
// Run with the server stopped.
//   node scripts/lineage-all.mjs [store] [--limit N] [--recall]
// --recall does only the works in the recall list, to measure a change quickly.
import { Database } from "@relate/relate";
import { liveStore } from "../lib/store.mjs";
import { allSentences, resolve } from "../lib/wiki.mjs";
import { lineageInto } from "../server/read.mjs";
import { PAIRS } from "./recall.mjs";

const args = process.argv.slice(2);
const db = Database.open(args.find((a) => !a.startsWith("--") && !/^\d+$/.test(a)) ?? liveStore());
const conn = db.connect();
const limit = Number(args[args.indexOf("--limit") + 1]) || Infinity;
const MADE = ["film", "game", "album", "song", "series", "book", "comic", "artwork", "franchise"];

let works = conn.query("MATCH (e:Entity) WHERE e.kind IN $made RETURN e.qid AS qid, e.title AS title, e.kind AS kind, e.year AS year ORDER BY coalesce(e.fame, 0) DESC", { made: MADE }).rows;
if (args.includes("--recall")) {
  const ids = await resolve([...new Set(PAIRS.flat(2))]);
  const want = new Set([...ids.values()].map((r) => r.qid));
  works = works.filter((w) => want.has(w.qid));
}
works = works.slice(0, limit);

let done = 0, written = 0;
const started = Date.now();
for (let i = 0; i < works.length; i += 48) {
  const chunk = works.slice(i, i + 48);
  // Eight pages at a time is quick and well inside what Wikipedia asks of a client.
  for (let j = 0; j < chunk.length; j += 8)
    await Promise.all(chunk.slice(j, j + 8).map(async (w) => (w.infobox = (await allSentences(w.title).catch(() => null))?.infobox ?? [])));
  written += await lineageInto(conn, chunk).catch((e) => (console.error(e.message), 0));
  done += chunk.length;
  if (done % 480 < 48 || done === works.length) console.log(`${done}/${works.length} works · ${written} links · ${Math.round((Date.now() - started) / 1000)}s`);
}
db.checkpoint();
console.log(`done: ${written} lineage links over ${works.length} works`);
