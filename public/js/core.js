// What every screen shares: building elements, talking to the server, pictures, tooltips and
// moving between screens.
import { initials, bare } from "./text.js";

export const app = document.querySelector("#app");
export const bar = document.querySelector(".bar");
export const touch = matchMedia("(hover: none)").matches;

// Screens finish loading out of order; each bumps its token and drops any answer meant for an
// older one.
export const state = { pageToken: 0, landToken: 0 };

let viewer;
try {
  viewer = localStorage.getItem("viewer");
  if (!viewer) localStorage.setItem("viewer", (viewer = crypto.randomUUID()));
} catch {
  viewer = crypto.randomUUID();
}
export const api = (path, init) => fetch(path, { ...init, headers: { "x-viewer": viewer, "content-type": "application/json" } }).then((r) => r.json());

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat().filter((k) => k != null && k !== false));
  return el;
}
export const svg = (tag, attrs = {}) => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
// Optional pieces are written as `cond ? el : null`; the DOM would print those as "null".
export const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
export const bars = (...widths) => widths.map((w) => h("span", { class: "sk line", style: `width: ${w}%` }));
export const tone = (k) => `--k: var(--${["film", "game", "album", "series", "book", "comic", "person", "company", "group", "school", "place", "event"].includes(k) ? k : k === "song" || k === "band" ? "album" : "other"})`;

// Pictures fade in once decoded, over a shimmering box. A picture already seen this visit is
// shown at once, so re-rendering a panel or a disc never flashes.
const shown = new Set();
// A picture that fails to load gives way to the box's fallback (initials or a mark), not a hole.
function img(src, fallback) {
  const el = h("img", { src, alt: "", decoding: "async" });
  if (shown.has(src)) return el.classList.add("in"), (el.style.transition = "none"), el;
  el.addEventListener("load", () => (shown.add(src), el.classList.add("in")), { once: true });
  el.addEventListener("error", () => (fallback != null ? (el.parentNode?.classList.remove("has"), el.replaceWith(fallback)) : el.classList.add("in", "broken")), { once: true });
  return el;
}

// Posters come from one cached endpoint that is slow the first time per work; ask once per
// work per visit. A work without a poster is remembered as null so its box stops waiting.
export const posters = new Map();
const asking = new Map();
export async function postersFor(qids) {
  const want = [...new Set(qids)].filter((q) => q && !posters.has(q) && !asking.has(q));
  for (let i = 0; i < want.length; i += 80) {
    const part = want.slice(i, i + 80);
    const got = api(`/api/posters?q=${part.join(",")}`)
      .catch(() => ({}))
      .then((res) => {
        for (const q of part) posters.set(q, res?.[q] ?? null), asking.delete(q);
        settle();
      });
    for (const q of part) asking.set(q, got);
  }
  await Promise.all([...new Set(qids.map((q) => asking.get(q)).filter(Boolean))]);
  return posters;
}

// Art for a work whose poster is not known yet is a placeholder that swaps itself for the real
// thing when the poster lookup lands, wherever it was drawn.
let waiting = [];
let stray = null;
export function art(cls, x, fallback = initials(x.title), alt) {
  if (posters.has(x.qid)) {
    const src = posters.get(x.qid) ?? alt;
    return h("span", { class: `${cls}${src ? " has" : ""}`, style: tone(x.kind) }, src ? img(src, fallback) : fallback);
  }
  const el = h("span", { class: `${cls} sk`, style: tone(x.kind) });
  waiting.push([el, x.qid, () => art(cls, x, fallback, alt)]);
  // Nothing may wait forever: anything drawn without a lookup gets one.
  if (!stray) (stray = new Set()), queueMicrotask(() => (postersFor([...stray]), (stray = null)));
  stray.add(x.qid);
  return el;
}
function settle() {
  waiting = waiting.filter(([el, qid, make]) => {
    if (!posters.has(qid)) return true;
    if (el.parentNode) el.replaceWith(make());
    return false;
  });
}

const tip = document.querySelector(".quote");
const at = (e) => {
  tip.hidden = false;
  tip.style.left = `${Math.min(e.clientX + 14, innerWidth - 360)}px`;
  tip.style.top = `${e.clientY + 16}px`;
};
export const showQuote = (e, text, line) => {
  if (!text) return;
  tip.replaceChildren(`“${bare(text)}”`, h("small", {}, line ?? ""));
  at(e);
};
export const showNote = (e, text) => (tip.replaceChildren(text), at(e));
export const hideQuote = () => (tip.hidden = true);

// Cross-fade between screens where the browser can; a transition that aborts must still swap.
export function swap(fn) {
  if (!document.startViewTransition || document.hidden) return fn();
  let ran = false;
  const once = () => ran || ((ran = true), fn());
  const t = document.startViewTransition(once);
  // A transition cut short by the next one is normal here, not an error.
  t.ready.catch(() => {});
  t.updateCallbackDone.catch(() => {});
  t.finished.catch(() => {}).finally(once);
  // A tab that isn't painting never starts the transition; the screen must change regardless.
  setTimeout(once, 400);
}

// Every move to another screen goes through the address bar, so back, reload and shared links
// all land on the same screen. `fresh` starts a new trail.
let router = () => {};
export const setRouter = (fn) => (router = fn);
export function navigate(path, { fresh = false } = {}) {
  history.pushState({}, "", path);
  router({ fresh });
}
// A plain link that still opens in a new tab with a modifier key or middle click.
export const link = (path, { fresh, ...attrs }, ...kids) =>
  h("a", { ...attrs, href: path, onclick: (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    navigate(path, { fresh });
  } }, ...kids);

export const motifTag = (m, title) => h("button", { class: "tag", title: title ?? null, onclick: () => navigate(`/motif/${encodeURIComponent(m.id)}`) }, m.name, m.others || m.n ? h("small", {}, String(m.others ?? m.n)) : null);
