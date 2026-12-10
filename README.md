# rabbit hole

A map of what culture drew on, where every link carries the Wikipedia sentence that proves it.

Built on [Relate](https://github.com/relatedb/relate), Neo4j's embedded graph database, for the Relate by Neo4j hackathon.

**Live:** https://rabbithole-map.vercel.app

## Use case

Recommendations tell you what is similar. They don't tell you where something came from, or what it led to. Rabbit Hole does: every film, game, album, book and series on it links to what it took from and what it led to, and each link carries the sentence from Wikipedia that says so. Search for something you love and follow it as far as it goes: from *Akira* to Kanye West's "Stronger", from *Beowulf* to *Jaws*.

The relationships that matter:

- **Influence**, from a later work to its source (`INSPIRED_BY`, `ADAPTS`, `SUCCEEDS`, `REFERENCES`), each backed by a verbatim quote.
- **Credits**, from a person or studio to a work, which join works through the people behind them.
- **Motifs and themes**, which join works about the same things even when neither drew on the other.

The answers worth having take several hops across media, such as how two things you love are connected, or which works share sources without ever touching. That is a graph question.

## How it uses Relate

- **Mode:** single file, [`graph/upstream.rl`](graph/upstream.rl).
- **Why this mode:**
  - *It ships with the repo.* Clone it and the full graph is there, with no server to install or dump to restore.
  - *The app writes to it as you browse.* Opening a page nobody has looked at yet adds that page's links straight away. Single-file mode gives us transactions and a durable store without running a database server.
  - *It is easy to copy.* Tests run on a temporary copy, and `npm run ship` produces a clean copy to commit.
- **What the graph models:** works, people, studios, characters and ideas as `Entity` nodes, joined by quoted influence links, credits and other stated ties, plus the motifs and themes they explore. Full schema in [The graph](#the-graph); the Cypher behind each feature in [Queries that do the work](#queries-that-do-the-work).

## Setup and run

Needs Node 24. No API key.

```bash
npm install
npm start
```

Open http://localhost:4500, then:

1. **Search** for *Berserk*. The explorer opens with what it's tied to fanned out around it: what it drew on, what drew on it, and who made it. Each one says how in a few words.
2. **Click** *Fist of the North Star*, then *Blade Runner*, then *Frankenstein*. Every step fans out from the last, and the route you took stays drawn in black. Click an earlier step to go back. Your path is kept.
3. **Share** shows the route as a chain, with "Berserk drew on Fist of the North Star" and so on, each step backed by a quote. The link opens the same route for anyone.
4. **Details ↗** on the node you're on (or a double click) opens its ring map: everything that went into it on rings around it, and everything that came out of it on the other side.
5. **Bookmark** a few things (the heart on the card), then open **Bookmarks**. It leads with where your bookmarks meet, "Did you know Hidetaka Miyazaki drew on Berserk and directed Dark Souls?", on a map of every meeting point between them. Step through them with the arrows.
6. **Themes** shows what stories keep coming back to: grief, machines becoming human, organized crime, and the works that explore each.

With an Anthropic key (see [Model and key](#model-and-key)):

7. **Ask** a question, such as *Why does Dark Souls feel like Berserk?* An agent walks the graph to answer. Its steps show as it takes them, including any Cypher it writes, and every link it names is numbered and shown with its quote.

And from your own agent:

8. **Open the repo in Claude Code.** [`.mcp.json`](.mcp.json) adds the Rabbit Hole MCP server, so you can ask Claude about the graph directly. See [Agents on the graph](#agents-on-the-graph).

## Where the data lives

- **[`graph/upstream.rl`](graph/upstream.rl)** is the persistent Relate store, checked in so you can open and query it yourself (see the command at the end of [Queries that do the work](#queries-that-do-the-work)).
- **`graph/live.rl`** is the app's working copy, made the first time it starts and not committed. Anything the app reads while you browse stays in that copy. `npm run ship` copies it back to `graph/upstream.rl` and leaves out viewers and their walk counts, so the checked-in file holds no one's browsing.
- **Bookmarks and saved paths** never reach the server's store at all: they live in your browser, with an export to a file.

## The graph

| Label | Count | What it is |
|---|---|---|
| `Entity` | 37,126 | A work, person, band, studio, character, place or idea. Each has a Wikidata `qid`, plus `kind`, `year`, `fame` (Wikipedia sitelinks), and `read`/`glanced` flags. |
| `Motif` | 433 | A recurring idea, such as grief, organized crime or machines becoming human. |
| `Theme` | 24 | A group of motifs. |
| `Viewer` | (local only) | An anonymous browser id, used to count which steps people take. |

| Relationship | Count | Meaning |
|---|---|---|
| `INSPIRED_BY`, `ADAPTS`, `SUCCEEDS`, `REFERENCES` | 7,035 | Influence, always pointing from the later work to its source. Each carries `quotes` (verbatim sentences) and `evidence`. |
| `CREDITS` | 41,308 | Person or studio to work, with a `role`. |
| `FAMILY`, `MEMBER_OF`, `WORKED_WITH`, `DEPICTS`, `TIES`, … | 365 | Other ties stated on a page, each with a short label and a quote. |
| `MENTIONS` | 17,453 | Well-known works, people and characters a page links to. It makes no claim of influence. |
| `EXPLORES`, `IN_THEME`, `TWIN` | 4,863 | Work to motif, motif to theme, and pairs of works about the same things. |
| `VISITED` | (local only) | A viewer's steps. |

No link exists without a quote. A link is kept only if its sentence names both ends and uses a word for influence near the far end. A model may propose a link, but code decides whether the quote proves it.

## Queries that do the work

All queries live in [`lib/graph.mjs`](lib/graph.mjs). Here are a few.

**How are these two connected?** Share and Bookmarks use the shortest route between two things, influence first. It skips hubs like genres so that "both are anime" doesn't count:

```cypher
MATCH p = shortestPath((x:Entity {qid: $a})-[:INSPIRED_BY|ADAPTS|SUCCEEDS|REFERENCES*..8]-(y:Entity {qid: $b}))
WHERE all(n IN nodes(p)[1..-1] WHERE NOT coalesce(n.hub, false) AND n.kind <> 'list')
  AND all(r IN relationships(p) WHERE NOT coalesce(r.weak, false))
RETURN [n IN nodes(p) | {qid: n.qid, title: n.title}] AS nodes,
       [r IN relationships(p) | {how: type(r), quotes: r.quotes}] AS hops
```

**Kin.** Works that drew on the same sources as this one but never touched it. No single article says this. A source that everything drew on counts for less:

```cypher
MATCH (me:Entity {qid: $qid})-[:INSPIRED_BY|ADAPTS|SUCCEEDS|REFERENCES]->(src)
MATCH (src)<-[:INSPIRED_BY|ADAPTS|SUCCEEDS|REFERENCES]-(fan) WITH me, src, count(DISTINCT fan) AS fans
MATCH (src)<-[:INSPIRED_BY|ADAPTS|SUCCEEDS|REFERENCES]-(sib)
WHERE sib <> me AND NOT (me)--(sib)
WITH sib, collect(DISTINCT src.title) AS via, sum(1.0 / fans) AS rare
WHERE size(via) >= 2 OR rare >= 0.2
RETURN sib.title, via ORDER BY size(via) DESC, rare DESC
```

**Roots.** Everything up to three steps upstream, drawn as a tree:

```cypher
MATCH p = (w:Entity {qid: $qid})-[:INSPIRED_BY|ADAPTS|SUCCEEDS|REFERENCES*1..3]->(a)
WHERE all(n IN nodes(p)[1..] WHERE NOT coalesce(n.hub, false))
UNWIND relationships(p) AS r
RETURN DISTINCT startNode(r).title AS from, endNode(r).title AS to, type(r) AS how
```

**Where next.** The explorer's fan: its own lineage either way, then what its makers drew on and led to, then the same people's other work, then works that drew on the same source. Each with the reason it's there:

```cypher
MATCH (w:Entity {qid: $qid})-[c:CREDITS]->(p:Entity)-[r:INSPIRED_BY|ADAPTS|SUCCEEDS|REFERENCES]->(x:Entity)
WHERE NOT coalesce(p.hub, false) AND c.role <> 'cast'
RETURN x.title, type(r) AS how, p.title AS via
```

**Where your bookmarks meet.** For a list of bookmarks, everything that touches two or more of them: a person behind two (`CREDITS`), a work that drew on two, a source two drew on. The bookmarks are sent with the request and not stored. See `meet()` in `lib/graph.mjs`.

To query the store yourself:

```bash
node -e 'import("@relate/relate").then(({Database}) => console.log(Database.open("graph/upstream.rl").connect().query("MATCH (e:Entity)-[:INSPIRED_BY]->(s) RETURN s.title AS source, count(e) AS works ORDER BY works DESC LIMIT 10").rows))'
```

Stop the app first, because the store has a single writer.

## How the graph grows, and why it doesn't need a key

The graph is built in two passes. Only the first pass runs without a key.

1. **Quick look (free, about 3 seconds).** When you open a page that isn't on the map yet, the server reads its Wikipedia article and asks Wikidata what each link is. It keeps the well-known works, people and characters as `MENTIONS`. It also turns sentences that state an influence ("Inspired by *Defense of the Ancients*, …", "Akira has been cited as a major influence on *The Matrix*") into influence links, with that sentence as the quote. This pass uses no model and costs nothing. Search can add any Wikipedia page this way.
2. **Full read (optional, needs `ANTHROPIC_API_KEY`).** A model reads the article in the background and proposes influence links, credits, ties and motifs. Code checks each one against its quote before it is written.

The checked-in graph already holds the full reads we paid for in advance: 703 pages read in full and 837 given the quick look, including about 460 films, albums and games released in 2025 and 2026. You can explore everything on it without a key, and the free pass keeps it growing. The key only deepens pages nobody has read yet. To turn the full read on, put `ANTHROPIC_API_KEY` in `.env`. Reads are capped per hour (`READS_PER_HOUR`, default 40).

## Agents on the graph

Agents build the graph, and agents can read it. Two ways in:

**Ask** ([`server/ask.mjs`](server/ask.mjs)). A question goes to Claude with five tools over the Relate store ([`lib/tools.mjs`](lib/tools.mjs)):

| Tool | What it runs |
|---|---|
| `find` | Search by name, best-connected first. |
| `open` | Everything joined to one work or person: what it drew on, what drew on it, who made it, other ties. |
| `path` | The `shortestPath` between two things, influence first, never through a genre. |
| `shared_sources` | Works that drew on the same sources but aren't linked. |
| `cypher` | One read-only query, up to 40 rows. Writes are refused, variable-length patterns are capped at 4 steps, and on the app's own connection the query runs in a transaction that is always rolled back. |

Every link a tool returns gets an id (`L1`, `L2`, …). The agent must cite an id for every link it states, and the page shows the quote the graph holds for that id, never the model's wording. Ids the tools never returned are dropped from the answer. Questions are capped per hour (`ASKS_PER_HOUR`, default 30).

**MCP** ([`server/mcp.mjs`](server/mcp.mjs)). The same five tools for any agent, over stdio. It opens `graph/upstream.rl` read-only, so it can run beside the app. Claude Code picks it up from [`.mcp.json`](.mcp.json) when you open the repo. For Claude Desktop, add this to its config:

```json
{
  "mcpServers": {
    "rabbit-hole": { "command": "node", "args": ["/path/to/this/repo/server/mcp.mjs"] }
  }
}
```

Relate's own CLI can also serve the file for raw Cypher with `relate serve --mcp stdio --database graph/upstream.rl --read-only` (tools `read_cypher` and `get_schema`). Our server adds the quoted links and ids on top.

## Model and key

Provider: **Anthropic**. Model: **Claude Haiku 5.5** (`claude-haiku-5-5`) for both the full read and Ask.

Put your key in a file called `.env` at the repo root, then restart the app:

```
ANTHROPIC_API_KEY=your-key
```

`UPSTREAM_MODEL` changes the model for both, and `ASK_MODEL` for Ask alone. Without a key, everything else works, and Ask says it needs one. The MCP server needs no key: the agent calling it brings its own model.

## Run, test and ship

```bash
npm start        # the app on :4500, working on graph/live.rl
npm run check    # syntax checks and the tests; tests run on a temporary copy of the store
npm run glance   # give every read page its quick look (add --again to redo them all)
npm run mcp      # the MCP server on stdio, reading graph/upstream.rl
npm run ship     # copy graph/live.rl to graph/upstream.rl, without viewers
node --env-file=.env scripts/recent.mjs data/recent.json   # add new releases: quick look, lineage, credits and a full read
```

Stop the app before you run a script that writes to the store.

## Layout

- `graph/upstream.rl` is the shipped Relate store. `graph/live.rl` is your local copy and is not committed.
- `lib/graph.mjs` holds every Cypher query. `lib/wiki.mjs` handles Wikipedia and Wikidata. `lib/store.mjs` decides which file the app opens.
- `server/server.mjs` is the HTTP API. `server/read.mjs` holds the quick look and the full read. `server/ask.mjs` is the Ask agent, `server/mcp.mjs` the MCP server, and `lib/tools.mjs` the graph tools they share.
- `public/` is the app: plain ES modules with no build step. `hole.js` is the explorer, `graph.js` the ring map, `pages.js` Bookmarks and Themes, `keep.js` the bookmarks kept in your browser.
- `scripts/` holds how the store was built and cleaned: the seed fetch, agent extraction, motifs, the quick-look backfill, data clean-up and ship.

## AI tools used

- **Building the graph:** Claude subagents, run from Claude Code, extracted the first influence links from about 2,300 Wikipedia sentences on 205 seed works, and tagged each work's motifs. Every link went through the same quote check as the app's reads.
- **The full read (Claude Haiku 5.5, Anthropic API)** reads an article nobody has read yet. It proposes influence links, credits, ties and motifs, and code checks every one against a verbatim quote before it is written. The free quick look uses no model.
- **Ask (Claude Haiku 5.5, Anthropic API)** answers questions by calling the graph tools above and may only cite links they returned.
- **Claude Code** helped write the code, the tests and this README.

## Data

Quotes and summaries come from Wikipedia (CC BY-SA 4.0). Facts about what things are, such as kinds, years and fame, come from Wikidata (CC0).
