// Reads every seed's Wikipedia article into data/raw. Run once; it skips works already read.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { readWork, slug } from "../lib/wiki.mjs";

const OUT = new URL("../data/raw/", import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await mkdir(OUT, { recursive: true });
let medium = "other";
const seeds = [];
for (const l of (await readFile(new URL("../data/seeds.txt", import.meta.url), "utf8")).split("\n")) {
  if (l.startsWith("# ")) medium = l.slice(2).trim();
  else if (l.trim()) seeds.push({ title: l.trim(), medium });
}
for (const seed of seeds) {
  const file = new URL(`${slug(seed.title)}.json`, OUT);
  if (existsSync(file)) continue;
  const doc = await readWork(seed.title, seed.medium);
  if (!doc) {
    console.log(`MISSING ${seed.title}`);
    continue;
  }
  await writeFile(file, JSON.stringify(doc, null, 1));
  console.log(`${seed.medium.padEnd(6)} ${String(doc.sentences.length).padStart(3)}  ${doc.work.title}`);
  await sleep(150);
}
