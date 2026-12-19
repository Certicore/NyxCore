/* Nouveau design : les Réglages. Toute la logique reste dans app.js :
   loadSettings, saveSetting, wlChange, annSave et ses écouteurs. Repères gardés : #motd1, #motd2, #motd-prev,
   #motd-save, [data-rule], #set-whitelist, #set-max, #wl-form, #wl-name, [data-wl-del], #ann-on, #ann-interval,
   #ann-list, #ann-add, #ann-save. Les lignes d'annonce sont celles d'annRow() (une constante d'app.js, qu'on ne peut
   pas remplacer : #ann-add l'appelle) ; v2/css/reglages.css les habille. */
import { $, $$, page, strings, title, item, nsw, stageNow, backHints } from "../core.js";
import { steady } from "./journal.js";

strings({
  en: { "n2.set.sub": "What players see and the rules of the game.", "n2.set.motd": "Welcome message (MOTD)",
    "n2.set.motdHelp": "Shown as in the game's server list. Colors and styles: &lt;gold&gt;, &lt;#d36cf2&gt;, &lt;bold&gt;, &lt;gradient:#a855f7:#ff5fd8&gt;…",
    "n2.set.less": "Less", "n2.set.more": "More", "n2.set.need": "This page needs the “Settings” right (nyxcore.panel.settings)." },
  fr: { "n2.set.sub": "Ce que les joueurs voient et les règles du jeu.", "n2.set.motd": "Message d'accueil (MOTD)",
    "n2.set.motdHelp": "Affiché comme dans la liste des serveurs du jeu. Couleurs et styles : &lt;gold&gt;, &lt;#d36cf2&gt;, &lt;bold&gt;, &lt;gradient:#a855f7:#ff5fd8&gt;…",
    "n2.set.less": "Moins", "n2.set.more": "Plus", "n2.set.need": "Cette page demande le droit « Réglages » (nyxcore.panel.settings)." },
  es: { "n2.set.sub": "Lo que ven los jugadores y las reglas del juego.", "n2.set.motd": "Mensaje de bienvenida (MOTD)",
    "n2.set.motdHelp": "Se muestra como en la lista de servidores del juego. Colores y estilos: &lt;gold&gt;, &lt;#d36cf2&gt;, &lt;bold&gt;, &lt;gradient:#a855f7:#ff5fd8&gt;…",
    "n2.set.less": "Menos", "n2.set.more": "Más", "n2.set.need": "Esta página requiere el permiso «Ajustes» (nyxcore.panel.settings)." },
  de: { "n2.set.sub": "Was die Spieler sehen und die Regeln des Spiels.", "n2.set.motd": "Begrüßung in der Serverliste (MOTD)",
    "n2.set.motdHelp": "Dargestellt wie in der Serverliste des Spiels. Farben und Stile: &lt;gold&gt;, &lt;#d36cf2&gt;, &lt;bold&gt;, &lt;gradient:#a855f7:#ff5fd8&gt;…",
    "n2.set.less": "Weniger", "n2.set.more": "Mehr", "n2.set.need": "Für diese Seite braucht es das Recht „Einstellungen“ (nyxcore.panel.settings)." },
});

const STEP = 5, MAX_SLOTS = 10_000; // le plugin borne lui-même entre 1 et 10 000
/** Les réglages à montrer : ceux lus au serveur, sinon (démonstration, ou avant la réponse) ce qu'on sait déjà. */
const current = () => api.settings || { motd: api.info.motd, maxPlayers: api.stats.maxPlayers, whitelist: false, rules: {} };

const opt = (name, sub, control) => `<div class="opt"><div><b>${name}</b><small>${sub}</small></div>${control}</div>`;
const line = (n, value) => `<label><i>${n}</i><input id="motd${n}" value="${esc(value)}" spellcheck="false" autocomplete="off" aria-label="${esc(t("set.line", { n }))}" placeholder="${esc(t("set.line", { n }))}"></label>`;
const listed = (n) => `<div class="nwl">${head(n, "sm")}<b>${esc(n)}</b><button type="button" class="nib" data-wl-del="${esc(n)}" title="${esc(t("wl.remove", { name: n }))}">×</button></div>`;

function annFrame() {
  const a = api.ann || { enabled: false, interval: 10, messages: [] };
  return `<div class="fr grow rg-ann"><div class="h">${t("set.ann")}</div>
    <div class="opt"><div><b>${t("ann.every")} <input class="rg-num" id="ann-interval" type="number" min="1" max="1440" value="${esc(a.interval)}"> ${t("ann.minutes")}</b><small>${t("ann.everySub")}</small></div>${nsw(a.enabled, `id="ann-on" aria-label="${esc(t("set.ann"))}"`)}</div>
    <div class="scroll" id="ann-list">${a.messages.map(annRow).join("") || `<p class="txt ann-empty">${t("ann.empty")}</p>`}</div>
    <div class="line"><small>${t("ann.help")}</small><span class="rg-btns"><button type="button" class="nbtn sm" id="ann-add">+ ${t("ann.add")}</button><button type="button" class="nbtn go sm" id="ann-save">${t("set.save")}</button></span></div>
  </div>`;
}

const still = steady();
let celebrate = false; // une action vient de partir : le lieu réagit, même si la page est reconstruite entre-temps

