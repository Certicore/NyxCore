/* NyxCore — page NyxModels. Routes : /api/module/NyxModels/… (PanelBridge du plugin).
   Onglet Modèles : chaque modèle en 3D avec ses animations (visionneuse x/model3d.js, fichier .bbmodel), le faire apparaître,
   le poser sur un mob, sa barre de vie. Onglet Dans le monde : ce qui existe, jouer une animation, retirer.
   Onglet Barres de vie : les styles disponibles. */
"use strict";

const NM = {
  id: "nyxmodels",
  MOBS: ["pig", "cow", "sheep", "chicken", "horse", "wolf", "fox", "zombie", "skeleton", "spider", "creeper", "villager", "iron_golem", "armor_stand"],
  list: (s) => s.models || [],
  drawable: (s) => NM.list(s).filter((m) => !NMV.gecko(m)),
  sel: (s) => NM.list(s).find((m) => m.id === s.sel) || null,
  shown: (s) => NM.list(s).filter((m) => !s.q || m.id.toLowerCase().includes(s.q)),
  col: (m) => meTier(m)[1],
  who: () => NAMES[0] || (api.me && api.me.name) || "",
  anims: (m) => (m.animations || []).map((a) => [a.name, a.name]),
  problems(s) {
    const list = (s.status && s.status.problems) || [];
    return list.length ? `<ul class="md-problems">${list.map((p) => `<li>${esc(typeof p === "string" ? p : p.message || JSON.stringify(p))}</li>`).join("")}</ul>` : "";
  },
  barName(s, id) { if (id === "none") return t("x.none"); if (!id) return t("x.nyxmodels.barDefault"); const b = (s.bars || []).find((x) => x.id === id); return esc(b ? b.name || b.id : id); },
  /** Le modèle apparaît au tick suivant : on attend un peu avant de relire ce qui est dans le monde. */
  later: async (s) => { await new Promise((r) => setTimeout(r, api.mode === "live" ? 300 : 0)); await NM.loadWorld(s); },
  after(s) { const m = NM.sel(s); if (m) X.modelDraw("nm", { page: NM.id, id: m.id, hitbox: m.hitbox ? { w: m.hitbox[0], h: m.hitbox[1] } : null }); },
  /** « 120 64 -30 » dans la fenêtre d'apparition → { x, y, z, world? } ; vide : près du joueur. */
  pos(v) { const a = String(v.at || "").trim().split(/\s+/).map(Number); return a.length === 3 && a.every((n) => Number.isFinite(n)) ? { x: a[0], y: a[1], z: a[2], ...(v.world ? { world: v.world } : {}) } : null; },
  /** Une instance pèse autant d'entités d'affichage que son modèle a d'os visibles. */
  cost: (s, i) => { const m = NM.list(s).find((x) => x.id === i.model); return Number(i.displays ?? (m && m.displays)) || 0; },
  costCard(s) {
    const list = s.instances || []; if (!list.length) return "";
    const by = new Map(); list.forEach((i) => { const b = by.get(i.model) || { id: i.model, n: 0, sum: 0 }; b.n++; b.sum += NM.cost(s, i); by.set(i.model, b); });
    const rows = [...by.values()].sort((a, b) => b.sum - a.sum), total = rows.reduce((n, r) => n + r.sum, 0) || 1, max = rows[0].sum || 1;
    const tile = (icon, v, label) => `<div class="nm-tile">${itemIcon(icon)}<div><b>${esc(v)}</b><small>${label}</small></div></div>`;
    return X.card(t("x.nyxmodels.cost.title"), `<div class="nm-cost"><div class="nm-tiles">${tile("ender_eye", fmtNum(list.length), t("x.nyxmodels.cost.alive"))}${tile("item_frame", fmtNum(total), t("x.nyxmodels.cost.entities"))}${tile("iron_ingot", rows[0].id, t("x.nyxmodels.cost.heaviest"))}</div>
      <div class="nm-costs">${rows.map((r) => `<div class="nm-costrow">${itemIcon(meIcon(r.id))}<span>${esc(r.id)} × ${r.n}</span><u><i style="width:${(r.sum / max) * 100}%"></i></u><b>${fmtNum(r.sum)} · ${Math.round((r.sum / total) * 100)} %</b></div>`).join("")}</div></div>`, { icon: "item_frame" });
  },
  picked(s) { const list = s.instances || []; return list.find((i) => String(i.id) === String(s.worldSel)) || list[0] || null; },
  worldAfter(s) {
    const i = NM.picked(s); if (!i) return;
    const r = 40, m = NM.list(s).find((x) => x.id === i.model);
    const near = (s.instances || []).filter((o) => o.world === i.world && Math.abs(o.x - i.x) <= r && Math.abs(o.z - i.z) <= r);
    X.voxelDraw("nm-world", { page: NM.id, world: i.world, area: [Math.floor(i.x - r), Math.floor(i.z - r), Math.ceil(i.x + r), Math.ceil(i.z + r)],
      markers: near.map((o) => ({ id: o.id, at: [o.x, o.y + 1, o.z], color: o.id === i.id ? "#38bdf8" : "#a8a4ad", icon: meIcon(o.model), label: `${o.model}${o.animation ? ` · ${o.animation}` : ""}`, on: o.id === i.id })),
      onPick: (id) => { s.worldSel = id; X.render(); } }).catch(() => {});
    return m;
  },
  async spawn(s) {
    const m = NM.sel(s); if (!m) return;
    const v = await X.dialog({ title: t("x.nyxmodels.spawnTitle", { id: esc(m.id) }), icon: "ender_eye", ok: t("x.nyxmodels.spawn"), body: `${X.f.player("player", t("x.nyxmodels.near"), NM.who())}${X.f.select("animation", t("x.nyxmodels.anims"), "", [["", t("x.none")], ...NM.anims(m)])}${X.f.num("scale", t("x.nyxmodels.size"), 1, { min: .05, max: 32, step: .05 })}${X.f.text("at", t("x.nyxmodels.x.at"), "", { mono: true, ph: "120 64 -30", hint: t("x.nyxmodels.x.atHint") })}${X.f.text("world", t("x.nyxpack.x.world"), "")}` });
    if (!v) return;
    const pos = NM.pos(v);
    await X.post(NM.id, "spawn", { model: m.id, ...(pos || { player: v.player }), ...(v.animation ? { animation: v.animation } : {}), ...(v.scale && v.scale !== 1 ? { scale: v.scale } : {}) });
    toast(t("x.nyxmodels.spawned", { id: m.id, player: v.player }));
    await NM.later(s); X.render();
  },
  async attach(s) {
    const m = NM.sel(s); if (!m) return;
    const v = await X.dialog({ title: t("x.nyxmodels.attachTitle", { id: esc(m.id) }), lead: t("x.nyxmodels.attachLead"), icon: "saddle", ok: t("x.nyxmodels.attach"), body: `${X.f.select("mob", t("x.nyxmodels.mob"), "pig", NM.MOBS)}${X.f.player("player", t("x.nyxmodels.near"), NM.who())}${X.f.num("scale", t("x.nyxmodels.size"), 1, { min: .05, max: 32, step: .05 })}${X.f.text("uuid", t("x.nyxmodels.x.uuid"), "", { mono: true, hint: t("x.nyxmodels.x.uuidHint") })}` });
    if (!v) return;
    await X.post(NM.id, "attach", { model: m.id, ...(v.uuid ? { uuid: v.uuid } : { mob: v.mob, player: v.player }), ...(v.scale && v.scale !== 1 ? { scale: v.scale } : {}) });
    toast(t("x.nyxmodels.attached", { id: m.id, mob: v.mob }));
    await NM.later(s); X.render();
  },
  async setbar(s) {
    const m = NM.sel(s); if (!m) return;
    const v = await X.dialog({ title: t("x.nyxmodels.setBarTitle", { id: esc(m.id) }), icon: "red_dye", body: X.f.select("bar", t("x.nyxmodels.bar"), m.healthbar || "default", [["default", t("x.nyxmodels.barDefault")], ["none", t("x.none")], ...(s.bars || []).map((b) => [b.id, b.name || b.id])]) });
    if (!v) return;
    await X.post(NM.id, "healthbar", { model: m.id, bar: v.bar });
    m.healthbar = v.bar === "default" ? null : v.bar; toast(t("x.saved")); X.render();
  },
  /** Les poignées : taille, boîte de collision, hauteur du nom. Seul ce qui a changé part au plugin. */
  async fit(s) {
    const m = NM.sel(s); if (!m) return;
    const hb = m.hitbox || [];
    const v = await X.dialog({ title: t("x.nyxmodels.fitTitle", { id: esc(m.id) }), lead: t("x.nyxmodels.fitLead"), icon: "smithing_table", color: "#38bdf8",
      body: `${X.f.num("size", t("x.nyxmodels.size"), m.size ?? 1, { min: .1, max: 10, step: .05 })}${X.f.num("nameHeight", t("x.nyxmodels.nameHeight"), m.nameHeight ?? 0, { min: -8, max: 8, step: .1 })}
        ${X.f.num("hw", t("x.nyxmodels.hitboxW"), hb[0] ?? "", { min: .1, max: 32, step: .1 })}${X.f.num("hh", t("x.nyxmodels.hitboxH"), hb[1] ?? "", { min: .1, max: 32, step: .1 })}
        ${X.f.toggle("reset", t("x.nyxmodels.reset"), false, t("x.nyxmodels.resetHint"))}`,
      check: (x) => (x.reset ? null : !(x.size >= .1 && x.size <= 10) ? t("x.nyxmodels.err.bad_size") : (x.hw == null) !== (x.hh == null) || (x.hw != null && !(x.hw >= .1 && x.hw <= 32 && x.hh >= .1 && x.hh <= 32)) ? t("x.nyxmodels.err.bad_hitbox") : !(x.nameHeight >= -8 && x.nameHeight <= 8) ? t("x.nyxmodels.err.bad_name_height") : null) });
    if (!v) return;
    const body = { model: m.id };
    if (v.reset) body.reset = true;
    else {
      if (v.size !== (m.size ?? 1)) body.size = v.size;
      if (v.nameHeight !== (m.nameHeight ?? 0)) body.nameHeight = v.nameHeight;
      if (v.hw != null && (v.hw !== hb[0] || v.hh !== hb[1])) body.hitbox = [v.hw, v.hh];
      if (Object.keys(body).length === 1) return;
    }
    const out = await X.post(NM.id, "fit", body);
    if (api.mode === "live") Object.assign(m, { size: out.size, hitbox: out.hitbox ?? null, hitboxSet: out.hitboxSet, nameHeight: out.nameHeight });
    else Object.assign(m, v.reset ? { size: 1, hitbox: null, nameHeight: 0 } : { size: v.size, nameHeight: v.nameHeight, hitbox: v.hw != null ? [v.hw, v.hh] : m.hitbox });
    toast(t("x.saved")); X.render();
  },
  loadWorld: async (s) => { s.instances = await X.get(NM.id, "instances"); },
  demo(method, path, body) {
    const A = (name, length, loop = "loop") => ({ name, length, loop });
    const M = (id, bones, cubes, anims, healthbar = null) => ({ id, bones, cubes, displays: bones, animations: anims.map((a) => A(...a)), healthbar });
    if (method === "GET") {
      if (path === "status") return { version: "1.1.0", models: 6, instances: 3, problems: [], packBytes: 2240512 };
      if (path === "models") return [M("knight_fox", 34, 118, [["idle", 2.4], ["walk", 1.2], ["attack", .8, "once"], ["death", 1.6, "once"]], "stone"), M("foxyred", 21, 74, [["idle", 3], ["run", .6]]), M("swamp_toad", 12, 38, [["idle", 2], ["hop", 1], ["eat", 1.4, "once"]], "gold"),
        M("hollow_king", 58, 212, [["idle", 3.2], ["walk", 1.4], ["roar", 2, "once"], ["cast", 1.8, "once"], ["death", 3, "once"]], "dragon"), M("crystal_golem", 26, 90, [["idle", 2.8], ["walk", 1.6], ["slam", 1.2, "once"]]), M("market_cart", 8, 41, [])];
      if (path === "instances") return [{ id: "a1", model: "hollow_king", animation: "idle", mob: "zombie", world: "world", x: 120.4, y: 64, z: -38.7 }, { id: "a2", model: "knight_fox", animation: "walk", mob: "pig", world: "world", x: 88, y: 66, z: 12 }, { id: "a3", model: "market_cart", animation: null, mob: null, world: "world_nether", x: 4, y: 72, z: 31 }];
      if (path === "healthbars") return [["stone", "Stone"], ["gold", "Gold"], ["skulls", "Skulls"], ["dragon", "Dragon"]].map(([id, name]) => ({ id, name, img: null }));
    }
    return undefined;
  },
};

