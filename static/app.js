// Run log viewer: the page. Every logged text is put in the page as text (textContent), never as HTML.
"use strict";

const page = document.getElementById("page");
const PREVIEW_LINES = 6;      // lines a message or result shows before "more"
const MORE_STEP = 4;          // each "more" shows this many times as many lines

// ---------------------------------------------------------------------------------------------- helpers
function h(tag, attrs, ...children) {
  // Builds an element; children are elements or text (set as text, never as HTML).
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "onclick" || k === "oninput" || k === "onchange") el[k] = v;
    else if (v !== undefined && v !== null && v !== false) el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}
const api = (path) => fetch(path).then((r) => r.json());
const num = (n) => (n === null || n === undefined ? "–" : Number(n).toLocaleString());
const usd = (n, d = 2) => (n === null || n === undefined ? "–" : "$" + Number(n).toFixed(d));
const pct = (n) => (n === null || n === undefined ? "–" : Math.round(100 * n) + "%");
const secs = (n) => (n === null || n === undefined ? "–" : n < 120 ? n.toFixed(1) + " s" : (n / 60).toFixed(1) + " min");
const tok = (chars) => "≈" + num(Math.round(chars / 4)) + " tokens";
const enc = encodeURIComponent;
const copy = (text) => navigator.clipboard.writeText(text);
const copyButton = (label, getText) => h("button", { onclick: () => copy(getText()) }, label);
const missing = (list) => (list || []).map((m) => h("div", { class: "missing" }, "Missing: " + m));

function tableText(table) {
  // A table as tab-separated text, for pasting into a spreadsheet.
  return [...table.rows].map((r) => [...r.cells].map((c) => c.innerText.replace(/\s+/g, " ").trim()).join("\t")).join("\n");
}

function sortableTable(columns, rows, onRow) {
  // columns: [label, key, kind ("num" or ""), render(row)]; clicking a header sorts by it.
  let sortKey = null, asc = true;
  const table = h("table");
  const draw = () => {
    const sorted = [...rows];
    if (sortKey) sorted.sort((a, b) => ((a[sortKey] ?? -Infinity) > (b[sortKey] ?? -Infinity) ? 1 : -1) * (asc ? 1 : -1));
    table.replaceChildren(
      h("thead", {}, h("tr", {}, columns.map(([label, key, kind]) => h("th", {
        class: "sort " + (kind || ""), onclick: () => { asc = sortKey === key ? !asc : true; sortKey = key; draw(); },
      }, label + (sortKey === key ? (asc ? " ▲" : " ▼") : ""))))),
      h("tbody", {}, sorted.map((row) => {
        const tr = h("tr", {}, columns.map(([, key, kind, render]) => h("td", { class: kind || "" }, render ? render(row) : row[key])));
        if (onRow) onRow(tr, row);
        return tr;
      })));
  };
  draw();
  return table;
}

function clipped(text, title) {
  // A long text: its first lines, "more" in steps, "open full" with line numbers and search, and copy.
  const lines = text.split("\n");
  let shown = PREVIEW_LINES;
  const pre = h("pre");
  const more = h("button", {}, "");
  const draw = () => {
    pre.textContent = lines.slice(0, shown).join("\n");
    more.hidden = shown >= lines.length;
    more.textContent = `more (${num(lines.length - shown)} lines left)`;
  };
  more.onclick = () => { shown *= MORE_STEP; draw(); };
  draw();
  return h("div", {}, pre, h("div", { class: "row" }, more,
    h("button", { onclick: () => openFull(title, text) }, "open full"), copyButton("copy", () => text)));
}

function openFull(title, text) {
  // The full text in its own view, with line numbers and search.
  const box = document.getElementById("full"), list = document.getElementById("full-lines");
  const search = document.getElementById("full-search"), hits = document.getElementById("full-hits");
  document.getElementById("full-title").textContent = title;
  list.replaceChildren(...text.split("\n").map((l) => h("li", {}, l)));
  search.value = ""; hits.textContent = "";
  search.oninput = () => {
    const q = search.value.toLowerCase();
    let first = null, count = 0;
    for (const li of list.children) {
      const hit = q && li.textContent.toLowerCase().includes(q);
      li.classList.toggle("hit", !!hit);
      if (hit) { count++; first = first || li; }
    }
    hits.textContent = q ? `${count} lines` : "";
    if (first) first.scrollIntoView({ block: "center" });
  };
  document.getElementById("full-copy").onclick = () => copy(text);
  document.getElementById("full-close").onclick = () => { box.hidden = true; };
  box.hidden = false;
}

