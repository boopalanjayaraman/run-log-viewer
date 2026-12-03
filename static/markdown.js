// A small Markdown renderer for previews: headings, paragraphs, lists, tables, code blocks, quotes, and inline bold,
// italic and code. It builds elements with text only (never HTML from the file), so a file cannot inject anything.
import { h } from "./common.js";

export function renderMarkdown(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    // 1. A fenced code block.
    if (/^```/.test(line)) {
      const body = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) body.push(lines[i]);
      out.push(h("pre", { class: "code", style: { padding: "10px 12px", whiteSpace: "pre-wrap" } }, body.join("\n")));
      i++;
      continue;
    }
    // 2. A heading.
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) { out.push(h("h" + Math.min(heading[1].length + 1, 6), {}, inline(heading[2]))); i++; continue; }
    // 3. A table: a row of cells, then a row of dashes.
    if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-+/.test(lines[i + 1])) {
      const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = cells(line);
      const rows = [];
      for (i += 2; i < lines.length && /^\s*\|/.test(lines[i]); i++) rows.push(cells(lines[i]));
      out.push(h("table", { class: "t", style: { width: "auto", margin: "8px 0" } }, h("thead", {}, h("tr", {}, head.map((c) => h("th", {}, inline(c))))),
        h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c) => h("td", {}, inline(c))))))));
      continue;
    }
    // 4. A list (bullets or numbers).
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      for (; i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i]); i++) items.push(h("li", {}, inline(lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, ""))));
      out.push(h(ordered ? "ol" : "ul", {}, items));
      continue;
    }
    // 5. A quote.
    if (/^>\s?/.test(line)) {
      const body = [];
      for (; i < lines.length && /^>\s?/.test(lines[i]); i++) body.push(lines[i].replace(/^>\s?/, ""));
      out.push(h("blockquote", { style: { borderLeft: "3px solid var(--ln2)", margin: "8px 0", padding: "2px 12px", color: "var(--mu)" } }, inline(body.join(" "))));
      continue;
    }
    // 6. A paragraph: lines up to a blank one.
    if (line.trim()) {
      const body = [];
      for (; i < lines.length && lines[i].trim() && !/^(#|```|\s*\||\s*([-*+]|\d+\.)\s|>)/.test(lines[i]); i++) body.push(lines[i]);
      if (!body.length) { body.push(lines[i]); i++; }
      out.push(h("p", {}, inline(body.join(" "))));
      continue;
    }
    i++;
  }
  return h("div", { class: "md", style: { lineHeight: 1.6, maxWidth: "900px" } }, out);
}

function inline(text) {
  // `code`, **bold**, *italic*, as elements; everything else as text.
  const parts = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    parts.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith("`")) parts.push(h("code", { class: "m", style: { background: "var(--sk)", padding: "0 4px", borderRadius: "3px" } }, t.slice(1, -1)));
    else if (t.startsWith("**")) parts.push(h("b", {}, t.slice(2, -2)));
    else parts.push(h("i", {}, t.slice(1, -1)));
    last = m.index + t.length;
  }
  parts.push(text.slice(last));
  return parts;
}
