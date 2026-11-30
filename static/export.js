// The export dialog: this call, the whole run, or a table; as the original records, the request in chat format, or
// readable Markdown; previewed, then copied or saved. Nothing is written by the viewer: a save is a browser download.
import { api, copy, dialog, enc, fill, h, icon, num, saveFile, shortId, tsv } from "./common.js";

const FORMATS = {
  original: ["Original records", ".jsonl", "the record and the stored records it points to, exactly as logged"],
  chat: ["Request in chat format", ".json", "full request rebuilt, ready to send again, with the reply"],
  md: ["Readable", ".md", "messages, sizes and numbers as plain text, for pasting into a chat"],
};

export function exportDialog(run, id, seq) {
  // 1. What can be exported: a call only from its call page; the original records only from a run log.
  const isLog = run.header.source.startsWith("run log");
  const state = { what: seq ? "call" : "run", format: isLog ? (seq ? "chat" : "original") : "md" };
  const preview = h("div", { class: "code", style: { minHeight: "300px", maxHeight: "440px", overflow: "auto", border: "1px solid var(--ln)", borderRadius: "8px", padding: "8px 12px", whiteSpace: "pre-wrap", wordBreak: "break-word" } });
  const meta = h("div", { class: "row", style: { margin: "0 0 8px" } });
  const check = h("div", { class: "mu", style: { fontSize: "12px", marginTop: "8px" } });
  const left = h("div", { style: { padding: "16px 20px", borderRight: "1px solid var(--ln)" } });
  let current = null;   // { name, text } for tables, or the server's preview answer

  const allowed = (format) => {
    if (state.what === "calls" || state.what === "flags") return format === "tsv";
    if (format === "original") return isLog;
    if (format === "chat") return state.what === "call" && run.header.content_logged;
    return format === "md";
  };

  function option(group, key, title, ext, sub, disabled) {
    return h("button", { class: "opt" + (state[group] === key ? " optOn" : ""), disabled, onclick: () => { state[group] = key; fix(); draw(); } },
      h("input", { type: "radio", checked: state[group] === key, tabindex: -1, style: { marginTop: "3px" } }),
      h("div", {}, h("div", { style: { fontWeight: 500 } }, title, " ", h("span", { class: "m fa", style: { fontSize: "11px" } }, ext)), h("div", { class: "mu", style: { fontSize: "12px" } }, sub)));
  }
  function fix() {
    // Keep a format that fits what is chosen.
    if (state.what === "calls" || state.what === "flags") state.format = "tsv";
    else if (!allowed(state.format)) state.format = ["original", "chat", "md"].find(allowed);
  }

  async function draw() {
    // 2. The choices.
    fill(left, h("div", { class: "lbl", style: { marginBottom: "8px" } }, "What"),
      seq ? option("what", "call", `This call · #${seq}`, "", "request, reply and numbers") : null,
      option("what", "run", `Whole run · ${shortId(id)}`, "", `${run.calls.length} calls, header and footer`),
      option("what", "calls", "Call list as a table", ".tsv", `${run.calls.length} rows, every number per call`, !run.calls.length),
      option("what", "flags", "Flags as a table", ".tsv", `${run.flags.length} flags with their numbers and calls`),
      state.what === "calls" || state.what === "flags" ? null : [h("div", { class: "lbl", style: { margin: "14px 0 8px" } }, "Format"),
        Object.entries(FORMATS).map(([k, [title, ext, sub]]) => option("format", k, title, ext, allowed(k) ? sub : notAllowed(k), !allowed(k)))]);

    // 3. The preview: tables are made here; calls and runs by the server.
    preview.textContent = "Loading…";
    fill(check);
    if (state.what === "calls" || state.what === "flags") {
      const text = state.what === "calls"
        ? tsv([["#", "role", "purpose", "start", "duration s", "tokens in", "cached", "out", "thinking", "cost usd", "retries", "outcome"],
          ...run.calls.map((c) => [c.seq, c.role, c.purpose, c.start_time || c.end_time, c.duration_s, c.input_tokens, c.cached_tokens, c.output_tokens, c.thinking_tokens, c.cost_usd, c.retries, c.outcome])])
        : tsv([["kind", "title", "numbers", "detail", "calls", "tool calls"], ...run.flags.map((f) => [f.kind, f.title, f.text, f.detail, f.calls.join(" "), f.tools.join(" ")])]);
      current = { name: `${state.what}-${shortId(id).replace(/\W/g, "")}.tsv`, text };
      fill(meta, h("span", { class: "m", style: { fontWeight: 500 } }, current.name), h("span", { class: "mu" }, `${num(text.length)} chars`));
      preview.textContent = text.slice(0, 20000);
      return;
    }
    try {
      current = await api(exportUrl("preview"));
      fill(meta, h("span", { class: "m", style: { fontWeight: 500 } }, current.name), h("span", { class: "mu" }, `about ${(current.bytes / 1e6).toFixed(2)} MB`));
      preview.textContent = current.preview + (current.clipped ? "\n…" : "");
      if (current.matches_sent === true) fill(check, h("span", { class: "gr row", style: { gap: "4px", flexWrap: "nowrap" } }, icon("check"), "Rebuilt from stored messages; matches what was sent character for character."));
      if (current.matches_sent === false) fill(check, h("span", { class: "rd" }, "Rebuilt request DIFFERS from what was sent."));
    } catch (err) {
      current = null;
      preview.textContent = err.message;
    }
  }

  function notAllowed(format) {
    if (format === "original") return "not available: this run was read from a kit folder, not a run log";
    if (format === "chat") return state.what === "run" ? "for single calls only (a whole run repeats the conversation per call)" : "not available: the request was not logged";
    return "";
  }
  const exportUrl = (mode) => `/api/export?id=${enc(id)}&what=${state.what}&format=${state.format}${state.what === "call" ? "&seq=" + seq : ""}&mode=${mode}`;

  // 4. Copy the whole text, or save it.
  async function wholeText() {
    if (state.what === "calls" || state.what === "flags") return current.text;
    return fetch(exportUrl("text")).then((r) => r.text());
  }
  const save = () => {
    if (state.what === "calls" || state.what === "flags") saveFile(current.name, current.text);
    else location.href = exportUrl("download");
  };

  fix();
  const body = h("div", { style: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)" } }, left,
    h("div", { style: { padding: "16px 20px", background: "var(--bg)" } }, h("div", { class: "lbl", style: { marginBottom: "8px" } }, "Preview"), meta, preview, check));
  const d = dialog("Export", body, [h("span", { class: "mu grow" }, "Saved by your browser to its downloads folder. Log files are not touched."),
    h("button", { class: "btn", onclick: () => d.close() }, "Cancel"),
    h("button", { class: "btn", onclick: async () => copy(await wholeText(), "Copied to clipboard") }, "Copy to clipboard"),
    h("button", { class: "btn btnp", onclick: save }, "Save file")]);
  draw();
}
