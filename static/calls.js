// The Calls tab: the call list (filter, sort, chips, size strip) beside one call's detail (numbers, request, reply,
// tool calls, raw record). Selecting a call changes only the detail: the list is never redrawn or scrolled away.
import { api, callColour, clipped, clock, compact, copy, copyButton, dur, enc, fill, h, icon, isNone, notLogged, num, pct, roleColours, setting, tsv, usd } from "./common.js";
import { strip } from "./charts.js";
import { exportDialog } from "./export.js";

const SORTS = { seq: ["Sequence", (c) => c.seq, true], start: ["Start time", (c) => c.start_time || c.end_time || "", true],
  duration: ["Duration", (c) => c.duration_s ?? -1, false], cost: ["Cost", (c) => c.cost_usd ?? -1, false],
  size: ["Size (tokens in)", (c) => c.input_tokens, false], cached: ["Cached share", (c) => (c.input_tokens ? c.cached_tokens / c.input_tokens : -1), true] };

export function callsTab(run, id, seq) {
  const colours = roleColours(run.calls.map((c) => c.role));
  if (!run.calls.length) {
    return { el: h("div", { class: "page" }, h("div", { class: "banner" }, icon("info", 16), "Model calls: not logged. This log holds tool calls only; see Tool calls.")) };
  }
  const big = setting("big_call_tokens");
  const state = { role: "", chip: "", text: "", textHits: null, sort: "seq", selected: Number(seq) || run.calls[0].seq };
  const details = new Map();   // seq -> the call's detail, loaded when first opened

  // ---------------------------------------------------------------------------------------------- the list
  const chips = {
    folds: ["Folds", (c) => c.fold_before || c.is_summary],
    drops: ["Cache drops", (c) => run.flags.some((f) => f.kind === "cache drops" && f.calls[1] === c.seq)],
    retries: ["Retries", (c) => (c.retries || 0) > 0],
    big: [`Over ${compact(big)}`, (c) => c.input_tokens >= big],
    noanswer: ["No answer", (c) => !["ok", ""].includes(c.outcome)],
  };
  const tbody = h("tbody");
  const rowsBySeq = {};
  const footCount = h("span", { class: "grow" });
  const roleHolder = h("div", { class: "row", style: { gap: "6px" } });
  const chipHolder = h("div", { class: "row", style: { gap: "6px" } });
  const sizeStrip = strip(run.calls, colours, state.selected, (s) => go(s));
  const scroller = h("div", { class: "scroll" }, h("table", { class: "t" },
    h("thead", {}, h("tr", {}, h("th", {}, "#"), h("th", {}, "Purpose"), h("th", { class: "num" }, "In"), h("th", { class: "num" }, "Cache"),
      h("th", { class: "num" }, "Out"), h("th", { class: "num" }, "Cost"), h("th", { class: "num" }, "Time"))), tbody));

  function visible() {
    const sort = SORTS[state.sort];
    const want = state.text.toLowerCase();
    const list = run.calls.filter((c) => (!state.role || c.role === state.role) && (!state.chip || chips[state.chip][1](c)) &&
      (!want || (c.purpose || "").toLowerCase().includes(want) || (state.textHits && state.textHits.has(c.seq))));
    return list.sort((a, b) => { const x = sort[1](a), y = sort[1](b); return (x > y ? 1 : x < y ? -1 : 0) * (sort[2] ? 1 : -1); });
  }

  function drawList() {
    // The rows (each made once and kept), in the order and filter chosen.
    const list = visible();
    fill(tbody, ...list.map((c) => rowsBySeq[c.seq] || (rowsBySeq[c.seq] = makeRow(c))));
    for (const [s, tr] of Object.entries(rowsBySeq)) tr.classList.toggle("on", Number(s) === state.selected);
    const cost = list.reduce((s, c) => s + (c.cost_usd || 0), 0);
    footCount.textContent = `${list.length} of ${run.calls.length} calls · Σ ${usd(cost)}`;
    const roles = {};
    run.calls.forEach((c) => { roles[c.role] = (roles[c.role] || 0) + 1; });
    fill(roleHolder, chip("All", run.calls.length, !state.role, () => { state.role = ""; }, null),
      Object.entries(roles).map(([r, n]) => chip(r || "no role", n, state.role === r, () => { state.role = r; }, colours[r])));
    fill(chipHolder, ...Object.entries(chips).map(([key, [label, test]]) => {
      const n = run.calls.filter(test).length;
      return n ? chip(label, n, state.chip === key, () => { state.chip = state.chip === key ? "" : key; }, null) : null;
    }).filter(Boolean), h("button", { class: "chip", disabled: true, title: "Files written are not in the log yet" }, "File written: not logged"));
  }

  function chip(label, count, on, act, colour) {
    return h("button", { class: "chip" + (on ? " chipOn" : ""), onclick: () => { act(); drawList(); } },
      colour ? h("span", { class: "sq", style: { background: colour } }) : null, label, h("span", { class: "m fa" }, count));
  }

  function makeRow(c) {
    const share = c.input_tokens ? c.cached_tokens / c.input_tokens : null;
    const tr = h("tr", { class: "click", onclick: () => go(c.seq) },
      h("td", { class: "m fa" }, c.seq),
      h("td", { style: { maxWidth: "260px" } }, h("span", { class: "row", style: { gap: "6px", flexWrap: "nowrap" } },
        h("span", { class: "sq", style: { background: callColour(c, colours) } }), h("span", { class: "ell" }, c.purpose || c.role),
        c.fold_before ? h("span", { class: "tag or" }, "cut") : null, ["ok", ""].includes(c.outcome) ? null : h("span", { class: "tag rd" }, c.outcome))),
      h("td", { class: "num" }, compact(c.input_tokens)),
      h("td", { class: "num", style: { color: share !== null && share < 0.5 ? "var(--or)" : "var(--mu)" } }, pct(share)),
      h("td", { class: "num" }, compact(c.output_tokens)), h("td", { class: "num" }, usd(c.cost_usd, 3)), h("td", { class: "num mu" }, dur(c.duration_s)));
    return tr;
  }

  // 1. The filter: purpose at once; text in messages from the server, when the run logged them.
  let searchTimer = null;
  const filter = h("input", { class: "fld grow", placeholder: "Filter by purpose or text in messages", oninput: (e) => {
    state.text = e.target.value;
    state.textHits = null;
    drawList();
    clearTimeout(searchTimer);
    if (state.text.length >= 3 && run.header.content_logged) {
      searchTimer = setTimeout(async () => {
        const found = await api(`/api/search?id=${enc(id)}&q=${enc(state.text)}`);
        state.textHits = new Set(found.calls);
        drawList();
      }, 300);
    }
  } });
  const sortSelect = h("select", { class: "fld", onchange: (e) => { state.sort = e.target.value; drawList(); } },
    Object.entries(SORTS).map(([k, [label]]) => h("option", { value: k }, label)));
  const listPane = h("div", { class: "calllist" },
    h("div", { class: "head" },
      h("div", { class: "row", style: { flexWrap: "nowrap" } }, filter, h("span", { class: "kbd" }, "/"), h("span", { class: "lbl" }, "Sort"), sortSelect),
      roleHolder, chipHolder,
      h("div", { class: "row" }, h("span", { class: "lbl grow" }, "Conversation size per call"), h("span", { class: "fa", style: { fontSize: "11px" } }, "click a bar to select")),
      sizeStrip),
    scroller,
    h("div", { class: "foot" }, footCount, h("span", {}, h("span", { class: "kbd" }, "j"), " ", h("span", { class: "kbd" }, "k"), " move · ", h("span", { class: "kbd" }, "c"), " compare"),
      copyButton("Copy table", () => tsv([["#", "role", "purpose", "start", "duration s", "tokens in", "cached", "out", "thinking", "cost usd", "outcome"],
        ...visible().map((c) => [c.seq, c.role, c.purpose, c.start_time || c.end_time, c.duration_s, c.input_tokens, c.cached_tokens, c.output_tokens, c.thinking_tokens, c.cost_usd, c.outcome])]))));

  // ---------------------------------------------------------------------------------------------- the detail
  const detailPane = h("div", { class: "calldetail" });
  let subtab = "request";

  async function showDetail() {
    // 1. The call's numbers at once; its content when loaded.
    const call = run.calls.find((c) => c.seq === state.selected);
    if (!call) return;
    const index = run.calls.indexOf(call);
    const prev = run.calls[index - 1], next = run.calls[index + 1];
    const share = call.input_tokens ? call.cached_tokens / call.input_tokens : null;
    const nav = (target, name, title) => h("button", { class: "ib", title, disabled: !target, onclick: () => target && go(target.seq) }, icon(name));
    const body = h("div", {}, h("div", { class: "mu", style: { padding: "20px 0" } }, "Loading…"));
    fill(detailPane, 
      h("div", { class: "row", style: { flexWrap: "nowrap" } }, nav(prev, "up", "Previous call (k)"), nav(next, "down", "Next call (j)"),
        h("h2", { style: { fontSize: "20px", margin: "0 4px" } }, `Call #${call.seq}`), h("span", { class: "mu" }, `of ${run.calls.length}`),
        h("span", { class: "tag", style: { background: "var(--acs)", color: "var(--act)" } }, call.role || "no role"),
        call.is_summary ? h("span", { class: "tag or" }, "summary") : null,
        call.step_kind ? h("a", { class: "tag te", href: call.plan_item ? `#/run/${enc(id)}/plan?item=${enc(call.plan_item)}` : `#/run/${enc(id)}/plan`, title: "the stretch this call belongs to" },
          [call.step_kind, call.plan_item, isNone(call.round) ? null : `round ${call.round}`].filter(Boolean).join(" · ")) : null),
      h("div", { class: "row", style: { margin: "6px 0 12px" } }, h("span", { style: { fontSize: "15px", fontWeight: 500 } }, call.purpose || notLogged("purpose not logged")),
        h("span", { class: "m mu" }, `call id ${call.call_id || "not logged"}`),
        h("span", { class: "m mu" }, call.start_time ? `${clock(call.start_time)} → ${clock(call.end_time)}` : call.end_time ? `ended ${call.end_time}` : "times not logged"),
        h("span", { class: ["ok", ""].includes(call.outcome) ? "gr m" : "rd m" }, call.outcome || "outcome not logged"),
        call.retries ? h("span", { class: "tag or" }, `${call.retries} retries`) : null),
      h("div", { class: "nums" },
        numBox("Tokens in", num(call.input_tokens)), numBox("Cached", [num(call.cached_tokens), " ", h("span", { class: "fa", style: { fontSize: "12px" } }, pct(share))]),
        numBox("Out", num(call.output_tokens)), numBox("Thinking", num(call.thinking_tokens)), numBox("Cost", usd(call.cost_usd, 3)), numBox("Time", dur(call.duration_s))),
      call.fold_before ? h("div", { class: "banner warn", style: { marginTop: "10px" } }, "Cut before this call: " + call.fold_before) : null,
      body);

    // 2. The content (loaded once per call).
    const seqNow = call.seq;
    let detail = details.get(seqNow);
    if (!detail) {
      try { detail = await api(`/api/call?id=${enc(id)}&seq=${seqNow}`); } catch (err) { fill(body, h("div", { class: "banner warn" }, err.message)); return; }
      details.set(seqNow, detail);
    }
    if (state.selected !== seqNow) return;   // another call was picked meanwhile
    fill(body, ...detailBody(call, detail, prev));
  }

  function numBox(label, value) { return h("div", {}, h("div", { class: "lbl" }, label), h("div", { class: "v" }, value)); }

  function detailBody(call, detail, prev) {
    // The sub tabs and their content.
    const content = h("div");
    const tabsHolder = h("div", { class: "subtabs" });
    const messages = detail.messages || [];
    const draw = () => {
      const tab = (key, label, count) => h("button", { class: "st" + (subtab === key ? " stOn" : ""), onclick: () => { subtab = key; draw(); } }, label, count === undefined ? null : h("span", { class: "cnt" }, count));
      fill(tabsHolder, 
        tab("request", "Request", detail.messages ? `${messages.length} msgs` : "not logged"), tab("reply", "Reply"),
        tab("tools", "Tool calls", detail.tool_uses.length), tab("raw", "Raw record"), h("div", { class: "grow" }),
        prev ? h("a", { class: "btn", href: `#/run/${enc(id)}/compare?mode=calls&a=${enc(id)}&sa=${prev.seq}&b=${enc(id)}&sb=${call.seq}` }, `Compare with #${prev.seq}`) : null,
        detail.messages ? copyButton("Copy request", () => JSON.stringify(messages.map((m) => m.original), null, 2)) : null,
        h("button", { class: "btn", onclick: () => exportDialog(run, id, call.seq) }, "Export call"));
      if (subtab === "request") fill(content, ...requestView(call, detail));
      else if (subtab === "reply") fill(content, ...replyView(call, detail));
      else if (subtab === "tools") fill(content, ...toolsView(call, detail));
      else fill(content, rawView(call));
    };
    draw();
    return [h("div", { class: "mu", style: { margin: "10px 0 0" } }, detail.missing.length ? "Not logged: " + detail.missing.join("; ") : ""), tabsHolder, content];
  }

  // ---------------------------------------------------------------------------------------------- request
  function requestView(call, detail) {
    if (!detail.messages) return [h("div", { class: "banner" }, icon("info", 16), "The request was not logged for this call (no content in this log).")];
    const size = detail.size;
    const fullHref = (part) => `#/full/${enc(id)}/${call.seq}/${part}`;

    // 1. What the request is made of, and the checks.
    const parts = [["instructions", size.instructions_chars, "var(--pu)"], ["tools offered", size.tools_chars, "var(--te)"],
      [size.previous_seq ? `history unchanged from #${size.previous_seq}` : "history", size.unchanged_chars, "var(--ln2)"], ["new in this call", size.new_chars, "var(--ac)"]];
    const approx = size.approx_tokens, logged = size.logged_input_tokens;
    const diff = logged ? (approx - logged) / logged : null;
    const make = h("div", { class: "card", style: { padding: "12px 14px" } },
      h("div", { class: "row", style: { marginBottom: "8px" } }, h("span", { class: "lbl grow" }, "What this request is made of"),
        detail.request_matches_sent === true ? h("span", { class: "gr row", style: { gap: "4px" } }, icon("check"), "rebuilt request matches what was sent, character for character")
          : detail.request_matches_sent === false ? h("span", { class: "rd" }, "rebuilt request DIFFERS from what was sent") : h("span", { class: "fa" }, "no hash logged to check the rebuilt request")),
      h("div", { class: "make" }, parts.filter((p) => p[1] > 0).map(([, v, c]) => h("div", { style: { flex: v + " 1 0", background: c } }))),
      h("div", { class: "row", style: { gap: "14px", fontSize: "12px", marginTop: "6px" } },
        parts.map(([k, v, c]) => h("span", { class: "row", style: { gap: "5px" } }, h("span", { class: "sq", style: { background: c } }), `${k} ≈${num(v / size.chars_per_token)} tok`))),
      h("div", { class: "mu", style: { fontSize: "12px", marginTop: "6px" } },
        `Message and tool sizes: ${num(size.chars)} chars ≈ ${num(approx)} tokens at this run's ${size.chars_per_token.toFixed(2)} chars per token, against ${num(logged)} tokens logged` +
        (diff === null ? "" : ` (${diff >= 0 ? "+" : ""}${(diff * 100).toFixed(1)}%)`) + (size.thinking_chars ? ` · thinking sent back: ${num(size.thinking_chars)} chars` : "") +
        ". The logged count is the real one; the estimate shows what each part weighs."));

    // 2. Controls, then the messages: instructions, tools, repeats folded into one line, then what is new.
    const fold = { on: setting("foldRepeats"), open: new Set() };
    const list = h("div");
    const controls = h("div", { class: "row", style: { margin: "12px 0 4px" } });
    const drawMessages = () => {
      fill(controls, 
        h("button", { class: "chip" + (fold.on ? " chipOn" : ""), onclick: () => { fold.on = !fold.on; drawMessages(); } }, "Fold repeats"),
        h("span", { class: "chip", style: { cursor: "default" } }, `Clip: ${setting("clipLines")} lines`), h("div", { class: "grow" }),
        h("button", { class: "chip", onclick: () => { detail.messages.forEach((m) => fold.open.add(m.index)); fold.on = false; drawMessages(); } }, "Expand all"),
        h("button", { class: "chip", onclick: () => { fold.open.clear(); fold.on = true; drawMessages(); } }, "Collapse all"));
      const out = [];
      const msgs = detail.messages;
      let i = 0, newShown = false;
      out.push(toolsOffered(detail, fullHref("tools"), fold));
      while (i < msgs.length) {
        const m = msgs[i];
        // A stretch of non-system messages also sent by the previous call: one line.
        if (fold.on && m.same_as_call && m.role !== "system") {
          let j = i;
          while (j < msgs.length && msgs[j].same_as_call && msgs[j].role !== "system") j++;
          const group = msgs.slice(i, j);
          const chars = group.reduce((s, x) => s + x.chars, 0);
          out.push(h("div", { class: "folded" }, icon("fold"), h("span", { class: "grow" }, `${group.length} message${group.length > 1 ? "s" : ""} same as call #${m.same_as_call} (${group.length > 1 ? `msgs ${group[0].index}–${group[group.length - 1].index}` : `msg ${group[0].index}`})`),
            h("span", { class: "m" }, `≈${num(chars / size.chars_per_token)} tok`), h("a", { onclick: () => { group.forEach((g) => fold.open.add(g.index)); fold.on = false; drawMessages(); } }, "Show")));
          i = j;
          continue;
        }
        if (!m.same_as_call && m.role !== "system" && !newShown && size.previous_seq) {
          out.push(h("div", { class: "sep lbl" }, `New since call #${size.previous_seq}`));
          newShown = true;
        }
        const openByDefault = !m.same_as_call && m.role !== "system";
        out.push(messageCard(m, fullHref(`message:${m.index}`), openByDefault || fold.open.has(m.index)));
        i++;
      }
      fill(list, ...out);
    };
    drawMessages();
    return [make, controls, list];
  }

  function toolsOffered(detail, href) {
    if (!detail.tools_offered.length) return null;
    const text = JSON.stringify(detail.tools_offered, null, 2);
    return collapsible(h("span", { class: "role tools" }, "tools"), `${detail.tools_offered.length} tools offered`, null,
      `${num(text.length)} ch · ≈${num(text.length / detail.size.chars_per_token)} tok`, text, JSON.stringify(detail.tools_offered), href, false);
  }

  function messageCard(m, href, open) {
    const badges = [m.same_as_call ? h("span", { class: "mu" }, `same as call #${m.same_as_call}`) : null,
      m.full_chars ? h("span", { class: "tag or" }, "clipped before the model saw it") : null];
    const sizeText = m.full_chars ? `sent ${num(m.chars)} ch · ≈${num(m.approx_tokens)} tok of full ${num(m.full_chars)} ch` : `${num(m.chars)} ch · ≈${num(m.approx_tokens)} tok`;
    // Thinking text sent back with an assistant message is shown first, labelled, and counted in its size.
    const shown = m.thinking ? `[thinking sent back, ${num(m.thinking.length)} chars]\n${m.thinking}\n\n[text]\n${m.text}` : m.text;
    if (m.thinking) badges.push(h("span", { class: "tag pu" }, "thinking"));
    return collapsible([h("span", { class: "m fa" }, `msg ${m.index}`), h("span", { class: "role " + m.role }, m.role === "tool" ? "tool result" : m.role)],
      m.title, badges, sizeText, shown, JSON.stringify(m.original), href, open);
  }

  function collapsible(tag, title, badges, sizeText, text, original, href, open) {
    // A message card: its head always; its text clipped, shown at once or on a click.
    const body = h("div", { class: "msgbody" });
    let shown = false;
    const toggle = () => { shown = !shown; fill(body, ...(shown ? [clipped(text, href)] : [])); body.hidden = !shown; };
    body.hidden = true;
    const card = h("div", { class: "msg" },
      h("div", { class: "msghead", style: { cursor: "pointer" }, onclick: toggle }, tag, h("span", { style: { fontWeight: 500 } }, title), badges, h("div", { class: "grow" }),
        h("span", { class: "m mu", style: { fontSize: "12px" } }, sizeText),
        copyButton("text", () => text, "ib"), h("button", { class: "ib", title: "Copy original (JSON)", onclick: (e) => { e.stopPropagation(); copy(original, "Copied original"); } }, "{}"),
        h("a", { class: "ib", href, target: "_blank", rel: "noopener", title: "Open in full view", onclick: (e) => e.stopPropagation() }, icon("open"))),
      body);
    if (open) toggle();
    return card;
  }

  // ---------------------------------------------------------------------------------------------- reply, tools, raw
  function replyView(call, detail) {
    const reply = detail.call.reply;
    if (!reply) return [h("div", { class: "banner" }, icon("info", 16), "The reply was not logged for this call.")];
    const href = `#/full/${enc(id)}/${call.seq}/reply`;
    return [h("div", { class: "row", style: { marginBottom: "8px" } }, h("span", { class: "mu grow" }, `finish reason: ${reply.finish_reason || "not logged"}`),
      copyButton("Copy reply text", () => reply.text || ""), copyButton("Copy reply (original)", () => JSON.stringify(reply, null, 2))),
      h("div", { class: "msg" }, h("div", { class: "msghead" }, h("span", { class: "role assistant" }, "assistant"), h("span", { style: { fontWeight: 500 } }, "Reply text"), h("div", { class: "grow" }),
        h("span", { class: "m mu" }, `${num((reply.text || "").length)} ch`)), h("div", { class: "msgbody" }, clipped(reply.text || "(no text)", href))),
      (reply.tool_calls || []).map((t) => h("div", { class: "msg" }, h("div", { class: "msghead" }, h("span", { class: "role assistant" }, "tool call"), h("span", { class: "m", style: { fontWeight: 500 } }, t.name)),
        h("div", { class: "msgbody" }, clipped(JSON.stringify(t.arguments, null, 2)))))];
  }

  function toolsView(call, detail) {
    if (!detail.tool_uses.length) return [h("div", { class: "mu" }, "No tool calls logged for this call.")];
    return detail.tool_uses.map((t) => {
      const returned = detail.returned_texts[t.index];
      return h("div", { class: "msg" },
        h("div", { class: "msghead" }, h("span", { class: "m fa" }, `tool call ${t.index}`), h("span", { class: "m", style: { fontWeight: 500 } }, t.name),
          t.clipped ? h("span", { class: "tag or" }, "clipped") : null, t.outcome && t.outcome !== "ok" ? h("span", { class: "tag rd" }, t.outcome) : null, h("div", { class: "grow" }),
          h("span", { class: "m mu", style: { fontSize: "12px" } }, `full ${num(t.result_chars)} ch · returned ${isNone(t.returned_chars) ? "not logged" : num(t.returned_chars) + " ch"} · ${dur(t.duration_s)}`),
          h("a", { class: "ib", href: `#/full/${enc(id)}/-/tool:${t.index}`, target: "_blank", rel: "noopener", title: "Open in full view" }, icon("open"))),
        h("div", { class: "msgbody" }, h("div", { class: "lbl", style: { padding: "8px 12px 0" } }, "Inputs"), clipped(JSON.stringify(t.arguments, null, 2) || "not logged"),
          h("div", { class: "lbl", style: { padding: "8px 12px 0" } }, "Returned to the model"), returned === undefined ? h("div", { class: "nl", style: { padding: "8px 12px" } }, "not logged") : clipped(returned)),
        t.artifact_path ? h("div", { class: "clipbar" }, `full result saved by the harness at ${t.artifact_path} (not in the log)`) : null);
    });
  }

  function rawView(call) {
    // The call's records exactly as written (run logs); older runs show the call as read.
    const holder = h("div", { class: "mu" }, "Loading…");
    if (!run.header.source.startsWith("run log")) {
      fill(holder, h("div", { class: "mu", style: { marginBottom: "8px" } }, "This run was read from a kit folder; the call as read:"), clipped(JSON.stringify(call, null, 2)));
      return holder;
    }
    api(`/api/export?id=${enc(id)}&what=call&seq=${call.seq}&format=original`).then((f) => {
      fill(holder, h("div", { class: "row", style: { marginBottom: "8px" } }, h("span", { class: "mu grow" }, `${f.name} · the call record and the records it points to, as written`),
        copyButton("Copy records", () => fetch(`/api/export?id=${enc(id)}&what=call&seq=${call.seq}&format=original&mode=text`).then((r) => r.text()))),
      clipped(f.preview.split("\n").map((l) => { try { return JSON.stringify(JSON.parse(l), null, 1).slice(0, 4000); } catch { return l; } }).join("\n")));
    }).catch((err) => fill(holder, h("div", { class: "banner warn" }, err.message)));
    return holder;
  }

  // ---------------------------------------------------------------------------------------------- selecting
  function go(s) { location.hash = `#/run/${enc(id)}/calls/${s}`; }

  function select(s) {
    // Mark the row, keep it in view, outline its bar, show its detail.
    state.selected = Number(s);
    for (const [k, tr] of Object.entries(rowsBySeq)) tr.classList.toggle("on", Number(k) === state.selected);
    const row = rowsBySeq[state.selected];
    if (row) row.scrollIntoView({ block: "nearest" });
    sizeStrip.select(state.selected);
    detailPane.scrollTop = 0;
    showDetail();
  }

  // Keys: j / k next and previous call in the list's order, c compare with the previous call, / the filter.
  document.addEventListener("keydown", (e) => {
    const app = document.getElementById("app");
    if (app.dataset.run !== id || app.dataset.tab !== "calls" || !document.body.contains(listPane)) return;
    if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName) || e.metaKey || e.ctrlKey) return;
    const list = visible();
    const at = list.findIndex((c) => c.seq === state.selected);
    if (e.key === "j" && list[at + 1]) go(list[at + 1].seq);
    else if (e.key === "k" && at > 0) go(list[at - 1].seq);
    else if (e.key === "/") { e.preventDefault(); filter.focus(); }
    else if (e.key === "c") {
      const index = run.calls.findIndex((c) => c.seq === state.selected);
      if (index > 0) location.hash = `#/run/${enc(id)}/compare?mode=calls&a=${enc(id)}&sa=${run.calls[index - 1].seq}&b=${enc(id)}&sb=${state.selected}`;
    }
  });

  // The first view.
  drawList();
  select(state.selected);
  return {
    el: h("div", { class: "callsplit" }, listPane, detailPane),
    update: (rest, query) => {
      const s = rest && rest[0];
      if (query && query.sort && query.sort in SORTS) { state.sort = query.sort; sortSelect.value = query.sort; drawList(); }
      if (s && Number(s) !== state.selected) select(s);
    },
  };
}
