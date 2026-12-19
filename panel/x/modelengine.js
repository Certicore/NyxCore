/* NyxCore — page ModelEngine (1.3, voir x/x.js).

   Onglet Modèles : tous les modèles chargés, grille façon inventaire (un objet du jeu qui évoque le modèle, couleur =
   nombre d'os) ; fiche : os, animations en pastilles (durée, boucle), boîte de collision comparée à un joueur, mobs
   MythicMobs qui le portent ; poser le modèle sur un mob ; recharger ModelEngine (meg reload).
   Onglet En jeu : les entités qui portent un modèle, sur la carte 3D du vrai terrain (x/voxel.js) et en liste ;
   téléportation, retrait d'un modèle ou de tous, mise à mort (jamais d'un joueur).
   Onglet MythicMobs : poser ou retirer un modèle sur un mob (compétence model{mid=…} @self ~onSpawn dans son fichier,
   puis mm reload). API : ModelEnginePage.java. */
"use strict";

const meId = "modelengine";
/** Complexité d'un modèle (nombre d'os) : seuil, couleur, clé de texte. */
const ME_TIERS = [[0, "#9ca3af", "tiny"], [10, "#4ade80", "simple"], [24, "#38bdf8", "detailed"], [45, "#c084fc", "complex"], [70, "#f97316", "epic"]];
/** Un objet du jeu qui évoque le modèle, d'après son nom (sinon un porte-armure). */
const ME_ICONS = [[/dragon|wyvern|drake/, "phantom_membrane"], [/warden|sculk/, "sculk_catalyst"], [/shaman|mage|wizard|witch/, "blaze_rod"], [/merchant|trader|shop/, "emerald"],
  [/goblin|orc|bandit/, "gold_nugget"], [/golem/, "iron_ingot"],
  [/spider/, "spider_eye"], [/fire|flame|ember/, "blaze_powder"], [/ship|boat/, "oak_boat"], [/frost|ice|lich/, "snowball"], [/chest|treasure|loot/, "barrel"],
  [/tree|forest|ent\b/, "oak_sapling"], [/mushroom/, "red_mushroom"], [/crystal|gem/, "amethyst_shard"], [/skeleton|bone/, "bone"], [/player|steve|alex/, "armor_stand"]];
const ME_STATES = ["idle", "walk", "strafe", "jump_start", "jump", "jump_end", "hover", "fly", "spawn", "death"];
const meModel = (s, id) => (s.models || []).find((m) => m.id === id) || null;
const meAct = (s, uuid) => (s.active || []).find((a) => a.uuid === uuid) || null;
const meTier = (m) => { let k = ME_TIERS[0]; for (const x of ME_TIERS) if ((m.bones || 0) >= x[0]) k = x; return k; };
const meCol = (m) => (m ? meTier(m)[1] : "#6b6772");
const meIcon = (id) => { const low = String(id).toLowerCase(); for (const [re, icon] of ME_ICONS) if (re.test(low)) return icon; return "armor_stand"; };
const meEgg = (type) => (type === "player" ? "armor_stand" : texUrl(`${type}_spawn_egg`) ? `${type}_spawn_egg` : type === "armor_stand" ? "armor_stand" : "spawner");
const meName = (a) => a.name || a.mythic || a.type;
const meShown = (s) => (s.models || []).filter((m) => (s.internal || !m.internal) && (!s.q || m.id.toLowerCase().includes(s.q)));
const meWorlds = (s) => { const set = new Set((s.active || []).map((a) => a.world)); if (!set.size) set.add("world"); return [...set].sort((a, b) => (a === "world" ? -1 : b === "world" ? 1 : a.localeCompare(b))); };
const meWait = (ms) => new Promise((r) => setTimeout(r, api.mode === "live" ? ms : 0));

async function meLoadModels(s) { s.models = await X.get(meId, "models"); if (s.sel && !meModel(s, s.sel)) s.sel = null; }
async function meLoadActive(s) {
  s.active = await X.get(meId, "active");
  if (s.asel && !meAct(s, s.asel)) s.asel = null;
  if (!meWorlds(s).includes(s.aworld)) s.aworld = meWorlds(s)[0];
}
async function meLoadMythic(s) { s.mythic = await X.get(meId, "mythic"); }

