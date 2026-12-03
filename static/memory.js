// The Memory tab: a second row of tabs (Tables, Documents, Records, Activity) over the run's memory.db copy, opened
// read-only. This file holds the row, the tables list, the table browser (with the read-only query box) and Activity;
// documents.js and records.js hold the other two.
import { api, bytes, copyButton, enc, fill, h, icon, isNone, notLogged, num, tsv, when } from "./common.js";
import { missingState } from "./missing.js";
import { documentsPage } from "./documents.js";
import { recordsPage } from "./records.js";

const PAGE = 50;

export function memoryTab(run, id, data) {
  if (!data.memory_path) return { el: missingState(run, id, data, "tables") };
  const content = h("div");
  const subnav = h("div");
  const el = h("div", {}, subnav, content);

  function update(rest, query) {
    // The sub-page (rest[0]) and its item (rest[1]); the row of tabs drawn again to mark it.
    const sub = rest[0] || "tables";
    const c = data.counts;
    const link = (name, label, count) => h("a", { class: "sideitem" + (sub === name ? " sideOn" : ""), style: { width: "auto", display: "inline-flex", gap: "6px" }, href: `#/run/${enc(id)}/memory/${name}` },
      label, h("span", { class: "m fa" }, num(count)));
    fill(subnav, h("div", { class: "row", style: { padding: "8px 24px", borderBottom: "1px solid var(--ln)", background: "var(--bg)" } },
      h("span", { class: "lbl", style: { marginRight: "8px" } }, "Memory"),
      link("tables", "Tables", c.tables), link("documents", "Documents", c.documents), link("records", "Records", c.records), link("activity", "Activity", c.activity),
      h("div", { class: "grow" }),
      h("span", { class: "m fa", style: { fontSize: "11px" } }, `memory.db · copy taken ${when(data.memory_copied_at)} · ${bytes(data.memory_bytes)} · read-only`)));
    let page;
    if (sub === "documents") page = documentsPage(run, id, rest[1], query);
    else if (sub === "records") page = recordsPage(run, id, rest[1], query);
    else if (sub === "activity") page = activityPage(run, id, query);
    else if (rest[1]) page = tableBrowser(id, rest[1], query);
    else page = tablesList(id, data);
    fill(content, page);
  }
  return { el, update };
}

