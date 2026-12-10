// The map: one work in the middle, what it drew on to the left, what it led to on the right, the
// people behind it above, and a panel with everything about whichever work is picked.
import { h, svg, fill, bars, tone, api, art, posters, postersFor, showQuote, showNote, hideQuote, swap, app, touch, state, navigate, motifTag } from "./core.js";
import { BRAND, KIND, yearText, HOW, HOW_BACK, TIE, WORKISH, tieWord, name, meta, short, knownFor, paths, bare } from "./text.js";
import { trail, walked, workStep, has } from "./trail.js";
import { bookmarkButton } from "./keep.js";

const G = { view: null, stage: null, lines: null, els: new Map(), centre: null, pan: { x: 0, y: 0 }, room: null, layout: null, picked: null, panel: null, reading: null, openToken: 0, pickToken: 0, panelToken: 0 };
const ROW = 100, GAP = 170;

// Time runs left to right: sources older, descendants newer. Square-root time for the past so
// centuries fit; a linear scale for the few years after.
const PEOPLE = new Set(["person", "company", "band"]);
// Media takes the middle band; people and studios get their own lane above it, so the
// writers and directors behind a work are never lost among the films and games.
const MEDIA_SLOTS = [0, -1, 1, -2, 2];
const PEOPLE_SLOTS = [0];
const DIVIDER = -2 * ROW - 58;
const PEOPLE_BASE = -2 * ROW - 128;
const AXIS = 2 * ROW + 86;
// What a page only mentions sits in a strip under the timeline, best known first: it's not
// influence, so it takes no side of the axis and no line to the centre.
const PAGE_BASE = AXIS + 130, PAGE_COLS = 6, PAGE_STEP = 150;

function timeline(r) {
  const w = r.work;
  // A person has no year of their own; centre them on the middle of what they made.
  const madeYears = (r.made ?? []).map((d) => d.year).filter(Boolean).sort((a, b) => a - b);
  const cy = w.year ?? madeYears[Math.floor(madeYears.length / 2)] ?? 2000;
  const nodes = new Map([[w.qid, { ...w, dir: 0, depth: 0 }]]);
  const edges = [];
  // A crowded map shows the best-known first; the panel keeps the full lists.
  let hidden = 0;
  const top = (list, n) => {
    // Works and people before religions, eras and countries, which are famous but rarely the point.
    const weight = (d) => (d.hub ? 3 : WORKISH.has(d.kind) ? 0 : PEOPLE.has(d.kind) ? 1 : 2);
    const sorted = [...list].sort((a, b) => weight(a) - weight(b) || (b.fame ?? 0) - (a.fame ?? 0) || (b.seed ? 1 : 0) - (a.seed ? 1 : 0));
    hidden += Math.max(0, sorted.length - n);
    return sorted.slice(0, n);
  };
  for (const d of top(r.up, 12)) {
    nodes.set(d.qid, { ...d, dir: -1, depth: 1 });
    edges.push({ old: d.qid, young: w.qid, how: d.how, quote: d.quotes?.[0] });
  }
  let pending = r.roots.filter((e) => e.from !== w.qid);
  const counted = new Set();
  for (let moved = true; moved; ) {
    moved = false;
    pending = pending.filter((e) => {
      const parent = nodes.get(e.from);
      if (!parent) return true;
      moved = true;
      if (parent.depth >= 2) {
        if (!nodes.has(e.to) && !counted.has(e.to)) (parent.more = (parent.more ?? 0) + 1), counted.add(e.to);
        return false;
      }
      if (!nodes.has(e.to)) nodes.set(e.to, { qid: e.to, title: e.title, kind: e.kind, year: e.year, dir: -1, depth: parent.depth + 1 });
      if (nodes.get(e.to).dir < 0) edges.push({ old: e.to, young: e.from, how: e.how, quote: e.quote });
      return false;
    });
  }
  for (const d of top(r.down, 12)) {
    if (nodes.has(d.qid)) continue;
    nodes.set(d.qid, { ...d, dir: 1, depth: 1 });
    edges.push({ old: w.qid, young: d.qid, how: d.how, quote: d.quotes?.[0] });
  }
  // The hands behind the work sit above it, at its own moment in time.
  for (const p of top(r.hands ?? [], 6)) {
    if (!p.title || /^Q\d+$/.test(p.title) || nodes.has(p.qid)) continue;
    nodes.set(p.qid, { qid: p.qid, title: p.title, kind: p.kind ?? "person", description: p.description, fame: p.fame, dir: 0, depth: 1, maker: true, role: p.role });
    edges.push({ old: p.qid, young: w.qid, how: "CREDITS", role: p.role });
  }
  // A person's own works sit on the timeline where they came out.
  for (const d of top(r.made ?? [], 12)) {
    if (nodes.has(d.qid)) continue;
    nodes.set(d.qid, { ...d, dir: (d.year ?? cy) < cy ? -1 : 1, depth: 1 });
    edges.push({ old: w.qid, young: d.qid, how: "CREDITS", role: d.role });
  }
  // Family, groups, schools and places join the people lane; works that depict it join the
  // timeline. The closest ties come first, and the lane stops before it sprawls.
  const order = ["FAMILY", "MEMBER_OF", "WORKED_WITH", "STUDIED_AT", "WORKED_FOR", "DEPICTS", "TIES"];
  let up = 0;
  for (const t of [...(r.ties ?? [])].sort((a, b) => order.indexOf(a.how) - order.indexOf(b.how) || (b.fame ?? 0) - (a.fame ?? 0))) {
    if (!t.title || /^Q\d+$/.test(t.title) || nodes.has(t.qid)) continue;
    const lane = WORKISH.has(t.kind) ? "media" : "people";
    if (lane === "people" && ++up > 8) {
      hidden++;
      continue;
    }
    const dir = lane === "media" ? (t.year ? Math.sign(t.year - cy) || 1 : 1) : 0;
    nodes.set(t.qid, { ...t, dir, depth: 1, lane });
    edges.push({ old: t.qid, young: w.qid, how: t.how, label: tieWord(t), quote: t.quotes?.[0], tie: true });
  }
  // What its page mentions comes last, in its own strip.
  const page = [];
  for (const t of [...(r.near ?? [])].sort((a, b) => (b.fame ?? 0) - (a.fame ?? 0))) {
    if (!t.title || nodes.has(t.qid)) continue;
    if (page.length >= 12) {
      hidden++;
      continue;
    }
    page.push({ ...t, dir: 0, depth: 1, lane: "page" });
  }
  for (let pass = 0; pass < 4; pass++) {
    for (const e of edges) {
      if (e.how === "CREDITS" || e.tie) continue;
      const o = nodes.get(e.old), y = nodes.get(e.young);
      if (o.year == null && y.year != null) (o.year = y.year - 10), (o.guess = true);
      if (y.year == null && o.year != null) (y.year = o.year + 2), (y.guess = true);
    }
  }
  const x = (n) => {
    if (n.dir === 0) return 0;
    const d = Math.max(0, n.dir * ((n.year ?? cy) - cy));
    return n.dir < 0 ? -(GAP + Math.sqrt(d) * 66) : GAP + d * 34;
  };
  const list = [...nodes.values()].sort((a, b) => a.depth - b.depth || Math.abs(x(a)) - Math.abs(x(b)));
  const placed = [];
  const free = (lane, s, nx) => !placed.some((p) => p.lane === lane && p.slot === s && Math.abs(p.x - nx) < (p.qid === w.qid ? 200 : 150));
  for (const n of list) {
    n.lane = n.qid === w.qid ? "media" : n.lane ?? (PEOPLE.has(n.kind) ? "people" : "media");
    const slots = n.lane === "people" ? PEOPLE_SLOTS : MEDIA_SLOTS;
    const want = x(n);
    // A crowded spot pushes a work further along its side of the timeline; makers, who sit
    // at the work's own year, spread out to both sides (only left when nothing came after).
    for (let shift = 0; n.slot == null; shift++) {
      const nx = n.dir ? want + n.dir * shift * 40 : r.down.length ? want + (shift % 2 ? 1 : -1) * Math.ceil(shift / 2) * 76 : want - shift * 76;
      const s = slots.find((s) => free(n.lane, s, nx));
      if (s != null) (n.x = nx), (n.slot = s);
    }
    n.y = n.lane === "people" ? PEOPLE_BASE + n.slot * ROW : n.slot * ROW;
    placed.push(n);
  }
  for (const [i, n] of page.entries()) {
    const row = Math.floor(i / PAGE_COLS), inRow = Math.min(PAGE_COLS, page.length - row * PAGE_COLS);
    Object.assign(n, { x: (i % PAGE_COLS - (inRow - 1) / 2) * PAGE_STEP, y: PAGE_BASE + row * ROW, slot: row });
    nodes.set(n.qid, n);
    placed.push(n);
  }
  const ticks = [cy, cy + 5, cy + 10, cy - 5, cy - 20, cy - 50, cy - 100, cy - 200, cy - 400].map((t) => ({ t, x: x({ dir: Math.sign(t - cy), year: t }) }));
  // Two works with one name on one map (Akira the film and the manga) say which is which.
  const seen = new Map();
  for (const n of nodes.values()) seen.set(name(n.title), (seen.get(name(n.title)) ?? 0) + 1);
  for (const n of nodes.values()) if (seen.get(name(n.title)) > 1 && KIND[n.kind]) n.shown = `${name(n.title)} · ${KIND[n.kind].toLowerCase()}`;
  return { nodes, edges, ticks, hidden, page: page.length > 0, people: placed.some((n) => n.lane === "people"), minX: Math.min(...placed.map((n) => n.x)), maxX: Math.max(...placed.map((n) => n.x)) };
}

