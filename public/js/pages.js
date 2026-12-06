// Pages that read like articles: a motif and its lineage, every theme, and what someone's picks
// add up to.
import { h, svg, fill, bars, tone, api, art, postersFor, showQuote, showNote, hideQuote, swap, app, state, navigate, link, motifTag } from "./core.js";
import { BRAND, HOW, name, meta, slug, paths, yearText, tieWord } from "./text.js";
import { trail, walked } from "./trail.js";
import { leaveGraph } from "./graph.js";

export function sheetFor(...kids) {
  const sheet = h("section", { class: "sheet" }, kids);
  swap(() => {
    document.body.className = "page busy";
    app.replaceChildren(sheet);
    scrollTo(0, 0);
  });
  return sheet;
}
const card = (x, sub, quote) =>
  h("button", { class: "card", style: tone(x.kind), onclick: () => navigate(paths.work(x.qid)) }, art("thumb", x), h("span", {}, h("strong", {}, name(x.title)), sub ? h("small", {}, sub) : null, quote ? h("q", {}, quote) : null));
const ghostCards = (n) => h("div", { class: "cards" }, Array.from({ length: n }, () => h("div", { class: "card", "aria-hidden": "true" }, h("span", { class: "thumb sk" }), h("span", { class: "grow" }, bars(70, 40, 100, 90)))));

// A motif's works laid out by year, with the influence links between them: its lineage.
function timeline(r) {
  const works = r.works.filter((w) => w.year);
  if (works.length < 2) return null;
  const years = works.map((w) => w.year);
  const min = Math.min(...years), max = Math.max(...years);
  const W = Math.max(Math.min(innerWidth, 1180) - 48, Math.ceil(works.length / 4) * 150);
  // Half calendar, half order: most works on a motif are recent, and a pure calendar would pile
  // them up at the right edge, past the screen.
  const ys = [...new Set(years)].sort((a, b) => a - b);
  const rank = (y) => {
    if (ys.length < 2) return 0;
    const i = ys.findIndex((v) => v >= y);
    if (i < 0) return 1;
    if (i === 0) return 0;
    return (i - 1 + (y - ys[i - 1]) / Math.max(1, ys[i] - ys[i - 1])) / (ys.length - 1);
  };
  const sx = (y) => 56 + (((y - min) / Math.max(1, max - min)) * 0.4 + rank(y) * 0.6) * (W - 112);
  const lanes = [];
  const pos = new Map();
  for (const w of [...works].sort((a, b) => a.year - b.year)) {
    let x = sx(w.year);
    let lane = lanes.findIndex((l) => l + 112 <= x);
    if (lane < 0 && lanes.length < 4) lane = lanes.length;
    if (lane < 0) (lane = lanes.indexOf(Math.min(...lanes))), (x = lanes[lane] + 112);
    lanes[lane] = x;
    pos.set(w.qid, { x, y: 44 + lane * 124, w });
  }
  const width = Math.max(...[...pos.values()].map((p) => p.x)) + 64;
  const base = lanes.length * 124 + 24;
  const box = h("div", { class: "mline", style: `width: ${width}px; height: ${base + 30}px` });
  const lines = svg("svg", { width, height: base + 30 });
  const axis = svg("g", { class: "axis" });
  axis.append(svg("line", { x1: 0, x2: width, y1: base, y2: base }));
  const step = max - min > 120 ? 50 : max - min > 40 ? 10 : 5;
  for (let t = Math.ceil(min / step) * step, last = -Infinity; t <= max; t += step) {
    // Sparse early decades sit close together on this scale; their labels skip rather than overlap.
    if (sx(t) - last < 44) continue;
    last = sx(t);
    const label = svg("text", { x: sx(t), y: base + 18, "text-anchor": "middle" });
    label.textContent = String(t);
    axis.append(svg("line", { x1: sx(t), x2: sx(t), y1: base - 4, y2: base + 4 }), label);
  }
  lines.append(axis);
  const drawn = [];
  for (const e of r.lineage) {
    const a = pos.get(e.old), b = pos.get(e.young);
    if (!a || !b) continue;
    const mid = (a.x + b.x) / 2;
    const d = `M${a.x},${a.y} C${mid},${a.y} ${mid},${b.y} ${b.x},${b.y}`;
    const path = svg("path", { d, class: `edge${e.how === "VIA" ? " via" : ""}` });
    const hit = svg("path", { d, class: "hitline" });
    const line = e.how === "VIA" ? `${name(b.w.title)} → ${name(e.via)} → ${name(a.w.title)}` : `${name(b.w.title)} ${HOW[e.how] ?? "drew on"} ${name(a.w.title)}`;
    hit.addEventListener("mousemove", (ev) => (e.quote ? showQuote(ev, e.quote, line) : showNote(ev, line)));
    hit.addEventListener("mouseleave", hideQuote);
    drawn.push({ path, a: e.old, b: e.young });
    lines.append(path, hit);
  }
  box.append(lines);
  for (const { x, y, w } of pos.values()) {
    const el = h(
      "button",
      { class: "node", style: `${tone(w.kind)}; transform: translate(${x - 52}px, ${y - 28}px)`, onclick: () => navigate(paths.work(w.qid)) },
      art("disc", w),
      h("span", { class: "label" }, name(w.title)),
      h("span", { class: "yr" }, yearText(w.year)),
    );
    el.addEventListener("mouseenter", () => drawn.forEach((p) => p.path.classList.toggle("on", p.a === w.qid || p.b === w.qid)));
    el.addEventListener("mouseleave", () => drawn.forEach((p) => p.path.classList.remove("on")));
    box.append(el);
  }
  return h("div", { class: "mline-wrap" }, box);
}

