// A run's page: its header and tabs (Overview, Calls, Tool calls, Flags, Compare). The run's numbers are loaded once
// and kept while you move between its tabs; each tab keeps its own scroll.
import { api, clock, copyButton, enc, fill, flagLimitQuery, h, shortId, when } from "./common.js";
import { topBar } from "./shell.js";
import { overviewTab } from "./overview.js";
import { callsTab } from "./calls.js";
import { toolsTab } from "./tools.js";
import { flagsTab } from "./flags.js";
import { compareTab } from "./compare.js";
import { exportDialog } from "./export.js";
import { runHeaderDrawer } from "./header.js";

let loaded = null;          // { key, run }: the run on screen, and the flag sizes it was computed with
const views = {};           // tab -> { el, update, scroll } for the run on screen

export async function getRun(id) {
  // A run's numbers, from memory when the same run and flag sizes were loaded already.
  const key = id + flagLimitQuery();
  if (!loaded || loaded.key !== key) {
    loaded = { key, run: await api(`/api/run?id=${enc(id)}${flagLimitQuery()}`) };
    for (const tab of Object.keys(views)) delete views[tab];
  }
  return loaded.run;
}

export function forgetRun() { loaded = null; }

export async function runPage(app, id, tab, seq, query) {
  // 1. The run, and whether this page is already showing it (then only the tab changes).
  const before = app.dataset.run === id ? app.dataset.tab : null;
  const run = await getRun(id);
  if (before && views[before]) views[before].scroll = window.scrollY;
  if (app.dataset.run === id && app.dataset.tab === tab && views[tab] && views[tab].update) {
    views[tab].update(seq, query);
    return;
  }

  // 2. The tab's view, made once per run and kept.
  if (!views[tab]) views[tab] = makeTab(run, id, tab, seq, query);
  if (views[tab].update) views[tab].update(seq, query);

  // 3. The page: top bar, header, tabs, the tab's view.
  app.dataset.run = id;
  app.dataset.tab = tab;
  fill(app, 
    topBar([h("a", { href: "#/" }, "Runs"), h("span", { class: "row", style: { gap: "4px" } }, h("span", { class: "m here" }, id.startsWith("kit:") ? shortId(id) : id), copyButton("run id", () => id, "ib"))]),
    runHeader(run, id), tabs(run, id, tab), views[tab].el);
  window.scrollTo(0, views[tab].scroll || 0);
}

function makeTab(run, id, tab, seq, query) {
  if (tab === "calls") return callsTab(run, id, seq);
  if (tab === "tools") return toolsTab(run, id);
  if (tab === "flags") return flagsTab(run, id);
  if (tab === "compare") return compareTab(run, id, query);
  return overviewTab(run, id);
}

function runHeader(run, id) {
  // Task, harness, status, start and end; the run header panel and export.
  const hd = run.header;
  const graded = run.grade && run.grade.score !== null;
  const status = !hd.source.startsWith("run log") ? (graded ? "Graded" : "Not graded") : !run.has_run_end ? "Cut short" : graded ? "Graded" : "Not graded";
  const colour = status === "Graded" ? "var(--gr)" : status === "Cut short" ? "var(--or)" : "var(--fa)";
  const partial = !hd.content_logged;
  const coverage = hd.source.startsWith("run log") ? (partial ? "numbers only · no content" : "") : "partial log · " + (run.calls.length ? "kit trajectory + call numbers" : "kit trajectory");
  return h("div", { class: "row", style: { padding: "16px 24px 6px", background: "var(--pn)", gap: "12px" } },
    h("h1", { style: { fontSize: "20px", margin: 0 } }, hd.task || "task not logged"),
    h("span", { class: "badge" }, hd.harness || "harness not logged"),
    h("span", { class: "row", style: { gap: "6px" } }, h("span", { class: "dot", style: { background: colour } }), status),
    coverage ? h("span", { class: "tag or" }, coverage) : null,
    h("span", { class: "m mu" }, hd.started ? `${when(hd.started)} → ${clock(hd.ended) || "not logged"}` : "start not logged"),
    h("div", { class: "grow" }),
    h("button", { class: "btn", onclick: () => runHeaderDrawer(run, id) }, hd.source.startsWith("run log") ? "Run header" : "Log file details"),
    h("button", { class: "btn", onclick: () => exportDialog(run, id, null) }, "Export run"));
}

function tabs(run, id, tab) {
  // Each tab with its count; Calls says "not logged" when the log has no model calls.
  const flagCount = run.flags.filter((f) => !f.not_logged && f.kind !== "where the money went").length;
  const link = (name, label, count, warn) => h("a", { class: "tab" + (tab === name ? " tabOn" : ""), href: `#/run/${enc(id)}/${name}` }, label,
    count === undefined ? null : h("span", { class: "cnt" + (warn ? " warn" : "") }, count));
  return h("nav", { class: "tabs" },
    link("overview", "Overview"), link("calls", "Calls", run.calls.length ? run.calls.length : "not logged"),
    link("tools", "Tool calls", run.tools.length), link("flags", "Flags", flagCount, flagCount > 0), link("compare", "Compare"));
}
