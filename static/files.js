// The Files tab: the run folder as a tree (folders open and close; sizes), and a preview of the file clicked:
// Markdown rendered (with Source), text, JSON and code with line numbers, a workbook as sheet tabs (Show formulas), a
// zip's members (each opens here), anything else as name, size and Download. Files the harness left out are listed.
import { api, bytes, codeLines, copy, enc, fill, h, icon } from "./common.js";
import { renderMarkdown } from "./markdown.js";
import { missingState } from "./missing.js";


export function filesTab(run, id, data) {
  if (!data.run_folder) return { el: missingState(run, id, data, "files") };
  const state = { open: new Set([""]), path: "", tree: null };
  const treePane = h("div", { style: { overflow: "auto", flex: 1, padding: "6px 0" } });
  const preview = h("div", { style: { overflow: "auto", minWidth: 0 } });
  const el = h("div", { style: { display: "grid", gridTemplateColumns: "340px minmax(0, 1fr)", height: "calc(100vh - 91px)" } },
    h("div", { style: { borderRight: "1px solid var(--ln)", display: "flex", flexDirection: "column", background: "var(--pn)", minHeight: 0 } },
      h("div", { style: { padding: "12px 14px", borderBottom: "1px solid var(--ln)" } }, h("div", { class: "m", style: { fontWeight: 600, wordBreak: "break-all" } }, data.run_folder.split("/").pop() + "/"),
        h("div", { class: "mu", style: { fontSize: "12px" } }, "read-only")),
      treePane, leftOutNote(data)),
    preview);

  function drawTree() {
    // Folders first; a click opens a folder or previews a file. The tree keeps its open folders.
    const rows = [];
    const walk = (node, depth) => {
      for (const child of node.children) {
        const open = state.open.has(child.path);
        rows.push(h("div", { class: "row" + (child.path === state.path ? " on" : ""), style: { flexWrap: "nowrap", padding: `3px 12px 3px ${12 + depth * 16}px`, cursor: "pointer", background: child.path === state.path ? "var(--acs)" : "" },
          onclick: () => { if (child.is_folder) { if (open) state.open.delete(child.path); else state.open.add(child.path); drawTree(); } else location.hash = `#/run/${enc(id)}/files?path=${enc(child.path)}`; } },
          h("span", { class: "fa", style: { width: "10px", fontSize: "10px" } }, child.is_folder ? (open ? "▾" : "▸") : ""), child.is_folder ? icon("folder") : h("span", { style: { width: "14px" } }, "·"),
          h("span", { class: "m grow ell", title: child.name, style: { color: child.is_folder ? "var(--or)" : "" } }, child.name + (child.is_folder ? "/" : "")), h("span", { class: "m fa", style: { fontSize: "11px" } }, bytes(child.size))));
        if (child.is_folder && open) walk(child, depth + 1);
      }
    };
    walk(state.tree, 0);
    fill(treePane, h("div", { class: "mu", style: { padding: "0 14px 6px", fontSize: "12px" } }, `${countFiles(state.tree)} files · ${bytes(state.tree.size)}`), rows);
  }

  async function show(path) {
    // The preview of one file (or zip member "<zip>!<member>"), by kind.
    state.path = path.split("!")[0];
    for (let p = state.path; p.includes("/"); ) { p = p.slice(0, p.lastIndexOf("/")); state.open.add(p); }
    drawTree();
    fill(preview, h("div", { class: "mu", style: { padding: "20px" } }, "Loading…"));
    let f;
    try { f = await api(`/api/file?id=${enc(id)}&path=${enc(path)}`); } catch (err) { fill(preview, h("div", { class: "banner warn", style: { margin: "20px" } }, err.message)); return; }
    const raw = `/api/file-raw?id=${enc(id)}&path=${enc(path)}`;
    const mode = { source: false, formulas: false, sheet: 0 };
    const body = h("div", { style: { padding: "16px 20px" } });
    const bar = h("div", { class: "row", style: { padding: "10px 16px", borderBottom: "1px solid var(--ln)", background: "var(--pn)", position: "sticky", top: 0, zIndex: 2 } });
    const drawBody = () => {
      fill(bar, path.includes("!") ? h("a", { class: "btn", href: `#/run/${enc(id)}/files?path=${enc(path.split("!")[0])}` }, icon("left"), path.split("!")[0].split("/").pop()) : null,
        h("b", { class: "m", style: { wordBreak: "break-all" } }, path.split("!").pop()), h("span", { class: "badge" }, f.kind), h("span", { class: "m mu" }, bytes(f.size)), h("div", { class: "grow" }),
        f.kind === "markdown" ? h("div", { class: "seggroup" }, h("button", { class: "seg" + (!mode.source ? " segOn" : ""), onclick: () => { mode.source = false; drawBody(); } }, "Rendered"),
          h("button", { class: "seg" + (mode.source ? " segOn" : ""), onclick: () => { mode.source = true; drawBody(); } }, "Source")) : null,
        f.kind === "workbook" ? h("button", { class: "chip" + (mode.formulas ? " chipOn" : ""), onclick: () => { mode.formulas = !mode.formulas; drawBody(); } }, "Show formulas") : null,
        f.text !== null ? h("button", { class: "btn", onclick: () => copy(f.text, "Copied file") }, "Copy") : null,
        h("a", { class: "btn", href: raw }, "Download"));
      if (f.kind === "markdown" && !mode.source) fill(body, renderMarkdown(f.text));
      else if (f.text !== null) fill(body, h("div", { class: "code", style: { border: "1px solid var(--ln)", borderRadius: "8px" } }, codeLines(f.text, 0, 50000)));
      else if (f.kind === "workbook") fill(body, workbook(f, mode, drawBody));
      else if (f.kind === "zip") fill(body, h("div", { class: "card", style: { padding: 0 } }, h("div", { class: "row", style: { padding: "10px 14px" } }, h("b", {}, `${f.members.length} members`), h("span", { class: "mu" }, "click one to open it here")),
        h("table", { class: "t" }, h("tbody", {}, f.members.map(([name, memberSize]) => h("tr", { class: "click", onclick: () => { location.hash = `#/run/${enc(id)}/files?path=${enc(path + "!" + name)}`; } },
          h("td", { class: "m" }, name), h("td", { class: "num" }, bytes(memberSize))))))));
      else fill(body, h("div", { class: "card" }, h("div", { class: "m", style: { fontWeight: 600 } }, f.name), h("div", { class: "mu", style: { margin: "6px 0 12px" } }, `${bytes(f.size)} · ${f.note}`),
        h("a", { class: "btn btnp", href: raw }, "Download")));
    };
    drawBody();
    fill(preview, bar, body);
  }

  async function update(_rest, query) {
    // The tree is read once; the URL picks the file shown (default: the run's summary.md, else the first file).
    if (!state.tree) state.tree = await api(`/api/files?id=${enc(id)}`);
    const path = query.path || firstFile(state.tree, (n) => n.name.endsWith("summary.md")) || firstFile(state.tree, () => true) || "";
    if (path) show(path); else { drawTree(); fill(preview, h("div", { class: "mu", style: { padding: "20px" } }, "Nothing here.")); }
  }
  return { el, update };
}

