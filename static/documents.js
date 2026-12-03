// Memory › Documents: every input file as intake recorded it (filters by type, extraction, precedence), and a
// document's detail: its pages (a window at a time, with find), its tables (formula cells marked), its geometry (a
// drawing's layers, plot and entities) and the records citing it.
import { api, bytes, copyButton, enc, fill, h, icon, isNone, num, svg } from "./common.js";

const PRECEDENCE = { governing: "ac", current: "gr", superseded: "or", unknown: "" };
const WINDOW = 20;   // pages read at a time

export function documentsPage(run, id, docId, query) {
  return docId ? documentDetail(id, Number(docId), query) : documentsList(id);
}

function fileName(path) { return (path || "").split("/").pop(); }
function shortPath(path) {
  // A path without the task folder it starts with (every input sits in one).
  const parts = (path || "").split("/");
  return parts.length > 2 ? parts.slice(1).join("/") : path;
}
function readOk(extraction) { return extraction === "ok" || extraction === "read"; }

// ---------------------------------------------------------------------------------------------- list
function documentsList(id) {
  const el = h("div", { class: "page stack" }, h("div", { class: "mu" }, "Loading documents…"));
  api(`/api/memory/documents?id=${enc(id)}`).then((page) => {
    const col = (n) => page.columns.indexOf(n);
    const docs = page.rows;
    const state = { kind: "", extraction: "", status: "", text: "" };
    const filters = h("div", { class: "card stack", style: { gap: "8px", padding: "12px 14px" } });
    const holder = h("div", { class: "card", style: { padding: 0 } });
    const matches = (r, skip) => (skip === "kind" || !state.kind || r[col("kind")] === state.kind) &&
      (skip === "extraction" || !state.extraction || (state.extraction === "read") === readOk(r[col("extraction")])) &&
      (skip === "status" || !state.status || r[col("status")] === state.status) &&
      (!state.text || (r[col("path")] + " " + r[col("title")]).toLowerCase().includes(state.text.toLowerCase()));
    const chips = (label, key, valueOf, values) => h("div", { class: "row" }, h("span", { class: "lbl", style: { width: "100px" } }, label),
      ["", ...values].map((v) => {
        // Each chip's count updates as the other filters change.
        const n = docs.filter((r) => matches(r, key) && (!v || valueOf(r) === v)).length;
        return h("button", { class: "chip" + (state[key] === v ? " chipOn" : ""), onclick: () => { state[key] = v; draw(); } }, v || "All", h("span", { class: "m fa" }, n));
      }));
    const draw = () => {
      fill(filters,
        chips("Type", "kind", (r) => r[col("kind")], [...new Set(docs.map((r) => r[col("kind")]))].sort()),
        chips("Extraction", "extraction", (r) => (readOk(r[col("extraction")]) ? "read" : "not read"), ["read", "not read"]),
        chips("Precedence", "status", (r) => r[col("status")], ["governing", "current", "superseded", "unknown"]));
      const shown = docs.filter((r) => matches(r));
      fill(holder, h("table", { class: "t" },
        h("thead", {}, h("tr", {}, ["Rank", "Path", "Type", "Size", "Pages", "Title", "Extraction", "Version flag", "Precedence"].map((x, i) => h("th", { class: i === 3 || i === 4 ? "num" : "" }, x)))),
        h("tbody", {}, shown.map((r) => h("tr", { class: "click", onclick: () => { location.hash = `#/run/${enc(id)}/memory/documents/${r[col("id")]}`; } },
          h("td", { class: "m" }, r[col("rank")] ?? "—"), h("td", { class: "m", style: { maxWidth: "420px", wordBreak: "break-all" } }, shortPath(r[col("path")])),
          h("td", { class: "m mu" }, r[col("kind")]), h("td", { class: "num" }, bytes(r[col("size")])), h("td", { class: "num" }, num(r[col("pages")])),
          h("td", { class: "ell", style: { maxWidth: "260px" }, title: r[col("title")] }, r[col("title")]),
          h("td", { class: readOk(r[col("extraction")]) ? "gr" : "rd" }, readOk(r[col("extraction")]) ? "read" : r[col("extraction")]),
          h("td", { class: "mu" }, r[col("intake_flag")] || "—"),
          h("td", {}, h("span", { class: "tag " + (PRECEDENCE[r[col("status")]] || ""), style: r[col("status")] === "unknown" ? { background: "var(--sk)", color: "var(--mu)" } : null }, r[col("status")] || "—")))))),
        shown.length ? null : h("div", { class: "mu", style: { padding: "16px" } }, "No documents match these filters."));
    };
    const pagesRead = docs.filter((r) => readOk(r[col("extraction")])).reduce((s, r) => s + (r[col("pages")] || 0), 0);
    const notRead = docs.filter((r) => !readOk(r[col("extraction")])).length;
    draw();
    fill(el, h("div", { class: "row" }, h("h2", { style: { margin: 0, fontSize: "18px" } }, "Input documents"), h("span", { class: "mu grow" }, `${docs.length} files · ${num(pagesRead)} pages read · ${notRead} not read`),
      h("input", { class: "fld", style: { width: "300px" }, placeholder: "Search path or title", oninput: (e) => { state.text = e.target.value; draw(); } }),
      h("a", { class: "btn", href: `#/run/${enc(id)}/memory/tables/documents` }, "Open as table")), filters, holder);
  }).catch((err) => fill(el, h("div", { class: "banner warn" }, err.message)));
  return el;
}

