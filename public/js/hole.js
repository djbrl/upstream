// The explorer: start from one thing and keep going. Each click opens what that thing connects to,
// fanned out away from where you came from, and nothing already shown goes away, so the sheet
// keeps growing the deeper you go. The address holds the path, so a reload or a shared link
// lands on the same sheet.
import { h, svg, fill, api, art, tone, postersFor, app, state, navigate, swap, showQuote, showNote, hideQuote } from "./core.js";
import { BRAND, KIND, name, meta, paths, short, knownFor, WORKISH, yearText } from "./text.js";
import { leaveGraph, KEY, keyOf } from "./graph.js";
import { bookmarkButton, savedPaths, savePath as keepPath, forgetPath } from "./keep.js";

// Why a neighbour is here, said from the thing it's around. `way` is which end drew on which.
// Each says what it did to the thing you're on, by name, so a label never hangs on "it".
const WAY = {
  out: { INSPIRED_BY: (it) => `inspired ${it}`, ADAPTS: (it) => `source of ${it}`, SUCCEEDS: (it) => `came before ${it}`, REFERENCES: (it) => `${it} nods to it` },
  in: { INSPIRED_BY: (it) => `drew on ${it}`, ADAPTS: (it) => `adapts ${it}`, SUCCEEDS: (it) => `follows ${it}`, REFERENCES: (it) => `nods to ${it}` },
};
function reason(n, c) {
  const full = c ? name(c.title) : "it";
  const it = full.length > 22 ? `${full.slice(0, 20).trimEnd()}…` : full;
  const via = n.via ? name(n.via) : "";
  if (n.how === "HANDS") return `also by ${via}`;
  if (n.how === "HOP") return `through ${via}`;
  if (n.how === "SERIES") return "same series";
  if (n.how === "ERA") return `also ${n.year - (n.year % 10)}s`;
  if (n.how === "KIND") return "also famous";
  if (n.how === "MOTIF") return `also about ${n.via}`;
  if (n.how === "GENRE") return `also ${n.via.toLowerCase()}`;
  if (n.how === "KIN") return `also drew on ${via}`;
  if (n.how === "NEAR") return n.way === "out" ? `on ${it}'s page` : `mentions ${it}`;
  if (n.how === "MADE" || n.how === "CREDITS") return n.via ?? "made it";
  if (WAY[n.way]?.[n.how]) return via ? (n.way === "out" ? `inspired ${via}` : `drew on ${via}`) : WAY[n.way][n.how](it);
  return n.via ?? "tied to it";
}
// The same, as a sentence for the line's tooltip.
function sentence(c, n) {
  const [a, b] = [name(c.title), name(n.title)];
  const via = n.via ? name(n.via) : "";
  if (n.how === "HANDS") return `${via} worked on ${a} and ${b}`;
  if (n.how === "HOP") return `${a} → ${via} → ${b}`;
  if (n.how === "SERIES") return `${a} and ${b} share a name`;
  if (n.how === "ERA") return `${b} came out the same decade`;
  if (n.how === "KIND") return `${b} is another well-known one`;
  if (n.how === "MOTIF") return `${a} and ${b} are both about ${n.via}`;
  if (n.how === "GENRE") return `${a} and ${b} are both ${n.via.toLowerCase()}`;
  if (n.how === "KIN") return `${a} and ${b} both drew on ${via}`;
  if (n.how === "NEAR") return n.way === "out" ? `${a}'s page mentions ${b}` : `${b}'s page mentions ${a}`;
  if (n.how === "MADE") return `${a} worked on ${b}${n.via ? `, ${n.via}` : ""}`;
  if (n.how === "CREDITS") return `${b} worked on ${a}${n.via ? `, ${n.via}` : ""}`;
  if (via) return n.way === "out" ? `${via}, who made ${a}, drew on ${b}` : `${b} drew on ${via}, who made ${a}`;
  return n.way === "out" ? `${a} drew on ${b}` : `${b} drew on ${a}`;
}

