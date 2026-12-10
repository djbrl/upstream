// The graph queries behind each screen, run against a copy of the real store.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Database } from "@relate/relate";
import { kindOf, check, search, room, motif, taste, themeWorks, maker, familyOf, islands, next, popular, surprises, clip, sameName, meet } from "../lib/graph.mjs";
import { storeCopy } from "./store.mjs";

const conn = Database.open(storeCopy()).connect();
const SAM = ["Q47703", "Q1079", "Q23628", "Q183081", "Q47221"]; // The Godfather, Breaking Bad, The Sopranos, No Country for Old Men, Taxi Driver
const MAYA = ["Q83495", "Q184843", "Q662", "Q103569"]; // The Matrix, Blade Runner, Neon Genesis Evangelion, Alien

test("kinds come from the head noun of the description", () => {
  assert.equal(kindOf([], "2011 film directed by Nicolas Winding Refn"), "film");
  assert.equal(kindOf([], "American video game developer"), "company");
  assert.equal(kindOf([], "first-person shooter video game"), "game");
  assert.equal(kindOf([], "Japanese video game designer"), "person");
});

test("search finds a work by its title", () => {
  const hits = search(conn, "Dark Souls");
  assert.ok(hits.some((h) => h.title === "Dark Souls"));
});

test("a work's room has its sources and descendants", () => {
  const r = room(conn, "Q83495");
  assert.equal(r.work.title, "The Matrix");
  assert.ok(r.up.length > 3 && r.down.length > 3);
});

test("a motif page has works with quotes", () => {
  const m = motif(conn, "organized-crime");
  assert.ok(m.works.length > 3);
  assert.ok(m.works.every((w) => typeof w.quote === "string" && w.quote.length >= 12));
});

test("the picks wall offers well-known works", () => {
  const list = popular(conn);
  assert.equal(list.length, 48);
});

test("crime picks lead to crime, not to pop albums", () => {
  const t = taste(conn, SAM);
  const titles = t.recs.map((r) => r.title);
  assert.ok(titles.includes("Fargo (1996 film)"));
  assert.ok(!titles.includes("Thriller (album)"));
  assert.ok(t.motifs.slice(0, 2).some((m) => m.name === "organized crime"));
});

test("recommendations are spread across media and never repeat a pick", () => {
  for (const picks of [SAM, MAYA]) {
    const t = taste(conn, picks);
    assert.ok(t.recs.length > 0 && t.recs.length <= 40);
    assert.ok(t.recs.every((r) => !picks.includes(r.qid)));
    const per = {};
    for (const r of t.recs) per[r.kind] = (per[r.kind] ?? 0) + 1;
    assert.ok(Object.values(per).every((n) => n <= 14), JSON.stringify(per));
  }
});

test("surprises are quoted, leave their own world and name each work once", () => {
  const list = surprises(conn);
  assert.ok(list.length > 5);
  const realm = (k) => (["person", "band", "company"].includes(k) ? "maker" : ["group", "event", "place", "school", "other"].includes(k) ? "world" : "work");
  for (const f of list) {
    assert.ok(f.quote && f.verb);
    assert.notEqual(realm(f.b.kind), realm(f.c.kind));
  }
  assert.equal(new Set(list.map((f) => f.b.qid)).size, list.length);
});

test("the reader's proposals keep only links their own sentence proves", () => {
  const s = { id: "s1", work: "Q1", text: "The film was heavily inspired by Akira, the 1988 anime.", links: [{ qid: "Q2", title: "Akira" }] };
  const sentences = new Map([["s1", s]]);
  const good = { sentence: "s1", from: "Q1", to: "Q2", kind: "INSPIRED_BY", evidence: "creator", quote: "heavily inspired by Akira" };
  const { links, rejected } = check(
    [
      good,
      { ...good, quote: "loosely based on Akira" },
      { ...good, to: "Q3" },
      { ...good, sentence: "s9" },
      { ...good, kind: "OWNS" },
      { ...good, label: "<script>" },
      { ...good, to: "Q1" },
      { ...good, evidence: "critic", quote: "inspired by Akira, the 1988 anime" },
    ],
    sentences,
  );
  assert.equal(links.length, 1);
  assert.equal(links[0].sources.length, 2, "the same link found twice keeps both quotes");
  assert.deepEqual(rejected, { "quote not verbatim": 1, "endpoint not in sentence": 1, "unknown sentence": 1, "bad kind": 1, "bad label": 1, "self link": 1 });
});

