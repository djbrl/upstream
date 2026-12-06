# Extraction brief

You read sentences from Wikipedia articles about films, games, albums and TV series, and record the
influence links each sentence states. A link connects two things that both appear in the sentence:
the article's own work (`work.qid`) or one of the sentence's Wikipedia links (`links[].qid`).

## Output

A JSON array, one object per link:

```json
{ "sentence": "dark-souls-video-game#4", "from": "Q1166232", "to": "Q18558978",
  "kind": "INSPIRED_BY", "evidence": "creator",
  "quote": "the manga series Berserk had influenced Dark Souls" }
```

- `from` is the later thing, the one that drew on something. `to` is what it drew on. Arrows always
  point back in time, towards the source. "Games influenced by Dark Souls include Destiny" gives
  `from` Destiny, `to` Dark Souls.
- `kind`, one of:
  - `INSPIRED_BY`: its makers drew on it: inspiration, influence, visual or musical reference,
    modelled on, a place used as reference.
  - `ADAPTS`: an adaptation, remake, cover or reimagining of it ("based on the novel").
  - `SUCCEEDS`: a sequel, prequel, spin-off or spiritual successor of it, including a game mode or
    offshoot its makers later released as its own thing.
  - `REFERENCES`: an explicit homage, parody, quotation, sample or easter egg.
- `evidence`: `creator` when the makers themselves said it (an interview, "the Duffers cited"),
  `critic` when reviewers or writers noted it ("critics compared", "has been described as"), `fact`
  when the sentence states it plainly with no speaker (an adaptation credit, a sample).
- `quote`: the shortest span, copied character for character from the sentence, that shows the
  link. 12 to 200 characters. Do not paraphrase, fix spelling or join two pieces.

## Rules

- Only use qids given for that sentence. Never add a work that is not linked in the sentence.
- Skip anything that is not influence: awards, sales, cast and crew credits, release history,
  "one of the greatest games", genre labels, lists, publishers, platforms, people merely praising it.
- Skip mere comparison with no claim of influence ("similar to", "in the same year as") unless the
  sentence says one shaped the other. Critics saying "reminiscent of" counts, as `critic`.
- A link may be to a person (a director, an author), a place or a building, a style or movement.
  Keep those when the sentence says the work drew on them.
- Get the direction right. When the sentence says X influenced the article's work, the work is
  `from`. When it says the work influenced X, X is `from`.
- A game built as a mod of another, or in its engine, drew on it. When the sentence names what the
  source itself came from ("Inspired by Defense of the Ancients, a custom map for Warcraft III"),
  link the work to both.
- Most sentences you get will hold no link: the lead and the sections about origins are sent whole.
- Write nothing for a sentence with no influence link. An empty array is a fine answer for a batch.