// The sheet. `path` is everything opened, in the order it was opened, and is never cut: going back
// to something only moves `at`. Each opened thing remembers the one it was opened from, so the way
// you went is a tree of every turn, and the route to where you are is one branch of it.
const H = { stage: null, world: null, lines: null, card: null, bar: null, crumbs: null, nodes: new Map(), edges: [], path: [], at: null, cam: { x: 0, y: 0, k: 1 }, token: 0, lit: [], grid: new Map() };

export async function openHole(qids, fresh = false, hash = "") {
  leaveGraph();
  state.pageToken++;
  const token = ++H.token;
  qids = [...new Set(qids.filter((q) => /^Q\d+$/.test(q)))].slice(0, 60);
  if (!qids.length) return navigate(paths.home());
  const at = qids.includes(hash) ? hash : qids.at(-1);
  // The same sheet, or the same with more opened on it, carries on; anything else starts over.
  // Going back to a shorter address on the same sheet only moves you; the sheet stays.
  const live = !fresh && H.stage?.isConnected;
  if (live && qids.length <= H.path.length && qids.every((q, i) => H.path[i] === q)) return focus(H.nodes.get(at));
  const same = live && H.path.every((q, i) => qids[i] === q);
  if (!same) build();
  const todo = qids.filter((q) => !H.path.includes(q));
  // Everything still to open is asked for at once; placing them stays in order.
  const got = await Promise.all(todo.map((q, i) => api(`/api/next/${q}?from=${todo[i - 1] ?? H.path.at(-1) ?? ""}`).catch(() => null)));
  if (token !== H.token) return;
  await postersFor([...new Set(got.flatMap((r) => (r ? [r.centre.qid, ...r.next.slice(0, 16).map((n) => n.qid)] : [])))]);
  if (token !== H.token) return;
  todo.forEach((q, i) => got[i]?.centre && place(q, got[i]));
  // Nothing could be opened: say so rather than leaving an empty sheet.
  if (!H.path.length) return fill(H.card, h("p", { class: "lost" }, "This isn't on the map. Try the search."));
  focus(H.nodes.get(H.path.includes(at) ? at : H.path.at(-1)));
  if (hash === "share") share(qids.filter((q) => H.path.includes(q)));
}

function build() {
  H.nodes = new Map();
  H.edges = [];
  H.path = [];
  H.at = null;
  H.lit = [];
  H.grid = new Map();
  H.lines = svg("svg", { class: "hole-lines" });
  // Its map, on the opened thing itself; a double click on anything does the same.
  H.mapBtn = h("button", { class: "to-map", title: "Its details: what went into it and what came out of it", onclick: (e) => (e.stopPropagation(), H.at && openMap(H.nodes.get(H.at))) }, "Details ↗");
  H.world = h("div", { class: "hole-world" }, H.lines, H.mapBtn);
  H.stage = h("div", { class: "hole-view" }, H.world);
  H.card = h("aside", { class: "hole-card" });
  H.key = h("div", { class: "key hole-key" });
  H.crumbs = h("nav", { class: "hole-path", "aria-label": "Your path" });
  H.saved = h("div", { class: "saved-list", hidden: true });
  const savedBtn = h("button", { class: "tool", onclick: () => toggleSaved() }, "Paths");
  H.bar = h(
    "div",
    { class: "hole-bar" },
    H.crumbs,
    // On a phone the tools fold behind one button, so the path and the graph keep the room.
    h("button", { class: "tool more", "aria-label": "Path tools", "aria-expanded": "false", onclick: (e) => e.currentTarget.setAttribute("aria-expanded", String(e.currentTarget.nextSibling.classList.toggle("open"))) }, "⋯"),
    h(
      "div",
      { class: "hole-tools" },
      h("button", { class: "tool", onclick: () => share(route(H.nodes.get(H.at))) }, "Share"),
      h("button", { class: "tool", onclick: (e) => savePath(e.currentTarget) }, "Save path"),
      savedBtn,
      h("button", { class: "tool", title: "Clear the path and start again from here", onclick: () => H.at && navigate(paths.hole([H.at]), { fresh: true }) }, "Start over"),
      H.saved,
    ),
  );
  H.cam = { x: innerWidth / 2, y: innerHeight / 2 + 30, k: innerWidth < 760 ? 0.62 : 1 };
  pan();
  swap(() => {
    document.body.className = "holing";
    app.replaceChildren(H.stage, H.bar, H.card, H.key);
  });
}

