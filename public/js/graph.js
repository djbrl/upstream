// The map: one work in the middle, what it drew on to the left, what it led to on the right, the
// people behind it above, and a panel with everything about whichever work is picked.
import { h, svg, fill, bars, tone, api, art, posters, postersFor, showQuote, showNote, hideQuote, swap, app, touch, state, navigate, motifTag } from "./core.js";
import { BRAND, HOW, HOW_BACK, TIE, WORKISH, tieWord, name, meta, short, knownFor, paths } from "./text.js";
import { trail, walked, workStep } from "./trail.js";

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

function layout(r) {
  const w = r.work;
  // A person has no year of their own; centre them on the middle of what they made.
  const madeYears = (r.made ?? []).map((d) => d.year).filter(Boolean).sort((a, b) => a - b);
  const cy = w.year ?? madeYears[Math.floor(madeYears.length / 2)] ?? 2000;
  const nodes = new Map([[w.qid, { ...w, dir: 0, depth: 0 }]]);
  const edges = [];
  // A crowded map shows the best-known first; the panel keeps the full lists.
  let hidden = 0;
  const top = (list, n) => {
    const sorted = [...list].sort((a, b) => (b.fame ?? 0) - (a.fame ?? 0) || (b.seed ? 1 : 0) - (a.seed ? 1 : 0));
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
  const ticks = [cy, cy + 5, cy + 10, cy - 5, cy - 20, cy - 50, cy - 100, cy - 200, cy - 400].map((t) => ({ t, x: x({ dir: Math.sign(t - cy), year: t }) }));
  return { nodes, edges, ticks, hidden, people: placed.some((n) => n.lane === "people"), minX: Math.min(...placed.map((n) => n.x)), maxX: Math.max(...placed.map((n) => n.x)) };
}

// A rough map drawn while the real one loads: the centre and a few works either side of it.
const GHOST = [[0, 0, 124], [-250, -88, 64], [-430, 0, 64], [-280, 88, 64], [-600, -60, 44], [250, -88, 64], [400, 0, 64], [270, 88, 64], [560, 60, 44]];
function ghostMap() {
  const lines = svg("svg");
  for (const [x, y] of GHOST.slice(1)) lines.append(svg("path", { d: `M0,0 C${x / 2},0 ${x / 2},${y} ${x},${y}` }));
  return h(
    "div",
    { class: "sketch", "aria-hidden": "true" },
    lines,
    GHOST.flatMap(([x, y, d], i) => [
      h("span", { class: `g sk${i ? "" : " c"}`, style: `left: ${x - d / 2}px; top: ${y - d / 2}px; width: ${d}px; height: ${d}px` }),
      h("span", { class: "gl sk", style: `left: ${x - (i ? 30 : 60)}px; top: ${y + d / 2 + (i ? 10 : 16)}px; width: ${i ? 60 : 120}px` }),
    ]),
  );
}

function ensureGraph() {
  if (G.view) return;
  G.stage = h("div", { class: "stage" });
  G.lines = svg("svg");
  G.stage.append(ghostMap(), G.lines);
  G.view = h("div", { class: "view" }, G.stage);
  G.panel = h("aside", { class: "panel", "aria-label": "Details" });
  G.lanes = h("div", { class: "lanes", hidden: true }, h("span", {}, "People & places"), h("span", {}, "Works"));
  // Drag anywhere that isn't a work to pan along the timeline.
  let drag = null;
  G.view.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".node")) return;
    drag = { x: e.clientX, y: e.clientY, px: G.pan.x, py: G.pan.y, moved: false };
    G.view.setPointerCapture(e.pointerId);
  });
  G.view.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    G.view.classList.add("dragging");
    G.stage.classList.add("free");
    G.pan = { x: drag.px + dx, y: drag.py + dy };
    place();
  });
  G.view.addEventListener("pointerup", () => {
    if (drag && !drag.moved) pick(null);
    drag = null;
    G.view.classList.remove("dragging");
    G.stage.classList.remove("free");
  });
  G.view.addEventListener("wheel", (e) => {
    e.preventDefault();
    G.stage.classList.add("free");
    G.pan = { x: G.pan.x - (e.deltaX || e.deltaY), y: G.pan.y };
    place();
    clearTimeout(G.wheel);
    G.wheel = setTimeout(() => G.stage.classList.remove("free"), 120);
  }, { passive: false });
  addEventListener("resize", () => place());
}

