// The whole page: a home, a room per work, and the trail of rooms you walked through. Every string
// from the graph goes in through textContent, never innerHTML.
const app = document.getElementById("app");
const trailEl = document.querySelector(".trail");
const tip = document.querySelector(".quote");

const KIND = {
  film: "Film", game: "Game", album: "Album", song: "Song", band: "Band", series: "Series", book: "Book",
  comic: "Comic", person: "Person", company: "Studio", character: "Character", artwork: "Artwork", franchise: "Franchise", other: "",
};
const HOW = { INSPIRED_BY: "drew on", ADAPTS: "adapts", SUCCEEDS: "follows", REFERENCES: "references" };
const HOW_DOWN = { INSPIRED_BY: "drew on this", ADAPTS: "adapts this", SUCCEEDS: "follows this", REFERENCES: "references this" };
const SAID = { creator: "the makers said so", critic: "critics noted it", fact: "" };

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}
const colour = (kind) => `--k: var(--${KIND[kind] !== undefined ? kind : "other"})`;
// Wikipedia's disambiguators ("Dark Souls (video game)") are for Wikipedia, not for people.
const name = (title) => title.replace(/ \((?:\d{4} )?(?:[\w-]+ )?(?:film|video game|game|album|TV series|series|manga|novel|band|song|franchise|book|comics|play|musical|soundtrack|EP|single)\)$/i, "");
const api = (path) => fetch(path).then((r) => (r.ok ? r.json() : Promise.reject(r)));

// The walk you took, kept for this tab only.
let trail = [];
try { trail = JSON.parse(sessionStorage.getItem("trail") ?? "[]"); } catch {}
function remember(work) {
  const at = trail.findIndex((t) => t.qid === work.qid);
  trail = at >= 0 ? trail.slice(0, at + 1) : [...trail, { qid: work.qid, title: work.title, kind: work.kind }].slice(-24);
  try { sessionStorage.setItem("trail", JSON.stringify(trail)); } catch {}
  drawTrail(work.qid);
}
function drawTrail(here) {
  trailEl.replaceChildren(
    ...trail.flatMap((t, i) => [
      i ? h("span", { class: "arrow", "aria-hidden": "true" }, "→") : null,
      h("a", { href: `/w/${t.qid}`, "data-link": true, class: t.qid === here ? "here" : null }, h("span", { class: "dot", style: colour(t.kind) }), name(t.title)),
    ].filter(Boolean)),
  );
  trailEl.lastElementChild?.scrollIntoView({ inline: "end", block: "nearest" });
}

function go(path) {
  history.pushState(null, "", path);
  route();
}
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-link]");
  if (!a || e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  go(a.getAttribute("href"));
});
addEventListener("popstate", route);

// Hovering a door shows the sentence that justifies it.
function showQuote(e, door) {
  tip.replaceChildren(`“${door.quotes?.[0] ?? ""}”`, SAID[door.evidence?.[0]] ? h("small", {}, SAID[door.evidence[0]]) : null);
  tip.hidden = false;
  const r = e.currentTarget.getBoundingClientRect();
  const left = Math.min(Math.max(12, r.left), innerWidth - tip.offsetWidth - 12);
  const top = r.bottom + 8 + tip.offsetHeight > innerHeight ? r.top - tip.offsetHeight - 8 : r.bottom + 8;
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}
const hideQuote = () => (tip.hidden = true);

const SPEECH = () => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "said");
  svg.setAttribute("aria-label", "the makers said so");
  svg.innerHTML = '<path fill="currentColor" d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/>';
  return svg;
};

function door(d, i, down) {
  return h(
    "a",
    {
      class: "door", href: `/w/${d.qid}`, "data-link": true, style: `${colour(d.kind)}; animation-delay: ${Math.min(i, 14) * 35}ms`,
      "aria-label": [name(d.title), (down ? HOW_DOWN : HOW)[d.how]].filter(Boolean).join(", "),
      onmouseenter: (e) => showQuote(e, d), onmouseleave: hideQuote, onfocus: (e) => showQuote(e, d), onblur: hideQuote,
    },
    h("span", { class: "dot" }),
    h("span", { class: "t" }, name(d.title)),
    d.evidence?.includes("creator") ? SPEECH() : null,
    d.year ? h("span", { class: "y" }, d.year) : null,
  );
}

