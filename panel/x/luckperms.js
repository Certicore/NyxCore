/* NyxCore — page LuckPerms (1.3, voir x/x.js).

   Onglet Groupes : l'échelle d'héritage (plaques reliées, du plus fort en haut au groupe de base en bas, lignée du groupe
   choisi en or), la liste par poids (préfixes avec leurs vraies couleurs, membres), et la fiche du groupe : aperçu en jeu
   du préfixe, parents, permissions (valeur, contexte, fin) avec recherche, méta ; poids, préfixe, suffixe, nom affiché.
   Onglet Joueurs : un joueur en ligne ou hors ligne, ses groupes (temporaires avec leur fin), ses permissions propres,
   « a-t-il cette permission ? » (et qui la donne). Onglet Pistes : les groupes en chaîne, promouvoir, rétrograder.
   Règle des poids (vérifiée en Java) : on ne touche qu'aux groupes plus faibles que son plus fort groupe ; permissions,
   méta libre, création, suppression et éditeur web : administrateurs du panneau seulement. API : LuckPermsPage.java. */
"use strict";

const lpId = "luckperms";
const lpEnc = encodeURIComponent;

/* ---------- texte du jeu : codes & et §, hexadécimaux (&#rrggbb, &x&r&r…, <#rrggbb>), MiniMessage ---------- */
const LP_COL = { 0: "#000000", 1: "#0000aa", 2: "#00aa00", 3: "#00aaaa", 4: "#aa0000", 5: "#aa00aa", 6: "#ffaa00", 7: "#aaaaaa",
  8: "#555555", 9: "#5555ff", a: "#55ff55", b: "#55ffff", c: "#ff5555", d: "#ff55ff", e: "#ffff55", f: "#ffffff" };
const lpShadow = (hex) => "#" + [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) >> 2).toString(16).padStart(2, "0")).join("");
function lpHexes(s) {
  return String(s ?? "").replace(/[&§]x((?:[&§][0-9a-f]){6})/gi, (m, h) => "\u0001" + h.replace(/[&§]/g, ""))
    .replace(/[&§]#([0-9a-f]{6})/gi, "\u0001$1").replace(/\{#([0-9a-f]{6})\}/gi, "\u0001$1").replace(/<#([0-9a-f]{6})>/gi, "\u0001$1");
}
/** HTML d'un texte du jeu (préfixe, nom affiché) : chaque couleur avec son ombre, gras, souligné, barré ; jamais d'italique. */
function lpMc(src, base = "#ffffff") {
  const raw = String(src ?? "");
  if (/<\/?(?:[a-z_]+|#[0-9a-f]{6})(?::[^<>]*)?>/i.test(raw.replace(/<#[0-9a-f]{6}>/gi, "")) && typeof miniToHtml === "function") {
    return `<span class="lp-mm">${miniToHtml("<white>" + raw.replace(/[&§]([0-9a-f])/gi, (m, k) => `<${LP_COL[k.toLowerCase()]}>`)).replace(/font-style:italic;/g, "")}</span>`;
  }
  const s = lpHexes(raw);
  let out = "", color = base, deco = {}, buf = "";
  const flush = () => {
    if (!buf) return;
    const st = `color:${color};text-shadow:2px 2px 0 ${lpShadow(color)}${deco.l ? ";font-weight:700" : ""}${deco.n || deco.m ? `;text-decoration:${deco.n ? "underline " : ""}${deco.m ? "line-through" : ""}` : ""}`;
    out += `<span style="${st}">${esc(buf)}</span>`; buf = "";
  };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "\u0001") { flush(); color = "#" + s.slice(i + 1, i + 7).toLowerCase(); deco = {}; i += 6; continue; }
    if ((ch === "&" || ch === "§") && i + 1 < s.length) {
      const k = s[i + 1].toLowerCase();
      if (LP_COL[k]) { flush(); color = LP_COL[k]; deco = {}; i++; continue; }
      if ("klmnor".includes(k)) { flush(); if (k === "r") { color = base; deco = {}; } else deco[k] = true; i++; continue; }
    }
    buf += ch;
  }
  flush();
  return out;
}
/** Première couleur d'un préfixe (sert de couleur de rareté au groupe). */
function lpFirstColor(src) {
  const s = lpHexes(src);
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\u0001") return "#" + s.slice(i + 1, i + 7).toLowerCase();
    if ((s[i] === "&" || s[i] === "§") && LP_COL[(s[i + 1] || "").toLowerCase()]) {
      const c = LP_COL[s[i + 1].toLowerCase()];
      if (c !== "#000000" && c !== "#555555") return c;
    }
  }
  return null;
}
/** Aperçu en jeu : « [préfixe]Pseudo[suffixe]: message », comme le chat d'un serveur. */
const lpChat = (prefix, name, suffix, msg) => `<div class="lp-chat"><span class="lp-chat-l">${lpMc(`${prefix || ""}${name}${suffix || ""}&7: &f${msg || t("x.luckperms.chatMsg")}`)}</span></div>`;

/* ---------- données ---------- */
const lpGroups = (s) => (s.ov && s.ov.groups) || [];
const lpG = (s, n) => lpGroups(s).find((g) => g.name === n) || null;
const LP_TIERS = [["golden_helmet", "#f5c74b"], ["diamond_helmet", "#dd6cf2"], ["iron_helmet", "#3fa7ff"], ["turtle_helmet", "#54d35c"],
  ["chainmail_helmet", "#9aa3ad"], ["leather_helmet", "#a0785a"]];
/** Casque selon le rang du groupe parmi tous (netherite pour le plus fort, cuir pour le plus faible). */
function lpTier(s, g) {
  const list = lpGroups(s), i = Math.max(0, list.findIndex((x) => x.name === (g && g.name)));
  const k = list.length > 1 ? Math.round((i / (list.length - 1)) * (LP_TIERS.length - 1)) : 0;
  return LP_TIERS[Math.min(LP_TIERS.length - 1, k)];
}
const lpColor = (s, g) => (g && lpFirstColor(g.prefix || g.display)) || lpTier(s, g)[1];
const lpIcon = (s, name) => lpTier(s, lpG(s, name) || { name })[0];
const lpCtx = (ctx) => (ctx || []).map(([k, v]) => X.tag(`${esc(k)}=${esc(v)}`, k === "world" ? "green" : "blue")).join("");
function lpLeft(ms) {
  let left = Math.max(0, Math.round((ms - Date.now()) / 60000));
  const d = Math.floor(left / 1440), h = Math.floor((left % 1440) / 60), m = left % 60;
  const u = (k) => t(`x.luckperms.u.${k}`);
  return d ? `${d}${u("d")} ${h}${u("h")}` : h ? `${h}${u("h")} ${m}${u("m")}` : `${Math.max(1, m)}${u("m")}`;
}
const lpExpiry = (n) => (n.expiry ? X.tag(`${itemIcon("clock", "lp-ti")}${t("x.luckperms.left", { t: lpLeft(n.expiry) })}`, "gold") : "");
const lpMine = (s) => (s.ov.mine == null ? t("x.luckperms.mineAll") : t("x.luckperms.mineN", { n: fmtNum(s.ov.mine) }));
const lpWorlds = (s) => [["", t("x.luckperms.everywhere")], ...(s.ov.worlds || []).map((w) => [w, w])];

async function lpOpenGroup(s, name, force) {
  s.sel = name; s.nq = "";
  if (!force) s.failed = null;
  if (!force && s.det[name]) { X.render(); return; }
  if (!force) X.render();
  try { s.det[name] = await X.get(lpId, `group/${lpEnc(name)}`); } catch (er) { s.failed = name; X.fail(lpId, er); }
  X.render();
}
/** Après une écriture : la fiche renvoyée par le plugin remplace l'ancienne, et la liste est relue (parents, poids…). */
async function lpAfterGroup(s, out) {
  if (out && out.name) s.det[out.name] = out;
  const ov = await X.get(lpId, "overview"); s.ov = ov;
  if (!lpG(s, s.sel)) s.sel = (ov.groups[0] || {}).name || null;
  if (s.sel && !s.det[s.sel]) s.det[s.sel] = await X.get(lpId, `group/${lpEnc(s.sel)}`);
  X.render();
}

