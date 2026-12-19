/* NyxCore — page Multiverse (1.3, voir x/x.js ; API de Multiverse-Core 5).

   Onglet Mondes : une carte par monde (environnement, chargé ou non, joueurs dedans, graine, difficulté, mode de jeu,
   PvP, alias en couleur) ; la fiche du monde choisi change ses réglages d'un clic (PvP, monstres, animaux, météo, faim,
   vol, caché, chargement au démarrage, difficulté, mode de jeu, alias, limite de joueurs), pose le point d'apparition,
   téléporte le joueur de la session, charge ou décharge ; régénérer et supprimer (administrateurs, confirmation forte).
   Le point d'apparition et les joueurs du monde sont montrés sur la carte 3D du vrai terrain.
   Onglet Nouveau monde : créer (nom, environnement, type, générateur, graine, structures) ou importer un dossier de monde
   déjà présent. API : MultiversePage.java. */
"use strict";

const mvId = "multiverse";
const MV_C = "#8b5cf6";
const MV_ENV = { normal: ["grass_block", "#4ade80"], nether: ["netherrack", "#f87171"], the_end: ["end_stone", "#e9d5ff"], custom: ["bedrock", "#a8a29e"] };
const MV_DIFF = { peaceful: "cake", easy: "wooden_sword", normal: "iron_sword", hard: "diamond_sword" };
const MV_MODE = { survival: "iron_pickaxe", creative: "crafting_table", adventure: "map", spectator: "ender_eye" };
/** Réglages qu'on bascule d'un clic dans la fiche. */
const MV_TOGGLES = [["pvp", "iron_sword"], ["monsters", "zombie_spawn_egg"], ["animals", "cow_spawn_egg"], ["weather", "water_bucket"],
  ["hunger", "cooked_beef"], ["flight", "elytra"], ["hidden", "glass_bottle"], ["autoload", "lantern"]];
const mvEnv = (w) => MV_ENV[w.env] || MV_ENV.custom;
const mvSel = (s) => (s.list || []).find((w) => w.name === s.sel) || null;
const mvFull = () => api.mode !== "live" || isAdmin();

/** Alias de Multiverse avec ses codes couleur (&a, &l, &#rrggbb…) en HTML. Pas d'italique (DA). */
const MV_CODES = { 0: "#000000", 1: "#0000aa", 2: "#00aa00", 3: "#00aaaa", 4: "#aa0000", 5: "#aa00aa", 6: "#ffaa00", 7: "#aaaaaa", 8: "#555555", 9: "#5555ff",
  a: "#55ff55", b: "#55ffff", c: "#ff5555", d: "#ff55ff", e: "#ffff55", f: "#ffffff" };
