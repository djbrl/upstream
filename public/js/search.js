// The search box, in the bar and big on the landing page.
import { h, api, art, bars, postersFor, navigate } from "./core.js";
import { name, meta, paths } from "./text.js";

export function search(big) {
  const box = h("div", { class: `search${big ? " big" : ""}` });
  // A combobox: screen readers hear the results and which one the arrow keys are on.
  const id = `hits-${Math.random().toString(36).slice(2, 8)}`;
  const input = h("input", { type: "search", "aria-label": "Search", autocomplete: "off", role: "combobox", "aria-autocomplete": "list", "aria-expanded": "false", "aria-controls": id });
  // The shorter hint fits a phone; it follows the screen as it turns or resizes.
  const narrow = matchMedia("(max-width: 499px)");
  const hint = () => (input.placeholder = narrow.matches ? "A film, show or person" : "A film, game, album, show or person");
  hint();
  narrow.addEventListener("change", hint);
  let hits = [], on = 0, list = null, timer, none = false;
  const close = () => (list?.remove(), (list = null), input.setAttribute("aria-expanded", "false"), input.removeAttribute("aria-activedescendant"));
  const show = (el) => (close(), (list = el), (el.id = id), el.setAttribute("role", "listbox"), box.append(el), input.setAttribute("aria-expanded", "true"));
  const draw = () => {
    if (!hits.length) return none ? show(h("div", { class: "hits" }, h("p", { class: "none" }, "No matches"))) : close();
    show(
      h(
        "div",
        { class: "hits" },
        hits.map((x, i) =>
          h(
            "button",
            { class: `hit${i === on ? " on" : ""}`, id: `${id}-${i}`, role: "option", "aria-selected": String(i === on), tabindex: "-1", "data-qid": x.qid, "data-title": x.title, "data-kind": x.kind, onmousedown: (e) => (e.preventDefault(), pick(x)), onclick: () => pick(x) },
            art("thumb", x),
            h("span", {}, h("strong", {}, name(x.title)), h("small", {}, x.wiki ? "From Wikipedia · new to the map" : meta(x))),
          ),
        ),
      ),
    );
  };
  const mark = () => hits.length && input.setAttribute("aria-activedescendant", `${id}-${on}`);
  const pick = async (x) => {
    close();
    input.blur();
    // A page from Wikipedia joins the map first, which takes a moment: its name stays in the box
    // with the spinner going, so the pick is seen to be under way.
    if (x.wiki) {
      input.value = name(x.title);
      box.classList.add("busy");
      const added = await api("/api/add", { method: "POST", body: JSON.stringify({ qid: x.qid }) }).catch(() => null);
      box.classList.remove("busy");
      input.value = "";
      if (!added) return;
    }
    input.value = "";
    // A search starts a new rabbit hole from what was picked.
    navigate(paths.hole([x.qid]), { fresh: true });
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
      if (document.activeElement === input) draw(), mark();
      postersFor(hits.map((x) => x.qid));
    }, 140);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") (on = Math.min(on + 1, hits.length - 1)), draw(), mark(), e.preventDefault();
    if (e.key === "ArrowUp") (on = Math.max(on - 1, 0)), draw(), mark(), e.preventDefault();
    if (e.key === "Enter" && hits[on]) pick(hits[on]);
    if (e.key === "Escape") close();
  });
  // Tabbing into the results keeps them open; leaving the box altogether closes them.
  input.addEventListener("blur", (e) => !box.contains(e.relatedTarget) && setTimeout(close, 100));
  box.addEventListener("focusout", (e) => !box.contains(e.relatedTarget) && setTimeout(close, 100));
  box.append(input);
  return box;
}
