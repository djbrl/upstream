// Pages that read like articles: a motif and its lineage, every theme, and what someone's picks
// add up to.
import { h, svg, fill, bars, tone, api, art, postersFor, showQuote, showNote, hideQuote, swap, app, state, navigate, link, motifTag } from "./core.js";
import { BRAND, HOW, name, meta, slug, paths, yearText, bare } from "./text.js";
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
  h("button", { class: "card", style: tone(x.kind), onclick: () => navigate(paths.work(x.qid)) }, art("thumb", x), h("span", {}, h("strong", {}, name(x.title)), sub ? h("small", {}, sub) : null, quote ? h("q", {}, bare(quote)) : null));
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
  const sheet = tasteSheet();
  const r = await api(`/api/taste?q=${qids.join(",")}`).catch(() => null);
  if (token !== state.pageToken) return;
  document.body.classList.remove("busy");
  if (!r?.picks) return fill(sheet, h("h1", {}, "Pick a few works first"));
  document.title = `Your rabbit hole · ${BRAND}`;
  walked({ key: "taste", taste: qids.join(","), title: "Your picks" }, fresh || !trail.length);
  tastePage(sheet, r);
}

const tasteSheet = () => {
  const sheet = sheetFor(h("div", { class: "fy-hero", "aria-hidden": "true" }, h("div", { class: "fy-from" }, h("span", { class: "poster sk" }), h("span", { class: "poster sk" })), h("i", { class: "fy-arrow" }), h("span", { class: "poster big sk" })), h("h2", {}, ""), ghostCards(6));
  sheet.classList.add("taste");
  return sheet;
};

// Everything you've loved, read together: what it keeps coming back to and where to go next.
export async function openYou(fresh = false) {
  leaveGraph();
  const token = ++state.pageToken;
  const sheet = tasteSheet();
  const loved = await api("/api/likes").catch(() => []);
  const qids = (Array.isArray(loved) ? loved : []).map((x) => x.qid).slice(-24);
  const r = qids.length ? await api(`/api/taste?q=${qids.join(",")}`).catch(() => null) : null;
  if (token !== state.pageToken) return;
  document.body.classList.remove("busy");
  document.title = `For you · ${BRAND}`;
  walked({ key: "you", you: true, title: "For you" }, fresh || !trail.length);
  if (!r?.picks) return fill(sheet, h("p", { class: "lede empty" }, "Press ♥ on anything you like, and this page turns it into recommendations."));
  tastePage(sheet, r, "Loved");
}

// One shelf per medium, in the order a person would scan them.
const SHELVES = [["film", "Films"], ["series", "Series"], ["game", "Games"], ["album", "Music"], ["book", "Books"], ["comic", "Comics"]];
const shelfOf = (k) => (k === "song" || k === "band" ? "album" : k);

