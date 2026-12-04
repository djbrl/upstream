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
function sentencesOf(el) {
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
  const boundary = /(?<=[.!?]["”’)]?)\s+(?=[A-Z“"(])/g;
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
    .filter((s) => s.text.length > 20);
}

export async function article(title) {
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
  root.querySelectorAll("table, style, .mw-references-wrap, .reflist, .navbox, .hatnote, .mw-editsection, figure, .thumb").forEach((n) => n.remove());
  let section = "Lead";
  const sentences = [];
  for (const el of root.querySelectorAll("h2, h3, h4, p, li")) {
    if (/^H\d$/.test(el.tagName)) {
      section = el.text.trim();
      continue;
    }
    if (/^(References|Notes|External links|Further reading|See also|Bibliography|Sources|Citations|Track listing|Personnel|Cast)/i.test(section)) continue;
    if (el.tagName === "LI" && el.closest("p")) continue;
    for (const s of sentencesOf(el)) if (INFLUENCE.test(s.text) && s.links.length) sentences.push({ section, ...s });
  }
  return { title: canonical, sentences };
}

// Wikidata ids, short descriptions and the "instance of" class for every linked article.
export async function resolve(titles) {
  const map = new Map();
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const q = await get(API, { action: "query", titles: batch.join("|"), prop: "pageprops|description", ppprop: "wikibase_item", redirects: "1" });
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

export async function classes(qids) {
  const out = new Map();
  const ids = [...new Set(qids)];
  for (let i = 0; i < ids.length; i += 50) {
    const r = await get(WD, { action: "wbgetentities", ids: ids.slice(i, i + 50).join("|"), props: "claims", languages: "en" });
    for (const [id, e] of Object.entries(r.entities ?? {})) {
      const c = e.claims ?? {};
      const pick = (p) => (c[p] ?? []).map((x) => x.mainsnak?.datavalue?.value?.id).filter(Boolean);
      const year = (c.P577 ?? c.P571 ?? c.P580 ?? [])[0]?.mainsnak?.datavalue?.value?.time?.slice(1, 5);
      out.set(id, {
        instanceOf: pick("P31"),
        year: year ? Number(year) : null,
        credits: {
          director: pick("P57"),
          screenwriter: pick("P58"),
          composer: pick("P86"),
          developer: pick("P178"),
          performer: pick("P175"),
          creator: pick("P170"),
          author: pick("P50"),
          designer: pick("P287"),
        },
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
  return { work: { ...entity(a.title), medium, credits: info.get(self?.qid)?.credits ?? {} }, sentences };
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