// The centre sits in the middle of whatever the panel leaves free.
function place() {
  const panel = G.panel.classList.contains("open") && innerWidth > 760 ? 436 : 0;
  // Dragging stops where the map ends: its first and last works can reach the screen's edge,
  // but no empty timeline beyond them. A map narrower than the screen stays put.
  if (G.bounds) {
    const W = innerWidth - panel, pad = innerWidth <= 760 ? 70 : 110;
    const lo = W - pad - G.bounds.maxX - W / 2, hi = pad - G.bounds.minX - W / 2;
    G.pan.x = lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, G.pan.x));
    G.pan.y = Math.min(260, Math.max(-260, G.pan.y));
  }
  const cx = (innerWidth - panel) / 2 + G.pan.x;
  const cy = innerHeight / 2 + 10 + (G.people ? (innerWidth <= 760 ? 110 : 70) : 0) + G.pan.y;
  G.stage.style.transform = `translate(${cx}px, ${cy}px)`;
  // Lane names stay at the left edge, level with the lanes, wherever the map is dragged.
  G.lanes.hidden = !G.people;
  const [peopleLabel, worksLabel] = G.lanes.children;
  peopleLabel.style.transform = `translateY(${cy + PEOPLE_BASE - 62}px)`;
  worksLabel.style.transform = `translateY(${cy + DIVIDER + 10}px)`;
  return { cx, cy };
}