function chart(title, points, key, format) {
  // A line over the calls, with dashed lines where the conversation was cut or summarised and dots where files were written.
  const W = 600, H = 150, P = 34;
  const vals = points.map((p) => p[key]).filter((v) => v !== null && v !== undefined);
  const max = Math.max(...vals, 0) || 1, n = Math.max(points.length - 1, 1);
  const x = (i) => P + (i * (W - P - 8)) / n, y = (v) => H - 18 - (v / max) * (H - 30);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "chart");
  const add = (tag, attrs, text) => {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (text !== undefined) el.textContent = text;
    svg.append(el);
  };
  add("line", { x1: P, y1: H - 18, x2: W - 8, y2: H - 18, class: "axis" });
  add("text", { x: 2, y: 12 }, format(max));
  add("text", { x: 2, y: H - 20 }, format(0));
  add("text", { x: P, y: H - 4 }, "call 1");
  add("text", { x: W - 60, y: H - 4 }, `call ${points.length}`);
  points.forEach((p, i) => { if (p.fold) add("line", { x1: x(i), y1: 8, x2: x(i), y2: H - 18, class: "fold" }); });
  const path = points.map((p, i) => (p[key] === null || p[key] === undefined ? null : `${x(i)},${y(p[key])}`)).filter(Boolean);
  add("polyline", { points: path.join(" "), class: "line" });
  points.forEach((p, i) => { if (p.files_written.length) add("circle", { cx: x(i), cy: H - 18, r: 3, class: "wrote" }); });
  return h("div", {}, h("div", { class: "muted" }, title), svg);
}

function charts(series) {
  return h("div", {},
    h("div", { class: "legend muted" }, h("span", {}, "dashed: conversation cut or summarised"), h("span", {}, "dot: file written by a write tool")),
    h("div", { class: "cols" },
      chart("Conversation size (input tokens per call)", series, "input_tokens", (v) => num(Math.round(v))),
      chart("Cumulative cost", series, "cost_cum", (v) => usd(v)),
      chart("Cached share of input", series, "cached_share", (v) => pct(v))));
}

// ---------------------------------------------------------------------------------------------- run list
async function runsPage() {
  const rows = await api("/api/runs");
  const picked = new Set();
  const filters = { text: "", task: "", harness: "", from: "", to: "" };
  const holder = h("div");
  const pickInfo = h("span", { class: "muted" }, "Pick two runs to compare.");
  const compareBtn = h("button", { onclick: () => { const [a, b] = [...picked]; location.hash = `#/compare/${enc(a)}/${enc(b)}`; } }, "Compare the two");
  compareBtn.disabled = true;

  const draw = () => {
    // Filter by search, task, version and date range.
    const shown = rows.filter((r) =>
      (!filters.text || (r.run_id + " " + r.task + " " + r.path).toLowerCase().includes(filters.text.toLowerCase())) &&
      (!filters.task || r.task === filters.task) && (!filters.harness || r.harness === filters.harness) &&
      (!filters.from || r.started >= filters.from) && (!filters.to || r.started.slice(0, 10) <= filters.to));
    const table = sortableTable([
      ["", "pick", "", (r) => h("input", { type: "checkbox", checked: picked.has(r.run_id) ? "" : null, onchange: (e) => {
        e.target.checked ? picked.add(r.run_id) : picked.delete(r.run_id);
        compareBtn.disabled = picked.size !== 2;
        pickInfo.textContent = `${picked.size} picked`;
      } })],
      ["Started", "started", "", (r) => r.started ? r.started.replace("T", " ").slice(0, 19) : "–"],
      ["Task", "task"], ["Harness", "harness"],
      ["Score", "score", "num", (r) => (r.score === null ? "–" : r.score.toFixed(3))],
      ["Cost", "cost_usd", "num", (r) => usd(r.cost_usd)], ["Calls", "calls", "num"],
      ["Status", "status"], ["Source", "source"],
      ["Run", "run_id", "", (r) => h("a", { href: `#/run/${enc(r.run_id)}`, title: r.path }, r.run_id.length > 40 ? "…" + r.run_id.slice(-38) : r.run_id)],
    ], shown);
    holder.replaceChildren(h("div", { class: "muted" }, `${shown.length} of ${rows.length} runs`), table);
  };

  const options = (key) => ["", ...new Set(rows.map((r) => r[key]))].map((v) => h("option", { value: v }, v || `all`));
  const setter = (key) => (e) => { filters[key] = e.target.value; draw(); };
  draw();
  page.replaceChildren(
    h("h1", {}, "Runs"),
    h("section", {},
      h("div", { class: "row" },
        h("input", { type: "search", placeholder: "Search run id or task", oninput: setter("text") }),
        h("label", {}, "Task ", h("select", { onchange: setter("task") }, options("task"))),
        h("label", {}, "Version ", h("select", { onchange: setter("harness") }, options("harness"))),
        h("label", {}, "From ", h("input", { type: "date", onchange: setter("from") })),
        h("label", {}, "To ", h("input", { type: "date", onchange: setter("to") })),
        compareBtn, pickInfo),
      holder),
    h("section", {}, h("h2", {}, "Open a single log file"), dropZone()));
}