X.def(meId, {
  name: "ModelEngine", color: "#f97316", icon: "armor_stand", photo: "heros-crepuscule",
  async load(s) {
    s.q = s.q || "";
    await Promise.all([meLoadModels(s), meLoadMythic(s), meLoadActive(s)]);
  },
  kpis: (s) => [["armor_stand", s.models.length, t("x.modelengine.kpi.models")],
    ["goat_horn", s.models.reduce((n, m) => n + (m.animations || []).length, 0), t("x.modelengine.kpi.anims")],
    ["ender_eye", (s.active || []).length, t("x.modelengine.kpi.active")],
    ["zombie_spawn_egg", ((s.mythic && s.mythic.mobs) || []).filter((m) => m.models.length).length, t("x.modelengine.kpi.mobs")]],
  tabs: [
    { id: "models", icon: "armor_stand", label: "x.modelengine.tab.models", count: (s) => meShown(s).length, render: meModelsTab, after: meModelsAfter },
    { id: "active", icon: "ender_eye", label: "x.modelengine.tab.active", count: (s) => (s.active || []).length, render: meActiveTab, after: meActiveAfter },
    { id: "mythic", icon: "zombie_spawn_egg", label: "x.modelengine.tab.mythic", count: (s) => ((s.mythic && s.mythic.mobs) || []).filter((m) => m.models.length).length, render: meMythicTab },
  ],
  actions: {
    select: (el, s) => { s.sel = s.sel === el.dataset.xArg ? null : el.dataset.xArg; X.render(); },
    internal: (el, s) => { s.internal = !s.internal; X.render(); },
    reload: async (el, s) => {
      el.disabled = true;
      await X.post(meId, "reload");
      toast(t("x.modelengine.reloading"));
      await meWait(2500);
      await X.reload(meId);
    },
    linkdlg: (el, s) => meLinkDialog(s, el.dataset.xArg || s.sel),
    link: async (el, s) => {
      const v = X.vals(el.closest(".me-linkbox"));
      await meLink(s, v.mob, v.model, true);
    },
    unlink: async (el, s) => {
      const mob = el.dataset.mob, model = el.dataset.model;
      if (!await X.confirm({ title: t("x.modelengine.unlinkTitle", { model: esc(model), mob: esc(mob) }), text: t("x.modelengine.unlinkText"), ok: t("x.remove"), icon: "shears" })) return;
      await meLink(s, mob, model, false);
    },
    // en jeu
    world: (el, s) => { s.aworld = el.dataset.xArg; s.asel = null; s.vxArea = null; X.render(); },
    aselect: (el, s) => { s.asel = s.asel === el.dataset.xArg ? null : el.dataset.xArg; X.render(); },
    refresh: async (el, s) => { await meLoadActive(s); X.render(); toast(t("x.modelengine.refreshed", { n: s.active.length })); },
    teleport: async (el, s) => {
      const a = meAct(s, s.asel); if (!a) return;
      await X.post(meId, `active/${a.uuid}/teleport`);
      toast(t("x.modelengine.teleported", { name: meName(a) }));
    },
    unmodel: async (el, s) => {
      const a = meAct(s, s.asel); if (!a) return;
      const model = el.dataset.xArg || "";
      if (!model && !await X.confirm({ title: t("x.modelengine.unmodelAllTitle", { name: esc(meName(a)) }), text: t("x.modelengine.unmodelAllText"), ok: t("x.remove"), icon: "shears" })) return;
      await X.post(meId, `active/${a.uuid}/remove`, model ? { model } : {});
      a.models = model ? a.models.filter((x) => x !== model) : [];
      if (!a.models.length) { s.active = s.active.filter((x) => x !== a); s.asel = null; }
      toast(model ? t("x.modelengine.unmodeled", { model, name: meName(a) }) : t("x.modelengine.unmodeledAll", { name: meName(a) })); X.render();
    },
    kill: async (el, s) => {
      const a = meAct(s, s.asel); if (!a || a.player) return;
      if (!await X.confirm({ title: t("x.modelengine.killTitle", { name: esc(meName(a)) }), text: t("x.modelengine.killText"), ok: t("x.modelengine.kill"), icon: "iron_sword" })) return;
      await X.post(meId, `active/${a.uuid}/kill`);
      s.active = s.active.filter((x) => x !== a); s.asel = null;
      toast(t("x.modelengine.killed", { name: meName(a) })); X.render();
    },
  },
  inputs: {
    search: (v, el, s) => { s.q = v.trim().toLowerCase(); X.swap("me-grid", meGrid(s)); },
  },
  demo: meDemo,
});

/* =====================================================================================================================
   onglet Modèles
   ===================================================================================================================== */
