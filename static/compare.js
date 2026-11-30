// The Compare tab: two calls (from this run or another) with their messages lined up and the changes highlighted,
// down to the words inside a changed line; two runs side by side; and free compare of any two pasted texts.
import { api, compact, copyButton, dialog, dur, enc, fill, flagLimitQuery, h, icon, isNone, notLogged, num, pct, roleColours, shortId, usd, when } from "./common.js";
import { legend, runCharts } from "./charts.js";

export function compareTab(run, id, query) {
  const el = h("div", { class: "page stack" });
  const update = (_seq, q) => draw(el, run, id, q || {});
  return { el, update };
}

function hrefFor(id, params) {
  return `#/run/${enc(id)}/compare?` + new URLSearchParams(params).toString();
}

async function draw(el, run, id, query) {
  const mode = query.mode || "calls";
  const tabs = h("div", { class: "row" },
    h("div", { class: "seggroup" }, [["calls", "Two calls"], ["runs", "Two runs"], ["free", "Free text"]].map(([m, label]) =>
      h("a", { class: "seg" + (mode === m ? " segOn" : ""), style: { display: "inline-flex", alignItems: "center", textDecoration: "none" }, href: hrefFor(id, { mode: m }) }, label))),
    h("span", { class: "mu" }, { calls: "Pick any two calls, from this run or another. Identical stretches fold to one line.", runs: "The same summary and charts for two runs.", free: "Paste any two texts to see the differences." }[mode]));
  fill(el, tabs, h("div", { class: "mu" }, "Loading…"));
  let body;
  try {
    if (mode === "runs") body = await twoRuns(run, id, query);
    else if (mode === "free") body = freeText();
    else body = await twoCalls(run, id, query);
  } catch (err) {
    body = h("div", { class: "banner warn" }, err.message);
  }
  fill(el, tabs, body);
}