export async function openMotif(id, fresh = false) {
  leaveGraph();
  const token = ++state.pageToken;
  const sheet = sheetFor(h("span", { class: "sk line", style: "width: 120px" }), h("span", { class: "sk line big", style: "width: 46%; height: 64px" }), bars(52, 34), h("h2", {}, ""), ghostCards(6));
  const r = await api(`/api/motif/${encodeURIComponent(id)}`).catch(() => null);
  if (token !== state.pageToken) return;
  document.body.classList.remove("busy");
  if (!r?.motif) return fill(sheet, h("h1", {}, "Nothing here yet"));
  const m = r.motif;
  document.title = `${m.name} · ${BRAND}`;
  walked({ key: `m:${m.id}`, m: m.id, title: m.name }, fresh || !trail.length);
  postersFor([...r.works, ...r.people].map((x) => x.qid));
  fill(
    sheet,
    m.themeName ? h("button", { class: "kicker", onclick: () => navigate(paths.themes(m.theme)) }, `${m.themeName} ›`) : h("span", { class: "kicker" }, "Motif"),
    h("h1", {}, m.name),
    m.blurb ? h("p", { class: "sub" }, m.blurb) : null,
    timeline(r),
    r.people.length ? [h("h2", {}, "Keeps coming back to it"), h("div", { class: "cards" }, r.people.map((p) => card(p, p.through?.length ? `in ${p.through.map(name).join(", ")}` : meta(p))))] : null,
    h("h2", {}, "In their words"),
    h("div", { class: "cards" }, r.works.map((w) => card(w, meta(w), w.quote))),
    r.related.length ? [h("h2", {}, "Often alongside"), h("div", { class: "tags" }, r.related.map((x) => motifTag(x)))] : null,
  );
}

// What someone's favourites add up to: the motifs they keep coming back to, where to go next
// and why, the themes to explore, and where their picks meet.
export async function openTaste(qids, fresh = false) {
  qids = qids.filter((q) => /^Q\d+$/.test(q)).slice(0, 12);
  leaveGraph();
  const token = ++state.pageToken;
  const sheet = tasteSheet("Your rabbit hole");
  const r = await api(`/api/taste?q=${qids.join(",")}`).catch(() => null);
  if (token !== state.pageToken) return;
  document.body.classList.remove("busy");
  if (!r?.picks) return fill(sheet, h("h1", {}, "Pick a few works first"));
  document.title = `Your rabbit hole · ${BRAND}`;
  walked({ key: "taste", taste: qids.join(","), title: "Your picks" }, fresh || !trail.length);
  tastePage(sheet, r, "Your rabbit hole");
}

const tasteSheet = (kicker) => {
  const sheet = sheetFor(h("span", { class: "kicker" }, kicker), h("span", { class: "sk line big", style: "width: 70%; height: 64px" }), h("span", { class: "sk line big", style: "width: 40%; height: 64px" }), h("h2", {}, ""), ghostCards(6));
  sheet.classList.add("taste");
  return sheet;
};

