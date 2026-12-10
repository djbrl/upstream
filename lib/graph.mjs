// Everything that reads or writes the Relate file: the checks every proposed link must pass, how a
// node gets its kind, and the queries behind a room, a search and a chain.
export const KINDS = ["INSPIRED_BY", "ADAPTS", "SUCCEEDS", "REFERENCES"];
const EVIDENCE = new Set(["creator", "critic", "fact"]);
export const ROLES = ["director", "screenwriter", "composer", "developer", "performer", "creator", "author", "designer", "producer", "cover art", "illustrator", "lyricist", "cast"];

// Coarse kinds from Wikidata classes, enough to colour a door and pick its label.
const CLASS = {
  Q5: "person", Q215380: "band", Q2088357: "band", Q5741069: "band",
  Q11424: "film", Q24869: "film", Q202866: "film", Q506240: "film", Q229390: "film", Q17517379: "film",
  Q7889: "game", Q865493: "game", Q131436: "game", Q7058673: "franchise", Q24856: "franchise", Q2493196: "game",
  Q482994: "album", Q208569: "album", Q169930: "album", Q7366: "song", Q134556: "song", Q105543609: "song",
  Q5398426: "series", Q526877: "series", Q63952888: "series", Q1259759: "series", Q581714: "series", Q117467246: "series", Q3464665: "series",
  Q7725634: "book", Q8261: "book", Q571: "book", Q47461344: "book", Q49084: "book", Q1667921: "franchise", Q277759: "franchise",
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
  [/^wikimedia list\b/i, "list"],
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
  [/^characters?$/i, "character"],
  [/^(developers?|publishers?|distributors?|company|companies|corporation|conglomerate|manufacturer|platform|studios?)$/i, "company"],
  [/^(writers?|directors?|producers?|actors?|actress(es)?|filmmakers?|singers?|rappers?|musicians?|artists?|composers?|screenwriters?|novelists?|authors?|designers?|animators?|cartoonists?|illustrators?|comedians?|brothers|sisters|person|people|journalists?|critics?|activists?)$/i, "person"],
];
// Things about films and games that are not films or games: "Film award", "British film magazine",
// "Horror film subgenre". Judged by the head of the description, before "film" can claim it.
const AROUND_WORKS = [
  [/\b(topics referred|disambiguation)\b/i, "list"],
  [/\b(video game|film|(?<!comic )book|novel|media) (series|franchise|trilogy|saga)$/i, "franchise"],
  [/\b(award|awards|prize|festival|ceremony)\b/i, "event"],
  [/\b(magazine|journal|website|blog|channel|newspaper)$/i, "company"],
  [/\b(association|guild|society|institute|organi[sz]ation|board|body|agency|authority)$/i, "group"],
  [/\b(theater|theatre|cinema|movie theater chain)$/i, "place"],
  [/\b(genre|subgenre|term|transition|effect|technique|strategy|rating system|rights|poll|facility)$/i, "other"],
  [/\b(consoles?|platform|engine|handheld|mechanics?|aggregator|model|service|controller|peripheral|accessory|software|system|format|unit|concept|feature|element|currency|store|marketplace|community|tournament|league|competition|championship|convention|expo)$/i, "other"],
];
// What charts, reviews, awards or catalogues works, rather than being one. Wikidata files the
// Billboard 200 as an album and NME as a film, so this is read before the classes; a description
// that opens with a year ("1999 film about a newspaper") is a work.
const ABOUT_WORKS = [
  [/\b(record chart|chart|charts|identifier|reference book)\b/i, "other"],
  [/\b(magazine|journal|website|blog|newspaper|tabloid)\b/i, "company"],
  [/\b(award|awards|prize|accolades?|festival|ceremony|conference|trade fair|trade show|expo)\b(?!-)/i, "event"],
  [/\b(organi[sz]ation|archive|charity|classification|ratings? board)\b/i, "group"],
];
export function aboutWorks(description = "") {
  if (/\b(video game )?(console|peripheral|game engine|review aggregator|business model)\b/i.test(description)) return "other";
  if (/^\d{4}\b/.test(description) || /\b(show|series|programme|program)$/i.test(description)) return null;
  for (const [re, kind] of ABOUT_WORKS) if (re.test(description)) return kind;
  return null;
}
export function kindOf(classes, description = "", fallback = "other") {
  const known = (classes ?? []).map((c) => CLASS[c]).find(Boolean);
  if (["person", "band", "character"].includes(known)) return known;
  const about = aboutWorks(description);
  if (about) return about;
  if (known) return known;
  const head = description.split(/\s*(?:[,;:(]|\b(?:by|developed|published|created|written|directed|produced|from|for|about|based on|in|of|who|that|which|where|when|to|at|on|between|owned|with|featuring)\b)/i)[0].trim();
  if (/\b(band|musical group|(musical|music|rap|hip hop|pop|rock) duo)$/i.test(head)) return "band";
  const noun = head.split(/\s+/).pop() ?? "";
  for (const [re, kind] of MAKERS) if (re.test(noun)) return kind;
  for (const [re, kind] of AROUND_WORKS) if (re.test(head)) return kind;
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
    // The shortest span can lose the very names it is evidence for ("It also inspired films
    // featuring a black-clad hero"); then the whole sentence, which does name them, is kept.
    const far = s.links.filter((l) => l.qid === p.from || l.qid === p.to).flatMap((l) => [l.title, l.text].filter(Boolean));
    const quote = !far.length || far.some((t) => named(t, p.quote)) || s.text.length > 400 ? p.quote : s.text;
    const source = { sentence: s.id, quote, evidence: p.evidence, section: s.section ?? null };
    // The same link found twice keeps every source, so a door can show more than one reason.
    if (kept.has(key)) kept.get(key).sources.push(source);
    else kept.set(key, { from: p.from, to: p.to, kind: p.kind, label: p.label || null, sources: [source] });
  }
  return { links: [...kept.values()], rejected };
}

// Entities and links are merged, never duplicated, so a live read can add to the same file.
// A read's writes land together or not at all: a failure halfway leaves no link without its
// endpoints and no page marked read without its links. Synchronous, so no other request runs inside.
export function atomically(conn, write) {
  conn.begin();
  try {
    write();
    return conn.commit();
  } catch (error) {
    conn.rollback();
    throw error;
  }
}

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

const DOOR = "x.qid AS qid, x.title AS title, x.kind AS kind, x.year AS year, x.read AS read, x.seed AS seed, x.description AS description, coalesce(x.fame, 0) AS fame, coalesce(x.hub, false) AS hub";

// The quote shown first is one that names the other end, then one that names this work.
function proven(d, centre) {
  const quotes = d.quotes ?? [];
  const them = (t) => named(d.title, t);
  const best = quotes.find((q) => them(q) && named(centre, q)) ?? quotes.find(them) ?? quotes.find((q) => named(centre, q)) ?? quotes[0];
  const rest = d;
  return best ? { ...rest, quotes: [clip(best, [d.title, centre]), ...quotes.filter((q) => q !== best)] } : rest;
}

// One row per neighbour, keeping the strongest kind of link and every quote. Works come before
// religions, eras and countries: those are famous everywhere, so fame alone would put them first.
const STRENGTH = ["ADAPTS", "SUCCEEDS", "INSPIRED_BY", "REFERENCES"];
const weight = (d) => (d.hub ? 3 : WORKS.includes(d.kind) ? 0 : d.kind === "person" ? 1 : 2);
function doors(rows) {
  const by = new Map();
  for (const d of rows) {
    const had = by.get(d.qid);
    if (!had) by.set(d.qid, { ...d, quotes: [...(d.quotes ?? [])] });
    else {
      for (const q of d.quotes ?? []) if (!had.quotes.includes(q)) had.quotes.push(q);
      if (STRENGTH.indexOf(d.how) < STRENGTH.indexOf(had.how)) (had.how = d.how), (had.evidence = d.evidence);
    }
  }
  return [...by.values()].sort((a, b) => weight(a) - weight(b) || b.fame - a.fame);
}

// Influence only: viewers' likes and visits live on the same nodes and must never show as doors.
const FLOWS = "INSPIRED_BY|ADAPTS|SUCCEEDS|REFERENCES";