// ---------------------------------------------------------------------------------------------- two calls
async function twoCalls(run, id, query) {
  // 1. The two calls: from the URL, else the last two calls of this run.
  if (!run.calls.length) return h("div", { class: "banner" }, icon("info", 16), "Model calls: not logged in this run, so there are no calls to compare.");
  const last = run.calls[run.calls.length - 1], before = run.calls[run.calls.length - 2] || last;
  const pick = { a: query.a || id, sa: query.sa || before.seq, b: query.b || id, sb: query.sb || last.seq };
  const cmp = await api(`/api/compare-calls?a=${enc(pick.a)}&sa=${pick.sa}&b=${enc(pick.b)}&sb=${pick.sb}`);
  const go = (p) => { location.hash = hrefFor(id, { mode: "calls", ...pick, ...p }); };

  // 2. The pickers and quick picks.
  const side = (label, runId, seq, which) => [h("span", { class: "lbl" }, label), h("span", { class: "badge" }, shortId(runId)),
    h("button", { class: "btn m", onclick: () => pickerDialog(run, id, pick, which) }, `call #${seq} ▾`)];
  const firstFold = run.calls.find((c) => c.fold_before || c.is_summary);
  const drop = run.flags.find((f) => f.kind === "cache drops");
  const tries = [];
  const b = Number(pick.sb);
  if (b > 1) tries.push([`Consecutive #${b - 1} → #${b}`, { a: id, sa: b - 1, b: id, sb: b }]);
  if (firstFold && firstFold.seq > 1) {
    const after = run.calls.find((c) => c.seq > firstFold.seq && !c.is_summary) || firstFold;
    tries.push([`Across a fold #${firstFold.seq - 1} → #${after.seq}`, { a: id, sa: firstFold.seq - 1, b: id, sb: after.seq }]);
  }
  if (drop) tries.push([`Cache drop #${drop.calls[0]} → #${drop.calls[1]}`, { a: id, sa: drop.calls[0], b: id, sb: drop.calls[1] }]);
  const pickers = h("div", { class: "card row", style: { padding: "12px 14px" } },
    side("Left", pick.a, pick.sa, "a"), h("button", { class: "ib", title: "Swap", onclick: () => go({ a: pick.b, sa: pick.sb, b: pick.a, sb: pick.sa }) }, icon("swap")),
    side("Right", pick.b, pick.sb, "b"), h("div", { class: "grow" }), tries.length ? h("span", { class: "lbl" }, "Try") : null,
    tries.map(([label, p]) => h("button", { class: "chip" + (String(p.sa) === String(pick.sa) && String(p.sb) === String(pick.sb) ? " chipOn" : ""), onclick: () => go(p) }, label)));

  // 3. The shared opening and the numbers.
  const A = cmp.a, B = cmp.b;
  const most = Math.max(A.input_tokens, B.input_tokens, 1);
  const sharedTok = Math.min(cmp.shared_opening_tokens_approx, A.input_tokens || Infinity, B.input_tokens || Infinity);
  const barOf = (n) => h("div", { class: "row", style: { flexWrap: "nowrap", gap: "12px", margin: "6px 0" } }, h("span", { class: "m", style: { width: "44px" } }, "#" + n.seq),
    h("div", { class: "grow", style: { position: "relative", height: "18px" } },
      h("div", { style: { position: "absolute", left: 0, top: 0, bottom: 0, width: n.input_tokens / most * 100 + "%", background: "var(--ln2)", borderRadius: "2px" } }),
      h("div", { style: { position: "absolute", left: 0, top: 0, bottom: 0, width: Math.min(sharedTok, n.input_tokens) / most * 100 + "%", background: "var(--te)", borderRadius: "2px" } })),
    h("span", { class: "m", style: { width: "80px", textAlign: "right" } }, num(n.input_tokens)));
  const opening = h("div", { class: "card" }, h("div", { class: "cardhead" }, h("h3", {}, "Shared opening"), h("span", { class: "mu" }, "identical from the first character: the part that can be cached")),
    cmp.missing ? h("div", { class: "nl" }, cmp.missing) : [barOf(A), barOf(B),
      h("div", { class: "row mu", style: { gap: "16px", fontSize: "12px", marginTop: "8px" } },
        h("span", { class: "row", style: { gap: "5px" } }, h("span", { class: "sq", style: { background: "var(--te)" } }), `shared opening ${num(cmp.shared_opening_chars)} chars ≈ ${num(cmp.shared_opening_tokens_approx)} tok · ${pct(B.input_tokens ? Math.min(1, cmp.shared_opening_tokens_approx / B.input_tokens) : null)} of #${B.seq}`),
        h("span", {}, cmp.first_difference ? `first difference at msg ${cmp.first_difference}` : "the requests are identical"),
        h("span", {}, `logged cached on #${B.seq}: ${num(B.cached_tokens)}`),
        cmp.tools_same === false ? h("span", { class: "or" }, "tools offered differ") : null)]);
  const change = (x, y, fmt, money) => {
    if (isNone(x) || isNone(y)) return notLogged();
    const d = y - x;
    return h("span", { class: d > 0 && money ? "or" : "" }, (d > 0 ? "+" : "") + fmt(d));
  };
  const numRow = (label, x, y, fmt, money) => h("tr", {}, h("td", {}, label), h("td", { class: "num" }, isNone(x) ? notLogged() : fmt(x)), h("td", { class: "num" }, isNone(y) ? notLogged() : fmt(y)), h("td", { class: "num" }, change(x, y, fmt, money)));
  const numbers = h("div", { class: "card", style: { padding: "6px 8px" } }, h("table", { class: "t" },
    h("thead", {}, h("tr", {}, h("th", {}, "Number"), h("th", { class: "num" }, "#" + A.seq), h("th", { class: "num" }, "#" + B.seq), h("th", { class: "num" }, "Change"))),
    h("tbody", {}, numRow("Tokens in", A.input_tokens, B.input_tokens, num), numRow("Cached", A.cached_tokens, B.cached_tokens, num),
      h("tr", {}, h("td", {}, "Cached share"), h("td", { class: "num" }, pct(A.cached_share)), h("td", { class: "num" }, pct(B.cached_share)),
        h("td", { class: "num" }, isNone(A.cached_share) || isNone(B.cached_share) ? notLogged() : h("span", { class: B.cached_share < A.cached_share ? "or" : "" }, `${Math.round(100 * (B.cached_share - A.cached_share))} pts`))),
      numRow("Out", A.output_tokens, B.output_tokens, num), numRow("Cost", A.cost_usd, B.cost_usd, (v) => usd(v, 3), true), numRow("Time", A.duration_s, B.duration_s, (v) => dur(Math.abs(v)).replace(/^/, v < 0 ? "-" : "")))));

  // 4. The messages, lined up.
  return h("div", { class: "stack" }, pickers, h("div", { class: "grid2" }, opening, numbers), cmp.missing ? null : messagesLinedUp(cmp, A, B));
}

