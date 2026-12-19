/* NyxCore — pages des modules de la Nyx Suite
   .

   Une page de module est une page X comme les autres (x/x.js) avec spec.module = "NyxPack" : ses routes passent par
   /api/module/<Plugin>/… (contrat panel() de web/Modules.java), droit nyxcore.panel.modules. Si le plugin n'est pas sur le
   serveur, V.x affiche MOD.pitch : la présentation et le lien vers sa fiche BuiltByBit.

   Règle Nyx : chaque plugin reste complet seul, NyxCore en softdepend, aucun panneau propre à un plugin.
   Vraies images seulement : assets/store/. */
"use strict";

const MOD = {
  /* ⚠ LE point unique à remplir : l'adresse de chaque fiche BuiltByBit. Vide = fiche pas encore en ligne, aucun lien n'est
     affiché (jamais de lien mort). Les liens mènent uniquement vers BuiltByBit (MOD.buy refuse tout autre site). */
  BBB: {
    nyxpack: "",
    nyxmodels: "",
    nyxmobs: "",
    nyxblocks: "",
    nyxminerals: "",
    bundle: "",
  },
  /** Prix en dollars ; absent = pas encore fixé, rien d'affiché. */
  PRICE: { nyxmodels: 9.99, nyxblocks: 4.99, nyxminerals: 4.99, bundle: 27.99 },
  /** Images de la présentation : la couverture et une par point fort (assets/store/<id>-cover.webp, -1, -2, -3). */
  IMG: { nyxpack: true, nyxmodels: true, nyxmobs: true },

  money(v) { return new Intl.NumberFormat(lang(), { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol" }).format(v); },
  img(id, n) { return `assets/store/${id}-${n}.webp`; },
  /** Bouton vers la fiche ; sans adresse, une simple mention. */
  buy(key) {
    const url = this.BBB[key] || "";
    if (!/^https:\/\/builtbybit\.com\//.test(url)) return `<span class="md-later">${t("x.mod.soonBBB")}</span>`;
    return `<a class="md-buy" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${t("x.mod.buy")}</a>`;
  },
  price(key) { return this.PRICE[key] != null ? `<span class="md-price">${this.money(this.PRICE[key])}</span>` : ""; },
  /** Ce plugin Nyx est-il sur le serveur ? (maquette : ceux qu'on y simule) */
  has(name) { return (api.mode === "live" ? api.info.modules || [] : this.DEMO_ON).some((m) => m.name === name && m.enabled); },
  DEMO_ON: ["NyxPack", "NyxModels"].map((name) => ({ name, enabled: true })),

  /** La présentation d'un module absent du serveur : ce qu'il fait, de vraies images, le lien vers sa fiche. */
  pitch(spec) {
    const id = spec.id, m = MODULES.find((x) => x.id === id) || {}, pics = this.IMG[id];
    const feats = [1, 2, 3].map((n) => `<article class="md-feat" style="--i:${n}">
        ${pics ? `<button class="md-shot" data-md-zoom="${this.img(id, n)}"><img src="${this.img(id, n)}" alt="" loading="lazy"></button>` : `<div class="md-feat-ic">${itemIcon(spec.feat?.[n - 1] || spec.icon)}</div>`}
        <h3>${t(`mod.${id}.f${n}`)}</h3><p>${t(`mod.${id}.f${n}d`)}</p></article>`).join("");
    return `<div class="x-page md-page" style="--c:${spec.color}">
      <section class="md-hero ${pics ? "" : "bare"}">
        ${pics ? `<img class="md-cover" src="${this.img(id, "cover")}" alt="">` : ""}<div class="md-veil"></div>
        <div class="md-hero-in">
          <a class="x-back" href="#/modules">‹ ${t("page.modules")}</a>
          <div class="md-name">${m.icon ? `<img src="${I(m.icon)}" alt="">` : itemIcon(spec.icon)}<h1>${esc(spec.name)}</h1></div>
          <p class="md-lead">${t(`mod.${id}.pitch`)}</p>
          <div class="md-cta">${this.price(id)}${this.buy(id)}<span class="x-pill">${t("x.mod.notInstalled")}</span></div>
        </div>
      </section>
      <section class="md-feats">${feats}</section>
      <section class="card x-card md-manage">
        <header class="x-card-h">${itemIcon("command_block")}<h3>${t("x.mod.manageTitle")}</h3></header>
        <div class="x-card-b"><p>${t(`mod.${id}.manage`)}</p></div>
      </section>
    </div>`;
  },

  /* ---------- la vitrine (onglet de la page NyxPack) ---------- */
  /** s.content : ce que NyxPack a trouvé dans son dossier ([{ id: "NyxBlocks", installed, count }]). */
  owned(s, name) { return ((s && s.content) || []).find((c) => c.id === name && c.installed) || null; },
  packCard(s, key, name, icon) {
    const got = this.owned(s, name);
    return `<article class="md-pack ${got ? "got" : ""}">
      <button class="md-pack-art" data-md-zoom="${this.img(key, "cover")}"><img src="${this.img(key, "cover")}" alt="${esc(name)}" loading="lazy"></button>
      <div class="md-pack-in">
        <div class="md-pack-name"><img src="${I(icon)}" alt=""><h3>${esc(name)}</h3></div>
        <p>${t(`x.store.${key}`)}</p>
        <div class="md-thumbs">${[1, 2].map((n) => `<button data-md-zoom="${this.img(key, n)}"><img src="${this.img(key, n)}" alt="" loading="lazy"></button>`).join("")}</div>
        <div class="md-pack-foot">${got
          ? `<span class="x-pill gold">${t("x.mod.installed")}</span><span class="md-owned">${t("x.store.inPack", { n: fmtNum(got.count || 0) })}</span><a class="btn" href="${X.href("nyxpack", name === "NyxBlocks" ? "blocks" : "items")}">${t("x.store.see")}</a>`
          : `${this.price(key)}${this.buy(key)}`}</div>
      </div>
    </article>`;
  },
  bundleCard() {
    const parts = [["nyxpack", "NyxPack"], ["nyxmodels", "NyxModels"], ["nyxmobs", "NyxMobs"]];
    const all = parts.every(([, n]) => this.has(n));
    return `<article class="md-bundle ${all ? "got" : ""}">
      <div class="md-stack">${parts.map(([k], i) => `<img src="${this.img(k, "cover")}" alt="" style="--n:${i}" loading="lazy">`).join("")}</div>
      <div class="md-bundle-in">
        <span class="md-kicker">${t("x.store.bundleKicker")}</span>
        <h3>${t("x.store.bundleName")}</h3>
        <p>${t("x.store.bundle")}</p>
        <ul class="md-parts">${parts.map(([k, n]) => `<li class="${this.has(n) ? "on" : ""}"><img src="${I(`mod_${k}`)}" alt=""><span>${n}</span>${this.has(n) ? `<i>${t("x.mod.installed")}</i>` : ""}</li>`).join("")}
          ${["nyxblocks", "nyxminerals"].map((k) => `<li class="gift"><img src="${I(`mod_${k}`)}" alt=""><span>${k === "nyxblocks" ? "NyxBlocks" : "NyxMinerals"}</span><i>${t("x.store.gift")}</i></li>`).join("")}</ul>
        <div class="md-pack-foot">${all ? `<span class="x-pill gold">${t("x.store.haveAll")}</span>` : `${this.price("bundle")}${this.buy("bundle")}`}</div>
      </div>
    </article>`;
  },
  store(s) {
    return `<div class="md-store">
      <header class="md-store-h"><h2>${t("x.store.title")}</h2><p>${t("x.store.lead")}</p></header>
      <div class="md-packs">${this.packCard(s, "nyxblocks", "NyxBlocks", "mod_nyxblocks")}${this.packCard(s, "nyxminerals", "NyxMinerals", "mod_nyxminerals")}</div>
      ${this.bundleCard()}
    </div>`;
  },
};

/* le journal en mots simples (« used NyxPack pack/regen » → « a refait le pack de NyxPack ») */
{
  const L = (en, fr, es, de) => ({ en, fr, es, de });
  const RELOAD = L("reloaded", "a rechargé", "recargó", "lud neu:");
  Object.assign(MODULE_ACTIONS, {
    NyxPack: { "pack/regen": L("rebuilt the pack of", "a refait le pack de", "rehízo el paquete de", "baute das Paket neu von"), "pack/reload": RELOAD, "pack/send": L("sent the pack of", "a envoyé le pack de", "envió el paquete de", "sendete das Paket von"), "wizard/create": L("created an item with", "a créé un objet avec", "creó un objeto con", "erstellte ein Item mit") },
    NyxModels: { reload: RELOAD, spawn: L("spawned a model with", "a fait apparaître un modèle avec", "hizo aparecer un modelo con", "ließ ein Modell erscheinen mit"), attach: L("put a model on a mob with", "a mis un modèle sur un mob avec", "puso un modelo en un mob con", "setzte ein Modell auf einen Mob mit"), animate: L("played an animation with", "a joué une animation avec", "reprodujo una animación con", "spielte eine Animation mit"),
      remove: L("removed a model with", "a retiré un modèle avec", "quitó un modelo con", "entfernte ein Modell mit"), removeall: L("removed all models with", "a retiré tous les modèles avec", "quitó todos los modelos con", "entfernte alle Modelle mit"), healthbar: L("changed a health bar with", "a changé une barre de vie avec", "cambió una barra de vida con", "änderte einen Lebensbalken mit") },
    NyxMobs: { reload: RELOAD, spawn: L("spawned a mob with", "a fait apparaître un mob avec", "hizo aparecer un mob con", "ließ einen Mob erscheinen mit"), kill: L("removed a mob with", "a retiré un mob avec", "quitó un mob con", "entfernte einen Mob mit"), killall: L("removed all mobs with", "a retiré tous les mobs avec", "quitó todos los mobs con", "entfernte alle Mobs mit"),
      "spawner/toggle": L("switched a spawn point with", "a basculé un point d'apparition avec", "cambió un punto de aparición con", "schaltete einen Spawnpunkt mit"), "mob/save": L("edited a mob with", "a modifié un mob avec", "editó un mob con", "bearbeitete einen Mob mit") },
  });
}

/* grande image au clic */
document.addEventListener("click", (e) => {
  const z = e.target.closest("[data-md-zoom]"); if (!z) return;
  e.preventDefault();
  openModal(`<button class="x md-zoom-x" data-modal-close>×</button><img class="md-zoom" src="${esc(z.dataset.mdZoom)}" alt="">`, "md-zoom-box");
});