function meModelsTab(s) {
  const sel = meModel(s, s.sel), internal = (s.models || []).filter((m) => m.internal).length;
  return `<div class="me-top"><p class="dim me-lead">${t("x.modelengine.modelsLead")}</p><div class="me-tools">${X.search("search", s.q, t("x.modelengine.search"))}
    ${internal ? `<button class="me-toggle ${s.internal ? "on" : ""}" data-x-act="internal">${itemIcon("command_block")}<span>${t("x.modelengine.internal")}</span><em>${internal}</em></button>` : ""}
    ${X.btn(t("x.modelengine.reload"), "reload", { kind: "ghost", icon: "recovery_compass", title: t("x.modelengine.reloadHint") })}</div></div>
  <div class="x-split wide">
    <div class="me-left">
    ${sel ? X.card(t("x.m3.title", { id: esc(sel.id) }), X.model3d("me", { height: 440 }), { icon: "armor_stand", cls: "me-stage",
      tools: `<span class="x-pill">${t("x.m3.real")}</span>` }) : ""}
    ${X.card(t("x.modelengine.gallery"), meGrid(s), { icon: "armor_stand", part: "me-grid", cls: "me-grid-card",
      tools: `<span class="me-legend">${ME_TIERS.map(([, c, k]) => `<i style="--l:${c}" title="${esc(t(`x.modelengine.tier.${k}`))}"></i>`).join("")}<b>${t("x.modelengine.bones")}</b></span>` })}
    </div>
    ${sel ? meDetail(s, sel) : meIdle(s)}
  </div>`;
}
/** La scène 3D du modèle choisi (x/model3d.js : le fichier Blockbench lu par GET bbmodel/<id>). */
function meModelsAfter(s) {
  const m = meModel(s, s.sel);
  if (!m || typeof X.modelDraw !== "function") return;
  X.modelDraw("me", { page: meId, id: m.id, hitbox: m.hitbox ? { w: Math.max(m.hitbox[0], m.hitbox[2] || 0), h: m.hitbox[1] } : null });
}
function meGrid(s) {
  const list = meShown(s);
  if (!list.length) return X.empty(s.q ? "x.noMatch" : "x.modelengine.noModels", "armor_stand");
  return `<div class="me-inv">${list.map((m) => `<div class="me-cell ${m.id === s.sel ? "on" : ""}">
      ${X.slot({ icon: meIcon(m.id), r: meCol(m), on: m.id === s.sel, arg: m.id, title: m.id, badge: (m.mobs || []).length ? fmtNum(m.mobs.length) : "" })}
      <span style="--l:${meCol(m)}">${esc(m.id)}</span><small>${t("x.modelengine.bonesN", { n: m.bones })} · ${t("x.modelengine.animsN", { n: (m.animations || []).length })}</small></div>`).join("")}</div>`;
}
function meIdle(s) {
  const anims = s.models.reduce((n, m) => n + (m.animations || []).length, 0);
  return `<aside class="card x-detail" style="--r:#f97316">
    <div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("armor_stand")}</div>
    <h2>${t("x.modelengine.idleTitle")}</h2><p class="x-detail-sub">${t("x.modelengine.idle", { n: s.models.length })}</p>
    <div class="x-stats">${X.stat(t("x.modelengine.kpi.models"), fmtNum(s.models.length), "armor_stand")}${X.stat(t("x.modelengine.kpi.anims"), fmtNum(anims), "goat_horn")}
      ${X.stat(t("x.modelengine.kpi.active"), fmtNum((s.active || []).length), "ender_eye")}</div>
    <div class="x-detail-act">${X.btn(t("x.modelengine.reload"), "reload", { kind: "primary", icon: "recovery_compass" })}</div>
  </aside>`;
}
/** Boîte de collision à côté d'un joueur (1,8 bloc), à l'échelle. */
function meSize(m) {
  if (!m.hitbox) return "";
  const [w, h, d] = m.hitbox, top = Math.max(h, 1.8), px = (v) => Math.max(4, Math.round((v / top) * 120));
  return `<div class="me-size"><div class="me-size-col"><i class="me-p" style="height:${px(1.8)}px;width:${px(.6)}px"></i><small>${t("x.modelengine.player")}</small></div>
    <div class="me-size-col"><i class="me-m" style="height:${px(h)}px;width:${Math.min(220, px(Math.max(w, d)))}px"></i><small>${esc(m.id)}</small></div>
    <div class="me-size-txt"><b class="mono">${fmtNum(w)} × ${fmtNum(h)} × ${fmtNum(d)}</b><span>${t("x.modelengine.timesPlayer", { n: fmtNum(Math.round((h / 1.8) * 10) / 10) })}</span></div></div>`;
}
function meDetail(s, m) {
  const [, col, tier] = meTier(m), anims = m.animations || [], mobs = m.mobs || [], mythic = s.mythic && s.mythic.enabled;
  const sec = (title, n, body) => `<div class="me-sec"><h4>${title}${n != null ? ` <em>${n}</em>` : ""}</h4>${body}</div>`;
  return X.detail({
    icon: meIcon(m.id), r: col, title: m.id, sub: `${t("x.modelengine.bonesN", { n: m.bones })} · ${t("x.modelengine.animsN", { n: anims.length })}`,
    tags: [X.tag(t(`x.modelengine.tier.${tier}`), tier === "epic" ? "gold" : tier === "complex" ? "ether" : tier === "detailed" ? "blue" : tier === "simple" ? "green" : ""),
      m.internal ? X.tag(t("x.modelengine.internal")) : "", mobs.length ? X.tag(t("x.modelengine.onMobs", { n: mobs.length }), "red") : ""].filter(Boolean),
    stats: [[t("x.modelengine.bones"), fmtNum(m.bones), "bone"], [t("x.modelengine.kpi.anims"), fmtNum(anims.length), "goat_horn"],
      [t("x.modelengine.hitbox"), m.hitbox ? `<span class="mono">${m.hitbox.map((v) => fmtNum(v)).join(" × ")}</span>` : "—", "scaffolding"],
      [t("x.modelengine.eye"), m.eye != null ? t("x.modelengine.blocks", { n: fmtNum(m.eye) }) : "—", "ender_eye"],
      [t("x.modelengine.shadow"), m.shadow != null ? t("x.modelengine.blocks", { n: fmtNum(m.shadow) }) : "—", "black_dye"]],
    body: `${meSize(m)}
      ${sec(t("x.modelengine.animations"), anims.length, anims.length ? `<div class="me-anims">${anims.map((a) => `<span class="me-anim ${ME_STATES.includes(a.name) ? "state" : ""}" data-m3-for="me" data-m3-play="${esc(a.name)}" title="${esc(t("x.m3.playHint"))} · ${esc(t(`x.modelengine.loop.${a.loop}`) || a.loop)}">
          <i class="${esc(a.loop)}">${a.loop === "loop" ? "⟲" : a.loop === "hold" ? "■" : "▶"}</i><b>${esc(a.name)}</b><em>${fmtNum(a.length)} s</em></span>`).join("")}</div>
          <p class="me-note">${t("x.modelengine.animsNote")}</p>` : `<p class="dim">${t("x.modelengine.noAnims")}</p>`)}
      ${mythic ? sec(t("x.modelengine.usedBy"), mobs.length, mobs.length ? `<div class="me-mobs">${mobs.map((id) => { const mob = ((s.mythic && s.mythic.mobs) || []).find((x) => x.id === id);
        return `<span>${itemIcon(mob ? meMobEgg(mob.type) : "zombie_spawn_egg")}<b>${esc(mob ? mob.name : id)}</b><button class="me-x" data-x-act="unlink" data-mob="${esc(id)}" data-model="${esc(m.id)}" title="${esc(t("x.remove"))}">×</button></span>`; }).join("")}</div>`
        : `<p class="dim">${t("x.modelengine.noMobs")}</p>`) : ""}`,
    actions: `${mythic ? X.btn(t("x.modelengine.putOnMob"), "linkdlg", { kind: "primary", icon: "zombie_spawn_egg", arg: m.id }) : ""}${X.btn(t("x.modelengine.reload"), "reload", { icon: "recovery_compass", title: t("x.modelengine.reloadHint") })}`,
  });
}
const meMobEgg = (type) => { const low = String(type || "").toLowerCase(); for (const c of [low, low.replace(/^baby_/, "")]) if (texUrl(`${c}_spawn_egg`)) return `${c}_spawn_egg`; return "zombie_spawn_egg"; };