// Open one thing on the sheet and fan out what it leads to, away from where it was opened from.
function place(qid, r) {
  let c = H.nodes.get(qid);
  const from = c?.parent ?? H.nodes.get(H.at ?? H.path.at(-1)) ?? null;
  if (!c) {
    // Not on the sheet yet (opened from the card, or a link): beside what it was opened from.
    const [x, y] = from ? free(from, 280) : [0, 0];
    c = add({ ...r.centre }, x, y, from);
    if (from) wire(from, c, null);
  }
  c.open = true;
  H.path.push(qid);
  H.at = qid;
  const facing = c.parent ? Math.atan2(c.y - c.parent.y, c.x - c.parent.x) : -Math.PI / 2;
  const fresh = r.next.filter((n) => !H.nodes.has(n.qid)).slice(0, 12);
  const spread = c.parent ? Math.PI * 1.15 : Math.PI * 2 * (1 - 1 / Math.max(2, fresh.length));
  fresh.forEach((n, i) => {
    const t = fresh.length === 1 ? 0 : i / (fresh.length - 1) - 0.5;
    let a = facing + t * spread;
    let R = (c.parent ? 250 : 270) + (i % 2) * 90;
    // Step outwards until it's clear of everything already on the sheet.
    for (let k = 0; k < 6 && crowded(c.x + Math.cos(a) * R, c.y + Math.sin(a) * R); k++) (R += 70), (a += 0.06);
    wire(c, add(n, c.x + Math.cos(a) * R, c.y + Math.sin(a) * R, c), n);
  });
  // Something already on the sheet that this connects to gets a line back to it.
  for (const n of r.next.slice(0, 16)) {
    const m = H.nodes.get(n.qid);
    if (m && m !== c && !linked(c, m)) wire(c, m, n, true);
  }
}

// Nodes go in a coarse grid, so finding room near a spot doesn't look at the whole sheet.
const CELL = 120;
const cell = (x, y) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
function crowded(x, y) {
  const [i, j] = [Math.floor(x / CELL), Math.floor(y / CELL)];
  for (let a = i - 1; a <= i + 1; a++)
    for (let b = j - 1; b <= j + 1; b++) for (const n of H.grid.get(`${a},${b}`) ?? []) if (Math.hypot(n.x - x, n.y - y) < CELL) return true;
  return false;
}
function free(c, R) {
  let a = 0;
  for (let k = 0; k < 24 && crowded(c.x + Math.cos(a) * R, c.y + Math.sin(a) * R); k++) (a += 0.9), k % 6 === 5 && (R += 90);
  return [c.x + Math.cos(a) * R, c.y + Math.sin(a) * R];
}
const linked = (a, b) => a.adj.some((e) => e.a === b || e.b === b);

function add(d, x, y, parent) {
  const why = h("span", { class: "why" });
  const label = h("span", { class: "label" }, name(d.title));
  const el = h("button", { class: "hn far", style: `${tone(d.kind)};left:${x}px;top:${y}px`, "data-qid": d.qid }, h("span", { class: "ring" }, art("disc", d)), h("span", { class: "cap" }, label, why));
  const n = { qid: d.qid, title: d.title, kind: d.kind, year: d.year, x, y, el, why, label, open: false, parent, adj: [], role: "far", said: "" };
  // Two things with one name (a film and its game) say which is which.
  const twins = [...H.nodes.values()].filter((m) => name(m.title) === name(d.title));
  for (const m of twins.length ? [...twins, n] : []) m.label.textContent = `${name(m.title)} · ${[KIND[m.kind]?.toLowerCase(), m.year ? yearText(m.year) : ""].filter(Boolean).join(" ")}`;
  // One click opens it here; a double click goes to its map. The single click waits a moment so a
  // double click doesn't open it first.
  let wait;
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    clearTimeout(wait);
    if (e.detail >= 2) return openMap(n);
    wait = setTimeout(() => go(n), e.detail ? 220 : 0);
  });
  el.addEventListener("pointerenter", () => light(n));
  el.addEventListener("pointerleave", () => light(null));
  H.world.append(el);
  H.nodes.set(d.qid, n);
  const k = cell(x, y);
  if (!H.grid.has(k)) H.grid.set(k, []);
  H.grid.get(k).push(n);
  return n;
}
function wire(a, b, n, loop = false) {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const d = `M${a.x},${a.y} Q${mx - (b.y - a.y) * 0.08},${my + (b.x - a.x) * 0.08} ${b.x},${b.y}`;
  const line = svg("path", { d, class: loop ? "loop" : "" });
  const hit = svg("path", { d, class: "hitline" });
  const said = n ? sentence(a, n) : `${name(a.title)} → ${name(b.title)}`;
  hit.addEventListener("mousemove", (ev) => (n?.quote ? showQuote(ev, n.quote, said) : showNote(ev, said)));
  hit.addEventListener("mouseleave", hideQuote);
  H.lines.prepend(line, hit);
  const e = { a, b, n, line, hit, loop, said, cls: "" };
  H.edges.push(e);
  a.adj.push(e);
  b.adj.push(e);
}

