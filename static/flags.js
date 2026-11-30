// The Flags tab: each finding with the numbers behind it and links to its calls (or tool calls); the sizes the flags
// use can be changed here and are kept for all runs.
import { SETTING_DEFAULTS, copyButton, enc, fill, h, num, pct, saveSetting, setting, tsv, usd } from "./common.js";
import { forgetRun } from "./run.js";

const KINDS = ["where the money went", "big conversations", "large tool results", "repeated reads", "no progress", "cache drops", "folds", "limits hit"];
const SUBTITLES = {
  "big conversations": () => `calls with tokens in ≥ ${num(setting("big_call_tokens"))}`,
  "large tool results": () => `full result ≥ ${num(setting("big_result_chars"))} chars`,
  "repeated reads": () => "same document and pages read more than once",
  "no progress": () => `≥ ${setting("no_progress_calls")} calls in a row with no file written`,
  "cache drops": () => `cached share fell by ≥ ${setting("cache_drop_points")} points from the call before`,
  "folds": () => "summaries of older steps, and cuts made to requests",
  "limits hit": () => "calls with no answer (cost, time or other limits)",
};
const THRESHOLDS = [["big_call_tokens", "Big conversation, tokens ≥"], ["big_result_chars", "Large tool result, chars ≥"], ["cache_drop_points", "Cache drop, points ≥"], ["no_progress_calls", "No progress, calls in a row ≥"]];
const SHOWN_PER_KIND = 25;

