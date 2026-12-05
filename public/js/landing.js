// The front door: a big search, works to start from, unlikely twins, and a way to pick a few
// favourites and see what they add up to.
import { h, fill, bars, tone, api, art, posters, postersFor, app, state, navigate, link } from "./core.js";
import { BRAND, name, meta, family, paths } from "./text.js";
import { search } from "./search.js";
import { twinCard } from "./pages.js";

const STARTS = ["Dark Souls", "Stranger Things", "Kid A", "Spirited Away", "Blade Runner", "Hollow Knight", "Twin Peaks", "Pet Sounds", "Akira", "Alien", "The Legend of Zelda", "Berserk"];
const CHIPS = [["", "All"], ["film", "Films"], ["game", "Games"], ["album", "Albums"], ["series", "Shows"]];

export async function landing() {
  document.body.className = "landing";
  document.title = BRAND;
  state.pickHook = null;
  const token = ++state.landToken;
  const ghost = () => h("div", { class: "cover ghost", "aria-hidden": "true" }, h("span", { class: "art sk" }), ...bars(72, 40));
  const backdrop = h("div", { class: "backdrop", "aria-hidden": "true" });
  const shelf = h("section", { class: "shelf", hidden: true });
  const wall = h("section", { class: "wall" }, h("h2", {}, "Start here"), STARTS.map(ghost));
  const twinsShelf = h("section", { class: "twins-shelf", hidden: true });
  // Choosing favourites: the wall turns into well-known works to tick, and a tray collects them.
  const chosen = new Map();
  let picking = false;
  const tray = h("div", { class: "tray", hidden: true });
  const drawTray = () => {
    tray.hidden = !picking;
    const list = [...chosen.values()];
    fill(
      tray,
      list.slice(-6).map((x) => art("dot", x, "")),
      h("span", { class: "count" }, list.length ? `${list.length} picked` : "Pick a few you love"),
      h("button", { class: "act main", disabled: list.length < 2, onclick: () => {
        for (const x of list) api("/api/like", { method: "POST", body: JSON.stringify({ qid: x.qid, on: true }) }).catch(() => {});
        navigate(paths.picks(list.map((x) => x.qid)), { fresh: true });
      } }, "Show my rabbit hole →"),
    );
  };
  const toggle = (x, el) => {
    if (chosen.has(x.qid)) chosen.delete(x.qid);
    else chosen.set(x.qid, x);
    for (const c of app.querySelectorAll(`.cover[data-qid="${x.qid}"]`)) c.classList.toggle("on", chosen.has(x.qid));
    drawTray();
  };
  const cover = (x, sub, i) =>
    h(
      "button",
      { class: `cover${chosen.has(x.qid) ? " on" : ""}`, "data-kind": x.kind, "data-qid": x.qid, style: `animation-delay: ${i * 30}ms`, "aria-pressed": picking ? String(chosen.has(x.qid)) : null, onclick: (e) => (picking ? toggle(x, e.currentTarget) : navigate(paths.work(x.qid), { fresh: true })) },
      art("art", x, name(x.title)),
      h("span", { class: "tick", "aria-hidden": "true" }, "✓"),
      h("strong", {}, name(x.title)),
      h("small", {}, sub),
    );
  const startPicking = async () => {
    picking = true;
    state.pickHook = (x) => (toggle(x), postersFor([x.qid]));
    pickButton.remove();
    drawTray();
    fill(wall, h("h2", {}, "Pick a few you love"), Array.from({ length: 24 }, ghost));
    wall.scrollIntoView({ behavior: "smooth", block: "start" });
    const list = await api("/api/popular").catch(() => []);
    if (token !== state.landToken) return;
    postersFor(list.map((x) => x.qid));
    fill(wall, h("h2", {}, "Pick a few you love"), list.map((x, i) => cover(x, meta(x), i)));
    filter();
  };
  const pickButton = h("button", { class: "act main pickbtn", onclick: startPicking }, "Pick a few you love");
  let only = "";
  const filter = () => {
    for (const c of app.querySelectorAll(".cover[data-kind]")) c.hidden = Boolean(only) && family(c.dataset.kind) !== only;
  };
  const chips = h(
    "div",
    { class: "chips", role: "group", "aria-label": "Show only" },
    CHIPS.map(([k, label]) =>
      h("button", { class: "chip", style: k ? tone(k) : null, "aria-pressed": String(k === only), onclick: (e) => {
        only = k;
        for (const c of chips.children) c.setAttribute("aria-pressed", String(c === e.currentTarget));
        filter();
      } }, k ? h("i") : null, label),
    ),
  );
  app.replaceChildren(
    h(
      "section",
      { class: "land" },
      backdrop,
      h(
        "div",
        { class: "hero" },
        h("h1", {}, "Every work has roots. ", h("span", {}, "Follow them.")),
        h("p", { class: "sub" }, "See what a film, game, album or show drew on, and what it went on to inspire."),
        search(true),
        chips,
        pickButton,
      ),
      shelf,
      wall,
      twinsShelf,
    ),
    tray,
  );
  // Works in different media that never touched yet are about the same things.
  api("/api/themes").then((r) => {
    if (token !== state.landToken || !r?.twins?.length) return;
    postersFor(r.twins.slice(0, 6).flatMap((t) => [t.a.qid, t.b.qid]));
    twinsShelf.hidden = false;
    fill(twinsShelf, h("h2", {}, "Unlikely twins"), h("div", { class: "twins" }, r.twins.slice(0, 6).map(twinCard)), link(paths.themes(), { class: "act", fresh: true }, "Every theme →"));
  }).catch(() => {});
  const [found, forYou] = await Promise.all([
    Promise.all(STARTS.map((t) => api(`/api/search?q=${encodeURIComponent(t)}`).then((r) => r.find((x) => x.seed) ?? r[0]).catch(() => null))),
    api("/api/for-you").catch(() => []),
  ]);
  if (token !== state.landToken) return;
  const starts = found.filter(Boolean);
  const mine = Array.isArray(forYou) ? forYou.slice(0, 10) : [];

  if (mine.length) {
    shelf.hidden = false;
    fill(shelf, h("h2", {}, "For you"), h("div", { class: "scroller" }, mine.map((x, i) => cover(x, x.reasons?.[0] ? reason(x.reasons[0]) : meta(x), i))));
  }
  if (!picking) fill(wall, h("h2", {}, "Start here"), starts.map((x, i) => cover(x, meta(x), i)));
  filter();
  await postersFor([...starts, ...mine].map((x) => x.qid));
  if (token !== state.landToken) return;
  // The hero takes its colour from the works below it.
  const wash = starts.map((x) => posters.get(x.qid)).filter(Boolean).slice(0, 4);
  fill(backdrop, wash.map((src) => h("span", { style: `background-image: url("${src}")` })));
  if (wash.length) requestAnimationFrame(() => backdrop.classList.add("in"));
}
const reason = (r) => ({ kin: `Shares ${name(r.via)} with ${name(r.from)}`, drew: `Drew on ${name(r.from)}`, root: `${name(r.from)} drew on it`, hands: `${name(r.via)} also made ${name(r.from)}` })[r.kind] ?? "";
