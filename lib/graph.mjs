// Everything that reads or writes the Relate file: the checks every proposed link must pass, how a
// node gets its kind, and the queries behind a room, a search and a chain.
export const KINDS = ["INSPIRED_BY", "ADAPTS", "SUCCEEDS", "REFERENCES"];
const EVIDENCE = new Set(["creator", "critic", "fact"]);
export const ROLES = ["director", "screenwriter", "composer", "developer", "performer", "creator", "author", "designer"];

// Coarse kinds from Wikidata classes, enough to colour a door and pick its label.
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
// When the classes say nothing useful, Wikidata's one-line description usually does.
const DESCRIBED = [
  [/\bvideo game\b|role-playing game|board game|tabletop/i, "game"],
  [/\b(film|movie)\b(?! genre)/i, "film"],
  [/\b(television|tv) (series|show|programme|program)|\banimated series\b|\banime series\b/i, "series"],
  [/\b(studio |live |debut )?album\b/i, "album"],
  [/\b(song|single)\b/i, "song"],
  [/\b(novel|book|novella|short story|poem|play by)\b/i, "book"],
  [/\b(manga|comic|graphic novel)\b/i, "comic"],
  [/\bfranchise\b/i, "franchise"],
  [/\b(band|musical group|duo)\b/i, "band"],
  [/\b(painting|sculpture|artwork)\b/i, "artwork"],
];
export function kindOf(classes, description = "", fallback = "other") {
  for (const c of classes ?? []) if (CLASS[c]) return CLASS[c];
  for (const [re, kind] of DESCRIBED) if (re.test(description)) return kind;
  return fallback;
}

// Genres, movements, religions and eras link everything to everything. They keep their rooms, but a
// chain between two works may not pass through one, or every chain would be "X is anime, so is Y".
const HUB = /\b(genre|subgenre|style|movement|religion|religious|tradition|philosophy|mysticism|culture|history|era|period|centur(y|ies)|animation|subculture|aesthetic|technique|art form|form of|type of)\b/i;
export const isHub = (e) => !["film", "game", "album", "song", "series", "book", "comic", "artwork", "person", "band"].includes(e.kind) && HUB.test(`${e.description ?? ""} ${e.title}`);

const norm = (s) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();

// A link survives only if both ends appear in its sentence (the work itself or one of the sentence's
// Wikipedia links) and its quote is copied verbatim, so an agent cannot invent a work or a reason.
export function check(proposals, sentences) {
  const kept = new Map();
  const rejected = {};
  const reject = (why) => (rejected[why] = (rejected[why] ?? 0) + 1);
  for (const p of proposals) {
    const s = sentences.get(p.sentence);
    if (!s) { reject("unknown sentence"); continue; }
    const allowed = new Set([s.work, ...s.links.map((l) => l.qid)]);
    if (!allowed.has(p.from) || !allowed.has(p.to)) { reject("endpoint not in sentence"); continue; }
    if (p.from === p.to) { reject("self link"); continue; }
    if (!KINDS.includes(p.kind)) { reject("bad kind"); continue; }
    if (!EVIDENCE.has(p.evidence)) { reject("bad evidence"); continue; }
    if (typeof p.quote !== "string" || p.quote.length < 12 || p.quote.length > 400 || !norm(s.text).includes(norm(p.quote))) { reject("quote not verbatim"); continue; }
    const key = `${p.from}>${p.kind}>${p.to}`;
    const source = { sentence: s.id, quote: p.quote, evidence: p.evidence, section: s.section ?? null };
    // The same link found twice keeps every source, so a door can show more than one reason.
    if (kept.has(key)) kept.get(key).sources.push(source);
    else kept.set(key, { from: p.from, to: p.to, kind: p.kind, sources: [source] });
  }
  return { links: [...kept.values()], rejected };
}

// Entities and links are merged, never duplicated, so a live read can add to the same file.
export function writeEntities(conn, entities) {
  const rows = entities.map((e) => ({ ...e, hub: isHub(e) }));
  for (let i = 0; i < rows.length; i += 500)
    conn.query(
      `UNWIND $rows AS r
       MERGE (e:Entity {qid: r.qid})
       ON CREATE SET e.title = r.title, e.description = r.description, e.year = r.year, e.kind = r.kind, e.seed = r.seed, e.hub = r.hub, e.read = r.read
       ON MATCH SET e.year = coalesce(e.year, r.year), e.read = coalesce(e.read, false) OR r.read, e.seed = e.seed OR r.seed`,
      { rows: rows.slice(i, i + 500) },
    );
}

