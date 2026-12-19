/* NyxCore — nouveau design : branchement sur le panneau d'origine (voir core.js). Chargé par index.html seulement.
   - V.<page> (les vues d'app.js) est remplacée par la vue de la page quand elle existe ici ; sinon l'ancienne vue reste,
     habillée par le nouveau décor (pages d'intégration et de module, connexion) ;
   - fsNav (la barre d'onglets) devient celle du nouveau design ;
   - route(), refreshContent() et draw() sont enveloppées pour monter, rafraîchir et quitter les pages.
   Un module est exécuté avant DOMContentLoaded : tout est en place avant le premier affichage d'app.js. */
import { PAGES, clearKeys, stopScenes, getStage, cascade, hints, KEYS, go, strings } from "./core.js";
import { nav, shellTick, installShell, curtain, intro } from "./shell.js";
import "./pages/camp.js";
import "./pages/tableau.js";
import "./pages/joueurs.js";
import "./pages/console.js";
import "./pages/reglages.js";
import "./pages/journal.js";
import "./pages/acces.js";
import "./pages/modules.js";
import "./pages/integrations.js";
import "./pages/perf.js";
import { mountLogin } from "./pages/connexion.js";

document.documentElement.dataset.design = "v2";

const classic = { route: window.route, refreshContent: window.refreshContent, draw: window.draw };
let current = null; // { name, arg, ctl }

const parse = () => {
  let h = location.hash.replace(/^#\//, "") || "accueil";
  if (api.mode === "login" && !h.startsWith("connexion")) h = "connexion";
  if (!ACC.pageOpen(h.split("/")[0])) h = "accueil"; // un onglet fermé à cette session (page Accès), comme route()
  const [name, arg] = h.split("/");
  // un nom inconnu retombe sur l'accueil, comme route()
  return { name: Object.hasOwn(V, name) || PAGES[name] ? name : "accueil", arg };
};

for (const [name, def] of Object.entries(PAGES)) {
  V[name] = (arg) => `<div class="n2-page n2-scope n2-${name}">${def.view(arg)}</div>`;
}
window.fsNav = nav;

function leave() {
  try { current?.ctl?.leave?.(); } catch (e) { console.warn("[NyxCore] leave", e); }
  current = null; clearKeys(); stopScenes();
}
function mount() {
  const { name, arg } = parse(), def = PAGES[name], el = document.querySelector(".fs-content > .n2-page");
  const root = document.documentElement;
  root.classList.toggle("n2-full", !!(def && el));
  root.dataset.page = name;
  document.body.classList.toggle("immersive", !!def?.immersive);
  document.getElementById("n2-hints")?.toggleAttribute("hidden", name === "connexion");
  if (name === "connexion") { root.classList.add("n2-full"); current = { name, arg, ctl: mountLogin() }; return; }
  if (!def || !el) { hints([{ key: "Escape", cap: t("n2.key.esc"), text: t("n2.key.back") }]); KEYS.Escape = () => go("#/accueil"); current = { name, arg, ctl: {} }; return; }
  cascade(el);
  let ctl = {};
  try { ctl = def.mount(el, arg) || {}; } catch (e) { console.error("[NyxCore] page " + name, e); }
  paintHeads(el);
  current = { name, arg, ctl, lang: lang() };
}

let fresh = false; // nos droits ont changé : tout est redessiné, barre d'onglets comprise
document.addEventListener("nyxcore:rights", () => { fresh = true; });
window.route = function route() {
  const next = parse(), all = fresh; fresh = false;
  // même page, autre argument (joueur suivant…) : la page se met à jour sans être reconstruite
  if (!all && current && PAGES[current.name] && PAGES[current.name] === PAGES[next.name] && next.name === current.name && current.ctl.update && current.lang === lang()
    && document.querySelector(".fs-content > .n2-page")) {
    current.arg = next.arg; current.ctl.update(next.arg); return;
  }
  leave(); classic.route(); mount(); shellTick();
};
window.refreshContent = function refreshContent(fn, arg) {
  const mine = document.querySelector(".fs-content > .n2-page");
  if (!mine) { classic.refreshContent(fn, arg); return; }
  const scroll = [...mine.querySelectorAll(".scroll")].map((s) => s.scrollTop);
  leave(); classic.refreshContent(fn, arg); mount();
  document.querySelectorAll(".fs-content > .n2-page .scroll").forEach((s, i) => { s.scrollTop = scroll[i] || 0; });
};
window.draw = function draw() {
  classic.draw();
  try { current?.ctl?.tick?.(); } catch (e) { console.warn("[NyxCore] tick", e); }
  shellTick();
};

// le premier écouteur d'app.js tient l'ancienne fonction : on le remplace par le nôtre, avec le rideau de blocs
window.removeEventListener("hashchange", classic.route);
let waiting = false;
window.addEventListener("hashchange", async () => {
  if (waiting) return;
  const next = parse();
  if (current && next.name === current.name && current.ctl.update) { window.route(); return; }
  waiting = true;
  try { await curtain.cover(); window.route(); } finally { waiting = false; }
  curtain.uncover();
});
window.addEventListener("resize", () => current?.ctl?.resize?.());
document.addEventListener("nyxcore:lang", () => shellTick());

installShell();
getStage();
intro();
strings({ en: {}, fr: {}, es: {}, de: {} });