// ---------------------------------------------------------------------------------------------- tables
function tablesList(id, data) {
  // Every table and view with its row count and columns; click one to browse it.
  const el = h("div", { class: "page" }, h("div", { class: "mu" }, "Loading tables…"));
  api(`/api/memory/tables?id=${enc(id)}`).then((tables) => {
    const state = { text: "", type: "" };
    const holder = h("div");
    const draw = () => {
      const want = state.text.toLowerCase();
      const shown = tables.filter((t) => (!state.type || t.type === state.type) && (!want || (t.name + " " + t.columns.join(" ")).toLowerCase().includes(want)));
      fill(holder, h("table", { class: "t" },
        h("thead", {}, h("tr", {}, ["Name", "Type", "Rows", "Cols", "Columns"].map((x, i) => h("th", { class: i === 2 || i === 3 ? "num" : "" }, x)))),
        h("tbody", {}, shown.map((t) => h("tr", { class: "click", title: t.sql, onclick: () => { location.hash = `#/run/${enc(id)}/memory/tables/${enc(t.name)}`; } },
          h("td", { class: "m", style: { fontWeight: 500 } }, t.name),
          h("td", {}, h("span", { class: "tag " + (t.type === "view" ? "pu" : t.type === "table" ? "" : "te"), style: t.type === "table" ? { background: "var(--sk)" } : null }, t.type)),
          h("td", { class: "num" }, num(t.rows)), h("td", { class: "num" }, t.columns.length),
          h("td", { class: "m mu" }, h("div", { class: "ell", style: { maxWidth: "520px" } }, t.columns.join(", "))))))));
    };
    const chip = (value, label) => h("button", { class: "chip" + (state.type === value ? " chipOn" : ""), onclick: (e) => { state.type = value; [...e.target.parentNode.querySelectorAll(".chip")].forEach((c) => c.classList.toggle("chipOn", c === e.target)); draw(); } }, label);
    const counts = (type) => tables.filter((t) => t.type === type).length;
    const views = tables.filter((t) => t.type === "view");
    const records = tables.find((t) => t.name === "records");
    draw();
    fill(el, h("div", { class: "grid2", style: { gridTemplateColumns: "minmax(0, 3fr) minmax(280px, 1fr)", alignItems: "start" } },
      h("div", { class: "card", style: { padding: 0 } },
        h("div", { class: "row", style: { padding: "14px 16px" } }, h("h3", { style: { margin: 0 } }, "Tables and views"),
          h("span", { class: "mu" }, `${counts("table")} tables · ${counts("view")} views · ${counts("search index")} search-index parts`),
          h("input", { class: "fld", placeholder: "Filter by table or column name", oninput: (e) => { state.text = e.target.value; draw(); } }), h("div", { class: "grow" }),
          h("span", { class: "row", style: { gap: "6px" } }, chip("", "All"), chip("table", "Tables"), chip("view", "Views"), chip("search index", "Search index"))),
        h("div", { class: "tablewrap" }, holder)),
      h("div", { class: "stack" },
        h("div", { class: "card" }, h("div", { class: "lbl", style: { marginBottom: "8px" } }, "Database"),
          info("File", data.memory_path), info("Size", bytes(data.memory_bytes)), info("Copied", when(data.memory_copied_at)), info("Opened", "read-only"),
          h("div", { class: "row", style: { marginTop: "10px" } }, h("a", { class: "btn", href: `#/run/${enc(id)}/files` }, "Show in Files"),
            h("a", { class: "btn", href: `#/run/${enc(id)}/memory/tables/records?query=1` }, "Query…"))),
        h("div", { class: "card" }, h("div", { class: "lbl", style: { marginBottom: "6px" } }, "Views read from records"),
          h("div", { class: "mu", style: { fontSize: "12px", marginBottom: "8px" } }, "Each view is a filter on records by kind (all versions)."),
          views.map((v) => h("div", { class: "row", style: { padding: "3px 0" } }, h("span", { class: "m grow" }, v.name), h("span", { class: "m" }, num(v.rows)))),
          records ? h("div", { class: "row", style: { borderTop: "1px solid var(--ln)", marginTop: "6px", paddingTop: "6px" } }, h("span", { class: "grow" }, "records, all kinds and versions"), h("b", { class: "m" }, num(records.rows))) : null))));
  }).catch((err) => fill(el, h("div", { class: "banner warn" }, err.message)));
  return el;
}

function info(label, value) {
  return h("div", { class: "row", style: { flexWrap: "nowrap", alignItems: "flex-start", padding: "3px 0" } }, h("span", { class: "mu", style: { width: "70px", flex: "none" } }, label),
    h("span", { class: "m", style: { wordBreak: "break-all", fontSize: "12px" } }, value));
}

