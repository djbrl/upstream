// Pages that read like articles: a motif and its lineage, every theme, and your bookmarks.
import { h, svg, fill, bars, tone, api, art, postersFor, showQuote, showNote, hideQuote, swap, app, state, navigate, motifTag } from "./core.js";
import { BRAND, HOW, KIND, name, meta, paths, yearText, bare } from "./text.js";
import { trail, walked } from "./trail.js";
import { leaveGraph } from "./graph.js";
import { bookmarks, mark, bookmarkButton, exploreIcon, savedPaths, savePath, forgetPath, exportAll, importAll } from "./keep.js";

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
  h("button", { class: "card", style: tone(x.kind), onclick: () => navigate(paths.hole([x.qid]), { fresh: true }) }, art("thumb", x), h("span", {}, h("strong", {}, name(x.title)), sub ? h("small", {}, sub) : null, quote ? h("q", {}, bare(quote)) : null));
const ghostCards = (n) => h("div", { class: "cards" }, Array.from({ length: n }, () => h("div", { class: "card", "aria-hidden": "true" }, h("span", { class: "thumb sk" }), h("span", { class: "grow" }, bars(70, 40, 100, 90)))));

// A motif's works laid out by year, with the influence links between them: its lineage.
function timeline(r) {
  const works = r.works.filter((w) => w.year);
  // Without links between them a timeline is just a list drawn sideways; the cards below say it better.
  if (works.length < 2 || !r.lineage?.length) return null;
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
  walked({ key: `m:${m.id}`, m: m.id, title: m.name }, true);
  postersFor([...r.works, ...r.people].map((x) => x.qid));
  fill(
    sheet,
    m.themeName ? h("button", { class: "kicker", onclick: () => navigate(paths.themes(m.theme)) }, `${m.themeName} ›`) : h("span", { class: "kicker" }, "Motif"),
    h("h1", {}, m.name.charAt(0).toUpperCase() + m.name.slice(1)),
    m.blurb ? h("p", { class: "sub" }, m.blurb) : null,
    timeline(r),
    r.people.length ? [h("h2", {}, "Keeps coming back to it"), h("div", { class: "cards" }, r.people.map((p) => card(p, p.through?.length ? `in ${p.through.map(name).join(", ")}` : meta(p))))] : null,
    h("h2", {}, "In their words"),
    h("div", { class: "cards" }, r.works.map((w) => card(w, meta(w), w.quote))),
    r.related.length ? [h("h2", {}, "Often alongside"), h("div", { class: "tags" }, r.related.map((x) => motifTag(x)))] : null,
  );
}

// Bookmarks: a plain list of everything you've bookmarked, and the paths you saved. Opening one
// shows what it is; nothing here is recommended or ranked.
export function openBookmarks() {
  leaveGraph();
  state.pageToken++;
  document.title = `Bookmarks · ${BRAND}`;
  walked({ key: "bookmarks", bookmarks: true, title: "Bookmarks" }, true);
  const sheet = sheetFor();
  sheet.classList.add("marks");
  document.body.classList.remove("busy");
  drawBookmarks(sheet);
}

