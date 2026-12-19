/* Nouveau design : les Intégrations. Tout vient d'integrations.js :
   le catalogue (INTEGRATIONS), la détection (integFound), ce qui est branché (integLive), les pages de gestion
   (integPage), les liens (INTEG_LINK : les régions), l'Atelier (ATL_PLUGINS) et les textes integ.<id>.*. Les plugins
   détectés passent devant, en grandes fiches ; les autres sont en tuiles, qui ouvrent leur détail. Le plugin survolé
   sort du portail. Les chiffres de la maquette étaient inventés : chaque fiche dit à la place ce qu'elle fait. */
import { $, $$, page, strings, title, item, hex, scene, backHints, keys } from "../core.js";

strings({
  en: { "n2.integrations.sub": "Manage your other plugins from here.", "n2.integrations.portal": "The portal", "n2.integrations.hover": "Hover a plugin: it comes through",
    "n2.integrations.capFound": "detected · version {v}", "n2.integrations.capMissing": "not installed", "n2.integrations.search": "Find a plugin",
    "n2.integrations.detected": "Detected on your server", "n2.integrations.missing": "Not installed yet", "n2.integrations.manage": "Manage", "n2.integrations.noName": "No plugin by that name.",
    "n2.integrations.activeN": { one: "{n} active", other: "{n} active" }, "n2.integrations.disabled": "Disabled · v{v}", "n2.integrations.close": "Close" },
  fr: { "n2.integrations.sub": "Gère tes autres plugins d'ici.", "n2.integrations.portal": "Le portail", "n2.integrations.hover": "Survole un plugin : il le traverse",
    "n2.integrations.capFound": "détecté · version {v}", "n2.integrations.capMissing": "pas installé", "n2.integrations.search": "Chercher un plugin",
    "n2.integrations.detected": "Détectés sur ton serveur", "n2.integrations.missing": "Pas encore installés", "n2.integrations.manage": "Gérer", "n2.integrations.noName": "Aucun plugin à ce nom.",
    "n2.integrations.activeN": { one: "{n} active", other: "{n} actives" }, "n2.integrations.disabled": "Désactivé · v{v}", "n2.integrations.close": "Fermer" },
  es: { "n2.integrations.sub": "Gestiona tus otros plugins desde aquí.", "n2.integrations.portal": "El portal", "n2.integrations.hover": "Pasa por un plugin: lo atraviesa",
    "n2.integrations.capFound": "detectado · versión {v}", "n2.integrations.capMissing": "no instalado", "n2.integrations.search": "Buscar un plugin",
    "n2.integrations.detected": "Detectados en tu servidor", "n2.integrations.missing": "Aún sin instalar", "n2.integrations.manage": "Gestionar", "n2.integrations.noName": "Ningún plugin con ese nombre.",
    "n2.integrations.activeN": { one: "{n} activa", other: "{n} activas" }, "n2.integrations.disabled": "Desactivado · v{v}", "n2.integrations.close": "Cerrar" },
  de: { "n2.integrations.sub": "Verwalte deine anderen Plugins von hier aus.", "n2.integrations.portal": "Das Portal", "n2.integrations.hover": "Fahr über ein Plugin: Es kommt hindurch",
    "n2.integrations.capFound": "erkannt · Version {v}", "n2.integrations.capMissing": "nicht installiert", "n2.integrations.search": "Plugin suchen",
    "n2.integrations.detected": "Auf deinem Server erkannt", "n2.integrations.missing": "Noch nicht installiert", "n2.integrations.manage": "Verwalten", "n2.integrations.noName": "Kein Plugin mit diesem Namen.",
    "n2.integrations.activeN": { one: "{n} aktiv", other: "{n} aktiv" }, "n2.integrations.disabled": "Deaktiviert · v{v}", "n2.integrations.close": "Schließen" },
});

let query = "";

const byId = (id) => INTEGRATIONS.find((it) => it.id === id);
/* en tête : ce que le serveur a vraiment (ou, en direct, ce que le plugin a branché) ; en dessous : le reste */
const isDetected = (it) => !!integFound(it) || (api.mode === "live" && integLive(it));
const rank = (it) => (integLive(it) ? 2 : integFound(it) ? 1 : 0); // même ordre que l'ancienne page
const inCat = (it, cat) => cat === "all" || (cat === "found" ? isDetected(it) : it.cat === cat);
const logoSrc = (it) => (it.logo ? `assets/integrations/${it.id}.png` : item(it.icon));
/* pas la classe « px » de la maquette : lux.css (ancien panneau) en fait une colonne avec 18 px de marge */
const logo = (it) => `<span class="lg"><img ${it.logo ? "" : `class="it-px"`} src="${logoSrc(it)}" alt=""></span>`;

/** Les boutons d'une intégration branchée : les mêmes liens que integFoot() (sa page, sinon les régions, sinon la fiche
    de chaque joueur) et, dans les plugins d'objets, la création rapide de l'Atelier. */
