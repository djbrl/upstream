// The graph queries behind each screen, run against a copy of the real store.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Database } from "@relate/relate";
import { kindOf, check, search, room, motif, taste, popular, surprises, clip, sameName } from "../lib/graph.mjs";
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
    assert.ok(t.recs.length > 0 && t.recs.length <= 12);
    assert.ok(t.recs.every((r) => !picks.includes(r.qid)));
    const per = {};
    for (const r of t.recs) per[r.kind] = (per[r.kind] ?? 0) + 1;
    assert.ok(Object.values(per).every((n) => n <= 4), JSON.stringify(per));
    assert.ok(t.meet.every((m) => !m.path || m.path.length <= 4));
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
