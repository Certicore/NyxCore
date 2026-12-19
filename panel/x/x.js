/* NyxCore — pages de gestion des intégrations
   .

   Ce fichier est le socle commun ; chaque plugin a son fichier x/<id>.js (sa page) et x/<id>.i18n.js (ses textes, quatre
   langues). Route #/x/<id>/<onglet>/<suite…> ; API GET|POST /api/x/<id>/<chemin…> (Page.java côté plugin), droit
   integ.<id>. Sans le plugin (maquette locale), chaque page répond avec ses données de démonstration (spec.demo).

   Déclarer une page :
     X.def("worldguard", {
       name: "WorldGuard", color: "#3b82f6", icon: "shield", photo: "paysage-couchant",
       load: async (s) => { s.worlds = await X.get("worldguard", "worlds"); },     // à chaque arrivée sur la page
       kpis: (s) => [["filled_map", 12, t("x.worldguard.kpi.regions")], …],        // chiffres de l'en-tête
       tabs: [{ id: "regions", icon: "filled_map", label: "x.worldguard.tab.regions", count: (s) => n,
                load: async (s) => …,  render: (s, rest) => html,  after: (s) => … }],   // after : canvas, focus…
       actions: { select: (el, s, ev) => …, save: async (el, s) => … },            // data-x-act="select"
       inputs: { search: (value, el, s) => … },                                     // data-x-input="search"
       demo: (method, path, body, s) => réponse,                                    // maquette sans plugin
     });
   s = X.st[id] : l'état de la page (gardé tant que l'onglet du navigateur est ouvert ; s.loaded = false pour tout relire).

   Composants (HTML) : X.hero, X.card, X.inv/X.slot (grille façon inventaire), X.detail (fiche d'objet à la Dungeons),
   X.rows/X.row, X.stat, X.bar (une seule teinte, jamais de dégradé multicolore), X.btn, X.tag, X.empty, X.loading,
   X.search, X.f.* (champs), X.dialog / X.confirm (fenêtres), X.swap (redessine un morceau), X.vals (lit un formulaire).
   Règles de la DA : police du jeu pour les titres, vrais objets du jeu (itemIcon), aucun italique, rien de généré. */
"use strict";