// ---------------------------------------------------------------------------------------------- detail
function documentDetail(id, docId, query) {
  const tab = query.tab || "pages";
  const el = h("div", { class: "page stack" }, h("div", { class: "mu" }, "Loading the document…"));
  api(`/api/memory/document?id=${enc(id)}&doc=${docId}`).then((detail) => {
    const d = detail.document, c = detail.counts, basis = detail.basis;
    const link = (name, label, count, off) => h("a", { class: "st" + (tab === name ? " stOn" : ""), href: `#/run/${enc(id)}/memory/documents/${docId}?tab=${name}`, style: off ? { opacity: 0.5 } : null },
      label, h("span", { class: "cnt" }, off ? "–" : num(count)));
    const head = h("div", { class: "card", style: { paddingBottom: 0 } },
      h("div", { class: "row" }, h("a", { class: "btn", href: `#/run/${enc(id)}/memory/documents` }, icon("left"), "Documents"),
        h("h2", { style: { margin: 0, fontSize: "18px" } }, d.title && d.title !== "file" ? d.title.slice(0, 90) : fileName(d.path)),
        h("span", { class: "tag " + (PRECEDENCE[d.status] || "") }, d.status), d.rank ? h("span", { class: "m mu" }, `rank ${d.rank}`) : null),
      h("div", { class: "row m mu", style: { margin: "8px 0", fontSize: "12px" } }, h("span", { style: { wordBreak: "break-all" } }, d.path), copyButton("path", () => d.path, "ib"),
        h("span", {}, d.kind), h("span", {}, bytes(d.size)), h("span", {}, `${num(d.pages)} pages`), h("span", { class: readOk(d.extraction) ? "gr" : "rd" }, readOk(d.extraction) ? "read" : d.extraction),
        d.intake_flag ? h("span", { class: "tag or" }, d.intake_flag) : null),
      basis ? h("div", { style: { background: "var(--bg)", border: "1px solid var(--ln)", borderRadius: "6px", padding: "8px 12px", marginBottom: "10px" } },
        h("div", { class: "row" }, h("span", { class: "lbl" }, "Precedence settled by"),
          detail.basis_document_id ? h("a", { class: "m", href: `#/run/${enc(id)}/memory/documents/${detail.basis_document_id}` }, fileName(basis.document)) : h("span", { class: "m" }, fileName(basis.document)),
          h("span", { class: "m mu" }, `p${basis.page} · ${basis.clause}`)),
        h("div", { style: { marginTop: "4px", whiteSpace: "pre-wrap" } }, `“${basis.quote}”`))
        : h("div", { class: "mu", style: { marginBottom: "10px", fontSize: "12px" } }, "Precedence basis: not recorded for this document."),
      h("div", { class: "subtabs", style: { margin: 0, borderBottom: 0 } }, link("pages", "Pages", c.pages), link("tables", "Tables", c.tables),
        link("geometry", "Geometry", c.geometry, !c.geometry), link("records", "Records citing it", c.records)));
    let body;
    if (tab === "tables") body = tablesView(id, docId);
    else if (tab === "geometry") body = geometryView(id, docId, c.geometry);
    else if (tab === "records") body = citingView(id, d.path);
    else body = pagesView(id, docId, c.pages, query);
    fill(el, head, body);
  }).catch((err) => fill(el, h("div", { class: "banner warn" }, err.message)));
  return el;
}

