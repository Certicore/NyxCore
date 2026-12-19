/* NyxCore — page Shopkeepers (1.4, voir x/x.js). Demande d'un acheteur : « ne plus se connecter en jeu pour régler les
   échanges, tout gérer dans une seule interface ».
   Onglet Marchands : un étal par marchand (auvent en laine, comptoir en planches, ce qu'il vend posé dessus) et sa fiche.
   Onglet Échanges : l'établi. À gauche les échanges du marchand comme dans la fenêtre du jeu (prix + prix → objet), à droite
   les objets : ceux du jeu, ceux de MMOItems, MythicMobs et Oraxen, ou celui qu'on tient en main. On clique une case puis un
   objet (ou on le glisse dessus), on règle la quantité sous la case, on enregistre. Rien ne part avant « Enregistrer » ; les
   changements pas encore enregistrés restent là tant que l'onglet du navigateur est ouvert (s.drafts).
   Onglet Carte : tous les marchands d'un monde en 3D. API : ShopkeepersPage.java.
   Les grilles d'œufs, les champs de position et la carte viennent de x/citizens.js (chargé avant). */
"use strict";

const skId = "shopkeepers";
const SK_COL = "#10b981";
/** État : ouvert, ouvert mais pas apparu (tronçon déchargé), fermé. */
const SK_STATE = { on: "#54d35c", wait: "#f5c74b", off: "#8d8993" };
/** D'où vient un objet vendu : couleur de sa case et icône de son onglet. */
const SK_SRC = { mmoitems: { name: "MMOItems", color: "#f59e0b", icon: "netherite_sword" }, mythic: { name: "MythicMobs", color: "#ef4444", img: "mythicmobs" }, oraxen: { name: "Oraxen", color: "#22d3ee", img: "oraxen" } };
const SK_ONE = /_(sword|axe|pickaxe|shovel|hoe|spear|helmet|chestplate|leggings|boots|horse_armor|bed|boat|raft|minecart|shulker_box|harness|bucket|bundle|stew|soup)$|^(bow|crossbow|trident|mace|shield|elytra|fishing_rod|shears|flint_and_steel|brush|spyglass|totem_of_undying|saddle|minecart|shulker_box|bundle|goat_horn|potion|splash_potion|lingering_potion|enchanted_book|writable_book|carrot_on_a_stick|warped_fungus_on_a_stick|music_disc_.+)$/;
const SK_16 = /^(ender_pearl|snowball|egg|bucket|armor_stand|written_book|honey_bottle)$|_(sign|banner)$/;
const skStack = (id) => (SK_ONE.test(id) ? 1 : SK_16.test(id) ? 16 : 64);

const skOf = (s, id) => (s.list || []).find((n) => n.id === Number(id)) || null;
const skSel = (s) => skOf(s, s.sel);
const skState = (n) => (!n.open ? "off" : n.spawned ? "on" : "wait");
const skTitle = (n) => n.plain || t("x.shopkeepers.unnamed", { id: n.id });
const skName = (n) => (n.plain && typeof dhText === "function" ? dhText(n.name, { player: api.me.name }, { mini: true }) : esc(skTitle(n)));
const skLook = (type) => ({ sign: "oak_sign", hanging_sign: "oak_hanging_sign", end_crystal: "end_crystal", citizen: "name_tag" })[type] || npcEgg(type);
const skAt = (n) => (n.at ? n.at.map((v) => Math.floor(v)).join(" ") : "—");
const skInGame = () => api.mode !== "live" || api.me.inGame;
const skShown = (s) => (s.list || []).filter((n) => (s.world === "*" || n.world === s.world)
  && (!s.q || skTitle(n).toLowerCase().includes(s.q) || String(n.id) === s.q || n.type.includes(s.q) || (n.owner || "").toLowerCase().includes(s.q)
    || (n.sells || []).some((it) => it && skItemName(it).toLowerCase().includes(s.q))));

/* ---------- objets ---------- */
const skSource = (it) => (it.custom ? it.custom.slice(0, it.custom.indexOf(":")) : "");
const skItemName = (it) => it.name || niceName(it.id);
function skItemColor(it) {
  if (!it) return "";
  const src = SK_SRC[skSource(it)];
  return src ? src.color : it.enchanted ? "#a78bfa" : it.special ? "#f5c74b" : "#6b6772";
}
const skTip = (it) => [skItemName(it), it.custom ? it.custom.replace(":", " : ") : "", ...(it.lore || [])].filter(Boolean).join("\n");