function workbook(f, mode, redraw) {
  // Sheet tabs, then the chosen sheet as a grid of values (or formulas, where a cell holds one).
  const sheet = f.sheets[mode.sheet] || f.sheets[0];
  if (!sheet) return h("div", { class: "mu" }, "No sheets.");
  const letters = (n) => { let s = ""; for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
  const width = Math.max(0, ...sheet.rows.map((r) => r.length));
  return h("div", { class: "stack" },
    h("div", { class: "row" }, f.sheets.map((s, i) => h("button", { class: "chip" + (i === mode.sheet ? " chipOn" : ""), onclick: () => { mode.sheet = i; redraw(); } }, s.name))),
    h("div", { class: "card", style: { padding: 0, overflow: "auto", maxHeight: "70vh" } }, h("table", { class: "t", style: { fontSize: "12px" } },
      h("thead", {}, h("tr", {}, h("th", {}), Array.from({ length: width }, (_, j) => h("th", {}, letters(j))))),
      h("tbody", {}, sheet.rows.map((r, i) => h("tr", {}, h("td", { class: "fa m" }, i + 1), Array.from({ length: width }, (_, j) => {
        const formula = (sheet.formulas[i] || [])[j];
        return h("td", { class: "m", title: formula ? "=" + formula : null, style: formula ? { backgroundImage: "linear-gradient(225deg, var(--ac) 6px, transparent 6px)" } : null },
          mode.formulas && formula ? "=" + formula : r[j] || "");
      })))))),
    sheet.clipped ? h("div", { class: "mu" }, "This sheet is larger than shown here; download it for all of it.") : null);
}

function firstFile(node, test) {
  for (const child of node.children) {
    if (!child.is_folder && test(child)) return child.path;
    if (child.is_folder) { const found = firstFile(child, test); if (found) return found; }
  }
  return "";
}

function countFiles(node) { return node.children.reduce((n, c) => n + (c.is_folder ? countFiles(c) : 1), 0); }

function leftOutNote(data) {
  // Files the harness left out of the scripts' folder copy; or, without that copy, that it is not in this run.
  if (!data.work_folder) return h("div", { style: { margin: "8px", padding: "10px 12px", borderRadius: "8px", background: "var(--sk)", fontSize: "12px" } }, h("b", {}, "Scripts' folder: not in this run. "),
    h("span", { class: "mu" }, "The copy of the model's working folder (<run id>.work/) is not next to this run's log."));
  if (!data.left_out.length) return null;
  return h("div", { style: { margin: "8px", padding: "10px 12px", borderRadius: "8px", background: "var(--ors)", fontSize: "12px" } }, h("b", { class: "or" }, `Left out: ${data.left_out.length} files too big to copy`),
    data.left_out.slice(0, 20).map((l) => h("div", { class: "m" }, l)), h("div", { class: "mu" }, "Listed in LEFT_OUT.txt in the scripts' folder."));
}