function pagesView(id, docId, total, query) {
  // Pages a window at a time ("Load more"); find jumps between the pages holding the text, marking it.
  const state = { offset: 0, find: "", positions: [], at: -1 };
  const list = h("div", { class: "stack", style: { gap: "10px" } });
  const status = h("span", { class: "m mu" });
  const where = h("span", { class: "mu" });
  const more = h("button", { class: "btn", onclick: () => loadWindow(state.offset + list.children.length, false) }, "Load more pages");

  async function loadWindow(offset, replace) {
    const page = await api(`/api/memory/pages?id=${enc(id)}&doc=${docId}&offset=${offset}&limit=${WINDOW}`);
    const col = (n) => page.columns.indexOf(n);
    if (replace) { fill(list); state.offset = offset; }
    for (const r of page.rows) list.append(pageCard(r[col("location")], r[col("heading")], r[col("text")] || "", state.find));
    const shown = list.children.length;
    where.textContent = total ? `showing pages ${state.offset + 1}–${state.offset + shown} of ${num(total)}` : "";
    more.hidden = state.offset + shown >= total;
  }
  async function find(text) {
    state.find = text;
    const found = await api(`/api/memory/find?id=${enc(id)}&doc=${docId}&q=${enc(text)}`);
    state.positions = found.positions;
    state.at = -1;
    status.textContent = text ? `${num(found.hits)} matches on ${found.positions.length} pages` : "";
    step(1);
  }
  function step(d) {
    if (!state.positions.length) { loadWindow(state.offset, true); return; }
    state.at = (state.at + d + state.positions.length) % state.positions.length;
    status.textContent = `page ${state.at + 1} of ${state.positions.length} with matches`;
    loadWindow(state.positions[state.at], true).then(() => window.scrollTo(0, list.offsetTop - 120));
  }
  const findBox = h("input", { class: "fld", style: { width: "300px" }, placeholder: "Find in document", value: query.find || "", onkeydown: (e) => { if (e.key === "Enter") (e.target.value === state.find ? step(e.shiftKey ? -1 : 1) : find(e.target.value)); } });
  const goTo = h("input", { class: "fld m", style: { width: "80px" }, placeholder: "page #", onkeydown: (e) => { if (e.key === "Enter") loadWindow(Math.max(0, Number(e.target.value) - 1), true); } });
  if (query.find) find(query.find); else loadWindow(0, true);
  return h("div", { class: "stack" },
    h("div", { class: "row" }, h("label", { class: "row", style: { gap: "6px" } }, icon("search"), findBox), status,
      h("button", { class: "ib", onclick: () => step(-1) }, icon("up")), h("button", { class: "ib", onclick: () => step(1) }, icon("down")),
      h("div", { class: "grow" }), where, h("span", { class: "mu" }, "Go to"), goTo),
    total ? list : h("div", { class: "card mu" }, "No text extracted from this document."), more);
}

function pageCard(location, heading, text, find) {
  // A page: its location and heading, its text clipped to six lines (expand shows it all), the find text marked.
  const lines = text.split("\n");
  // A page holding the text found opens in full, so the match is in view.
  let open = lines.length <= 6 || (!!find && text.toLowerCase().includes(find.toLowerCase()));
  const body = h("div", { style: { padding: "10px 14px", whiteSpace: "pre-wrap", fontSize: "13px" } });
  const toggle = h("button", { class: "chip", onclick: () => { open = !open; draw(); } });
  const draw = () => {
    const shown = open ? text : lines.slice(0, 6).join("\n");
    fill(body, marked(shown, find));
    toggle.textContent = open ? "Collapse" : "Expand";
    toggle.hidden = lines.length <= 6;
  };
  draw();
  return h("div", { class: "msg", style: { margin: 0 } },
    h("div", { class: "msghead" }, h("b", { class: "m" }, location), h("span", { style: { fontWeight: 500 } }, heading || ""), h("div", { class: "grow" }),
      h("span", { class: "m mu" }, `${num(text.length)} ch`), copyButton("page text", () => text, "ib")),
    h("div", { class: "msgbody" }, body), lines.length > 6 ? h("div", { class: "clipbar" }, h("span", { class: "grow" }, `${open ? lines.length : 6} of ${lines.length} lines`), toggle) : null);
}