export function room(conn, qid) {
  const work = conn.query("MATCH (e:Entity {qid: $qid}) RETURN e.qid AS qid, e.title AS title, e.kind AS kind, e.year AS year, e.description AS description, e.read AS read, e.seed AS seed, e.summary AS summary, e.image AS image, e.url AS url, e.media AS media, e.partial AS partial, e.glanced AS glanced", { qid }).rows[0];
  if (!work) return null;
  // What a person or studio is best known for: their most widely known credit, leading roles first.
  work.known = conn.query(
    `MATCH (x:Entity)-[c:CREDITS]->(:Entity {qid: $qid})
     RETURN x.title AS title, c.role AS role ORDER BY CASE WHEN c.role IN ['director', 'author', 'creator', 'developer', 'performer'] THEN 0 ELSE 1 END, coalesce(x.fame, 0) DESC, x.seed DESC LIMIT 1`,
    { qid },
  ).rows[0] ?? null;
  const links = (dir) =>
    conn.query(
      dir === "up"
        ? `MATCH (w:Entity {qid: $qid})-[r:${FLOWS}]->(x:Entity) WHERE NOT coalesce(r.weak, false) RETURN ${DOOR}, type(r) AS how, r.quotes AS quotes, r.evidence AS evidence ORDER BY x.year`
        : `MATCH (x:Entity)-[r:${FLOWS}]->(w:Entity {qid: $qid}) WHERE NOT coalesce(r.weak, false) RETURN ${DOOR}, type(r) AS how, r.quotes AS quotes, r.evidence AS evidence ORDER BY x.year`,
      { qid },
    ).rows;
  const hands = conn.query(
    `MATCH (w:Entity {qid: $qid})-[c:CREDITS]->(p) WITH w, p, collect(DISTINCT c.role) AS roles
     OPTIONAL MATCH (p)<-[:CREDITS]-(x) WHERE x <> w
     RETURN p.qid AS qid, p.title AS title, p.kind AS kind, p.description AS description, coalesce(p.fame, 0) AS fame, roles, collect(DISTINCT {qid: x.qid, title: x.title, kind: x.kind, year: x.year}) AS works`,
    { qid },
  ).rows.map(({ roles, ...h }) => ({ ...h, role: roles.filter(Boolean).join(", ") || null, works: h.works.filter((w) => w.qid) }));
  // A person's room shows what they made, so the walk can step off a director onto their films.
  const made = conn.query(`MATCH (x)-[c:CREDITS]->(p:Entity {qid: $qid}) RETURN ${DOOR}, c.role AS role ORDER BY x.year`, { qid }).rows;
  // Family, schools, groups, collaborators and what depicts it, in both directions.
  const ties = conn.query(
    `MATCH (w:Entity {qid: $qid})-[r:${TIES.join("|")}]-(x:Entity)
     RETURN ${DOOR}, type(r) AS how, r.label AS label, r.quotes AS quotes, startNode(r) = w AS out ORDER BY x.year`,
    { qid },
  ).rows;
  // What its page mentions, and the pages that mention it, when nothing stronger joins them.
  const near = conn.query(
    `MATCH (w:Entity {qid: $qid})-[m:MENTIONS]-(x:Entity) WHERE NOT (w)-[:${LINKED}]-(x) AND x.kind IN $named AND NOT coalesce(x.hub, false)
     RETURN DISTINCT ${DOOR}, m.quotes AS quotes, m.list AS list, startNode(m) = w AS out ORDER BY fame DESC LIMIT 60`,
    { qid, named: [...WORKS, "character", "person", "band", "company"] },
  ).rows;
  // Wikipedia list pages ("Scientologists", "List of cities by GDP") are indexes, not things.
  const real = (d) => d.kind !== "list";
  // Ghost in the Shell the franchise beside the manga and the film of the same name, or beside the
  // page itself, is the same door shown twice.
  const bare = (t) => (t ?? "").replace(/\s*\(.*\)$/, "");
  const once = (list) => list.filter((d) => d.kind !== "franchise" || (bare(d.title) !== bare(work.title) && !list.some((o) => o !== d && o.kind !== "franchise" && bare(o.title) === bare(d.title))));
  return {
    work,
    up: once(doors(links("up").filter(real))).map((d) => proven(d, work.title)),
    down: once(doors(links("down").filter(real))).map((d) => proven(d, work.title)),
    hands,
    made,
    ties: ties.filter(real).map((d) => proven(d, work.title)),
    near: near.filter((d) => real(d) && !concept(d) && !afterward(d, work) && (d.kind !== "company" || maker(d.description))).slice(0, 40).map((d) => proven(d, work.title)),
  };
}

// Search folds accents ("beyonce" finds Beyoncé) and leaves out pages nothing links to: those are
// words a reader looked up once, like "Uterus", not places to go. The index is rebuilt every minute,
// because reads keep adding pages.
const fold = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
let index = null;
// A company counts on a page when it makes things (Blizzard, MAPPA); papers, sites and stores that
// report on or sell it don't.
export const maker = (description) => /\b(developer|studio|animation|record label|production company|film company|game company)\b/i.test(description ?? "") && !/\b(website|newspaper|magazine|online|streaming|service|platform|retailer|network|publication)\b/i.test(description ?? "");
export const staleSearch = () => (index = null);
export function search(conn, q, limit = 8) {
  if (!index || index.conn !== conn || Date.now() - index.at > 60_000) {
    const rows = conn.query(
      `MATCH (e:Entity) OPTIONAL MATCH (e)-[r:${LINKED}|MENTIONS]-() WITH e, count(r) AS degree WHERE (degree > 0 OR e.seed) AND e.kind <> 'list'
       RETURN e.qid AS qid, e.title AS title, e.kind AS kind, e.year AS year, e.seed AS seed, degree`,
    ).rows;
    index = { conn, at: Date.now(), rows: rows.map((r) => ({ ...r, key: fold(r.title), bare: fold(r.title.replace(/\s*\(.*\)$/, "")) })) };
  }
  const want = fold(q.trim());
  if (!want) return [];
  // A match at the start of any word counts as much as one at the start of the title; then the
  // better-connected page wins, so "tarantino" finds the director before a song of that name.
  // Of two exact matches, the page with no "(…)" is the main one: Beyoncé before Beyoncé (album).
  const at = (r) => (r.bare === want && (r.seed || r.degree >= 5) ? (r.key === want ? -3 : -2) : 0) + (r.bare.startsWith(want) || r.bare.includes(` ${want}`) ? 0 : r.bare.includes(want) ? 2 : 3) + (WORKS.includes(r.kind) || r.kind === "person" || r.kind === "band" ? 0 : 1);
  let found = index.rows
    .filter((r) => r.key.includes(want) && !r.title.startsWith("List of"))
    .sort((a, b) => at(a) - at(b) || b.degree - a.degree || a.title.length - b.title.length)
    .slice(0, limit);
  // Nothing spelled that way: a word one or two letters off still counts ("kubrik").
  if (!found.length && want.length >= 4) {
    const off = (r) => Math.min(...r.bare.split(" ").map((w) => typo(w, want)));
    found = index.rows
      .map((r) => ({ r, d: off(r) }))
      .filter(({ r, d }) => d <= (want.length > 6 ? 2 : 1) && !r.title.startsWith("List of"))
      .sort((a, b) => a.d - b.d || b.r.degree - a.r.degree)
      .slice(0, limit)
      .map(({ r }) => r);
  }
  // A person found by name brings their best-known works along, so "kubrick" finds the films too.
  const top = found[0];
  if (top && ["person", "band"].includes(top.kind) && found.length < limit) {
    const works = conn.query(
      `MATCH (p:Entity {qid: $q})-[:CREDITS]-(w:Entity) WHERE w.kind IN $works
       RETURN DISTINCT w.qid AS qid, w.title AS title, w.kind AS kind, w.year AS year, coalesce(w.fame, 0) AS fame ORDER BY fame DESC LIMIT $n`,
      { q: top.qid, works: WORKS, n: limit - found.length },
    ).rows;
    found = [...found, ...works.filter((w) => !found.some((f) => f.qid === w.qid)).map(({ fame, ...w }) => w)];
  }
  return found.slice(0, limit).map(({ key, bare, ...r }) => r);
}

// How many single-letter edits turn one word into another, stopping early past two.
function typo(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...row) > 2) return 3;
    prev = row;
  }
  return prev[b.length];
}