function dropZone() {
  // A trace or counts log, picked or dropped; it is read into the viewer's memory only.
  const input = h("input", { type: "file", accept: ".jsonl,.json,.log,.txt" });
  const zone = h("div", { class: "drop" }, "Drop a log file here, or pick one: ", input);
  const open = async (file) => {
    const text = await file.text();
    const r = await fetch(`/api/open?name=${enc(file.name)}`, { method: "POST", body: text }).then((x) => x.json());
    location.hash = `#/run/${enc(r.run_id)}`;
  };
  input.onchange = () => input.files[0] && open(input.files[0]);
  zone.ondragover = (e) => { e.preventDefault(); zone.classList.add("over"); };
  zone.ondragleave = () => zone.classList.remove("over");
  zone.ondrop = (e) => { e.preventDefault(); zone.classList.remove("over"); e.dataTransfer.files[0] && open(e.dataTransfer.files[0]); };
  return zone;
}

// ---------------------------------------------------------------------------------------------- run page
function summaryBlock(run) {
  // The run's header, totals by role, grade and what is missing.
  const hd = run.header, t = run.totals;
  const roleRow = (r) => h("tr", {}, h("td", {}, r.role), h("td", { class: "num" }, num(r.calls)), h("td", { class: "num" }, num(r.refused)),
    h("td", { class: "num" }, num(r.input_tokens)), h("td", { class: "num" }, pct(r.input_tokens ? r.cached_tokens / r.input_tokens : null)),
    h("td", { class: "num" }, num(r.output_tokens)), h("td", { class: "num" }, num(r.thinking_tokens)),
    h("td", { class: "num" }, usd(r.cost_usd, 4)), h("td", { class: "num" }, secs(r.seconds)));
  const totalsTable = h("table", {},
    h("tr", {}, ["Role", "Calls", "Refused", "Tokens in", "Cached", "Out", "Thinking", "Cost", "Time"].map((c, i) => h("th", { class: i ? "num" : "" }, c))),
    run.roles.map(roleRow), roleRow({ ...t, role: "total" }));
  const grade = run.grade
    ? h("div", {}, h("strong", {}, "Score: ", run.grade.score === null ? "–" : run.grade.score.toFixed(4)), " ",
        h("span", { class: "muted" }, Object.entries(run.grade.parts).map(([k, v]) => `${k} ${+v.toFixed(4)}`).join(" · ")))
    : h("div", { class: "muted" }, "Not graded (no grade found next to this run).");
  const split = run.cost_split
    ? h("div", { class: "muted" }, "Cost by token type: " + Object.entries(run.cost_split).map(([k, v]) => `${k} ${usd(v)}`).join(" · "))
    : h("div", { class: "muted" }, "Cost by token type: prices not logged.");
  return h("div", {},
    h("div", { class: "muted" }, `${hd.task || "task not logged"} · ${hd.harness || "harness not logged"} · ${hd.model || "model not logged"} · started ${hd.started || "–"} · ${hd.outcome || "no end record"}`),
    h("div", { class: "muted" }, "Run id: " + hd.run_id + " · " + hd.path),
    missing(run.missing), grade, split, totalsTable, copyButton("copy table", () => tableText(totalsTable)));
}

