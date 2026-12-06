// Starts the app: the bar, and one screen per address. A link opened cold starts its own trail;
// a reload or the back button keeps the one it belongs to.
import { bar, swap, link, setRouter, h } from "./core.js";
import { paths, screenOf } from "./text.js";
import { has } from "./trail.js";
import { search } from "./search.js";
import { open, leaveGraph, closePanel } from "./graph.js";
import { openMotif, openTaste, openThemes, openYou, openPath } from "./pages.js";
import { landing } from "./landing.js";

bar.append(search(false), h("nav", { class: "nav" }, link(paths.path(), {}, "Connections"), link(paths.you(), {}, "For you"), link(paths.themes(), {}, "Themes")));
bar.querySelector("[data-home]").addEventListener("click", (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault();
  history.pushState({}, "", paths.home());
  leaveGraph();
  swap(() => (closePanel(), landing()));
});

function route({ fresh = false, cold = false } = {}) {
  const s = screenOf(location.pathname, location.search);
  // Concept-era ?q= links are rewritten to the address the screen has now.
  if (location.search) history.replaceState({}, "", s.kind === "home" ? "/" : { work: () => paths.work(s.qid), motif: () => paths.motif(s.id), themes: () => paths.themes(s.id), picks: () => paths.picks(s.qids) }[s.kind]());
  const start = (key) => fresh || (cold && !has(key));
  if (s.kind === "picks") openTaste(s.qids, start("taste"));
  else if (s.kind === "you") openYou(start("you"));
  else if (s.kind === "path") openPath(s.a, s.b, start(`p:${s.a}-${s.b}`));
  else if (s.kind === "work") open(s.qid, start(s.qid));
  else if (s.kind === "motif") openMotif(s.id, start(`m:${s.id}`));
  else if (s.kind === "themes") openThemes(s.id, start("t"));
  else leaveGraph(), landing();
}
setRouter(route);
addEventListener("popstate", () => route());
route({ cold: true });