// The quote that best proves a link: one naming both ends, then one naming what it drew on (the
// end its source page is least likely to be about), then either end.
export function bestQuote(quotes, start, end) {
  const qs = quotes ?? [];
  const q = qs.find((q) => named(start, q) && named(end, q)) ?? qs.find((q) => named(end, q)) ?? qs.find((q) => named(start, q)) ?? qs[0] ?? null;
  return q && clip(q, [end, start]);
}

// A long sentence is cut to the clauses that name both ends, so the same paragraph-long sentence
// doesn't repeat down a list. The words kept are still verbatim; an ellipsis marks each cut.
const LONG = 260;
const SAID = /\b(said|says|stated|states|cited|cites|called|calls|noted|notes|explained|recalled|told|described|describes|wrote|writes|remarked|acknowledged|admitted|credited|credits)\b/i;
export function clip(quote, titles) {
  if (!quote || quote.length <= LONG) return quote;
  const parts = quote.split(/(?<=[,;:)]|\s[–—-])\s+/);
  const window = (want) => {
    let best = null;
    for (let i = 0; i < parts.length; i++)
      for (let j = i; j < parts.length; j++) {
        const text = parts.slice(i, j + 1).join(" ");
        if (want.every((t) => named(t, text))) {
          if (!best || text.length < best.text.length) best = { i, j, text };
          break;
        }
      }
    return best;
  };
  // Both ends when they sit close together; otherwise the clause about the far end, which is
  // the one a reader is looking for.
  const want = titles.filter((t) => t && named(t, quote));
  let best = window(want);
  if (want.length > 1 && (!best || best.text.length > 220)) best = window(want.slice(0, 1)) ?? best;
  if (!best || best.text.length > LONG + 120) {
    // No clause is short enough: keep the stretch that ends just past the far end's name, so a long
    // list still shows the name it is quoted for.
    const name = want[0] ? want[0].replace(/\s*\(.*\)$/, "") : "";
    const at = name ? quote.toLowerCase().indexOf(name.toLowerCase()) : -1;
    const end = at < 0 ? LONG : Math.min(quote.length, at + name.length + 30);
    const start = Math.max(0, end - LONG);
    let cut = quote.slice(start, end);
    if (start > 0) cut = cut.replace(/^\S*\s+/, "");
    if (end < quote.length) cut = cut.replace(/\s+\S*$/, "");
    return `${start > 0 ? "…" : ""}${cut}${end < quote.length ? "…" : ""}`;
  }
  // Short pieces borrow a neighbouring clause, so the quote still reads as a sentence, and a
  // list of names keeps the words before it that say what the list is.
  let { i, j } = best;
  const says = (a, b) => INFLUENCED.test(parts.slice(a, b + 1).join(" "));
  while (i > 0 && !says(i, j) && says(0, j) && parts.slice(i - 1, j + 1).join(" ").length <= LONG + 60) i--;
  // "…was an influence" means little without who said so: a speaker cut off the front comes back.
  if (i > 0 && SAID.test(parts.slice(0, i).join(" ")) && parts.slice(0, j + 1).join(" ").length <= LONG + 100) i = 0;
  while (parts.slice(i, j + 1).join(" ").length < 90 && (i > 0 || j < parts.length - 1)) j < parts.length - 1 ? j++ : i--;
  const text = parts.slice(i, j + 1).join(" ").replace(/[,;:]$/, "");
  return `${i > 0 ? "…" : ""}${text}${j < parts.length - 1 ? "…" : ""}`;
}

// The direct link between two things, either way round, with the quote that best proves it.
export function link(conn, a, b) {
  const r = conn.query(
    `MATCH (x:Entity {qid: $a})-[r:${FLOWS}]-(y:Entity {qid: $b}) WHERE NOT coalesce(r.weak, false)
     RETURN type(r) AS how, startNode(r) = x AS out, r.quotes AS quotes, r.evidence[0] AS evidence, y.title AS title, x.title AS from LIMIT 1`,
    { a, b },
  ).rows[0];
  if (!r) return null;
  const [start, end] = r.out ? [r.from, r.title] : [r.title, r.from];
  return { how: r.how, out: r.out, quote: bestQuote(r.quotes, start, end), evidence: r.evidence };
}

// The shortest chain between two things, never through a genre or a movement. Influence alone
// first, since "drew on" is the story; failing that, people and ties may carry it. Each hop says
// which way it runs, because a chain goes both upstream and downstream.
const BRIDGES = "INSPIRED_BY|ADAPTS|SUCCEEDS|REFERENCES|CREDITS|FAMILY|MEMBER_OF|WORKED_WITH|DEPICTS|TIES";
// The query is kept readable, so it can be shown as it is.
export const chainCypher = (types) => `MATCH p = shortestPath((x:Entity {qid: $a})-[:${types}*..8]-(y:Entity {qid: $b}))
WHERE all(n IN nodes(p)[1..-1] WHERE NOT coalesce(n.hub, false) AND n.kind <> 'list')
  AND all(r IN relationships(p) WHERE NOT coalesce(r.weak, false))
RETURN [n IN nodes(p) | {qid: n.qid, title: n.title, kind: n.kind, year: n.year}] AS nodes,
       [r IN relationships(p) | {how: type(r), from: startNode(r).qid, start: startNode(r).title,
        end: endNode(r).title, label: coalesce(r.label, r.role), quotes: r.quotes}] AS hops`;
export function chain(conn, a, b, { influenceOnly = false } = {}) {
  const walk = (types) => {
    const found = conn.query(chainCypher(types), { a, b }).rows[0];
    return found ? { ...found, cypher: chainCypher(types) } : null;
  };
  const found = a === b ? null : (walk(INFLUENCE) ?? (influenceOnly ? null : walk(BRIDGES)) ?? null);
  if (found) found.hops = found.hops.map(({ start, end, quotes, ...hop }) => ({ ...hop, quote: bestQuote(quotes, start, end) }));
  return found;
}

const INFLUENCE = "INSPIRED_BY|ADAPTS|SUCCEEDS|REFERENCES";
const WORKS = ["film", "game", "album", "song", "series", "book", "comic", "artwork", "franchise"];

// Everything up to three hops upstream, as edges the page turns into a tree. Genres and movements
// are left out so the tree shows works and people, not "rock music".
export function roots(conn, qid, depth = 3) {
  const rows = conn.query(
    `MATCH p = (w:Entity {qid: $qid})-[:${INFLUENCE}*1..${depth}]->(a)
     WHERE all(n IN nodes(p)[1..] WHERE NOT coalesce(n.hub, false)) AND all(r IN relationships(p) WHERE NOT coalesce(r.weak, false))
       AND all(n IN nodes(p)[2..] WHERE n.kind IN $deep)
     UNWIND relationships(p) AS r
     WITH DISTINCT r, startNode(r) AS s, endNode(r) AS e
     RETURN s.qid AS from, s.title AS fromTitle, e.qid AS to, e.title AS title, e.kind AS kind, e.year AS year, e.read AS read, type(r) AS how, r.quotes AS quotes
     LIMIT 300`,
    // Past the first step only works and people: "Universe" two steps up says nothing.
    { qid, deep: [...WORKS, "person", "band"] },
  ).rows;
  return rows.map(({ fromTitle, quotes, ...r }) => ({ ...r, quote: bestQuote(quotes, fromTitle, r.title) }));
}