async function runPage(id, limits) {
  const q = Object.entries(limits || {}).map(([k, v]) => `&${k}=${enc(v)}`).join("");
  const run = await api(`/api/run?id=${enc(id)}${q}`);
  if (run.error) { page.replaceChildren(h("p", { class: "missing" }, run.error)); return; }
  const picked = [];

  // The call list: filter by role or purpose, sort by any column, pick two to compare.
  const filter = { role: "", text: "" };
  const callsHolder = h("div");
  const compareCalls = h("button", { onclick: () => { location.hash = `#/compare-calls/${enc(id)}/${picked[0]}/${enc(id)}/${picked[1]}`; } }, "Compare the two calls");
  compareCalls.disabled = true;
  const drawCalls = () => {
    const shown = run.calls.filter((c) => (!filter.role || c.role === filter.role) && (!filter.text || c.purpose.toLowerCase().includes(filter.text.toLowerCase())));
    const table = sortableTable([
      ["", "pick", "", (c) => h("input", { type: "checkbox", onchange: (e) => {
        if (e.target.checked) picked.push(c.seq); else picked.splice(picked.indexOf(c.seq), 1);
        compareCalls.disabled = picked.length !== 2;
      } })],
      ["#", "seq", "num", (c) => h("a", { href: `#/call/${enc(id)}/${c.seq}` }, c.seq)],
      ["Role", "role"], ["Purpose", "purpose"],
      ["Start", "start_time", "", (c) => (c.start_time || c.end_time || "–").replace("T", " ").slice(0, 19)],
      ["Duration", "duration_s", "num", (c) => secs(c.duration_s)],
      ["In", "input_tokens", "num", (c) => num(c.input_tokens)],
      ["Cached", "cached_tokens", "num", (c) => pct(c.input_tokens ? c.cached_tokens / c.input_tokens : null)],
      ["Out", "output_tokens", "num", (c) => num(c.output_tokens)],
      ["Thinking", "thinking_tokens", "num", (c) => num(c.thinking_tokens)],
      ["Cost", "cost_usd", "num", (c) => usd(c.cost_usd, 4)],
      ["Outcome", "outcome", "", (c) => [c.outcome, c.fold_before ? h("span", { class: "badge warn" }, "after cut") : null, c.is_summary ? h("span", { class: "badge warn" }, "summary") : null]],
    ], shown);
    callsHolder.replaceChildren(table, copyButton("copy table", () => tableText(table)));
  };
  drawCalls();

  // The flags, with the sizes they use; changing a size computes them again.
  const limitInputs = Object.entries(run.flag_limits).map(([k, v]) => h("label", {}, k.replaceAll("_", " ") + " ", h("input", { type: "number", value: v, "data-key": k, style: "width:110px" })));
  const flagList = h("div", {}, run.flags.map((f) => h("div", { class: "flag" }, h("span", { class: "kind" }, f.kind), f.text,
    f.calls.length ? h("span", { class: "muted" }, " · calls ", f.calls.slice(0, 25).map((s) => [h("a", { href: `#/call/${enc(id)}/${s}` }, "#" + s), " "]), f.calls.length > 25 ? `(+${f.calls.length - 25})` : "") : null,
    f.tools.length ? h("span", { class: "muted" }, " · tool calls ", f.tools.slice(0, 25).map((i) => [h("a", { href: `#tool-${i}` }, i), " "])) : null)));

  // The tool calls and the documents they read.
  const toolTable = sortableTable([
    ["#", "index", "num", (t) => h("a", { id: `tool-${t.index}`, href: "javascript:void 0", onclick: () => showTool(id, t) }, t.index)],
    ["Call", "call_seq", "num", (t) => (t.call_seq ? h("a", { href: `#/call/${enc(id)}/${t.call_seq}` }, t.call_seq) : "not logged")],
    ["Tool", "name"], ["Inputs", "arguments", "", (t) => JSON.stringify(t.arguments).slice(0, 140)],
    ["Result", "result_chars", "num", (t) => num(t.result_chars)],
    ["Returned", "returned_chars", "num", (t) => (t.returned_chars === null ? "not logged" : num(t.returned_chars))],
    ["", "clipped", "", (t) => (t.clipped ? h("span", { class: "badge warn" }, "clipped") : "")],
  ], run.tools);
  const docTable = sortableTable([["Document", "document"], ["Pages", "pages"], ["Times read", "times", "num"],
    ["Tool calls", "tools", "", (d) => d.tools.slice(0, 20).map((i) => [h("a", { href: `#tool-${i}` }, i), " "])]], run.documents);

  page.replaceChildren(
    h("h1", {}, "Run ", h("span", { class: "muted" }, run.header.task)),
    h("div", { class: "row" }, h("a", { href: `/api/export-run?id=${enc(id)}` }, "Export the run")),
    h("section", {}, summaryBlock(run)),
    h("section", {}, h("h2", {}, "Over the run"), run.series.length ? charts(run.series) : h("div", { class: "missing" }, "No model calls logged.")),
    h("section", {}, h("h2", {}, "Flags"), h("div", { class: "row" }, limitInputs,
      h("button", { onclick: () => runPage(id, Object.fromEntries([...document.querySelectorAll("[data-key]")].map((i) => [i.dataset.key, i.value]))) }, "Recompute")), flagList),
    h("section", {}, h("h2", {}, `Model calls (${run.calls.length})`),
      h("div", { class: "row" },
        h("select", { onchange: (e) => { filter.role = e.target.value; drawCalls(); } }, ["", ...new Set(run.calls.map((c) => c.role))].map((r) => h("option", { value: r }, r || "all roles"))),
        h("input", { type: "search", placeholder: "Filter by purpose", oninput: (e) => { filter.text = e.target.value; drawCalls(); } }),
        compareCalls),
      callsHolder),
    h("section", {}, h("h2", {}, `Tool calls (${run.tools.length})`), h("div", { id: "tool-view" }), toolTable, copyButton("copy table", () => tableText(toolTable))),
    h("section", {}, h("h2", {}, "Documents read"), h("div", { class: "muted" }, "Paths named in the tool calls' inputs; pages where an input names them."), docTable));
}