/* =====================================================================================================================
   onglet En jeu (carte 3D)
   ===================================================================================================================== */
function meActiveTab(s) {
  const worlds = meWorlds(s), list = (s.active || []).filter((a) => a.world === s.aworld), sel = meAct(s, s.asel);
  const chips = `<div class="me-chips">${worlds.map((w) => `<button class="me-toggle ${w === s.aworld ? "on" : ""}" data-x-act="world" data-x-arg="${esc(w)}">
      ${itemIcon(worldIcon(w))}<span>${esc(w)}</span><em>${(s.active || []).filter((a) => a.world === w).length}</em></button>`).join("")}</div>`;
  const map = typeof X.voxel === "function" ? X.voxel("me", { height: 430 }) : X.empty("x.modelengine.noMap", "filled_map");
  return `<div class="me-top">${chips}<div class="me-tools">${X.btn(t("x.refresh"), "refresh", { kind: "ghost", icon: "recovery_compass" })}</div></div>
  <div class="x-split wide">
    <div class="me-left">
      ${X.card(t("x.modelengine.mapOf", { world: esc(s.aworld || "") }), map, { icon: "filled_map", cls: "me-map-card", tools: `<span class="x-pill">${t("x.modelengine.mapHint")}</span>` })}
      ${X.card(t("x.modelengine.tab.active"), X.rows(list, (a) => X.row({
        icon: a.player ? null : meEgg(a.type), who: a.player ? a.name : null, act: "aselect", arg: a.uuid, on: a.uuid === s.asel, r: meCol(meModel(s, a.models[0])),
        title: esc(meName(a)), sub: `${a.models.map((x) => `<span class="mono">${esc(x)}</span>`).join(", ")} · <span class="mono">${a.at.join(" ")}</span>`,
        meta: `${a.mythic ? X.tag(esc(a.mythic), "red") : ""}${a.player ? X.tag(t("x.player"), "blue") : X.tag(esc(a.type))}`,
      }), "x.modelengine.noActive"), { icon: "ender_eye" })}
    </div>
    ${sel ? meActDetail(s, sel) : `<aside class="card x-detail" style="--r:#f97316"><div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("ender_eye")}</div>
      <h2>${esc(s.aworld || "")}</h2><p class="x-detail-sub">${t("x.modelengine.activeIdle", { n: list.length })}</p>
      <div class="x-stats">${X.stat(t("x.modelengine.tab.active"), fmtNum(list.length), "ender_eye")}${X.stat(t("x.modelengine.mythicOnes"), fmtNum(list.filter((a) => a.mythic).length), "zombie_spawn_egg")}
        ${X.stat(t("x.modelengine.players"), fmtNum(list.filter((a) => a.player).length), "armor_stand")}</div></aside>`}
  </div>`;
}
function meActDetail(s, a) {
  const col = meCol(meModel(s, a.models[0]));
  return X.detail({
    icon: a.player ? null : meEgg(a.type), head: a.player ? a.name : null, r: col, title: meName(a), sub: `${esc(a.type)} · ${esc(a.world)} · <span class="mono">${a.at.join(" ")}</span>`,
    tags: [X.tag(t("x.modelengine.modelsN", { n: a.models.length }), "gold"), a.mythic ? X.tag(`MythicMobs · ${esc(a.mythic)}`, "red") : "", a.player ? X.tag(t("x.player"), "blue") : ""].filter(Boolean),
    stats: [[t("x.modelengine.entity"), esc(a.type), meEgg(a.type)], [t("x.modelengine.health"), a.health != null ? fmtNum(a.health) : "—", "golden_apple"],
      [t("x.world"), esc(a.world), worldIcon(a.world)], [t("x.modelengine.position"), `<span class="mono">${a.at.join(" ")}</span>`, "compass"],
      ["UUID", `<span class="mono">${esc(a.uuid.slice(0, 8))}…</span>`, "name_tag"]],
    body: `<div class="me-sec"><h4>${t("x.modelengine.wears")} <em>${a.models.length}</em></h4><div class="me-mobs">${a.models.map((x) => `<span>${itemIcon(meIcon(x))}<b>${esc(x)}</b>
      <button class="me-x" data-x-act="unmodel" data-x-arg="${esc(x)}" title="${esc(t("x.modelengine.removeModel"))}">×</button></span>`).join("")}</div></div>`,
    actions: `${X.btn(t("x.teleport"), "teleport", { kind: "primary", icon: "ender_pearl", disabled: api.mode === "live" && !api.me.inGame, title: api.me.inGame || api.mode !== "live" ? "" : t("x.modelengine.notInGame") })}
      ${X.btn(t("x.modelengine.removeAll"), "unmodel", { icon: "shears" })}${X.btn(t("x.modelengine.kill"), "kill", { kind: "danger", icon: "iron_sword", disabled: a.player, title: a.player ? t("x.modelengine.noKillPlayer") : "" })}`,
  });
}
function mePad(b, min = 112) {
  const w = b[2] - b[0], h = b[3] - b[1], pad = Math.max(20, Math.round(Math.max(w, h) * .3));
  const cx = (b[0] + b[2]) / 2, cz = (b[1] + b[3]) / 2, half = Math.max(min / 2, Math.max(w, h) / 2 + pad);
  return [Math.round(cx - half), Math.round(cz - half), Math.round(cx + half), Math.round(cz + half)];
}
function meArea(s, list) {
  const sel = meAct(s, s.asel);
  if (sel && sel.world === s.aworld) {
    const [x, , z] = sel.at, a = s.vxArea;
    if (!a || x < a[0] + 8 || x > a[2] - 8 || z < a[1] + 8 || z > a[3] - 8) s.vxArea = mePad([x, z, x, z]);
    return s.vxArea;
  }
  if (s.vxArea) return s.vxArea;
  if (!list.length) return (s.vxArea = mePad([0, 0, 0, 0]));
  const sorted = [...list].sort((a, b) => Math.hypot(a.at[0], a.at[2]) - Math.hypot(b.at[0], b.at[2]));
  let b = [sorted[0].at[0], sorted[0].at[2], sorted[0].at[0], sorted[0].at[2]];
  for (const a of sorted.slice(1)) {
    const n = [Math.min(b[0], a.at[0]), Math.min(b[1], a.at[2]), Math.max(b[2], a.at[0]), Math.max(b[3], a.at[2])];
    if (n[2] - n[0] <= 120 && n[3] - n[1] <= 120) b = n;
  }
  return (s.vxArea = mePad(b));
}
function meActiveAfter(s) {
  if (typeof X.voxelDraw !== "function" || !s.aworld) return;
  const list = (s.active || []).filter((a) => a.world === s.aworld), area = meArea(s, list), sel = meAct(s, s.asel);
  const inside = list.filter((a) => a.at[0] >= area[0] && a.at[0] <= area[2] && a.at[2] >= area[1] && a.at[2] <= area[3]);
  const markers = inside.map((a) => ({ id: a.uuid, at: [a.at[0], a.at[1] + 1, a.at[2]], color: meCol(meModel(s, a.models[0])), label: `${meName(a)} · ${a.models[0]}`,
    icon: meIcon(a.models[0]), on: a.uuid === s.asel }));
  X.voxelDraw("me", { page: meId, world: s.aworld, area, markers, onPick: (id) => { s.asel = id; X.render(); } }).then(() => {
    if (sel && inside.includes(sel)) X.voxelFocus("me", [sel.at[0], null, sel.at[2]]);
  }).catch(() => {});
}