X.def(lpId, {
  name: "LuckPerms", color: "#14b8a6", icon: "name_tag", photo: "nyx-acces",
  async load(s) {
    s.ov = await X.get(lpId, "overview");
    s.det = {}; s.q = s.q || ""; s.nq = "";
    if (!s.sel || !lpG(s, s.sel)) s.sel = (s.ov.groups[0] || {}).name || null;
    if (s.sel) s.det[s.sel] = await X.get(lpId, `group/${lpEnc(s.sel)}`);
  },
  kpis: (s) => [["name_tag", lpGroups(s).length, t("x.luckperms.kpi.groups")],
    ["rail", s.ov.tracks.length, t("x.luckperms.kpi.tracks")],
    ["totem_of_undying", s.ov.users == null ? "—" : s.ov.users, t("x.luckperms.kpi.users")],
    ["writable_book", lpGroups(s).reduce((n, g) => n + (g.perms || 0), 0), t("x.luckperms.kpi.perms")]],
  tabs: [
    { id: "groups", icon: "name_tag", label: "x.luckperms.tab.groups", count: (s) => lpGroups(s).length, render: lpGroupsTab, after: lpTreeLinks },
    { id: "players", icon: "armor_stand", label: "x.luckperms.tab.players", render: lpPlayersTab },
    { id: "tracks", icon: "rail", label: "x.luckperms.tab.tracks", count: (s) => s.ov.tracks.length, render: lpTracksTab },
  ],
  actions: {
    select: (el, s) => lpOpenGroup(s, el.dataset.xArg),
    create: (el, s) => lpCreate(s),
    meta: (el, s) => lpMetaDialog(s, lpG(s, s.sel)),
    delete: async (el, s) => {
      const g = lpG(s, s.sel); if (!g) return;
      if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(g.name) }), text: t("x.luckperms.deleteText") })) return;
      await X.post(lpId, `group/${lpEnc(g.name)}/delete`);
      delete s.det[g.name]; s.sel = null;
      toast(t("x.luckperms.deleted", { g: g.name })); await lpAfterGroup(s);
    },
    node: (el, s) => lpNodeDialog(s, el.dataset.xArg === "user" ? "user" : "group"),
    unnode: async (el, s) => {
      const owner = el.dataset.owner, key = el.dataset.xArg, ctx = JSON.parse(el.dataset.ctx || "[]");
      const body = { op: "remove", key, ...lpCtxBody(ctx) };
      if (owner === "user") { s.user = await X.post(lpId, `user/${lpEnc(s.user.name)}/node`, body) || s.user; X.render(); }
      else await lpAfterGroup(s, await X.post(lpId, `group/${lpEnc(s.sel)}/node`, body));
      toast(t("x.luckperms.permRemoved", { p: key }));
    },
    parent: (el, s) => lpParentDialog(s, lpG(s, s.sel)),
    unparent: async (el, s) => {
      const ctx = JSON.parse(el.dataset.ctx || "[]");
      await lpAfterGroup(s, await X.post(lpId, `group/${lpEnc(s.sel)}/parent`, { op: "remove", group: el.dataset.xArg, ...lpCtxBody(ctx) }));
      toast(t("x.luckperms.parentRemoved", { p: el.dataset.xArg, g: s.sel }));
    },
    metakey: (el, s) => lpMetaKeyDialog(s, el.dataset.xArg || ""),
    unmetakey: async (el, s) => {
      await lpAfterGroup(s, await X.post(lpId, `group/${lpEnc(s.sel)}/metakey`, { op: "unset", key: el.dataset.xArg }));
      toast(t("x.saved"));
    },
    editor: (el, s) => lpEditor(s),
    // joueurs
    find: (el, s) => lpFind(s, el.dataset.xArg || (document.getElementById("lp-find") || {}).value || ""),
    addgroup: (el, s) => lpUserGroupDialog(s),
    ungroup: async (el, s) => {
      const ctx = JSON.parse(el.dataset.ctx || "[]");
      s.user = await X.post(lpId, `user/${lpEnc(s.user.name)}/group`, { op: "remove", group: el.dataset.xArg, ...lpCtxBody(ctx) }) || s.user;
      toast(t("x.luckperms.groupRemoved", { g: el.dataset.xArg, p: s.user.name })); X.render();
    },
    check: (el, s) => lpCheck(s),
    gotogroup: (el, s) => { location.hash = X.href(lpId, "groups"); lpOpenGroup(s, el.dataset.xArg); },
    // pistes
    promote: (el, s) => lpMove(s, el.dataset.xArg, true),
    demote: (el, s) => lpMove(s, el.dataset.xArg, false),
    tview: (el, s) => lpTrackView(s, el.dataset.xArg || (document.getElementById("lp-tp") || {}).value || ""),
  },
  inputs: {
    gsearch: (v, el, s) => { s.q = v.trim().toLowerCase(); X.swap("lp-groups", lpGroupRows(s)); },
    nsearch: (v, el, s) => {
      s.nq = v.trim().toLowerCase();
      const d = s.det[s.sel]; if (d) X.swap("lp-nodes", lpNodeRows(s, (d.list || []).filter(lpIsPerm), "group", s.nq));
    },
    unsearch: (v, el, s) => { s.unq = v.trim().toLowerCase(); if (s.user) X.swap("lp-unodes", lpNodeRows(s, s.user.list || [], "user", s.unq)); },
  },
  demo: lpDemo,
});

/* ---------- onglet Groupes ---------- */
function lpGroupsTab(s) {
  const g = lpG(s, s.sel), full = s.ov.full;
  if (g && !s.det[g.name] && s.fetching !== g.name && s.failed !== g.name) { // fiche pas encore lue (après une relecture de la liste)
    s.fetching = g.name;
    setTimeout(() => lpOpenGroup(s, g.name, true).finally(() => { s.fetching = null; }), 0);
  }
  const tools = `${X.search("gsearch", s.q, t("x.luckperms.searchGroup"))}
    ${full ? X.btn(t("x.luckperms.editor"), "editor", { icon: "writable_book" }) : ""}
    ${X.btn(t("x.luckperms.newGroup"), "create", { kind: "primary", icon: "name_tag", disabled: !full, title: full ? "" : t("x.err.admin") })}`;
  return `<div class="lp-top"><div class="lp-rule">${itemIcon(full ? "nether_star" : "iron_bars")}<span><b>${lpMine(s)}</b><small>${t(full ? "x.luckperms.ruleFull" : "x.luckperms.ruleWeight")}</small></span></div>
    <div class="lp-tools">${tools}</div></div>
  <div class="x-split wide">
    <div class="lp-left">
      ${X.card(t("x.luckperms.tree"), lpTree(s), { icon: "lead", cls: "lp-tree-card",
        tools: `<span class="lp-leg"><i class="gold"></i>${t("x.luckperms.legLine")}</span><span class="lp-leg"><i class="dash"></i>${t("x.luckperms.legCtx")}</span>` })}
      ${X.card(t("x.luckperms.byWeight"), lpGroupRows(s), { icon: "anvil", part: "lp-groups" })}
    </div>
    ${g ? lpGroupDetail(s, g, s.det[g.name]) : `<aside class="card x-detail">${X.empty("x.luckperms.noGroup", "name_tag")}</aside>`}
  </div>`;
}

