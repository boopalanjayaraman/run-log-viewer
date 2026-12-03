// The page's entry: routes each URL to its page.
import { applyTheme, fill, h } from "./common.js";
import { parseHash, topBar } from "./shell.js";
import { runsPage, setupPage } from "./runs.js";
import { runPage } from "./run.js";
import { fullViewPage } from "./fullview.js";
import { settingsPage } from "./settings.js";

const app = document.getElementById("app");

async function route() {
  const { parts, query } = parseHash();
  // Leaving a run's page: the next visit draws its tab again.
  if (parts[0] !== "run") { delete app.dataset.run; delete app.dataset.tab; }
  try {
    if (parts[0] === "run") return await runPage(app, parts[1], parts[2] || "overview", parts.slice(3), query);
    if (parts[0] === "full") return await fullViewPage(app, parts[1], parts[2], parts[3]);
    if (parts[0] === "settings") return await settingsPage(app);
    if (parts[0] === "setup") return await setupPage(app);
    return await runsPage(app);
  } catch (err) {
    fill(app, topBar(), h("div", { class: "page" }, h("div", { class: "banner warn" }, String(err.message || err))));
  }
}

// ---------------------------------------------------------------------------------------------- start
applyTheme();
window.addEventListener("hashchange", route);
route();
