/* NyxCore — page NyxMobs. Routes : /api/module/NyxMobs/… (point d'accroche panel() du plugin).
   Onglets : Mobs (fiche, modèle 3D s'il en porte un et que NyxModels est là, statistiques réglables, faire apparaître),
   Compétences, Points d'apparition (activer, couper), En vie (en direct : vie, cible, retirer). */
"use strict";

const NB = {
  id: "nyxmobs",
  mobs: (s) => s.mobs || [],
  sel: (s) => NB.mobs(s).find((m) => m.id === s.sel) || null,
  shown: (s) => NB.mobs(s).filter((m) => !s.q || `${m.id} ${m.name || ""}`.toLowerCase().includes(s.q)),
  egg: (m) => meEgg(m.type || "zombie"),
  name: (m) => CUST.plain(m.name || m.id),
  col: (m) => (m.boss ? "#f5c74b" : "#f87171"),
  who: () => NAMES[0] || (api.me && api.me.name) || "",
  mobsAfter(s) { const m = NB.sel(s); if (m && m.model && MOD.has("NyxModels")) X.modelDraw("nb", { page: "nyxmodels", id: m.model }); },
  demo(method, path) {
    const M = (id, name, type, health, damage, speed, extra = {}) => ({ id, name, type, health, damage, speed, boss: false, model: null, healthbar: null, skills: [], drops: [], ...extra });
    const mobs = [M("hollow_king", "<#b266ff>The Hollow King", "wither_skeleton", 600, 14, .28, { boss: true, model: "swamp_toad", healthbar: "dragon", rideable: true, phases: [{ below: "60%", name: "Enraged", color: "red", skills: ["summon_knights"] }, { below: "25%", name: "Last stand", color: "purple", skills: [] }], skills: ["entrance", "shadow_slam", "summon_knights", "last_stand"], drops: [{ item: "nether_star", min: 1, max: 1, chance: 1 }, { item: "netherite_scrap", min: 1, max: 3, chance: .5 }] }),
      M("grave_knight", "<#9ca3af>Grave Knight", "zombie", 60, 7, .24, { skills: ["shield_bash"], drops: [{ item: "iron_ingot", min: 0, max: 2, chance: .6 }] }), M("wild_boar", "<#b08050>Wild Boar", "pig", 24, 4, .3, { skills: ["charge", "bite"] }),
      M("gold_goblin", "<#f5c74b>Gold Goblin", "zombie", 18, 0, .36, { skills: ["flee", "blink"], drops: [{ item: "gold_ingot", min: 2, max: 6, chance: 1 }] }), M("frost_spider", "<#7dd3fc>Frost Spider", "spider", 30, 5, .32, { skills: ["slow_web"] }), M("ember_imp", "<#f97316>Ember Imp", "blaze", 40, 6, .25, { skills: ["fireball"] })];
    if (method === "GET") {
      if (path === "status") return { version: "1.1.0", mobs: mobs.length, skills: 8, spawners: 3, active: 4, problems: [] };
      if (path === "mobs") return mobs;
      if (path.startsWith("mob/")) { const m = mobs.find((x) => x.id === path.slice(4)); return m && { ...m, yaml: `${m.id}:\n  type: ${m.type}\n  name: "${m.name}"\n  health: ${m.health}\n  damage: ${m.damage}\n  speed: ${m.speed}\n` }; }
      if (path === "skills") return [["awaken", "hollow_king", ["spawn"], ["message \"has risen\"", "sound entity.wither.spawn", "particles soul_fire_flame count=80"]], ["ground_slam", "hollow_king", ["timer 8s"], ["particles dust shape=ring", "sound block.respawn_anchor.charge", "delay 1s", "particles explosion count=6", "damage 8 @nearby"]], ["summon_knights", "hollow_king", ["health 60%"], ["animation roar", "delay 15t", "summon grave_knight amount=2"]], ["shield_bash", "grave_knight", ["attack"], ["knockback 1.2"]], ["blink", "gold_goblin", ["damaged"], ["particles portal count=20", "teleport random", "delay 5t", "sound entity.enderman.teleport"]], ["charge", "wild_boar", ["timer 6s"], ["leap 1.1", "damage 4"]]].map(([id, mob, triggers, steps]) => ({ id, mob, triggers, steps }));
      if (path === "test/state") { const a = NB.demoRun; if (!a) return { running: false }; const sec = (Date.now() - a) / 1000, hits = Array.from({ length: Math.min(40, Math.floor(sec * 2)) }, (_, i) => ({ at: a + i * 500, amount: 3 + (i % 7), source: i % 4 === 0 ? "Training dummy" : "Lumi", skill: i % 5 === 0 ? "ground_slam" : undefined })), total = hits.reduce((n, h) => n + h.amount, 0), hp = Math.max(1, 600 - total * 4); return { running: true, mob: "hollow_king", name: "<#b266ff>The Hollow King", health: hp, maxHealth: 600, phase: hp < 360 ? 1 : 0, phaseName: hp < 360 ? "Enraged" : undefined, lastSkill: "ground_slam", seconds: sec, total, count: hits.length, skills: { ground_slam: Math.floor(sec / 3), awaken: 1 }, hits }; }
      if (path === "spawners") return [{ id: "crypt_gate", mob: "grave_knight", world: "world", x: 120, y: 64, z: -40, radius: 12, max: 6, interval: 600, enabled: true }, { id: "throne", mob: "hollow_king", world: "world_nether", x: 8, y: 72, z: 30, radius: 4, max: 1, interval: 36000, enabled: true }, { id: "forest", mob: "wild_boar", world: "world", x: -320, y: 70, z: 210, radius: 40, max: 10, interval: 900, enabled: false }];
      if (path === "active") return [{ uuid: "a", mob: "hollow_king", name: "<#b266ff>The Hollow King", world: "world_nether", x: 9, y: 72, z: 31, health: 412, maxHealth: 600, target: "Lumi" }, { uuid: "b", mob: "grave_knight", name: "Grave Knight", world: "world", x: 118, y: 64, z: -44, health: 60, maxHealth: 60, target: null }, { uuid: "c", mob: "grave_knight", name: "Grave Knight", world: "world", x: 124, y: 64, z: -38, health: 22, maxHealth: 60, target: "Korvak" }, { uuid: "d", mob: "gold_goblin", name: "Gold Goblin", world: "world", x: 90, y: 66, z: 12, health: 18, maxHealth: 18, target: null }];
    }
    if (method === "POST" && path === "test/start") { NB.demoRun = Date.now(); return { ok: true }; }
    if (method === "POST" && path === "test/stop") { NB.demoRun = null; return { ok: true }; }
    if (method === "POST" && path === "mob/save" && arguments[2] && arguments[2].dry) { const d = arguments[2]; return { ok: true, dry: true, yaml: `${d.id}:\n  type: ${d.type || "zombie"}\n  name: "${d.name || d.id}"\n  health: ${d.health ?? 20}\n` }; }
    return undefined;
  },
};