function messagesLinedUp(cmp, A, B) {
  // Identical stretches fold to one line ("Show" opens them); changed messages show line and word differences.
  const state = { fold: true, open: new Set() };
  const holder = h("div");
  const same = cmp.messages.filter((m) => m.state === "same").length;
  const added = cmp.messages.filter((m) => m.state === "added").length, removed = cmp.messages.filter((m) => m.state === "removed").length;
  const changed = cmp.messages.filter((m) => m.state === "changed").length;
  const foldChip = h("button", { class: "chip chipOn", onclick: () => { state.fold = !state.fold; foldChip.classList.toggle("chipOn", state.fold); draw(); } }, "Fold identical");

  function draw() {
    const cells = [h("div", { class: "lbl" }, "Msg"), h("div", { class: "lbl" }, `Call #${A.seq}`), h("div", { class: "lbl" }, `Call #${B.seq}`)];
    const msgs = cmp.messages;
    let i = 0;
    while (i < msgs.length) {
      const m = msgs[i];
      // A stretch of identical messages: one line.
      if (m.state === "same" && state.fold && !state.open.has(i)) {
        let j = i;
        while (j < msgs.length && msgs[j].state === "same" && !(j > i && msgs[j].role_a === "system")) j++;
        const group = msgs.slice(i, j);
        const chars = group.reduce((s, x) => s + x.chars, 0);
        const what = group.length === 1 && m.role_a === "system" ? "Instructions identical" : `${group.length} message${group.length > 1 ? "s" : ""} identical`;
        const start = i;
        cells.push(h("div", { class: "m fa" }, group.length === 1 ? (m.role_a === "system" ? "system" : String(m.index)) : `${group[0].index}–${group[group.length - 1].index}`),
          h("div", { class: "span" }, icon("fold"), h("span", { class: "grow" }, what), h("span", { class: "m mu" }, `≈${num(Math.round(chars / 4))} tok`),
            h("a", { onclick: () => { for (let k = start; k < start + group.length; k++) state.open.add(k); draw(); } }, "Show")));
        i = j;
        continue;
      }
      cells.push(...pairCells(m));
      i++;
    }
    fill(holder, h("div", { class: "cmpgrid" }, cells));
  }

  draw();
  return h("div", { class: "card", style: { padding: 0 } },
    h("div", { class: "row", style: { padding: "14px 16px" } }, h("h3", { style: { margin: 0, fontSize: "14px" } }, "Messages, lined up"),
      h("span", { class: "mu grow" }, `${same} identical · ${changed} changed · ${added} added on the right · ${removed} only on the left`),
      cmp.tools_same === null ? null : h("span", { class: cmp.tools_same ? "mu" : "or" }, cmp.tools_same ? "tools offered identical" : "tools offered differ"),
      foldChip, copyButton("Copy diff", () => diffText(cmp))),
    holder);
}

