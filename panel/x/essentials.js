/* NyxCore — page EssentialsX (1.3, voir x/x.js).

   Onglet Warps : carte 3D du vrai terrain (x/voxel.js) ou plan vu du dessus, liste, fiche du warp (position, orientation,
   auteur) ; créer à sa position ou à des coordonnées, renommer, déplacer ici, supprimer, s'y téléporter, y envoyer un
   joueur d'un clic sur sa tête.
   Onglet Kits : cartes des kits avec leurs vrais objets ; fiche avec le contenu en cases d'inventaire, délai, coût,
   permission ; donner à un joueur, créer depuis son inventaire, changer le délai, supprimer.
   Onglet Joueurs : recherche (en ligne ou déjà venus), fiche : surnom, état (muet, prison, god, vol, AFK), homes, argent,
   connexions, adresse masquée ; rendre muet, emprisonner, surnom, god, bannir.
   Onglet Prisons : carte, liste, prisonniers ; créer, déplacer, supprimer. Onglet Sanctions : bannis (liste du serveur),
   muets et prisonniers en ligne ; bannir (pour une durée ou pour toujours), débannir. API : EssentialsPage.java. */
"use strict";

const esId = "essentials";
const ES_C = "#22c55e", ES_JAIL = "#f87171";
/** Couleur d'un kit selon son délai (comme une rareté) : sans délai, court, journalier, long, une seule fois. */
const esKitColor = (k) => (k.delay < 0 ? "#f5c74b" : !k.delay ? "#9ca3af" : k.delay <= 3600 ? "#4ade80" : k.delay <= 86400 ? "#60a5fa" : "#c084fc");
const esInGame = () => api.mode !== "live" || !!api.me.inGame;
const esFind = (list, name) => (list || []).find((x) => x.name === name) || null;
const esLow = (v) => String(v || "").toLowerCase();
const esPos = (p) => (p && p.world ? `${p.x} ${p.y} ${p.z}` : "—");
const esIcon = (id) => (id && typeof texUrl === "function" && texUrl(id) ? id : id && /chest$/.test(id) ? "barrel" : "bundle");
const esPath = (...parts) => parts.map((p) => encodeURIComponent(p)).join("/");

