// Words only: names, kinds and short descriptions. No DOM here, so the tests can load it too.
export const BRAND = "rabbithole";
export const KIND = { film: "Film", game: "Game", album: "Album", song: "Song", band: "Band", series: "Series", book: "Book", comic: "Comic", person: "Person", company: "Studio", character: "Character", artwork: "Artwork", franchise: "Franchise", group: "Group", school: "School", place: "Place", event: "Event", other: "" };
export const HOW = { INSPIRED_BY: "drew on", ADAPTS: "adapts", SUCCEEDS: "follows", REFERENCES: "references" };
export const HOW_BACK = { INSPIRED_BY: "drew on this", ADAPTS: "adapts this", SUCCEEDS: "follows this", REFERENCES: "references this" };
export const TIE = { FAMILY: "Family", STUDIED_AT: "Studied at", MEMBER_OF: "Member of", WORKED_WITH: "Worked with", WORKED_FOR: "Worked for", DEPICTS: "Depicts", TIES: "Linked" };
export const WORKISH = new Set(["film", "game", "album", "song", "series", "book", "comic", "artwork", "franchise"]);

export const tieWord = (t) => t.label || (t.how === "DEPICTS" && !t.out ? "about it" : TIE[t.how]?.toLowerCase() ?? "");
export const family = (k) => (k === "song" || k === "band" ? "album" : k);
// Wikipedia's disambiguation ("Jinx (League of Legends)", "Her (2013 film)") is dropped; a map
// with two of one name labels them by kind instead.
export const name = (t) => String(t ?? "").replace(/ \([^()]+\)$/, "");
export const initials = (t) => name(t).split(/\s+/).filter((w) => /^\w/.test(w)).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
export const yearText = (y) => (y == null ? "" : y < 0 ? `${-y} BC` : String(y));
export const meta = (x) => [KIND[x.kind], yearText(x.year)].filter(Boolean).join(" · ");
export const slug = (n) => n.toLowerCase().normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "");

// A few words on who someone is, from Wikidata's description: "American writer and television
// producer (born 1948)" becomes "Writer". Dates, nationality and asides never make it.
const DEMONYM = /^(?:[A-Z][a-zé]+(?:an|ian|ese|ish|ch|i|ic|ean|ss|ek|ai)|American|British|Dutch|Swiss|Greek|Thai|Welsh|Irish|Scottish|English|French)(?:-[A-Z][a-z]+)*$/;
export function short(d) {
  if (!d) return "";
  let s = d.replace(/\s*\([^)]*\)/g, "").replace(/^[\w-]+-born\s+/i, "").replace(/\b(born|died|active|founded|established) .*$/i, "").split(/,|;| and | who | which | that | known | best | whose | since /)[0].trim();
  let words = s.split(/\s+/).filter(Boolean);
  while (words.length > 1 && ((DEMONYM.test(words[0]) && !/^(Epic|Comic|Classic|Electronic|Graphic|Public|Music|Magic|Panic|Logic|Topic|Tragic|Arabic|Gothic)$/.test(words[0])) || /^(former|defunct|late|retired|\d{4}s?|\d+(st|nd|rd|th)-century)$/i.test(words[0]))) words.shift();
  const long = () => words.length > 4 || words.join(" ").length > 28;
  // "Range of Indian religious traditions" is about the traditions, not the range.
  if (long() && words.indexOf("of") > 0) {
    const of = words.indexOf("of");
    words = of === 1 && /^(range|group|set|family|collection|type|kind|form|body|series|system|branch|style|genre)$/i.test(words[0]) ? words.slice(of + 1) : words.slice(0, of);
  }
  while (long()) words.shift();
  if (words.length && /^(of|for|from|in|the|a|an)$/i.test(words[words.length - 1])) words.pop();
  s = words.join(" ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const ROLE_OF = { director: "Director of", author: "Author of", composer: "Composer of", developer: "Developer of", creator: "Creator of", screenwriter: "Writer of", designer: "Designer of", performer: "Known for", producer: "Producer of", featured: "Featured on", "cover art": "Cover art for", illustrator: "Illustrator of", lyricist: "Lyricist of", cast: "In" };
export const knownFor = (k) => (k ? `${ROLE_OF[k.role] ?? "Known for"} ${name(k.title)}` : "");

// One address per screen.
export const paths = {
  home: () => "/",
  work: (qid) => `/work/${qid}`,
  motif: (id) => `/motif/${encodeURIComponent(id)}`,
  themes: (id) => (id && id !== "all" ? `/themes/${encodeURIComponent(id)}` : "/themes"),
  bookmarks: () => "/bookmarks",
  ask: (q) => (q ? `/ask/${encodeURIComponent(q)}` : "/ask"),
  hole: (qids, at) => `/hole/${qids.join(",")}${at && at !== qids.at(-1) ? `#${at}` : ""}`,
};

// Reads an address back into a screen. The concept's ?q= style links still land where they meant.
export function screenOf(pathname, search = "") {
  const p = new URLSearchParams(search);
  if (/^\/ask\/?$/.test(pathname) && p.get("q")) return { kind: "ask", q: p.get("q") };
  if (p.get("taste")) return { kind: "bookmarks" };
  if (p.get("q")) return { kind: "work", qid: p.get("q") };
  if (p.get("m")) return { kind: "motif", id: p.get("m") };
  if (p.get("t")) return { kind: "themes", id: p.get("t") };
  const [head, arg, arg2] = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (head === "work" && /^Q\d+$/.test(arg ?? "")) return { kind: "work", qid: arg };
  if (head === "motif" && arg) return { kind: "motif", id: arg };
  if (head === "themes") return { kind: "themes", id: arg ?? "all" };
  if (head === "you" || head === "bookmarks" || head === "picks") return { kind: "bookmarks" };
  if (head === "hole" && arg) return { kind: "hole", qids: arg.split(",") };
  if (head === "ask") return { kind: "ask", q: arg ?? "" };
  return { kind: "home" };
}

// Quotes are wrapped in marks where they're shown, so marks already round one are taken off.
export const bare = (q) => (q ?? "").trim().replace(/^["“”'‘’]+|["“”'‘’]+$/g, "");
