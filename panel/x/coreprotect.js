/* NyxCore — page CoreProtect (1.3, voir x/x.js).

   Onglet Recherche : filtres (joueurs, rayon autour de soi, d'un joueur ou de coordonnées, période, actions, blocs),
   résultats en tableau paginé (vraies icônes des blocs, têtes des joueurs, heure relative, coordonnées) et repères sur la
   carte 3D du vrai terrain. Onglet Retour arrière : mêmes filtres, aperçu du nombre de changements (par action, bloc,
   joueur, emprise sur la carte), confirmation forte, retour arrière ou restauration, résumé des blocs remis.
   Onglet État : version de l'API, base utilisée, ce que CoreProtect enregistre, purge (administrateurs).
   API : CoreProtectPage.java (recherches lentes : hors du fil principal). */
"use strict";

const cpId = "coreprotect";
const CP_C = "#f59e0b";
const CP_ACT = { break: ["#f87171", "iron_pickaxe"], place: ["#4ade80", "oak_planks"], click: ["#60a5fa", "oak_trapdoor"], kill: ["#c084fc", "iron_sword"],
  removed: ["#f87171", "bundle"], added: ["#4ade80", "barrel"] };
const CP_PERIODS = [["1h", 3600], ["1d", 86400], ["7d", 604800], ["30d", 2592000]];
const CP_UNITS = { m: 60, h: 3600, d: 86400 };
const CP_LOGICON = { "block-place": "grass_block", "block-break": "iron_pickaxe", "natural-break": "gravel", "block-movement": "sand", pistons: "piston",
  "block-burn": "fire_charge", "block-ignite": "flint_and_steel", explosions: "tnt", "entity-change": "enderman_spawn_egg", "entity-kills": "iron_sword",
  "sign-text": "oak_sign", buckets: "water_bucket", "leaf-decay": "oak_leaves", "tree-growth": "oak_sapling", "mushroom-growth": "red_mushroom",
  "vine-growth": "vine", "sculk-spread": "sculk", portals: "obsidian", "water-flow": "water_bucket", "lava-flow": "lava_bucket", "liquid-tracking": "bucket",
  "item-transactions": "barrel", "item-drops": "dropper", "item-pickups": "hopper", "hopper-transactions": "hopper", "player-interactions": "lever",
  "player-messages": "writable_book", "player-commands": "command_block", "player-sessions": "oak_door", "username-changes": "name_tag", worldedit: "wooden_axe" };
/** Blocs sans image à eux (coffres, boutons, escaliers…) : celle de leur matière, sinon un objet proche. */
const CP_ALIAS = { chest: "barrel", trapped_chest: "barrel", ender_chest: "obsidian", water: "water_bucket", lava: "lava_bucket", fire: "flint_and_steel", air: "structure_void" };
function cpIcon(b) {
  if (!b) return "spyglass";
  if (CP_ALIAS[b]) return CP_ALIAS[b];
  if (texUrl(b)) return b;
  const base = b.replace(/_(stairs|slab|wall|fence_gate|fence|pressure_plate|button|door|trapdoor|wall_sign|sign|carpet|pane|wall_torch)$/, "");
  for (const v of [base, `${base}s`, `${base}_planks`, base.replace(/_brick$/, "_bricks"), `${base}_block`]) if (texUrl(v)) return v;
  return "spyglass";
}
const cpName = (b) => (b ? niceName(b) : t("x.coreprotect.entity"));
const cpWho = (u) => (u && u.startsWith("#") ? `<span class="cp-src">${itemIcon(u === "#tnt" ? "tnt" : u === "#creeper" ? "creeper_spawn_egg" : u === "#fire" ? "flint_and_steel" : u === "#water" ? "water_bucket" : u === "#lava" ? "lava_bucket" : "redstone")}</span>` : head(u, "head-24"));
const cpA = (a) => (tHas(`x.coreprotect.a.${a}`) ? t(`x.coreprotect.a.${a}`) : esc(a));
const cpAct = (a) => CP_ACT[a] || ["#a78bfa", "spyglass"];
const cpTime = (f) => (f.period === "custom" ? Math.max(1, Number(f.n) || 1) * (CP_UNITS[f.unit] || 3600) : (CP_PERIODS.find((p) => p[0] === f.period) || CP_PERIODS[1])[1]);
const cpMe = () => (api.state.online || []).find((p) => p.name === api.me.name) || null;