// Rings: the work in the middle, then what is closest to it in its own medium, then other
// media, then people, then ideas. "In" shows what went into it, "out" what came out of it.
const IDEAS = new Set(["other", "place", "event", "group", "school"]);
// Ideas rarely have a picture; a mark for what they are reads better than their initials.
const MARK = { motif: "✦", other: "✦", place: "⌖", event: "✺", group: "⁂", school: "❦" };
// The readable ring sits this far out, wider only when it has many works.
const RING = 210;
const RING_MAX = 250;
// Neighbours sit this far apart along their ring, so a few make a tight arc and many close the ring.
const SPACING = 128;
// Neighbouring groups share a ring while together they fit this many; a group is never cut below
// GROUP_MAX, since every ring is on the map at once and the outer ones have room.
const PER_LEVEL = 12;
const MIN_LEVEL = 4;
const GROUP_MAX = 30;
// Each ring sits at least this far outside the one before.
const RING_STEP = 165;
const LEVEL_NAMES = { drew: "Drew on", led: "Led to", ties: "Close ties", ideas: "Ideas" };
const later = (n, w) => n.year != null && w.year != null && n.year > w.year;
function layout(r) {
  const w = r.work;
  const out = G.dir === "out";
  const nodes = new Map([[w.qid, { ...w, depth: 0, x: 0, y: 0 }]]);
  const found = new Map();
  // One entry per neighbour, keeping the strongest reason it's here, and what that reason is.
  const add = (d, strength, rel, edge) => {
    if (!d?.qid || d.qid === w.qid || (d.title ?? "").startsWith("Q")) return;
    const had = found.get(d.qid);
    if (had && had.strength >= strength) return;
    found.set(d.qid, { d, strength, rel, edge });
  };
  // "What went into it" holds only what it drew on, who made it and its ideas; things its page
  // merely mentions (often later works) get their own level, named for what they are.
  for (const d of out ? r.down : r.up) add(d, 3, out ? "led" : "drew", out ? { old: w.qid, young: d.qid, how: d.how, quote: d.quotes?.[0] } : { old: d.qid, young: w.qid, how: d.how, quote: d.quotes?.[0] });
  if (!out) for (const p of r.hands ?? []) add(p, 2, "made", { old: p.qid, young: w.qid, how: "CREDITS", role: p.role });
  else for (const m of r.made ?? []) add(m, 2, "made", { old: w.qid, young: m.qid, how: "CREDITS", role: m.role });
  for (const t of r.ties ?? []) add(t, 2, "ties", { old: t.qid, young: w.qid, tie: true, label: tieWord(t), quote: t.quotes?.[0] });
  // A page only came out of it if it's newer, and only went into it if it isn't: Naruto's page
  // mentioning Jujutsu Kaisen doesn't make Naruto something Jujutsu Kaisen led to.
  for (const n of r.near ?? []) if (n.out !== out && (out ? later(n, w) : !later(n, w))) add(n, 1, "page", { old: n.qid, young: w.qid, tie: true, near: true, label: out ? "mentions it" : "on its page", quote: n.quotes?.[0] });
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  if (!out) for (const m of r.motifs ?? []) add({ qid: `m:${m.id}`, title: cap(m.name), description: m.themeName ?? "Motif", kind: "motif", motif: m.id, fame: m.others }, 1, "ideas", { old: `m:${m.id}`, young: w.qid, tie: true, label: "about it", quote: m.quote });
  // Places, movements and other ideas it drew on sit with its motifs.
  const relOf = (f) => (f.rel !== "page" && f.rel !== "made" && (f.d.hub || IDEAS.has(f.d.kind)) ? "ideas" : f.rel);
  const order = ["drew", "led", "made", "ties", "ideas", "page"];
  const names = { ...LEVEL_NAMES, made: out ? "Made" : "Made by", page: out ? "Mentions it" : "On its page" };
  const rings = order.map(() => []);
  for (const f of found.values()) rings[order.indexOf(relOf(f))].push(f);
  // Groups become rings, all on the map together. Neighbouring groups share a ring while they fit
  // in one, and a ring of one or two works always joins its neighbour.
  const levels = [];
  let hidden = 0;
  rings.forEach((list, g) => {
    if (!list.length) return;
    list.sort((a, b) => b.strength - a.strength || (b.d.fame ?? 0) - (a.d.fame ?? 0));
    const keep = list.slice(0, GROUP_MAX).map((f) => ({ ...f, g }));
    hidden += list.length - keep.length;
    const last = levels.at(-1);
    const small = keep.length < MIN_LEVEL || (last && last.keep.length < MIN_LEVEL);
    if (last && (small || last.keep.length + keep.length <= PER_LEVEL)) last.keep.push(...keep), last.names.push(names[order[g]]);
    else levels.push({ keep, names: [names[order[g]]] });
  });
  const used = levels.map((l) => l.keep);
  const edges = [];
  const rings_ = [];
  const ring = (keep, R) => {
    const n = keep.length;
    let step = SPACING / R;
    // Past two thirds of the way round, an arc reads as a broken ring; it closes instead.
    const full = n * step >= (2 * Math.PI * 2) / 3;
    // Every arc opens from the top, so the rings read as one set of orbits.
    const mid = -Math.PI / 2;
    if (full) step = (2 * Math.PI) / n;
    const angles = keep.map((f, j) => (full ? mid + j * step : mid + (j - (n - 1) / 2) * step));
    keep.forEach((f, j) => nodes.set(f.d.qid, { ...f.d, depth: rings_.length + 1, x: Math.round(Math.cos(angles[j]) * R), y: Math.round(Math.sin(angles[j]) * R) }));
    // The ring's name goes in its widest gap, so it never sits on a work.
    const sorted = angles.map((a) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)).sort((x, y) => x - y);
    let gapAt = mid + Math.PI, widest = -1;
    sorted.forEach((a, j) => {
      const b = j + 1 < sorted.length ? sorted[j + 1] : sorted[0] + 2 * Math.PI;
      if (b - a > widest) (widest = b - a), (gapAt = (a + b) / 2);
    });
    rings_.push({ R, at: gapAt });
  };
  let R = 0;
  used.forEach((keep, i) => {
    // Group by group; within one, pictures first so the gaps gather at one end, then like with
    // like, the closest first.
    const pic = (f) => (posters.get(f.d.qid) ? 0 : 1);
    const group = (d) => (d.kind === "motif" ? "~" : d.kind ?? "");
    keep.sort((a, b) => a.g - b.g || pic(a) - pic(b) || group(a.d).localeCompare(group(b.d)) || b.strength - a.strength || (b.d.fame ?? 0) - (a.d.fame ?? 0));
    for (const f of keep) if (!f.d.description) f.d = { ...f.d, description: KIND[f.d.kind] || "Idea" };
    for (const f of keep) edges.push(f.edge);
    // Each ring as wide as its works need, and always clear of the one inside it.
    R = Math.max(i ? R + RING_STEP : RING, (keep.length * SPACING) / (2 * Math.PI));
    ring(keep, R);
  });
  const names_ = levels.map((l) => l.names.join(" · "));
  rings_.forEach((r, i) => (r.name = names_[i]));
  const first = rings_[0]?.R ?? RING;
  return { radial: true, nodes, edges, ticks: [], hidden: 0, more: hidden, page: false, people: false, minX: -R, maxX: R, minY: -R, maxY: R, mid: 0, midX: 0, rings: used.length, ringsAt: rings_, first, outer: Math.max(R, RING), names: names_, shown: 1, hole: null };
}