function drawBookmarks(sheet) {
  const list = bookmarks();
  const trips = savedPaths();
  postersFor(list.map((b) => b.qid));
  const status = h("p", { class: "status", role: "status" });
  const file = h("input", { type: "file", accept: "application/json,.json", hidden: true });
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    if (!f) return;
    try {
      const got = await importAll(f);
      drawBookmarks(sheet);
      sheet.querySelector(".status").textContent = `Added ${got.bookmarks} bookmarks and ${got.paths} paths`;
    } catch {
      status.textContent = "That file couldn't be read";
    }
  });
  const row = (b) => {
    const open = h("div", { class: "bm-card", hidden: true });
    const el = h(
      "div",
      { class: "bm", style: tone(b.kind) },
      h("button", { class: "bm-row", "aria-expanded": "false", onclick: () => toggle() }, art("thumb", b), h("span", {}, h("strong", {}, name(b.title)), h("small", {}, meta(b)))),
      open,
    );
    const toggle = () => {
      const show = open.hidden;
      for (const o of sheet.querySelectorAll(".bm-card:not([hidden])")) (o.hidden = true), o.previousSibling.setAttribute("aria-expanded", "false");
      open.hidden = !show;
      el.firstChild.setAttribute("aria-expanded", String(show));
      if (show) describe(open, b, () => (mark(b, false), el.remove(), undo(sheet, name(b.title), () => (mark(b, true), drawBookmarks(sheet)))));
    };
    return el;
  };
  fill(
    sheet,
    h("div", { class: "marks-head" }, h("div", { class: "page-head" }, h("h1", {}, "Bookmarks"), h("p", { class: "intro" }, "Everything you've kept, saved in this browser. Above it, what your bookmarks have in common.")), h("div", { class: "marks-tools" }, h("button", { class: "tool", onclick: exportAll }, "Export"), h("button", { class: "tool", onclick: () => file.click() }, "Import"), file)),
    status,
    list.length > 1 ? meet(list) : null,
    list.length > 1 ? h("h2", {}, "Everything you bookmarked") : null,
    list.length ? h("div", { class: "bm-list" }, list.map(row)) : h("p", { class: "lede empty" }, "Nothing bookmarked yet."),
    trips.length
      ? [
          h("h2", {}, "Saved paths"),
          h(
            "div",
            { class: "trip-list" },
            trips.map((p) =>
              h(
                "div",
                { class: "trip" },
                h("button", { class: "trip-open", onclick: () => navigate(paths.hole(p.qids, p.at), { fresh: true }) }, h("strong", {}, p.title || "A path"), h("small", {}, `${p.n ?? p.qids.length} steps`)),
                h("button", { class: "x", "aria-label": "Remove", onclick: () => (forgetPath(p.when), drawBookmarks(sheet), undo(sheet, p.title || "Path", () => (savePath(p), drawBookmarks(sheet)))) }, "×"),
              ),
            ),
          ),
        ]
      : null,
  );
}

// Where your bookmarks meet: things that aren't bookmarked but touch several that are — a person
// behind two of them, a work that came from two of them. One at a time, as a sentence, beside a map
// of all of them between the bookmarks they join. The server finds them (/api/meet).

// "Hidetaka Miyazaki drew on Berserk and directed Dark Souls."
function sentenceFor(m) {
  const byVerb = new Map();
  for (const l of m.links) byVerb.set(l.verb, [...(byVerb.get(l.verb) ?? []), l]);
  const and = (list) => (list.length < 2 ? list : [...list.slice(0, -1).flatMap((x, i) => (i ? [", ", x] : [x])), " and ", list.at(-1)]);
  const parts = [...byVerb].map(([verb, ls]) => h("span", {}, `${verb} `, ...and(ls.map((l) => h("b", {}, name(l.title))))));
  return [h("strong", {}, name(m.title)), " ", ...and(parts), "."];
}

function meet(list) {
  const token = state.pageToken;
  let box = h("section", { class: "meet" }, h("div", { class: "meet-card", "aria-busy": "true" }, bars(40, 90, 70)), h("div", { class: "meet-map sk" }));
  api(`/api/meet?q=${list.slice(0, 24).map((b) => b.qid).join(",")}`)
    .catch(() => null)
    .then((r) => {
      if (token !== state.pageToken) return;
      // The list may have been redrawn meanwhile; fill whichever box is showing.
      box = document.querySelector(".meet") ?? box;
      if (!r?.meetings?.length) return box.remove();
      postersFor([...r.meetings.map((m) => m.qid), ...r.marks.map((b) => b.qid)]);
      drawMeet(box, r.marks, r.meetings);
    });
  return box;
}

