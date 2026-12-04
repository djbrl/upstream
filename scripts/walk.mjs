// Prints one room of the map: a work, what it drew on (upstream), what drew on it (downstream) and
// its credited people's other seeds (sideways). Usage: node scripts/walk.mjs "Dark Souls"
// With two titles it prints the shortest chain of influence between them.
import { Database } from "@relate/relate";

const db = Database.open(new URL("../graph/upstream.rl", import.meta.url).pathname, { readOnly: true });
const conn = db.connect();
const [a, b] = process.argv.slice(2);

const find = (t) =>
  conn.query(
    "MATCH (e:Entity) WHERE toLower(e.title) STARTS WITH toLower($t) RETURN e.qid AS qid, e.title AS title, e.kind AS kind ORDER BY e.seed DESC, size(e.title) LIMIT 1",
    { t },
  ).rows[0];

const one = find(a);
if (!one) throw new Error(`no work called ${a}`);

if (!b) {
  console.log(`\n${one.title}  (${one.kind})`);
  const show = (label, rows) => {
    console.log(`\n${label}`);
    for (const r of rows) console.log(`  ${r.type.padEnd(12)} ${r.title} (${r.kind}${r.year ? `, ${r.year}` : ""})\n               "${r.quote}"`);
    if (!rows.length) console.log("  none yet");
  };
  show(
    "Upstream, what it drew on",
    conn.query(
      "MATCH (w:Entity {qid: $q})-[r]->(x) WHERE type(r) <> 'CREDITS' RETURN type(r) AS type, x.title AS title, x.kind AS kind, x.year AS year, r.quotes[0] AS quote ORDER BY x.year",
      { q: one.qid },
    ).rows,
  );
  show(
    "Downstream, what drew on it",
    conn.query(
      "MATCH (x)-[r]->(w:Entity {qid: $q}) WHERE type(r) <> 'CREDITS' RETURN type(r) AS type, x.title AS title, x.kind AS kind, x.year AS year, r.quotes[0] AS quote ORDER BY x.year",
      { q: one.qid },
    ).rows,
  );
  const side = conn.query(
    "MATCH (w:Entity {qid: $q})-[c:CREDITS]->(p)<-[c2:CREDITS]-(o) WHERE o <> w RETURN p.title AS who, c.role AS role, collect(DISTINCT o.title) AS works",
    { q: one.qid },
  ).rows;
  console.log("\nSideways, the same hands");
  for (const r of side) console.log(`  ${r.who} (${r.role}): ${r.works.join(", ")}`);
  if (!side.length) console.log("  none yet");
} else {
  const two = find(b);
  if (!two) throw new Error(`no work called ${b}`);
  const rows = conn.query(
    "MATCH p = shortestPath((x:Entity {qid: $x})-[:INSPIRED_BY|ADAPTS|SUCCEEDS|REFERENCES*..8]-(y:Entity {qid: $y})) RETURN [n IN nodes(p) | n.title] AS chain, [r IN relationships(p) | type(r) + ': ' + r.quotes[0]] AS why",
    { x: one.qid, y: two.qid },
  ).rows;
  if (!rows.length) console.log(`No chain yet between ${one.title} and ${two.title}.`);
  for (const r of rows) {
    console.log(`\n${r.chain.join("  ->  ")}`);
    for (const w of r.why) console.log(`  - ${w}`);
  }
}