// Clicking something opened moves you back to it, keeping everything; anything else opens.
function go(n) {
  hideQuote();
  if (n.open) {
    // Clicking where you already are brings a closed card back.
    if (n.qid === H.at) return showCard(true);
    history.pushState({}, "", paths.hole(H.path, n.qid));
    return focus(n);
  }
  const token = ++H.token;
  n.el.classList.add("busy");
  api(`/api/next/${n.qid}?from=${n.parent?.qid ?? ""}`)
    .catch(() => null)
    .then(async (r) => {
      if (r?.centre) await postersFor([n.qid, ...r.next.slice(0, 16).map((x) => x.qid)]);
      if (token !== H.token) return;
      n.el.classList.remove("busy");
      // A failed open says so on the node, and a second click tries again.
      if (!r?.centre) return ((n.why.textContent = "Couldn't open. Try again"), (n.said = n.why.textContent), n.el.classList.add("failed"));
      n.el.classList.remove("failed");
      H.at = n.parent?.qid ?? H.at;
      place(n.qid, r);
      history.pushState({}, "", paths.hole(H.path, n.qid));
      focus(n);
    });
}

// From the first thing opened to this one, through what each was opened from.
function route(c) {
  const out = [];
  for (let n = c; n && !out.includes(n.qid); n = n.parent) if (n.open) out.unshift(n.qid);
  return out;
}

// The opened thing sits in the middle, large; the way here is drawn heavy and the other turns
// lighter; what it leads to is named; everything else steps back. Only what changed is touched,
// so a long run stays quick.
// The same colour key as the map, for the kinds on screen.
function drawKey() {
  const here = new Set([...H.nodes.values()].filter((n) => n.role !== "far").map((n) => keyOf(n.kind)));
  H.key?.replaceChildren(...KEY.filter(([k]) => here.has(k)).map(([k, label]) => h("span", { style: tone(k), "data-k": k }, h("i"), label)));
}