test("search ranks the better-connected match and folds accents", () => {
  assert.equal(search(conn, "tarantino")[0].title, "Quentin Tarantino");
  assert.equal(search(conn, "beyonce")[0].title, "Beyoncé");
  assert.ok(!search(conn, "list of").some((r) => r.title.startsWith("List of")));
  assert.equal(search(conn, "her")[0].qid, "Q1428920"); // Her (2013)
  assert.equal(kindOf([], "Video game series by id Software"), "franchise");
});

test("search forgives a typo and brings a person's films along", () => {
  const hits = search(conn, "kubrik");
  assert.equal(hits[0].title, "Stanley Kubrick");
  assert.ok(hits.some((h) => h.title === "2001: A Space Odyssey"));
});

test("a long quote is cut to the clauses about the far end, keeping its verb", () => {
  const s = "For the new setting, Hara drew inspiration from the post-apocalyptic film Mad Max 2 (1981), the cyberpunk film Blade Runner (1982), Katsuhiro Otomo's post-apocalyptic Japanese cyberpunk manga Akira (1982), and the illustrations of artists Syd Mead and Frank Frazetta, which shaped the look of the wasteland that the series is still remembered for today.";
  const q = clip(s, ["Frank Frazetta", "Fist of the North Star"]);
  assert.ok(q.length < s.length && q.includes("Frank Frazetta"));
  for (const piece of q.split("…").filter(Boolean)) assert.ok(s.includes(piece.trim()));
  assert.equal(clip("Short and whole.", ["x"]), "Short and whole.");
});

test("awards, magazines and genres are not filed as works", () => {
  assert.equal(kindOf([], "Film award"), "event");
  assert.equal(kindOf([], "British monthly film magazine"), "company");
  assert.equal(kindOf([], "Horror film subgenre"), "other");
  assert.equal(kindOf([], "Video game character"), "character");
  assert.equal(kindOf([], "1999 film by the Wachowskis"), "film");
});

test("surprises leave out a maker's own work and sequels", () => {
  assert.ok(sameName("Blade Runner 2049", "Blade Runner"));
  assert.ok(!sameName("The Matrix", "Ghost in the Shell (1995 film)"));
  for (const f of surprises(conn)) assert.ok(!/develop|publish|creat/i.test(f.verb), `${f.b.title} ${f.verb} ${f.c.title}`);
});

test("a page that was looked at lists what it mentions, apart from its stronger links", () => {
  const r = room(conn, "Q124635973"); // 2XKO
  assert.ok(r.near.some((x) => /Jinx/.test(x.title)));
  const strong = new Set([...r.up, ...r.down, ...r.ties].map((x) => x.qid));
  assert.ok(r.near.every((x) => !strong.has(x.qid)));
});

test("a page's mentions keep named things and drop general ideas", async () => {
  const { general } = await import("../server/read.mjs");
  for (const [t, d, k] of [["Music video", "Short film integrating a song", "film"], ["Concept album", "album unified by a theme", "album"], ["Fan art", "Artwork based on a work", "artwork"]]) assert.ok(general(t, d, k), t);
  for (const [t, d, k] of [["Harley Quinn", "Fictional character in DC Comics", "character"], ["Gone with the Wind", "1939 film", "film"], ["Come as You Are", "1991 song by Nirvana", "song"], ["Guillermo del Toro", "Mexican filmmaker", "person"], ["Frankenstein's monster", "Fictional character", "character"], ["Demon Slayer: Kimetsu no Yaiba", "Japanese manga series", "comic"]]) assert.ok(!general(t, d, k), t);
});