/* =====================================================================================================================
   onglet MythicMobs (lien)
   ===================================================================================================================== */
async function meLink(s, mob, model, add) {
  if (!mob || !model) { toast(t("x.modelengine.err.pick"), true); return; }
  await X.post(meId, `link/${encodeURIComponent(mob)}/${add ? "add" : "remove"}`, { model });
  toast(add ? t("x.modelengine.linked", { model, mob }) : t("x.modelengine.unlinked", { model, mob }));
  await meWait(400);
  await Promise.all([meLoadMythic(s), meLoadModels(s)]);
  X.render();
}
async function meLinkDialog(s, model) {
  const mobs = ((s.mythic && s.mythic.mobs) || []).filter((m) => !m.models.includes(model));
  const v = await X.dialog({
    title: t("x.modelengine.linkTitle", { model: esc(model) }), lead: t("x.modelengine.linkLead"), icon: "zombie_spawn_egg", color: "#f97316", ok: t("x.modelengine.put"),
    body: `${X.f.select("mob", t("x.modelengine.mob"), (mobs[0] || {}).id || "", mobs.map((m) => [m.id, `${m.name} (${m.id})`]), { wide: true })}<input type="hidden" name="model" value="${esc(model)}">`,
    check: (v) => (!v.mob ? t("x.modelengine.err.pick") : null),
  });
  if (v) await meLink(s, v.mob, v.model, true);
}
function meMythicTab(s) {
  const my = s.mythic || { enabled: false, mobs: [] };
  if (!my.enabled) return X.card(t("x.modelengine.tab.mythic"), X.empty("x.modelengine.noMythic", "zombie_spawn_egg"), { icon: "zombie_spawn_egg" });
  const withModel = my.mobs.filter((m) => m.models.length), models = (s.models || []).filter((m) => !m.internal);
  return `<div class="x-split">
    ${X.card(t("x.modelengine.linkedMobs"), X.rows(withModel, (m) => X.row({
      icon: meMobEgg(m.type), title: esc(m.name), sub: `<span class="mono">${esc(m.id)}</span> · ${esc(m.type)}`, r: "#f97316",
      meta: `<span class="me-mobs">${m.models.map((x) => `<span>${itemIcon(meIcon(x))}<b>${esc(x)}</b><button class="me-x" data-x-act="unlink" data-mob="${esc(m.id)}" data-model="${esc(x)}" title="${esc(t("x.remove"))}">×</button></span>`).join("")}</span>`,
    }), "x.modelengine.noLinked"), { icon: "zombie_spawn_egg", tools: X.tag(t("x.modelengine.mobsN", { n: my.mobs.length })) })}
    <aside class="card x-detail me-linkbox" style="--r:#f97316">
      <div class="x-detail-art me-link-art"><div class="x-detail-glow"></div>${itemIcon("zombie_spawn_egg")}<b>+</b>${itemIcon("armor_stand")}</div>
      <h2>${t("x.modelengine.linkBox")}</h2><p class="x-detail-sub">${t("x.modelengine.linkLead")}</p>
      <div class="x-form me-form">${X.f.select("mob", t("x.modelengine.mob"), (my.mobs[0] || {}).id || "", my.mobs.map((m) => [m.id, `${m.name} (${m.id})`]), { wide: true })}
        ${X.f.select("model", t("x.modelengine.model"), (models[0] || {}).id || "", models.map((m) => [m.id, m.id]), { wide: true })}</div>
      <pre class="me-code">- model{mid=<b>${esc((models[0] || {}).id || "…")}</b>} @self ~onSpawn</pre>
      <p class="me-note">${t("x.modelengine.linkNote")}</p>
      <div class="x-detail-act">${X.btn(t("x.modelengine.put"), "link", { kind: "primary", icon: "anvil", disabled: !models.length || !my.mobs.length })}</div>
    </aside>
  </div>`;
}
document.addEventListener("change", (e) => { // l'aperçu de la ligne écrite suit le modèle choisi
  const box = e.target.closest && e.target.closest(".me-linkbox");
  if (box && e.target.name === "model") box.querySelector(".me-code b").textContent = e.target.value;
});