function drawMeet(box, marks, found) {
  const joins = (m, q) => m.links.some((l) => l.qid === q);
  const count = (b) => found.filter((m) => joins(m, b.qid)).length;
  // Bookmarks round the edge, in an order that keeps the ones that meet side by side.
  const touched = marks.filter((b) => count(b)).sort((a, b) => count(b) - count(a));
  const order = touched.slice(0, 1);
  const rest = touched.slice(1);
  const shared = (a, b) => found.filter((m) => joins(m, a.qid) && joins(m, b.qid)).length;
  while (rest.length) {
    const last = order.at(-1);
    rest.sort((a, b) => shared(last, b) - shared(last, a));
    order.push(rest.shift());
  }
  const W = 760, H = 660, cx = W / 2, cy = H / 2, R = 290;
  const at = new Map(
    order.map((b, i) => {
      // Two bookmarks sit side by side, so the line between them runs clear of their names.
      const t = (order.length === 2 ? Math.PI : -Math.PI / 2) + (i / order.length) * 2 * Math.PI;
      return [b.qid, { x: cx + Math.cos(t) * R, y: cy + Math.sin(t) * R * 0.86 }];
    }),
  );
  // Each meeting sits between the bookmarks it joins, pulled in, then nudged apart.
  const spots = found.map((m) => {
    const ps = m.links.map((l) => at.get(l.qid));
    const mx = ps.reduce((s, p) => s + p.x, 0) / ps.length, my = ps.reduce((s, p) => s + p.y, 0) / ps.length;
    return { m, x: cx + (mx - cx) * 0.5, y: cy + (my - cy) * 0.5, r: 22 + Math.min(4, m.links.length) * 4 };
  });
  for (let k = 0; k < 120; k++)
    for (const a of spots)
      for (const b of spots) {
        if (a === b) continue;
        const dx = b.x - a.x || 0.1, dy = b.y - a.y || 0.1, d = Math.hypot(dx, dy), want = a.r + b.r + 46;
        if (d < want) {
          const push = (want - d) / 2;
          (a.x -= (dx / d) * push), (a.y -= (dy / d) * push), (b.x += (dx / d) * push), (b.y += (dy / d) * push);
        }
      }
  for (const s of spots) {
    const d = Math.hypot(s.x - cx, s.y - cy), max = R - 105;
    if (d > max) (s.x = cx + ((s.x - cx) / d) * max), (s.y = cy + ((s.y - cy) / d) * max);
  }
  const lines = svg("svg", { class: "meet-lines", viewBox: `0 0 ${W} ${H}` });
  const map = h("div", { class: "meet-map" }, lines);
  const pct = (p) => `left:${(p.x / W) * 100}%;top:${(p.y / H) * 100}%`;
  const wires = [];
  for (const s of spots)
    for (const l of s.m.links) {
      const b = at.get(l.qid);
      const qx = (s.x + b.x) / 2 + (cx - (s.x + b.x) / 2) * 0.18, qy = (s.y + b.y) / 2 + (cy - (s.y + b.y) / 2) * 0.18;
      const path = svg("path", { d: `M${s.x},${s.y} Q${qx},${qy} ${b.x},${b.y}` });
      lines.append(path);
      wires.push({ s, path });
    }
  const markEls = new Map();
  for (const b of order) {
    // Names sit outside the ring: above the ones at the top, below the rest, so lines never run through them.
    const p = at.get(b.qid);
    const el = h("button", { class: `meet-mark${p.y < cy - 20 ? " up" : ""}`, style: `${pct(p)};${tone(b.kind)}`, title: `Explore from ${name(b.title)}`, onclick: () => navigate(paths.hole([b.qid]), { fresh: true }) }, art("disc", b), h("span", { class: "lbl" }, name(b.title)));
    markEls.set(b.qid, el);
    map.append(el);
  }
  const spotEls = spots.map((s, i) => {
    const below = s.m.links.every((l) => at.get(l.qid).y > s.y + 10);
    const el = h("button", { class: `meet-spot${below ? " up" : ""}`, style: `${pct(s)};${tone(s.m.kind)};--r:${s.r * 2}`, "aria-label": name(s.m.title), onclick: () => pick(i) }, art("disc", s.m), h("span", { class: "lbl" }, name(s.m.title)));
    map.append(el);
    return el;
  });
  const card = h("div", { class: "meet-card", "aria-live": "polite" });
  let on = 0;
  const pick = (i) => {
    on = (i + spots.length) % spots.length;
    const s = spots[on], m = s.m;
    for (const w of wires) w.path.setAttribute("class", w.s === s ? "on" : "");
    // The lit lines go over the rest.
    for (const w of wires) if (w.s === s) lines.append(w.path);
    spotEls.forEach((el, j) => el.classList.toggle("on", j === on));
    for (const [q, el] of markEls) el.classList.toggle("on", joins(m, q));
    map.classList.add("picking");
    const about = m.description ? m.description.charAt(0).toUpperCase() + m.description.slice(1) : meta(m);
    fill(
      card,
      h("span", { class: "kicker" }, "Did you know"),
      h("div", { class: "meet-who", style: tone(m.kind) }, art("poster", m, name(m.title)), h("small", {}, about)),
      h("p", { class: "meet-line" }, sentenceFor(m)),
      h(
        "div",
        { class: "acts" },
        h("button", { class: "btn", onclick: () => navigate(paths.hole([m.links[0].qid, m.qid]), { fresh: true }) }, exploreIcon(), "Explore"),
        bookmarkButton(h("button", { class: "ghost" }), m),
      ),
      h("div", { class: "meet-step" }, h("button", { "aria-label": "Previous", onclick: () => pick(on - 1) }, "←"), h("span", {}, `${on + 1} of ${spots.length}`), h("button", { "aria-label": "Next", onclick: () => pick(on + 1) }, "→")),
    );
  };
  // Arrow keys step through them while the page is up; a sideways swipe on the card does too.
  const keys = (e) => {
    if (!box.isConnected) return removeEventListener("keydown", keys);
    if (e.target.closest?.("input, textarea")) return;
    if (e.key === "ArrowRight") pick(on + 1);
    if (e.key === "ArrowLeft") pick(on - 1);
  };
  addEventListener("keydown", keys);
  let x0 = null;
  card.addEventListener("pointerdown", (e) => (x0 = e.clientX));
  card.addEventListener("pointerup", (e) => {
    if (x0 != null && Math.abs(e.clientX - x0) > 50) pick(on + (e.clientX < x0 ? 1 : -1));
    x0 = null;
  });
  fill(box, card, map);
  pick(0);
}

