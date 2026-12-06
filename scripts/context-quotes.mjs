// One-off repair of stored evidence. A reader sometimes quoted only the list a name sits in
// ("films such as Star Wars, Alien, and Stand by Me"), leaving out the words that say it was an
// influence. For each such link this finds the sentence the quote came from and, where that
// sentence says so and names the far end, keeps it as the first quote; the page trims it back to
// the clauses that matter. Wikipedia only, no model. Run with the server stopped; --dry prints
// what would change.
import { Database } from "@relate/relate";
import { liveStore } from "../lib/store.mjs";
import { named } from "../lib/graph.mjs";
import { allSentences, slug } from "../lib/wiki.mjs";

const args = process.argv.slice(2);
const db = Database.open(args.find((a) => !a.startsWith("--")) ?? liveStore());
const conn = db.connect();
const dry = args.includes("--dry");
const norm = (s) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
const SAYS = /inspir|influenc|based on|modell?ed|derived|homage|tribute|referenc|drew|draws|draw on|borrow|nod to|pastiche|emulat|imitat|reminiscent|cited|adapt|parod|took|taken from|named after|origin|echo|allud|allusion|evok|recall|in the vein|indebted|lifted|riff|precursor|template|blueprint|spiritual successor/i;

const edges = conn.query(
  `MATCH (a:Entity)-[r:INSPIRED_BY|REFERENCES]->(b:Entity) WHERE NOT coalesce(r.weak, false) AND size(coalesce(r.quotes, [])) > 0
   RETURN elementId(r) AS id, a.title AS at, b.title AS bt, r.quotes AS quotes, r.sentences AS sentences`,
).rows.filter((e) => !e.quotes.some((q) => SAYS.test(q)));
console.log(`${edges.length} links whose quotes don't say it was an influence`);

const byArticle = new Map();
for (const e of edges) {
  const from = (e.sentences ?? []).map((s) => s.split("#")[0]);
  e.subject = [e.at, e.bt].find((t) => from.includes(slug(t))) ?? null;
  if (e.subject) byArticle.set(e.subject, [...(byArticle.get(e.subject) ?? []), e]);
}
let fixed = 0;
for (const [title, list] of byArticle) {
  const a = await allSentences(title).catch(() => null);
  if (!a) continue;
  for (const e of list) {
    const far = e.subject === e.at ? e.bt : e.at;
    for (const q of e.quotes) {
      const s = a.sentences.find((x) => norm(x.text).includes(norm(q)));
      if (!s || s.text.length > 600 || !SAYS.test(s.text) || !named(far, s.text)) continue;
      e.quotes = [s.text, ...e.quotes.filter((x) => x !== s.text)];
      e.fixed = true;
      fixed++;
      if (dry) console.log(`+ ${e.at} → ${e.bt}\n  ${s.text}`);
      break;
    }
  }
}
console.log(`${fixed} given their whole sentence`);
if (!dry) {
  for (const e of edges.filter((x) => x.fixed)) conn.query("MATCH ()-[r]->() WHERE elementId(r) = $id SET r.quotes = $quotes", { id: e.id, quotes: e.quotes });
  db.checkpoint();
}