// One door per work, even when a work is linked twice in different ways.
const unique = (doors) => [...new Map(doors.map((d) => [d.qid, d])).values()];

function side(title, doors, down, reading, unread) {
  const list = reading
    ? Array.from({ length: 4 }, () => h("div", { class: "ghost" }))
    : doors.length
      ? unique(doors).map((d, i) => door(d, i, down))
      : [h("p", { class: "empty" }, unread ? "Not read yet." : down ? "Nothing yet." : "Nothing found.")];
  return h("section", { class: `side ${down ? "down" : "up"}` }, h("h2", {}, title), h("div", { class: "doors" }, list));
}

function hero(work, status) {
  return h(
    "article",
    { class: "hero", "data-kind": work.kind, style: colour(work.kind) },
    work.image ? h("img", { src: work.image, alt: "" }) : null,
    h("div", { class: "kind" }, [KIND[work.kind], work.year].filter(Boolean).join(" · ")),
    h("h1", {}, name(work.title)),
    status ?? (work.summary ? h("p", {}, work.summary) : work.description ? h("p", {}, work.description) : null),
    work.url ? h("a", { class: "wiki", href: work.url, target: "_blank", rel: "noopener" }, "Wikipedia") : null,
  );
}

function hands(r) {
  const people = r.hands.filter((p) => p.title);
  const made = unique(r.made ?? []);
  if (!people.length && !made.length) return null;
  return h(
    "section",
    { class: "hands" },
    h("h2", {}, made.length ? "Made" : "Same hands"),
    made.length
      ? h("div", { class: "doors" }, made.map((d, i) => door({ ...d, how: "CREDITS" }, i, false)))
      : h(
          "div",
          { class: "people" },
          people.map((p) =>
            h(
              "div",
              { class: "person" },
              h("a", { class: "who", href: `/w/${p.qid}`, "data-link": true }, name(p.title)),
              h("span", { class: "role" }, p.role),
              p.works.length
                ? h("div", { class: "made" }, p.works.slice(0, 8).map((w) => h("a", { href: `/w/${w.qid}`, "data-link": true }, h("span", { class: "dot", style: colour(w.kind) }), name(w.title))))
                : null,
            ),
          ),
        ),
  );
}

function drawRoom(r, status) {
  const reading = Boolean(status);
  app.replaceChildren(
    h(
      "div",
      { class: "room" },
      side("Drew on", r.up, false, reading && !r.up.length, !r.work.read),
      hero(r.work, status),
      side("Led to", r.down, true, false),
      hands(r),
    ),
  );
}

const STAGES = {
  article: (e) => `Opening ${e.title}`,
  sentences: (e) => (e.count ? `${e.count} sentences about influence` : "No influence mentioned"),
  thinking: () => "Reading",
  done: (e) => `${e.kept} new ${e.kept === 1 ? "link" : "links"}`,
};

// An unread room is read on the spot: the agent opens the article and the doors arrive.
function readRoom(r) {
  const line = h("span", {}, "Opening the article");
  const status = h("div", { class: "status" }, h("span", { class: "pulse" }), line);
  drawRoom(r, status);
  const lists = { up: app.querySelector(".side.up .doors"), down: app.querySelector(".side.down .doors") };
  const known = new Set([...r.up, ...r.down].map((d) => d.qid));
  let found = 0;
  const source = new EventSource(`/api/read/${r.work.qid}`);
  source.onmessage = async (m) => {
    const e = JSON.parse(m.data);
    if (e.stage === "error") {
      source.close();
      status.replaceChildren(e.message);
      return;
    }
    if (e.stage === "door") {
      // A door the agent just found slides into its column; ghosts make way for the first ones.
      if (known.has(e.door.qid)) return;
      known.add(e.door.qid);
      const list = lists[e.dir];
      list.querySelector(".ghost")?.remove();
      list.querySelector(".empty")?.remove();
      list.append(door(e.door, 0, e.dir === "down"));
      line.textContent = `${++found} found`;
      return;
    }
    line.textContent = STAGES[e.stage]?.(e) ?? "";
    if (e.stage === "done") {
      source.close();
      if (location.pathname === `/w/${r.work.qid}`) drawRoom(await api(`/api/room/${r.work.qid}`));
    }
  };
  source.onerror = () => {
    source.close();
    status.replaceChildren("The reader stopped. Try again.");
  };
}

