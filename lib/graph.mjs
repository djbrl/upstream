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
  Q43229: "group", Q7278: "group", Q7210356: "group", Q2659904: "group", Q48204: "group", Q15911314: "group", Q49773: "group", Q163740: "group", Q18325436: "group", Q245065: "group",
  Q3918: "school", Q2385804: "school", Q9842: "school", Q9826: "school", Q189004: "school", Q38723: "school", Q875538: "school", Q902104: "school", Q23002054: "school",
  Q515: "place", Q6256: "place", Q1549591: "place", Q35657: "place", Q5119: "place", Q1093829: "place", Q3624078: "place", Q486972: "place", Q1637706: "place",
  Q1190554: "event", Q198: "event", Q178561: "event", Q1656682: "event", Q645883: "event", Q124757: "event",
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
  [/\brecord label\b/i, "company"],
  [/\b(university|college|school|academy|conservatory|institute of)\b/i, "school"],
  [/\b(political party|party|organi[sz]ation|association|union|society|collective|militia|movement)\b/i, "group"],
  [/\b(war|battle|riot|massacre|uprising|revolution|festival|election|attack)\b/i, "event"],
  [/\b(city|town|country|state|capital|borough|village|neighbo(u)?rhood|county|province|island)\b/i, "place"],
];
// Who or what made things, judged by the head noun of a description: the last word before "by",
// "of", "who" and the like. "2011 Marvel Studios film" is a film and "Former Japanese film studio"
// a company; "American film and television writers" are people, "comic book publisher" a company.
const MAKERS = [
  [/^(developers?|publishers?|distributors?|company|companies|corporation|conglomerate|manufacturer|platform|studios?)$/i, "company"],
  [/^(writers?|directors?|producers?|actors?|actress(es)?|filmmakers?|singers?|rappers?|musicians?|artists?|composers?|screenwriters?|novelists?|authors?|designers?|animators?|cartoonists?|illustrators?|comedians?|brothers|sisters|person|people|journalists?|critics?|activists?)$/i, "person"],
];
export function kindOf(classes, description = "", fallback = "other") {
  for (const c of classes ?? []) if (CLASS[c]) return CLASS[c];
  const head = description.split(/\s*(?:[,;:(]|\b(?:by|developed|published|created|written|directed|produced|from|for|about|based on|in|of|who|that|which|where|when|to|at|on|between|owned|with|featuring)\b)/i)[0].trim();
  if (/\b(band|musical group|(musical|music|rap|hip hop|pop|rock) duo)$/i.test(head)) return "band";
  const noun = head.split(/\s+/).pop() ?? "";
  for (const [re, kind] of MAKERS) if (re.test(noun)) return kind;
  for (const [re, kind] of DESCRIBED) if (re.test(description)) return kind;
  return fallback;
}

// Genres, movements, religions and eras link everything to everything. They keep their rooms, but a
// chain between two works may not pass through one, or every chain would be "X is anime, so is Y".
const HUB = /\b(genre|subgenre|style|movement|religion|religious|tradition|philosophy|mysticism|culture|history|era|period|centur(y|ies)|animation|subculture|aesthetic|technique|art form|form of|type of)\b/i;
export const isHub = (e) => !["film", "game", "album", "song", "series", "book", "comic", "artwork", "person", "band", "company", "group", "school", "event"].includes(e.kind) && HUB.test(`${e.description ?? ""} ${e.title}`);

// What a person, group or place's article can say about it, besides influence. Directions:
// FAMILY person→relative (label: the relative's role), STUDIED_AT person→school, MEMBER_OF
// person→group, WORKED_WITH person→person, WORKED_FOR person→company or label, DEPICTS work→what it
// is about, TIES anything→anything with a short label for the rest ("father was a member").
export const TIES = ["FAMILY", "STUDIED_AT", "MEMBER_OF", "WORKED_WITH", "WORKED_FOR", "DEPICTS", "TIES"];
const LABEL = /^[\p{L}\p{N} ,.'&()\-]{2,40}$/u;

const norm = (s) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();

// A link survives only if both ends appear in its sentence (the work itself or one of the sentence's
// Wikipedia links) and its quote is copied verbatim, so an agent cannot invent a work or a reason.
export function check(proposals, sentences, kinds = KINDS) {
  const kept = new Map();
  const rejected = {};
  const reject = (why) => (rejected[why] = (rejected[why] ?? 0) + 1);
  for (const p of proposals) {
    const s = sentences.get(p.sentence);
    if (!s) { reject("unknown sentence"); continue; }
    const allowed = new Set([s.work, ...s.links.map((l) => l.qid)]);
    if (!allowed.has(p.from) || !allowed.has(p.to)) { reject("endpoint not in sentence"); continue; }
    if (p.from === p.to) { reject("self link"); continue; }
    if (!kinds.includes(p.kind)) { reject("bad kind"); continue; }
    if (p.label != null && p.label !== "" && (typeof p.label !== "string" || !LABEL.test(p.label))) { reject("bad label"); continue; }
    if (!EVIDENCE.has(p.evidence)) { reject("bad evidence"); continue; }
    if (typeof p.quote !== "string" || p.quote.length < 12 || p.quote.length > 400 || !norm(s.text).includes(norm(p.quote))) { reject("quote not verbatim"); continue; }
    const key = `${p.from}>${p.kind}>${p.to}`;
    const source = { sentence: s.id, quote: p.quote, evidence: p.evidence, section: s.section ?? null };
    // The same link found twice keeps every source, so a door can show more than one reason.
    if (kept.has(key)) kept.get(key).sources.push(source);
    else kept.set(key, { from: p.from, to: p.to, kind: p.kind, label: p.label || null, sources: [source] });
  }
  return { links: [...kept.values()], rejected };
}

// Entities and links are merged, never duplicated, so a live read can add to the same file.
export function writeEntities(conn, entities) {
  const rows = entities.map((e) => ({ ...e, fame: e.fame ?? null, hub: isHub(e) }));
  for (let i = 0; i < rows.length; i += 500)
    conn.query(
      `UNWIND $rows AS r
       MERGE (e:Entity {qid: r.qid})
       ON CREATE SET e.title = r.title, e.description = r.description, e.year = r.year, e.kind = r.kind, e.seed = r.seed, e.hub = r.hub, e.read = r.read, e.fame = r.fame
       ON MATCH SET e.year = coalesce(e.year, r.year), e.read = coalesce(e.read, false) OR r.read, e.seed = e.seed OR r.seed`,
      { rows: rows.slice(i, i + 500) },
    );
}

export function writeLinks(conn, links) {
  // Relationship types cannot be parameters, so only names from the fixed lists reach the query.
  for (const kind of [...KINDS, ...TIES]) {
    const rows = links.filter((l) => l.kind === kind).map((l) => ({
      from: l.from, to: l.to, label: l.label ?? null,
      quotes: l.sources.map((s) => s.quote), sentences: l.sources.map((s) => s.sentence), evidence: l.sources.map((s) => s.evidence),
    }));
    for (let i = 0; i < rows.length; i += 500)
      conn.query(
        `UNWIND $rows AS r MATCH (a:Entity {qid: r.from}), (b:Entity {qid: r.to})
         MERGE (a)-[l:${kind}]->(b)
         ON CREATE SET l.quotes = r.quotes, l.sentences = r.sentences, l.evidence = r.evidence, l.label = r.label
         ON MATCH SET l.label = coalesce(l.label, r.label), l.quotes = l.quotes + [q IN r.quotes WHERE NOT q IN l.quotes], l.sentences = l.sentences + [s IN r.sentences WHERE NOT s IN l.sentences], l.evidence = l.evidence + r.evidence[size(l.evidence)..]`,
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

// Facts from Wikidata (parents, schools, memberships) carry no quote: the source is the statement.
export function writeFacts(conn, facts) {
  for (const kind of TIES) {
    const rows = facts.filter((f) => f.kind === kind);
    if (rows.length)
      conn.query(
        `UNWIND $rows AS r MATCH (a:Entity {qid: r.from}), (b:Entity {qid: r.to})
         MERGE (a)-[l:${kind}]->(b) ON CREATE SET l.label = r.label, l.fact = true ON MATCH SET l.label = coalesce(l.label, r.label), l.fact = true`,
        { rows },
      );
  }
}

const DOOR = "x.qid AS qid, x.title AS title, x.kind AS kind, x.year AS year, x.read AS read, x.seed AS seed, x.description AS description, coalesce(x.fame, 0) AS fame";

// Influence only: viewers' likes and visits live on the same nodes and must never show as doors.
const FLOWS = "INSPIRED_BY|ADAPTS|SUCCEEDS|REFERENCES";

export function room(conn, qid) {
  const work = conn.query("MATCH (e:Entity {qid: $qid}) RETURN e.qid AS qid, e.title AS title, e.kind AS kind, e.year AS year, e.description AS description, e.read AS read, e.seed AS seed, e.summary AS summary, e.image AS image, e.url AS url, e.media AS media, e.partial AS partial", { qid }).rows[0];
  if (!work) return null;
  // What a person or studio is best known for: their most widely known credit.
  work.known = conn.query(
    `MATCH (x:Entity)-[c:CREDITS]->(:Entity {qid: $qid}) RETURN x.title AS title, c.role AS role ORDER BY coalesce(x.fame, 0) DESC, x.seed DESC LIMIT 1`,
    { qid },
  ).rows[0] ?? null;
  const links = (dir) =>
    conn.query(
      dir === "up"
        ? `MATCH (w:Entity {qid: $qid})-[r:${FLOWS}]->(x:Entity) RETURN ${DOOR}, type(r) AS how, r.quotes AS quotes, r.evidence AS evidence ORDER BY x.year`
        : `MATCH (x:Entity)-[r:${FLOWS}]->(w:Entity {qid: $qid}) RETURN ${DOOR}, type(r) AS how, r.quotes AS quotes, r.evidence AS evidence ORDER BY x.year`,
      { qid },
    ).rows;
  const hands = conn.query(
    `MATCH (w:Entity {qid: $qid})-[c:CREDITS]->(p) OPTIONAL MATCH (p)<-[:CREDITS]-(x) WHERE x <> w
     RETURN p.qid AS qid, p.title AS title, p.kind AS kind, p.description AS description, coalesce(p.fame, 0) AS fame, c.role AS role, collect(DISTINCT {qid: x.qid, title: x.title, kind: x.kind, year: x.year}) AS works`,
    { qid },
  ).rows.map((h) => ({ ...h, works: h.works.filter((w) => w.qid) }));
  // A person's room shows what they made, so the walk can step off a director onto their films.
  const made = conn.query(`MATCH (x)-[c:CREDITS]->(p:Entity {qid: $qid}) RETURN ${DOOR}, c.role AS role ORDER BY x.year`, { qid }).rows;
  // Family, schools, groups, collaborators and what depicts it, in both directions.
  const ties = conn.query(
    `MATCH (w:Entity {qid: $qid})-[r:${TIES.join("|")}]-(x:Entity)
     RETURN ${DOOR}, type(r) AS how, r.label AS label, r.quotes AS quotes, startNode(r) = w AS out ORDER BY x.year`,
    { qid },
  ).rows;
  return { work, up: links("up"), down: links("down"), hands, made, ties };
}

export function search(conn, q, limit = 8) {
  return conn.query(
    `MATCH (e:Entity) WHERE toLower(e.title) CONTAINS toLower($q)
     OPTIONAL MATCH (e)-[r:${FLOWS}]-()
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

const INFLUENCE = "INSPIRED_BY|ADAPTS|SUCCEEDS|REFERENCES";
const WORKS = ["film", "game", "album", "song", "series", "book", "comic", "artwork", "franchise"];

// Everything up to three hops upstream, as edges the page turns into a tree. Genres and movements
// are left out so the tree shows works and people, not "rock music".
export function roots(conn, qid, depth = 3) {
  const rows = conn.query(
    `MATCH p = (w:Entity {qid: $qid})-[:${INFLUENCE}*1..${depth}]->(a)
     WHERE all(n IN nodes(p)[1..] WHERE NOT coalesce(n.hub, false))
     UNWIND relationships(p) AS r
     WITH DISTINCT r, startNode(r) AS s, endNode(r) AS e
     RETURN s.qid AS from, e.qid AS to, e.title AS title, e.kind AS kind, e.year AS year, e.read AS read, type(r) AS how, r.quotes[0] AS quote
     LIMIT 300`,
    { qid },
  ).rows;
  return rows;
}

// Works that drew on the same sources as this one but are not linked to it. No single article says
// these; they only appear once many articles are joined.
export function kin(conn, qid, limit = 8) {
  return conn.query(
    `MATCH (me:Entity {qid: $qid})-[:${INFLUENCE}]->(src)<-[:${INFLUENCE}]-(sib)
     WHERE sib <> me AND NOT coalesce(src.hub, false) AND NOT (me)--(sib) AND sib.kind IN $works
     WITH sib, collect(DISTINCT {qid: src.qid, title: src.title}) AS via
     RETURN sib.qid AS qid, sib.title AS title, sib.kind AS kind, sib.year AS year, via
     ORDER BY size(via) DESC, sib.seed DESC, sib.year DESC LIMIT $limit`,
    { qid, works: WORKS, limit },
  ).rows;
}

const VIEWER = /^[a-z0-9-]{8,64}$/;
export const validViewer = (id) => typeof id === "string" && VIEWER.test(id);

export function like(conn, viewer, qid, on) {
  conn.query("MERGE (v:Viewer {id: $viewer})", { viewer });
  if (on) conn.query("MATCH (v:Viewer {id: $viewer}), (e:Entity {qid: $qid}) MERGE (v)-[l:LIKES]->(e) ON CREATE SET l.at = timestamp()", { viewer, qid });
  else conn.query("MATCH (v:Viewer {id: $viewer})-[l:LIKES]->(e:Entity {qid: $qid}) DELETE l", { viewer, qid });
}

// Every room opened is remembered, and so is the door it was reached through, so the walks people
// take are part of the graph too.
export function visit(conn, viewer, qid, from) {
  conn.query(
    `MERGE (v:Viewer {id: $viewer}) WITH v MATCH (e:Entity {qid: $qid})
     MERGE (v)-[s:VISITED]->(e) ON CREATE SET s.n = 1, s.at = timestamp() ON MATCH SET s.n = s.n + 1, s.at = timestamp()`,
    { viewer, qid },
  );
  if (from && from !== qid)
    conn.query(`MATCH (a:Entity {qid: $from})-[r:${INFLUENCE}|CREDITS]-(b:Entity {qid: $qid}) SET r.walks = coalesce(r.walks, 0) + 1`, { from, qid });
}

export function likes(conn, viewer) {
  return conn.query("MATCH (v:Viewer {id: $viewer})-[:LIKES]->(e) RETURN e.qid AS qid, e.title AS title, e.kind AS kind, e.year AS year ORDER BY e.title", { viewer }).rows;
}

export function liked(conn, viewer, qid) {
  return conn.query("MATCH (v:Viewer {id: $viewer})-[:LIKES]->(e:Entity {qid: $qid}) RETURN count(*) AS n", { viewer, qid }).single().n > 0;
}

// Suggestions from what you liked (strongly) and opened (lightly): works that grew from the same
// roots, works that drew on yours, and other work by the same people. Each comes with its reasons.
export function suggest(conn, viewer, limit = 9) {
  const seeds = conn.query(
    `MATCH (v:Viewer {id: $viewer})-[r:LIKES|VISITED]->(e) RETURN e.qid AS qid, e.title AS title, CASE type(r) WHEN 'LIKES' THEN 3 ELSE 1 END AS w`,
    { viewer },
  ).rows;
  if (!seeds.length) return [];
  const weight = new Map();
  for (const s of seeds) weight.set(s.qid, Math.max(weight.get(s.qid) ?? 0, s.w));
  const mine = [...weight.keys()];
  const likedSet = new Set(seeds.filter((s) => s.w === 3).map((s) => s.qid));
  const rows = conn.query(
    `MATCH (l:Entity) WHERE l.qid IN $mine
     CALL (l) {
       MATCH (l)-[:${INFLUENCE}]->(src)<-[:${INFLUENCE}]-(c) WHERE NOT coalesce(src.hub, false)
       RETURN c, 'kin' AS why, src.title AS via, 2.0 AS score
       UNION
       MATCH (c)-[:${INFLUENCE}]->(l) RETURN c, 'drew' AS why, null AS via, 2.0 AS score
       UNION
       MATCH (l)-[:${INFLUENCE}]->(c) RETURN c, 'root' AS why, null AS via, 1.0 AS score
       UNION
       MATCH (l)-[:CREDITS]->(p)<-[:CREDITS]-(c) RETURN c, 'hands' AS why, p.title AS via, 2.5 AS score
     }
     WITH l, c, why, via, score WHERE NOT c.qid IN $liked AND c.kind IN $works
     RETURN c.qid AS qid, c.title AS title, c.kind AS kind, c.year AS year, c.image AS image, l.qid AS from, l.title AS fromTitle, why, via, score`,
    { mine, liked: [...likedSet], works: WORKS },
  ).rows;
  const byWork = new Map();
  for (const r of rows) {
    const w = byWork.get(r.qid) ?? { qid: r.qid, title: r.title, kind: r.kind, year: r.year, image: r.image, score: 0, reasons: [] };
    w.score += r.score * (weight.get(r.from) ?? 1);
    if (!w.reasons.some((x) => x.why === r.why && x.from === r.from && x.via === r.via)) w.reasons.push({ why: r.why, from: r.fromTitle, via: r.via });
    byWork.set(r.qid, w);
  }
  // Things you have already opened sink, so the list keeps moving as you walk.
  for (const w of byWork.values()) if (weight.has(w.qid)) w.score *= 0.3;
  return [...byWork.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

// ---------- Motifs ----------
// A motif is what a work (or a person's work) is about: "grief", "cyclical decay". Motifs belong to
// a theme, a broad family such as "Mortality". Works reach them through EXPLORES, with a quote.
export const motifId = (name) => name.toLowerCase().normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "");
const MOTIF = /^[\p{L}\p{N} ,'&-]{3,40}$/u;
export const validMotif = (name) => typeof name === "string" && MOTIF.test(name.trim());

export function writeThemes(conn, themes) {
  conn.query("UNWIND $rows AS r MERGE (t:Theme {id: r.id}) SET t.name = r.name, t.blurb = r.blurb", { rows: themes });
}

// rows: { qid, motif, theme?, blurb?, quote, evidence }. Quotes are checked by the caller against the
// text the agent was given; this only merges.
export function writeMotifs(conn, rows) {
  const clean = rows.filter((r) => validMotif(r.motif)).map((r) => ({ ...r, id: motifId(r.motif), motif: r.motif.trim().toLowerCase(), theme: r.theme ? motifId(r.theme) : null, blurb: r.blurb ?? null, live: r.live ?? null }));
  for (let i = 0; i < clean.length; i += 500)
    conn.query(
      `UNWIND $rows AS r
       MERGE (m:Motif {id: r.id}) ON CREATE SET m.name = r.motif, m.blurb = r.blurb, m.live = r.live
       WITH m, r
       CALL (m, r) { WITH m, r WHERE r.theme IS NOT NULL AND NOT (m)-[:IN_THEME]->() MATCH (t:Theme {id: r.theme}) MERGE (m)-[:IN_THEME]->(t) }
       WITH m, r MATCH (e:Entity {qid: r.qid})
       MERGE (e)-[x:EXPLORES]->(m)
       ON CREATE SET x.quotes = [r.quote], x.evidence = [r.evidence]
       ON MATCH SET x.quotes = CASE WHEN r.quote IN x.quotes THEN x.quotes ELSE x.quotes + r.quote END`,
      { rows: clean.slice(i, i + 500) },
    );
}

// Motif names the reader should reuse, most common first, so new reads land on existing motifs.
export function motifNames(conn, limit = 400) {
  return conn.query(`MATCH (m:Motif) OPTIONAL MATCH (m)<-[x:EXPLORES]-() RETURN m.name AS name, count(x) AS n ORDER BY n DESC, name LIMIT ${limit}`).rows.map((r) => r.name);
}
export function themeNames(conn) {
  return conn.query("MATCH (t:Theme) RETURN t.name AS name ORDER BY name").rows.map((r) => r.name);
}

// The motifs a work or person explores, each with how many others share it. A person or band also
// carries the motifs of what they made, so Kanye West reaches "political protest" through his albums.
export function motifsOf(conn, qid) {
  const own = conn.query(
    `MATCH (e:Entity {qid: $qid})-[x:EXPLORES]->(m:Motif)
     OPTIONAL MATCH (m)-[:IN_THEME]->(t:Theme)
     OPTIONAL MATCH (m)<-[:EXPLORES]-(o:Entity) WHERE o <> e
     RETURN m.id AS id, m.name AS name, t.id AS theme, t.name AS themeName, x.quotes[0] AS quote, count(DISTINCT o) AS others
     ORDER BY others DESC, name`,
    { qid },
  ).rows;
  const made = conn.query(
    `MATCH (e:Entity {qid: $qid})<-[:CREDITS]-(w:Entity)-[x:EXPLORES]->(m:Motif)
     OPTIONAL MATCH (m)-[:IN_THEME]->(t:Theme)
     WITH m, t, collect(DISTINCT w.title) AS works, collect(x.quotes[0])[0] AS quote
     OPTIONAL MATCH (m)<-[:EXPLORES]-(o:Entity)
     RETURN m.id AS id, m.name AS name, t.id AS theme, t.name AS themeName, quote, works[0..3] AS through, size(works) AS n, count(DISTINCT o) AS others
     ORDER BY n DESC, others DESC LIMIT 16`,
    { qid },
  ).rows;
  const have = new Set(own.map((m) => m.id));
  return [...own, ...made.filter((m) => !have.has(m.id))];
}

// A motif's page: every work that explores it, and its lineage, the influence links between those
// works. A link straight from one to another means the motif may have been handed down; a link
// through one outside work is shown too, marked with what it passed through.
export function motif(conn, id) {
  const m = conn.query(
    `MATCH (m:Motif {id: $id}) OPTIONAL MATCH (m)-[:IN_THEME]->(t:Theme)
     RETURN m.id AS id, m.name AS name, m.blurb AS blurb, t.id AS theme, t.name AS themeName`,
    { id },
  ).rows[0];
  if (!m) return null;
  const works = conn.query(
    `MATCH (w:Entity)-[x:EXPLORES]->(m:Motif {id: $id}) WHERE w.kind IN $works
     RETURN w.qid AS qid, w.title AS title, w.kind AS kind, w.year AS year, w.seed AS seed, x.quotes[0] AS quote, x.evidence[0] AS evidence
     ORDER BY w.year`,
    { id, works: WORKS },
  ).rows;
  const set = works.map((w) => w.qid);
  const direct = conn.query(
    `MATCH (a:Entity)-[r:${INFLUENCE}]->(b:Entity) WHERE a.qid IN $set AND b.qid IN $set
     RETURN b.qid AS old, a.qid AS young, type(r) AS how, r.quotes[0] AS quote`,
    { set },
  ).rows;
  const bridged = conn.query(
    `MATCH (a:Entity)-[r1:${INFLUENCE}]->(mid:Entity)-[r2:${INFLUENCE}]->(b:Entity)
     WHERE a.qid IN $set AND b.qid IN $set AND NOT mid.qid IN $set AND NOT coalesce(mid.hub, false) AND a <> b
     RETURN DISTINCT b.qid AS old, a.qid AS young, mid.title AS via, r1.quotes[0] AS quote LIMIT 60`,
    { set },
  ).rows;
  const seen = new Set(direct.map((e) => `${e.old}>${e.young}`));
  const lineage = [...direct, ...bridged.filter((e) => !seen.has(`${e.old}>${e.young}`)).map((e) => ({ ...e, how: "VIA" }))];
  const related = conn.query(
    `MATCH (m:Motif {id: $id})<-[:EXPLORES]-(w)-[:EXPLORES]->(o:Motif)
     RETURN o.id AS id, o.name AS name, count(DISTINCT w) AS n ORDER BY n DESC, name LIMIT 12`,
    { id },
  ).rows;
  // People who keep coming back to it: they explore it themselves, or made two works that do.
  const people = conn.query(
    `CALL () {
       MATCH (p:Entity)-[:EXPLORES]->(:Motif {id: $id}) WHERE NOT p.kind IN $works
       RETURN p, [] AS through
       UNION
       MATCH (w:Entity)-[:EXPLORES]->(:Motif {id: $id}) MATCH (w)-[:CREDITS]->(p:Entity)
       WITH p, collect(DISTINCT w.title) AS through WHERE size(through) >= 2
       RETURN p, through
     }
     WITH p, collect(through) AS t
     RETURN p.qid AS qid, p.title AS title, p.kind AS kind, p.year AS year, reduce(a = [], x IN t | a + x)[0..3] AS through
     LIMIT 16`,
    { id, works: WORKS },
  ).rows;
  return { motif: m, works, lineage, related, people };
}

// The bird's-eye view: every theme with its motifs, biggest first.
export function themes(conn) {
  const rows = conn.query(
    `MATCH (m:Motif) OPTIONAL MATCH (m)-[:IN_THEME]->(t:Theme)
     OPTIONAL MATCH (m)<-[x:EXPLORES]-()
     WITH t, m, count(x) AS n WHERE n > 0
     RETURN t.id AS id, t.name AS name, t.blurb AS blurb, collect({id: m.id, name: m.name, n: n}) AS motifs`,
  ).rows;
  return rows
    .map((t) => ({ ...t, id: t.id ?? "unsorted", name: t.name ?? "Unsorted", motifs: t.motifs.sort((a, b) => b.n - a.n), works: t.motifs.reduce((s, m) => s + m.n, 0) }))
    .sort((a, b) => (a.id === "unsorted") - (b.id === "unsorted") || b.works - a.works);
}

// Motifs that keep turning up together across works: scenes nobody named.
export function clusters(conn, min = 3, limit = 30) {
  return conn.query(
    `MATCH (a:Motif)<-[:EXPLORES]-(w:Entity)-[:EXPLORES]->(b:Motif) WHERE a.id < b.id
     WITH a, b, collect(DISTINCT {qid: w.qid, title: w.title, kind: w.kind}) AS works
     WHERE size(works) >= $min
     RETURN a.id AS a, a.name AS aName, b.id AS b, b.name AS bName, size(works) AS n, works[0..6] AS works
     ORDER BY n DESC LIMIT ${limit}`,
    { min },
  ).rows;
}

// Unlikely twins are computed once at load time and stored as TWIN links: works in different media
// that share rare motifs but sit at least four influence steps apart (or have no path at all).
export function computeTwins(conn, { minShared = 2, maxPairs = 400 } = {}) {
  conn.query("MATCH ()-[t:TWIN]->() DELETE t");
  const pairs = conn.query(
    `MATCH (a:Entity)-[:EXPLORES]->(m:Motif)<-[:EXPLORES]-(b:Entity)
     WHERE a.qid < b.qid AND a.kind IN $works AND b.kind IN $works AND a.kind <> b.kind
     WITH a, b, collect(m) AS shared WHERE size(shared) >= $minShared
     UNWIND shared AS m
     MATCH (m)<-[:EXPLORES]-(any)
     WITH a, b, m, count(any) AS used
     WITH a, b, collect(m.name) AS motifs, sum(1.0 / log(1.0 + used)) AS score
     RETURN a.qid AS a, b.qid AS b, motifs, score ORDER BY score DESC LIMIT ${maxPairs}`,
    { works: WORKS, minShared },
  ).rows;
  const twins = [];
  for (const p of pairs) {
    const near = conn.query(
      `MATCH (a:Entity {qid: $a}), (b:Entity {qid: $b})
       OPTIONAL MATCH path = shortestPath((a)-[:${INFLUENCE}*..3]-(b))
       RETURN path IS NOT NULL AS near`,
      p,
    ).single().near;
    if (!near) twins.push(p);
  }
  for (let i = 0; i < twins.length; i += 200)
    conn.query("UNWIND $rows AS r MATCH (a:Entity {qid: r.a}), (b:Entity {qid: r.b}) MERGE (a)-[t:TWIN]->(b) SET t.motifs = r.motifs, t.score = r.score", { rows: twins.slice(i, i + 200) });
  return twins.length;
}

export function twinsOf(conn, qid, limit = 8) {
  return conn.query(
    `MATCH (e:Entity {qid: $qid})-[t:TWIN]-(x:Entity)
     RETURN ${DOOR}, t.motifs AS motifs, t.score AS score ORDER BY score DESC LIMIT ${limit}`,
    { qid },
  ).rows;
}

export function topTwins(conn, limit = 12) {
  return conn.query(
    `MATCH (a:Entity)-[t:TWIN]->(b:Entity)
     RETURN {qid: a.qid, title: a.title, kind: a.kind, year: a.year} AS a, {qid: b.qid, title: b.title, kind: b.kind, year: b.year} AS b, t.motifs AS motifs, t.score AS score
     ORDER BY score DESC LIMIT ${limit}`,
  ).rows;
}

// People in the same circles: the same school, group, label or employer.
export function peers(conn, qid, limit = 12) {
  return conn.query(
    `MATCH (me:Entity {qid: $qid})-[r:STUDIED_AT|MEMBER_OF|WORKED_FOR]->(x:Entity)<-[r2]-(o:Entity)
     WHERE type(r2) = type(r) AND o <> me AND NOT coalesce(x.hub, false)
     RETURN o.qid AS qid, o.title AS title, o.kind AS kind, o.year AS year, x.title AS via, type(r) AS how
     LIMIT ${limit}`,
    { qid },
  ).rows;
}

// Everything within three steps of a work, in any direction, grouped later by medium: the films,
// games, albums and shows in its rabbit hole, each with the first step that leads there.
const REACH = `${INFLUENCE}|CREDITS|DEPICTS|WORKED_WITH|MEMBER_OF`;
export function reach(conn, qid, perKind = 8) {
  const rows = conn.query(
    `MATCH p = (w:Entity {qid: $qid})-[:${REACH}*1..3]-(x:Entity)
     WHERE x <> w AND x.kind IN $works AND all(n IN nodes(p)[1..] WHERE NOT coalesce(n.hub, false))
     WITH x, min(length(p)) AS d, collect(nodes(p)[1])[0] AS first
     RETURN x.qid AS qid, x.title AS title, x.kind AS kind, x.year AS year, x.seed AS seed, d, CASE WHEN d > 1 THEN first.title END AS via
     ORDER BY d, x.seed DESC, x.year DESC LIMIT 400`,
    { qid, works: WORKS },
  ).rows;
  const by = {};
  for (const r of rows) {
    const k = r.kind === "song" ? "album" : r.kind;
    if ((by[k] ??= []).length < perKind) by[k].push(r);
  }
  return by;
}

// The motifs running through a work's surroundings: what its rabbit hole as a whole is about.
export function motifsAround(conn, qid, limit = 14) {
  return conn.query(
    `MATCH (w:Entity {qid: $qid})-[:${INFLUENCE}|CREDITS*0..2]-(x:Entity)-[:EXPLORES]->(m:Motif)
     WHERE NOT coalesce(x.hub, false)
     RETURN m.id AS id, m.name AS name, count(DISTINCT x) AS n ORDER BY n DESC, name LIMIT ${limit}`,
    { qid },
  ).rows.filter((m) => m.n > 1);
}

// ---------- Taste ----------
// From a few things someone loves: the motifs they keep coming back to (rarer motifs count for
// more), the themes those belong to, what to explore next and why, and where their picks meet.
export function taste(conn, qids, limit = 12) {
  const picks = conn.query("MATCH (e:Entity) WHERE e.qid IN $qids RETURN e.qid AS qid, e.title AS title, e.kind AS kind, e.year AS year", { qids }).rows;
  if (!picks.length) return null;
  const mine = picks.map((p) => p.qid);
  // A person or band picked brings the motifs of what they made.
  const found = conn.query(
    `CALL () {
       MATCH (p:Entity)-[x:EXPLORES]->(m:Motif) WHERE p.qid IN $mine RETURN p, m, x.quotes[0] AS quote
       UNION
       MATCH (p:Entity)<-[:CREDITS]-(:Entity)-[x:EXPLORES]->(m:Motif) WHERE p.qid IN $mine RETURN p, m, x.quotes[0] AS quote
     }
     WITH m, collect(DISTINCT p.qid) AS from, collect(quote)[0] AS quote
     MATCH (m)<-[:EXPLORES]-(any:Entity)
     WITH m, from, quote, count(DISTINCT any) AS used
     OPTIONAL MATCH (m)-[:IN_THEME]->(t:Theme)
     RETURN m.id AS id, m.name AS name, t.id AS theme, t.name AS themeName, t.blurb AS themeBlurb, from, quote, used`,
    { mine },
  ).rows;
  // Shared by several picks matters most; a motif every other work has matters least, and one no
  // other work explores leads nowhere, so it doesn't count.
  const motifs = found
    .filter((m) => m.used > m.from.length)
    .map((m) => ({ ...m, weight: (m.from.length ** 2) / Math.log(2 + m.used) }))
    .sort((a, b) => b.weight - a.weight);
  const weight = new Map(motifs.map((m) => [m.id, m]));
  const title = new Map(picks.map((p) => [p.qid, p.title]));

  const cands = new Map();
  const add = (c, score, reason) => {
    if (mine.includes(c.qid) || !WORKS.includes(c.kind)) return;
    const w = cands.get(c.qid) ?? { qid: c.qid, title: c.title, kind: c.kind, year: c.year, fame: c.fame ?? 0, score: 0, reasons: [], motifs: [] };
    w.score += score;
    if (reason && !w.reasons.some((r) => r.text === reason.text)) w.reasons.push(reason);
    cands.set(c.qid, w);
  };
  // What else explores the same things.
  const top = motifs.slice(0, 40).map((m) => m.id);
  for (const r of conn.query(
    `MATCH (c:Entity)-[:EXPLORES]->(m:Motif) WHERE m.id IN $top
     RETURN c.qid AS qid, c.title AS title, c.kind AS kind, c.year AS year, coalesce(c.fame, 0) AS fame, collect(m.id) AS ms`,
    { top },
  ).rows) {
    const ms = r.ms.map((id) => weight.get(id)).sort((a, b) => b.weight - a.weight);
    add(r, ms.reduce((s, m) => s + m.weight, 0), null);
    cands.get(r.qid) && (cands.get(r.qid).motifs = ms.map((m) => ({ id: m.id, name: m.name, from: m.from })));
  }
  // And what sits next to the picks in the influence graph.
  for (const r of conn.query(
    `MATCH (l:Entity) WHERE l.qid IN $mine
     CALL (l) {
       MATCH (c)-[:${INFLUENCE}]->(l) RETURN c, 'drew' AS why, null AS via, 2.0 AS score
       UNION
       MATCH (l)-[:${INFLUENCE}]->(c) RETURN c, 'root' AS why, null AS via, 1.5 AS score
       UNION
       MATCH (l)-[:CREDITS]->(p)<-[:CREDITS]-(c) WHERE NOT coalesce(p.hub, false) RETURN c, 'hands' AS why, p.title AS via, 1.5 AS score
       UNION
       MATCH (l)-[:${INFLUENCE}]->(src)<-[:${INFLUENCE}]-(c) WHERE NOT coalesce(src.hub, false) RETURN c, 'kin' AS why, src.title AS via, 0.8 AS score
     }
     RETURN c.qid AS qid, c.title AS title, c.kind AS kind, c.year AS year, coalesce(c.fame, 0) AS fame, l.qid AS from, why, via, score`,
    { mine },
  ).rows)
    add(r, r.score, { why: r.why, from: title.get(r.from), via: r.via, text: `${r.why}|${r.from}|${r.via}` });

  const kinds = new Set(picks.map((p) => (p.kind === "song" ? "album" : p.kind)));
  const ranked = [...cands.values()]
    // A different medium is the point, but only on firm ground: two shared motifs or a real tie.
    // One motif alone across media is a loose rhyme and counts for less.
    .map((c) => {
      const same = kinds.has(c.kind === "song" ? "album" : c.kind);
      const firm = c.reasons.length || c.motifs.length >= 2;
      return { ...c, score: c.score * (same ? 1 : firm ? 1.25 : 0.7) + Math.log(1 + c.fame) * 0.06 };
    })
    .sort((a, b) => b.score - a.score);
  // Picked one at a time: no medium takes more than a third of the list, the same work never shows
  // twice under two titles (a film and its franchise), and a reason that already explained an
  // earlier pick counts for less, so one prolific source can't fill the page.
  const bare = (t) => t.replace(/\s*\([^)]*\)$/, "").toLowerCase();
  const seen = new Set(picks.map((p) => bare(p.title)));
  const per = {};
  const said = new Map();
  const key = (r) => `${r.why}|${r.from}|${r.via ?? ""}`;
  const recs = [];
  // Fewer cards beat weak ones: once the strong matches run out, stop rather than pad the page.
  const floor = (ranked[0]?.score ?? 0) * 0.3;
  let pool = ranked.filter((c) => !seen.has(bare(c.title)) && c.score >= floor);
  while (recs.length < limit && pool.length) {
    const scored = pool.map((c) => ({ c, s: c.score * c.reasons.reduce((f, r) => f * 0.8 ** (said.get(key(r)) ?? 0), 1) }));
    scored.sort((a, b) => b.s - a.s);
    const { c } = scored[0];
    pool = pool.filter((x) => x !== c);
    const k = c.kind === "song" ? "album" : c.kind;
    if ((per[k] ?? 0) >= Math.ceil(limit / 3) || seen.has(bare(c.title))) continue;
    per[k] = (per[k] ?? 0) + 1;
    seen.add(bare(c.title));
    const reasons = [...c.reasons].sort((a, b) => (said.get(key(a)) ?? 0) - (said.get(key(b)) ?? 0)).slice(0, 1);
    for (const r of c.reasons) said.set(key(r), (said.get(key(r)) ?? 0) + 1);
    recs.push({ ...c, motifs: c.motifs.slice(0, 3), reasons });
  }

  const byTheme = new Map();
  for (const m of motifs) {
    if (!m.theme) continue;
    const t = byTheme.get(m.theme) ?? { id: m.theme, name: m.themeName, blurb: m.themeBlurb, weight: 0, motifs: [] };
    t.weight += m.weight;
    t.motifs.push({ id: m.id, name: m.name, n: m.from.length });
    byTheme.set(m.theme, t);
  }
  const themesOut = [...byTheme.values()].sort((a, b) => b.weight - a.weight).slice(0, 4).map((t) => ({ ...t, motifs: t.motifs.slice(0, 6) }));

  // Where the picks meet: the motifs any two share, and the shortest influence path between them.
  const meet = [];
  for (let i = 0; i < picks.length; i++)
    for (let j = i + 1; j < picks.length; j++) {
      const a = picks[i], b = picks[j];
      const shared = motifs.filter((m) => m.from.includes(a.qid) && m.from.includes(b.qid)).map((m) => ({ id: m.id, name: m.name }));
      const path = chain(conn, a.qid, b.qid);
      if (shared.length || path) meet.push({ a, b, shared: shared.slice(0, 3), path: path && path.nodes.length <= 4 ? path.nodes : null });
    }
  meet.sort((x, y) => y.shared.length - x.shared.length || (x.path?.length ?? 99) - (y.path?.length ?? 99));

  return {
    picks,
    motifs: motifs.slice(0, 12).map(({ id, name, theme, themeName, from, quote }) => ({ id, name, theme, themeName, from: from.map((q) => title.get(q)), quote })),
    recs,
    themes: themesOut,
    meet: meet.slice(0, 4),
  };
}

// Well-known works to choose favourites from.
export function popular(conn, limit = 48) {
  return conn.query(
    `MATCH (e:Entity {seed: true}) WHERE e.kind IN $works RETURN e.qid AS qid, e.title AS title, e.kind AS kind, e.year AS year ORDER BY coalesce(e.fame, 0) DESC LIMIT ${limit}`,
    { works: WORKS },
  ).rows;
}