function pairCells(m) {
  // One message place: changed (a diff), added (right only), removed (left only), or the same text both sides.
  const head = (role, title) => h("div", { class: "m", style: { fontSize: "12px", marginBottom: "4px", color: "var(--ac)" } }, `${role || ""} · ${title}`);
  if (m.state === "same") return [h("div", { class: "m fa" }, m.index), h("div", { class: "span mu" }, `identical · ${m.title_a} · ${num(m.chars)} chars`)];
  if (m.state === "added") return [h("div", { class: "m fa" }, m.index), h("div", { class: "nl m" }, "not in this call"), h("div", { class: "add" }, head(m.role_b, m.title_b), diffTable(m.diff, "right"))];
  if (m.state === "removed") return [h("div", { class: "m fa" }, m.index), h("div", { class: "rem" }, head(m.role_a, m.title_a), diffTable(m.diff, "left")), h("div", { class: "nl m" }, "not in this call")];
  return [h("div", { class: "m fa" }, m.index), h("div", { style: { gridColumn: "2 / 4", padding: 0 } },
    h("div", { class: "row", style: { padding: "6px 0" } }, head(m.role_a, m.title_a), h("span", { class: "fa" }, "→"), head(m.role_b, m.title_b)), diffTable(m.diff, "both"))];
}

export function diffTable(diff, sides) {
  // Lines side by side; inside a changed line the changed words are marked. One side only for an added or removed message.
  const MAX_LINES = 400;
  const parts = (pieces, text) => (pieces && pieces.length ? pieces.map(([on, t]) => (on ? h("mark", {}, t) : t)) : text);
  const rows = [];
  let hiddenSame = 0;
  diff.lines.forEach((line, k) => {
    // Long runs of identical lines are shortened to their edges.
    if (line.state === "same") {
      const next = diff.lines.slice(k, k + 4).every((l) => l.state === "same"), prev = k >= 3 && diff.lines.slice(k - 3, k).every((l) => l.state === "same");
      if (next && prev && sides === "both") { hiddenSame++; return; }
    }
    if (hiddenSame) { rows.push(h("tr", {}, h("td", { colspan: 4, class: "fa", style: { fontFamily: "var(--sans)" } }, `… ${hiddenSame} identical lines …`))); hiddenSame = 0; }
    if (rows.length >= MAX_LINES) return;
    if (sides === "right") rows.push(h("tr", { class: line.state }, h("td", { class: "r" }, line.right)));
    else if (sides === "left") rows.push(h("tr", { class: line.state }, h("td", { class: "l" }, line.left)));
    else rows.push(h("tr", { class: line.state }, h("td", { class: "l" }, parts(line.left_parts, line.left)), h("td", { class: "r" }, parts(line.right_parts, line.right))));
  });
  if (hiddenSame) rows.push(h("tr", {}, h("td", { colspan: 4, class: "fa" }, `… ${hiddenSame} identical lines …`)));
  if (diff.lines.length > MAX_LINES && rows.length >= MAX_LINES) rows.push(h("tr", {}, h("td", { colspan: 4, class: "fa" }, `First ${MAX_LINES} lines shown; copy the diff for all of it.`)));
  return h("table", { class: "diff" }, h("tbody", {}, rows));
}

function diffText(cmp) {
  // The differences as plain text: "-" left only, "+" right only, "~" changed (left then right).
  const out = [];
  for (const m of cmp.messages) {
    if (m.state === "same") { out.push(`= msg ${m.index} ${m.title_a} (identical)`); continue; }
    out.push(`# msg ${m.index} ${m.state}: ${m.title_a || "—"} → ${m.title_b || "—"}`);
    for (const l of m.diff.lines) {
      if (l.state === "removed") out.push("- " + l.left);
      else if (l.state === "added") out.push("+ " + l.right);
      else if (l.state === "changed") out.push("~- " + l.left, "~+ " + l.right);
    }
  }
  return out.join("\n");
}

