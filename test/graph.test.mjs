// The graph queries behind each screen, run against a copy of the real store.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Database } from "@relate/relate";
import { kindOf, search, room, motif, taste, popular } from "../lib/graph.mjs";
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