// A picked work has to stay in sight beside the panel (above it, on a phone), or the second
// click has nothing to land on.
function reveal(qid) {
  const n = G.layout?.nodes.get(qid);
  if (!n) return;
  const { cx, cy } = place();
  const x = cx + n.x, y = cy + n.y;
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

const busy = (on) => {
  document.body.classList.toggle("busy", on);
  G.view?.classList.toggle("loading", on);
};

export async function open(qid, fresh = false) {
  const token = ++G.openToken;
  state.pageToken++;
  state.pickHook = null;
  const first = !G.view || !document.body.classList.contains("graphing");
  ensureGraph();
  if (first) {
    // A fresh map starts from its sketch; what a previous visit left behind would only mislead.
    for (const el of G.els.values()) el.remove();
    G.els.clear();
    G.lines.replaceChildren();
    Object.assign(G, { layout: null, people: false, centre: null, picked: null, bounds: null, pan: { x: 0, y: 0 } });
    G.stage.classList.remove("chosen", "focus");
    G.view.classList.add("empty");
    G.panel.classList.remove("open");
    if (innerWidth > 760) sketchPanel(null);
    swap(() => {
      document.body.className = "graphing";
      app.replaceChildren(G.view, G.lanes, G.panel);
      busy(true);
      place();
    });
  }
  busy(true);
  const r = await api(`/api/room/${qid}`).catch(() => ({ error: true }));
  if (token !== G.openToken) return;
  busy(false);
  G.view.classList.remove("empty");
  if (r.error) return;
  G.room = r;
  const L = layout(r);
  G.layout = L;
  document.title = `${name(r.work.title)} · ${BRAND}`;
  G.centre = r.work.qid;
  G.picked = null;
  G.stage.classList.remove("chosen");
  // Every picture the map and panel will want, asked for together; each box fills as it lands.
  postersFor([...L.nodes.keys(), ...(r.kin ?? []).map((k) => k.qid), ...trail.map((t) => t.qid)]);
  walked(workStep(r.work), fresh || !trail.length);
  draw(L, r.work.qid);
  const room = (innerWidth - (innerWidth > 760 ? 436 : 0)) / 2 - 150;
  G.pan = { x: Math.max(-room, Math.min(room, -(L.minX + L.maxX) / 2)), y: 0 };
  place();
  // On a phone the panel would cover the new map, so it steps aside and waits for a tap there.
  if (innerWidth > 760) showPanel(r);
  else (G.panelToken++, G.panel.classList.remove("open"));
  maybeRead(r);
}

// First click on a work looks at it; a second click on the same work goes down into it.
function deeper(qid) {
  G.els.get(qid)?.classList.add("going");
  navigate(paths.work(qid));
}

function draw(L, centre) {
  G.centre = centre;
  const seen = new Set();
  for (const n of L.nodes.values()) {
    seen.add(n.qid);
    let el = G.els.get(n.qid);
    const fresh = !el;
    if (fresh) {
      el = h("button", { class: "node new", "data-qid": n.qid, "data-again": touch ? "Tap again ↓" : "Click again ↓", style: tone(n.kind) });
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const q = el.dataset.qid;
        if (q !== G.centre && G.picked === q) deeper(q);
        else pick(q);
      });
      el.addEventListener("mouseenter", () => trace(el.dataset.qid));
      el.addEventListener("mouseleave", () => trace(null));
      G.stage.append(el);
      G.els.set(n.qid, el);
    }
    el.classList.remove("gone");
    const middle = n.qid === centre;
    el.className = `node${middle ? " centre" : ""}${n.depth > 1 ? " deep" : ""}${fresh ? " new" : ""}${G.picked === n.qid && !middle ? " picked" : ""}`;
    el.style.cssText = tone(n.kind);
    el.setAttribute("aria-label", middle ? name(n.title) : `${name(n.title)}${G.picked === n.qid ? ", picked: activate again to go deeper" : ""}`);
    const half = middle ? 120 : 70;
    const top = middle ? 62 : n.depth > 1 ? 22 : 32;
    // A work that is new to the screen grows out of the centre; one already there glides.
    if (fresh) el.style.transform = `translate(${-half}px, ${-top}px) scale(0.6)`;
    const work = WORKISH.has(n.kind);
    const role = work ? "" : middle ? knownFor(n.known) || short(n.description) : short(n.description);
    el.title = name(n.title);
    fill(
      el,
      art("disc", n),
      h("span", { class: "label" }, name(n.title)),
      role ? h("span", { class: "role" }, role) : null,
      n.year && !n.guess && (work || middle) ? h("span", { class: "yr" }, String(n.year)) : null,
      n.more ? h("span", { class: "more" }, `+${n.more} older`) : null,
    );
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
  G.edges = L.edges;
  G.people = L.people;
  place();
  G.lines.replaceChildren();
  const base = AXIS;
  const axis = svg("g", { class: "axis" });
  if (L.people) {
    axis.append(svg("line", { class: "divider", x1: L.minX - 80, x2: L.maxX + 80, y1: DIVIDER, y2: DIVIDER }));
  }
  axis.append(svg("line", { x1: L.minX - 80, x2: L.maxX + 80, y1: base, y2: base }));
  for (const t of L.ticks) {
    if (t.x < L.minX - 40 || t.x > L.maxX + 40) continue;
    axis.append(svg("line", { x1: t.x, x2: t.x, y1: base - 4, y2: base + 4 }));
    const label = svg("text", { x: t.x, y: base + 18, "text-anchor": "middle" });
    label.textContent = String(t.t);
    axis.append(label);
  }
  G.lines.append(axis);
  for (const e of L.edges) {
    const a = L.nodes.get(e.old), b = L.nodes.get(e.young);
    const mid = (a.x + b.x) / 2;
    const d = `M${a.x},${a.y} C${mid},${a.y} ${mid},${b.y} ${b.x},${b.y}`;
    const credit = e.how === "CREDITS";
    const path = svg("path", { d, class: `edge${credit ? " credit" : ""}${e.tie ? " tie" : ""}` });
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
  const heart = h("button", { class: "act", "aria-pressed": String(Boolean(r.liked)), onclick: async () => {
    const on = heart.getAttribute("aria-pressed") !== "true";
    heart.setAttribute("aria-pressed", String(on));
    heart.lastChild.textContent = on ? "Loved" : "Love it";
    await api("/api/like", { method: "POST", body: JSON.stringify({ qid: w.qid, on }) });
  } }, "♥ ", h("span", {}, r.liked ? "Loved" : "Love it"));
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
      h("span", {}, h("strong", {}, name(x.title)), sub ? h("small", {}, sub) : null),
      x.year && WORKISH.has(x.kind) ? h("em", {}, String(x.year)) : null,
    );
  // Long groups fold to their first rows; the rest are one click away.
  const group = (title, items) => {
    if (!items.length) return null;
    const el = h("div", { class: "group" }, h("h3", {}, title), items.slice(0, 8));
    if (items.length > 10) {
      const more = h("button", { class: "act", onclick: () => more.replaceWith(...items.slice(8)) }, `Show all ${items.length}`);
      el.append(more);
    }
    return el;
  };
  const ties = r.ties ?? [];
  const tied = (how, out) => ties.filter((t) => t.how === how && (out == null || t.out === out) && t.title && !/^Q\d+$/.test(t.title));
  const tieRows = (how, out) => tied(how, out).map((t) => row(t, t.label || null, { quote: t.quotes?.[0], line: `${name(t.title)} · ${tieWord(t)}` }));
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
    sum,
    sumMore,
    h(
      "div",
      { class: "acts" },
      centred ? null : h("button", { class: "act main", onclick: () => deeper(w.qid) }, "Go down the rabbit hole ↓"),
      heart,
      centred && w.partial && r.canRead ? h("button", { class: "act", onclick: (e) => (e.currentTarget.remove(), maybeRead(r, true)) }, "Keep reading") : null,
      w.url ? h("a", { class: "act", href: w.url, target: "_blank", rel: "noopener" }, "Wikipedia ↗") : null,
    ),
  );
  fill(
    G.panel,
    head,
    group("Drew on", r.up.map((d) => row(d, HOW[d.how] === "drew on" ? null : HOW[d.how], { quote: d.quotes?.[0], line: `${name(w.title)} ${HOW[d.how]} ${name(d.title)}` }))),
    group("Led to", r.down.map((d) => row(d, d.how === "INSPIRED_BY" ? null : HOW_BACK[d.how], { quote: d.quotes?.[0], line: `${name(d.title)} ${HOW[d.how]} ${name(w.title)}` }))),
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
    group("Made", (r.made ?? []).map((d) => row(d, d.role))),
    group("Same hands", people.flatMap((p) => [row(p, p.role), ...p.works.slice(0, 3).map((x) => row(x, `also ${name(p.title)}`))])),
    group("Unlikely twins", twins.map((t) => row(t, `both about ${t.motifs.slice(0, 2).join(", ")}`))),
    group("Same circles", peers.map((p) => row(p, `also ${TIE[p.how]?.toLowerCase()} ${name(p.via)}`))),
    group("Shares roots with", kin.map((k) => row(k, `via ${k.via.map((v) => name(v.title)).join(", ")}`))),
    around,
  );
  aroundFor(w.qid, around, token, row, group);
  // The colour wash behind the header waits for the poster rather than guessing at it.
  postersFor([w.qid]).then(() => {
    const src = posters.get(w.qid) ?? w.media?.[0]?.src;
    if (token === G.panelToken && src) head.prepend(h("div", { class: "glow", style: `background-image: url("${src}")` }));
  });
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
    res.motifs?.length ? h("div", { class: "group" }, h("h3", {}, "Running through it all"), h("div", { class: "tags" }, res.motifs.map((m) => motifTag(m)))) : null,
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
      if (G.picked == null || G.picked === r.work.qid) api(`/api/room/${r.work.qid}`).then((next) => G.centre === r.work.qid && showPanel(next));
    }
  };
  es.onerror = stop;
}

// Leaving the map for another screen: nothing still loading for it may land afterwards.
export function leaveGraph() {
  state.pickHook = null;
  G.openToken++;
  G.pickToken++;
  G.panelToken++;
  state.landToken++;
  G.reading?.close();
  document.querySelector(".reading")?.remove();
  document.body.classList.remove("busy");
}

export const closePanel = () => G.panel?.classList.remove("open");