const X = {
  defs: {},
  st: {},
  calm: false, // true : on redessine la même page (pas d'animation d'entrée)

  def(id, spec) {
    spec.id = id;
    this.defs[id] = spec;
    if (!this.st[id]) this.st[id] = { loaded: false };
  },
  /** Textes d'une page : { en: {…}, fr: {…}, es: {…}, de: {…} } (mêmes clés, vérifié par dev/test/cles_i18n.js). */
  i18n(pack) { for (const l of Object.keys(pack)) if (I18N[l]) Object.assign(I18N[l], pack[l]); },

  /** Où on est : #/x/<id>/<onglet>/<suite…> */
  cur() {
    const p = location.hash.replace(/^#\/x\/?/, "").split("/").filter(Boolean).map((v) => { try { return decodeURIComponent(v); } catch { return v; } });
    return { id: p[0] || "", tab: p[1] || "", rest: p.slice(2) };
  },
  href(id, tab, ...rest) { return "#/x/" + [id, tab, ...rest].filter((v) => v !== undefined && v !== null && v !== "").map((v) => encodeURIComponent(v)).join("/"); },
  /** Plugin Nyx derrière cette page (spec.module : routes /api/module/<Plugin>/… au lieu de /api/x/<id>/…), sinon null. */
  mod(id) { return (this.defs[id] && this.defs[id].module) || null; },
  /** Page de NyxCore lui-même (spec.api = "/api/perf", spec.right = "perf") : toujours là, routes et droit à elle. */
  core(id) { return (this.defs[id] && this.defs[id].api) || null; },
  /** La page est-elle branchée côté plugin ? (maquette : toujours) */
  live(id) {
    if (api.mode !== "live" || this.core(id)) return true;
    const m = this.mod(id);
    return m ? (api.info.modules || []).some((x) => x.name === m && x.enabled) : (api.integ.pages || []).includes(id);
  },
  can(id) { return api.mode !== "live" || api.can(this.core(id) ? this.defs[id].right : this.mod(id) ? "modules" : `integ.${id}`); },

  /* ---------- données ---------- */
  /** Les modules répondent 200 avec { error: "code" } : même traitement qu'une erreur de page d'intégration. */
  checked(r) { if (r && typeof r === "object" && !Array.isArray(r) && typeof r.error === "string") throw new Error(r.error); return r; },
  async get(id, path, query) {
    const q = query ? "?" + new URLSearchParams(query).toString() : "";
    if (api.mode !== "live") return this.demo(id, "GET", path, query || {});
    if (this.core(id)) return api.get(`${this.core(id)}/${path}${q}`);
    const m = this.mod(id);
    return m ? this.checked(await api.get(`/api/module/${m}/${path}${q}`)) : api.get(`/api/x/${id}/${path}${q}`);
  },
  async post(id, path, body) {
    if (api.mode !== "live") return this.demo(id, "POST", path, body || {});
    const m = this.mod(id);
    const r = this.core(id) ? await api.post(`${this.core(id)}/${path}`, body || {}) : m ? this.checked(await api.post(`/api/module/${m}/${path}`, body || {})) : await api.post(`/api/x/${id}/${path}`, body || {});
    api.refreshAudit().catch(() => {});
    return r;
  },
  async demo(id, method, path, body) {
    await new Promise((r) => setTimeout(r, 120));
    const spec = this.defs[id];
    const out = spec && spec.demo ? await spec.demo(method, path, body, this.st[id]) : null;
    return out === undefined ? (method === "POST" ? { ok: true } : null) : structuredClone(out);
  },
  /** Texte d'une erreur du plugin : x.<id>.err.<code>, sinon x.err.<code>, sinon « refusé : code ». */
  errText(id, er) {
    const code = String(er && er.message || er);
    if (code.startsWith("right:")) return t("x.err.right");
    for (const k of [`x.${id}.err.${code}`, `x.err.${code}`]) if (tHas(k)) return t(k);
    return t("common.denied", { msg: code });
  },
  fail(id, er) { toast(this.errText(id, er), true); },

  /* ---------- rendu ---------- */
  /** Redessine la page en cours (sans animations d'entrée), puis les after() de l'onglet. */
  render() {
    if (!location.hash.startsWith("#/x/")) return;
    // la fiche de droite ne rejoue son entrée que si on a choisi autre chose : une page qui redessine deux fois de suite
    // (tout de suite, puis à l'arrivée des données) la faisait sauter deux fois
    const title = (el) => (el ? (el.querySelector("h2") || el).textContent.trim() : null);
    const before = [...document.querySelectorAll(".fs-content .x-detail")].map(title);
    this.calm = true;
    refreshContent(V.x);
    document.querySelectorAll(".fs-content .x-detail").forEach((d, i) => { if (before[i] != null && before[i] === title(d)) d.classList.add("x-still"); });
    this.after();
  },
  after() {
    const { id } = this.cur(), spec = this.defs[id];
    if (!spec) return;
    const tab = this.tabOf(spec), s = this.st[id];
    if (tab && tab.after && s.loaded === true) setTimeout(() => tab.after(s), 0); // pas requestAnimationFrame : arrêté quand l onglet est caché
  },
  /** Remplace le contenu d'un morceau marqué data-x-part="nom" (liste filtrée, fiche…) sans toucher au reste. */
  swap(part, html) {
    const box = document.querySelector(`[data-x-part="${part}"]`);
    if (!box) return;
    box.innerHTML = html; paintHeads(box); countUp(box);
  },
  tabOf(spec) {
    const { tab } = this.cur();
    return spec.tabs.find((x) => x.id === tab) || spec.tabs[0];
  },
  /** Arrivée sur la page (route) ou changement d'onglet : charge ce qui manque, puis redessine. */
  async enter() {
    const { id } = this.cur(), spec = this.defs[id];
    if (!spec || !this.live(id) || !this.can(id)) return;
    const s = this.st[id], tab = this.tabOf(spec);
    const key = tab ? tab.id : "";
    try {
      if (!s.loaded) { s.loaded = "…"; if (spec.load) await spec.load(s); s.loaded = true; s.tabsLoaded = {}; }
      if (tab && tab.load && !(s.tabsLoaded || {})[key]) {
        s.tabsLoaded = s.tabsLoaded || {}; s.tabsLoaded[key] = "…";
        try { await tab.load(s); s.tabsLoaded[key] = true; } catch (er) { s.tabsLoaded[key] = false; throw er; }
      }
    } catch (er) {
      if (s.loaded !== true) s.loaded = false;
      s.error = String(er && er.message || er);
    }
    if (this.cur().id === id) this.render();
  },
  /** Tout relire (après une action qui change beaucoup de choses). */
  async reload(id) { const s = this.st[id]; s.loaded = false; s.tabsLoaded = {}; await this.enter(); },

  /* ---------- composants ---------- */
  logo(spec, cls = "") {
    if (spec.module && spec.logo) return `<img class="x-logo ${cls}" src="${I(spec.logo)}" alt="">`;
    const it = typeof INTEGRATIONS !== "undefined" && INTEGRATIONS.find((x) => x.id === spec.id);
    return it && it.logo ? `<img class="x-logo ${cls}" src="assets/integrations/${spec.id}.png" alt="">` : itemIcon(spec.icon || "nether_star", `x-logo ${cls}`);
  },
  hero(spec, s) {
    const p = spec.api ? null : spec.module ? (api.info.modules || []).find((x) => x.name === spec.module) || (api.mode === "live" ? null : { version: "1.0.0" })
      : typeof integFound === "function" ? integFound(INTEGRATIONS.find((x) => x.id === spec.id) || { plugin: [] }) : null;
    const kpis = s.loaded === true && spec.kpis ? spec.kpis(s) : [];
    return `<section class="x-hero" style="--c:${spec.color}">
      <div class="x-hero-shine" aria-hidden="true"></div>
      <div class="x-medal" aria-hidden="true"><span>${this.logo(spec)}</span></div>
      <div class="x-hero-txt">
        ${spec.api ? "" : `<a class="x-back" href="#/${spec.module ? "modules" : "integrations"}">‹ ${t(spec.module ? "page.modules" : "page.integrations")}</a>`}
        <h1>${esc(spec.name)}</h1>
        <p>${t(`x.${spec.id}.lead`)}</p>
        <div class="x-hero-tags">${p ? `<span class="x-pill ok">${t("integ.found", { v: esc(p.version || "?") })}</span>` : ""}${spec.api || !this.live(spec.id) ? "" : `<span class="x-pill live"><i></i>${t("x.connected")}</span>`}</div>
      </div>
      <div class="x-kpis">${kpis.map(([icon, v, label]) => `<div class="x-kpi">
        <span class="x-kpi-ic">${itemIcon(icon)}</span><b data-count="${Number(v) || 0}" data-text="${esc(typeof v === "number" ? fmtNum(v) : v)}" data-count-key="x-${spec.id}-${esc(label)}">${esc(typeof v === "number" ? fmtNum(v) : v)}</b><small>${esc(label)}</small></div>`).join("")}</div>
    </section>`;
  },
  tabs(spec, s, active) {
    if (spec.tabs.length < 2) return "";
    return `<nav class="x-tabs">${spec.tabs.map((tb) => {
      const n = s.loaded === true && tb.count ? tb.count(s) : null;
      return `<a class="x-tab ${tb.id === active ? "on" : ""}" href="${this.href(spec.id, tb.id)}">${itemIcon(tb.icon)}<span>${t(tb.label)}</span>${n != null ? `<em>${fmtNum(n)}</em>` : ""}</a>`;
    }).join("")}</nav>`;
  },
  /** Cadre avec en-tête : icône (objet du jeu), titre, outils à droite. */
  card(title, body, { icon, tools = "", cls = "", part } = {}) {
    return `<section class="card x-card ${cls}">
      ${title != null ? `<header class="x-card-h">${icon ? itemIcon(icon) : ""}<h3>${title}</h3><div class="x-tools">${tools}</div></header>` : ""}
      <div class="x-card-b"${part ? ` data-x-part="${part}"` : ""}>${body}</div></section>`;
  },
  /** Grille façon inventaire. */
  inv(list, fn, empty) { return list.length ? `<div class="x-inv">${list.map(fn).join("")}</div>` : this.empty(empty); },
  /** Case d'inventaire : icon = objet du jeu, ou img = image (texture d'un pack) ; r = couleur de rareté. */
  slot({ icon, img, imgCls = "", r, n, on, act = "select", arg = "", title = "", badge = "" }) {
    const pic = img ? `<img class="x-img ${imgCls}" src="${esc(img)}" alt="">` : itemIcon(icon || "barrier");
    return `<button class="x-slot ${on ? "on" : ""}" data-x-act="${act}" data-x-arg="${esc(arg)}" title="${esc(title)}"${r ? ` style="--r:${r}"` : ""}>
      ${pic}${n > 1 ? `<b>${fmtNum(n)}</b>` : ""}${badge ? `<i class="x-badge">${badge}</i>` : ""}</button>`;
  },
  /** Fiche d'objet (colonne de droite) : grande icône dans sa lueur, nom, étiquettes, statistiques, texte, boutons. */
  detail({ icon, img, imgCls = "", head: who, r, title, sub = "", tags = [], stats = [], body = "", actions = "" }) {
    const pic = who ? head(who, "x-head") : img ? `<img class="x-img ${imgCls}" src="${esc(img)}" alt="">` : itemIcon(icon || "barrier");
    return `<aside class="card x-detail" style="--r:${r || "var(--dg-ether)"}">
      <div class="x-detail-art"><div class="x-detail-glow"></div>${pic}</div>
      <h2>${esc(title)}</h2>${sub ? `<p class="x-detail-sub">${sub}</p>` : ""}
      ${tags.length ? `<div class="x-tags">${tags.join("")}</div>` : ""}
      ${stats.length ? `<div class="x-stats">${stats.map((st) => this.stat(...st)).join("")}</div>` : ""}
      ${body}
      ${actions ? `<div class="x-detail-act">${actions}</div>` : ""}
    </aside>`;
  },
  /** Une ligne de statistique : icône (t-health, t-fighting… de assets/dungeons, ou objet du jeu), libellé, valeur. */
  stat(label, value, icon) {
    const ic = !icon ? "" : icon.startsWith("t-") ? `<img class="x-ti" src="assets/dungeons/${icon}.png" alt="">` : itemIcon(icon);
    return `<div class="x-stat">${ic}<span>${label}</span><b>${value}</b></div>`;
  },
  /** Jauge d'une seule couleur. */
  bar(v, max, color = "var(--dg-ether)") { const k = max > 0 ? Math.max(0, Math.min(1, v / max)) : 0; return `<span class="x-bar" style="--k:${k};--b:${color}"><i></i></span>`; },
  btn(label, act, { kind = "", icon, arg = "", title = "", disabled } = {}) {
    return `<button class="btn ${kind}" data-x-act="${act}" data-x-arg="${esc(arg)}"${title ? ` title="${esc(title)}"` : ""}${disabled ? " disabled" : ""}>${icon ? itemIcon(icon, "x-bi") : ""}${label}</button>`;
  },
  tag(text, kind = "") { return `<span class="x-pill ${kind}">${text}</span>`; },
  empty(key, icon = "structure_void") { return `<div class="x-empty">${itemIcon(icon)}<p>${key && tHas(key) ? t(key) : esc(key || t("x.empty"))}</p></div>`; },
  loading() { return `<div class="x-loading">${typeof loadingBox === "function" ? loadingBox() : "…"}</div>`; },
  search(name, value, ph) { return `<input class="input x-search" data-x-input="${name}" value="${esc(value || "")}" placeholder="${esc(ph)}" autocomplete="off" spellcheck="false">`; },
  /** Lignes (liste) : chaque ligne = icône/tête, titre, sous-titre, méta à droite, boutons. */
  rows(list, fn, empty) { return list.length ? `<div class="x-rows">${list.map(fn).join("")}</div>` : this.empty(empty); },
  row({ icon, img, who, title, sub = "", meta = "", actions = "", act, arg = "", on, r }) {
    const pic = who ? head(who, "head-32") : img ? `<img class="x-img" src="${esc(img)}" alt="">` : icon ? itemIcon(icon) : "";
    const attrs = act ? ` data-x-act="${act}" data-x-arg="${esc(arg)}" tabindex="0" role="button"` : "";
    return `<div class="x-row ${on ? "on" : ""} ${act ? "click" : ""}"${attrs}${r ? ` style="--r:${r}"` : ""}>
      <span class="x-row-ic">${pic}</span><span class="x-row-txt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</span>
      ${meta ? `<span class="x-row-meta">${meta}</span>` : ""}${actions ? `<span class="x-row-act">${actions}</span>` : ""}</div>`;
  },

  /* ---------- champs (X.f) : name = clé lue par X.vals. hint et lead sont du HTML : textes de i18n seulement,
     ou passés par esc() s'ils contiennent < > & ---------- */
  f: {
    wrap(label, ctl, hint, wide) { return `<label class="x-field ${wide ? "wide" : ""}"><span>${label}</span>${ctl}${hint ? `<small>${hint}</small>` : ""}</label>`; },
    text(name, label, value = "", { ph = "", hint = "", wide, max = 256, mono, colors } = {}) {
      // colors : "mini" | "legacy" | "dh" | "basic" → palette de couleurs au-dessus du champ (x/ink.js)
      return X.f.wrap(label, `${colors && X.ink ? X.ink(colors) : ""}<input class="input ${mono ? "mono" : ""}" name="${name}" value="${esc(value)}" placeholder="${esc(ph)}" maxlength="${max}" autocomplete="off" spellcheck="false"${colors ? ` data-x-colors="${colors}"` : ""}>`, hint, wide || !!colors);
    },
    area(name, label, value = "", { ph = "", hint = "", rows = 4, mono, colors } = {}) {
      return X.f.wrap(label, `${colors && X.ink ? X.ink(colors) : ""}<textarea class="input ${mono ? "mono" : ""}" name="${name}" rows="${rows}" placeholder="${esc(ph)}" spellcheck="false"${colors ? ` data-x-colors="${colors}"` : ""}>${esc(value)}</textarea>`, hint, true);
    },
    num(name, label, value = 0, { min, max, step = 1, hint = "" } = {}) {
      return X.f.wrap(label, `<input class="input" type="number" name="${name}" value="${esc(value)}"${min != null ? ` min="${min}"` : ""}${max != null ? ` max="${max}"` : ""} step="${step}">`, hint);
    },
    select(name, label, value, options, { hint = "", wide } = {}) {
      return X.f.wrap(label, `<select class="select input" name="${name}">${options.map((o) => {
        const [v, l] = Array.isArray(o) ? o : [o, o];
        return `<option value="${esc(v)}"${String(v) === String(value) ? " selected" : ""}>${esc(l)}</option>`;
      }).join("")}</select>`, hint, wide);
    },
    toggle(name, label, on, hint = "") {
      return `<label class="x-field x-toggle"><span>${label}</span><span class="switch"><input type="checkbox" name="${name}"${on ? " checked" : ""}><span></span></span>${hint ? `<small>${hint}</small>` : ""}</label>`;
    },
    /** Trois états : allow / none / deny (drapeaux WorldGuard, permissions…). */
    tri(name, value = "none", labels) {
      const L = labels || { allow: t("x.allow"), none: t("x.default"), deny: t("x.deny") };
      return `<span class="x-tri" data-x-tri="${name}">${["allow", "none", "deny"].map((v) => `<button type="button" class="${value === v ? `on ${v}` : ""}" data-val="${v}">${L[v]}</button>`).join("")}<input type="hidden" name="${name}" value="${esc(value)}"></span>`;
    },
    player(name, label, value = "", { hint = "" } = {}) {
      return X.f.wrap(label, `<input class="input" name="${name}" value="${esc(value)}" list="x-players" maxlength="16" autocomplete="off" spellcheck="false" placeholder="${esc(t("x.playerPh"))}">`, hint);
    },
    /** Trois nombres (x, y, z) lus comme name = [x, y, z]. */
    xyz(name, label, v = [0, 64, 0], hint = "", { wide = true } = {}) {
      return X.f.wrap(label, `<span class="x-xyz" data-x-xyz="${name}">${["x", "y", "z"].map((a, i) => `<input class="input" type="number" data-axis="${i}" value="${esc(v[i] ?? 0)}" aria-label="${a}" placeholder="${a}">`).join("")}</span>`, hint, wide);
    },
    /** Liste de textes éditable (membres, lignes…) : Entrée ajoute, × retire ; lue comme name = [..]. */
    chips(name, label, values = [], { ph = "", hint = "", player } = {}) {
      return X.f.wrap(label, `<span class="x-chips" data-x-chips="${name}">${values.map((v) => X.f.chip(v)).join("")}<input class="x-chip-in" ${player ? 'list="x-players" maxlength="16"' : 'maxlength="128"'} placeholder="${esc(ph || t("x.chipPh"))}" autocomplete="off" spellcheck="false"></span>`, hint, true);
    },
    chip(v) { return `<span class="x-chip" data-v="${esc(v)}">${esc(v)}<button type="button" data-x-chip-del aria-label="×">×</button></span>`; },
  },
  /** Valeurs d'un formulaire (champs name, interrupteurs, trois états, xyz, listes). */
  vals(root) {
    const out = {};
    root.querySelectorAll("[name]").forEach((e) => {
      if (e.closest("[data-x-xyz]")) return;
      if (e.type === "checkbox") out[e.name] = e.checked;
      else if (e.type === "number") out[e.name] = e.value === "" ? null : Number(e.value);
      else out[e.name] = e.value.trim();
    });
    root.querySelectorAll("[data-x-xyz]").forEach((b) => { out[b.dataset.xXyz] = [...b.querySelectorAll("input")].map((i) => Number(i.value) || 0); });
    root.querySelectorAll("[data-x-chips]").forEach((b) => {
      const pending = b.querySelector(".x-chip-in").value.trim();
      out[b.dataset.xChips] = [...b.querySelectorAll(".x-chip")].map((c) => c.dataset.v).concat(pending ? [pending] : []);
    });
    return out;
  },

  /* ---------- fenêtres ---------- */
  /** Fenêtre avec formulaire ; résout avec les valeurs (X.vals), ou null si on ferme. check(vals) peut renvoyer un texte d'erreur. */
  dialog({ title, lead = "", icon = "writable_book", body, ok = t("x.save"), danger, color, wide, check, cls = "" }) {
    return new Promise((resolve) => {
      let done = false;
      openModal(`<div class="nx-modal-head">${itemIcon(icon, "lg")}<div><h2>${title}</h2>${lead ? `<p>${lead}</p>` : ""}</div><button class="x" data-modal-close>×</button></div>
        <form class="x-form ${cls}" id="x-dialog" novalidate>${body}<p class="x-form-err" hidden></p></form>
        <div class="nx-modal-foot"><button class="btn ghost" data-modal-close>${t("common.cancel")}</button><button class="btn ${danger ? "danger" : "primary"}" id="x-dialog-ok">${ok}</button></div>`,
        `x-modal ${wide ? "wide" : ""}`, color || "");
      const back = document.getElementById("nx-modal"), form = document.getElementById("x-dialog");
      const finish = (v) => { if (done) return; done = true; resolve(v); };
      const go = (e) => {
        e && e.preventDefault();
        const v = X.vals(form), err = check ? check(v) : null;
        const box = form.querySelector(".x-form-err");
        if (err) { box.textContent = err; box.hidden = false; return; }
        finish(v); closeModal();
      };
      document.getElementById("x-dialog-ok").addEventListener("click", go);
      form.addEventListener("submit", go);
      new MutationObserver((m, obs) => { if (!document.body.contains(back)) { obs.disconnect(); finish(null); } }).observe(document.body, { childList: true });
      setTimeout(() => form.querySelector("input:not([type=hidden]), select, textarea")?.focus(), 60);
    });
  },
  /** Demande de confirmation (bouton rouge si danger). */
  async confirm({ title, text, ok = t("common.confirm"), danger = true, icon = "tnt" }) {
    return (await this.dialog({ title, lead: text, icon, body: "", ok, danger })) !== null;
  },
};

/* ---------- la vue ---------- */
V.x = () => {
  const { id } = X.cur(), spec = X.defs[id];
  const calm = X.calm; X.calm = false;
  if (!spec) return `<div class="card">${X.empty("x.unknown")}<p style="margin-top:12px"><a class="btn" href="#/integrations">${t("page.integrations")}</a></p></div>`;
  const s = X.st[id];
  const shell = (inner) => `<div class="x-page ${calm ? "x-calm" : ""}" style="--c:${spec.color}">${X.hero(spec, s)}${inner}</div>`;
  if (!X.live(id)) return spec.module ? MOD.pitch(spec) : shell(`<div class="card x-card">${X.empty("x.missing", "barrier")}</div>`);
  if (!X.can(id)) return shell(`<div class="card x-card">${X.empty(t("x.need", { perm: spec.api ? `nyxcore.panel.${spec.right}` : spec.module ? "nyxcore.panel.modules" : `nyxcore.panel.integ.${id}` }), "barrier")}</div>`);
  const tab = X.tabOf(spec);
  if (s.loaded !== true) {
    if (s.error) { const er = s.error; s.error = null; return shell(`<div class="card x-card">${X.empty(X.errText(id, er), "barrier")}<p style="margin-top:12px;text-align:center">${X.btn(t("x.retry"), "x-retry", { kind: "primary" })}</p></div>`); }
    if (!s.loaded) setTimeout(() => X.enter(), 0);
    return shell(X.loading());
  }
  const { rest } = X.cur();
  if (tab.load && (s.tabsLoaded || {})[tab.id] !== true) {
    if (s.error) { const er = s.error; s.error = null; return shell(`${X.tabs(spec, s, tab.id)}<div class="card x-card">${X.empty(X.errText(id, er), "barrier")}</div>`); }
    if (!(s.tabsLoaded || {})[tab.id]) setTimeout(() => X.enter(), 0);
    return shell(`${X.tabs(spec, s, tab.id)}${X.loading()}`);
  }
  return shell(`${X.tabs(spec, s, tab.id)}<div class="x-body" data-x-tab="${tab.id}">${tab.render(s, rest)}</div>`);
};

/* ---------- événements (délégués) ---------- */
document.addEventListener("click", async (e) => {
  if (!location.hash.startsWith("#/x/") && !e.target.closest("#nx-modal")) return;
  const tri = e.target.closest("[data-x-tri] [data-val]");
  if (tri) {
    const box = tri.parentElement, v = tri.dataset.val;
    box.querySelectorAll("button").forEach((b) => { b.className = b === tri ? `on ${v}` : ""; });
    box.querySelector("input").value = v;
    box.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  const del = e.target.closest("[data-x-chip-del]");
  if (del) { e.preventDefault(); del.parentElement.remove(); return; }
  const chipBox = e.target.closest("[data-x-chips]");
  if (chipBox && !e.target.closest(".x-chip")) chipBox.querySelector(".x-chip-in").focus();
  const el = e.target.closest("[data-x-act]");
  if (!el || el.disabled) return;
  const { id } = X.cur(), spec = X.defs[id];
  if (el.dataset.xAct === "x-retry") { X.reload(id); return; }
  const fn = spec && spec.actions && spec.actions[el.dataset.xAct];
  if (!fn) return;
  e.preventDefault();
  try { await fn(el, X.st[id], e); } catch (er) { X.fail(id, er); }
});
document.addEventListener("keydown", (e) => {
  const inp = e.target.closest && e.target.closest(".x-chip-in");
  if (inp && (e.key === "Enter" || e.key === ",")) {
    e.preventDefault();
    const v = inp.value.trim(); if (!v) return;
    const box = inp.parentElement;
    if (![...box.querySelectorAll(".x-chip")].some((c) => c.dataset.v === v)) inp.insertAdjacentHTML("beforebegin", X.f.chip(v));
    inp.value = "";
    return;
  }
  if (inp && e.key === "Backspace" && !inp.value) { inp.previousElementSibling?.classList.contains("x-chip") && inp.previousElementSibling.remove(); return; }
  const row = e.target.closest && e.target.closest(".x-row.click");
  if (row && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); row.click(); }
});
for (const type of ["input", "change"]) {
  document.addEventListener(type, (e) => {
    if (!location.hash.startsWith("#/x/")) return;
    const el = e.target.closest && e.target.closest("[data-x-input]");
    if (!el) return;
    const field = "value" in el && el.tagName !== "BUTTON";
    // « input » : champs de texte (frappe) ; « change » : listes, cases, trois états (data-x-input sur leur boîte)
    if (type === "input" && (!field || el.tagName === "SELECT" || el.type === "checkbox")) return;
    if (type === "change" && field && el.tagName !== "SELECT" && el.type !== "checkbox") return;
    const { id } = X.cur(), spec = X.defs[id];
    const fn = spec && spec.inputs && spec.inputs[el.dataset.xInput];
    const value = el.type === "checkbox" ? el.checked : field ? el.value : (el.querySelector("input") || {}).value;
    if (fn) Promise.resolve(fn(value, el, X.st[id])).catch((er) => X.fail(id, er));
  });
}
window.addEventListener("resize", () => { if (location.hash.startsWith("#/x/")) X.after(); });
/* pseudos proposés dans les champs « joueur » */
document.addEventListener("focusin", (e) => {
  if (!e.target.matches || !e.target.matches('[list="x-players"]')) return;
  let dl = document.getElementById("x-players");
  if (!dl) { dl = document.createElement("datalist"); dl.id = "x-players"; document.body.appendChild(dl); }
  dl.innerHTML = NAMES.map((n) => `<option value="${esc(n)}">`).join("");
});