function focus(c) {
  if (!c) return;
  H.at = c.qid;
  queueMicrotask(drawKey);
  document.title = `${name(c.title)} · ${BRAND}`;
  const here = new Set(route(c));
  const near = new Map();
  for (const e of c.adj) {
    const m = e.a === c ? e.b : e.a;
    if (!near.has(m)) near.set(m, e.n && e.a === c ? reason(e.n, c) : "");
  }
  for (const n of H.nodes.values()) {
    const role = n === c ? "focus" : n.open ? (here.has(n.qid) ? "path" : "opened") : near.has(n) ? "near" : "far";
    const said = role === "near" ? near.get(n) : role === "far" ? "" : meta(n);
    if (role !== n.role) ((n.el.className = `hn ${role}`), (n.role = role));
    if (said !== n.said) ((n.why.textContent = said), (n.said = said));
  }
  for (const e of H.edges) {
    // A line is part of the way when it joins an opened thing to the one it was opened from.
    const way = e.b.open && e.b.parent === e.a;
    const cls = way ? (here.has(e.b.qid) ? "way route" : "way") : `${e.loop ? "loop " : ""}${e.a === c || e.b === c ? "here" : ""}`;
    if (cls !== e.cls) {
      if (way && !e.cls.startsWith("way")) draw(e.line);
      e.line.setAttribute("class", cls);
      e.hit.setAttribute("class", `hitline${e.a === c || e.b === c || way ? " live" : ""}`);
      e.cls = cls;
    }
  }
  // The way goes over the other lines.
  for (const e of H.edges) if (e.cls.startsWith("way")) H.lines.append(e.line, e.hit);
  H.mapBtn.style.cssText = `left:${c.x + 40}px;top:${c.y - 46}px`;
  // Glide so it's in the middle.
  H.world.classList.add("glide");
  // On a wide screen the card sits at the bottom left, so the middle is what's right of it.
  const left = innerWidth > 1000 && !H.card.hidden ? 380 : 0;
  H.cam.x = left + (innerWidth - left) / 2 - c.x * H.cam.k;
  H.cam.y = innerHeight / 2 + 30 - c.y * H.cam.k;
  pan();
  clearTimeout(H.glide);
  H.glide = setTimeout(() => H.world?.classList.remove("glide"), 650);
  state.hole = { qids: [...H.path], at: c.qid };
  crumbs();
  card(c);
}
const draw = (line) => requestAnimationFrame(() => {
  const L = line.getTotalLength();
  line.animate([{ strokeDasharray: `${L}`, strokeDashoffset: `${L}` }, { strokeDasharray: `${L}`, strokeDashoffset: "0" }], { duration: 600, easing: "cubic-bezier(.2,.7,.2,1)" });
});

// The chips show the route to where you are, the same chain Share sends; side turns stay on the sheet.
function crumbs() {
  const way = route(H.nodes.get(H.at));
  H.crumbs.replaceChildren(
    ...way.flatMap((q, i) => {
      const n = H.nodes.get(q);
      const b = h("button", { class: `crumb${q === H.at ? " here" : ""}`, style: tone(n.kind), onclick: () => go(n) }, art("dot", n, ""), name(n.title));
      return i ? [h("i", { "aria-hidden": "true" }, "›"), b] : [b];
    }),
  );
  H.crumbs.querySelector(".here")?.scrollIntoView({ inline: "nearest", block: "nearest" });
}

// The card says what the opened thing is and a few of the things it's most tied to, with
// Wikipedia and a bookmark.
const LINKS = [["up", "Drew on"], ["down", "Led to"], ["hands", "Made by"], ["made", "Made"]];
// The card can be closed; it stays closed as you move until you click the node you're on.
function showCard(on) {
  H.card.hidden = !on;
}

