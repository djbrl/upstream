// Gives every page that was read or seeded its quick look: the works, people and characters its
// article links to (see glanceInto in server/read.mjs). Wikipedia and Wikidata only, no model.
// Run with the server stopped; a page already looked at is skipped, so it can be stopped and rerun.
// --again looks at every one once more, after the quick look learns something new.
import { Database } from "@relate/relate";
import { liveStore } from "../lib/store.mjs";
import { glanceInto } from "../server/read.mjs";

const args = process.argv.slice(2);
const db = Database.open(args.find((a) => !a.startsWith("--")) ?? liveStore());
const conn = db.connect();
const again = args.includes("--again");
const todo = conn.query("MATCH (e:Entity) WHERE (e.read OR e.seed OR e.glanced) AND ($again OR NOT coalesce(e.glanced, false)) RETURN e.qid AS qid, e.title AS title", { again }).rows;
console.log(`${todo.length} pages to look at`);
let done = 0, found = 0;
// Three at a time keeps Wikipedia and Wikidata comfortable; writes still go one by one.
const next = async () => {
  for (let job; (job = todo.shift()); ) {
    try {
      found += await glanceInto(conn, db, job.qid);
    } catch (error) {
      console.error(`${job.title}: ${error.message}`);
    }
    if (++done % 25 === 0) console.log(`${done} done, ${found} links`);
  }
};
await Promise.all([next(), next(), next()]);
console.log(`${done} pages, ${found} links`);