// ---------------------------------------------------------------------------------------------- table browser
export function tableBrowser(id, table, query) {
  // A table a page at a time: sort, a filter per column, search; or a read-only query's result in the same grid.
  const state = { offset: 0, sort: "", desc: false, filters: {}, search: "", sql: "", mode: "table", tables: [] };
  const grid = h("div", { class: "card", style: { padding: 0 } });
  const refusal = h("div");
  const sqlBox = h("textarea", { class: "fld m", style: { width: "100%", height: "72px", padding: "8px" }, placeholder: `SELECT * FROM ${table} LIMIT 10`,
    onkeydown: (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) runSql(); } });
  const queryCard = h("div", { class: "card", hidden: !query.query },
    h("div", { class: "row", style: { marginBottom: "8px" } }, h("span", { class: "lbl" }, "Query"), h("span", { class: "mu" }, "read-only · SELECT and WITH … SELECT only")),
    h("div", { class: "row", style: { flexWrap: "nowrap", alignItems: "flex-start" } }, sqlBox,
      h("div", { class: "stack", style: { gap: "6px" } }, h("button", { class: "btn btnp", onclick: () => runSql() }, "Run ", h("span", { class: "kbd" }, "⌘↵")),
        h("button", { class: "btn", onclick: () => { state.mode = "table"; fill(refusal); load(); } }, "Back to table"))),
    refusal);
  const header = h("div", { class: "row" });
  const el = h("div", { class: "page stack" }, header, queryCard, grid);

  async function load() {
    // 1. The page, from the table or from the query.
    let page;
    try {
      if (state.mode === "query") {
        page = await api(`/api/memory/query?id=${enc(id)}`, { sql: state.sql, offset: state.offset, limit: PAGE });
      } else {
        const filters = Object.entries(state.filters).filter(([, v]) => v).map(([k, v]) => `&f.${enc(k)}=${enc(v)}`).join("");
        page = await api(`/api/memory/table?id=${enc(id)}&table=${enc(table)}&offset=${state.offset}&limit=${PAGE}&sort=${enc(state.sort)}&desc=${state.desc ? 1 : 0}&search=${enc(state.search)}${filters}`);
      }
    } catch (err) {
      // A refused or failed query: said above the grid; the grid keeps the last good result.
      fill(refusal, h("div", { class: "banner", style: { background: "var(--rds)", marginTop: "10px" } }, h("div", {},
        h("div", { class: "rd", style: { fontWeight: 600 } }, err.message.replace(/^\w+Error: /, "")), h("div", { class: "rd" }, "Nothing was run on the database. The grid below still shows the last result."))));
      return;
    }
    fill(refusal);
    drawGrid(page);
  }

  function runSql() { state.sql = sqlBox.value; state.mode = "query"; state.offset = 0; load(); }

  function drawGrid(page) {
    // 2. The grid: headers (click to sort), a filter per column (tables only), the rows, paging.
    const isTable = state.mode === "table";
    const head = h("tr", {}, page.columns.map((c) => h("th", { class: isTable ? "sort" : "", onclick: isTable ? () => { state.desc = state.sort === c ? !state.desc : false; state.sort = c; state.offset = 0; load(); } : null },
      c, state.sort === c ? (state.desc ? " ↓" : " ↑") : "")));
    const filterRow = isTable ? h("tr", {}, page.columns.map((c) => h("td", { style: { padding: "2px" } }, h("input", { class: "fld m", style: { width: "100%", height: "24px", fontSize: "11px" }, placeholder: "filter", value: state.filters[c] || "",
      onchange: (e) => { state.filters[c] = e.target.value; state.offset = 0; load(); } })))) : null;
    const body = page.rows.map((row) => {
      const extra = h("tr", { hidden: true }, h("td", { colspan: page.columns.length }));
      const tr = h("tr", {}, row.map((v) => h("td", { style: { maxWidth: "360px", verticalAlign: "top" } }, cellView(v, extra))));
      return [tr, extra];
    });
    const end = Math.min(page.offset + page.rows.length, page.total);
    fill(grid,
      h("div", { class: "tablewrap" }, h("table", { class: "t", style: { fontSize: "12px" } }, h("thead", {}, head, filterRow), h("tbody", {}, body))),
      page.rows.length ? null : h("div", { class: "mu", style: { padding: "16px" } }, "No rows match.", isTable ? h("button", { class: "chip", style: { marginLeft: "8px" }, onclick: () => { state.filters = {}; state.search = ""; load(); } }, "Clear filters") : null),
      h("div", { class: "row", style: { padding: "10px 14px" } }, h("span", { class: "mu grow" }, `rows ${page.total ? page.offset + 1 : 0}–${end} of ${num(page.total)}${state.mode === "query" ? " · query result" : ""}`),
        h("button", { class: "btn", disabled: page.offset === 0, onclick: () => { state.offset = Math.max(0, state.offset - PAGE); load(); } }, "‹ Previous"),
        h("span", { class: "m mu" }, `page ${Math.floor(page.offset / PAGE) + 1} of ${Math.max(1, Math.ceil(page.total / PAGE))}`),
        h("button", { class: "btn", disabled: end >= page.total, onclick: () => { state.offset += PAGE; load(); } }, "Next ›"),
        copyButton("Copy page", () => tsv([page.columns, ...page.rows.map((r) => r.map((v) => (v !== null && typeof v === "object" ? JSON.stringify(v) : v)))]))));
  }

  // 3. The header: back, the table picker, search.
  api(`/api/memory/tables?id=${enc(id)}`).then((tables) => {
    const t = tables.find((x) => x.name === table);
    fill(header, h("a", { class: "btn", href: `#/run/${enc(id)}/memory/tables` }, icon("left"), "Tables"), h("span", { class: "lbl" }, "Table"),
      h("select", { class: "fld m", onchange: (e) => { location.hash = `#/run/${enc(id)}/memory/tables/${enc(e.target.value)}`; } }, tables.map((x) => h("option", { value: x.name, selected: x.name === table }, x.name))),
      h("span", { class: "mu" }, t ? `${num(t.rows)} rows · ${t.columns.length} columns` : ""),
      h("div", { class: "grow" }),
      h("button", { class: "btn", onclick: () => { queryCard.hidden = !queryCard.hidden; sqlBox.focus(); } }, "Query…"),
      h("label", { class: "fld row", style: { gap: "6px", width: "300px" } }, icon("search"), h("input", { style: { border: 0, background: "transparent", flex: 1 }, placeholder: "Search all text in this table",
        onchange: (e) => { state.search = e.target.value; state.offset = 0; state.mode = "table"; load(); } })));
  });
  load();
  return el;
}

