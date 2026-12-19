/* NyxCore — page MythicMobs (1.3, voir x/x.js).

   Onglet Mobs : grille façon inventaire (œuf de la créature de base, couleur = dangerosité), filtre par fichier,
   recherche ; fiche : nom en jeu dans ses couleurs, vie, dégâts, armure, vitesse, faction, compétences, équipement et
   butins en vrais objets, modèles ModelEngine ; faire apparaître N mobs près d'un joueur ou à des coordonnées, modifier,
   créer (mobs/nyxcore.yml), tuer les vivants, supprimer.
   Onglet Objets : objets Mythic (matériau du jeu), description dans les couleurs du jeu, donner, créer, modifier, supprimer.
   Onglet Générateurs : carte 3D du vrai terrain (x/voxel.js), une épingle par générateur (œuf de son mob), le rayon
   d'apparition du générateur choisi en verre ; liste, fiche, création, réglages, marche/arrêt, apparition immédiate,
   téléportation, suppression.
   Onglet Compétences : liste en lecture, rechargement de MythicMobs. API : MythicMobsPage.java.
   Les écritures dans les fichiers de MythicMobs sont suivies de « mm reload » côté serveur : on relit ensuite. */
"use strict";

const mmId = "mythicmobs";
/** Dangerosité d'un mob : menace = vie + 10 × dégâts ; seuil, couleur, clé de texte, sorte de pastille. */
const MM_TIERS = [[0, "#9ca3af", "harmless", ""], [30, "#4ade80", "low", "green"], [90, "#38bdf8", "medium", "blue"],
  [200, "#c084fc", "high", "ether"], [500, "#ef4444", "deadly", "red"]];
const MM_NUM_OPTS = ["MovementSpeed", "KnockbackResistance", "FollowRange", "AttackSpeed"];
const MM_BOOL_OPTS = ["AlwaysShowName", "Glowing", "Invincible", "Silent", "NoAI", "PreventOtherDrops", "PreventSunburn", "PreventItemPickup", "Collidable"];
const MM_DESPAWN = ["true", "false", "persistent", "never", "chunk"];
const MM_EGG_ALIAS = { giant: "zombie", illusioner: "evoker", mushroom_cow: "mooshroom", snowman: "snow_golem", pig_zombie: "zombified_piglin" };

const mmThreat = (m) => (typeof m.health === "number" ? m.health : 20) + 10 * (typeof m.damage === "number" ? m.damage : 2);
const mmTier = (m) => { let k = MM_TIERS[0]; for (const x of MM_TIERS) if (mmThreat(m) >= x[0]) k = x; return k; };
const mmCol = (m) => (m ? mmTier(m)[1] : "#6b6772");
const mmEgg = (type) => {
  const low = String(type || "").toLowerCase();
  for (const c of [MM_EGG_ALIAS[low], low, low.replace(/^baby_/, "")]) if (c && texUrl(`${c}_spawn_egg`)) return `${c}_spawn_egg`;
  return "spawner";
};
const mmMob = (s, id) => (s.mobs || []).find((m) => m.id === id) || null;
const mmItem = (s, id) => (s.items || []).find((m) => m.id === id) || null;
const mmSp = (s, name) => (s.spawners || []).find((m) => m.name === name) || null;
const mmShown = (s) => (s.mobs || []).filter((m) => (!s.file || m.file === s.file) && (!s.q || `${m.id} ${m.name} ${m.type}`.toLowerCase().includes(s.q)));
const mmNum = (v) => (v == null || v === "" ? `<span class="dim">—</span>` : typeof v === "number" ? fmtNum(Math.round(v * 100) / 100) : `<span class="mono">${esc(v)}</span>`);
const mmPct = (c) => { const v = Number(c); return isFinite(v) ? `${fmtNum(Math.round(v * 1000) / 10)} %` : esc(c); };
const mmWait = () => new Promise((r) => setTimeout(r, api.mode === "live" ? 300 : 0));

/* ---------- couleurs du jeu (&a, &l, &#rrggbb ; jamais d'italique) ---------- */
const MM_MC = { 0: "#3a3a3a", 1: "#3b3bd6", 2: "#00aa00", 3: "#00aaaa", 4: "#cc2222", 5: "#aa00aa", 6: "#ffaa00", 7: "#aaaaaa", 8: "#6a6a6a",
  9: "#5555ff", a: "#55ff55", b: "#55ffff", c: "#ff5555", d: "#ff55ff", e: "#ffff55", f: "#ffffff" };
function mmColor(raw) {
  const s = String(raw || "").replace(/<[^<>]{1,80}>/g, "");
  let out = "", col = null, bold = false, buf = "";
  const flush = () => { if (buf) out += `<span style="${col ? `color:${col};` : ""}${bold ? "font-weight:800;" : ""}">${esc(buf)}</span>`; buf = ""; };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if ((ch === "&" || ch === "§") && i + 1 < s.length) {
      if (s[i + 1] === "#" && /^[0-9a-f]{6}$/i.test(s.substr(i + 2, 6))) { flush(); col = `#${s.substr(i + 2, 6)}`; bold = false; i += 7; continue; }
      const c = s[i + 1].toLowerCase();
      if (MM_MC[c]) { flush(); col = MM_MC[c]; bold = false; i++; continue; }
      if (c === "l") { flush(); bold = true; i++; continue; }
      if (c === "r") { flush(); col = null; bold = false; i++; continue; }
      if ("kmno".includes(c)) { i++; continue; } // brouillé, barré, souligné, italique : ignorés
    }
    buf += ch;
  }
  flush();
  return out;
}

/* ---------- chargement ---------- */
async function mmLoadMobs(s) {
  const r = await X.get(mmId, "mobs");
  Object.assign(s, { mobs: r.mobs, files: r.files, types: r.types, counts: r.counts });
  if (s.sel && !mmMob(s, s.sel)) s.sel = null;
  if (s.file && !s.files.includes(s.file)) s.file = "";
}
async function mmLoadItems(s) { s.items = await X.get(mmId, "items"); if (s.isel && !mmItem(s, s.isel)) s.isel = null; }
async function mmLoadSpawners(s) {
  s.spawners = await X.get(mmId, "spawners");
  if (s.spsel && !mmSp(s, s.spsel)) s.spsel = null;
  const worlds = mmSpWorlds(s);
  if (!worlds.includes(s.spWorld)) s.spWorld = worlds[0];
}
const mmSpWorlds = (s) => {
  const set = new Set((s.spawners || []).map((x) => x.world));
  if (!set.size) set.add(((api.state.online || []).find((p) => p.name === api.me.name) || {}).world || "world");
  return [...set].sort((a, b) => (a === "world" ? -1 : b === "world" ? 1 : a.localeCompare(b)));
};
const mmWorlds = (s) => [...new Set(["world", ...(api.state.online || []).map((p) => p.world), ...(s.spawners || []).map((x) => x.world)].filter(Boolean))];
const mmMe = () => (api.state.online || []).find((p) => p.name === api.me.name);
const mmMePos = () => { const me = mmMe(); return me ? [Math.round(me.x), Math.round(me.y), Math.round(me.z)] : [0, 64, 0]; };

X.def(mmId, {
  name: "MythicMobs", color: "#ef4444", icon: "zombie_spawn_egg", photo: "nuit-chateau",
  async load(s) {
    s.q = s.q || ""; s.iq = s.iq || ""; s.kq = s.kq || ""; s.file = s.file || "";
    await mmLoadMobs(s);
  },
  kpis: (s) => [["zombie_spawn_egg", s.mobs.length, t("x.mythicmobs.kpi.mobs")],
    ["bone", s.counts.alive || 0, t("x.mythicmobs.kpi.alive")],
    ["diamond_sword", s.items ? s.items.length : s.counts.items || 0, t("x.mythicmobs.kpi.items")],
    ["spawner", s.spawners ? s.spawners.length : s.counts.spawners || 0, t("x.mythicmobs.kpi.spawners")]],
  tabs: [
    { id: "mobs", icon: "zombie_spawn_egg", label: "x.mythicmobs.tab.mobs", count: (s) => s.mobs.length, render: mmMobsTab, after: (s) => { mmMobsAfter(s); } },
    { id: "items", icon: "diamond_sword", label: "x.mythicmobs.tab.items", count: (s) => (s.items ? s.items.length : s.counts.items),
      load: mmLoadItems, render: mmItemsTab },
    { id: "spawners", icon: "spawner", label: "x.mythicmobs.tab.spawners", count: (s) => (s.spawners ? s.spawners.length : s.counts.spawners),
      load: mmLoadSpawners, render: mmSpawnersTab, after: mmSpAfter },
    { id: "loot", icon: "bundle", label: "x.mythicmobs.tab.loot", count: (s) => (s.loot ? s.loot.length : null),
      load: (s) => Promise.all([mmLoadLoot(s), mmLoadCatalog(s), s.items ? null : mmLoadItems(s)]), render: mmLootTab },
    { id: "skills", icon: "enchanted_book", label: "x.mythicmobs.tab.skills", count: (s) => (s.skills ? s.skills.length : s.counts.skills),
      load: (s) => Promise.all([mmLoadSkills(s), mmLoadCatalog(s)]), render: mmSkillsTab },
  ],
  actions: {
    file: (el, s) => { s.file = el.dataset.xArg; X.render(); },
    m3model: (el, s) => { s.m3 = { mob: s.sel, model: el.dataset.xArg }; X.render(); },
    select: (el, s) => { s.sel = s.sel === el.dataset.xArg ? null : el.dataset.xArg; X.render(); },
    create: (el, s) => mmMobDialog(s, null),
    edit: (el, s) => mmMobDialog(s, mmMob(s, s.sel)),
    spawn: (el, s) => mmSpawnDialog(s, mmMob(s, el.dataset.xArg || s.sel)),
    kill: async (el, s) => {
      const m = mmMob(s, s.sel); if (!m) return;
      if (!await X.confirm({ title: t("x.mythicmobs.killTitle", { name: esc(m.name) }), text: t("x.mythicmobs.killText", { n: m.alive }), ok: t("x.mythicmobs.killOk"), icon: "iron_sword" })) return;
      const r = await X.post(mmId, `mobs/${encodeURIComponent(m.id)}/kill`);
      toast(t("x.mythicmobs.killed", { n: (r && r.killed) || 0, name: m.name }));
      await mmLoadMobs(s); X.render();
    },
    delete: async (el, s) => {
      const m = mmMob(s, s.sel); if (!m) return;
      if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(m.id) }), text: t("x.mythicmobs.deleteMobText", { file: esc(m.file) }) })) return;
      await X.post(mmId, `mobs/${encodeURIComponent(m.id)}/delete`);
      s.sel = null; toast(t("x.mythicmobs.mobDeleted", { name: m.id }));
      await mmLoadMobs(s); X.render();
    },
    reload: async (el, s) => {
      el.disabled = true;
      await X.post(mmId, "reload");
      toast(t("x.mythicmobs.reloading"));
      await new Promise((r) => setTimeout(r, api.mode === "live" ? 900 : 200));
      await X.reload(mmId);
    },
    // objets
    iselect: (el, s) => { s.isel = s.isel === el.dataset.xArg ? null : el.dataset.xArg; X.render(); },
    icreate: (el, s) => mmItemDialog(s, null),
    iedit: (el, s) => mmItemDialog(s, mmItem(s, s.isel)),
    igive: (el, s) => mmGiveDialog(s, mmItem(s, s.isel)),
    idelete: async (el, s) => {
      const it = mmItem(s, s.isel); if (!it) return;
      if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(it.id) }), text: t("x.mythicmobs.deleteItemText", { file: esc(it.file) }) })) return;
      await X.post(mmId, `items/${encodeURIComponent(it.id)}/delete`);
      s.isel = null; toast(t("x.mythicmobs.itemDeleted", { name: it.id }));
      await mmLoadItems(s); X.render();
    },
    // générateurs
    world: (el, s) => { s.spWorld = el.dataset.xArg; s.spsel = null; s.vxArea = null; X.render(); },
    spsel: (el, s) => { s.spsel = s.spsel === el.dataset.xArg ? null : el.dataset.xArg; X.render(); },
    spcreate: (el, s) => mmSpDialog(s, null),
    spedit: (el, s) => mmSpDialog(s, mmSp(s, s.spsel)),
    sptoggle: async (el, s) => {
      const sp = mmSp(s, s.spsel); if (!sp) return;
      const out = await X.post(mmId, `spawners/${encodeURIComponent(sp.name)}/toggle`, { on: !sp.timer });
      mmSpReplace(s, out, { ...sp, timer: !sp.timer });
      toast(t(sp.timer ? "x.mythicmobs.spOff" : "x.mythicmobs.spOn", { name: sp.name })); X.render();
    },
    spactivate: async (el, s) => {
      const sp = mmSp(s, s.spsel); if (!sp) return;
      const out = await X.post(mmId, `spawners/${encodeURIComponent(sp.name)}/activate`);
      mmSpReplace(s, out, sp);
      toast(t("x.mythicmobs.spActivated", { name: sp.name })); X.render();
    },
    spteleport: async (el, s) => {
      const sp = mmSp(s, s.spsel); if (!sp) return;
      await X.post(mmId, `spawners/${encodeURIComponent(sp.name)}/teleport`);
      toast(t("x.mythicmobs.teleported", { name: sp.name }));
    },
    spdelete: async (el, s) => {
      const sp = mmSp(s, s.spsel); if (!sp) return;
      if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(sp.name) }), text: t("x.mythicmobs.deleteSpText") })) return;
      await X.post(mmId, `spawners/${encodeURIComponent(sp.name)}/delete`);
      s.spawners = s.spawners.filter((x) => x.name !== sp.name); s.spsel = null;
      toast(t("x.mythicmobs.spDeleted", { name: sp.name })); X.render();
    },
  },
  inputs: {
    search: (v, el, s) => { s.q = v.trim().toLowerCase(); X.swap("mm-grid", mmGrid(s)); },
    isearch: (v, el, s) => { s.iq = v.trim().toLowerCase(); X.swap("mm-igrid", mmItemGrid(s)); },
    ksearch: (v, el, s) => { s.kq = v.trim().toLowerCase(); X.swap("mm-skills", mmSkillRows(s)); },
  },
  demo: mmDemo,
});

/* =====================================================================================================================
   onglet Mobs
   ===================================================================================================================== */
