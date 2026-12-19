/* NyxCore — page Citizens (1.3, voir x/x.js ; page de référence : x/worldguard.js).

   Onglet PNJ : carte 3D autour du PNJ choisi (x/voxel.js, ou plan vu du dessus), grille façon inventaire (œuf
   d'apparition du type d'entité, tête du skin pour les joueurs, nom en couleurs), et la fiche : type, monde, position,
   propriétaire, skin, traits, commandes au clic ; interrupteurs apparu / regarde les joueurs / protégé ; créer (type choisi
   dans une grille d'œufs, aperçu du nom en direct), renommer, changer de type ou de skin, déplacer, téléporter, cloner,
   supprimer. Onglet Carte : tous les PNJ d'un monde en 3D. API : CitizensPage.java.
   Le rendu des couleurs des noms (dhText, MiniMessage compris) et le plan vu du dessus (dhTopMap) viennent de
   x/decentholograms.js ; sans lui, les noms s'affichent sans couleurs et la carte reste en 3D. */
"use strict";

const npcId = "citizens";
const NPC_COL = "#d946ef";
/** État : apparu, en attente (tronçon déchargé), disparu (gemme dans le coin de la case, couleur de l'épingle sur la carte). */
const NPC_STATE = { on: "#54d35c", wait: "#f5c74b", off: "#8d8993" };
/** Couleur de rareté de la case, selon la sorte de PNJ : joueur (or), marchand (vert), hostile (rouge), autre (lilas). */
const NPC_HOSTILE = /^(zombie|husk|drowned|skeleton|stray|bogged|wither_skeleton|witch|creeper|spider|cave_spider|enderman|blaze|ghast|pillager|vindicator|evoker|illusioner|ravager|vex|warden|piglin_brute|hoglin|zoglin|slime|magma_cube|zombie_villager|zombified_piglin|guardian|elder_guardian|phantom|silverfish|endermite|shulker|breeze|creaking|wither|ender_dragon|giant)$/;
const npcKind = (type) => (type === "player" ? "#f5c74b" : /^(villager|wandering_trader|piglin)$/.test(type) ? "#54d35c" : NPC_HOSTILE.test(type) ? "#e0574a" : "#a78bfa");
const NPC_HANDS = ["RIGHT", "LEFT", "BOTH", "SHIFT_RIGHT", "SHIFT_LEFT"];
/** Types sans œuf d'apparition : un objet proche. */
const NPC_ALT = { player: "name_tag", armor_stand: "armor_stand", mannequin: "armor_stand", giant: "zombie_spawn_egg", illusioner: "pillager_spawn_egg" };

const npcSel = (s) => (s.list || []).find((n) => n.id === s.sel) || null;
const npcState = (n) => (n.spawned ? "on" : n.shouldSpawn ? "wait" : "off");
const npcEgg = (type) => (texUrl(`${type}_spawn_egg`) ? `${type}_spawn_egg` : NPC_ALT[type] || "name_tag");
const npcMe = () => api.state.online.find((p) => p.name === api.me.name) || null;
const npcAt = (n) => (n.at ? n.at.map((v) => Math.round(v)).join(" ") : "—");
const npcShown = (s) => (s.list || []).filter((n) => (s.world === "*" || n.world === s.world)
  && (!s.q || n.plain.toLowerCase().includes(s.q) || String(n.id) === s.q || n.type.includes(s.q) || (n.skin || "").toLowerCase().includes(s.q)));