// A removal can be taken back for a few seconds from the status line.
function undo(sheet, what, back) {
  const line = sheet.querySelector(".status");
  if (!line) return;
  const btn = h("button", { class: "undo", onclick: () => (clearTimeout(t), line.replaceChildren(), back()) }, "Undo");
  line.replaceChildren(`Removed ${what} `, btn);
  const t = setTimeout(() => btn.isConnected && line.replaceChildren(), 6000);
}

// What a bookmark is: its summary and what it's most tied to, with where to go from it.
async function describe(el, b, remove) {
  fill(el, h("div", { "aria-busy": "true" }, bars(100, 92, 60)));
  const r = await api(`/api/room/${b.qid}`).catch(() => null);
  if (el.hidden) return;
  const w = r?.work ?? b;
  const said = w.summary ? w.summary.split(/(?<=[.!?])\s+/).slice(0, 3).join(" ") : "";
  const ties = [...(r?.up ?? []).slice(0, 3).map((x) => ["Drew on", x]), ...(r?.down ?? []).slice(0, 3).map((x) => ["Led to", x]), ...(r?.hands ?? []).slice(0, 3).map((x) => [x.role ?? "Made by", x])].filter(([, x]) => x?.qid && !/^Q\d+$/.test(x.title ?? "")).slice(0, 6);
  postersFor(ties.map(([, x]) => x.qid));
  fill(
    el,
    said ? h("p", { class: "sum" }, said) : null,
    ties.length ? h("div", { class: "ties" }, ties.map(([label, x]) => h("button", { class: "tie", style: tone(x.kind), onclick: () => navigate(paths.hole([b.qid, x.qid]), { fresh: true }) }, art("dot", x, ""), h("span", {}, h("small", {}, label), name(x.title))))) : null,
    h(
      "div",
      { class: "acts" },
      h("button", { class: "btn", onclick: () => navigate(paths.hole([b.qid]), { fresh: true }) }, exploreIcon(), "Explore from here"),
      h("button", { class: "ghost", onclick: () => navigate(paths.work(b.qid), { fresh: true }) }, "Details"),
      w.url ? h("a", { class: "ghost", href: w.url, target: "_blank", rel: "noopener" }, "Wikipedia ↗") : null,
      h("button", { class: "ghost", onclick: remove }, "Remove"),
    ),
  );
}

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
  walked({ key: "t", t: focus ?? "all", title: t ? t.name : "Themes" }, true);
  postersFor([...themes.flatMap((x) => x.top), ...(works?.works ?? [])].map((x) => x.qid));
  if (t && works) ring(map, t, works.works);
  else bubbles(map, themes);
  // A theme gets a plain way back to every theme, above the ring.
  const head = t
    ? h("div", { class: "page-head" }, h("button", { class: "tool", onclick: () => navigate(paths.themes()) }, "← All themes"), h("h1", {}, t.name), h("p", { class: "intro" }, "The works that explore it most. Pick one to start exploring from it."))
    : h("div", { class: "page-head" }, h("h1", {}, "Themes"), h("p", { class: "intro" }, "What stories keep coming back to, read from Wikipedia. The bigger the bubble, the more works explore it."));
  fill(sheet, head, map, t ? h("div", { class: "tags tmotifs" }, t.motifs.slice(0, 14).map((m) => motifTag(m))) : null);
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
    const el = h("button", { class: "tw", style: `${tone(w.kind)};left:${box / 2 + Math.cos(a) * R}px;top:${box / 2 + Math.sin(a) * R}px;animation-delay:${i * 25}ms`, onclick: () => navigate(paths.hole([w.qid]), { fresh: true }), title: w.motifs.join(", ") }, art("disc", w), h("span", { class: "label" }, name(w.title)), h("span", { class: "yr" }, w.motifs[0]));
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