function ensureGraph() {
  if (G.view) return;
  G.stage = h("div", { class: "stage" });
  G.lines = svg("svg");
  G.stage.append(G.lines);
  G.view = h("div", { class: "view" }, G.stage);
  G.panel = h("aside", { class: "panel", "aria-label": "Details" });
  const side = (dir, label) => h("button", { "aria-pressed": String((G.dir ?? "in") === dir), onclick: (e) => {
    G.dir = dir;
    for (const b of G.dirs.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
    if (G.room) showRings(1);
  } }, label);
  G.dirs = h("div", { class: "dirs" }, side("in", "What went into it"), side("out", "What came out of it"));
  G.gauge = h("div", { class: "gauge", hidden: true });
  // Back to the explorer sheet you came from, with this work on it.
  G.back = h("button", { class: "back-explore", onclick: () => {
    const { qids = [], at } = state.hole ?? {};
    // The map's work joins the sheet if it isn't on it, and is where you land; otherwise you land
    // back where you were.
    if (G.centre && !qids.includes(G.centre)) navigate(paths.hole([...qids, G.centre]));
    else navigate(paths.hole(qids.length ? qids : [G.centre], qids.length ? at : undefined));
  } }, "← Back to explore");
  G.key = h("div", { class: "key" });
  G.lanes = h("div", { class: "lanes", hidden: true }, h("span", {}, "People & places"), h("span", {}, "Works"), h("button", { class: "to-page", onclick: () => ((G.pan = { x: G.pan.x, y: -1e4 }), place()) }, "On its page"));
  // Drag anywhere that isn't a work to pan along the timeline.
  let drag = null;
  // Two fingers pinch the rings in and out.
  const fingers = new Map();
  let spread = 0;
  const apart = () => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  G.view.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch") fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) return void ((spread = apart()), (drag = null));
  });
  G.view.addEventListener("pointermove", (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size !== 2 || !G.radial) return;
    const now = apart(), [a, b] = [...fingers.values()];
    if (spread) zoomBy(now / spread, (a.x + b.x) / 2, (a.y + b.y) / 2);
    spread = now;
  });
  const lift = (e) => (fingers.delete(e.pointerId), (spread = 0));
  G.view.addEventListener("pointerup", lift);
  G.view.addEventListener("pointercancel", lift);
  G.view.addEventListener("pointerdown", (e) => {
    if (fingers.size > 1 || e.target.closest(".node, .hole, button")) return;
    drag = { x: e.clientX, y: e.clientY, px: G.pan.x, py: G.pan.y, moved: false };
    G.view.setPointerCapture(e.pointerId);
  });
  // On a phone there's no wheel: an up or down swipe steps a level instead of panning.
  const swipes = () => false;
  G.view.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    if (swipes(e) && Math.abs(dy) > Math.abs(dx)) return;
    G.view.classList.add("dragging");
    G.stage.classList.add("free");
    G.pan = { x: drag.px + dx, y: drag.py + dy };
    place();
  });
  G.view.addEventListener("pointerup", (e) => {
    if (drag && !drag.moved) pick(null);
    drag = null;
    G.view.classList.remove("dragging");
    G.stage.classList.remove("free");
  });
  G.view.addEventListener("wheel", (e) => {
    e.preventDefault();
    // A pinch on a trackpad arrives as a wheel with ctrlKey; ⌘ or Ctrl with a mouse wheel too.
    // On the rings, any scroll zooms around the pointer; a pinch comes in with ctrlKey and moves more.
    if (G.radial) return zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)), e.clientX, e.clientY);
    G.stage.classList.add("free");
    G.pan = G.radial ? { x: G.pan.x - e.deltaX, y: G.pan.y - e.deltaY } : { x: G.pan.x - (e.deltaX || e.deltaY), y: G.pan.y };
    place();
    clearTimeout(G.wheel);
    G.wheel = setTimeout(() => G.stage.classList.remove("free"), 120);
  }, { passive: false });
  addEventListener("resize", () => place());
}

// Zooming keeps the point under the cursor (or the middle of the screen) where it is.
function zoomBy(f, x, y) {
  const before = G.zoom ?? 1;
  G.zoom = Math.max(0.2, Math.min(2.6, before * f));
  f = G.zoom / before;
  if (f === 1) return;
  const { cx, cy } = place();
  x ??= cx;
  y ??= cy;
  G.pan.x += (x - cx) * (1 - f);
  G.pan.y += (y - cy) * (1 - f);
  G.stage.classList.add("free");
  place();
  clearTimeout(G.zooming);
  G.zooming = setTimeout(() => G.stage.classList.remove("free"), 120);
}
addEventListener("keydown", (e) => {
  if (!G.radial || !document.body.classList.contains("graphing") || e.target.closest?.("input, textarea, .panel, .hits")) return;
  // + and − zoom; 0 goes back to the first view.
  if (e.key === "+" || e.key === "=") zoomBy(1.25);
  else if (e.key === "-" || e.key === "_") zoomBy(0.8);
  else if (e.key === "0") showRings(1);
});

