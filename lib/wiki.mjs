// Reads a Wikipedia article and keeps the sentences that talk about influence, with the
// articles they link to. Wikipedia's own links settle which "Berserk" a sentence means, so the
// extraction step only has to judge direction and kind, never identity.
import { parse } from "node-html-parser";

const API = "https://en.wikipedia.org/w/api.php";
const WD = "https://www.wikidata.org/w/api.php";
const UA = { "User-Agent": "UpstreamBot/0.1 (https://github.com/djbrl/upstream) node-fetch bot" };

// Words that mark a sentence as being about where a work came from or what it led to.
const INFLUENCE =
  /\b(inspir\w*|influenc\w*|homage|tribute|drew (?:from|on|upon)|draws (?:from|on)|modell?ed (?:on|after)|based (?:on|upon)|borrow\w*|nod(?:s)? to|love letter|spiritual successor|pastiche|emulat\w*|took cues|takes cues|cited|derived from|reference[sd]? to|references|paid tribute|pays tribute|influential|imitat\w*|lifted from|in the vein of|reminiscent of|comparisons? (?:to|with))\b/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function get(base, params) {
  const url = `${base}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: UA });
    if (res.ok) return res.json();
    await sleep(Number(res.headers.get("retry-after") ?? 0) * 1000 || 5000 * (attempt + 1));
  }
  throw new Error(`failed: ${url}`);
}

export const slug = (s) => s.normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase();

function titleFromHref(href) {
  if (!href?.startsWith("./") && !href?.startsWith("/wiki/")) return null;
  const t = decodeURIComponent(href.replace(/^\.\/|^\/wiki\//, "").split("#")[0]).replace(/_/g, " ");
  if (/^(File|Help|Wikipedia|Template|Category|Special|Portal|Talk|Template talk):/.test(t)) return null;
  return t;
}

// Splits a paragraph into sentences while keeping each link with the sentence it falls in.
function sentencesOf(el, min = 20) {
  const pieces = [];
  const walk = (node) => {
    for (const c of node.childNodes) {
      if (c.nodeType === 3) pieces.push({ text: c.rawText });
      else if (c.tagName === "A") {
        const title = titleFromHref(c.getAttribute("href"));
        pieces.push({ text: c.text, link: title });
      } else if (["SUP", "STYLE", "SCRIPT"].includes(c.tagName)) continue;
      else walk(c);
    }
  };
  walk(el);
  // Join the whole paragraph first, remembering where each link sits, then split on sentence ends.
  let full = "";
  const spans = [];
  for (const p of pieces) {
    const text = p.text.replace(/&#\d+;|&\w+;/g, (m) => parse(m).text);
    if (p.link) spans.push({ start: full.length, title: p.link, text });
    full += text;
  }
  const out = [];
  // Not after an initial or a title ("Philip K. Dick", "Dr. Strangelove"), which end in a dot too.
  const boundary = /(?<!\b(?:[A-Z]|Mr|Mrs|Ms|Dr|St|Jr|Sr|vs|Vol|No)\.)(?<=[.!?]["”’)]?)\s+(?=[A-Z“"(])/g;
  let start = 0;
  for (const end of [...[...full.matchAll(boundary)].map((m) => m.index), full.length]) {
    out.push({
      text: full.slice(start, end),
      links: spans.filter((s) => s.start >= start && s.start < end).map((s) => ({ title: s.title, text: s.text })),
    });
    start = end;
  }
  return out
    .map((s) => ({ text: s.text.replace(/\s+/g, " ").trim(), links: s.links }))
    .filter((s) => s.text.length > min);
}

// The article's cleaned HTML tree and its canonical title.
async function page(title, { tables = false } = {}) {
  // The REST endpoint serves cached HTML and is far less rate-limited than action=parse.
  let res;
  for (let attempt = 0; attempt < 5; attempt++) {
    res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/html/${encodeURIComponent(title.replace(/ /g, "_"))}`, { headers: UA });
    if (res.status !== 429 && res.status < 500) break;
    await sleep(Number(res.headers.get("retry-after") ?? 0) * 1000 || 5000 * (attempt + 1));
  }
  if (!res.ok) return null;
  const html = await res.text();
  const canonical = decodeURIComponent((html.match(/<link rel="dc:isVersionOf" href="[^"]*\/wiki\/([^"]+)"/) ?? [])[1] ?? title).replace(/_/g, " ");
  const root = parse(html);
  // Tables of characters, cast or episodes name things the prose doesn't; on request each row
  // becomes a list item, so its links keep their section. Score and review boxes stay out.
  if (tables)
    for (const t of root.querySelectorAll("table.wikitable")) {
      if (/vgr-|infobox/.test(t.getAttribute("class") ?? "")) continue;
      const rows = t.querySelectorAll("tr").filter((tr) => tr.querySelector("td"));
      t.replaceWith(parse(`<ul>${rows.map((tr) => `<li data-row>${tr.querySelectorAll("th, td").map((c) => c.innerHTML).join(" · ")}</li>`).join("")}</ul>`));
    }
  const infobox = infoboxOf(root);
  const guests = guestsOf(root);
  root.querySelectorAll("table, style, .mw-references-wrap, .reflist, .navbox, .hatnote, .mw-editsection, figure, .thumb").forEach((n) => n.remove());
  return { title: canonical, root, infobox, guests };
}