async function showTool(id, tool) {
  // One tool call's result, loaded only when opened.
  const r = await api(`/api/tool?id=${enc(id)}&index=${tool.index}`);
  const view = document.getElementById("tool-view");
  view.replaceChildren(h("div", { class: "msg" }, h("div", { class: "msg-head" }, h("strong", {}, `Tool call ${tool.index}: ${tool.name}`),
    h("span", { class: "muted grow" }, `${r.what} · ${num(r.text.length)} chars · ${tok(r.text.length)}`)),
    h("pre", {}, JSON.stringify(tool.arguments, null, 1)), clipped(r.text, `Tool call ${tool.index} result`)));
  view.scrollIntoView({ block: "start" });
}

// ---------------------------------------------------------------------------------------------- call page
async function callPage(id, seq) {
  const r = await api(`/api/call?id=${enc(id)}&seq=${seq}`);
  if (r.error) { page.replaceChildren(h("p", { class: "missing" }, r.error)); return; }
  const c = r.call;
  const clippedIds = new Set(r.tool_uses.filter((t) => t.clipped).map((t) => t.message_id));

  // 1. The numbers and the checks on the rebuilt request.
  const check = r.request_matches_sent === true ? h("span", { class: "badge good" }, "rebuilt request = sent, character for character")
    : r.request_matches_sent === false ? h("span", { class: "badge bad" }, "rebuilt request differs from what was sent") : null;
  const size = r.size_check ? h("div", { class: "muted" }, `Messages: ${num(r.size_check.chars)} chars (${tok(r.size_check.chars)}) · logged input ${num(r.size_check.logged_input_tokens)} tokens · ${r.size_check.chars_per_logged_token ? r.size_check.chars_per_logged_token.toFixed(2) : "–"} chars per logged token`) : null;
  const numbers = h("div", {},
    h("div", {}, `${c.role} · ${c.purpose} · ${c.outcome}`, c.fold_before ? h("span", { class: "badge warn" }, c.fold_before) : null, check),
    h("div", { class: "muted" }, `call id ${c.call_id || "not logged"} · start ${c.start_time || "–"} · ${secs(c.duration_s)} · retries ${num(c.retries)}`),
    h("div", {}, `In ${num(c.input_tokens)} (cached ${num(c.cached_tokens)}, ${pct(c.input_tokens ? c.cached_tokens / c.input_tokens : null)}) · out ${num(c.output_tokens)} (thinking ${num(c.thinking_tokens)}) · ${usd(c.cost_usd, 4)}`),
    c.raw_usage ? h("div", { class: "muted" }, "Raw usage: " + JSON.stringify(c.raw_usage)) : null, size, missing(r.missing));

  // 2. The messages sent: repeats of the previous call folded into one line, the rest clipped until opened.
  const msgs = h("div");
  const list = r.messages || [];
  let i = 0;
  while (i < list.length) {
    const m = list[i];
    if (m.same_as_call) {
      let j = i;
      while (j < list.length && list[j].same_as_call === m.same_as_call) j++;
      const group = list.slice(i, j), chars = group.reduce((s, x) => s + x.chars, 0);
      const holder = h("div");
      const line = h("div", { class: "folded", onclick: () => { line.remove(); holder.append(...group.map(messageCard)); } },
        `Messages ${group[0].index}–${group[group.length - 1].index}: same as call ${m.same_as_call} · ${num(chars)} chars · ${tok(chars)} (click to show)`);
      msgs.append(line, holder);
      i = j;
    } else {
      msgs.append(messageCard(m));
      i++;
    }
  }
  function messageCard(m) {
    return h("div", { class: "msg" },
      h("div", { class: "msg-head" }, h("strong", {}, `#${m.index} ${m.role}`),
        h("span", { class: "muted grow" }, `${num(m.chars)} chars · ${tok(m.chars)}`),
        clippedIds.has(m.message_id) ? h("span", { class: "badge warn" }, "clipped before the model saw it") : null,
        copyButton("copy original", () => JSON.stringify(m.original))),
      clipped(m.text, `Call ${c.seq}, message ${m.index} (${m.role})`));
  }

  // 3. The reply and the tool calls it asked for.
  const reply = c.reply ? h("div", {},
    h("div", { class: "muted" }, `finish reason: ${c.reply.finish_reason || "–"}`),
    c.reply.text ? clipped(c.reply.text, `Call ${c.seq} reply`) : h("div", { class: "muted" }, "(no text)"),
    (c.reply.tool_calls || []).map((t) => h("pre", {}, `[tool call ${t.name}] ${JSON.stringify(t.arguments)}`)),
    copyButton("copy reply", () => JSON.stringify(c.reply))) : h("div", { class: "missing" }, "Reply not logged.");
  const tools = r.tool_uses.map((t) => h("div", { class: "msg" },
    h("div", { class: "msg-head" }, h("strong", {}, `Tool call ${t.index}: ${t.name}`),
      h("span", { class: "muted grow" }, `full result ${num(t.result_chars)} chars · returned ${num(t.returned_chars)} chars · ${secs(t.duration_s)}`),
      t.clipped ? h("span", { class: "badge warn" }, "clipped") : null),
    h("pre", {}, JSON.stringify(t.arguments, null, 1)), clipped(t.returned_text, `Tool call ${t.index} result`)));

  page.replaceChildren(
    h("h1", {}, `Call #${c.seq}`),
    h("div", { class: "row" },
      h("a", { href: `#/run/${enc(id)}` }, "← run"),
      c.seq > 1 ? h("a", { href: `#/call/${enc(id)}/${c.seq - 1}` }, "previous call") : null,
      h("a", { href: `#/call/${enc(id)}/${c.seq + 1}` }, "next call"),
      c.seq > 1 ? h("a", { href: `#/compare-calls/${enc(id)}/${c.seq - 1}/${enc(id)}/${c.seq}` }, "compare with the previous call") : null,
      h("a", { href: `/api/export-call?id=${enc(id)}&seq=${c.seq}` }, "export this call"),
      r.messages ? copyButton("copy whole request", () => JSON.stringify(r.messages.map((m) => m.original))) : null),
    h("section", {}, numbers),
    h("section", {}, h("h2", {}, `Sent: ${list.length} messages`), msgs,
      r.tools_offered && r.tools_offered.length ? h("details", {}, h("summary", {}, `Tools offered (${r.tools_offered.length})`), h("pre", {}, JSON.stringify(r.tools_offered, null, 1))) : null),
    h("section", {}, h("h2", {}, "Reply"), reply),
    h("section", {}, h("h2", {}, `Tool calls run (${tools.length})`), tools.length ? tools : h("div", { class: "muted" }, "None logged for this call.")));
}

