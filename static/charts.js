// The charts over a run: bars are HTML (so labels stay crisp at any width), the cumulative cost is an SVG line.
import { callColour, compact, enc, h, isNone, num, pct, svg, usd } from "./common.js";

// ---------------------------------------------------------------------------------------------- tooltip
let tip = null;
function showTip(e, text) {
  if (!tip) { tip = h("div", { class: "tip" }); document.body.append(tip); }
  tip.textContent = text;
  tip.style.left = Math.min(e.clientX + 12, window.innerWidth - tip.offsetWidth - 8) + "px";
  tip.style.top = e.clientY + 14 + "px";
  tip.hidden = false;
}
function hideTip() { if (tip) tip.hidden = true; }

function callTip(point, call) {
  return `#${point.seq} ${call ? call.purpose : ""}\n${num(point.input_tokens)} tokens in · ${pct(point.cached_share)} cached\n` +
    `${usd(point.cost_usd, 3)} · total so far ${usd(point.cost_cum)}` + (point.fold ? "\nfold before or at this call" : "");
}

// ---------------------------------------------------------------------------------------------- bars
function bars(points, height, valueOf, colourOf, onClick, tipOf) {
  // One bar per point, scaled to the largest value.
  const max = Math.max(...points.map(valueOf).filter((v) => !isNone(v)), 0) || 1;
  return h("div", { style: { display: "flex", alignItems: "flex-end", gap: points.length > 150 ? "0" : "2px", height: height + "px" } },
    points.map((p) => {
      const v = valueOf(p);
      return h("button", {
        class: "bar", title: "", style: { flex: "1 1 0", minWidth: "1px", height: Math.max(isNone(v) ? 0 : 2, (v || 0) / max * height) + "px", background: colourOf(p), border: 0, padding: 0, borderRadius: "1px 1px 0 0", cursor: "pointer" },
        onmousemove: (e) => showTip(e, tipOf(p)), onmouseleave: hideTip, onclick: () => { hideTip(); onClick(p); },
      });
    }));
}

function markers(points, testFold) {
  // A row under the bars: an orange diamond where a fold happened.
  return h("div", { style: { display: "flex", gap: points.length > 150 ? "0" : "2px", height: "14px", alignItems: "center" } },
    points.map((p) => h("div", { style: { flex: "1 1 0", minWidth: "1px", display: "flex", justifyContent: "center" } },
      testFold(p) ? h("span", { style: { width: "7px", height: "7px", background: "var(--or)", transform: "rotate(45deg)", flex: "none" } }) : null)));
}

function axis(points) {
  // call 1, a few marks between, the last call.
  const n = points.length;
  const marks = n <= 1 ? [0] : [0, Math.round(n / 4), Math.round(n / 2), Math.round(3 * n / 4), n - 1];
  return h("div", { style: { position: "relative", height: "16px" } },
    [...new Set(marks)].map((i, k) => h("span", { class: "m fa", style: { position: "absolute", fontSize: "11px", left: (n <= 1 ? 0 : i / (n - 1) * 100) + "%", transform: k === 0 ? "none" : i === n - 1 ? "translateX(-100%)" : "translateX(-50%)" } },
      (k === 0 ? "call " : "") + points[i].seq)));
}

function line(points, valueOf, height) {
  // The cumulative cost as a line across the run.
  const max = Math.max(...points.map(valueOf), 0) || 1;
  const n = Math.max(points.length - 1, 1);
  const path = points.map((p, i) => `${(i / n) * 1000},${height - (valueOf(p) / max) * (height - 4)}`).join(" ");
  return svg("svg", { class: "chart", viewBox: `0 0 1000 ${height}`, preserveAspectRatio: "none", style: `height:${height}px` },
    svg("line", { x1: 0, y1: height, x2: 1000, y2: height, class: "grid", "vector-effect": "non-scaling-stroke" }),
    svg("polyline", { points: path, fill: "none", stroke: "var(--tx)", "stroke-width": 1.5, "vector-effect": "non-scaling-stroke" }));
}

