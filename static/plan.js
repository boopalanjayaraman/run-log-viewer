// The Plan tab: the plan's snapshots, the plan check, the approach, the items as a checklist with an item's detail;
// and "what changed" between two snapshots. Snapshots come from the run log's plan records when it has them; until the
// harness writes them, the one snapshot is the plan at run end, from memory.db.
import { api, compact, copyButton, enc, fill, h, icon, isNone, tsv, usd } from "./common.js";
import { missingState } from "./missing.js";

const STATUS = { done: "gr", "in progress": "ac", in_progress: "ac", pending: "", blocked: "rd" };

export function planTab(run, id, data) {
  if (!data.memory_path && !data.counts["plan records"]) return { el: missingState(run, id, data, "plan") };
  const el = h("div", { class: "page stack" }, h("div", { class: "mu" }, "Loading the plan…"));
  let plan = null;
  const state = { snap: null, item: null, status: "", kind: "" };

  async function update(rest, query) {
    // The plan is read once; the URL picks the snapshot (snap), the page (rest: "what-changed") and the item.
    if (!plan) plan = await api(`/api/plan?id=${enc(id)}`);
    const last = plan.snapshots.length - 1;
    state.snap = query.snap !== undefined ? Math.min(Number(query.snap), last) : last;
    if (query.item) state.item = query.item;
    if (rest[0] === "what-changed") fill(el, whatChanged(plan, id, query));
    else draw();
  }

  function draw() {
    // 1. Nothing recorded.
    if (!plan.snapshots.length) {
      fill(el, notes(plan), h("div", { class: "card mu" }, "No plan recorded in this run."));
      return;
    }
    const snap = plan.snapshots[state.snap];
    const items = snap.items;
    const shown = items.filter((i) => (!state.status || i.status === state.status) && (!state.kind || i.kind === state.kind));
    const selected = items.find((i) => i.id === state.item) || items[0];
    // Each item's calls (their stretch names it), with their tokens and cost.
    const callsOf = (itemId) => (plan.item_calls[itemId] || []).map((seq) => run.calls.find((c) => c.seq === seq)).filter(Boolean);
    const sum = (calls, key) => calls.reduce((s, c) => s + (c[key] || 0), 0);
    const itemCalls = Object.values(plan.item_calls).flat().length;

    // 2. The snapshots, the check, the approach.
    const strip = h("div", { class: "row", style: { flexWrap: "nowrap", gap: "12px" } }, plan.snapshots.map((s, n) => {
      const done = s.items.filter((i) => i.status === "done").length;
      return h("a", { class: "slot" + (n === state.snap ? " slotOn" : ""), href: `#/run/${enc(id)}/plan?snap=${n}`, style: { textDecoration: "none", color: "var(--tx)", flex: "1 1 200px" } },
        h("span", { class: "row", style: { gap: "6px", fontWeight: 600 } }, h("span", { class: "dot", style: { background: s.check_passed === false ? "var(--rd)" : s.check_passed ? "var(--gr)" : "var(--fa)" } }), cap(s.event)),
        h("span", { class: "m mu", style: { fontSize: "12px" } }, s.source), h("span", { class: "mu", style: { fontSize: "12px" } }, `${s.items.length} items · ${done} done`));
    }));
    const check = snap.check_passed === null
      ? h("div", { class: "banner" }, icon("info", 16), h("span", {}, h("b", {}, "Plan check: not logged. "), "The check's result is in the plan records, which this run log does not have."))
      : snap.check_passed ? h("div", { class: "banner", style: { background: "var(--grs)", color: "var(--gr)" } }, icon("check"), h("b", {}, "Plan check passed"))
        : h("div", { class: "banner", style: { background: "var(--rds)" } }, h("div", {}, h("b", { class: "rd" }, `Plan check failed: ${snap.check_problems.length} problems`),
          snap.check_problems.map((p) => h("div", {}, "• " + p))));
    const approach = h("div", { class: "card" }, h("div", { class: "row" }, h("span", { class: "lbl grow" }, "Approach"), snap.approach ? copyButton("approach", () => snap.approach, "ib") : null),
      snap.approach ? h("p", { style: { margin: "8px 0 0" } }, snap.approach) : h("p", { class: "nl", style: { margin: "8px 0 0" } }, "No approach recorded (no plan item of kind plan)."));

    // 3. The checklist, and the selected item's detail.
    const chip = (key, value, label, n) => h("button", { class: "chip" + (state[key] === value ? " chipOn" : ""), onclick: () => { state[key] = value; draw(); } }, label, h("span", { class: "m fa" }, n));
    const statuses = [...new Set(items.map((i) => i.status))], kinds = [...new Set(items.map((i) => i.kind))];
    const table = h("table", { class: "t" },
      h("thead", {}, h("tr", {}, ["ID", "Kind", "Goal", "Status", "Pri", "Round", "Serves", "Calls", "Tokens"].map((x, i) => h("th", { class: i >= 7 ? "num" : "" }, x)))),
      h("tbody", {}, shown.map((i) => h("tr", { class: "click" + (i === selected ? " on" : ""), onclick: () => { state.item = i.id; draw(); } },
        h("td", { class: "m", style: { fontWeight: 600, whiteSpace: "nowrap" } }, i.id), h("td", {}, h("span", { class: "tag " + (i.kind === "fix" ? "or" : "te") }, i.kind)),
        h("td", { style: { maxWidth: "340px" } }, h("div", { class: "ell", title: i.goal }, i.goal), i.kind === "fix" && !isNone(i.round) ? h("div", { class: "or", style: { fontSize: "12px" } }, `added by review round ${i.round}`) : null),
        h("td", {}, h("span", { class: "tag " + (STATUS[i.status] || "") }, i.status || "–")), h("td", { class: "m" }, i.priority ?? "–"), h("td", { class: "m" }, i.round ?? "–"),
        h("td", {}, i.serves.map((x) => h("span", { class: "badge", style: { marginRight: "4px" } }, x))),
        plan.item_calls_logged ? h("td", { class: "num" }, callsOf(i.id).length) : h("td", { class: "num nl" }, "n/l"),
        plan.item_calls_logged ? h("td", { class: "num" }, compact(sum(callsOf(i.id), "input_tokens"))) : h("td", { class: "num nl" }, "n/l")))));
    const checklist = h("div", { class: "card", style: { padding: 0 } },
      h("div", { class: "row", style: { padding: "12px 14px" } }, h("h3", { style: { margin: 0, fontSize: "14px" } }, "Checklist"),
        chip("status", "", "All", items.length), statuses.map((s) => chip("status", s, s, items.filter((i) => i.status === s).length)),
        h("span", { style: { width: "1px", height: "18px", background: "var(--ln2)" } }),
        chip("kind", "", "All kinds", items.length), kinds.map((k) => chip("kind", k, k, items.filter((i) => i.kind === k).length)), h("div", { class: "grow" }),
        copyButton("Copy table", () => tsv([["id", "kind", "goal", "status", "priority", "round", "serves", "note"], ...items.map((i) => [i.id, i.kind, i.goal, i.status, i.priority, i.round, i.serves.join(" "), i.note])]))),
      h("div", { class: "tablewrap" }, table),
      h("div", { class: "mu", style: { padding: "10px 14px", fontSize: "12px" } }, plan.item_calls_logged
        ? `${items.length} items · calls ${itemCalls} of ${run.calls.length} in the run · Σ ${usd(sum(Object.values(plan.item_calls).flat().map((seq) => run.calls.find((c) => c.seq === seq)).filter(Boolean), "cost_usd"))} · other calls: plan step, reviews`
        : `${items.length} items · calls and tokens per item: not logged (model calls name their plan item from run log format 3)`),
      items.length ? null : countsOnly(snap));

    fill(el, notes(plan),
      h("div", { class: "row" }, h("span", { class: "lbl" }, "Snapshots"), h("span", { class: "mu grow" }, "the plan as stored at each point, oldest first"),
        h("a", { class: "btn", href: `#/run/${enc(id)}/plan/what-changed`, style: plan.snapshots.length < 2 ? { opacity: 0.45, pointerEvents: "none" } : null,
          title: plan.snapshots.length < 2 ? "only one snapshot in this run" : "" }, "Compare with previous snapshot")),
      strip, check, approach,
      h("div", { style: { display: "grid", gridTemplateColumns: "minmax(0, 1.5fr) minmax(320px, 1fr)", gap: "16px", alignItems: "start" } }, checklist, selected ? itemDetail(selected, items) : h("div")));
  }

  function itemDetail(i, items) {
    // Steps in order, inputs and outputs, what it depends on, its criteria, its note, its calls.
    const section = (label, body) => h("div", { style: { marginTop: "14px" } }, h("div", { class: "lbl", style: { marginBottom: "6px" } }, label), body);
    const chips = (list) => list.length ? h("div", { class: "row", style: { gap: "4px" } }, list.map((x) => h("span", { class: "badge" }, x))) : h("span", { class: "fa" }, "–");
    return h("div", { class: "card" },
      h("div", { class: "row" }, h("span", { class: "m", style: { fontSize: "18px", fontWeight: 700 } }, i.id), h("span", { class: "tag " + (i.kind === "fix" ? "or" : "te") }, i.kind),
        h("span", { class: "tag " + (STATUS[i.status] || "") }, i.status), i.work_item ? h("span", { class: "badge" }, i.work_item) : null),
      h("div", { style: { fontSize: "15px", fontWeight: 500, margin: "8px 0" } }, i.goal),
      h("div", { class: "row mu" }, "serves", chips(i.serves)),
      section("Steps", i.steps.length ? h("ol", { style: { margin: 0, paddingLeft: "20px" } }, i.steps.map((s) => h("li", { style: { marginBottom: "4px" } }, s))) : h("span", { class: "fa" }, "none recorded")),
      h("div", { class: "grid2", style: { gridTemplateColumns: "1fr 1fr" } }, section("Inputs", chips(i.inputs)), section("Outputs", chips(i.outputs))),
      section("Depends on", i.depends_on.length ? h("div", { class: "row", style: { gap: "4px" } }, i.depends_on.map((d) => items.some((x) => x.id === d)
        ? h("a", { class: "cl", onclick: () => { state.item = d; draw(); } }, d) : h("span", { class: "badge" }, d))) : h("span", { class: "fa" }, "–")),
      section("Acceptance criteria", i.criteria.length ? i.criteria.map((c) => h("div", { class: "row", style: { flexWrap: "nowrap", alignItems: "flex-start", marginBottom: "4px" } }, h("span", { class: "fa" }, "☐"), h("span", {}, c))) : h("span", { class: "fa" }, "none recorded")),
      section("Note", i.note ? h("div", { class: "mu" }, i.note) : h("span", { class: "fa" }, "–")),
      section("Model calls", modelCalls(i)));
  }

  function modelCalls(i) {
    // The item's calls, linking to Calls; their count, tokens and cost.
    if (!plan.item_calls_logged) return h("span", { class: "nl" }, "not logged: model calls name their plan item from run log format 3");
    const calls = (plan.item_calls[i.id] || []).map((seq) => run.calls.find((c) => c.seq === seq)).filter(Boolean);
    if (!calls.length) return h("span", { class: "fa" }, "no calls worked on this item");
    const total = (key) => calls.reduce((s, c) => s + (c[key] || 0), 0);
    return h("div", {}, h("div", { class: "mu", style: { marginBottom: "6px" } }, `${calls.length} calls · ${compact(total("input_tokens"))} tok · ${usd(total("cost_usd"), 2)}`),
      h("div", { style: { maxHeight: "220px", overflow: "auto", border: "1px solid var(--ln)", borderRadius: "6px" } }, calls.map((c) =>
        h("a", { class: "row", href: `#/run/${enc(id)}/calls/${c.seq}`, style: { flexWrap: "nowrap", padding: "3px 8px", color: "var(--tx)", textDecoration: "none" } },
          h("span", { class: "m", style: { width: "44px", color: "var(--ac)" } }, "#" + c.seq), h("span", { class: "grow ell" }, c.purpose),
          h("span", { class: "m mu" }, compact(c.input_tokens)), h("span", { class: "m", style: { width: "60px", textAlign: "right" } }, usd(c.cost_usd, 3))))));
  }

  return { el, update };
}