async function showRoom(qid) {
  app.replaceChildren(h("div", { class: "room" }, h("div"), h("div", { class: "hero ghost", style: "min-height: 380px" })));
  let r;
  try {
    r = await api(`/api/room/${qid}`);
  } catch {
    app.replaceChildren(h("div", { class: "home" }, h("h1", {}, "Not on the map yet.")));
    return;
  }
  document.title = `${name(r.work.title)} · Upstream`;
  remember(r.work);
  scrollTo({ top: 0 });
  const person = ["person", "band", "company"].includes(r.work.kind);
  if (!r.work.read && !person && r.canRead) readRoom(r);
  else drawRoom(r);
}

async function showHome() {
  document.title = "Upstream";
  drawTrail(null);
  const starts = ["Dark Souls", "Stranger Things", "Kid A", "Spirited Away", "Blade Runner", "Hollow Knight", "Twin Peaks", "Pet Sounds"];
  const found = (await Promise.all(starts.map((s) => api(`/api/search?q=${encodeURIComponent(s)}`).then((r) => r[0]).catch(() => null)))).filter(Boolean);
  app.replaceChildren(
    h(
      "div",
      { class: "home" },
      h("h1", {}, "Start with something ", h("span", {}, "you love.")),
      h(
        "div",
        { class: "starts" },
        found.map((w) => h("a", { href: `/w/${w.qid}`, "data-link": true }, name(w.title))),
        h("button", { type: "button", onclick: async () => go(`/w/${(await api("/api/random")).qid}`) }, "Surprise me"),
      ),
    ),
  );
}

function route() {
  hideQuote();
  const m = location.pathname.match(/^\/w\/(Q\d+)$/);
  if (m) showRoom(m[1]);
  else showHome();
}

// Search as you type, with arrow keys and enter.
const form = document.querySelector(".find");
const input = form.querySelector("input");
const hits = form.querySelector(".hits");
let pick = 0;
let timer;
input.addEventListener("input", () => {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const q = input.value.trim();
    if (q.length < 2) return (hits.hidden = true);
    const rows = await api(`/api/search?q=${encodeURIComponent(q)}`);
    pick = 0;
    hits.replaceChildren(
      ...rows.map((w, i) =>
        h("li", {}, h("a", { href: `/w/${w.qid}`, "data-link": true, class: i === 0 ? "on" : null }, h("span", { class: "dot", style: colour(w.kind) }), w.title, w.year ? h("span", { class: "y", style: "margin-left:auto;color:var(--muted)" }, w.year) : null)),
      ),
    );
    hits.hidden = !rows.length;
  }, 120);
});
input.addEventListener("keydown", (e) => {
  const links = [...hits.querySelectorAll("a")];
  if (!links.length || hits.hidden) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    pick = (pick + (e.key === "ArrowDown" ? 1 : links.length - 1)) % links.length;
    links.forEach((a, i) => a.classList.toggle("on", i === pick));
  }
});
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const a = hits.querySelectorAll("a")[pick];
  if (a) go(a.getAttribute("href"));
});
document.addEventListener("click", (e) => {
  if (!form.contains(e.target) || e.target.closest("a")) {
    hits.hidden = true;
    if (e.target.closest(".hits a")) input.value = "";
  }
});

route();
