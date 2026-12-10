// The graph as tools for an agent: find, open, path, shared sources and read-only Cypher. The Ask page
// and the MCP server both hand these out. Every link a tool returns gets a short id (L1, L2, …) so an
// answer can cite it, and the quote behind each id stays here, in the graph's words, not the model's.
import { search, room, chain, kin, bestQuote } from "./graph.mjs";

export const TOOLS = [
  { name: "find", description: "Search the graph by name. Returns up to six matches with qid, title, kind and year, best-connected first.", input_schema: { type: "object", properties: { name: { type: "string" } }, required: ["name"], additionalProperties: false } },
  { name: "open", description: "Everything joined to one work or person: what it drew on, what drew on it, who made it, and other ties. Each link has an id and a quote.", input_schema: { type: "object", properties: { qid: { type: "string" } }, required: ["qid"], additionalProperties: false } },
  { name: "path", description: "The shortest chain of links between two works or people, through influence first, then people and ties. Each hop has an id and a quote.", input_schema: { type: "object", properties: { from: { type: "string" }, to: { type: "string" } }, required: ["from", "to"], additionalProperties: false } },
  { name: "shared_sources", description: "Works not linked to this one that drew on the same sources. Open them to get the links to cite.", input_schema: { type: "object", properties: { qid: { type: "string" } }, required: ["qid"], additionalProperties: false } },
  {
    name: "cypher",
    description: "Run one read-only Cypher query on the graph and get up to 40 rows. For counts, rankings and patterns the other tools don't cover. Variable-length patterns may go at most 4 steps.",
    input_schema: { type: "object", properties: { statement: { type: "string" } }, required: ["statement"], additionalProperties: false },
  },
];

const QID = /^Q\d+$/;
const WRITES = /\b(CREATE|MERGE|SET|DELETE|DETACH|REMOVE|DROP|LOAD|FOREACH|CALL)\b/i;
// Visitors' anonymous ids and their steps live in the same store; no question needs them.
const PRIVATE = /\b(Viewer|LIKES|VISITED|walks)\b/i;
// Long enough for any honest count over the map; a query that crosses everything with everything stops.
const QUERY_MS = 3000;
// The store has no query timeout, so a pattern that could fan out across the whole graph is refused:
// every variable-length step needs an upper bound of 4 or less.
function unbounded(s) {
  for (const [, range] of s.matchAll(/\[[^\]]*?\*([^\]]*)\]/g)) {
    const m = range.trim().match(/^(\d*)\s*(\.\.)?\s*(\d*)/);
    const high = m[2] ? m[3] : m[1];
    if (!high || Number(high) > 4) return true;
  }
  return false;
}
const cut = (s, n = 400) => (typeof s === "string" && s.length > n ? `${s.slice(0, n)}…` : s);


export function graphTools(conn, { readOnly = false } = {}) {
  const links = new Map();
  const names = new Map();
  const kinds = new Map();
  const note = (x) => x?.qid && x.title && (names.set(x.qid, x.title), x.kind && kinds.set(x.qid, x.kind));
  const end = (x) => ({ qid: x.qid, title: x.title, kind: x.kind ?? kinds.get(x.qid) ?? null });
  const edge = (from, to, how, quote, label = null) => {
    const id = `L${links.size + 1}`;
    links.set(id, { id, from: end(from), to: end(to), how, label, quote: quote ?? null });
    return id;
  };

  const run = {
    find: ({ name }) => {
      const hits = search(conn, String(name ?? "").slice(0, 80), 6);
      hits.forEach(note);
      return hits.map(({ qid, title, kind, year }) => ({ qid, title, kind, year }));
    },
    open: ({ qid }) => {
      if (!QID.test(qid ?? "")) return { error: "Give a qid from find." };
      const r = room(conn, qid);
      if (!r) return { error: "Not in the graph." };
      const w = r.work;
      note(w);
      const door = (d, out) => {
        note(d);
        const [from, to] = out ? [w, d] : [d, w];
        return { id: edge(from, to, d.how, d.quote ?? bestQuote(d.quotes, from.title, to.title)), qid: d.qid, title: d.title, kind: d.kind, year: d.year, how: d.how, quote: cut(d.quote ?? bestQuote(d.quotes, from.title, to.title), 300) };
      };
      return {
        work: { qid: w.qid, title: w.title, kind: w.kind, year: w.year, description: w.description },
        drew_on: r.up.slice(0, 15).map((d) => door(d, true)),
        drawn_on_by: r.down.slice(0, 15).map((d) => door(d, false)),
        made_by: r.hands.slice(0, 8).map((p) => (note(p), { id: edge(w, p, "CREDITS", null, p.role), qid: p.qid, title: p.title, role: p.role })),
        made: r.made.slice(0, 15).map((x) => (note(x), { id: edge(x, w, "CREDITS", null, x.role), qid: x.qid, title: x.title, kind: x.kind, year: x.year, role: x.role })),
        ties: r.ties.slice(0, 8).map((t) => {
          note(t);
          const [from, to] = t.out ? [w, t] : [t, w];
          return { id: edge(from, to, t.how, t.quote ?? bestQuote(t.quotes, from.title, to.title), t.label), qid: t.qid, title: t.title, how: t.how, label: t.label };
        }),
      };
    },
    path: ({ from, to }) => {
      if (!QID.test(from ?? "") || !QID.test(to ?? "")) return { error: "Give two qids from find." };
      const c = chain(conn, from, to);
      if (!c) return { error: "No chain between them in the graph." };
      c.nodes.forEach(note);
      return {
        nodes: c.nodes.map(({ qid, title, kind }) => ({ qid, title, kind })),
        hops: c.hops.map((hop, i) => {
          const [a, b] = [c.nodes[i], c.nodes[i + 1]];
          const [s, e] = hop.from === a.qid ? [a, b] : [b, a];
          return { id: edge(s, e, hop.how, hop.quote, hop.label), from: s.title, to: e.title, how: hop.how, label: hop.label, quote: cut(hop.quote, 300) };
        }),
      };
    },
    shared_sources: ({ qid }) => {
      if (!QID.test(qid ?? "")) return { error: "Give a qid from find." };
      const rows = kin(conn, qid, 8);
      rows.forEach(note);
      return rows.map((r) => ({ qid: r.qid, title: r.title, kind: r.kind, year: r.year, shared: r.via.map((v) => v.title) }));
    },
    cypher: ({ statement }) => {
      const s = String(statement ?? "").trim();
      if (!/^(MATCH|OPTIONAL MATCH|WITH|UNWIND|RETURN)\b/i.test(s) || WRITES.test(s)) return { error: "Only read queries: MATCH … RETURN." };
      if (unbounded(s)) return { error: "Variable-length patterns may go at most 4 steps, like *1..3." };
      if (PRIVATE.test(s)) return { error: "Only works, people, motifs and themes can be queried." };
      // On the app's own handle it runs inside a transaction that is always rolled back, so nothing it
      // does can stay; a read-only handle refuses writes by itself.
      if (!readOnly) conn.begin();
      conn.setStatementTimeout(QUERY_MS);
      try {
        const rows = conn.query(s).rows.slice(0, 40);
        return JSON.parse(JSON.stringify(rows, (_, v) => (typeof v === "bigint" ? Number(v) : cut(v))));
      } catch (error) {
        return { error: String(error?.message ?? error).slice(0, 300) };
      } finally {
        conn.setStatementTimeout(0);
        if (!readOnly) conn.rollback();
      }
    },
  };

  return { run, links, names, kinds };
}