X.def(cpId, {
  name: "CoreProtect", color: CP_C, icon: "spyglass", photo: "nuit-chateau",
  async load(s) {
    s.st = await X.get(cpId, "status");
    if (!s.f) {
      const me = cpMe();
      s.f = { users: [], period: "1d", n: 3, unit: "h", where: api.mode !== "live" || api.me.inGame ? "me" : "pos", radius: Math.min(20, (s.st.rules || {})["default-radius"] || 10),
        player: "", world: me ? me.world : "world", pos: me ? [Math.round(me.x), Math.round(me.y), Math.round(me.z)] : [0, 64, 0], actions: ["break", "place"], blocks: [], mode: "blocks" };
    }
  },
  kpis: (s) => {
    const db = (s.st.database || {}), on = Object.values(s.st.logging || {}).filter(Boolean).length;
    return [["spyglass", s.res ? s.res.rows.length + (s.res.more ? "+" : "") : "—", t("x.coreprotect.kpi.found")],
      ["clock_00", (s.st.history || []).length, t("x.coreprotect.kpi.rollbacks")],
      ["barrel", db.type === "mysql" ? "MySQL" : db.size != null ? cpBytes(db.size) : "SQLite", t("x.coreprotect.kpi.db")],
      ["writable_book", `${on}/${Object.keys(s.st.logging || {}).length}`, t("x.coreprotect.kpi.logged")]];
  },
  tabs: [
    { id: "search", icon: "spyglass", label: "x.coreprotect.tab.search", count: (s) => (s.res ? s.res.rows.length : null), render: cpSearch, after: cpAfter },
    { id: "rollback", icon: "recovery_compass", label: "x.coreprotect.tab.rollback", count: (s) => (s.st.history || []).length, render: cpRollback, after: cpAfter },
    { id: "status", icon: "barrel", label: "x.coreprotect.tab.status", render: cpStatus },
  ],
  actions: {
    period: (el, s) => { cpRead(s); s.f.period = el.dataset.xArg; X.render(); },
    act: (el, s) => { cpRead(s); const a = el.dataset.xArg, l = s.f.actions; s.f.actions = l.includes(a) ? l.filter((x) => x !== a) : [...l, a]; s.f.mode = "blocks"; X.render(); },
    mode: (el, s) => { cpRead(s); s.f.mode = s.f.mode === "containers" ? "blocks" : "containers"; X.render(); },
    unblock: (el, s) => { cpRead(s); s.f.blocks = s.f.blocks.filter((b) => b !== el.dataset.xArg); X.render(); },
    addBlock: (el, s) => cpPick(s),
    here: (el, s) => { cpRead(s); const me = cpMe(); if (me) { s.f.world = me.world; s.f.pos = [Math.round(me.x), Math.round(me.y), Math.round(me.z)]; } X.render(); },
    search: (el, s) => cpLookup(s, 0),
    page: (el, s) => cpLookup(s, (s.res ? s.res.page : 0) + Number(el.dataset.xArg)),
    row: (el, s) => { const i = Number(el.dataset.xArg); s.hot = s.hot === i ? null : i; X.render(); },
    reset: (el, s) => { s.f = null; s.res = null; s.prev = null; X.reload(cpId); },
    preview: (el, s) => cpPreview(s),
    rollback: (el, s) => cpDo(s, "rollback"),
    restore: (el, s) => cpDo(s, "restore"),
    purge: (el, s) => cpPurge(s),
    user: (el, s) => { cpRead(s); if (!s.f.users.includes(el.dataset.xArg)) s.f.users = [...s.f.users, el.dataset.xArg]; X.render(); },
  },
  inputs: {
    filters: (v, el, s) => { const before = s.f.where; cpRead(s); if (s.f.where !== before) X.render(); },
  },
  demo: cpDemo,
});

