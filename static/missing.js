// The missing-data state: shown by Plan, Memory and Files when the run folder has no memory copy or scripts' folder
// (a submission build, an older run, a file opened on its own). Each page says what is missing, why, and what it
// would show; nothing is estimated.
import { enc, h, icon } from "./common.js";

export function missingState(run, id, data, focus) {
  // 1. Why, from the run data.
  const why = (data.missing[0] || "").split(": ").slice(1).join(": ") || "not in this run";
  const memory = !!data.memory_path, work = !!data.work_folder, folder = !!data.run_folder;
  const card = (key, title, available, missing, would, link) => h("div", { class: "card", style: { borderStyle: "dashed", outline: focus === key ? "2px solid var(--ac)" : "" } },
    h("div", { class: "cardhead" }, h("h3", {}, title), h("span", { class: "tag " + (available === "partly" ? "or" : "") , style: available === "not" ? { background: "var(--sk)", color: "var(--mu)" } : null },
      available === "partly" ? "partly available" : "not available")),
    row("Missing", missing), row("Why", why), row("Would show", would), link || null);
  const row = (label, text) => h("div", { class: "row", style: { flexWrap: "nowrap", alignItems: "flex-start", padding: "4px 0" } },
    h("span", { class: "lbl", style: { width: "110px", flex: "none", paddingTop: "2px" } }, label), h("span", {}, text));
  const linkBox = (text, href, label) => h("a", { class: "row m", href, style: { border: "1px solid var(--ln)", borderRadius: "6px", padding: "8px 10px", marginTop: "10px", textDecoration: "none" } },
    h("span", { class: "grow" }, text), h("span", {}, label));

  // 2. One card per page, partly available where the run log still holds something for it.
  const cards = [];
  if (!memory) {
    cards.push(card("plan", "Plan", run.calls.length ? "partly" : "not", "Plan items, statuses, approach and check results stored in memory.db.",
      "Snapshots, the plan check, the checklist and item detail.",
      run.calls.length ? linkBox(`call #${run.calls[0].seq} · ${run.calls[0].purpose || "first call"}`, `#/run/${enc(id)}/calls/${run.calls[0].seq}`, "open in Calls") : null));
    cards.push(card("tables", "Memory › Tables", "not", "The memory database copy.", "Every table and view with row counts, and the table browser."));
    cards.push(card("documents", "Memory › Documents", "not", "The list of input documents, extraction results and precedence.", "Input files with type, pages, extraction result and precedence."));
    cards.push(card("records", "Memory › Records", "not", "Requirements, facts, findings, decisions, calculations and their quote checks.", "Records by kind with source and quote check."));
    cards.push(card("activity", "Memory › Activity", run.tools.length ? "partly" : "not", "The actions and errors tables.", "Actions with outcomes and saved results; errors and how they were resolved.",
      run.tools.length ? linkBox(`${run.tools.length} tool calls in the run log`, `#/run/${enc(id)}/tools`, "open Tool calls") : null));
  }
  if (!work || !folder) {
    cards.push(card("files", "Files", folder ? "partly" : "not", folder ? "The scripts' folder copy (<run id>.work/)." : "The run folder: this log was opened on its own.",
      "The full run folder tree with previews.", folder ? linkBox("the run folder's other files", `#/run/${enc(id)}/files`, "open Files") : null));
  }

  // 3. The page.
  return h("div", { class: "page stack" },
    h("div", { class: "banner" }, icon("info", 16), h("div", {},
      h("div", { style: { fontWeight: 500 } }, `This run has ${memory ? "a memory copy" : "no memory copy"} and ${work ? "a scripts' folder copy" : "no scripts' folder copy"}`),
      h("div", { class: "mu" }, `${why[0].toUpperCase() + why.slice(1)}. The run log is here, so Overview, Calls, Tool calls, Flags and Compare work as usual. Nothing below is estimated or filled in.`))),
    h("div", { class: "lbl" }, "What each page shows for this run"),
    h("div", { class: "grid3" }, cards));
}
