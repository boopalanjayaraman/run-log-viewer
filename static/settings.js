// Settings: runs folder, display (theme, clip lines, fold repeats), flag thresholds, keys, and about. Kept in this
// browser as you change them.
import { SETTING_DEFAULTS, api, applyTheme, fill, h, saveSetting, setting } from "./common.js";
import { topBar } from "./shell.js";
import { forgetRun } from "./run.js";

const THRESHOLDS = [["big_call_tokens", "Big conversation, tokens in ≥"], ["big_result_chars", "Large tool result, chars ≥"], ["cache_drop_points", "Cache drop, points ≥"], ["no_progress_calls", "No progress, calls in a row ≥"]];
const KEYS = [["j / k", "next / previous call (Calls)"], ["c", "compare with the previous call (Calls)"], ["/", "focus the call filter (Calls)"], ["Esc", "close a dialog, or leave the full view"]];

export async function settingsPage(app) {
  const list = await api("/api/runs");
  const row = (label, sub, control) => h("div", { class: "sr" }, h("div", {}, h("div", {}, label), sub ? h("div", { class: "fa", style: { fontSize: "12px" } }, sub) : null), h("div", {}, control));
  const segs = (key, options) => h("div", { class: "seggroup" }, options.map(([v, label]) => h("button", { class: "seg" + (setting(key) === v ? " segOn" : ""),
    onclick: (e) => { saveSetting(key, v); applyTheme(); [...e.target.parentNode.children].forEach((b) => b.classList.toggle("segOn", b === e.target)); } }, label)));
  const thresholds = THRESHOLDS.map(([key, label]) => row(label, null, h("input", { class: "fld m", type: "number", value: setting(key), style: { width: "140px" },
    onchange: (e) => { saveSetting(key, Number(e.target.value) || SETTING_DEFAULTS[key]); forgetRun(); } })));
  const section = (id, title, ...rows) => h("section", { id, style: { marginBottom: "28px" } }, h("h2", { style: { fontSize: "15px", margin: "0 0 4px" } }, title), rows);

  app.dataset.run = ""; app.dataset.tab = "";
  fill(app, topBar([h("a", { href: "#/" }, "Runs"), h("span", { class: "here" }, "Settings")]),
    h("div", { class: "page side", style: { maxWidth: "1080px", margin: "0 auto" } },
      h("nav", { class: "sidenav" }, [["folder", "Runs folder"], ["display", "Display"], ["flags", "Flag thresholds"], ["keys", "Keyboard"], ["about", "About"]].map(([id, label]) =>
        h("a", { class: "sideitem", onclick: () => document.getElementById(id).scrollIntoView({ behavior: "smooth" }) }, label))),
      h("div", {},
        h("div", { class: "row", style: { marginBottom: "16px" } }, h("h1", { style: { fontSize: "22px", margin: 0 } }, "Settings"), h("span", { class: "mu" }, "Saved in this browser as you change them")),
        section("folder", "Runs folder", row("Folder", "scanned in full, sub-folders included", h("div", { class: "row" }, h("span", { class: "m fld row grow", style: { minWidth: "200px" } }, list.folders[0] || "none chosen"), h("a", { class: "btn", href: "#/setup" }, "Change…")))),
        section("display", "Display",
          row("Theme", null, segs("theme", [["light", "Light"], ["dark", "Dark"], ["system", "Match system"]])),
          row("Clip messages to", "before you expand them", h("select", { class: "fld", onchange: (e) => saveSetting("clipLines", Number(e.target.value)) },
            [2, 4, 8, 20, 50].map((n) => h("option", { value: n, selected: setting("clipLines") === n }, `${n} lines`)))),
          row("Fold repeated messages", "messages the previous call also sent fold into one line", h("input", { type: "checkbox", checked: setting("foldRepeats"), onchange: (e) => saveSetting("foldRepeats", e.target.checked) }))),
        section("flags", "Flag thresholds", thresholds,
          h("button", { class: "btn", style: { marginTop: "12px" }, onclick: () => { THRESHOLDS.forEach(([k]) => saveSetting(k, SETTING_DEFAULTS[k])); forgetRun(); settingsPage(app); } }, "Reset to defaults")),
        section("keys", "Keyboard", KEYS.map(([k, what]) => row(h("span", { class: "kbd" }, k), null, h("span", { class: "mu" }, what)))),
        section("about", "About", h("p", { class: "mu" }, "Run log viewer: local only (listens on 127.0.0.1, loads nothing from the internet) and read-only (log files are never changed). It reads run logs with the harness's own reader (ple-harness/v6/runlog) and older runs from the competition kit's folders, in part.")))));
}