function countsOnly(snap) {
  // A run without content: the plan record holds only items counted by kind and status.
  const counts = Object.entries(snap.counts || {});
  if (!counts.length) return h("div", { class: "mu", style: { padding: "10px 14px" } }, "No items in this snapshot.");
  return h("div", { style: { padding: "0 14px 12px" } }, h("div", { class: "mu", style: { marginBottom: "6px" } }, "Items by kind and status (the items themselves are not logged in a run without content):"),
    counts.map(([k, n]) => h("div", { class: "row" }, h("span", { class: "m grow" }, k), h("b", { class: "m" }, n))));
}

function notes(plan) {
  // What the plan's data does not hold, in words.
  return plan.missing.length ? h("div", { class: "banner warn" }, icon("info", 16), h("div", {}, plan.missing.map((m) => h("div", {}, cap(m) + ".")))) : null;
}

function cap(text) { return text ? text[0].toUpperCase() + text.slice(1) : text; }

function whatChanged(plan, id, query) {
  // Two snapshots side by side, items lined up by ID: added, removed, and the fields that changed.
  const back = h("a", { class: "btn", href: `#/run/${enc(id)}/plan` }, icon("left"), "Plan");
  if (plan.snapshots.length < 2) return h("div", { class: "stack" }, h("div", { class: "row" }, back, h("h2", { style: { margin: 0, fontSize: "18px" } }, "What changed")),
    h("div", { class: "card mu" }, "Only one snapshot in this run (the plan at run end), so there is nothing to compare. The plan records that hold the other snapshots are not in this run log."));
  const last = plan.snapshots.length - 1;
  const left = Number(query.left ?? last - 1), right = Number(query.right ?? last);
  const a = plan.snapshots[left], b = plan.snapshots[right];
  const ids = [...new Set([...a.items.map((i) => i.id), ...b.items.map((i) => i.id)])];
  const FIELDS = ["goal", "status", "priority", "round", "serves", "depends_on", "steps", "criteria", "note"];
  const show = (v) => (Array.isArray(v) ? v.join(", ") : isNone(v) ? "–" : String(v)) || "–";
  const select = (side, value) => h("select", { class: "fld", onchange: (e) => { location.hash = `#/run/${enc(id)}/plan/what-changed?left=${side === "left" ? e.target.value : left}&right=${side === "right" ? e.target.value : right}`; } },
    plan.snapshots.map((s, n) => h("option", { value: n, selected: n === value }, cap(s.event))));
  const cell = (item, other, tint) => !item ? h("div", { class: "nl", style: { padding: "10px 12px" } }, "not in this snapshot")
    : h("div", { style: { padding: "10px 12px", background: tint } }, FIELDS.map((f) => h("div", { class: "row", style: { flexWrap: "nowrap", alignItems: "flex-start", background: other && show(item[f]) !== show(other[f]) ? "var(--hl)" : "" } },
      h("span", { class: "mu", style: { width: "90px", flex: "none" } }, f), h("span", { class: "m", style: { wordBreak: "break-word" } }, show(item[f])))));
  return h("div", { class: "stack" },
    h("div", { class: "row" }, back, h("h2", { style: { margin: 0, fontSize: "18px" } }, "What changed"), h("div", { class: "grow" }), h("span", { class: "mu" }, "Left"), select("left", left), h("span", { class: "mu" }, "Right"), select("right", right)),
    h("div", { class: "card", style: { padding: 0 } }, ids.map((itemId) => {
      const x = a.items.find((i) => i.id === itemId), y = b.items.find((i) => i.id === itemId);
      const state = !x ? "added" : !y ? "removed" : FIELDS.some((f) => show(x[f]) !== show(y[f])) ? "changed" : "same";
      return h("div", { style: { display: "grid", gridTemplateColumns: "90px 1fr 1fr", borderBottom: "1px solid var(--ln)" } },
        h("div", { style: { padding: "10px 12px" } }, h("div", { class: "m", style: { fontWeight: 600 } }, itemId), h("span", { class: "tag " + ({ added: "gr", removed: "rd", changed: "or" }[state] || "") }, state)),
        cell(x, y, state === "removed" ? "var(--rm)" : ""), cell(y, x, state === "added" ? "var(--ad)" : ""));
    })));
}
