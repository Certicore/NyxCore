/* Nouveau design : le Journal. Données : api.state.audit (les 200 dernières
   actions que le plugin garde en mémoire). Repère gardé pour app.js : #audit-export. Les phrases viennent d'auditText().
   Ce fichier porte aussi deux petites aides partagées avec le Tableau, les Réglages et l'Accès : actor() et steady(). */
import { $, $$, page, strings, title, item, scene, backHints } from "../core.js";

strings({
  en: { "n2.jn.sub": "Who did what, when, and from where.", "n2.jn.all": "All", "n2.jn.players": "Players", "n2.jn.settings": "Settings", "n2.jn.sessions": "Sessions",
    "n2.jn.today": "Today", "n2.jn.yesterday": "Yesterday", "n2.jn.good": "Good to know", "n2.jn.rotate": "The file rotates at 5 MB and the last 10 archives are kept. This page shows the last 200 actions.",
    "n2.jn.none": "Nothing of this kind among the latest actions.", "n2.jn.need": "Reading the audit log needs the “Audit log” right." },
  fr: { "n2.jn.sub": "Qui a fait quoi, quand, et d'où.", "n2.jn.all": "Tout", "n2.jn.players": "Joueurs", "n2.jn.settings": "Réglages", "n2.jn.sessions": "Sessions",
    "n2.jn.today": "Aujourd'hui", "n2.jn.yesterday": "Hier", "n2.jn.good": "Bon à savoir", "n2.jn.rotate": "Le fichier tourne à 5 Mo et les 10 dernières archives sont gardées. Cette page montre les 200 dernières actions.",
    "n2.jn.none": "Rien de ce genre parmi les dernières actions.", "n2.jn.need": "Lire le journal demande le droit « Journal »." },
  es: { "n2.jn.sub": "Quién hizo qué, cuándo y desde dónde.", "n2.jn.all": "Todo", "n2.jn.players": "Jugadores", "n2.jn.settings": "Ajustes", "n2.jn.sessions": "Sesiones",
    "n2.jn.today": "Hoy", "n2.jn.yesterday": "Ayer", "n2.jn.good": "Conviene saber", "n2.jn.rotate": "El archivo rota a los 5 MB y se guardan los 10 últimos. Esta página muestra las 200 últimas acciones.",
    "n2.jn.none": "Nada de este tipo entre las últimas acciones.", "n2.jn.need": "Leer el registro requiere el permiso «Registro»." },
  de: { "n2.jn.sub": "Wer hat was getan, wann und von wo.", "n2.jn.all": "Alles", "n2.jn.players": "Spieler", "n2.jn.settings": "Einstellungen", "n2.jn.sessions": "Sitzungen",
    "n2.jn.today": "Heute", "n2.jn.yesterday": "Gestern", "n2.jn.good": "Gut zu wissen", "n2.jn.rotate": "Die Datei wird bei 5 MB gewechselt, die letzten 10 Archive bleiben erhalten. Diese Seite zeigt die letzten 200 Aktionen.",
    "n2.jn.none": "Nichts dieser Art unter den letzten Aktionen.", "n2.jn.need": "Zum Lesen des Protokolls braucht es das Recht „Protokoll“." },
});

/* ------------------------------------------------------------------ aides partagées -- */
/** La tête de l'auteur d'une action ; la console et RCON ont un bloc de redstone. */
export const actor = (name, cls = "") => (isConsole(name) ? `<span class="n2-console ${cls}" title="${esc(name)}"><img src="${item("redstone")}" alt=""></span>` : head(name, cls));

/** refreshContent() reconstruit toute la page (lecture du serveur arrivée, liste blanche modifiée). Sans ceci, les cadres
    rejoueraient leur arrivée et l'îlot 3D se rebâtirait : on reprend l'animation où elle en était, et la scène reste. */
export function steady() {
  let born = 0, left = -1e9, kept = null;
  return {
    /** À appeler au début de mount() ; rend true quand la page vient d'être rafraîchie sur place. */
    enter(el) {
      const at = performance.now(), again = at - left < 120;
      if (!again) born = at;
      else $$(".in > * > *, .in > .solo", el).forEach((e) => { e.style.animationDelay = `${(Number(e.style.getPropertyValue("--i")) || 0) * 70 + 140 - (at - born)}ms`; });
      return again;
    },
    leave() { left = performance.now(); },
    async scene(name, slot, again) {
      const was = again ? kept : null, enter = was?.enter;
      if (enter) was.enter = null;
      const s = await scene(name, slot);
      if (enter) was.enter = enter;
      if (s) kept = s;
      return s;
    },
  };
}

