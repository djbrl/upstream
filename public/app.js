// The whole page: a home with suggestions, a room per work, a page that connects two works, and the
// trail of rooms you walked through. Strings from the graph go in through textContent, never innerHTML.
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

// An anonymous id for this browser, so likes and visits can shape suggestions. No account, no name.
let viewer;
try {
  viewer = localStorage.getItem("viewer");
  if (!viewer) localStorage.setItem("viewer", (viewer = crypto.randomUUID()));
} catch {
  viewer = crypto.randomUUID();
}
const headers = { "x-viewer": viewer };
const api = (path) => fetch(path, { headers }).then((r) => (r.ok ? r.json() : Promise.reject(r)));
const post = (path, body) => fetch(path, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => {});

// The walk you took, kept for this tab only.
let trail = [];
try { trail = JSON.parse(sessionStorage.getItem("trail") ?? "[]"); } catch {}
function remember(work) {
  const at = trail.findIndex((t) => t.qid === work.qid);
  const from = at > 0 ? trail[at - 1]?.qid : at < 0 ? trail.at(-1)?.qid : null;
  trail = at >= 0 ? trail.slice(0, at + 1) : [...trail, { qid: work.qid, title: work.title, kind: work.kind }].slice(-24);
  try { sessionStorage.setItem("trail", JSON.stringify(trail)); } catch {}
  drawTrail(work.qid);
  return from;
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
function showQuote(e, quote, evidence) {
  if (!quote) return;
  tip.replaceChildren(`“${quote}”`, SAID[evidence] ? h("small", {}, SAID[evidence]) : null);
  tip.hidden = false;
  const r = e.currentTarget.getBoundingClientRect();
  const left = Math.min(Math.max(12, r.left), innerWidth - tip.offsetWidth - 12);
  const top = r.bottom + 8 + tip.offsetHeight > innerHeight ? r.top - tip.offsetHeight - 8 : r.bottom + 8;
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}
const hideQuote = () => (tip.hidden = true);
const quoteOn = (quote, evidence) => ({
  onmouseenter: (e) => showQuote(e, quote, evidence), onmouseleave: hideQuote, onfocus: (e) => showQuote(e, quote, evidence), onblur: hideQuote,
});

function svg(markup, cls) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  el.setAttribute("viewBox", "0 0 24 24");
  el.setAttribute("class", cls);
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = markup;
  return el;
}
const SPEECH = () => svg('<path fill="currentColor" d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/>', "said");
const HEART = () => svg('<path d="M12 20.5s-7.5-4.6-9.4-9.2C1.2 7.9 3.3 4.5 6.8 4.5c2.1 0 3.6 1.2 4.4 2.6h1.6c.8-1.4 2.3-2.6 4.4-2.6 3.5 0 5.6 3.4 4.2 6.8-1.9 4.6-9.4 9.2-9.4 9.2Z"/>', "heart");

