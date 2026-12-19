/* NyxCore — barre d'onglets, menu du profil et page Modules. Un seul thème depuis le 2026-11-06 : Donjons ; l'accueil est dans dungeons-home.js.
   Vraies captures en jeu dans assets/photos/, textures du jeu dans assets/mc/ (téléchargées par le plugin). */
"use strict";

const PH = (n) => `assets/photos/photo-${n}.webp`;
const MC = (n) => `assets/mc/${n}`;
/* les modules n'ont pas de photo : les captures d'Aetherfall ne collaient pas ; fond nuit teinté de leur couleur */

/* ================= Barre d'onglets (même sur toutes les pages) ================= */
const TABS = [["accueil", "page.accueil"], ["tableau", "page.tableau"], ["joueurs", "page.joueurs"], ["console", "page.console"], ["perf", "page.perf"], ["reglages", "tab.reglages"], ["modules", "page.modules"], ["integrations", "page.integrations"]]; // libellés : clés de i18n

/* barre d'onglets du lobby, la même sur toutes les pages.
   Menu du profil : Journal, Accès, Animations et Language (English / Français, voir i18n.js). */
const TAB_OF = { perf: "perf", accueil: "accueil", tableau: "tableau", joueurs: "joueurs", console: "console", reglages: "reglages", modules: "modules", module: "modules", joueur: "joueurs", integrations: "integrations", regions: "integrations", x: "integrations" };
function fsNav(active) {
  const s = api.state, tab = TAB_OF[active];
  return `
    <header class="fs-nav">
      <a class="fs-brand" href="#/accueil"><img src="assets/logo.png" alt=""><span>Nyx<b>Core</b></span></a>
      <nav class="fs-tabs">${TABS.filter(([id]) => ACC.pageOpen(id)).map(([id, key]) => `<a href="#/${id}" class="${id === tab ? "on" : ""}">${t(key)}</a>`).join("")}</nav>
      <div class="fs-right">
        <span class="fs-stat"><span class="dot live"></span><b id="hub-tps-v">${(s.tps.at(-1) ?? 20).toFixed(1)}</b> TPS</span>
        <span class="fs-stat"><img src="${I("emerald")}" class="px ico-12" alt=""><b id="hub-players">${api.stats.online}</b>/${api.stats.maxPlayers}</span>
        <div class="fs-me-wrap">
          <button class="fs-me" id="fs-me">${meHead("head-32")}<span><b>${esc(api.me.name)}</b><small>${t(isAdmin() ? "role.admin" : "role.staff")}</small></span><i>▾</i></button>
          <div class="fs-menu" id="fs-menu" hidden>
            ${ACC.pageOpen("journal") ? `<a href="#/journal" class="${active === "journal" ? "on" : ""}">${t("page.journal")}</a>` : ""}
            <a href="#/acces" class="${active === "acces" ? "on" : ""}">${t("page.acces")}</a>
            <div class="fs-menu-sep">${t("menu.language")}</div>
            <div class="fs-theme">${Object.entries(LANGS).map(([id, name]) => `<button data-lang-set="${id}" lang="${id}" class="${lang() === id ? "on" : ""}">${name}</button>`).join("")}</div>
            ${api.mode === "live" ? `<button id="logout">${t("menu.logout")}</button>` : ""}
          </div>
        </div>
      </div>
    </header>`;
}

document.addEventListener("click", (e) => {
  const menu = document.getElementById("fs-menu");
  if (menu) menu.hidden = !e.target.closest("#fs-me") || !menu.hidden;
  // menu ouvert : la page passe au-dessus du panneau de Nyxie (sinon il recouvre Apparence et Language)
  document.body.classList.toggle("menu-open", !!menu && !menu.hidden);
  const lg = e.target.closest("[data-lang-set]"); if (lg) { setLang(lg.dataset.langSet); route(); return; } // i18n.js : mémorise, prévient Nyxie
  const b = e.target.closest("[data-scroll]"); if (!b) return;
  const row = document.getElementById("fs-row"); if (row) row.scrollBy({ left: Number(b.dataset.scroll) * row.clientWidth * .8, behavior: "smooth" });
});


/* ================= Variante « Pro » =================
   Mêmes polices, objets du jeu et couleurs, sans photos ni lueurs : une vue d'ensemble nette, façon outil de travail.
   Le thème se choisit dans le menu du profil (Apparence) et reste dans le navigateur ; ?theme=pro ou ?theme=lobby
   dans l'adresse le règle aussi (voir le script en tête d'index.html). Les styles sont dans pro.css. */
function modulesPro() {
  return `
  <div class="h-title">${ib("af_butin", "#d946ef", "lg")}<div><h1>${t("page.modules")}</h1><p>${t("pro.modsLead")}</p></div></div>
  <section class="pro-modgrid">${MODULES.map((m) => {
    const soon = m.status === "soon";
    return `
    <a class="card pro-modcard ${soon ? "soon" : ""}" href="#/module/${m.id}" style="--c:${m.color}">
      <div class="pro-modcard-head">${ib(m.icon, m.color, `lg${soon ? " off" : ""}`)}<div><h3>${m.name}</h3>${modTag(m)}</div>${soon ? `<img class="px pro-lock" src="${I("af_verrouille")}" alt="${esc(t("pro.locked"))}">` : ""}</div>
      <p>${m.pitch}</p>
      <ul>${m.feats.map(([ft, fd]) => `<li><b>${ft}</b><span>${fd}</span></li>`).join("")}</ul>
      <span class="pro-modcard-go">${t(m.status === "installed" ? "pro.openArrow" : m.status === "available" ? "pro.discoverArrow" : "pro.soon")}</span>
    </a>`;
  }).join("")}</section>`;
}

V.modules = modulesPro; // l'accueil est dans dungeons-home.js
