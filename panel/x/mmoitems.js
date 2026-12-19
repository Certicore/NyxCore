/* NyxCore — page MMOItems (1.4, voir x/x.js). Demande d'un acheteur, avec Shopkeepers : tout gérer depuis le panneau.
   Onglet Armurerie : tous les objets de MMOItems rangés par type, couleur de leur rang, et la fiche de l'objet choisi avec son
   infobulle comme en jeu (donner, copier, supprimer).
   Onglet Forge : l'objet choisi sur l'enclume. Son nom en couleurs, son apparence, son rang, sa description et ses
   statistiques (nombres et oui/non de MMOItems ; le reste — capacités, sorts, sets — n'est jamais touché). Rien ne part avant
   « Enregistrer » ; les changements restent là tant que l'onglet du navigateur est ouvert (s.drafts). API : MMOItemsPage.java.
   mmColor (couleurs &) vient de x/mythicmobs.js, chargé avant. */
"use strict";

const mioId = "mmoitems";
const MIO_COL = "#f59e0b";
const mioKey = (it) => `${it.type}.${it.id}`;
const mioOf = (s, key) => (s.items || []).find((x) => mioKey(x) === key) || null;
const mioSel = (s) => mioOf(s, s.sel);
const mioTypeName = (s, id) => ((s.types || []).find((x) => x.id === id) || {}).name || niceName(String(id).toLowerCase());
/** Couleur d'un rang : le premier code couleur de son nom (&6, &#ffaa00, <#ffaa00>…), sinon gris. */
function mioTierColor(s, id) {
  const raw = ((s.tiers || []).find((x) => x.id === id) || {}).raw || "";
  const m = /[&<{]?#([0-9a-f]{6})|&([0-9a-f])/i.exec(raw);
  return m ? (m[1] ? `#${m[1]}` : MM_MC[m[2].toLowerCase()]) : "#8d8993";
}
const mioColor = (s, it) => (it && it.tier ? mioTierColor(s, it.tier) : "#8d8993");
const mioPath = (it) => `${encodeURIComponent(it.type)}/${encodeURIComponent(it.id)}`;
const mioShown = (s) => (s.items || []).filter((it) => (s.type === "*" || it.type === s.type) && (!s.q || it.name.toLowerCase().includes(s.q) || it.id.toLowerCase().includes(s.q) || (it.tier || "").toLowerCase().includes(s.q)));
/** Le nombre tel qu'on l'écrit : 7, 1.6, 0.05. */
const mioNum = (v) => String(Math.round(Number(v) * 1000) / 1000);

X.def(mioId, {
  name: "MMOItems", color: MIO_COL, icon: "netherite_sword", photo: "nuit-communaute",
  async load(s) {
    const d = await X.get(mioId, "items");
    s.items = d.items; s.types = d.types; s.tiers = d.tiers;
    s.q = s.q || ""; s.type = s.type || "*"; s.full = {}; s.drafts = s.drafts || {}; s.sq = s.sq || "";
    if (s.type !== "*" && !s.types.some((x) => x.id === s.type)) s.type = "*";
    if (s.sel && !mioSel(s)) s.sel = null;
  },
  kpis: (s) => [["netherite_sword", s.items.length, t("x.mmoitems.kpi.items")], ["bookshelf", s.types.filter((x) => x.count).length, t("x.mmoitems.kpi.types")],
    ["nether_star", s.items.filter((it) => it.tier).length, t("x.mmoitems.kpi.tiered")], ["amethyst_shard", s.tiers.length, t("x.mmoitems.kpi.tiers")]],
  tabs: [
    { id: "items", icon: "netherite_sword", label: "x.mmoitems.tab.items", count: (s) => s.items.length, render: mioMain },
    { id: "forge", icon: "netherite_upgrade_smithing_template", label: "x.mmoitems.tab.forge", render: mioForge },
  ],
  actions: {
    type: (el, s) => { s.type = el.dataset.xArg; X.render(); },
    select: (el, s) => { s.sel = s.sel === el.dataset.xArg ? null : el.dataset.xArg; X.render(); if (s.sel) mioLoad(s, s.sel); },
    forge: (el, s) => mioGo(s, el.dataset.xArg || s.sel),
    create: (el, s) => mioCreate(s),
    clone: (el, s) => mioClone(s, mioSel(s)),
    give: (el, s) => mioGive(s, mioSel(s)),
    delete: async (el, s) => {
      const it = mioSel(s); if (!it) return;
      if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(it.name) }), text: t("x.mmoitems.deleteText") })) return;
      await X.post(mioId, `delete/${mioPath(it)}`);
      s.items = s.items.filter((x) => x !== it); delete s.full[s.sel]; delete s.drafts[s.sel]; s.sel = null; mioCount(s);
      toast(t("x.mmoitems.deleted", { name: it.name })); X.render();
    },
    /* la forge */
    tier: (el, s) => { mioDraft(s).tier = el.dataset.xArg; X.swap("mio-tiers", mioTiers(s)); mioTouch(s); },
    mats: (el, s) => { s.matOpen = !s.matOpen; X.swap("mio-mats", mioMats(s)); },
    mat: (el, s) => { mioDraft(s).material = el.dataset.xArg; s.matOpen = false; X.swap("mio-mats", mioMats(s)); mioTouch(s); },
    addStat: (el, s) => {
      const f = mioFull(s), st = f.stats.find((x) => x.path === el.dataset.xArg);
      mioDraft(s).stats[st.path] = st.kind === "bool" ? true : st.value ?? 1; mioStats(s);
      const inp = document.querySelector(`.mio-stat input[data-path="${CSS.escape(st.path)}"]`); if (inp && inp.type === "number") { inp.focus(); inp.select(); }
    },
    delStat: (el, s) => { mioDraft(s).stats[el.dataset.xArg] = null; mioStats(s); },
    undo: async (el, s) => {
      if (!await X.confirm({ title: t("x.mmoitems.undoTitle"), text: t("x.mmoitems.undoText"), ok: t("x.mmoitems.undo"), icon: "clock" })) return;
      delete s.drafts[s.sel]; X.render();
    },
    save: (el, s) => mioSave(s),
  },
  inputs: {
    search: (v, el, s) => { s.q = v.trim().toLowerCase(); X.swap("mio-grid", mioGrid(s)); },
    name: (v, el, s) => { mioDraft(s).name = v; mioTouch(s); },
    lore: (v, el, s) => { mioDraft(s).lore = v; mioTouch(s); },
    stat: (v, el, s) => { const d = mioDraft(s); if (el.type === "checkbox") { d.stats[el.dataset.path] = v; } else { if (v === "" || !isFinite(Number(v))) return; d.stats[el.dataset.path] = Number(v); } mioTouch(s); },
    statSearch: (v, el, s) => { s.sq = v.trim().toLowerCase(); X.swap("mio-more", mioMore(s)); },
    matSearch: (v, el) => { document.querySelector(".mio-matgrid").innerHTML = mioMatGrid(v); },
  },
  demo: mioDemo,
});