// Works that drew on the same sources as this one but are not linked to it. No single article says
// these; they only appear once many articles are joined. A source everything drew on (Super Mario
// 64, Jaws) proves little alone, so one shared source counts only when few others share it.
export function kin(conn, qid, limit = 8) {
  return conn.query(
    `MATCH (me:Entity {qid: $qid})-[r0:${INFLUENCE}]->(src) WHERE NOT coalesce(src.hub, false) AND NOT coalesce(r0.weak, false)
     MATCH (src)<-[:${INFLUENCE}]-(fan) WITH me, src, count(DISTINCT fan) AS fans
     MATCH (src)<-[r1:${INFLUENCE}]-(sib)
     WHERE sib <> me AND NOT coalesce(r1.weak, false) AND NOT (me)--(sib) AND sib.kind IN $works
       AND NOT sib.title STARTS WITH me.title AND NOT me.title STARTS WITH sib.title
     WITH sib, collect(DISTINCT {qid: src.qid, title: src.title}) AS via, sum(1.0 / fans) AS rare
     WHERE size(via) >= 2 OR rare >= 0.2
     RETURN sib.qid AS qid, sib.title AS title, sib.kind AS kind, sib.year AS year, via
     ORDER BY size(via) DESC, rare DESC, sib.seed DESC LIMIT $limit`,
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
       MATCH (l)-[r1:${INFLUENCE}]->(src)<-[r2:${INFLUENCE}]-(c) WHERE NOT coalesce(src.hub, false) AND NOT coalesce(r1.weak, false) AND NOT coalesce(r2.weak, false)
       RETURN c, 'kin' AS why, src.title AS via, 2.0 AS score
       UNION
       MATCH (c)-[r:${INFLUENCE}]->(l) WHERE NOT coalesce(r.weak, false) RETURN c, 'drew' AS why, null AS via, 2.0 AS score
       UNION
       MATCH (l)-[r:${INFLUENCE}]->(c) WHERE NOT coalesce(r.weak, false) RETURN c, 'root' AS why, null AS via, 1.0 AS score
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
    if (!w.reasons.some((x) => x.why === r.why && x.from === r.from && x.via === r.via)) w.reasons.push({ why: r.why, from: r.fromTitle, fromQid: r.from, via: r.via });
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
    `MATCH (a:Entity)-[r:${INFLUENCE}]->(b:Entity) WHERE a.qid IN $set AND b.qid IN $set AND NOT coalesce(r.weak, false)
     RETURN b.qid AS old, a.qid AS young, type(r) AS how, r.quotes[0] AS quote`,
    { set },
  ).rows;
  const bridged = conn.query(
    `MATCH (a:Entity)-[r1:${INFLUENCE}]->(mid:Entity)-[r2:${INFLUENCE}]->(b:Entity)
     WHERE a.qid IN $set AND b.qid IN $set AND NOT mid.qid IN $set AND NOT coalesce(r1.weak, false) AND NOT coalesce(r2.weak, false) AND NOT coalesce(mid.hub, false) AND a <> b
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
    .map((t) => ({ ...t, id: t.id ?? "unsorted", name: t.name ?? "Other", motifs: t.motifs.sort((a, b) => b.n - a.n), works: t.motifs.reduce((s, m) => s + m.n, 0) }))
    .sort((a, b) => (a.id === "unsorted") - (b.id === "unsorted") || b.works - a.works)
    .map((t) => ({ ...t, top: t.id === "unsorted" ? [] : themeWorks(conn, t.id, 3) }));
}

// The works that explore a theme most: the more of its motifs, the better known, the higher.
export function themeWorks(conn, id, limit = 18) {
  return conn.query(
    `MATCH (t:Theme {id: $id})<-[:IN_THEME]-(m:Motif)<-[:EXPLORES]-(w:Entity) WHERE w.kind IN $works
     WITH w, collect(DISTINCT m.name) AS motifs
     RETURN w.qid AS qid, w.title AS title, w.kind AS kind, w.year AS year, motifs, coalesce(w.fame, 0) AS fame
     ORDER BY size(motifs) DESC, fame DESC LIMIT ${limit}`,
    { id, works: WORKS },
  ).rows.map(({ fame, ...w }) => w);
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
  const rows = conn.query(
    `MATCH (a:Entity)-[t:TWIN]->(b:Entity)
     RETURN {qid: a.qid, title: a.title, kind: a.kind, year: a.year} AS a, {qid: b.qid, title: b.title, kind: b.kind, year: b.year} AS b, t.motifs AS motifs, t.score AS score
     ORDER BY score DESC LIMIT ${limit * 6}`,
  ).rows;
  // Each work once, so one well-tagged series doesn't fill the shelf.
  const used = new Set();
  return rows.filter((t) => !used.has(t.a.qid) && !used.has(t.b.qid) && used.add(t.a.qid).add(t.b.qid)).slice(0, limit);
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

// Everything within two steps of a work, in any direction, grouped later by medium: the films,
// games, albums and shows in its rabbit hole, each with the first step that leads there.
const REACH = `${INFLUENCE}|CREDITS|DEPICTS|WORKED_WITH|MEMBER_OF`;
export function reach(conn, qid, perKind = 8) {
  const rows = conn.query(
    `MATCH p = (w:Entity {qid: $qid})-[:${REACH}*1..2]-(x:Entity)
     WHERE x <> w AND x.kind IN $works AND all(n IN nodes(p)[1..] WHERE NOT coalesce(n.hub, false)) AND all(r IN relationships(p) WHERE NOT coalesce(r.weak, false))
     WITH x, min(length(p)) AS d, collect(nodes(p)[1])[0] AS first
     RETURN x.qid AS qid, x.title AS title, x.kind AS kind, x.year AS year, x.seed AS seed, d, CASE WHEN d > 1 THEN first.title END AS via, CASE WHEN d > 1 THEN first.qid END AS viaQid, CASE WHEN d > 1 THEN first.description END AS viaWhat
     ORDER BY d, x.seed DESC, x.year DESC LIMIT 400`,
    { qid, works: WORKS },
  ).rows;
  // A step through something linked to everything (a big studio) or a religious figure reaches
  // the Gospels from The Matrix; such middles are skipped.
  const crowded = new Set(
    conn.query(
      `UNWIND $qids AS q MATCH (n:Entity {qid: q})-[r:${REACH}]-() WITH n, count(r) AS degree WHERE degree > 40 RETURN n.qid AS qid`,
      { qids: [...new Set(rows.map((r) => r.viaQid).filter(Boolean))] },
    ).rows.map((r) => r.qid),
  );
  const by = {};
  const bare = (t) => (t ?? "").replace(/\s*\(.*\)$/, "");
  for (const r of rows) {
    // A franchise leading to its own film says nothing.
    if ((r.via && bare(r.via) === bare(r.title)) || crowded.has(r.viaQid) || /\b(relig\w*|preacher|prophet|deity|god|saint|scripture)\b/i.test(r.viaWhat ?? "")) continue;
    delete r.viaQid;
    delete r.viaWhat;
    const k = r.kind === "song" ? "album" : r.kind;
    if ((by[k] ??= []).length < perKind) by[k].push(r);
  }
  return by;
}

// The motifs running through a work's surroundings: what its rabbit hole as a whole is about.
export function motifsAround(conn, qid, limit = 14) {
  return conn.query(
    `MATCH p = (w:Entity {qid: $qid})-[:${INFLUENCE}|CREDITS*0..2]-(x:Entity), (x)-[:EXPLORES]->(m:Motif)
     WHERE NOT coalesce(x.hub, false) AND all(r IN relationships(p) WHERE NOT coalesce(r.weak, false))
     RETURN m.id AS id, m.name AS name, count(DISTINCT x) AS n ORDER BY n DESC, name LIMIT ${limit}`,
    { qid },
  ).rows.filter((m) => m.n > 1);
}

// ---------- Taste ----------
// From a few things someone loves: the motifs they keep coming back to (rarer motifs count for
// more), the themes those belong to, what to explore next and why, and where their picks meet.
export function taste(conn, qids, limit = 40) {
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
       MATCH (c)-[r:${INFLUENCE}]->(l) WHERE NOT coalesce(r.weak, false) RETURN c, 'drew' AS why, null AS via, 2.0 AS score
       UNION
       MATCH (l)-[r:${INFLUENCE}]->(c) WHERE NOT coalesce(r.weak, false) RETURN c, 'root' AS why, null AS via, 1.5 AS score
       UNION
       // Once per work however many people it shares, and less when they only acted in both.
       MATCH (l)-[r1:CREDITS]->(p)<-[r2:CREDITS]-(c) WHERE NOT coalesce(p.hub, false)
       WITH l, c, p, CASE WHEN r1.role = 'cast' AND r2.role = 'cast' THEN 0.8 ELSE 1.5 END AS w ORDER BY w DESC, coalesce(p.fame, 0) DESC
       WITH l, c, collect(p.title)[0] AS via, max(w) AS score
       RETURN c, 'hands' AS why, via, score
       UNION
       MATCH (l)-[r1:${INFLUENCE}]->(src)<-[r2:${INFLUENCE}]-(c) WHERE NOT coalesce(src.hub, false) AND NOT coalesce(r1.weak, false) AND NOT coalesce(r2.weak, false) RETURN c, 'kin' AS why, src.title AS via, 0.8 AS score
     }
     RETURN c.qid AS qid, c.title AS title, c.kind AS kind, c.year AS year, coalesce(c.fame, 0) AS fame, l.qid AS from, why, via, score`,
    { mine },
  ).rows)
    add(r, r.score, { why: r.why, from: title.get(r.from), src: r.from, via: r.via, text: `${r.why}|${r.from}|${r.via}` });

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
    // Which of your picks it comes from, firmest first: a real tie, then the motifs it shares.
    const count = new Map();
    for (const r of c.reasons) count.set(r.src, (count.get(r.src) ?? 0) + 3);
    for (const m of c.motifs) for (const q of m.from ?? []) count.set(q, (count.get(q) ?? 0) + 1);
    const because = [...count].sort((a, b) => b[1] - a[1]).map(([q]) => q).slice(0, 3);
    recs.push({ ...c, motifs: c.motifs.slice(0, 3), reasons, because });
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

  return {
    picks,
    motifs: motifs.slice(0, 12).map(({ id, name, theme, themeName, from, quote }) => ({ id, name, theme, themeName, from: from.map((q) => title.get(q)), quote })),
    recs,
    themes: themesOut,
  };
}

