// Checks every link the agents proposed against its source sentence, then writes the graph into a
// single Relate file. A link survives only if both ends appear in that sentence (the work itself or
// one of its Wikipedia links) and its quote is copied verbatim from it, so an agent cannot invent a
// work or a reason.
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { Database } from "@relate/relate";

const DATA = new URL("../data/", import.meta.url);
const STORE = new URL("../graph/upstream.rl", import.meta.url).pathname;
const KINDS = new Set(["INSPIRED_BY", "ADAPTS", "SUCCEEDS", "REFERENCES"]);
const EVIDENCE = new Set(["creator", "critic", "fact"]);
const ROLES = ["director", "screenwriter", "composer", "developer", "performer", "creator", "author", "designer"];

// Coarse kinds from Wikidata classes, enough to colour a node and pick a label.
const CLASS = {
  Q5: "person", Q215380: "band", Q2088357: "band", Q5741069: "band",
  Q11424: "film", Q24869: "film", Q202866: "film", Q506240: "film", Q229390: "film", Q17517379: "film",
  Q7889: "game", Q865493: "game", Q131436: "game", Q7058673: "game", Q2493196: "game",
  Q482994: "album", Q208569: "album", Q169930: "album", Q7366: "song", Q134556: "song", Q105543609: "song",
  Q5398426: "series", Q526877: "series", Q63952888: "series", Q1259759: "series", Q581714: "series", Q117467246: "series", Q3464665: "series",
  Q7725634: "book", Q8261: "book", Q571: "book", Q47461344: "book", Q49084: "book", Q1667921: "book", Q277759: "book",
  Q21198342: "comic", Q8274: "comic", Q1004: "comic", Q14406742: "comic", Q747381: "comic", Q1760610: "comic",
  Q1114461: "character", Q15632617: "character", Q95074: "character", Q15773347: "character",
  Q4830453: "company", Q210167: "company", Q1137109: "company", Q1762059: "company", Q18127: "company", Q1366112: "company",
  Q3305213: "artwork", Q838948: "artwork", Q860861: "artwork",
};
const kindOf = (classes, fallback = "other") => {
  for (const c of classes ?? []) if (CLASS[c]) return CLASS[c];
  return fallback;
};

const raw = new Map();
for (const f of (await readdir(new URL("raw/", DATA))).filter((f) => f.endsWith(".json"))) {
  const d = JSON.parse(await readFile(new URL(`raw/${f}`, DATA), "utf8"));
  raw.set(d.work.qid, d);
}
const sentences = new Map();
const entities = new Map();
for (const d of raw.values()) {
  entities.set(d.work.qid, { qid: d.work.qid, title: d.work.title, description: d.work.description, year: d.work.year, kind: d.work.medium === "tv" ? "series" : d.work.medium, seed: true });
  for (const s of d.sentences) {
    sentences.set(s.id, { ...s, work: d.work.qid });
    for (const l of s.links)
      if (!entities.has(l.qid)) entities.set(l.qid, { qid: l.qid, title: l.title, description: l.description, year: l.year, kind: kindOf(l.instanceOf), seed: false });
  }
}

const proposed = [];
for (const f of (await readdir(new URL("extract/", DATA))).filter((f) => f.endsWith(".json")))
  proposed.push(...JSON.parse(await readFile(new URL(`extract/${f}`, DATA), "utf8")));