export function marked(text, find) {
  // Text with every match of `find` (any case) in a <mark>.
  if (!find) return [text];
  const out = [], lower = text.toLowerCase(), want = find.toLowerCase();
  let from = 0;
  for (let at = lower.indexOf(want); at >= 0; at = lower.indexOf(want, from)) {
    out.push(text.slice(from, at), h("mark", { class: "hit" }, text.slice(at, at + want.length)));
    from = at + want.length;
  }
  out.push(text.slice(from));
  return out;
}

function tablesView(id, docId) {
  // Each extracted table as a grid; a cell that held a formula carries a corner mark, the formula on hover.
  const el = h("div", { class: "stack" }, h("div", { class: "mu" }, "Loading tables…"));
  api(`/api/memory/doc-tables?id=${enc(id)}&doc=${docId}`).then((page) => {
    const col = (n) => page.columns.indexOf(n);
    if (!page.rows.length) { fill(el, h("div", { class: "card mu" }, "No tables found in this document.")); return; }
    fill(el, page.rows.map((t) => {
      const rows = t[col("rows")] || [], formulas = t[col("formulas")] || [];
      const nFormulas = formulas.flat().filter(Boolean).length;
      return h("div", { class: "card", style: { padding: 0 } },
        h("div", { class: "row", style: { padding: "10px 14px" } }, h("b", {}, t[col("title")] || "table"), h("span", { class: "m mu" }, t[col("location")]),
          h("span", { class: "mu" }, `${rows.length} rows · ${nFormulas} formula cells`)),
        h("div", { class: "tablewrap", style: { maxHeight: "480px", overflow: "auto" } }, h("table", { class: "t", style: { fontSize: "12px" } }, h("tbody", {}, rows.slice(0, 500).map((r, i) =>
          h("tr", {}, (Array.isArray(r) ? r : [r]).map((v, j) => {
            const f = (formulas[i] || [])[j];
            return h("td", { class: "m", title: f ? "=" + f.replace(/^=/, "") : null, style: f ? { backgroundImage: "linear-gradient(225deg, var(--ac) 6px, transparent 6px)" } : null }, isNone(v) ? "" : String(v));
          })))))),
        rows.length > 500 ? h("div", { class: "mu", style: { padding: "8px 14px" } }, `first 500 of ${rows.length} rows shown`) : null);
    }));
  }).catch((err) => fill(el, h("div", { class: "banner warn" }, err.message)));
  return el;
}

// ---------------------------------------------------------------------------------------------- geometry
const LAYER_COLOURS = ["#2453D6", "#0B6F75", "#6A3FC4", "#A84B06", "#1C7246", "#B0241A", "#555962", "#3A86C8", "#C2185B", "#7B6F00"];

