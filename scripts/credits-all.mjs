// One pass over every work on the map for who made it and its genres: producers, cast, featured
// guests, cover artists, from Wikidata, the infobox, the track listing and stated sentences.
// Wikipedia and Wikidata only, no model. Run with the server stopped.
//   node scripts/credits-all.mjs [store] [--limit N] [--only Q1,Q2]
import { Database } from "@relate/relate";
import { liveStore } from "../lib/store.mjs";
import { allSentences } from "../lib/wiki.mjs";
import { creditsInto } from "../server/read.mjs";

const args = process.argv.slice(2);
const flag = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : null);
const db = Database.open(args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? liveStore());
const conn = db.connect();
const MADE = ["film", "game", "album", "song", "series", "book", "comic", "artwork", "franchise"];

let works = conn.query("MATCH (e:Entity) WHERE e.kind IN $made RETURN e.qid AS qid, e.title AS title, e.kind AS kind ORDER BY coalesce(e.fame, 0) DESC", { made: MADE }).rows;
if (flag("--only")) works = works.filter((w) => flag("--only").split(",").includes(w.qid));
works = works.slice(0, Number(flag("--limit")) || Infinity);

let done = 0, written = 0;
const started = Date.now();
for (let i = 0; i < works.length; i += 48) {
  const chunk = works.slice(i, i + 48);
  // Eight pages at a time is quick and well inside what Wikipedia asks of a client.
  for (let j = 0; j < chunk.length; j += 8)
    await Promise.all(
      chunk.slice(j, j + 8).map(async (w) => {
        const a = await allSentences(w.title).catch(() => null);
        Object.assign(w, { infobox: a?.infobox ?? [], guests: a?.guests ?? [], sentences: (a?.sentences ?? []).filter((s) => s.section === "Lead" || /recording|production|artwork|packaging|cast|development/i.test(s.section)) });
      }),
    );
  written += await creditsInto(conn, chunk).catch((e) => (console.error(e.message), 0));
  done += chunk.length;
  if (done % 480 < 48 || done === works.length) console.log(`${done}/${works.length} works · ${written} credits · ${Math.round((Date.now() - started) / 1000)}s`);
}
db.checkpoint();
console.log(`done: ${written} credits over ${works.length} works`);
