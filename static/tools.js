// The Tool calls tab: by tool, the documents and pages read (and how often), and every tool call with its inputs and
// result sizes. A tool call's number opens its result in the full view.
import { compact, copyButton, dur, enc, fill, h, icon, isNone, notLogged, num, sortTable, tsv } from "./common.js";

const SHOWN_DOCUMENTS = 6;
const SORTS = { index: "Order", full: "Full result", returned: "Returned", time: "Time" };

export function toolsTab(run, id) {
  if (!run.tools.length) return { el: h("div", { class: "page" }, h("div", { class: "banner" }, icon("info", 16), "Tool calls: not logged in this run.")) };
  const state = { tool: "", text: "", clippedOnly: false, sort: "index", allDocs: false };

  // 1. By tool: count, full and returned characters, clipped results.
  const byTool = {};
  for (const t of run.tools) {
    const x = byTool[t.name] || (byTool[t.name] = { n: 0, full: 0, ret: 0, retLogged: false, clipped: 0 });
    x.n++; x.full += t.result_chars || 0; x.clipped += t.clipped ? 1 : 0;
    if (!isNone(t.returned_chars)) { x.ret += t.returned_chars; x.retLogged = true; }
  }
  const all = { n: run.tools.length, full: run.tools.reduce((s, t) => s + (t.result_chars || 0), 0),
    ret: run.tools.reduce((s, t) => s + (t.returned_chars || 0), 0), retLogged: run.tools.some((t) => !isNone(t.returned_chars)), clipped: run.tools.filter((t) => t.clipped).length };
  const side = h("div", { class: "sidenav" });
  const drawSide = () => fill(side, h("div", { class: "lbl", style: { padding: "0 10px 6px" } }, "By tool"),
    [["", "All tools", all], ...Object.entries(byTool).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => [k, k, v])].map(([key, label, v]) =>
      h("button", { class: "sideitem" + (state.tool === key ? " sideOn" : ""), style: { display: "block" }, onclick: () => { state.tool = key; drawSide(); drawTools(); } },
        h("div", { class: "row", style: { flexWrap: "nowrap" } }, h("span", { class: "m grow ell" }, label), h("span", { class: "m" }, v.n)),
        h("div", { class: "fa", style: { fontSize: "12px" } }, `${compact(v.full)} ch full · ${v.retLogged ? compact(v.ret) + " ch returned" : "returned not logged"}${v.clipped ? ` · ${v.clipped} clipped` : ""}`))));

  // 2. Documents and pages read.
  const docsHolder = h("div");
  const drawDocs = () => {
    const docs = state.allDocs ? run.documents : run.documents.slice(0, SHOWN_DOCUMENTS);
    const repeated = run.documents.filter((d) => d.times > 1).length;
    fill(docsHolder, 
      h("div", { class: "cardhead", style: { padding: "14px 16px 0" } }, h("h3", {}, "Documents and pages read"),
        h("span", { class: "mu" }, `${run.documents.length} distinct · `, h("span", { class: "or" }, repeated), " read more than once"), h("div", { class: "grow" }),
        copyButton("Copy table", () => tsv([["document", "pages", "reads", "returned each", "calls", "tool calls"], ...run.documents.map((d) => [d.document, d.pages, d.times, d.returned_chars, d.calls.join(" "), d.tools.join(" ")])]))),
      h("div", { class: "tablewrap" }, sortTable([
        { label: "Document", key: "document", render: (d) => h("span", { class: "m", style: { wordBreak: "break-all" } }, d.document) },
        { label: "Pages", key: "pages", render: (d) => h("span", { class: "m" }, d.pages || "—") },
        { label: "Reads", key: "times", num: true, render: (d) => h("span", { class: d.times > 1 ? "or" : "" }, d.times + "×") },
        { label: "Returned each", key: "returned_chars", num: true, render: (d) => isNone(d.returned_chars) ? notLogged() : num(d.returned_chars) + " ch" },
        { label: "Requested in calls", render: (d) => d.calls.length ? h("span", { class: "row", style: { gap: "4px" } }, d.calls.slice(0, 12).map((s) => h("a", { class: "cl", href: `#/run/${enc(id)}/calls/${s}` }, "#" + s)))
          : h("span", { class: "row", style: { gap: "4px" } }, h("span", { class: "fa" }, "calls not logged · tool calls "), d.tools.slice(0, 10).map((i) => h("a", { class: "cl", href: `#/full/${enc(id)}/-/tool:${i}`, target: "_blank" }, i))) },
      ], docs, { onRow: (tr, d) => { if (d.times > 1) tr.classList.add("warm"); } })),
      run.documents.length > SHOWN_DOCUMENTS ? h("div", { class: "row mu", style: { padding: "10px 16px" } }, "Sorted by reads, then name ·",
        h("button", { class: "chip", onclick: () => { state.allDocs = !state.allDocs; drawDocs(); } }, state.allDocs ? "Show fewer" : `Show all ${run.documents.length}`)) : null,
      run.documents.length ? null : h("div", { class: "mu", style: { padding: "0 16px 14px" } }, "No document paths named in the tool calls' inputs."));
  };

  // 3. Every tool call.
  const toolsHolder = h("div", { class: "tablewrap" });
  const countLine = h("span", { class: "mu" });
  const clippingLogged = run.tools.some((t) => !isNone(t.clipped));
  const clippedChip = h("button", { class: "chip", disabled: !clippingLogged, title: clippingLogged ? "" : "clipping is not logged in this run", onclick: () => { state.clippedOnly = !state.clippedOnly; clippedChip.classList.toggle("chipOn", state.clippedOnly); drawTools(); } }, "Only clipped ", h("span", { class: "m fa" }, clippingLogged ? all.clipped : "n/l"));
  const drawTools = () => {
    const want = state.text.toLowerCase();
    const list = run.tools.filter((t) => (!state.tool || t.name === state.tool) && (!state.clippedOnly || t.clipped) &&
      (!want || (t.name + " " + JSON.stringify(t.arguments)).toLowerCase().includes(want)));
    countLine.textContent = `${list.length} of ${run.tools.length}`;
    const key = { index: "index", full: "result_chars", returned: "returned_chars", time: "duration_s" }[state.sort];
    fill(toolsHolder, sortTable([
      { label: "#", key: "index", num: true, render: (t) => h("a", { class: "m", href: `#/full/${enc(id)}/-/tool:${t.index}`, target: "_blank", title: "Open the result in full view" }, t.index) },
      { label: run.tools.some((t) => t.call_seq) ? "Call" : "Step", key: "call_seq", render: (t) => t.call_seq ? h("a", { class: "m", href: `#/run/${enc(id)}/calls/${t.call_seq}` }, "#" + t.call_seq) : isNone(t.step) ? notLogged() : h("span", { class: "m fa" }, "step " + t.step) },
      { label: "Tool", key: "name", render: (t) => h("span", { class: "m", style: { fontWeight: 500 } }, t.name) },
      { label: "Inputs", render: (t) => isNone(t.arguments) ? notLogged() : h("span", { class: "m mu", style: { display: "block", maxWidth: "520px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, title: JSON.stringify(t.arguments) }, inputsText(t.arguments)) },
      { label: "Full result", key: "result_chars", num: true, render: (t) => num(t.result_chars) },
      { label: "Returned to model", key: "returned_chars", num: true, render: (t) => isNone(t.returned_chars) ? notLogged() : h("span", { class: t.clipped ? "or" : "" }, num(t.returned_chars)) },
      { label: "Time", key: "duration_s", num: true, render: (t) => dur(t.duration_s) },
    ], list, { sortKey: key, asc: state.sort === "index" }));
  };
  const filter = h("input", { class: "fld", style: { width: "260px" }, placeholder: "Filter inputs, e.g. spec.pdf", oninput: (e) => { state.text = e.target.value; drawTools(); } });
  const sortSelect = h("select", { class: "fld", onchange: (e) => { state.sort = e.target.value; drawTools(); } }, Object.entries(SORTS).map(([k, v]) => h("option", { value: k }, v)));

  drawSide(); drawDocs(); drawTools();
  return { el: h("div", { class: "page side" }, side, h("div", { class: "stack" },
    h("div", { class: "card", style: { padding: 0 } }, docsHolder),
    h("div", { class: "card", style: { padding: 0 } },
      h("div", { class: "row", style: { padding: "12px 16px" } }, h("h3", { style: { margin: 0, fontSize: "14px" } }, "Tool calls"), countLine, filter, clippedChip, h("div", { class: "grow" }),
        h("span", { class: "lbl" }, "Sort"), sortSelect,
        copyButton("Copy table", () => tsv([["#", "call", "tool", "inputs", "full result", "returned", "seconds"], ...run.tools.map((t) => [t.index, t.call_seq ?? "", t.name, JSON.stringify(t.arguments), t.result_chars, t.returned_chars, t.duration_s])]))),
      toolsHolder))) };
}

function inputsText(args) {
  // key=value pairs on one line.
  if (!args || typeof args !== "object") return String(args);
  return Object.entries(args).map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`).join("  ").slice(0, 400);
}