/* =====================================================================================================================
   onglet Armurerie
   ===================================================================================================================== */
function mioCount(s) { for (const ty of s.types) ty.count = s.items.filter((it) => it.type === ty.id).length; }
function mioMain(s) {
  const sel = mioSel(s);
  if (sel && !s.full[s.sel]) setTimeout(() => mioLoad(s, s.sel), 0);
  const chips = [["*", "compass", t("x.all"), s.items.length], ...s.types.filter((x) => x.count).map((x) => [x.id, x.icon, x.name, x.count])];
  return `<div class="npc-top"><p class="dim mm-lead">${t("x.mmoitems.itemsLead")}</p><div class="npc-tools">${X.search("search", s.q, t("x.mmoitems.search"))}${X.btn(t("x.mmoitems.new"), "create", { kind: "primary", icon: "netherite_upgrade_smithing_template" })}</div></div>
  <div class="npc-worlds mio-types">${chips.map(([id, icon, name, n]) => `<button class="npc-world ${id === s.type ? "on" : ""}" data-x-act="type" data-x-arg="${esc(id)}">${itemIcon(icon)}<span>${esc(name)}</span><em>${n}</em></button>`).join("")}</div>
  <div class="x-split wide">
    ${X.card(t("x.mmoitems.armory"), mioGrid(s), { icon: "netherite_sword", part: "mio-grid", cls: "mm-grid-card" })}
    ${sel ? mioDetail(s, sel) : mioIdle(s)}
  </div>`;
}
function mioGrid(s) {
  const list = mioShown(s);
  if (!list.length) return X.empty(s.items.length ? "x.noMatch" : "x.mmoitems.none", "netherite_sword");
  return `<div class="mm-inv">${list.map((it) => { const key = mioKey(it), c = mioColor(s, it);
    return `<div class="mm-cell ${key === s.sel ? "on" : ""}">${X.slot({ icon: it.material, r: c, on: key === s.sel, arg: key, title: `${it.name} (${it.type} ${it.id})`, badge: mioDirty(s, key) ? "!" : "" })}<span style="--l:${c}">${esc(it.name)}</span></div>`; }).join("")}</div>`;
}
function mioIdle(s) {
  return `<aside class="card x-detail" style="--r:${MIO_COL}"><div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("netherite_sword")}</div>
    <h2>${t("x.mmoitems.armory")}</h2><p class="x-detail-sub">${t(s.items.length ? "x.mmoitems.idle" : "x.mmoitems.none")}</p>
    <div class="x-detail-act">${X.btn(t("x.mmoitems.new"), "create", { kind: "primary", icon: "netherite_upgrade_smithing_template" })}</div></aside>`;
}
/** L'infobulle comme en jeu : celle que fabrique MMOItems (f.tip) quand on l'a, sinon le nom et la description du fichier. */
function mioTip(f, d) {
  const tip = f.tip, name = d ? d.name : f.raw;
  const lore = tip && !(d && d.lore !== f.lore.join("\n")) ? tip.lore : (d ? d.lore.split("\n") : f.lore);
  return `<div class="mio-tip"><b>${mmColor((d && d.name === f.raw && tip ? tip.name : name) || f.id)}</b>${(lore || []).map((l) => `<div>${mmColor(l) || "&nbsp;"}</div>`).join("")}</div>`;
}
const mioValue = (st) => (st.kind === "bool" ? t("x.mmoitems.yes") : st.text ? esc(st.text) : mioNum(st.value));
function mioDetail(s, it) {
  const f = s.full[s.sel], set = f ? f.stats.filter((st) => st.value != null && st.value !== false || st.text) : [];
  const tier = it.tier && s.tiers.find((x) => x.id === it.tier);
  return X.detail({
    icon: it.material, r: mioColor(s, it), title: it.name, sub: `<span class="mono">${esc(it.type)} ${esc(it.id)}</span>`,
    tags: [X.tag(esc(mioTypeName(s, it.type)), "ether"), tier ? `<span class="x-pill mio-tier" style="--t:${mioColor(s, it)}">${esc(tier.name || tier.id)}</span>` : ""].filter(Boolean),
    // l'infobulle dit déjà tout ; la liste ne sert qu'aux objets que MMOItems n'a pas su fabriquer
    stats: f && !f.tip ? set.map((st) => [esc(st.name), `<span class="mono">${mioValue(st)}</span>`, st.icon]) : [],
    body: f ? mioTip(f) : `<p class="dim">…</p>`,
    actions: `${X.btn(t("x.mmoitems.edit"), "forge", { kind: "primary", icon: "netherite_upgrade_smithing_template", arg: s.sel })}${X.btn(t("x.give"), "give", { icon: "bundle" })}
      ${X.btn(t("x.mmoitems.clone"), "clone", { icon: "slime_ball" })}${X.live("shopkeepers") && X.can("shopkeepers") ? `<a class="btn" href="${X.href("shopkeepers", "trades")}">${itemIcon("emerald", "x-bi")}${t("x.mmoitems.sell")}</a>` : ""}
      ${X.btn(t("x.delete"), "delete", { kind: "danger", icon: "tnt" })}`,
  });
}