async function card(c) {
  const token = H.token, at = c.qid;
  // On a phone the card starts folded to its title row, so the graph has the screen; tapping opens it.
  if (innerWidth <= 760 && !H.card.dataset.kept) H.card.classList.add("min");
  const top = h("div", { class: "top", "aria-expanded": String(!H.card.classList.contains("min")), onclick: (e) => innerWidth <= 760 && (e.currentTarget.setAttribute("aria-expanded", String(!H.card.classList.toggle("min"))), (H.card.dataset.kept = H.card.classList.contains("min") ? "" : "1")) }, art("poster", c, name(c.title)), h("div", {}, h("strong", {}, name(c.title)), h("small", {}, meta(c))));
  const body = h("div", { class: "body", "aria-busy": "true" }, h("span", { class: "sk line" }), h("span", { class: "sk line" }), h("span", { class: "sk line short" }));
  const wiki = h("a", { class: "ghost", target: "_blank", rel: "noopener", hidden: true }, "Wikipedia ↗");
  const markBtn = h("button", { class: "ghost", "aria-pressed": "false" }, "Bookmark");
  bookmarkButton(markBtn, c);
  const shut = h("button", { class: "shut", "aria-label": "Close", title: "Close (click the node to bring it back)", onclick: () => showCard(false) }, "×");
  H.card.replaceChildren(shut, top, body, h("div", { class: "acts" }, wiki, markBtn));
  const r = await api(`/api/room/${c.qid}`).catch(() => null);
  if (token !== H.token || H.at !== at || !r?.work) return body.replaceChildren();
  const w = r.work;
  const who = WORKISH.has(w.kind) ? "" : knownFor(w.known) || short(w.description);
  const said = w.summary ? w.summary.split(/(?<=[.!?])\s+/).slice(0, 3).join(" ") : "";
  const shown = new Set([c.qid]);
  const links = [];
  for (const [key, label] of LINKS)
    for (const x of (r[key] ?? []).slice(0, 4)) {
      if (links.length >= 6 || !x?.qid || shown.has(x.qid) || /^Q\d+$/.test(x.title ?? "")) continue;
      shown.add(x.qid);
      const sub = x.role && (key === "hands" || key === "made") ? x.role : label;
      links.push(h("button", { class: "tie", style: tone(x.kind), onclick: () => goTo(x) }, art("dot", x, ""), h("span", {}, h("small", {}, sub), name(x.title))));
    }
  postersFor([...shown]);
  body.removeAttribute("aria-busy");
  fill(body, who ? h("p", { class: "who" }, who) : null, said ? h("p", { class: "sum" }, said) : null, links.length ? h("div", { class: "ties" }, links) : null);
  if (w.url) ((wiki.href = w.url), (wiki.hidden = false));
  bookmarkButton(markBtn, w);
}

// Its map, remembering the sheet so the map can bring you back to it.
function openMap(n) {
  state.hole = { qids: [...H.path], at: H.at };
  navigate(paths.work(n.qid));
}

// Something named on the card: open it on the sheet, beside what you're on if it isn't there yet.
function goTo(x) {
  let n = H.nodes.get(x.qid);
  if (!n) {
    const c = H.nodes.get(H.at);
    const [px, py] = free(c, 280);
    n = add({ qid: x.qid, title: x.title, kind: x.kind, year: x.year }, px, py, c);
    wire(c, n, null);
  }
  go(n);
}

// Sharing a path: from the first thing to this one, every step and why it follows, with a link
// that opens the same route.
function share(chain) {
  const steps = chain.map((q) => H.nodes.get(q)).filter(Boolean);
  if (!steps.length) return;
  const url = `${location.origin}${paths.hole(steps.map((n) => n.qid))}#share`;
  // Each link says which way the influence ran: ↓ the next one built on this, ↑ it's where this came from.
  const why = (a, b) => {
    const e = a.adj.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
    if (!e) return "";
    const flows = e.n && WAY[e.n.way]?.[e.n.how];
    if (!flows) return e.said;
    const later = e.n.way === "in" ? e.b : e.a;
    return [h("b", { class: "dir", "aria-hidden": "true" }, later === b ? "↓" : "↑"), e.said];
  };
  const first = steps[0], last = steps.at(-1);
  const copy = h("button", { class: "btn" }, "Copy link");
  copy.onclick = async () => {
    if (navigator.share && matchMedia("(hover: none)").matches) return navigator.share({ title: `${name(first.title)} to ${name(last.title)}`, url }).catch(() => {});
    await navigator.clipboard?.writeText(url).catch(() => {});
    copy.textContent = "Copied";
  };
  const close = () => sheet.close();
  const sheet = h(
    "dialog",
    { class: "share-sheet", onclick: (e) => e.target === sheet && close() },
    h(
      "div",
      { class: "share-card", role: "dialog", "aria-label": "Share this path" },
      h("button", { class: "x", "aria-label": "Close", onclick: close }, "×"),
      h("p", { class: "count" }, steps.length > 1 ? `${steps.length - 1} ${steps.length === 2 ? "step" : "steps"}` : "Start"),
      h("h2", {}, name(first.title), steps.length > 1 ? h("i", {}, " to ") : null, steps.length > 1 ? name(last.title) : null),
      h(
        "ol",
        { class: "chain" },
        steps.flatMap((n, i) => [
          i ? h("li", { class: "link" }, why(steps[i - 1], n)) : null,
          h("li", { style: tone(n.kind) }, h("button", { class: "stop", onclick: () => (close(), go(n)) }, art("disc", n), h("span", {}, h("strong", {}, name(n.title)), h("small", {}, meta(n))))),
        ]).filter(Boolean),
      ),
      h("div", { class: "acts" }, copy, h("button", { class: "ghost", onclick: close }, "Close")),
    ),
  );
  // A real dialog: Escape closes it and the sheet behind can't be reached meanwhile.
  sheet.addEventListener("close", () => {
    sheet.remove();
    if (location.hash === "#share") history.replaceState({}, "", paths.hole(H.path, H.at));
  });
  document.body.append(sheet);
  sheet.showModal();
}