X.def(skId, {
  name: "Shopkeepers", color: SK_COL, icon: "emerald", photo: "nuit-communaute",
  async load(s) {
    const [list, meta] = await Promise.all([X.get(skId, "shops"), X.get(skId, "meta")]);
    s.list = list; s.meta = meta; s.drafts = s.drafts || {};
    s.q = s.q || ""; s.world = s.world || "*"; s.src = s.src || "mc"; s.pq = s.pq || "";
    if (s.sel != null && !skSel(s)) s.sel = null;
    const worlds = meta.worlds.map((w) => w.name);
    if (!worlds.includes(s.mapWorld)) s.mapWorld = (list.find((n) => n.world) || {}).world || worlds[0];
  },
  kpis: (s) => [["villager_spawn_egg", s.list.length, t("x.shopkeepers.kpi.shops")],
    ["emerald", s.list.reduce((n, x) => n + x.trades, 0), t("x.shopkeepers.kpi.trades")],
    ["lantern", s.list.filter((n) => n.open).length, t("x.shopkeepers.kpi.open")],
    ["name_tag", s.list.filter((n) => !n.admin).length, t("x.shopkeepers.kpi.players")]],
  tabs: [
    { id: "shops", icon: "villager_spawn_egg", label: "x.shopkeepers.tab.shops", count: (s) => s.list.length, render: skMain },
    { id: "trades", icon: "emerald", label: "x.shopkeepers.tab.trades", load: async (s) => { s.items = await X.get(skId, "items"); }, render: skBench },
    { id: "map", icon: "filled_map", label: "x.shopkeepers.tab.map", render: skMapTab, after: (s) => skMapAfter(s) },
  ],
  actions: {
    world: (el, s) => { s.world = el.dataset.xArg; X.render(); },
    mapWorld: (el, s) => { s.mapWorld = el.dataset.xArg; X.render(); },
    select: (el, s) => { const id = Number(el.dataset.xArg); s.sel = s.sel === id ? null : id; X.render(); if (s.sel != null) skLoad(s, id); },
    open: (el, s) => { s.sel = Number(el.dataset.xArg); location.hash = X.href(skId, "shops"); skLoad(s, s.sel); },
    bench: (el, s) => skGo(s, Number(el.dataset.xArg) || s.sel),
    create: (el, s) => skCreate(s),
    rename: (el, s) => skRename(s, skSel(s)),
    look: (el, s) => skChangeLook(s, skSel(s)),
    move: (el, s) => skMove(s, skSel(s)),
    clone: (el, s) => skClone(s, skSel(s)),
    permission: (el, s) => skPermission(s, skSel(s)),
    teleport: async (el, s) => { const n = skSel(s); await X.post(skId, `teleport/${n.id}`); toast(t("x.shopkeepers.teleported", { name: skTitle(n) })); },
    editor: async (el, s) => { const n = skSel(s); await X.post(skId, `editor/${n.id}`); toast(t("x.shopkeepers.editorOpened")); },
    delete: async (el, s) => {
      const n = skSel(s); if (!n) return;
      if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(skTitle(n)) }), text: t(n.admin ? "x.shopkeepers.deleteText" : "x.shopkeepers.deletePlayer", { n: n.trades, owner: esc(n.owner || "") }) })) return;
      await X.post(skId, `delete/${n.id}`);
      s.list = s.list.filter((x) => x.id !== n.id); delete s.drafts[n.id]; s.sel = null;
      toast(t("x.shopkeepers.deleted", { name: skTitle(n) })); X.render();
    },
    pickType: (el) => X.defs.citizens.actions.pickType(el),
    /* l'établi */
    slot: (el, s) => { const d = skDraft(s); if (!d) return; s.at = s.at === el.dataset.xArg ? null : el.dataset.xArg; skPaint(s); },
    addRow: (el, s) => { const d = skDraft(s); d.rows.push({ a: null, b: null, r: null }); s.at = `${d.rows.length - 1}a`; skPaint(s); skShowRow(d.rows.length - 1); },
    rowUp: (el, s) => skRowMove(s, Number(el.dataset.xArg), -1),
    rowDown: (el, s) => skRowMove(s, Number(el.dataset.xArg), 1),
    rowCopy: (el, s) => { const d = skDraft(s), i = Number(el.dataset.xArg); d.rows.splice(i + 1, 0, structuredClone(d.rows[i])); s.at = null; skPaint(s); },
    rowDel: (el, s) => { const d = skDraft(s); d.rows.splice(Number(el.dataset.xArg), 1); s.at = null; skPaint(s); },
    clearSlot: (el, s) => { skPut(s, s.at, null); },
    step: (el, s) => { const [at, by] = el.dataset.xArg.split(","), x = skSlotOf(s, at); if (x) skAmount(s, at, (x.amount || 1) + Number(by)); skSyncAmount(s, at); },
    src: (el, s) => { s.src = el.dataset.xArg; X.swap("sk-pick", skPicker(s)); },
    pick: (el, s) => { if (!s.at) s.at = skNextEmpty(s); skPut(s, s.at, skPicked(s, el.dataset.xArg), true); },
    hand: (el, s) => { if (!s.at) s.at = skNextEmpty(s); skPut(s, s.at, { src: { hand: true }, hand: true, item: { id: "bundle", name: t("x.shopkeepers.hand"), max: 64 }, amount: null }, true); },
    undo: async (el, s) => {
      const d = skDraft(s); if (!d) return;
      if (!await X.confirm({ title: t("x.shopkeepers.undoTitle"), text: t("x.shopkeepers.undoText"), ok: t("x.shopkeepers.undo"), icon: "clock" })) return;
      delete s.drafts[d.id]; s.at = null; await skLoad(s, d.id);
    },
    save: (el, s) => skSave(s),
  },
  inputs: {
    search: (v, el, s) => { s.q = v.trim().toLowerCase(); X.swap("sk-grid", skGrid(s)); },
    open: async (v, el, s) => {
      const n = skSel(s);
      try { await skWrite(s, `open/${n.id}`, { on: v }, t(v ? "x.shopkeepers.opened" : "x.shopkeepers.closed", { name: skTitle(n) })); } finally { X.render(); }
    },
    typeFilter: (v, el) => X.defs.citizens.inputs.typeFilter(v, el),
    pickSearch: (v, el, s) => { s.pq = v; X.swap("sk-pgrid", skPickGrid(s)); },
    amount: (v, el, s) => { if (v !== "") skAmount(s, el.dataset.at, Number(v)); },
  },
  demo: skDemo,
});

/* =====================================================================================================================
   onglet Marchands
   ===================================================================================================================== */
