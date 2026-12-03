// Shared helpers for every page: building elements, the API, number formats, settings, copying, clipped text.
// Every logged text is put in the page as text (textContent), never as HTML.

// ---------------------------------------------------------------------------------------------- elements
export function h(tag, attrs, ...children) {
  // Builds an element; "on..." attributes are handlers; children are elements or text.
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (key.startsWith("on")) el[key] = value;
    else if (key === "style" && typeof value === "object") Object.assign(el.style, value);
    else if (value !== undefined && value !== null && value !== false) el.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

export function fill(el, ...children) {
  // Replaces an element's children; arrays are flattened and empty ones (null, undefined, false) skipped.
  el.replaceChildren(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false)
    .map((c) => (c instanceof Node ? c : String(c))));
  return el;
}

export function svg(tag, attrs, ...children) {
  // An SVG element, the same way.
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (key.startsWith("on")) el[key] = value;
    else if (value !== undefined && value !== null) el.setAttribute(key, value);
  }
  for (const child of children.flat()) if (child !== null && child !== undefined) el.append(child instanceof Node ? child : String(child));
  return el;
}

// Small icons from the design, drawn with the current text colour.
const ICONS = {
  logo: '<rect x="2" y="3" width="16" height="3" rx="1" fill="var(--ac)"/><rect x="2" y="8.5" width="11" height="3" rx="1" fill="var(--tx)"/><rect x="2" y="14" width="7" height="3" rx="1" fill="var(--or)"/>',
  folder: '<path d="M1.5 4.5v8h13v-7H8L6.5 3.5h-5z" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  search: '<circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.6"/>',
  sun: '<circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4" stroke="currentColor" stroke-width="1.4"/>',
  moon: '<path d="M13.5 9.5A5.5 5.5 0 016.5 2.5a5.5 5.5 0 107 7z" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  gear: '<circle cx="8" cy="8" r="2.3" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M3.4 12.6l1.3-1.3M11.3 4.7l1.3-1.3" stroke="currentColor" stroke-width="1.4"/>',
  copy: '<rect x="5" y="5" width="8.5" height="8.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M3 10.5V3.5A1 1 0 014 2.5h6.5" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  open: '<path d="M9 2.5h4.5V7M13.5 2.5L7.5 8.5M12 9.5v4H2.5V4h4" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  upload: '<path d="M8 11V2.5M4.5 6L8 2.5 11.5 6M2.5 10v3.5h11V10" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  info: '<circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 7v4M8 4.6v.1" stroke="currentColor" stroke-width="1.6"/>',
  check: '<path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  close: '<path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" stroke-width="1.6"/>',
  swap: '<path d="M2.5 5.5h10l-2.5-2.5M13.5 10.5h-10l2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  left: '<path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  up: '<path d="M3 10l5-5 5 5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  down: '<path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  fold: '<path d="M5 6l3-3 3 3M5 10l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.4"/>',
};
export function icon(name, size = 14) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  el.setAttribute("width", size); el.setAttribute("height", size);
  el.setAttribute("viewBox", name === "logo" ? "0 0 20 20" : "0 0 16 16");
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = ICONS[name];   // fixed markup from this file, never logged text
  return el;
}

// ---------------------------------------------------------------------------------------------- API
export async function api(path, body) {
  // A JSON answer from the viewer's own server (127.0.0.1); an error answer throws.
  const options = body === undefined ? {} : { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) };
  const answer = await fetch(path, options).then((r) => r.json());
  if (answer && answer.error) throw new Error(answer.error);
  return answer;
}
export const enc = encodeURIComponent;

