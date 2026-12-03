// Memory › Records: records by kind (filters by work item, quote check and status; search), and a record's detail: its
// fields, its versions (changed fields tinted) and its source page with the quote highlighted, or, when the quote
// check failed, a note and the closest line by shared words (labelled as not a match).
import { api, copy, copyButton, enc, fill, h, icon, num, tsv } from "./common.js";

const LABELS = { requirement: "Requirements", fact: "Facts", finding: "Findings", decision: "Decisions", calculation: "Calculations",
  work_item: "Work items", precedence: "Precedence", precedence_none: "Precedence (none)", deliverable: "Deliverables" };

export function recordsPage(run, id, recordId, query) {
  return recordId ? recordDetail(id, recordId, query) : recordsList(id, query);
}

function fileName(path) { return (path || "").split("/").pop(); }
function pageLabel(page) { return page ? "p" + String(page).replace(/^p/, "") : "—"; }

// ---------------------------------------------------------------------------------------------- list
function recordsList(id, query) {
  const el = h("div", { class: "page stack" }, h("div", { class: "mu" }, "Loading records…"));
  api(`/api/memory/records?id=${enc(id)}`).then((page) => {
    const col = (n) => page.columns.indexOf(n);
    const kinds = [...new Set(page.rows.map((r) => r[col("kind")]))];
    const order = Object.keys(LABELS);
    kinds.sort((a, b) => (order.indexOf(a) + 99 * (order.indexOf(a) < 0)) - (order.indexOf(b) + 99 * (order.indexOf(b) < 0)));
    const kind = query.kind && kinds.includes(query.kind) ? query.kind : kinds[0];
    const state = { work: "", check: "", status: "", text: "" };
    const ofKind = page.rows.filter((r) => r[col("kind")] === kind);
    const filters = h("div", { class: "row" });
    const holder = h("div", { class: "card", style: { padding: 0 } });
    const draw = () => {
      // Filters, then the table; failed quote checks first.
      const want = state.text.toLowerCase();
      const shown = ofKind.filter((r) => (!state.work || r[col("work_item")] === state.work) && (!state.status || r[col("status")] === state.status) &&
        (!state.check || (state.check === "passed") === !!r[col("quote_checked")]) &&
        (!want || ((r[col("wording")] || "") + " " + (r[col("quote")] || "")).toLowerCase().includes(want)));
      shown.sort((a, b) => (a[col("quote_checked")] ? 1 : 0) - (b[col("quote_checked")] ? 1 : 0));
      const chip = (key, value, label, n) => h("button", { class: "chip" + (state[key] === value ? " chipOn" : ""), onclick: () => { state[key] = value; draw(); } }, label, n === undefined ? null : h("span", { class: "m fa" }, n));
      const works = [...new Set(ofKind.map((r) => r[col("work_item")]).filter(Boolean))].sort();
      const statuses = [...new Set(ofKind.map((r) => r[col("status")]).filter(Boolean))];
      const passed = ofKind.filter((r) => r[col("quote_checked")]).length;
      fill(filters, works.length ? [h("span", { class: "lbl" }, "Work item"), chip("work", "", "All"), works.map((w) => chip("work", w, w))] : null,
        h("span", { class: "lbl" }, "Quote check"), chip("check", "", "All", ofKind.length), chip("check", "passed", "passed", passed), chip("check", "failed", "failed", ofKind.length - passed),
        h("span", { class: "mu" }, "Status"), h("select", { class: "fld", onchange: (e) => { state.status = e.target.value; draw(); } }, ["", ...statuses].map((s) => h("option", { value: s, selected: state.status === s }, s || "All"))),
        h("div", { class: "grow" }), h("input", { class: "fld", style: { width: "280px" }, placeholder: "Search wording and quote", value: state.text, oninput: (e) => { state.text = e.target.value; draw(); e.target.focus(); } }));
      fill(holder, h("table", { class: "t" }, h("thead", {}, h("tr", {}, ["ID", "Wording", "Work item", "Status", "Source", "Quote", "Quote check"].map((x) => h("th", {}, x)))),
        h("tbody", {}, shown.map((r) => {
          const quote = r[col("quote")] || "";
          const q = h("span", { class: "ell", style: { display: "block", maxWidth: "340px" } }, quote ? `“${quote}”` : "—");
          return h("tr", {},
            h("td", {}, h("a", { class: "m", style: { fontWeight: 600 }, href: `#/run/${enc(id)}/memory/records/${enc(r[col("id")])}` }, r[col("id")])),
            h("td", { style: { maxWidth: "360px" } }, r[col("wording")]), h("td", {}, r[col("work_item")] ? h("span", { class: "cl" }, r[col("work_item")]) : "—"),
            h("td", {}, h("span", { class: "tag " + (r[col("status")] === "current" || r[col("status")] === "open" ? "gr" : "") }, r[col("status")] || "—")),
            h("td", { style: { maxWidth: "260px", wordBreak: "break-all" } }, r[col("source_document_id")] ? h("a", { href: `#/run/${enc(id)}/memory/documents/${r[col("source_document_id")]}?tab=pages` }, fileName(r[col("source_document")])) : h("span", { class: "mu" }, fileName(r[col("source_document")]) || "—"),
              h("div", { class: "m mu", style: { fontSize: "11px" } }, `${pageLabel(r[col("source_page")])} · ${r[col("clause")] || "—"}`)),
            h("td", {}, q, quote.length > 60 ? h("a", { style: { fontSize: "11px" }, onclick: (e) => { const open = q.classList.toggle("ell"); q.style.whiteSpace = open ? "" : "normal"; e.target.textContent = open ? "expand" : "collapse"; } }, "expand") : null),
            h("td", {}, h("span", { class: "tag " + (r[col("quote_checked")] ? "gr" : "rd") }, r[col("quote_checked")] ? "passed" : "failed")));
        }))), shown.length ? null : h("div", { class: "mu", style: { padding: "16px" } }, "No records match."),
        h("div", { class: "row", style: { padding: "10px 14px" } }, h("span", { class: "mu grow" }, `${shown.length} of ${ofKind.length} ${(LABELS[kind] || kind).toLowerCase()} · ${page.total} records in all (current versions)`),
          copyButton("Copy table", () => tsv([page.columns, ...shown]))));
    };
    draw();
    fill(el, h("div", { class: "card row", style: { padding: "0 16px" } }, kinds.map((k) => h("a", { class: "st" + (k === kind ? " stOn" : ""), href: `#/run/${enc(id)}/memory/records?kind=${enc(k)}` },
      LABELS[k] || k, h("span", { class: "cnt" }, num(page.rows.filter((r) => r[col("kind")] === k).length))))),
      kinds.length ? [filters, holder] : h("div", { class: "card mu" }, "No records in this run's memory."));
  }).catch((err) => fill(el, h("div", { class: "banner warn" }, err.message)));
  return el;
}