// Everything you've loved, read together: what it keeps coming back to and where to go next.
export async function openYou(fresh = false) {
  leaveGraph();
  const token = ++state.pageToken;
  const sheet = tasteSheet("For you");
  const loved = await api("/api/likes").catch(() => []);
  const qids = (Array.isArray(loved) ? loved : []).map((x) => x.qid).slice(-24);
  const r = qids.length ? await api(`/api/taste?q=${qids.join(",")}`).catch(() => null) : null;
  if (token !== state.pageToken) return;
  document.body.classList.remove("busy");
  document.title = `For you · ${BRAND}`;
  walked({ key: "you", you: true, title: "For you" }, fresh || !trail.length);
  if (!r?.picks) return fill(sheet, h("span", { class: "kicker" }, "For you"), h("h1", {}, "Nothing loved yet."), h("p", { class: "lede" }, "Press ♥ on what you like, and this page reads it all together."));
  tastePage(sheet, r, "For you", "Loved");
}

function tastePage(sheet, r, kicker, pickedTitle = null) {
  const titles = new Map(r.picks.map((p) => [p.qid, name(p.title)]));
  postersFor([...r.picks, ...r.recs].map((x) => x.qid));
  // The headline names what several picks share; one pick's motif only fills a gap.
  const shared = r.motifs.filter((m) => m.from.length > 1);
  const lead = (shared.length >= 2 ? shared : [...shared, ...r.motifs.filter((m) => m.from.length === 1)]).slice(0, 3);
  const words = lead.flatMap((m, i) => [i ? (i === lead.length - 1 ? " and " : ", ") : null, h("em", {}, m.name)]);
  const why = (x) => {
    const parts = [];
    // Only motifs the named pick really shares, so "like Minecraft" never vouches for organized crime.
    const m = x.motifs.filter((m) => m.from?.length);
    const src = m[0]?.from[0];
    const same = m.filter((y) => y.from.includes(src)).slice(0, 2);
    if (same.length) parts.push(`About ${same.map((y) => y.name).join(" and ")}, like ${titles.get(src) ?? "your picks"}`);
    const r0 = x.reasons[0];
    const said = { drew: () => `Drew on ${name(r0.from)}`, root: () => `${name(r0.from)} drew on it`, hands: () => `${name(r0.via)} worked on it and ${name(r0.from)}`, kin: () => `Shares ${name(r0.via)} with ${name(r0.from)}` };
    if (r0 && said[r0.why]) parts.push(said[r0.why]());
    return parts.filter(Boolean).join(" · ");
  };
  const rec = (x) => h("button", { class: "card", style: tone(x.kind), onclick: () => navigate(paths.work(x.qid)) }, art("thumb", x), h("span", {}, h("strong", {}, name(x.title)), h("small", {}, meta(x)), h("span", { class: "why" }, why(x))));
  const step = (n) => h("button", { onclick: () => navigate(paths.work(n.qid)) }, name(n.title));
  fill(
    sheet,
    h("span", { class: "kicker" }, kicker),
    h("h1", {}, lead.length ? ["You keep coming back to ", ...words, "."] : "Here's where to start."),
    pickedTitle ? h("h2", {}, pickedTitle) : null,
    h("div", { class: "picks" }, r.picks.map((p) => h("button", { class: "step", style: tone(p.kind), onclick: () => navigate(paths.work(p.qid)) }, art("dot", p, ""), name(p.title)))),
    h("h2", {}, "Start here"),
    h("div", { class: "cards" }, r.recs.map(rec)),
    r.themes.length
      ? [h("h2", {}, "Themes to explore"), h("div", { class: "themes" }, r.themes.map((t) => h("section", { class: "theme" }, h("h3", {}, h("button", { onclick: () => navigate(paths.themes(t.id)) }, t.name)), t.blurb ? h("p", {}, t.blurb) : null, h("div", { class: "tags" }, t.motifs.map((m, i) => {
          const el = motifTag({ id: m.id, name: m.name });
          if (m.n > 1 || i === 0) el.classList.add("big");
          return el;
        })))))]
      : null,
    r.meet.length
      ? [h("h2", {}, pickedTitle ? "Where your loves meet" : "Where your picks meet"), h("div", { class: "meet" }, r.meet.map((x) => h("div", { class: "duo" }, step(x.a), "⇄", step(x.b), x.shared.length ? h("small", {}, `both about ${x.shared.map((m) => m.name).join(", ")}`) : null, x.path ? h("span", { class: "path" }, x.path.flatMap((n, i) => [i ? " › " : null, step(n)])) : null)))]
      : null,
    h("p", {}, link(paths.themes(), { class: "act" }, "Every theme →")),
  );
}