function pickerDialog(run, id, pick, which) {
  // Pick a call for one side, from this run or another; quick picks for the right side.
  const state = { side: which, runId: which === "a" ? pick.a : pick.b, text: "", chosen: { ...pick } };
  const body = h("div");
  const runSelect = h("select", { class: "fld" });
  let calls = [];

  async function loadRun(runId) {
    // The calls of the run picked.
    state.runId = runId;
    calls = runId === id ? run.calls : (await api(`/api/run?id=${enc(runId)}${flagLimitQuery()}`)).calls;
    draw();
  }
  api("/api/runs").then((list) => {
    fill(runSelect, ...list.rows.filter((r) => r.calls).map((r) => h("option", { value: r.run_id, selected: r.run_id === state.runId }, `${shortId(r.run_id)} · ${r.harness} · ${when(r.started)}${r.run_id === id ? " · this run" : ""}`)));
    runSelect.onchange = () => loadRun(runSelect.value);
  });

  function draw() {
    const colours = roleColours(calls.map((c) => c.role));
    const max = Math.max(...calls.map((c) => c.input_tokens), 1);
    const want = state.text.toLowerCase();
    const slot = (side) => {
      const runId = state.chosen[side], seq = state.chosen["s" + side];
      const c = runId === id ? run.calls.find((x) => String(x.seq) === String(seq)) : null;
      return h("button", { class: "slot" + (state.side === side ? " slotOn" : ""), onclick: () => { state.side = side; loadRun(state.chosen[side]); } },
        h("span", { class: "lbl" }, side === "a" ? "Left" : "Right"), h("span", { style: { fontSize: "15px", fontWeight: 500 } }, `#${seq} `, h("span", { style: { fontWeight: 400 } }, c ? c.purpose : "")),
        h("span", { class: "m mu" }, `${shortId(runId)}${c ? " · " + num(c.input_tokens) + " tok in" : ""}`));
    };
    const quick = [];
    const right = Number(state.chosen.sb);
    if (state.chosen.b === id && right > 1) quick.push(["Previous call", () => Object.assign(state.chosen, { a: id, sa: right - 1 })]);
    const fold = run.calls.filter((c) => (c.fold_before || c.is_summary) && c.seq <= right).pop();
    if (fold && fold.seq > 1) quick.push(["Last call before the fold", () => Object.assign(state.chosen, { a: id, sa: fold.seq - 1 })]);
    fill(body, 
      h("div", { class: "row", style: { padding: "16px 20px", flexWrap: "nowrap" } }, slot("a"), icon("swap"), slot("b")),
      quick.length ? h("div", { class: "row", style: { padding: "0 20px 12px" } }, h("span", { class: "lbl" }, "Quick picks for left"), quick.map(([label, act]) => h("button", { class: "chip", onclick: () => { act(); draw(); } }, label))) : null,
      h("div", { class: "row", style: { padding: "10px 20px", background: "var(--bg)", borderTop: "1px solid var(--ln)", borderBottom: "1px solid var(--ln)", flexWrap: "nowrap" } },
        h("span", { class: "mu" }, "Run"), runSelect, h("input", { class: "fld grow", placeholder: "Filter by # or purpose", value: state.text, oninput: (e) => { state.text = e.target.value; draw(); e.target.focus(); } }),
        h("span", { class: "mu" }, "filling ", h("b", { style: { color: "var(--ac)" } }, state.side === "a" ? "left" : "right"))),
      h("div", {}, calls.filter((c) => !want || String(c.seq) === want || (c.purpose || "").toLowerCase().includes(want)).map((c) =>
        h("div", { class: "row", style: { padding: "6px 20px", borderBottom: "1px solid var(--ln)", cursor: "pointer", flexWrap: "nowrap", background: String(state.chosen["s" + state.side]) === String(c.seq) && state.chosen[state.side] === state.runId ? "var(--acs)" : "" },
          onclick: () => { state.chosen[state.side] = state.runId; state.chosen["s" + state.side] = c.seq; draw(); } },
          h("span", { class: "m fa", style: { width: "44px" } }, "#" + c.seq), h("span", { class: "sq", style: { background: colours[c.role] } }), h("span", { class: "grow ell" }, c.purpose || c.role),
          h("span", { class: "bar", style: { width: "120px" } }, h("i", { style: { width: c.input_tokens / max * 100 + "%", background: colours[c.role] } })),
          h("span", { class: "m", style: { width: "80px", textAlign: "right" } }, num(c.input_tokens)), h("span", { class: "m fa", style: { width: "44px", textAlign: "right" } }, pct(c.input_tokens ? c.cached_tokens / c.input_tokens : null))))));
  }

  const go = h("button", { class: "btn btnp", onclick: () => { d.close(); location.hash = hrefFor(id, { mode: "calls", ...state.chosen }); } }, "Compare");
  const d = dialog("Pick two calls to compare", body, [h("span", { class: "mu grow" }, "Click a side, then a call."), h("button", { class: "btn", onclick: () => d.close() }, "Cancel"), go]);
  loadRun(state.runId);
}