function mmMobsTab(s) {
  const sel = mmMob(s, s.sel);
  const chips = [["", t("x.all"), s.mobs.length, "writable_book"], ...s.files.map((f) => [f, f.replace(/^mobs\//i, "").replace(/\.ya?ml$/i, ""), s.mobs.filter((m) => m.file === f).length, "paper"])];
  const files = `<div class="mm-files">${chips.map(([f, label, n, icon]) => `<button class="mm-chip ${s.file === f ? "on" : ""}" data-x-act="file" data-x-arg="${esc(f)}">
      ${itemIcon(icon)}<span>${esc(label)}</span><em>${n}</em></button>`).join("")}</div>`;
  const tools = `${X.search("search", s.q, t("x.mythicmobs.search"))}${X.btn(t("x.mythicmobs.newMob"), "create", { kind: "primary", icon: "zombie_spawn_egg" })}
    ${X.btn(t("x.reload"), "reload", { kind: "ghost", icon: "recovery_compass", title: t("x.mythicmobs.reloadHint") })}`;
  return `<div class="mm-top">${files}<div class="mm-tools">${tools}</div></div>
  <div class="x-split wide">
    <div class="mm-left">${mmM3On(sel) ? mmStage(s, sel) : ""}
    ${X.card(t("x.mythicmobs.bestiary"), mmGrid(s), { icon: "zombie_spawn_egg", part: "mm-grid", cls: "mm-grid-card",
      tools: `<span class="mm-legend">${MM_TIERS.map(([, c, k]) => `<i style="--l:${c}" title="${esc(t(`x.mythicmobs.tier.${k}`))}"></i>`).join("")}<b>${t("x.mythicmobs.danger")}</b></span>` })}</div>
    ${sel ? mmDetail(s, sel) : mmIdle(s)}
  </div>`;
}
/* ---------- le modèle ModelEngine d'un mob, en 3D (x/model3d.js, fichier lu par la page ModelEngine) ----------
   Seulement si le mob porte un modèle, que la page ModelEngine est branchée et que la session a son droit. */
const mmM3On = (m) => !!(m && (m.models || []).length && typeof X.model3d === "function" && X.live("modelengine") && X.can("modelengine"));
const mmM3Model = (s, m) => (s.m3 && s.m3.mob === m.id && m.models.includes(s.m3.model) ? s.m3.model : m.models[0]);
function mmStage(s, m) {
  const cur = mmM3Model(s, m);
  return X.card(t("x.m3.title", { id: esc(cur) }), `${X.model3d("mm", { height: 320 })}${m.models.length > 1 ? `<div class="mm-m3-pick">${m.models.map((x) =>
    `<button type="button" class="mm-chip ${x === cur ? "on" : ""}" data-x-act="m3model" data-x-arg="${esc(x)}">${itemIcon("armor_stand")}<span>${esc(x)}</span></button>`).join("")}</div>` : ""}`,
  { icon: "armor_stand", cls: "mm-stage", tools: `<span class="x-pill">${t("x.m3.real")}</span>` });
}
async function mmMobsAfter(s) {
  const m = mmMob(s, s.sel);
  if (!mmM3On(m) || typeof X.modelDraw !== "function") return;
  if (s.meModels === undefined) { // boîte de collision du modèle : lue une fois sur la page ModelEngine
    s.meModels = null;
    try { s.meModels = await X.get("modelengine", "models"); } catch { s.meModels = []; }
  }
  const id = mmM3Model(s, m), info = (s.meModels || []).find((x) => x.id === id);
  X.modelDraw("mm", { page: "modelengine", id, hitbox: info && info.hitbox ? { w: Math.max(info.hitbox[0], info.hitbox[2] || 0), h: info.hitbox[1] } : null });
}
function mmGrid(s) {
  const list = mmShown(s);
  if (!list.length) return X.empty(s.q || s.file ? "x.noMatch" : "x.mythicmobs.noMobs", "zombie_spawn_egg");
  return `<div class="mm-inv">${list.map((m) => `<div class="mm-cell ${m.id === s.sel ? "on" : ""}">
      ${X.slot({ icon: mmEgg(m.type), r: mmCol(m), on: m.id === s.sel, arg: m.id, title: `${m.name} (${m.id})`, badge: m.alive ? fmtNum(m.alive) : "" })}
      <span style="--l:${mmCol(m)}">${esc(m.name)}</span></div>`).join("")}</div>`;
}
function mmIdle(s) {
  const by = (k) => s.mobs.filter((m) => mmTier(m)[2] === k).length;
  return `<aside class="card x-detail mm-idle" style="--r:#ef4444">
    <div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("spawner")}</div>
    <h2>${t("x.mythicmobs.idleTitle")}</h2><p class="x-detail-sub">${t("x.mythicmobs.idle", { n: s.mobs.length, files: s.files.length })}</p>
    <div class="x-stats">${MM_TIERS.map(([, c, k]) => X.stat(`<i class="mm-dot" style="--l:${c}"></i>${t(`x.mythicmobs.tier.${k}`)}`, fmtNum(by(k)))).join("")}
      ${X.stat(t("x.mythicmobs.kpi.alive"), fmtNum(s.counts.alive || 0), "bone")}</div>
    <div class="x-detail-act">${X.btn(t("x.mythicmobs.newMob"), "create", { kind: "primary", icon: "zombie_spawn_egg" })}</div>
  </aside>`;
}
function mmDetail(s, m) {
  const [, col, tier, kind] = mmTier(m);
  const eq = m.equipment || [], drops = m.drops || [], models = m.models || [];
  const sec = (title, n, body) => `<div class="mm-sec"><h4>${title}${n != null ? ` <em>${n}</em>` : ""}</h4>${body}</div>`;
  return X.detail({
    icon: mmEgg(m.type), r: col, title: m.name,
    sub: `<span class="mono">${esc(m.id)}</span> · ${esc(m.type)}${m.vanilla ? ` · ${t("x.mythicmobs.vanilla")}` : ""}`,
    tags: [X.tag(t(`x.mythicmobs.tier.${tier}`), kind), m.boss ? X.tag(t("x.mythicmobs.boss"), "gold") : "", m.faction ? X.tag(esc(m.faction), "blue") : "",
      X.tag(t("x.mythicmobs.aliveN", { n: fmtNum(m.alive || 0) }), m.alive ? "green" : "")].filter(Boolean),
    stats: [[t("x.mythicmobs.health"), mmNum(m.health), "golden_apple"], [t("x.mythicmobs.damage"), mmNum(m.damage), "iron_sword"],
      [t("x.mythicmobs.armor"), mmNum(m.armor), "iron_chestplate"], [t("x.mythicmobs.speed"), mmNum(m.speed), "sugar"],
      [t("x.mythicmobs.faction"), m.faction ? esc(m.faction) : `<span class="dim">${t("x.none")}</span>`, "name_tag"],
      [t("x.mythicmobs.skills"), fmtNum(m.skills || 0), "enchanted_book"], [t("x.mythicmobs.file"), `<span class="mono">${esc(m.file || "—")}</span>`, "paper"]],
    body: `${m.display ? `<div class="mm-plate" title="${esc(m.display)}">${mmColor(m.display)}</div>` : ""}
      ${eq.length ? sec(t("x.mythicmobs.equipment"), eq.length, `<div class="mm-eq">${eq.map((e) => `<span title="${esc(`${e.item} · ${e.slot}`)}">${itemIcon(e.icon)}<small>${esc(tHas(`x.mythicmobs.slot.${e.slot}`) ? t(`x.mythicmobs.slot.${e.slot}`) : e.slot)}</small></span>`).join("")}</div>`) : ""}
      ${sec(t("x.mythicmobs.drops"), drops.length, drops.length ? `<div class="mm-drops">${drops.map((d) => `<div class="mm-drop">${itemIcon(d.icon)}
        <b class="mono">${esc(d.item)}</b>${d.table ? X.tag(t("x.mythicmobs.table"), "gold") : ""}<span>× ${esc(d.amount)}</span><em>${mmPct(d.chance)}</em></div>`).join("")}</div>`
        : `<p class="dim">${t("x.mythicmobs.noDrops")}</p>`)}
      ${m.dropMissing ? `<p class="mm-warn">${itemIcon("barrier")}<span>${t("x.mythicmobs.ed.dropMissing", { n: m.dropMissing })}</span></p>` : ""}
      <button type="button" class="btn ghost mm-small" data-x-act="mdrops">${itemIcon("bundle", "x-bi")}${t("x.mythicmobs.ed.editDrops")}</button>
      ${mmMobSkillsSec(s, m)}
      ${models.length ? sec(t("x.mythicmobs.models"), models.length, `<div class="mm-models">${models.map((x) => mmM3On(m) ? `<button type="button" class="${x === mmM3Model(s, m) ? "on" : ""}" data-x-act="m3model" data-x-arg="${esc(x)}">${itemIcon("armor_stand")}${esc(x)}</button>` : `<span>${itemIcon("armor_stand")}${esc(x)}</span>`).join("")}</div>`) : ""}`,
    actions: `${X.btn(t("x.mythicmobs.spawn"), "spawn", { kind: "primary", icon: "zombie_spawn_egg", arg: m.id })}${X.btn(t("x.edit"), "edit", { icon: "anvil" })}
      ${X.btn(t("x.mythicmobs.killN", { n: fmtNum(m.alive || 0) }), "kill", { icon: "iron_sword", disabled: !m.alive })}${X.btn(t("x.delete"), "delete", { kind: "danger", icon: "tnt" })}`,
  });
}

/* ---------- fenêtres des mobs ---------- */
/** Valeurs d'un mob telles que le formulaire les montre (pour n'envoyer que ce qui change). */
function mmMobForm(m) {
  const o = (m && m.options) || {}, n = (v) => (typeof v === "number" ? v : v == null ? null : Number.isFinite(Number(v)) ? Number(v) : v);
  const out = { type: m ? (m.vanilla ? "" : m.type.toUpperCase()) : "ZOMBIE", display: m ? m.display : "", health: m ? n(m.health) : 20,
    damage: m ? n(m.damage) : 4, armor: m ? n(m.armor) : null, faction: m && m.faction ? m.faction : "" };
  for (const k of MM_NUM_OPTS) out[`o_${k}`] = n(o[k]);
  for (const k of MM_BOOL_OPTS) out[`o_${k}`] = String(o[k] || "").toLowerCase() === "true" ? "allow" : String(o[k] || "").toLowerCase() === "false" ? "deny" : "none";
  out.o_Despawn = o.Despawn == null ? "" : String(o.Despawn);
  return out;
}
async function mmMobDialog(s, m) {
  const f = mmMobForm(m);
  const types = s.types || [];
  const typeOpts = [...(m && m.vanilla ? [["", t("x.mythicmobs.f.vanillaType")]] : []), ...types.map((x) => [x, x])];
  if (f.type && !types.includes(f.type)) typeOpts.push([f.type, f.type]);
  const despawn = [["", t("x.default")], ...MM_DESPAWN.map((x) => [x, x]), ...(f.o_Despawn && !MM_DESPAWN.includes(f.o_Despawn) ? [[f.o_Despawn, f.o_Despawn]] : [])];
  const numVal = (v) => (typeof v === "number" ? v : "");
  const L = { allow: t("x.yes"), none: t("x.default"), deny: t("x.no") };
  const p = X.dialog({
    title: m ? t("x.mythicmobs.editTitle", { name: esc(m.id) }) : t("x.mythicmobs.newTitle"), lead: m ? t("x.mythicmobs.editLead", { file: esc(m.file) }) : t("x.mythicmobs.newLead"),
    icon: m ? "anvil" : "zombie_spawn_egg", color: "#ef4444", wide: true, ok: m ? t("x.save") : t("x.create"),
    body: `${m ? "" : X.f.text("id", t("x.mythicmobs.f.id"), "", { ph: "FrostLich", hint: t("x.mythicmobs.f.idHint"), max: 64, mono: true })}
      ${X.f.select("type", t("x.mythicmobs.f.type"), f.type, typeOpts)}
      ${X.f.text("display", t("x.mythicmobs.f.display"), f.display, { colors: "legacy", ph: "&b&lFrost Lich", hint: t("x.mythicmobs.f.displayHint"), max: 160, wide: true })}
      <div class="mm-plate mm-live" style="grid-column:1/-1">${mmColor(f.display) || "&nbsp;"}</div>
      ${X.f.num("health", t("x.mythicmobs.health"), numVal(f.health), { min: 0, step: "any" })}${X.f.num("damage", t("x.mythicmobs.damage"), numVal(f.damage), { min: 0, step: "any" })}
      ${X.f.num("armor", t("x.mythicmobs.armor"), numVal(f.armor), { min: 0, step: "any", hint: t("x.mythicmobs.f.emptyDefault") })}
      ${X.f.text("faction", t("x.mythicmobs.faction"), f.faction, { ph: "undead", max: 64, mono: true })}
      <h4 class="mm-fh">${t("x.mythicmobs.f.options")}</h4>
      ${MM_NUM_OPTS.map((k) => X.f.num(`o_${k}`, k, numVal(f[`o_${k}`]), { min: 0, step: "any", hint: typeof f[`o_${k}`] === "string" ? t("x.mythicmobs.f.variable", { v: esc(f[`o_${k}`]) }) : "" })).join("")}
      ${X.f.select("o_Despawn", "Despawn", f.o_Despawn, despawn)}
      <div class="mm-tris">${MM_BOOL_OPTS.map((k) => `<div class="mm-tri"><span>${k}</span>${X.f.tri(`o_${k}`, f[`o_${k}`], L)}</div>`).join("")}</div>`,
    check: (v) => (!m && !/^[A-Za-z0-9_-]{1,64}$/.test(v.id) ? t("x.err.name") : !m && s.mobs.some((x) => x.id.toLowerCase() === v.id.toLowerCase()) ? t("x.err.exists")
      : !v.type && !(m && m.vanilla) ? t("x.mythicmobs.err.type") : null),
  });
  const form = document.getElementById("x-dialog");
  const disp = form && form.querySelector('input[name="display"]');
  if (disp) disp.addEventListener("input", () => { form.querySelector(".mm-live").innerHTML = mmColor(disp.value) || "&nbsp;"; });
  const v = await p;
  if (!v) return;
  // n'envoyer que ce qui change (une valeur écrite autrement dans le fichier, une variable par exemple, reste telle quelle)
  const body = {}, opts = {}, same = (a, b) => String(a ?? "") === String(b ?? "");
  // un nombre laissé vide alors que le fichier a une variable (<caster.level>…) : inchangé
  const numChanged = (val, orig) => !(val == null && typeof orig === "string") && !same(val, typeof orig === "number" ? orig : "");
  for (const k of ["type", "display", "faction"]) if (!m || !same(v[k], f[k])) body[k] = v[k] ?? "";
  for (const k of ["health", "damage", "armor"]) if (!m || numChanged(v[k], f[k])) body[k] = v[k] ?? "";
  for (const k of MM_NUM_OPTS) if (m ? numChanged(v[`o_${k}`], f[`o_${k}`]) : v[`o_${k}`] != null) opts[k] = v[`o_${k}`] ?? "";
  for (const k of MM_BOOL_OPTS) if (v[`o_${k}`] !== f[`o_${k}`]) opts[k] = v[`o_${k}`] === "allow" ? "true" : v[`o_${k}`] === "deny" ? "false" : "";
  if (!same(v.o_Despawn, f.o_Despawn)) opts.Despawn = v.o_Despawn;
  if (Object.keys(opts).length) body.options = opts;
  if (m && !Object.keys(body).length) { toast(t("x.mythicmobs.nothing")); return; }
  if (!m) body.id = v.id;
  await X.post(mmId, m ? `mobs/${encodeURIComponent(m.id)}/edit` : "mobs/create", body);
  await mmWait();
  await mmLoadMobs(s);
  s.sel = m ? m.id : v.id;
  toast(m ? t("x.mythicmobs.mobSaved", { name: m.id }) : t("x.mythicmobs.mobCreated", { name: v.id }));
  X.render();
}
async function mmSpawnDialog(s, m) {
  if (!m) return;
  const me = api.me.inGame && api.me.name ? api.me.name : NAMES[0] || "";
  const pos = mmMePos(), world = (mmMe() || {}).world || "world";
  const p = X.dialog({
    title: t("x.mythicmobs.spawnTitle", { name: esc(m.name) }), lead: t("x.mythicmobs.spawnLead"), icon: mmEgg(m.type), color: mmCol(m), ok: t("x.mythicmobs.spawn"), wide: true,
    body: `${X.f.num("amount", t("x.amount"), 1, { min: 1, max: 50 })}
      ${X.f.select("mode", t("x.mythicmobs.where"), "player", [["player", t("x.mythicmobs.nearPlayer")], ["coords", t("x.mythicmobs.atCoords")]])}
      <div class="mm-when" data-when="player">${X.f.player("player", t("x.player"), me, { hint: t("x.mythicmobs.nearHint") })}</div>
      <div class="mm-when off" data-when="coords">${X.f.select("world", t("x.world"), world, mmWorlds(s).map((w) => [w, w]))}${X.f.xyz("at", t("x.mythicmobs.coords"), pos)}</div>`,
    check: (v) => (!(v.amount >= 1 && v.amount <= 50) ? t("x.err.number") : v.mode === "player" && !/^[A-Za-z0-9_]{1,16}$/.test(v.player) ? t("x.err.player") : null),
  });
  const form = document.getElementById("x-dialog"), mode = form && form.querySelector('select[name="mode"]');
  if (mode) mode.addEventListener("change", () => form.querySelectorAll(".mm-when").forEach((b) => b.classList.toggle("off", b.dataset.when !== mode.value)));
  const v = await p;
  if (!v) return;
  const body = v.mode === "player" ? { amount: v.amount, player: v.player } : { amount: v.amount, world: v.world, at: v.at };
  const r = await X.post(mmId, `mobs/${encodeURIComponent(m.id)}/spawn`, body);
  if (r && r.warning) toast(t(`x.mythicmobs.warn.${r.warning}`), true);
  else toast(t("x.mythicmobs.spawned", { n: (r && r.spawned) ?? v.amount, name: m.name }));
  await mmWait(); await mmLoadMobs(s); X.render();
}

/* =====================================================================================================================
   onglet Objets
   ===================================================================================================================== */
const mmItemCol = (it) => ((it.enchants || []).length ? "#c084fc" : (it.lore || []).length ? "#38bdf8" : "#9ca3af");
const mmItemsShown = (s) => (s.items || []).filter((it) => !s.iq || `${it.id} ${it.name} ${it.material}`.toLowerCase().includes(s.iq));
function mmItemsTab(s) {
  const sel = mmItem(s, s.isel);
  return `<div class="mm-top"><p class="dim mm-lead">${t("x.mythicmobs.itemsLead")}</p><div class="mm-tools">${X.search("isearch", s.iq, t("x.mythicmobs.isearch"))}
    ${X.btn(t("x.mythicmobs.newItem"), "icreate", { kind: "primary", icon: "diamond_sword" })}</div></div>
  <div class="x-split wide">
    ${X.card(t("x.mythicmobs.armory"), mmItemGrid(s), { icon: "diamond_sword", part: "mm-igrid", cls: "mm-grid-card" })}
    ${sel ? mmItemDetail(s, sel) : `<aside class="card x-detail" style="--r:#c084fc"><div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("diamond_sword")}</div>
      <h2>${t("x.mythicmobs.tab.items")}</h2><p class="x-detail-sub">${t("x.mythicmobs.itemsIdle", { n: (s.items || []).length })}</p>
      <div class="x-detail-act">${X.btn(t("x.mythicmobs.newItem"), "icreate", { kind: "primary", icon: "diamond_sword" })}</div></aside>`}
  </div>`;
}
function mmItemGrid(s) {
  const list = mmItemsShown(s);
  if (!list.length) return X.empty(s.iq ? "x.noMatch" : "x.mythicmobs.noItems", "diamond_sword");
  return `<div class="mm-inv">${list.map((it) => `<div class="mm-cell ${it.id === s.isel ? "on" : ""}">
      ${X.slot({ icon: it.material, r: mmItemCol(it), on: it.id === s.isel, act: "iselect", arg: it.id, title: `${it.name} (${it.id})`, n: it.amount })}
      <span style="--l:${mmItemCol(it)}">${esc(it.name)}</span></div>`).join("")}</div>`;
}
function mmItemDetail(s, it) {
  const ench = it.enchants || [], lore = it.lore || [];
  return X.detail({
    icon: it.material, r: mmItemCol(it), title: it.name, sub: `<span class="mono">${esc(it.id)}</span> · ${esc(it.material)}`,
    tags: [ench.length ? X.tag(t("x.mythicmobs.enchantsN", { n: ench.length }), "ether") : "", it.model ? X.tag(`CMD ${esc(it.model)}`, "blue") : ""].filter(Boolean),
    stats: [[t("x.mythicmobs.material"), `<span class="mono">${esc(it.material)}</span>`, it.material], [t("x.amount"), fmtNum(it.amount || 1), "bundle"],
      [t("x.mythicmobs.enchants"), fmtNum(ench.length), "enchanted_book"], [t("x.mythicmobs.file"), `<span class="mono">${esc(it.file || "—")}</span>`, "paper"]],
    body: `${it.display ? `<div class="mm-plate">${mmColor(it.display)}</div>` : ""}
      ${lore.length ? `<div class="x-lore mm-lore">${lore.map((l) => `<div>${mmColor(l) || "&nbsp;"}</div>`).join("")}</div>` : `<p class="dim">${t("x.mythicmobs.noLore")}</p>`}
      ${ench.length ? `<div class="mm-ench">${ench.map((e) => `<span>${itemIcon("enchanted_book")}${esc(e)}</span>`).join("")}</div>` : ""}`,
    actions: `${X.btn(t("x.give"), "igive", { kind: "primary", icon: "bundle" })}${X.btn(t("x.edit"), "iedit", { icon: "anvil" })}${X.btn(t("x.delete"), "idelete", { kind: "danger", icon: "tnt" })}`,
  });
}
async function mmItemDialog(s, it) {
  const p = X.dialog({
    title: it ? t("x.mythicmobs.itemEditTitle", { name: esc(it.id) }) : t("x.mythicmobs.itemNewTitle"), lead: it ? t("x.mythicmobs.editLead", { file: esc(it.file) }) : t("x.mythicmobs.itemNewLead"),
    icon: it ? it.material : "diamond_sword", color: "#ef4444", wide: true, ok: it ? t("x.save") : t("x.create"),
    body: `${it ? "" : X.f.text("id", t("x.mythicmobs.f.itemId"), "", { ph: "FrostbiteBlade", hint: t("x.mythicmobs.f.idHint"), max: 64, mono: true })}
      <label class="x-field"><span>${t("x.mythicmobs.material")}</span><span class="mm-mat"><i>${itemIcon(it ? it.material : "diamond_sword")}</i>
        <input class="input mono" name="material" value="${esc(it ? it.material : "diamond_sword")}" maxlength="64" autocomplete="off" spellcheck="false"></span>
        <small>${t("x.mythicmobs.f.materialHint")}</small></label>
      ${X.f.text("display", t("x.mythicmobs.f.display"), it ? it.display : "", { colors: "legacy", ph: "&b&lFrostbite Blade", hint: t("x.mythicmobs.f.displayHint"), max: 160, wide: true })}
      <div class="mm-plate mm-live" style="grid-column:1/-1">${mmColor(it ? it.display : "") || "&nbsp;"}</div>
      ${X.f.area("lore", t("x.mythicmobs.f.lore"), it ? (it.lore || []).join("\n") : "", { colors: "legacy", ph: "&7Forged in the frozen peaks.", hint: t("x.mythicmobs.f.loreHint"), rows: 5 })}`,
    check: (v) => (!it && !/^[A-Za-z0-9_-]{1,64}$/.test(v.id) ? t("x.err.name") : !it && (s.items || []).some((x) => x.id.toLowerCase() === v.id.toLowerCase()) ? t("x.err.exists")
      : !/^[a-z0-9_:]{1,64}$/i.test(v.material) ? t("x.mythicmobs.err.material") : v.lore.split("\n").length > 30 ? t("x.err.text") : null),
  });
  const form = document.getElementById("x-dialog");
  if (form) {
    const disp = form.querySelector('input[name="display"]'), mat = form.querySelector('input[name="material"]');
    disp.addEventListener("input", () => { form.querySelector(".mm-live").innerHTML = mmColor(disp.value) || "&nbsp;"; });
    mat.addEventListener("input", () => { const id = mat.value.trim().toLowerCase().replace(/^minecraft:/, ""); form.querySelector(".mm-mat i").innerHTML = itemIcon(texUrl(id) ? id : "barrier"); });
  }
  const v = await p;
  if (!v) return;
  const lore = v.lore.split("\n").map((l) => l.replace(/\s+$/, ""));
  while (lore.length && !lore[lore.length - 1]) lore.pop();
  const body = { material: v.material.toLowerCase(), display: v.display, lore };
  if (!it) body.id = v.id;
  await X.post(mmId, it ? `items/${encodeURIComponent(it.id)}/edit` : "items/create", body);
  await mmWait(); await mmLoadItems(s); await mmLoadMobs(s);
  s.isel = it ? it.id : v.id;
  toast(it ? t("x.mythicmobs.itemSaved", { name: it.id }) : t("x.mythicmobs.itemCreated", { name: v.id }));
  X.render();
}
async function mmGiveDialog(s, it) {
  if (!it) return;
  const v = await X.dialog({
    title: t("x.mythicmobs.giveTitle", { name: esc(it.name) }), lead: t("x.mythicmobs.giveLead"), icon: it.material, color: mmItemCol(it), ok: t("x.give"),
    body: `${X.f.player("player", t("x.player"), api.me.inGame ? api.me.name : NAMES[0] || "")}${X.f.num("amount", t("x.amount"), 1, { min: 1, max: 2304 })}`,
    check: (v) => (!/^[A-Za-z0-9_]{1,16}$/.test(v.player) ? t("x.err.player") : !(v.amount >= 1 && v.amount <= 2304) ? t("x.err.number") : null),
  });
  if (!v) return;
  await X.post(mmId, `items/${encodeURIComponent(it.id)}/give`, v);
  toast(t("x.mythicmobs.given", { n: v.amount, name: it.name, player: v.player }));
}

/* =====================================================================================================================
   onglet Générateurs (carte 3D)
   ===================================================================================================================== */
const mmSpMob = (s, sp) => mmMob(s, sp.mob);
const mmSpCol = (s, sp) => mmCol(mmSpMob(s, sp));
function mmSpReplace(s, out, fallback) {
  const sp = out && out.name ? out : fallback;
  const i = s.spawners.findIndex((x) => x.name === sp.name);
  if (i >= 0) s.spawners[i] = sp; else s.spawners.push(sp);
}
function mmSpawnersTab(s) {
  const worlds = mmSpWorlds(s), list = (s.spawners || []).filter((x) => x.world === s.spWorld), sel = mmSp(s, s.spsel);
  const chips = `<div class="mm-files">${worlds.map((w) => `<button class="mm-chip ${w === s.spWorld ? "on" : ""}" data-x-act="world" data-x-arg="${esc(w)}">
      ${itemIcon(worldIcon(w))}<span>${esc(w)}</span><em>${(s.spawners || []).filter((x) => x.world === w).length}</em></button>`).join("")}</div>`;
  const map = typeof X.voxel === "function" ? X.voxel("mm", { height: 430 }) : X.empty("x.mythicmobs.noMap", "filled_map");
  return `<div class="mm-top">${chips}<div class="mm-tools">${X.btn(t("x.mythicmobs.newSpawner"), "spcreate", { kind: "primary", icon: "spawner" })}</div></div>
  <div class="x-split wide">
    <div class="mm-left">
      ${X.card(t("x.mythicmobs.mapOf", { world: esc(s.spWorld || "") }), map, { icon: "filled_map", cls: "mm-map-card", tools: `<span class="x-pill">${t("x.mythicmobs.mapHint")}</span>` })}
      ${X.card(t("x.mythicmobs.tab.spawners"), X.rows(list, (sp) => {
        const m = mmSpMob(s, sp), max = sp.max || 0;
        return X.row({ icon: m ? mmEgg(m.type) : "spawner", act: "spsel", arg: sp.name, on: sp.name === s.spsel, r: mmSpCol(s, sp), title: esc(sp.name),
          sub: `${esc(m ? m.name : sp.mob)} · <span class="mono">${sp.at.join(" ")}</span> · ${t("x.mythicmobs.everyS", { n: fmtNum(sp.cooldown) })}`,
          meta: `<span class="mm-mini">${X.bar(sp.active, Math.max(1, max), mmSpCol(s, sp))}<b>${fmtNum(sp.active)}/${fmtNum(max)}</b></span>${X.tag(sp.timer ? t("x.mythicmobs.on") : t("x.mythicmobs.off"), sp.timer ? "green" : "red")}` });
      }, "x.mythicmobs.noSpawners"), { icon: "spawner" })}
    </div>
    ${sel ? mmSpDetail(s, sel) : mmSpIdle(s, list)}
  </div>`;
}
function mmSpIdle(s, list) {
  return `<aside class="card x-detail" style="--r:#ef4444">
    <div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("spawner")}</div>
    <h2>${esc(s.spWorld || "")}</h2><p class="x-detail-sub">${t("x.mythicmobs.spIdle", { n: list.length })}</p>
    <div class="x-stats">${X.stat(t("x.mythicmobs.tab.spawners"), fmtNum(list.length), "spawner")}
      ${X.stat(t("x.mythicmobs.on"), fmtNum(list.filter((x) => x.timer).length), "redstone_torch")}
      ${X.stat(t("x.mythicmobs.kpi.alive"), fmtNum(list.reduce((n, x) => n + (x.active || 0), 0)), "bone")}</div>
    <div class="x-detail-act">${X.btn(t("x.mythicmobs.newSpawner"), "spcreate", { kind: "primary", icon: "spawner" })}</div>
  </aside>`;
}
function mmSpDetail(s, sp) {
  const m = mmSpMob(s, sp), col = mmSpCol(s, sp), max = sp.max || 0;
  const sec = (v) => `${fmtNum(v)} ${t("x.mythicmobs.sec")}`;
  return X.detail({
    icon: "spawner", r: col, title: sp.name, sub: `${esc(sp.world)} · <span class="mono">${sp.at.join(" ")}</span>`,
    tags: [X.tag(sp.timer ? t("x.mythicmobs.autoOn") : t("x.mythicmobs.autoOff"), sp.timer ? "green" : "red"), sp.group ? X.tag(esc(sp.group), "blue") : ""].filter(Boolean),
    stats: [[t("x.mythicmobs.mob"), m ? `${esc(m.name)}` : `<span class="mono">${esc(sp.mob)}</span>`, m ? mmEgg(m.type) : "spawner"],
      [t("x.mythicmobs.cooldown"), sec(sp.cooldown), "repeater"], [t("x.mythicmobs.remaining"), sp.remaining > 0 ? sec(sp.remaining) : t("x.mythicmobs.ready"), "recovery_compass"],
      [t("x.mythicmobs.max"), fmtNum(max), "experience_bottle"], [t("x.mythicmobs.perSpawn"), fmtNum(sp.perSpawn), "zombie_spawn_egg"],
      [t("x.mythicmobs.radius"), t("x.mythicmobs.blocks", { n: fmtNum(sp.radius) }), "compass"],
      [t("x.mythicmobs.activation"), t("x.mythicmobs.blocks", { n: fmtNum(sp.activation) }), "ender_eye"], [t("x.mythicmobs.leash"), t("x.mythicmobs.blocks", { n: fmtNum(sp.leash) }), "lead"]],
    body: `<div class="mm-gauge"><span>${t("x.mythicmobs.activeMobs")}</span>${X.bar(sp.active, Math.max(1, max), col)}<b>${fmtNum(sp.active)} / ${fmtNum(max)}</b></div>`,
    actions: `${X.btn(sp.timer ? t("x.mythicmobs.turnOff") : t("x.mythicmobs.turnOn"), "sptoggle", { kind: sp.timer ? "" : "primary", icon: sp.timer ? "redstone" : "redstone_torch" })}
      ${X.btn(t("x.mythicmobs.activate"), "spactivate", { icon: "blaze_powder", title: t("x.mythicmobs.activateHint") })}
      ${X.btn(t("x.teleport"), "spteleport", { icon: "ender_pearl", disabled: api.mode === "live" && !api.me.inGame, title: api.me.inGame || api.mode !== "live" ? "" : t("x.mythicmobs.notInGame") })}
      ${X.btn(t("x.edit"), "spedit", { icon: "anvil" })}${X.btn(t("x.delete"), "spdelete", { kind: "danger", icon: "tnt" })}`,
  });
}
async function mmSpDialog(s, sp) {
  const mobs = [...(s.mobs || [])].sort((a, b) => a.name.localeCompare(b.name)).map((m) => [m.id, `${m.name} (${m.id})`]);
  const pos = sp ? sp.at : mmMePos(), world = sp ? sp.world : s.spWorld || (mmMe() || {}).world || "world";
  const v = await X.dialog({
    title: sp ? t("x.mythicmobs.spEditTitle", { name: esc(sp.name) }) : t("x.mythicmobs.spNewTitle"), lead: sp ? "" : t("x.mythicmobs.spNewLead"),
    icon: "spawner", color: "#ef4444", wide: true, ok: sp ? t("x.save") : t("x.create"),
    body: `${sp ? "" : X.f.text("name", t("x.mythicmobs.f.spName"), "", { ph: "crypt_entrance", hint: t("x.mythicmobs.f.idHint"), max: 64, mono: true })}
      ${X.f.select("mob", t("x.mythicmobs.mob"), sp ? sp.mob : s.sel || (mobs[0] || [""])[0], mobs, { wide: !!sp })}
      ${sp || (api.mode === "live" && !api.me.inGame) ? "" : X.f.toggle("here", t("x.mythicmobs.f.here"), false, t("x.mythicmobs.f.hereHint"))}
      ${X.f.select("world", t("x.world"), world, mmWorlds(s).map((w) => [w, w]))}${X.f.xyz("at", t("x.mythicmobs.coords"), pos)}
      ${X.f.num("cooldown", t("x.mythicmobs.cooldownS"), sp ? sp.cooldown : 30, { min: 0, max: 86400 })}${X.f.num("max", t("x.mythicmobs.max"), sp ? sp.max : 4, { min: 1, max: 1000 })}
      ${X.f.num("perSpawn", t("x.mythicmobs.perSpawn"), sp ? sp.perSpawn : 1, { min: 1, max: 100 })}${X.f.num("radius", t("x.mythicmobs.radius"), sp ? sp.radius : 3, { min: 0, max: 64, step: "any" })}
      ${X.f.num("activation", t("x.mythicmobs.activation"), sp ? sp.activation : 40, { min: 0, max: 512, step: "any" })}${X.f.num("leash", t("x.mythicmobs.leash"), sp ? sp.leash : 32, { min: 0, max: 512, step: "any" })}`,
    check: (v) => (!sp && !/^[A-Za-z0-9_-]{1,64}$/.test(v.name) ? t("x.err.name") : !sp && (s.spawners || []).some((x) => x.name.toLowerCase() === v.name.toLowerCase()) ? t("x.err.exists")
      : !v.mob ? t("x.mythicmobs.err.mob") : [v.cooldown, v.max, v.perSpawn, v.radius, v.activation, v.leash].some((x) => x == null || x < 0) ? t("x.err.number") : null),
  });
  if (!v) return;
  const body = { mob: v.mob, cooldown: v.cooldown, max: v.max, perSpawn: v.perSpawn, radius: v.radius, activation: v.activation, leash: v.leash };
  if (!sp) { body.name = v.name; if (v.here) body.here = true; else { body.world = v.world; body.at = v.at; } }
  else if (v.world !== sp.world || v.at.join() !== sp.at.join()) { body.world = v.world; body.at = v.at; }
  const out = await X.post(mmId, sp ? `spawners/${encodeURIComponent(sp.name)}/edit` : "spawners/create", body);
  if (out && out.name) mmSpReplace(s, out); else await mmLoadSpawners(s);
  const now = mmSp(s, sp ? sp.name : v.name);
  s.spsel = now ? now.name : null;
  if (now) { s.spWorld = now.world; s.vxArea = null; }
  toast(sp ? t("x.mythicmobs.spSaved", { name: sp.name }) : t("x.mythicmobs.spCreated", { name: v.name }));
  X.render();
}

/* La zone de la carte : autour du générateur choisi (on ne relit le terrain que s'il en sort), sinon autour des
   générateurs proches les uns des autres, à partir du plus proche du centre du monde. */
function mmSpPad(b, min = 112) {
  const w = b[2] - b[0], h = b[3] - b[1], pad = Math.max(20, Math.round(Math.max(w, h) * .3));
  const cx = (b[0] + b[2]) / 2, cz = (b[1] + b[3]) / 2, half = Math.max(min / 2, Math.max(w, h) / 2 + pad);
  return [Math.round(cx - half), Math.round(cz - half), Math.round(cx + half), Math.round(cz + half)];
}
function mmSpArea(s, list) {
  const sel = mmSp(s, s.spsel);
  if (sel && sel.world === s.spWorld) {
    const [x, , z] = sel.at, a = s.vxArea;
    if (!a || x < a[0] + 8 || x > a[2] - 8 || z < a[1] + 8 || z > a[3] - 8) s.vxArea = mmSpPad([x, z, x, z]);
    return s.vxArea;
  }
  if (s.vxArea) return s.vxArea;
  if (!list.length) { const [x, , z] = mmMePos(); return (s.vxArea = mmSpPad([x, z, x, z])); }
  const sorted = [...list].sort((a, b) => Math.hypot(a.at[0], a.at[2]) - Math.hypot(b.at[0], b.at[2]));
  let b = [sorted[0].at[0], sorted[0].at[2], sorted[0].at[0], sorted[0].at[2]];
  for (const sp of sorted.slice(1)) {
    const n = [Math.min(b[0], sp.at[0]), Math.min(b[1], sp.at[2]), Math.max(b[2], sp.at[0]), Math.max(b[3], sp.at[2])];
    if (n[2] - n[0] <= 120 && n[3] - n[1] <= 120) b = n;
  }
  return (s.vxArea = mmSpPad(b));
}
function mmSpAfter(s) {
  if (typeof X.voxelDraw !== "function" || !s.spWorld) return;
  const list = (s.spawners || []).filter((x) => x.world === s.spWorld), area = mmSpArea(s, list), sel = mmSp(s, s.spsel);
  const inside = list.filter((sp) => sp.at[0] >= area[0] && sp.at[0] <= area[2] && sp.at[2] >= area[1] && sp.at[2] <= area[3]);
  // une épingle par générateur ; le générateur choisi devient son rayon d'apparition en verre, avec sa plaque
  const markers = inside.filter((sp) => sp !== sel).map((sp) => { const m = mmSpMob(s, sp); return { id: sp.name, at: [sp.at[0], sp.at[1] + 1, sp.at[2]], color: mmSpCol(s, sp), label: sp.name, icon: m ? mmEgg(m.type) : "spawner" }; });
  const r = sel ? Math.max(1, sel.radius) : 0;
  const boxes = sel && inside.includes(sel) ? [{ id: sel.name, min: [Math.floor(sel.at[0] - r), sel.at[1] - 1, Math.floor(sel.at[2] - r)], max: [Math.ceil(sel.at[0] + r), sel.at[1] + 3, Math.ceil(sel.at[2] + r)],
    color: mmSpCol(s, sel), label: `${sel.name} · ${t("x.mythicmobs.radiusTag", { n: fmtNum(sel.radius) })}`, on: true }] : [];
  X.voxelDraw("mm", { page: mmId, world: s.spWorld, area, markers, boxes, onPick: (id) => { s.spsel = id; X.render(); } }).then(() => {
    if (sel && inside.includes(sel)) X.voxelFocus("mm", [sel.at[0], null, sel.at[2]]);
  }).catch(() => {});
}

/* =====================================================================================================================
   éditeur de lignes (compétences, conditions, butins).
    Une ligne = mécanique{paramètres} @ciblage ~déclencheur ?condition chance ; chaque partie a sa couleur, l'aide à
   la saisie propose ce que le registre de MythicMobs connaît (GET catalog). Une ligne qui lance une commande (ou qui
   appelle une compétence ou une table qui en lance) est marquée ; sans tous les droits du panneau, la liste qui en
   contient est verrouillée (le plugin refuse de toute façon). Les lignes que MythicMobs n'a pas su lire sont signalées.
   ===================================================================================================================== */
const MM_KIND = { Skills: "skill", Conditions: "cond", TargetConditions: "cond", TriggerConditions: "cond", Drops: "drop" };
const MM_SKILL_LISTS = ["Skills", "Conditions", "TargetConditions", "TriggerConditions"];
const MM_QUICK_TRIG = ["~onSpawn", "~onAttack", "~onDamaged", "~onDeath", "~onTimer:20", "~onInteract", "~onCombat", "~onTarget", "~onPlayerKill"];
const MM_SPECIAL_DROPS = { exp: "experience_bottle", experience: "experience_bottle", xp: "experience_bottle", money: "gold_ingot", vault: "gold_ingot",
  currency: "gold_ingot", "mcmmo-exp": "experience_bottle", "heroes-exp": "experience_bottle", "skillapi-exp": "experience_bottle", nothing: "barrier", none: "barrier" };
const MM_DROP_RE = /^([A-Za-z0-9_:-]{1,64})(?:\s+(\d{1,6}(?:\.\d+)?(?:(?:-|to)\d{1,6}(?:\.\d+)?)?))?(?:\s+(\d*\.?\d+))?$/;

const mmSkill = (s, n) => (s.skills || []).find((k) => k.name === n) || null;
const mmTable = (s, n) => (s.loot || []).find((k) => k.name === n) || null;
async function mmLoadCatalog(s, force) { if (!s.catalog || force) { s.catalog = await X.get(mmId, "catalog"); s.dangerFn = null; } }
async function mmLoadSkills(s) { s.skills = await X.get(mmId, "skills"); if (s.ksel && s.ksel !== "+new" && !mmSkill(s, s.ksel)) s.ksel = null; }
async function mmLoadLoot(s) { s.loot = await X.get(mmId, "droptables"); if (s.lsel && s.lsel !== "+new" && !mmTable(s, s.lsel)) s.lsel = null; }
/** La session a tous les droits du panneau (le plugin le dit dans le catalogue) : seule à pouvoir écrire une ligne de commande. */
const mmAdmin = (s) => api.mode !== "live" || !!(s.catalog ? s.catalog.admin : typeof isAdmin === "function" && isAdmin());
/** Même règle que le plugin (MythicMobsLines.Danger) : mécanique de commande, ou mot qui nomme une compétence ou une table qui en lance. */
function mmDanger(s) {
  if (s.dangerFn) return s.dangerFn;
  const cat = s.catalog;
  if (!cat) return () => false;
  const alt = (cat.danger || []).filter(Boolean).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const re = alt ? new RegExp(`(?<![A-Za-z0-9_])(?:${alt})\\s*[{:]|^\\s*(?:${alt})(?:\\s|$)`, "i") : null, refs = new Set(cat.dangerRefs || []);
  return (s.dangerFn = (line) => (re ? re.test(line) : false) || (line.match(/[A-Za-z0-9_-]+/g) || []).some((w) => refs.has(w.toLowerCase())));
}

/** Couleurs d'une ligne : mécanique, paramètres, @ciblage, ~déclencheur, ?condition, nombres (chance, seuil). */
function mmHl(line, kind) {
  const n = line.length;
  let i = 0, out = "", first = true;
  const close = (j) => { // fin d'un bloc {…} équilibré (crochets des compétences en ligne et guillemets compris)
    let depth = 0;
    for (; j < n; j++) {
      const ch = line[j];
      if (ch === '"' || ch === "'") { const k = line.indexOf(ch, j + 1); if (k > 0) { j = k; continue; } }
      if (ch === "{" || ch === "[") depth++;
      else if ((ch === "}" || ch === "]") && --depth <= 0) return j + 1;
    }
    return n;
  };
  while (i < n) {
    if (line[i] === " ") { let j = i; while (j < n && line[j] === " ") j++; out += line.slice(i, j); i = j; continue; }
    let j = i;
    while (j < n && line[j] !== " " && line[j] !== "{") j++;
    if (line[j] === "{") j = close(j);
    const tok = line.slice(i, j), c0 = tok[0];
    const cls = c0 === "@" ? "tg" : c0 === "~" ? "tr" : c0 === "?" ? "co" : first ? (kind === "cond" ? "co" : kind === "drop" ? "it" : "me")
      : /^[<>=]*-?\d*\.?\d+%?$/.test(tok) ? "nb" : kind === "cond" ? "ac" : "tx";
    const b = tok.indexOf("{");
    out += b > 0 ? `<span class="hl-${cls}">${esc(tok.slice(0, b))}</span><span class="hl-pa">${esc(tok.slice(b))}</span>` : `<span class="hl-${cls}">${esc(tok)}</span>`;
    i = j; first = false;
  }
  return out;
}

/* ---------- butins ---------- */
function mmDropIcon(s, item) {
  const low = String(item || "").toLowerCase();
  if (MM_SPECIAL_DROPS[low]) return MM_SPECIAL_DROPS[low];
  if ((s.loot || []).some((x) => x.name.toLowerCase() === low)) return "bundle";
  const it = (s.items || []).find((x) => x.id.toLowerCase() === low);
  if (it) return it.material;
  const id = low.replace(/^minecraft:/, "");
  return id && texUrl(id) ? id : "paper";
}
function mmDropLine(s, line) {
  const m = MM_DROP_RE.exec(line.trim());
  if (!m) return `<span class="mm-dl raw">${itemIcon("paper")}<code>${mmHl(line, "drop")}</code></span>`;
  const [, item, amount = "1", chance = "1"] = m, table = (s.loot || []).some((x) => x.name.toLowerCase() === item.toLowerCase());
  return `<span class="mm-dl">${itemIcon(mmDropIcon(s, item))}<b class="mono">${esc(item)}</b>${table ? X.tag(t("x.mythicmobs.table"), "gold") : ""}<span>× ${esc(amount)}</span><em>${mmPct(chance)}</em></span>`;
}

/* ---------- état et rendu de l'éditeur ---------- */
/** Ouvre l'éditeur sur des listes (copiées) ; bad : lignes que MythicMobs n'a pas lues, par liste. */
function mmEdOpen(s, key, lists, bad = {}) {
  s.ed = { key, edit: null, dirty: false, trig: false,
    lists: Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, [...(v || [])]])),
    bad: Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, new Set(v || [])])) };
}
const mmIb = (act, arg, label, title, disabled, cls = "") => `<button type="button" class="mm-ib ${cls}" data-x-act="${act}" data-x-arg="${esc(arg)}" title="${esc(title)}"${disabled ? " disabled" : ""}>${label}</button>`;
const mmEdBox = (s, list) => `<div class="mm-ed" data-x-part="mm-ed-${list}">${mmEdInner(s, list)}</div>`;
function mmEdInner(s, list) {
  const kind = MM_KIND[list], lines = s.ed.lists[list] || [], dang = mmDanger(s), admin = mmAdmin(s);
  const locked = !admin && lines.some(dang), bad = s.ed.bad[list] || new Set(), ed = s.ed.edit && s.ed.edit.list === list ? s.ed.edit.i : -1;
  const rows = lines.map((l, i) => {
    const d = dang(l), b = bad.has(l), editable = kind !== "drop" || MM_DROP_RE.test(l.trim());
    return `<div class="mm-ln ${d ? "lock" : ""} ${b ? "bad" : ""} ${i === ed ? "on" : ""}">
      <span class="mm-ln-n">${i + 1}</span><span class="mm-ln-c">${kind === "drop" ? mmDropLine(s, l) : `<code>${mmHl(l, kind)}</code>`}</span>
      ${b ? `<span class="mm-ln-flag warn" title="${esc(t("x.mythicmobs.ed.badLine"))}">!</span>` : ""}
      ${d ? `<span class="mm-ln-flag lock" title="${esc(t("x.mythicmobs.ed.lockLine"))}">${itemIcon("command_block")}</span>` : ""}
      ${locked ? "" : `<span class="mm-ln-act">${mmIb("lnup", `${list}:${i}`, "▲", t("x.mythicmobs.ed.up"), i === 0)}${mmIb("lndown", `${list}:${i}`, "▼", t("x.mythicmobs.ed.down"), i === lines.length - 1)}${editable ? mmIb("lnedit", `${list}:${i}`, "✎", t("x.edit")) : ""}${mmIb("lndel", `${list}:${i}`, "×", t("x.remove"), false, "del")}</span>`}
    </div>`;
  }).join("");
  const btns = `<button type="button" class="btn ${ed >= 0 ? "primary" : ""} mm-ln-ok" data-x-act="lnadd" data-x-arg="${list}">${ed >= 0 ? t("x.mythicmobs.ed.apply") : `+ ${t("x.add")}`}</button>
    ${ed >= 0 ? `<button type="button" class="btn ghost" data-x-act="lncancel" data-x-arg="${list}">${t("common.cancel")}</button>` : ""}`;
  let add;
  if (locked) add = `<p class="mm-lockbar">${itemIcon("command_block")}<span>${t("x.mythicmobs.ed.locked")}</span></p>`;
  else if (kind === "drop") {
    const m = ed >= 0 ? MM_DROP_RE.exec(lines[ed].trim()) : null;
    add = `<div class="mm-ln-add drop"><span class="mm-dicon">${itemIcon(m ? mmDropIcon(s, m[1]) : "bundle")}</span>
      <div class="mm-ln-box"><input class="input mono mm-ln-in" data-list="${list}" data-kind="drop" value="${esc(m ? m[1] : "")}" placeholder="${esc(t("x.mythicmobs.ed.dropPh"))}" maxlength="64" autocomplete="off" spellcheck="false"><div class="mm-sug" hidden></div></div>
      <input class="input mono mm-d-amt" value="${esc(m ? m[2] || "1" : "1")}" title="${esc(t("x.mythicmobs.ed.amount"))}" placeholder="1-3" maxlength="15" autocomplete="off">
      <span class="mm-d-ch" title="${esc(t("x.mythicmobs.ed.chance"))}"><input class="input mm-d-chance" type="number" min="0" max="100" step="any" value="${m ? Math.round(Number(m[3] ?? 1) * 1000) / 10 : 100}"><b>%</b></span>
      ${btns}</div>`;
  } else {
    add = `<div class="mm-ln-add"><div class="mm-ln-box"><input class="input mono mm-ln-in" data-list="${list}" data-kind="${kind}" value="${esc(ed >= 0 ? lines[ed] : "")}" placeholder="${esc(t(`x.mythicmobs.ed.ph.${kind}`))}" maxlength="512" autocomplete="off" spellcheck="false"><div class="mm-sug" hidden></div></div>${btns}</div>
      ${list === "Skills" && s.ed.trig ? `<div class="mm-trigs"><span>${t("x.mythicmobs.ed.triggers")}</span>${MM_QUICK_TRIG.map((x) => `<button type="button" class="mm-trig" data-x-act="lntrig" data-x-arg="${esc(x)}">${esc(x)}</button>`).join("")}</div>` : ""}`;
  }
  return `${lines.length ? `<div class="mm-lns">${rows}</div>` : `<p class="dim mm-ln-none">${t(kind === "drop" ? "x.mythicmobs.ed.noDrops" : "x.mythicmobs.ed.none")}</p>`}${add}`;
}
function mmEdSwap(s, list) {
  X.swap(`mm-ed-${list}`, mmEdInner(s, list));
  document.querySelectorAll(`[data-mm-count="${list}"]`).forEach((e) => { e.textContent = (s.ed.lists[list] || []).length; });
  document.querySelectorAll(".mm-dirty").forEach((e) => { e.hidden = !s.ed.dirty; });
}
function mmLn(s, arg, fn) {
  const k = arg.lastIndexOf(":"), list = arg.slice(0, k), i = Number(arg.slice(k + 1)), L = s.ed.lists[list];
  if (!L) return;
  fn(L, i);
  s.ed.edit = null; s.ed.dirty = true; mmEdSwap(s, list);
}
function mmLnAdd(s, list, el) {
  const box = el.closest(".mm-ed").querySelector(".mm-ln-add"), inp = box && box.querySelector(".mm-ln-in");
  if (!inp) return;
  let line;
  if (MM_KIND[list] === "drop") {
    const item = inp.value.trim(), amt = box.querySelector(".mm-d-amt").value.trim() || "1", ch = Number(box.querySelector(".mm-d-chance").value);
    if (!/^[A-Za-z0-9_:-]{1,64}$/.test(item)) { toast(t("x.mythicmobs.err.drop"), true); return; }
    if (!/^\d{1,6}(\.\d+)?((-|to)\d{1,6}(\.\d+)?)?$/.test(amt) || !(ch >= 0 && ch <= 100)) { toast(t("x.err.number"), true); return; }
    line = `${item} ${amt} ${Math.round(ch * 10) / 1000}`;
  } else {
    line = inp.value.replace(/[\r\n]+/g, " ").trim();
    if (!line) { inp.focus(); return; }
    if (line.length > 512) { toast(t("x.err.text"), true); return; }
  }
  if (!mmAdmin(s) && mmDanger(s)(line)) { toast(t("x.err.admin"), true); return; }
  const L = s.ed.lists[list], e = s.ed.edit;
  if (e && e.list === list) L[e.i] = line; else L.push(line);
  s.ed.edit = null; s.ed.dirty = true; mmEdSwap(s, list);
  const again = document.querySelector(`[data-x-part="mm-ed-${list}"] .mm-ln-in`);
  if (again) again.focus();
}
const mmEdActions = {
  lnup: (el, s) => mmLn(s, el.dataset.xArg, (L, i) => { if (i > 0) [L[i - 1], L[i]] = [L[i], L[i - 1]]; }),
  lndown: (el, s) => mmLn(s, el.dataset.xArg, (L, i) => { if (i < L.length - 1) [L[i + 1], L[i]] = [L[i], L[i + 1]]; }),
  lndel: (el, s) => mmLn(s, el.dataset.xArg, (L, i) => L.splice(i, 1)),
  lnedit: (el, s) => {
    const arg = el.dataset.xArg, k = arg.lastIndexOf(":"), list = arg.slice(0, k);
    s.ed.edit = { list, i: Number(arg.slice(k + 1)) }; mmEdSwap(s, list);
    const inp = document.querySelector(`[data-x-part="mm-ed-${list}"] .mm-ln-in`);
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  },
  lncancel: (el, s) => { s.ed.edit = null; mmEdSwap(s, el.dataset.xArg); },
  lnadd: (el, s) => mmLnAdd(s, el.dataset.xArg, el),
  lntrig: (el) => {
    const inp = el.closest(".mm-ed").querySelector(".mm-ln-in");
    inp.value = `${inp.value.replace(/\s*~\S*\s*$/, "").trim()} ${el.dataset.xArg}`.trim();
    inp.focus();
  },
};