function geometryView(id, docId, count) {
  // Layers (toggle on and off, counts by kind), a plot of lines, polylines and text positions (wheel zooms, drag
  // pans, Fit resets, hover reads an entity), and the entity list (filter by kind; click in the plot selects).
  if (!count) return h("div", { class: "card mu" }, "No geometry extracted (not a drawing, or the drawing could not be read).");
  const el = h("div", { class: "stack" }, h("div", { class: "mu" }, "Loading geometry…"));
  api(`/api/memory/geometry?id=${enc(id)}&doc=${docId}`).then((g) => {
    const colour = Object.fromEntries(g.layers.map((l, i) => [l.name, LAYER_COLOURS[i % LAYER_COLOURS.length]]));
    const state = { off: new Set(), kind: "", selected: null, page: 0 };
    // 1. The drawing's extent, and the view box (zoom and pan change it).
    const xs = g.entities.flatMap((e) => e.points.map((p) => p[0])), ys = g.entities.flatMap((e) => e.points.map((p) => p[1]));
    const fit = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs) || 1, h: Math.max(...ys) - Math.min(...ys) || 1 };
    let view = { ...fit };
    const readout = h("div", { class: "m", style: { position: "absolute", right: "10px", bottom: "10px", background: "var(--pn)", border: "1px solid var(--ln)", borderRadius: "6px", padding: "4px 8px", fontSize: "11px" } }, "Hover an entity for its coordinates and text");
    const plot = svg("svg", { class: "chart", style: "height:520px;background:var(--code);cursor:grab" });
    const flipY = (y) => fit.y + fit.h - (y - fit.y);   // drawings count y upwards; the screen counts it downwards
    const drawPlot = () => {
      plot.setAttribute("viewBox", `${view.x} ${flipY(view.y + view.h)} ${view.w} ${view.h}`);
      const stroke = view.w / 900;
      const shapes = g.entities.filter((e) => !state.off.has(e.layer) && e.points.length).map((e) => {
        const on = { onmouseenter: () => { readout.textContent = `${e.id} · ${e.layer} · ${e.kind} · ${e.points.map((p) => `(${p[0]}, ${p[1]})`).slice(0, 4).join(" → ")}${e.text ? " · “" + e.text + "”" : ""}`; },
          onclick: () => { state.selected = e.id; drawList(); } };
        const c = colour[e.layer], sel = state.selected === e.id;
        if (e.kind.includes("TEXT") || e.points.length === 1) return svg("circle", { cx: e.points[0][0], cy: flipY(e.points[0][1]), r: stroke * (sel ? 6 : 3), fill: c, ...on });
        return svg("polyline", { points: e.points.map((p) => `${p[0]},${flipY(p[1])}`).join(" "), fill: "none", stroke: sel ? "var(--rd)" : c, "stroke-width": stroke * (sel ? 3 : 1.2), ...on });
      });
      fill(plot, shapes);
    };
    // Zoom at the pointer, and drag to pan.
    plot.onwheel = (e) => {
      e.preventDefault();
      const box = plot.getBoundingClientRect(), k = e.deltaY > 0 ? 1.2 : 1 / 1.2;
      const px = view.x + ((e.clientX - box.left) / box.width) * view.w, py = view.y + (1 - (e.clientY - box.top) / box.height) * view.h;
      view = { x: px - (px - view.x) * k, y: py - (py - view.y) * k, w: view.w * k, h: view.h * k };
      drawPlot();
    };
    plot.onmousedown = (e) => {
      const start = { x: e.clientX, y: e.clientY, view: { ...view } }, box = plot.getBoundingClientRect();
      const move = (m) => { view = { ...start.view, x: start.view.x - ((m.clientX - start.x) / box.width) * view.w, y: start.view.y + ((m.clientY - start.y) / box.height) * view.h }; drawPlot(); };
      const up = () => { document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); };
      document.addEventListener("mousemove", move); document.addEventListener("mouseup", up);
    };
    // 2. The layers.
    const layersCard = h("div", { class: "card" });
    const drawLayers = () => fill(layersCard, h("div", { class: "row lbl", style: { marginBottom: "8px" } }, h("span", { class: "grow" }, "Layers"), h("span", {}, "entities by kind")),
      g.layers.map((l) => h("label", { class: "row", style: { flexWrap: "nowrap", padding: "4px 0", cursor: "pointer", opacity: state.off.has(l.name) ? 0.45 : 1 } },
        h("input", { type: "checkbox", checked: !state.off.has(l.name), onchange: (e) => { if (e.target.checked) state.off.delete(l.name); else state.off.add(l.name); drawLayers(); drawPlot(); drawList(); } }),
        h("span", { class: "sq", style: { background: colour[l.name] } }), h("span", { class: "m grow ell" }, l.name),
        h("span", { class: "m mu", style: { fontSize: "11px" } }, Object.entries(l.counts).map(([k, n]) => `${n} ${k.toLowerCase()}`).join(" · ")))),
      h("div", { class: "row", style: { borderTop: "1px solid var(--ln)", marginTop: "6px", paddingTop: "6px" } }, h("span", { class: "grow" }, "all layers"), h("b", { class: "m" }, `${num(g.total)} entities`)),
      g.shown < g.total ? h("div", { class: "or", style: { fontSize: "12px" } }, `first ${num(g.shown)} entities drawn`) : null);
    // 3. The entity list.
    const listCard = h("div", { class: "card", style: { padding: 0 } });
    const drawList = () => {
      const kinds = [...new Set(g.entities.map((e) => e.kind))];
      let list = g.entities.filter((e) => !state.off.has(e.layer) && (!state.kind || e.kind === state.kind));
      if (state.selected) { const at = list.findIndex((e) => e.id === state.selected); if (at >= 0) state.page = Math.floor(at / 50); }
      const page = list.slice(state.page * 50, state.page * 50 + 50);
      fill(listCard, h("div", { class: "row", style: { padding: "10px 14px" } }, h("b", {}, "Entities"),
        ["", ...kinds].map((k) => h("button", { class: "chip" + (state.kind === k ? " chipOn" : ""), onclick: () => { state.kind = k; state.page = 0; drawList(); } }, k || "All kinds")), h("div", { class: "grow" }),
        h("span", { class: "m mu" }, `${state.page * 50 + 1}–${state.page * 50 + page.length} of ${num(list.length)}`),
        h("button", { class: "ib", onclick: () => { state.page = Math.max(0, state.page - 1); drawList(); } }, icon("left")),
        h("button", { class: "ib", style: { transform: "scaleX(-1)" }, onclick: () => { if ((state.page + 1) * 50 < list.length) { state.page++; drawList(); } } }, icon("left"))),
        h("table", { class: "t", style: { fontSize: "12px" } }, h("thead", {}, h("tr", {}, ["ID", "Layer", "Kind", "Coordinates", "Text"].map((x) => h("th", {}, x)))),
          h("tbody", {}, page.map((e) => h("tr", { class: state.selected === e.id ? "on" : "" }, h("td", { class: "m" }, e.id), h("td", { class: "m" }, e.layer), h("td", { class: "m mu" }, e.kind),
            h("td", { class: "m" }, e.points.map((p) => `(${p[0]}, ${p[1]})`).slice(0, 6).join(" → ") + (e.points.length > 6 ? ` … ${e.points.length} points` : "")), h("td", {}, e.text || "—"))))));
    };
    drawLayers(); drawPlot(); drawList();
    fill(el, h("div", { style: { display: "grid", gridTemplateColumns: "300px minmax(0, 1fr)", gap: "16px", alignItems: "start" } }, layersCard,
      h("div", { class: "card" }, h("div", { class: "row", style: { marginBottom: "8px" } }, h("b", {}, "Plot"), h("span", { class: "mu grow" }, "lines, polylines and text positions · wheel to zoom, drag to pan"),
        h("button", { class: "btn", onclick: () => { view = { ...fit }; drawPlot(); } }, "Fit")),
        h("div", { style: { position: "relative" } }, plot, readout))), listCard);
  }).catch((err) => fill(el, h("div", { class: "banner warn" }, err.message)));
  return el;
}