/** Nom en couleurs comme sur la plaque en jeu (codes &, hexadécimal, MiniMessage). */
const npcName = (n) => (typeof dhText === "function" ? dhText(n.name, { player: api.me.name }, { mini: true }) : esc(n.plain));
const npcPlain = (raw) => (typeof dhPlain === "function" ? dhPlain(raw, true) : String(raw || "").replace(/<[^<>]{1,80}>|[&§](#[0-9a-f]{6}|[0-9a-fk-or])/gi, ""));
/** Tête du skin (vraie texture si le serveur la connaît), sinon un visage tiré du pseudo. */
function npcHead(n, cls) {
  const key = n.skin || n.plain;
  if (n.skinUrl) SKINS.set(key, n.skinUrl);
  return head(key, cls);
}
const npcPic = (n, cls = "npc-hd") => (n.type === "player" ? npcHead(n, cls) : itemIcon(npcEgg(n.type)));

X.def(npcId, {
  name: "Citizens", color: NPC_COL, icon: "villager_spawn_egg", photo: "nuit-communaute",
  async load(s) {
    const [list, meta] = await Promise.all([X.get(npcId, "npcs"), s.meta ? s.meta : X.get(npcId, "meta")]);
    s.list = list; s.meta = meta;
    s.q = s.q || ""; s.world = s.world || "*";
    if (s.sel != null && !npcSel(s)) s.sel = null;
    const worlds = meta.worlds.map((w) => w.name);
    if (!worlds.includes(s.mapWorld)) s.mapWorld = (list.find((n) => n.world) || {}).world || worlds[0];
  },
  kpis: (s) => [["villager_spawn_egg", s.list.length, t("x.citizens.kpi.npcs")],
    ["ender_eye", s.list.filter((n) => n.spawned).length, t("x.citizens.kpi.spawned")],
    ["name_tag", s.list.filter((n) => n.type === "player").length, t("x.citizens.kpi.players")],
    ["command_block", s.list.filter((n) => n.commands.length).length, t("x.citizens.kpi.commands")]],
  tabs: [
    { id: "npcs", icon: "villager_spawn_egg", label: "x.citizens.tab.npcs", count: (s) => s.list.length, render: npcMain, after: (s) => npcAfter(s, "npc") },
    { id: "map", icon: "filled_map", label: "x.citizens.tab.map", render: npcMapTab, after: (s) => npcAfter(s, "npc-big") },
  ],
  actions: {
    world: (el, s) => { s.world = el.dataset.xArg; X.render(); },
    mapWorld: (el, s) => { s.mapWorld = el.dataset.xArg; X.render(); },
    view: (el, s) => { s.view = el.dataset.xArg; X.render(); },
    select: (el, s) => { const id = Number(el.dataset.xArg); s.sel = s.sel === id ? null : id; X.render(); },
    open: (el, s) => { s.sel = Number(el.dataset.xArg); location.hash = X.href(npcId, "npcs"); },
    create: (el, s) => npcCreate(s),
    rename: (el, s) => npcRename(s, npcSel(s)),
    type: (el, s) => npcType(s, npcSel(s)),
    skin: (el, s) => npcSkin(s, npcSel(s)),
    move: (el, s) => npcMove(s, npcSel(s)),
    clone: (el, s) => npcClone(s, npcSel(s)),
    command: (el, s) => npcCommand(s, npcSel(s)),
    uncommand: async (el, s) => { const n = npcSel(s); await npcWrite(s, `uncommand/${n.id}/${Number(el.dataset.xArg)}`, {}, t("x.citizens.commandRemoved")); X.render(); },
    teleport: async (el, s) => { const n = npcSel(s); await X.post(npcId, `teleport/${n.id}`); toast(t("x.citizens.teleported", { name: n.plain })); },
    delete: async (el, s) => {
      const n = npcSel(s); if (!n) return;
      if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(n.plain) }), text: t("x.citizens.deleteText") })) return;
      await X.post(npcId, `delete/${n.id}`);
      s.list = s.list.filter((x) => x.id !== n.id); s.sel = null;
      toast(t("x.citizens.deleted", { name: n.plain })); X.render();
    },
    // grille des types dans les fenêtres : la case choisie remplit le champ caché « type »
    pickType: (el) => {
      const box = el.closest("[data-npc-types]");
      box.querySelectorAll(".on").forEach((b) => b.classList.remove("on")); el.classList.add("on");
      const inp = box.querySelector('input[name="type"]'); inp.value = el.dataset.xArg; inp.dispatchEvent(new Event("input", { bubbles: true }));
    },
  },
  inputs: {
    search: (v, el, s) => { s.q = v.trim().toLowerCase(); X.swap("npc-grid", npcGrid(s)); },
    // interrupteurs de la fiche : apparu, regarde les joueurs proches, protégé
    flag: async (v, el, s) => {
      const n = npcSel(s), f = el.dataset.flag;
      const path = f === "spawned" ? `${v ? "spawn" : "despawn"}/${n.id}` : `${f}/${n.id}`;
      try { await npcWrite(s, path, f === "spawned" ? {} : { on: v }, t(`x.citizens.flag.${f}.${v ? "on" : "off"}`, { name: n.plain })); }
      finally { X.render(); }
    },
    typeFilter: (v, el) => {
      const q = v.trim().toLowerCase();
      el.closest("[data-npc-types]").querySelectorAll("[data-x-act=pickType]").forEach((b) => { b.hidden = q && !b.dataset.xArg.includes(q); });
    },
  },
  demo: npcDemo,
});