/* ------------------------------------------------------------------ la page -- */
const SESSION = /^(opened the panel|closed a panel session)/;
const PLAYER = /^(healed|messaged|kicked|teleported to|sent to warp |spawned \d|set the game mode |added group |removed group |took .+ from$|gave .+ to$)/;
const kind = (action) => (SESSION.test(action) ? "ses" : PLAYER.test(action) ? "pl" : "set");
const FILTERS = [["all", "n2.jn.all"], ["pl", "n2.jn.players"], ["set", "n2.jn.settings"], ["ses", "n2.jn.sessions"]];
let filter = "all";

const clock = (time) => new Date(time).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
function dayName(time) {
  const d = new Date(time), today = new Date(), yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return t("n2.jn.today");
  if (d.toDateString() === yesterday.toDateString()) return t("n2.jn.yesterday");
  return d.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }) });
}
const row = (e) => `<div class="jrow">${actor(e.who)}<p><b>${esc(e.who)}</b> ${auditText(e)}</p><code>${esc(e.ip)}</code><time title="${esc(`${ago(e.time)} · ${new Date(e.time).toLocaleString(locale())}`)}">${clock(e.time)}</time></div>`;

/** Les actions, rangées par jour (les plus récentes d'abord, comme le plugin les donne). */
function list() {
  if (!api.can("audit")) return `<p class="txt jn-empty">${t("n2.jn.need")}</p>`;
  const all = api.state.audit || [], shown = filter === "all" ? all : all.filter((e) => kind(e.action) === filter);
  if (!shown.length) return `<p class="txt jn-empty">${t(all.length ? "n2.jn.none" : "common.nothingYet")}</p>`;
  const days = new Map();
  for (const e of shown) { const k = dayName(e.time); if (!days.has(k)) days.set(k, []); days.get(k).push(e); }
  return [...days].map(([day, rows]) => `<section class="jn-day"><div class="h">${esc(day)} · ${rows.length}</div><div class="jn-rows">${rows.map(row).join("")}</div></section>`).join("");
}

const still = steady();

page("journal", {
  view() {
    const can = api.can("audit");
    return `<section class="pg in" style="--cols: minmax(0, 1fr) minmax(300px, 372px)">
      <div class="col">
        <div class="bar-top">${title(item("book"), t("page.journal"), t("n2.jn.sub"))}
          ${can ? `<div class="jn-tools"><div class="fil" id="jn-fil">${FILTERS.map(([k, key]) => `<button type="button" class="${k === filter ? "on" : ""}" data-jf="${k}">${t(key)}</button>`).join("")}</div>
            <button type="button" class="nbtn sm" id="audit-export">${t("journal.export")}</button></div>` : ""}</div>
        <div class="fr grow jn-card"><div class="scroll" id="jn-list">${list()}</div></div>
      </div>
      <div class="col">
        <div class="nslot" id="jn-slot"></div>
        <div class="fr"><div class="h">${t("n2.jn.good")}</div><p class="txt jn-lead">${t("journal.lead")}</p><p class="note">${t("n2.jn.rotate")}</p></div>
      </div></section>`;
  },
  mount(el) {
    const again = still.enter(el);
    // une nouvelle visite repart de « Tout » ; un rafraîchissement sur place garde le filtre choisi
    if (!again && filter !== "all") { filter = "all"; $("#jn-list", el).innerHTML = list(); $$("[data-jf]", el).forEach((b) => b.classList.toggle("on", b.dataset.jf === "all")); }
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-jf]"); if (!b) return;
      filter = b.dataset.jf; $$("[data-jf]", el).forEach((x) => x.classList.toggle("on", x === b));
      const box = $("#jn-list", el); box.innerHTML = list(); box.scrollTop = 0; paintHeads(box);
    });
    still.scene("place:journal", $("#jn-slot", el), again);
    backHints();
    return { leave: () => still.leave() };
  },
});