// The map opens close enough to read the inner rings, with the outer ones in view as far as
// they fit; scrolling zooms out to the rest.
function showRings() {
  if (!G.room || !G.layout?.radial) return;
  G.layout = layout(G.room);
  draw(G.layout, G.centre);
  G.zoom = 1;
  G.pan = { x: 0, y: 0 };
  const { k } = place();
  const panel = G.panel.classList.contains("open") && innerWidth > 760 ? 436 : 0;
  const all = (Math.min(innerWidth - panel, innerHeight - 170) - 40) / (2 * G.layout.outer + 190);
  // Never so far out that names can't be read: outer rings that don't fit wait for a scroll or pinch.
  const floor = innerWidth <= 760 ? 0.72 : 0.86;
  G.zoom = Math.max(floor / k, Math.min(1, all / k));
  place();
}

// The levels, down the left: a dot and a name for each, the current one filled. Clicking one
// goes straight there.
function drawGauge(L) {
  const many = L.radial && L.rings > 1;
  G.gauge.hidden = true;
  G.gauge.replaceChildren(...(many ? L.names.map((label, i) => h("button", { class: i + 1 === L.shown ? "on" : "", onclick: () => showRings(i + 1) }, h("i"), h("span", {}, label))) : []));
}

// What the colours mean: one entry for each colour on the map.
export const KEY = [["film", "Films"], ["series", "Series"], ["game", "Games"], ["album", "Music"], ["book", "Books"], ["comic", "Comics"], ["person", "People"], ["group", "Groups"], ["school", "Movements"], ["place", "Places"], ["event", "Events"], ["other", "Ideas"]];
export const keyOf = (kind) => (kind === "song" || kind === "band" ? "album" : kind === "company" ? "person" : KEY.some(([k]) => k === kind) ? kind : "other");
function drawKey(L) {
  const here = new Set([...L.nodes.values()].filter((n) => !n.sunk && !n.far).map((n) => keyOf(n.kind)));
  G.key.replaceChildren(...KEY.filter(([k]) => here.has(k)).map(([k, label]) => h("span", { style: tone(k), "data-k": k }, h("i"), label)));
}

// The centre sits in the middle of whatever the panel leaves free.
function place() {
  const panel = G.panel.classList.contains("open") && innerWidth > 760 ? 436 : 0;
  // A phone sees the map from further away, so the works either side of the centre are on screen.
  // One zoom for every ring: the readable ring fills the screen, whichever ring it is.
  const k = G.radial ? Math.max(0.42, Math.min(1.15, (Math.min(innerWidth - panel, innerHeight - 170) - 60) / (2 * (G.layout?.first ?? RING_MAX) + 190))) * (G.zoom ?? 1) : innerWidth <= 760 ? Math.max(0.55, Math.min(1, innerWidth / 640)) : 1;
  // Dragging stops where the map ends: its first and last works can reach the screen's edge,
  // but no empty timeline beyond them. A map narrower than the screen stays put.
  if (G.bounds && G.radial) {
    const lim = G.reach * k + Math.max(0, (G.zoom ?? 1) - 1) * 200;
    G.pan.x = Math.max(-lim, Math.min(lim, G.pan.x));
    G.pan.y = Math.max(-lim, Math.min(lim, G.pan.y));
  } else if (G.bounds) {
    const W = innerWidth - panel, pad = innerWidth <= 760 ? 70 : 110;
    const lo = W - pad - G.bounds.maxX * k - W / 2, hi = pad - G.bounds.minX * k - W / 2;
    G.pan.x = lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, G.pan.x));
    // The strip of mentions under the timeline can be dragged up into view.
    G.pan.y = Math.min(260, Math.max(G.page ? -(PAGE_BASE + 2 * ROW + 140 - innerHeight / 2) : -260, G.pan.y));
  }
  const cx = (innerWidth - panel) / 2 + G.pan.x;
  const cy = innerHeight / 2 + (G.radial ? 0 : 10) + (G.people ? (innerWidth <= 760 ? 110 : 70) : 0) + G.pan.y;
  G.stage.style.transform = `translate(${cx}px, ${cy}px) scale(${k})`;
  // Lane names stay at the left edge, level with the lanes, wherever the map is dragged.
  G.lanes.hidden = !G.people && !G.page;
  const [peopleLabel, worksLabel, pageLabel] = G.lanes.children;
  peopleLabel.hidden = worksLabel.hidden = !G.people;
  pageLabel.hidden = !G.page;
  peopleLabel.style.transform = `translateY(${cy + (PEOPLE_BASE - 62) * k}px)`;
  worksLabel.style.transform = `translateY(${cy + (DIVIDER + 10) * k}px)`;
  // While the strip is out of sight its name waits at the bottom edge, pointing down to it.
  const pageY = cy + (PAGE_BASE - 72) * k, low = innerHeight - 36;
  pageLabel.style.transform = `translateY(${Math.min(pageY, low)}px)`;
  pageLabel.textContent = pageY > low ? "On its page ↓" : "On its page";
  return { cx, cy, k };
}

// A picked work has to stay in sight beside the panel (above it, on a phone), or the second
// click has nothing to land on.
function reveal(qid) {
  const n = G.layout?.nodes.get(qid);
  if (!n) return;
  const { cx, cy, k } = place();
  const x = cx + n.x * k, y = cy + n.y * k;
  if (innerWidth <= 760) {
    G.pan.x += innerWidth / 2 - x;
    G.pan.y += (110 + innerHeight * 0.38) / 2 - y;
  } else {
    const right = innerWidth - 436 - 90;
    if (x > right) G.pan.x += right - x;
    if (x < 90) G.pan.x += 90 - x;
    if (y < 150) G.pan.y += 150 - y;
    if (y > innerHeight - 110) G.pan.y += innerHeight - 110 - y;
  }
  place();
}

