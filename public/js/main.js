// Starts the app: the bar, and one screen per address. A link opened cold starts its own trail;
// a reload or the back button keeps the one it belongs to.
import { bar, swap, link, setRouter, h } from "./core.js";
import { paths, screenOf } from "./text.js";
import { has } from "./trail.js";
import { search } from "./search.js";
import { open, leaveGraph, closePanel } from "./graph.js";
import { openMotif, openThemes, openBookmarks } from "./pages.js";
import { landing } from "./landing.js";
import { openHole } from "./hole.js";
import { openAsk } from "./ask.js";

bar.append(search(false), h("nav", { class: "nav" }, link(paths.ask(), {}, "Ask"), link(paths.bookmarks(), {}, "Bookmarks"), link(paths.themes(), {}, "Themes")));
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
  if (location.search) history.replaceState({}, "", s.kind === "home" ? "/" : { work: () => paths.work(s.qid), motif: () => paths.motif(s.id), themes: () => paths.themes(s.id), hole: () => paths.hole(s.qids), bookmarks: () => paths.bookmarks(), ask: () => paths.ask(s.q) }[s.kind]());
  const start = (key) => fresh || (cold && !has(key));
  // The nav marks the section you're in.
  for (const a of bar.querySelectorAll(".nav a")) a.toggleAttribute("aria-current", { ask: "/ask", bookmarks: "/bookmarks", themes: "/themes", motif: "/themes" }[s.kind] === a.getAttribute("href"));
  for (const a of bar.querySelectorAll(".nav a[aria-current]")) a.setAttribute("aria-current", "page");
  if (s.kind === "ask") openAsk(s.q);
  else if (s.kind === "hole") openHole(s.qids, fresh, location.hash.slice(1));
  else if (s.kind === "bookmarks") {
    // Old For you and picks addresses land on bookmarks.
    if (location.pathname !== paths.bookmarks()) history.replaceState({}, "", paths.bookmarks());
    openBookmarks();
  }
  else if (s.kind === "work") open(s.qid, start(s.qid));
  else if (s.kind === "motif") openMotif(s.id, start(`m:${s.id}`));
  else if (s.kind === "themes") openThemes(s.id, start("t"));
  else leaveGraph(), landing();
}
setRouter(route);
addEventListener("popstate", () => route());
route({ cold: true });