/* ---------- aide à la saisie ---------- */
function mmSugSource(s, kind, sig, atStart) {
  const cat = s.catalog || { mechanics: [], targeters: [], conditions: [], triggers: [] };
  if (kind === "drop") {
    if (!atStart) return null;
    return [...(s.items || []).map((i) => ({ name: i.id, desc: i.name, icon: i.material })), ...(s.loot || []).map((x) => ({ name: x.name, desc: t("x.mythicmobs.table"), icon: "bundle" })),
      ...Object.keys(MM_SPECIAL_DROPS).map((n) => ({ name: n, desc: "", icon: MM_SPECIAL_DROPS[n] })), ...[...TEX.item].filter((n) => !/_(\d+|pulling_\d|open_\w+)$/.test(n)).map((n) => ({ name: n, desc: "", icon: n }))];
  }
  if (sig.startsWith("@")) return cat.targeters;
  if (sig.startsWith("~")) return cat.triggers;
  if (sig.startsWith("?")) return cat.conditions;
  return atStart ? (kind === "cond" ? cat.conditions : cat.mechanics) : null;
}
function mmSuggest(inp) {
  const s = X.st[mmId], box = inp.parentElement.querySelector(".mm-sug");
  if (!box) return;
  const v = inp.value, pos = inp.selectionStart ?? v.length, before = v.slice(0, pos);
  const depth = [...before].reduce((d, ch) => d + (ch === "{" || ch === "[" ? 1 : ch === "}" || ch === "]" ? -1 : 0), 0);
  const m = /([@~?!]*)([A-Za-z0-9_:-]*)$/.exec(before), sig = m[1], word = m[2].toLowerCase(), from = pos - m[0].length;
  const src = depth > 0 ? null : mmSugSource(s, inp.dataset.kind, sig, !before.slice(0, from).trim());
  if (!src || (!word && !sig)) { box.hidden = true; return; }
  const pre = inp.dataset.kind === "drop" ? "" : sig, bare = (n) => n.toLowerCase().replace(/^on/, "");
  const score = (x) => {
    const n = x.name.toLowerCase();
    if (n.startsWith(word) || (sig.startsWith("~") && bare(n).startsWith(word))) return 0;
    if ((x.aliases || []).some((a) => a.toLowerCase().startsWith(word))) return 1;
    return n.includes(word) ? 2 : 9;
  };
  const hits = src.map((x) => [score(x), x]).filter(([k]) => k < 9).sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length).slice(0, 8).map(([, x]) => x);
  box.innerHTML = hits.map((x, k) => `<button type="button" class="mm-sug-i ${k ? "" : "on"}" data-sug="${esc(pre + x.name)}" data-from="${from}" data-to="${pos}">
    ${x.icon ? itemIcon(x.icon) : ""}<b>${esc(pre + x.name)}</b>${(x.aliases || []).length ? `<span>${esc(x.aliases.slice(0, 3).join(" · "))}</span>` : ""}${x.desc ? `<small>${esc(x.desc)}</small>` : ""}</button>`).join("");
  box.hidden = !hits.length;
}
function mmSugPick(b) {
  const inp = b.closest(".mm-ln-box").querySelector(".mm-ln-in"), v = inp.value, from = Number(b.dataset.from), to = Number(b.dataset.to), sug = b.dataset.sug;
  inp.value = v.slice(0, from) + sug + v.slice(to);
  const at = from + sug.length;
  inp.focus(); inp.setSelectionRange(at, at);
  b.parentElement.hidden = true;
  if (inp.dataset.kind === "drop") { const ic = inp.closest(".mm-ln-add").querySelector(".mm-dicon"); if (ic) ic.innerHTML = itemIcon(mmDropIcon(X.st[mmId], inp.value.trim())); }
}
document.addEventListener("input", (e) => {
  const inp = e.target.closest && e.target.closest(".mm-ln-in");
  if (!inp) return;
  mmSuggest(inp);
  if (inp.dataset.kind === "drop") { const ic = inp.closest(".mm-ln-add").querySelector(".mm-dicon"); if (ic) ic.innerHTML = itemIcon(mmDropIcon(X.st[mmId], inp.value.trim() || "bundle")); }
});
document.addEventListener("keydown", (e) => {
  const inp = e.target.closest && e.target.closest(".mm-ln-add input");
  if (!inp) return;
  const sug = inp.classList.contains("mm-ln-in") ? inp.parentElement.querySelector(".mm-sug") : null, open = sug && !sug.hidden && sug.children.length;
  if (open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
    e.preventDefault();
    const items = [...sug.children], i = items.findIndex((x) => x.classList.contains("on")), j = (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items.forEach((x, k) => x.classList.toggle("on", k === j));
  } else if (open && (e.key === "Tab" || e.key === "Enter")) {
    e.preventDefault(); mmSugPick(sug.querySelector(".on") || sug.children[0]);
  } else if (e.key === "Enter") {
    e.preventDefault(); inp.closest(".mm-ed").querySelector(".mm-ln-ok").click();
  } else if (e.key === "Escape" && open) {
    e.preventDefault(); e.stopPropagation(); sug.hidden = true;
  }
}, true);
document.addEventListener("mousedown", (e) => { const b = e.target.closest && e.target.closest(".mm-sug-i"); if (b) { e.preventDefault(); mmSugPick(b); } });
document.addEventListener("focusout", (e) => {
  if (!e.target.classList || !e.target.classList.contains("mm-ln-in")) return;
  setTimeout(() => { const box = e.target.parentElement && e.target.parentElement.querySelector(".mm-sug"); if (box && document.activeElement !== e.target) box.hidden = true; }, 150);
});

/* ---------- lignes d'un mob (fenêtres) ---------- */
async function mmMobLinesDialog(s, m, list) {
  if (!m) return;
  await Promise.all([mmLoadCatalog(s), list === "Drops" && !s.items ? mmLoadItems(s) : null, list === "Drops" && !s.loot ? mmLoadLoot(s) : null]);
  const lines = list === "Skills" ? m.skillLines || [] : (m.drops || []).map((d) => d.raw || `${d.item} ${d.amount} ${d.chance}`);
  const bad = list === "Skills" ? ((m.skillLoad || {}).bad || []).map((i) => lines[i]) : [];
  mmEdOpen(s, `mob:${m.id}:${list}`, { [list]: lines }, { [list]: bad });
  s.ed.trig = list === "Skills";
  const v = await X.dialog({
    title: t(list === "Skills" ? "x.mythicmobs.ed.mobSkillsTitle" : "x.mythicmobs.ed.mobDropsTitle", { name: esc(m.name) }),
    lead: t(list === "Skills" ? "x.mythicmobs.ed.mobSkillsLead" : "x.mythicmobs.ed.mobDropsLead", { file: esc(m.file) }),
    icon: list === "Skills" ? "enchanted_book" : "bundle", color: mmCol(m), wide: true, cls: "mm-ed-form", ok: t("x.save"),
    body: `<div class="mm-ed-sec">${mmEdBox(s, list)}</div>`,
  });
  if (!v) return;
  const now = s.ed.lists[list];
  if (JSON.stringify(now) === JSON.stringify(lines)) { toast(t("x.mythicmobs.nothing")); return; }
  await X.post(mmId, `mobs/${encodeURIComponent(m.id)}/${list === "Skills" ? "skills" : "drops"}`, list === "Skills" ? { skills: now } : { drops: now });
  await mmWait(); s.ed = null;
  await Promise.all([mmLoadMobs(s), mmLoadCatalog(s, true)]);
  const after = mmMob(s, m.id), miss = after ? (list === "Skills" ? (after.skillLoad || {}).missing : after.dropMissing) : 0;
  if (miss) toast(t("x.mythicmobs.ed.savedBad", { n: miss }), true);
  else toast(t(list === "Skills" ? "x.mythicmobs.ed.mobSkillsSaved" : "x.mythicmobs.ed.mobDropsSaved", { name: m.name }));
  X.render();
}
function mmMobSkillsSec(s, m) {
  const lines = m.skillLines || [], load = m.skillLoad || {}, bad = new Set((load.bad || []).map((i) => lines[i]));
  return `<div class="mm-sec"><h4>${t("x.mythicmobs.ed.list.Skills")} <em>${lines.length}</em></h4>
    ${lines.length ? `<div class="mm-pre">${lines.slice(0, 8).map((l) => `<code class="${bad.has(l) ? "bad" : ""}">${mmHl(l, "skill")}</code>`).join("")}${lines.length > 8 ? `<small>+ ${lines.length - 8}</small>` : ""}</div>`
      : `<p class="dim">${t("x.mythicmobs.ed.noMobSkills")}</p>`}
    ${load.missing ? `<p class="mm-warn">${itemIcon("barrier")}<span>${t("x.mythicmobs.ed.missing", { n: load.missing })}</span></p>` : ""}
    <button type="button" class="btn ghost mm-small" data-x-act="mskills">${itemIcon("enchanted_book", "x-bi")}${t("x.mythicmobs.ed.editSkills")}</button></div>`;
}

/* =====================================================================================================================
   onglet Compétences (métacompétences éditables)
   ===================================================================================================================== */
function mmSkillRows(s) {
  const list = (s.skills || []).filter((k) => !s.kq || `${k.name} ${k.file}`.toLowerCase().includes(s.kq));
  return X.rows(list, (k) => X.row({
    icon: k.danger ? "command_block" : k.cooldown ? "enchanted_book" : "book", act: "kselect", arg: k.name, on: k.name === s.ksel,
    title: esc(k.name), sub: `<span class="mono">${esc(k.file)}</span>`, r: (k.load || {}).missing ? "#f59e0b" : k.danger ? "#ef4444" : "#c084fc",
    meta: `${(k.load || {}).missing ? X.tag(`! ${k.load.missing}`, "gold") : ""}${k.cooldown ? X.tag(`${esc(k.cooldown)} ${t("x.mythicmobs.sec")}`, "blue") : ""}${X.tag(t("x.mythicmobs.linesN", { n: k.lines }), "ether")}`,
  }), s.kq ? "x.noMatch" : "x.mythicmobs.noSkills");
}
function mmSkillsTab(s) {
  const k = s.ksel && s.ksel !== "+new" ? mmSkill(s, s.ksel) : null;
  return `<div class="mm-sk">
    ${X.card(t("x.mythicmobs.grimoire"), `<div class="mm-sk-q">${X.search("ksearch", s.kq, t("x.mythicmobs.ksearch"))}</div><div data-x-part="mm-skills">${mmSkillRows(s)}</div>`,
      { icon: "enchanted_book", cls: "mm-sk-list", tools: X.btn(t("x.mythicmobs.ed.newSkill"), "kcreate", { kind: "primary", icon: "writable_book" }) })}
    ${k || s.ksel === "+new" ? mmSkillSheet(s, k) : mmSkillIdle(s)}
  </div>`;
}
function mmSkillIdle(s) {
  const files = new Set((s.skills || []).map((k) => k.file)).size, bad = (s.skills || []).filter((k) => (k.load || {}).missing).length;
  return `<aside class="card x-detail mm-sk-idle" style="--r:#c084fc">
    <div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("knowledge_book")}</div>
    <h2>${t("x.mythicmobs.grimoire")}</h2><p class="x-detail-sub">${t("x.mythicmobs.ed.skillsIdle")}</p>
    <div class="x-stats">${X.stat(t("x.mythicmobs.tab.skills"), fmtNum((s.skills || []).length), "enchanted_book")}${X.stat(t("x.mythicmobs.files"), fmtNum(files), "paper")}
      ${X.stat(t("x.mythicmobs.ed.unread"), fmtNum(bad), "barrier")}</div>
    <div class="x-detail-act">${X.btn(t("x.mythicmobs.ed.newSkill"), "kcreate", { kind: "primary", icon: "writable_book" })}${X.btn(t("x.mythicmobs.reloadBtn"), "reload", { icon: "recovery_compass" })}</div>
  </aside>`;
}
function mmSheetHead(icon, title, sub, tools) {
  return `<header class="mm-sheet-h"><span class="mm-sheet-ic">${itemIcon(icon)}</span><div class="mm-sheet-t"><h2>${title}</h2><p>${sub}</p></div><div class="x-tools">${tools}</div></header>`;
}
function mmSkillSheet(s, k) {
  const key = `skill:${k ? k.name : "+new"}`;
  if (!s.ed || s.ed.key !== key) {
    const lines = k ? k.lists.Skills : [];
    mmEdOpen(s, key, k ? k.lists : Object.fromEntries(MM_SKILL_LISTS.map((l) => [l, []])), { Skills: k ? ((k.load || {}).bad || []).map((i) => lines[i]) : [] });
  }
  const load = (k && k.load) || {}, lockedAny = !mmAdmin(s) && MM_SKILL_LISTS.some((l) => (s.ed.lists[l] || []).some(mmDanger(s)));
  return `<section class="card x-card mm-sheet" style="--r:#c084fc">
    ${mmSheetHead(k ? "enchanted_book" : "writable_book", k ? esc(k.name) : t("x.mythicmobs.ed.newSkill"), k ? `<span class="mono">${esc(k.file)}</span>` : t("x.mythicmobs.ed.newSkillLead"),
      `${k && k.danger ? X.tag(t("x.mythicmobs.ed.adminTag"), "red") : ""}<span class="x-pill gold mm-dirty"${s.ed.dirty ? "" : " hidden"}>${t("x.mythicmobs.ed.unsaved")}</span>`)}
    <div class="mm-sheet-b">
      <div class="mm-sheet-f">${k ? "" : `<label class="x-field"><span>${t("x.mythicmobs.ed.skillName")}</span><input class="input mono" id="mm-k-name" maxlength="64" placeholder="FrostNova" autocomplete="off" spellcheck="false"></label>`}
        <label class="x-field"><span>${t("x.mythicmobs.cooldownS")}</span><input class="input" id="mm-k-cd" type="number" min="0" max="86400" step="any" value="${esc(k && k.cooldown != null ? k.cooldown : "")}" placeholder="0"></label></div>
      ${load.missing ? `<p class="mm-warn">${itemIcon("barrier")}<span>${t("x.mythicmobs.ed.missing", { n: load.missing })}</span></p>` : ""}
      ${lockedAny ? `<p class="mm-lockbar">${itemIcon("command_block")}<span>${t("x.mythicmobs.ed.lockedSheet")}</span></p>` : ""}
      ${MM_SKILL_LISTS.map((l) => `<div class="mm-ed-sec"><h4>${t(`x.mythicmobs.ed.list.${l}`)} <em data-mm-count="${l}">${(s.ed.lists[l] || []).length}</em><small>${t(`x.mythicmobs.ed.help.${l}`)}</small></h4>${mmEdBox(s, l)}</div>`).join("")}
    </div>
    <footer class="mm-sheet-a">${X.btn(t("x.save"), "ksave", { kind: "primary", icon: "writable_book" })}
      ${k ? X.btn(t("x.mythicmobs.ed.cast"), "kcast", { icon: "blaze_powder", disabled: api.mode === "live" && !api.me.inGame, title: api.me.inGame || api.mode !== "live" ? t("x.mythicmobs.ed.castHint") : t("x.mythicmobs.notInGame") }) : ""}
      ${k ? X.btn(t("x.delete"), "kdelete", { kind: "danger", icon: "tnt" }) : X.btn(t("common.cancel"), "kcancel", { kind: "ghost" })}</footer>
  </section>`;
}
/** Corps d'une écriture de listes : seulement celles qui ont changé (une liste verrouillée qu'on n'a pas touchée ne bloque pas). */
function mmChanged(s, orig, map) {
  const body = {};
  for (const [list, key] of map) if (!orig || JSON.stringify(s.ed.lists[list] || []) !== JSON.stringify(orig[list] || [])) body[key] = s.ed.lists[list] || [];
  return body;
}
const mmSkillActions = {
  kselect: (el, s) => { s.ksel = s.ksel === el.dataset.xArg ? null : el.dataset.xArg; s.ed = null; X.render(); },
  kcreate: (el, s) => { s.ksel = "+new"; s.ed = null; X.render(); setTimeout(() => document.getElementById("mm-k-name")?.focus(), 50); },
  kcancel: (el, s) => { s.ksel = null; s.ed = null; X.render(); },
  ksave: async (el, s) => {
    const k = s.ksel !== "+new" ? mmSkill(s, s.ksel) : null, name = k ? k.name : (document.getElementById("mm-k-name") || {}).value?.trim();
    if (!k && !/^[A-Za-z0-9_-]{1,64}$/.test(name || "")) { toast(t("x.err.name"), true); return; }
    if (!k && (s.skills || []).some((x) => x.name.toLowerCase() === name.toLowerCase())) { toast(t("x.err.exists"), true); return; }
    const cd = (document.getElementById("mm-k-cd") || {}).value?.trim() ?? "";
    const body = mmChanged(s, k && k.lists, [["Skills", "skills"], ["Conditions", "conditions"], ["TargetConditions", "targetConditions"], ["TriggerConditions", "triggerConditions"]]);
    if (!k || cd !== String(k.cooldown ?? "")) body.cooldown = cd;
    if (k && !Object.keys(body).length) { toast(t("x.mythicmobs.nothing")); return; }
    if (!k) body.name = name;
    el.disabled = true;
    try { await X.post(mmId, k ? `skills/${encodeURIComponent(k.name)}/edit` : "skills/create", body); } finally { el.disabled = false; }
    await mmWait(); s.ed = null;
    await Promise.all([mmLoadSkills(s), mmLoadCatalog(s, true)]);
    s.ksel = name;
    const now = mmSkill(s, name), miss = now && now.load ? now.load.missing : 0;
    if (miss) toast(t("x.mythicmobs.ed.savedBad", { n: miss }), true);
    else toast(t(k ? "x.mythicmobs.ed.skillSaved" : "x.mythicmobs.ed.skillCreated", { name }));
    X.render();
  },
  kcast: async (el, s) => {
    const k = mmSkill(s, s.ksel); if (!k) return;
    await X.post(mmId, `skills/${encodeURIComponent(k.name)}/cast`);
    toast(t("x.mythicmobs.ed.casted", { name: k.name }));
  },
  kdelete: async (el, s) => {
    const k = mmSkill(s, s.ksel); if (!k) return;
    if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(k.name) }), text: t("x.mythicmobs.ed.deleteSkillText", { file: esc(k.file) }) })) return;
    await X.post(mmId, `skills/${encodeURIComponent(k.name)}/delete`);
    await mmWait(); s.ksel = null; s.ed = null;
    await Promise.all([mmLoadSkills(s), mmLoadCatalog(s, true)]);
    toast(t("x.mythicmobs.ed.skillDeleted", { name: k.name })); X.render();
  },
  mskills: (el, s) => mmMobLinesDialog(s, mmMob(s, s.sel), "Skills"),
  mdrops: (el, s) => mmMobLinesDialog(s, mmMob(s, s.sel), "Drops"),
};