export const twinCard = (t) => {
  const side = (x) => h("button", { class: "side", style: tone(x.kind), onclick: () => navigate(paths.work(x.qid)) }, art("thumb", x), h("span", {}, h("strong", {}, name(x.title)), h("small", {}, meta(x))));
  return h("div", { class: "twin" }, h("div", { class: "pair" }, side(t.a), h("span", { class: "and", "aria-hidden": "true" }, "⇄"), side(t.b)), h("div", { class: "tags" }, t.motifs.map((n) => h("button", { class: "tag", onclick: () => navigate(paths.motif(slug(n))) }, n))));
};

// The bird's-eye view: every theme and its motifs, the unlikeliest pairs, and the motifs that
// keep turning up together.
export async function openThemes(anchor, fresh = false) {
  leaveGraph();
  const token = ++state.pageToken;
  const sheet = sheetFor(h("span", { class: "kicker" }, "Bird's-eye"), h("h1", {}, "What it's all about"), h("div", { class: "themes" }, [0, 1, 2, 3, 4, 5].map(() => h("div", { class: "theme", "aria-hidden": "true" }, h("span", { class: "sk line big", style: "width: 50%" }), bars(90, 60), h("div", { class: "tags" }, [0, 1, 2, 3].map(() => h("span", { class: "tag sk" })))))));
  const r = await api("/api/themes").catch(() => null);
  if (token !== state.pageToken) return;
  document.body.classList.remove("busy");
  document.title = `Themes · ${BRAND}`;
  walked({ key: "t", t: "all", title: "Themes" }, fresh || !trail.length);
  if (!r) return;
  postersFor(r.twins.flatMap((t) => [t.a.qid, t.b.qid]));
  fill(
    sheet,
    h("span", { class: "kicker" }, "Bird's-eye"),
    h("h1", {}, "What it's all about"),
    h(
      "div",
      { class: "themes" },
      r.themes.map((t) =>
        h("section", { class: "theme", id: `theme-${t.id}` }, h("h3", {}, t.name), t.blurb ? h("p", {}, t.blurb) : null, h("div", { class: "tags" }, t.motifs.slice(0, 18).map((m, i) => {
          const el = motifTag(m);
          if (i < 3) el.classList.add("big");
          return el;
        }))),
      ),
    ),
    r.twins.length ? [h("h2", {}, "Unlikely twins"), h("div", { class: "twins" }, r.twins.map(twinCard))] : null,
    r.clusters.length
      ? [h("h2", {}, "Travel together"), h("div", { class: "pairs" }, r.clusters.map((c) => h("div", { class: "duo" }, h("button", { onclick: () => navigate(paths.motif(c.a)) }, c.aName), "+", h("button", { onclick: () => navigate(paths.motif(c.b)) }, c.bName), h("small", {}, `${c.n} works`))))]
      : null,
  );
  const el = anchor && anchor !== "all" ? document.getElementById(`theme-${anchor}`) : null;
  if (el) el.classList.add("hl"), requestAnimationFrame(() => el.scrollIntoView({ block: "start" }));
}

// "How are these two connected?": two works far apart on the map, asked as a question first, then
// the shortest chain of quoted influence between them, one step at a time.
const VERB = { INSPIRED_BY: ["drew on", "inspired"], ADAPTS: ["adapts", "was adapted into"], SUCCEEDS: ["follows", "was followed by"], REFERENCES: ["references", "is referenced in"], CREDITS: ["worked on", "was made by"] };
const verbOf = (hop, left) => {
  const out = hop.from === left.qid;
  return VERB[hop.how]?.[out ? 0 : 1] ?? tieWord({ how: hop.how, label: hop.label, out });
};
let pairList = null;
const pairKey = (p) => `${p.a.qid}-${p.b.qid}`;
async function nextPair(skip) {
  pairList ??= await api("/api/pairs").catch(() => []);
  let seen = [];
  try {
    seen = JSON.parse(sessionStorage.getItem("pairs") ?? "[]");
  } catch {}
  const pick = pairList.find((p) => !seen.includes(pairKey(p)) && pairKey(p) !== skip) ?? pairList.find((p) => pairKey(p) !== skip) ?? null;
  if (pick) {
    try {
      sessionStorage.setItem("pairs", JSON.stringify([...seen.filter((k) => k !== pairKey(pick)), pairKey(pick)].slice(-pairList.length + 1)));
    } catch {}
  }
  return pick;
}