function skMain(s) {
  const sel = skSel(s);
  if (sel && !s.drafts[sel.id]) setTimeout(() => skLoad(s, sel.id), 0);
  return `<div class="npc-top">${npcWorldChips(s, "world", s.world, true)}<div class="npc-tools">${X.search("search", s.q, t("x.shopkeepers.search"))}${X.btn(t("x.shopkeepers.new"), "create", { kind: "primary", icon: "emerald" })}</div></div>
  <div class="x-split wide">
    ${X.card(t("x.shopkeepers.market"), skGrid(s), { icon: "emerald", part: "sk-grid",
      tools: `<span class="npc-legend">${["on", "wait", "off"].map((k) => `<span><i style="--l:${SK_STATE[k]}"></i>${t(`x.shopkeepers.state.${k}`)}</span>`).join("")}</span>` })}
    ${sel ? skDetail(s, sel) : skIdle(s)}
  </div>`;
}
/** L'étal : auvent en laine (couleur selon l'état et le propriétaire), le marchand, et ce qu'il vend sur son comptoir. */
function skStall(n, on) {
  const st = skState(n), sells = (n.sells || []).filter(Boolean).slice(0, 4);
  return `<button class="sk-stall st-${st} ${n.admin ? "" : "own"} ${on ? "on" : ""}" data-x-act="select" data-x-arg="${n.id}" title="${esc(skTitle(n))}" style="--st:${SK_STATE[st]}">
    <i class="sk-awn" aria-hidden="true"></i>
    <span class="sk-who"><span class="sk-mob">${itemIcon(skLook(n.type))}</span>
      <span class="sk-id"><b>${skName(n)}</b><small><i class="sk-gem"></i>${n.admin ? t("x.shopkeepers.tradesN", { n: n.trades }) : esc(t("x.shopkeepers.ownedBy", { name: n.owner || "?" }))}</small></span></span>
    <span class="sk-desk">${sells.length ? sells.map((it) => `<span class="sk-ware" title="${esc(skTip(it))}">${itemIcon(it.id)}${it.amount > 1 ? `<b>${it.amount}</b>` : ""}</span>`).join("") : `<em>${t("x.shopkeepers.nothing")}</em>`}
      ${n.trades > 4 ? `<em class="sk-more">+${n.trades - 4}</em>` : ""}</span></button>`;
}
function skGrid(s) {
  const list = skShown(s);
  if (!list.length) return X.empty(s.q || s.world !== "*" ? "x.noMatch" : "x.shopkeepers.none", "villager_spawn_egg");
  return `<div class="sk-grid">${list.map((n) => skStall(n, n.id === s.sel)).join("")}</div>`;
}
function skIdle(s) {
  return `<aside class="card x-detail npc-idle" style="--r:${SK_COL}">
    <div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("emerald")}</div>
    <h2>${t("x.shopkeepers.market")}</h2><p class="x-detail-sub">${t(s.list.length ? "x.shopkeepers.idle" : "x.shopkeepers.none", { n: s.list.length })}</p>
    <div class="x-detail-act">${X.btn(t("x.shopkeepers.new"), "create", { kind: "primary", icon: "emerald" })}</div>
  </aside>`;
}
/** Un échange en petit, dans la fiche. */
const skMini = (x, plus) => (x ? `${plus ? `<i class="sk-plus"></i>` : ""}<span class="sk-ware" title="${esc(skTip(x.item))}">${itemIcon(x.item.id)}${x.amount > 1 ? `<b>${x.amount}</b>` : ""}</span>` : "");
function skDetail(s, n) {
  const st = skState(n), d = s.drafts[n.id], rows = d ? d.rows.filter((r) => r.a && r.r) : null, game = skInGame();
  const trades = !rows ? `<p class="dim">…</p>` : !rows.length ? `<p class="dim">${t("x.shopkeepers.noTrades")}</p>`
    : `<div class="sk-minis">${rows.slice(0, 6).map((r) => `<div class="sk-mini"><span>${skMini(r.a)}${skMini(r.b, true)}</span><i class="sk-arrow"></i><span>${skMini(r.r)}<b>${esc(skItemName(r.r.item))}</b></span></div>`).join("")}</div>
      ${rows.length > 6 ? `<p class="dim npc-note">${t("x.shopkeepers.moreTrades", { n: rows.length - 6 })}</p>` : ""}`;
  return X.detail({
    icon: skLook(n.type), r: n.admin ? SK_COL : "#f5c74b", title: skTitle(n), sub: n.plain ? `<span class="npc-plate">${skName(n)}</span>` : "",
    tags: [X.tag(t(`x.shopkeepers.state.${st}`), st === "on" ? "green" : st === "wait" ? "gold" : "red"), X.tag(`#${n.id}`, "ether"),
      n.admin ? X.tag(t("x.shopkeepers.serverShop"), "blue") : X.tag(t("x.shopkeepers.playerShop"), "gold")],
    stats: [[t("x.shopkeepers.look"), esc(niceName(n.type)), skLook(n.type)],
      [t("x.world"), n.world ? esc(n.world) : "—", worldIcon(n.world || "")],
      [t("x.shopkeepers.position"), `<span class="mono">${skAt(n)}</span>`, "compass"],
      ...(n.owner ? [[t("x.shopkeepers.owner"), esc(n.owner), "name_tag"]] : []),
      ...(n.admin ? [[t("x.shopkeepers.who"), n.permission ? `<span class="mono">${esc(n.permission)}</span>` : t("x.shopkeepers.everyone"), "tripwire_hook"]] : [])],
    body: `<div class="npc-sec npc-qs"><label class="npc-q ${n.open ? "on" : ""}">${itemIcon("lantern")}<span>${t("x.shopkeepers.isOpen")}</span>
        <span class="switch"><input type="checkbox" data-x-input="open"${n.open ? " checked" : ""}><span></span></span></label></div>
      <div class="npc-sec"><h4>${t("x.shopkeepers.trades")} <em>${n.trades}</em></h4>${trades}
        ${X.btn(t(n.editable ? "x.shopkeepers.editTrades" : "x.shopkeepers.seeTrades"), "bench", { kind: n.editable ? "primary" : "", icon: "emerald", arg: n.id }).replace('class="btn', 'class="btn sk-edit')}</div>`,
    actions: `${X.btn(t("x.shopkeepers.rename"), "rename", { icon: "name_tag" })}
      ${n.editable ? X.btn(t("x.shopkeepers.changeLook"), "look", { icon: "spawner" }) : ""}
      ${n.movable ? X.btn(t("x.shopkeepers.move"), "move", { icon: "lead" }) : ""}
      ${X.btn(t("x.teleport"), "teleport", { icon: "ender_pearl", disabled: !game || !n.loaded, title: game ? "" : t("x.shopkeepers.notInGame") })}
      ${n.admin ? X.btn(t("x.shopkeepers.permission"), "permission", { icon: "tripwire_hook" }) : ""}
      ${n.editable ? X.btn(t("x.shopkeepers.clone"), "clone", { icon: "slime_ball" }) : ""}
      ${X.btn(t("x.shopkeepers.gameEditor"), "editor", { icon: "writable_book", disabled: !game, title: t(game ? "x.shopkeepers.gameEditorHint" : "x.shopkeepers.notInGame") })}
      ${X.btn(t("x.delete"), "delete", { kind: "danger", icon: "tnt" })}`,
  });
}

/* =====================================================================================================================
   onglet Échanges : l'établi
   ===================================================================================================================== */
/** L'échange tel qu'on l'a lu : chaque case garde l'objet exact du jeu (keep), seule sa quantité peut changer. */
function skFresh(shop) {
  const slot = (it, i, k) => (it ? { src: { keep: `${i}${k}` }, item: it, amount: it.amount } : null);
  const d = { id: shop.id, rev: shop.rev, ro: !shop.editable, rows: shop.offers.map((o, i) => ({ a: slot(o.a, i, "a"), b: slot(o.b, i, "b"), r: slot(o.r, i, "r") })) };
  d.base = skKey(d);
  return d;
}
const skWire = (x) => (x ? { ...x.src, ...(x.amount == null ? {} : { amount: x.amount }) } : null);
const skFull = (d) => d.rows.filter((r) => r.a || r.b || r.r);
const skKey = (d) => JSON.stringify(skFull(d).map((r) => [skWire(r.a), skWire(r.b), skWire(r.r)]));
const skDirty = (d) => !!d && !d.ro && skKey(d) !== d.base;
const skBad = (r) => (r.a || r.b || r.r) && (!(r.a || r.b) || !r.r);
/** Le marchand de l'établi : celui de l'adresse, sinon celui choisi dans les étals, sinon le premier qu'on peut régler. */
function skBenchId(s) {
  const c = X.cur(), asked = c.tab === "trades" && c.rest[0] ? Number(c.rest[0]) : null;
  if (asked != null && skOf(s, asked)) return asked;
  if (skSel(s)) return s.sel;
  const first = s.list.find((n) => n.editable) || s.list[0];
  return first ? first.id : null;
}
const skDraft = (s) => s.drafts[skBenchId(s)] || null;
const skSlotOf = (s, at) => { const d = skDraft(s), r = d && d.rows[parseInt(at, 10)]; return r ? r[at.slice(-1)] : null; };
/** Lit un marchand et ses échanges (sans écraser des changements pas enregistrés). */
async function skLoad(s, id) {
  if (skDirty(s.drafts[id])) return;
  try {
    const shop = await X.get(skId, `shop/${id}`);
    if (shop) { skMerge(s, shop); s.drafts[id] = skFresh(shop); }
  } catch (er) { X.fail(skId, er); if (String(er.message) === "missing") { s.list = s.list.filter((n) => n.id !== id); if (s.sel === id) s.sel = null; } }
  if (X.cur().id === skId) X.render();
}
function skGo(s, id) {
  s.sel = id; s.at = null;
  if (!skDirty(s.drafts[id])) delete s.drafts[id];
  const to = X.href(skId, "trades", String(id));
  if (location.hash === to) X.render(); else location.hash = to;
}