// ---------------------------------------------------------------------------------------------- compare
async function compareRunsPage(a, b) {
  const [ra, rb] = await Promise.all([api(`/api/run?id=${enc(a)}`), api(`/api/run?id=${enc(b)}`)]);
  const side = (run, id) => h("section", {}, h("h2", {}, h("a", { href: `#/run/${enc(id)}` }, run.header.task || id)),
    summaryBlock(run), run.series.length ? charts(run.series) : h("div", { class: "missing" }, "No model calls logged."));
  page.replaceChildren(h("h1", {}, "Compare runs"), h("div", { class: "cols" }, side(ra, a), side(rb, b)));
}

function diffTable(diff) {
  // Two texts side by side: changed lines highlighted, added and removed lines marked.
  return h("table", { class: "diff" }, diff.lines.map(([op, l, r]) => h("tr", { class: op }, h("td", {}, l), h("td", { class: "r" }, r))));
}

async function compareCallsPage(a, sa, b, sb) {
  const r = await api(`/api/compare-calls?a=${enc(a)}&sa=${sa}&b=${enc(b)}&sb=${sb}`);
  const row = (label, key, f) => h("tr", {}, h("td", {}, label), h("td", { class: "num" }, f(r.a[key])), h("td", { class: "num" }, f(r.b[key])),
    h("td", { class: "num" }, r.a[key] === null || r.b[key] === null ? "–" : f(r.b[key] - r.a[key])));
  const numbers = h("table", {}, h("tr", {}, h("th", {}, ""), h("th", { class: "num" }, `call #${sa}`), h("th", { class: "num" }, `call #${sb}`), h("th", { class: "num" }, "difference")),
    row("Tokens in", "input_tokens", num), row("Cached share", "cached_share", pct), row("Tokens out", "output_tokens", num),
    row("Cost", "cost_usd", (v) => usd(v, 4)), row("Time", "duration_s", secs));
  const messages = (r.messages || []).map((m) => m.state === "same"
    ? h("div", { class: "folded" }, `#${m.index} ${m.role_a}: identical (${num(m.chars)} chars)`)
    : h("div", { class: "msg" }, h("div", { class: "msg-head" }, h("strong", {}, `#${m.index} ${m.role_a || "–"} → ${m.role_b || "–"}`), h("span", { class: "badge warn" }, m.state)), diffTable(m.diff)));
  page.replaceChildren(h("h1", {}, "Compare calls"),
    h("div", { class: "row" }, h("a", { href: `#/call/${enc(a)}/${sa}` }, `call #${sa}`), h("a", { href: `#/call/${enc(b)}/${sb}` }, `call #${sb}`)),
    h("section", {}, numbers, r.shared_opening_chars !== undefined
      ? h("div", {}, `Shared opening: ${num(r.shared_opening_chars)} chars (${tok(r.shared_opening_chars)}): identical from the start, the part a cache can reuse.`)
      : h("div", { class: "missing" }, r.missing)),
    h("section", {}, h("h2", {}, "Messages, one to one"), messages));
}