function savePath(btn) {
  if (!H.path.length) return;
  const first = H.nodes.get(H.path[0]), at = H.nodes.get(H.at);
  keepPath({ qids: [...H.path], at: H.at, title: first === at ? name(first.title) : `${name(first.title)} to ${name(at.title)}`, n: H.path.length });
  btn.textContent = "✓ Path saved";
  setTimeout(() => (btn.textContent = "Save path"), 1600);
  if (!H.saved.hidden) toggleSaved(true);
}
function toggleSaved(open = H.saved.hidden) {
  H.saved.hidden = !open;
  if (!open) return;
  const list = savedPaths();
  fill(
    H.saved,
    list.length
      ? list.map((p) =>
          h(
            "div",
            { class: "saved-row" },
            h("button", { class: "open", onclick: () => ((H.saved.hidden = true), navigate(paths.hole(p.qids, p.at), { fresh: true })) }, h("strong", {}, p.title), h("small", {}, `${p.n} ${p.n === 1 ? "step" : "steps"}`)),
            h("button", { class: "x", "aria-label": "Remove", onclick: () => (forgetPath(p.when), toggleSaved(true)) }, "×"),
          ),
        )
      : h("p", { class: "none" }, "Nothing saved yet"),
  );
}

function light(n) {
  for (const e of H.lit) e.line.classList.remove("on");
  H.lit = n ? n.adj : [];
  H.world.classList.toggle("lit", Boolean(n));
  for (const e of H.lit) e.line.classList.add("on");
}

// Drag to look around, wheel or pinch to zoom.
const pan = () => (H.world.style.transform = `translate(${H.cam.x}px, ${H.cam.y}px) scale(${H.cam.k})`);
function zoomAt(x, y, k) {
  k = Math.min(1.8, Math.max(0.25, k));
  H.cam.x = x - ((x - H.cam.x) * k) / H.cam.k;
  H.cam.y = y - ((y - H.cam.y) * k) / H.cam.k;
  H.cam.k = k;
  pan();
}
const touches = new Map();
let drag = null, pinch = null;
addEventListener("pointerdown", (e) => {
  if (!H.stage?.isConnected || !H.stage.contains(e.target) || e.target.closest(".hn")) return;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size === 2) {
    const [p, q] = [...touches.values()];
    pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), k: H.cam.k };
    drag = null;
  } else drag = { x: e.clientX - H.cam.x, y: e.clientY - H.cam.y };
  H.stage.classList.add("dragging");
});
addEventListener("pointermove", (e) => {
  if (!touches.has(e.pointerId)) return;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && touches.size === 2) {
    const [p, q] = [...touches.values()];
    zoomAt((p.x + q.x) / 2, (p.y + q.y) / 2, (pinch.k * Math.hypot(p.x - q.x, p.y - q.y)) / pinch.d);
  } else if (drag) ((H.cam.x = e.clientX - drag.x), (H.cam.y = e.clientY - drag.y), pan());
});
const lift = (e) => {
  touches.delete(e.pointerId);
  if (touches.size < 2) pinch = null;
  if (!touches.size) ((drag = null), H.stage?.classList.remove("dragging"));
};
addEventListener("pointerup", lift);
addEventListener("pointercancel", lift);
addEventListener("wheel", (e) => {
  if (!H.stage?.isConnected || !H.stage.contains(e.target)) return;
  e.preventDefault();
  zoomAt(e.clientX, e.clientY, H.cam.k * Math.exp(-e.deltaY * 0.0015));
}, { passive: false });