X.def(NM.id, {
  name: "NyxModels", color: "#38bdf8", icon: "armor_stand", logo: "mod_nyxmodels", module: "NyxModels",
  async load(s) {
    s.q = s.q || "";
    [s.status, s.models, s.instances, s.bars] = await Promise.all([X.get(NM.id, "status"), X.get(NM.id, "models"), X.get(NM.id, "instances"), X.get(NM.id, "healthbars").catch(() => [])]);
    if (s.sel && !NM.sel(s)) s.sel = null;
  },
  kpis: (s) => [["armor_stand", NM.list(s).length, t("x.nyxmodels.kpi.models")], ["goat_horn", NM.list(s).reduce((n, m) => n + (m.animations || []).length, 0), t("x.nyxmodels.kpi.anims")],
    ["ender_eye", (s.instances || []).length, t("x.nyxmodels.kpi.world")], ["bundle", CUST.bytes((s.status && s.status.packBytes) || 0), t("x.nyxmodels.kpi.pack")]],
  tabs: [
    { id: "models", icon: "armor_stand", label: "x.nyxmodels.tab.models", count: (s) => NM.list(s).length, render: NMV.modelsTab, after: NMV.after },
    { id: "studio", icon: "goat_horn", label: "x.nyxmodels.tab.studio", render: NMS.tab, after: NMS.after },
    { id: "seats", icon: "saddle", label: "x.nyxmodels.x.seats", render: NMX.tab, after: NMX.after },
    { id: "world", icon: "ender_eye", label: "x.nyxmodels.tab.world", count: (s) => (s.instances || []).length, render: NMV.worldTab, after: NMV.worldAfter },
    { id: "bars", icon: "red_dye", label: "x.nyxmodels.tab.bars", count: (s) => (s.bars || []).length, render: NMV.barsTab },
    MCF.spec("nyxmodels"),
  ],
  actions: {
    select: (el, s) => { s.sel = el.dataset.xArg; X.render(); },
    locate: (el, s) => { s.worldSel = el.dataset.xArg; X.render(); },
    ...NMS.actions,
    ...NMX.actions,
    ...NMV.actions,
    ...MCF.actions,
    spawn: (el, s) => NM.spawn(s),
    attach: (el, s) => NM.attach(s),
    setbar: (el, s) => NM.setbar(s),
    fit: (el, s) => NM.fit(s),
    reload: async (el, s) => { const out = await X.post(NM.id, "reload"); toast(t("x.nyxmodels.reloaded", { n: (out && out.models) ?? NM.list(s).length })); await X.reload(NM.id); },
    refresh: async (el, s) => { await NM.loadWorld(s); X.render(); toast(t("x.nyxmodels.refreshed", { n: s.instances.length })); },
    animate: async (el, s) => {
      const i = (s.instances || []).find((x) => String(x.id) === el.dataset.xArg), m = i && NM.list(s).find((x) => x.id === i.model);
      if (!i || !m) return;
      if (!(m.animations || []).length) { toast(t("x.nyxmodels.noAnims"), true); return; }
      const v = await X.dialog({ title: t("x.nyxmodels.play"), icon: "goat_horn", ok: t("x.nyxmodels.play"), body: X.f.select("animation", t("x.nyxmodels.anims"), i.animation || "", NM.anims(m)) });
      if (!v) return;
      await X.post(NM.id, "animate", { id: i.id, animation: v.animation }); i.animation = v.animation; toast(t("x.nyxmodels.playing", { name: v.animation })); X.render();
    },
    remove: async (el, s) => {
      if (!await X.confirm({ title: t("x.nyxmodels.removeTitle"), text: t("x.nyxmodels.removeText"), ok: t("x.remove"), icon: "shears" })) return;
      const inst = s.instances.find((x) => String(x.id) === el.dataset.xArg); await X.post(NM.id, "remove", { id: inst ? inst.id : el.dataset.xArg }); s.instances = s.instances.filter((x) => String(x.id) !== el.dataset.xArg); toast(t("x.nyxmodels.removed")); X.render();
    },
    removeall: async (el, s) => {
      if (!await X.confirm({ title: t("x.nyxmodels.removeAll"), text: t("x.nyxmodels.removeAllText", { n: s.instances.length }), ok: t("x.remove"), icon: "tnt" })) return;
      await X.post(NM.id, "removeall"); s.instances = []; toast(t("x.nyxmodels.removed")); X.render();
    },
  },
  inputs: { search: (v, el, s) => { s.q = v.trim().toLowerCase(); X.swap("nm-grid", NMV.grid(s)); }, ...NMX.inputs, ...MCF.inputs, ...NMV.inputs },
  demo: NM.demo,
});