/* ---------- onglet PNJ ---------- */
function npcWorldChips(s, act, cur, all) {
  const count = (w) => s.list.filter((n) => n.world === w).length;
  const chips = s.meta.worlds.map((w) => [w.name, worldIcon(w.name), count(w.name)]);
  return `<div class="npc-worlds">${(all ? [["*", "compass", s.list.length]] : []).concat(chips).map(([name, icon, n]) =>
    `<button class="npc-world ${name === cur ? "on" : ""}" data-x-act="${act}" data-x-arg="${esc(name)}">${itemIcon(icon)}<span>${name === "*" ? t("x.all") : esc(name)}</span><em>${n}</em></button>`).join("")}</div>`;
}
function npcMapCard(s, key, height, title) {
  const plan = s.view === "plan" && typeof dhTopMap === "function";
  const seg = typeof dhTopMap === "function" ? `<span class="npc-seg">${[["3d", "x.vx.view3d"], ["plan", "x.vx.plan"]].map(([id, k]) =>
    `<button class="${(plan ? "plan" : "3d") === id ? "on" : ""}" data-x-act="view" data-x-arg="${id}">${t(k)}</button>`).join("")}</span>` : "";
  const map = plan || typeof X.voxel !== "function" ? `<canvas class="npc-plan" id="${key}-plan" style="height:${height}px"></canvas>` : X.voxel(key, { height });
  return X.card(title, map, { icon: "map", cls: "npc-map-card", tools: seg });
}
function npcMain(s) {
  const sel = npcSel(s);
  const tools = `${X.search("search", s.q, t("x.citizens.search"))}${X.btn(t("x.citizens.new"), "create", { kind: "primary", icon: "villager_spawn_egg" })}`;
  const title = sel ? t("x.citizens.around", { name: esc(sel.plain) }) : t("x.citizens.mapOf", { world: esc(npcMapWorld(s) || "") });
  return `<div class="npc-top">${npcWorldChips(s, "world", s.world, true)}<div class="npc-tools">${tools}</div></div>
  <div class="x-split wide">
    <div class="npc-left">
      ${npcMapCard(s, "npc", 380, title)}
      ${X.card(t("x.citizens.list"), npcGrid(s), { icon: "villager_spawn_egg", part: "npc-grid",
        tools: `<span class="npc-legend">${["on", "wait", "off"].map((k) => `<span><i style="--l:${NPC_STATE[k]}"></i>${t(`x.citizens.state.${k}`)}</span>`).join("")}</span>` })}
    </div>
    ${sel ? npcDetail(s, sel) : npcIdle(s)}
  </div>`;
}
function npcGrid(s) {
  const list = npcShown(s);
  if (!list.length) return X.empty(s.q ? "x.noMatch" : "x.citizens.none", "villager_spawn_egg");
  return `<div class="npc-grid">${list.map((n) => `<button class="x-slot npc-tile ${n.id === s.sel ? "on" : ""} st-${npcState(n)}" data-x-act="select" data-x-arg="${n.id}" style="--r:${npcKind(n.type)};--st:${NPC_STATE[npcState(n)]}" title="${esc(n.plain)}">
      <span class="npc-gem" title="${esc(t(`x.citizens.state.${npcState(n)}`))}"></span>
      <span class="npc-pic">${npcPic(n)}</span><span class="npc-tn">${npcName(n)}</span><small>#${n.id} · ${esc(niceName(n.type))}</small>
      ${n.commands.length ? `<span class="npc-badge" title="${esc(t("x.citizens.commands"))}">${itemIcon("command_block")}${n.commands.length}</span>` : ""}</button>`).join("")}</div>`;
}
function npcIdle(s) {
  const types = new Set(s.list.map((n) => n.type));
  return `<aside class="card x-detail npc-idle" style="--r:${NPC_COL}">
    <div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("villager_spawn_egg")}</div>
    <h2>${t("x.citizens.kpi.npcs")}</h2><p class="x-detail-sub">${t("x.citizens.idle", { n: s.list.length })}</p>
    <div class="x-stats">${X.stat(t("x.citizens.kpi.spawned"), `${fmtNum(s.list.filter((n) => n.spawned).length)} / ${fmtNum(s.list.length)}`, "ender_eye")}
      ${X.stat(t("x.citizens.kinds"), fmtNum(types.size), "spawner")}
      ${X.stat(t("x.citizens.kpi.commands"), fmtNum(s.list.filter((n) => n.commands.length).length), "command_block")}</div>
    <div class="x-detail-act">${X.btn(t("x.citizens.new"), "create", { kind: "primary", icon: "villager_spawn_egg" })}</div>
  </aside>`;
}
function npcSwitch(f, icon, on, disabled) {
  return `<label class="npc-q ${on ? "on" : ""}">${itemIcon(icon)}<span>${t(`x.citizens.flag.${f}`)}</span>
    <span class="switch"><input type="checkbox" data-x-input="flag" data-flag="${f}"${on ? " checked" : ""}${disabled ? " disabled" : ""}><span></span></span></label>`;
}
function npcDetail(s, n) {
  const st = npcState(n), inGame = api.mode !== "live" || api.me.inGame, admin = isAdmin();
  const cmds = n.commands.length ? `<div class="npc-cmds">${n.commands.map((c) => `<div class="npc-cmd">
      <span class="x-pill">${t(`x.citizens.hand.${c.hand}`)}</span><code title="/${esc(c.command)}">/${esc(c.command)}</code>
      ${X.tag(t(c.player ? (c.op ? "x.citizens.asOp" : "x.citizens.asPlayer") : "x.citizens.asConsole"), c.player ? "" : "gold")}
      ${admin ? `<button class="npc-ic del" data-x-act="uncommand" data-x-arg="${c.id}" title="${esc(t("x.remove"))}">×</button>` : ""}</div>`).join("")}</div>`
    : `<p class="dim">${t("x.citizens.noCommands")}</p>`;
  return X.detail({
    head: n.type === "player" ? (n.skinUrl && SKINS.set(n.skin || n.plain, n.skinUrl), n.skin || n.plain) : null,
    icon: npcEgg(n.type), r: npcKind(n.type), title: n.plain,
    sub: `<span class="npc-plate">${npcName(n)}</span>`,
    tags: [X.tag(t(`x.citizens.state.${st}`), st === "on" ? "green" : st === "wait" ? "gold" : "red"), X.tag(`#${n.id}`, "ether"),
      n.protected ? X.tag(t("x.citizens.protectedTag"), "blue") : X.tag(t("x.citizens.vulnerableTag"), "red")],
    stats: [[t("x.citizens.type"), esc(niceName(n.type)), npcEgg(n.type)],
      [t("x.world"), n.world ? esc(n.world) : "—", worldIcon(n.world || "")],
      [t("x.citizens.position"), `<span class="mono">${npcAt(n)}</span>`, "compass"],
      [t("x.citizens.owner"), n.owner ? esc(n.owner) : `<span class="dim">${t("x.citizens.server")}</span>`, "totem_of_undying"],
      ...(n.type === "player" ? [[t("x.citizens.skin"), n.skin ? esc(n.skin) : `<span class="dim">${t("x.none")}</span>`, "leather_chestplate"]] : [])],
    body: `<div class="npc-sec npc-qs">${npcSwitch("spawned", "ender_eye", n.shouldSpawn)}${npcSwitch("lookclose", "spyglass", n.lookClose)}${npcSwitch("protect", "iron_chestplate", n.protected)}</div>
      <div class="npc-sec"><h4>${t("x.citizens.commands")} <em>${n.commands.length}</em></h4>${cmds}
        ${admin ? `<button class="btn ghost npc-small" data-x-act="command">${itemIcon("command_block", "x-bi")}${t("x.citizens.commandAdd")}</button>` : `<p class="dim npc-note">${t("x.citizens.commandsAdmin")}</p>`}</div>
      <div class="npc-sec"><h4>${t("x.citizens.traits")} <em>${n.traits.length}</em></h4>
        <div class="npc-traits">${n.traits.map((tr) => `<span class="npc-trait">${esc(tr)}</span>`).join("")}</div></div>`,
    actions: `${X.btn(t("x.teleport"), "teleport", { icon: "ender_pearl", disabled: !inGame || !n.world, title: inGame ? "" : t("x.citizens.notInGame") })}
      ${X.btn(t("x.citizens.move"), "move", { icon: "lead" })}
      ${X.btn(t("x.citizens.rename"), "rename", { icon: "name_tag" })}
      ${X.btn(t("x.citizens.changeType"), "type", { icon: "spawner" })}
      ${n.type === "player" ? X.btn(t("x.citizens.changeSkin"), "skin", { icon: "leather_chestplate" }) : ""}
      ${X.btn(t("x.citizens.clone"), "clone", { icon: "slime_ball" })}
      ${X.btn(t("x.delete"), "delete", { kind: "danger", icon: "tnt" })}`,
  });
}

