// Folds the live graph back into the shipped one: everything read or looked at stays, while
// viewers, their visits and likes, and the counts of walks between pages are left out, so the
// checked-in file carries no one's browsing. Run with the server stopped.
import { copyFileSync } from "node:fs";
import { Database } from "@relate/relate";
import { LIVE, SHIPPED, liveStore } from "../lib/store.mjs";

copyFileSync(liveStore(), SHIPPED);
const db = Database.open(SHIPPED);
const conn = db.connect();
const before = conn.query("MATCH (v:Viewer) RETURN count(v) AS n").rows[0].n;
conn.query("MATCH (v:Viewer) DETACH DELETE v");
conn.query("MATCH ()-[r]->() WHERE r.walks IS NOT NULL REMOVE r.walks");
db.checkpoint();
console.log(`shipped ${LIVE} → ${SHIPPED}, ${before} viewer${before === 1 ? "" : "s"} left out`);
