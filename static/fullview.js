// The full view (its own tab): one message, reply, tool list or tool result in full, with line numbers, search, go to
// line, wrap, copy as plain text or original, and save as a file.
import { api, copy, enc, fill, h, icon, num, saveFile, shortId, tokOf } from "./common.js";
import { topBar } from "./shell.js";

export async function fullViewPage(app, id, seq, part) {
  // 1. The text.
  const callSeq = seq === "-" ? "" : seq;
  const piece = await api(`/api/text?id=${enc(id)}&seq=${callSeq}&part=${enc(part)}`);
  const original = piece.original === null ? null : JSON.stringify(piece.original, null, 2);
  const state = { view: "text", wrap: true, query: "", hits: [], at: 0 };
  document.title = piece.title + " · Run log viewer";

  // 2. The lines, with search hits marked.
  const lines = h("div", { class: "fulllines code" });
  const hitInfo = h("span", { class: "m mu" });
  function current() { return state.view === "text" ? piece.text : original || ""; }
  function drawLines() {
    const text = current().split("\n");
    const q = state.query.toLowerCase();
    state.hits = [];
    fill(lines, ...text.map((line, i) => {
      const span = h("span");
      if (q && line.toLowerCase().includes(q)) {
        // Each match in the line, marked.
        let from = 0;
        const lower = line.toLowerCase();
        for (let at = lower.indexOf(q); at >= 0; at = lower.indexOf(q, from)) {
          span.append(line.slice(from, at));
          const mark = h("span", { class: "hit" }, line.slice(at, at + q.length));
          state.hits.push(mark);
          span.append(mark);
          from = at + q.length;
        }
        span.append(line.slice(from));
      } else {
        span.textContent = line || " ";
      }
      return h("div", { class: "ln", id: "L" + (i + 1) }, h("b", {}, i + 1), span);
    }));
    lines.classList.toggle("nowrap", !state.wrap);
    state.at = 0;
    focusHit();
  }
  function focusHit() {
    state.hits.forEach((m, k) => { m.className = k === state.at ? "hitOn" : "hit"; });
    hitInfo.textContent = state.query ? (state.hits.length ? `${state.at + 1} of ${state.hits.length}` : "no matches") : "";
    if (state.hits[state.at]) state.hits[state.at].scrollIntoView({ block: "center" });
  }
  const step = (d) => { if (state.hits.length) { state.at = (state.at + d + state.hits.length) % state.hits.length; focusHit(); } };

  // 3. The bar: text or original, search, go to line, wrap, copy, save.
  const seg = (key, label, disabled) => h("button", { class: "seg" + (state.view === key ? " segOn" : ""), disabled, onclick: () => { state.view = key; draw(); } }, label);
  const search = h("input", { class: "fld", style: { width: "240px", border: 0, background: "transparent" }, placeholder: "Search", oninput: (e) => { state.query = e.target.value; drawLines(); },
    onkeydown: (e) => { if (e.key === "Enter") step(e.shiftKey ? -1 : 1); } });
  const goLine = h("input", { class: "fld m", style: { width: "80px" }, type: "number", min: 1, placeholder: "1",
    onkeydown: (e) => { if (e.key === "Enter") { const el = document.getElementById("L" + e.target.value); if (el) { el.scrollIntoView({ block: "center" }); el.style.background = "var(--hl)"; setTimeout(() => { el.style.background = ""; }, 1200); } } } });
  const bar = h("div", { class: "fullbar" });
  const back = `#/run/${enc(id)}/${callSeq ? "calls/" + callSeq : "tools"}`;
  function draw() {
    fill(bar, 
      piece.full_chars ? h("span", { class: "tag or" }, `sent to model ${num(piece.sent_chars)} ch · full ${num(piece.full_chars)} ch: ${piece.note}`) : piece.note ? h("span", { class: "tag or" }, piece.note) : null,
      h("div", { class: "seggroup" }, seg("text", "Text"), seg("original", "Original record", original === null)),
      h("label", { class: "fld row", style: { gap: "6px", padding: "0 0 0 10px" } }, icon("search"), search), hitInfo,
      h("button", { class: "ib", title: "Previous match", onclick: () => step(-1) }, icon("up")), h("button", { class: "ib", title: "Next match", onclick: () => step(1) }, icon("down")),
      h("span", { class: "mu" }, "Go to line"), goLine, h("div", { class: "grow" }),
      h("button", { class: "chip" + (state.wrap ? " chipOn" : ""), onclick: () => { state.wrap = !state.wrap; draw(); } }, "Wrap"),
      h("button", { class: "btn", onclick: () => copy(piece.text, "Copied as plain text") }, "Copy as plain text"),
      original === null ? null : h("button", { class: "btn", onclick: () => copy(JSON.stringify(piece.original), "Copied original") }, "Copy original"),
      h("button", { class: "btn", onclick: () => saveFile(fileName(piece.title, state.view), current()) }, "Save as file"));
    drawLines();
  }

  // 4. The page; Esc goes back to the call, at the same scroll.
  const text = piece.text;
  app.dataset.run = ""; app.dataset.tab = "";
  fill(app, 
    topBar([h("a", { class: "btn", href: back }, icon("left"), callSeq ? `Call #${callSeq}` : "Tool calls"), h("a", { href: "#/" }, "Runs"), h("a", { class: "m", href: `#/run/${enc(id)}/overview` }, shortId(id)), h("span", { class: "here" }, piece.title)]),
    bar, lines,
    h("div", { class: "fullfoot" }, h("span", {}, `${num(text.split("\n").length)} lines`), h("span", {}, `${num(text.length)} ch`), h("span", {}, `≈${num(tokOf(text.length))} tok`), h("span", {}, "read-only"),
      h("span", { class: "grow" }), h("span", {}, "Esc: back to the call")));
  draw();
  document.onkeydown = (e) => { if (e.key === "Escape" && location.hash.startsWith("#/full/")) location.hash = back; };
}

function fileName(title, view) {
  return title.replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").toLowerCase() + (view === "original" ? ".json" : ".txt");
}