function skBench(s) {
  const id = skBenchId(s);
  if (id == null) return `<section class="card x-card">${X.empty("x.shopkeepers.none", "villager_spawn_egg")}<p style="padding:0 0 26px;text-align:center">${X.btn(t("x.shopkeepers.new"), "create", { kind: "primary", icon: "emerald" })}</p></section>`;
  const n = skOf(s, id), d = s.drafts[id];
  s.sel = id;
  if (!d && s.opening !== id) { s.opening = id; setTimeout(async () => { await skLoad(s, id); s.opening = null; }, 0); }
  const strip = `<nav class="sk-strip">${s.list.map((x) => `<button class="npc-world ${x.id === id ? "on" : ""}" data-x-act="bench" data-x-arg="${x.id}">${itemIcon(skLook(x.type))}<span>${esc(skTitle(x))}</span>${skDirty(s.drafts[x.id]) ? `<i class="sk-dot" title="${esc(t("x.shopkeepers.unsaved"))}"></i>` : ""}<em>${x.trades}</em></button>`).join("")}</nav>`;
  if (!d) return strip + X.loading();
  return `${strip}<div class="x-split wide sk-bench">
    <section class="card x-card sk-counter st-${skState(n)} ${n.admin ? "" : "own"}"><i class="sk-awn" aria-hidden="true"></i>
      <header class="sk-ch" data-x-part="sk-bar">${skBar(s, d)}</header>
      <div class="sk-rows" data-x-part="sk-rows">${skRows(s, d)}</div>
    </section>
    ${d.ro ? skReadOnly(n) : `<aside class="card x-side sk-side" data-x-part="sk-pick">${skPicker(s)}</aside>`}
  </div>`;
}
const skReadOnly = (n) => `<aside class="card x-detail" style="--r:#f5c74b"><div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("name_tag")}</div>
  <h2>${t("x.shopkeepers.playerShop")}</h2><p class="x-detail-sub">${t("x.shopkeepers.roText", { owner: esc(n.owner || "?") })}</p></aside>`;

function skCell(s, d, i, k) {
  const x = d.rows[i][k], at = `${i}${k}`, on = s.at === at, label = t(`x.shopkeepers.cell.${k}`);
  if (d.ro && !x) return k === "b" ? "" : `<span class="sk-cell"><span class="x-slot sk-slot empty"></span></span>`;
  const max = x ? x.item.max || 64 : 64;
  return `<span class="sk-cell ${k}">
    <button class="x-slot sk-slot ${x ? "" : "empty"} ${on ? "on" : ""}" ${d.ro ? "disabled" : `data-x-act="slot" data-x-arg="${at}" data-sk-slot="${at}"${x ? ` draggable="true" data-sk-drag="slot,${at}"` : ""}`} title="${esc(x ? skTip(x.item) : label)}"${x ? ` style="--r:${skItemColor(x.item)}"` : ""}>
      ${x ? `${itemIcon(x.item.id)}${d.ro && x.amount > 1 ? `<b>${x.amount}</b>` : ""}` : `<i class="sk-add"></i>`}</button>
    ${d.ro ? "" : !x || x.hand ? `<small>${x ? t("x.shopkeepers.held") : label}</small>` : `<span class="sk-amt"><button type="button" data-x-act="step" data-x-arg="${at},-1" aria-label="−"${x.amount <= 1 ? " disabled" : ""}>−</button><input type="number" min="1" max="${max}" value="${x.amount}" data-x-input="amount" data-at="${at}" aria-label="${esc(t("x.amount"))}"><button type="button" data-x-act="step" data-x-arg="${at},1" aria-label="+"${x.amount >= max ? " disabled" : ""}>+</button></span>`}
  </span>`;
}
/** L'échange en toutes lettres, à droite des cases. */
function skSay(r) {
  const n = (x) => `${x.amount > 1 ? `${x.amount} × ` : ""}${esc(skItemName(x.item))}`;
  const src = r.r && SK_SRC[skSource(r.r.item)];
  const price = [r.a, r.b].filter(Boolean).map(n).join(" + ");
  return `<b>${r.r ? n(r.r) : `<span class="dim">${t("x.shopkeepers.needResult")}</span>`}</b>
    <small>${price ? t("x.shopkeepers.for", { price }) : t("x.shopkeepers.needPrice")}</small>${src ? `<em style="--s:${src.color}">${src.name}</em>` : ""}`;
}
function skRows(s, d) {
  if (!d.rows.length) return d.ro ? X.empty("x.shopkeepers.noTrades", "emerald")
    : `<div class="sk-first">${itemIcon("emerald")}<h4>${t("x.shopkeepers.firstTitle")}</h4><p>${t("x.shopkeepers.firstText")}</p>${X.btn(t("x.shopkeepers.addTrade"), "addRow", { kind: "primary", icon: "emerald" })}</div>`;
  return d.rows.map((r, i) => `<div class="sk-row ${s.warn && skBad(r) ? "bad" : ""} ${s.at && parseInt(s.at, 10) === i ? "sel" : ""}" data-sk-row="${i}">
      <span class="sk-n"${d.ro ? "" : ` draggable="true" data-sk-drag="row,${i}" title="${esc(t("x.shopkeepers.drag"))}"`}>${i + 1}</span>
      ${skCell(s, d, i, "a")}${d.ro && !r.b ? "" : `<i class="sk-plus"></i>`}${skCell(s, d, i, "b")}<i class="sk-arrow"></i>${skCell(s, d, i, "r")}
      <span class="sk-say">${skSay(r)}</span>
      ${d.ro ? "" : `<span class="sk-rt">
        <button class="npc-ic" data-x-act="rowUp" data-x-arg="${i}" title="${esc(t("x.shopkeepers.up"))}"${i ? "" : " disabled"}>▲</button>
        <button class="npc-ic" data-x-act="rowDown" data-x-arg="${i}" title="${esc(t("x.shopkeepers.down"))}"${i < d.rows.length - 1 ? "" : " disabled"}>▼</button>
        <button class="npc-ic" data-x-act="rowCopy" data-x-arg="${i}" title="${esc(t("x.shopkeepers.copy"))}">⧉</button>
        <button class="npc-ic del" data-x-act="rowDel" data-x-arg="${i}" title="${esc(t("x.remove"))}">×</button></span>`}
    </div>`).join("") + (d.ro ? "" : `<button class="sk-new" data-x-act="addRow"><i class="sk-add"></i>${t("x.shopkeepers.addTrade")}</button>`);
}
/** L'en-tête de l'établi, collé en haut de l'écran : le marchand, et de quoi enregistrer dès que quelque chose a changé. */
function skBar(s, d) {
  const n = skOf(s, d.id), dirty = skDirty(d);
  return `<span class="sk-mob">${itemIcon(skLook(n.type))}</span><div><h3>${skName(n)}</h3><p>${dirty ? `<i class="sk-dot"></i><b>${t("x.shopkeepers.unsaved")}</b>` : t(d.ro ? "x.shopkeepers.benchRead" : "x.shopkeepers.benchLead", { owner: esc(n.owner || "") })}</p></div>
    ${dirty ? `${X.btn(t("x.shopkeepers.undo"), "undo", { kind: "ghost" })}${X.btn(t("x.shopkeepers.saveTrades"), "save", { kind: "primary", icon: "emerald" })}` : `<a class="btn ghost" href="${X.href(skId, "shops")}">${t("x.shopkeepers.sheet")}</a>`}`;
}