/* =====================================================================================================================
   onglet Butins (tables de butins)
   ===================================================================================================================== */
function mmLootRows(s) {
  return X.rows(s.loot || [], (tb) => X.row({
    icon: "bundle", act: "lselect", arg: tb.name, on: tb.name === s.lsel, title: esc(tb.name), r: tb.dropMissing ? "#f59e0b" : tb.danger ? "#ef4444" : "#f5c74b",
    sub: `<span class="mm-lt-ic">${(tb.drops || []).slice(0, 6).map((d) => itemIcon(d.table ? "bundle" : d.icon)).join("")}</span> ${t("x.mythicmobs.ed.dropsN", { n: (tb.drops || []).length })}`,
    meta: tb.dropMissing ? X.tag(`! ${tb.dropMissing}`, "gold") : tb.danger ? X.tag(t("x.mythicmobs.ed.adminTag"), "red") : "",
  }), "x.mythicmobs.ed.noTables");
}
function mmLootTab(s) {
  const tb = s.lsel && s.lsel !== "+new" ? mmTable(s, s.lsel) : null;
  return `<div class="mm-sk">
    ${X.card(t("x.mythicmobs.ed.lootTitle"), `<div data-x-part="mm-loot">${mmLootRows(s)}</div>`,
      { icon: "bundle", cls: "mm-sk-list", tools: X.btn(t("x.mythicmobs.ed.newTable"), "lcreate", { kind: "primary", icon: "bundle" }) })}
    ${tb || s.lsel === "+new" ? mmTableSheet(s, tb) : `<aside class="card x-detail mm-sk-idle" style="--r:#f5c74b">
      <div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("bundle")}</div>
      <h2>${t("x.mythicmobs.ed.lootTitle")}</h2><p class="x-detail-sub">${t("x.mythicmobs.ed.lootIdle", { n: (s.loot || []).length })}</p>
      <div class="x-detail-act">${X.btn(t("x.mythicmobs.ed.newTable"), "lcreate", { kind: "primary", icon: "bundle" })}</div></aside>`}
  </div>`;
}
function mmTableSheet(s, tb) {
  const key = `table:${tb ? tb.name : "+new"}`;
  if (!s.ed || s.ed.key !== key) mmEdOpen(s, key, { Drops: tb ? tb.dropLines : [], Conditions: tb ? tb.conditions : [] });
  const num = (id, label, v, hint) => `<label class="x-field"><span>${label}</span><input class="input" id="${id}" type="number" min="0" max="1000" step="1" value="${esc(v ?? "")}" placeholder="—">${hint ? `<small>${hint}</small>` : ""}</label>`;
  const locked = !mmAdmin(s) && ["Drops", "Conditions"].some((l) => (s.ed.lists[l] || []).some(mmDanger(s)));
  return `<section class="card x-card mm-sheet" style="--r:#f5c74b">
    ${mmSheetHead("bundle", tb ? esc(tb.name) : t("x.mythicmobs.ed.newTable"), tb ? `<span class="mono">${esc(tb.file)}</span>` : t("x.mythicmobs.ed.newTableLead"),
      `${tb && tb.danger ? X.tag(t("x.mythicmobs.ed.adminTag"), "red") : ""}<span class="x-pill gold mm-dirty"${s.ed.dirty ? "" : " hidden"}>${t("x.mythicmobs.ed.unsaved")}</span>`)}
    <div class="mm-sheet-b">
      <div class="mm-sheet-f">${tb ? "" : `<label class="x-field"><span>${t("x.mythicmobs.ed.tableName")}</span><input class="input mono" id="mm-t-name" maxlength="64" placeholder="CryptLoot" autocomplete="off" spellcheck="false"></label>`}
        ${num("mm-t-min", "MinItems", tb ? tb.min : "", t("x.mythicmobs.ed.minHint"))}${num("mm-t-max", "MaxItems", tb ? tb.max : "", t("x.mythicmobs.ed.maxHint"))}${num("mm-t-total", "TotalItems", tb ? tb.total : "", t("x.mythicmobs.ed.totalHint"))}</div>
      ${tb && tb.dropMissing ? `<p class="mm-warn">${itemIcon("barrier")}<span>${t("x.mythicmobs.ed.dropMissing", { n: tb.dropMissing })}</span></p>` : ""}
      ${locked ? `<p class="mm-lockbar">${itemIcon("command_block")}<span>${t("x.mythicmobs.ed.lockedSheet")}</span></p>` : ""}
      <div class="mm-ed-sec"><h4>${t("x.mythicmobs.drops")} <em data-mm-count="Drops">${s.ed.lists.Drops.length}</em><small>${t("x.mythicmobs.ed.help.Drops")}</small></h4>${mmEdBox(s, "Drops")}</div>
      <div class="mm-ed-sec"><h4>${t("x.mythicmobs.ed.list.Conditions")} <em data-mm-count="Conditions">${s.ed.lists.Conditions.length}</em><small>${t("x.mythicmobs.ed.help.TableConditions")}</small></h4>${mmEdBox(s, "Conditions")}</div>
    </div>
    <footer class="mm-sheet-a">${X.btn(t("x.save"), "lsave", { kind: "primary", icon: "bundle" })}${tb ? X.btn(t("x.delete"), "ldelete", { kind: "danger", icon: "tnt" }) : X.btn(t("common.cancel"), "lcancel", { kind: "ghost" })}</footer>
  </section>`;
}
const mmLootActions = {
  lselect: (el, s) => { s.lsel = s.lsel === el.dataset.xArg ? null : el.dataset.xArg; s.ed = null; X.render(); },
  lcreate: (el, s) => { s.lsel = "+new"; s.ed = null; X.render(); setTimeout(() => document.getElementById("mm-t-name")?.focus(), 50); },
  lcancel: (el, s) => { s.lsel = null; s.ed = null; X.render(); },
  lsave: async (el, s) => {
    const tb = s.lsel !== "+new" ? mmTable(s, s.lsel) : null, name = tb ? tb.name : (document.getElementById("mm-t-name") || {}).value?.trim();
    if (!tb && !/^[A-Za-z0-9_-]{1,64}$/.test(name || "")) { toast(t("x.err.name"), true); return; }
    const body = mmChanged(s, tb && { Drops: tb.dropLines, Conditions: tb.conditions }, [["Drops", "drops"], ["Conditions", "conditions"]]);
    for (const [id, k, f] of [["mm-t-min", "min", "min"], ["mm-t-max", "max", "max"], ["mm-t-total", "total", "total"]]) {
      const v = (document.getElementById(id) || {}).value?.trim() ?? "";
      if (!tb || v !== String(tb[f] ?? "")) body[k] = v;
    }
    if (tb && !Object.keys(body).length) { toast(t("x.mythicmobs.nothing")); return; }
    if (!tb) body.name = name;
    el.disabled = true;
    try { await X.post(mmId, tb ? `droptables/${encodeURIComponent(tb.name)}/edit` : "droptables/create", body); } finally { el.disabled = false; }
    await mmWait(); s.ed = null;
    await Promise.all([mmLoadLoot(s), mmLoadCatalog(s, true)]);
    s.lsel = name;
    const now = mmTable(s, name);
    if (now && now.dropMissing) toast(t("x.mythicmobs.ed.savedBad", { n: now.dropMissing }), true);
    else toast(t(tb ? "x.mythicmobs.ed.tableSaved" : "x.mythicmobs.ed.tableCreated", { name }));
    X.render();
  },
  ldelete: async (el, s) => {
    const tb = mmTable(s, s.lsel); if (!tb) return;
    if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(tb.name) }), text: t("x.mythicmobs.ed.deleteTableText", { file: esc(tb.file) }) })) return;
    await X.post(mmId, `droptables/${encodeURIComponent(tb.name)}/delete`);
    await mmWait(); s.lsel = null; s.ed = null;
    await Promise.all([mmLoadLoot(s), mmLoadCatalog(s, true)]);
    toast(t("x.mythicmobs.ed.tableDeleted", { name: tb.name })); X.render();
  },
};
Object.assign(X.defs[mmId].actions, mmEdActions, mmSkillActions, mmLootActions);