// ---------------------------------------------------------------------------------------------- run charts
export function runCharts(run, id, colours) {
  // Conversation size per call (by role, folds marked), cumulative cost, cached share; click a bar to open the call.
  const points = run.series;
  const byseq = Object.fromEntries(run.calls.map((c) => [c.seq, c]));
  const open = (p) => { location.hash = `#/run/${enc(id)}/calls/${p.seq}`; };
  const tipOf = (p) => callTip(p, byseq[p.seq]);
  const peak = points.reduce((a, p) => (p.input_tokens > (a ? a.input_tokens : -1) ? p : a), null);
  const label = (title, sub) => h("div", { style: { width: "150px", flex: "none" } }, h("div", { style: { fontWeight: 500 } }, title), h("div", { class: "mu", style: { fontSize: "12px", marginTop: "4px" } }, sub));
  const chartRow = (left, right) => h("div", { class: "row", style: { alignItems: "flex-start", flexWrap: "nowrap", gap: "16px", marginTop: "14px" } }, left, h("div", { class: "grow" }, right));
  const filesLogged = points.some((p) => p.files_written !== null);
  return h("div", {},
    chartRow(label("Conversation size", peak ? `peak ${compact(peak.input_tokens)} · call ${peak.seq}` : ""),
      [bars(points, 130, (p) => p.input_tokens, (p) => callColour(p, colours), open, tipOf), markers(points, (p) => p.fold)]),
    chartRow(label("Cumulative cost", `${usd(points.length ? points[points.length - 1].cost_cum : null)} at end`), line(points, (p) => p.cost_cum, 70)),
    chartRow(label("Cached share", "of tokens in"),
      [bars(points, 54, (p) => p.cached_share, (p) => (p.fold ? "var(--or)" : "var(--te)"), open, tipOf), axis(points)]),
    filesLogged ? null : h("div", { class: "mu", style: { fontSize: "12px", marginTop: "8px", marginLeft: "166px" } }, "Files written: not logged, so no file marks are shown."));
}

export function legend(colours) {
  const item = (colour, text, shape = "sq") => h("span", { class: "row", style: { gap: "5px" } }, h("span", { class: shape, style: { background: colour } }), text);
  return h("span", { class: "row", style: { gap: "12px", fontSize: "12px" } },
    Object.entries(colours).map(([role, colour]) => item(colour, role || "no role")), item("var(--or)", "summary (fold)"),
    h("span", { class: "row", style: { gap: "5px" } }, h("span", { style: { width: "7px", height: "7px", background: "var(--or)", transform: "rotate(45deg)" } }), "fold"));
}

export function strip(calls, colours, selected, onClick) {
  // The calls list's small chart: conversation size per call; the selected call is outlined.
  const max = Math.max(...calls.map((c) => c.input_tokens), 0) || 1;
  const el = h("div", { class: "strip" });
  const buttons = {};
  for (const c of calls) {
    const b = h("button", { style: { height: Math.max(2, (c.input_tokens / max) * 44) + "px", background: callColour(c, colours) },
      onmousemove: (e) => showTip(e, `#${c.seq} ${c.purpose}\n${num(c.input_tokens)} tokens in`), onmouseleave: hideTip, onclick: () => onClick(c.seq) });
    buttons[c.seq] = b;
    el.append(b);
  }
  el.select = (seq) => { for (const [s, b] of Object.entries(buttons)) b.classList.toggle("on", Number(s) === Number(seq)); };
  el.select(selected);
  return el;
}

export function toolSteps(tools, colours) {
  // Older runs: tool calls per trajectory step, stacked by tool (the kit trajectory has no times).
  const steps = {};
  for (const t of tools) (steps[t.step ?? 0] = steps[t.step ?? 0] || []).push(t);
  const keys = Object.keys(steps).map(Number).sort((a, b) => a - b);
  const most = Math.max(...keys.map((k) => steps[k].length), 1);
  const unit = Math.max(4, Math.min(22, 120 / most));
  return h("div", {},
    h("div", { style: { display: "flex", alignItems: "flex-end", gap: keys.length > 150 ? "0" : "2px", height: Math.min(150, most * unit) + "px" } },
      keys.map((k) => h("div", { style: { flex: "1 1 0", minWidth: "1px", display: "flex", flexDirection: "column-reverse", gap: "1px" },
        onmousemove: (e) => showTip(e, `step ${k}: ${steps[k].map((t) => t.name).join(", ")}`), onmouseleave: hideTip },
        steps[k].map((t) => h("div", { style: { height: unit - 1 + "px", background: colours[t.name] || "var(--fa)" } }))))),
    h("div", { class: "row m fa", style: { justifyContent: "space-between", fontSize: "11px", marginTop: "4px" } }, h("span", {}, `step ${keys[0] ?? ""}`), h("span", {}, `step ${keys[keys.length - 1] ?? ""}`)));
}