export function cellView(value, extraRow) {
  // A cell: NULL, a JSON object or list ("{ } n keys" opens it indented under the row), long text clipped (expand).
  if (isNone(value)) return h("span", { class: "fa m" }, "NULL");
  let parsed = null;
  if (typeof value === "string" && /^[[{]/.test(value.trim())) { try { parsed = JSON.parse(value); } catch { parsed = null; } }
  if (typeof value === "object") parsed = value;
  if (parsed && typeof parsed === "object") {
    const size = Array.isArray(parsed) ? `[ ] ${parsed.length} items` : `{ } ${Object.keys(parsed).length} keys`;
    return h("span", { class: "row", style: { gap: "6px", flexWrap: "nowrap" } },
      h("button", { class: "cl", onclick: () => { const td = extraRow.firstChild; fill(td, h("pre", { class: "code", style: { padding: "8px 12px", whiteSpace: "pre-wrap", margin: 0 } }, JSON.stringify(parsed, null, 2))); extraRow.hidden = !extraRow.hidden; } }, size),
      h("span", { class: "m ell mu" }, JSON.stringify(parsed).slice(0, 200)));
  }
  const text = String(value);
  if (text.length <= 80 && !text.includes("\n")) return h("span", { class: "m" }, text);
  const span = h("span", { class: "m", style: { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", display: "block" } }, text.slice(0, 300));
  return h("div", {}, span, h("a", { style: { fontSize: "11px" }, onclick: (e) => { const open = span.style.whiteSpace === "pre-wrap"; span.style.whiteSpace = open ? "nowrap" : "pre-wrap"; span.textContent = open ? text.slice(0, 300) : text; e.target.textContent = open ? "expand" : "collapse"; } }, "expand"));
}

// ---------------------------------------------------------------------------------------------- activity
function activityPage(run, id, query) {
  // Actions (step, tool, inputs, outcome, duration, saved result) and errors (open first), with filters and search.
  const tab = query.tab === "errors" ? "errors" : "actions";
  const el = h("div", { class: "page stack" }, h("div", { class: "mu" }, "Loading…"));
  const seqOf = Object.fromEntries(run.calls.filter((c) => c.call_id).map((c) => [c.call_id, c.seq]));
  Promise.all([allRows(id, "actions"), allRows(id, "errors")]).then(([actions, errors]) => {
    const state = { tool: "", outcome: "", text: "" };
    const holder = h("div", { class: "card", style: { padding: 0 } });
    const rows = tab === "actions" ? actions : errors;
    const col = (name) => rows.columns.indexOf(name);
    const draw = () => {
      // Filters: tool, outcome (or status), search over every cell; errors open first.
      const want = state.text.toLowerCase();
      let list = rows.rows.filter((r) => (!state.tool || r[col("tool")] === state.tool) && (!state.outcome || r[col(tab === "actions" ? "outcome" : "status")] === state.outcome) &&
        (!want || r.join(" ").toLowerCase().includes(want)));
      if (tab === "errors") list = [...list].sort((a, b) => (a[col("status")] === "open" ? 0 : 1) - (b[col("status")] === "open" ? 0 : 1));
      const badge = (v) => h("span", { class: "tag " + ({ ok: "gr", error: "rd", open: "rd", resolved: "gr" }[v] || "or") }, v || "–");
      const head = tab === "actions" ? ["#", "Step", "Call", "Tool", "Inputs", "Outcome", "Duration", "Saved result"] : ["#", "Step", "Tool", "Message", "Status", "Resolution"];
      fill(holder, h("table", { class: "t", style: { fontSize: "12px" } }, h("thead", {}, h("tr", {}, head.map((x) => h("th", {}, x)))),
        h("tbody", {}, list.map((r) => {
          const extra = h("tr", { hidden: true }, h("td", { colspan: head.length }));
          const cells = tab === "actions"
            ? [r[col("id")], r[col("step")], seqOf[r[col("call_id")]] ? h("a", { class: "m", href: `#/run/${enc(id)}/calls/${seqOf[r[col("call_id")]]}` }, "#" + seqOf[r[col("call_id")]]) : notLogged(),
              h("span", { class: "m" }, r[col("tool")]), cellView(r[col("inputs_short")], extra), badge(r[col("outcome")]),
              isNone(r[col("duration_s")]) ? notLogged() : `${Number(r[col("duration_s")]).toFixed(2)}s`, r[col("artifact_path")] ? h("span", { class: "m mu", title: "a path in the task's container" }, r[col("artifact_path")]) : "—"]
            : [r[col("id")], r[col("step")], h("span", { class: "m" }, r[col("tool")]), cellView(r[col("message")], extra), badge(r[col("status")]), r[col("resolution")] || "—"];
          return [h("tr", {}, cells.map((c) => h("td", { style: { verticalAlign: "top", maxWidth: "460px" } }, c))), extra];
        }))),
        list.length ? null : h("div", { class: "mu", style: { padding: "16px" } }, tab === "actions" ? "No actions match." : "No errors match."));
    };
    const chipRow = (label, key, values) => [h("span", { class: "lbl" }, label), h("button", { class: "chip" + (!state[key] ? " chipOn" : ""), onclick: () => { state[key] = ""; redraw(); } }, "All"),
      values.map(([v, n]) => h("button", { class: "chip" + (state[key] === v ? " chipOn" : ""), onclick: () => { state[key] = v; redraw(); } }, v, h("span", { class: "m fa" }, n)))];
    const tally = (name) => Object.entries(rows.rows.reduce((m, r) => { m[r[col(name)]] = (m[r[col(name)]] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);
    const openErrors = errors.rows.filter((r) => r[errors.columns.indexOf("status")] === "open").length;
    const filters = h("div", { class: "row" });
    const redraw = () => { fill(filters, chipRow("Tool", "tool", tally("tool")), chipRow(tab === "actions" ? "Outcome" : "Status", "outcome", tally(tab === "actions" ? "outcome" : "status"))); draw(); };
    redraw();
    fill(el,
      h("div", { class: "card row", style: { padding: "0 16px" } },
        h("a", { class: "st" + (tab === "actions" ? " stOn" : ""), href: `#/run/${enc(id)}/memory/activity` }, "Actions", h("span", { class: "cnt" }, num(actions.total))),
        h("a", { class: "st" + (tab === "errors" ? " stOn" : ""), href: `#/run/${enc(id)}/memory/activity?tab=errors` }, "Errors", openErrors ? h("span", { class: "cnt warn" }, `${openErrors} open`) : null, h("span", { class: "cnt" }, num(errors.total))),
        h("div", { class: "grow" }), h("span", { class: "mu" }, "from tables actions and errors · "), h("a", { href: `#/run/${enc(id)}/memory/tables/${tab}` }, "open as table")),
      filters,
      h("input", { class: "fld", style: { width: "320px" }, placeholder: "Search inputs and messages", oninput: (e) => { state.text = e.target.value; draw(); } }),
      holder);
  }).catch((err) => fill(el, h("div", { class: "banner warn" }, err.message)));
  return el;
}

export async function allRows(id, table) {
  // Every row of a table, read a page (500 rows) at a time.
  let page = await api(`/api/memory/table?id=${enc(id)}&table=${enc(table)}&offset=0&limit=500`);
  const rows = [...page.rows];
  while (rows.length < page.total) {
    page = await api(`/api/memory/table?id=${enc(id)}&table=${enc(table)}&offset=${rows.length}&limit=500`);
    if (!page.rows.length) break;
    rows.push(...page.rows);
  }
  return { columns: page.columns, rows, total: page.total };
}