/* =====================================================================================================================
   maquette (sans plugin) : une petite base qui retient les changements, pour que la page se manipule en entier
   ===================================================================================================================== */
let MMD = null;
function mmDemoDB() {
  if (MMD) return MMD;
  const M = (id, type, display, health, damage, file, extra = {}) => ({ id, type, display, health, damage, armor: null, speed: null, faction: null, skills: 0, models: [], drops: [],
    equipment: [], options: {}, file, alive: 0, boss: false, vanilla: false, ...extra });
  const EX = "mobs/ExampleMobs.yml", VA = "mobs/VanillaMobs.yml", CR = "mobs/dungeons/crypt.yml", BO = "mobs/bosses.yml", WI = "mobs/wilds.yml";
  const D = (item, amount, chance, icon, table) => ({ raw: `${item} ${amount} ${chance}`, item, amount, chance, icon, table: !!table });
  const E = (item, slot, icon) => ({ item, slot, icon });
  MMD = {
    mobs: [
      M("SkeletalKnight", "wither_skeleton", "&aSkeletal Knight", 40, 8, EX, { speed: .1, alive: 3, options: { MovementSpeed: "0.1" },
        equipment: [E("IRON_HELMET", "head", "iron_helmet"), E("IRON_CHESTPLATE", "chest", "iron_chestplate"), E("IRON_LEGGINGS", "legs", "iron_leggings"), E("IRON_BOOTS", "feet", "iron_boots"), E("IRON_SWORD", "hand", "iron_sword"), E("SHIELD", "offhand", "shield")],
        drops: [D("GOLD_NUGGET", "1to2", "0.5", "gold_nugget")] }),
      M("SkeletonKing", "wither_skeleton", "&6&lSkeleton King", 500, 10, EX, { speed: .2, skills: 4, boss: true, alive: 1, options: { MovementSpeed: "0.2", AlwaysShowName: "true", PreventOtherDrops: "true" },
        equipment: [E("KingsCrown", "head", "golden_helmet"), E("SkeletonKingSword", "hand", "diamond_sword")], drops: [D("SkeletonKingDrops", "1", "1", "bundle", true)] }),
      M("SkeletalMinion", "skeleton", "&2Skeletal Minion", 10, 2, EX, { speed: .1, alive: 6, options: { MovementSpeed: "0.1" } }),
      M("StaticallyChargedSheep", "sheep", "&aStatically Charged Sheep", 100, 2, EX, { speed: .3, skills: 1, options: { MovementSpeed: "0.3" } }),
      M("AngrySludge", "slime", "&aAngry Sludge", 100, 2, EX, { speed: .1, skills: 2, alive: 1, options: { MovementSpeed: "0.1", PreventOtherDrops: "true" } }),
      M("CAVE_SPIDER", "cave_spider", "", 30, 7, VA, { vanilla: true }),
      M("WITHER_SKELETON", "wither_skeleton", "", 50, 10, VA, { vanilla: true }),
      M("GIANT", "giant", "", 1000, 20, VA, { vanilla: true, skills: 1 }),
      M("CryptGhoul", "husk", "&7Crypt Ghoul", 60, 7, CR, { faction: "undead", alive: 4, skills: 2, drops: [D("ROTTEN_FLESH", "1to3", "0.8", "rotten_flesh"), D("CryptKey", "1", "0.02", "ominous_trial_key")] }),
      M("BoneArcher", "stray", "&bBone Archer", 45, 6, CR, { faction: "undead", alive: 2, equipment: [E("BOW", "hand", "bow")], drops: [D("ARROW", "2to6", "0.6", "arrow"), D("BONE", "1to2", "0.5", "bone")] }),
      M("Lichling", "evoker", "&5Lichling", 120, 9, CR, { faction: "undead", skills: 5, drops: [D("ShamanStaff", "1", "0.05", "blaze_rod")] }),
      M("DrownedSentinel", "drowned", "&3Drowned Sentinel", 80, 8, CR, { equipment: [E("TidecallerTrident", "hand", "trident")], drops: [D("PRISMARINE_SHARD", "1to4", "0.7", "prismarine_shard")] }),
      M("TheHollowWarden", "warden", "&4&lThe Hollow Warden", 2500, 30, BO, { boss: true, skills: 9, models: ["hollow_warden"], armor: 12, options: { Despawn: "persistent", AlwaysShowName: "true", PreventOtherDrops: "true", KnockbackResistance: "1" },
        drops: [D("WardenDrops", "1", "1", "bundle", true), D("WardenHeart", "1", "0.25", "echo_shard"), D("experience", "500", "1", "experience_bottle")] }),
      M("AshenBrute", "piglin_brute", "&cAshen Brute", 160, 14, BO, { faction: "nether", skills: 3, equipment: [E("AshenMace", "hand", "mace")] }),
      M("MagmaGolem", "iron_golem", "&6Magma Golem", 400, 18, BO, { skills: 4, armor: 8, alive: 1, drops: [D("MAGMA_CREAM", "2to5", "1", "magma_cream")] }),
      M("ForestWyvern", "phantom", "&2Forest Wyvern", 300, 16, WI, { skills: 6, models: ["forest_wyvern"], drops: [D("WyvernScale", "1to3", "0.6", "phantom_membrane")] }),
      M("GoblinScout", "baby_zombie", "&aGoblin Scout", 24, 4, WI, { faction: "goblins", alive: 5, speed: .35, models: ["goblin"], options: { MovementSpeed: "0.35" }, drops: [D("GoblinCoin", "1to4", "0.9", "gold_nugget")] }),
      M("GoblinShaman", "zombie", "&aGoblin &dShaman", 40, 5, WI, { faction: "goblins", skills: 3, models: ["goblin_shaman"], alive: 1 }),
      M("VoidStalker", "enderman", "&dVoid Stalker", 90, 11, WI, { skills: 2, options: { Silent: "true" } }),
      M("BogHag", "witch", "&2Bog Hag", 70, 6, WI, { skills: 4, drops: [D("SPLASH_POTION", "1", "0.3", "splash_potion")] }),
      M("RaidCaptain", "pillager", "&eRaid Captain", 110, 9, WI, { faction: "raiders", alive: 2 }),
      M("RabidWolf", "wolf", "&cRabid Wolf", 30, 6, WI, { alive: 3, speed: .4, options: { MovementSpeed: "0.4" } }),
      M("Emberling", "blaze", "&6Emberling", 50, 6, WI, { faction: "nether", options: { Glowing: "true" } }),
      M("TrainingDummy", "husk", "&fTraining Dummy", 1000, 0, "mobs/nyxcore.yml", { options: { NoAI: "true", Invincible: "true", Silent: "true" } }),
    ],
    items: [
      { id: "SkeletonKingSword", display: "&3Greatsword of the Skeleton King", material: "diamond_sword", lore: ["&6A powerful sword used by", "&6the King of Skeletons."], enchants: ["sharpness 5", "knockback 2", "fire_aspect 2"], file: "items/ExampleItems.yml" },
      { id: "KingsCrown", display: "&dCrown of the King", material: "golden_helmet", lore: ["&6A kingly crown that grants", "&6the wearer unwavering power!"], enchants: ["protection 2", "projectile_protection 2", "fire_protection 2", "blast_protection 2"], file: "items/ExampleItems.yml" },
      { id: "BanditTunic", display: "&aBandit Tunic", material: "leather_chestplate", lore: ["&6A leather tunic taken from", "&6the corpse of a bandit."], enchants: [], file: "items/ExampleItems.yml" },
      { id: "WardenHeart", display: "&4&lHeart of the Hollow", material: "echo_shard", lore: ["&8It still beats, slowly.", "", "&7Used to forge &5Hollow &7gear."], enchants: [], file: "items/bosses.yml", model: 1042 },
      { id: "WyvernScale", display: "&2Wyvern Scale", material: "phantom_membrane", lore: ["&7Light as a feather,", "&7hard as iron."], enchants: [], file: "items/wilds.yml" },
      { id: "GoblinCoin", display: "&eGoblin Coin", material: "gold_nugget", lore: ["&7Slightly bitten."], enchants: [], file: "items/wilds.yml", amount: 1 },
      { id: "ShamanStaff", display: "&dShaman Staff", material: "blaze_rod", lore: ["&7Hums with &dwild magic&7."], enchants: ["knockback 1"], file: "items/wilds.yml" },
      { id: "CryptKey", display: "&8Crypt Key", material: "ominous_trial_key", lore: ["&7Opens the sealed vault", "&7under the old chapel."], enchants: [], file: "items/dungeons.yml" },
      { id: "TidecallerTrident", display: "&b&lTidecaller", material: "trident", lore: ["&3The sea answers its call."], enchants: ["riptide 3", "impaling 4"], file: "items/dungeons.yml" },
      { id: "AshenMace", display: "&cAshen Mace", material: "mace", lore: ["&7Still warm."], enchants: ["density 3", "fire_aspect 1"], file: "items/bosses.yml" },
      { id: "FrostbiteBow", display: "&bFrostbite Bow", material: "bow", lore: ["&7Arrows slow their target."], enchants: ["power 4", "punch 1"], file: "items/wilds.yml" },
      { id: "PhoenixFeather", display: "&6Phoenix Feather", material: "feather", lore: ["&7A second chance, once."], enchants: [], file: "items/bosses.yml" },
    ].map((it) => ({ amount: 1, model: 0, name: it.display.replace(/[&§][0-9a-fk-or]/gi, ""), ...it })),
    spawners: [
      ["crypt_entrance", "world", [-38, 66, 24], "CryptGhoul", 30, 6, 2, 4, 4, true], ["crypt_archers", "world", [-55, 68, 34], "BoneArcher", 45, 4, 1, 3, 2, true],
      ["king_throne", "world", [-72, 64, 52], "SkeletonKing", 900, 1, 1, 1, 1, true], ["goblin_camp", "world", [34, 70, -26], "GoblinScout", 40, 8, 2, 6, 5, true],
      ["shaman_hut", "world", [46, 71, -40], "GoblinShaman", 120, 1, 1, 2, 1, true], ["wyvern_nest", "world", [62, 86, 38], "ForestWyvern", 1200, 1, 1, 2, 0, false],
      ["bog_hut", "world", [-12, 63, -58], "BogHag", 300, 2, 1, 3, 0, true], ["ashen_gate", "world_nether", [12, 70, -8], "AshenBrute", 60, 3, 1, 4, 0, true],
    ].map(([name, world, at, mob, cooldown, max, perSpawn, radius, active, timer]) => ({ name, group: name.split("_")[0], world, at, mob, cooldown,
      remaining: active < max && timer ? Math.round(cooldown * .4) : 0, warmup: 0, max, perSpawn, radius, activation: 40, leash: 32, level: 1, active, timer, checkPlayers: true })),
    skills: MM_DEMO_SKILLS.map(([name, file, cooldown, skills, conditions = [], targetConditions = [], triggerConditions = []]) =>
      ({ name, file, cooldown, lists: { Skills: skills, Conditions: conditions, TargetConditions: targetConditions, TriggerConditions: triggerConditions } })),
    loot: MM_DEMO_LOOT.map(([name, file, min, max, total, dropLines, conditions = []]) => ({ name, file, min, max, total, dropLines, conditions })),
  };
  for (const m of MMD.mobs) { m.skillLines = MM_DEMO_MOB_SKILLS[m.id] || []; m.skills = m.skillLines.length; }
  return MMD;
}
const MM_DEMO_SKILLS = [
  ["SmashAttack", "skills/ExampleSkills.yml", "8", ["message{cooldown=30;m=\"<mob.name><&co> Hahahah! I will crush you, fool!\"} @PlayersInRadius{r=40}", "teleport @target",
    "effect:sound{s=mob.endermen.portal;volume=1.0;pitch=0.5}", "delay 10", "damage{amount=5;ignorearmor=true} @PlayersInRadius{r=5}", "throw{velocity=10;velocityY=5} @PlayersInRadius{r=5}", "effect:explosion @Self"],
    ["targetwithin{d=25}"]],
  ["SummonSkeletons", "skills/ExampleSkills.yml", "15", ["message{m=\"<caster.name><&co> Arise, my minions!\"} @PlayersInRadius{r=40}", "delay 20", "summon{mob=SkeletalMinion;amount=2;noise=5} @Self",
    "delay 20", "summon{mob=SkeletalMinion;amount=2;noise=5} @Self"]],
  ["AngrySludgePoison", "skills/ExampleSkills.yml", "10", ["potion{type=POISON;lvl=2;duration=100} @PlayersInRadius{r=15}", "effect:particles{p=happyVillager;amount=1000;hSpread=15;ySpread=1} @Self"]],
  ["WardenSonicBoom", "skills/bosses.yml", "12", ["sound{s=entity.warden.sonic_charge;v=2} @self", "delay 34", "effect:particleline{p=sonic_boom;fromOrigin=true} @target",
    "damage{a=18;ignorearmor=true} @target", "throw{velocity=12;velocityY=4} @target"], ["incombat"], ["isplayer"]],
  ["WardenDarkness", "skills/bosses.yml", "20", ["potion{type=DARKNESS;duration=200;lvl=0} @PlayersInRadius{r=24}", "sound{s=entity.warden.heartbeat} @self"], ["targetwithin{d=24}"]],
  ["WardenRage", "skills/bosses.yml", null, ["message{m=\"&4The Hollow Warden is enraged!\"} @PlayersInRadius{r=48}", "potion{type=SPEED;duration=400;lvl=1} @self", "setspeed{speed=0.45} @self"],
    ["health{h=<50%}"]],
  ["GoblinSteal", "skills/wilds.yml", "6", ["takeitem{item=emerald;amount=1} @target", "message{m=\"&aHehe, shiny!\"} @target", "teleport{spreadh=8} @self"], ["targetwithin{d=3}"]],
  ["ShamanHex", "skills/wilds.yml", "10", ["potion{type=SLOWNESS;duration=80;lvl=2} @target", "effect:particles{p=witch;amount=40} @target", "damage{a=3} @target"]],
  ["WyvernDive", "skills/wilds.yml", "14", ["leap{velocity=200} @target", "delay 12", "damage{a=12} @EntitiesInRadius{r=4}", "effect:explosion @self"], ["targetwithin{d=30}"]],
  ["LichFrostNova", "skills/dungeons.yml", "9", ["effect:particlering{p=snowflake;r=6;points=48} @self", "freeze{ticks=120} @PlayersInRadius{r=6}", "damage{a=6} @PlayersInRadius{r=6}"]],
  ["MagmaSlam", "skills/bosses.yml", "7", ["jump{velocity=1.2} @self", "delay 15", "shockwave{radius=6} @self", "ignite{ticks=80} @PlayersInRadius{r=6}"]],
  ["BossReward", "skills/rewards.yml", null, ["command{c=\"eco give <trigger.name> 500\"} @trigger", "message{m=\"&6+500 coins\"} @trigger"]],
];
const MM_DEMO_LOOT = [
  ["SkeletonKingDrops", "droptables/ExampleDropTables.yml", null, null, null, ["SkeletonKingItemDrops 1", "experience 100 1"], ["playerwithin{d=40}"]],
  ["SkeletonKingItemDrops", "droptables/ExampleDropTables.yml", 1, 2, null, ["KingsCrown 1 0.01", "SkeletonKingSword 1 0.1", "GOLD_NUGGET 32-64 1", "DIAMOND 1-12 0.8"]],
  ["WardenDrops", "droptables/bosses.yml", 2, 4, null, ["WardenHeart 1 0.25", "ECHO_SHARD 2-5 1", "SCULK_CATALYST 1 0.5", "experience 500 1"]],
  ["GoblinLoot", "droptables/wilds.yml", 1, 2, null, ["GoblinCoin 1-4 0.9", "GOLD_INGOT 1 0.2", "EMERALD 1-2 0.35"]],
  ["CryptLoot", "droptables/dungeons.yml", 1, 3, 3, ["BONE 1-3 0.8", "ROTTEN_FLESH 1-3 0.9", "CryptKey 1 0.02"], ["outside false"]],
];
const MM_DEMO_MOB_SKILLS = {
  SkeletonKing: ["speak{m=\"None may challenge the Skeleton King!\";cooldown=20} @PlayersInRadius{r=40} ~onCombat 0.2", "speak{m=\"Ahahahahah! Die, <trigger.name>!\"} @PlayersInRadius{r=40} ~onPlayerKill",
    "skill{s=SummonSkeletons} @self 0.1", "skill{s=SmashAttack} @target 0.2"],
  AngrySludge: ["skill{s=AngrySludgePoison} 0.2", "blockmask{material=SLIME_BLOCK;r=1;duration=100} @self ~onTimer:20"],
  StaticallyChargedSheep: ["lightning @LivingInRadius{r=10} ~onTimer:100"],
  TheHollowWarden: ["model{mid=hollow_warden} @self ~onSpawn", "skill{s=WardenSonicBoom} @target ~onTimer:60", "skill{s=WardenDarkness} @self ~onTimer:200",
    "skill{s=WardenRage} @self ~onDamaged ?health{h=<50%} 1", "skill{s=BossReward} @trigger ~onDeath", "sound{s=entity.warden.emerge} @self ~onSpawn"],
  Lichling: ["skill{s=LichFrostNova} @self ~onTimer:100", "frostnova{r=6} @PIR{r=6} ~onDamaged 0.3", "summon{mob=SkeletalMinion;amount=2} @self ~onSpawn"],
  GoblinShaman: ["model{mid=goblin_shaman} @self ~onSpawn", "skill{s=ShamanHex} @target ~onTimer:80", "summon{mob=GoblinScout;amount=2;noise=4} @self ~onDamaged 0.15"],
  MagmaGolem: ["skill{s=MagmaSlam} @self ~onTimer:140", "ignite{ticks=60} @target ~onAttack"],
};
const MM_DEMO_CAT = {
  mechanics: [["activatespawner", "Activates a Mythic spawner", "as"], ["blockmask", "Temporarily changes blocks around the target", "bm"], ["command", "Executes a command", "cmd"],
    ["damage", "Deals damage to the target", "d"], ["delay", "Waits a number of ticks before the next mechanic"], ["effect:explosion", "Plays an explosion effect", "e:explosion"],
    ["effect:particles", "Spawns particles", "e:p,particles"], ["effect:particlering", "Spawns a ring of particles", "e:pr"], ["effect:particleline", "Draws a line of particles", "e:pl"],
    ["effect:sound", "Plays a sound", "e:sound"], ["freeze", "Freezes the target like powder snow"], ["heal", "Heals the target", "h"], ["ignite", "Sets the target on fire"],
    ["jump", "Makes the caster jump"], ["leap", "Leaps toward the target"], ["lightning", "Strikes lightning at the target", "lightningbolt"], ["message", "Sends a message to the target", "msg,m"],
    ["model", "Applies a ModelEngine model (ModelEngine)"], ["particle", "Spawns a particle effect", "p"], ["potion", "Applies a potion effect", "potioneffect"], ["projectile", "Fires a custom projectile"],
    ["pull", "Pulls the target toward the caster"], ["remove", "Removes the target entity"], ["setspeed", "Changes the movement speed of the target"], ["shield", "Gives the target absorption"],
    ["shockwave", "Sends a shockwave of blocks"], ["skill", "Runs a metaskill", "metaskill,meta"], ["sound", "Plays a sound", "s"], ["speak", "Makes the mob speak in a chat bubble"],
    ["summon", "Summons mobs", "summonmob"], ["takeitem", "Takes items from the target player", "takeitems,take"], ["teleport", "Teleports the caster to the target", "tp"],
    ["throw", "Throws the target away from the caster"], ["velocity", "Changes the velocity of the target"]],
  targeters: [["self", "Targets the caster", "caster,boss,mob"], ["target", "Targets the caster's target", "t"], ["trigger", "Targets the entity that triggered the skill"],
    ["PlayersInRadius", "Targets players in a radius", "PIR"], ["LivingInRadius", "Targets living entities in a radius", "LIR"], ["EntitiesInRadius", "Targets all entities in a radius", "EIR"],
    ["MobsInRadius", "Targets MythicMobs mobs in a radius", "MIR"], ["Location", "Targets a fixed location", "l"], ["Origin", "Targets the origin of the skill", "source"],
    ["NearestPlayer", "Targets the nearest player", "NP"], ["ThreatTable", "Targets every entity on the threat table", "TT"], ["Owner", "Targets the owner of the mob"], ["Parent", "Targets the parent of the mob"]],
  conditions: [["altitude", "Checks the height above the ground"], ["day", "Is it day?"], ["distance", "Checks the distance to the target"], ["health", "Checks the health of the target", "hp"],
    ["holding", "Checks the item held by the target"], ["incombat", "Is the caster in combat?"], ["isplayer", "Is the target a player?"], ["night", "Is it night?"], ["outside", "Is the target outside?"],
    ["playerwithin", "Is a player within a distance?", "playersinradius"], ["targetwithin", "Is the target within a distance?"], ["world", "Checks the world", "w"], ["wearing", "Checks the armor of the target"],
    ["raining", "Is it raining?"], ["mobtype", "Checks the MythicMobs type", "mythicmobtype"], ["stance", "Checks the stance of the caster"]],
  triggers: ["onAttack:onHit", "onBowHit", "onCombat", "onDamaged:onHurt", "onDeath", "onDespawn", "onEnterCombat", "onDropCombat", "onInteract", "onPlayerDeath", "onPlayerKill",
    "onSignal", "onSpawn", "onTarget", "onTimer", "onChangeTarget", "onExplode", "onTeleport", "onShoot", "onSkillDamage:onSkillHit", "onReady", "onCrouch", "onJump", "onLoad"],
  danger: ["ccmd", "cmd", "command", "consolecommand", "opcommand", "sudo"],
};
function mmDemoCatalog(db) {
  const E = ([name, desc = "", al = ""]) => ({ name, desc, aliases: al ? al.split(",") : [] });
  const cat = { mechanics: MM_DEMO_CAT.mechanics.map(E), targeters: MM_DEMO_CAT.targeters.map(E), conditions: MM_DEMO_CAT.conditions.map(E),
    triggers: MM_DEMO_CAT.triggers.map((x) => { const [name, ...al] = x.split(":"); return { name, aliases: al, desc: "" }; }), danger: MM_DEMO_CAT.danger, dangerRefs: [], admin: true };
  const fn = mmDanger({ catalog: cat }), refs = new Set();
  const test = (l) => fn(l) || (l.match(/[A-Za-z0-9_-]+/g) || []).some((w) => refs.has(w.toLowerCase()));
  for (let grew = true; grew;) {
    grew = false;
    for (const k of db.skills) if (!refs.has(k.name.toLowerCase()) && Object.values(k.lists).flat().some(test)) { refs.add(k.name.toLowerCase()); grew = true; }
    for (const tb of db.loot) if (!refs.has(tb.name.toLowerCase()) && [...tb.dropLines, ...tb.conditions].some(test)) { refs.add(tb.name.toLowerCase()); grew = true; }
  }
  cat.dangerRefs = [...refs];
  return cat;
}
/** Maquette : une ligne dont la mécanique n'est pas au catalogue est « non lue », comme le signale le plugin. */
function mmDemoLoad(lines) {
  const known = new Set(MM_DEMO_CAT.mechanics.flatMap(([n, , al = ""]) => [n, ...al.split(",")].filter(Boolean).map((x) => x.toLowerCase())));
  const bad = lines.map((l, i) => [i, (/^[A-Za-z0-9_:-]+/.exec(l.trim()) || [""])[0].toLowerCase()]).filter(([, n]) => !known.has(n) && !known.has(n.split(":")[0])).map(([i]) => i);
  return { bad, missing: bad.length };
}
function mmDemoDrop(db, line) {
  const m = MM_DROP_RE.exec(line.trim()), item = m ? m[1] : line.split(/\s+/)[0], low = item.toLowerCase();
  const table = db.loot.some((x) => x.name.toLowerCase() === low), it = db.items.find((x) => x.id.toLowerCase() === low);
  return { raw: line, item, amount: (m && m[2]) || "1", chance: (m && m[3]) || "1", table, icon: table ? "bundle" : MM_SPECIAL_DROPS[low] || (it ? it.material : texUrl(low) ? low : "paper") };
}
const MM_DEMO_TYPES = ["ALLAY", "ARMOR_STAND", "BABY_ZOMBIE", "BLAZE", "BOGGED", "BREEZE", "CAVE_SPIDER", "CHICKEN", "COW", "CREEPER", "DROWNED", "ELDER_GUARDIAN", "ENDER_DRAGON",
  "ENDERMAN", "ENDERMITE", "EVOKER", "GHAST", "GIANT", "GUARDIAN", "HOGLIN", "HUSK", "ILLUSIONER", "IRON_GOLEM", "MAGMA_CUBE", "PHANTOM", "PIG", "PIGLIN", "PIGLIN_BRUTE", "PILLAGER",
  "RAVAGER", "SHEEP", "SHULKER", "SILVERFISH", "SKELETON", "SLIME", "SPIDER", "STRAY", "VEX", "VINDICATOR", "WARDEN", "WITCH", "WITHER", "WITHER_SKELETON", "WOLF", "ZOGLIN", "ZOMBIE", "ZOMBIE_VILLAGER", "ZOMBIFIED_PIGLIN"];