const norm = (s) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();
const kept = new Map();
const rejected = {};
const reject = (why) => (rejected[why] = (rejected[why] ?? 0) + 1);
for (const p of proposed) {
  const s = sentences.get(p.sentence);
  if (!s) { reject("unknown sentence"); continue; }
  const allowed = new Set([s.work, ...s.links.map((l) => l.qid)]);
  if (!allowed.has(p.from) || !allowed.has(p.to)) { reject("endpoint not in sentence"); continue; }
  if (p.from === p.to) { reject("self link"); continue; }
  if (!KINDS.has(p.kind)) { reject("bad kind"); continue; }
  if (!EVIDENCE.has(p.evidence)) { reject("bad evidence"); continue; }
  if (typeof p.quote !== "string" || p.quote.length < 12 || !norm(s.text).includes(norm(p.quote))) { reject("quote not verbatim"); continue; }
  const key = `${p.from}>${p.kind}>${p.to}`;
  const prev = kept.get(key);
  // The same link found twice keeps every source, so a door can show more than one reason.
  if (prev) prev.sources.push({ sentence: s.id, quote: p.quote, evidence: p.evidence });
  else kept.set(key, { from: p.from, to: p.to, kind: p.kind, sources: [{ sentence: s.id, quote: p.quote, evidence: p.evidence }] });
}

// Credits for the seeds, so the sideways doors (same director, same composer) exist too.
const credits = [];
for (const d of raw.values())
  for (const role of ROLES) for (const who of d.work.credits?.[role] ?? []) credits.push({ work: d.work.qid, who, role });
const people = [...new Set(credits.map((c) => c.who))].filter((q) => !entities.has(q));
for (let i = 0; i < people.length; i += 50) {
  const url = `https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbgetentities", ids: people.slice(i, i + 50).join("|"), props: "labels|descriptions|claims", languages: "en", format: "json" })}`;
  const r = await (await fetch(url, { headers: { "User-Agent": "UpstreamBot/0.1 (https://github.com/djbrl/upstream) node-fetch bot" } })).json();
  for (const [id, e] of Object.entries(r.entities ?? {})) {
    const classes = (e.claims?.P31 ?? []).map((x) => x.mainsnak?.datavalue?.value?.id);
    entities.set(id, { qid: id, title: e.labels?.en?.value ?? id, description: e.descriptions?.en?.value ?? "", year: null, kind: kindOf(classes, "company"), seed: false });
  }
}
for (const c of credits) if (entities.has(c.who) && entities.get(c.who).kind === "other") entities.get(c.who).kind = "person";

if (existsSync(STORE)) await rm(STORE, { recursive: true, force: true });
const db = Database.open(STORE);
const conn = db.connect();
conn.query("CREATE INDEX entity_qid IF NOT EXISTS FOR (e:Entity) ON (e.qid)");
const all = [...entities.values()];
for (let i = 0; i < all.length; i += 500)
  conn.query(
    `UNWIND $rows AS r CREATE (e:Entity {qid: r.qid, title: r.title, description: r.description, year: r.year, kind: r.kind, seed: r.seed})`,
    { rows: all.slice(i, i + 500) },
  );
const links = [...kept.values()];
for (const kind of KINDS) {
  const rows = links.filter((l) => l.kind === kind).map((l) => ({ from: l.from, to: l.to, quotes: l.sources.map((s) => s.quote), sentences: l.sources.map((s) => s.sentence), evidence: l.sources.map((s) => s.evidence) }));
  for (let i = 0; i < rows.length; i += 500)
    conn.query(
      `UNWIND $rows AS r MATCH (a:Entity {qid: r.from}), (b:Entity {qid: r.to}) CREATE (a)-[:${kind} {quotes: r.quotes, sentences: r.sentences, evidence: r.evidence}]->(b)`,
      { rows: rows.slice(i, i + 500) },
    );
}
for (let i = 0; i < credits.length; i += 500)
  conn.query(`UNWIND $rows AS r MATCH (w:Entity {qid: r.work}), (p:Entity {qid: r.who}) CREATE (w)-[:CREDITS {role: r.role}]->(p)`, { rows: credits.slice(i, i + 500) });
db.checkpoint();

const stats = conn.query("MATCH (e:Entity) RETURN count(e) AS nodes").single();
const rels = conn.query("MATCH ()-[r]->() RETURN type(r) AS type, count(r) AS n ORDER BY n DESC").rows;
const summary = { proposed: proposed.length, kept: links.length, rejected, nodes: stats.nodes, relationships: rels };
await writeFile(new URL("load-report.json", DATA), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary, null, 1));
