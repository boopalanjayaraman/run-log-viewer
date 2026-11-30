// The Overview tab: score and totals, charts over the run, where the money went, the most expensive calls, folds,
// what the log holds, and the run's settings. An older run without model calls gets the partial layout.
import { bar, compact, copyButton, dur, enc, h, icon, isNone, notLogged, num, pct, roleColours, tsv, usd } from "./common.js";
import { legend, runCharts, toolSteps } from "./charts.js";

export function overviewTab(run, id) {
  const colours = roleColours(run.calls.map((c) => c.role));
  const page = run.calls.length ? fullOverview(run, id, colours) : partialOverview(run, id);
  return { el: h("div", { class: "page stack" }, page) };
}

// ---------------------------------------------------------------------------------------------- pieces
function stat(label, value, sub) {
  return h("div", { class: "card stat" }, h("div", { class: "lbl" }, label),
    h("div", { class: "v" }, isNone(value) ? notLogged() : value), h("div", { class: "s" }, sub));
}

function scoreCard(run) {
  // The score and up to four of its parts, as the grader named them.
  const g = run.grade;
  if (!g || isNone(g.score)) return stat("Score", h("span", { class: "nl" }, "not graded"), "no grade found for this run");
  const parts = Object.entries(g.parts).filter(([k]) => k !== "combined_score").slice(0, 4);
  return stat("Score", g.score.toFixed(2), parts.length ? parts.map(([k, v]) => h("span", { style: { marginRight: "10px" } }, `${k} `, h("span", { class: "m" }, (+v).toFixed(2)))) : "parts not in this log");
}

function costCheckLine(check) {
  // Whether the viewer's total matches the run's own cost report, to the cent.
  if (!check) return h("span", { class: "fa" }, "no cost report found to check against");
  if (check.matches) return h("span", { class: "gr row", style: { gap: "4px" }, title: check.source }, icon("check"), "matches run cost report");
  return h("span", { class: "rd", title: check.source }, `differs from run cost report ${usd(check.report_usd, 4)}`);
}

function banner(run) {
  // For a log without content: what kind of log it is, and what it does not hold.
  if (run.header.content_logged) return null;
  const titles = { "kit folder": "Opened from a competition-kit trial folder", "kit file": "Opened from a single kit file" };
  const title = titles[run.header.source] || "This run log holds numbers only";
  return h("div", { class: "banner" }, icon("info", 16), h("div", {},
    h("div", { style: { fontWeight: 500 } }, title),
    h("div", { class: "mu" }, "Missing data says \"not logged\" below; nothing is estimated. Not in this log: " + run.missing.join("; ") + ".")));
}

function holdingsCard(run) {
  return h("div", { class: "card" }, h("div", { class: "cardhead" }, h("h3", {}, "What this log holds")),
    run.holdings.map((x) => h("div", { class: "row", style: { padding: "5px 0", flexWrap: "nowrap" } },
      h("span", { class: x.logged ? "gr" : "fa", style: { width: "16px" } }, x.logged ? icon("check") : "–"),
      h("span", { class: "grow" }, x.what), h("span", { class: x.logged ? "mu" : "fa" }, x.value))),
    run.header.notes.length ? h("div", { class: "fa", style: { fontSize: "12px", marginTop: "8px" } }, "Pieced together: " + run.header.notes.join("; ")) : null);
}

function settingsCard(run) {
  // The run header's model, harness, settings and limits, flattened.
  const rows = [["Model", run.header.model], ["Harness", run.header.harness]];
  const flatten = (prefix, obj) => Object.entries(obj || {}).forEach(([k, v]) => {
    if (v && typeof v === "object" && !Array.isArray(v)) flatten(prefix + k + ".", v);
    else rows.push([prefix + k, JSON.stringify(v)]);
  });
  flatten("settings.", run.header.settings);
  flatten("limits.", run.header.limits);
  return h("div", { class: "card" }, h("div", { class: "cardhead" }, h("h3", {}, "Settings and limits"), h("div", { class: "grow" }), h("span", { class: "fa" }, "from the run header")),
    rows.map(([k, v]) => h("div", { class: "row", style: { padding: "4px 0", flexWrap: "nowrap" } },
      h("span", { class: "mu grow ell" }, k), h("span", { class: "m ell", style: { maxWidth: "55%" } }, v || notLogged()))));
}

