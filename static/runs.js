// The start page (every run in the folder, filtered and sorted; pick two to compare; open a single file) and the
// setup page (choose the runs folder).
import { api, bar, compact, dialog, dur, enc, fill, h, icon, isNone, notLogged, num, saveSetting, setting, shortId, sortTable, toast, usd, when } from "./common.js";
import { topBar } from "./shell.js";

// Filters and picks survive leaving the page and coming back.
const state = { text: "", version: "", task: "", date: "", score: "", cost: "", picked: new Set() };
const DAY = 86400000;
const DATE_FILTERS = { "": "Any time", today: "Today", "7": "Last 7 days", "30": "Last 30 days" };
const SCORE_FILTERS = { "": "Any", graded: "Graded", ungraded: "Not graded", high: "0.5 or more", low: "Below 0.5" };
const COST_FILTERS = { "": "Any", lt1: "Under $1", "1to5": "$1 – $5", "5to15": "$5 – $15", gt15: "Over $15", none: "Not logged" };
const STATUS_COLOURS = { graded: "var(--gr)", "not graded": "var(--fa)", "cut short": "var(--or)" };

// ---------------------------------------------------------------------------------------------- run list
export async function runsPage(app) {
  // 1. The runs; with no folder chosen yet, the setup page instead.
  const list = await api("/api/runs");
  if (!list.folders.length) return setupPage(app);
  const rows = list.rows;

  // 2. The parts redrawn as filters change.
  const tableHolder = h("div", { class: "card", style: { padding: 0 } });
  const countLine = h("span", { class: "mu" });
  const pickedLine = h("span", { class: "mu" });
  const compareButton = h("button", { class: "btn btnp", onclick: () => {
    const [a, b] = [...state.picked];
    location.hash = `#/run/${enc(a)}/compare?mode=runs&b=${enc(b)}`;
  } }, "Compare runs");
  const filterHolder = h("div", { class: "card row", style: { padding: "10px 12px", gap: "10px" } });

  function shown() {
    // Search, version, task, date, score and cost.
    const now = Date.now();
    return rows.filter((r) => {
      const text = (r.run_id + " " + r.task + " " + r.path).toLowerCase();
      if (state.text && !text.includes(state.text.toLowerCase())) return false;
      if (state.version && r.harness !== state.version) return false;
      if (state.task && r.task !== state.task) return false;
      const started = r.started ? new Date(r.started).getTime() : NaN;
      if (state.date === "today" && !(new Date(started).toDateString() === new Date().toDateString())) return false;
      if ((state.date === "7" || state.date === "30") && !(now - started <= Number(state.date) * DAY)) return false;
      if (state.score === "graded" && isNone(r.score)) return false;
      if (state.score === "ungraded" && !isNone(r.score)) return false;
      if (state.score === "high" && !(r.score >= 0.5)) return false;
      if (state.score === "low" && !(r.score < 0.5)) return false;
      const c = r.cost_usd;
      if (state.cost === "none" && !isNone(c)) return false;
      if (state.cost === "lt1" && !(c < 1)) return false;
      if (state.cost === "1to5" && !(c >= 1 && c < 5)) return false;
      if (state.cost === "5to15" && !(c >= 5 && c < 15)) return false;
      if (state.cost === "gt15" && !(c >= 15)) return false;
      return true;
    });
  }

  function drawPicks() {
    pickedLine.textContent = state.picked.size ? `${state.picked.size} run${state.picked.size > 1 ? "s" : ""} selected` : "Pick two runs to compare";
    compareButton.disabled = state.picked.size !== 2;
  }

  function drawFilters() {
    // Version chips with counts, then the selects.
    const versions = {};
    rows.forEach((r) => { versions[r.harness] = (versions[r.harness] || 0) + 1; });
    const chip = (value, label, count) => h("button", { class: "chip" + (state.version === value ? " chipOn" : ""), onclick: () => { state.version = value; drawAll(); } },
      label, h("span", { class: "fa m" }, count));
    const select = (key, label, options) => [h("span", { class: "mu" }, label), h("select", { class: "fld", onchange: (e) => { state[key] = e.target.value; drawAll(); } },
      Object.entries(options).map(([v, t]) => h("option", { value: v, selected: state[key] === v }, t)))];
    const tasks = Object.fromEntries([["", "All tasks"], ...[...new Set(rows.map((r) => r.task).filter(Boolean))].sort().map((t) => [t, t])]);
    fill(filterHolder, 
      h("span", { class: "lbl" }, "Version"), chip("", "All", rows.length),
      Object.entries(versions).sort().map(([v, n]) => chip(v, v, n)),
      h("span", { style: { width: "1px", height: "20px", background: "var(--ln2)" } }),
      select("task", "Task", tasks), select("date", "Date", DATE_FILTERS), select("score", "Score", SCORE_FILTERS), select("cost", "Cost", COST_FILTERS),
      h("div", { class: "grow" }),
      h("button", { class: "btn", onclick: () => { Object.assign(state, { text: "", version: "", task: "", date: "", score: "", cost: "" }); search.value = ""; drawAll(); } }, "Clear filters"));
  }

  function drawTable() {
    const visible = shown();
    countLine.textContent = `${visible.length} of ${rows.length} runs · folder scanned ${list.scanned_at.slice(11, 16)}`;
    const table = sortTable([
      { label: "", render: (r) => h("input", { type: "checkbox", checked: state.picked.has(r.run_id), onclick: (e) => e.stopPropagation(), onchange: (e) => {
        if (e.target.checked) state.picked.add(r.run_id); else state.picked.delete(r.run_id);
        if (state.picked.size > 2) state.picked.delete([...state.picked][0]);
        drawTable(); drawPicks();
      } }) },
      { label: "Started", key: "started", render: (r) => h("span", { class: "m mu", style: { whiteSpace: "nowrap" } }, when(r.started)) },
      { label: "Run id", key: "run_id", render: (r) => h("a", { class: "m", style: { whiteSpace: "nowrap" }, href: `#/run/${enc(r.run_id)}/overview`, title: r.path }, shortId(r.run_id)) },
      { label: "Task", key: "task", render: (r) => r.task || notLogged() },
      { label: "Harness", key: "harness", render: (r) => h("span", { class: "badge" }, r.harness) },
      { label: "Score", key: "score", render: (r) => isNone(r.score) ? h("span", { class: "fa m" }, "not graded")
        : h("span", { class: "row", style: { gap: "8px", flexWrap: "nowrap" } }, h("span", { class: "m" }, r.score.toFixed(2)), bar(r.score, "var(--gr)", 48)) },
      { label: "Cost", key: "cost_usd", num: true, render: (r) => isNone(r.cost_usd) ? notLogged() : usd(r.cost_usd) },
      { label: "Calls", key: "calls", num: true, render: (r) => r.calls ? num(r.calls) : "—" },
      { label: "Tokens in", key: "input_tokens", num: true, render: (r) => isNone(r.input_tokens) ? notLogged() : compact(r.input_tokens) },
      { label: "Time", key: "seconds", num: true, render: (r) => isNone(r.seconds) ? notLogged() : dur(r.seconds) },
      { label: "Status · log", key: "status", render: (r) => h("span", { class: "row", style: { gap: "6px", flexWrap: "nowrap", whiteSpace: "nowrap" } },
        h("span", { class: "dot", style: { background: STATUS_COLOURS[r.status] } }), r.status[0].toUpperCase() + r.status.slice(1),
        h("span", { class: "fa" }, "· " + r.coverage)) },
    ], visible, { sortKey: "started", asc: false, onRow: (tr, r) => {
      tr.classList.add("click");
      if (state.picked.has(r.run_id)) tr.classList.add("on");
      tr.onclick = () => { location.hash = `#/run/${enc(r.run_id)}/overview`; };
    } });
    fill(tableHolder, h("div", { class: "tablewrap" }, table),
      visible.length ? null : h("div", { class: "mu", style: { padding: "20px" } }, "No runs match these filters."));
  }
  const drawAll = () => { drawFilters(); drawTable(); };

  // 3. The search box sits in the top bar.
  const search = h("input", { class: "fld", style: { width: "300px", border: "0", background: "transparent" }, placeholder: "Search run id or task", value: state.text,
    oninput: (e) => { state.text = e.target.value; drawTable(); } });
  const searchBox = h("label", { class: "fld row", style: { gap: "6px", padding: "0 0 0 10px" } }, icon("search"), search);

  // 4. The coverage of the folder's logs, and the files that could not be read.
  const coverage = {};
  rows.forEach((r) => { coverage[r.coverage] = (coverage[r.coverage] || 0) + 1; });
  const coverageCard = h("div", { class: "card", style: { flex: "1 1 360px" } }, h("h3", { style: { marginBottom: "8px" } }, "Log coverage in this folder"),
    Object.entries(coverage).map(([what, n]) => h("div", { class: "row", style: { gap: "6px" } },
      h("span", { class: "dot", style: { background: what === "full" ? "var(--gr)" : "var(--or)" } }), `${n} · ${what}`)),
    list.unreadable.length ? h("div", { class: "row", style: { gap: "6px" } }, h("span", { class: "dot", style: { background: "var(--rd)" } }),
      `${list.unreadable.length} file${list.unreadable.length > 1 ? "s" : ""} could not be read · `,
      h("a", { onclick: () => dialog("Files that could not be read", h("div", { style: { padding: "16px 20px" } },
        list.unreadable.map((u) => h("div", { style: { marginBottom: "10px" } }, h("div", { class: "m" }, u.path), h("div", { class: "rd" }, u.error))))) }, "show")) : null);

  // 5. The page.
  drawFilters(); drawTable(); drawPicks();
  fill(app, 
    topBar([h("span", { class: "row", style: { gap: "8px" } }, h("b", { style: { color: "var(--tx)" } }, "Run log viewer"), icon("folder"), h("span", { class: "m", title: list.folders.join("\n") }, shortPath(list.folders[0])),
      h("a", { class: "btn", href: "#/setup" }, "Change folder"))], searchBox),
    h("div", { class: "page stack" },
      h("div", { class: "row", style: { alignItems: "flex-end" } },
        h("div", { class: "grow" }, h("h1", { style: { fontSize: "22px", margin: "0 0 4px" } }, "Runs"),
          h("div", { class: "row" }, countLine, h("button", { class: "chip", onclick: () => runsPage(app) }, "Rescan"))),
        pickedLine, compareButton, openFileButton()),
      filterHolder, tableHolder,
      h("div", { class: "row", style: { alignItems: "stretch", gap: "16px" } }, dropZone("Drop a run log (.jsonl), a kit trajectory.json or a models.jsonl anywhere on this page to open it."), coverageCard)));
  wholePageDrop();
}