// ---------------------------------------------------------------------------------------------- two runs
async function twoRuns(run, id, query) {
  // This run and another, each with its summary and charts.
  const list = await api("/api/runs");
  const others = list.rows.filter((r) => r.run_id !== id);
  const otherId = query.b || (others[0] && others[0].run_id);
  const select = h("select", { class: "fld", onchange: (e) => { location.hash = hrefFor(id, { mode: "runs", b: e.target.value }); } },
    others.map((r) => h("option", { value: r.run_id, selected: r.run_id === otherId }, `${r.task} · ${r.harness} · ${when(r.started)} · ${shortId(r.run_id)}`)));
  if (!otherId) return h("div", { class: "mu" }, "No other run in the folder to compare with.");
  const other = await api(`/api/run?id=${enc(otherId)}${flagLimitQuery()}`);
  const column = (r, rid) => {
    const t = r.totals;
    const colours = roleColours(r.calls.map((c) => c.role));
    const line = (label, value) => h("div", { class: "row", style: { padding: "4px 0", flexWrap: "nowrap" } }, h("span", { class: "mu grow" }, label), h("span", { class: "m" }, value));
    return h("div", { class: "card" },
      h("div", { class: "cardhead" }, h("a", { href: `#/run/${enc(rid)}/overview` }, h("h3", {}, r.header.task || "task not logged")), h("span", { class: "badge" }, r.header.harness || "not logged"), h("span", { class: "m mu" }, shortId(rid))),
      line("Score", r.grade && !isNone(r.grade.score) ? r.grade.score.toFixed(2) : "not graded"),
      line("Model calls", r.calls.length ? num(r.calls.length) : "not logged"),
      line("Tokens in (cached)", r.calls.length ? `${compact(t.input_tokens)} (${pct(t.input_tokens ? t.cached_tokens / t.input_tokens : null)})` : "not logged"),
      line("Tokens out (thinking)", r.calls.length ? `${compact(t.output_tokens)} (${compact(t.thinking_tokens)})` : "not logged"),
      line("Cost", r.calls.length ? usd(t.cost_usd) : "not logged"), line("Time", isNone(r.wall_seconds) ? "not logged" : dur(r.wall_seconds)),
      line("Folds", num(r.folds.length)), line("Tool calls", num(r.tools.length)),
      r.calls.length ? h("div", { style: { marginTop: "12px" } }, legend(colours), runCharts(r, rid, colours)) : h("div", { class: "nl", style: { marginTop: "12px" } }, "Charts need model-call records, which this log doesn't have."));
  };
  return h("div", { class: "stack" }, h("div", { class: "card row" }, h("span", { class: "lbl" }, "Compare with"), select),
    h("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", gap: "16px" } }, column(run, id), column(other, otherId)));
}

// ---------------------------------------------------------------------------------------------- free text
function freeText() {
  // Any two texts, pasted; the server lines them up (the same comparison as calls use).
  const left = h("textarea", { class: "fld m", style: { height: "220px", padding: "8px", width: "100%" }, placeholder: "First text" });
  const right = h("textarea", { class: "fld m", style: { height: "220px", padding: "8px", width: "100%" }, placeholder: "Second text" });
  const out = h("div");
  const run = async () => {
    const d = await api("/api/diff", { left: left.value, right: right.value });
    const differ = d.lines.filter((l) => l.state !== "same").length;
    fill(out, h("div", { class: "mu", style: { margin: "10px 0" } }, `Shared opening: ${num(d.shared_opening_chars)} chars ≈ ${num(Math.round(d.shared_opening_chars / 4))} tok · ${differ} of ${d.lines.length} lines differ`),
      h("div", { class: "card", style: { padding: 0 } }, diffTable(d, "both")));
  };
  return h("div", { class: "stack" }, h("div", { class: "grid2", style: { gridTemplateColumns: "1fr 1fr" } }, left, right),
    h("div", { class: "row" }, h("button", { class: "btn btnp", onclick: run }, "Compare")), out);
}