function freeComparePage() {
  // Any two texts, pasted.
  const left = h("textarea", { placeholder: "First text" }), right = h("textarea", { placeholder: "Second text" });
  const out = h("div");
  const run = async () => {
    const d = await fetch("/api/diff", { method: "POST", body: JSON.stringify({ left: left.value, right: right.value }) }).then((x) => x.json());
    const changed = d.lines.filter((l) => l[0] !== "same").length;
    out.replaceChildren(h("div", { class: "muted" }, `Shared opening: ${num(d.shared_opening_chars)} chars · ${changed} lines differ`), diffTable(d));
  };
  page.replaceChildren(h("h1", {}, "Free compare"), h("section", {}, h("div", { class: "cols" }, left, right),
    h("div", { class: "row" }, h("button", { onclick: run }, "Compare")), out));
}

// ---------------------------------------------------------------------------------------------- routing
function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  window.scrollTo(0, 0);
  if (parts[0] === "run") return runPage(parts[1]);
  if (parts[0] === "call") return callPage(parts[1], parts[2]);
  if (parts[0] === "compare") return compareRunsPage(parts[1], parts[2]);
  if (parts[0] === "compare-calls") return compareCallsPage(parts[1], parts[2], parts[3], parts[4]);
  if (parts[0] === "free") return freeComparePage();
  return runsPage();
}
window.addEventListener("hashchange", route);
route();
