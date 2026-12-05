# rabbit hole

A map of culture that agents draw as you explore it: what every film, game, album and series drew on, what it went on to inspire, the people behind it, and the ideas it keeps coming back to. Every link carries the quote from Wikipedia that proves it. Built on [Relate](https://github.com/relatedb/relate).

Work in progress for the Relate by Neo4j hackathon.

## Run it

Needs Node 24.

```bash
npm install
npm start
```

Open http://localhost:4500. The store in `graph/upstream.rl` is checked in, so everything works offline except live reading. To let agents read works nobody has read yet, put `ANTHROPIC_API_KEY` in `.env`.

```bash
npm test
```

The tests run on a copy of the store and start their own server.

## What's in it

- `/work/<qid>`: one work in the middle, what it drew on to the left, what it led to on the right, the people and places behind it above.
- `/motif/<id>`: one idea (grief, organized crime, humanity of machines) across every medium, laid out by year.
- `/themes`: every theme and its motifs, and unlikely twins: works in different media about the same things that never touched.
- `/picks/<qid>,<qid>…`: pick a few favourites and see what they share, where to go next and why, and where your picks meet.

## How it's laid out

- `graph/upstream.rl`: the Relate store, a single file. The server is its only writer.
- `lib/graph.mjs`: every Cypher query, including the taste engine behind `/picks`.
- `lib/wiki.mjs`: Wikipedia and Wikidata lookups.
- `server/`: the HTTP server and the live reader.
- `public/`: the app, plain ES modules with no build step.
- `scripts/` and `data/`: how the store was built (seed fetch, agent extraction, motifs).