test("charts, magazines, awards and consoles are never works, whatever Wikidata files them as", () => {
  const ALBUM = ["Q482994"];
  assert.notEqual(kindOf(ALBUM, "American weekly album chart published by Billboard magazine"), "album");
  assert.equal(kindOf([], "British music, film, gaming and culture website"), "company");
  assert.equal(kindOf([], "Category of film award"), "event");
  assert.equal(kindOf([], "Home video game console by Sony"), "other");
  assert.equal(kindOf([], "1999 film about a newspaper", "film"), "film");
});

test("reviewers and ideas are not shown as mentioned, writers who also reviewed are", async () => {
  const { mentionable } = await import("../server/read.mjs");
  assert.ok(!mentionable({ title: "Roger Ebert", description: "American film critic and author (1942–2013)" }, "person"));
  assert.ok(!mentionable({ title: "Cutscene", description: "Sequence in a video game that is not interactive" }, "game"));
  assert.ok(mentionable({ title: "Edgar Allan Poe", description: "American writer and critic (1809–1849)" }, "person"));
  assert.ok(mentionable({ title: "Jinx", description: "Character from League of Legends" }, "character"));
});

test("the quick look reads stated influences, and only when the page is the one saying them", async () => {
  const { statedIn } = await import("../server/read.mjs");
  const s = (text, ...titles) => ({ text, links: titles.map((t) => ({ title: t, text: t })) });
  assert.deepEqual(statedIn(s("Inspired by Defense of the Ancients, Riot's founders made a game.", "Defense of the Ancients"), "League of Legends"), [{ title: "Defense of the Ancients", how: "INSPIRED_BY", out: true }]);
  assert.deepEqual(statedIn(s("Akira has been cited as a major influence on The Matrix.", "The Matrix"), "Akira")[0], { title: "The Matrix", how: "INSPIRED_BY", out: false });
  assert.deepEqual(statedIn(s("The Matrix was inspired by Ghost in the Shell.", "The Matrix", "Ghost in the Shell"), "Akira"), []);
  assert.deepEqual(statedIn(s("A video game based on Akira was released for the Amiga.", "Amiga"), "Akira (1988 film)"), []);
});

test("a long quote is cut around the name it is quoted for", () => {
  const long = `Akira has been cited as a major influence on films such as ${Array.from({ length: 30 }, (_, i) => `Film Number${i}`).join(", ")}, and games such as Half-Life.`;
  assert.match(clip(long, ["Half-Life (series)", "Akira"]), /Half-Life/);
});

test("stated influences need the page as the subject, and stop where the clause does", async () => {
  const { statedIn } = await import("../server/read.mjs");
  const s = (text, ...titles) => ({ text, links: titles.map((t) => ({ title: t, text: t })) });
  assert.deepEqual(statedIn(s("Harrison was inspired to write it by Abbey Road.", "Abbey Road"), "James Taylor (album)"), []);
  assert.deepEqual(statedIn(s("Inspired by their love of anime, the duo worked with Leiji Matsumoto.", "Leiji Matsumoto"), "Discovery", "album"), []);
  assert.deepEqual(statedIn(s("It is based on the 1977 novel by Stephen King and stars Shelley Duvall.", "Stephen King", "Shelley Duvall"), "The Shining (film)", "film").map((x) => x.title), ["Stephen King"]);
  assert.deepEqual(statedIn(s("Older influences include the play No Exit.", "No Exit"), "Severance").map((x) => x.title), ["No Exit"]);
});

test("a film's page does not take the novel's influences as its own", async () => {
  const { statedIn } = await import("../server/read.mjs");
  const s = (text, ...titles) => ({ text, links: titles.map((t) => ({ title: t, text: t })) });
  assert.deepEqual(statedIn(s("The novel in turn drew inspiration from Mary Shelley.", "Mary Shelley"), "Metropolis (1927 film)", "film"), []);
  assert.deepEqual(statedIn(s("The film is based on Mario Puzo's novel.", "Mario Puzo"), "The Godfather", "film").map((x) => x.title), ["Mario Puzo"]);
  assert.deepEqual(statedIn(s("Inspired by a story from Ralph about how Tony, Jackie and Silvio Dante got made, Jackie set it up.", "Silvio Dante"), "The Sopranos", "series"), []);
});