function citingView(id, path) {
  const el = h("div", { class: "card", style: { padding: 0 } }, h("div", { class: "mu", style: { padding: "14px" } }, "Loading…"));
  api(`/api/memory/citing?id=${enc(id)}&path=${enc(path)}`).then((page) => {
    const col = (n) => page.columns.indexOf(n);
    if (!page.rows.length) { fill(el, h("div", { class: "mu", style: { padding: "14px" } }, "No records cite this document.")); return; }
    fill(el, h("table", { class: "t" }, h("thead", {}, h("tr", {}, ["ID", "Kind", "Wording", "Page · clause", "Quote check"].map((x) => h("th", {}, x)))),
      h("tbody", {}, page.rows.map((r) => h("tr", { class: "click", onclick: () => { location.hash = `#/run/${enc(id)}/memory/records/${enc(r[col("id")])}`; } },
        h("td", { class: "m", style: { fontWeight: 600 } }, r[col("id")]), h("td", { class: "mu" }, r[col("kind")]), h("td", {}, r[col("wording")]),
        h("td", { class: "m mu" }, `p${String(r[col("source_page")]).replace(/^p/, "")} · ${r[col("clause")] || "—"}`),
        h("td", {}, h("span", { class: "tag " + (r[col("quote_checked")] ? "gr" : "rd") }, r[col("quote_checked")] ? "passed" : "failed")))))));
  }).catch((err) => fill(el, h("div", { class: "banner warn" }, err.message)));
  return el;
}
