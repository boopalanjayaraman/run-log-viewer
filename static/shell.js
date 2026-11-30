// The top bar every page shows, and reading the URL (the URL holds run, tab, call and compare picks, so back, reload
// and a copied link land in the same place).
import { applyTheme, h, icon, saveSetting, setting } from "./common.js";

// ---------------------------------------------------------------------------------------------- top bar
export function topBar(crumbs, extra) {
  // The logo, where you are, anything the page adds, then the theme buttons and settings.
  const theme = setting("theme");
  const setTheme = (t) => { saveSetting("theme", t); applyTheme(); document.querySelectorAll(".themebtn").forEach((b) => b.classList.toggle("ibOn", b.dataset.t === t)); };
  return h("header", { class: "top" },
    h("a", { class: "brand", href: "#/" }, icon("logo", 20), crumbs ? null : "Run log viewer"),
    crumbs ? h("nav", { class: "crumbs" }, crumbs.map((c, i) => [i ? h("span", { class: "fa" }, "/") : null, c])) : null,
    h("div", { class: "grow" }),
    extra || null,
    h("button", { class: "ib themebtn" + (theme === "light" ? " ibOn" : ""), "data-t": "light", title: "Light", onclick: () => setTheme(theme === "light" ? "system" : "light") }, icon("sun", 16)),
    h("button", { class: "ib themebtn" + (theme === "dark" ? " ibOn" : ""), "data-t": "dark", title: "Dark", onclick: () => setTheme(theme === "dark" ? "system" : "dark") }, icon("moon", 16)),
    h("a", { class: "ib", href: "#/settings", title: "Settings" }, icon("gear", 16)));
}

// ---------------------------------------------------------------------------------------------- routes
export function parseHash() {
  // "#/run/<id>/calls/42?mode=calls&a=..." -> { parts: ["run", id, "calls", "42"], query: {...} }
  const [path, search] = location.hash.replace(/^#\/?/, "").split("?");
  const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
  return { parts, query: Object.fromEntries(new URLSearchParams(search || "")) };
}