test("each recommendation says which picks it comes from", () => {
  const t = taste(conn, MAYA);
  assert.ok(t.recs.length > 10);
  assert.ok(t.recs.every((r) => r.because.every((q) => MAYA.includes(q))));
  assert.ok(t.recs.some((r) => r.because.length >= 2));
});

test("a theme lists the works that explore it most", () => {
  const works = themeWorks(conn, "mind");
  assert.ok(works.length > 5 && works[0].motifs.length >= works.at(-1).motifs.length);
});

test("only companies that make things count as page links", () => {
  assert.ok(maker("American video game developer and publisher"));
  assert.ok(!maker("American daily newspaper"));
  assert.ok(!maker("video game website"));
});

test("genres fold into a family a reader would group by", () => {
  assert.equal(familyOf(["Hip-hop", "Pop rap", "Alternative hip-hop"], "album"), "Hip-hop & R&B");
  assert.equal(familyOf(["Heist film", "Science fiction film", "Thriller film", "science fiction action film"], "film"), "Science fiction");
  assert.equal(familyOf(["Action role-playing game", "Soulslike", "dark fantasy video game"], "game"), "Fantasy");
  // Nothing known about its genre: its medium stands in.
  assert.equal(familyOf([], "game"), "Games");
});

test("the for-you map only draws links between different families", () => {
  const t = taste(conn, MAYA);
  const m = islands(conn, t.picks, t.recs);
  for (const q of [...MAYA, ...t.recs.map((r) => r.qid)]) assert.ok(m.family[q]);
  for (const l of m.links) assert.notEqual(m.family[l.a], m.family[l.b]);
  assert.ok(m.links.every((l) => !["SUCCEEDS", "ADAPTS"].includes(l.how)));
  assert.ok(m.links.length <= 14);
});

test("the explorer always has somewhere to go, led by the same kind", () => {
  const r = next(conn, "Q1166232", 24); // Dark Souls
  assert.ok(r.next.length >= 12);
  const first = r.next.slice(0, 12);
  // Mostly games, but other media keep a few of the first seats.
  assert.ok(first.filter((n) => n.kind === "game").length >= 6);
  assert.ok(first.some((n) => n.kind !== "game"));
  assert.ok(first.every((n) => n.qid !== "Q1166232"));
});

test("a thin page in the explorer still leads somewhere", () => {
  const thin = conn.query(
    `MATCH (w:Entity) WHERE w.kind IN ['film', 'series', 'game'] AND w.year IS NOT NULL AND coalesce(w.fame, 0) > 20
     OPTIONAL MATCH (w)-[r]-() WITH w, count(r) AS links WHERE links <= 3 RETURN w.qid AS qid LIMIT 1`,
  ).rows[0];
  assert.ok(thin);
  assert.ok(next(conn, thin.qid, 24).next.length >= 6);
  // Even with nothing known about it, something comes next.
  assert.ok(next(conn, "Q653916", 24).next.length >= 6);
});

test("bookmarks meet at things that touch two or more of them, never at a bookmark", () => {
  const qids = ["Q18558978", "Q184843", "Q1166232", "Q605249", "Q1905968"]; // Berserk, Blade Runner, Dark Souls, Do Androids Dream, Akira
  const r = meet(conn, qids);
  assert.equal(r.marks.length, qids.length);
  assert.ok(r.meetings.length >= 2);
  for (const m of r.meetings) {
    assert.ok(!qids.includes(m.qid));
    assert.ok(new Set(m.links.map((l) => l.qid)).size >= 2);
    assert.ok(m.links.every((l) => qids.includes(l.qid) && l.verb));
  }
});
