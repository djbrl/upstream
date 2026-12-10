// Ask: any question about where culture came from, answered by an agent that walks the map. The walk
// is drawn as it happens; the answer becomes a small map of what it cites, the prose names every work
// with its poster, and every claim carries the quote behind it.
import { h, svg, fill, app, swap, navigate, link, art, showQuote, hideQuote } from "./core.js";
import { BRAND, HOW, name, paths, bare } from "./text.js";
import { leaveGraph } from "./graph.js";
import { exploreIcon } from "./keep.js";

// Questions people actually ask, each about one thing you can see.
const EXAMPLES = [
  [{ qid: "Q136565785", title: "Resident Evil (2026 film)", kind: "film" }, "What influenced Zach Cregger's Resident Evil?"],
  [{ qid: "Q1166232", title: "Dark Souls (video game)", kind: "game" }, "Which games came out of Dark Souls?"],
  [{ qid: "Q184843", title: "Blade Runner", kind: "film" }, "Where did Blade Runner's look come from?"],
  [{ qid: "Q131279728", title: "GNX (album)", kind: "album" }, "What did Kendrick Lamar draw on for GNX?"],
];

const verb = (l) => (l.how === "CREDITS" ? (l.label ? l.label.toLowerCase() : "made by") : (HOW[l.how] ?? l.label?.toLowerCase() ?? "linked to"));
const quoteOf = (l) => (telling(l.quote) ? bare(l.quote) : `${name(l.from.title)} ${verb(l)} ${name(l.to.title)}.`);