function mmDemo(method, path, body) {
  const db = mmDemoDB(), p = path.split("/");
  if (method === "GET") {
    if (path === "mobs") {
      return { mobs: db.mobs.map((m) => ({ ...m, name: m.display ? m.display.replace(/[&§][0-9a-fk-or]/gi, "") : m.id, skillLines: m.skillLines || [], skillLoad: mmDemoLoad(m.skillLines || []), dropMissing: 0 }))
        .sort((a, b) => a.name.localeCompare(b.name)),
        files: [...new Set(db.mobs.map((m) => m.file))].sort(), types: MM_DEMO_TYPES,
        counts: { items: db.items.length, spawners: db.spawners.length, skills: db.skills.length, alive: db.mobs.reduce((n, m) => n + m.alive, 0) } };
    }
    if (path === "items") return [...db.items].sort((a, b) => a.name.localeCompare(b.name));
    if (path === "spawners") return db.spawners;
    if (path === "skills") {
      const refs = new Set(mmDemoCatalog(db).dangerRefs);
      return db.skills.map((k) => ({ ...k, lines: k.lists.Skills.length, conditions: k.lists.Conditions.length + k.lists.TargetConditions.length, load: mmDemoLoad(k.lists.Skills), danger: refs.has(k.name.toLowerCase()) }))
        .sort((a, b) => a.name.localeCompare(b.name));
    }
    if (path === "catalog") return mmDemoCatalog(db);
    if (path === "droptables") {
      const refs = new Set(mmDemoCatalog(db).dangerRefs);
      return db.loot.map((tb) => ({ ...tb, drops: tb.dropLines.map((l) => mmDemoDrop(db, l)), dropMissing: 0, danger: refs.has(tb.name.toLowerCase()) })).sort((a, b) => a.name.localeCompare(b.name));
    }
    return undefined;
  }
  const num = (v) => (v === "" || v == null ? null : Number(v));
  if (path === "mobs/create") {
    const m = { id: body.id, type: String(body.type || "zombie").toLowerCase(), display: body.display || "", health: num(body.health) ?? 20, damage: num(body.damage), armor: num(body.armor),
      speed: null, faction: body.faction || null, skills: 0, models: [], drops: [], equipment: [], options: {}, file: "mobs/nyxcore.yml", alive: 0, boss: false, vanilla: false };
    db.mobs.push(m); Object.assign(m.options, body.options || {}); m.speed = num(m.options.MovementSpeed);
    return { ok: true, id: m.id, reload: true };
  }
  if (path === "items/create") { db.items.push({ id: body.id, display: body.display, name: (body.display || body.id).replace(/[&§][0-9a-fk-or]/gi, "") || body.id, material: body.material, lore: body.lore || [], enchants: [], amount: 1, model: 0, file: "items/nyxcore.yml" }); return { ok: true, reload: true }; }
  if (path === "spawners/create") {
    const at = body.here ? mmMePos() : body.at;
    const sp = { name: body.name, group: "", world: body.world || "world", at, mob: body.mob, cooldown: body.cooldown, remaining: 0, warmup: 0, max: body.max, perSpawn: body.perSpawn,
      radius: body.radius, activation: body.activation, leash: body.leash, level: 1, active: 0, timer: true, checkPlayers: true };
    db.spawners.push(sp); return sp;
  }
  if (path === "reload") return { ok: true, reload: true };
  const lists = (b, k) => ({ Skills: b.skills ?? k.Skills, Conditions: b.conditions ?? k.Conditions, TargetConditions: b.targetConditions ?? k.TargetConditions, TriggerConditions: b.triggerConditions ?? k.TriggerConditions });
  if (path === "skills/create") { db.skills.push({ name: body.name, file: "skills/nyxcore.yml", cooldown: body.cooldown || null, lists: lists(body, { Skills: [], Conditions: [], TargetConditions: [], TriggerConditions: [] }) }); return { ok: true, reload: true }; }
  if (path === "droptables/create") { db.loot.push({ name: body.name, file: "droptables/nyxcore.yml", min: num(body.min), max: num(body.max), total: num(body.total), dropLines: body.drops || [], conditions: body.conditions || [] }); return { ok: true, reload: true }; }
  const [kind, id, verb] = p;
  if (kind === "skills") {
    const k = db.skills.find((x) => x.name === id); if (!k) throw new Error("missing");
    if (verb === "edit") { k.lists = lists(body, k.lists); if ("cooldown" in body) k.cooldown = body.cooldown || null; }
    if (verb === "delete") db.skills = db.skills.filter((x) => x !== k);
    return { ok: true, reload: true };
  }
  if (kind === "droptables") {
    const tb = db.loot.find((x) => x.name === id); if (!tb) throw new Error("missing");
    if (verb === "edit") { for (const f of ["min", "max", "total"]) if (f in body) tb[f] = num(body[f]); if (body.drops) tb.dropLines = body.drops; if (body.conditions) tb.conditions = body.conditions; }
    if (verb === "delete") db.loot = db.loot.filter((x) => x !== tb);
    return { ok: true, reload: true };
  }
  if (kind === "mobs") {
    const m = db.mobs.find((x) => x.id === id); if (!m) throw new Error("missing");
    if (verb === "edit") {
      if ("type" in body) m.type = String(body.type || m.id).toLowerCase();
      if ("display" in body) m.display = body.display;
      for (const k of ["health", "damage", "armor"]) if (k in body) m[k] = num(body[k]);
      if ("faction" in body) m.faction = body.faction || null;
      for (const [k, v] of Object.entries(body.options || {})) { if (v === "" || v == null) delete m.options[k]; else m.options[k] = String(v); }
      m.speed = num(m.options.MovementSpeed);
      return { ok: true, reload: true };
    }
    if (verb === "skills") { m.skillLines = body.skills || []; m.skills = m.skillLines.length; return { ok: true, reload: true }; }
    if (verb === "drops") { m.drops = (body.drops || []).map((l) => mmDemoDrop(db, l)); return { ok: true, reload: true }; }
    if (verb === "spawn") { m.alive += Number(body.amount) || 1; return { spawned: Number(body.amount) || 1 }; }
    if (verb === "kill") { const n = m.alive; m.alive = 0; return { killed: n }; }
    if (verb === "delete") { db.mobs = db.mobs.filter((x) => x !== m); return { ok: true }; }
  }
  if (kind === "items") {
    const it = db.items.find((x) => x.id === id); if (!it) throw new Error("missing");
    if (verb === "edit") { Object.assign(it, { material: body.material, display: body.display, lore: body.lore, name: (body.display || it.id).replace(/[&§][0-9a-fk-or]/gi, "") || it.id }); return { ok: true, reload: true }; }
    if (verb === "delete") { db.items = db.items.filter((x) => x !== it); return { ok: true }; }
    return { ok: true };
  }
  if (kind === "spawners") {
    const sp = db.spawners.find((x) => x.name === id); if (!sp) throw new Error("missing");
    if (verb === "edit") { for (const k of ["mob", "cooldown", "max", "perSpawn", "radius", "activation", "leash", "world", "at"]) if (k in body) sp[k] = body[k]; return sp; }
    if (verb === "toggle") { sp.timer = !!body.on; return sp; }
    if (verb === "activate") { sp.active = Math.min(sp.max, sp.active + sp.perSpawn); sp.remaining = sp.cooldown; return sp; }
    if (verb === "delete") { db.spawners = db.spawners.filter((x) => x !== sp); return { ok: true }; }
    return { ok: true };
  }
  return undefined;
}