/* ---------- le choix de l'objet ---------- */
function skPicker(s) {
  const d = skDraft(s); if (!d) return "";
  const srcs = ["mc", ...Object.keys(SK_SRC).filter((k) => (s.items || []).some((it) => it.source === k))];
  if (!srcs.includes(s.src)) s.src = "mc";
  const x = s.at && skSlotOf(s, s.at), row = s.at ? parseInt(s.at, 10) + 1 : 0;
  return `<header class="sk-ph"><span class="x-slot sk-slot ${x ? "" : "empty"}"${x ? ` style="--r:${skItemColor(x.item)}"` : ""}>${x ? itemIcon(x.item.id) : `<i class="sk-add"></i>`}</span>
      <div>${s.at ? `<small>${t(`x.shopkeepers.choose.${s.at.slice(-1)}`, { n: row })}</small><h3>${x ? esc(skItemName(x.item)) : t("x.shopkeepers.empty")}</h3>` : `<h3>${t("x.shopkeepers.pickTitle")}</h3><small>${t("x.shopkeepers.pickLead")}</small>`}</div>
      ${x ? `<button class="npc-ic del" data-x-act="clearSlot" title="${esc(t("x.shopkeepers.clear"))}">×</button>` : ""}</header>
    <div class="sk-srcs">${srcs.map((k) => `<button class="npc-world ${k === s.src ? "on" : ""}" data-x-act="src" data-x-arg="${k}">${k === "mc" ? itemIcon("grass_block") : SK_SRC[k].img ? `<img src="assets/integrations/${SK_SRC[k].img}.png" alt="">` : itemIcon(SK_SRC[k].icon)}<span>${k === "mc" ? "Minecraft" : SK_SRC[k].name}</span></button>`).join("")}</div>
    ${X.search("pickSearch", s.pq, t("x.shopkeepers.pickSearch"))}
    <div class="sk-pgrid-wrap" data-x-part="sk-pgrid">${skPickGrid(s)}</div>
    <button class="sk-hand" data-x-act="hand"${skInGame() ? "" : " disabled"}>${itemIcon("bundle")}<span><b>${t("x.shopkeepers.hand")}</b><small>${t(skInGame() ? "x.shopkeepers.handHint" : "x.shopkeepers.handOff")}</small></span></button>`;
}
function skPickGrid(s) {
  const q = s.pq.trim().toLowerCase();
  if (s.src === "mc") {
    const list = searchItems(s.pq);
    return list.length ? `<div class="sk-pgrid">${list.map((id) => `<button class="x-slot" draggable="true" data-sk-drag="item,${esc(id)}" data-x-act="pick" data-x-arg="${esc(id)}" title="${esc(niceName(id))}">${itemIcon(id)}</button>`).join("")}</div>` : X.empty("x.noMatch", "spyglass");
  }
  const list = (s.items || []).filter((it) => it.source === s.src && (!q || it.name.toLowerCase().includes(q) || it.id.toLowerCase().includes(q) || (it.group || "").toLowerCase().includes(q))).slice(0, 200);
  return list.length ? `<div class="sk-plist">${list.map((it) => `<button class="sk-pi" draggable="true" data-sk-drag="item,${esc(it.id)}" data-x-act="pick" data-x-arg="${esc(it.id)}" style="--r:${SK_SRC[s.src].color}" title="${esc(it.id)}">
      <span class="x-slot">${itemIcon(it.material)}</span><span><b>${esc(it.name)}</b><small>${esc(it.group ? niceName(it.group.toLowerCase()) : it.id.slice(it.id.indexOf(":") + 1))}${it.tier ? ` · ${esc(niceName(it.tier.toLowerCase()))}` : ""}</small></span></button>`).join("")}</div>` : X.empty("x.noMatch", "spyglass");
}
/** Une case remplie avec l'objet cliqué : du jeu (« diamond ») ou d'un plugin (« mmoitems:SWORD.CUTLASS »). */
function skPicked(s, id) {
  const it = id.includes(":") ? (s.items || []).find((x) => x.id === id) : null;
  if (it) return { src: { id }, item: { id: it.material, name: it.name, custom: id, max: skStack(it.material) }, amount: 1 };
  return { src: { id }, item: { id, max: skStack(id) }, amount: 1 };
}
/** La prochaine case à remplir (une nouvelle ligne s'il n'y en a pas). */
function skNextEmpty(s) {
  const d = skDraft(s);
  for (let i = 0; i < d.rows.length; i++) { if (!d.rows[i].a && !d.rows[i].b) return `${i}a`; if (!d.rows[i].r) return `${i}r`; }
  d.rows.push({ a: null, b: null, r: null });
  return `${d.rows.length - 1}a`;
}
function skPut(s, at, x, next) {
  const d = skDraft(s), i = parseInt(at, 10), k = at.slice(-1), r = d && d.rows[i];
  if (!r || d.ro) return;
  if (x && r[k] && x.amount != null && r[k].amount) x.amount = Math.min(r[k].amount, x.item.max || 64); // on change d'objet, pas de quantité
  r[k] = x;
  // prix choisi : on passe à ce qu'il donne ; objet choisi sans prix : on passe au prix
  if (next && k !== "r" && !r.r) s.at = `${i}r`; else if (next && k === "r" && !r.a && !r.b) s.at = `${i}a`; else s.at = at;
  skPaint(s);
}
function skAmount(s, at, n) {
  const x = skSlotOf(s, at); if (!x || x.hand) return;
  x.amount = Math.max(1, Math.min(x.item.max || 64, Math.round(n) || 1));
  const d = skDraft(s), i = parseInt(at, 10), row = document.querySelector(`[data-sk-row="${i}"]`);
  if (row) row.querySelector(".sk-say").innerHTML = skSay(d.rows[i]);
  X.swap("sk-bar", skBar(s, d));
}
/** Après un clic sur − ou + : le champ et les deux boutons suivent. */
function skSyncAmount(s, at) {
  const x = skSlotOf(s, at), inp = document.querySelector(`.sk-amt input[data-at="${at}"]`);
  if (!x || !inp) return;
  inp.value = x.amount;
  const [less, more] = inp.parentElement.querySelectorAll("button");
  less.disabled = x.amount <= 1; more.disabled = x.amount >= (x.item.max || 64);
}
function skRowMove(s, i, by) {
  const d = skDraft(s), j = i + by;
  if (!d || j < 0 || j >= d.rows.length) return;
  d.rows.splice(j, 0, d.rows.splice(i, 1)[0]);
  s.at = null; skPaint(s);
}
/** Redessine les échanges et le choix d'objet, sans toucher au reste de la page ni au défilement des objets. */
function skPaint(s) {
  const d = skDraft(s); if (!d) return;
  const box = document.querySelector('[data-x-part="sk-pgrid"]'), top = box ? box.scrollTop : 0;
  X.swap("sk-rows", skRows(s, d)); X.swap("sk-bar", skBar(s, d)); X.swap("sk-pick", skPicker(s));
  const after = document.querySelector('[data-x-part="sk-pgrid"]'); if (after) after.scrollTop = top;
}
function skShowRow(i) { const el = document.querySelector(`[data-sk-row="${i}"]`); if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" }); }

async function skSave(s) {
  const d = skDraft(s); if (!d || d.saving) return;
  if (skFull(d).some(skBad)) { s.warn = true; skPaint(s); toast(t("x.shopkeepers.err.empty"), true); return; }
  s.warn = false; d.saving = true;
  const offers = skFull(d).map((r) => (r.a ? { a: skWire(r.a), b: skWire(r.b), r: skWire(r.r) } : { a: skWire(r.b), b: null, r: skWire(r.r) }));
  try {
    const shop = await X.post(skId, `trades/${d.id}`, { rev: d.rev, offers });
    s.at = null; s.drafts[d.id] = skFresh(shop); skMerge(s, shop);
    toast(t("x.shopkeepers.saved", { name: skTitle(shop), n: shop.trades }));
    X.render();
  } catch (er) {
    if (String(er.message) !== "changed") throw er;
    if (await X.confirm({ title: t("x.shopkeepers.changedTitle"), text: t("x.shopkeepers.changedText"), ok: t("x.shopkeepers.reload"), icon: "clock" })) { delete s.drafts[d.id]; await skLoad(s, d.id); }
  } finally { d.saving = false; }
}

/* ---------- glisser un objet sur une case, une case sur une autre, une ligne plus haut ou plus bas ---------- */
let skDragged = null;
document.addEventListener("dragstart", (e) => {
  const el = e.target.closest && e.target.closest("[data-sk-drag]");
  skDragged = el ? el.dataset.skDrag.split(",") : null;
  if (el) { e.dataTransfer.effectAllowed = "copyMove"; e.dataTransfer.setData("text/plain", el.dataset.skDrag); }
});
const skTarget = (e) => (!skDragged || !e.target.closest ? null : e.target.closest(skDragged[0] === "row" ? "[data-sk-row]" : "[data-sk-slot]"));
const skUnder = (el) => document.querySelectorAll(".sk-over").forEach((x) => { if (x !== el) x.classList.remove("sk-over"); });
document.addEventListener("dragover", (e) => { const to = skTarget(e); skUnder(to); if (to) { e.preventDefault(); to.classList.add("sk-over"); } });
document.addEventListener("dragend", () => { skUnder(null); skDragged = null; });
document.addEventListener("drop", (e) => {
  const to = skTarget(e); if (!to) return;
  e.preventDefault(); skUnder(null);
  const s = X.st[skId], [kind, arg] = skDragged, d = skDraft(s);
  skDragged = null;
  if (!d || d.ro) return;
  if (kind === "item") skPut(s, to.dataset.skSlot, skPicked(s, arg), true);
  else if (kind === "slot") {
    const at = to.dataset.skSlot, A = d.rows[parseInt(arg, 10)], B = d.rows[parseInt(at, 10)], ka = arg.slice(-1), kb = at.slice(-1);
    if (arg !== at) { [A[ka], B[kb]] = [B[kb], A[ka]]; s.at = at; skPaint(s); }
  } else { const i = Number(arg), j = Number(to.dataset.skRow); if (i !== j) { d.rows.splice(j, 0, d.rows.splice(i, 1)[0]); s.at = null; skPaint(s); } }
});
/* on quitte le panneau avec des échanges pas enregistrés : le navigateur demande */
window.addEventListener("beforeunload", (e) => { if (Object.values(X.st[skId].drafts || {}).some(skDirty)) e.preventDefault(); });

/* =====================================================================================================================
   onglet Carte
   ===================================================================================================================== */
function skMapTab(s) {
  const w = s.mapWorld, list = s.list.filter((n) => n.world === w);
  return `<div class="npc-top">${npcWorldChips(s, "mapWorld", w, false)}</div>
  <div class="x-split">
    ${X.card(t("x.shopkeepers.mapOf", { world: esc(w || "") }), X.voxel("sk-map", { height: 600 }), { icon: "map", cls: "npc-map-card" })}
    ${X.card(t("x.shopkeepers.inWorld", { n: list.length }), X.rows(list, (n) => X.row({ icon: skLook(n.type), act: "open", arg: n.id, r: SK_STATE[skState(n)], title: skName(n),
      sub: `${t("x.shopkeepers.tradesN", { n: n.trades })} · <span class="mono">${skAt(n)}</span>` }), "x.shopkeepers.noneHere"), { icon: "emerald", cls: "x-side" })}
  </div>`;
}
function skMapAfter(s) {
  const world = s.mapWorld, pts = s.list.filter((n) => n.world === world && n.at);
  if (!world) return;
  const sel = skSel(s), start = (sel && sel.world === world && sel.at) || ([...pts].sort((p, q) => Math.hypot(p.at[0], p.at[2]) - Math.hypot(q.at[0], q.at[2]))[0] || {}).at || [0, 64, 0];
  if (!s.area || s.area.world !== world) s.area = { world, box: npcAreaAround(pts.map((n) => n.at), start) };
  const a = s.area.box;
  const markers = pts.filter((n) => n.at[0] >= a[0] && n.at[0] <= a[2] && n.at[2] >= a[1] && n.at[2] <= a[3])
    .map((n) => ({ id: String(n.id), at: n.at, color: n.admin ? SK_STATE[skState(n)] : "#f5c74b", label: skTitle(n), icon: skLook(n.type), on: n.id === s.sel }));
  X.voxelDraw("sk-map", { page: skId, world, area: a, markers, onPick: (id) => { s.sel = Number(id); location.hash = X.href(skId, "shops"); } }).catch(() => {});
}

/* =====================================================================================================================
   écritures et fenêtres
   ===================================================================================================================== */
/** Un marchand renvoyé par le serveur remplace l'ancien dans la liste. */
function skMerge(s, shop) {
  const row = { ...shop, sells: shop.offers.slice(0, 4).map((o) => o.r) };
  delete row.offers; delete row.rev;
  const i = s.list.findIndex((n) => n.id === shop.id);
  if (i >= 0) s.list[i] = row; else s.list.push(row);
  return row;
}
async function skWrite(s, path, body, msg) {
  const out = await X.post(skId, path, body);
  if (out && out.id != null) { skMerge(s, out); if (!skDirty(s.drafts[out.id])) s.drafts[out.id] = skFresh(out); s.area = null; }
  if (msg) toast(msg);
  return out;
}
/** Où poser le marchand : ma position, un monde et trois nombres, ou la place de quelqu'un (joueur en ligne, autre marchand). */
function skPlace(s, n) {
  const near = [...api.state.online.filter((p) => p.world).map((p) => [`p:${p.name}`, p.name]), ...s.list.filter((x) => x.at && (!n || x.id !== n.id)).map((x) => [`s:${x.id}`, t("x.shopkeepers.nextTo", { name: skTitle(x) })])];
  return npcPosFields(s, n) + (near.length ? X.f.select("near", t("x.shopkeepers.near"), "", [["", t("x.shopkeepers.nearPick")], ...near], { wide: true }) : "");
}
function skPlaceWire(s) {
  const form = document.getElementById("x-dialog"), near = form && form.querySelector('[name="near"]');
  if (!near) return;
  near.addEventListener("change", () => {
    const [kind, id] = [near.value[0], near.value.slice(2)];
    const p = kind === "p" ? api.state.online.find((x) => x.name === id) : null, n = kind === "s" ? skOf(s, id) : null;
    if (!p && !n) return;
    const at = p ? [p.x, p.y, p.z] : [n.at[0] + 1, n.at[1], n.at[2]];
    form.querySelector('[name="here"]').checked = false;
    form.querySelector('[name="world"]').value = p ? p.world : n.world;
    form.querySelectorAll('[data-x-xyz="at"] input').forEach((inp, i) => { inp.value = Math.floor(at[i]); });
  });
}
/** La grille des créatures, les marchands du jeu en premier. */
const skLooks = (s, cur) => { const first = [cur, "villager", "wandering_trader"]; return `<div class="sk-looks" style="display:contents">${npcTypeGrid({ meta: { types: [...new Set([...first.filter((x) => s.meta.types.includes(x)), ...s.meta.types])] } }, cur)}</div>`; };
const skWhere = (v) => (v.here ? { here: true } : { world: v.world, at: v.at });

async function skCreate(s) {
  const p = X.dialog({
    title: t("x.shopkeepers.newTitle"), lead: t("x.shopkeepers.newLead"), icon: "emerald", color: SK_COL, wide: true, ok: t("x.create"),
    body: `<div class="npc-dsplit"><div class="npc-dfields">${X.f.text("name", t("x.shopkeepers.name"), "", { colors: "legacy", ph: "&a&lBlacksmith", hint: t("x.shopkeepers.nameHint"), max: 64, wide: true })}</div><div class="npc-dprev" data-type="villager"></div></div>
      ${skLooks(s, "villager")}${skPlace(s)}`,
  });
  npcPreview(); skPlaceWire(s);
  const v = await p;
  if (!v) return;
  const out = await skWrite(s, "create", { name: v.name, type: v.type, ...skWhere(v) }, t("x.shopkeepers.created"));
  skGo(s, out.id); // un marchand neuf n'a rien à vendre : on va droit à ses échanges
}
async function skRename(s, n) {
  if (!n) return;
  const p = X.dialog({
    title: t("x.shopkeepers.renameTitle", { name: esc(skTitle(n)) }), icon: "name_tag", color: SK_COL, wide: true,
    body: `<div class="npc-dsplit"><div class="npc-dfields">${X.f.text("name", t("x.shopkeepers.name"), n.name, { colors: "legacy", hint: t("x.shopkeepers.nameHint"), max: 64, wide: true })}</div><div class="npc-dprev" data-type="${esc(n.type)}"></div></div>`,
  });
  npcPreview();
  const v = await p;
  if (!v) return;
  await skWrite(s, `rename/${n.id}`, { name: v.name }, t("x.shopkeepers.renamed")); X.render();
}
async function skChangeLook(s, n) {
  if (!n) return;
  if (skDirty(s.drafts[n.id])) { toast(t("x.shopkeepers.saveFirst"), true); return; }
  const p = X.dialog({
    title: t("x.shopkeepers.lookTitle", { name: esc(skTitle(n)) }), lead: t("x.shopkeepers.lookLead"), icon: "spawner", color: SK_COL, wide: true,
    body: `<div class="npc-dsplit"><div class="npc-dfields"><p class="dim">${t("x.shopkeepers.lookNow", { type: esc(niceName(n.type)) })}</p></div><div class="npc-dprev" data-name="${esc(n.name)}" data-type="${esc(n.type)}"></div></div>${skLooks(s, n.type)}`,
  });
  npcPreview();
  const v = await p;
  if (!v || v.type === n.type) return;
  const out = await X.post(skId, `type/${n.id}`, { type: v.type }); // le marchand renaît sous un nouveau numéro
  s.list = s.list.filter((x) => x.id !== n.id); delete s.drafts[n.id];
  skMerge(s, out); s.drafts[out.id] = skFresh(out); s.sel = out.id; s.list.sort((a, b) => a.id - b.id);
  toast(t("x.shopkeepers.lookDone", { type: niceName(v.type) })); X.render();
}
async function skMove(s, n) {
  if (!n) return;
  const p = X.dialog({ title: t("x.shopkeepers.moveTitle", { name: esc(skTitle(n)) }), icon: "lead", color: SK_COL, wide: true, ok: t("x.shopkeepers.move"), body: skPlace(s, skInGame() ? null : n) });
  skPlaceWire(s);
  const v = await p;
  if (!v) return;
  await skWrite(s, `move/${n.id}`, skWhere(v), t("x.shopkeepers.moved", { name: skTitle(n) })); X.render();
}
async function skClone(s, n) {
  if (!n) return;
  const game = skInGame();
  const v = await X.dialog({
    title: t("x.shopkeepers.cloneTitle", { name: esc(skTitle(n)) }), lead: t("x.shopkeepers.cloneLead"), icon: "slime_ball", color: SK_COL, ok: t("x.shopkeepers.clone"),
    body: `${X.f.text("name", t("x.shopkeepers.name"), n.name, { colors: "legacy", max: 64, wide: true })}<i data-npc-form hidden></i>${X.f.toggle("here", t("x.citizens.here"), false, t(game ? "x.citizens.cloneHere" : "x.shopkeepers.notInGame"))}`,
  });
  if (!v) return;
  const out = await skWrite(s, `clone/${n.id}`, { name: v.name === n.name ? "" : v.name, here: v.here && game }, t("x.shopkeepers.cloned", { name: skTitle(n) }));
  s.sel = out.id; X.render();
}
async function skPermission(s, n) {
  if (!n) return;
  const v = await X.dialog({
    title: t("x.shopkeepers.permTitle", { name: esc(skTitle(n)) }), lead: t("x.shopkeepers.permLead"), icon: "tripwire_hook", color: SK_COL,
    body: X.f.text("permission", t("x.shopkeepers.permission"), n.permission || "", { ph: "shop.vip", mono: true, max: 100, wide: true, hint: t("x.shopkeepers.permHint") }),
  });
  if (!v) return;
  await skWrite(s, `permission/${n.id}`, { permission: v.permission }, t(v.permission ? "x.shopkeepers.permSet" : "x.shopkeepers.permNone", { name: skTitle(n) })); X.render();
}

/* =====================================================================================================================
   maquette (sans plugin) : se comporte comme ShopkeepersPage.java
   ===================================================================================================================== */
let skStore = null;
const SK_ITEMS = () => [
  ...(typeof mioDemoItems === "function" ? mioDemoItems().map((it) => ({ id: `mmoitems:${it.type}.${it.id}`, name: it.name, material: it.material, source: "mmoitems", group: it.type, tier: it.tier })) : []),
  ...DEMO_LISTS["/api/items"].filter((it) => it.source !== "mmoitems"),
];
function skDemoStore() {
  if (skStore) return skStore;
  const custom = (id) => SK_ITEMS().find((x) => x.id === id);
  const I = (id, amount = 1) => { const c = id.includes(":") ? custom(id) : null; return c ? { id: c.material, amount, max: skStack(c.material), custom: id, special: true, name: c.name } : { id, amount, max: skStack(id) }; };
  const O = (a, b, r) => ({ a: I(...a), b: b ? I(...b) : null, r: I(...r) });
  const N = (id, name, type, world, at, offers, extra = {}) => ({ id, name, plain: npcPlain(name), shop: "admin", admin: true, editable: true, type, movable: true, world, at, yaw: 0, loaded: true, open: true, spawned: true, permission: null, offers, ...extra });
  const player = (owner) => ({ shop: "sell", admin: false, editable: false, owner, permission: undefined });
  skStore = [
    N(1, "&6&lBlacksmith", "villager", "world", [18.5, 65, -6.5], [
      O(["emerald", 12], null, ["mmoitems:SWORD.CUTLASS"]), O(["emerald", 32], ["diamond", 4], ["mmoitems:SWORD.EMBER_BLADE"]), O(["iron_ingot", 24], null, ["iron_pickaxe"]),
      O(["emerald", 48], ["mythic:LunarShard", 2], ["mmoitems:ARMOR.WARDEN_PLATE"]), O(["gold_ingot", 8], null, ["shield"]), O(["emerald", 20], null, ["mmoitems:BOW.WIND_BOW"])]),
    N(2, "<#d36cf2>Luna the Trader", "wandering_trader", "world", [-12.5, 64, 18.5], [
      O(["emerald", 5], null, ["ender_pearl", 4]), O(["emerald", 16], null, ["golden_apple", 2]), O(["diamond", 1], ["book", 3], ["experience_bottle", 16]), O(["emerald", 30], null, ["mythic:HealingDraught", 1]), O(["emerald", 2], null, ["name_tag"])]),
    N(3, "&aFarmer", "villager", "world", [4.5, 64, 9.5], [O(["wheat", 32], null, ["emerald", 1]), O(["carrot", 26], null, ["emerald", 1]), O(["emerald", 1], null, ["bread", 6]), O(["emerald", 3], null, ["pumpkin_pie", 8])]),
    N(4, "&5Witch of the Swamp", "witch", "world", [-28.5, 66, -2.5], [O(["nether_wart", 8], ["emerald", 4], ["mmoitems:CONSUMABLE.MOON_TONIC"]), O(["mythic:DragonScale", 1], null, ["mmoitems:GEM_STONE.VOID_GEM"])], { permission: "shop.vip" }),
    N(5, "&cCrate Keeper", "piglin", "world_nether", [3.5, 72, -2.5], [O(["gold_ingot", 64], ["blaze_rod", 8], ["netherite_ingot", 1])], { spawned: false }),
    N(6, "&bFisherman", "drowned", "world", [38.5, 63, 34.5], [O(["cod", 16], null, ["emerald", 1]), O(["emerald", 8], null, ["fishing_rod"])], { open: false }),
    N(7, "Lunaria's shop", "villager", "world", [26.5, 64, 22.5], [O(["diamond", 2], null, ["elytra"]), O(["emerald", 1], null, ["oak_log", 32])], player("Lunaria")),
    N(8, "", "sign", "world", [10.5, 64, -22.5], [O(["iron_ingot", 3], null, ["torch", 64])], { ...player("Kryos"), movable: false }),
  ];
  return skStore;
}
const skDemoRev = (n) => JSON.stringify(n.offers.map((o) => [o.a, o.b, o.r].map((x) => x && [x.id, x.amount, x.custom || ""])));
function skDemoJson(n, all) {
  const { offers, ...row } = n;
  return all ? { ...row, trades: offers.length, offers, rev: skDemoRev(n) } : { ...row, trades: offers.length, sells: offers.slice(0, 4).map((o) => o.r) };
}
function skDemo(method, path, body) {
  const db = skDemoStore(), seg = path.split("/"), me = npcMe();
  if (method === "GET") {
    if (path === "shops") return db.map((n) => skDemoJson(n));
    if (path === "items") return SK_ITEMS();
    if (path === "meta") return { plugin: "2.28.1", worlds: [{ name: "world", env: "normal" }, { name: "world_nether", env: "nether" }, { name: "world_the_end", env: "the_end" }],
      types: ["allay", "armadillo", "axolotl", "bee", "blaze", "camel", "cat", "chicken", "cow", "creeper", "drowned", "enderman", "evoker", "fox", "frog", "goat", "husk", "iron_golem", "llama", "panda", "parrot", "pig", "piglin", "pillager", "sheep", "skeleton", "slime", "sniffer", "snow_golem", "strider", "turtle", "villager", "vindicator", "wandering_trader", "witch", "wither_skeleton", "wolf", "zombie", "zombie_villager"] };
    if (seg[0] === "shop") { const n = db.find((x) => x.id === Number(seg[1])); if (!n) throw new Error("missing"); return skDemoJson(n, true); }
    return undefined;
  }
  const where = () => (body.here ? { world: me ? me.world : "world", at: me ? [me.x, me.y, me.z] : [0, 64, 0] } : { world: body.world, at: body.at.map((v) => Math.floor(Number(v)) + .5) });
  const next = () => Math.max(0, ...db.map((x) => x.id)) + 1;
  if (seg[0] === "create") {
    const n = { id: next(), name: body.name || "", plain: npcPlain(body.name || ""), shop: "admin", admin: true, editable: true, type: body.type, movable: true, ...where(), yaw: 0, loaded: true, open: true, spawned: true, permission: null, offers: [] };
    db.push(n); return skDemoJson(n, true);
  }
  const n = db.find((x) => x.id === Number(seg[1]));
  if (!n) throw new Error("missing");
  switch (seg[0]) {
    case "trades": {
      if (body.rev !== skDemoRev(n)) throw new Error("changed");
      const before = n.offers, one = (w) => {
        if (!w) return null;
        if (w.keep) return { ...before[parseInt(w.keep, 10)][w.keep.slice(-1)], amount: w.amount };
        if (w.hand) return { id: "netherite_sword", amount: 1, max: 1, special: true, enchanted: true, name: "Nightfall", lore: ["Sharpness V"] };
        const c = w.id.includes(":") ? SK_ITEMS().find((x) => x.id === w.id) : null;
        return c ? { id: c.material, amount: w.amount, max: skStack(c.material), custom: w.id, special: true, name: c.name } : { id: w.id, amount: w.amount, max: skStack(w.id) };
      };
      n.offers = body.offers.map((o) => ({ a: one(o.a), b: one(o.b), r: one(o.r) })); break;
    }
    case "rename": n.name = body.name; n.plain = npcPlain(body.name); break;
    case "open": n.open = !!body.on; break;
    case "permission": n.permission = body.permission || null; break;
    case "move": Object.assign(n, where()); break;
    case "type": n.type = body.type; n.id = next(); break;
    case "clone": { const c = { ...structuredClone(n), id: next() }; if (body.name) { c.name = body.name; c.plain = npcPlain(body.name); } if (body.here) Object.assign(c, where()); else c.at = [c.at[0] + 1, c.at[1], c.at[2]]; db.push(c); return skDemoJson(c, true); }
    case "teleport": case "editor": return { ok: true };
    case "delete": db.splice(db.indexOf(n), 1); return { ok: true };
    default: return undefined;
  }
  return skDemoJson(n, true);
}
