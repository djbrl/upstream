// Builds graph/upstream.rl from the fetched articles and the agents' proposed links. Every link goes
// through the same check as a live read (lib/graph.mjs), and the credits come from Wikidata.
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { Database } from "@relate/relate";
import { check, kindOf, writeEntities, writeLinks, writeCredits, ROLES } from "../lib/graph.mjs";
import { get } from "../lib/wiki.mjs";

const DATA = new URL("../data/", import.meta.url);
const STORE = new URL("../graph/upstream.rl", import.meta.url).pathname;

const raw = [];
for (const f of (await readdir(new URL("raw/", DATA))).filter((f) => f.endsWith(".json")))
  raw.push(JSON.parse(await readFile(new URL(`raw/${f}`, DATA), "utf8")));

const sentences = new Map();
const entities = new Map();
for (const d of raw) {
  const w = d.work;
  entities.set(w.qid, { qid: w.qid, title: w.title, description: w.description, year: w.year, kind: w.medium === "tv" ? "series" : w.medium, seed: true, read: true });
  for (const s of d.sentences) {
    sentences.set(s.id, { ...s, work: w.qid });
    for (const l of s.links)
      if (!entities.has(l.qid)) entities.set(l.qid, { qid: l.qid, title: l.title, description: l.description, year: l.year, kind: kindOf(l.instanceOf, l.description), seed: false, read: false });
  }
}

const proposed = [];
for (const f of (await readdir(new URL("extract/", DATA))).filter((f) => f.endsWith(".json")))
  proposed.push(...JSON.parse(await readFile(new URL(`extract/${f}`, DATA), "utf8")));
const { links, rejected } = check(proposed, sentences);

// Credits for the seeds, so the sideways doors (same director, same composer) exist too.
const credits = [];
for (const d of raw) for (const role of ROLES) for (const who of d.work.credits?.[role] ?? []) credits.push({ work: d.work.qid, who, role });
const people = [...new Set(credits.map((c) => c.who))].filter((q) => !entities.has(q));
for (let i = 0; i < people.length; i += 50) {
  const r = await get("https://www.wikidata.org/w/api.php", { action: "wbgetentities", ids: people.slice(i, i + 50).join("|"), props: "labels|descriptions|claims", languages: "en" });
  for (const [id, e] of Object.entries(r.entities ?? {})) {
    const classes = (e.claims?.P31 ?? []).map((x) => x.mainsnak?.datavalue?.value?.id);
    const description = e.descriptions?.en?.value ?? "";
    entities.set(id, { qid: id, title: e.labels?.en?.value ?? id, description, year: null, kind: kindOf(classes, description, "company"), seed: false, read: false });
  }
}
for (const c of credits) if (entities.get(c.who)?.kind === "other") entities.get(c.who).kind = "person";

if (existsSync(STORE)) await rm(STORE, { recursive: true, force: true });
const db = Database.open(STORE);
const conn = db.connect();
conn.query("CREATE INDEX entity_qid IF NOT EXISTS FOR (e:Entity) ON (e.qid)");
writeEntities(conn, [...entities.values()]);
writeLinks(conn, links);
writeCredits(conn, credits);
db.checkpoint();

const nodes = conn.query("MATCH (e:Entity) RETURN count(e) AS n").single().n;
const hubs = conn.query("MATCH (e:Entity {hub: true}) RETURN count(e) AS n").single().n;
const rels = Object.fromEntries(conn.query("MATCH ()-[r]->() RETURN type(r) AS type, count(r) AS n ORDER BY n DESC").rows.map((r) => [r.type, r.n]));
const summary = { proposed: proposed.length, kept: links.length, rejected, nodes, hubs, relationships: rels };
await writeFile(new URL("load-report.json", DATA), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary));