function door(d, i, down) {
  return h(
    "a",
    {
      class: "door", href: `/w/${d.qid}`, "data-link": true, style: `${colour(d.kind)}; animation-delay: ${Math.min(i, 14) * 35}ms`,
      "aria-label": [name(d.title), (down ? HOW_DOWN : HOW)[d.how]].filter(Boolean).join(", "),
      ...quoteOn(d.quotes?.[0], d.evidence?.[0]),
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

function likeButton(work, on) {
  const btn = h("button", { type: "button", class: "like", "aria-pressed": String(on), "aria-label": on ? "Liked" : "Like" }, HEART());
  btn.addEventListener("click", () => {
    const next = btn.getAttribute("aria-pressed") !== "true";
    btn.setAttribute("aria-pressed", String(next));
    btn.setAttribute("aria-label", next ? "Liked" : "Like");
    post("/api/like", { qid: work.qid, on: next });
  });
  return btn;
}

function hero(r, status) {
  const work = r.work;
  const cover = work.image ?? work.media?.[0]?.src ?? null;
  return h(
    "article",
    { class: `hero${cover ? " has-cover" : ""}`, "data-kind": work.kind, style: colour(work.kind) },
    cover ? h("div", { class: "cover", style: `background-image: url("${encodeURI(cover)}")` }) : null,
    h(
      "div",
      { class: "hero-top" },
      h("div", { class: "kind" }, [KIND[work.kind], work.year].filter(Boolean).join(" · ")),
      status ? null : likeButton(work, r.liked),
    ),
    h("h1", {}, name(work.title)),
    status ?? (work.summary ? h("p", {}, work.summary) : work.description ? h("p", {}, work.description) : null),
    h(
      "div",
      { class: "hero-foot" },
      work.url ? h("a", { href: work.url, target: "_blank", rel: "noopener" }, "Wikipedia") : null,
      h("a", { href: `/connect?a=${work.qid}`, "data-link": true }, "Connect to…"),
    ),
  );
}

// Free pictures from the article: the people, places and things it talks about.
function gallery(media) {
  if (!media?.length) return null;
  return h(
    "section",
    { class: "gallery" },
    media.map((m, i) =>
      h(
        "a",
        { class: "shot", href: m.page, target: "_blank", rel: "noopener", style: `--r: ${Math.min(Math.max(m.ratio, 0.6), 2)}; animation-delay: ${i * 60}ms`, title: [m.caption, [m.author, m.license].filter(Boolean).join(", ")].filter(Boolean).join(" · ") },
        h("img", { src: m.src, alt: m.caption, loading: "lazy" }),
      ),
    ),
  );
}

// The roots: everything a few hops upstream, drawn right to left, back in time.
function rootsTree(r) {
  const edges = r.roots ?? [];
  if (!edges.length) return null;
  const node = new Map([[r.work.qid, { ...r.work, depth: 0, parent: null }]]);
  const queue = [r.work.qid];
  while (queue.length) {
    const at = queue.shift();
    for (const e of edges.filter((x) => x.from === at)) {
      if (node.has(e.to)) continue;
      node.set(e.to, { qid: e.to, title: e.title, kind: e.kind, year: e.year, depth: node.get(at).depth + 1, parent: at, quote: e.quote, how: e.how });
      queue.push(e.to);
    }
  }
  const depth = Math.max(...[...node.values()].map((n) => n.depth));
  if (depth < 2) return null;
  // Each column keeps its parents' order so the lines don't cross more than they have to.
  const columns = [[node.get(r.work.qid)]];
  for (let d = 1; d <= depth; d++) {
    const prev = columns[d - 1].map((n) => n.qid);
    columns.push([...node.values()].filter((n) => n.depth === d).sort((a, b) => prev.indexOf(a.parent) - prev.indexOf(b.parent)).slice(0, 14));
  }
  const shown = new Set(columns.flat().map((n) => n.qid));
  const wrap = h("div", { class: "tree" });
  const lines = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  lines.setAttribute("class", "lines");
  wrap.append(lines);
  const cells = new Map();
  for (const col of [...columns].reverse()) {
    wrap.append(
      h(
        "div",
        { class: "col" },
        col.map((n) => {
          const el = n.depth === 0
            ? h("div", { class: "leaf me", style: colour(n.kind) }, h("span", { class: "dot" }), h("span", { class: "t" }, name(n.title)))
            : h("a", { class: "leaf", href: `/w/${n.qid}`, "data-link": true, style: colour(n.kind), ...quoteOn(n.quote) }, h("span", { class: "dot" }), h("span", { class: "t" }, name(n.title)), n.year ? h("span", { class: "y" }, n.year) : null);
          cells.set(n.qid, el);
          return el;
        }),
      ),
    );
  }
  // Lines are drawn once the boxes have settled, and again when the window changes size.
  const draw = () => {
    const box = wrap.getBoundingClientRect();
    lines.setAttribute("width", box.width);
    lines.setAttribute("height", box.height);
    lines.replaceChildren();
    for (const n of node.values()) {
      if (!n.parent || !shown.has(n.qid) || !cells.has(n.parent)) continue;
      const a = cells.get(n.qid).getBoundingClientRect();
      const b = cells.get(n.parent).getBoundingClientRect();
      const x1 = a.right - box.left, y1 = a.top + a.height / 2 - box.top;
      const x2 = b.left - box.left, y2 = b.top + b.height / 2 - box.top;
      const mid = (x1 + x2) / 2;
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`);
      lines.append(path);
    }
  };
  const scroller = h("div", { class: "tree-scroll" }, wrap);
  let placed = false;
  new ResizeObserver(() => {
    draw();
    // The work sits at the right; on a narrow screen open there rather than at the oldest roots.
    if (!placed && wrap.offsetWidth) (scroller.scrollLeft = scroller.scrollWidth), (placed = true);
  }).observe(wrap);
  return h("section", { class: "roots" }, h("h2", {}, "Roots"), scroller);
}

// Works that grew from the same sources but never mention each other.
function kinRow(r) {
  if (!r.kin?.length) return null;
  return h(
    "section",
    { class: "kin" },
    h("h2", {}, "Shares roots with"),
    h(
      "div",
      { class: "cards" },
      r.kin.map((k, i) =>
        h(
          "a",
          { class: "card", href: `/w/${k.qid}`, "data-link": true, style: `${colour(k.kind)}; animation-delay: ${i * 40}ms` },
          h("span", { class: "band" }),
          h("strong", {}, name(k.title)),
          h("span", { class: "why" }, `Both drew on ${k.via.slice(0, 2).map((v) => name(v.title)).join(" and ")}`),
        ),
      ),
    ),
  );
}

function hands(r) {
  // A person whose label never came back from Wikidata shows as a bare id, which says nothing.
  const people = r.hands.filter((p) => p.title && !/^Q\d+$/.test(p.title));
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
      hero(r, status),
      side("Led to", r.down, true, false),
    ),
    gallery(r.work.media),
    reading ? null : kinRow(r),
    reading ? null : rootsTree(r),
    hands(r),
  );
}

const STAGES = {
  article: (e) => `Opening ${e.title}`,
  sentences: (e) => (e.count ? `${e.count} sentences about influence` : "No influence mentioned"),
  thinking: () => "Reading",
  done: (e) => `${e.kept} new ${e.kept === 1 ? "link" : "links"}`,
};

// An unread room is read on the spot: the agent opens the article and the doors arrive one by one.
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
  const from = remember(r.work);
  post("/api/visit", { qid, from });
  scrollTo({ top: 0 });
  const person = ["person", "band", "company"].includes(r.work.kind);
  if (!r.work.read && !person && r.canRead) readRoom(r);
  else drawRoom(r);
}

// A search box that picks one work, for the header and the connect page.
function picker(placeholder, initial, onPick) {
  const wrap = h("div", { class: "picker" });
  const input = h("input", { type: "search", placeholder, autocomplete: "off", "aria-label": placeholder, value: initial ? name(initial.title) : "" });
  const list = h("ul", { class: "hits", hidden: true });
  let rows = [];
  let pick = 0;
  let timer;
  const choose = (w) => {
    input.value = name(w.title);
    list.hidden = true;
    onPick(w);
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const q = input.value.trim();
      if (q.length < 2) return (list.hidden = true);
      rows = await api(`/api/search?q=${encodeURIComponent(q)}`);
      pick = 0;
      list.replaceChildren(...rows.map((w, i) => h("li", {}, h("button", { type: "button", class: i === 0 ? "on" : null, onmousedown: (e) => e.preventDefault(), onclick: () => choose(w) }, h("span", { class: "dot", style: colour(w.kind) }), name(w.title), w.year ? h("span", { class: "y" }, w.year) : null))));
      list.hidden = !rows.length;
    }, 120);
  });
  input.addEventListener("keydown", (e) => {
    if (list.hidden || !rows.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      pick = (pick + (e.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length;
      [...list.querySelectorAll("button")].forEach((b, i) => b.classList.toggle("on", i === pick));
    }
    if (e.key === "Enter") {
      e.preventDefault();
      choose(rows[pick]);
    }
  });
  input.addEventListener("blur", () => setTimeout(() => (list.hidden = true), 150));
  wrap.append(input, list);
  return wrap;
}

// Two works, and the shortest chain of influence between them.
async function showConnect(params) {
  document.title = "Connect · Upstream";
  drawTrail(null);
  const pick = { a: null, b: null };
  for (const k of ["a", "b"]) {
    const q = params.get(k);
    if (/^Q\d+$/.test(q ?? "")) pick[k] = await api(`/api/room/${q}`).then((r) => r.work).catch(() => null);
  }
  const result = h("div", { class: "chain" });
  const update = () => {
    const qs = new URLSearchParams(Object.entries(pick).filter(([, w]) => w).map(([k, w]) => [k, w.qid]));
    history.replaceState(null, "", `/connect${qs.size ? `?${qs}` : ""}`);
    if (pick.a && pick.b) drawChain(result, pick.a, pick.b);
  };
  app.replaceChildren(
    h(
      "div",
      { class: "connect" },
      h("h1", {}, "How are these ", h("span", {}, "connected?")),
      h(
        "div",
        { class: "pair" },
        picker("One thing you love", pick.a, (w) => ((pick.a = w), update())),
        h("span", { class: "and" }, "and"),
        picker("Another", pick.b, (w) => ((pick.b = w), update())),
      ),
      result,
    ),
  );
  update();
}

async function drawChain(el, a, b) {
  el.replaceChildren(h("div", { class: "ghost", style: "height: 120px; width: 100%" }));
  const c = await api(`/api/chain?a=${a.qid}&b=${b.qid}`);
  if (!c.nodes?.length) {
    el.replaceChildren(h("p", { class: "empty" }, "No chain yet. Walk around both and the map will grow."));
    return;
  }
  el.replaceChildren(
    ...c.nodes.flatMap((n, i) => {
      const hop = c.hops[i - 1];
      // A hop whose start is the earlier node means that node drew on the next one.
      const back = hop && hop.from === c.nodes[i - 1].qid;
      const link = hop
        ? h(
            "div",
            { class: "hop", tabindex: "0", ...quoteOn(hop.quote, hop.evidence) },
            h("span", { class: "arrow" }, "→"),
            h("span", {}, back ? HOW[hop.how] : `inspired`),
          )
        : null;
      return [
        link,
        h("a", { class: "node", href: `/w/${n.qid}`, "data-link": true, style: `${colour(n.kind)}; animation-delay: ${i * 90}ms` }, h("span", { class: "kind" }, [KIND[n.kind], n.year].filter(Boolean).join(" · ")), h("strong", {}, name(n.title))),
      ].filter(Boolean);
    }),
  );
}

const REASON = {
  kin: (r) => `Shares ${name(r.via)} with ${name(r.from)}`,
  drew: (r) => `Drew on ${name(r.from)}`,
  root: (r) => `${name(r.from)} drew on it`,
  hands: (r) => `${name(r.via)} also made ${name(r.from)}`,
};

async function showHome() {
  document.title = "Upstream";
  drawTrail(null);
  const starts = ["Dark Souls", "Stranger Things", "Kid A", "Spirited Away", "Blade Runner", "Hollow Knight", "Twin Peaks", "Pet Sounds"];
  const [found, forYou] = await Promise.all([
    Promise.all(starts.map((s) => api(`/api/search?q=${encodeURIComponent(s)}`).then((r) => r[0]).catch(() => null))).then((r) => r.filter(Boolean)),
    api("/api/for-you").catch(() => []),
  ]);
  app.replaceChildren(
    h(
      "div",
      { class: `home${forYou.length ? " has-more" : ""}` },
      h("h1", {}, "Start with something ", h("span", {}, "you love.")),
      h(
        "div",
        { class: "starts" },
        found.map((w) => h("a", { href: `/w/${w.qid}`, "data-link": true }, name(w.title))),
        h("button", { type: "button", onclick: async () => go(`/w/${(await api("/api/random")).qid}`) }, "Surprise me"),
        h("a", { href: "/connect", "data-link": true, class: "outline" }, "Connect two"),
      ),
    ),
    forYou.length
      ? h(
          "section",
          { class: "kin for-you" },
          h("h2", {}, "For you"),
          h(
            "div",
            { class: "cards" },
            forYou.map((w, i) =>
              h(
                "a",
                { class: "card", href: `/w/${w.qid}`, "data-link": true, style: `${colour(w.kind)}; animation-delay: ${i * 40}ms` },
                h("span", { class: "band" }),
                h("strong", {}, name(w.title)),
                h("span", { class: "why" }, REASON[w.reasons[0].why](w.reasons[0])),
                w.reasons[1] ? h("span", { class: "why" }, REASON[w.reasons[1].why](w.reasons[1])) : null,
              ),
            ),
          ),
        )
      : null,
  );
}

function route() {
  hideQuote();
  const m = location.pathname.match(/^\/w\/(Q\d+)$/);
  if (m) showRoom(m[1]);
  else if (location.pathname === "/connect") showConnect(new URLSearchParams(location.search));
  else showHome();
}

// The search box in the header jumps straight into a room.
document.querySelector(".find").replaceChildren(picker("A film, game, album or show", null, (w) => go(`/w/${w.qid}`)));

route();