/* ---------- onglet Carte ---------- */
const npcMapWorld = (s) => { const sel = npcSel(s); return sel && sel.world ? sel.world : s.world !== "*" ? s.world : s.mapWorld; };
function npcMapTab(s) {
  const w = s.mapWorld, list = s.list.filter((n) => n.world === w);
  return `<div class="npc-top">${npcWorldChips(s, "mapWorld", w, false)}</div>
  <div class="x-split">
    ${npcMapCard(s, "npc-big", 600, t("x.citizens.mapOf", { world: esc(w || "") }))}
    ${X.card(t("x.citizens.inWorld", { n: list.length }), X.rows(list, (n) => X.row({
      icon: n.type === "player" ? null : npcEgg(n.type), who: n.type === "player" ? (n.skinUrl && SKINS.set(n.skin || n.plain, n.skinUrl), n.skin || n.plain) : null,
      act: "open", arg: n.id, r: npcKind(n.type), title: npcName(n), sub: `#${n.id} · ${esc(niceName(n.type))} · <span class="mono">${npcAt(n)}</span>`,
    }), "x.citizens.noneHere"), { icon: "villager_spawn_egg", cls: "x-side" })}
  </div>`;
}

/* ---------- carte 3D (x/voxel.js) ou plan ----------
   Zone de 112 à 168 blocs autour du PNJ choisi, gardée tant qu'il y tient (sinon le terrain est relu). */
function npcAreaAround(points, at) {
  let b = [at[0], at[2], at[0], at[2]];
  const near = [...points].sort((p, q) => Math.hypot(p[0] - at[0], p[2] - at[2]) - Math.hypot(q[0] - at[0], q[2] - at[2]));
  for (const p of near) {
    const n = [Math.min(b[0], p[0]), Math.min(b[1], p[2]), Math.max(b[2], p[0]), Math.max(b[3], p[2])];
    if (n[2] - n[0] <= 110 && n[3] - n[1] <= 110) b = n;
  }
  const cx = (b[0] + b[2]) / 2, cz = (b[1] + b[3]) / 2, half = Math.max(56, Math.max(b[2] - b[0], b[3] - b[1]) / 2 + 24);
  return [Math.round(cx - half), Math.round(cz - half), Math.round(cx + half), Math.round(cz + half)];
}
function npcArea(s, key, world) {
  const store = (s.vx = s.vx || {}), cur = store[key], sel = npcSel(s);
  const pts = s.list.filter((n) => n.world === world && n.at).map((n) => n.at);
  const fits = (a, p) => p[0] >= a[0] + 10 && p[0] <= a[2] - 10 && p[2] >= a[1] + 10 && p[2] <= a[3] - 10;
  if (sel && sel.at && sel.world === world) {
    if (!cur || cur.world !== world || !fits(cur.area, sel.at)) store[key] = { world, area: npcAreaAround(pts, sel.at) };
    return store[key].area;
  }
  if (cur && cur.world === world) return cur.area;
  const start = [...pts].sort((p, q) => Math.hypot(p[0], p[2]) - Math.hypot(q[0], q[2]))[0] || [0, 64, 0];
  store[key] = { world, area: npcAreaAround(pts, start) };
  return store[key].area;
}
function npcAfter(s, key) {
  const world = key === "npc-big" ? s.mapWorld : npcMapWorld(s);
  if (!world) return;
  const area = npcArea(s, key, world), sel = npcSel(s);
  const markers = s.list.filter((n) => n.world === world && n.at && n.at[0] >= area[0] && n.at[0] <= area[2] && n.at[2] >= area[1] && n.at[2] <= area[3])
    .map((n) => ({ id: String(n.id), at: n.at, color: n.spawned ? npcKind(n.type) : NPC_STATE[npcState(n)], label: n.plain, icon: npcEgg(n.type), on: n.id === s.sel }));
  const pick = (id) => { s.sel = Number(id); if (key === "npc-big") location.hash = X.href(npcId, "npcs"); else X.render(); };
  if ((s.view === "plan" && typeof dhTopMap === "function") || typeof X.voxelDraw !== "function") {
    if (typeof dhTopMap === "function") dhTopMap(document.getElementById(`${key}-plan`), { area, markers, onPick: pick, empty: t("x.citizens.noneHere") });
    return;
  }
  X.voxelDraw(key, { page: npcId, world, area, markers, onPick: pick }).then(() => {
    if (sel && sel.at && sel.world === world && typeof X.voxelFocus === "function") X.voxelFocus(key, sel.at);
  }).catch(() => {});
}

/* ---------- écritures ---------- */
/** Une écriture qui renvoie le PNJ à jour : il remplace l'ancien dans la liste. */
async function npcWrite(s, path, body, msg) {
  const out = await X.post(npcId, path, body);
  if (out && out.id != null) { const i = s.list.findIndex((n) => n.id === out.id); if (i >= 0) s.list[i] = out; else s.list.push(out); }
  if (msg) toast(msg);
  return out;
}
function npcPosFields(s, n) {
  const me = npcMe(), inGame = api.mode !== "live" || api.me.inGame;
  // data-npc-form : dans ces fenêtres, l'aide d'un interrupteur passe à la ligne (citizens.css)
  const pos = n && n.at ? n.at.map((v) => Math.round(v)) : me ? [Math.round(me.x), Math.round(me.y), Math.round(me.z)] : [0, 64, 0];
  return `<i data-npc-form hidden></i>${X.f.toggle("here", t("x.citizens.here"), inGame, inGame ? t("x.citizens.hereHint") : t("x.citizens.notInGame"))}
    ${X.f.select("world", t("x.world"), (n && n.world) || (me && me.world) || (s.meta.worlds[0] || {}).name, s.meta.worlds.map((w) => [w.name, w.name]))}
    ${X.f.xyz("at", t("x.citizens.coords"), pos)}`;
}
const npcPosBody = (v) => (v.here ? { here: true } : { world: v.world, at: v.at });
/** Grille des types (œufs d'apparition) avec un filtre ; la case choisie remplit le champ caché « type ». */
function npcTypeGrid(s, cur) {
  return `<div class="x-field wide npc-types" data-npc-types><span>${t("x.citizens.type")}</span>
    <input class="input npc-tfilter" data-x-input="typeFilter" placeholder="${esc(t("x.citizens.typeFilter"))}" autocomplete="off" spellcheck="false">
    <div class="npc-tgrid">${s.meta.types.map((ty) => `<button type="button" class="x-slot ${ty === cur ? "on" : ""}" data-x-act="pickType" data-x-arg="${ty}" title="${esc(niceName(ty))}">
      ${ty === "player" ? head(api.me.name, "npc-thd") : itemIcon(npcEgg(ty))}<small>${esc(niceName(ty))}</small></button>`).join("")}</div>
    <input type="hidden" name="type" value="${esc(cur)}"></div>`;
}
/** Plaque de nom au-dessus du PNJ, comme en jeu, mise à jour pendant la frappe. */
function npcPreview(read) {
  const form = document.getElementById("x-dialog"); if (!form) return;
  paintHeads(form);
  const box = form.querySelector(".npc-dprev");
  const draw = () => {
    const v = X.vals(form), name = v.name ?? box.dataset.name, type = v.type || box.dataset.type || "player";
    const who = (v.skin || box.dataset.skin || "").trim() || npcPlain(name) || "Steve";
    box.innerHTML = `<span class="npc-tag">${typeof dhText === "function" ? dhText(name, { player: api.me.name }, { mini: true }) || "&nbsp;" : esc(npcPlain(name))}</span>
      <span class="npc-body">${type === "player" ? head(/^[A-Za-z0-9_]{1,16}$/.test(who) ? who : "Steve", "npc-phd") : itemIcon(npcEgg(type))}</span>`;
    paintHeads(box);
    if (read) read(v);
  };
  form.addEventListener("input", draw); form.addEventListener("change", draw); draw();
}
async function npcCreate(s) {
  const p = X.dialog({
    title: t("x.citizens.newTitle"), lead: t("x.citizens.newLead"), icon: "villager_spawn_egg", color: NPC_COL, wide: true, ok: t("x.create"),
    body: `<div class="npc-dsplit"><div class="npc-dfields">
        ${X.f.text("name", t("x.citizens.name"), "&dGuide", { colors: "legacy", ph: "&6&lMerchant", hint: esc(t("x.citizens.nameHint")), max: 64, wide: true })}
        ${X.f.player("skin", t("x.citizens.skin"), "", { hint: t("x.citizens.skinHint") })}
        ${X.f.toggle("lookClose", t("x.citizens.flag.lookclose"), true)}
      </div><div class="npc-dprev"></div></div>
      ${npcTypeGrid(s, "player")}
      ${npcPosFields(s)}`,
    check: (v) => (!npcPlain(v.name) ? t("x.citizens.err.text") : v.skin && !/^[A-Za-z0-9_]{1,16}$/.test(v.skin) ? t("x.err.player") : null),
  });
  npcPreview();
  const v = await p;
  if (!v) return;
  const out = await X.post(npcId, "create", { name: v.name, type: v.type, skin: v.type === "player" ? v.skin : "", lookClose: v.lookClose, ...npcPosBody(v) });
  if (out && out.id != null) { s.list.push(out); s.sel = out.id; }
  toast(t("x.citizens.created", { name: npcPlain(v.name) })); X.render();
}
async function npcRename(s, n) {
  if (!n) return;
  const p = X.dialog({
    title: t("x.citizens.renameTitle", { name: esc(n.plain) }), icon: "name_tag", color: NPC_COL, wide: true,
    body: `<div class="npc-dsplit"><div class="npc-dfields">${X.f.text("name", t("x.citizens.name"), n.name, { colors: "legacy", hint: esc(t("x.citizens.nameHint")), max: 64, wide: true })}</div>
      <div class="npc-dprev" data-type="${esc(n.type)}" data-skin="${esc(n.skin || "")}"></div></div>`,
    check: (v) => (!npcPlain(v.name) ? t("x.citizens.err.text") : null),
  });
  npcPreview();
  const v = await p;
  if (!v) return;
  await npcWrite(s, `rename/${n.id}`, { name: v.name }, t("x.citizens.renamed", { name: npcPlain(v.name) }));
  X.render();
}
async function npcType(s, n) {
  if (!n) return;
  const p = X.dialog({
    title: t("x.citizens.typeTitle", { name: esc(n.plain) }), lead: t("x.citizens.typeLead"), icon: "spawner", color: NPC_COL, wide: true,
    body: `<div class="npc-dsplit"><div class="npc-dfields"><p class="dim">${t("x.citizens.typeNow", { type: esc(niceName(n.type)) })}</p></div>
      <div class="npc-dprev" data-name="${esc(n.name)}" data-skin="${esc(n.skin || "")}"></div></div>${npcTypeGrid(s, n.type)}`,
  });
  npcPreview();
  const v = await p;
  if (!v || v.type === n.type) return;
  await npcWrite(s, `type/${n.id}`, { type: v.type }, t("x.citizens.typed", { name: n.plain, type: niceName(v.type) }));
  X.render();
}
async function npcSkin(s, n) {
  if (!n) return;
  const p = X.dialog({
    title: t("x.citizens.skinTitle", { name: esc(n.plain) }), lead: t("x.citizens.skinLead"), icon: "leather_chestplate", color: NPC_COL,
    body: `<div class="npc-dsplit"><div class="npc-dfields">${X.f.player("skin", t("x.citizens.skin"), n.skin || "", { hint: t("x.citizens.skinClear") })}</div>
      <div class="npc-dprev" data-name="${esc(n.name)}" data-type="player"></div></div>`,
    check: (v) => (v.skin && !/^[A-Za-z0-9_]{1,16}$/.test(v.skin) ? t("x.err.player") : null),
  });
  npcPreview();
  const v = await p;
  if (!v) return;
  await npcWrite(s, `skin/${n.id}`, { skin: v.skin }, v.skin ? t("x.citizens.skinned", { name: n.plain, skin: v.skin }) : t("x.citizens.unskinned", { name: n.plain }));
  X.render();
}
async function npcMove(s, n) {
  if (!n) return;
  const v = await X.dialog({
    title: t("x.citizens.moveTitle", { name: esc(n.plain) }), lead: n.shouldSpawn ? "" : t("x.citizens.moveHidden"), icon: "lead", color: NPC_COL, wide: true, ok: t("x.citizens.move"),
    body: npcPosFields(s, (api.mode !== "live" || api.me.inGame) ? null : n),
  });
  if (!v) return;
  await npcWrite(s, `move/${n.id}`, npcPosBody(v), t("x.citizens.moved", { name: n.plain }));
  if (s.vx) s.vx = {};
  X.render();
}
async function npcClone(s, n) {
  if (!n) return;
  const inGame = api.mode !== "live" || api.me.inGame;
  const v = await X.dialog({
    title: t("x.citizens.cloneTitle", { name: esc(n.plain) }), lead: t("x.citizens.cloneLead"), icon: "slime_ball", color: NPC_COL, ok: t("x.citizens.clone"),
    body: `${X.f.text("name", t("x.citizens.name"), n.name, { colors: "legacy", max: 64, wide: true, hint: esc(t("x.citizens.nameHint")) })}
      <i data-npc-form hidden></i>${X.f.toggle("here", t("x.citizens.here"), false, inGame ? t("x.citizens.cloneHere") : t("x.citizens.notInGame"))}`,
    check: (v) => (!npcPlain(v.name) ? t("x.citizens.err.text") : null),
  });
  if (!v) return;
  const out = await npcWrite(s, `clone/${n.id}`, { name: v.name === n.name ? "" : v.name, here: v.here && inGame }, t("x.citizens.cloned", { name: n.plain }));
  if (out && out.id != null) s.sel = out.id;
  X.render();
}
async function npcCommand(s, n) {
  if (!n) return;
  const v = await X.dialog({
    title: t("x.citizens.commandTitle", { name: esc(n.plain) }), lead: t("x.citizens.commandLead"), icon: "command_block", color: NPC_COL, wide: true, ok: t("x.add"),
    body: `${X.f.text("command", t("x.citizens.command"), "", { ph: "warp spawn", wide: true, mono: true, max: 256, hint: esc(t("x.citizens.commandHint")) })}
      ${X.f.select("hand", t("x.citizens.handField"), "RIGHT", NPC_HANDS.map((h) => [h, t(`x.citizens.hand.${h}`)]))}
      ${X.f.select("as", t("x.citizens.runAs"), "player", [["player", t("x.citizens.asPlayer")], ["op", t("x.citizens.asOp")], ["console", t("x.citizens.asConsole")]])}`,
    check: (v) => (!v.command.replace(/^\//, "").trim() ? t("x.citizens.err.text") : null),
  });
  if (!v) return;
  await npcWrite(s, `command/${n.id}`, { command: v.command, hand: v.hand, player: v.as !== "console", op: v.as === "op" }, t("x.citizens.commandAdded"));
  X.render();
}

/* ---------- maquette (sans plugin) : se comporte comme CitizensPage.java ---------- */
let npcStore = null;
const NPC_TRAITS = ["lookclose", "mobtype", "owner", "spawned"];
function npcDemoStore() {
  if (npcStore) return npcStore;
  let id = 0;
  const N = (name, type, world, at, extra = {}) => ({ id: id++, name, plain: npcPlain(name), type, world, at, yaw: 0, spawned: true, shouldSpawn: true, owner: "Hugo", protected: true,
    lookClose: true, skin: null, skinUrl: null, traits: [...NPC_TRAITS, ...(type === "player" ? ["skintrait"] : [])].sort(), commands: [], ...extra });
  npcStore = [
    N("&d&lGuide", "player", "world", [4.5, 64, 9.5], { skin: "Hugo", commands: [{ id: 0, command: "warp tutorial", hand: "RIGHT", player: true, op: false, cooldown: 0 }] }),
    N("<#d36cf2>Marchande Lune", "villager", "world", [-12.5, 64, 18.5], { commands: [{ id: 0, command: "shop open lune <p>", hand: "RIGHT", player: false, op: false, cooldown: 0 }] }),
    N("&6Forgeron", "villager", "world", [18.5, 65, -6.5]),
    N("&b&lBanquier", "player", "world", [-6.5, 64, -14.5], { skin: "Lunaria", commands: [{ id: 0, command: "bank <p>", hand: "BOTH", player: false, op: false, cooldown: 0 }, { id: 1, command: "balance", hand: "SHIFT_RIGHT", player: true, op: false, cooldown: 0 }] }),
    N("&cGarde du spawn", "iron_golem", "world", [26.5, 64, 22.5], { lookClose: false }),
    N("&5Sorcière", "witch", "world", [-28.5, 66, -2.5]),
    N("&eQuêtes", "player", "world", [10.5, 64, -22.5], { skin: "Kryos", commands: [{ id: 0, command: "quests", hand: "RIGHT", player: true, op: false, cooldown: 0 }] }),
    N("&aPêcheur", "player", "world", [38.5, 63, 34.5], { skin: "Mira_" }),
    N("&fChat du spawn", "cat", "world", [2.5, 64, 2.5], { protected: true, lookClose: false }),
    N("&9Allay messager", "allay", "world", [-20.5, 67, 30.5]),
    N("&7Ancien gardien", "wither_skeleton", "world", [44.5, 64, -38.5], { spawned: false, shouldSpawn: false, owner: null }),
    N("&6&lPasseur du Nether", "piglin", "world_nether", [3.5, 72, -2.5]),
    N("&8Ermite", "player", "world", [-310.5, 70, 446.5], { skin: "Batoo", spawned: false, shouldSpawn: true }),
  ];
  return npcStore;
}
function npcDemo(method, path, body) {
  const db = npcDemoStore(), seg = path.split("/");
  if (method === "GET") {
    if (path === "npcs") return db;
    if (path === "meta") {
      const types = ["player", "allay", "armor_stand", "axolotl", "bee", "blaze", "cat", "chicken", "cow", "creeper", "dolphin", "enderman", "evoker", "fox", "frog", "goat",
        "horse", "iron_golem", "llama", "mooshroom", "ocelot", "panda", "parrot", "pig", "piglin", "pillager", "polar_bear", "rabbit", "sheep", "skeleton", "slime",
        "sniffer", "snow_golem", "squid", "strider", "turtle", "vex", "villager", "vindicator", "wandering_trader", "warden", "witch", "wither_skeleton", "wolf", "zombie", "zombie_villager"];
      return { worlds: [{ name: "world", env: "normal" }, { name: "world_nether", env: "nether" }, { name: "world_the_end", env: "the_end" }], types };
    }
    if (seg[0] === "npc") return db.find((n) => n.id === Number(seg[1])) || null;
    return undefined;
  }
  const me = npcMe();
  const where = () => (body.here ? (me ? { world: me.world, at: [me.x, me.y, me.z] } : null) : { world: body.world, at: body.at.map(Number) });
  if (seg[0] === "create") {
    const w = where() || { world: "world", at: [0, 64, 0] };
    const n = { id: Math.max(-1, ...db.map((x) => x.id)) + 1, name: body.name, plain: npcPlain(body.name), type: body.type, ...w, yaw: 0, spawned: true, shouldSpawn: true,
      owner: api.me.name, protected: true, lookClose: !!body.lookClose, skin: body.type === "player" && body.skin ? body.skin : null, skinUrl: null,
      traits: [...NPC_TRAITS, ...(body.type === "player" ? ["skintrait"] : [])].sort(), commands: [] };
    db.push(n); return n;
  }
  const n = db.find((x) => x.id === Number(seg[1]));
  if (!n) throw new Error("missing");
  switch (seg[0]) {
    case "rename": n.name = body.name; n.plain = npcPlain(body.name); break;
    case "type": n.type = body.type; if (body.type !== "player") n.skin = null; break;
    case "skin": if (n.type !== "player") throw new Error("skinType"); n.skin = body.skin || null; n.skinUrl = null; break;
    case "move": Object.assign(n, where() || {}); n.spawned = n.shouldSpawn = true; break;
    case "spawn": n.spawned = n.shouldSpawn = true; break;
    case "despawn": n.spawned = n.shouldSpawn = false; break;
    case "lookclose": n.lookClose = !!body.on; break;
    case "protect": n.protected = !!body.on; break;
    case "clone": {
      const c = { ...structuredClone(n), id: Math.max(...db.map((x) => x.id)) + 1 };
      if (body.name) { c.name = body.name; c.plain = npcPlain(body.name); }
      if (body.here && me) { c.world = me.world; c.at = [me.x, me.y, me.z]; } else if (c.at) c.at = [c.at[0] + 1, c.at[1], c.at[2]];
      db.push(c); return c;
    }
    case "command": n.commands.push({ id: Math.max(-1, ...n.commands.map((c) => c.id)) + 1, command: body.command.replace(/^\//, ""), hand: body.hand, player: body.player, op: body.op, cooldown: 0 }); break;
    case "uncommand": n.commands = n.commands.filter((c) => c.id !== Number(seg[2])); break;
    case "teleport": return { ok: true };
    case "delete": db.splice(db.indexOf(n), 1); return { ok: true };
    default: return undefined;
  }
  return n;
}