export async function open(qid, fresh = false) {
  const token = ++G.openToken;
  state.pageToken++;
  const from = G.centre;
  const hint = G.layout?.nodes.get(qid) ?? (press?.qid === qid ? press : { qid });
  // The history goes on only while each map opens from one it's on; anything else starts it again.
  const related = Boolean(G.layout?.nodes.has(qid)) && document.body.classList.contains("graphing");
  const first = !G.view || !document.body.classList.contains("graphing");
  ensureGraph();
  if (first) {
    // A fresh map starts empty; what a previous visit left behind would only mislead.
    for (const el of G.els.values()) el.remove();
    G.els.clear();
    G.lines.replaceChildren();
    Object.assign(G, { layout: null, people: false, centre: null, picked: null, bounds: null, pan: { x: 0, y: 0 } });
    G.stage.classList.remove("chosen", "focus");
    G.panel.classList.remove("open");
    swap(() => {
      document.body.className = "graphing";
      app.replaceChildren(G.view, G.lanes, G.dirs, G.gauge, G.key, G.back, G.panel);
      place();
    });
  }
  // The work slides into the middle as the centre-to-be, and everything else steps away. A work
  // that isn't on the map yet (a first visit, a search) simply appears there.
  const started = performance.now();
  for (const x of G.stage.querySelectorAll(".node.next")) x.classList.remove("next", "centre");
  const el = G.els.get(qid) ?? nodeEl(hint);
  el.className = "node centre next";
  el.style.cssText = tone(hint.kind);
  if (!el.querySelector(".disc")) fill(el, art("disc", hint), h("span", { class: "label" }, hint.title ? name(hint.title) : ""));
  el.style.transform = `translate(-120px, -62px)`;
  G.stage.classList.remove("chosen", "focus");
  G.picked = null;
  G.view.classList.add("diving");
  document.body.classList.remove("lost");
  if (hint.title) document.title = `${name(hint.title)} · ${BRAND}`;
  // The panel goes while the next work loads, so it and the loader sit in the middle.
  G.panelToken++;
  G.panel.classList.remove("open");
  Object.assign(G, { bounds: null, pan: { x: 0, y: 0 }, zoom: 1 });
  place();
  const status = h("span", { class: "status" });
  const wait = setTimeout(() => showLoader(hint.title), 250);
  const stopWait = () => (clearTimeout(wait), hideLoader());
  let r = await api(`/api/room/${qid}`).catch(() => ({ error: true }));
  if (token !== G.openToken) return stopWait();
  if (r.error) {
    stopWait();
    G.view.classList.remove("diving");
    if (G.layout && from) draw(G.layout, from);
    // Arriving straight at an address the map doesn't know: say so instead of an empty screen.
    else {
      el.append(Object.assign(status, { textContent: "This isn't on the map. Try the search." }));
      document.body.classList.add("lost");
      document.title = BRAND;
    }
    return;
  }
  if (!el.querySelector(".label")?.textContent) el.querySelector(".label")?.replaceChildren(name(r.work.title));
  // A page nobody has looked at gets a quick look at its links first, which takes seconds; the map
  // opens on that, and the slower reading for influence fills it in afterwards.
  let failed = false;
  if (!r.work.glanced) {
    failed = !(await api(`/api/glance/${qid}`, { method: "POST" }).catch(() => null));
    if (token !== G.openToken) return stopWait();
    r = await api(`/api/room/${qid}`).catch(() => r);
    if (token !== G.openToken) return stopWait();
  }
  // Even a known work takes the length of the slide, so the step down is felt. Meanwhile the
  // neighbours' pictures are fetched, since the rings put those with pictures first.
  const around = [r.up, r.down, r.hands, r.made, r.ties, r.near].flatMap((l) => (l ?? []).map((d) => d.qid));
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  await Promise.all([sleep(Math.max(0, 700 - (performance.now() - started))), Promise.race([postersFor(around), sleep(1500)])]);
  if (token !== G.openToken) return stopWait();
  stopWait();
  G.view.classList.remove("diving");
  api("/api/visit", { method: "POST", body: JSON.stringify({ qid: r.work.qid, from }) }).catch(() => {});
  G.room = r;
  G.shown = 1;
  const L = layout(r);
  G.layout = L;
  document.title = `${name(r.work.title)} · ${BRAND}`;
  G.centre = r.work.qid;
  G.picked = null;
  G.stage.classList.remove("chosen");
  // Every picture the map and panel will want, asked for together; each box fills as it lands.
  postersFor([...L.nodes.keys(), ...(r.kin ?? []).map((k) => k.qid), ...trail.map((t) => t.qid)]);
  walked(workStep(r.work), fresh || !trail.length || !(related || has(qid)));
  draw(L, r.work.qid);
  showRings(1);
  // The rings get the whole screen; the panel waits for a click on something.
  G.panelToken++;
  G.panel.classList.remove("open");
  // A read that just failed is not tried again on the spot; it would only fail, and cost, twice.
  // A failed look isn't followed by a paid read: if Wikipedia didn't answer, the reader can't either.
  if (failed && !r.work.read) G.els.get(r.work.qid)?.append(h("span", { class: "status" }, "Couldn't reach Wikipedia just now"));
  else maybeRead(r);
}

// A page seen for the first time takes a few seconds: the logo draws itself under the centre,
// and something true from the graph turns over underneath to read meanwhile.
const LOGO = [
  ["path", { class: "ear", d: "M12.6 20.5c-1.6-4.6-2-10.4-.6-14.2.7-1.8 2.3-1.6 2.6.3.6 3.6.2 8.8-.6 13.4" }],
  ["path", { class: "ear", d: "M17.2 20.2c.4-4.4 1.6-9.6 3.6-12.6 1.1-1.6 2.6-1 2.4.9-.4 3.4-2.2 8-3.8 11.8" }],
  ["ellipse", { class: "rim", cx: 16, cy: 23, rx: 13, ry: 5.2 }],
  ["ellipse", { class: "rim", cx: 16, cy: 23.6, rx: 8.4, ry: 3.2 }],
  ["ellipse", { class: "rim deep", cx: 16, cy: 24.2, rx: 3.6, ry: 1.3 }],
];
let sayings = null;
function showLoader(title) {
  hideLoader();
  const logo = svg("svg", { viewBox: "0 0 32 32", class: "logo", "aria-hidden": "true" });
  for (const [tag, attrs] of LOGO) logo.append(svg(tag, { ...attrs, pathLength: 1 }));
  const said = h("p", { class: "said" });
  // It says what it's opening, so a slow first look never reads as stuck.
  G.loader = h("div", { class: "loader", role: "status" }, logo, title ? h("p", { class: "what" }, `Opening ${name(title)}…`) : null, said);
  app.append(G.loader);
  let at = Math.floor(Math.random() * 24);
  const turn = async () => {
    sayings ??= api("/api/surprise").catch(() => []);
    const list = await sayings;
    if (!G.loader?.contains(said) || !list.length) return;
    const f = list[at++ % list.length];
    said.replaceChildren(h("q", {}, bare(f.quote)), h("small", {}, [h("b", {}, name(f.b.title)), ` ${f.verb} `, h("b", {}, name(f.c.title))]));
    said.classList.remove("in");
    void said.offsetWidth;
    said.classList.add("in");
  };
  turn();
  G.loaderTurn = setInterval(turn, 4200);
}
function hideLoader() {
  clearInterval(G.loaderTurn);
  G.loader?.remove();
  G.loader = null;
}

// First click on a work looks at it; a second click on the same work goes down into it.
function deeper(qid) {
  navigate(paths.work(qid));
}

// What was pressed last, so a work opened from a search or the landing shows its name at once.
let press = null;
addEventListener("pointerdown", (e) => {
  const el = e.target.closest("[data-qid][data-title]");
  press = el ? { qid: el.dataset.qid, title: el.dataset.title, kind: el.dataset.kind } : null;
}, true);

// A node on the map: the first click picks it, a second goes down into it.
function nodeEl(n) {
  const el = h("button", { class: "node", "data-qid": n.qid, "data-again": touch ? "Tap again ↓" : "Click again ↓", style: tone(n.kind) });
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    const q = el.dataset.qid;
    if (q.startsWith("m:")) return navigate(paths.motif(q.slice(2)));
    if (q !== G.centre && G.picked === q) deeper(q);
    else pick(q);
  });
  el.addEventListener("mouseenter", () => trace(el.dataset.qid));
  el.addEventListener("mouseleave", () => (trace(null), hideQuote()));
  el.addEventListener("mousemove", (ev) => {
    if (!G.radial) return;
    const q = el.dataset.qid;
    const e = G.edges?.find((x) => (x.old === q || x.young === q) && q !== G.centre);
    if (!e) return;
    const a = G.layout.nodes.get(e.old), b = G.layout.nodes.get(e.young);
    if (e.how === "CREDITS") return showNote(ev, `${name(a.title)} · ${e.role ?? "made it"}`);
    const line = e.tie ? `${name(a.title)} · ${e.label}` : `${name(b.title)} ${HOW[e.how] ?? "drew on"} ${name(a.title)}`;
    e.quote ? showQuote(ev, e.quote, line) : showNote(ev, line);
  });
  G.stage.append(el);
  G.els.set(n.qid, el);
  return el;
}