// Leads with one recommendation drawn from two or more of your picks, then a shelf per medium,
// then the themes behind it all, then what it was worked out from.
function tastePage(sheet, r, pickedTitle = "Your picks") {
  const byQid = new Map(r.picks.map((p) => [p.qid, p]));
  postersFor([...r.picks, ...r.recs].map((x) => x.qid));
  const go = (x) => () => navigate(paths.work(x.qid));
  const why = (x) => {
    const r0 = x.reasons[0];
    const said = r0 && { drew: () => `It drew on ${name(r0.from)}`, root: () => `${name(r0.from)} drew on it`, hands: () => `${name(r0.via)} worked on both`, kin: () => `It shares ${name(r0.via)} with ${name(r0.from)}` }[r0.why];
    if (said) return said();
    const m = x.motifs.filter((m) => m.from?.length).slice(0, 2);
    return m.length ? `Also about ${m.map((y) => y.name).join(" and ")}` : null;
  };
  const top = r.recs.slice(0, 8).find((x) => x.because.length >= 2) ?? r.recs[0];
  const from = (top?.because ?? []).map((q) => byQid.get(q)).filter(Boolean).slice(0, 3);
  const hero = top
    ? h(
        "section",
        { class: "fy-hero" },
        h("div", { class: "fy-from" }, h("small", {}, "You like"), h("div", { class: "fy-stack" }, from.map((p) => h("button", { class: "fy-src", style: tone(p.kind), onclick: go(p), title: name(p.title) }, art("poster", p, name(p.title)), h("span", {}, name(p.title)))))),
        h("i", { class: "fy-arrow", "aria-hidden": "true" }),
        h("button", { class: "fy-to", style: tone(top.kind), onclick: go(top) }, art("poster big", top, name(top.title)), h("span", { class: "fy-meta" }, h("small", {}, "Try"), h("strong", {}, name(top.title)), h("span", { class: "kind" }, h("i"), meta(top)), why(top) ? h("span", { class: "why" }, why(top)) : null)),
      )
    : null;
  const card = (x) => {
    const src = byQid.get(x.because[0]);
    return h("button", { class: "rcard", style: tone(x.kind), onclick: go(x) }, art("poster", x, name(x.title)), h("strong", {}, name(x.title)), src ? h("small", {}, `Like ${name(src.title)}`) : h("small", {}, meta(x)));
  };
  const rest = r.recs.filter((x) => x !== top);
  const shelves = SHELVES.map(([k, label]) => [label, rest.filter((x) => shelfOf(x.kind) === k).slice(0, 12)]).filter(([, list]) => list.length);
  fill(
    sheet,
    hero,
    shelves.flatMap(([label, list]) => [h("h2", {}, label), h("div", { class: "shelf" }, list.map(card))]),
    r.themes.length
      ? [
          h("h2", {}, "What you keep coming back to"),
          h("div", { class: "fy-themes" }, r.themes.map((t) => h("button", { class: "fy-theme", onclick: () => navigate(paths.themes(t.id)) }, h("strong", {}, t.name), h("span", {}, t.motifs.slice(0, 3).map((m) => m.name).join(" · "))))),
        ]
      : null,
    h("h2", {}, pickedTitle),
    h("div", { class: "picks" }, r.picks.map((p) => h("button", { class: "step", style: tone(p.kind), onclick: go(p) }, art("dot", p, ""), name(p.title)))),
  );
}

export const twinCard = (t) => {
  const side = (x) => h("button", { class: "side", style: tone(x.kind), onclick: () => navigate(paths.work(x.qid)) }, art("thumb", x), h("span", {}, h("strong", {}, name(x.title)), h("small", {}, meta(x))));
  return h("div", { class: "twin" }, h("div", { class: "pair" }, side(t.a), h("span", { class: "and", "aria-hidden": "true" }, "⇄"), side(t.b)), h("div", { class: "tags" }, t.motifs.map((n) => h("button", { class: "tag", onclick: () => navigate(paths.motif(slug(n))) }, n))));
};

// Every theme as a bubble sized by how much explores it. Opening one puts it in the middle with
// the works that explore it most around it, the way a work's map does.
export async function openThemes(anchor, fresh = false) {
  leaveGraph();
  const token = ++state.pageToken;
  const focus = anchor && anchor !== "all" ? anchor : null;
  const map = h("div", { class: "tmap" });
  const sheet = sheetFor(map);
  sheet.classList.add("themes-page");
  const [r, works] = await Promise.all([api("/api/themes").catch(() => null), focus ? api(`/api/theme/${encodeURIComponent(focus)}`).catch(() => null) : null]);
  if (token !== state.pageToken) return;
  document.body.classList.remove("busy");
  if (!r) return;
  const themes = r.themes.filter((t) => t.id !== "unsorted");
  const t = focus && themes.find((x) => x.id === focus);
  document.title = `${t ? t.name : "Themes"} · ${BRAND}`;
  walked({ key: "t", t: focus ?? "all", title: t ? t.name : "Themes" }, fresh || !trail.length);
  postersFor([...themes.flatMap((x) => x.top), ...(works?.works ?? [])].map((x) => x.qid));
  if (t && works) ring(map, t, works.works);
  else bubbles(map, themes);
  fill(sheet, map, t ? h("div", { class: "tags tmotifs" }, t.motifs.slice(0, 14).map((m) => motifTag(m))) : null, !t && r.twins.length ? [h("h2", {}, "Unlikely twins"), h("div", { class: "twins" }, r.twins.map(twinCard))] : null);
}

