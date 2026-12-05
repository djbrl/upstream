// Gathers what each seed work is about (lead, themes, analysis, lyrics, story) for motif reading,
// then splits the works into batches for the extraction agents. Safe to rerun: fetched works are kept.
import { readdir, readFile, writeFile, mkdir, access } from "node:fs/promises";
import { aboutText, slug } from "../lib/wiki.mjs";

const RAW = new URL("../data/raw/", import.meta.url);
const OUT = new URL("../data/motif-text/", import.meta.url);
const BATCHES = new URL("../data/motif-batches/", import.meta.url);
const COUNT = Number(process.argv[2] ?? 8);
await mkdir(OUT, { recursive: true });
await mkdir(BATCHES, { recursive: true });

const works = [];
for (const f of (await readdir(RAW)).filter((f) => f.endsWith(".json"))) {
  const { work } = JSON.parse(await readFile(new URL(f, RAW), "utf8"));
  if (work?.qid) works.push({ qid: work.qid, title: work.title, medium: work.medium, year: work.year });
}

const exists = (u) => access(u).then(() => true, () => false);
let done = 0;
for (const w of works) {
  const file = new URL(`${slug(w.title)}.json`, OUT);
  if (!(await exists(file))) {
    const about = await aboutText(w.title).catch(() => null);
    if (about) await writeFile(file, JSON.stringify({ ...w, sections: about.sections }, null, 1));
  }
  if (++done % 20 === 0) console.log(`${done}/${works.length}`);
}

// Batches of similar size by text length, so each agent gets about the same amount of reading.
const texts = [];
for (const f of (await readdir(OUT)).filter((f) => f.endsWith(".json"))) texts.push(JSON.parse(await readFile(new URL(f, OUT), "utf8")));
texts.sort((a, b) => a.qid.localeCompare(b.qid));
const batches = Array.from({ length: COUNT }, () => []);
for (const [i, t] of texts.entries()) batches[i % COUNT].push(t);
for (const [i, b] of batches.entries()) await writeFile(new URL(`batch-${String(i + 1).padStart(2, "0")}.json`, BATCHES), JSON.stringify(b, null, 1));
console.log(`${texts.length} works in ${COUNT} batches, ${texts.reduce((n, t) => n + t.sections.reduce((m, s) => m + s.text.length, 0), 0)} characters`);
