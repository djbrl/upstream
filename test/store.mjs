// Tests read a copy of the store, so they never touch the real file or a running server's lock.
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function storeCopy() {
  const path = join(mkdtempSync(join(tmpdir(), "rabbit-hole-")), "upstream.rl");
  copyFileSync(new URL("../graph/upstream.rl", import.meta.url), path);
  return path;
}
