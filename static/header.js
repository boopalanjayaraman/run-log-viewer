// The run header panel: the log file (where, size, format, records, complete), the run's header fields, settings and
// limits, and its outcome; or the raw first and last records exactly as written.
import { api, copyButton, enc, fill, h, icon, isNone, num } from "./common.js";

export async function runHeaderDrawer(run, id) {
  // 1. The panel, open at once; the file's details load into it.
  const body = h("div", { style: { overflow: "auto", flex: 1, padding: "0 20px 24px" } }, h("div", { class: "mu", style: { padding: "16px 0" } }, "Loading…"));
  const tabs = h("div", { class: "subtabs", style: { margin: "0 20px" } });
  const scrim = h("div", { class: "scrim", style: { padding: 0 }, onclick: () => close() });
  const close = () => { scrim.remove(); drawer.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  const drawer = h("aside", { class: "drawer" },
    h("div", { class: "row", style: { padding: "16px 20px 4px" } }, h("h2", { style: { fontSize: "18px", margin: 0 } }, "Run header"), h("span", { class: "mu grow" }, "and log file"),
      h("button", { class: "ib", onclick: close }, icon("close"))), tabs, body);
  document.addEventListener("keydown", onKey);
  document.body.append(scrim, drawer);
  const info = await api(`/api/log-file?id=${enc(id)}`);
  let tab = "fields";

  // 2. Field rows, each with a copy button.
  const section = (title, sub, rows) => [h("div", { class: "row", style: { margin: "18px 0 6px" } }, h("span", { class: "lbl" }, title), h("span", { class: "fa", style: { fontSize: "12px" } }, sub)),
    rows.map(([k, v]) => h("div", { class: "row", style: { padding: "7px 0", borderBottom: "1px solid var(--ln)", flexWrap: "nowrap", alignItems: "flex-start" } },
      h("span", { class: "m mu", style: { width: "42%", flex: "none", wordBreak: "break-all" } }, k),
      h("span", { class: "m grow", style: { wordBreak: "break-all" } }, isNone(v) || v === "" ? h("span", { class: "nl" }, "not logged") : String(v)),
      copyButton(k, () => String(v ?? ""), "ib")))];
  const flat = (prefix, obj, out) => {
    Object.entries(obj || {}).forEach(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? flat(prefix + k + ".", v, out) : out.push([prefix + k, JSON.stringify(v)])));
    return out;
  };

  function draw() {
    const tab_ = (key, label) => h("button", { class: "st" + (tab === key ? " stOn" : ""), onclick: () => { tab = key; draw(); } }, label);
    fill(tabs, tab_("fields", "Fields"), tab_("raw", info.raw_header ? "Raw header and footer" : "Files read"));
    const hd = run.header, t = run.totals;
    if (tab === "fields") {
      const records = Object.entries(info.record_counts).map(([k, n]) => `${num(n)} ${k}`).join(" · ");
      fill(body, 
        ...section("Log file", "from the file system", [["path", info.path], ["size", isNone(info.size_bytes) ? "a folder of files" : `${(info.size_bytes / 1e6).toFixed(2)} MB`], ["format", info.format],
          ["records", records || "—"], ["complete", info.raw_header ? (info.complete ? "yes, run_end present" : "no run_end record") : "—"]]),
        ...section("Run", hd.source.startsWith("run log") ? "run_start record" : "pieced together", [["run_id", hd.run_id], ["task", hd.task], ["harness", hd.harness], ["model", hd.model], ["start", hd.started], ["content logged", hd.content_logged ? "yes (dev run)" : "no"]]),
        ...section("Settings and limits", "run_start record", flat("settings.", hd.settings, flat("limits.", hd.limits, []))),
        ...section("Outcome", "run_end and graded records", [["outcome", hd.outcome], ["end", hd.ended], ["model calls", run.calls.length], ["cost (sum of calls)", run.calls.length ? "$" + t.cost_usd.toFixed(6) : ""],
          ["cost report", run.cost_check ? `$${run.cost_check.report_usd} · ${run.cost_check.matches ? "matches" : "differs"} · ${run.cost_check.source}` : ""],
          ["score", run.grade ? run.grade.score : ""], ...Object.entries(run.grade ? run.grade.parts : {}).map(([k, v]) => ["score." + k, v])]),
        hd.notes.length ? h("div", { class: "fa", style: { marginTop: "12px" } }, "Pieced together: " + hd.notes.join("; ")) : null);
    } else if (info.raw_header) {
      const pretty = (line) => { try { return JSON.stringify(JSON.parse(line), null, 2); } catch { return line; } };
      fill(body, h("div", { class: "lbl", style: { margin: "16px 0 6px" } }, "First record"), h("pre", { class: "code", style: { padding: "10px", whiteSpace: "pre-wrap" } }, pretty(info.raw_header)),
        h("div", { class: "lbl", style: { margin: "16px 0 6px" } }, "Last records"), info.raw_footer.length ? info.raw_footer.map((l) => h("pre", { class: "code", style: { padding: "10px", whiteSpace: "pre-wrap" } }, pretty(l))) : h("div", { class: "nl" }, "no run_end record"));
    } else {
      fill(body, h("div", { class: "lbl", style: { margin: "16px 0 6px" } }, "Files this run was read from"), info.files_read.map((f) => h("div", { class: "m", style: { padding: "4px 0", wordBreak: "break-all" } }, f)));
    }
  }
  draw();
}