function draw(L, centre) {
  G.centre = centre;
  const seen = new Set();
  for (const n of L.nodes.values()) {
    seen.add(n.qid);
    let el = G.els.get(n.qid);
    const fresh = !el;
    if (fresh) el = nodeEl(n);
    el.classList.remove("gone");
    const middle = n.qid === centre;
    el.className = `node${middle ? " centre" : ""}${n.depth > 1 && !L.radial ? " deep" : ""}${n.lane === "page" ? " mention" : ""}${n.kind === "motif" ? " idea" : ""}${n.sunk ? " sunk" : ""}${n.far ? " far" : ""}${fresh ? " new" : ""}${G.picked === n.qid && !middle ? " picked" : ""}`;
    el.style.cssText = tone(n.kind);
    el.inert = Boolean(n.sunk || n.far);
    el.setAttribute("aria-label", middle ? name(n.title) : `${name(n.title)}${G.picked === n.qid ? ", picked: activate again to go deeper" : ""}`);
    const half = middle ? 120 : 70;
    const top = middle ? 62 : n.depth > 1 && !L.radial ? 22 : 32;
    // A work that is new to the screen grows out of the centre; one already there glides.
    if (fresh) el.style.transform = `translate(${-half}px, ${-top}px) scale(0.6)`;
    const work = WORKISH.has(n.kind);
    const role = work ? "" : middle ? knownFor(n.known) || short(n.description) : short(n.description);
    el.title = name(n.title);
    // Refilling rebuilds the picture too, so a node that only moves keeps what it has.
    const key = `${middle}|${n.title}|${role}|${n.year}|${n.more}|${n.shown}`;
    if (el.dataset.fill !== key) {
      el.dataset.fill = key;
      fill(
        el,
        art("disc", n, MARK[n.kind] ?? undefined),
        h("span", { class: "label" }, n.shown ?? name(n.title)),
        role ? h("span", { class: "role" }, role) : null,
        n.year && !n.guess && (work || middle) ? h("span", { class: "yr" }, yearText(n.year)) : null,
        n.more ? h("span", { class: "more" }, `+${n.more} older`) : null,
      );
    }
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        el.classList.remove("new");
        el.style.transform = `translate(${n.x - half}px, ${n.y - top}px)`;
      }),
    );
  }
  for (const [qid, el] of G.els) {
    if (seen.has(qid)) continue;
    el.classList.add("gone");
    G.els.delete(qid);
    setTimeout(() => el.remove(), 320);
  }

  // Whatever didn't fit waits behind one node at the end of the timeline, opening the full lists.
  G.moreEl?.remove();
  G.moreEl = null;
  if (L.hidden) {
    const x = L.maxX + 190;
    G.moreEl = h(
      "button",
      { class: "node more", style: `transform: translate(${x - 70}px, -32px)`, "aria-label": `${L.hidden} more`, onclick: (e) => {
        e.stopPropagation();
        pick(G.centre);
        requestAnimationFrame(() => {
          const all = [...G.panel.querySelectorAll(".group .act")].filter((b) => b.textContent.startsWith("Show all"));
          const first = all[0]?.closest(".group");
          all.forEach((b) => b.click());
          first?.scrollIntoView({ block: "start", behavior: "smooth" });
        });
      } },
      h("span", { class: "disc" }, `+${L.hidden}`),
      h("span", { class: "label" }, "more"),
    );
    G.stage.append(G.moreEl);
  }
  G.bounds = { minX: L.minX - 70, maxX: (L.hidden ? L.maxX + 190 : L.maxX) + 70 };
  G.radial = Boolean(L.radial);
  G.reach = L.radial ? L.maxY + 70 : 0;
  G.edges = L.edges;
  G.people = L.people;
  G.page = L.page;
  place();
  G.lines.replaceChildren();
  drawGauge(L);
  drawKey(L);
  const base = AXIS;
  const axis = svg("g", { class: "axis" });
  if (L.people) {
    axis.append(svg("line", { class: "divider", x1: L.minX - 80, x2: L.maxX + 80, y1: DIVIDER, y2: DIVIDER }));
  }
  if (L.page) axis.append(svg("line", { class: "divider", x1: L.minX - 80, x2: L.maxX + 80, y1: PAGE_BASE - 80, y2: PAGE_BASE - 80 }));
  if (!L.radial) axis.append(svg("line", { x1: L.minX - 80, x2: L.maxX + 80, y1: base, y2: base }));
  for (const t of L.ticks) {
    if (t.x < L.minX - 40 || t.x > L.maxX + 40) continue;
    axis.append(svg("line", { x1: t.x, x2: t.x, y1: base - 4, y2: base + 4 }));
    const label = svg("text", { x: t.x, y: base + 18, "text-anchor": "middle" });
    label.textContent = String(t.t);
    axis.append(label);
  }
  if (!L.radial) G.lines.append(axis);
  G.edges = L.edges;
  // On rings the centre is what everything links to, so lines would only repeat it; a hover on the
  // node itself says how it's linked. A faint circle marks each ring.
  if (L.radial) {
    const g = svg("g", { class: "orbits" });
    for (const o of L.ringsAt ?? []) g.append(svg("circle", { r: o.R, cx: 0, cy: 0 }));
    G.lines.append(g);
    return;
  }
  for (const e of L.edges) {
    const a = L.nodes.get(e.old), b = L.nodes.get(e.young);
    const mid = (a.x + b.x) / 2;
    const d = L.radial ? `M${a.x},${a.y} L${b.x},${b.y}` : `M${a.x},${a.y} C${mid},${a.y} ${mid},${b.y} ${b.x},${b.y}`;
    const credit = e.how === "CREDITS";
    const path = svg("path", { d, class: `edge${credit ? " credit" : ""}${e.tie ? " tie" : ""}${e.near ? " near" : ""}` });
    const hit = svg("path", { d, class: "hitline" });
    const line = `${name(b.title)} ${HOW[e.how] ?? "drew on"} ${name(a.title)}`;
    const tied = `${name(a.title)} · ${e.label}`;
    hit.addEventListener("mousemove", (ev) => (credit ? showNote(ev, `${name(a.title)} · ${e.role ?? "made it"}`) : e.tie ? (e.quote ? showQuote(ev, e.quote, tied) : showNote(ev, tied)) : showQuote(ev, e.quote, line)));
    hit.addEventListener("mouseleave", hideQuote);
    e.path = path;
    G.lines.append(path, hit);
  }
}