let refit = null;
addEventListener("resize", () => refit?.());

function bubbles(map, themes) {
  const most = Math.max(...themes.map((t) => t.works));
  // Wide on a screen, tall on a phone, so the bubbles stay big enough to read.
  const wide = innerWidth > 760;
  const [sx, sy, px, py] = wide ? [1.8, 1, 0.993, 0.97] : [1, 1.8, 0.97, 0.993];
  const nodes = themes.map((t, i) => {
    const r = 40 + 56 * Math.sqrt(t.works / most);
    const a = i * 2.39996, d = 30 * Math.sqrt(i);
    return { t, r, x: Math.cos(a) * d * sx, y: Math.sin(a) * d * sy };
  });
  // Push overlapping bubbles apart and draw them inwards, harder across the short side, until they
  // settle.
  for (let k = 0; k < 400; k++) {
    for (const n of nodes) (n.x *= px), (n.y *= py);
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy) || 1, gap = a.r + b.r + 10 - dist;
        if (gap > 0) {
          const ux = (dx / dist) * gap * 0.5, uy = (dy / dist) * gap * 0.5;
          a.x -= ux, a.y -= uy, b.x += ux, b.y += uy;
        }
      }
  }
  const minX = Math.min(...nodes.map((n) => n.x - n.r)), maxX = Math.max(...nodes.map((n) => n.x + n.r));
  const minY = Math.min(...nodes.map((n) => n.y - n.r)), maxY = Math.max(...nodes.map((n) => n.y + n.r));
  const inner = h("div", { class: "tmap-in", style: `width:${maxX - minX}px;height:${maxY - minY}px` });
  for (const n of nodes) {
    const size = 2 * n.r;
    const pics = n.r > 56 ? h("span", { class: "tpics" }, n.t.top.map((w) => art("disc", w, ""))) : null;
    inner.append(h("button", { class: "bubble", style: `left:${n.x - n.r - minX}px;top:${n.y - n.r - minY}px;width:${size}px;height:${size}px`, onclick: () => navigate(paths.themes(n.t.id)) }, pics, h("strong", {}, n.t.name)));
  }
  map.replaceChildren(inner);
  // Fit the cluster to the page's width; height follows.
  const fit = () => {
    if (!map.isConnected) return;
    const s = Math.min(1, map.clientWidth / (maxX - minX));
    inner.style.transform = `translateX(${(map.clientWidth - (maxX - minX) * s) / 2}px) scale(${s})`;
    map.style.height = `${(maxY - minY) * s}px`;
  };
  requestAnimationFrame((refit = fit));
}

function ring(map, t, works) {
  const R = 290;
  const box = 2 * R + 160;
  const inner = h("div", { class: "tmap-in ring", style: `width:${box}px;height:${box}px` });
  inner.append(h("button", { class: "hole", style: `left:${box / 2}px;top:${box / 2}px`, title: "Every theme", onclick: () => navigate(paths.themes()) }, h("i"), h("span", { class: "label" }, t.name)));
  works = works.slice(0, 12);
  works.forEach((w, i) => {
    const a = (i / works.length) * 2 * Math.PI - Math.PI / 2;
    const el = h("button", { class: "tw", style: `${tone(w.kind)};left:${box / 2 + Math.cos(a) * R}px;top:${box / 2 + Math.sin(a) * R}px;animation-delay:${i * 25}ms`, onclick: () => navigate(paths.work(w.qid)), title: w.motifs.join(", ") }, art("disc", w), h("span", { class: "label" }, name(w.title)), h("span", { class: "yr" }, w.motifs[0]));
    inner.append(el);
  });
  map.replaceChildren(inner);
  const fit = () => {
    if (!map.isConnected) return;
    const s = Math.min(1, map.clientWidth / box);
    inner.style.transform = `translateX(${(map.clientWidth - box * s) / 2}px) scale(${s})`;
    map.style.height = `${box * s}px`;
  };
  requestAnimationFrame((refit = fit));
}