function cpBytes(n) {
  if (n < 1048576) return `${fmtNum(Math.max(1, n / 1024), 0)} KB`;
  if (n < 1073741824) return `${fmtNum(n / 1048576, 1)} MB`;
  return `${fmtNum(n / 1073741824, 2)} GB`;
}
/** Relit le formulaire des filtres (joueurs tapés, rayon, coordonnées…). */
function cpRead(s) {
  const box = document.getElementById("cp-filters"); if (!box) return;
  const v = X.vals(box);
  Object.assign(s.f, { users: v.users || s.f.users, where: v.where || s.f.where, radius: v.radius ?? s.f.radius, player: v.player ?? s.f.player,
    world: v.world || s.f.world, pos: v.pos || s.f.pos, n: v.n ?? s.f.n, unit: v.unit || s.f.unit });
}
/** Les filtres tels que les attend CoreProtectPage.java (listes séparées par des virgules). */
function cpQuery(s) {
  const f = s.f, q = { users: f.users.join(","), time: cpTime(f), where: f.where, mode: f.mode, actions: f.mode === "containers" ? "" : f.actions.join(","), blocks: f.blocks.join(",") };
  if (f.where !== "none") q.radius = f.radius;
  if (f.where === "player") q.player = f.player;
  if (f.where === "pos") Object.assign(q, { world: f.world, x: f.pos[0], y: f.pos[1], z: f.pos[2] });
  return q;
}
function cpCheck(s) {
  const f = s.f;
  if (!f.users.length && f.where === "none") return "scope";
  if (f.where === "player" && !/^[A-Za-z0-9_]{1,16}$/.test(f.player)) return "player";
  if (f.users.some((u) => !/^(#[a-z_]{1,24}|[A-Za-z0-9_]{1,16})$/.test(u))) return "player";
  if (f.mode === "containers" && f.users.length > 1) return "oneUser";
  return null;
}

/* ---------- filtres (communs aux deux onglets) ---------- */
function cpFilters(s, lead) {
  const f = s.f, cont = f.mode === "containers";
  const periods = `<div class="cp-pills">${CP_PERIODS.map(([id]) => `<button type="button" class="cp-pill ${f.period === id ? "on" : ""}" data-x-act="period" data-x-arg="${id}">${t(`x.coreprotect.p.${id}`)}</button>`).join("")}
    <button type="button" class="cp-pill ${f.period === "custom" ? "on" : ""}" data-x-act="period" data-x-arg="custom">${t("x.coreprotect.p.custom")}</button>
    ${f.period === "custom" ? `<span class="cp-custom"><input class="input" type="number" name="n" min="1" max="3650" value="${esc(f.n)}">
      <select class="select input" name="unit">${Object.keys(CP_UNITS).map((u) => `<option value="${u}"${f.unit === u ? " selected" : ""}>${t(`x.coreprotect.u.${u}`)}</option>`).join("")}</select></span>` : ""}</div>`;
  const acts = `<div class="cp-pills">${["break", "place", "click", "kill"].map((a) => `<button type="button" class="cp-pill act ${!cont && f.actions.includes(a) ? "on" : ""}" style="--a:${cpAct(a)[0]}" data-x-act="act" data-x-arg="${a}">${itemIcon(cpAct(a)[1])}${cpA(a)}</button>`).join("")}
    <span class="cp-sep"></span><button type="button" class="cp-pill act ${cont ? "on" : ""}" style="--a:${CP_C}" data-x-act="mode" ${s.st.containers === false ? "disabled" : ""} title="${esc(t("x.coreprotect.contHint"))}">${itemIcon("barrel")}${t("x.coreprotect.a.containers")}</button></div>`;
  const blocks = `<div class="cp-blocks">${f.blocks.map((b) => `<button type="button" class="x-slot" style="--r:${CP_C}" data-x-act="unblock" data-x-arg="${esc(b)}" title="${esc(`${cpName(b)} · ${t("x.remove")}`)}">${itemIcon(cpIcon(b))}<i class="x-badge">×</i></button>`).join("")}
    <button type="button" class="x-slot cp-add" data-x-act="addBlock" title="${esc(t("x.coreprotect.addBlock"))}"><b>+</b></button>
    ${f.blocks.length ? "" : `<small class="dim">${t("x.coreprotect.anyBlock")}</small>`}</div>`;
  const where = [["me", t("x.coreprotect.w.me")], ["player", t("x.coreprotect.w.player")], ["pos", t("x.coreprotect.w.pos")], ["none", t("x.coreprotect.w.none")]];
  const worlds = [...new Set([f.world, ...(api.state.online || []).map((p) => p.world).filter(Boolean)])];
  const suggest = [...new Set([...(s.st.suggest || []), ...NAMES.slice(0, 6)])].slice(0, 8);
  const c2 = (html) => html.replace(/class="x-field( wide)?/, 'class="x-field cp-c2');
  const spot = f.where === "player" ? c2(X.f.player("player", t("x.coreprotect.aroundWho"), f.player, { hint: t("x.coreprotect.onlineHint") }))
    : f.where === "pos" ? `<div class="cp-c2 cp-pos">${X.f.select("world", t("x.world"), f.world, worlds.map((w) => [w, w]))}${X.f.xyz("pos", t("x.coreprotect.center"), f.pos)}${X.btn(t("x.coreprotect.here"), "here", { icon: "compass", disabled: !cpMe() })}</div>`
      : `<div class="x-field cp-c2"><span>&nbsp;</span><small>${t(f.where === "none" ? "x.coreprotect.noneHint" : "x.coreprotect.meHint")}</small></div>`;
  return `<div class="x-form cp-filters" id="cp-filters" data-x-input="filters">
    ${lead ? `<p class="cp-lead" style="grid-column:1/-1">${lead}</p>` : ""}
    ${c2(X.f.chips("users", t("x.coreprotect.users"), f.users, { player: true, hint: `${t("x.coreprotect.usersHint")} ${suggest.filter((n) => !f.users.includes(n)).map((n) => `<button type="button" class="cp-sugg" data-x-act="user" data-x-arg="${esc(n)}">${esc(n)}</button>`).join("")}` }))}
    <div class="x-field cp-c2"><span>${t("x.coreprotect.period")}</span>${periods}</div>
    ${X.f.select("where", t("x.coreprotect.where"), f.where, where)}
    ${f.where !== "none" ? X.f.num("radius", t("x.coreprotect.radius"), f.radius, { min: 1, max: 512, hint: t("x.coreprotect.radiusHint") }) : `<div class="x-field"><span>&nbsp;</span></div>`}
    <div class="x-field cp-c2"><span>${t("x.coreprotect.actions")}</span>${acts}${cont ? `<small>${t("x.coreprotect.contHint")}</small>` : ""}</div>
    ${spot}
    <div class="x-field cp-c2"><span>${t("x.coreprotect.blocks")}</span>${blocks}</div>
  </div>`;
}
/** Choisir un bloc à filtrer : vraies icônes du jeu, recherche. */
async function cpPick(s) {
  cpRead(s);
  let cur = null;
  const list = (q) => (q.trim() ? searchItems(q) : ["diamond_ore", "stone", "oak_log", "chest", "tnt", "lava", "water", "fire", "spawner", "beacon", "glass", "oak_planks", "cobblestone",
    "iron_ore", "gold_block", "diamond_block", "netherite_block", "shulker_box", "furnace", "crafting_table", "torch", "grass_block", "dirt", "sand"]).slice(0, 96);
  const grid = (q) => list(q).map((b) => `<button type="button" class="x-slot" data-cp-b="${esc(b)}" title="${esc(cpName(b))}" style="--r:${CP_C}">${itemIcon(cpIcon(b))}</button>`).join("") || `<p class="dim">${t("x.noMatch")}</p>`;
  const p = X.dialog({
    title: t("x.coreprotect.pickTitle"), lead: t("x.coreprotect.pickLead"), icon: "spyglass", color: CP_C, wide: true, ok: t("x.add"),
    body: `<div class="cp-picker" style="grid-column:1/-1"><input class="input" id="cp-pick-q" placeholder="${esc(t("x.coreprotect.pickSearch"))}" autocomplete="off" spellcheck="false">
      <div class="cp-pick-grid" id="cp-pick-grid">${grid("")}</div><input type="hidden" name="block" value=""></div>`,
    check: (v) => (v.block ? null : t("x.coreprotect.pickNone")),
  });
  const form = document.getElementById("x-dialog");
  if (form) {
    const q = form.querySelector("#cp-pick-q"), g = form.querySelector("#cp-pick-grid");
    q.addEventListener("input", () => { g.innerHTML = grid(q.value); });
    g.addEventListener("click", (e) => {
      const b = e.target.closest("[data-cp-b]"); if (!b) return;
      cur = b.dataset.cpB; form.querySelector('[name="block"]').value = cur;
      g.querySelectorAll(".x-slot").forEach((x) => x.classList.toggle("on", x === b));
    });
    g.addEventListener("dblclick", (e) => { if (e.target.closest("[data-cp-b]")) document.getElementById("x-dialog-ok").click(); });
  }
  const v = await p;
  if (!v || !v.block || s.f.blocks.includes(v.block)) return;
  s.f.blocks = [...s.f.blocks, v.block]; X.render();
}

/* ---------- onglet Recherche ---------- */
function cpSearch(s) {
  const r = s.res;
  const tools = `${X.btn(t("x.coreprotect.reset"), "reset", { icon: "bucket" })}${X.btn(t("x.coreprotect.search"), "search", { kind: "primary", icon: "spyglass" })}`;
  return `${X.card(t("x.coreprotect.filters"), cpFilters(s), { icon: "hopper", cls: "cp-fcard", tools })}
  <div class="x-split wide">
    ${X.card(r ? t("x.coreprotect.results", { n: `${fmtNum(r.rows.length)}${r.more ? "+" : ""}` }) : t("x.coreprotect.resultsIdle"), cpTable(s), { icon: "writable_book", cls: "cp-res",
      tools: r ? `${X.btn("‹", "page", { arg: "-1", disabled: !r.page })}<span class="x-pill">${t("x.coreprotect.pageN", { n: r.page + 1 })}</span>${X.btn("›", "page", { arg: "1", disabled: !r.more })}` : "" })}
    <div class="x-side cp-side">
      ${X.card(t("x.coreprotect.map"), cpMap(s), { icon: "filled_map", cls: "cp-map-card", tools: `<span class="x-pill">${t("x.coreprotect.realTerrain")}</span>` })}
      ${s.hot != null && r && r.rows[s.hot] ? cpRowCard(s, r.rows[s.hot]) : ""}
    </div>
  </div>`;
}
function cpMap(s) {
  const legend = `<div class="cp-legend">${["break", "place", "click", "kill"].map((a) => `<span><i style="--l:${cpAct(a)[0]}"></i>${cpA(a)}</span>`).join("")}</div>`;
  return `${typeof X.voxel === "function" ? X.voxel("cp", { height: 400 }) : `<canvas class="cp-flat" id="cp-flat"></canvas>`}${legend}`;
}
function cpTable(s) {
  const r = s.res;
  if (!r) return X.empty("x.coreprotect.idle", "spyglass");
  if (!r.rows.length) return X.empty("x.coreprotect.nothing", "structure_void");
  return `<div class="cp-scroll"><table class="cp-table"><thead><tr><th>${t("x.coreprotect.th.when")}</th><th>${t("x.coreprotect.th.who")}</th><th>${t("x.coreprotect.th.action")}</th>
    <th>${t("x.coreprotect.th.block")}</th><th>${t("x.coreprotect.th.where")}</th></tr></thead><tbody>${r.rows.map((row, i) => {
    const [col] = cpAct(row.action);
    return `<tr class="${s.hot === i ? "on" : ""} ${row.rolled ? "rolled" : ""}" data-x-act="row" data-x-arg="${i}" style="--a:${col}">
      <td title="${esc(new Date(row.t).toLocaleString(locale()))}"><span class="cp-ago">${ago(row.t)}</span></td>
      <td><span class="cp-user">${cpWho(row.user)}<b>${esc(row.user)}</b></span></td>
      <td><span class="cp-act" style="--a:${col}">${cpA(row.action)}</span>${row.rolled ? `<span class="cp-rb" title="${esc(t("x.coreprotect.rolledHint"))}">↺</span>` : ""}</td>
      <td><span class="cp-block">${itemIcon(cpIcon(row.block))}<b>${esc(cpName(row.block))}</b>${row.amount ? `<em>×${fmtNum(row.amount)}</em>` : ""}</span></td>
      <td><span class="mono cp-xyz">${row.x} ${row.y} ${row.z}</span><small>${esc(row.world)}</small></td></tr>`;
  }).join("")}</tbody></table></div>`;
}
function cpRowCard(s, row) {
  const [col] = cpAct(row.action);
  return `<aside class="card x-detail cp-row" style="--r:${col}">
    <div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon(cpIcon(row.block))}</div>
    <h2>${esc(cpName(row.block))}</h2><p class="x-detail-sub">${t("x.coreprotect.byAt", { who: esc(row.user), when: ago(row.t) })}</p>
    <div class="x-tags">${X.tag(cpA(row.action), row.action === "break" || row.action === "removed" ? "red" : "green")}${row.rolled ? X.tag(t("x.coreprotect.rolled"), "ether") : ""}</div>
    <div class="x-stats">${X.stat(t("x.coreprotect.th.where"), `<span class="mono">${row.x} ${row.y} ${row.z}</span>`, "compass_16")}${X.stat(t("x.world"), esc(row.world), worldIcon(row.world))}
      ${X.stat(t("x.coreprotect.th.when"), new Date(row.t).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "medium" }), "clock_00")}</div>
  </aside>`;
}
async function cpLookup(s, page) {
  cpRead(s);
  const bad = cpCheck(s); if (bad) { X.fail(cpId, bad); return; }
  s.busy = true; s.hot = null;
  const btn = document.querySelector('[data-x-act="search"]'); if (btn) btn.disabled = true;
  try { s.res = await X.get(cpId, "lookup", { ...cpQuery(s), page: Math.max(0, page), per: 50 }); s.vxArea = null; } finally { s.busy = false; }
  if (!s.res.rows.length && page === 0) toast(t("x.coreprotect.nothingToast"));
  X.render();
}

/* ---------- carte 3D : changements trouvés, rayon de la recherche ---------- */
function cpArea(s, center, pts, box) {
  if (s.vxArea) return s.vxArea;
  let b;
  if (center) b = [center.at[0] - center.radius, center.at[2] - center.radius, center.at[0] + center.radius, center.at[2] + center.radius];
  else if (box) b = [box.min[0], box.min[2], box.max[0], box.max[2]];
  else if (pts.length) b = [Math.min(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.z)), Math.max(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.z))];
  else { const me = cpMe(); const c = me ? [me.x, me.z] : [0, 0]; b = [c[0] - 32, c[1] - 32, c[0] + 32, c[1] + 32]; }
  const w = b[2] - b[0], h = b[3] - b[1], half = Math.min(512, Math.max(56, Math.max(w, h) / 2 + Math.max(16, Math.max(w, h) * .25)));
  const cx = Math.round((b[0] + b[2]) / 2), cz = Math.round((b[1] + b[3]) / 2);
  return (s.vxArea = [cx - half, cz - half, cx + half, cz + half].map(Math.round));
}
function cpAfter(s) {
  s = s || X.st[cpId];
  const tab = X.cur().tab || "search";
  if (tab === "status") return;
  const rb = tab === "rollback", data = rb ? (s.done || s.prev) : s.res;
  const center = data && data.center ? data.center : null;
  const rows = !rb && s.res ? s.res.rows : [];
  const world = center ? center.world : rows.length ? rows[0].world : data && data.area ? data.area.world : (cpMe() || {}).world || s.f.world || "world";
  const pts = rows.map((r, i) => ({ ...r, i })).filter((r) => r.world === world);
  const area = cpArea(s, center, pts, rb && data && data.area ? data.area : null);
  const seen = new Set(), markers = [];
  for (const p of pts) {
    const k = `${p.x},${p.y},${p.z}`; if (seen.has(k)) continue; seen.add(k);
    markers.push({ id: `r${p.i}`, at: [p.x, p.y, p.z], color: cpAct(p.action)[0], icon: cpIcon(p.block), label: s.hot === p.i ? `${p.user} · ${cpA(p.action)}` : "", on: s.hot === p.i });
  }
  const boxes = [];
  if (center) boxes.push({ id: "radius", min: [center.at[0] - center.radius, center.at[1] - Math.min(center.radius, 24), center.at[2] - center.radius],
    max: [center.at[0] + center.radius, center.at[1] + Math.min(center.radius, 24), center.at[2] + center.radius], color: CP_C, label: t("x.coreprotect.radiusN", { n: center.radius }) });
  if (rb && data && data.area && data.area.world === world) boxes.push({ id: "area", min: data.area.min, max: data.area.max, color: s.done ? "#4ade80" : "#f87171", label: t(s.done ? "x.coreprotect.restoredArea" : "x.coreprotect.changedArea"), on: true });
  if (typeof X.voxelDraw !== "function") { cpFlat(area, boxes, markers); return; }
  X.voxelDraw("cp", { page: cpId, world, area, boxes, markers, onPick: (id) => { if (id.startsWith("r")) { s.hot = Number(id.slice(1)); X.render(); } } })
    .then(() => { const h = s.hot != null && rows[s.hot]; if (h && h.world === world && X.voxelFocus) X.voxelFocus("cp", [h.x, h.y, h.z]); }).catch(() => {});
}
function cpFlat(area, boxes, markers) {
  const cv = document.getElementById("cp-flat"); if (!cv) return;
  const [g, w, h] = sizeCanvas(cv), k = Math.min(w / (area[2] - area[0] + 1), h / (area[3] - area[1] + 1));
  const X_ = (x) => (w - (area[2] - area[0]) * k) / 2 + (x - area[0]) * k, Z_ = (z) => (h - (area[3] - area[1]) * k) / 2 + (z - area[1]) * k;
  g.fillStyle = "#0b0910"; g.fillRect(0, 0, w, h);
  for (const b of boxes) { g.strokeStyle = b.color; g.lineWidth = 2; g.strokeRect(X_(b.min[0]), Z_(b.min[2]), (b.max[0] - b.min[0] + 1) * k, (b.max[2] - b.min[2] + 1) * k); }
  for (const m of markers) { g.fillStyle = m.color; g.fillRect(X_(m.at[0]) - 3, Z_(m.at[2]) - 3, 6, 6); }
}

/* ---------- onglet Retour arrière ---------- */
function cpRollback(s) {
  const p = s.prev, d = s.done;
  const tools = `${X.btn(t("x.coreprotect.check"), "preview", { kind: "primary", icon: "spyglass" })}`;
  return `<div class="x-split wide">
    <div class="cp-left">
      ${d ? cpDone(d) : ""}
      ${X.card(t("x.coreprotect.rbFilters"), cpFilters(s, t("x.coreprotect.rbLead")), { icon: "hopper", tools })}
      ${X.card(t("x.coreprotect.preview"), p ? cpSummary(s, p) : X.empty("x.coreprotect.previewIdle", "recovery_compass"), { icon: "recovery_compass", cls: "cp-prev" })}
    </div>
    <div class="x-side cp-side">
      ${X.card(t("x.coreprotect.map"), cpMap(s), { icon: "filled_map", cls: "cp-map-card" })}
      ${X.card(t("x.coreprotect.history"), cpHistory(s), { icon: "writable_book" })}
    </div>
  </div>`;
}
function cpSummary(s, p) {
  const acts = Object.entries(p.actions || {}).sort((a, b) => b[1] - a[1]), max = Math.max(1, ...acts.map((a) => a[1]));
  const total = p.total || 0;
  return `<div class="cp-sum">
    <div class="cp-big"><b data-count="${total}">${fmtNum(total)}${p.capped ? "+" : ""}</b><span>${t("x.coreprotect.changes")}</span>
      <small>${p.first ? t("x.coreprotect.span", { a: ago(p.first), b: ago(p.last) }) : ""}${p.rolled ? ` · ${t("x.coreprotect.alreadyRolled", { n: fmtNum(p.rolled) })}` : ""}</small></div>
    <div class="cp-bars">${acts.map(([a, n]) => `<div class="cp-bar">${itemIcon(cpAct(a)[1])}<span>${cpA(a)}</span>${X.bar(n, max, cpAct(a)[0])}<b>${fmtNum(n)}</b></div>`).join("")}</div>
  </div>
  ${(p.blocks || []).length ? `<h4 class="cp-h4">${t("x.coreprotect.topBlocks")}</h4><div class="x-inv cp-inv">${p.blocks.map(([b, n]) => X.slot({ icon: cpIcon(b), n, r: CP_C, act: "noop", title: `${cpName(b)} × ${fmtNum(n)}` })).join("")}</div>` : ""}
  ${(p.users || []).length ? `<h4 class="cp-h4">${t("x.coreprotect.topUsers")}</h4><div class="cp-people">${p.users.map(([u, n]) => `<span class="cp-person">${cpWho(u)}<b>${esc(u)}</b><em>${fmtNum(n)}</em></span>`).join("")}</div>` : ""}
  <div class="cp-go">
    ${X.btn(t("x.coreprotect.doRollback"), "rollback", { kind: "danger", icon: "recovery_compass", disabled: !total || s.f.mode === "containers" })}
    ${X.btn(t("x.coreprotect.doRestore"), "restore", { icon: "totem_of_undying", disabled: !total || s.f.mode === "containers" })}
  </div>
  <p class="cp-note">${t("x.coreprotect.rbNote")}</p>`;
}
function cpDone(d) {
  const ok = d.kind === "rollback";
  return `<section class="card x-card cp-done ${ok ? "" : "rs"}"><div class="x-card-b">
    <div class="cp-done-h">${itemIcon(ok ? "recovery_compass" : "totem_of_undying")}<div><h3>${t(ok ? "x.coreprotect.doneRollback" : "x.coreprotect.doneRestore", { n: fmtNum(d.total) })}</h3>
      <small class="mono">${esc(d.filters || "")}</small></div></div>
    ${(d.blocks || []).length ? `<div class="x-inv cp-inv">${d.blocks.map(([b, n]) => X.slot({ icon: cpIcon(b), n, r: ok ? "#4ade80" : CP_C, act: "noop", title: `${cpName(b)} × ${fmtNum(n)}` })).join("")}</div>` : ""}
  </div></section>`;
}
function cpHistory(s) {
  return X.rows(s.st.history || [], (h) => X.row({
    icon: h.kind === "rollback" ? "recovery_compass" : "totem_of_undying", r: h.kind === "rollback" ? "#f87171" : "#4ade80",
    title: t(h.kind === "rollback" ? "x.coreprotect.h.rollback" : "x.coreprotect.h.restore", { n: fmtNum(h.total) }),
    sub: `<span class="mono">${esc(h.filters || "")}</span>`, meta: `${head(h.who, "head-24")}<span class="cp-ago">${ago(h.at)}</span>`,
  }), "x.coreprotect.noHistory");
}
async function cpPreview(s) {
  cpRead(s);
  const bad = cpCheck(s); if (bad) { X.fail(cpId, bad); return; }
  if (s.f.mode === "containers") { X.fail(cpId, "containers"); return; }
  s.prev = await X.get(cpId, "count", cpQuery(s)); s.done = null; s.vxArea = null; X.render();
}
async function cpDo(s, kind) {
  cpRead(s);
  const bad = cpCheck(s); if (bad) { X.fail(cpId, bad); return; }
  const word = kind === "rollback" ? "ROLLBACK" : "RESTORE", n = s.prev ? `${fmtNum(s.prev.total)}${s.prev.capped ? "+" : ""}` : "?";
  const v = await X.dialog({
    title: t(kind === "rollback" ? "x.coreprotect.sureRollback" : "x.coreprotect.sureRestore", { n }), icon: kind === "rollback" ? "recovery_compass" : "totem_of_undying",
    lead: t(kind === "rollback" ? "x.coreprotect.sureRollbackText" : "x.coreprotect.sureRestoreText"), danger: kind === "rollback", color: kind === "rollback" ? "#ef4444" : CP_C,
    ok: t(kind === "rollback" ? "x.coreprotect.doRollback" : "x.coreprotect.doRestore"),
    body: `<p class="cp-sure" style="grid-column:1/-1"><code>${esc(cpFiltersText(s))}</code></p>${X.f.text("word", t("x.coreprotect.typeWord", { word }), "", { ph: word, wide: true, max: 16, mono: true })}`,
    check: (v) => (v.word.trim().toUpperCase() === word ? null : t("x.coreprotect.typeWrong", { word })),
  });
  if (!v) return;
  toast(t("x.coreprotect.working"));
  const out = await X.post(cpId, kind, { ...cpQuery(s), sure: true });
  const res = out && out.total != null ? out : cpDemoDone(s, kind);
  s.done = res; s.prev = null; s.vxArea = null;
  s.st.history = [res, ...(s.st.history || [])].slice(0, 30);
  toast(t(kind === "rollback" ? "x.coreprotect.doneRollback" : "x.coreprotect.doneRestore", { n: fmtNum(res.total) })); X.render();
}
function cpFiltersText(s) {
  const f = s.f, q = cpQuery(s);
  return `${f.users.length ? `u:${f.users.join(",")} ` : ""}t:${f.period === "custom" ? `${f.n}${f.unit}` : f.period}${f.where === "none" ? "" : ` r:${f.radius}${f.where === "player" ? ` @${f.player}` : f.where === "pos" ? ` @${f.world} ${f.pos.join(" ")}` : ""}`}${q.actions ? ` a:${q.actions}` : ""}${q.blocks ? ` b:${q.blocks}` : ""}`;
}

/* ---------- onglet État ---------- */
function cpStatus(s) {
  const st = s.st, db = st.database || {}, rules = st.rules || {}, logs = Object.entries(st.logging || {});
  const yes = (v) => X.tag(v ? t("x.yes") : t("x.no"), v ? "green" : "red");
  return `<div class="x-cols">
    ${X.card("CoreProtect", `<div class="x-stats">${X.stat(t("x.coreprotect.version"), esc(st.version || "?"), "spyglass")}${X.stat(t("x.coreprotect.apiV"), `v${st.api}`, "command_block")}
      ${X.stat(t("x.coreprotect.enabled"), yes(st.enabled), "redstone_torch")}${X.stat(t("x.coreprotect.contSearch"), yes(st.containers), "barrel")}</div>`, { icon: "spyglass" })}
    ${X.card(t("x.coreprotect.database"), `<div class="cp-db">${itemIcon(db.type === "mysql" ? "lodestone" : "barrel")}<div><b>${db.type === "mysql" ? "MySQL / MariaDB" : "SQLite"}</b>
        <small class="mono">${esc(db.type === "mysql" ? `${db.host || "?"} / ${db.name || "?"}` : db.file || "database.db")}</small></div></div>
      <div class="x-stats">${db.size != null ? X.stat(t("x.coreprotect.dbSize"), cpBytes(db.size), "barrel") : ""}${X.stat(t("x.coreprotect.prefix"), `<span class="mono">${esc(db.prefix || "co_")}</span>`, "name_tag")}</div>`, { icon: "barrel" })}
    ${X.card(t("x.coreprotect.rules"), `<div class="x-stats">${X.stat(t("x.coreprotect.defRadius"), fmtNum(rules["default-radius"] || 0), "compass_16")}${X.stat(t("x.coreprotect.maxRadius"), fmtNum(rules["max-radius"] || 0), "spyglass")}
      ${X.stat(t("x.coreprotect.rbItems"), yes(rules["rollback-items"]), "bundle")}${X.stat(t("x.coreprotect.rbEntities"), yes(rules["rollback-entities"]), "armor_stand")}</div>`, { icon: "oak_sign" })}
  </div>
  ${X.card(t("x.coreprotect.logged"), `<p class="dim cp-lead">${t("x.coreprotect.loggedLead")}</p><div class="cp-logs">${logs.map(([k, v]) => `<span class="cp-log ${v ? "on" : ""}">${itemIcon(CP_LOGICON[k] || "paper")}<b>${esc(k)}</b><i>${v ? "ON" : "OFF"}</i></span>`).join("")}</div>`, { icon: "writable_book" })}
  ${X.card(t("x.coreprotect.purge"), `<div class="cp-purge"><p class="dim">${t("x.coreprotect.purgeLead")}</p>
      <div class="cp-purge-row">${X.f.num("days", t("x.coreprotect.purgeDays"), 90, { min: 30, max: 3650 })}${X.btn(t("x.coreprotect.purgeGo"), "purge", { kind: "danger", icon: "lava_bucket", disabled: api.mode === "live" && !isAdmin(), title: api.mode === "live" && !isAdmin() ? t("x.err.admin") : "" })}</div></div>`, { icon: "lava_bucket", cls: "cp-purge-card" })}`;
}
async function cpPurge(s) {
  const inp = document.querySelector('.cp-purge [name="days"]'), days = Math.max(30, Math.min(3650, Number(inp && inp.value) || 90));
  const v = await X.dialog({
    title: t("x.coreprotect.purgeTitle", { n: days }), lead: `${t("x.coreprotect.purgeText", { n: days })} ${t("x.cantUndo")}`, icon: "lava_bucket", danger: true, color: "#ef4444", ok: t("x.coreprotect.purgeGo"),
    body: X.f.text("word", t("x.coreprotect.typeWord", { word: "PURGE" }), "", { ph: "PURGE", wide: true, max: 16, mono: true }),
    check: (v) => (v.word.trim().toUpperCase() === "PURGE" ? null : t("x.coreprotect.typeWrong", { word: "PURGE" })),
  });
  if (!v) return;
  await X.post(cpId, "purge", { days, sure: true });
  toast(t("x.coreprotect.purged", { n: days }));
}

/* ---------- maquette (sans plugin) ---------- */
let cpRows = null;
/** Un serveur inventé : la ville du spawn, un pillard (xXNoctisXx) passé il y a deux heures, une mine, des creepers. */
function cpDemoRows() {
  if (cpRows) return cpRows;
  const now = Date.now(), H = 3600e3, out = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const add = (user, action, block, x, y, z, ago, extra = {}) => out.push({ t: now - ago, user, action, block, x, y, z, world: "world", rolled: false, ...extra });
  for (let i = 0; i < 64; i++) add("xXNoctisXx", "break", pick(["stone_bricks", "oak_planks", "glass", "oak_log", "spruce_planks", "bricks", "chest"]), 118 + Math.floor(rnd() * 16), 64 + Math.floor(rnd() * 8), -346 + Math.floor(rnd() * 14), 2 * H + i * 41e3);
  for (let i = 0; i < 9; i++) add("xXNoctisXx", "place", pick(["lava", "tnt", "netherrack", "fire"]), 120 + Math.floor(rnd() * 12), 66 + Math.floor(rnd() * 4), -342 + Math.floor(rnd() * 10), 2 * H - i * 50e3);
  for (let i = 0; i < 70; i++) add(pick(["Lunaria", "Kryos", "Mira_"]), pick(["place", "place", "break"]), pick(["oak_planks", "stone_bricks", "torch", "glass", "lantern", "oak_log", "cobblestone"]), 96 + Math.floor(rnd() * 50), 63 + Math.floor(rnd() * 12), -372 + Math.floor(rnd() * 50), Math.floor(rnd() * 70 * H));
  for (let i = 0; i < 40; i++) add(pick(["Batoo", "Pixel42"]), "break", pick(["stone", "stone", "deepslate", "iron_ore", "coal_ore", "diamond_ore", "gravel"]), 150 + Math.floor(rnd() * 20), 12 + Math.floor(rnd() * 30), -300 + Math.floor(rnd() * 20), Math.floor(rnd() * 30 * H));
  for (let i = 0; i < 22; i++) add(pick(["Lunaria", "Elowen", "Kryos"]), "click", pick(["lever", "oak_door", "chest", "crafting_table", "furnace", "oak_trapdoor"]), 100 + Math.floor(rnd() * 40), 64 + Math.floor(rnd() * 6), -360 + Math.floor(rnd() * 40), Math.floor(rnd() * 20 * H));
  for (let i = 0; i < 8; i++) add("#creeper", "break", pick(["grass_block", "dirt", "oak_planks"]), 140 + Math.floor(rnd() * 6), 64, -330 + Math.floor(rnd() * 6), 9 * H + i * 1000);
  for (let i = 0; i < 6; i++) add(pick(["Kryos", "Mira_"]), "kill", null, 130 + Math.floor(rnd() * 30), 64, -350 + Math.floor(rnd() * 30), Math.floor(rnd() * 40 * H));
  return (cpRows = out.sort((a, b) => b.t - a.t));
}
function cpDemoFilter(q) {
  const users = q.users ? q.users.split(",").map((u) => u.toLowerCase()) : [], acts = q.actions ? q.actions.split(",") : [], blocks = q.blocks ? q.blocks.split(",") : [];
  const me = cpMe() || { x: 120, z: -340 }, c = q.where === "me" ? [me.x, me.z] : q.where === "pos" ? [Number(q.x), Number(q.z)] : q.where === "player" ? (() => { const p = (api.state.online || []).find((o) => o.name.toLowerCase() === String(q.player).toLowerCase()); return p ? [p.x, p.z] : [9e9, 9e9]; })() : null;
  const since = Date.now() - Number(q.time || 86400) * 1000, r = Number(q.radius || 10);
  return cpDemoRows().filter((row) => row.t >= since && (!users.length || users.includes(row.user.toLowerCase())) && (!acts.length || acts.includes(row.action))
    && (!blocks.length || blocks.includes(row.block)) && (!c || (Math.abs(row.x - c[0]) <= r && Math.abs(row.z - c[1]) <= r)));
}
function cpDemoCenter(q) {
  if (q.where === "none") return null;
  const me = cpMe() || { x: 120, y: 64, z: -340, world: "world" };
  const p = q.where === "pos" ? [Number(q.x), Number(q.y), Number(q.z)] : q.where === "player" ? (() => { const o = (api.state.online || []).find((x) => x.name.toLowerCase() === String(q.player).toLowerCase()) || me; return [o.x, o.y, o.z]; })() : [me.x, me.y, me.z];
  return { world: q.world || me.world || "world", at: p.map(Math.round), radius: Number(q.radius || 10) };
}
function cpDemoSummary(rows) {
  const count = (k) => { const m = {}; rows.forEach((r) => { const v = r[k]; if (v) m[v] = (m[v] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const xs = rows.map((r) => r.x), ys = rows.map((r) => r.y), zs = rows.map((r) => r.z);
  return { actions: Object.fromEntries(count("action")), blocks: count("block").slice(0, 18), users: count("user").slice(0, 10), rolled: rows.filter((r) => r.rolled).length,
    first: rows.length ? rows[rows.length - 1].t : null, last: rows.length ? rows[0].t : null, total: rows.length, capped: false,
    area: rows.length ? { world: "world", min: [Math.min(...xs), Math.min(...ys), Math.min(...zs)], max: [Math.max(...xs), Math.max(...ys), Math.max(...zs)] } : null };
}
function cpDemoDone(s, kind) {
  const q = cpQuery(s), rows = cpDemoFilter(q);
  rows.forEach((r) => { r.rolled = kind === "rollback"; });
  return { ...cpDemoSummary(rows), kind, filters: cpFiltersText(s), who: api.me.name, at: Date.now(), center: cpDemoCenter(q) };
}
function cpDemo(method, path, q) {
  if (method === "GET" && path === "status") {
    const logging = {};
    Object.keys(CP_LOGICON).forEach((k) => { logging[k] = !["natural-break", "block-movement", "liquid-tracking", "item-drops", "item-pickups", "hopper-transactions", "player-messages", "sculk-spread"].includes(k) || k === "player-messages"; });
    return { api: 10, version: "24.1", enabled: true, containers: true, suggest: ["xXNoctisXx", "Lunaria", "Kryos"],
      database: { type: "sqlite", file: "plugins/CoreProtect/database.db", size: 487_331_840, prefix: "co_" }, logging,
      rules: { "default-radius": 10, "max-radius": 100, "rollback-items": true, "rollback-entities": true, "skip-generic-data": true },
      history: [{ kind: "rollback", total: 214, filters: "u:Griefer_99 t:1d r:30", who: "Lunaria", at: Date.now() - 26 * 3600e3, blocks: [["oak_planks", 120], ["glass", 60]] }] };
  }
  if (method === "GET" && path === "lookup") {
    if (q.mode === "containers") {
      const per = Number(q.per || 50), now = Date.now();
      const rows = ["diamond", "iron_ingot", "gold_ingot", "emerald", "bread", "netherite_ingot", "enchanted_book", "diamond_sword"].flatMap((it, i) => [
        { t: now - (i * 2 + 1) * 1500e3, user: q.users || "xXNoctisXx", action: "removed", block: it, amount: [12, 32, 16, 5, 20, 2, 1, 1][i], x: 124, y: 65, z: -339, world: "world", rolled: false },
        { t: now - (i * 2 + 2) * 1500e3, user: "Lunaria", action: "added", block: it, amount: [8, 16, 8, 3, 32, 1, 1, 1][i], x: 124, y: 65, z: -339, world: "world", rolled: false }]);
      return { rows: rows.slice(0, per), more: false, page: 0, per, center: cpDemoCenter(q) };
    }
    const rows = cpDemoFilter(q), per = Number(q.per || 50), page = Number(q.page || 0);
    return { rows: rows.slice(page * per, page * per + per), more: rows.length > (page + 1) * per, page, per, center: cpDemoCenter(q) };
  }
  if (method === "GET" && path === "count") return { ...cpDemoSummary(cpDemoFilter(q)), center: cpDemoCenter(q) };
  return undefined;
}