// Hovering a work lights its line back to the centre.
function trace(qid) {
  for (const p of G.lines.querySelectorAll(".edge.lit")) p.classList.remove("lit");
  for (const el of G.els.values()) el.classList.remove("lit");
  if (G.radial) return;
  G.stage.classList.toggle("focus", Boolean(qid && qid !== G.centre));
  if (!qid || qid === G.centre) return;
  const lit = new Set([qid]);
  // Follow edges toward the centre only: forward in time from a source, back from a descendant.
  const side = G.edges.find((e) => e.old === qid) ? "up" : "down";
  if (side === "up") {
    const up = (cur) => G.edges.filter((e) => e.old === cur).forEach((e) => (e.path.classList.add("lit"), lit.add(e.young), e.young !== G.centre && up(e.young)));
    up(qid);
  } else {
    const down = (cur) => G.edges.filter((e) => e.young === cur).forEach((e) => (e.path.classList.add("lit"), lit.add(e.old), e.old !== G.centre && down(e.old)));
    down(qid);
  }
  for (const q of lit) G.els.get(q)?.classList.add("lit");
}

async function pick(qid) {
  G.picked = qid;
  const token = ++G.pickToken;
  for (const [q, el] of G.els) {
    el.classList.toggle("picked", q === qid && q !== G.centre);
    const n = G.layout?.nodes.get(q);
    if (n) el.setAttribute("aria-label", q === qid && q !== G.centre ? `${name(n.title)}, picked: activate again to go deeper` : name(n.title));
  }
  G.stage?.classList.toggle("chosen", Boolean(qid && qid !== G.centre));
  if (!qid) {
    G.panelToken++;
    G.panel?.classList.remove("open");
    if (innerWidth <= 760) G.pan.y = 0;
    return G.panel && place();
  }
  if (qid === G.centre) {
    showPanel(G.room);
    return reveal(qid);
  }
  sketchPanel(G.layout?.nodes.get(qid));
  reveal(qid);
  const r = await api(`/api/room/${qid}`).catch(() => ({ error: true }));
  if (token !== G.pickToken || G.picked !== qid) return;
  if (!r.error) showPanel(r);
}

// Why it's on the map: the link to the work in the middle, in a sentence, with its quote.
function why(w) {
  const e = G.layout?.edges.find((x) => x && (x.old === w.qid || x.young === w.qid));
  const c = G.layout?.nodes.get(G.centre);
  if (!e || !c) return null;
  const [it, mid] = [name(w.title), name(c.title)];
  const line =
    e.how === "CREDITS" ? (e.old === w.qid ? `${it} worked on ${mid}` : `${mid} worked on ${it}`) + (e.role ? `, ${e.role.toLowerCase()}` : "")
    : e.near ? (e.label === "mentions it" ? `${it}'s page mentions ${mid}` : `${mid}'s page mentions ${it}`)
    : e.tie ? `${mid} · ${e.label}`
    : e.old === w.qid ? `${mid} ${HOW[e.how] ?? "drew on"} ${it}` : `${it} ${HOW[e.how] ?? "drew on"} ${mid}`;
  return h("div", { class: "why" }, h("strong", {}, line), e.quote ? h("q", {}, bare(e.quote)) : null);
}

const closeButton = () => h("button", { class: "close", "aria-label": "Close", onclick: () => pick(null) }, "×");

// The panel opens on the click itself: what the map already knows (title, kind, poster) shows
// straight away and the rest is sketched until the work's own data arrives.
function sketchPanel(n) {
  G.panelToken++;
  fill(
    G.panel,
    h(
      "div",
      { class: "head", style: n ? tone(n.kind) : null, "aria-busy": "true" },
      closeButton(),
      h(
        "div",
        { class: "top" },
        n ? art("poster", n, name(n.title)) : h("span", { class: "poster sk" }),
        h("div", { class: "grow" }, n ? [h("span", { class: "kind" }, h("i"), meta(n)), h("h2", {}, name(n.title))] : [...bars(36), h("span", { class: "sk line big", style: "width: 90%" }), h("span", { class: "sk line big", style: "width: 60%" })]),
      ),
      h("div", { class: "sum" }, bars(100, 97, 92, 58)),
      h("div", { class: "acts" }, h("span", { class: "act sk", style: "width: 190px" }), h("span", { class: "act sk", style: "width: 92px" })),
    ),
    [0, 1].map(() => h("div", { class: "group", "aria-hidden": "true" }, ...bars(28), [0, 1, 2].map(() => h("div", { class: "row ghost" }, h("span", { class: "thumb sk" }), h("span", {}, bars(68, 36)))))),
  );
  G.panel.scrollTop = 0;
  G.panel.classList.add("open");
  place();
}