// The infobox's own rows ("Based on", "Followed by") with the pages each one links.
function infoboxOf(root) {
  const box = root.querySelector("table.infobox");
  if (!box) return [];
  return box.querySelectorAll("tr").flatMap((tr) => {
    const [th, td] = [tr.querySelector("th"), tr.querySelector("td")];
    if (!th || !td) return [];
    const links = td.querySelectorAll("a").map((a) => titleFromHref(a.getAttribute("href"))).filter(Boolean);
    const text = td.text.replace(/\[\d+\]/g, "").replace(/\s+/g, " ").trim();
    return links.length ? [{ label: th.text.replace(/\s+/g, " ").trim(), text, links }] : [];
  });
}

// Who a track listing says is featured: the pages linked after "featuring" in its rows.
function guestsOf(root) {
  const out = new Set();
  for (const td of root.querySelectorAll("table.tracklist td")) {
    const html = td.innerHTML;
    const at = html.search(/\b(featuring|feat\.|ft\.)\b/i);
    if (at < 0) continue;
    for (const m of html.slice(at).matchAll(/href="([^"]+)"/g)) {
      const t = titleFromHref(m[1]);
      if (t) out.add(t);
    }
  }
  return [...out];
}

const SKIP_SECTION = /^(References|Notes|External links|Further reading|See also|Bibliography|Sources|Citations|Track listing|Personnel|Cast|Discography|Filmography|Awards|Accolades|Works|Selected works|Publications)/i;

// Every paragraph and list item of the article, sentence by sentence, with its section and links.
export async function allSentences(title, opts) {
  const p = await page(title, opts);
  if (!p) return null;
  let section = "Lead";
  const sentences = [];
  for (const el of p.root.querySelectorAll("h2, h3, h4, p, li")) {
    if (/^H\d$/.test(el.tagName)) {
      section = el.text.trim();
      continue;
    }
    if (SKIP_SECTION.test(section)) continue;
    if (el.tagName === "LI" && el.closest("p")) continue;
    // A table row is short ("Jinx · Vi") but still says what the page lists.
    const row = el.hasAttribute("data-row");
    for (const s of sentencesOf(el, row ? 2 : 20)) sentences.push({ section, ...s, ...(row ? { row: true } : {}) });
  }
  return { title: p.title, sentences, infobox: p.infobox, guests: p.guests };
}

// The influence sentences of a work's article: the ones that say where it came from or what it led to.
// An influence word alone missed sequels, spin-offs and what a game was built on, so the lead and
// the sections about origins and offshoots go in whole. The model still has to find a stated link.
const LINEAGE = /\b(sequels?|prequels?|spin-?offs?|adapt\w*|remakes?|remade|reboot\w*|successors?|predecessors?|precursors?|follow-?ups?|mods?|custom maps?|engine|clones?|crossovers?|derivative|game modes?|offshoots?)\b/i;
const LINEAGE_SECTION = /influence|inspiration|conception|origin|legacy|spin-?off|adaptation|sequel|other media|other modes|related|franchise|successor|predecessor/i;
export async function article(title) {
  const a = await allSentences(title);
  const wanted = (s) => s.section === "Lead" || INFLUENCE.test(s.text) || LINEAGE.test(s.text) || LINEAGE_SECTION.test(s.section);
  return a && { title: a.title, sentences: a.sentences.filter((s) => s.links.length && wanted(s)) };
}