page("reglages", {
  view() {
    const heading = title(item("comparator"), t("tab.reglages"), t("n2.set.sub"));
    if (!api.can("settings")) return `<section class="pg in rg-locked" style="--cols: minmax(0, 720px)"><div class="col">${heading}<div class="fr"><p class="txt">${t("n2.set.need")}</p></div></div></section>`;
    const st = current(), [l1 = "", l2 = ""] = st.motd.split(/\n|<newline>|<br>/), wl = st.whitelistPlayers || [];
    return `<section class="pg in" style="--cols: minmax(0, 1.15fr) minmax(280px, .85fr) minmax(300px, 360px)">
      <div class="col">
        ${heading}
        <div class="fr rg-motd"><div class="h">${t("n2.set.motd")}</div>
          <div class="srv"><img src="assets/logo.png" alt=""><div><div class="n">${esc(api.info.name)}</div><div class="m" id="motd-prev"></div></div><div class="p"><span id="rg-count">${api.stats.online}/${esc(st.maxPlayers)}</span><span class="ping" data-q="4"><i></i><i></i><i></i><i></i></span></div></div>
          <div class="ta rg-lines">${line(1, l1)}${line(2, l2)}</div>
          <div class="line"><small>${t("n2.set.motdHelp")}</small><button type="button" class="nbtn go" id="motd-save">${t("set.save")}</button></div></div>
        ${annFrame()}
      </div>
      <div class="col"><div class="fr grow rg-rules"><div class="h">${t("set.rules")}<span class="rg-more">${t("set.allWorlds")}</span></div><div class="scroll">
        ${RULES.map((id) => opt(t(`rule.${id}`), `<code>${id}</code>`, nsw(!!st.rules[id], `data-rule="${id}" aria-label="${esc(t(`rule.${id}`))}"`))).join("")}
        ${opt(t("set.max"), t("set.maxSub"), `<span class="stepper"><button type="button" class="nib" data-rg-step="${-STEP}" title="${esc(t("n2.set.less"))}">−</button><input class="rg-num" id="set-max" type="number" min="1" value="${esc(st.maxPlayers)}" aria-label="${esc(t("set.max"))}"><button type="button" class="nib" data-rg-step="${STEP}" title="${esc(t("n2.set.more"))}">+</button></span>`)}
        ${opt(t("set.whitelist"), t("set.whitelistSub"), nsw(st.whitelist, `id="set-whitelist" aria-label="${esc(t("set.whitelist"))}"`))}
      </div></div></div>
      <div class="col">
        <div class="nslot" id="rg-slot"></div>
        <div class="fr grow rg-wl"><div class="h">${t("set.whitelist")} · ${wl.length}</div>
          <form class="search" id="wl-form"><img src="${item("name_tag")}" alt=""><input id="wl-name" maxlength="17" autocomplete="off" spellcheck="false" placeholder="${esc(t("wl.placeholder"))}"><button class="rg-add">${t("wl.add")}</button></form>
          <div class="scroll">${wl.map(listed).join("") || `<p class="txt">${t("wl.empty")}</p>`}</div>
        </div>
      </div></section>`;
  },
  mount(el) {
    const again = still.enter(el);
    backHints();
    if (!api.can("settings")) return { leave: () => still.leave() };
    let sc = null, waiting = 0;
    const react = () => sc?.pulse(stageNow());
    still.scene("place:reglages", $("#rg-slot", el), again).then((s) => { sc = s; if (celebrate) { celebrate = false; react(); } });

    // les boutons − et + règlent le champ, puis un seul « change » part quand on a fini de cliquer (une seule écriture au journal)
    const max = $("#set-max", el);
    const flush = () => { if (!waiting) return; clearTimeout(waiting); waiting = 0; max.dispatchEvent(new Event("change", { bubbles: true })); };
    el.addEventListener("click", (e) => {
      const step = e.target.closest("[data-rg-step]");
      if (step) {
        max.value = clampSlots((Number(max.value) || 0) + Number(step.dataset.rgStep));
        clearTimeout(waiting); waiting = setTimeout(flush, 700); paint();
        return;
      }
      if (e.target.closest("#motd-save, #ann-save, .ann-send")) react();
    });
    el.addEventListener("change", (e) => {
      if (e.target === max) { clearTimeout(waiting); waiting = 0; }
      if (e.target.matches("[data-rule], #set-whitelist, #set-max, #ann-on")) react();
    });
    el.addEventListener("submit", (e) => { if (e.target.id === "wl-form") { celebrate = true; setTimeout(() => { celebrate = false; }, 4000); react(); } });
    // les deux lignes du MOTD se parcourent comme un seul champ
    const [m1, m2] = [$("#motd1", el), $("#motd2", el)];
    m1.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === "ArrowDown") { e.preventDefault(); m2.focus(); } });
    m2.addEventListener("keydown", (e) => { if (e.key === "ArrowUp") { e.preventDefault(); m1.focus(); } });

    const paint = () => { const c = $("#rg-count", el); if (c) c.textContent = `${api.stats.online}/${api.settings?.maxPlayers ?? api.stats.maxPlayers}`; };
    updateMotd();
    $$(".ann-text", el).forEach((i) => { i.spellcheck = false; });
    return { tick: paint, leave: () => { flush(); still.leave(); } };
  },
});

function clampSlots(n) { return Math.min(MAX_SLOTS, Math.max(1, Math.round(n))); }
