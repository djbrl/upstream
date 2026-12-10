// The front door: one true sentence and a search. The works in the sentence are the way in, and
// once you've walked around a bit, one sentence is about where you've been. Five short facts take
// turns; long ones would push the search around.
import { h, api, art, tone, postersFor, app, state, link } from "./core.js";
import { BRAND, name, paths } from "./text.js";
import { search } from "./search.js";

// Every fact is a real edge in the graph; its quote is fetched from the graph and shown underneath.
const FACTS = [
  [{ qid: "Q83495", title: "The Matrix", kind: "film" }, "was inspired by", { qid: "Q1066948", title: "Ghost in the Shell", kind: "film" }],
  [{ qid: "Q17738", title: "Star Wars", kind: "film" }, "took its cantina brawl from", { qid: "Q20475", title: "Yojimbo", kind: "film" }],
  [{ qid: "Q1166232", title: "Dark Souls", kind: "game" }, "was influenced by the manga", { qid: "Q18558978", title: "Berserk", kind: "comic" }],
  [{ qid: "Q104123", title: "Pulp Fiction", kind: "film" }, "borrowed a dance from", { qid: "Q1211216", title: "Bande à part", kind: "film" }],
  [{ qid: "Q103569", title: "Alien", kind: "film" }, "is often traced back to", { qid: "Q1757747", title: "Planet of the Vampires", kind: "film" }],
];

// One suggestion from your own walks, said as a fact: something new that drew on something
// you've seen, or the thing it came from. A sequel drawing on its original says nothing, so pairs
// that share a name are skipped. It is a seasoning; the surprises stay the meal.
const stem = (t) => name(t).toLowerCase().replace(/^the\s+/, "").split(/[^\p{L}\p{N}]+/u).slice(0, 2).join(" ");
function mine(list) {
  const out = [], seen = new Set();
  for (const x of Array.isArray(list) ? list : []) {
    const r = x.reasons?.find((r) => (r.why === "drew" || r.why === "root") && r.fromQid);
    if (!r || seen.has(x.qid)) continue;
    const [a, b] = [stem(x.title), stem(r.from)];
    if (a.startsWith(b) || b.startsWith(a)) continue;
    seen.add(x.qid);
    const was = { qid: r.fromQid, title: r.from };
    out.push(r.why === "drew" ? [x, "drew on", was] : [was, "drew on", x]);
    if (out.length === 1) break;
  }
  return out;
}

// Every fact shows its quote underneath, so the source of a claim is never hidden.
const plain = ([a, verb, b], quote) => ({ works: [a, b], quote, words: (work) => [work(a), ` ${verb} `, work(b)] });
const shuffle = (xs) => xs.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map(([, x]) => x);

export async function landing() {
  document.body.className = "landing";
  document.title = BRAND;
  const token = ++state.landToken;
  const said = h("h1", { class: "fact", "aria-live": "polite" });
  const work = (x) => link(paths.hole([x.qid]), { class: "named", fresh: true, style: tone(x.kind), "data-qid": x.qid, "data-title": x.title, "data-kind": x.kind }, art("inl", x, ""), name(x.title));
  let at = Math.floor(Math.random() * 5);
  let facts = [];
  const say = () => {
    const f = facts[at++ % facts.length];
    const line = h("span", { class: "said" }, "Did you know that ", ...f.words(work), "?");
    const old = said.firstElementChild;
    said.append(line);
    if (old) old.classList.add("out"), setTimeout(() => old.remove(), 600);
  };
  const wall = h("div", { class: "wall", "aria-hidden": "true" });
  app.replaceChildren(wall, h("section", { class: "land" }, said, search(true), h("p", { class: "what" }, "Rabbithole is a Wikipedia-sourced database of films, books, games and music, and the influences between them.")));
  collage(wall, token);
  const mineList = await api("/api/for-you").then(mine).catch(() => []);
  if (token !== state.landToken) return;
  const picked = [...mineList, ...shuffle(FACTS)].slice(0, 5);
  const quotes = await Promise.all(picked.map(([a, , b]) => api(`/api/link?a=${a.qid}&b=${b.qid}`).then((l) => l?.quote).catch(() => null)));
  if (token !== state.landToken) return;
  facts = picked.map((f, i) => plain(f, quotes[i]));
  postersFor(facts.flatMap((f) => f.works.map((x) => x.qid)));
  say();
  const turn = setInterval(() => (token === state.landToken && document.body.classList.contains("landing") ? !document.hidden && !document.activeElement?.closest?.(".land .search") && !document.querySelector(".fact:hover") && say() : clearInterval(turn)), 5200);
}

// A few well-known posters, albums and faces peek up from the bottom corners, so the front door
// looks like what's behind it without crowding the sentence. Always the same ones, chosen because
// they read well at this size: [qid, title, kind, side, inset px, sink px, turn deg, width px].
const PEEK = [
  ["Q104123", "Pulp Fiction", "film", "left", -30, 170, -14, 120],
  ["Q17444", "Nevermind", "album", "left", 116, 128, 9, 96],
  ["Q155653", "Spirited Away", "film", "left", 26, 14, -8, 150],
  ["Q2001", "Stanley Kubrick", "person", "left", 150, -46, 4, 130],
  ["Q150901", "The Dark Side of the Moon", "album", "left", 272, -34, -5, 118],
  ["Q1905968", "Akira", "film", "left", 374, -86, 8, 120],
  ["Q42455", "Björk", "person", "left", 478, -66, -5, 104],
  ["Q1056853", "In the Mood for Love", "film", "right", -30, 170, 14, 120],
  ["Q1901313", "Discovery", "album", "right", 116, 128, -9, 96],
  ["Q17738", "Star Wars", "film", "right", 26, 14, 8, 150],
  ["Q5383", "David Bowie", "person", "right", 150, -46, -4, 130],
  ["Q202996", "OK Computer", "album", "right", 272, -34, 5, 118],
  ["Q103569", "Alien", "film", "right", 374, -86, -8, 120],
  ["Q55400", "Hayao Miyazaki", "person", "right", 478, -66, 5, 104],
];
async function collage(wall, token) {
  const got = await postersFor(PEEK.map(([qid]) => qid));
  if (token !== state.landToken) return;
  PEEK.forEach(([qid, title, kind, side, inset, sink, turn, width], i) => {
    if (!got.get(qid)) return;
    const style = `${side}: ${inset}px; bottom: ${sink}px; width: ${width}px; --turn: ${turn}deg; animation-delay: ${i * 50}ms, ${-i * 1.7}s`;
    wall.append(link(paths.hole([qid]), { class: `tile ${kind}`, fresh: true, tabindex: "-1", style, "data-qid": qid, "data-title": title, "data-kind": kind }, h("img", { src: got.get(qid), alt: "", class: "in" })));
  });
}