X.def(NB.id, {
  name: "NyxMobs", color: "#f87171", icon: "rotten_flesh", logo: "mod_nyxmobs", module: "NyxMobs",
  async load(s) {
    s.q = s.q || "";
    [s.status, s.mobs, s.skills, s.spawners, s.active] = await Promise.all(["status", "mobs", "skills", "spawners", "active"].map((r) => X.get(NB.id, r)));
    if (s.sel && !NB.sel(s)) s.sel = null;
  },
  kpis: (s) => [["zombie_spawn_egg", NB.mobs(s).length, t("x.nyxmobs.kpi.mobs")], ["blaze_powder", (s.skills || []).length, t("x.nyxmobs.kpi.skills")], ["spawner", (s.spawners || []).filter((p) => p.enabled).length, t("x.nyxmobs.kpi.spawners")], ["rotten_flesh", (s.active || []).length, t("x.nyxmobs.kpi.active")]],
  tabs: [
    { id: "mobs", icon: "zombie_spawn_egg", label: "x.nyxmobs.tab.mobs", count: (s) => NB.mobs(s).length, render: NBV.tab, after: NBV.after },
    { id: "forge", icon: "mace", label: "x.nyxmobs.tab.forge", render: NBF.tab, after: NBF.after },
    { id: "skills", icon: "blaze_powder", label: "x.nyxmobs.tab.skills", count: (s) => (s.skills || []).length, render: NBP.skillsTab },
    { id: "spawners", icon: "spawner", label: "x.nyxmobs.tab.spawners", count: (s) => (s.spawners || []).length, render: NBV.spawnersTab, after: NBV.spawnersAfter },
    { id: "arena", icon: "netherite_sword", label: "x.nyxmobs.tab.arena", render: NBF.arenaTab, after: NBF.arenaAfter },
    MCF.spec("nyxmobs"),
    { id: "active", icon: "rotten_flesh", label: "x.nyxmobs.tab.active", count: (s) => (s.active || []).length, render: NBV.activeTab, after: NBV.activeAfter },
  ],
  actions: {
    ...NBP.actions,
    ...NBF.actions,
    ...NBF.arenaActions,
    ...NBE.actions,
    ...NBV.actions,
    ...MCF.actions,
    select: (el, s) => { s.sel = el.dataset.xArg; X.render(); },
    reload: async () => { await X.post(NB.id, "reload"); toast(t("x.nyxmobs.reloaded")); await X.reload(NB.id); },
    refresh: async (el, s) => { s.active = await X.get(NB.id, "active"); X.render(); },
    spawn: async (el, s) => {
      const m = NB.sel(s); if (!m) return;
      const v = await X.dialog({ title: t("x.nyxmobs.spawnTitle", { name: esc(NB.name(m)) }), icon: "ender_eye", ok: t("x.nyxmobs.spawn"), body: `${X.f.player("player", t("x.nyxmobs.near"), NB.who())}${X.f.num("amount", t("x.nyxpack.wall.amount"), 1, { min: 1, max: 64 })}` });
      if (!v) return;
      await X.post(NB.id, "spawn", { mob: m.id, player: v.player, amount: v.amount }); toast(t("x.nyxmobs.spawned", { name: NB.name(m), player: v.player }));
      s.active = await X.get(NB.id, "active"); X.render();
    },
    yaml: async (el, s) => {
      const m = NB.sel(s); if (!m) return;
      const d = await X.get(NB.id, `mob/${encodeURIComponent(m.id)}`);
      await X.dialog({ title: esc(m.id), icon: "writable_book", ok: t("x.mod.close"), wide: true, body: `<pre class="nb-yaml">${esc(d && d.yaml || "")}</pre>` });
    },
    toggle: async (el, s) => {
      const p = (s.spawners || []).find((x) => x.id === el.dataset.xArg); if (!p) return;
      await X.post(NB.id, "spawner/toggle", { id: p.id, enabled: !p.enabled }); p.enabled = !p.enabled; toast(t(p.enabled ? "x.nyxmobs.turnedOn" : "x.nyxmobs.turnedOff", { id: p.id })); X.render();
    },
    kill: async (el, s) => {
      if (!await X.confirm({ title: t("x.nyxmobs.killTitle"), text: t("x.nyxmobs.killText"), ok: t("x.remove"), icon: "iron_sword" })) return;
      await X.post(NB.id, "kill", { uuid: el.dataset.xArg }); s.active = s.active.filter((a) => a.uuid !== el.dataset.xArg); toast(t("x.nyxmobs.killed")); X.render();
    },
    killall: async (el, s) => {
      if (!await X.confirm({ title: t("x.nyxmobs.killAll"), text: t("x.nyxmobs.killAllText", { n: s.active.length }), ok: t("x.remove"), icon: "tnt" })) return;
      await X.post(NB.id, "killall"); s.active = []; toast(t("x.nyxmobs.killed")); X.render();
    },
  },
  inputs: { search: (v, el, s) => { s.q = v.trim().toLowerCase(); X.swap("nb-grid", NBV.grid(s)); }, ...NBF.inputs, ...NBE.inputs, ...MCF.inputs, ...NBV.inputs },
  demo: NB.demo,
});