function actions(it) {
  const own = integPage(it);
  const [href, label] = own ? [`#/x/${it.id}`, t("n2.integrations.manage")] : INTEG_LINK[it.id] ? [INTEG_LINK[it.id][0], t(INTEG_LINK[it.id][1])] : ["#/joueurs", t("integ.onPlayer")];
  const make = own && ATL_PLUGINS.includes(it.id) && api.can("items.create")
    ? `<a class="nbtn it-make" href="#/x/${it.id}/create"><img src="${item("netherite_upgrade_smithing_template")}" alt="">${t("x.atl.tab")}</a>` : "";
  return `<a class="nbtn go it-go" href="${href}">${label}</a>${make}`;
}

function bigCard(it) {
  const p = integFound(it), off = p && p.enabled === false;
  const state = !p ? t("integ.active") : off ? t("n2.integrations.disabled", { v: esc(p.version || "?") }) : t("integ.found", { v: esc(p.version || "?") });
  const foot = integLive(it) ? actions(it) : `<small>${t(p ? "integ.footFound" : "integ.footMissing")}</small>`;
  return `<article class="fr icard ${off ? "it-off" : ""}" data-id="${it.id}">
    <div class="ihead">${logo(it)}<div><b title="${esc(it.name)}">${esc(it.name)}</b><small><i class="okd"></i>${state}</small></div></div>
    <ul class="it-feats" title="${esc(t(`integ.${it.id}.pitch`))}">${integFeats(it).map((f) => `<li>${f}</li>`).join("")}</ul>
    <div class="it-foot">${foot}</div></article>`;
}
const tile = (it) => `<button type="button" class="fr itile off" data-id="${it.id}" data-more aria-haspopup="dialog">${logo(it)}<span><b>${esc(it.name)}</b><small>${t(`integ.cat.${it.cat}`)}</small></span>
  <span class="s"><span>${t(`integ.${it.id}.pitch`)}</span><em>→</em></span></button>`;

/** Le détail d'une intégration non détectée (la fiche de l'ancienne page), dans la fenêtre d'origine. */
function details(it) {
  const p = integFound(it);
  const back = openModal(`<div class="nx-modal-head">${it.logo ? `<img class="it-mlogo" src="${logoSrc(it)}" alt="">` : itemIcon(it.icon, "lg")}<div><h2>${esc(it.name)}</h2><p>${t(`integ.${it.id}.pitch`)}</p></div><button class="x" data-modal-close>×</button></div>
    <p class="it-mstate"><span class="tag">${p ? t("integ.found", { v: esc(p.version || "?") }) : t("integ.missing")}</span></p>
    <ul class="it-mlist">${integFeats(it).map((f) => `<li>${f}</li>`).join("")}</ul>
    <div class="integ-foot it-mfoot">${integFoot(it, p)}</div>
    <div class="nx-modal-foot"><button class="btn ghost" data-modal-close>${t("n2.integrations.close")}</button></div>`, "it-modal", it.color);
  // un lien de la fenêtre mène à une autre page : elle ne doit pas rester par-dessus
  back.addEventListener("click", (e) => { if (e.target.closest("a[href]")) setTimeout(closeModal, 0); });
}

function atelier() {
  const list = INTEGRATIONS.filter((it) => ATL_PLUGINS.includes(it.id) && integPage(it));
  if (!list.length || !api.can("items.create")) return "";
  const head = `${hex(item("netherite_upgrade_smithing_template"), "lg")}<span><b>${t("x.atl.banner.title")}</b><small>${t("x.atl.banner.text")}</small></span>`;
  // un seul plugin d'objets : toute la bannière y mène (comme la maquette) ; plusieurs : un bouton chacun
  if (list.length === 1) return `<a class="fr atelier" href="#/x/${list[0].id}/create">${head}<em>→</em></a>`;
  return `<div class="fr atelier it-atl">${head}<div class="it-atl-go">${list.map((it) => `<a class="nbtn sm" href="#/x/${it.id}/create"><img src="${logoSrc(it)}" alt="">${esc(it.name)}</a>`).join("")}</div></div>`;
}

const section = (id, key, n, body) => `<div class="h isec" id="it-h-${id}">${t(key)} · <span id="it-n-${id}">${n}</span></div>${body}`;