export function writeLinks(conn, links) {
  for (const kind of KINDS) {
    const rows = links.filter((l) => l.kind === kind).map((l) => ({
      from: l.from, to: l.to,
      quotes: l.sources.map((s) => s.quote), sentences: l.sources.map((s) => s.sentence), evidence: l.sources.map((s) => s.evidence),
    }));
    for (let i = 0; i < rows.length; i += 500)
      conn.query(
        `UNWIND $rows AS r MATCH (a:Entity {qid: r.from}), (b:Entity {qid: r.to})
         MERGE (a)-[l:${kind}]->(b)
         ON CREATE SET l.quotes = r.quotes, l.sentences = r.sentences, l.evidence = r.evidence
         ON MATCH SET l.quotes = l.quotes + [q IN r.quotes WHERE NOT q IN l.quotes], l.sentences = l.sentences + [s IN r.sentences WHERE NOT s IN l.sentences], l.evidence = l.evidence + r.evidence[size(l.evidence)..]`,
        { rows: rows.slice(i, i + 500) },
      );
  }
}

export function writeCredits(conn, credits) {
  for (let i = 0; i < credits.length; i += 500)
    conn.query(
      `UNWIND $rows AS r MATCH (w:Entity {qid: r.work}), (p:Entity {qid: r.who}) MERGE (w)-[:CREDITS {role: r.role}]->(p)`,
      { rows: credits.slice(i, i + 500) },
    );
}

const DOOR = "x.qid AS qid, x.title AS title, x.kind AS kind, x.year AS year, x.read AS read, x.seed AS seed";

export function room(conn, qid) {
  const work = conn.query("MATCH (e:Entity {qid: $qid}) RETURN e.qid AS qid, e.title AS title, e.kind AS kind, e.year AS year, e.description AS description, e.read AS read, e.seed AS seed, e.summary AS summary, e.image AS image, e.url AS url", { qid }).rows[0];
  if (!work) return null;
  const links = (dir) =>
    conn.query(
      dir === "up"
        ? `MATCH (w:Entity {qid: $qid})-[r]->(x) WHERE type(r) <> 'CREDITS' RETURN ${DOOR}, type(r) AS how, r.quotes AS quotes, r.evidence AS evidence ORDER BY x.year`
        : `MATCH (x)-[r]->(w:Entity {qid: $qid}) WHERE type(r) <> 'CREDITS' RETURN ${DOOR}, type(r) AS how, r.quotes AS quotes, r.evidence AS evidence ORDER BY x.year`,
      { qid },
    ).rows;
  const hands = conn.query(
    `MATCH (w:Entity {qid: $qid})-[c:CREDITS]->(p) OPTIONAL MATCH (p)<-[:CREDITS]-(x) WHERE x <> w
     RETURN p.qid AS qid, p.title AS title, p.kind AS kind, c.role AS role, collect(DISTINCT {qid: x.qid, title: x.title, kind: x.kind, year: x.year}) AS works`,
    { qid },
  ).rows.map((h) => ({ ...h, works: h.works.filter((w) => w.qid) }));
  // A person's room shows what they made, so the walk can step off a director onto their films.
  const made = conn.query(`MATCH (x)-[c:CREDITS]->(p:Entity {qid: $qid}) RETURN ${DOOR}, c.role AS role ORDER BY x.year`, { qid }).rows;
  return { work, up: links("up"), down: links("down"), hands, made };
}

export function search(conn, q, limit = 8) {
  return conn.query(
    `MATCH (e:Entity) WHERE toLower(e.title) CONTAINS toLower($q)
     OPTIONAL MATCH (e)-[r]-() WHERE type(r) <> 'CREDITS'
     WITH e, count(r) AS degree
     RETURN e.qid AS qid, e.title AS title, e.kind AS kind, e.year AS year, e.seed AS seed, degree
     ORDER BY CASE WHEN toLower(e.title) STARTS WITH toLower($q) THEN 0 ELSE 1 END, degree DESC, size(e.title) LIMIT $limit`,
    { q, limit },
  ).rows;
}

// The shortest chain of influence between two things, never through a genre or a movement. Each
// hop says which way it runs, because the chain itself goes both upstream and downstream.
export function chain(conn, a, b) {
  const row = conn.query(
    `MATCH p = shortestPath((x:Entity {qid: $a})-[:INSPIRED_BY|ADAPTS|SUCCEEDS|REFERENCES*..10]-(y:Entity {qid: $b}))
     WHERE all(n IN nodes(p)[1..-1] WHERE NOT coalesce(n.hub, false))
     RETURN [n IN nodes(p) | {qid: n.qid, title: n.title, kind: n.kind, year: n.year}] AS nodes,
            [r IN relationships(p) | {how: type(r), from: startNode(r).qid, quote: r.quotes[0], evidence: r.evidence[0]}] AS hops`,
    { a, b },
  ).rows[0];
  return row ?? null;
}
