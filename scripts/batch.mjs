// Packs the fetched sentences into batches for the extraction agents. Each batch holds whole works,
// so an agent sees every sentence about one work together.
import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";

const RAW = new URL("../data/raw/", import.meta.url);
const OUT = new URL("../data/batches/", import.meta.url);
const count = Number(process.argv[2] ?? 8);

const docs = [];
for (const f of (await readdir(RAW)).filter((f) => f.endsWith(".json")).sort())
  docs.push(JSON.parse(await readFile(new URL(f, RAW), "utf8")));

// Spread works over batches so each gets about the same number of sentences.
const batches = Array.from({ length: count }, () => ({ size: 0, works: [] }));
for (const d of docs.sort((a, b) => b.sentences.length - a.sentences.length)) {
  const b = batches.reduce((m, x) => (x.size < m.size ? x : m));
  b.size += d.sentences.length;
  b.works.push({
    work: { qid: d.work.qid, title: d.work.title, year: d.work.year, medium: d.work.medium },
    sentences: d.sentences.map((s) => ({
      id: s.id,
      section: s.section,
      text: s.text,
      links: s.links.map((l) => ({ qid: l.qid, title: l.title, description: l.description, year: l.year })),
    })),
  });
}
await mkdir(OUT, { recursive: true });
for (const [i, b] of batches.entries()) {
  await writeFile(new URL(`batch-${String(i + 1).padStart(2, "0")}.json`, OUT), JSON.stringify(b.works, null, 1));
  console.log(`batch ${i + 1}: ${b.works.length} works, ${b.size} sentences`);
}
