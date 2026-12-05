// Loads the agents' motifs into the graph: checks every quote against the text the agent was given,
// maps raw names onto the canonical motifs and themes in data/motif-map.json, then works out the
// unlikely twins. Run with the server stopped: the store has one writer.
import { readFile, readdir } from "node:fs/promises";
import { Database } from "@relate/relate";
import { validMotif, motifId, writeThemes, writeMotifs, computeTwins } from "../lib/graph.mjs";

const DATA = new URL("../data/", import.meta.url);
const STORE = new URL("../graph/upstream.rl", import.meta.url).pathname;
const json = async (u) => JSON.parse(await readFile(u, "utf8"));
const files = async (dir) => (await readdir(new URL(dir, DATA))).filter((f) => f.endsWith(".json")).map((f) => new URL(`${dir}${f}`, DATA));

// The text each work was read from, joined the way the agents saw it.
const text = new Map();
for (const u of await files("motif-text/")) {
  const t = await json(u);
  text.set(t.qid, t.sections.map((s) => s.text).join("\n"));
}

// motif-map.json: { themes: [{id, name, blurb}], motifs: {raw: {motif, theme}}, blurbs: {motif: blurb} }
const map = await json(new URL("motif-map.json", DATA));
// Theme ids are always the slug of the name, which is what writeMotifs links by.
map.themes = map.themes.map((t) => ({ ...t, id: motifId(t.name) }));
const themeOf = new Map(map.themes.flatMap((t) => [[t.id, t.name], [t.name, t.name], [motifId(t.id ?? ""), t.name]]));

const raw = (await Promise.all((await files("motifs/")).map(json))).flat();
const rows = [];
const dropped = { quote: 0, name: 0, theme: 0 };
const seen = new Set();
for (const r of raw) {
  const quote = typeof r.quote === "string" ? r.quote.trim() : "";
  if (quote.length < 12 || quote.length > 300 || !text.get(r.qid)?.includes(quote)) {
    dropped.quote++;
    continue;
  }
  const to = map.motifs[r.motif] ?? map.motifs[r.motif?.toLowerCase?.()] ?? { motif: r.motif };
  if (!validMotif(to.motif)) {
    dropped.name++;
    continue;
  }
  const theme = (to.theme && themeOf.get(to.theme)) ?? null;
  if (to.theme && !theme) dropped.theme++;
  const key = `${r.qid}|${motifId(to.motif)}`;
  if (seen.has(key)) continue;
  seen.add(key);
  rows.push({ qid: r.qid, motif: to.motif, theme, quote, evidence: r.evidence === "stated" ? "stated" : "depicted", blurb: map.blurbs?.[to.motif] ?? null });
}

const db = Database.open(STORE);
const conn = db.connect();
// Motifs are rebuilt from scratch so a new map never leaves stale names behind; motifs from live
// reads are kept, since they have no file here.
conn.query("MATCH (m:Motif) WHERE m.live IS NULL DETACH DELETE m");
conn.query("MATCH (t:Theme) DETACH DELETE t");
writeThemes(conn, map.themes);
writeMotifs(conn, rows);
conn.query("UNWIND $rows AS r MATCH (m:Motif {id: r.id}) SET m.blurb = r.blurb", { rows: Object.entries(map.blurbs ?? {}).map(([name, blurb]) => ({ id: motifId(name), blurb })) });
// Motifs from live reads keep their names, but take a theme from the map when it knows them.
const live = conn.query("MATCH (m:Motif) WHERE m.live AND NOT (m)-[:IN_THEME]->() RETURN m.id AS id, m.name AS name").rows;
const placed = live.map((m) => ({ id: m.id, theme: map.motifs[m.name]?.theme ?? map.motifs[map.motifs[m.name]?.motif]?.theme })).filter((m) => m.theme && themeOf.has(m.theme)).map((m) => ({ id: m.id, theme: motifId(themeOf.get(m.theme)) }));
conn.query("UNWIND $rows AS r MATCH (m:Motif {id: r.id}), (t:Theme {id: r.theme}) MERGE (m)-[:IN_THEME]->(t)", { rows: placed });
const twins = computeTwins(conn);
db.checkpoint();

const count = (q) => conn.query(q).single().n;
console.log(
  JSON.stringify({
    raw: raw.length,
    kept: rows.length,
    dropped,
    motifs: count("MATCH (m:Motif) RETURN count(m) AS n"),
    themes: count("MATCH (t:Theme) RETURN count(t) AS n"),
    explores: count("MATCH ()-[x:EXPLORES]->() RETURN count(x) AS n"),
    twins,
  }),
);
