// The front door: one true sentence and a search. The works in the sentence are the way in, and
// once you've walked around a bit, the sentence is about where you've been. Plain facts take turns
// with surprising ones: a link that leaves its own world, a step away from something famous.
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
  [{ qid: "Q24871", title: "Avatar", kind: "film" }, "drew on", { qid: "Q186572", title: "Princess Mononoke", kind: "film" }],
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

// A surprise from the graph, said through the famous thing next to it when there is one. Every
// fact shows its quote underneath, so the source of a claim is never hidden.
const strange = (f) => ({ works: [f.a, f.b, f.c].filter(Boolean), quote: f.quote, words: (work) => [...(f.a ? [work(f.a), `’s ${f.a.rel} `] : []), work(f.b), ` ${f.verb} `, work(f.c)] });
const plain = ([a, verb, b], quote) => ({ works: [a, b], quote, words: (work) => [work(a), ` ${verb} `, work(b)] });
const shuffle = (xs) => xs.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map(([, x]) => x);

export async function landing() {
  document.body.className = "landing";
  document.title = BRAND;
  const token = ++state.landToken;
  const said = h("h1", { class: "fact", "aria-live": "polite" });
  const work = (x) => link(paths.work(x.qid), { class: "named", fresh: true, style: tone(x.kind), "data-qid": x.qid, "data-title": x.title, "data-kind": x.kind }, art("inl", x, ""), name(x.title));
  let at = 0;
  let facts = [];
  const say = () => {
    const f = facts[at++ % facts.length];
    const line = h("span", { class: "said" }, "Did you know that ", ...f.words(work), "?", f.quote ? h("span", { class: "quoted" }, `“${f.quote}”`) : null);
    const old = said.firstElementChild;
    said.append(line);
    if (old) old.classList.add("out"), setTimeout(() => old.remove(), 600);
  };
  app.replaceChildren(h("section", { class: "land" }, said, search(true)));
  const [mineList, odd] = await Promise.all([api("/api/for-you").then(mine).catch(() => []), api("/api/surprise").catch(() => [])]);
  if (token !== state.landToken) return;
  const picked = [...mineList, ...shuffle(FACTS)].slice(0, 6);
  const quotes = await Promise.all(picked.map(([a, , b]) => api(`/api/link?a=${a.qid}&b=${b.qid}`).then((l) => l?.quote).catch(() => null)));
  if (token !== state.landToken) return;
  const usual = picked.map((f, i) => plain(f, quotes[i]));
  const strangers = shuffle((Array.isArray(odd) ? odd : []).slice(0, 16)).slice(0, usual.length).map(strange);
  facts = usual.flatMap((f, i) => (strangers[i] ? [f, strangers[i]] : [f]));
  postersFor(facts.flatMap((f) => f.works.map((x) => x.qid)));
  say();
  const turn = setInterval(() => (token === state.landToken && document.body.classList.contains("landing") ? !document.hidden && say() : clearInterval(turn)), 5200);
}