function shortPath(path) {
  // The folder's last three parts.
  const parts = path.split("/").filter(Boolean);
  return (parts.length > 3 ? "…/" : "/") + parts.slice(-3).join("/");
}

// ---------------------------------------------------------------------------------------------- opening a file
export async function openFile(file) {
  // A file read into the viewer's memory only, then opened.
  try {
    const text = await file.text();
    const answer = await api(`/api/open?name=${enc(file.name)}`, text);
    location.hash = `#/run/${enc(answer.run_id)}/overview`;
  } catch (err) {
    dialog(`Can't read ${file.name}`, h("div", { style: { padding: "16px 20px" } },
      h("p", {}, "It is not a run log, a kit trajectory or a counts log the viewer can read."), h("p", { class: "rd m" }, err.message)));
  }
}

export function openFileButton() {
  const input = h("input", { type: "file", accept: ".jsonl,.json,.log,.txt", hidden: true, onchange: () => input.files[0] && openFile(input.files[0]) });
  return h("span", {}, input, h("button", { class: "btn", onclick: () => input.click() }, icon("upload"), "Open log file"));
}

export function dropZone(text) {
  const input = h("input", { type: "file", accept: ".jsonl,.json,.log,.txt", hidden: true, onchange: () => input.files[0] && openFile(input.files[0]) });
  return h("div", { class: "drop", style: { flex: "2 1 460px" } }, icon("upload", 18), h("span", { class: "grow" }, text), input,
    h("button", { class: "btn", onclick: () => input.click() }, "Pick a file…"));
}