/* =====================================================================================================================
   onglet Forge
   ===================================================================================================================== */
const mioFull = (s) => s.full[s.sel];
/** Ce qu'on est en train de changer (créé à la lecture de l'objet). */
function mioDraft(s, key = s.sel) {
  const f = s.full[key]; if (!f) return null;
  return (s.drafts[key] = s.drafts[key] || { name: f.raw, material: f.material, tier: f.tier || "", lore: f.lore.join("\n"), stats: {} });
}
/** Seulement ce qui change, comme l'attend le plugin. */
function mioChanges(s, key = s.sel) {
  const f = s.full[key], d = s.drafts[key], out = {};
  if (!f || !d) return out;
  if (d.name !== f.raw) out.name = d.name;
  if (d.material !== f.material) out.material = d.material;
  if (d.tier !== (f.tier || "")) out.tier = d.tier;
  if (d.lore !== f.lore.join("\n")) out.lore = d.lore ? d.lore.split("\n") : [];
  const stats = {};
  for (const [p, v] of Object.entries(d.stats)) {
    const st = f.stats.find((x) => x.path === p), old = st ? (st.kind === "bool" ? st.value || null : st.value) : null, now = v === false ? null : v;
    if (now !== old || (st && st.text)) stats[p] = now;
  }
  if (Object.keys(stats).length) out.stats = stats;
  return out;
}
const mioDirty = (s, key = s.sel) => Object.keys(mioChanges(s, key)).length > 0;
async function mioLoad(s, key) {
  const it = mioOf(s, key); if (!it || s.full[key]) return;
  try { const f = await X.get(mioId, `item/${mioPath(it)}`); if (f) s.full[key] = f; }
  catch (er) { X.fail(mioId, er); if (String(er.message) === "missing") { s.items = s.items.filter((x) => x !== it); s.sel = null; } }
  if (X.cur().id === mioId) X.render();
}
function mioGo(s, key) {
  const it = mioOf(s, key); if (!it) return;
  s.sel = key; s.matOpen = false; s.sq = "";
  if (!mioDirty(s, key)) { delete s.full[key]; delete s.drafts[key]; }
  const to = X.href(mioId, "forge", it.type, it.id);
  if (location.hash === to) X.render(); else location.hash = to;
}
function mioForge(s, rest) {
  if (rest[0] && rest[1] && mioOf(s, `${rest[0]}.${rest[1]}`)) s.sel = `${rest[0]}.${rest[1]}`;
  const it = mioSel(s);
  if (!it) return `<section class="card x-card"><div class="sk-first">${itemIcon("netherite_upgrade_smithing_template")}<h4>${t("x.mmoitems.forgeEmpty")}</h4><p>${t("x.mmoitems.forgeEmptyText")}</p>
    <p><a class="btn" href="${X.href(mioId, "items")}">${itemIcon("netherite_sword", "x-bi")}${t("x.mmoitems.armory")}</a> ${X.btn(t("x.mmoitems.new"), "create", { kind: "primary", icon: "netherite_upgrade_smithing_template" })}</p></div></section>`;
  const f = mioFull(s);
  if (!f) { setTimeout(() => mioLoad(s, s.sel), 0); return X.loading(); }
  const d = mioDraft(s);
  return `<div class="x-split wide mio-forge"><div class="npc-left">
      ${X.card(t("x.mmoitems.identity"), `<div class="x-form mio-id">
          <div class="x-field mio-mat" data-x-part="mio-mats">${mioMats(s)}</div>
          <label class="x-field wide"><span>${t("x.mmoitems.name")}</span>${X.ink ? X.ink("legacy") : ""}<input class="input" data-x-input="name" data-x-colors="legacy" value="${esc(d.name)}" maxlength="100" autocomplete="off" spellcheck="false"></label>
          <div class="x-field wide"><span>${t("x.mmoitems.tier")}</span><div class="mio-tiers" data-x-part="mio-tiers">${mioTiers(s)}</div></div>
          <label class="x-field wide"><span>${t("x.mmoitems.lore")}</span>${X.ink ? X.ink("legacy") : ""}<textarea class="input" data-x-input="lore" data-x-colors="legacy" rows="4" spellcheck="false" placeholder="&amp;7Forged in the frozen peaks.">${esc(d.lore)}</textarea><small>${t("x.mmoitems.loreHint")}</small></label>
        </div>`, { icon: "name_tag" })}
      ${X.card(t("x.mmoitems.stats"), mioStatList(s), { icon: "diamond_sword", part: "mio-stats" })}
      ${X.card(t("x.mmoitems.addStat"), mioMore(s), { icon: "enchanted_book", part: "mio-more", tools: X.search("statSearch", s.sq, t("x.mmoitems.statSearch")) })}
      ${f.hidden ? `<p class="dim mio-hidden">${t("x.mmoitems.hidden", { n: f.hidden })}</p>` : ""}
    </div><div class="x-side mio-side" data-x-part="mio-side">${mioSide(s)}</div></div>`;
}
function mioMatGrid(q) { return searchItems(q).slice(0, 80).map((id) => `<button type="button" class="x-slot" data-x-act="mat" data-x-arg="${esc(id)}" title="${esc(niceName(id))}">${itemIcon(id)}</button>`).join("") || `<p class="dim">${t("x.noMatch")}</p>`; }
function mioMats(s) {
  const d = mioDraft(s);
  return `<span>${t("x.mmoitems.material")}</span><button type="button" class="mio-matb ${s.matOpen ? "on" : ""}" data-x-act="mats">${itemIcon(d.material)}<b>${esc(niceName(d.material))}</b><em>${t(s.matOpen ? "x.mmoitems.matClose" : "x.mmoitems.matOpen")}</em></button>
    ${s.matOpen ? `<div class="mio-matbox"><input class="input" data-x-input="matSearch" placeholder="${esc(t("x.mmoitems.matSearch"))}" autocomplete="off" spellcheck="false"><div class="mio-matgrid">${mioMatGrid("")}</div></div>` : ""}`;
}
function mioTiers(s) {
  const d = mioDraft(s);
  return [["", t("x.none"), "#8d8993"], ...s.tiers.map((x) => [x.id, x.name || x.id, mioTierColor(s, x.id)])].map(([id, name, c]) =>
    `<button type="button" class="mio-tb ${id === d.tier ? "on" : ""}" data-x-act="tier" data-x-arg="${esc(id)}" style="--t:${c}"><i></i>${esc(name)}</button>`).join("");
}
/** La valeur d'une statistique : celle qu'on vient de changer, sinon celle de l'objet. */
const mioNow = (s, st) => { const d = mioDraft(s); return st.path in d.stats ? d.stats[st.path] : st.value; };
const mioIsOn = (s, st) => { const v = mioNow(s, st), d = mioDraft(s); return (v != null && v !== false) || (st.text && !(st.path in d.stats)); };
function mioStatList(s) {
  const f = mioFull(s), list = f.stats.filter((st) => mioIsOn(s, st) || (st.kind === "bool" && mioDraft(s).stats[st.path] === false));
  if (!list.length) return X.empty("x.mmoitems.noStats", "diamond_sword");
  return `<div class="mio-stats">${list.map((st) => { const v = mioNow(s, st), text = st.text && !(st.path in mioDraft(s).stats);
    return `<div class="mio-stat">${itemIcon(st.icon)}<span><b>${esc(st.name)}</b>${st.random ? `<small>${t("x.mmoitems.random")}</small>` : text ? `<small>${t("x.mmoitems.written", { text: esc(st.text) })}</small>` : ""}</span>
      ${st.kind === "bool" ? `<span class="switch"><input type="checkbox" data-x-input="stat" data-path="${esc(st.path)}"${v ? " checked" : ""}><span></span></span>` : `<input class="input" type="number" step="any" data-x-input="stat" data-path="${esc(st.path)}" value="${v == null ? "" : mioNum(v)}"${text ? ` placeholder="${esc(st.text)}"` : ""}>`}
      <button class="npc-ic del" data-x-act="delStat" data-x-arg="${esc(st.path)}" title="${esc(t("x.remove"))}">×</button></div>`; }).join("")}</div>`;
}
function mioMore(s) {
  const f = mioFull(s), list = f.stats.filter((st) => !mioIsOn(s, st) && (!s.sq || st.name.toLowerCase().includes(s.sq) || st.path.includes(s.sq)));
  if (!list.length) return X.empty("x.noMatch", "enchanted_book");
  return `<div class="mio-more">${list.slice(0, 60).map((st) => `<button class="mio-add" data-x-act="addStat" data-x-arg="${esc(st.path)}">${itemIcon(st.icon)}<span>${esc(st.name)}</span><i class="sk-add"></i></button>`).join("")}</div>
    ${list.length > 60 ? `<p class="dim npc-note">${t("x.mmoitems.moreSearch", { n: list.length - 60 })}</p>` : ""}`;
}
function mioStats(s) { X.swap("mio-stats", mioStatList(s)); X.swap("mio-more", mioMore(s)); mioTouch(s); }
/** La colonne de droite : l'objet et son infobulle, à jour pendant qu'on écrit, et les boutons pour enregistrer. */
function mioSide(s) {
  const f = mioFull(s), d = mioDraft(s), dirty = mioDirty(s), it = mioSel(s);
  const plain = d.name.replace(/&#[0-9a-f]{6}|&[0-9a-fk-or]|<[^<>]{1,80}>/gi, "").trim() || f.id;
  return X.detail({
    icon: d.material, r: d.tier ? mioTierColor(s, d.tier) : MIO_COL, title: plain, sub: `<span class="mono">${esc(f.type)} ${esc(f.id)}</span>`,
    body: `${mioTip(f, d)}<p class="dim mio-note">${t(dirty ? "x.mmoitems.tipAfter" : "x.mmoitems.tipNow")}</p>`,
    actions: dirty ? `${X.btn(t("x.mmoitems.undo"), "undo", { kind: "ghost" })}${X.btn(t("x.save"), "save", { kind: "primary", icon: "netherite_upgrade_smithing_template" })}`
      : `${X.btn(t("x.give"), "give", { kind: "primary", icon: "bundle" })}<a class="btn" href="${X.href(mioId, "items")}">${t("x.mmoitems.armory")}</a>`,
  }).replace('class="card x-detail"', `class="card x-detail ${it ? "x-still" : ""}"`);
}
function mioTouch(s) { X.swap("mio-side", mioSide(s)); }

async function mioSave(s) {
  const it = mioSel(s), body = mioChanges(s);
  if (!it || !Object.keys(body).length) return;
  if (body.lore && (body.lore.length > 40 || body.lore.some((l) => l.length > 200))) { toast(t("x.mmoitems.err.lore"), true); return; }
  if (body.lore) while (body.lore.length && !body.lore[body.lore.length - 1].trim()) body.lore.pop();
  const f = await X.post(mioId, `save/${mioPath(it)}`, body);
  mioMerge(s, f); delete s.drafts[mioKey(f)];
  toast(t("x.mmoitems.saved", { name: f.name })); X.render();
}
/** Un objet renvoyé par le serveur remplace l'ancien dans la liste. */
function mioMerge(s, f) {
  const key = mioKey(f), row = { type: f.type, id: f.id, name: f.name, material: f.material, tier: f.tier }, i = s.items.findIndex((x) => mioKey(x) === key);
  if (i >= 0) s.items[i] = row; else s.items.push(row);
  s.full[key] = f; mioCount(s);
  return key;
}

/* ---------- fenêtres ---------- */
const mioId_ = (name) => name.replace(/&#[0-9a-f]{6}|&[0-9a-fk-or]|<[^<>]{1,80}>/gi, "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 48);
const mioTaken = (s, type, id) => s.items.some((x) => x.type === type && x.id === id);
async function mioCreate(s) {
  const type = s.type !== "*" ? s.type : (s.types.find((x) => x.count) || s.types[0] || {}).id;
  const p = X.dialog({
    title: t("x.mmoitems.newTitle"), lead: t("x.mmoitems.newLead"), icon: "netherite_upgrade_smithing_template", color: MIO_COL, wide: true, ok: t("x.create"),
    body: `${X.f.text("name", t("x.mmoitems.name"), "", { colors: "legacy", ph: "&6Ember Blade", max: 100, wide: true })}
      ${X.f.select("type", t("x.mmoitems.type"), type, s.types.map((x) => [x.id, x.name]))}${X.f.text("id", t("x.mmoitems.id"), "", { ph: "EMBER_BLADE", max: 48, mono: true, hint: t("x.mmoitems.idHint") })}
      <label class="x-field wide"><span>${t("x.mmoitems.material")}</span><span class="mm-mat"><i>${itemIcon("iron_sword")}</i><input class="input mono" name="material" value="iron_sword" maxlength="64" autocomplete="off" spellcheck="false"></span><small>${t("x.mmoitems.materialHint")}</small></label>`,
    check: (v) => (!/^[A-Z0-9_]{1,48}$/.test(v.id.toUpperCase()) ? t("x.err.name") : mioTaken(s, v.type, v.id.toUpperCase()) ? t("x.err.exists") : !/^[a-z0-9_:]{1,64}$/i.test(v.material) ? t("x.mmoitems.err.item") : null),
  });
  const form = document.getElementById("x-dialog"), name = form.querySelector('[name="name"]'), id = form.querySelector('[name="id"]'), mat = form.querySelector('[name="material"]'), ty = form.querySelector('[name="type"]');
  let own = false, ownMat = false;
  name.addEventListener("input", () => { if (!own) id.value = mioId_(name.value); });
  id.addEventListener("input", () => { own = !!id.value; });
  const paint = () => { const m = mat.value.trim().toLowerCase().replace(/^minecraft:/, ""); form.querySelector(".mm-mat i").innerHTML = itemIcon(texUrl(m) ? m : "barrier"); };
  const byType = () => { const x = s.types.find((z) => z.id === ty.value); if (!ownMat && x) { mat.value = x.icon; paint(); } };
  mat.addEventListener("input", () => { ownMat = true; paint(); });
  ty.addEventListener("change", byType); byType();
  const v = await p;
  if (!v) return;
  const f = await X.post(mioId, "create", { type: v.type, id: v.id.toUpperCase(), name: v.name, material: v.material.toLowerCase() });
  const key = mioMerge(s, f);
  toast(t("x.mmoitems.created", { name: f.name })); s.sel = key;
  location.hash = X.href(mioId, "forge", f.type, f.id); // un objet neuf va droit à la forge
}
async function mioClone(s, it) {
  if (!it) return;
  const v = await X.dialog({
    title: t("x.mmoitems.cloneTitle", { name: esc(it.name) }), lead: t("x.mmoitems.cloneLead"), icon: "slime_ball", color: MIO_COL, ok: t("x.mmoitems.clone"),
    body: X.f.text("id", t("x.mmoitems.id"), `${it.id}_2`, { max: 48, mono: true, wide: true, hint: t("x.mmoitems.idHint") }),
    check: (v) => (!/^[A-Z0-9_]{1,48}$/.test(v.id.toUpperCase()) ? t("x.err.name") : mioTaken(s, it.type, v.id.toUpperCase()) ? t("x.err.exists") : null),
  });
  if (!v) return;
  const f = await X.post(mioId, `clone/${mioPath(it)}`, { id: v.id.toUpperCase() });
  s.sel = mioMerge(s, f); toast(t("x.mmoitems.cloned", { name: it.name })); X.render();
}
async function mioGive(s, it) {
  if (!it) return;
  const v = await X.dialog({
    title: t("x.mmoitems.giveTitle", { name: esc(it.name) }), icon: it.material, color: mioColor(s, it), ok: t("x.give"),
    body: `${X.f.player("player", t("x.player"), api.me.inGame ? api.me.name : NAMES[0] || "")}${X.f.num("amount", t("x.amount"), 1, { min: 1, max: 64 })}`,
    check: (v) => (!/^[A-Za-z0-9_]{1,16}$/.test(v.player) ? t("x.err.player") : !(v.amount >= 1 && v.amount <= 64) ? t("x.err.number") : null),
  });
  if (!v) return;
  await X.post(mioId, `give/${mioPath(it)}`, v);
  toast(t("x.mmoitems.given", { n: v.amount, name: it.name, player: v.player }));
}

/* =====================================================================================================================
   maquette (sans plugin) : se comporte comme MMOItemsPage.java
   ===================================================================================================================== */
let mioStore = null;
const MIO_STATS = [["attack-damage", "Attack Damage", "number", "iron_sword"], ["attack-speed", "Attack Speed", "number", "feather"], ["critical-strike-chance", "Critical Strike Chance", "number", "spectral_arrow"],
  ["critical-strike-power", "Critical Strike Power", "number", "blaze_powder"], ["range", "Range", "number", "spyglass"], ["armor", "Armor", "number", "golden_chestplate"], ["armor-toughness", "Armor Toughness", "number", "diamond_chestplate"],
  ["max-health", "Max Health", "number", "golden_apple"], ["health-regeneration", "Health Regeneration", "number", "bread"], ["max-mana", "Max Mana", "number", "lapis_lazuli"], ["movement-speed", "Movement Speed", "number", "leather_boots"],
  ["lifesteal", "Lifesteal", "number", "redstone"], ["knockback-resistance", "Knockback Resistance", "number", "chainmail_chestplate"], ["pve-damage", "PvE Damage", "number", "zombie_spawn_egg"], ["undead-damage", "Undead Damage", "number", "bone"],
  ["required-level", "Required Level", "number", "experience_bottle"], ["max-durability", "Maximum Durability", "number", "shears"], ["restore-health", "Restore Health", "number", "potion"], ["arrow-velocity", "Arrow Velocity", "number", "arrow"],
  ["unbreakable", "Unbreakable", "bool", "obsidian"], ["two-handed", "Two Handed", "bool", "iron_ingot"], ["disable-crafting", "Disable Crafting", "bool", "crafting_table"], ["disable-enchanting", "Disable Enchanting", "bool", "enchanting_table"]];
const MIO_TIERS = [["COMMON", "&7Common"], ["UNCOMMON", "&aUncommon"], ["RARE", "&9Rare"], ["EPIC", "&5Epic"], ["LEGENDARY", "&6Legendary"], ["MYTHICAL", "&dMythical"]];
const MIO_TYPES = [["ACCESSORY", "Accessory", "gold_nugget"], ["ARMOR", "Armor", "golden_chestplate"], ["BOW", "Bow", "bow"], ["CATALYST", "Catalyst", "blaze_powder"], ["CONSUMABLE", "Consumable", "golden_apple"], ["DAGGER", "Dagger", "iron_sword"],
  ["GEM_STONE", "Gem Stone", "emerald"], ["HAMMER", "Hammer", "iron_axe"], ["MATERIAL", "Material", "iron_ingot"], ["STAFF", "Staff", "diamond_hoe"], ["SWORD", "Sword", "iron_sword"], ["TOOL", "Tool", "fishing_rod"]];
/** Les objets de la maquette (aussi proposés dans l'établi de la page Shopkeepers et dans la fenêtre « Donner »). */
function mioDemoItems() {
  if (mioStore) return mioStore;
  const I = (type, id, raw, material, tier, lore, stats) => ({ type, id, raw, name: npcPlain(raw), material, tier, lore, stats });
  mioStore = [
    I("SWORD", "CUTLASS", "&fCaptain's Cutlass", "iron_sword", "COMMON", ["&7It has boarded a hundred ships."], { "attack-damage": 7, "attack-speed": 1.8 }),
    I("SWORD", "EMBER_BLADE", "&6Ember Blade", "golden_sword", "RARE", ["&7Still warm from the forge", "&7of the first blacksmith."], { "attack-damage": 11, "attack-speed": 1.6, "critical-strike-chance": 12, "required-level": 15 }),
    I("SWORD", "KINGS_GUARD", "&5King's Guard", "netherite_sword", "LEGENDARY", ["&7Sworn to protect, forged to last."], { "attack-damage": 17, "attack-speed": 1.5, "critical-strike-chance": 18, "critical-strike-power": 40, lifesteal: 4, "required-level": 40, unbreakable: true }),
    I("SWORD", "FROST_EDGE", "&bFrost Edge", "diamond_sword", "EPIC", ["&7Cold enough to burn."], { "attack-damage": 13, "attack-speed": 1.6, "undead-damage": 25, "required-level": 28 }),
    I("DAGGER", "NIGHT_FANG", "&8Night Fang", "stone_sword", "UNCOMMON", ["&7Quick, quiet, gone."], { "attack-damage": 5, "attack-speed": 2.4, "critical-strike-chance": 22 }),
    I("HAMMER", "THUNDER_MAUL", "&eThunder Maul", "mace", "EPIC", ["&7You hear it before you see it."], { "attack-damage": 19, "attack-speed": .8, "two-handed": true, "required-level": 32 }),
    I("BOW", "WIND_BOW", "&aWind Bow", "bow", "RARE", ["&7The arrow leaves before you let go."], { "attack-damage": 9, "arrow-velocity": 1.4, "movement-speed": .02 }),
    I("STAFF", "ASTRAL_STAFF", "&dAstral Staff", "blaze_rod", "LEGENDARY", ["&7A star fell. Someone kept it."], { "attack-damage": 8, range: 12, "max-mana": 60, "required-level": 35 }),
    I("CATALYST", "MOON_ORB", "&9Moon Orb", "ender_eye", "EPIC", ["&7It wanes when you're tired."], { "max-mana": 40, "health-regeneration": 2 }),
    I("ARMOR", "WARDEN_PLATE", "&3Warden Plate", "netherite_chestplate", "EPIC", ["&7It listens."], { armor: 9, "armor-toughness": 3, "max-health": 8, "knockback-resistance": .15 }),
    I("ARMOR", "SCOUT_BOOTS", "&aScout Boots", "leather_boots", "UNCOMMON", ["&7Made for leaving early."], { armor: 2, "movement-speed": .03 }),
    I("ARMOR", "SUN_HELM", "&6Sun Helm", "golden_helmet", "RARE", ["&7Bright on purpose."], { armor: 3, "max-health": 4 }),
    I("ACCESSORY", "LUCKY_RING", "&eLucky Ring", "gold_nugget", "RARE", ["&7Wear it before opening a crate."], { "critical-strike-chance": 5, "max-health": 2 }),
    I("CONSUMABLE", "MOON_TONIC", "&bMoon Tonic", "potion", "UNCOMMON", ["&7Tastes like midnight."], { "restore-health": 8 }),
    I("CONSUMABLE", "TRAVEL_BREAD", "&fTravel Bread", "bread", "COMMON", [], { "restore-health": 3 }),
    I("GEM_STONE", "VOID_GEM", "&5Void Gem", "amethyst_shard", "EPIC", ["&7Socket it into a weapon."], { "attack-damage": 3, "critical-strike-power": 15 }),
    I("GEM_STONE", "LIFE_GEM", "&aLife Gem", "emerald", "RARE", ["&7Socket it into armor."], { "max-health": 6 }),
    I("MATERIAL", "STAR_IRON", "&fStar Iron", "iron_ingot", "UNCOMMON", ["&7Used by the best smiths."], {}),
    I("TOOL", "GOLDEN_PICK", "&6Prospector's Pick", "golden_pickaxe", "RARE", ["&7Finds what you weren't looking for."], { "max-durability": 900 }),
  ];
  return mioStore;
}
function mioDemoBrief(it) { return { type: it.type, id: it.id, name: it.name, material: it.material, tier: it.tier }; }
function mioDemoFull(it) {
  const tier = MIO_TIERS.find((x) => x[0] === it.tier), line = (p) => MIO_STATS.find((x) => x[0] === p);
  const lines = Object.entries(it.stats).filter(([p, v]) => v && p !== "unbreakable").map(([p, v]) => (p === "required-level" ? `&eRequires Level ${v}` : line(p)[2] === "bool" ? `&7${line(p)[1]}` : `&7${line(p)[1]}: &a+${mioNum(v)}`));
  return { ...mioDemoBrief(it), raw: it.raw, lore: it.lore, hidden: it.type === "STAFF" ? 2 : 0, preview: null,
    stats: MIO_STATS.map(([path, name, kind, icon]) => ({ path, name, kind, icon, value: path in it.stats ? it.stats[path] : null })),
    tip: { name: it.raw, lore: [`&8${(MIO_TYPES.find((x) => x[0] === it.type) || [])[1] || it.type}`, "", ...lines, ...(lines.length ? [""] : []), ...it.lore, ...(tier ? ["", `${tier[1].slice(0, 2)}&l${tier[1].slice(2).toUpperCase()}`] : [])] } };
}
function mioDemo(method, path, body) {
  const db = mioDemoItems(), seg = path.split("/").map(decodeURIComponent);
  if (method === "GET") {
    if (path === "items") return { items: db.map(mioDemoBrief), types: MIO_TYPES.map(([id, name, icon]) => ({ id, name, icon, count: db.filter((x) => x.type === id).length })), tiers: MIO_TIERS.map(([id, raw]) => ({ id, name: raw.slice(2), raw })) };
    const it = seg[0] === "item" && db.find((x) => x.type === seg[1] && x.id === seg[2]);
    if (!it) throw new Error("missing");
    return mioDemoFull(it);
  }
  if (seg[0] === "create") { const it = { type: body.type, id: body.id, raw: body.name, name: npcPlain(body.name) || body.id, material: body.material, tier: null, lore: [], stats: {} }; db.push(it); return mioDemoFull(it); }
  const it = db.find((x) => x.type === seg[1] && x.id === seg[2]);
  if (!it) throw new Error("missing");
  switch (seg[0]) {
    case "save":
      if ("name" in body) { it.raw = body.name; it.name = npcPlain(body.name) || it.id; }
      if ("material" in body) it.material = body.material;
      if ("tier" in body) it.tier = body.tier || null;
      if ("lore" in body) it.lore = body.lore;
      for (const [p, v] of Object.entries(body.stats || {})) { if (v == null) delete it.stats[p]; else it.stats[p] = v; }
      return mioDemoFull(it);
    case "clone": { const c = { ...structuredClone(it), id: body.id }; db.push(c); return mioDemoFull(c); }
    case "delete": db.splice(db.indexOf(it), 1); return { ok: true };
    case "give": return { ok: true };
    default: return undefined;
  }
}