// The map: discs placed by percentage on a 760×380 sheet, lines drawn under them, the rabbit on top.
const W = 760, H = 380;
function walkMap() {
  const lines = svg("svg", { class: "walk-lines", viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", "aria-hidden": "true" });
  const rabbit = h("span", { class: "walk-rabbit", hidden: true, "aria-hidden": "true" });
  rabbit.append(document.querySelector(".bar .mark svg").cloneNode(true));
  const box = h("div", { class: "walk", hidden: true }, lines, rabbit);
  const nodes = new Map(); // qid → { el, x, y, work }
  const place = (n, x, y) => {
    Object.assign(n, { x, y });
    n.el.style.setProperty("--x", `${(x / W) * 100}%`);
    n.el.style.setProperty("--y", `${(y / H) * 100}%`);
  };
  const node = (x) => {
    if (nodes.has(x.qid)) return nodes.get(x.qid);
    const el = h("button", { class: "walk-node", onclick: () => navigate(paths.hole([x.qid]), { fresh: true }) }, art("disc", x), h("span", { class: "lbl" }, name(x.title)));
    const n = { el, x: W / 2, y: H / 2, work: x };
    nodes.set(x.qid, n);
    box.append(el);
    return n;
  };
  const line = (a, b, cls, l) => {
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - Math.min(40, Math.hypot(b.x - a.x, b.y - a.y) * 0.12);
    const d = `M${a.x} ${a.y} Q${mx} ${my} ${b.x} ${b.y}`;
    lines.append(svg("path", { d, class: cls, "vector-effect": "non-scaling-stroke" }));
    if (l) {
      const hit = svg("path", { d, class: "hit", "vector-effect": "non-scaling-stroke" });
      hit.addEventListener("mouseenter", (e) => showQuote(e, quoteOf(l), "Wikipedia"));
      hit.addEventListener("mouseleave", hideQuote);
      lines.append(hit);
    }
  };
  const hop = (n) => {
    rabbit.style.setProperty("--x", n.el.style.getPropertyValue("--x"));
    rabbit.style.setProperty("--y", n.el.style.getPropertyValue("--y"));
    rabbit.hidden = false;
  };

  // While the agent works: each new thing lands round the middle, a little further out each time,
  // joined to the one it was found from.
  let current = null, count = 0;
  const reach = (works) => {
    for (const x of works) {
      box.hidden = false;
      const fresh = !nodes.has(x.qid);
      const n = node(x);
      if (fresh) {
        if (!count) place(n, W / 2, H / 2);
        else {
          const t = count * 2.4, r = 80 + Math.min(count, 8) * 10;
          place(n, Math.max(70, Math.min(W - 70, W / 2 + Math.cos(t) * r * 2.6)), Math.max(56, Math.min(H - 76, H / 2 + Math.sin(t) * r)));
        }
        if (current && current !== n) line(current, n, "trail");
        count++;
      }
      current = n;
    }
    if (current) hop(current);
  };

  // The answer: only what it cites stays, laid out as a chain when it is one, else round its hub.
  const settle = (links) => {
    if (!links.length) return (box.hidden = true), null;
    box.hidden = false;
    const deg = new Map(), works = new Map();
    for (const l of links) for (const e of [l.from, l.to]) deg.set(e.qid, (deg.get(e.qid) ?? 0) + 1), works.set(e.qid, e);
    for (const [qid, n] of nodes) if (!works.has(qid)) n.el.remove(), nodes.delete(qid);
    const ids = [...works.keys()];
    const hub = ids.reduce((a, b) => (deg.get(b) > deg.get(a) ? b : a));
    const ends = [...deg.values()].filter((d) => d === 1).length;
    const chain = [...deg.values()].every((d) => d <= 2) && ends === 2;
    if (chain || ids.length <= 2) {
      // Walk the chain from one end, so neighbours sit side by side.
      const order = [ids.find((q) => deg.get(q) === 1) ?? ids[0]];
      while (order.length < ids.length) {
        const last = order.at(-1);
        const nextId = links.map((l) => (l.from.qid === last ? l.to.qid : l.to.qid === last ? l.from.qid : null)).find((q) => q && !order.includes(q));
        order.push(nextId ?? ids.find((q) => !order.includes(q)));
      }
      const step = (W - 180) / Math.max(1, order.length - 1);
      order.forEach((q, i) => place(node(works.get(q)), order.length === 1 ? W / 2 : 90 + i * step, H / 2 - 10 + (order.length > 3 ? (i % 2 ? 40 : -40) : 0)));
    } else {
      place(node(works.get(hub)), W / 2, H / 2 - 10);
      const rest = ids.filter((q) => q !== hub);
      // Even steps along the ellipse, not even angles: equal angles bunch the discs up at its flat ends.
      const at = (t) => [W / 2 + Math.cos(t) * 290, H / 2 - 10 + Math.sin(t) * 130];
      const pts = Array.from({ length: 721 }, (_, k) => at(-Math.PI / 2 + (k / 720) * 2 * Math.PI));
      const run = [0];
      for (let k = 1; k < pts.length; k++) run.push(run[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
      let k = 0;
      rest.forEach((q, i) => {
        const want = ((i + 0.5) / rest.length) * run.at(-1);
        while (run[k] < want) k++;
        place(node(works.get(q)), ...pts[k]);
      });
    }
    lines.replaceChildren();
    const drawn = new Set();
    for (const l of links) {
      const key = [l.from.qid, l.to.qid].sort().join();
      if (drawn.has(key)) continue;
      drawn.add(key);
      line(nodes.get(l.from.qid), nodes.get(l.to.qid), "cited", l);
    }
    rabbit.hidden = true;
    box.classList.add("settled");
    return works.get(hub);
  };
  return { box, reach, settle };
}

// The answer's markup: [Title](Q123) becomes the work with its poster; [L4] a numbered source.
function words(text, numbers, links, kinds) {
  const out = [];
  let last = 0;
  // Sources cited side by side ("[L3][L4][L5]") become one mark, so the sentence isn't a row of numbers.
  const plain = text.replace(/\*+([^*]+)\*+/g, "$1").replace(/(\[L\d+\])\s*(?=\[L\d+\])/g, "$1");
  for (const m of plain.matchAll(/\[([^\]]+)\]\((Q\d+)\)|((?:\[L\d+\])+)/g)) {
    out.push(plain.slice(last, m.index));
    if (m[2]) out.push(link(paths.hole([m[2]]), { class: "named", fresh: true }, art("inl", { qid: m[2], title: m[1], kind: kinds.get(m[2]) }), name(m[1])));
    else {
      const ids = [...m[3].matchAll(/L\d+/g)].map((x) => x[0]).filter((id) => numbers.has(id));
      if (ids.length) {
        const ns = ids.map((id) => numbers.get(id));
        const label = span(ns);
        out.push(h("button", { class: "cite", "aria-label": `Sources ${label}`, onmouseenter: (e) => showQuote(e, quoteOf(links.get(ids[0])), "Wikipedia"), onmouseleave: hideQuote, onclick: () => document.getElementById(`src-${ids[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" }) }, label));
      }
    }
    last = m.index + m[0].length;
  }
  out.push(plain.slice(last));
  return out;
}

// A quote is worth showing big only when it says something; "Die Hard (1988)" is just a name.
// The model sometimes answers in bullets despite the prompt. Each bullet becomes its own sentence;
// other line breaks are just wrapping.
const flat = (p) => {
  const lines = p.split(/\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.some((l) => /^[-•*]\s+/.test(l))) return lines.join(" ");
  return lines.map((l) => l.replace(/^[-•*]\s+/, "")).map((l) => (/[.!?:]$/.test(l) ? l : `${l}.`)).join(" ");
};
const telling = (q) => Boolean(q) && bare(q).length > 24 && /\b(\w{3,}ed|is|was|are|were|cited|inspir\w*|influenc\w*|dr[ae]ws?|drawn|based|homage|nods?|borrow\w*|took|takes|adapt\w*|model\w*)\b/i.test(bare(q).replace(/\([^)]*\)/g, ""));

// Sources sharing one sentence are shown once, with every link it backs. Links with no sentence worth
// showing fold together when they share an end: "Nioh, The Surge and Titan Souls drew on Dark Souls".
const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
// Source numbers as short runs: 1,2,3,8,9,10 reads as 1–3,8–10.
const span = (ns) => {
  const runs = [];
  for (const n of [...ns].sort((a, b) => a - b)) {
    const r = runs.at(-1);
    if (r && n === r[1] + 1) r[1] = n;
    else runs.push([n, n]);
  }
  return runs.map(([a, b]) => (b - a >= 2 ? `${a}–${b}` : a === b ? `${a}` : `${a},${b}`)).join(",");
};
function proofs(links, numbers) {
  const groups = [];
  for (const l of links) {
    const src = l.quote ? "Wikipedia" : "Wikidata";
    if (telling(l.quote)) {
      const g = groups.find((x) => x.quote === bare(l.quote));
      if (g) g.links.push(l);
      else groups.push({ quote: bare(l.quote), links: [l] });
      continue;
    }
    const g = groups.find((x) => !x.quote && x.src === src && x.verb === verb(l) && (x.from === l.from.qid || x.to === l.to.qid));
    if (g) {
      if (g.from !== l.from.qid) g.from = null;
      if (g.to !== l.to.qid) g.to = null;
      g.links.push(l);
    } else groups.push({ quote: null, src, verb: verb(l), from: l.from.qid, to: l.to.qid, links: [l] });
  }
  const line = (g) => {
    const ls = g.links;
    if (ls.length === 1 || (!g.from && !g.to)) return ls.map((l) => `${name(l.from.title)} ${verb(l)} ${name(l.to.title)}`).join("; ");
    return g.from ? `${name(ls[0].from.title)} ${g.verb} ${list(ls.map((l) => name(l.to.title)))}` : `${list(ls.map((l) => name(l.from.title)))} ${g.verb} ${name(ls[0].to.title)}`;
  };
  return h(
    "ol",
    { class: "proofs" },
    groups.map((g) =>
      h(
        "li",
        { id: `src-${g.links[0].id}`, class: g.quote ? null : "plain" },
        h("span", { class: "n" }, span(g.links.map((l) => numbers.get(l.id)))),
        h(
          "div",
          {},
          g.quote ? h("q", {}, g.quote) : null,
          g.quote ? g.links.map((l) => h("small", {}, `${name(l.from.title)} ${verb(l)} ${name(l.to.title)} · Wikipedia`)) : h("small", {}, `${line(g)} · ${g.src}`),
          // Every source number can still be scrolled to.
          g.links.slice(1).map((l) => h("span", { id: `src-${l.id}`, class: "anchor" })),
        ),
      ),
    ),
  );
}

const questions = (list) => h("div", { class: "ask-qs" }, list.map(([x, q]) => h("button", { class: "ask-q", type: "button", onclick: () => navigate(paths.ask(q)) }, x ? art("disc", x) : h("span", { class: "arrow", "aria-hidden": "true" }, "→"), h("span", {}, q))));

let stream = null;
export function openAsk(question = "") {
  leaveGraph();
  stream?.close();
  document.title = question ? `${question} · ${BRAND}` : `Ask · ${BRAND}`;
  const input = h("input", { type: "text", name: "q", placeholder: question ? "Ask something else" : "Ask anything about a film, game, album or book", "aria-label": "Your question", autocomplete: "off", maxlength: "300" });
  const form = h("form", { class: "ask-form" }, input, h("button", { class: "go", type: "submit", "aria-label": "Ask" }, "→"));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (q.length >= 3) navigate(paths.ask(q));
  });

  if (!question) {
    swap(() => {
      document.body.className = "page asking";
      app.replaceChildren(h("section", { class: "ask ask-empty" }, form, questions(EXAMPLES)));
      scrollTo(0, 0);
    });
    return setTimeout(() => input.focus(), 50);
  }

  const map = walkMap();
  const status = h("p", { class: "ask-status", "aria-live": "polite" }, "Thinking…");
  const log = h("ol", {});
  const how = h("details", { class: "ask-how", hidden: true }, h("summary", {}, "How it searched"), log);
  const out = h("div", { class: "ask-answer", "aria-live": "polite" });
  const after = h("div", { class: "ask-after", hidden: true });
  swap(() => {
    document.body.className = "page asking";
    app.replaceChildren(h("section", { class: "ask" }, h("h1", {}, question), map.box, status, out, after, how));
    scrollTo(0, 0);
  });

  const stop = (text) => {
    stream.close();
    status.textContent = text;
    status.classList.add("done");
    fill(after, form);
    after.hidden = false;
  };
  const finish = (e) => {
    stream.close();
    status.remove();
    const links = new Map(e.links.map((l) => [l.id, l]));
    const numbers = new Map(e.links.map((l, i) => [l.id, i + 1]));
    const kinds = new Map(e.links.flatMap((l) => [[l.from.qid, l.from.kind], [l.to.qid, l.to.kind]]));
    const hub = map.settle(e.links);
    fill(
      out,
      h("div", { class: "said" }, e.text.split(/\n{2,}/).map((p) => h("p", {}, words(flat(p), numbers, links, kinds)))),
      e.links.length ? proofs(e.links, numbers) : null,
    );
    fill(
      after,
      hub ? h("button", { class: "btn", onclick: () => navigate(paths.hole([hub.qid]), { fresh: true }) }, exploreIcon(), `Explore ${name(hub.title)}`) : null,
      e.next?.length ? questions(e.next.map((q) => [null, q])) : null,
      form,
    );
    after.hidden = false;
  };

  stream = new EventSource(`/api/ask?q=${encodeURIComponent(question)}`);
  stream.onmessage = (m) => {
    const e = JSON.parse(m.data);
    if (e.stage === "step") {
      map.reach(e.works ?? []);
      status.textContent = `${e.text}…`;
      log.append(h("li", {}, e.text, e.cypher ? h("pre", {}, h("code", {}, e.cypher)) : null));
      how.hidden = false;
    } else if (e.stage === "answer") finish(e);
    else if (e.stage === "error") stop(e.message);
  };
  // A refusal before the stream opens (no key, too many questions) arrives as a failed connection.
  stream.onerror = async () => {
    if (out.childElementCount) return;
    stream.close();
    const on = await fetch("/api/ask/on").then((r) => r.json()).then((r) => r.on).catch(() => null);
    stop(on === false ? "Asking is switched off on this server." : "That didn't go through. Try again in a minute.");
  };
}