// What a work is about, for motif reading: its lead, then any themes, analysis, lyrics or story
// sections, as plain paragraphs. Critics' readings come first because they name motifs outright.
const ABOUT = [
  /theme|analysis|interpretation|symbol|motif|meaning|subtext|allegor|criticism|critical|artistry|subject matter/i,
  /lyric|concept|writing|composition|style|narrative|setting|world|design|influences|views|politic|activism|religio|faith|legacy|public image/i,
  /^Lead$|plot|story|synopsis|premise|summary|overview|characters/i,
];
export async function aboutText(title, limit = 7000) {
  const a = await allSentences(title);
  if (!a) return null;
  const bySection = new Map();
  for (const s of a.sentences) bySection.set(s.section, [...(bySection.get(s.section) ?? []), s.text]);
  const ranked = [...bySection.entries()]
    .map(([section, lines]) => ({ section, text: lines.join(" "), rank: ABOUT.findIndex((re) => re.test(section)) }))
    .filter((x) => x.rank >= 0)
    .sort((x, y) => x.rank - y.rank);
  const out = [];
  let used = 0;
  for (const x of ranked) {
    if (used >= limit) break;
    const text = x.text.slice(0, Math.max(0, limit - used));
    out.push({ section: x.section, text });
    used += text.length;
  }
  return { title: a.title, sections: out };
}

// Everything a person, group or place's article links to, sentence by sentence, for the people
// reader. The opening sections carry family, schooling and early ties, so they come first.
export async function topicSentences(title, limit = 160) {
  const a = await allSentences(title);
  return a && { title: a.title, sentences: a.sentences.filter((s) => s.links.length).slice(0, limit) };
}

// Wikidata ids, short descriptions and the "instance of" class for every linked article.
export async function resolve(titles) {
  const map = new Map();
  const batches = [];
  for (let i = 0; i < titles.length; i += 50) batches.push(titles.slice(i, i + 50));
  const answers = await Promise.all(batches.map((batch) => get(API, { action: "query", titles: batch.join("|"), prop: "pageprops|description", ppprop: "wikibase_item", redirects: "1" })));
  for (const [n, batch] of batches.entries()) {
    const q = answers[n];
    const redirect = new Map();
    for (const r of [...(q.query.normalized ?? []), ...(q.query.redirects ?? [])]) redirect.set(r.from, r.to);
    const byTitle = new Map(q.query.pages.map((pg) => [pg.title, pg]));
    for (const t of batch) {
      let final = t;
      for (let hops = 0; redirect.has(final) && hops < 3; hops++) final = redirect.get(final);
      const pg = byTitle.get(final);
      if (pg && !pg.missing && pg.pageprops?.wikibase_item)
        map.set(t, { title: pg.title, qid: pg.pageprops.wikibase_item, description: pg.description ?? "" });
    }
  }
  return map;
}

// Just enough about many items at once for the quick look: classes, earliest date and how many
// Wikipedias have them, in one query. Whole entities would take ten times as long for a long article.
export async function glimpse(qids) {
  const ids = [...new Set(qids)].filter((q) => /^Q\d+$/.test(q));
  const out = new Map();
  if (!ids.length) return out;
  const query = `SELECT ?i (SAMPLE(?n) AS ?fame) (GROUP_CONCAT(DISTINCT STRAFTER(STR(?c), "entity/"); separator=",") AS ?cls) (MIN(?d) AS ?date)
    WHERE { VALUES ?i { ${ids.map((q) => `wd:${q}`).join(" ")} } ?i wikibase:sitelinks ?n . OPTIONAL { ?i wdt:P31 ?c } OPTIONAL { ?i wdt:P577|wdt:P571|wdt:P580 ?d } } GROUP BY ?i`;
  const res = await fetch("https://query.wikidata.org/sparql", { method: "POST", headers: { ...UA, "content-type": "application/x-www-form-urlencoded", accept: "application/sparql-results+json" }, body: new URLSearchParams({ query }) });
  if (!res.ok) throw new Error(`sparql ${res.status}`);
  for (const b of (await res.json()).results.bindings) {
    const m = /^(-?)0*(\d+)-/.exec(b.date?.value ?? "");
    out.set(b.i.value.split("/").pop(), { fame: Number(b.fame?.value ?? 0), instanceOf: (b.cls?.value ?? "").split(",").filter(Boolean), year: m ? (m[1] ? -1 : 1) * Number(m[2]) : null });
  }
  return out;
}