// ---------------------------------------------------------------------------------------------- full layout
function fullOverview(run, id, colours) {
  const t = run.totals;
  const folds = run.folds.length;
  const retries = run.calls.reduce((s, c) => s + (c.retries || 0), 0);
  const inModels = run.calls.reduce((s, c) => s + (c.duration_s || 0), 0);

  // 1. The numbers.
  const stats = h("div", { class: "stats" },
    scoreCard(run),
    stat("Model calls", num(run.calls.length), `${folds} folds · ${retries} retries · ${t.refused} no answer`),
    stat("Tokens in", compact(t.input_tokens), `cached ${compact(t.cached_tokens)} · ${pct(t.input_tokens ? t.cached_tokens / t.input_tokens : null)}`),
    stat("Tokens out", compact(t.output_tokens), `thinking ${compact(t.thinking_tokens)} (count only)`),
    stat("Cost", usd(t.cost_usd), costCheckLine(run.cost_check)),
    stat("Time", isNone(run.wall_seconds) ? null : dur(run.wall_seconds), `in model calls ${dur(inModels)}`));

  // 2. The charts.
  const charts = h("div", { class: "card" },
    h("div", { class: "cardhead" }, h("h3", {}, "Over the run"), legend(colours), h("div", { class: "grow" }), h("span", { class: "m fa", style: { fontSize: "12px" } }, "hover a bar for its numbers · click to open the call")),
    runCharts(run, id, colours));

  // 3. Where the money went, and the ten most expensive calls.
  const top = [...run.calls].sort((a, b) => (b.cost_usd || 0) - (a.cost_usd || 0)).slice(0, 10);
  const expensive = h("div", { class: "card" },
    h("div", { class: "cardhead" }, h("h3", {}, "10 most expensive calls"), h("div", { class: "grow" }), h("a", { href: `#/run/${enc(id)}/calls?sort=cost` }, "Open sorted by cost →")),
    top.map((c) => h("a", { class: "row", href: `#/run/${enc(id)}/calls/${c.seq}`, style: { padding: "6px 0", flexWrap: "nowrap", color: "var(--tx)", textDecoration: "none" } },
      h("span", { class: "m", style: { width: "44px", color: "var(--ac)" } }, "#" + c.seq), h("span", { class: "grow ell" }, c.purpose || c.role),
      h("span", { class: "m mu" }, compact(c.input_tokens)), h("span", { class: "m", style: { width: "64px", textAlign: "right" } }, usd(c.cost_usd, 3)))));

  return [banner(run), stats, charts,
    h("div", { class: "grid2" }, moneyCard(run, colours), expensive),
    h("div", { class: "grid3" }, foldsCard(run, id), holdingsCard(run), settingsCard(run))];
}

function moneyCard(run, colours) {
  // Cost by token type (when prices are logged) and by role.
  const t = run.totals, s = run.cost_split;
  let split;
  if (s && (s.uncached_input_usd + s.cached_input_usd + s.output_usd) > 0) {
    const sum = s.uncached_input_usd + s.cached_input_usd + s.output_usd;
    const parts = [["uncached input", s.uncached_input_usd, "var(--ac)"], ["cached input", s.cached_input_usd, "var(--te)"], ["output incl. thinking", s.output_usd, "var(--or)"]];
    split = [h("div", { class: "split" }, parts.map(([, v, c]) => h("div", { style: { flex: v / sum + " 1 0", background: c } }))),
      h("div", { class: "row", style: { gap: "14px", fontSize: "12px", marginTop: "6px" } }, parts.map(([k, v, c]) => h("span", { class: "row", style: { gap: "5px" } }, h("span", { class: "sq", style: { background: c } }), `${k} ${usd(v)} · ${pct(v / sum)}`)))];
  } else {
    split = h("div", { class: "fa" }, "By token type: prices not logged in the run header.");
  }
  const rows = run.roles.map((r) => [r.role, r.calls + r.refused, r.input_tokens, r.input_tokens ? r.cached_tokens / r.input_tokens : null, r.output_tokens, r.cost_usd]);
  const table = h("table", { class: "t" },
    h("thead", {}, h("tr", {}, ["Role", "Calls", "Tokens in", "Cached", "Out", "Cost", "Share of cost"].map((x, i) => h("th", { class: i ? "num" : "" }, x)))),
    h("tbody", {}, rows.map(([role, calls, inp, cached, out, cost]) => h("tr", {},
      h("td", {}, h("span", { class: "row", style: { gap: "6px" } }, h("span", { class: "sq", style: { background: colours[role] } }), role || "no role")),
      h("td", { class: "num" }, num(calls)), h("td", { class: "num" }, compact(inp)), h("td", { class: "num" }, pct(cached)),
      h("td", { class: "num" }, compact(out)), h("td", { class: "num" }, usd(cost)),
      h("td", { class: "num" }, h("span", { class: "row", style: { gap: "8px", justifyContent: "flex-end", flexWrap: "nowrap" } }, bar(t.cost_usd ? cost / t.cost_usd : 0, colours[role]), h("span", { class: "m fa" }, pct(t.cost_usd ? cost / t.cost_usd : null))))))));
  return h("div", { class: "card" },
    h("div", { class: "cardhead" }, h("h3", {}, "Where the money went"), h("div", { class: "grow" }),
      copyButton("Copy table", () => tsv([["role", "calls", "tokens in", "cached share", "out", "cost usd"], ...rows]))),
    h("div", { class: "lbl", style: { marginBottom: "6px" } }, "By token type"), split,
    h("div", { style: { marginTop: "16px" } }, table));
}