// Well-known works to choose favourites from.
export function popular(conn, limit = 48) {
  return conn.query(
    `MATCH (e:Entity {seed: true}) WHERE e.kind IN $works RETURN e.qid AS qid, e.title AS title, e.kind AS kind, e.year AS year ORDER BY coalesce(e.fame, 0) DESC LIMIT ${limit}`,
    { works: WORKS },
  ).rows;
}

// Surprise: a quoted link that leaves the world of the thing it starts from (a film drawing on a
// sanatorium, a director's daughter backing a militia), between two nodes that share no neighbour,
// near something famous. Scored in code so the landing page can say one unexpected thing at a time.
const CULTURE = new Set([...WORKS, "character"]);
const WORLD = new Set(["group", "event", "place", "school", "other"]);
const realm = (k) => (CULTURE.has(k) ? "work" : WORLD.has(k) ? "world" : "maker");
const PLAIN = /^(born|grew|raised|lived|lives|home|directed|directing|director|co-directed|assistant|produced|starred|created|creator|co-created|composed|author|writer|executive|lead|of |shares|includes|borough|located|formerly|currency|special|former colony|first film)/;
const PREP = /\b(for|with|from|to|in|on|at|of|by|into|about|against)$/;
// Schools and employers are true but rarely surprising, so they are left out.
const SAYS = { INSPIRED_BY: "drew on", REFERENCES: "references", DEPICTS: "depicts", MEMBER_OF: "was a member of" };
const LINKED = "INSPIRED_BY|ADAPTS|SUCCEEDS|REFERENCES|CREDITS|FAMILY|STUDIED_AT|MEMBER_OF|WORKED_WITH|WORKED_FOR|DEPICTS|TIES";

// Tie labels are short phrases from the reader; only those that read as "B <label> C" make a sentence.
function verbOf(type, label) {
  if (type !== "TIES") return SAYS[type];
  if (!label || /[A-Z]/.test(label) || PLAIN.test(label)) return null;
  if (/^\w+ by$/.test(label)) return `was ${label}`;
  if (label === "supporter of") return "supported";
  return /^\w+ed\b|^(sold|taught|ran|held|bought|wrote|owns|fought|led|met|won|lost|sang|built|stole|hid)\b/.test(label) && (PREP.test(label) || !label.includes(" "))
    ? label
    : null;
}