// Wikidata writes years with a sign: "+1999-03-31T…", and "-0380-…" for 380 BC.
export function yearOf(claims) {
  const t = (claims.P577 ?? claims.P571 ?? claims.P580 ?? [])[0]?.mainsnak?.datavalue?.value?.time;
  const m = /^([+-])0*(\d+)-/.exec(t ?? "");
  return m ? (m[1] === "-" ? -1 : 1) * Number(m[2]) : null;
}

// Relations Wikidata states outright. `out` is true when the page is the later one: it is based on,
// follows or was inspired by the other. A derivative work or what follows it points back at it.
const RELATIONS = [["P144", "ADAPTS", true], ["P155", "SUCCEEDS", true], ["P156", "SUCCEEDS", false], ["P941", "INSPIRED_BY", true], ["P737", "INSPIRED_BY", true], ["P4969", "DERIVED", false]];

export async function classes(qids) {
  const out = new Map();
  const ids = [...new Set(qids)];
  for (let i = 0; i < ids.length; i += 50) {
    const r = await get(WD, { action: "wbgetentities", ids: ids.slice(i, i + 50).join("|"), props: "claims", languages: "en" });
    for (const [id, e] of Object.entries(r.entities ?? {})) {
      const c = e.claims ?? {};
      const pick = (p) => (c[p] ?? []).map((x) => x.mainsnak?.datavalue?.value?.id).filter(Boolean);
      out.set(id, {
        instanceOf: pick("P31"),
        year: yearOf(c),
        basedOn: pick("P144"),
        relations: RELATIONS.flatMap(([p, how, out]) => pick(p).map((qid) => ({ qid, how, out }))),
        credits: {
          director: pick("P57"),
          screenwriter: pick("P58"),
          composer: pick("P86"),
          developer: pick("P178"),
          performer: pick("P175"),
          creator: pick("P170"),
          author: pick("P50"),
          designer: pick("P287"),
          producer: pick("P162"),
          "cover art": pick("P736"),
          illustrator: pick("P110"),
          lyricist: pick("P676"),
          // The first few billed are the cast a reader knows; the rest would bury the makers.
          cast: pick("P161").slice(0, 6),
        },
        genres: pick("P136"),
      });
    }
  }
  return out;
}

// One work's article, ready for extraction: the work itself, its credits, and every influence
// sentence with the Wikidata ids of the articles it links to.
export async function readWork(title, medium) {
  const a = await article(title);
  if (!a) return null;
  const linked = [...new Set(a.sentences.flatMap((s) => s.links.map((l) => l.title)))];
  const resolved = await resolve([a.title, ...linked]);
  const self = resolved.get(a.title);
  const info = await classes([self?.qid, ...[...resolved.values()].map((r) => r.qid)].filter(Boolean));
  const entity = (t) => {
    const r = resolved.get(t);
    return r ? { ...r, instanceOf: info.get(r.qid)?.instanceOf ?? [], year: info.get(r.qid)?.year ?? null } : null;
  };
  const sentences = a.sentences
    .map((s, i) => ({ id: `${slug(a.title)}#${i}`, section: s.section, text: s.text, links: s.links.map((l) => ({ text: l.text, ...entity(l.title) })).filter((l) => l.qid && l.qid !== self?.qid) }))
    .filter((s) => s.links.length);
  return { work: { ...entity(a.title), medium, credits: info.get(self?.qid)?.credits ?? {}, basedOn: info.get(self?.qid)?.basedOn ?? [] }, sentences };
}

// The English Wikipedia title for a Wikidata id, or null when there is no article.
export async function titleOf(qid) {
  const r = await get(WD, { action: "wbgetentities", ids: qid, props: "sitelinks", sitefilter: "enwiki" });
  return r.entities?.[qid]?.sitelinks?.enwiki?.title ?? null;
}

// The lead image when it is free (hosted on Commons), plus a two-sentence summary.
export async function summaryOf(title) {
  const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`, { headers: UA });
  if (!res.ok) return null;
  const s = await res.json();
  const img = s.originalimage?.source ?? "";
  const thumb = s.thumbnail?.source ?? "";
  return {
    summary: (s.extract ?? "").split(/(?<=[.!?])\s+/).slice(0, 2).join(" "),
    // Non-free posters and covers live under /wikipedia/en/ and are fair use only on Wikipedia itself.
    image: thumb.includes("/wikipedia/commons/") ? thumb : img.includes("/wikipedia/commons/") ? img : null,
    url: s.content_urls?.desktop?.page ?? null,
  };
}

// The article's lead picture: usually the poster, cover or box art. Those are non-free, shown
// here the way Wikipedia shows them, to identify the work. Empty string when there is none.
// A title without its own article redirects to one that has it ("Saint West" to Kanye West), and
// that page's picture is someone else's. Only a summary of the same Wikidata item counts.
export async function posterOf(title, qid) {
  const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`, { headers: UA }).catch(() => null);
  if (!res?.ok) return "";
  const s = await res.json();
  if (qid && s.wikibase_item !== qid) return "";
  return (s.thumbnail?.source ?? s.originalimage?.source ?? "").split("?")[0];
}