function foldsCard(run, id) {
  // Each summary call with input before and after; each cut with its note. The first eight; the rest are on Flags.
  const rows = run.folds.slice(0, 8);
  return h("div", { class: "card" }, h("div", { class: "cardhead" }, h("h3", {}, "Folds"), h("div", { class: "grow" }), h("span", { class: "fa" }, `${run.folds.length} in this run`)),
    run.folds.length ? h("table", { class: "t" },
      h("thead", {}, h("tr", {}, ["Call", "Before", "After", "Summary"].map((x, i) => h("th", { class: i ? "num" : "" }, x)))),
      h("tbody", {}, rows.map((r) => h("tr", { title: r.note },
        h("td", {}, h("a", { class: "m", href: `#/run/${enc(id)}/calls/${r.seq}` }, "#" + r.seq), r.kind === "cut" ? h("span", { class: "tag or", style: { marginLeft: "6px" } }, "cut") : null),
        h("td", { class: "num" }, num(r.before_tokens)), h("td", { class: "num" }, num(r.after_tokens)),
        h("td", { class: "num" }, r.kind === "summary" ? num(r.summary_tokens) + " out" : "—")))))
      : h("div", { class: "mu" }, "No folds: no summary calls, and no cuts logged."),
    run.folds.length > 8 ? h("a", { href: `#/run/${enc(id)}/flags`, style: { display: "block", marginTop: "8px" } }, `All ${run.folds.length} on Flags →`) : null);
}

// ---------------------------------------------------------------------------------------------- partial layout
function partialOverview(run, id) {
  // An older run with tool calls only: what it holds, with the rest labelled "not logged".
  const names = [...new Set(run.tools.map((t) => t.name))];
  const colours = roleColours(names);
  const clippedCount = run.tools.filter((t) => t.clipped).length;
  const byTool = names.map((n) => {
    const ts = run.tools.filter((t) => t.name === n);
    return [n, ts.length, ts.reduce((s, t) => s + (t.result_chars || 0), 0), ts.some((t) => t.returned_chars !== null) ? ts.reduce((s, t) => s + (t.returned_chars || 0), 0) : null];
  }).sort((a, b) => b[1] - a[1]);
  const usable = run.flags.filter((f) => !f.not_logged && f.kind !== "where the money went");
  const counts = {};
  usable.forEach((f) => { counts[f.kind] = (counts[f.kind] || 0) + 1; });
  return [banner(run),
    h("div", { class: "stats" }, scoreCard(run), stat("Model calls", null, "the log has tool calls only"), stat("Tokens in / out", null, ""),
      stat("Cost", null, "no per-call cost in this log"), stat("Time", isNone(run.wall_seconds) ? null : dur(run.wall_seconds), "start to end of the trial"),
      stat("Tool calls", num(run.tools.length), `${names.length} tools · ${clippedCount ? clippedCount + " clipped results" : "clipping not logged"}`)),
    h("div", { class: "grid2" },
      h("div", { class: "card" }, h("div", { class: "cardhead" }, h("h3", {}, "Tool calls per step"),
        h("span", { class: "row", style: { gap: "10px", fontSize: "12px" } }, names.slice(0, 8).map((n) => h("span", { class: "row", style: { gap: "5px" } }, h("span", { class: "sq", style: { background: colours[n] } }), n)))),
        run.tools.length ? toolSteps(run.tools, colours) : h("div", { class: "nl", style: { padding: "20px 0" } }, "no tool calls in this log"),
        h("div", { class: "mu", style: { fontSize: "12px", marginTop: "10px" } }, "The kit trajectory has no times, so tool calls are shown per step. Conversation size and cost charts need model-call records, which this log doesn't have.")),
      holdingsCard(run)),
    h("div", { class: "grid2" },
      h("div", { class: "card" }, h("div", { class: "cardhead" }, h("h3", {}, "By tool"), h("div", { class: "grow" }), h("a", { href: `#/run/${enc(id)}/tools` }, `All ${run.tools.length} tool calls →`)),
        h("table", { class: "t" }, h("thead", {}, h("tr", {}, ["Tool", "Calls", "Full results", "Returned"].map((x, i) => h("th", { class: i ? "num" : "" }, x)))),
          h("tbody", {}, byTool.map(([n, c, full, ret]) => h("tr", {}, h("td", {}, h("span", { class: "row m", style: { gap: "6px" } }, h("span", { class: "sq", style: { background: colours[n] } }), n)),
            h("td", { class: "num" }, num(c)), h("td", { class: "num" }, compact(full) + " ch"), h("td", { class: "num" }, ret === null ? notLogged() : compact(ret) + " ch")))))),
      h("div", { class: "card" }, h("div", { class: "cardhead" }, h("h3", {}, "Flags")),
        Object.entries(counts).map(([k, n]) => h("a", { class: "row", href: `#/run/${enc(id)}/flags`, style: { padding: "6px 0", color: "var(--tx)" } }, h("span", { class: "grow" }, k[0].toUpperCase() + k.slice(1)), h("span", { class: "or m" }, n))),
        h("div", { class: "fa", style: { fontSize: "12px", marginTop: "8px", borderTop: "1px solid var(--ln)", paddingTop: "8px" } },
          "Need model-call records, not available here: where the money went · big conversations · cache drops · folds · no progress · limits hit")))];
}
