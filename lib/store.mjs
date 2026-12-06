// Where the app keeps its graph. graph/upstream.rl is the shipped graph, checked in; the running
// app works on graph/live.rl, a copy made on first start, so visits, likes and the summaries a
// page fetches stay on this machine. `npm run ship` folds the reads back into the shipped file.
import { copyFileSync, existsSync } from "node:fs";

export const SHIPPED = new URL("../graph/upstream.rl", import.meta.url).pathname;
export const LIVE = new URL("../graph/live.rl", import.meta.url).pathname;

export function liveStore() {
  if (!existsSync(LIVE)) copyFileSync(SHIPPED, LIVE);
  return LIVE;
}