// ---------------------------------------------------------------------------------------------- detail
function recordDetail(id, recordId, query) {
  const el = h("div", { class: "page stack" }, h("div", { class: "mu" }, "Loading the record…"));
  api(`/api/memory/record?id=${enc(id)}&rid=${enc(recordId)}${query.v ? "&v=" + enc(query.v) : ""}`).then((d) => {
    const shown = d.versions.find((v) => v.version === d.shown_version);
    const r = shown.row, changed = new Set(shown.changed);
    const latest = d.versions[d.versions.length - 1].version;
    // 1. The header.
    const head = h("div", { class: "row" }, h("a", { class: "btn", href: `#/run/${enc(id)}/memory/records?kind=${enc(r.kind)}` }, icon("left"), "Records"),
      h("span", { class: "m", style: { fontSize: "18px", fontWeight: 700 } }, r.id), h("span", { class: "tag", style: { background: "var(--sk)" } }, r.kind),
      h("h2", { style: { margin: 0, fontSize: "17px" } }, (r.wording || "").slice(0, 100)),
      h("span", { class: "tag " + (r.quote_checked ? "gr" : "rd") }, r.quote_checked ? "quote check passed" : "quote check failed"),
      h("div", { class: "grow" }), h("span", { class: "mu" }, `viewing version ${r.version} of ${d.versions.length}${r.version !== latest ? ` · latest is v${latest}` : " (latest)"}`),
      h("button", { class: "btn", onclick: () => copy(JSON.stringify(r, null, 2), "Copied record") }, "Copy record (JSON)"));
    // 2. Its fields (changed from the version before: tinted), and its versions.
    const field = (label, key, value) => h("div", { class: "row", style: { flexWrap: "nowrap", alignItems: "flex-start", padding: "8px 0", borderBottom: "1px solid var(--ln)" } },
      h("span", { class: "lbl", style: { width: "110px", flex: "none", paddingTop: "2px" } }, label),
      h("span", { class: "grow", style: { background: changed.has(key) ? "var(--hl)" : "", whiteSpace: "pre-wrap", wordBreak: "break-word" } }, value || "—"),
      copyButton(label, () => String(value ?? ""), "ib"));
    const fields = h("div", { class: "card" },
      field("Wording", "wording", r.wording), field("Work item", "work_item", r.work_item), field("Status", "status", r.status),
      field("Source", "source_document", `${fileName(r.source_document)} · ${pageLabel(r.source_page)}`), field("Clause", "clause", r.clause),
      field("Quote", "quote", r.quote ? `“${r.quote}”` : ""), field("Quote check", "quote_checked", r.quote_checked ? "passed" : `failed${d.source_page && !d.quote_found ? ": not found on " + d.source_page.location : ""}`),
      field("Recorded", "", "call and time: not logged in memory.db"),
      h("div", { class: "lbl", style: { margin: "12px 0 6px" } }, "Fields"), h("pre", { class: "code", style: { padding: "10px", whiteSpace: "pre-wrap", margin: 0, background: changed.has("fields") ? "var(--hl)" : "" } }, JSON.stringify(r.fields, null, 2)));
    const versions = h("div", { class: "card" }, h("div", { class: "row", style: { marginBottom: "8px" } }, h("span", { class: "lbl" }, "Versions"), h("span", { class: "mu" }, "oldest first · changed fields tinted")),
      d.versions.map((v) => h("a", { class: "opt" + (v.version === r.version ? " optOn" : ""), href: `#/run/${enc(id)}/memory/records/${enc(recordId)}?v=${v.version}`, style: { textDecoration: "none", color: "var(--tx)" } },
        h("b", { class: "m", style: { width: "36px" } }, `v${v.version}`), h("span", { class: "grow" }, v.changed.length ? `${v.changed.join(", ")} changed` : "Created"),
        h("span", { class: "tag " + (v.row.quote_checked ? "gr" : "rd") }, v.row.quote_checked ? "passed" : "failed"))));
    // 3. The source page: the quote highlighted, or the note when it is not found.
    fill(el, head, h("div", { style: { display: "grid", gridTemplateColumns: "minmax(320px, 0.9fr) minmax(0, 1.3fr)", gap: "16px", alignItems: "start" } },
      h("div", { class: "stack" }, fields, versions), sourcePage(id, d, r)));
  }).catch((err) => fill(el, h("div", { class: "banner warn" }, err.message)));
  return el;
}