/* ---------- durées et dates ---------- */
function esSpan(secs) {
  secs = Math.max(0, Math.round(secs));
  const d = Math.floor(secs / 86400), h = Math.floor((secs % 86400) / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60;
  const parts = [[d, "d"], [h, "h"], [m, "m"], [s, "s"]].filter(([n]) => n).slice(0, 2);
  return parts.length ? parts.map(([n, u]) => `${n} ${t(`x.essentials.u.${u}`)}`).join(" ") : `0 ${t("x.essentials.u.s")}`;
}
const esDelay = (secs) => (secs < 0 ? t("x.essentials.once") : !secs ? t("x.essentials.noDelay") : t("x.essentials.every", { d: esSpan(secs) }));
const esLeft = (ms) => (ms ? t("x.essentials.endsIn", { d: esSpan((ms - Date.now()) / 1000) }) : t("x.essentials.forever"));
const esDate = (ms) => (ms ? new Date(ms).toLocaleString(locale(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const esFacing = (yaw) => t(`x.essentials.dir.${["s", "w", "n", "e"][Math.round(((((yaw || 0) % 360) + 360) % 360) / 90) % 4]}`);

/** Champ de durée : nombre, unité, raccourcis, « pour toujours ». Lu par esSecs. */
function esDur(label, { n = 1, unit = 3600, forever = false } = {}) {
  const units = [[60, t("x.essentials.u.m")], [3600, t("x.essentials.u.h")], [86400, t("x.essentials.u.d")]];
  const quick = [[10, 60], [1, 3600], [1, 86400], [7, 86400], [30, 86400]];
  return `<div class="x-field wide"><span>${label}</span><span class="es-dur">
      <input class="input" type="number" name="durN" min="1" max="3650" value="${n}">
      <select class="select input" name="durU">${units.map(([v, l]) => `<option value="${v}"${v === unit ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>
      <span class="es-quick">${quick.map(([q, u]) => `<button type="button" data-es-dur="${q}:${u}">${q} ${esc(units.find((x) => x[0] === u)[1])}</button>`).join("")}</span></span></div>
    ${X.f.toggle("forever", t("x.essentials.forever"), forever)}`;
}
const esSecs = (v) => (v.forever ? 0 : Math.max(1, Math.min(3650, Math.round(Number(v.durN) || 1))) * Number(v.durU || 60));
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("[data-es-dur]");
  if (!b) return;
  e.preventDefault();
  const form = b.closest("form"), [n, u] = b.dataset.esDur.split(":");
  form.querySelector('[name="durN"]').value = n; form.querySelector('[name="durU"]').value = u;
  const f = form.querySelector('[name="forever"]'); if (f) f.checked = false;
});

/* ---------- couleurs du jeu (&a, &l…) en HTML, sans italique ---------- */
const ES_MC = { 0: "#000000", 1: "#0000aa", 2: "#00aa00", 3: "#00aaaa", 4: "#aa0000", 5: "#aa00aa", 6: "#ffaa00", 7: "#aaaaaa", 8: "#555555", 9: "#5555ff",
  a: "#55ff55", b: "#55ffff", c: "#ff5555", d: "#ff55ff", e: "#ffff55", f: "#ffffff" };
function esLegacy(text) {
  let out = "", color = "", bold = false, under = false, strike = false;
  const parts = String(text || "").split(/([&§](?:#[0-9a-fA-F]{6}|[0-9a-fk-orA-FK-OR]))/);
  for (const p of parts) {
    const m = /^[&§](#[0-9a-fA-F]{6}|.)$/.exec(p);
    if (m) {
      const c = m[1].toLowerCase();
      if (c.startsWith("#")) { color = c; bold = under = strike = false; } else if (ES_MC[c]) { color = ES_MC[c]; bold = under = strike = false; }
      else if (c === "l") bold = true; else if (c === "n") under = true; else if (c === "m") strike = true;
      else if (c === "r") { color = ""; bold = under = strike = false; }
      continue;
    }
    if (!p) continue;
    const st = [color && `color:${color}`, bold && "font-weight:800", (under || strike) && `text-decoration:${[under && "underline", strike && "line-through"].filter(Boolean).join(" ")}`].filter(Boolean).join(";");
    out += st ? `<span style="${st}">${esc(p)}</span>` : esc(p);
  }
  return out;
}

/* ---------- données ---------- */
async function esRefresh(s, ...what) {
  const [ov, ...lists] = await Promise.all([X.get(esId, "overview"), ...what.map((w) => X.get(esId, w))]);
  s.ov = ov; what.forEach((w, i) => { s[w] = lists[i]; });
}
async function esOpen(s, name) {
  s.psel = name; s.player = null; X.render();
  try { s.player = await X.get(esId, `player/${encodeURIComponent(name)}`); } catch (er) { s.psel = null; X.fail(esId, er); }
  X.render();
}
async function esPlayerPost(s, what, body, done) {
  const out = await X.post(esId, `player/${esPath(s.player.name)}/${what}`, body || {});
  if (out && out.name) s.player = out;
  if (done) toast(done);
  s.ov = await X.get(esId, "overview").catch(() => s.ov);
  if (s.sanctions) s.sanctions = null; // relue à la prochaine visite de l'onglet
  if (s.tabsLoaded) delete s.tabsLoaded.sanctions;
  X.render();
}

X.def(esId, {
  name: "EssentialsX", color: ES_C, icon: "compass_16", photo: "nuit-communaute",
  async load(s) {
    s.ov = await X.get(esId, "overview");
    s.view = s.view || "3d";
  },
  kpis: (s) => {
    const n = s.ov.counts || {};
    return [["ender_pearl", n.warps || 0, t("x.essentials.kpi.warps")], ["bundle", n.kits || 0, t("x.essentials.kpi.kits")],
      ["totem_of_undying", n.users || 0, t("x.essentials.kpi.users")], ["barrier", n.bans || 0, t("x.essentials.kpi.bans")]];
  },
  tabs: [
    { id: "warps", icon: "ender_pearl", label: "x.essentials.tab.warps", count: (s) => s.ov.counts.warps, load: async (s) => { s.warps = await X.get(esId, "warps"); esPickWorld(s, s.warps); }, render: esWarpsTab, after: (s) => esDrawMap(s, "warps") },
    { id: "kits", icon: "bundle", label: "x.essentials.tab.kits", count: (s) => s.ov.counts.kits, load: async (s) => { s.kits = await X.get(esId, "kits"); }, render: esKitsTab },
    { id: "players", icon: "name_tag", label: "x.essentials.tab.players", count: (s) => s.ov.counts.online, load: async (s) => { s.plist = await X.get(esId, "players", { q: s.pq || "" }); }, render: esPlayersTab },
    { id: "jails", icon: "iron_bars", label: "x.essentials.tab.jails", count: (s) => s.ov.counts.jails, load: async (s) => { s.jails = await X.get(esId, "jails"); esPickWorld(s, s.jails, "jworld"); }, render: esJailsTab, after: (s) => esDrawMap(s, "jails") },
    { id: "sanctions", icon: "barrier", label: "x.essentials.tab.sanctions", count: (s) => s.ov.counts.bans, load: async (s) => { s.sanctions = await X.get(esId, "sanctions"); }, render: esSanctionsTab },
  ],
  actions: {
    world: (el, s) => { s[el.dataset.kind === "jails" ? "jworld" : "world"] = el.dataset.xArg; X.render(); },
    view: (el, s) => { s.view = el.dataset.xArg; X.render(); },
    // warps
    wsel: (el, s) => { s.wsel = s.wsel === el.dataset.xArg ? null : el.dataset.xArg; const w = esFind(s.warps, s.wsel); if (w && w.world) s.world = w.world; X.render(); },
    wnew: (el, s) => esPlaceDialog(s, "warps"),
    wtp: async (el, s) => { await X.post(esId, `warps/${esPath(s.wsel)}/tp`); toast(t("x.essentials.teleported", { name: s.wsel })); },
    wsend: (el, s) => esSendDialog(s, el.dataset.xArg),
    wmove: async (el, s) => { await X.post(esId, `warps/${esPath(s.wsel)}/move`); await esRefresh(s, "warps"); toast(t("x.essentials.moved", { name: s.wsel })); X.render(); },
    wrename: (el, s) => esRenameDialog(s),
    wdel: async (el, s) => {
      const w = esFind(s.warps, s.wsel); if (!w) return;
      if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(w.name) }), text: t("x.essentials.warpDeleteText") })) return;
      await X.post(esId, `warps/${esPath(w.name)}/delete`); s.wsel = null;
      await esRefresh(s, "warps"); toast(t("x.essentials.deleted", { name: w.name })); X.render();
    },
    // kits
    ksel: (el, s) => { s.ksel = s.ksel === el.dataset.xArg ? null : el.dataset.xArg; X.render(); },
    knew: (el, s) => esKitNew(s),
    kgive: (el, s) => esKitGive(s),
    kdelay: (el, s) => esKitDelay(s),
    kdel: async (el, s) => {
      const k = esFind(s.kits, s.ksel); if (!k) return;
      if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(k.name) }), text: t("x.essentials.kitDeleteText") })) return;
      await X.post(esId, `kits/${esPath(k.name)}/delete`); s.ksel = null;
      await esRefresh(s, "kits"); toast(t("x.essentials.deleted", { name: k.name })); X.render();
    },
    // joueurs
    psel: (el, s) => esOpen(s, el.dataset.xArg),
    pmute: (el, s) => esMuteDialog(s),
    punmute: (el, s) => esPlayerPost(s, "unmute", {}, t("x.essentials.unmuted", { name: s.player.name })),
    pjail: (el, s) => esJailDialog(s, s.player.name),
    punjail: (el, s) => esPlayerPost(s, "unjail", {}, t("x.essentials.released", { name: s.player.name })),
    pnick: (el, s) => esNickDialog(s),
    pgod: (el, s) => esPlayerPost(s, "god", { on: !s.player.god }, t(s.player.god ? "x.essentials.godOff" : "x.essentials.godOn", { name: s.player.name })),
    phome: async (el, s) => { await X.post(esId, `player/${esPath(s.player.name, "home", el.dataset.xArg, "tp")}`); toast(t("x.essentials.teleported", { name: el.dataset.xArg })); },
    phomedel: async (el, s) => {
      const h = el.dataset.xArg;
      if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(h) }), text: t("x.essentials.homeDeleteText", { name: esc(s.player.name) }) })) return;
      await esPlayerPost(s, `home/${encodeURIComponent(h)}/delete`, {}, t("x.essentials.deleted", { name: h }));
    },
    pban: (el, s) => esBanDialog(s, s.player.name),
    // prisons
    jsel: (el, s) => { s.jsel = s.jsel === el.dataset.xArg ? null : el.dataset.xArg; const j = esFind(s.jails, s.jsel); if (j && j.world) s.jworld = j.world; X.render(); },
    jnew: (el, s) => esPlaceDialog(s, "jails"),
    jtp: async (el, s) => { await X.post(esId, `jails/${esPath(s.jsel)}/tp`); toast(t("x.essentials.teleported", { name: s.jsel })); },
    jmove: async (el, s) => { await X.post(esId, `jails/${esPath(s.jsel)}/move`); await esRefresh(s, "jails"); toast(t("x.essentials.moved", { name: s.jsel })); X.render(); },
    jdel: async (el, s) => {
      const j = esFind(s.jails, s.jsel); if (!j) return;
      if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(j.name) }), text: t("x.essentials.jailDeleteText") })) return;
      await X.post(esId, `jails/${esPath(j.name)}/delete`); s.jsel = null;
      await esRefresh(s, "jails"); toast(t("x.essentials.deleted", { name: j.name })); X.render();
    },
    jfree: async (el, s) => {
      const who = el.dataset.xArg;
      await X.post(esId, `player/${esPath(who)}/unjail`);
      await esRefresh(s, "jails"); if (s.tabsLoaded) delete s.tabsLoaded.sanctions;
      toast(t("x.essentials.released", { name: who })); X.render();
    },
    jto: (el, s) => esJailDialog(s, "", s.jsel),
    // sanctions
    bnew: (el, s) => esBanDialog(s, ""),
    bpardon: async (el, s) => {
      const who = el.dataset.xArg;
      if (!await X.confirm({ title: t("x.essentials.pardonTitle", { name: esc(who) }), text: t("x.essentials.pardonText"), ok: t("x.essentials.pardon"), danger: false, icon: "golden_apple" })) return;
      await X.post(esId, `bans/${esPath(who)}/pardon`);
      await esRefresh(s, "sanctions"); toast(t("x.essentials.pardoned", { name: who })); X.render();
    },
    sopen: (el, s) => { s.pq = ""; esOpen(s, el.dataset.xArg); location.hash = X.href(esId, "players"); },
  },
  inputs: {
    wsearch: (v, el, s) => { s.wq = esLow(v.trim()); X.swap("es-warps", esWarpRows(s)); esDrawMap(s, "warps"); },
    ksearch: (v, el, s) => { s.kq = esLow(v.trim()); X.swap("es-kits", esKitGrid(s)); },
    bsearch: (v, el, s) => { s.bq = esLow(v.trim()); X.swap("es-bans", esBanRows(s)); },
    psearch: (v, el, s) => {
      s.pq = v.trim();
      clearTimeout(s.pqTimer);
      s.pqTimer = setTimeout(async () => {
        if (!/^[A-Za-z0-9_]{0,16}$/.test(s.pq)) { X.swap("es-players", X.empty("x.err.player", "barrier")); return; }
        try { s.plist = await X.get(esId, "players", { q: s.pq }); X.swap("es-players", esPlayerRows(s)); } catch (er) { X.fail(esId, er); }
      }, 220);
    },
  },
  demo: esDemo,
});

/* ---------- mondes, carte (3D ou plan) ---------- */
function esPickWorld(s, list, key = "world") {
  const worlds = (s.ov.worlds || []).map((w) => w.name);
  if (worlds.includes(s[key])) return;
  const counts = {}; (list || []).forEach((p) => { if (p.world) counts[p.world] = (counts[p.world] || 0) + 1; });
  s[key] = worlds.slice().sort((a, b) => (counts[b] || 0) - (counts[a] || 0))[0] || worlds[0];
}
function esWorlds(s, list, kind) {
  const key = kind === "jails" ? "jworld" : "world";
  return `<div class="es-worlds">${(s.ov.worlds || []).map((w) => {
    const n = (list || []).filter((p) => p.world === w.name).length;
    return `<button class="es-world ${w.name === s[key] ? "on" : ""}" data-x-act="world" data-kind="${kind}" data-x-arg="${esc(w.name)}">${itemIcon(worldIcon(w.name))}<span>${esc(w.name)}</span><em>${n}</em></button>`;
  }).join("")}</div>`;
}
function esMapCard(s, kind) {
  const vox = typeof X.voxel === "function", view = vox ? s.view || "3d" : "plan";
  const world = kind === "jails" ? s.jworld : s.world;
  const map = view === "3d" ? X.voxel(`es-${kind}`, { height: 430 }) : `<canvas class="es-map" id="es-map-${kind}"></canvas>`;
  const tools = vox ? `<span class="es-seg">${[["3d", "x.vx.view3d"], ["plan", "x.vx.plan"]].map(([id, k]) =>
    `<button class="${view === id ? "on" : ""}" data-x-act="view" data-x-arg="${id}">${t(k)}</button>`).join("")}</span>` : `<span class="x-pill">${t("x.essentials.topView")}</span>`;
  return X.card(t(kind === "jails" ? "x.essentials.jailMap" : "x.essentials.warpMap", { world: esc(world || "") }), map,
    { icon: "filled_map", cls: "es-map-card", tools });
}
function esPoints(s, kind) {
  const list = kind === "jails" ? s.jails || [] : esWarpShown(s), world = kind === "jails" ? s.jworld : s.world;
  return list.filter((p) => p.world === world).map((p) => ({ id: p.name, at: [p.x, p.y, p.z], color: kind === "jails" ? ES_JAIL : ES_C,
    label: p.name, icon: kind === "jails" ? "iron_bars" : "ender_pearl" }));
}
/** Zone de la carte 3D (100 à 170 blocs de côté, détail plein) : gardée tant que le repère choisi y tient. */
function esArea(s, kind, pts, sel) {
  s.vx = s.vx || {};
  const world = kind === "jails" ? s.jworld : s.world, keep = s.vx[kind];
  const inside = (a, at) => at[0] >= a[0] + 6 && at[0] <= a[2] - 6 && at[2] >= a[1] + 6 && at[2] <= a[3] - 6;
  const around = (c) => {
    let b = [c.at[0], c.at[2], c.at[0], c.at[2]];
    const near = pts.filter((p) => p !== c).sort((p, q) => Math.hypot(p.at[0] - c.at[0], p.at[2] - c.at[2]) - Math.hypot(q.at[0] - c.at[0], q.at[2] - c.at[2]));
    for (const p of near) {
      const n = [Math.min(b[0], p.at[0]), Math.min(b[1], p.at[2]), Math.max(b[2], p.at[0]), Math.max(b[3], p.at[2])];
      if (n[2] - n[0] <= 128 && n[3] - n[1] <= 128) b = n;
    }
    const cx = (b[0] + b[2]) / 2, cz = (b[1] + b[3]) / 2, half = Math.min(85, Math.max(50, Math.max(b[2] - b[0], b[3] - b[1]) / 2 + 20));
    return [Math.round(cx - half), Math.round(cz - half), Math.round(cx + half), Math.round(cz + half)];
  };
  if (sel) { if (!keep || keep.world !== world || !inside(keep.a, sel.at)) s.vx[kind] = { world, a: around(sel) }; return s.vx[kind].a; }
  if (keep && keep.world === world) return keep.a;
  const first = [...pts].sort((p, q) => Math.hypot(p.at[0], p.at[2]) - Math.hypot(q.at[0], q.at[2]))[0];
  s.vx[kind] = { world, a: first ? around(first) : [-60, -60, 60, 60] };
  return s.vx[kind].a;
}
function esDrawMap(s, kind) {
  s = s || X.st[esId];
  const pts = esPoints(s, kind), selName = kind === "jails" ? s.jsel : s.wsel, sel = pts.find((p) => p.id === selName);
  const pick = (id) => { if (kind === "jails") s.jsel = id; else s.wsel = id; X.render(); };
  const vox = typeof X.voxelDraw === "function" && (s.view || "3d") === "3d";
  if (vox) {
    const world = kind === "jails" ? s.jworld : s.world;
    if (!world) return;
    const a = esArea(s, kind, pts, sel);
    const markers = pts.filter((p) => p.at[0] >= a[0] && p.at[0] <= a[2] && p.at[2] >= a[1] && p.at[2] <= a[3]).map((p) => ({ ...p, on: p.id === selName }));
    X.voxelDraw(`es-${kind}`, { page: esId, world, area: a, markers, onPick: pick })
      .then(() => { if (sel && typeof X.voxelFocus === "function") X.voxelFocus(`es-${kind}`, sel.at); }).catch(() => {});
    return;
  }
  esPlan(kind, pts, selName, pick);
}
/** Plan vu du dessus (sans la carte 3D, ou au choix) : quadrillage des tronçons, repères en losanges, nom sur plaque. */
const ES_PLAN = {};
function esPlan(kind, pts, selName, pick) {
  const cv = document.getElementById(`es-map-${kind}`); if (!cv) return;
  const [g, w, h] = sizeCanvas(cv);
  g.fillStyle = "#0b0910"; g.fillRect(0, 0, w, h);
  const font = (px) => `${px}px Minecraft, 'Pixelify Sans', monospace`;
  if (!pts.length) { g.fillStyle = "#8a847c"; g.font = font(14); g.textAlign = "center"; g.fillText(t("x.essentials.mapEmpty"), w / 2, h / 2); g.textAlign = "left"; ES_PLAN[kind] = null; return; }
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.at[0]); z0 = Math.min(z0, p.at[2]); x1 = Math.max(x1, p.at[0]); z1 = Math.max(z1, p.at[2]); }
  const pad = 56, k = Math.min((w - pad * 2) / Math.max(x1 - x0, 1), (h - pad * 2) / Math.max(z1 - z0, 1), 4);
  const ox = (w - (x1 - x0) * k) / 2 - x0 * k, oz = (h - (z1 - z0) * k) / 2 - z0 * k, X_ = (x) => ox + x * k, Z_ = (z) => oz + z * k;
  ES_PLAN[kind] = { pts, X_, Z_, pick };
  const step = [16, 64, 256, 1024, 4096].find((v) => v * k >= 18) || 4096;
  g.strokeStyle = "rgba(255,255,255,.045)"; g.lineWidth = 1;
  for (let x = Math.ceil((-ox / k) / step) * step; X_(x) < w; x += step) { g.beginPath(); g.moveTo(Math.round(X_(x)) + .5, 0); g.lineTo(Math.round(X_(x)) + .5, h); g.stroke(); }
  for (let z = Math.ceil((-oz / k) / step) * step; Z_(z) < h; z += step) { g.beginPath(); g.moveTo(0, Math.round(Z_(z)) + .5); g.lineTo(w, Math.round(Z_(z)) + .5); g.stroke(); }
  if (X_(0) > 0 && X_(0) < w && Z_(0) > 0 && Z_(0) < h) { g.strokeStyle = "rgba(245,199,75,.3)"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X_(0), 0); g.lineTo(X_(0), h); g.moveTo(0, Z_(0)); g.lineTo(w, Z_(0)); g.stroke(); g.setLineDash([]); }
  const order = [...pts].sort((a, b) => (a.id === selName) - (b.id === selName));
  for (const p of order) {
    const x = X_(p.at[0]), z = Z_(p.at[2]), on = p.id === selName, r = on ? 10 : 7;
    g.save(); g.translate(x, z); g.rotate(Math.PI / 4);
    g.shadowColor = p.color; g.shadowBlur = on ? 18 : 10;
    g.fillStyle = on ? "#fff" : p.color; g.fillRect(-r, -r, r * 2, r * 2);
    g.shadowBlur = 0; g.strokeStyle = "#0a080c"; g.lineWidth = 2; g.strokeRect(-r, -r, r * 2, r * 2);
    g.restore();
  }
  g.font = font(12); g.textBaseline = "middle";
  const taken = [];
  for (const p of [...order].reverse()) {
    const on = p.id === selName, tw = g.measureText(p.label).width;
    const box = [Math.min(w - tw - 20, Math.max(4, X_(p.at[0]) - tw / 2 - 8)), Math.max(4, Z_(p.at[2]) - 36), tw + 16, 20];
    if (!on && taken.some((b) => box[0] < b[0] + b[2] && b[0] < box[0] + box[2] && box[1] < b[1] + b[3] && b[1] < box[1] + box[3])) continue;
    taken.push(box);
    g.fillStyle = on ? "#f1e4f7" : "rgba(13,10,16,.92)"; g.fillRect(box[0], box[1], box[2], box[3]);
    g.strokeStyle = on ? "#fff" : p.color; g.lineWidth = 2; g.strokeRect(box[0] + 1, box[1] + 1, box[2] - 2, box[3] - 2);
    g.fillStyle = on ? "#120d16" : "#fff"; g.fillText(p.label, box[0] + 8, box[1] + 11);
  }
  const nice = [8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192].find((v) => v * k >= 70) || 8192;
  g.fillStyle = "#e9e4ee"; g.fillRect(14, h - 16, nice * k, 4);
  g.font = font(11); g.fillStyle = "#bdb7ad"; g.fillText(t("x.essentials.blocks", { n: fmtNum(nice) }), 14, h - 28);
  g.font = font(13); g.textAlign = "center"; g.fillStyle = "#f5c74b"; g.fillText(t("x.essentials.dir.n"), w - 20, 20); g.textAlign = "left"; g.textBaseline = "alphabetic";
}
function esPlanHit(e) {
  const kind = e.target.id === "es-map-jails" ? "jails" : e.target.id === "es-map-warps" ? "warps" : null, v = kind && ES_PLAN[kind];
  if (!v) return null;
  const b = e.target.getBoundingClientRect(), x = e.clientX - b.left, z = e.clientY - b.top;
  let best = null, d0 = 16;
  for (const p of v.pts) { const d = Math.hypot(v.X_(p.at[0]) - x, v.Z_(p.at[2]) - z); if (d < d0) { d0 = d; best = p; } }
  return best ? [v, best] : null;
}
document.addEventListener("pointermove", (e) => { if (e.target.classList && e.target.classList.contains("es-map")) e.target.style.cursor = esPlanHit(e) ? "pointer" : ""; }, { passive: true });
document.addEventListener("click", (e) => { if (!e.target.classList || !e.target.classList.contains("es-map")) return; const hit = esPlanHit(e); if (hit) hit[0].pick(hit[1].id); });

/* ---------- onglet Warps ---------- */
const esWarpShown = (s) => (s.warps || []).filter((w) => !s.wq || esLow(w.name).includes(s.wq));
function esWarpsTab(s) {
  const sel = esFind(s.warps, s.wsel);
  return `<div class="es-top">${esWorlds(s, s.warps, "warps")}<div class="es-tools">${X.search("wsearch", s.wq, t("x.essentials.searchWarp"))}
      ${X.btn(t("x.essentials.newWarp"), "wnew", { kind: "primary", icon: "ender_pearl" })}</div></div>
    <div class="x-split wide">
      <div class="es-left">${esMapCard(s, "warps")}${X.card(t("x.essentials.warps"), esWarpRows(s), { icon: "oak_sign", part: "es-warps" })}</div>
      ${sel ? esWarpDetail(s, sel) : esWarpIdle(s)}
    </div>`;
}
function esWarpRows(s) {
  return X.rows(esWarpShown(s), (w) => X.row({
    icon: w.world ? worldIcon(w.world) : "barrier", act: "wsel", arg: w.name, on: w.name === s.wsel, r: w.world ? ES_C : "#6b6772",
    title: esc(w.name), sub: w.world ? `${esc(w.world)} · <span class="mono">${esPos(w)}</span>` : t("x.essentials.noWorld"),
    meta: w.owner ? `${head(w.owner, "head-24")}` : "",
  }), s.wq ? "x.noMatch" : "x.essentials.noWarps");
}
function esWarpIdle(s) {
  const list = s.warps || [], worlds = new Set(list.map((w) => w.world).filter(Boolean));
  return `<aside class="card x-detail es-idle" style="--r:${ES_C}">
    <div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("ender_pearl")}</div>
    <h2>${t("x.essentials.warps")}</h2><p class="x-detail-sub">${t("x.essentials.warpIdle", { n: list.length })}</p>
    <div class="x-stats">${X.stat(t("x.essentials.kpi.warps"), fmtNum(list.length), "ender_pearl")}${X.stat(t("x.essentials.worlds"), fmtNum(worlds.size), "grass_block")}
      ${X.stat(t("x.essentials.lost"), fmtNum(list.filter((w) => !w.world).length), "barrier")}</div>
    <div class="x-detail-act">${X.btn(t("x.essentials.newWarp"), "wnew", { kind: "primary", icon: "ender_pearl" })}</div></aside>`;
}
function esHeads(act, arg = "") {
  const online = (api.state.online || []).slice(0, 10);
  if (!online.length) return `<p class="dim">${t("x.essentials.nobodyOnline")}</p>`;
  return `<div class="es-heads">${online.map((p) => `<button class="es-hd" data-x-act="${act}" data-x-arg="${esc(p.name)}" title="${esc(t("x.essentials.sendThis", { name: p.name }))}">${head(p.name, "head-32")}<b>${esc(p.name)}</b></button>`).join("")}</div>`;
}
function esWarpDetail(s, w) {
  const ig = esInGame(), title = ig ? "" : t("x.essentials.notInGame");
  return X.detail({
    icon: "ender_pearl", r: ES_C, title: w.name, sub: w.world ? `${esc(w.world)} · <span class="mono">${esPos(w)}</span>` : t("x.essentials.noWorld"),
    tags: [w.world ? X.tag(esc(w.world), "green") : X.tag(t("x.essentials.noWorld"), "red"), w.owner ? X.tag(t("x.essentials.by", { name: esc(w.owner) })) : ""].filter(Boolean),
    stats: [[t("x.essentials.coords"), `<span class="mono">${esPos(w)}</span>`, "compass_16"], [t("x.essentials.facing"), w.world ? esFacing(w.yaw) : "—", "recovery_compass"],
      [t("x.world"), w.world ? esc(w.world) : "—", w.world ? worldIcon(w.world) : "barrier"], [t("x.essentials.owner"), w.owner ? esc(w.owner) : `<span class="dim">—</span>`, "name_tag"]],
    body: `<div class="es-sec"><h4>${t("x.essentials.sendHere")}</h4>${esHeads("wsend")}
      <button class="btn ghost es-small" data-x-act="wsend" data-x-arg="">${itemIcon("lead", "x-bi")}${t("x.essentials.sendOther")}</button></div>`,
    actions: `${X.btn(t("x.teleport"), "wtp", { icon: "ender_pearl", disabled: !ig, title })}${X.btn(t("x.essentials.moveHere"), "wmove", { icon: "lodestone", disabled: !ig, title })}
      ${X.btn(t("x.essentials.rename"), "wrename", { icon: "name_tag" })}${X.btn(t("x.delete"), "wdel", { kind: "danger", icon: "tnt" })}`,
  });
}

/* ---------- onglet Kits ---------- */
const esKitShown = (s) => (s.kits || []).filter((k) => !s.kq || esLow(k.name).includes(s.kq));
function esKitsTab(s) {
  const sel = esFind(s.kits, s.ksel), ig = esInGame();
  return `<div class="es-top"><p class="dim es-lead">${t("x.essentials.kitLead")}</p><div class="es-tools">${X.search("ksearch", s.kq, t("x.essentials.searchKit"))}
      ${X.btn(t("x.essentials.newKit"), "knew", { kind: "primary", icon: "bundle", disabled: !ig, title: ig ? "" : t("x.essentials.notInGame") })}</div></div>
    <div class="x-split">
      ${X.card(t("x.essentials.kits"), esKitGrid(s), { icon: "bundle", part: "es-kits" })}
      ${sel ? esKitDetail(s, sel) : esKitIdle(s)}
    </div>`;
}
function esKitGrid(s) {
  const list = esKitShown(s);
  if (!list.length) return X.empty(s.kq ? "x.noMatch" : "x.essentials.noKits", "bundle");
  return `<div class="es-kits">${list.map((k) => {
    const items = k.items || [], first = items.find((i) => i.icon) || {};
    return `<button class="es-kit ${k.name === s.ksel ? "on" : ""}" data-x-act="ksel" data-x-arg="${esc(k.name)}" style="--r:${esKitColor(k)}">
      <span class="es-kit-ic">${itemIcon(esIcon(first.icon))}</span>
      <span class="es-kit-txt"><b>${esc(k.name)}</b><small>${t("x.essentials.itemsN", { n: items.length })} · ${esc(esDelay(k.delay))}</small></span>
      <span class="es-kit-strip">${items.slice(0, 7).map((i) => `<i class="es-mini">${itemIcon(esIcon(i.icon))}${i.n > 1 ? `<b>${i.n}</b>` : ""}</i>`).join("")}${items.length > 7 ? `<i class="es-mini more">+${items.length - 7}</i>` : ""}</span>
      ${k.costText ? `<span class="es-kit-cost">${itemIcon("gold_nugget")}${esc(k.costText)}</span>` : ""}</button>`;
  }).join("")}</div>`;
}
function esKitIdle(s) {
  const list = s.kits || [];
  return `<aside class="card x-detail es-idle" style="--r:${ES_C}">
    <div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("bundle")}</div>
    <h2>${t("x.essentials.kits")}</h2><p class="x-detail-sub">${t("x.essentials.kitIdle", { n: list.length })}</p>
    <div class="x-stats">${X.stat(t("x.essentials.kpi.kits"), fmtNum(list.length), "bundle")}
      ${X.stat(t("x.essentials.paid"), fmtNum(list.filter((k) => k.cost > 0).length), "gold_ingot")}
      ${X.stat(t("x.essentials.onceKits"), fmtNum(list.filter((k) => k.delay < 0).length), "nether_star")}</div></aside>`;
}
function esItemTitle(i) {
  return [i.name || (i.icon ? niceName(i.icon) : ""), ...(i.meta || [])].filter(Boolean).join(" · ");
}
function esKitDetail(s, k) {
  const items = k.items || [], first = items.find((i) => i.icon) || {};
  const grid = `<div class="es-grid9">${items.map((i) => `<div class="es-it ${i.unknown ? "bad" : ""} ${(i.meta || []).length ? "ench" : ""}" title="${esc(esItemTitle(i))}">${itemIcon(esIcon(i.icon))}${i.n > 1 ? `<b>${i.n}</b>` : ""}</div>`).join("")}
    ${Array.from({ length: Math.max(0, 9 - (items.length % 9 || 9)) }, () => `<div class="es-it empty"></div>`).join("")}</div>`;
  const named = items.filter((i) => i.name || (i.meta || []).length);
  return X.detail({
    icon: esIcon(first.icon), r: esKitColor(k), title: k.name, sub: `<span class="mono">${esc(k.perm)}</span>`,
    tags: [X.tag(esc(esDelay(k.delay)), k.delay < 0 ? "gold" : "ether"), k.costText ? X.tag(esc(k.costText), "gold") : X.tag(t("x.essentials.free"), "green")],
    stats: [[t("x.essentials.items"), fmtNum(items.length), "bundle"], [t("x.essentials.delay"), esc(esDelay(k.delay)), "clock"],
      [t("x.essentials.cost"), k.costText ? esc(k.costText) : t("x.essentials.free"), "gold_ingot"]],
    body: `<div class="es-sec"><h4>${t("x.essentials.contents")} <em>${items.length}</em></h4>${items.length ? grid : `<p class="dim">${t("x.essentials.noItems")}</p>`}</div>
      ${named.length ? `<div class="es-sec"><h4>${t("x.essentials.special")}</h4><div class="es-named">${named.slice(0, 8).map((i) => `<div class="es-nm">${itemIcon(esIcon(i.icon))}<span><b>${esc(i.name || niceName(i.icon || "?"))}</b>${(i.meta || []).length ? `<small>${esc(i.meta.join(" · "))}</small>` : ""}</span></div>`).join("")}</div></div>` : ""}
      ${(k.commands || []).length || (k.money || []).length ? `<div class="es-sec"><h4>${t("x.essentials.alsoRuns")}</h4>${[...(k.money || []).map((m) => `<div class="es-cmd">${itemIcon("gold_nugget")}<code>${esc(m)}</code></div>`),
        ...(k.commands || []).map((c) => `<div class="es-cmd">${itemIcon("command_block")}<code>${esc(c)}</code></div>`)].join("")}</div>` : ""}`,
    actions: `${X.btn(t("x.give"), "kgive", { kind: "primary", icon: "bundle" })}${X.btn(t("x.essentials.changeDelay"), "kdelay", { icon: "clock" })}${X.btn(t("x.delete"), "kdel", { kind: "danger", icon: "tnt" })}`,
  });
}

/* ---------- onglet Joueurs ---------- */
function esPlayersTab(s) {
  return `<div class="x-split wide">
    ${X.card(t("x.essentials.players"), esPlayerRows(s), { icon: "name_tag", part: "es-players", tools: X.search("psearch", s.pq, t("x.essentials.findPlayer")) })}
    ${s.psel ? (s.player ? esPlayerDetail(s, s.player) : `<aside class="card x-detail">${X.loading()}</aside>`) : esPlayerIdle(s)}
  </div>`;
}
function esFlags(p) {
  return [p.muted ? X.tag(t("x.essentials.muted"), "red") : "", p.jailed ? X.tag(t("x.essentials.jailed"), "red") : "", p.god ? X.tag(t("x.essentials.god"), "gold") : "",
    p.afk ? X.tag(t("x.essentials.afk"), "blue") : ""].filter(Boolean).join("");
}
function esPlayerRows(s) {
  const list = s.plist || [];
  return X.rows(list, (p) => X.row({
    who: p.name, act: "psel", arg: p.name, on: p.name === s.psel, r: p.online ? ES_C : "#6b6772",
    title: `${esc(p.name)}${p.nick && p.nick !== p.name ? ` <span class="es-nick">~${esc(p.nick)}</span>` : ""}`,
    sub: p.online ? `<span class="es-on">${t("x.essentials.online")}</span>` : t("x.essentials.offline"), meta: esFlags(p),
  }), s.pq ? "x.essentials.noPlayer" : "x.essentials.nobodyOnline");
}
function esPlayerIdle(s) {
  const n = s.ov.counts || {};
  return `<aside class="card x-detail es-idle" style="--r:${ES_C}">
    <div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("name_tag")}</div>
    <h2>${t("x.essentials.players")}</h2><p class="x-detail-sub">${t("x.essentials.playerIdle")}</p>
    <div class="x-stats">${X.stat(t("x.essentials.online"), fmtNum(n.online || 0), "emerald")}${X.stat(t("x.essentials.kpi.users"), fmtNum(n.users || 0), "totem_of_undying")}
      ${X.stat(t("x.essentials.mutedNow"), fmtNum(n.muted || 0), "bell")}${X.stat(t("x.essentials.jailedNow"), fmtNum(n.jailed || 0), "iron_bars")}</div></aside>`;
}
function esState(icon, label, on, kind, value, act) {
  const tag = act ? "button" : "div";
  return `<${tag} class="es-st ${on ? `on ${kind}` : ""}"${act ? ` data-x-act="${act}"` : ""}>${itemIcon(icon)}<span>${label}</span><b>${value}</b></${tag}>`;
}
function esPlayerDetail(s, p) {
  const yes = t("x.yes"), no = t("x.no");
  const homes = p.homes || [], ig = esInGame();
  const nick = p.nickRaw ? `<span class="es-nickbig">${esLegacy(p.nickRaw)}</span>` : "";
  return X.detail({
    head: p.name, r: p.online ? ES_C : "#8d8993", title: p.name,
    sub: `${nick}${nick ? " · " : ""}${p.online ? `<span class="es-on">${t("x.essentials.online")}</span>${p.world ? ` · ${esc(p.world)}` : ""}` : t("x.essentials.lastSeen", { when: esc(esDate(p.lastLogout || p.lastLogin)) })}`,
    tags: [p.op ? X.tag(t("x.essentials.op"), "gold") : "", p.banned ? X.tag(t("x.essentials.banned"), "red") : "", p.vanished ? X.tag(t("x.essentials.vanished"), "ether") : ""].filter(Boolean),
    stats: [[t("x.essentials.money"), p.moneyText ? esc(p.moneyText) : "—", "gold_ingot"], [t("x.essentials.homes"), fmtNum(homes.length), "oak_door"],
      [t("x.essentials.firstSeen"), esc(esDate(p.firstPlayed)), "clock"], [t("x.essentials.lastLogin"), esc(esDate(p.lastLogin)), "compass"],
      [t("x.essentials.ip"), p.ip ? `<span class="mono">${esc(p.ip)}</span>` : "—", "spyglass"]],
    body: `<div class="es-states">
        ${esState("bell", t("x.essentials.muted"), p.muted, "bad", p.muted ? (p.muteUntil ? esc(esSpan((p.muteUntil - Date.now()) / 1000)) : "∞") : no)}
        ${esState("iron_bars", t("x.essentials.jailed"), p.jailed, "bad", p.jailed ? esc(p.jail || yes) : no)}
        ${esState("totem_of_undying", t("x.essentials.god"), p.god, "gold", p.god ? yes : no, "pgod")}
        ${esState("feather", t("x.essentials.fly"), p.fly, "blue", p.online ? (p.fly ? yes : no) : "—")}
        ${esState("clock", t("x.essentials.afk"), p.afk, "blue", p.online ? (p.afk ? esc(esSpan((Date.now() - (p.afkSince || Date.now())) / 1000)) : no) : "—")}
        ${esState("ender_eye", t("x.essentials.vanished"), p.vanished, "ether", p.online ? (p.vanished ? yes : no) : "—")}</div>
      ${p.muted ? `<div class="es-note bad">${itemIcon("bell")}<span><b>${t("x.essentials.mutedNote", { left: esc(esLeft(p.muteUntil)) })}</b>${p.muteReason ? `<small>${esc(p.muteReason)}</small>` : ""}</span></div>` : ""}
      ${p.jailed ? `<div class="es-note bad">${itemIcon("iron_bars")}<span><b>${t("x.essentials.jailedNote", { jail: esc(p.jail || "?"), left: esc(esLeft(p.jailUntil)) })}</b></span></div>` : ""}
      <div class="es-sec"><h4>${t("x.essentials.homes")} <em>${homes.length}</em></h4>${homes.length ? `<div class="es-homes">${homes.map((h) => `<div class="es-home">
          ${itemIcon(h.world ? worldIcon(h.world) : "barrier")}<span><b>${esc(h.name)}</b><small>${h.world ? `${esc(h.world)} · <span class="mono">${esPos(h)}</span>` : t("x.essentials.noWorld")}</small></span>
          <button class="es-ic" data-x-act="phome" data-x-arg="${esc(h.name)}" title="${esc(ig ? t("x.teleport") : t("x.essentials.notInGame"))}"${ig && h.world ? "" : " disabled"}>➜</button>
          <button class="es-ic del" data-x-act="phomedel" data-x-arg="${esc(h.name)}" title="${esc(t("x.delete"))}">×</button></div>`).join("")}</div>` : `<p class="dim">${t("x.essentials.noHomes")}</p>`}</div>`,
    actions: `${p.muted ? X.btn(t("x.essentials.unmute"), "punmute", { icon: "note_block" }) : X.btn(t("x.essentials.mute"), "pmute", { icon: "bell" })}
      ${p.jailed ? X.btn(t("x.essentials.release"), "punjail", { icon: "oak_door" }) : X.btn(t("x.essentials.jail"), "pjail", { icon: "iron_bars" })}
      ${X.btn(t("x.essentials.nick"), "pnick", { icon: "name_tag" })}${X.btn(p.god ? t("x.essentials.godOffBtn") : t("x.essentials.godOnBtn"), "pgod", { icon: "totem_of_undying" })}
      ${p.banned ? "" : X.btn(t("x.essentials.ban"), "pban", { kind: "danger", icon: "barrier" })}`,
  });
}

/* ---------- onglet Prisons ---------- */
function esJailsTab(s) {
  const sel = esFind(s.jails, s.jsel);
  return `<div class="es-top">${esWorlds(s, s.jails, "jails")}<div class="es-tools">${X.btn(t("x.essentials.newJail"), "jnew", { kind: "primary", icon: "iron_bars" })}</div></div>
    <div class="x-split wide">
      <div class="es-left">${esMapCard(s, "jails")}${X.card(t("x.essentials.jails"), X.rows(s.jails || [], (j) => X.row({
        icon: "iron_bars", act: "jsel", arg: j.name, on: j.name === s.jsel, r: j.world ? ES_JAIL : "#6b6772", title: esc(j.name),
        sub: j.world ? `${esc(j.world)} · <span class="mono">${esPos(j)}</span>` : t("x.essentials.noWorld"),
        meta: `${(j.prisoners || []).slice(0, 4).map((n) => head(n, "head-24")).join("")}${X.tag(t("x.essentials.prisonersN", { n: (j.prisoners || []).length }), (j.prisoners || []).length ? "red" : "")}`,
      }), "x.essentials.noJails"), { icon: "writable_book" })}</div>
      ${sel ? esJailDetail(s, sel) : `<aside class="card x-detail es-idle" style="--r:${ES_JAIL}"><div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("iron_bars")}</div>
        <h2>${t("x.essentials.jails")}</h2><p class="x-detail-sub">${t("x.essentials.jailIdle", { n: (s.jails || []).length })}</p>
        <div class="x-stats">${X.stat(t("x.essentials.kpi.jails"), fmtNum((s.jails || []).length), "iron_bars")}${X.stat(t("x.essentials.jailedNow"), fmtNum(s.ov.counts.jailed || 0), "name_tag")}</div>
        <div class="x-detail-act">${X.btn(t("x.essentials.newJail"), "jnew", { kind: "primary", icon: "iron_bars" })}</div></aside>`}
    </div>`;
}
function esJailDetail(s, j) {
  const ig = esInGame(), title = ig ? "" : t("x.essentials.notInGame"), pr = j.prisoners || [];
  return X.detail({
    icon: "iron_bars", r: ES_JAIL, title: j.name, sub: j.world ? `${esc(j.world)} · <span class="mono">${esPos(j)}</span>` : t("x.essentials.noWorld"),
    tags: [X.tag(t("x.essentials.prisonersN", { n: pr.length }), pr.length ? "red" : "")],
    stats: [[t("x.essentials.coords"), `<span class="mono">${esPos(j)}</span>`, "compass_16"], [t("x.world"), j.world ? esc(j.world) : "—", j.world ? worldIcon(j.world) : "barrier"],
      [t("x.essentials.prisoners"), fmtNum(pr.length), "name_tag"]],
    body: `<div class="es-sec"><h4>${t("x.essentials.prisoners")} <em>${pr.length}</em></h4>${pr.length ? `<div class="es-homes">${pr.map((n) => `<div class="es-home">${head(n, "head-24")}<span><b>${esc(n)}</b></span>
        <button class="btn ghost es-small" data-x-act="jfree" data-x-arg="${esc(n)}">${t("x.essentials.release")}</button></div>`).join("")}</div>` : `<p class="dim">${t("x.essentials.noPrisoner")}</p>`}
      <button class="btn ghost es-small" data-x-act="jto">${itemIcon("iron_bars", "x-bi")}${t("x.essentials.jailSomeone")}</button></div>`,
    actions: `${X.btn(t("x.teleport"), "jtp", { icon: "ender_pearl", disabled: !ig, title })}${X.btn(t("x.essentials.moveHere"), "jmove", { icon: "lodestone", disabled: !ig, title })}
      ${X.btn(t("x.delete"), "jdel", { kind: "danger", icon: "tnt" })}`,
  });
}

/* ---------- onglet Sanctions ---------- */
function esBanRows(s) {
  const list = ((s.sanctions || {}).bans || []).filter((b) => !s.bq || esLow(b.name).includes(s.bq) || esLow(b.reason).includes(s.bq));
  return X.rows(list, (b) => X.row({
    who: b.name, r: b.expires ? "#f5c74b" : ES_JAIL, title: esc(b.name),
    sub: `${b.reason ? esc(b.reason) : `<span class="dim">${t("x.essentials.noReason")}</span>`} · ${t("x.essentials.by", { name: esc(b.source || "?") })} · ${esc(esDate(b.created))}`,
    meta: X.tag(esc(esLeft(b.expires)), b.expires ? "gold" : "red"),
    actions: X.btn(t("x.essentials.pardon"), "bpardon", { arg: b.name, icon: "golden_apple" }),
  }), s.bq ? "x.noMatch" : "x.essentials.noBans");
}
function esSanctionsTab(s) {
  const sc = s.sanctions || { bans: [], muted: [], jailed: [] };
  const small = (list, fn, empty) => X.rows(list, fn, empty);
  return `<div class="x-split">
    ${X.card(t("x.essentials.bans"), esBanRows(s), { icon: "barrier", part: "es-bans",
      tools: `${X.search("bsearch", s.bq, t("x.essentials.searchBan"))}${X.btn(t("x.essentials.ban"), "bnew", { kind: "danger", icon: "barrier" })}` })}
    <div class="x-side es-side">
      ${X.card(t("x.essentials.mutedNow"), small(sc.muted, (m) => X.row({ who: m.name, act: "sopen", arg: m.name, r: "#f5c74b", title: esc(m.name),
        sub: m.reason ? esc(m.reason) : t("x.essentials.noReason"), meta: X.tag(esc(esLeft(m.until)), m.until ? "gold" : "red") }), "x.essentials.noMuted"), { icon: "bell" })}
      ${X.card(t("x.essentials.jailedNow"), small(sc.jailed, (j) => X.row({ who: j.name, act: "sopen", arg: j.name, r: ES_JAIL, title: esc(j.name),
        sub: esc(j.jail || "?"), meta: X.tag(esc(esLeft(j.until)), j.until ? "gold" : "red") }), "x.essentials.noJailed"), { icon: "iron_bars" })}
    </div></div>`;
}

/* ---------- fenêtres ---------- */
const ES_NAME = /^[A-Za-z0-9_-]{1,32}$/;
const esNameErr = (v, list) => (!ES_NAME.test(v) || /^\d+$/.test(v) ? t("x.err.name") : (list || []).some((x) => esLow(x.name) === esLow(v)) ? t("x.err.exists") : null);
async function esPlaceDialog(s, kind) {
  const jails = kind === "jails", here = api.mode !== "live" || api.me.inGame;
  const me = (api.state.online || []).find((p) => p.name === api.me.name);
  const at = me ? [Math.round(me.x), Math.round(me.y), Math.round(me.z)] : [0, 64, 0];
  const p = X.dialog({
    title: t(jails ? "x.essentials.newJail" : "x.essentials.newWarp"), lead: t(jails ? "x.essentials.newJailLead" : "x.essentials.newWarpLead"),
    icon: jails ? "iron_bars" : "ender_pearl", color: ES_C, ok: t("x.create"),
    body: `${X.f.text("name", t("x.name"), "", { ph: jails ? "prison" : "spawn", hint: t("x.essentials.nameHint"), max: 32, mono: true, wide: true })}
      ${X.f.toggle("here", t("x.essentials.here"), here, here ? t("x.essentials.hereHint") : t("x.essentials.notInGame"))}
      <div class="es-where" style="grid-column:1/-1;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 14px">
      ${X.f.select("world", t("x.world"), jails ? s.jworld : s.world, (s.ov.worlds || []).map((w) => w.name))}
      ${X.f.num("yaw", t("x.essentials.facing"), 0, { min: -180, max: 180, hint: t("x.essentials.yawHint") })}
      ${X.f.xyz("at", t("x.essentials.coords"), at)}</div>`,
    check: (v) => esNameErr(v.name, jails ? s.jails : s.warps) || (v.here && !here ? t("x.essentials.err.ingame") : null),
  });
  const form = document.getElementById("x-dialog"), box = form && form.querySelector('[name="here"]');
  const sync = () => form.querySelector(".es-where").classList.toggle("es-off", box.checked);
  if (box) { box.addEventListener("change", sync); sync(); }
  const v = await p;
  if (!v) return;
  await X.post(esId, `${kind}/create`, { name: v.name, here: v.here, world: v.world, at: v.at, yaw: v.yaw || 0 });
  await esRefresh(s, kind);
  if (jails) { s.jsel = v.name.toLowerCase(); const j = esFind(s.jails, s.jsel); if (j && j.world) s.jworld = j.world; }
  else { s.wsel = v.name; const w = esFind(s.warps, v.name); if (w && w.world) s.world = w.world; }
  toast(t("x.essentials.created", { name: v.name })); X.render();
}
async function esSendDialog(s, who) {
  const w = esFind(s.warps, s.wsel); if (!w) return;
  let name = who;
  if (!name) {
    const v = await X.dialog({ title: t("x.essentials.sendTitle", { name: esc(w.name) }), lead: t("x.essentials.sendLead"), icon: "lead", color: ES_C, ok: t("x.essentials.send"),
      body: X.f.player("player", t("x.player")), check: (v) => (/^[A-Za-z0-9_]{1,16}$/.test(v.player) ? null : t("x.err.player")) });
    if (!v) return;
    name = v.player;
  }
  await X.post(esId, `warps/${esPath(w.name)}/send`, { player: name });
  toast(t("x.essentials.sent", { name, warp: w.name }));
}
async function esRenameDialog(s) {
  const w = esFind(s.warps, s.wsel); if (!w) return;
  const v = await X.dialog({ title: t("x.essentials.renameTitle", { name: esc(w.name) }), icon: "name_tag", color: ES_C,
    body: X.f.text("to", t("x.essentials.newName"), w.name, { hint: t("x.essentials.nameHint"), max: 32, mono: true, wide: true }),
    check: (v) => (v.to === w.name ? null : esNameErr(v.to, (s.warps || []).filter((x) => x !== w))) });
  if (!v || v.to === w.name) return;
  await X.post(esId, `warps/${esPath(w.name)}/rename`, { to: v.to });
  await esRefresh(s, "warps"); s.wsel = v.to;
  toast(t("x.essentials.renamed", { name: v.to })); X.render();
}
function esDelayFields(delay = 0) {
  const unit = delay > 0 && delay % 86400 === 0 ? 86400 : delay > 0 && delay % 3600 === 0 ? 3600 : delay > 0 && delay % 60 === 0 ? 60 : 1;
  return `${X.f.num("dn", t("x.essentials.delay"), delay > 0 ? delay / unit : 0, { min: 0, max: 1000000 })}
    ${X.f.select("du", t("x.essentials.unit"), unit, [[1, t("x.essentials.u.s")], [60, t("x.essentials.u.m")], [3600, t("x.essentials.u.h")], [86400, t("x.essentials.u.d")]])}
    ${X.f.toggle("once", t("x.essentials.onceOnly"), delay < 0, t("x.essentials.onceHint"))}`;
}
const esDelayOf = (v) => (v.once ? -1 : Math.max(0, Math.min(31536000, Math.round((Number(v.dn) || 0) * Number(v.du || 1)))));
async function esKitNew(s) {
  const v = await X.dialog({ title: t("x.essentials.newKit"), lead: t("x.essentials.newKitLead"), icon: "bundle", color: ES_C, ok: t("x.create"),
    body: `${X.f.text("name", t("x.name"), "", { ph: "starter", hint: t("x.essentials.kitNameHint"), max: 32, mono: true, wide: true })}${esDelayFields(0)}`,
    check: (v) => esNameErr(v.name, s.kits) });
  if (!v) return;
  await X.post(esId, "kits/create", { name: v.name.toLowerCase(), delay: esDelayOf(v) });
  await esRefresh(s, "kits"); s.ksel = v.name.toLowerCase();
  toast(t("x.essentials.created", { name: s.ksel })); X.render();
}
async function esKitDelay(s) {
  const k = esFind(s.kits, s.ksel); if (!k) return;
  const v = await X.dialog({ title: t("x.essentials.delayTitle", { name: esc(k.name) }), lead: t("x.essentials.delayLead"), icon: "clock", color: ES_C, body: esDelayFields(k.delay) });
  if (!v) return;
  await X.post(esId, `kits/${esPath(k.name)}/delay`, { delay: esDelayOf(v) });
  await esRefresh(s, "kits"); toast(t("x.saved")); X.render();
}
async function esKitGive(s) {
  const k = esFind(s.kits, s.ksel); if (!k) return;
  const v = await X.dialog({ title: t("x.essentials.giveTitle", { name: esc(k.name) }), lead: t("x.essentials.giveLead"), icon: "bundle", color: ES_C, ok: t("x.give"),
    body: X.f.player("player", t("x.player")), check: (v) => (/^[A-Za-z0-9_]{1,16}$/.test(v.player) ? null : t("x.err.player")) });
  if (!v) return;
  await X.post(esId, `kits/${esPath(k.name)}/give`, { player: v.player });
  toast(t("x.essentials.given", { name: k.name, player: v.player }));
}
async function esMuteDialog(s) {
  const p = s.player;
  const v = await X.dialog({ title: t("x.essentials.muteTitle", { name: esc(p.name) }), lead: t("x.essentials.muteLead"), icon: "bell", color: ES_C, ok: t("x.essentials.mute"), danger: true,
    body: `${esDur(t("x.essentials.duration"), { n: 1, unit: 3600 })}${X.f.text("reason", t("x.essentials.reason"), "", { ph: t("x.essentials.reasonPh"), max: 160, wide: true })}` });
  if (!v) return;
  await esPlayerPost(s, "mute", { secs: esSecs(v), reason: v.reason }, t("x.essentials.mutedDone", { name: p.name }));
}
async function esJailDialog(s, who, jail) {
  if (!s.jails) s.jails = await X.get(esId, "jails");
  if (!s.jails.length) { toast(t("x.essentials.err.jail"), true); return; }
  const v = await X.dialog({ title: who ? t("x.essentials.jailTitle", { name: esc(who) }) : t("x.essentials.jailSomeone"), lead: t("x.essentials.jailLead"), icon: "iron_bars", color: ES_C,
    ok: t("x.essentials.jail"), danger: true,
    body: `${who ? `<input type="hidden" name="player" value="${esc(who)}">` : X.f.player("player", t("x.player"))}
      ${X.f.select("jail", t("x.essentials.jailName"), jail || s.jails[0].name, s.jails.map((j) => j.name), { wide: !!who })}${esDur(t("x.essentials.duration"), { n: 1, unit: 3600 })}`,
    check: (v) => (/^[A-Za-z0-9_]{1,16}$/.test(v.player) ? null : t("x.err.player")) });
  if (!v) return;
  const body = { jail: v.jail, secs: esSecs(v) };
  if (s.player && s.player.name === v.player) await esPlayerPost(s, "jail", body, t("x.essentials.jailedDone", { name: v.player, jail: v.jail }));
  else { await X.post(esId, `player/${esPath(v.player)}/jail`, body); toast(t("x.essentials.jailedDone", { name: v.player, jail: v.jail })); }
  await new Promise((r) => setTimeout(r, api.mode === "live" ? 600 : 0)); // la prison est notée quand le joueur y arrive
  await esRefresh(s, "jails").catch(() => {}); X.render();
}
async function esNickDialog(s) {
  const p = s.player, max = s.ov.maxNick || 16;
  const d = X.dialog({ title: t("x.essentials.nickTitle", { name: esc(p.name) }), lead: t("x.essentials.nickLead", { n: max }), icon: "name_tag", color: ES_C,
    body: `${X.f.text("nick", t("x.essentials.nick"), p.nickRaw || "", { colors: "legacy", ph: "&dLuna&5ria", hint: t("x.essentials.nickHint"), max: 64, wide: true })}
      <div class="x-field wide"><span>${t("x.essentials.preview")}</span><div class="es-prev" id="es-nickprev">${esLegacy(p.nickRaw || p.name)}</div></div>` });
  const inp = document.querySelector('#x-dialog [name="nick"]');
  if (inp) inp.addEventListener("input", () => { document.getElementById("es-nickprev").innerHTML = esLegacy(inp.value || p.name); });
  const v = await d;
  if (!v) return;
  await esPlayerPost(s, "nick", { nick: v.nick }, v.nick ? t("x.essentials.nickDone", { name: p.name }) : t("x.essentials.nickRemoved", { name: p.name }));
}
async function esBanDialog(s, who) {
  const v = await X.dialog({ title: who ? t("x.essentials.banTitle", { name: esc(who) }) : t("x.essentials.ban"), lead: t("x.essentials.banLead"), icon: "barrier", color: ES_C,
    ok: t("x.essentials.ban"), danger: true,
    body: `${who ? `<input type="hidden" name="player" value="${esc(who)}">` : X.f.player("player", t("x.player"))}
      ${esDur(t("x.essentials.duration"), { n: 7, unit: 86400 })}${X.f.text("reason", t("x.essentials.reason"), "", { ph: t("x.essentials.reasonPh"), max: 200, wide: true })}`,
    check: (v) => (/^[A-Za-z0-9_]{1,16}$/.test(v.player) ? null : t("x.err.player")) });
  if (!v) return;
  await X.post(esId, "bans/add", { player: v.player, secs: esSecs(v), reason: v.reason });
  toast(t("x.essentials.bannedDone", { name: v.player }));
  if (s.player && s.player.name === v.player) s.player = await X.get(esId, `player/${encodeURIComponent(v.player)}`).catch(() => s.player);
  await esRefresh(s, "sanctions"); X.render();
}

/* ---------- maquette (sans plugin) : un petit serveur qui retient ce qu'on y fait ---------- */
const ES_DEMO = (() => {
  const now = Date.now(), H = 3600e3, D = 86400e3;
  const I = (icon, n = 1, name = null, meta = []) => ({ icon, n, name, meta });
  return {
    warps: [["spawn", 0, 72, 0, 180, "Hugo"], ["shop", 46, 69, -28, 90, "Lunaria"], ["arena", -58, 66, 44, 0, "Kryos"], ["mine", 64, 41, 52, -90, "Hugo"],
      ["farms", -34, 68, -62, 180, "Mira_"], ["parkour", 18, 90, 70, 0, "Batoo"], ["lunaria_base", 880, 70, 1210, 45, "Lunaria"], ["nether_hub", 8, 70, 8, 0, "Hugo", "world_nether"],
      ["end_gate", 100, 49, 0, -90, "Hugo", "world_the_end"]].map(([name, x, y, z, yaw, owner, world = "world"]) => ({ name, world, x, y, z, yaw, owner })),
    jails: [{ name: "prison", world: "world", x: -84, y: 58, z: 92, yaw: 0 }, { name: "cells", world: "world", x: 14, y: 31, z: -98, yaw: 90 }],
    kits: [
      { name: "starter", delay: 0, cost: 0, costText: null, items: [I("stone_sword"), I("stone_pickaxe"), I("stone_axe"), I("stone_shovel"), I("bread", 16), I("torch", 32), I("oak_log", 16)], commands: [], money: ["$100"] },
      { name: "tools", delay: 600, cost: 0, costText: null, items: [I("iron_pickaxe", 1, null, ["efficiency:2"]), I("iron_axe"), I("iron_shovel"), I("shears")], commands: [], money: [] },
      { name: "warrior", delay: 3600, cost: 250, costText: "$250.00", items: [I("iron_helmet"), I("iron_chestplate"), I("iron_leggings"), I("iron_boots"), I("iron_sword", 1, "Blade of Dawn", ["sharpness:2"]),
        I("bow", 1, null, ["power:1"]), I("arrow", 32), I("golden_apple", 3), I("splash_potion", 2)], commands: [], money: [] },
      { name: "vip", delay: 86400, cost: 0, costText: null, items: [I("diamond_helmet"), I("diamond_chestplate"), I("diamond_leggings"), I("diamond_boots"), I("diamond_sword", 1, "Nyx Edge", ["sharpness:4", "unbreaking:3"]),
        I("diamond_pickaxe", 1, "Gigadrill", ["efficiency:5", "fortune:3"]), I("elytra"), I("firework_rocket", 16), I("ender_pearl", 8), I("experience_bottle", 32), I("golden_apple", 8)], commands: ["/broadcast {USERNAME} claimed the VIP kit!"], money: ["$1000"] },
      { name: "builder", delay: 1800, cost: 50, costText: "$50.00", items: [I("stone_bricks", 64), I("oak_planks", 64), I("glass", 32), I("bricks", 32), I("lantern", 8), I("scaffolding", 32), I("ladder", 16)], commands: [], money: [] },
      { name: "food", delay: 1200, cost: 0, costText: null, items: [I("cooked_beef", 16), I("baked_potato", 16), I("apple", 8), I("cake")], commands: [], money: [] },
      { name: "welcome", delay: -1, cost: 0, costText: null, items: [I("written_book", 1, "Server rules"), I("compass"), I("map"), I("cooked_chicken", 8)], commands: ["/msg {USERNAME} Welcome to Survie Nyx!"], money: ["$500"] },
    ].map((k) => ({ ...k, perm: `essentials.kits.${k.name}` })),
    bans: [{ name: "Griefer99", reason: "Griefing at spawn", source: "Hugo", created: now - 3 * D, expires: null },
      { name: "SpamKing", reason: "Spam and ads in chat", source: "Lunaria", created: now - 20 * H, expires: now + 6 * D },
      { name: "Xr4yer", reason: "X-ray (confirmed by CoreProtect)", source: "Kryos", created: now - 2 * H, expires: now + 29 * D },
      { name: "Duper_", reason: "Item duping", source: "[Console]", created: now - 12 * D, expires: null }],
    muted: { Vexy: { until: now + 25 * 60e3, reason: "Caps lock in chat" } },
    jailed: { Tarkan: { jail: "prison", until: now + 2 * H } },
    god: { Hugo: true }, nicks: { Hugo: "&5Hugo&d✦", Lunaria: "&bLuna&3ria" }, homes: {},
    offline: ["Griefer99", "SpamKing", "Xr4yer", "Duper_", "OldTimer", "Nyxia_", "Brumm", "Calypso"],
  };
})();
function esDemoHomes(name) {
  if (!ES_DEMO.homes[name]) {
    const h = hash(name), n = 1 + (h % 3), names = ["home", "base", "farm", "mine", "nether"];
    ES_DEMO.homes[name] = Array.from({ length: n }, (_, i) => ({ name: names[(h >> (i * 3)) % names.length] + (i ? i : ""), world: i === 2 ? "world_nether" : "world",
      x: ((h >> (i * 5)) % 900) - 450, y: 64 + (h % 20), z: ((h >> (i * 7)) % 900) - 450, yaw: 0 }));
  }
  return ES_DEMO.homes[name];
}
function esDemoPlayer(name) {
  const on = (api.state.online || []).find((p) => p.name === name), h = hash(name), now = Date.now();
  const mu = ES_DEMO.muted[name], ja = ES_DEMO.jailed[name], nick = ES_DEMO.nicks[name];
  const money = Math.round(((h % 400000) / 10 + 120) * 100) / 100;
  return { name, uuid: "", online: !!on, op: name === "Hugo", nick: nick ? nick.replace(/&./g, "") : null, nickRaw: nick || null,
    money, moneyText: `$${money.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, homes: esDemoHomes(name),
    muted: !!mu, muteUntil: mu ? mu.until : null, muteReason: mu ? mu.reason : null, jailed: !!ja, jail: ja ? ja.jail : null, jailUntil: ja ? ja.until : null,
    god: !!ES_DEMO.god[name], banned: ES_DEMO.bans.some((b) => b.name === name),
    ...(on ? { fly: name === "Hugo" || h % 5 === 0, flying: false, afk: h % 4 === 1, afkSince: now - (h % 30) * 60e3, vanished: false, world: on.world, at: [on.x, on.y, on.z] } : {}),
    lastLogin: now - (on ? (on.playMinutes % 300) * 60e3 : (h % 30) * 86400e3 + 3 * 3600e3), lastLogout: on ? now - 86400e3 * (1 + h % 4) : now - (h % 30) * 86400e3,
    firstPlayed: now - (40 + h % 300) * 86400e3, ip: `192.168.•.•` };
}
function esDemo(method, path, body) {
  const D = ES_DEMO, p = path.split("/").map((x) => decodeURIComponent(x)), now = Date.now();
  const online = (api.state.online || []).map((o) => o.name);
  if (method === "GET") {
    if (path === "overview") return { version: "2.22.0", currency: "$", betterKits: false, maxNick: 16,
      counts: { warps: D.warps.length, kits: D.kits.length, jails: D.jails.length, users: 248, online: online.length, bans: D.bans.length,
        muted: Object.keys(D.muted).filter((n) => online.includes(n)).length, jailed: Object.keys(D.jailed).filter((n) => online.includes(n)).length },
      worlds: [{ name: "world", env: "normal" }, { name: "world_nether", env: "nether" }, { name: "world_the_end", env: "the_end" }] };
    if (path === "warps") return D.warps;
    if (path === "kits") return D.kits;
    if (path === "jails") return D.jails.map((j) => ({ ...j, prisoners: Object.entries(D.jailed).filter(([, v]) => v.jail === j.name).map(([n]) => n) }));
    if (path === "players") {
      const q = esLow(body.q);
      const rows = online.filter((n) => !q || esLow(n).includes(q)).map((n) => ({ name: n, online: true, nick: D.nicks[n] ? D.nicks[n].replace(/&./g, "") : null,
        muted: !!D.muted[n], jailed: !!D.jailed[n], god: !!D.god[n], afk: hash(n) % 4 === 1 }));
      if (q) D.offline.filter((n) => esLow(n).includes(q)).forEach((n) => rows.push({ name: n, online: false }));
      return rows;
    }
    if (p[0] === "player") return esDemoPlayer(p[1]);
    if (path === "sanctions") return { bans: D.bans,
      muted: Object.entries(D.muted).map(([name, v]) => ({ name, until: v.until, reason: v.reason })),
      jailed: Object.entries(D.jailed).map(([name, v]) => ({ name, jail: v.jail, until: v.until })) };
    return undefined;
  }
  const me = (api.state.online || []).find((o) => o.name === api.me.name) || { world: "world", x: 0, y: 64, z: 0 };
  const place = () => (body.here ? { world: me.world, x: Math.round(me.x), y: Math.round(me.y), z: Math.round(me.z), yaw: 0 } : { world: body.world, x: body.at[0], y: body.at[1], z: body.at[2], yaw: body.yaw || 0 });
  if (p[0] === "warps" || p[0] === "jails") {
    const list = D[p[0]];
    if (p[1] === "create") { list.push({ name: p[0] === "jails" ? body.name.toLowerCase() : body.name, ...place(), owner: api.me.name }); return { ok: true }; }
    const it = list.find((x) => x.name === p[1]);
    if (!it) throw new Error("missing");
    if (p[2] === "rename") it.name = body.to;
    if (p[2] === "move") Object.assign(it, { world: me.world, x: Math.round(me.x), y: Math.round(me.y), z: Math.round(me.z) });
    if (p[2] === "delete") list.splice(list.indexOf(it), 1);
    return { ok: true };
  }
  if (p[0] === "kits") {
    if (p[1] === "create") {
      D.kits.push({ name: body.name, delay: body.delay, cost: 0, costText: null, perm: `essentials.kits.${body.name}`, commands: [], money: [],
        items: [["diamond_sword", 1], ["iron_chestplate", 1], ["shield", 1], ["cooked_beef", 24], ["torch", 48], ["ender_pearl", 4]].map(([icon, n]) => ({ icon, n, name: null, meta: [] })) });
      return { ok: true };
    }
    const k = D.kits.find((x) => x.name === p[1]);
    if (!k) throw new Error("missing");
    if (p[2] === "delay") k.delay = body.delay;
    if (p[2] === "delete") D.kits.splice(D.kits.indexOf(k), 1);
    if (p[2] === "give" && !online.includes(body.player)) throw new Error("offline");
    return { ok: true };
  }
  if (p[0] === "player") {
    const n = p[1];
    if (p[2] === "mute") D.muted[n] = { until: body.secs ? now + body.secs * 1000 : null, reason: body.reason || null };
    if (p[2] === "unmute") delete D.muted[n];
    if (p[2] === "jail") D.jailed[n] = { jail: body.jail, until: body.secs ? now + body.secs * 1000 : null };
    if (p[2] === "unjail") delete D.jailed[n];
    if (p[2] === "nick") { if (body.nick) D.nicks[n] = body.nick; else delete D.nicks[n]; }
    if (p[2] === "god") D.god[n] = !!body.on;
    if (p[2] === "home" && p[4] === "delete") ES_DEMO.homes[n] = esDemoHomes(n).filter((h) => h.name !== p[3]);
    return esDemoPlayer(n);
  }
  if (p[0] === "bans") {
    if (p[1] === "add") { D.bans.unshift({ name: body.player, reason: body.reason || null, source: api.me.name, created: now, expires: body.secs ? now + body.secs * 1000 : null }); return { ok: true }; }
    if (p[2] === "pardon") D.bans = D.bans.filter((b) => b.name !== p[1]);
    return { ok: true };
  }
  return undefined;
}