// ---------------------------------------------------------------------------------------------- formats
const NOT_LOGGED = "not logged";
export const isNone = (v) => v === null || v === undefined;
export function notLogged(text = NOT_LOGGED) { return h("span", { class: "nl" }, text); }
export function num(n) { return isNone(n) ? NOT_LOGGED : Math.round(n).toLocaleString("en-US"); }
export function compact(n) {
  // 3.87M, 66.0k, 860.
  if (isNone(n)) return NOT_LOGGED;
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + "M";
  if (a >= 1e3) return (n / 1e3).toFixed(1) + "k";
  return String(Math.round(n));
}
export function bytes(n) {
  // 31 MB, 164 KB, 228 B.
  if (isNone(n)) return NOT_LOGGED;
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + " MB";
  if (n >= 1e3) return Math.round(n / 1e3) + " KB";
  return n + " B";
}
export function usd(n, digits = 2) { return isNone(n) ? NOT_LOGGED : "$" + Number(n).toFixed(digits); }
export function pct(n) { return isNone(n) ? NOT_LOGGED : Math.round(100 * n) + "%"; }
export function dur(s) {
  // 14.3s, 12m 03s, 1h 22m.
  if (isNone(s)) return NOT_LOGGED;
  if (s < 60) return s.toFixed(1) + "s";
  const m = Math.floor(s / 60), r = Math.round(s % 60);
  if (m < 60) return `${m}m ${String(r).padStart(2, "0")}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}
export function when(iso) {
  // "Nov 30 14:22" in local time; a time of day alone is shown as is.
  if (!iso) return NOT_LOGGED;
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return d.toLocaleString("en-US", { month: "short", day: "numeric" }) + " " + d.toTimeString().slice(0, 5);
}
export function clock(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(d) ? iso : d.toTimeString().slice(0, 8);
}
export function shortId(id) {
  // A GUID as 7f3a…c21e; a folder name keeps its last part.
  if (!id) return "";
  if (id.startsWith("kit:") || id.startsWith("file:")) return id.split("/").pop().slice(0, 28);
  return id.length > 12 ? id.slice(0, 4) + "…" + id.slice(-4) : id;
}
export const tokOf = (chars) => Math.round(chars / 4);   // ≈ tokens from characters, always shown with "≈"

// ---------------------------------------------------------------------------------------------- roles
// Roles keep one colour each, in the order they first appear; a summary call is always orange.
const ROLE_COLOURS = ["var(--ac)", "var(--te)", "var(--pu)", "var(--gr)", "var(--rd)", "var(--fa)"];
const KNOWN = { plan: "var(--pu)", work: "var(--ac)", review: "var(--te)", summary: "var(--or)", loop: "var(--ac)", final: "var(--te)" };
export function roleColours(roles) {
  // A known role keeps its design colour; any other role takes the next colour no role has yet.
  const map = {};
  const used = new Set();
  for (const role of roles) {
    if (role in map) continue;
    let colour = KNOWN[role];
    if (!colour || used.has(colour)) colour = ROLE_COLOURS.find((c) => !used.has(c)) || "var(--fa)";
    map[role] = colour;
    used.add(colour);
  }
  return map;
}
export function callColour(call, colours) { return call.is_summary ? "var(--or)" : colours[call.role] || "var(--fa)"; }

// ---------------------------------------------------------------------------------------------- settings
// Kept in this browser only (per-viewer conveniences); the page works the same without them.
export const SETTING_DEFAULTS = { theme: "system", clipLines: 4, foldRepeats: true, folders: [],
  big_call_tokens: 100000, big_result_chars: 20000, cache_drop_points: 30, no_progress_calls: 6 };
export function setting(key) {
  try {
    const stored = JSON.parse(localStorage.getItem("rlv:" + key));
    return stored === null ? SETTING_DEFAULTS[key] : stored;
  } catch { return SETTING_DEFAULTS[key]; }
}
export function saveSetting(key, value) {
  try { localStorage.setItem("rlv:" + key, JSON.stringify(value)); } catch { /* not saved: the page still works */ }
}
export function applyTheme() {
  const theme = setting("theme");
  document.documentElement.dataset.theme = theme === "system" ? "" : theme;
}
export function flagLimitQuery() {
  // The flag sizes as set, for /api/run.
  return ["big_call_tokens", "big_result_chars", "cache_drop_points", "no_progress_calls"].map((k) => `&${k}=${enc(setting(k))}`).join("");
}

// ---------------------------------------------------------------------------------------------- copying
export function toast(text) {
  const el = h("div", { class: "toast" }, text);
  document.body.append(el);
  setTimeout(() => el.remove(), 1600);
}
export async function copy(text, what = "Copied") {
  try { await navigator.clipboard.writeText(text); toast(what); } catch { toast("Copy failed: the browser refused"); }
}
export function copyButton(label, getText, cls = "btn") {
  return h("button", { class: cls, title: label, onclick: async (e) => { e.stopPropagation(); copy(await getText(), "Copied " + label.toLowerCase()); } },
    cls === "ib" ? icon("copy") : label);
}
export function saveFile(name, text) {
  // A file made in the page and handed to the browser's download (nothing is written by the viewer).
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const a = h("a", { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function tsv(rows) {
  // Rows of values as tab-separated text, for pasting into a spreadsheet.
  return rows.map((r) => r.map((v) => String(isNone(v) ? "" : v).replace(/[\t\n]+/g, " ")).join("\t")).join("\n");
}

// ---------------------------------------------------------------------------------------------- clipped text
export function codeLines(text, from, to) {
  // Lines with numbers, as elements.
  const lines = text.split("\n").slice(from, to);
  return lines.map((line, i) => h("div", { class: "ln" }, h("b", {}, from + i + 1), h("span", {}, line || " ")));
}
export function clipped(text, fullHref) {
  // The first lines (the clip setting), "+20 lines" and "+200" in steps, and a link to the full view.
  const total = text.split("\n").length;
  let shown = Math.min(setting("clipLines"), total);
  const pre = h("div", { class: "code" });
  const info = h("span", { class: "grow" });
  const more = (n) => h("button", { class: "chip", onclick: () => { shown = Math.min(total, shown + n); draw(); } }, `+${n} lines`);
  const plus20 = more(20), plus200 = more(200);
  function draw() {
    fill(pre, ...codeLines(text, 0, shown));
    info.textContent = `showing ${num(shown)} of ${num(total)} lines`;
    plus20.hidden = plus200.hidden = shown >= total;
  }
  draw();
  const bar = h("div", { class: "clipbar" }, info, plus20, plus200,
    fullHref ? h("a", { class: "chip", href: fullHref, target: "_blank", rel: "noopener" }, "Full view") : null);
  return h("div", {}, pre, total > 1 || fullHref ? bar : null);
}

// ---------------------------------------------------------------------------------------------- tables
export function sortTable(columns, rows, opts = {}) {
  // columns: {label, key, num, render(row), sortValue(row)}; clicking a header sorts by it.
  let sortKey = opts.sortKey || null, asc = opts.asc ?? true;
  const table = h("table", { class: "t" });
  function draw() {
    const col = columns.find((c) => c.key === sortKey);
    const value = (r) => (col && col.sortValue ? col.sortValue(r) : r[sortKey]);
    const sorted = [...rows];
    if (col) sorted.sort((a, b) => {
      const x = value(a), y = value(b);
      if (isNone(x) && isNone(y)) return 0;
      if (isNone(x)) return 1;
      if (isNone(y)) return -1;
      return (x > y ? 1 : x < y ? -1 : 0) * (asc ? 1 : -1);
    });
    const head = h("tr", {}, columns.map((c) => h("th", {
      class: (c.key && !c.noSort ? "sort " : "") + (c.num ? "num" : ""),
      onclick: c.key && !c.noSort ? () => { asc = sortKey === c.key ? !asc : !c.num; sortKey = c.key; draw(); } : null,
    }, c.label, sortKey === c.key ? (asc ? " ↑" : " ↓") : "")));
    const body = sorted.map((r) => {
      const tr = h("tr", {}, columns.map((c) => h("td", { class: c.num ? "num" : "" }, c.render ? c.render(r) : r[c.key])));
      if (opts.onRow) opts.onRow(tr, r);
      return tr;
    });
    fill(table, h("thead", {}, head), h("tbody", {}, body));
  }
  draw();
  return table;
}

export function bar(share, colour, width = 80) {
  // A thin bar filled to a share (0..1).
  return h("span", { class: "bar", style: { width: width + "px" } },
    h("i", { style: { width: Math.max(0, Math.min(1, share || 0)) * 100 + "%", background: colour } }));
}

export function dialog(title, body, foot, onClose) {
  // A modal dialog; Esc or the scrim closes it.
  const close = () => { scrim.remove(); document.removeEventListener("keydown", onKey); if (onClose) onClose(); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  const box = h("div", { class: "dialog", onclick: (e) => e.stopPropagation() },
    h("div", { class: "dh" }, h("h2", {}, title), h("div", { class: "grow" }, ""), h("button", { class: "ib", onclick: close, title: "Close" }, icon("close"))),
    h("div", { class: "db" }, body), foot ? h("div", { class: "df" }, foot) : null);
  const scrim = h("div", { class: "scrim", onclick: close }, box);
  document.addEventListener("keydown", onKey);
  document.body.append(scrim);
  return { close, box };
}
