// Ask: a question answered by an agent that walks the graph. Its steps show as it takes them, and
// every link it claims is numbered and shown with the quote the graph holds for it.
import { h, fill, app, swap, navigate, link, showQuote, hideQuote } from "./core.js";
import { BRAND, HOW, name, paths } from "./text.js";
import { leaveGraph } from "./graph.js";

const EXAMPLES = ["Why does Dark Souls feel like Berserk?", "What did Star Wars take from Japanese films?", "Which works drew on Akira the most?", "How is Kanye West connected to Akira?"];

const verb = (l) => (l.how === "CREDITS" ? (l.label ? `${l.label}:` : "made by") : (HOW[l.how] ?? l.label ?? "linked to"));

// The answer's markup: [Title](Q123) opens the explorer there; [L4] becomes the link's number.
function words(text, numbers, links) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(/\[([^\]]+)\]\((Q\d+)\)|\[(L\d+)\]/g)) {
    out.push(text.slice(last, m.index));
    if (m[2]) out.push(link(paths.hole([m[2]]), { class: "work" }, name(m[1])));
    else {
      const l = links.get(m[3]);
      out.push(
        h("button", { class: "cite", "aria-label": `Source ${numbers.get(m[3])}`, onmouseenter: (e) => showQuote(e, l.quote ?? `${name(l.from.title)} ${verb(l)} ${name(l.to.title)}`, "Wikipedia"), onmouseleave: hideQuote, onclick: () => document.getElementById(`src-${m[3]}`)?.scrollIntoView({ behavior: "smooth", block: "center" }) }, String(numbers.get(m[3]))),
      );
    }
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}

function answer(e) {
  const links = new Map(e.links.map((l) => [l.id, l]));
  const numbers = new Map(e.links.map((l, i) => [l.id, i + 1]));
  return [
    h("div", { class: "said" }, e.text.split(/\n{2,}/).map((p) => h("p", {}, words(p, numbers, links)))),
    e.links.length
      ? h(
          "ol",
          { class: "sources" },
          e.links.map((l) =>
            h(
              "li",
              { id: `src-${l.id}` },
              h("span", {}, link(paths.hole([l.from.qid]), {}, name(l.from.title)), ` ${verb(l)} `, link(paths.hole([l.to.qid]), {}, name(l.to.title))),
              l.quote ? h("q", {}, l.quote) : h("small", {}, "From Wikidata's credits"),
            ),
          ),
        )
      : null,
  ];
}

let stream = null;
export function openAsk(question = "") {
  leaveGraph();
  stream?.close();
  document.title = `Ask · ${BRAND}`;
  const input = h("input", { type: "text", name: "q", value: question, placeholder: "Ask about any film, game, album or book", "aria-label": "Your question", autocomplete: "off", maxlength: "300" });
  const form = h("form", { class: "ask-form" }, input, h("button", { class: "act main", type: "submit" }, "Ask"));
  const steps = h("ol", { class: "steps", "aria-live": "polite" });
  const out = h("div", { class: "answer", "aria-live": "polite" });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (q.length >= 3) navigate(paths.ask(q));
  });
  const sheet = h(
    "section",
    { class: "sheet ask" },
    h("span", { class: "kicker" }, "Ask"),
    h("h1", {}, "Ask the rabbit hole."),
    h("p", { class: "sub" }, "An agent walks the graph to answer, and every link it names comes with its quote."),
    form,
    question ? null : h("div", { class: "tags" }, EXAMPLES.map((x) => h("button", { class: "tag", type: "button", onclick: () => navigate(paths.ask(x)) }, x))),
    steps,
    out,
  );
  swap(() => {
    document.body.className = "page";
    app.replaceChildren(sheet);
    scrollTo(0, 0);
  });
  if (!question) return;
  steps.append(h("li", { class: "busy" }, "Thinking…"));
  const done = () => steps.querySelector(".busy")?.remove();
  stream = new EventSource(`/api/ask?q=${encodeURIComponent(question)}`);
  stream.onmessage = (m) => {
    const e = JSON.parse(m.data);
    if (e.stage === "step") {
      const li = h("li", {}, e.text, e.cypher ? h("pre", {}, h("code", {}, e.cypher)) : null);
      steps.insertBefore(li, steps.querySelector(".busy"));
    } else if (e.stage === "answer") {
      done();
      stream.close();
      fill(out, answer(e));
    } else if (e.stage === "error") {
      done();
      stream.close();
      fill(out, h("p", { class: "lede" }, e.message));
    }
  };
  // A refusal before the stream opens (no key, too many questions) arrives as a failed connection.
  stream.onerror = async () => {
    if (out.childElementCount) return;
    stream.close();
    done();
    const on = await fetch("/api/ask/on").then((r) => r.json()).then((r) => r.on).catch(() => null);
    fill(out, h("p", { class: "lede" }, on === false ? "Asking needs an Anthropic key on the server: put ANTHROPIC_API_KEY in .env." : "The agent couldn't answer just now. Try again in a while."));
  };
}