export async function openPath(a, b, fresh = false) {
  leaveGraph();
  const token = ++state.pageToken;
  const kicker = () => h("span", { class: "kicker" }, "Connections");
  const sheet = sheetFor(kicker(), h("h1", {}, bars(80, 50)), h("div", { class: "ends" }, ghostCards(2)));
  if (!a || !b) {
    const p = await nextPair();
    if (token !== state.pageToken) return;
    if (!p) return document.body.classList.remove("busy"), fill(sheet, kicker(), h("h1", {}, "Nothing to connect yet."));
    history.replaceState({}, "", paths.path(p.a.qid, p.b.qid));
    [a, b] = [p.a.qid, p.b.qid];
  }
  const r = await api(`/api/path?a=${a}&b=${b}`).catch(() => null);
  if (token !== state.pageToken) return;
  document.body.classList.remove("busy");
  if (!r?.a || !r?.b) return fill(sheet, kicker(), h("h1", {}, "Those two aren't on the map."));
  const [A, B] = [name(r.a.title), name(r.b.title)];
  document.title = `${A} and ${B} · ${BRAND}`;
  walked({ key: `p:${a}-${b}`, path: [a, b], title: `${A} ↔ ${B}` }, fresh || !trail.length);
  const nodes = r.path?.nodes ?? [r.a, r.b];
  postersFor(nodes.map((n) => n.qid));
  const another = h("button", { class: "act", onclick: async () => {
    const p = await nextPair(`${a}-${b}`);
    if (p) navigate(paths.path(p.a.qid, p.b.qid));
  } }, "Another pair");
  const end = (x) => card(x, meta(x));
  if (!r.path) return fill(sheet, kicker(), h("h1", {}, ["How are ", h("em", {}, A), " and ", h("em", {}, B), " connected?"]), h("div", { class: "ends" }, end(r.a), end(r.b)), h("p", { class: "lede" }, "No route between these two yet."), h("div", { class: "acts" }, another));
  // Each stop is a door into its map; each step between two stops is the sentence that proves it.
  const stop = (n, i) => h("li", { class: "stop", style: `${tone(n.kind)}; --i: ${i * 2}` }, h("button", { onclick: () => navigate(paths.work(n.qid)) }, art("dot", n, ""), h("span", {}, h("strong", {}, name(n.title)), h("small", {}, meta(n)))));
  const hop = (x, i) => h("li", { class: "hop", style: `--i: ${i * 2 + 1}` }, h("span", { class: "verb" }, `${name(nodes[i].title)} ${verbOf(x, nodes[i])} ${name(nodes[i + 1].title)}`), x.quote ? h("q", {}, x.quote) : null);
  const route = h("ol", { class: "route" }, nodes.flatMap((n, i) => [stop(n, i), i < r.path.hops.length ? hop(r.path.hops[i], i) : null]));
  const code = h("details", { class: "cypher" }, h("summary", {}, "Show the Cypher"), h("pre", {}, h("code", {}, `${r.path.cypher}\n\n// $a = "${a}" (${A}), $b = "${b}" (${B})`)));
  const steps = r.path.hops.length;
  const show = h("button", { class: "act main", onclick: () => {
    show.replaceWith(h("p", { class: "lede" }, `${steps} step${steps === 1 ? "" : "s"}, each one quoted from Wikipedia.`));
    sheet.querySelector(".ends").replaceWith(route);
    tail.prepend(code);
  } }, "Show me");
  const tail = h("div", { class: "acts" }, another);
  fill(sheet, kicker(), h("h1", {}, ["How are ", h("em", {}, A), " and ", h("em", {}, B), " connected?"]), h("div", { class: "ends" }, end(r.a), h("span", { class: "gap", "aria-hidden": "true" }, "?"), end(r.b)), h("div", { class: "acts" }, show), tail);
}
