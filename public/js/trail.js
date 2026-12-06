// The way down the rabbit hole: where you started and each step since. Going back to any step
// cuts the trail there, so the back arrow always leads home. Steps are works, motifs, the themes
// page or someone's picks; each knows its own address.
import { h, art, fill, tone, navigate } from "./core.js";
import { name, paths } from "./text.js";

export let trail = [];
try {
  trail = JSON.parse(sessionStorage.getItem("trail") ?? "[]").map((t) => ({ ...t, key: t.key ?? t.qid }));
} catch {}
const el = h("nav", { class: "trail", "aria-label": "Your trail" });
document.body.append(el);

const pathOf = (t) => (t.path ? paths.path(...t.path) : t.you ? paths.you() : t.taste ? paths.picks(t.taste.split(",")) : t.m ? paths.motif(t.m) : t.t ? paths.themes() : paths.work(t.qid));
const go = (t) => navigate(pathOf(t));
export const has = (key) => trail.some((x) => x.key === key);
export const workStep = (w) => ({ key: w.qid, qid: w.qid, title: w.title, kind: w.kind });

export function walked(step, fresh) {
  const at = trail.findIndex((t) => t.key === step.key);
  if (fresh) trail = [];
  if (!fresh && at >= 0) trail = trail.slice(0, at + 1);
  else trail.push(step);
  try {
    sessionStorage.setItem("trail", JSON.stringify(trail));
  } catch {}
  draw();
}

function draw() {
  const step = (t, i) =>
    h(
      "button",
      { class: `step${i === trail.length - 1 ? " here" : ""}`, style: t.qid ? tone(t.kind) : null, onclick: () => i < trail.length - 1 && go(t), title: t.qid ? name(t.title) : t.title },
      t.qid ? art("dot", t, "") : h("span", { class: "dot mo", "aria-hidden": "true" }, t.taste || t.you ? "♥" : t.path ? "↔" : t.t ? "◎" : "∿"),
      h("span", {}, t.qid ? name(t.title) : t.title),
    );
  const steps = trail.map((t, i) => ({ t, i }));
  // Long trails keep the start and the last few steps; the middle folds away.
  const shown = steps.length > 5 ? [steps[0], null, ...steps.slice(-3)] : steps;
  fill(
    el,
    h("button", { class: "back", "aria-label": "Back", disabled: trail.length < 2, onclick: () => trail.length > 1 && go(trail[trail.length - 2]) }, "←"),
    shown.flatMap((x, k) => [k ? h("span", { class: "sep" }, x ? "›" : "") : null, x ? step(x.t, x.i) : h("span", { class: "fold" }, "…")]),
  );
}