export function flagsTab(run, id) {
  const state = { kind: "", more: new Set() };
  const main = h("div", { class: "stack" });
  const side = h("div", { class: "sidenav" });
  const count = (k) => run.flags.filter((f) => f.kind === k && !f.not_logged).length;

  function drawSide() {
    // The kinds with their counts, then the thresholds.
    fill(side, h("div", { class: "lbl", style: { padding: "0 10px 6px" } }, "Show"),
      h("button", { class: "sideitem" + (state.kind === "" ? " sideOn" : ""), onclick: () => { state.kind = ""; drawSide(); drawMain(); } }, "All flags",
        h("span", { class: "m" }, run.flags.filter((f) => !f.not_logged && f.kind !== "where the money went").length)),
      KINDS.map((k) => h("button", { class: "sideitem" + (state.kind === k ? " sideOn" : ""), onclick: () => { state.kind = k; drawSide(); drawMain(); } },
        k[0].toUpperCase() + k.slice(1), h("span", { class: "m fa" }, k === "where the money went" ? "" : run.flags.some((f) => f.kind === k && f.not_logged) ? "n/l" : count(k)))),
      h("div", { style: { borderTop: "1px solid var(--ln)", margin: "12px 0", paddingTop: "12px" } },
        h("div", { class: "lbl", style: { marginBottom: "8px" } }, "Thresholds"),
        THRESHOLDS.map(([key, label]) => h("label", { style: { display: "block", marginBottom: "10px" } }, h("div", { class: "mu", style: { fontSize: "12px", marginBottom: "4px" } }, label),
          h("input", { class: "fld m", style: { width: "100%" }, type: "number", value: setting(key), onchange: (e) => { saveSetting(key, Number(e.target.value) || SETTING_DEFAULTS[key]); reload(); } }))),
        h("div", { class: "fa", style: { fontSize: "12px" } }, "Saved for all runs, in this browser.")));
  }

  function reload() {
    // New sizes: the run's flags are computed again by the server.
    forgetRun();
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }

  function flagCard(f) {
    const links = [f.calls.length ? h("span", { class: "row", style: { gap: "4px" } }, h("span", { class: "mu" }, "Calls"),
      f.calls.slice(0, 40).map((s) => h("a", { class: "cl", href: `#/run/${enc(id)}/calls/${s}` }, "#" + s)), f.calls.length > 40 ? h("span", { class: "fa" }, `+${f.calls.length - 40} more`) : null) : null,
      f.tools.length ? h("span", { class: "row", style: { gap: "4px" } }, h("span", { class: "mu" }, "Tool calls"),
        f.tools.slice(0, 30).map((i) => h("a", { class: "cl", href: `#/full/${enc(id)}/-/tool:${i}`, target: "_blank" }, i)), f.tools.length > 30 ? h("span", { class: "fa" }, `+${f.tools.length - 30} more`) : null) : null];
    return h("div", { class: "card", style: { opacity: f.not_logged ? 0.75 : 1 } },
      h("div", { style: { fontWeight: 500, marginBottom: "4px" } }, f.title),
      h("div", { class: "m mu", style: { fontSize: "12px" } }, f.text),
      f.detail ? h("div", { class: "m", style: { fontSize: "12px", background: "var(--code)", border: "1px solid var(--ln)", borderRadius: "6px", padding: "8px 10px", margin: "8px 0", wordBreak: "break-word" } }, f.detail) : null,
      h("div", { class: "row", style: { gap: "12px", marginTop: "8px" } }, links));
  }

  function moneyCard() {
    // The cost split as a bar, the role share, and the top calls.
    const f = run.flags.find((x) => x.kind === "where the money went");
    if (!f) return null;
    const s = run.cost_split;
    const sum = s ? s.uncached_input_usd + s.cached_input_usd + s.output_usd : 0;
    const parts = s && sum > 0 ? [["uncached input", s.uncached_input_usd, "var(--ac)"], ["cached input", s.cached_input_usd, "var(--te)"], ["output", s.output_usd, "var(--or)"]] : [];
    return h("div", { class: "card" }, h("div", { class: "cardhead" }, h("h3", {}, "Where the money went"), h("span", { class: "mu" }, f.title), h("div", { class: "grow" }), h("a", { href: `#/run/${enc(id)}/overview` }, "Full breakdown →")),
      parts.length ? [h("div", { class: "split" }, parts.map(([, v, c]) => h("div", { style: { flex: v / sum + " 1 0", background: c } }))),
        h("div", { class: "row", style: { gap: "14px", fontSize: "12px", margin: "6px 0" } }, parts.map(([k, v, c]) => h("span", { class: "row", style: { gap: "5px" } }, h("span", { class: "sq", style: { background: c } }), `${k} ${usd(v)} · ${pct(v / sum)}`)))] : null,
      h("div", { class: "m mu", style: { fontSize: "12px" } }, f.text), h("div", { class: "m mu", style: { fontSize: "12px", margin: "4px 0 8px" } }, f.detail),
      f.calls.length ? h("div", { class: "row", style: { gap: "4px" } }, h("span", { class: "mu" }, "Top calls by cost:"),
        f.calls.map((sq) => { const c = run.calls.find((x) => x.seq === sq); return h("a", { class: "cl", href: `#/run/${enc(id)}/calls/${sq}` }, `#${sq} ${usd(c && c.cost_usd, 3)}`); })) : null);
  }

  function drawMain() {
    // Each kind as a section: its subtitle, then its flags (the first 25, then "show all").
    const kinds = state.kind ? [state.kind] : KINDS;
    fill(main, 
      h("div", { class: "row" }, h("h2", { style: { fontSize: "20px", margin: 0 } }, "Flags"), h("span", { class: "mu grow" }, "From the logged data only. Each flag shows the numbers behind it and links to the calls."),
        copyButton("Copy as table", () => tsv([["kind", "title", "numbers", "detail", "calls", "tool calls"], ...run.flags.map((f) => [f.kind, f.title, f.text, f.detail, f.calls.join(" "), f.tools.join(" ")])]))),
      kinds.map((k) => {
        if (k === "where the money went") return moneyCard();
        const flags = run.flags.filter((f) => f.kind === k);
        const shown = state.more.has(k) ? flags : flags.slice(0, SHOWN_PER_KIND);
        return h("div", { class: "stack", style: { gap: "8px" } },
          h("div", { class: "row" }, h("h3", { style: { margin: 0, fontSize: "15px" } }, k[0].toUpperCase() + k.slice(1)), h("span", { class: "mu" }, SUBTITLES[k]())),
          flags.length ? shown.map(flagCard) : h("div", { class: "fa", style: { padding: "4px 0 8px" } }, "None at these thresholds."),
          flags.length > shown.length ? h("button", { class: "chip", style: { alignSelf: "flex-start" }, onclick: () => { state.more.add(k); drawMain(); } }, `Show all ${flags.length}`) : null);
      }));
  }

  drawSide(); drawMain();
  return { el: h("div", { class: "page side" }, side, main) };
}
