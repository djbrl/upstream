// The search box, in the bar and big on the landing page.
import { h, api, art, bars, postersFor, navigate } from "./core.js";
import { name, meta, paths } from "./text.js";

export function search(big) {
  const box = h("div", { class: `search${big ? " big" : ""}` });
  const input = h("input", { type: "search", placeholder: innerWidth < 500 ? "A film, show or person" : "A film, game, album, show or person", "aria-label": "Search", autocomplete: "off" });
  let hits = [], on = 0, list = null, timer, none = false;
  const close = () => (list?.remove(), (list = null));
  const show = (el) => (close(), (list = el), box.append(el));
  const draw = () => {
    if (!hits.length) return none ? show(h("div", { class: "hits" }, h("p", { class: "none" }, "No matches"))) : close();
    show(
      h(
        "div",
        { class: "hits" },
        hits.map((x, i) =>
          h(
            "button",
            { class: `hit${i === on ? " on" : ""}`, "data-qid": x.qid, "data-title": x.title, "data-kind": x.kind, onmousedown: (e) => (e.preventDefault(), pick(x)) },
            art("thumb", x),
            h("span", {}, h("strong", {}, name(x.title)), h("small", {}, x.wiki ? "Not on the map yet · read it" : meta(x))),
          ),
        ),
      ),
    );
  };
  const pick = async (x) => {
    close();
    input.value = "";
    input.blur();
    // A page from Wikipedia joins the map first; opening it then reads it like any unread work.
    if (x.wiki) {
      const added = await api("/api/add", { method: "POST", body: JSON.stringify({ qid: x.qid }) }).catch(() => null);
      if (!added) return;
    }
    navigate(paths.work(x.qid), { fresh: true });
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) return (hits = []), box.classList.remove("busy"), close();
    timer = setTimeout(async () => {
      box.classList.add("busy");
      // Stale results stay, dimmed, while the next ones come; with none yet, rows sketch in.
      if (hits.length && list) list.classList.add("stale");
      else show(h("div", { class: "hits" }, [0, 1, 2].map(() => h("div", { class: "hit ghost" }, h("span", { class: "thumb sk" }), h("span", { class: "grow" }, bars(60, 30))))));
      const found = await api(`/api/search?q=${encodeURIComponent(q)}`).catch(() => []);
      if (input.value.trim() !== q) return;
      box.classList.remove("busy");
      hits = Array.isArray(found) ? found.slice(0, 6) : [];
      // Few or no matches on the map: Wikipedia may know it, and a reader can bring it in.
      if (hits.length < 3) {
        const more = await api(`/api/lookup?q=${encodeURIComponent(q)}`).catch(() => []);
        if (input.value.trim() !== q) return;
        hits = [...hits, ...(Array.isArray(more) ? more : []).slice(0, 6 - hits.length).map((x) => ({ ...x, wiki: true }))];
      }
      none = !hits.length;
      on = 0;
      if (document.activeElement === input) draw();
      postersFor(hits.map((x) => x.qid));
    }, 140);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") (on = Math.min(on + 1, hits.length - 1)), draw(), e.preventDefault();
    if (e.key === "ArrowUp") (on = Math.max(on - 1, 0)), draw(), e.preventDefault();
    if (e.key === "Enter" && hits[on]) pick(hits[on]);
    if (e.key === "Escape") close();
  });
  input.addEventListener("blur", () => setTimeout(close, 100));
  box.append(input);
  return box;
}
