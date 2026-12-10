// What you keep: bookmarks and saved paths. Both live in this browser only, with an export to
// take them somewhere else and an import to bring them back.
const BOOKMARKS = "rabbithole:bookmarks";
const PATHS = "rabbithole:paths";

const read = (key) => {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const write = (key, list) => {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {}
};

export const bookmarks = () => read(BOOKMARKS);
export const marked = (qid) => bookmarks().some((b) => b.qid === qid);
export function mark(x, on) {
  const rest = bookmarks().filter((b) => b.qid !== x.qid);
  write(BOOKMARKS, on ? [{ qid: x.qid, title: x.title, kind: x.kind, year: x.year ?? null, when: Date.now() }, ...rest] : rest);
}

// A bookmark button that says whether it's bookmarked and flips it.
// Small line icons, so the two actions read as buttons at a glance.
const NS = "http://www.w3.org/2000/svg";
function icon(d, filled = false) {
  const el = document.createElementNS(NS, "svg");
  el.setAttribute("viewBox", "0 0 24 24");
  el.setAttribute("class", "ico");
  el.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(NS, "path");
  p.setAttribute("d", d);
  if (filled) p.setAttribute("class", "fill");
  el.append(p);
  return el;
}
const HEART = "M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z";
// A compass needle: where to go from here.
export const exploreIcon = () => icon("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm3.6 5.4-2.1 5.1-5.1 2.1 2.1-5.1z");
export function bookmarkButton(btn, x) {
  const set = (on) => (btn.replaceChildren(icon(HEART, on), on ? "Bookmarked" : "Bookmark"), btn.setAttribute("aria-pressed", String(on)));
  set(marked(x.qid));
  btn.onclick = () => {
    const on = !marked(x.qid);
    mark(x, on);
    set(on);
  };
  return btn;
}

export const savedPaths = () => read(PATHS);
export function savePath(p) {
  const rest = savedPaths().filter((s) => s.qids.join() !== p.qids.join() || s.at !== p.at);
  write(PATHS, [{ ...p, when: Date.now() }, ...rest].slice(0, 50));
}
export const forgetPath = (when) => write(PATHS, savedPaths().filter((p) => p.when !== when));

// One file with everything, to keep or move to another browser.
export function exportAll() {
  const blob = new Blob([JSON.stringify({ app: "rabbithole", version: 1, bookmarks: bookmarks(), paths: savedPaths() }, null, 2)], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `rabbithole-${new Date().toISOString().slice(0, 10)}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Bringing a file back adds what isn't here yet; nothing here is overwritten. Anything that
// doesn't look like a bookmark or a path is left out.
export async function importAll(file) {
  const data = JSON.parse(await file.text());
  const qid = (q) => typeof q === "string" && /^Q\d+$/.test(q);
  const str = (s) => (typeof s === "string" ? s.slice(0, 300) : "");
  const have = new Set(bookmarks().map((b) => b.qid));
  const marks = (Array.isArray(data?.bookmarks) ? data.bookmarks : [])
    .filter((b) => qid(b?.qid) && !have.has(b.qid))
    .map((b) => ({ qid: b.qid, title: str(b.title), kind: str(b.kind), year: Number.isInteger(b.year) ? b.year : null, when: Number(b.when) || Date.now() }));
  write(BOOKMARKS, [...bookmarks(), ...marks]);
  const known = new Set(savedPaths().map((p) => `${p.qids.join()}@${p.at}`));
  const trips = (Array.isArray(data?.paths) ? data.paths : [])
    .filter((p) => Array.isArray(p?.qids) && p.qids.length && p.qids.every(qid) && !known.has(`${p.qids.join()}@${p.at}`))
    .map((p) => ({ qids: p.qids.slice(0, 60), at: qid(p.at) ? p.at : p.qids.at(-1), title: str(p.title), n: p.qids.length, when: Number(p.when) || Date.now() }));
  write(PATHS, [...savedPaths(), ...trips].slice(0, 50));
  return { bookmarks: marks.length, paths: trips.length };
}