/* =====================================================================================================================
   maquette (sans plugin)
   ===================================================================================================================== */
let MED = null;
function meDemoDB() {
  if (MED) return MED;
  const A = (spec) => spec.split(" ").map((x) => { const [name, length, loop] = x.split(":"); return { name, length: Number(length), loop: loop || "once" }; });
  const M = (id, bones, anims, hitbox, eye, shadow, extra = {}) => ({ id, bones, animations: A(anims), hitbox, eye, shadow, internal: false, mobs: [], ...extra });
  MED = {
    models: [
      M("hollow_warden", 64, "idle:4:loop walk:1.6:loop spawn:3.5 attack_slam:1.2 sonic_boom:2.4 roar:3 sniff:2.2 death:2.8:hold", [1.6, 3.4, 1.6], 3, 1.2),
      M("forest_wyvern", 48, "idle:3:loop fly:1.2:loop hover:2:loop glide:2.4:loop dive:1.1 bite:.8 roar:2.6 death:3:hold", [2.4, 1.8, 2.4], 1.4, 1.4),
      M("goblin", 18, "idle:2:loop walk:1:loop run:.6:loop attack:.7 steal:1.4 death:1.5:hold", [.6, 1, .6], .85, .4),
      M("goblin_shaman", 26, "idle:2.4:loop walk:1.1:loop cast_hex:1.8 summon:2.6 death:1.8:hold", [.7, 1.3, .7], 1.1, .45),
      M("crystal_spider", 34, "idle:2:loop walk:.8:loop attack:.6 web_shot:1.2 death:1.4:hold", [1.8, .9, 1.8], .6, .9),
      M("forest_golem", 40, "idle:3:loop walk:1.8:loop smash:1.6 regrow:4 death:3.2:hold", [1.6, 3, 1.6], 2.6, 1.1),
      M("frost_lich", 52, "idle:3.2:loop float:2.4:loop cast_frost_nova:2.2 teleport:1 summon:2.8 death:3.6:hold", [.8, 2.4, .8], 2.1, .6),
      M("pirate_ship", 22, "idle:6:loop sail:4:loop cannon_fire:1.4", [6, 5, 14], 4, 4),
      M("mushroom_merchant", 20, "idle:3:loop talk:2:loop wave:1.4", [.8, 1.6, .8], 1.4, .5),
      M("treasure_chest", 6, "idle_glow:2:loop open:.8:hold close:.6", [1, 1, 1], .8, .5),
      M("ember_wisp", 9, "idle:1.6:loop flicker:.5:loop fade:1:hold", [.5, .5, .5], .3, 0),
      M("internal_fire", 2, "", null, null, 0, { internal: true }),
    ],
    mythic: { enabled: true, mobs: [["AngrySludge", "Angry Sludge", "slime"], ["BoneArcher", "Bone Archer", "stray"], ["CryptGhoul", "Crypt Ghoul", "husk"], ["ForestWyvern", "Forest Wyvern", "phantom", "forest_wyvern"],
      ["GoblinScout", "Goblin Scout", "baby_zombie", "goblin"], ["GoblinShaman", "Goblin Shaman", "zombie", "goblin_shaman"], ["Lichling", "Lichling", "evoker"], ["MagmaGolem", "Magma Golem", "iron_golem"],
      ["SkeletonKing", "Skeleton King", "wither_skeleton"], ["TheHollowWarden", "The Hollow Warden", "warden", "hollow_warden"], ["VoidStalker", "Void Stalker", "enderman"]]
      .map(([id, name, type, model]) => ({ id, name, type, models: model ? [model] : [] })) },
    active: [
      ["b1f0c3a2-7d1e-4c55-9a10-3f2b9e0d1a01", "world", [-70, 66, 50], "warden", "The Hollow Warden", "TheHollowWarden", ["hollow_warden"], 2380],
      ["c2a1d4b3-8e2f-4d66-8b21-4a3c0f1e2b02", "world", [36, 71, -24], "zombie", "Goblin Scout", "GoblinScout", ["goblin"], 24],
      ["d3b2e5c4-9f30-4e77-9c32-5b4d1a2f3c03", "world", [31, 70, -29], "zombie", "Goblin Scout", "GoblinScout", ["goblin"], 19],
      ["e4c3f6d5-0a41-4f88-8d43-6c5e2b3a4d04", "world", [39, 70, -31], "zombie", "Goblin Scout", "GoblinScout", ["goblin"], 24],
      ["f5d4a7e6-1b52-4a99-9e54-7d6f3c4b5e05", "world", [47, 72, -41], "zombie", "Goblin Shaman", "GoblinShaman", ["goblin_shaman"], 40],
      ["a6e5b8f7-2c63-4baa-8f65-8e7a4d5c6f06", "world", [6, 67, 9], "wandering_trader", "Mycelia", null, ["mushroom_merchant"], 20],
      ["b7f6c9a8-3d74-4cbb-9a76-9f8b5e6d7a07", "world", [-22, 66, 16], "armor_stand", null, null, ["treasure_chest"], 20],
      ["c8a7d0b9-4e85-4dcc-8b87-a09c6f7e8b08", "world", [14, 71, 3], "player", "Hugo", null, ["frost_lich", "ember_wisp"], 20],
      ["d9b8e1c0-5f96-4edd-9c98-b1ad7a8f9c09", "world_nether", [12, 71, -6], "magma_cube", "Ember Wisp", null, ["ember_wisp"], 16],
    ].map(([uuid, world, at, type, name, mythic, models, health]) => ({ uuid, world, at, type, name, player: type === "player", models, mythic, health })),
  };
  return MED;
}
function meDemo(method, path, body) {
  const db = meDemoDB();
  const usage = (id) => db.mythic.mobs.filter((m) => m.models.includes(id)).map((m) => m.id);
  if (method === "GET") {
    if (path === "models") return db.models.map((m) => ({ ...m, mobs: usage(m.id) }));
    if (path === "active") return db.active;
    if (path === "mythic") return db.mythic;
    return undefined;
  }
  if (path === "reload") return { ok: true, reload: true };
  const [kind, id, verb] = path.split("/");
  if (kind === "link") {
    const mob = db.mythic.mobs.find((m) => m.id === decodeURIComponent(id)); if (!mob) throw new Error("missing");
    if (verb === "add") { if (mob.models.includes(body.model)) throw new Error("exists"); mob.models.push(body.model); }
    else { if (!mob.models.includes(body.model)) throw new Error("missing"); mob.models = mob.models.filter((x) => x !== body.model); }
    return { ok: true, reload: true };
  }
  if (kind === "active") {
    const a = db.active.find((x) => x.uuid === id); if (!a) throw new Error("missing");
    if (verb === "remove") { a.models = body.model ? a.models.filter((x) => x !== body.model) : []; if (!a.models.length) db.active = db.active.filter((x) => x !== a); }
    if (verb === "kill") db.active = db.active.filter((x) => x !== a);
    return { ok: true };
  }
  return undefined;
}