function wholePageDrop() {
  // Dropping a file anywhere on the page opens it.
  let shade = null;
  document.ondragover = (e) => { e.preventDefault(); if (!shade) { shade = h("div", { class: "dropall" }, "Drop to open the log"); document.body.append(shade); } };
  document.ondragleave = (e) => { if (!e.relatedTarget && shade) { shade.remove(); shade = null; } };
  document.ondrop = (e) => {
    e.preventDefault();
    if (shade) { shade.remove(); shade = null; }
    if (e.dataTransfer.files[0]) openFile(e.dataTransfer.files[0]);
  };
}

// ---------------------------------------------------------------------------------------------- setup
export async function setupPage(app) {
  // 1. The folder now, and the folders used before (kept in this browser).
  const list = await api("/api/runs");
  const recent = setting("folders") || [];
  const input = h("input", { class: "fld m grow", value: list.folders[0] || (recent[0] && recent[0].path) || "", placeholder: "/path/to/runs" });
  const result = h("div");
  const openButton = h("button", { class: "btn btnp", disabled: !list.folders.length, onclick: () => { location.hash = "#/"; } }, "Open runs");

  // 2. Checking a folder: the server scans it (in memory only) and says what it found.
  async function check(path) {
    input.value = path;
    try {
      const found = await api("/api/folder", { path });
      const versions = [...new Set(found.rows.map((r) => r.harness))].join(", ");
      const bad = found.unreadable.length ? ` · ${found.unreadable.length} can't be read and will be listed separately` : "";
      fill(result, h("div", { class: "banner", style: { background: "var(--grs)", color: "var(--gr)" } }, icon("check"), `Found ${found.rows.length} runs${bad}`));
      openButton.disabled = false;
      openButton.textContent = `Open ${found.rows.length} runs`;
      const entry = { path: found.folders[0], when: new Date().toISOString(), summary: `${found.rows.length} runs · ${versions || "no runs"}` };
      saveSetting("folders", [entry, ...recent.filter((r) => r.path !== entry.path)].slice(0, 6));
    } catch (err) {
      fill(result, h("div", { class: "banner warn" }, err.message));
      openButton.disabled = true;
    }
  }

  // 3. The page.
  const card = (title, text) => h("div", { class: "card", style: { flex: "1 1 200px" } }, h("div", { style: { fontWeight: 500, marginBottom: "4px" } }, title), h("div", { class: "mu" }, text));
  fill(app, topBar(),
    h("div", { class: "page", style: { maxWidth: "760px", margin: "0 auto", paddingTop: "48px" } },
      h("h1", { style: { fontSize: "28px", margin: "0 0 8px" } }, "Open your runs"),
      h("p", { class: "mu", style: { marginTop: 0 } }, "Type the folder your harness writes dev-run logs to. The viewer lists every run in it and only reads the files."),
      h("div", { class: "card stack" },
        h("div", { class: "lbl" }, "Runs folder"),
        h("div", { class: "row" }, input, h("button", { class: "btn", onclick: () => check(input.value.trim()) }, "Check")),
        result,
        recent.length ? h("div", { class: "lbl" }, "Recent folders") : null,
        recent.map((r) => h("button", { class: "opt" + (r.path === list.folders[0] ? " optOn" : ""), onclick: () => check(r.path) },
          icon("folder"), h("div", { class: "grow" }, h("div", { class: "m" }, r.path), h("div", { class: "mu" }, r.summary)), h("span", { class: "mu" }, when(r.when)))),
        h("div", { class: "row" }, h("div", { class: "grow" }), openButton)),
      h("div", { style: { margin: "20px 0" } }, dropZone("Or open a single log file: drop it here or pick it. Run logs (.jsonl), kit trajectory.json and models.jsonl files open.")),
      h("div", { class: "row", style: { alignItems: "stretch", gap: "12px" } },
        card("Local only", "Runs on this machine. Nothing is uploaded or sent anywhere."),
        card("Read-only", "Log files are never changed, moved or renamed."),
        h("div", { class: "card", style: { flex: "1 1 200px" } }, h("div", { style: { fontWeight: 500, marginBottom: "4px" } }, "Start it again with"),
          h("div", { class: "m mu" }, `python3 viewer.py ${input.value || "FOLDER"}`)))));
  wholePageDrop();
  if (!list.folders.length && !recent.length) toast("Choose the folder that holds your runs");
}