const SKIP_FILE = /logo|icon|flag|symbol|signature|wordmark|map|seal|emblem|commons-|wiki|question_book|edit-clear|ambox|disambig|padlock|portal|star|\.svg$/i;

// Freely licensed pictures from an article: photos of the people, places and objects it mentions.
// Only files hosted on Wikimedia Commons are kept; posters, covers and screenshots on English
// Wikipedia are non-free and stay there. Each picture keeps its author and licence for the credit.
export async function mediaOf(title, max = 8) {
  const list = await get(API, { action: "query", titles: title, prop: "images", imlimit: "60", redirects: "1" });
  const files = (list.query?.pages?.[0]?.images ?? []).map((i) => i.title).filter((t) => !SKIP_FILE.test(t)).slice(0, 40);
  if (!files.length) return [];
  const info = await get(API, { action: "query", titles: files.join("|"), prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "640" });
  const strip = (s) => (s ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  return (info.query?.pages ?? [])
    .filter((p) => p.imagerepository === "shared")
    .map((p) => ({ p, i: p.imageinfo?.[0] }))
    .filter(({ i }) => i && /^image\/(jpeg|png|webp)$/.test(i.mime) && i.width >= 320 && i.height >= 220)
    .slice(0, max)
    .map(({ p, i }) => ({
      src: i.thumburl ?? i.url,
      page: i.descriptionurl,
      caption: strip(i.extmetadata?.ImageDescription?.value).slice(0, 160) || p.title.replace(/^File:/, "").replace(/\.\w+$/, ""),
      author: strip(i.extmetadata?.Artist?.value).slice(0, 80),
      license: strip(i.extmetadata?.LicenseShortName?.value),
      ratio: i.height ? i.width / i.height : 1.5,
    }));
}

// Wikidata statements about a person, group or place that the graph can walk: family, schools,
// memberships, employers and labels, influences, founders and members. Each is a fact, not a quote.
const FACTS = [
  ["P22", "FAMILY", "father"], ["P25", "FAMILY", "mother"], ["P26", "FAMILY", "spouse"], ["P40", "FAMILY", "child"], ["P3373", "FAMILY", "sibling"],
  ["P69", "STUDIED_AT", null], ["P463", "MEMBER_OF", null], ["P102", "MEMBER_OF", "party"], ["P108", "WORKED_FOR", null], ["P264", "WORKED_FOR", "label"],
  ["P1066", "TIES", "student of"], ["P737", "TIES", "influenced by"],
];
export async function factsOf(qid) {
  const r = await get(WD, { action: "wbgetentities", ids: qid, props: "claims", languages: "en" });
  const c = r.entities?.[qid]?.claims ?? {};
  const ids = (p) => (c[p] ?? []).map((x) => x.mainsnak?.datavalue?.value?.id).filter(Boolean);
  const facts = FACTS.flatMap(([p, kind, label]) => ids(p).map((to) => ({ from: qid, to, kind, label })));
  // A group's founders and members point at the group, the same way a person's memberships do.
  for (const who of [...ids("P112"), ...ids("P527")]) facts.push({ from: who, to: qid, kind: "MEMBER_OF", label: ids("P112").includes(who) ? "founder" : null });
  return facts.slice(0, 80);
}

// The works someone made, from Wikidata: albums, films, games, series, books and comics with this
// person or group as performer, author, director, writer, composer, creator, developer or producer.
const MADE_ROLES = { P175: "performer", P50: "author", P57: "director", P58: "screenwriter", P86: "composer", P170: "creator", P178: "developer", P162: "producer" };
export async function worksOf(qid, limit = 60) {
  const query = `SELECT ?w ?role ?date WHERE {
    VALUES ?role { ${Object.keys(MADE_ROLES).map((p) => `wdt:${p}`).join(" ")} }
    ?w ?role wd:${qid} .
    ?w wdt:P31 ?class . VALUES ?class { wd:Q482994 wd:Q208569 wd:Q169930 wd:Q11424 wd:Q24869 wd:Q506240 wd:Q7889 wd:Q5398426 wd:Q526877 wd:Q7725634 wd:Q47461344 wd:Q8261 wd:Q21198342 wd:Q1004 wd:Q581714 }
    OPTIONAL { ?w wdt:P577 ?date }
  } LIMIT 600`;
  const res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, { headers: { ...UA, accept: "application/sparql-results+json" } }).catch(() => null);
  if (!res?.ok) return [];
  const rows = (await res.json()).results?.bindings ?? [];
  const seen = new Map();
  for (const b of rows) {
    const w = b.w.value.split("/").pop();
    const role = MADE_ROLES[b.role.value.split("/").pop()] ?? "made";
    const year = b.date?.value ? Number(b.date.value.slice(0, 4)) : null;
    if (!seen.has(w)) seen.set(w, { qid: w, role, year });
  }
  // Their own work first; production and composing credits on other people's records come after.
  const order = ["performer", "author", "director", "creator", "developer", "screenwriter", "composer", "producer"];
  for (const b of rows) {
    const w = seen.get(b.w.value.split("/").pop());
    const role = MADE_ROLES[b.role.value.split("/").pop()];
    if (w && order.indexOf(role) < order.indexOf(w.role)) w.role = role;
  }
  const all = [...seen.values()].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role) || (a.year ?? 9999) - (b.year ?? 9999));
  const own = all.filter((w) => !["producer", "composer"].includes(w.role));
  return [...own, ...all.filter((w) => !own.includes(w)).slice(0, 10)].slice(0, limit);
}

