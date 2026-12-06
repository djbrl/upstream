// One-off repair of stored evidence. The shortest span a reader quoted sometimes names only one
// end of its link ("It has since been cited as an inspiration for numerous films"), or was cut at
// an initial ("the works of Philip K."). For each such link this finds the sentence the quote came
// from and, where that sentence names both ends, keeps it as the first quote. A link whose quotes
// still don't name the far end, or are little more than a title, is marked weak: the map and
// chains leave it out, while the store keeps it. Wikipedia only, no model. Run with the server
// stopped; --dry prints what would change.
import { Database } from "@relate/relate";
import { named, KINDS } from "../lib/graph.mjs";
import { allSentences, slug } from "../lib/wiki.mjs";

const args = process.argv.slice(2);
const db = Database.open(args.find((a) => !a.startsWith("--")) ?? new URL("../graph/upstream.rl", import.meta.url).pathname);
const conn = db.connect();
const dry = args.includes("--dry");
const norm = (s) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
const cut = (q) => /\b(?:[A-Z]|Mr|Mrs|Ms|Dr|St|Jr|Sr|vs)\.$/.test(q.trim());
// Words a quote has besides the titles it names: "Blade Runner 2049" alone proves nothing.
const said = (q, ...titles) => {
  let rest = norm(q);
  for (const t of titles) rest = rest.replace(norm(t.replace(/\s*\(.*\)$/, "")), " ");
  return rest.split(/[^\p{L}]+/u).filter((w) => w.length > 3).length;
};

const SAYS = /inspir|influenc|based on|modell?ed|derived|homage|tribute|referenc|drew|draws|borrow|nod to|pastiche|emulat|imitat|reminiscent|cited|adapt|sequel|remake|parod/i;

const edges = conn.query(
  `MATCH (a:Entity)-[r:${KINDS.join("|")}]->(b:Entity) WHERE r.quotes IS NOT NULL AND size(r.quotes) > 0
   RETURN elementId(r) AS id, a.title AS at, b.title AS bt, r.quotes AS quotes, r.sentences AS sentences, r.evidence AS evidence`,
).rows;
const both = (e, q) => named(e.at, q) && named(e.bt, q);
const todo = edges.filter((e) => !e.quotes.some((q) => both(e, q) && !cut(q)));
console.log(`${edges.length} links; ${todo.length} without a whole quote that names both ends`);

const byArticle = new Map();
for (const e of todo) {
  const from = (e.sentences ?? []).map((s) => s.split("#")[0]);
  e.subject = [e.at, e.bt].find((t) => from.includes(slug(t))) ?? null;
  if (e.subject) byArticle.set(e.subject, [...(byArticle.get(e.subject) ?? []), e]);
}
let fixed = 0;
for (const [title, list] of byArticle) {
  const a = await allSentences(title).catch(() => null);
  if (!a) continue;
  for (const e of list) {
    for (const q of e.quotes) {
      const s = a.sentences.find((x) => norm(x.text).includes(norm(q)));
      if (!s || s.text.length > 700 || !both(e, s.text)) continue;
      e.quotes = [s.text, ...e.quotes.filter((x) => x !== s.text)];
      e.fixed = true;
      fixed++;
      if (dry) console.log(`+ ${e.at} → ${e.bt}\n  ${s.text}`);
      break;
    }
  }
}
// Still unproven: no quote names the end that isn't the article's own subject, or the quote is
// only a title. Facts from Wikidata carry no quote and are never weak.
const weak = todo.filter((e) => {
  if (e.fixed) return false;
  const far = e.subject === e.at ? e.bt : e.subject === e.bt ? e.at : null;
  const proves = (q) => (far ? named(far, q) : named(e.at, q) || named(e.bt, q)) && (SAYS.test(q) || said(q, e.at, e.bt) >= 2);
  // An adaptation of a work with the same name (The Shining, film and novel) can't be named apart.
  const bare = (t) => t.replace(/\s*\(.*\)$/, "");
  return bare(e.at) !== bare(e.bt) && !e.quotes.some(proves);
});
if (dry) for (const e of weak.slice(0, 40)) console.log(`- weak ${e.at} → ${e.bt}: ${e.quotes[0]}`);
console.log(`${fixed} given their whole sentence; ${weak.length} marked weak`);
if (!dry) {
  for (const e of todo.filter((x) => x.fixed)) conn.query("MATCH ()-[r]->() WHERE elementId(r) = $id SET r.quotes = $quotes", { id: e.id, quotes: e.quotes });
  conn.query("UNWIND $ids AS id MATCH ()-[r]->() WHERE elementId(r) = id SET r.weak = true", { ids: weak.map((e) => e.id) });
  db.checkpoint();
}