page("integrations", {
  view() {
    const sorted = [...INTEGRATIONS].sort((a, b) => rank(b) - rank(a));
    const on = sorted.filter(isDetected), off = sorted.filter((it) => !isDetected(it));
    const active = INTEGRATIONS.filter(integLive).length;
    if (!INTEG_CATS.includes(integFilter)) integFilter = "all";
    const chip = (c) => `<button type="button" class="${c === integFilter ? "on" : ""}" data-itcat="${c}" aria-pressed="${c === integFilter}">${t(`integ.cat.${c}`)}<i>${INTEGRATIONS.filter((it) => inCat(it, c)).length}</i></button>`;
    return `<section class="pg in" style="--cols: minmax(300px, 400px) minmax(0, 1fr)">
      <div class="col it-side">
        <div>${title(item("nether_star"), t("page.integrations"), t("n2.integrations.sub"), true)}
          <p class="it-count" title="${esc(t("integ.lead"))}">${t("integ.count", { n: INTEGRATIONS.filter(integFound).length, total: INTEGRATIONS.length })}${active ? ` · ${t("n2.integrations.activeN", { n: active })}` : ""}</p></div>
        <div class="nslot it-slot"><div class="cap" id="it-cap"></div></div>
        ${atelier()}
      </div>
      <div class="col">
        <div class="bar-top"><label class="search isearch"><img src="${item("spyglass")}" alt=""><input id="it-q" value="${esc(query)}" placeholder="${esc(t("n2.integrations.search"))}" aria-label="${esc(t("n2.integrations.search"))}" autocomplete="off" spellcheck="false"></label>
          <div class="fil" id="it-fil">${INTEG_CATS.map(chip).join("")}</div></div>
        <div class="scroll" id="it-scroll">
          ${active ? "" : `<p class="txt it-hero">${t("integ.heroNone")}</p>`}
          ${section("on", "n2.integrations.detected", on.length, `<div class="icards">${on.map(bigCard).join("")}</div>`)}
          ${section("off", "n2.integrations.missing", off.length, `<div class="tiles">${off.map(tile).join("")}</div>`)}
          <p class="txt it-none" hidden></p>
          <p class="note">${t("integ.more")}</p>
        </div>
      </div></section>`;
  },
  mount(el) {
    const slot = $(".it-slot", el), box = $("#it-scroll", el), cap = $("#it-cap", el), input = $("#it-q", el);
    let portal = null, hot = null, alive = true;
    const caption = () => {
      const it = hot && byId(hot), p = it && integFound(it);
      cap.innerHTML = it ? `<b>${esc(it.name)}</b><span>${p ? t("n2.integrations.capFound", { v: esc(p.version || "?") }) : t("n2.integrations.capMissing")}</span>`
        : `<b>${t("n2.integrations.portal")}</b><span>${t("n2.integrations.hover")}</span>`;
    };
    const summon = (id) => {
      if (id === hot) return; hot = id; caption();
      const it = id && byId(id); portal?.summon(it ? logoSrc(it) : null, it ? !it.logo : false);
    };
    caption();
    scene("place:integrations", slot).then((s) => {
      if (!alive) return;
      portal = s;
      // la scène est gardée d'une visite à l'autre : rien ne doit rester dans le portail
      const it = hot && byId(hot); s?.summon(it ? logoSrc(it) : null, it ? !it.logo : false);
    });

    // le plugin survolé (ou atteint au clavier) sort du portail
    box.addEventListener("pointerover", (e) => { const c = e.target.closest("[data-id]"); if (c) summon(c.dataset.id); });
    box.addEventListener("focusin", (e) => { const c = e.target.closest("[data-id]"); if (c) summon(c.dataset.id); });
    box.addEventListener("pointerleave", () => summon(null));
    box.addEventListener("click", (e) => { const c = e.target.closest("[data-more]"); if (c) details(byId(c.dataset.id)); });

    const filter = () => {
      const q = query.trim().toLowerCase(), count = { on: 0, off: 0 };
      $$(".icard, .itile", box).forEach((c) => {
        const it = byId(c.dataset.id), ok = inCat(it, integFilter) && (!q || it.name.toLowerCase().includes(q));
        c.hidden = !ok; if (ok) count[c.classList.contains("icard") ? "on" : "off"]++;
      });
      for (const k of ["on", "off"]) { $(`#it-n-${k}`, box).textContent = count[k]; $(`#it-h-${k}`, box).hidden = !count[k]; }
      const none = $(".it-none", box); none.hidden = !!(count.on + count.off); none.textContent = t(q ? "n2.integrations.noName" : "integ.none");
    };
    filter();
    input.addEventListener("input", () => { query = input.value; filter(); });
    input.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); if (input.value) { input.value = query = ""; filter(); } else input.blur(); } });
    $("#it-fil", el).addEventListener("click", (e) => {
      const b = e.target.closest("[data-itcat]"); if (!b) return;
      integFilter = b.dataset.itcat; // la variable d'origine : le choix reste d'une visite à l'autre
      $$("#it-fil button", el).forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
      filter(); box.scrollTop = 0;
    });
    // logo introuvable (textures du jeu pas encore téléchargées) : les initiales
    $$(".lg img", el).forEach((img) => img.addEventListener("error", () => { const name = byId(img.closest("[data-id]")?.dataset.id)?.name || ""; img.replaceWith(Object.assign(document.createElement("em"), { textContent: name.slice(0, 2) })); }, { once: true }));

    backHints({ key: "/", cap: "/", text: t("n2.integrations.search"), opt: 1 });
    keys({ "/": () => input.focus() });
    return { leave: () => { alive = false; query = ""; portal?.summon(null); portal?.setHot?.(false); closeModal(); } };
  },
});