function showPanel(r) {
  const w = r.work;
  const kin = r.kin ?? [];
  const people = (r.hands ?? []).filter((p) => p.title && !/^Q\d+$/.test(p.title));
  // Clicks can outrun lookups; only the latest one gets the panel.
  const token = ++G.panelToken;
  postersFor([w.qid, ...r.up.map((d) => d.qid), ...r.down.map((d) => d.qid), ...kin.map((k) => k.qid), ...people.map((p) => p.qid), ...people.flatMap((p) => p.works.slice(0, 4).map((x) => x.qid)), ...(r.made ?? []).map((d) => d.qid)]);
  const centred = w.qid === G.centre;
  const role = short(w.description), credit = knownFor(w.known);
  const known = WORKISH.has(w.kind) ? "" : credit.toLowerCase().startsWith(role.toLowerCase()) ? credit : [role, credit].filter(Boolean).join(" · ");
  // The summary shows its first lines; the rest is one click away.
  const sum = w.summary ? h("p", { class: "sum" }, w.summary) : null;
  const sumMore = sum ? h("button", { class: "more-sum", hidden: true, onclick: () => ((sum.classList.toggle("open")), (sumMore.textContent = sum.classList.contains("open") ? "Less" : "More")) }, "More") : null;
  if (sum) requestAnimationFrame(() => (sumMore.hidden = sum.scrollHeight <= sum.clientHeight + 2));
  const around = h("div", { "aria-busy": "true" }, h("div", { class: "group", "aria-hidden": "true" }, ...bars(30), [0, 1].map(() => h("div", { class: "row ghost" }, h("span", { class: "thumb sk" }), h("span", {}, bars(60, 30))))));
  const heart = bookmarkButton(h("button", { class: "act quiet" }), w);
  const row = (x, sub, opts = {}) =>
    h(
      "button",
      {
        class: "row",
        onclick: () => deeper(x.qid),
        onmousemove: opts.quote ? (e) => showQuote(e, opts.quote, opts.line) : null,
        onmouseleave: opts.quote ? hideQuote : null,
      },
      art(`thumb${["person", "company"].includes(x.kind) ? " round" : ""}`, x),
      // The quote is the evidence, so it shows on the row itself, where a phone can read it too.
      h("span", {}, h("strong", {}, name(x.title)), sub ? h("small", {}, sub) : null, opts.quote ? h("q", { class: "says" }, bare(opts.quote)) : opts.fact ? h("span", { class: "says" }, "From Wikidata") : null),
      x.year && WORKISH.has(x.kind) ? h("em", {}, yearText(x.year)) : null,
    );
  // Long groups fold to their first rows; the rest are one click away.
  const group = (title, items) => {
    if (!items.length) return null;
    const el = h("div", { class: "group" }, h("h3", {}, title), items.slice(0, 8));
    if (items.length > 8) {
      const more = h("button", { class: "act", onclick: () => more.replaceWith(...items.slice(8)) }, `Show all ${items.length}`);
      el.append(more);
    }
    return el;
  };
  const ties = r.ties ?? [];
  const tied = (how, out) => ties.filter((t) => t.how === how && (out == null || t.out === out) && t.title && !/^Q\d+$/.test(t.title));
  const tieRows = (how, out) => tied(how, out).map((t) => row(t, t.label || null, { quote: t.quotes?.[0], line: `${name(t.title)} · ${tieWord(t)}` }));
  // Mentions say only that the page names it: the sentence that does, or the list it sits in.
  const nearRows = (out) => (r.near ?? []).filter((t) => t.out === out).map((t) => row(t, t.quotes?.[0] ? null : t.list ? `listed under ${t.list}` : null, { quote: t.quotes?.[0], line: `${name(out ? w.title : t.title)} mentions ${name(out ? t.title : w.title)}` }));
  const motifs = r.motifs ?? [];
  const twins = r.twins ?? [];
  const peers = r.peers ?? [];
  const head = h(
    "div",
    { class: "head", style: tone(w.kind) },
    closeButton(),
    h(
      "div",
      { class: "top" },
      art("poster", w, name(w.title), w.media?.[0]?.src),
      h("div", { class: "grow" }, h("span", { class: "kind" }, h("i"), meta(w)), h("h2", {}, name(w.title)), known ? h("p", { class: "known" }, known) : null),
    ),
    centred ? null : why(w),
    sum,
    sumMore,
    h(
      "div",
      { class: "acts" },
      centred ? null : h("button", { class: "act main", onclick: () => deeper(w.qid) }, "Its details ↓"),
      heart,
      centred && w.partial && r.canRead ? h("button", { class: "act", onclick: (e) => (e.currentTarget.remove(), maybeRead(r, true)) }, "Keep reading") : null,
      w.url ? h("a", { class: "act quiet", href: w.url, target: "_blank", rel: "noopener" }, "Wikipedia ↗") : null,
    ),
    // Without a reader, an unread page only has the links other pages gave it; say so, so a thin
    // map reads as unexplored rather than broken.
    !w.read && !r.canRead ? h("p", { class: "unread" }, "Page links only") : null,
    centred && w.read && WORKISH.has(w.kind) && !r.up.length && !r.down.length ? h("p", { class: "unread" }, "No influences found on its page yet.") : null,
  );
  fill(
    G.panel,
    head,
    group("Drew on", r.up.filter((d) => name(d.title) !== name(w.title)).map((d) => row(d, HOW[d.how] === "drew on" ? null : HOW[d.how], { quote: d.quotes?.[0], fact: d.evidence?.[0] === "fact", line: `${name(w.title)} ${HOW[d.how]} ${name(d.title)}` }))),
    group("Led to", r.down.filter((d) => name(d.title) !== name(w.title)).map((d) => row(d, d.how === "INSPIRED_BY" ? null : HOW_BACK[d.how], { quote: d.quotes?.[0], fact: d.evidence?.[0] === "fact", line: `${name(d.title)} ${HOW[d.how]} ${name(w.title)}` }))),
    motifs.length ? h("div", { class: "group" }, h("h3", {}, "About"), h("div", { class: "tags" }, motifs.slice(0, 14).map((m) => motifTag(m, m.through ? `in ${m.through.map(name).join(", ")}` : m.quote)))) : null,
    group("Family", tieRows("FAMILY")),
    group("Member of", tieRows("MEMBER_OF", true)),
    group("Members", tieRows("MEMBER_OF", false)),
    group("Worked with", tieRows("WORKED_WITH")),
    group("Studied at", tieRows("STUDIED_AT", true)),
    group("Worked for", tieRows("WORKED_FOR", true)),
    group("Depicts", tieRows("DEPICTS", true)),
    group("Depicted in", tieRows("DEPICTS", false)),
    group("Linked", tieRows("TIES")),
    group("On its page", nearRows(true)),
    group("Mentioned on", nearRows(false)),
    group("Made", (r.made ?? []).map((d) => row(d, d.role))),
    group("Same hands", people.flatMap((p) => [row(p, p.role), ...p.works.slice(0, 3).map((x) => row(x, `also ${name(p.title)}`))])),
    group("Unlikely twins", twins.map((t) => row(t, `both about ${t.motifs.slice(0, 2).join(", ")}`))),
    group("Same circles", peers.map((p) => row(p, `also ${TIE[p.how]?.toLowerCase()} ${name(p.via)}`))),
    group("Shares roots with", kin.map((k) => row(k, `via ${k.via.map((v) => name(v.title)).join(", ")}`))),
    around,
  );
  aroundFor(w.qid, around, token, row, group);
  G.panel.scrollTop = 0;
  G.panel.classList.add("open");
  place();
}

// What sits around it within a few steps, by medium, and the motifs that run through all of it.
const AROUND = [["film", "Films around it"], ["game", "Games around it"], ["album", "Music around it"], ["series", "Shows around it"], ["book", "Books around it"], ["comic", "Comics around it"]];
async function aroundFor(qid, el, token, row, group) {
  const res = await api(`/api/around/${qid}`).catch(() => null);
  if (token !== G.panelToken) return;
  el.removeAttribute("aria-busy");
  if (!res) return el.replaceChildren();
  const reach = res.reach ?? {};
  postersFor(Object.values(reach).flat().map((x) => x.qid));
  fill(
    el,
    res.motifs?.length ? h("div", { class: "group" }, h("h3", {}, "Themes"), h("div", { class: "tags" }, res.motifs.map((m) => motifTag(m)))) : null,
    AROUND.map(([k, title]) => group(title, (reach[k] ?? []).map((x) => row(x, x.via ? `through ${name(x.via)}` : null)))),
  );
}

// A work nobody has read yet: read its article now and grow the map as links arrive.
function maybeRead(r, more = false) {
  G.reading?.close();
  G.view.classList.remove("growing");
  document.querySelector(".reading")?.remove();
  if (!r.canRead || (r.work.read && !more)) return;
  const chip = h("div", { class: "reading", role: "status" }, h("i"), h("span", {}, `Reading ${more ? "more of " : ""}${name(r.work.title)}…`));
  app.append(chip);
  G.view.classList.add("growing");
  const es = new EventSource(`/api/read/${r.work.qid}${more ? "?more=1" : ""}`);
  G.reading = es;
  const stop = () => (es.close(), chip.remove(), G.centre === r.work.qid && G.view.classList.remove("growing"));
  let found = 0, timer;
  const refresh = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (G.centre !== r.work.qid) return;
      const next = await api(`/api/room/${r.work.qid}`);
      if (G.centre !== r.work.qid || next.error) return;
      G.room = next;
      const L = layout(next);
      G.layout = L;
      postersFor([...L.nodes.keys()]);
      draw(L, next.work.qid);
    }, 300);
  };
  es.onmessage = (m) => {
    const e = JSON.parse(m.data);
    if (e.stage === "door") chip.lastChild.textContent = `Reading ${name(r.work.title)}… ${++found} found`;
    if (e.stage === "door") refresh();
    if (e.stage === "done" || e.stage === "error") {
      stop();
      refresh();
      if (G.panel.classList.contains("open") && (G.picked == null || G.picked === r.work.qid)) api(`/api/room/${r.work.qid}`).then((next) => G.centre === r.work.qid && showPanel(next));
    }
  };
  es.onerror = stop;
}

// Leaving the map for another screen: nothing still loading for it may land afterwards.
export function leaveGraph() {
  G.openToken++;
  G.pickToken++;
  G.panelToken++;
  state.landToken++;
  G.reading?.close();
  document.querySelector(".reading")?.remove();
  document.body.classList.remove("busy");
}

export const closePanel = () => G.panel?.classList.remove("open");