// A person's faith, politics or causes make a poor headline: true, quoted, and still unfair to put
// in front of strangers without the article around it. Those stay in the person's room.
const BELIEF = /\b(relig\w*|church|scientolog\w*|cult|faith|god|christ\w*|jew\w*|judai\w*|islam\w*|muslim|buddhis\w*|hindu\w*|sect|party|politic\w*|militia|fascis\w*|neo-\w+|far-right|far-left|extremis\w*|supremac\w*|terror\w*|racis\w*|conspiracy|qanon|nationalis\w*|activis\w*|militant|movement|organi[sz]ation|sanctuary|charity|campaign)\b/i;
const TAKES_SIDES = /support|endorse|fundrais|campaign|protest|donat|defend|denied|feud|called him|owns|bought|sold|signed/i;
const COMMON = new Set(["music", "history", "film", "films", "game", "games", "united", "states", "american", "british", "new", "york", "world", "city", "style", "folklore", "culture", "people", "series", "book", "books", "comics", "theory", "with", "from", "the", "that", "this", "their", "1980s", "1970s", "1990s"]);
// An influence claim needs a word for it: "dams designed by Superstudio" names Superstudio but
// doesn't say Dune drew on it.
const INFLUENCED = /inspir|influenc|based on|modell?ed|derived|homage|tribute|referenc|drew|draws|borrow|nod to|pastiche|emulat|imitat|reminiscent|cited|adapt|parod|took|taken from|named after|origin/i;
// The quote has to name the far end, or it is evidence for some other link in the same sentence.
export const named = (title, quote) => {
  const bare = fold(title.replace(/\s*\(.*\)$/, ""));
  const long = bare.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4);
  // Distinctive words first; a title made only of common ones ("New York City") falls back to them,
  // and a short one ("Mad Max", "Her") must appear whole.
  const words = long.filter((w) => !COMMON.has(w)).length ? long.filter((w) => !COMMON.has(w)) : long;
  const q = fold(quote ?? "");
  return words.length ? words.some((w) => q.includes(w)) : new RegExp(`(^|[^\\p{L}])${bare.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "u").test(q);
};

// A studio making its own game, or a sequel drawing on the original, is true but no surprise.
const MADE_IT = /based in|located|headquarter|born in|lives in|develop|creat|produc|publish|found|own|made|make|direct|wr[io]t|releas|design|operat|acquir|distribut|launch|spun|subsidiar|parent|license/i;
const sameName = (a, b) => {
  const first = (t) => fold(t.replace(/\s*\(.*\)$/, "")).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !COMMON.has(w)).slice(0, 2).join(" ");
  const x = first(a), y = first(b);
  return Boolean(x && y && (x.startsWith(y) || y.startsWith(x)));
};
export { sameName };

// The influence word has to sit near the name it's about: in "drew on Egyptian references, …,
// dams designed by Superstudio" the word belongs to the start of the list, not to Superstudio.
function saysNear(quote, title) {
  const q = fold(quote ?? ""), t = fold(title.replace(/\s*\(.*\)$/, ""));
  const at = q.indexOf(t);
  return INFLUENCED.test(at < 0 ? q : q.slice(Math.max(0, at - 60), at + t.length + 40));
}

export function surprises(conn, limit = 24) {
  const rows = conn.query(
    `MATCH (b:Entity)-[r:TIES|MEMBER_OF|INSPIRED_BY|REFERENCES|DEPICTS]->(c:Entity)
     WHERE r.quotes IS NOT NULL AND size(r.quotes) > 0 AND NOT coalesce(r.weak, false) AND c.kind <> 'list' AND NOT c.title STARTS WITH 'List of' AND NOT coalesce(c.hub, false)
     OPTIONAL MATCH (b)-[:${LINKED}]-(n:Entity)-[:${LINKED}]-(c) WHERE n <> b AND n <> c
     RETURN b.qid AS bq, b.title AS bt, b.kind AS bk, coalesce(b.fame, 0) AS bf, coalesce(b.summary, b.description, '') AS bd, coalesce(b.description, '') AS bdesc,
            type(r) AS type, r.label AS label, c.qid AS cq, c.title AS ct, c.kind AS ck, coalesce(c.description, '') AS cd, coalesce(c.fame, 0) AS cf, r.quotes AS quotes, count(DISTINCT n) AS shared`,
  ).rows.map(({ quotes, ...r }) => ({ ...r, quote: bestQuote(quotes, r.bt, r.ct) })).filter((r) => !MADE_IT.test(r.label ?? "") && !sameName(r.bt, r.ct) && realm(r.bk) !== "world" && realm(r.bk) !== realm(r.ck) && verbOf(r.type, r.label) && named(r.ct, r.quote) && (r.type === "TIES" || r.type === "MEMBER_OF" || saysNear(r.quote, r.ct)) && !(r.bk === "person" && (r.type === "MEMBER_OF" || TAKES_SIDES.test(r.label ?? "") || BELIEF.test(`${r.ct} ${r.cd} ${r.bdesc}`))));
  // A lesser-known person is introduced through a famous relative or the best-known work they are
  // credited on, which is also what makes the fact a step removed from something you know.
  const people = [...new Set(rows.filter((r) => r.bk === "person" && r.bf < 60).map((r) => r.bq))];
  const near = new Map();
  for (const a of conn.query(
    `UNWIND $qids AS q MATCH (b:Entity {qid: q})
     OPTIONAL MATCH (a:Entity)-[fam:FAMILY]->(b) WHERE fam.label IN ['child', 'spouse', 'sibling']
     OPTIONAL MATCH (w:Entity)-[cr:CREDITS]->(b)
     RETURN q, a.qid AS aq, a.title AS at, a.kind AS ak, coalesce(a.fame, 0) AS af, fam.label AS rel, w.qid AS wq, w.title AS wt, w.kind AS wk, coalesce(w.fame, 0) AS wf, cr.role AS role`,
    { qids: people },
  ).rows) {
    const opts = [a.aq && { qid: a.aq, title: a.at, kind: a.ak, fame: a.af, rel: a.rel }, a.wq && a.role && { qid: a.wq, title: a.wt, kind: a.wk, fame: a.wf, rel: a.role }];
    for (const o of opts) if (o && o.fame > (near.get(a.q)?.fame ?? 0)) near.set(a.q, o);
  }
  const found = rows.map((r) => {
    const a = near.get(r.bq);
    const known = Math.max(r.bf, a?.fame ?? 0);
    const score =
      (realm(r.ck) === "world" ? 1.5 : 1) +
      1 / (1 + r.shared) +
      Math.min(1, Math.max(0, Math.log1p(known) - Math.log1p(r.cf)) * 0.25) +
      (r.type === "TIES" ? 0.5 : 0) +
      Math.log1p(known) * 0.1 +
      (a && a.fame > r.bf ? Math.min(1, (Math.log1p(a.fame) - Math.log1p(r.bf)) * 0.3) : 0);
    const rel = a?.rel === "child" ? (/\b(daughter|she|her)\b/i.test(r.bd) ? "daughter" : /\b(son|he|his)\b/i.test(r.bd) ? "son" : "child") : a?.rel;
    return {
      score,
      ...(a && a.fame > r.bf ? { a: { qid: a.qid, title: a.title, kind: a.kind, rel } } : {}),
      b: { qid: r.bq, title: r.bt, kind: r.bk },
      verb: verbOf(r.type, r.label),
      c: { qid: r.cq, title: r.ct, kind: r.ck },
      quote: r.quote,
    };
  });
  // A daughter appearing in her father's film is a family fact, not a surprise: when the famous
  // person is linked to the far end too, the fact is dropped.
  const pairs = found.filter((f) => f.a).map((f) => ({ a: f.a.qid, c: f.c.qid }));
  const close = new Set(conn.query(`UNWIND $pairs AS p MATCH (:Entity {qid: p.a})--(:Entity {qid: p.c}) RETURN DISTINCT p.a + '>' + p.c AS k`, { pairs }).rows.map((r) => r.k));
  found.sort((x, y) => y.score - x.score);
  // One fact per node, so a single talkative page cannot fill the landing.
  const seen = new Set();
  return found.filter((f) => !(f.a && close.has(`${f.a.qid}>${f.c.qid}`)) && !seen.has(f.b.qid) && seen.add(f.b.qid)).slice(0, limit);
}

// Genre families a reader groups by, broad enough that a few dozen works make a handful of islands.
// Wikidata's genres are fine-grained ("pop rap", "heist film"); each votes for the families it
// names, and a tie goes to the family listed first, the more telling one.
const FAMILIES = [
  ["Hip-hop & R&B", /hip.?hop|\brap\b|r&b|rhythm and blues|\bsoul\b|funk|trap music|grime|drill/i],
  ["Rock & metal", /\brock\b|punk|metal|grunge|shoegaze|\bemo\b|hardcore|new wave/i],
  ["Pop & electronic", /\bpop\b|electronic|house music|techno|disco|synth|dance|ambient|trip hop|dubstep|idm/i],
  ["Jazz, folk & classical", /jazz|classical|blues|folk|country|opera|bluegrass/i],
  ["Horror", /horror|slasher|zombie|gothic|monster|lovecraft/i],
  ["Science fiction", /science fiction|sci-fi|cyberpunk|space opera|dystopi|mecha|apocalyptic|steampunk|time travel|science fantasy|space western/i],
  ["Fantasy", /fantasy|sword and sorcery|fairy tale|isekai|soulslike|mytholog/i],
  ["Crime & thriller", /crime|thriller|noir|heist|mystery|detective|gangster|spy|suspense|yakuza|mafia/i],
  ["Action & adventure", /action|adventure|martial arts|shōnen|shonen|\bwar\b|western|superhero|samurai|swashbuckler|platform|shooter|fighting|hack and slash|beat 'em up|stealth/i],
  ["Comedy", /comedy|sitcom|satir|parody|black humou?r|mockumentary/i],
  ["Strategy & simulation", /strategy|simulation|puzzle|sandbox|city-building|battle arena|tactics|management|roguelike|tower defense|life sim/i],
  ["Drama & romance", /drama|romance|romantic|coming-of-age|slice of life|melodrama|biographical|historical|literary|bildungsroman|tragedy/i],
];
const SPECULATIVE = new Set(["Horror", "Science fiction", "Fantasy"]);
const SHELF_NAME = { film: "Films", series: "Series", game: "Games", album: "Music", song: "Music", band: "Music", book: "Books", comic: "Comics", franchise: "Franchises" };
export function familyOf(genres, kind) {
  const score = new Map();
  for (const g of genres ?? []) for (const [name, re] of FAMILIES) if (re.test(g)) score.set(name, (score.get(name) ?? 0) + 1);
  // Wikidata lists six kinds of noir as readily as one; past two, more of the same family says
  // nothing. Horror, science fiction and fantasy say more about a work than "thriller" does.
  const weight = (name) => Math.min(2, score.get(name) ?? 0) * (SPECULATIVE.has(name) ? 1.5 : 1);
  let best = null, top = 0;
  for (const [name] of FAMILIES) if (weight(name) > top) (best = name), (top = weight(name));
  return best ?? SHELF_NAME[kind] ?? "Elsewhere";
}

// The links between things on someone's For you map that cross from one genre island to another:
// one drew on the other, both drew on the same thing, or the same person worked on both. Those
// are the ones a reader wouldn't guess, so they're the only lines drawn. Links touching a pick
// come first, a quoted one before a bare one.
export function islands(conn, picks, recs) {
  const qids = [...picks.map((p) => p.qid), ...recs.map((r) => r.qid)];
  const genres = new Map(conn.query("MATCH (e:Entity) WHERE e.qid IN $qids RETURN e.qid AS qid, e.genres AS genres, e.kind AS kind", { qids }).rows.map((r) => [r.qid, r]));
  const family = Object.fromEntries(qids.map((q) => [q, familyOf(genres.get(q)?.genres, genres.get(q)?.kind)]));
  const mine = new Set(picks.map((p) => p.qid));
  const found = [
    ...conn.query(
      // A sequel or an adaptation is no surprise; drawing on something across genres is.
      `MATCH (a:Entity)-[r:INSPIRED_BY|REFERENCES]->(b:Entity) WHERE a.qid IN $qids AND b.qid IN $qids AND NOT coalesce(r.weak, false)
       RETURN a.qid AS a, b.qid AS b, type(r) AS how, null AS via, null AS viaTitle, r.quotes AS quotes, a.title AS at, b.title AS bt`,
      { qids },
    ).rows,
    ...conn.query(
      `MATCH (a:Entity)-[:CREDITS]->(p:Entity)<-[:CREDITS]-(b:Entity) WHERE a.qid IN $qids AND b.qid IN $qids AND a.qid < b.qid AND NOT coalesce(p.hub, false)
       RETURN a.qid AS a, b.qid AS b, 'HANDS' AS how, p.qid AS via, p.title AS viaTitle, [] AS quotes, a.title AS at, b.title AS bt`,
      { qids },
    ).rows,
    ...conn.query(
      `MATCH (a:Entity)-[r1:${INFLUENCE}]->(s:Entity)<-[r2:${INFLUENCE}]-(b:Entity)
       WHERE a.qid IN $qids AND b.qid IN $qids AND a.qid < b.qid AND NOT s.qid IN $qids AND NOT coalesce(s.hub, false)
         AND (s.kind IN $works OR s.kind IN ['person', 'band']) AND NOT coalesce(r1.weak, false) AND NOT coalesce(r2.weak, false)
       RETURN a.qid AS a, b.qid AS b, 'KIN' AS how, s.qid AS via, s.title AS viaTitle, r1.quotes AS quotes, a.title AS at, b.title AS bt`,
      { qids, works: WORKS },
    ).rows,
  ];
  // The same director on two of your picks is the least surprising link there is.
  const rank = (l) => (mine.has(l.a) ? 2 : 0) + (mine.has(l.b) ? 2 : 0) + (l.quote ? 1 : 0) + (l.how === "KIN" ? -0.5 : l.how === "HANDS" ? -1.5 : 0);
  const pairs = new Map();
  for (const l of found) {
    if (family[l.a] === family[l.b]) continue;
    const quote = l.how === "HANDS" ? null : bestQuote(l.quotes, l.at, l.via ? l.viaTitle : l.bt);
    const link = { a: l.a, b: l.b, how: l.how, via: l.via, viaTitle: l.viaTitle, quote };
    const key = [l.a, l.b].sort().join("|");
    if (!pairs.has(key) || rank(link) > rank(pairs.get(key))) pairs.set(key, link);
  }
  // A few per work, so one well-connected work doesn't turn the map into a star.
  const per = new Map();
  const links = [];
  for (const l of [...pairs.values()].sort((x, y) => rank(y) - rank(x))) {
    if ((per.get(l.a) ?? 0) >= 3 || (per.get(l.b) ?? 0) >= 3 || links.length >= 14) continue;
    per.set(l.a, (per.get(l.a) ?? 0) + 1);
    per.set(l.b, (per.get(l.b) ?? 0) + 1);
    links.push(l);
  }
  return { family, links };
}

// What to show around something in the explorer, strongest first, so there is always somewhere to
// go next. A work's own influences come first; then works reached through the people who made it
// (Graduation → Kanye West cited Akira); then the same people's other work, works that drew on the
// same source, and what its page mentions. Works of the same kind as the one opened rank higher,
// so an album leads to albums when it can. People are the fallback.
const SHOWN = new Set([...WORKS, "person", "band", "character"]);
const SAME_SHELF = (k) => (k === "song" || k === "band" ? "album" : k);
export function next(conn, qid, limit = 12, deep = true, from = null) {
  const centre = conn.query("MATCH (w:Entity {qid: $qid}) RETURN w.qid AS qid, w.title AS title, w.kind AS kind, w.year AS year", { qid }).rows[0];
  if (!centre) return null;
  const work = WORKS.includes(centre.kind);
  const X = "x.qid AS qid, x.title AS title, x.kind AS kind, x.year AS year, coalesce(x.fame, 0) AS fame, x.description AS description";
  const OK = "NOT coalesce(x.hub, false) AND x.kind <> 'list' AND x.qid <> $qid";
  const q = (cypher) => conn.query(cypher, { qid, works: WORKS }).rows;
  const found = [
    // Its own lineage, either way, with the sentence that says so.
    ...q(`MATCH (w:Entity {qid: $qid})-[r:${FLOWS}]->(x:Entity) WHERE ${OK} AND NOT coalesce(r.weak, false)
          RETURN ${X}, type(r) AS how, 'out' AS way, null AS via, r.quotes AS quotes, 5.0 AS score`),
    ...q(`MATCH (x:Entity)-[r:${FLOWS}]->(w:Entity {qid: $qid}) WHERE ${OK} AND NOT coalesce(r.weak, false)
          RETURN ${X}, type(r) AS how, 'in' AS way, null AS via, r.quotes AS quotes, 5.0 AS score`),
    // Through its makers: what they drew on and what drew on them.
    ...q(`MATCH (w:Entity {qid: $qid})-[c:CREDITS]->(p:Entity)-[r:${FLOWS}]->(x:Entity) WHERE ${OK} AND x.kind IN $works AND NOT coalesce(p.hub, false) AND c.role <> 'cast'
          RETURN ${X}, type(r) AS how, 'out' AS way, p.title AS via, r.quotes AS quotes, 3.5 AS score`),
    ...q(`MATCH (w:Entity {qid: $qid})-[c:CREDITS]->(p:Entity)<-[r:${FLOWS}]-(x:Entity) WHERE ${OK} AND x.kind IN $works AND NOT coalesce(p.hub, false) AND c.role <> 'cast'
          RETURN ${X}, type(r) AS how, 'in' AS way, p.title AS via, r.quotes AS quotes, 3.0 AS score`),
    // The same people's other work.
    ...q(`MATCH (w:Entity {qid: $qid})-[c:CREDITS]->(p:Entity)<-[:CREDITS]-(x:Entity) WHERE ${OK} AND NOT coalesce(p.hub, false)
          RETURN ${X}, 'HANDS' AS how, 'both' AS way, p.title AS via, [] AS quotes, CASE WHEN c.role = 'cast' THEN 1.0 ELSE 2.0 END AS score`),
    // Drew on the same thing.
    ...q(`MATCH (w:Entity {qid: $qid})-[r1:INSPIRED_BY|REFERENCES]->(s:Entity)<-[r2:INSPIRED_BY|REFERENCES]-(x:Entity)
          WHERE ${OK} AND x.kind IN $works AND NOT coalesce(s.hub, false) AND NOT coalesce(r2.weak, false)
          RETURN ${X}, 'KIN' AS how, 'both' AS way, s.title AS via, r2.quotes AS quotes, 1.5 AS score`),
    // What its page mentions.
    ...q(`MATCH (w:Entity {qid: $qid})-[m:MENTIONS]-(x:Entity) WHERE ${OK} AND x.kind IN $works
          RETURN ${X}, 'NEAR' AS how, CASE WHEN startNode(m).qid = $qid THEN 'out' ELSE 'in' END AS way, null AS via, m.quotes AS quotes, 1.2 AS score`),
    // A person: what they made. A work: who made it, as the fallback.
    ...q(`MATCH (w:Entity {qid: $qid})<-[c:CREDITS]-(x:Entity) WHERE ${OK}
          RETURN ${X}, 'MADE' AS how, 'in' AS way, c.role AS via, [] AS quotes, 4.0 AS score`),
    ...q(`MATCH (w:Entity {qid: $qid})-[c:CREDITS]->(x:Entity) WHERE ${OK}
          RETURN ${X}, 'CREDITS' AS how, 'out' AS way, c.role AS via, [] AS quotes, CASE WHEN c.role = 'cast' THEN 0.4 ELSE 0.9 END AS score`),
    ...q(`MATCH (w:Entity {qid: $qid})-[r:${TIES.join("|")}]-(x:Entity) WHERE ${OK}
          RETURN ${X}, type(r) AS how, 'both' AS way, r.label AS via, r.quotes AS quotes, 1.0 AS score`),
  ];
  const best = new Map();
  for (const f of found) {
    const isWork = WORKS.includes(f.kind);
    const same = work && isWork && SAME_SHELF(f.kind) === SAME_SHELF(centre.kind);
    // From a work, other works lead on; from a person, their work and the people they're tied to.
    const score = f.score * (same ? 1.6 : 1) * (work && !isWork ? 0.6 : 1) + Math.log(1 + f.fame) * 0.08;
    const had = best.get(f.qid);
    if (!had || score > had.score)
      best.set(f.qid, { qid: f.qid, title: f.title, kind: f.kind, year: f.year, description: f.description, how: f.how, way: f.way, via: f.via, quote: bestQuote(f.quotes, centre.title, f.title), score: had ? Math.max(score, had.score) + 0.5 : score });
    else had.score += 0.5;
  }
  // A film and its franchise page are the same door twice.
  const bare = (t) => (t ?? "").replace(/\s*\([^)]*\)$/, "").toLowerCase();
  const seen = new Set([bare(centre.title)]);
  const ranked = [...best.values()].filter((n) => SHOWN.has(n.kind) && !concept(n)).sort((a, b) => b.score - a.score);
  // Same kind leads but doesn't take every seat: a few stay for other media (Dark Souls → Berserk),
  // and no one person brings more than three (Graduation is more than Kanye's other albums).
  const out = [];
  const per = new Map();
  let size = 0, sameMax = 0;
  const take = (strict) => {
    for (const n of ranked) {
      if (out.length >= size) return;
      if (out.includes(n) || seen.has(bare(n.title))) continue;
      const same = work && SAME_SHELF(n.kind) === SAME_SHELF(centre.kind);
      // Three through one person per side: Kanye's albums don't crowd out the film he drew on.
      const key = n.via && `${n.via}|${same}`;
      if (strict && ((same && out.filter((o) => SAME_SHELF(o.kind) === SAME_SHELF(centre.kind)).length >= sameMax) || (key && (per.get(key) ?? 0) >= 3))) continue;
      seen.add(bare(n.title));
      if (key) per.set(key, (per.get(key) ?? 0) + 1);
      out.push(n);
    }
  };
  // The first dozen are what's shown, so the mix is kept there first, then again in the extras
  // the explorer falls back on when some are already on its sheet.
  for (size of [Math.min(12, limit), limit]) {
    sameMax = work ? Math.ceil(size * 0.65) : size;
    take(true);
    take(false);
  }
  // A thin page still has somewhere to go: what its closest neighbours lead to, one step further,
  // never back through the one you came from.
  if (deep && out.length < Math.min(limit, 14))
    for (const n of out.filter((o) => o.qid !== from).slice(0, 3)) {
      for (const m of next(conn, n.qid, limit, false)?.next ?? []) {
        if (out.length >= limit) break;
        if (m.qid === qid || m.qid === from || seen.has(bare(m.title))) continue;
        seen.add(bare(m.title));
        out.push({ ...m, how: "HOP", way: "both", via: n.title, quote: null, score: m.score * 0.3 });
      }
    }
  // Still thin: the rest of its series by name, then what shares its motifs, then its genres.
  if (deep && out.length < Math.min(limit, 14)) {
    const stem = (centre.title.match(/^[\p{L}\p{N}'’.-]{4,}/u) ?? [])[0];
    const fill = (rows, how) => {
      for (const m of rows) {
        if (out.length >= limit) return;
        if (m.qid === qid || m.qid === from || seen.has(bare(m.title)) || concept(m)) continue;
        seen.add(bare(m.title));
        out.push({ qid: m.qid, title: m.title, kind: m.kind, year: m.year, how, way: "both", via: m.via, quote: null, score: 0.5 });
      }
    };
    if (stem && !/^(the|a|an)$/i.test(stem))
      fill(
        conn.query(
          `MATCH (x:Entity) WHERE (x.title = $stem OR x.title STARTS WITH $prefix) AND x.kind IN $works AND ${OK}
           RETURN ${X}, null AS via ORDER BY fame DESC LIMIT 12`,
          { qid, works: WORKS, stem, prefix: `${stem} ` },
        ).rows,
        "SERIES",
      );
    fill(q(`MATCH (w:Entity {qid: $qid})-[:EXPLORES]->(m:Motif)<-[:EXPLORES]-(x:Entity) WHERE x.kind IN $works AND ${OK}
            WITH x, collect(m.name) AS ms RETURN ${X}, ms[0] AS via ORDER BY size(ms) DESC, fame DESC LIMIT 12`), "MOTIF");
    fill(q(`MATCH (w:Entity {qid: $qid}), (x:Entity) WHERE x.kind IN $works AND ${OK} AND any(g IN coalesce(w.genres, []) WHERE g IN coalesce(x.genres, []))
            WITH x, [g IN coalesce(x.genres, []) WHERE g IN w.genres] AS gs RETURN ${X}, gs[0] AS via ORDER BY size(gs) DESC, fame DESC LIMIT 12`), "GENRE");
    // Last of all, and always there: the best-known of the same kind from the same decade.
    // Without a year, the best-known of the same kind.
    if (work) {
      const decade = centre.year == null ? null : centre.year - (centre.year % 10);
      fill(
        conn.query(
          `MATCH (x:Entity) WHERE x.kind = $kind AND ($from IS NULL OR (x.year >= $from AND x.year < $to)) AND ${OK}
           RETURN ${X}, null AS via ORDER BY fame DESC LIMIT 12`,
          { qid, kind: centre.kind, from: decade, to: decade == null ? null : decade + 10 },
        ).rows,
        decade == null ? "KIND" : "ERA",
      );
    }
  }
  return { centre, next: out };
}

// A novel's page names the cast and crew of its films; they came after it, so they can't have gone into it.
// Someone born after the work came out, or an actor on the page of something nobody acts in, is that.
function afterward(d, work) {
  if (d.kind !== "person" || work.year == null) return false;
  const born = Number(/\bborn (\d{4})|\((\d{4})[–-]/.exec(d.description ?? "")?.slice(1).find(Boolean));
  if (born && born > work.year) return true;
  return !["film", "series", "game"].includes(work.kind) && /\bact(or|ress)\b/i.test(d.description ?? "");
}

// A genre or format filed as a work ("Shōjo manga", "Abridgement", "Limited series"): no year, and
// a description that says what kind of thing it is rather than when and by whom it was made.
export function concept(x) {
  if (!WORKS.includes(x.kind) || x.year != null) return false;
  const d = x.description ?? "";
  return Boolean(d) && !/\d{3,4}|\bby\b/.test(d);
}

// Where bookmarks meet: things nobody bookmarked that touch two or more bookmarks — a person behind
// two of them, a work that came from two of them. Each link says what it did to that bookmark, in
// the words a sentence will use. People lead, since who was behind all of it is the surprise; another
// form of a bookmark (the Akira manga beside the film) counts for less.
const MEET_ROLE = { director: "directed", author: "wrote", writer: "wrote", cast: "starred in", composer: "scored", creator: "created", producer: "produced", developer: "made", designer: "designed" };
const MEET_UP = { INSPIRED_BY: "inspired", ADAPTS: "is the source of", SUCCEEDS: "came before", REFERENCES: "is referenced in" };
const MEET_DOWN = { INSPIRED_BY: "drew on", ADAPTS: "adapts", SUCCEEDS: "follows", REFERENCES: "nods to" };
export function meet(conn, qids, limit = 10) {
  const mine = new Set(qids);
  const bare = (t) => (t ?? "").replace(/\s*\([^)]*\)$/, "");
  const marks = [];
  const found = new Map();
  const add = (x, b, verb, weight) => {
    if (!x?.qid || mine.has(x.qid) || x.kind === "franchise" || x.kind === "list" || x.hub || concept(x) || /^Q\d+$/.test(x.title ?? "")) return;
    const e = found.get(x.qid) ?? { x: { qid: x.qid, title: x.title, kind: x.kind, year: x.year ?? null, description: x.description ?? null, fame: x.fame ?? 0 }, links: new Map() };
    if ((e.links.get(b.qid)?.weight ?? 0) < weight) e.links.set(b.qid, { qid: b.qid, title: b.title, kind: b.kind, verb, weight });
    found.set(x.qid, e);
  };
  for (const q of qids) {
    const r = room(conn, q);
    if (!r) continue;
    const b = r.work;
    marks.push({ qid: b.qid, title: b.title, kind: b.kind, year: b.year ?? null });
    for (const x of r.up) add(x, b, MEET_UP[x.how] ?? "inspired", 3);
    for (const x of r.down) add(x, b, MEET_DOWN[x.how] ?? "drew on", 3);
    for (const x of r.hands) add(x, b, MEET_ROLE[x.role] ?? "worked on", 3.5);
    for (const x of next(conn, q, 24)?.next ?? []) {
      if (MEET_UP[x.how]) add(x, b, x.way === "out" ? MEET_UP[x.how] : MEET_DOWN[x.how], 2.5);
      else if (x.how === "HANDS" && x.via) add(x, b, `shares ${bare(x.via)} with`, 1.5);
      else if (x.how === "KIN" && x.via) add(x, b, `drew on ${bare(x.via)}, like`, 1.2);
    }
  }
  const names = new Set(marks.map((b) => bare(b.title)));
  const meetings = [...found.values()]
    .filter((e) => e.links.size >= 2)
    .map((e) => {
      const links = [...e.links.values()];
      const score = links.length * 10 + links.reduce((s, l) => s + l.weight, 0) + (e.x.kind === "person" ? 6 : 0) - (names.has(bare(e.x.title)) ? 12 : 0) + Math.log(1 + e.x.fame) * 0.3;
      return { ...e.x, links: links.map(({ weight, ...l }) => l), score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return { marks, meetings };
}