function mvAlias(raw, fallback) {
  const s = String(raw || "");
  if (!s.trim()) return esc(fallback || "");
  let out = "", color = null, bold = false, buf = "";
  const flush = () => { if (buf) { out += `<span style="${color ? `color:${color};` : ""}${bold ? "font-weight:900;" : ""}">${esc(buf)}</span>`; buf = ""; } };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if ((ch === "&" || ch === "§") && i + 1 < s.length) {
      const k = s[i + 1].toLowerCase();
      if (k === "#" && /^[0-9a-f]{6}$/i.test(s.slice(i + 2, i + 8))) { flush(); color = `#${s.slice(i + 2, i + 8)}`; bold = false; i += 7; continue; }
      if (MV_CODES[k]) { flush(); color = MV_CODES[k]; bold = false; i++; continue; }
      if (k === "l") { flush(); bold = true; i++; continue; }
      if (k === "r") { flush(); color = null; bold = false; i++; continue; }
      if ("kmno".includes(k)) { i++; continue; }
    }
    buf += ch;
  }
  flush();
  return out;
}
const mvPlain = (raw) => String(raw || "").replace(/[&§](#[0-9a-f]{6}|[0-9a-fk-or])/gi, "");

X.def(mvId, {
  name: "Multiverse", color: MV_C, icon: "ender_eye", photo: "cite-matin",
  async load(s) {
    const d = await X.get(mvId, "worlds");
    s.list = d.worlds; s.def = d.default; s.potential = d.potential || []; s.gens = d.generators || []; s.version = d.version;
    if (s.sel && !s.list.some((w) => w.name === s.sel)) s.sel = null;
    if (!s.sel) s.sel = (s.list.find((w) => w.default) || s.list[0] || {}).name || null;
    s.nw = s.nw || { env: "normal", type: "normal", structures: true };
  },
  kpis: (s) => [["ender_eye", s.list.length, t("x.multiverse.kpi.worlds")],
    ["lantern", s.list.filter((w) => w.loaded).length, t("x.multiverse.kpi.loaded")],
    ["golden_helmet", s.list.reduce((n, w) => n + (w.players || []).length, 0), t("x.multiverse.kpi.players")],
    ["iron_sword", s.list.filter((w) => w.pvp).length, t("x.multiverse.kpi.pvp")]],
  tabs: [
    { id: "worlds", icon: "ender_eye", label: "x.multiverse.tab.worlds", count: (s) => s.list.length, render: mvWorlds, after: mvAfter },
    { id: "new", icon: "end_portal_frame", label: "x.multiverse.tab.new", count: (s) => (s.potential || []).length || null, render: mvNew },
  ],
  actions: {
    select: (el, s) => { s.sel = el.dataset.xArg; s.vxArea = null; X.render(); },
    toggle: async (el, s) => {
      const w = mvSel(s); if (!w) return;
      const k = el.dataset.xArg, v = !w[k];
      await mvEdit(s, w, { [k]: v }, t(v ? "x.multiverse.on" : "x.multiverse.off", { what: t(`x.multiverse.t.${k}`), world: w.name }));
    },
    alias: (el, s) => mvAliasDialog(s, mvSel(s)),
    limit: (el, s) => mvLimitDialog(s, mvSel(s)),
    teleport: async (el, s) => { const w = mvSel(s); await X.post(mvId, `teleport/${encodeURIComponent(w.name)}`); toast(t("x.multiverse.teleported", { world: w.name })); },
    spawnHere: async (el, s) => {
      const w = mvSel(s);
      const r = await X.post(mvId, `spawn/${encodeURIComponent(w.name)}`, { here: true });
      const me = (api.state.online || []).find((p) => p.name === api.me.name);
      mvPut(s, r && r.name ? r : { ...w, spawn: me ? [Math.round(me.x), Math.round(me.y), Math.round(me.z)] : w.spawn });
      s.vxArea = null; toast(t("x.multiverse.spawnSet", { world: w.name })); X.render();
    },
    spawnPos: (el, s) => mvSpawnDialog(s, mvSel(s)),
    load: (el, s) => mvLoad(s, mvSel(s), true),
    unload: (el, s) => mvLoad(s, mvSel(s), false),
    regen: (el, s) => mvRegen(s, mvSel(s)),
    delete: (el, s) => mvDelete(s, mvSel(s)),
    env: (el, s) => { mvReadNew(s); s.nw.env = el.dataset.xArg; X.render(); },
    wtype: (el, s) => { mvReadNew(s); s.nw.type = el.dataset.xArg; X.render(); },
    create: (el, s) => mvCreate(s),
    import: (el, s) => mvImport(s, el.dataset.xArg),
    random: (el, s) => { mvReadNew(s); s.nw.seed = String(Math.floor(Math.random() * 9e15) * (Math.random() < .5 ? -1 : 1)); X.render(); },
  },
  inputs: {
    difficulty: async (v, el, s) => { const w = mvSel(s); await mvEdit(s, w, { difficulty: v }, t("x.multiverse.diffSet", { world: w.name, v: t(`x.multiverse.d.${v}`) })); },
    gamemode: async (v, el, s) => { const w = mvSel(s); await mvEdit(s, w, { gamemode: v }, t("x.multiverse.modeSet", { world: w.name, v: t(`x.multiverse.g.${v}`) })); },
  },
  demo: mvDemo,
});

/* ---------- onglet Mondes ---------- */
function mvWorlds(s) {
  const w = mvSel(s);
  return `<div class="x-split wide">
    <div class="mv-left">
      ${X.card(t("x.multiverse.worlds"), `<div class="mv-cards">${s.list.map((x) => mvCard(s, x)).join("")}</div>`, { icon: "ender_eye",
        tools: `${X.tag(`Multiverse ${esc(s.version || "")}`)}<a class="btn primary mv-new" href="${X.href(mvId, "new")}">${itemIcon("end_portal_frame", "x-bi")}${t("x.multiverse.newWorld")}</a>` })}
      ${w ? X.card(t("x.multiverse.mapTitle", { world: esc(w.name) }), mvMap(s, w), { icon: "filled_map", cls: "mv-map-card", tools: w.spawn ? `<span class="x-pill">${t("x.multiverse.spawnAt", { pos: w.spawn.join(" ") })}</span>` : "" }) : ""}
    </div>
    ${w ? mvDetail(s, w) : `<aside class="card x-detail">${X.empty("x.multiverse.none", "ender_eye")}</aside>`}
  </div>`;
}
function mvCard(s, w) {
  const [icon, col] = mvEnv(w), players = w.players || [];
  return `<button class="mv-card ${w.name === s.sel ? "on" : ""} ${w.loaded ? "" : "off"}" data-x-act="select" data-x-arg="${esc(w.name)}" style="--e:${col}">
    <span class="mv-card-ic">${itemIcon(icon)}</span>
    <span class="mv-card-t"><b>${mvAlias(w.alias, w.name)}</b><small>${esc(w.name)}${w.default ? ` · ${t("x.multiverse.default")}` : ""}</small></span>
    <span class="mv-card-tags">${w.loaded ? `<i class="mv-dot on" title="${esc(t("x.multiverse.loaded"))}"></i>` : `<i class="mv-dot" title="${esc(t("x.multiverse.unloaded"))}"></i>`}
      ${w.default ? `<em class="mv-star" title="${esc(t("x.multiverse.default"))}">★</em>` : ""}${w.hidden ? `<em class="mv-hid">${t("x.multiverse.hiddenTag")}</em>` : ""}</span>
    <span class="mv-card-s">
      <span title="${esc(t("x.multiverse.difficulty"))}">${itemIcon(MV_DIFF[w.difficulty] || "iron_sword")}${t(`x.multiverse.d.${w.difficulty}`)}</span>
      <span title="${esc(t("x.multiverse.gamemode"))}">${itemIcon(MV_MODE[w.gamemode] || "iron_pickaxe")}${t(`x.multiverse.g.${w.gamemode}`)}</span>
      <span class="${w.pvp ? "pvp" : "nopvp"}">${itemIcon("iron_sword")}PvP</span>
    </span>
    <span class="mv-card-p">${players.length ? `${players.slice(0, 5).map((n) => head(n, "head-24")).join("")}${players.length > 5 ? `<em>+${players.length - 5}</em>` : ""}` : `<small>${t(w.loaded ? "x.multiverse.empty" : "x.multiverse.unloaded")}</small>`}</span>
  </button>`;
}
function mvMap(s, w) {
  if (!w.loaded) return X.empty("x.multiverse.mapOff", "lantern");
  const legend = `<div class="mv-legend"><span><i style="--l:#f5c74b"></i>${t("x.multiverse.leg.spawn")}</span><span><i style="--l:#60a5fa"></i>${t("x.multiverse.leg.players")}</span></div>`;
  return `${typeof X.voxel === "function" ? X.voxel("mv", { height: 400 }) : `<canvas class="mv-flat" id="mv-flat"></canvas>`}${legend}`;
}
function mvDetail(s, w) {
  const [icon, col] = mvEnv(w), players = w.players || [], full = mvFull(), live = api.mode !== "live" || api.me.inGame;
  const sel = (name, v, opts, prefix) => `<select class="select input mv-sel" data-x-input="${name}">${opts.map((o) => `<option value="${o}"${o === v ? " selected" : ""}>${t(`x.multiverse.${prefix}.${o}`)}</option>`).join("")}</select>`;
  const toggles = `<div class="mv-toggles">${MV_TOGGLES.map(([k, ic]) => `<button class="mv-tg ${w[k] ? "on" : ""}" data-x-act="toggle" data-x-arg="${k}" title="${esc(t(`x.multiverse.th.${k}`))}">
      ${itemIcon(ic)}<span>${t(`x.multiverse.t.${k}`)}</span><i>${w[k] ? "ON" : "OFF"}</i></button>`).join("")}</div>`;
  const time = w.time != null ? (w.time < 12300 || w.time > 23850 ? t("x.multiverse.day") : t("x.multiverse.night")) : null;
  return X.detail({
    icon, r: col, title: mvPlain(w.alias) || w.name,
    sub: `${w.alias ? `${esc(w.name)} · ` : ""}${t(`x.multiverse.env.${w.env}`)}${w.type ? ` · ${t(`x.multiverse.type.${w.type}`)}` : ""}${w.generator ? ` · <span class="mono">${esc(w.generator)}</span>` : ""}`,
    tags: [X.tag(t(w.loaded ? "x.multiverse.loaded" : "x.multiverse.unloaded"), w.loaded ? "green" : ""), w.default ? X.tag(`★ ${t("x.multiverse.default")}`, "gold") : "",
      w.hidden ? X.tag(t("x.multiverse.hiddenTag"), "ether") : "", X.tag(`PvP ${w.pvp ? "ON" : "OFF"}`, w.pvp ? "red" : "")].filter(Boolean),
    stats: [[t("x.multiverse.alias"), `<span class="mv-alias">${mvAlias(w.alias, "—")}</span> <button class="mv-mini" data-x-act="alias" title="${esc(t("x.edit"))}">✎</button>`, "name_tag"],
      [t("x.multiverse.seed"), `<span class="mono mv-seed" title="${esc(w.seed)}">${esc(w.seed)}</span>`, "wheat_seeds"],
      [t("x.multiverse.difficulty"), sel("difficulty", w.difficulty, ["peaceful", "easy", "normal", "hard"], "d"), MV_DIFF[w.difficulty] || "iron_sword"],
      [t("x.multiverse.gamemode"), sel("gamemode", w.gamemode, ["survival", "creative", "adventure", "spectator"], "g"), MV_MODE[w.gamemode] || "iron_pickaxe"],
      [t("x.multiverse.playersN"), `${fmtNum(players.length)}${w.playerLimit > -1 ? ` / ${fmtNum(w.playerLimit)}` : ""} <button class="mv-mini" data-x-act="limit" title="${esc(t("x.multiverse.limit"))}">✎</button>`, "golden_helmet"],
      [t("x.multiverse.spawn"), w.spawn ? `<span class="mono">${w.spawn.join(" ")}</span>` : "—", "respawn_anchor"],
      ...(w.loaded ? [[t("x.multiverse.now"), `${time}${w.storm ? ` · ${t("x.multiverse.storm")}` : ""}`, "clock_00"],
        [t("x.multiverse.load"), t("x.multiverse.loadV", { c: fmtNum(w.chunks || 0), e: fmtNum(w.entities || 0) }), "lodestone"]] : [])],
    body: `<div class="mv-sec"><h4>${t("x.multiverse.rules")}</h4>${toggles}</div>
      ${players.length ? `<div class="mv-sec"><h4>${t("x.multiverse.inside")} <em>${players.length}</em></h4><div class="mv-heads">${players.map((n) => `<span class="mv-who">${head(n, "head-24")}<b>${esc(n)}</b></span>`).join("")}</div></div>` : ""}
      <div class="mv-sec"><h4>${t("x.multiverse.spawnTitle")}</h4><div class="mv-row">
        ${X.btn(t("x.multiverse.spawnHere"), "spawnHere", { icon: "respawn_anchor", disabled: !w.loaded || !live, title: live ? t("x.multiverse.spawnHereHint") : t("x.multiverse.notInGame") })}
        ${X.btn(t("x.multiverse.spawnPos"), "spawnPos", { icon: "compass", disabled: !w.loaded })}</div></div>
      ${full ? `<div class="mv-sec danger"><h4>${t("x.multiverse.dangerZone")}</h4><div class="mv-row">
        ${X.btn(t("x.multiverse.regen"), "regen", { icon: "flint_and_steel", disabled: w.default || !w.loaded, title: w.default ? t("x.multiverse.err.default") : "" })}
        ${X.btn(t("x.delete"), "delete", { kind: "danger", icon: "tnt", disabled: w.default, title: w.default ? t("x.multiverse.err.default") : "" })}</div></div>` : ""}`,
    actions: `${X.btn(t("x.teleport"), "teleport", { kind: "primary", icon: "ender_pearl", disabled: !w.loaded || !live, title: live ? "" : t("x.multiverse.notInGame") })}
      ${w.loaded ? X.btn(t("x.multiverse.unload"), "unload", { icon: "barrier", disabled: w.default, title: w.default ? t("x.multiverse.err.default") : "" }) : X.btn(t("x.multiverse.loadIt"), "load", { kind: "primary", icon: "lantern" })}`,
  });
}

/* ---------- écritures ---------- */
function mvPut(s, w) { const i = s.list.findIndex((x) => x.name === w.name); if (i >= 0) s.list[i] = w; else s.list.push(w); }
async function mvEdit(s, w, body, msg) {
  if (!w) return;
  const r = await X.post(mvId, `edit/${encodeURIComponent(w.name)}`, body);
  mvPut(s, r && r.name ? r : { ...w, ...body });
  toast(msg || t("x.saved")); X.render();
}
async function mvAliasDialog(s, w) {
  if (!w) return;
  const v = await X.dialog({
    title: t("x.multiverse.aliasTitle", { world: esc(w.name) }), lead: t("x.multiverse.aliasLead"), icon: "name_tag", color: MV_C,
    body: `${X.f.text("alias", t("x.multiverse.alias"), w.alias || "", { colors: "legacy", ph: "&6&lSpawn", hint: t("x.multiverse.aliasHint"), wide: true, max: 64 })}
      <p class="mv-prev" style="grid-column:1/-1">${t("x.multiverse.preview")} <b id="mv-alias-prev">${mvAlias(w.alias, w.name)}</b></p>`,
  });
  const form = document.getElementById("x-dialog");
  if (form) form.querySelector('[name="alias"]').addEventListener("input", (e) => { const b = form.querySelector("#mv-alias-prev"); if (b) b.innerHTML = mvAlias(e.target.value, w.name); });
  const r = await v;
  if (!r) return;
  await mvEdit(s, w, { alias: r.alias }, t("x.multiverse.aliasSet", { world: w.name }));
}
async function mvLimitDialog(s, w) {
  if (!w) return;
  const v = await X.dialog({
    title: t("x.multiverse.limitTitle", { world: esc(w.name) }), icon: "golden_helmet", color: MV_C,
    body: X.f.num("playerLimit", t("x.multiverse.limit"), w.playerLimit ?? -1, { min: -1, max: 10000, hint: t("x.multiverse.limitHint") }),
  });
  if (!v) return;
  await mvEdit(s, w, { playerLimit: v.playerLimit ?? -1 });
}
async function mvSpawnDialog(s, w) {
  if (!w) return;
  const v = await X.dialog({
    title: t("x.multiverse.spawnPosTitle", { world: esc(w.name) }), lead: t("x.multiverse.spawnPosLead"), icon: "respawn_anchor", color: MV_C,
    body: X.f.xyz("pos", t("x.multiverse.spawn"), w.spawn || [0, 64, 0]),
  });
  if (!v) return;
  const r = await X.post(mvId, `spawn/${encodeURIComponent(w.name)}`, { pos: v.pos });
  mvPut(s, r && r.name ? r : { ...w, spawn: v.pos }); s.vxArea = null;
  toast(t("x.multiverse.spawnSet", { world: w.name })); X.render();
}
async function mvLoad(s, w, on) {
  if (!w) return;
  if (!on && (w.players || []).length) { X.fail(mvId, "occupied"); return; }
  toast(t(on ? "x.multiverse.loading" : "x.multiverse.unloading", { world: w.name }));
  const r = await X.post(mvId, `${on ? "load" : "unload"}/${encodeURIComponent(w.name)}`);
  mvPut(s, r && r.name ? r : { ...w, loaded: on, players: [] });
  toast(t(on ? "x.multiverse.loadedT" : "x.multiverse.unloadedT", { world: w.name })); X.render();
}
/** Confirmation forte : retaper le nom du monde. */
async function mvStrong(w, title, text, ok, extra = "") {
  return X.dialog({
    title, lead: text, icon: "tnt", danger: true, color: "#ef4444", ok,
    body: `${extra}${X.f.text("confirm", t("x.multiverse.typeName", { world: esc(w.name) }), "", { ph: w.name, wide: true, max: 32, mono: true })}`,
    check: (v) => (v.confirm.trim() === w.name ? null : t("x.multiverse.typeWrong")),
  });
}
async function mvRegen(s, w) {
  if (!w) return;
  const v = await mvStrong(w, t("x.multiverse.regenTitle", { world: esc(w.name) }), `${t("x.multiverse.regenText")} ${t("x.cantUndo")}`, t("x.multiverse.regen"),
    `${X.f.toggle("random", t("x.multiverse.newSeed"), true, t("x.multiverse.newSeedHint"))}${X.f.text("seed", t("x.multiverse.seed"), "", { ph: w.seed, hint: t("x.multiverse.seedHint"), wide: true, max: 64, mono: true })}`);
  if (!v) return;
  toast(t("x.multiverse.regenerating", { world: w.name }));
  const r = await X.post(mvId, `regen/${encodeURIComponent(w.name)}`, { random: v.random && !v.seed, seed: v.seed, sure: true });
  mvPut(s, r && r.name ? r : { ...w, seed: v.seed || String(Math.floor(Math.random() * 9e15)) }); s.vxArea = null;
  toast(t("x.multiverse.regenerated", { world: w.name })); X.render();
}
async function mvDelete(s, w) {
  if (!w) return;
  if (!await mvStrong(w, t("x.confirmDelete", { name: esc(w.name) }), `${t("x.multiverse.deleteText")} ${t("x.cantUndo")}`, t("x.delete"))) return;
  await X.post(mvId, `delete/${encodeURIComponent(w.name)}`, { sure: true });
  s.list = s.list.filter((x) => x.name !== w.name); s.sel = s.def;
  toast(t("x.multiverse.deleted", { world: w.name })); X.render();
}

/* ---------- onglet Nouveau monde ---------- */
function mvReadNew(s) {
  const box = document.getElementById("mv-newform"); if (!box) return;
  const v = X.vals(box);
  Object.assign(s.nw, { name: v.name ?? s.nw.name, generator: v.generator ?? s.nw.generator, seed: v.seed ?? s.nw.seed, structures: v.structures ?? s.nw.structures });
}
function mvNew(s) {
  const n = s.nw;
  const envs = ["normal", "nether", "the_end"].map((e) => `<button type="button" class="mv-env ${n.env === e ? "on" : ""}" data-x-act="env" data-x-arg="${e}" style="--e:${MV_ENV[e][1]}">
    <span class="x-slot ${n.env === e ? "on" : ""}" style="--r:${MV_ENV[e][1]}">${itemIcon(MV_ENV[e][0])}</span><b>${t(`x.multiverse.env.${e}`)}</b><small>${t(`x.multiverse.envHint.${e}`)}</small></button>`).join("");
  const types = ["normal", "flat", "large_biomes", "amplified"].map((ty) => `<button type="button" class="mv-pill ${n.type === ty ? "on" : ""}" data-x-act="wtype" data-x-arg="${ty}">${t(`x.multiverse.type.${ty}`)}</button>`).join("");
  const form = `<div class="x-form" id="mv-newform">
      ${X.f.text("name", t("x.multiverse.name"), n.name || "", { ph: "resources", hint: t("x.multiverse.nameHint"), wide: true, max: 32, mono: true })}
      <div class="x-field wide"><span>${t("x.multiverse.environment")}</span><div class="mv-envs">${envs}</div></div>
      <div class="x-field wide"><span>${t("x.multiverse.worldType")}</span><div class="mv-types">${types}</div></div>
      ${X.f.text("generator", t("x.multiverse.generator"), n.generator || "", { ph: s.gens[0] ? `${s.gens[0]}` : "VoidGen", hint: t("x.multiverse.generatorHint", { list: s.gens.length ? s.gens.join(", ") : t("x.none") }), max: 96, mono: true })}
      <div class="mv-seedf">${X.f.text("seed", t("x.multiverse.seed"), n.seed || "", { ph: t("x.multiverse.seedRandom"), max: 64, mono: true })}${X.btn(t("x.multiverse.randomSeed"), "random", { icon: "wheat_seeds" })}</div>
      ${X.f.toggle("structures", t("x.multiverse.structures"), n.structures !== false, t("x.multiverse.structuresHint"))}
    </div>
    <div class="mv-go">${X.btn(t("x.multiverse.createIt"), "create", { kind: "primary", icon: "end_portal_frame" })}<small>${t("x.multiverse.createHint")}</small></div>`;
  const imports = X.rows(s.potential || [], (f) => X.row({ icon: /nether/i.test(f) ? "netherrack" : /end/i.test(f) ? "end_stone" : "grass_block", title: esc(f), sub: t("x.multiverse.folderSub"),
    actions: X.btn(t("x.multiverse.importIt"), "import", { arg: f, icon: "chiseled_bookshelf" }) }), "x.multiverse.noFolder");
  return `<div class="mv-newgrid">
    ${X.card(t("x.multiverse.createTitle"), form, { icon: "end_portal_frame", cls: "mv-create" })}
    <div class="mv-side">
      ${X.card(t("x.multiverse.importTitle"), `<p class="dim mv-lead">${t("x.multiverse.importLead")}</p>${imports}`, { icon: "chiseled_bookshelf" })}
      ${X.card(t("x.multiverse.tipsTitle"), `<ul class="mv-tips">${["tip1", "tip2", "tip3"].map((k) => `<li>${itemIcon(k === "tip1" ? "lantern" : k === "tip2" ? "wheat_seeds" : "glass_bottle")}<span>${t(`x.multiverse.${k}`)}</span></li>`).join("")}</ul>`, { icon: "knowledge_book" })}
    </div>
  </div>`;
}
async function mvCreate(s) {
  mvReadNew(s);
  const n = s.nw;
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(n.name || "")) { X.fail(mvId, "name"); return; }
  if (s.list.some((w) => w.name.toLowerCase() === n.name.toLowerCase())) { X.fail(mvId, "exists"); return; }
  toast(t("x.multiverse.creating", { world: n.name }));
  const btn = document.querySelector('[data-x-act="create"]'); if (btn) btn.disabled = true;
  try {
    const r = await X.post(mvId, "create", { name: n.name, env: n.env, type: n.type, generator: n.generator || "", seed: n.seed || "", structures: n.structures !== false });
    mvPut(s, r && r.name ? r : mvDemoWorld(n.name, n.env, { type: n.type, seed: n.seed || "8146259031144", generator: n.generator || null }));
  } finally { if (btn) btn.disabled = false; }
  s.sel = n.name; s.nw = { env: "normal", type: "normal", structures: true }; s.vxArea = null;
  toast(t("x.multiverse.created", { world: s.sel })); location.hash = X.href(mvId, "worlds");
}
async function mvImport(s, folder) {
  const v = await X.dialog({
    title: t("x.multiverse.importDlg", { world: esc(folder) }), lead: t("x.multiverse.importDlgLead"), icon: "chiseled_bookshelf", color: MV_C, ok: t("x.multiverse.importIt"),
    body: `${X.f.select("env", t("x.multiverse.environment"), /nether/i.test(folder) ? "nether" : /end/i.test(folder) ? "the_end" : "normal", ["normal", "nether", "the_end"].map((e) => [e, t(`x.multiverse.env.${e}`)]), { wide: true })}
      ${X.f.text("generator", t("x.multiverse.generator"), "", { ph: "VoidGen", hint: t("x.multiverse.importGenHint"), wide: true, max: 96, mono: true })}`,
  });
  if (!v) return;
  toast(t("x.multiverse.importing", { world: folder }));
  const r = await X.post(mvId, "import", { name: folder, env: v.env, generator: v.generator });
  mvPut(s, r && r.name ? r : mvDemoWorld(folder, v.env, {}));
  s.potential = s.potential.filter((f) => f !== folder); s.sel = folder; s.vxArea = null;
  toast(t("x.multiverse.imported", { world: folder })); location.hash = X.href(mvId, "worlds");
}

/* ---------- carte 3D : point d'apparition et joueurs du monde ---------- */
function mvAfter(s) {
  s = s || X.st[mvId];
  const w = mvSel(s); if (!w || !w.loaded || !w.spawn) return;
  const sp = w.spawn;
  const inside = (a) => a && a[4] === w.name && sp[0] - 24 >= a[0] && sp[2] - 24 >= a[1] && sp[0] + 24 <= a[2] && sp[2] + 24 <= a[3];
  if (!inside(s.vxArea)) s.vxArea = [sp[0] - 64, sp[2] - 64, sp[0] + 64, sp[2] + 64, w.name];
  const area = s.vxArea.slice(0, 4);
  const players = (api.state.online || []).filter((p) => p.world === w.name && p.x >= area[0] && p.x <= area[2] && p.z >= area[1] && p.z <= area[3]);
  const markers = [{ id: "spawn", at: sp, color: "#f5c74b", label: t("x.multiverse.leg.spawn"), icon: "respawn_anchor", on: true },
    ...players.map((p) => ({ id: `p:${p.name}`, at: [Math.round(p.x), Math.round(p.y), Math.round(p.z)], color: "#60a5fa", label: p.name, icon: "golden_helmet" }))];
  const boxes = [];
  if (typeof X.voxelDraw !== "function") { mvFlat(area, boxes, markers); return; }
  X.voxelDraw("mv", { page: mvId, world: w.name, area, boxes, markers, onPick: () => {} })
    .then(() => { if (X.voxelFocus) X.voxelFocus("mv", [sp[0], null, sp[2]]); }).catch(() => {});
}
function mvFlat(area, boxes, markers) {
  const cv = document.getElementById("mv-flat"); if (!cv) return;
  const [g, w, h] = sizeCanvas(cv), k = Math.min(w / (area[2] - area[0] + 1), h / (area[3] - area[1] + 1));
  const X_ = (x) => (w - (area[2] - area[0]) * k) / 2 + (x - area[0]) * k, Z_ = (z) => (h - (area[3] - area[1]) * k) / 2 + (z - area[1]) * k;
  g.fillStyle = "#0b0910"; g.fillRect(0, 0, w, h);
  for (const b of boxes) { g.strokeStyle = b.color; g.lineWidth = 2; g.strokeRect(X_(b.min[0]), Z_(b.min[2]), (b.max[0] - b.min[0] + 1) * k, (b.max[2] - b.min[2] + 1) * k); }
  for (const m of markers) { g.fillStyle = m.color; g.beginPath(); g.arc(X_(m.at[0]), Z_(m.at[2]), 6, 0, 7); g.fill(); }
}

/* ---------- maquette (sans plugin) ---------- */
function mvDemoWorld(name, env, o = {}) {
  const players = (api.state.online || []).filter((p) => p.world === name).map((p) => p.name);
  return { name, alias: o.alias || "", env, loaded: o.loaded !== false, default: !!o.default, seed: o.seed || "-4172144997902289642", difficulty: o.difficulty || "normal",
    gamemode: o.gamemode || "survival", pvp: o.pvp ?? true, monsters: o.monsters ?? true, animals: o.animals ?? true, hidden: !!o.hidden, weather: o.weather ?? true,
    hunger: o.hunger ?? true, flight: !!o.flight, autoload: o.autoload ?? true, playerLimit: o.playerLimit ?? -1, generator: o.generator || null,
    spawn: o.spawn || [120, 64, -340], players: o.loaded === false ? [] : players, type: o.loaded === false ? null : o.type || "normal", structures: true,
    time: o.time ?? 6000, storm: !!o.storm, chunks: o.loaded === false ? 0 : o.chunks || 625, entities: o.loaded === false ? 0 : o.entities || 812, border: 60_000_000 };
}
function mvDemo(method, path) {
  if (method === "GET" && path === "worlds") {
    return { default: "world", version: "5.8.2", generators: ["VoidGen", "TerraformGenerator"], potential: ["old_survival_2024", "lobby_backup"],
      worlds: [
        mvDemoWorld("world", "normal", { alias: "&aSurvival", default: true, chunks: 1284, entities: 2913, time: 4200 }),
        mvDemoWorld("spawn", "normal", { alias: "&6&lSpawn", difficulty: "peaceful", gamemode: "adventure", pvp: false, monsters: false, hunger: false, weather: false, spawn: [0, 72, 0], chunks: 289, entities: 64 }),
        mvDemoWorld("world_nether", "nether", { alias: "&cNether", difficulty: "hard", spawn: [12, 70, -8], time: 18000, chunks: 341, entities: 655 }),
        mvDemoWorld("world_the_end", "the_end", { alias: "&dThe End", difficulty: "hard", spawn: [100, 49, 0], chunks: 121, entities: 98 }),
        mvDemoWorld("creative", "normal", { alias: "&bCreative", gamemode: "creative", pvp: false, monsters: false, type: "flat", flight: true, spawn: [8, -60, 8], seed: "0", generator: null, chunks: 196, entities: 31 }),
        mvDemoWorld("resources", "normal", { alias: "&eResources", difficulty: "hard", hidden: false, playerLimit: 30, spawn: [-212, 81, 340], storm: true, chunks: 402, entities: 1180 }),
        mvDemoWorld("event_arena", "normal", { alias: "&#ff5e5eArena", loaded: false, gamemode: "adventure", hidden: true, autoload: false, generator: "VoidGen", spawn: [0, 100, 0] }),
      ] };
  }
  return undefined;
}
