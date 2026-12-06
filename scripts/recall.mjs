// How many links we know Wikipedia states actually made it onto the map. Each pair is a later thing
// and what it came from, by English Wikipedia title. A pair counts as linked when any influence,
// credit or tie joins them, as mentioned when only a page link does, and as missing otherwise.
// Reads a copy of the live store, so it's safe while a server runs. Wikipedia only, no model.
//   node scripts/recall.mjs [store]   (--list prints every pair)
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Database } from "@relate/relate";
import { liveStore } from "../lib/store.mjs";
import { resolve } from "../lib/wiki.mjs";
import { TIES } from "../lib/graph.mjs";

export const PAIRS = [
  ["League of Legends", "Defense of the Ancients"],
  ["League of Legends", ["Warcraft III: Reign of Chaos", "Warcraft III: The Frozen Throne"]],
  ["Teamfight Tactics", "League of Legends"],
  ["Arcane (TV series)", "League of Legends"],
  ["Dota 2", "Defense of the Ancients"],
  ["Jujutsu Kaisen", "Hunter × Hunter"],
  ["Jujutsu Kaisen", "Neon Genesis Evangelion"],
  ["Jujutsu Kaisen", "Yoshihiro Togashi"],
  ["Star Wars (film)", "The Hidden Fortress"],
  ["Star Wars (film)", "Flash Gordon"],
  ["The Empire Strikes Back", "Star Wars (film)"],
  ["The Matrix", "Ghost in the Shell (1995 film)"],
  ["Blade Runner", "Do Androids Dream of Electric Sheep?"],
  ["Dark Souls (video game)", "Berserk (manga)"],
  ["Elden Ring", "George R. R. Martin"],
  ["Bloodborne", "H. P. Lovecraft"],
  ["Alien (film)", "It! The Terror from Beyond Space"],
  ["Aliens (film)", "Alien (film)"],
  ["The Shining (film)", "The Shining (novel)"],
  ["Apocalypse Now", "Heart of Darkness"],
  ["A Fistful of Dollars", "Yojimbo"],
  ["Akira (1988 film)", "Akira (manga)"],
  ["Better Call Saul", "Breaking Bad"],
  ["Stranger Things", "Stephen King"],
  ["Halo: Combat Evolved", "Ringworld"],
  ["Metal Gear Solid", "Metal Gear 2: Solid Snake"],
  ["The Godfather Part II", "The Godfather"],
  ["Dune (2021 film)", "Dune (novel)"],
  ["Kill Bill: Volume 1", "Lady Snowblood (film)"],
  ["Pulp Fiction", "Bande à part (film)"],
  ["Ghost of Tsushima", "Akira Kurosawa"],
  ["Neon Genesis Evangelion", "Devilman"],
];

const LINKED = ["INSPIRED_BY", "ADAPTS", "SUCCEEDS", "REFERENCES", "CREDITS", ...TIES];

export async function recall(conn) {
  const ids = await resolve([...new Set(PAIRS.flat(2))]);
  // A pair may name more than one acceptable answer: an expansion counts for its game.
  return PAIRS.map(([a, bs]) => {
    const b = [bs].flat().join(" or ");
    const qa = ids.get(a)?.qid;
    const qbs = [bs].flat().map((t) => ids.get(t)?.qid);
    const has = (q) => q && conn.query("MATCH (e:Entity {qid: $q}) RETURN count(e) AS n", { q }).rows[0].n > 0;
    if (!has(qa) || !qbs.some(has)) return { a, b, status: "not on the map" };
    const types = conn.query("MATCH (x:Entity {qid: $qa})-[r]-(y:Entity) WHERE y.qid IN $qbs RETURN DISTINCT type(r) AS t", { qa, qbs: qbs.filter(Boolean) }).rows.map((r) => r.t);
    const status = types.some((t) => LINKED.includes(t)) ? "linked" : types.includes("MENTIONS") ? "mentioned" : "missing";
    return { a, b, status, types };
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const from = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? liveStore();
  const copy = join(mkdtempSync(join(tmpdir(), "recall-")), "store.rl");
  copyFileSync(from, copy);
  const rows = await recall(Database.open(copy).connect());
  const count = (s) => rows.filter((r) => r.status === s).length;
  if (process.argv.includes("--list")) for (const r of rows) console.log(`${r.status.padEnd(15)} ${r.a} → ${r.b}${r.types?.length ? `  (${r.types.join(", ")})` : ""}`);
  console.log(`linked ${count("linked")}/${rows.length} · mentioned only ${count("mentioned")} · missing ${count("missing")} · not on the map ${count("not on the map")}`);
}
