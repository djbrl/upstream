// The words on screen: names without their disambiguation, short roles, and addresses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { name, short, knownFor, screenOf, paths } from "../public/js/text.js";

test("names drop Wikipedia's disambiguation", () => {
  assert.equal(name("Alien (film)"), "Alien");
  assert.equal(name("Low (David Bowie album)"), "Low");
  assert.equal(name("Thriller (1982 album)"), "Thriller");
  assert.equal(name(null), "");
});

test("roles stay a few words, with no dates or nationality", () => {
  assert.equal(short("American writer and television producer (born 1948)"), "Writer");
  assert.equal(short("Japanese video game director"), "Video game director");
  assert.equal(short("former American football player"), "Football player");
  assert.ok(short("Japanese video game developer and publisher founded in 1979").split(" ").length <= 4);
  assert.equal(short(""), "");
});

test("a person is known for their best-known work", () => {
  assert.equal(knownFor({ role: "author", title: "A Game of Thrones (novel)" }), "Author of A Game of Thrones");
  assert.equal(knownFor(null), "");
});

test("addresses read back into the same screen", () => {
  assert.deepEqual(screenOf(paths.work("Q83495")), { kind: "work", qid: "Q83495" });
  assert.deepEqual(screenOf(paths.motif("organized-crime")), { kind: "motif", id: "organized-crime" });
  assert.deepEqual(screenOf(paths.themes()), { kind: "themes", id: "all" });
  assert.deepEqual(screenOf(paths.themes("violence")), { kind: "themes", id: "violence" });
  assert.deepEqual(screenOf(paths.bookmarks()), { kind: "bookmarks" });
  assert.deepEqual(screenOf(paths.hole(["Q1", "Q2"])), { kind: "hole", qids: ["Q1", "Q2"] });
  assert.deepEqual(screenOf("/", ""), { kind: "home" });
  assert.deepEqual(screenOf("/work/nonsense"), { kind: "home" });
});

test("old for-you and picks addresses land on bookmarks", () => {
  assert.deepEqual(screenOf("/you"), { kind: "bookmarks" });
  assert.deepEqual(screenOf("/picks/Q1,Q2"), { kind: "bookmarks" });
});

test("a path's address says where you are only when it isn't the last step", () => {
  assert.equal(paths.hole(["Q1", "Q2"], "Q2"), "/hole/Q1,Q2");
  assert.equal(paths.hole(["Q1", "Q2"], "Q1"), "/hole/Q1,Q2#Q1");
});

test("concept-era links still land", () => {
  assert.deepEqual(screenOf("/", "?q=Q83495"), { kind: "work", qid: "Q83495" });
  assert.deepEqual(screenOf("/", "?taste=Q1,Q2"), { kind: "bookmarks" });
  assert.deepEqual(screenOf("/", "?t=all"), { kind: "themes", id: "all" });
});

test("born-elsewhere descriptions keep the role", () => {
  assert.equal(short("Austrian-born American dancer and actress"), "Dancer");
});