function sourcePage(id, d, r) {
  if (!d.source_page) {
    return h("div", { class: "card mu" }, r.source_document ? `Source page ${pageLabel(r.source_page)} of ${fileName(r.source_document)}: not in memory (the document's pages were not extracted, or the page is written differently).` : "This record has no source.");
  }
  const p = d.source_page;
  // The text as numbered lines, the highlighted piece kept across line breaks.
  const lines = [[]];
  for (const [on, text] of d.page_parts) {
    text.split("\n").forEach((piece, i) => {
      if (i > 0) lines.push([]);
      if (piece) lines[lines.length - 1].push(on ? h("mark", { class: "hit" }, piece) : piece);
    });
  }
  const firstMarked = lines.findIndex((l) => l.some((x) => x instanceof Node));
  const notFound = !d.quote_found && r.quote ? h("div", { class: "banner", style: { background: "var(--rds)", margin: "12px 14px 0", display: "block" } },
    h("div", { class: "rd", style: { fontWeight: 600 } }, "Quote not found on this page."),
    h("div", { class: "rd", style: { fontSize: "12px" } }, `The recorded quote does not appear on ${p.location}, so nothing is highlighted. Compared as exact text after joining line breaks.`),
    d.closest_line ? h("div", { style: { marginTop: "6px" } }, "Closest line on this page by shared words (not a match): ", h("span", { class: "m" }, `“${d.closest_line}”`)) : null,
    h("div", { class: "mu", style: { marginTop: "6px" } }, d.found_on.length ? `Found in this document on: ${d.found_on.join(", ")}` : "Not found anywhere else in this document either.")) : null;
  return h("div", { class: "card", style: { padding: 0 } },
    h("div", { class: "row", style: { padding: "12px 14px", borderBottom: "1px solid var(--ln)" } }, h("span", { class: "lbl" }, "Source page"),
      h("a", { href: `#/run/${enc(id)}/memory/documents/${d.source_document_id}` }, fileName(r.source_document)), h("span", { class: "m mu" }, `${p.location} · ${p.heading || ""}`.slice(0, 80)),
      h("div", { class: "grow" }), h("a", { class: "btn", href: `#/run/${enc(id)}/memory/documents/${d.source_document_id}?tab=pages&find=${enc((r.quote || "").split(/\s+/).slice(0, 6).join(" "))}` }, d.quote_found ? "Open page in document" : "Search whole document")),
    notFound,
    h("div", { class: "code", style: { padding: "10px 0", maxHeight: "640px", overflow: "auto" } }, lines.map((l, i) => h("div", { class: "ln", id: i === firstMarked ? "quote-line" : null }, h("b", {}, i + 1), h("span", { style: { fontFamily: "var(--sans)" } }, l.length ? l : " ")))),
    h("div", { class: "clipbar" }, h("span", { class: "grow" }, `Quote: ${num((r.quote || "").length)} chars · ${d.quote_found ? `found on this page, line ${firstMarked + 1}` : "not found on this page"}`),
      r.quote ? copyButton("Copy quote", () => r.quote) : null));
}