/** Échelle d'héritage : un rang par niveau (le groupe de base en bas), chaque groupe relié à ses parents. */
function lpLayers(s) {
  const map = new Map(lpGroups(s).map((g) => [g.name, g])), memo = {}, seen = new Set();
  const depth = (n) => {
    if (memo[n] != null) return memo[n];
    if (seen.has(n)) return 0; // boucle d'héritage : on coupe
    seen.add(n);
    const ps = ((map.get(n) || {}).parents || []).map((p) => p.name).filter((p) => map.has(p));
    seen.delete(n);
    return (memo[n] = ps.length ? 1 + Math.max(...ps.map(depth)) : 0);
  };
  lpGroups(s).forEach((g) => depth(g.name));
  const rows = [];
  for (const g of lpGroups(s)) (rows[memo[g.name]] = rows[memo[g.name]] || []).push(g);
  // ordre dans chaque rang : sous ses parents (barycentre), puis par poids
  const pos = {};
  rows.forEach((row, d) => {
    if (!row) return;
    if (d) row.sort((a, b) => lpBary(a, pos) - lpBary(b, pos) || b.weight - a.weight);
    else row.sort((a, b) => b.weight - a.weight);
    row.forEach((g, i) => { pos[g.name] = (i + .5) / row.length; });
  });
  return rows.filter(Boolean);
}
function lpBary(g, pos) { const v = (g.parents || []).map((p) => pos[p.name]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : .5; }
/** Lignée du groupe choisi : lui, ses ancêtres (or) ; ses héritiers (lilas). */
function lpLineage(s) {
  const map = new Map(lpGroups(s).map((g) => [g.name, g])), up = new Set(), down = new Set();
  const climb = (n) => { if (up.has(n)) return; up.add(n); ((map.get(n) || {}).parents || []).forEach((p) => climb(p.name)); };
  if (s.sel) climb(s.sel);
  const fall = (n) => lpGroups(s).forEach((g) => { if (!down.has(g.name) && (g.parents || []).some((p) => p.name === n)) { down.add(g.name); fall(g.name); } });
  if (s.sel) fall(s.sel);
  return { up, down };
}
function lpTree(s) {
  const rows = lpLayers(s), { up, down } = lpLineage(s);
  if (!rows.length) return X.empty("x.luckperms.noGroup", "name_tag");
  return `<div class="lp-tree" id="lp-tree"><svg class="lp-links" id="lp-links" aria-hidden="true"></svg>
    ${[...rows].reverse().map((row) => `<div class="lp-rank">${row.map((g) => lpPlate(s, g, { cls: g.name === s.sel ? "on" : up.has(g.name) ? "up" : down.has(g.name) ? "down" : "" })).join("")}</div>`).join("")}</div>`;
}
function lpPlate(s, g, { cls = "", act = "select", here = "" } = {}) {
  const [icon] = lpTier(s, g);
  return `<button class="lp-plate ${cls} ${g.editable ? "" : "locked"}" data-x-act="${act}" data-x-arg="${esc(g.name)}" data-node="${esc(g.name)}" style="--r:${lpColor(s, g)}" title="${esc(g.name)}">
    ${here}<span class="lp-plate-ic">${itemIcon(icon)}</span>
    <span class="lp-plate-txt"><b>${g.prefix ? lpMc(g.prefix.trim()) : `<span class="lp-plain">${esc(g.display || g.name)}</span>`}</b><small>${esc(g.name)} · ${fmtNum(g.weight)}</small></span>
    ${g.members != null ? `<i class="lp-plate-n">${fmtNum(g.members)}</i>` : ""}</button>`;
}
/** Traits entre les plaques (après le rendu : positions réelles). */
function lpTreeLinks(s) {
  s = s || X.st[lpId];
  const box = document.getElementById("lp-tree"), svg = document.getElementById("lp-links");
  if (!box || !svg) return;
  const b = box.getBoundingClientRect(), W = box.scrollWidth, H = box.scrollHeight;
  svg.setAttribute("width", W); svg.setAttribute("height", H); svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const at = (n) => box.querySelector(`.lp-plate[data-node="${CSS.escape(n)}"]`);
  const { up } = lpLineage(s);
  let paths = "";
  for (const g of lpGroups(s)) {
    const c = at(g.name); if (!c) continue;
    const r1 = c.getBoundingClientRect();
    for (const p of g.parents || []) {
      const e = at(p.name); if (!e) continue;
      const r2 = e.getBoundingClientRect();
      const x1 = Math.round(r1.left + r1.width / 2 - b.left + box.scrollLeft), y1 = Math.round(r1.bottom - b.top + box.scrollTop);
      const x2 = Math.round(r2.left + r2.width / 2 - b.left + box.scrollLeft), y2 = Math.round(r2.top - b.top + box.scrollTop);
      const ym = Math.round(y1 + (y2 - y1) / 2);
      const hot = up.has(g.name) && up.has(p.name), soft = (p.ctx || []).length || p.expiry;
      paths += `<path class="${hot ? "hot" : ""} ${soft ? "soft" : ""}" d="M${x1} ${y1}V${ym}H${x2}V${y2}"/><rect class="${hot ? "hot" : ""}" x="${x2 - 3}" y="${y2 - 6}" width="6" height="6"/>`;
    }
  }
  svg.innerHTML = paths;
}
function lpGroupRows(s) {
  const list = lpGroups(s).filter((g) => !s.q || g.name.includes(s.q) || (g.display || "").toLowerCase().includes(s.q));
  return X.rows(list, (g) => X.row({
    icon: lpTier(s, g)[0], act: "select", arg: g.name, on: g.name === s.sel, r: lpColor(s, g),
    title: `${g.prefix ? `<span class="lp-rowpre">${lpMc(g.prefix.trim())}</span>` : ""}<span>${esc(g.name)}</span>`,
    sub: `${t("x.luckperms.weightN", { n: fmtNum(g.weight) })} · ${t("x.luckperms.permsN", { n: fmtNum(g.perms) })}${(g.parents || []).length ? ` · ${t("x.luckperms.inheritsShort", { g: esc(g.parents.map((p) => p.name).join(", ")) })}` : ""}`,
    meta: `${g.members != null ? X.tag(`${fmtNum(g.members)} ${t("x.luckperms.membersShort")}`, "ether") : ""}${g.editable ? "" : X.tag(t("x.luckperms.locked"), "red")}`,
  }), s.q ? "x.noMatch" : "x.luckperms.noGroup");
}
const lpIsPerm = (n) => n.type === "permission" || n.type === "regex";
function lpNodeRows(s, list, owner, q) {
  const full = s.ov.full, shown = q ? list.filter((n) => n.key.toLowerCase().includes(q)) : list;
  if (!shown.length) return `<p class="dim lp-none">${t(q ? "x.noMatch" : "x.luckperms.noPerms")}</p>`;
  const kind = (n) => (lpIsPerm(n) ? "" : X.tag(t(`x.luckperms.type.${n.type}`), "ether"));
  return `<div class="lp-nodes">${shown.slice(0, 300).map((n) => `<div class="lp-node ${n.value ? "yes" : "no"}">
      <i class="lp-v">${n.value ? t("x.luckperms.true") : t("x.luckperms.false")}</i>
      <span class="lp-key" title="${esc(n.key)}">${esc(n.key)}</span>
      <span class="lp-node-tags">${kind(n)}${lpCtx(n.ctx)}${lpExpiry(n)}</span>
      ${full ? `<button class="lp-ic del" data-x-act="unnode" data-x-arg="${esc(n.key)}" data-owner="${owner}" data-ctx="${esc(JSON.stringify(n.ctx || []))}" title="${esc(t("x.remove"))}">×</button>` : ""}
    </div>`).join("")}${shown.length > 300 ? `<p class="dim lp-none">+${fmtNum(shown.length - 300)}</p>` : ""}</div>`;
}
function lpGroupDetail(s, g, d) {
  if (!d) return `<aside class="card x-detail">${s.failed === g.name ? X.empty("x.err.missing", "barrier") : X.loading()}</aside>`;
  const [icon] = lpTier(s, g), full = s.ov.full, can = g.editable;
  const list = d.list || [], perms = list.filter(lpIsPerm), metas = list.filter((n) => n.type === "meta");
  const parents = list.filter((n) => n.type === "group"), temp = list.filter((n) => n.expiry).length;
  const chip = (n) => `<span class="lp-pchip" style="--r:${lpColor(s, lpG(s, n.group))}">${itemIcon(lpIcon(s, n.group))}
      <b data-x-act="select" data-x-arg="${esc(n.group)}">${esc(n.group)}</b>${lpCtx(n.ctx)}${lpExpiry(n)}
      ${can ? `<button class="lp-ic del" data-x-act="unparent" data-x-arg="${esc(n.group)}" data-ctx="${esc(JSON.stringify(n.ctx || []))}" title="${esc(t("x.remove"))}">×</button>` : ""}</span>`;
  const heads = (d.sample || []).length ? `<div class="lp-heads">${d.sample.slice(0, 14).map((n) => `<span class="lp-head" title="${esc(n)}" data-x-act="find" data-x-arg="${esc(n)}">${head(n, "head-24")}</span>`).join("")}
      ${(d.members || 0) > 14 ? X.tag(`+${fmtNum(d.members - 14)}`) : ""}</div>` : `<p class="dim lp-none">${t("x.luckperms.noMembers")}</p>`;
  const line = (label, v) => `<div class="lp-mline"><span>${label}</span>${v ? `<b>${lpMc(v)}</b><code>${esc(v)}</code>` : `<span class="dim">${t("x.none")}</span>`}</div>`;
  return X.detail({
    icon, r: lpColor(s, g), title: g.name,
    sub: `${g.display ? `${lpMc(g.display)} · ` : ""}${t("x.luckperms.weightN", { n: fmtNum(g.weight) })}`,
    tags: [can ? X.tag(t("x.luckperms.canEdit"), "green") : X.tag(t("x.luckperms.locked"), "red"), g.name === "default" ? X.tag(t("x.luckperms.base"), "gold") : ""].filter(Boolean),
    stats: [[t("x.luckperms.weight"), fmtNum(g.weight), "anvil"], [t("x.luckperms.members"), d.members == null ? "—" : fmtNum(d.members), "totem_of_undying"],
      [t("x.luckperms.perms"), fmtNum(perms.length), "writable_book"], [t("x.luckperms.parents"), fmtNum(parents.length), "lead"],
      [t("x.luckperms.temporary"), fmtNum(temp), "clock"]],
    body: `<div class="lp-sec"><h4>${t("x.luckperms.preview")}</h4>${lpChat(g.prefix, "Hugo", g.suffix)}
        ${line(t("x.luckperms.prefix"), g.prefix)}${line(t("x.luckperms.suffix"), g.suffix)}${line(t("x.luckperms.display"), g.display)}</div>
      <div class="lp-sec"><h4>${t("x.luckperms.parents")} <em>${parents.length}</em></h4>
        ${parents.length ? `<div class="lp-pchips">${parents.map(chip).join("")}</div>` : `<p class="dim lp-none">${t("x.luckperms.noParents")}</p>`}
        ${(d.inherits || []).length > parents.length ? `<p class="lp-also">${t("x.luckperms.alsoFrom", { g: esc(d.inherits.filter((x) => !parents.some((p) => p.group === x)).join(", ")) })}</p>` : ""}
        ${(d.children || []).length ? `<p class="lp-also">${t("x.luckperms.children", { g: esc(d.children.join(", ")) })}</p>` : ""}
        ${can ? `<button class="btn ghost lp-small" data-x-act="parent">${itemIcon("lead", "x-bi")}${t("x.luckperms.addParent")}</button>` : ""}</div>
      <div class="lp-sec"><h4>${t("x.luckperms.perms")} <em>${perms.length}</em></h4>
        <input class="input lp-nsearch" data-x-input="nsearch" value="${esc(s.nq || "")}" placeholder="${esc(t("x.luckperms.searchPerm"))}" autocomplete="off" spellcheck="false">
        <div data-x-part="lp-nodes">${lpNodeRows(s, perms, "group", s.nq)}</div>
        ${full ? `<button class="btn ghost lp-small" data-x-act="node" data-x-arg="group">${itemIcon("writable_book", "x-bi")}${t("x.luckperms.addPerm")}</button>` : `<p class="lp-note">${itemIcon("iron_bars", "lp-ti")}${t("x.luckperms.permsAdmin")}</p>`}</div>
      <div class="lp-sec"><h4>${t("x.luckperms.meta")} <em>${metas.length}</em></h4>
        ${metas.length ? `<div class="lp-metas">${metas.map((n) => `<div class="lp-meta"><code>${esc(n.mkey)}</code><span>${esc(n.mvalue)}</span>${lpCtx(n.ctx)}
          ${full ? `<button class="lp-ic" data-x-act="metakey" data-x-arg="${esc(n.mkey)}" title="${esc(t("x.edit"))}">✎</button><button class="lp-ic del" data-x-act="unmetakey" data-x-arg="${esc(n.mkey)}" title="${esc(t("x.remove"))}">×</button>` : ""}</div>`).join("")}</div>`
          : `<p class="dim lp-none">${t("x.luckperms.noMeta")}</p>`}
        ${full ? `<button class="btn ghost lp-small" data-x-act="metakey">${itemIcon("oak_sign", "x-bi")}${t("x.luckperms.addMeta")}</button>` : ""}</div>
      <div class="lp-sec"><h4>${t("x.luckperms.members")} <em>${d.members == null ? "?" : fmtNum(d.members)}</em></h4>${heads}</div>`,
    actions: `${X.btn(t("x.luckperms.editMeta"), "meta", { icon: "anvil", disabled: !can, title: can ? "" : t("x.err.weight") })}
      ${full ? X.btn(t("x.delete"), "delete", { kind: "danger", icon: "tnt", disabled: g.name === "default", title: g.name === "default" ? t("x.luckperms.err.default") : "" }) : ""}`,
  });
}

/* ---------- fenêtres (groupes) ---------- */
const lpCtxBody = (ctx) => ({ server: ((ctx || []).find((c) => c[0] === "server") || [])[1] || "", world: ((ctx || []).find((c) => c[0] === "world") || [])[1] || "" });
const lpDurFields = () => `${X.f.num("dur", t("x.luckperms.duration"), 0, { min: 0, max: 100000 })}
  ${X.f.select("unit", t("x.luckperms.unit"), "0", [["0", t("x.luckperms.forever")], ["60", t("x.luckperms.minutes")], ["3600", t("x.luckperms.hours")], ["86400", t("x.luckperms.days")]])}`;
const lpSecs = (v) => (Number(v.unit) > 0 ? Math.max(0, Math.round(Number(v.dur) || 0)) * Number(v.unit) : 0);
const lpDurCheck = (v) => (Number(v.unit) > 0 && !(Number(v.dur) > 0) ? t("x.luckperms.durHint") : null);
/** Aperçu en direct du préfixe dans une fenêtre (champs prefix, suffix, display). */
function lpLivePreview(name) {
  const form = document.getElementById("x-dialog"), box = form && form.querySelector(".lp-dprev");
  if (!form || !box) return;
  const draw = () => { const v = X.vals(form); box.innerHTML = lpChat(v.prefix, name || v.name || "Hugo", v.suffix); };
  form.addEventListener("input", draw); draw();
}
async function lpCreate(s) {
  const p = X.dialog({
    title: t("x.luckperms.newTitle"), lead: t("x.luckperms.newLead"), icon: "name_tag", color: "#14b8a6", wide: true, ok: t("x.create"),
    body: `${X.f.text("name", t("x.luckperms.groupName"), "", { ph: "vip", hint: t("x.luckperms.groupHint"), max: 36, mono: true })}
      ${X.f.num("weight", t("x.luckperms.weight"), 10, { min: -1000000, max: 1000000, hint: t("x.luckperms.weightHint") })}
      ${X.f.text("prefix", t("x.luckperms.prefix"), "&a[VIP] ", { colors: "legacy", ph: "&a[VIP] ", hint: t("x.luckperms.colorHint"), max: 128, mono: true })}
      ${X.f.text("display", t("x.luckperms.display"), "", { ph: "VIP", max: 64 })}
      <div class="x-field wide"><span>${t("x.luckperms.preview")}</span><div class="lp-dprev"></div></div>`,
    check: (v) => (!/^[a-z0-9_\-]{1,36}$/.test(v.name) ? t("x.luckperms.groupHint") : lpG(s, v.name) ? t("x.err.exists") : null),
  });
  lpLivePreview();
  const v = await p; if (!v) return;
  await X.post(lpId, "group/create", { name: v.name, weight: v.weight, prefix: v.prefix, display: v.display });
  toast(t("x.luckperms.created", { g: v.name }));
  s.sel = v.name; delete s.det[v.name];
  const ov = await X.get(lpId, "overview"); s.ov = ov;
  await lpOpenGroup(s, v.name, true);
}
async function lpMetaDialog(s, g) {
  if (!g) return;
  const p = X.dialog({
    title: t("x.luckperms.metaTitle", { g: esc(g.name) }), lead: t("x.luckperms.metaLead"), icon: "anvil", color: "#14b8a6", wide: true,
    body: `${X.f.num("weight", t("x.luckperms.weight"), g.weight, { min: -1000000, max: 1000000, hint: s.ov.mine == null ? t("x.luckperms.weightHint") : t("x.luckperms.weightBelow", { n: fmtNum(s.ov.mine) }) })}
      ${X.f.text("display", t("x.luckperms.display"), g.display || "", { ph: g.name, max: 64 })}
      ${X.f.text("prefix", t("x.luckperms.prefix"), g.prefix || "", { colors: "legacy", ph: "&a[VIP] ", hint: t("x.luckperms.colorHint"), max: 128, mono: true })}
      ${X.f.text("suffix", t("x.luckperms.suffix"), g.suffix || "", { colors: "legacy", ph: " &7✦", max: 128, mono: true })}
      <div class="x-field wide"><span>${t("x.luckperms.preview")}</span><div class="lp-dprev"></div></div>`,
    check: (v) => (s.ov.mine != null && Number(v.weight) >= s.ov.mine ? t("x.err.weight") : null),
  });
  lpLivePreview();
  const v = await p; if (!v) return;
  const body = {};
  if (Number(v.weight) !== g.weight) body.weight = v.weight;
  for (const k of ["display", "prefix", "suffix"]) if ((v[k] || "") !== (g[k] || "")) body[k] = v[k];
  if (!Object.keys(body).length) return;
  await lpAfterGroup(s, await X.post(lpId, `group/${lpEnc(g.name)}/meta`, body));
  toast(t("x.saved"));
}
async function lpParentDialog(s, g) {
  if (!g) return;
  const have = new Set((g.parents || []).map((p) => p.name));
  const opts = lpGroups(s).filter((x) => x.editable && x.name !== g.name && !have.has(x.name)).map((x) => [x.name, `${x.name} (${x.weight})`]);
  if (!opts.length) { toast(t("x.luckperms.noParentChoice"), true); return; }
  const v = await X.dialog({
    title: t("x.luckperms.parentTitle", { g: esc(g.name) }), lead: t("x.luckperms.parentLead"), icon: "lead", color: "#14b8a6",
    body: `${X.f.select("group", t("x.luckperms.parent"), opts[0][0], opts, { wide: true })}
      ${X.f.select("world", t("x.world"), "", lpWorlds(s))}${X.f.text("server", t("x.luckperms.server"), "", { ph: "global", max: 64 })}
      ${lpDurFields()}`,
    check: lpDurCheck,
  });
  if (!v) return;
  await lpAfterGroup(s, await X.post(lpId, `group/${lpEnc(g.name)}/parent`, { op: "add", group: v.group, world: v.world, server: v.server, seconds: lpSecs(v) }));
  toast(t("x.luckperms.parentAdded", { p: v.group, g: g.name }));
}
const LP_SUGGEST = ["essentials.fly", "essentials.home", "essentials.sethome.multiple.vip", "essentials.kit.vip", "essentials.tpa", "worldedit.*",
  "minecraft.command.gamemode", "nyxcore.panel", "nyxcore.panel.players", "luckperms.user.info", "coreprotect.inspect", "multiverse.teleport.self.*", "*"];
async function lpNodeDialog(s, owner) {
  const target = owner === "user" ? s.user && s.user.name : s.sel;
  if (!target) return;
  const v = await X.dialog({
    title: t("x.luckperms.permTitle", { g: esc(target) }), lead: t("x.luckperms.permLead"), icon: "writable_book", color: "#14b8a6", wide: true, ok: t("x.add"),
    body: `${X.f.wrap(t("x.luckperms.permission"), `<input class="input mono" name="key" list="lp-suggest" maxlength="200" placeholder="essentials.fly" autocomplete="off" spellcheck="false">
        <datalist id="lp-suggest">${LP_SUGGEST.map((p) => `<option value="${esc(p)}">`).join("")}</datalist>`, t("x.luckperms.permHint"), true)}
      ${X.f.select("value", t("x.luckperms.value"), "true", [["true", t("x.luckperms.true")], ["false", t("x.luckperms.false")]])}
      ${X.f.select("world", t("x.world"), "", lpWorlds(s))}
      ${X.f.text("server", t("x.luckperms.server"), "", { ph: "global", max: 64 })}
      <span></span>${lpDurFields()}`,
    check: (v) => (!v.key || /\s/.test(v.key) ? t("x.luckperms.err.perm") : lpDurCheck(v)),
  });
  if (!v) return;
  const body = { op: "add", key: v.key, value: v.value === "true", world: v.world, server: v.server, seconds: lpSecs(v) };
  if (owner === "user") { s.user = await X.post(lpId, `user/${lpEnc(target)}/node`, body) || s.user; X.render(); }
  else await lpAfterGroup(s, await X.post(lpId, `group/${lpEnc(target)}/node`, body));
  toast(t("x.luckperms.permAdded", { p: v.key, g: target }));
}
async function lpMetaKeyDialog(s, key) {
  const d = s.det[s.sel] || {}, old = (d.list || []).find((n) => n.type === "meta" && n.mkey === key);
  const v = await X.dialog({
    title: t("x.luckperms.metaKeyTitle", { g: esc(s.sel) }), lead: t("x.luckperms.metaKeyLead"), icon: "oak_sign", color: "#14b8a6",
    body: `${X.f.text("key", t("x.luckperms.metaKey"), key, { ph: "max-homes", max: 64, mono: true })}${X.f.text("value", t("x.luckperms.value"), old ? old.mvalue : "", { ph: "5", max: 256 })}`,
    check: (v) => (!/^[A-Za-z0-9_.\-]{1,64}$/.test(v.key) ? t("x.err.name") : null),
  });
  if (!v) return;
  await lpAfterGroup(s, await X.post(lpId, `group/${lpEnc(s.sel)}/metakey`, { op: "set", key: v.key, value: v.value }));
  toast(t("x.saved"));
}
async function lpEditor(s) {
  toast(t("x.luckperms.editorWait"));
  const r = await X.post(lpId, "editor");
  const url = r && r.url;
  if (!url) return;
  const v = await X.dialog({
    title: t("x.luckperms.editorTitle"), lead: t("x.luckperms.editorLead"), icon: "writable_book", color: "#14b8a6", ok: t("x.luckperms.apply"),
    body: `<div class="x-field wide"><span>${t("x.luckperms.editorLink")}</span><a class="btn primary lp-elink" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${itemIcon("writable_book", "x-bi")}${esc(url.replace(/^https:\/\//, ""))}</a></div>
      ${X.f.text("code", t("x.luckperms.applyCode"), "", { ph: "aB3dE6fG9h", hint: t("x.luckperms.applyHint"), max: 32, mono: true, wide: true })}`,
    check: (v) => (v.code && !/^[A-Za-z0-9]{4,32}$/.test(v.code) ? t("x.luckperms.err.code") : null),
  });
  if (!v || !v.code) return;
  await X.post(lpId, "editor/apply", { code: v.code });
  toast(t("x.luckperms.applied"));
  setTimeout(() => X.reload(lpId), 1500);
}

/* ---------- onglet Joueurs ---------- */
async function lpFind(s, name) {
  name = String(name || "").trim();
  if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) { toast(t("x.err.player"), true); return; }
  s.uname = name; s.ubusy = true; s.chk = null; s.unq = "";
  if (!location.hash.startsWith(X.href(lpId, "players"))) location.hash = X.href(lpId, "players");
  X.render();
  try { s.user = await X.get(lpId, `user/${lpEnc(name)}`); } catch (er) { s.user = null; X.fail(lpId, er); }
  s.ubusy = false; X.render();
}
function lpWho(list) {
  return `<div class="lp-whos">${list.map((n) => `<button class="lp-who" data-x-act="find" data-x-arg="${esc(n)}">${head(n, "head-24")}<span>${esc(n)}</span></button>`).join("")}</div>`;
}
function lpPlayersTab(s) {
  const top = `<div class="lp-top"><div class="lp-findbar">${itemIcon("spyglass")}
      <input class="input" id="lp-find" list="x-players" maxlength="16" value="${esc(s.uname || "")}" placeholder="${esc(t("x.luckperms.findPh"))}" autocomplete="off" spellcheck="false">
      ${X.btn(t("x.search"), "find", { kind: "primary", icon: "spyglass" })}</div>
      ${NAMES.length ? `<div class="lp-online"><small>${t("x.luckperms.online")}</small>${lpWho(NAMES.slice(0, 10))}</div>` : ""}</div>`;
  if (s.ubusy) return top + X.loading();
  const u = s.user;
  if (!u) return `${top}${X.card(null, `<div class="lp-hello">${itemIcon("totem_of_undying")}<h3>${t("x.luckperms.findTitle")}</h3><p>${t("x.luckperms.findLead")}</p>${NAMES.length ? lpWho(NAMES.slice(0, 14)) : ""}</div>`)}`;
  return `${top}<div class="x-split wide"><div class="lp-left">
    ${X.card(t("x.luckperms.userGroups", { p: esc(u.name) }), lpUserGroups(s, u), { icon: "name_tag",
      tools: X.btn(t("x.luckperms.addGroup"), "addgroup", { kind: "primary", icon: "name_tag", disabled: !lpGroups(s).some((g) => g.editable), title: lpGroups(s).some((g) => g.editable) ? "" : t("x.err.weight") }) })}
    ${X.card(t("x.luckperms.check"), lpCheckBox(s), { icon: "spyglass" })}
    ${X.card(t("x.luckperms.ownPerms"), `<input class="input lp-nsearch" data-x-input="unsearch" value="${esc(s.unq || "")}" placeholder="${esc(t("x.luckperms.searchPerm"))}" autocomplete="off" spellcheck="false">
      <div data-x-part="lp-unodes">${lpNodeRows(s, u.list || [], "user", s.unq)}</div>
      ${s.ov.full ? `<button class="btn ghost lp-small" data-x-act="node" data-x-arg="user">${itemIcon("writable_book", "x-bi")}${t("x.luckperms.addPerm")}</button>` : `<p class="lp-note">${itemIcon("iron_bars", "lp-ti")}${t("x.luckperms.permsAdmin")}</p>`}`,
      { icon: "writable_book" })}
  </div>${lpUserDetail(s, u)}</div>`;
}
function lpUserGroups(s, u) {
  return X.rows(u.groups || [], (n) => {
    const g = lpG(s, n.name) || { name: n.name, weight: n.weight || 0 };
    return X.row({
      icon: lpTier(s, g)[0], r: lpColor(s, g), act: "gotogroup", arg: n.name,
      title: `${g.prefix ? `<span class="lp-rowpre">${lpMc(g.prefix.trim())}</span>` : ""}<span>${esc(n.name)}</span>`,
      sub: `${n.expiry ? t("x.luckperms.until", { d: new Date(n.expiry).toLocaleString() }) : t("x.luckperms.permanent")}${n.weight != null ? ` · ${t("x.luckperms.weightN", { n: fmtNum(n.weight) })}` : ""}`,
      meta: `${n.name === u.primary ? X.tag(t("x.luckperms.primary"), "gold") : ""}${lpCtx(n.ctx)}${lpExpiry(n)}`,
      actions: n.editable ? `<button class="btn ghost lp-small" data-x-act="ungroup" data-x-arg="${esc(n.name)}" data-ctx="${esc(JSON.stringify(n.ctx || []))}">${t("x.remove")}</button>` : X.tag(t("x.luckperms.locked"), "red"),
    });
  }, "x.luckperms.noUserGroups");
}
function lpCheckBox(s) {
  return `<div class="lp-check"><input class="input mono" id="lp-perm" value="${esc(s.chkPerm || "")}" placeholder="essentials.fly" maxlength="200" list="lp-suggest2" autocomplete="off" spellcheck="false">
    <datalist id="lp-suggest2">${LP_SUGGEST.map((p) => `<option value="${esc(p)}">`).join("")}</datalist>
    <select class="select input" id="lp-pworld">${lpWorlds(s).map(([v, l]) => `<option value="${esc(v)}"${v === (s.chkWorld || "") ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>
    ${X.btn(t("x.luckperms.checkBtn"), "check", { kind: "primary", icon: "spyglass" })}</div>
    <div data-x-part="lp-check">${lpCheckResult(s)}</div>`;
}
function lpCheckResult(s) {
  const r = s.chk;
  if (!r) return `<p class="dim lp-none">${t("x.luckperms.checkLead")}</p>`;
  const icon = { true: "lime_dye", false: "red_dye", undefined: "gray_dye" }[r.result] || "gray_dye";
  const from = r.from ? t(r.from.type === "group" ? "x.luckperms.fromGroup" : "x.luckperms.fromUser", { g: esc(r.from.name) })
    : r.op && r.result === "true" ? t("x.luckperms.fromOp") : t("x.luckperms.fromNone");
  return `<div class="lp-verdict ${r.result}">${itemIcon(icon)}<div><b>${t(`x.luckperms.res.${r.result}`)}</b><code>${esc(r.perm)}</code>
    <small>${r.node && r.node !== r.perm ? `${t("x.luckperms.viaNode", { n: `<code>${esc(r.node)}</code>` })} · ` : ""}${from}</small></div></div>`;
}
async function lpCheck(s) {
  const perm = ((document.getElementById("lp-perm") || {}).value || "").trim(), world = (document.getElementById("lp-pworld") || {}).value || "";
  if (!perm || /\s/.test(perm)) { toast(t("x.luckperms.err.perm"), true); return; }
  s.chkPerm = perm; s.chkWorld = world;
  s.chk = await X.get(lpId, `user/${lpEnc(s.user.name)}/check`, { perm, world });
  X.swap("lp-check", lpCheckResult(s));
}
function lpUserDetail(s, u) {
  const online = NAMES.some((n) => n.toLowerCase() === String(u.name).toLowerCase()), primary = lpG(s, u.primary);
  const tracks = (u.tracks || []).map((tr) => `<div class="lp-tpos">${itemIcon("rail")}<span>${esc(tr.name)}</span><b>${tr.group ? esc(tr.group) : tr.ambiguous ? t("x.luckperms.ambiguous") : `<span class="dim">${t("x.luckperms.offTrack")}</span>`}</b></div>`).join("");
  return X.detail({
    head: u.name, r: lpColor(s, primary), title: u.name,
    sub: `<span class="mono">${esc(String(u.uuid || "").slice(0, 8))}…</span>`,
    tags: [X.tag(online ? t("x.luckperms.isOnline") : t("x.luckperms.isOffline"), online ? "green" : ""), X.tag(`${t("x.luckperms.primary")} : ${esc(u.primary || "default")}`, "gold")],
    stats: [[t("x.luckperms.primary"), esc(u.primary || "default"), lpIcon(s, u.primary)], [t("x.luckperms.groups"), fmtNum((u.groups || []).length), "name_tag"],
      [t("x.luckperms.temporary"), fmtNum((u.groups || []).filter((g) => g.expiry).length), "clock"], [t("x.luckperms.ownPerms"), fmtNum((u.list || []).filter(lpIsPerm).length), "writable_book"]],
    body: `<div class="lp-sec"><h4>${t("x.luckperms.preview")}</h4>${lpChat(u.prefix, u.name, u.suffix)}</div>
      ${tracks ? `<div class="lp-sec"><h4>${t("x.luckperms.tab.tracks")}</h4><div class="lp-tposs">${tracks}</div></div>` : ""}
      <div class="lp-sec"><h4>${t("x.luckperms.inheritsAll")} <em>${(u.inherits || []).length}</em></h4><div class="lp-pchips">${(u.inherits || []).map((n) => `<span class="lp-pchip" style="--r:${lpColor(s, lpG(s, n))}">${itemIcon(lpIcon(s, n))}<b data-x-act="gotogroup" data-x-arg="${esc(n)}">${esc(n)}</b></span>`).join("")}</div></div>`,
    actions: `${X.btn(t("x.refresh"), "find", { icon: "ender_eye", arg: u.name })}`,
  });
}
function lpUserGroupDialog(s) {
  const u = s.user; if (!u) return;
  const opts = lpGroups(s).filter((g) => g.editable).map((g) => [g.name, `${g.name} (${g.weight})`]);
  if (!opts.length) { toast(t("x.err.weight"), true); return; }
  return X.dialog({
    title: t("x.luckperms.addGroupTitle", { p: esc(u.name) }), lead: s.ov.mine == null ? t("x.luckperms.addGroupLead") : t("x.luckperms.addGroupLeadW", { n: fmtNum(s.ov.mine) }),
    icon: "name_tag", color: "#14b8a6", ok: t("x.add"),
    body: `${X.f.select("group", t("x.luckperms.group"), opts[0][0], opts, { wide: true })}${lpDurFields()}
      ${X.f.select("world", t("x.world"), "", lpWorlds(s))}${X.f.text("server", t("x.luckperms.server"), "", { ph: "global", max: 64 })}`,
    check: lpDurCheck,
  }).then(async (v) => {
    if (!v) return;
    s.user = await X.post(lpId, `user/${lpEnc(u.name)}/group`, { op: "add", group: v.group, world: v.world, server: v.server, seconds: lpSecs(v) }) || s.user;
    toast(t("x.luckperms.groupAdded", { g: v.group, p: u.name })); X.render();
  }).catch((er) => X.fail(lpId, er));
}

/* ---------- onglet Pistes ---------- */
function lpTracksTab(s) {
  const tr = s.ov.tracks || [], who = s.tuser;
  const top = `<div class="lp-top"><div class="lp-findbar">${itemIcon("rail")}
      <input class="input" id="lp-tp" list="x-players" maxlength="16" value="${esc(s.tp || "")}" placeholder="${esc(t("x.luckperms.trackPh"))}" autocomplete="off" spellcheck="false">
      ${X.btn(t("x.luckperms.trackSee"), "tview", { icon: "spyglass" })}</div>
      <div class="lp-rule">${itemIcon(s.ov.full ? "nether_star" : "iron_bars")}<span><b>${lpMine(s)}</b><small>${t("x.luckperms.trackRule")}</small></span></div></div>`;
  if (!tr.length) return `${top}${X.card(null, X.empty("x.luckperms.noTracks", "rail"))}`;
  return `${top}<div class="lp-tracks">${tr.map((k) => {
    const pos = who && (who.tracks || []).find((x) => x.name === k.name), at = pos && pos.group;
    const chain = k.groups.map((n, i) => {
      const g = lpG(s, n) || { name: n, weight: 0, editable: false };
      const here = at === n && who ? `<span class="lp-here" data-head-of="${esc(who.name)}">${head(who.name, "head-24")}</span>` : "";
      return `${i ? `<span class="lp-arrow ${at && k.groups.indexOf(at) >= i ? "done" : ""}" aria-hidden="true"><i></i></span>` : ""}${lpPlate(s, g, { cls: at === n ? "on" : at && k.groups.indexOf(at) > i ? "up" : "", act: "gotogroup", here })}`;
    }).join("");
    const can = !!who;
    return X.card(`${esc(k.name)} <small class="lp-count">${t("x.luckperms.stepsN", { n: k.groups.length })}</small>`, `<div class="lp-chain">${chain}</div>
      ${who ? `<p class="lp-tnote">${at ? t("x.luckperms.trackAt", { p: esc(who.name), g: esc(at) }) : pos && pos.ambiguous ? t("x.luckperms.ambiguous") : t("x.luckperms.trackOff", { p: esc(who.name) })}</p>` : ""}`,
    { icon: "powered_rail", cls: "lp-track", tools: `${X.btn(t("x.luckperms.demote"), "demote", { arg: k.name, icon: "detector_rail", disabled: !can, title: can ? "" : t("x.luckperms.trackNeed") })}
        ${X.btn(t("x.luckperms.promote"), "promote", { kind: "primary", arg: k.name, icon: "activator_rail", disabled: !can, title: can ? "" : t("x.luckperms.trackNeed") })}` });
  }).join("")}</div>`;
}
async function lpTrackView(s, name) {
  name = String(name || "").trim();
  if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) { toast(t("x.err.player"), true); return; }
  s.tp = name;
  try { s.tuser = await X.get(lpId, `user/${lpEnc(name)}`); } catch (er) { s.tuser = null; X.fail(lpId, er); }
  X.render();
}
async function lpMove(s, track, up) {
  if (!s.tuser) return;
  const r = await X.post(lpId, `track/${lpEnc(track)}/${up ? "promote" : "demote"}`, { player: s.tuser.name });
  if (r && r.user) s.tuser = r.user;
  toast(up ? t("x.luckperms.promoted", { p: s.tuser.name, g: (r && r.to) || "?" }) : (r && r.to) ? t("x.luckperms.demoted", { p: s.tuser.name, g: r.to }) : t("x.luckperms.leftTrack", { p: s.tuser.name, t: track }));
  if (s.user && s.user.name === s.tuser.name) s.user = s.tuser;
  X.render();
}

/* Entrée dans les champs de recherche de joueur */
document.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || !location.hash.startsWith("#/x/luckperms")) return;
  const s = X.st[lpId];
  if (e.target.id === "lp-find") { e.preventDefault(); lpFind(s, e.target.value); }
  else if (e.target.id === "lp-tp") { e.preventDefault(); lpTrackView(s, e.target.value).catch((er) => X.fail(lpId, er)); }
  else if (e.target.id === "lp-perm") { e.preventDefault(); lpCheck(s).catch((er) => X.fail(lpId, er)); }
});

/* ---------- maquette (sans plugin) : une petite base LuckPerms en mémoire, modifiable ---------- */
let lpDb = null;
function lpDemoBase() {
  if (lpDb) return lpDb;
  const now = Date.now(), day = 86400000;
  const P = (key, value = true, ctx = [], expiry = 0) => ({ type: "permission", key, value, ctx, expiry });
  const G = (name, weight, prefix, display, parents, perms, meta = {}) => ({ name, weight, prefix, suffix: null, display,
    parents: parents.map((p) => (typeof p === "string" ? { name: p, ctx: [], expiry: 0 } : p)), perms, meta });
  lpDb = {
    groups: [
      G("owner", 1000, "&4&l[Owner] &c", "Owner", ["admin"], [P("*")]),
      G("admin", 900, "&c[Admin] &f", "Admin", ["mod"], [P("worldedit.*"), P("essentials.gamemode"), P("luckperms.*"), P("nyxcore.panel"), P("coreprotect.rollback")]),
      G("mod", 500, "&9[Mod] &f", "Moderator", ["helper"], [P("essentials.ban"), P("essentials.kick"), P("essentials.mute"), P("coreprotect.inspect"), P("essentials.vanish"),
        P("essentials.tp", true, [["world", "world"]]), P("nyxcore.panel.players")]),
      G("helper", 300, "&3[Helper] &f", "Helper", ["vip"], [P("essentials.kick"), P("essentials.mute"), P("essentials.socialspy"), P("essentials.warn")]),
      G("builder", 250, "&6[Builder] &f", "Builder", ["default"], [P("worldedit.wand"), P("worldedit.selection.*"), P("worldedit.region.*"), P("essentials.gamemode.creative", true, [["world", "build"]]),
        P("worldedit.region.set"), P("multiverse.teleport.self.build")]),
      G("mvp", 120, "&#f5c74b[MVP] &f", "MVP", ["vip"], [P("essentials.kit.mvp"), P("essentials.sethome.multiple.mvp"), P("essentials.hat"), P("essentials.nick.color")], { "max-homes": "8" }),
      G("vip", 100, "&a[VIP] &f", "VIP", ["default"], [P("essentials.fly"), P("essentials.kit.vip"), P("essentials.sethome.multiple.vip"), P("essentials.workbench"), P("essentials.enderchest")], { "max-homes": "4" }),
      G("event", 50, "&d[Event] &f", "Event", [{ name: "default", ctx: [["world", "event"]], expiry: 0 }], [P("essentials.warps.event"), P("essentials.back", true, [], now + 3 * day)]),
      G("default", 0, "&7", null, [], [P("essentials.spawn"), P("essentials.home"), P("essentials.sethome"), P("essentials.tpa"), P("essentials.msg"), P("essentials.warp"),
        P("essentials.balance"), P("essentials.pay"), P("essentials.kit.starter"), P("minecraft.command.me", false)], { "max-homes": "2" }),
    ],
    users: {
      Hugo: { groups: [{ name: "owner", ctx: [], expiry: 0 }], list: [] },
      Lunaria: { groups: [{ name: "admin", ctx: [], expiry: 0 }, { name: "builder", ctx: [], expiry: 0 }], list: [P("essentials.nick.others")] },
      Kryos: { groups: [{ name: "mod", ctx: [], expiry: 0 }], list: [] },
      Mira_: { groups: [{ name: "mvp", ctx: [], expiry: now + 12 * day + 5 * 3600000 }, { name: "default", ctx: [], expiry: 0 }], list: [] },
      Batoo: { groups: [{ name: "helper", ctx: [], expiry: 0 }], list: [P("essentials.fly", true, [["world", "world"]])] },
      Elowen: { groups: [{ name: "vip", ctx: [], expiry: now + 3 * day }, { name: "default", ctx: [], expiry: 0 }], list: [] },
      Sefa: { groups: [{ name: "builder", ctx: [], expiry: 0 }], list: [] },
    },
    tracks: [{ name: "staff", groups: ["helper", "mod", "admin"] }, { name: "ranks", groups: ["vip", "mvp"] }],
    members: { owner: 1, admin: 2, mod: 4, helper: 6, builder: 9, mvp: 38, vip: 152, event: 17, default: 2384 },
  };
  for (const n of NAMES) if (!lpDb.users[n]) lpDb.users[n] = { groups: [{ name: "default", ctx: [], expiry: 0 }], list: [] };
  return lpDb;
}
const lpDemoG = (n) => lpDemoBase().groups.find((g) => g.name === n);
function lpDemoSummary(g) {
  return { name: g.name, display: g.display, weight: g.weight, prefix: g.prefix, suffix: g.suffix, parents: g.parents.map((p) => ({ ...p })),
    perms: g.perms.length, nodes: g.perms.length + g.parents.length + 2, members: lpDemoBase().members[g.name] ?? 0, editable: true };
}
function lpDemoUp(name, seen = new Set()) { // ancêtres, par poids
  const g = lpDemoG(name); if (!g || seen.has(name)) return [];
  seen.add(name);
  return [g, ...g.parents.flatMap((p) => lpDemoUp(p.name, seen))];
}
function lpDemoDetail(g) {
  const nodes = [...g.parents.map((p) => ({ type: "group", key: `group.${p.name}`, value: true, ctx: p.ctx, expiry: p.expiry, group: p.name })),
    { type: "weight", key: `weight.${g.weight}`, value: true, ctx: [], expiry: 0, weight: g.weight },
    ...(g.prefix ? [{ type: "prefix", key: `prefix.${g.weight}.${g.prefix}`, value: true, ctx: [], expiry: 0, priority: g.weight, text: g.prefix }] : []),
    ...(g.display ? [{ type: "display", key: `displayname.${g.display}`, value: true, ctx: [], expiry: 0, text: g.display }] : []),
    ...Object.entries(g.meta).map(([k, v]) => ({ type: "meta", key: `meta.${k}.${v}`, value: true, ctx: [], expiry: 0, mkey: k, mvalue: v })),
    ...g.perms.map((p) => ({ ...p }))];
  const db = lpDemoBase();
  return { ...lpDemoSummary(g), list: nodes, inherits: lpDemoUp(g.name).slice(1).map((x) => x.name).filter((v, i, a) => a.indexOf(v) === i),
    children: db.groups.filter((x) => x.parents.some((p) => p.name === g.name)).map((x) => x.name),
    sample: Object.keys(db.users).filter((u) => db.users[u].groups.some((x) => x.name === g.name)).concat(g.name === "vip" ? ["Pixel42", "Orion_", "Vexy", "Rhune"] : []).slice(0, 24), full: true };
}
function lpDemoUser(name) {
  const db = lpDemoBase(), u = db.users[name];
  if (!u) return null;
  const all = [...new Map(u.groups.flatMap((x) => lpDemoUp(x.name)).map((g) => [g.name, g])).values()].sort((a, b) => b.weight - a.weight);
  const top = all.find((g) => g.prefix) || {};
  return { uuid: (hash(name).toString(16) + "0f3c9a2e4b71d6").slice(0, 8) + "-4b2e-9c1d-" + hash(name + "!").toString(16).padStart(12, "0").slice(0, 12), name,
    primary: (all[0] || { name: "default" }).name, prefix: top.prefix || null, suffix: null,
    groups: u.groups.map((x) => ({ ...x, weight: (lpDemoG(x.name) || {}).weight ?? null, editable: true })).sort((a, b) => (b.weight || 0) - (a.weight || 0)),
    list: u.list.map((p) => ({ ...p })), inherits: all.map((g) => g.name),
    tracks: db.tracks.map((tr) => { const on = u.groups.filter((x) => !x.ctx.length && tr.groups.includes(x.name)).map((x) => x.name); return { name: tr.name, group: on.length === 1 ? on[0] : null, ambiguous: on.length > 1 }; }),
    full: true };
}
function lpDemoCheck(name, perm) {
  const db = lpDemoBase(), u = db.users[name];
  const match = (k) => k === perm || k === "*" || (k.endsWith(".*") && perm.startsWith(k.slice(0, -1)));
  const own = u.list.find((p) => match(p.key));
  if (own) return { perm, result: String(own.value), node: own.key, from: { type: "user", name } };
  const all = [...new Map(u.groups.flatMap((x) => lpDemoUp(x.name)).map((g) => [g.name, g])).values()].sort((a, b) => b.weight - a.weight);
  for (const g of all) { const p = g.perms.find((x) => match(x.key)); if (p) return { perm, result: String(p.value), node: p.key, from: { type: "group", name: g.name } }; }
  return { perm, result: "undefined", node: null, from: null };
}
function lpDemo(method, path, body) {
  const db = lpDemoBase(), seg = path.split("/").map((x) => decodeURIComponent(x));
  if (method === "GET") {
    if (path === "overview") return { server: "survie", full: true, mine: null, users: 2384, groups: [...db.groups].sort((a, b) => b.weight - a.weight).map(lpDemoSummary),
      tracks: db.tracks.map((x) => ({ ...x })), worlds: ["world", "world_nether", "world_the_end", "build", "event"] };
    if (seg[0] === "group" && seg.length === 2) { const g = lpDemoG(seg[1]); if (!g) throw new Error("group"); return lpDemoDetail(g); }
    if (seg[0] === "user" && seg.length === 2) { const u = lpDemoUser(seg[1]); if (!u) throw new Error("unknown"); return u; }
    if (seg[0] === "user" && seg[2] === "check") return lpDemoCheck(seg[1], body.perm || "");
    return null;
  }
  // écritures : appliquées à la base de la maquette, réponses comme le plugin
  const ctxOf = (b) => [...(b.server ? [["server", b.server]] : []), ...(b.world ? [["world", b.world]] : [])];
  const same = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);
  const exp = (b) => (Number(b.seconds) > 0 ? Date.now() + Number(b.seconds) * 1000 : 0);
  if (path === "editor") return { url: "https://luckperms.net/editor/Xa7Kd2pQ9m" };
  if (path === "editor/apply") return undefined;
  if (path === "group/create") {
    const g = { name: body.name, weight: Number(body.weight) || 0, prefix: body.prefix || null, suffix: null, display: body.display || null, parents: [], perms: [], meta: {} };
    db.groups.push(g); db.members[g.name] = 0; return lpDemoSummary(g);
  }
  if (seg[0] === "group") {
    const g = lpDemoG(seg[1]); if (!g) throw new Error("group");
    if (seg[2] === "delete") { db.groups = db.groups.filter((x) => x !== g); return undefined; }
    if (seg[2] === "node") {
      if (body.op === "remove") g.perms = g.perms.filter((p) => !(p.key === body.key && same(p.ctx, ctxOf(body))));
      else g.perms.push({ type: "permission", key: body.key, value: body.value !== false, ctx: ctxOf(body), expiry: exp(body) });
    }
    if (seg[2] === "parent") {
      if (body.op === "remove") g.parents = g.parents.filter((p) => !(p.name === body.group && same(p.ctx, ctxOf(body))));
      else g.parents.push({ name: body.group, ctx: ctxOf(body), expiry: exp(body) });
    }
    if (seg[2] === "meta") for (const k of ["weight", "prefix", "suffix", "display"]) if (k in body) g[k] = k === "weight" ? Number(body[k]) : body[k] || null;
    if (seg[2] === "metakey") { if (body.op === "unset") delete g.meta[body.key]; else g.meta[body.key] = body.value; }
    return lpDemoDetail(g);
  }
  if (seg[0] === "user") {
    const u = db.users[seg[1]]; if (!u) throw new Error("unknown");
    if (seg[2] === "group") {
      if (body.op === "remove") u.groups = u.groups.filter((x) => !(x.name === body.group && same(x.ctx, ctxOf(body))));
      else u.groups.push({ name: body.group, ctx: ctxOf(body), expiry: exp(body) });
    }
    if (seg[2] === "node") {
      if (body.op === "remove") u.list = u.list.filter((p) => !(p.key === body.key && same(p.ctx, ctxOf(body))));
      else u.list.push({ type: "permission", key: body.key, value: body.value !== false, ctx: ctxOf(body), expiry: exp(body) });
    }
    return lpDemoUser(seg[1]);
  }
  if (seg[0] === "track") {
    const tr = db.tracks.find((x) => x.name === seg[1]), u = db.users[body.player];
    if (!tr) throw new Error("track");
    if (!u) throw new Error("unknown");
    const on = u.groups.filter((x) => !x.ctx.length && tr.groups.includes(x.name));
    if (on.length > 1) throw new Error("ambiguous");
    const from = on[0] ? on[0].name : null, i = from ? tr.groups.indexOf(from) : -1;
    const to = seg[2] === "promote" ? tr.groups[i + 1] : i > 0 ? tr.groups[i - 1] : null;
    if (seg[2] === "promote" && !to) throw new Error("end");
    if (seg[2] === "demote" && !from) throw new Error("notOnTrack");
    u.groups = u.groups.filter((x) => x.name !== from);
    if (to) u.groups.push({ name: to, ctx: [], expiry: 0 });
    return { from: from || "", to: to || "", user: lpDemoUser(body.player) };
  }
  return undefined;
}