// Labels, descriptions, classes and years for a batch of Wikidata ids that may have no linked
// sentence, such as a parent or a school from the facts above.
// How widely known something is: the number of Wikipedia editions with an article on it.
export async function fameOf(qids) {
  const out = new Map();
  for (let i = 0; i < qids.length; i += 50) {
    const r = await get(WD, { action: "wbgetentities", ids: qids.slice(i, i + 50).join("|"), props: "sitelinks" });
    for (const [id, e] of Object.entries(r.entities ?? {})) out.set(id, Object.keys(e.sitelinks ?? {}).length);
  }
  return out;
}

export async function describe(qids) {
  const out = new Map();
  const ids = [...new Set(qids)];
  const batches = [];
  for (let i = 0; i < ids.length; i += 50) batches.push(ids.slice(i, i + 50));
  // A few batches at a time: one by one, a long article's links take most of a minute.
  const answers = [];
  for (let i = 0; i < batches.length; i += 3)
    answers.push(...(await Promise.all(batches.slice(i, i + 3).map((b) => get(WD, { action: "wbgetentities", ids: b.join("|"), props: "labels|descriptions|claims|sitelinks", languages: "en" })))));
  for (const r of answers) {
    for (const [id, e] of Object.entries(r.entities ?? {})) {
      const c = e.claims ?? {};
      // Something with neither an English article nor an English name can't be shown or opened.
      const title = e.sitelinks?.enwiki?.title ?? e.labels?.en?.value ?? null;
      if (!title) continue;
      out.set(id, {
        qid: id,
        title,
        english: Boolean(e.sitelinks?.enwiki),
        fame: Object.keys(e.sitelinks ?? {}).length,
        description: e.descriptions?.en?.value ?? "",
        instanceOf: (c.P31 ?? []).map((x) => x.mainsnak?.datavalue?.value?.id).filter(Boolean),
        year: yearOf(c),
      });
    }
  }
  return out;
}

// Wikipedia's own search, for titles the map hasn't reached yet. Only pages with a Wikidata item
// can join the graph, so the rest are dropped.
export async function lookup(q, limit = 5) {
  const r = await get(API, { action: "query", generator: "search", gsrsearch: q, gsrlimit: String(limit), prop: "pageprops|description", ppprop: "wikibase_item" });
  return (r.query?.pages ?? [])
    .sort((a, b) => a.index - b.index)
    .filter((p) => p.pageprops?.wikibase_item && !/^List of /.test(p.title) && !/disambiguation/i.test(p.description ?? ""))
    .map((p) => ({ qid: p.pageprops.wikibase_item, title: p.title, description: p.description ?? "" }));
}
