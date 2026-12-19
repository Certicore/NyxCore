/* NyxCore — panneau web.
   Les données viennent de `api` : en direct depuis le plugin (GET/POST /api/...), ou factices quand la page est ouverte
   sans le plugin (maquette locale). Les vues lisent toutes les mêmes champs, quel que soit le mode. */
"use strict";

const I = (name) => `assets/items/${name}.png`;

/* ---------- modules de la Nyx Suite ----------
   Accroche et points forts dans i18n (mod.<id>.pitch, mod.<id>.f1 / f1d…) : m.pitch et m.feats les relisent à chaque
   affichage, dans la langue en cours. */
const MODULES = [
  // ce qui existe déjà : une vraie page (x/nyx*.js, #/x/<id>) ; statut « available » tant que le plugin n'est pas sur le serveur
  { id: "nyxpack", name: "NyxPack", icon: "mod_nyxpack", color: "#a855f7", status: "available", page: true },
  { id: "nyxmodels", name: "NyxModels", icon: "mod_nyxmodels", color: "#38bdf8", status: "available", page: true },
  { id: "nyxmobs", name: "NyxMobs", icon: "mod_nyxmobs", color: "#f87171", status: "available", page: true },
  { id: "gui", name: "NyxGUI", icon: "amethyst_shard", color: "#a855f7", status: "soon" },
  { id: "ranks", name: "NyxRanks", icon: "af_piece_or", color: "#fbbf24", status: "soon" },
  { id: "moderation", name: "NyxModeration", icon: "af_defense", color: "#f87171", status: "soon" },
  { id: "network", name: "NyxNetwork", icon: "af_expedition", color: "#60a5fa", status: "soon" },
  { id: "npc", name: "NyxNPC", icon: "af_echo", color: "#4ade80", status: "soon" },
  { id: "dungeons", name: "NyxDungeons", icon: "af_critique", color: "#dd6cf2", status: "soon" },
  { id: "build", name: "NyxBuild", icon: "af_butin", color: "#fb923c", status: "soon" },
  { id: "atlas", name: "NyxAtlas", icon: "af_codex", color: "#2dd4bf", status: "soon" },
];
MODULES.forEach((m) => Object.defineProperties(m, {
  pitch: { get: () => t(`mod.${m.id}.pitch`) },
  feats: { get: () => [1, 2, 3].map((i) => [t(`mod.${m.id}.f${i}`), t(`mod.${m.id}.f${i}d`)]) },
}));

/* ---------- accès aux données ---------- */
const NAMES = []; // pseudos des joueurs en ligne, tenus à jour (lus par les vues et hub.js)
const RIGHTS = ["players", "players.manage", "players.give", "players.gamemode", "players.money", "players.groups", "regions", "mobs",
  "console", "console.execute", "settings", "audit", "modules", "perf", "perf.fix",
  // pages de gestion des intégrations (1.3, x/x.js) : un droit par plugin
  "integ.mythicmobs", "integ.oraxen", "integ.worldguard", "integ.essentials", "integ.vault", "integ.luckperms", "integ.modelengine", "integ.citizens", "integ.nexo", "integ.itemsadder", "integ.worldedit", "integ.coreprotect", "integ.multiverse", "integ.placeholderapi", "integ.decentholograms", "integ.shopkeepers", "integ.mmoitems",
  "items.create"]; // droits du panneau ; libellés : t("right.<droit>") ; items.create : l'Atelier (x/atelier.js)
/** La console et RCON ouvrent aussi le panneau (noms entre crochets côté plugin ; « Console » dans les anciens journaux). */
const isConsole = (n) => n === "[Console]" || n === "[RCON]" || n === "Console";
/** Tous les droits du panneau : « Administrateur » dans le profil, sinon « Équipe ». */
const isAdmin = () => RIGHTS.every((r) => api.can(r));
const api = {
  mode: "demo",               // "live" (plugin), "login" (pas de session), "demo" (sans plugin)
  me: { name: "Hugo", rights: [...RIGHTS], inGame: true },
  info: { name: "Survie Nyx", motd: "<#d36cf2>✦ Survie Nyx ✦\n<gray>saison 3, la lune de sang arrive", software: "Paper", minecraft: "1.21.11",
    uptimeMs: 274_000_000, address: "127.0.0.1:25565", maxPlayers: 50, sessions: 2, modules: [], language: "en",
    plugins: [{ name: "MythicMobs", version: "5.7.2", enabled: true }, { name: "Essentials", version: "2.21.0", enabled: true }, { name: "Vault", version: "1.7.3", enabled: true },
      { name: "WorldGuard", version: "7.0.12", enabled: true }, { name: "LuckPerms", version: "5.4.141", enabled: true }, { name: "Nexo", version: "1.8.0", enabled: true }] },
  /** Intégrations branchées par le plugin (GET /api/integrations) : économie (nom du fournisseur), Essentials, LuckPerms,
      WorldGuard, mobs MythicMobs, sources d'objets custom. */
  integ: { money: null, essentials: false, groups: false, regions: false, mobs: false, items: [], pages: [] },
  stats: { memUsed: 3.3e9, memMax: 6.4e9, chunks: 1284, entities: 2913, online: 14, maxPlayers: 50 },
  state: { tps: [], mspt: [], players: [], online: [], audit: [] },
  settings: null,
  consoleSeq: 0,
  lastLog: "",

  can(right) { return this.me.rights.includes(right); },

  async get(path) {
    const r = await fetch(path, { credentials: "same-origin" });
    if (r.status === 401) { this.mode = "login"; throw new Error("login"); }
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
    return r.json();
  },
  /** headers : en-têtes en plus (Nyxie envoie X-NyxCore-Via: nyxie, qui marque l'action « via Nyxie » au journal). */
  async post(path, body, headers) {
    const r = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-NyxCore": "1", ...headers }, body: JSON.stringify(body || {}) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || r.status);
    return data;
  },

  /** Au démarrage : le plugin répond-il, et avec quelle session ? */
  async init() {
    let r;
    try { r = await fetch("/api/me", { credentials: "same-origin" }); } catch { r = null; }
    if (!r || (r.status !== 200 && r.status !== 401)) { this.seedDemo(); return; }
    if (r.status === 401) { this.mode = "login"; await ACC.loadSignin(); if (ACC.signin?.language) this.info.language = ACC.signin.language; return; }
    this.mode = "live";
    this.me = await r.json();
    const [info, hist, stats, integ] = await Promise.all([this.get("/api/server"), this.get("/api/history"), this.get("/api/stats"),
      this.get("/api/integrations").catch(() => null)]); // un plugin 1.0 n'a pas cette route
    this.applyInfo(info);
    if (integ) this.integ = integ;
    const pts = hist.length ? hist : [{ tps: stats.tps, mspt: stats.mspt, online: stats.online }];
    this.state.tps = pts.map((p) => p.tps); this.state.mspt = pts.map((p) => p.mspt); this.state.players = pts.map((p) => p.online);
    this.applyStats(stats, false);
    await Promise.all([this.refreshPlayers(), this.refreshAudit()]);
  },

  applyInfo(info) {
    this.info = info;
    const installed = new Set(info.modules.filter((m) => m.enabled).map((m) => m.name));
    MODULES.forEach((m) => { m.status = installed.has(m.name) ? "installed" : m.page ? "available" : "soon"; });
  },
  applyStats(st, push = true) {
    this.stats = st;
    if (push) {
      for (const [k, v] of [["tps", st.tps], ["mspt", st.mspt], ["players", st.online]]) { this.state[k].push(v); if (this.state[k].length > 180) this.state[k].shift(); }
    }
  },
  async refreshPlayers() {
    if (!this.can("players")) return;
    this.state.online = await this.get("/api/players");
    NAMES.length = 0; this.state.online.forEach((p) => { NAMES.push(p.name); if (p.skin) SKINS.set(p.name, p.skin); if (p.base) BASES.set(p.name, p.base); });
  },
  async refreshAudit() {
    if (this.can("audit")) this.state.audit = await this.get("/api/audit");
  },
  /** Une liste des intégrations (objets custom, mobs, groupes, warps, régions) : du plugin, ou celle de la maquette. */
  async list(path) {
    if (this.mode !== "live") return structuredClone(DEMO_LISTS[path] || []);
    try { return await this.get(path); } catch { return []; }
  },

  seedDemo() {
    this.mode = "demo";
    const names = ["Hugo", "Lunaria", "Kryos", "Mira_", "Batoo", "xXNoctisXx", "Pixel42", "Elowen", "Tarkan", "Mewmew", "Orion_", "Sefa", "Rhune", "Vexy"];
    const worlds = ["world", "world", "world_nether", "world", "spawn", "world_the_end"];
    this.state.online = names.map((n, i) => ({
      name: n, world: worlds[i % worlds.length], ping: [12, 34, 58, 21, 140, 45, 18, 75, 230, 30, 52, 9, 66, 27][i],
      playMinutes: [312, 48, 127, 9, 66, 201, 15, 88, 3, 140, 22, 410, 57, 31][i] * 60, mode: i === 0 ? "CREATIVE" : "SURVIVAL",
      health: 20 - (i * 3) % 11, food: 20 - (i * 5) % 9, x: 120 + i * 37, y: 64 + i % 9, z: -340 + i * 23,
    }));
    names.forEach((n) => NAMES.push(n));
    const now = Date.now(), m = 60000;
    this.state.audit = [["Hugo", "changed MOTD", "", 2], ["Lunaria", "kicked", "Pixel42", 9], ["Hugo", "ran /whitelist add Kryos", "", 21],
      ["Kryos", "gave 16 emerald to", "Mira_", 48], ["Hugo", "changed keep_inventory on", "", 60], ["Console", "opened the panel", "", 180]]
      .map(([who, action, target, ago]) => ({ who, action, target, time: now - ago * m, ip: "192.168.1.20" }));
    for (let i = 0; i < 90; i++) {
      this.state.tps.push(19.4 + Math.random() * 0.6 - (i > 55 && i < 62 ? 2.4 : 0));
      this.state.mspt.push(9 + Math.random() * 6 + (i > 55 && i < 62 ? 28 : 0));
      this.state.players.push(Math.round(8 + 6 * Math.sin(i / 14) + Math.random() * 2));
    }
    MODULES[0].status = "installed";
    this.integ = { money: "EssentialsX Economy", essentials: true, groups: true, regions: true, mobs: true, items: ["mythic", "mmoitems"],
      pages: INTEGRATIONS.map((it) => it.id) };
  },
  tickDemo() {
    const s = this.state;
    s.tps.push(Math.min(20, 19.5 + Math.random() * 0.55)); s.tps.shift();
    s.mspt.push(9 + Math.random() * 7); s.mspt.shift();
    s.players.push(Math.max(4, Math.min(16, s.players.at(-1) + Math.round(Math.random() * 2 - 1)))); s.players.shift();
  },
};

/* ---------- mise en forme ---------- */
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const fmtGo = (b) => fmtNum(b / 1073741824, 1); // gigaoctets, une décimale (3.3 / 3,3) ; unité : t("unit.gb")
function fmtUptime(ms) {
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return d ? t("time.dh", { d, h: h % 24 }) : h ? t("time.hm", { h, m: m % 60 }) : t("time.m", { m });
}
function ago(time) {
  const s = Math.max(0, (Date.now() - time) / 1000);
  if (s < 60) return t("ago.now");
  if (s < 3600) return t("ago.min", { n: Math.floor(s / 60) });
  if (s < 86400) return t("ago.h", { n: Math.floor(s / 3600) });
  return t("ago.d", { n: Math.floor(s / 86400) });
}
/** Nom du mode de jeu dans la langue du panneau (SURVIVAL → Survival / Survie) ; un mode inconnu reste tel quel. */
const modeName = (mode) => { const k = `mode.${String(mode).toUpperCase()}`; return tHas(k) ? t(k) : String(mode ?? ""); };
/** Phrase du journal dans la langue du panneau (le plugin écrit en anglais), avec « via Nyxie » si elle l'a lancée. */
function auditText(e) {
  return auditPhrase(e) + (e.via ? ` <span class="tag via">${t("audit.via", { via: esc(e.via) })}</span>` : "");
}
function auditPhrase(e) {
  const a = e.action, tg = e.target ? ` <b>${esc(e.target)}</b>` : "";
  let m;
  if (a === "opened the panel") return t("audit.opened");
  // page Accès (1.4, access.js) : mots de passe et onglets
  const shared = e.target === "the shared password";
  if (shared && (a === "set" || a === "removed" || a === "changed the tabs of")) return t(a === "set" ? "audit.accShared" : a === "removed" ? "audit.accSharedOff" : "audit.accSharedTabs");
  const acc = { "changed the tabs of": "audit.accTabs", "gave back every tab to": "audit.accTabsAll", "set a panel password for": "audit.accPw", "removed the panel password of": "audit.accPwOff",
    "reset the panel access of": "audit.accReset", "changed their panel password": "audit.accOwn", "turned on the password after /nyx panel": "audit.accAskOn", "turned off the password after /nyx panel": "audit.accAskOff" };
  if (acc[a]) return t(acc[a]) + tg;
  const own = { "changed the announcements": "audit.annChanged", "sent an announcement": "audit.annSent", "added to the whitelist": "audit.wlAdded",
    "removed from the whitelist": "audit.wlRemoved", "closed a panel session of": "audit.sessClosed" };
  if (own[a]) return t(own[a]) + tg;
  const perf = { "started a performance scan": "audit.perfScan", "optimized a chunk": "audit.perfOpt", "merged the items of a chunk": "audit.perfMerge", "optimized the worst chunks": "audit.perfTop",
    "removed the optimization of a chunk": "audit.perfOff", "removed all chunk optimizations": "audit.perfOffAll", "undid the last optimization": "audit.perfUndo",
    "lowered the simulation distance": "audit.perfSimLow", "restored the simulation distance": "audit.perfSimBack" };
  if (perf[a]) return t(perf[a]) + tg;
  if ((m = a.match(/^ran (.*)$/))) return t("audit.ran", { cmd: `<span class="mono">${esc(m[1])}</span>` });
  if ((m = a.match(/^changed (.*)$/))) return t("audit.changed", { what: esc(m[1]) });
  if ((m = a.match(/^gave (\d+) (\S+) to$/))) return t("audit.gave", { n: m[1], item: esc(m[2]), target: tg });
  if ((m = a.match(/^set the game mode (\w+) of$/))) return t("audit.gamemode", { target: tg, mode: esc(modeName(m[1])) });
  // intégrations (1.1) : argent, groupes, warps, mobs, drapeaux des régions
  if ((m = a.match(/^gave (.+) to$/))) return t("audit.moneyGave", { amount: esc(m[1]), target: tg });
  if ((m = a.match(/^took (.+) from$/))) return t("audit.moneyTook", { amount: esc(m[1]), target: tg });
  if ((m = a.match(/^added group (\S+)(?: for (\d+) d)? to$/))) return t(m[2] ? "audit.groupAddedFor" : "audit.groupAdded", { group: esc(m[1]), n: m[2], target: tg });
  if ((m = a.match(/^removed group (\S+) from$/))) return t("audit.groupRemoved", { group: esc(m[1]), target: tg });
  if ((m = a.match(/^sent to warp (.+)$/))) return t("audit.warp", { warp: esc(m[1]), target: tg });
  if ((m = a.match(/^spawned (\d+) (\S+) next to$/))) return t("audit.spawned", { n: m[1], mob: esc(m[2]), target: tg });
  if ((m = a.match(/^set (pvp|build) (allow|deny|none) on$/))) {
    const r = /^region (.+) \((.+)\)$/.exec(e.target || "");
    return t("audit.flag", { flag: t(`rg.flag.${m[1]}`), value: t(`rg.val.${m[2]}`), region: r ? `<b>${esc(r[1])}</b> (${esc(r[2])})` : tg });
  }
  // l'Atelier (x/atelier.js) : « created furniture with the quick-create wizard » + « ruby_table (Oraxen) »
  if ((m = a.match(/^created (item|block|ore|furniture|tool|weapon|armor) with the quick-create wizard$/))) return t("audit.atlCreated", { kind: t(`x.atl.noun.${m[1]}`), target: tg });
  if ((m = a.match(/^used (Nyx\w+) (\S+)$/))) {
    const done = MODULE_ACTIONS[m[1]]?.[m[2]], txt = done && typeof done === "object" ? done[lang()] || done.en : done;
    return `${txt || t("audit.used", { act: esc(m[2]) })} <b>${esc(m[1])}</b>${tg}`;
  }
  const simple = { healed: "audit.healed", messaged: "audit.messaged", kicked: "audit.kicked", "teleported to": "audit.teleported" };
  return (simple[a] ? t(simple[a]) : esc(a)) + tg;
}
/** Les actions des modules, telles que NyxCore les inscrit au journal (« used NyxGUI save »), par langue :
    { NyxGUI: { save: { en: "saved a menu with", fr: "a enregistré un menu avec" } } } (un simple texte est accepté aussi). */
const MODULE_ACTIONS = {};
const AUDIT_ICON = (a) => /^ran/.test(a) ? "af_codex" : /announce/.test(a) ? "af_expedition" : /whitelist|session/.test(a) ? "af_verrouille"
  : /^changed/.test(a) ? "af_recharge" : /kick/.test(a) ? "af_defense" : /^took |^gave (?!\d+ \S+ to$)/.test(a) ? "af_piece_or" : /gave/.test(a) ? "emerald"
  : /group/.test(a) ? "af_verrouille" : /^spawned/.test(a) ? "af_critique" : /^set (pvp|build)/.test(a) ? "af_defense" : /warp/.test(a) ? "af_expedition" : "af_echo";
function hello() { const h = new Date().getHours(); return t(h < 6 || h >= 18 ? "hello.evening" : h < 12 ? "hello.morning" : "hello.afternoon"); }

/* ---------- effets (1.1) ----------
   .fx-spot : une lumière de la couleur de la carte (--c) suit la souris ; elle marche aussi sans animations.
   [data-count] : le nombre défile jusqu'à sa valeur (depuis la dernière affichée pour la même data-count-key, sinon 0) ;
   le texte final est celui du serveur (data-text), devise et séparateurs compris. */
document.addEventListener("pointermove", (e) => {
  const c = e.target.closest && e.target.closest(".fx-spot"); if (!c) return;
  const r = c.getBoundingClientRect();
  c.style.setProperty("--mx", `${Math.round(e.clientX - r.left)}px`); c.style.setProperty("--my", `${Math.round(e.clientY - r.top)}px`);
}, { passive: true });
const COUNTS = new Map();
function countUp(root = document) {
  root.querySelectorAll("[data-count]").forEach((el) => {
    const end = Number(el.dataset.count), text = el.dataset.text || el.textContent, key = el.dataset.countKey;
    const from = key && COUNTS.has(key) ? COUNTS.get(key) : 0;
    if (key) COUNTS.set(key, end);
    el.removeAttribute("data-count");
    if (!isFinite(end) || fmtLike(text, end) === null || from === end) { el.textContent = text; return; }
    const t0 = performance.now(), dur = 1100;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur), v = from + (end - from) * (1 - Math.pow(1 - k, 4));
      el.textContent = k < 1 ? fmtLike(text, v) : text;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
/** `v` écrit comme le nombre de `text` (« $2,400.00 », « 1 250,50 € ») : mêmes préfixe, suffixe, séparateurs et
    décimales ; null si `text` n'a pas de nombre. Sert aux montants Vault, que le serveur met déjà en forme. */
function fmtLike(text, v) {
  const m = /^(\D*?)(\d[\d.,\s  ]*\d|\d)(\D*)$/.exec(String(text)); // préfixe, nombre, suffixe
  if (!m) return null;
  const dm = /[.,](\d{1,2})$/.exec(m[2]), dsep = dm ? m[2][m[2].length - dm[1].length - 1] : "";
  const gm = /[^\d]/.exec(dm ? m[2].slice(0, -dm[1].length - 1) : m[2]);
  const gsep = gm ? gm[0] : dsep === "," ? " " : ",";
  const dec = dm ? dm[1].length : 0;
  // le nombre écrit à l'anglaise, puis les séparateurs du serveur (« | » : place des milliers)
  const s = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec })
    .replace(/,/g, "|").replace(/\./g, dsep).replace(/\|/g, gsep);
  return `${v < 0 ? "−" : ""}${m[1]}${s}${m[3]}`;
}
/** Icône du monde d'après son nom : le jeu de base n'en donne pas d'autre indice au panneau. */
const worldIcon = (w) => (/nether/i.test(w) ? "netherrack" : /end/i.test(w) ? "end_stone" : "grass_block");

/* ---------- têtes de joueurs : petit visage pixel tiré du pseudo (aucun service externe) ---------- */
const headCache = new Map();
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function headURL(name) {
  if (headCache.has(name)) return headCache.get(name);
  const h = hash(name), c = document.createElement("canvas"); c.width = c.height = 8;
  const g = c.getContext("2d");
  const skins = ["#c58c6b", "#e0ac8a", "#8d5a3b", "#f1c9a5", "#6b4430", "#d9a07a"];
  const hairs = ["#2b1a10", "#5a3a1a", "#c9a14a", "#1b1b1b", "#7a2f9b", "#c2442f", "#e8e0d0", "#2f6ad8"];
  const eyes = ["#3b6ae0", "#3a8a3a", "#5b3a1a", "#8a2be2", "#20b2aa"];
  const skin = skins[h % skins.length], hair = hairs[(h >> 4) % hairs.length], eye = eyes[(h >> 8) % eyes.length];
  g.fillStyle = skin; g.fillRect(0, 0, 8, 8);
  g.fillStyle = hair; g.fillRect(0, 0, 8, 2 + ((h >> 12) & 1));
  if ((h >> 13) & 1) { g.fillRect(0, 2, 1, 2); g.fillRect(7, 2, 1, 2); }
  g.fillStyle = "#fff"; g.fillRect(1, 4, 2, 1); g.fillRect(5, 4, 2, 1);
  g.fillStyle = eye; g.fillRect(2, 4, 1, 1); g.fillRect(5, 4, 1, 1);
  g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(3, 6, 2, 1);
  g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(0, 7, 8, 1);
  const url = c.toDataURL(); headCache.set(name, url); return url;
}
function paintHeads(root = document) {
  root.querySelectorAll("canvas[data-head]").forEach((cv) => {
    const img = new Image(); img.src = headURL(cv.dataset.head);
    img.onload = () => { cv.width = cv.height = 8; const g = cv.getContext("2d"); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0); };
  });
}
/** Skins connus (adresse chez Mojang), d'après la liste des joueurs en ligne. */
const SKINS = new Map();
/** Skin par défaut que le jeu donne à chaque joueur sans skin (« slim/ari »…, d'après la liste des joueurs en ligne). */
const BASES = new Map();
/** L'image de ce skin par défaut, servie avec les textures du jeu (null tant qu'elles ne sont pas là). */
const baseSkin = (n) => (BASES.has(n) && typeof TEX !== "undefined" && TEX.item.size ? `assets/mc/skin/${BASES.get(n)}.png` : null);
/** Tête d'un joueur : le visage et le chapeau de son vrai skin si le serveur le donne, sinon de son skin par défaut du
    jeu, sinon un visage tiré du pseudo. */
const head = (n, cls = "head-32") => {
  const url = SKINS.get(n) || baseSkin(n);
  return url ? `<span class="head skinhead ${cls}" style="background-image:url('${esc(url)}'),url('${esc(url)}')" title="${esc(n)}"></span>`
    : `<canvas class="head ${cls}" data-head="${esc(n)}"></canvas>`;
};
/** Tête de la session en cours : la console et RCON ont un bloc de redstone, pas de skin. */
const meHead = (cls) => isConsole(api.me.name) ? ib("redstone", "#64748b") : head(api.me.name, cls);
const ib = (icon, color, cls = "") => `<span class="ib ${cls}" style="--c:${color}"><img src="${I(icon)}" alt=""></span>`;

/* ---------- navigation ---------- */
const PAGES = [ // libellés : clés de i18n
  ["accueil", "page.accueil", "af_butin", "#d946ef"],
  ["nav.server"],
  ["tableau", "page.tableau", "redstone", "#f43f5e"],
  ["joueurs", "page.joueurs", "emerald", "#22c55e", "players"],
  ["console", "page.console", "af_codex", "#8b5cf6", "console"],
  ["reglages", "page.reglages", "af_recharge", "#0ea5e9", "settings"],
  ["nav.security"],
  ["journal", "page.journal", "af_echo", "#a3a3a3", "audit"],
  ["acces", "page.acces", "af_verrouille", "#f59e0b"],
  ["nav.modules"],
];
/** Adresse de la page d'un module : sa vraie page s'il en a une, sinon sa fiche « bientôt ». */
function modHref(m) { return m.page ? `#/x/${m.id}` : `#/module/${m.id}`; }
function modTag(m, short) {
  if (m.status === "installed") return `<span class="tag ok">${t(short ? "tag.active" : "tag.installed")}</span>`;
  if (m.status === "available") return `<span class="tag buy">${t("tag.avail")}</span>`;
  return `<span class="tag soon">${t("tag.soon")}</span>`;
}
function renderNav(active) {
  const nav = document.getElementById("nav");
  let html = "";
  for (const p of PAGES) {
    if (p.length === 1) { html += `<div class="nav-title">${t(p[0])}</div>`; continue; }
    if (p[4] && !api.can(p[4])) continue;
    html += `<a href="#/${p[0]}" class="${active === p[0] ? "active" : ""}">${ib(p[2], p[3])}<span>${t(p[1])}</span></a>`;
  }
  for (const m of MODULES) {
    html += `<a href="${modHref(m)}" class="${active === "module/" + m.id ? "active" : ""}">${ib(m.icon, m.color, m.status === "soon" ? "off" : "")}<span>${m.name}</span>${modTag(m, true)}</a>`;
  }
  html += `<a href="#/modules" class="${active === "modules" ? "active" : ""}">${ib("af_butin", "#d946ef")}<span>${t("nav.allModules")}</span></a>`;
  nav.innerHTML = html;
}
function renderChrome() {
  set2("server-name", api.info.name);
  const sub = document.querySelector(".server-chip small"); if (sub) sub.textContent = `${api.info.software} ${api.info.minecraft} · ${api.info.address}`;
  const me = document.querySelector(".me"); if (me) me.innerHTML = `${meHead("head-28")}<div><strong>${esc(api.me.name)}</strong><small>${t(isAdmin() ? "role.admin" : "role.staff")}</small></div>`;
  set2("top-players", api.stats.online); set2("hub-players", api.stats.online);
  for (const id of ["top-players", "hub-players"]) { const pill = document.getElementById(id); if (pill) pill.parentElement.lastChild.textContent = `/${api.stats.maxPlayers}`; }
}

/* ---------- graphiques (canvas, sans bibliothèque) ---------- */
function sizeCanvas(cv) {
  const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1;
  cv.width = Math.max(1, r.width * d); cv.height = Math.max(1, r.height * d);
  const g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); return [g, r.width, r.height];
}
function line(g, data, w, h, min, max, color, fill, pad = 4) {
  if (data.length < 2) data = [data[0] ?? min, data[0] ?? min];
  const x = (i) => pad + (i / (data.length - 1)) * (w - pad * 2);
  const y = (v) => h - pad - ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * (h - pad * 2);
  g.beginPath(); data.forEach((v, i) => (i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v))));
  if (fill) {
    g.save(); g.lineTo(x(data.length - 1), h); g.lineTo(x(0), h); g.closePath();
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, fill); gr.addColorStop(1, "transparent");
    g.fillStyle = gr; g.fill(); g.restore();
    g.beginPath(); data.forEach((v, i) => (i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v))));
  }
  g.strokeStyle = color; g.lineWidth = 2; g.shadowColor = color; g.shadowBlur = 10; g.stroke(); g.shadowBlur = 0;
}
function spark(cv, data, color, min, max) {
  const [g, w, h] = sizeCanvas(cv); g.clearRect(0, 0, w, h);
  line(g, data.slice(-40), w, h, min, max, color, color.replace(")", ",.28)").replace("rgb", "rgba"));
}
function ring(cv, value, max, color) {
  const [g, w, h] = sizeCanvas(cv); g.clearRect(0, 0, w, h);
  const r = Math.min(w, h) / 2 - 16, cx = w / 2, cy = h / 2, a0 = -Math.PI / 2; // 16 px de marge : la lueur (flou 12) reste dans le canevas
  g.lineWidth = 7; g.lineCap = "round";
  g.strokeStyle = "rgba(255,255,255,.08)"; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = color; g.shadowColor = color; g.shadowBlur = 12;
  g.beginPath(); g.arc(cx, cy, r, a0, a0 + (Math.PI * 2 * value) / max); g.stroke(); g.shadowBlur = 0;
}
function bigChart(cv) {
  const [g, w, h] = sizeCanvas(cv); g.clearRect(0, 0, w, h);
  g.strokeStyle = "rgba(205,160,255,.08)"; g.lineWidth = 1;
  for (let i = 1; i < 5; i++) { const y = (h / 5) * i; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  g.fillStyle = "#6f6489"; g.font = "11px Manrope";
  ["20", "15", "10", "5"].forEach((t, i) => g.fillText(t, 4, (h / 5) * (i + 1) - 4));
  const maxP = Math.max(20, ...api.state.players);
  line(g, api.state.players.map((p) => (p * 20) / maxP), w, h, 0, 20, "rgb(221,108,242)", "rgba(221,108,242,.16)", 6);
  line(g, api.state.tps, w, h, 0, 20, "rgb(74,222,128)", "rgba(74,222,128,.12)", 6);
}

/* ---------- vues ---------- */
const V = {};

/* Accueil (hub) : voir hub.js. */

V.tableau = () => {
  const s = api.state, st = api.stats, tps = s.tps.at(-1) ?? 20, mspt = s.mspt.at(-1) ?? 0, on = st.online;
  const motd = api.info.motd.split(/\n|<newline>|<br>/);
  return `
  <section class="hero">
    <img class="logo-float" src="assets/logo.png" alt="">
    <div>
      <h1>${hello()}, ${esc(api.me.name)}</h1>
      <p>${t("dash.summary", { state: t(tps >= 18 ? "dash.ok" : "dash.slow"), players: t("dash.connected", { n: on }) })}</p>
      <div class="motd">${motd.map(miniToHtml).join(" ")}</div>
    </div>
    <div class="stats">
      <div><strong>${fmtUptime(api.info.uptimeMs)}</strong><small>${t("dash.uptime")}</small></div>
      <div><strong>${esc(api.info.minecraft)}</strong><small>${esc(api.info.software)}</small></div>
      <div><strong>${fmtGo(st.memMax)} ${t("unit.gb")}</strong><small>${t("dash.memMax")}</small></div>
    </div>
  </section>

  ${kpiRow()}

  <section class="grid g-main">
    <div class="card">
      <h2>${t("dash.last30")} <span class="more legend"><span><i style="background:#4ade80"></i>TPS</span><span><i style="background:#dd6cf2"></i>${t("kpi.players")}</span></span></h2>
      <div class="chart-wrap"><canvas id="big"></canvas></div>
    </div>
    <div class="stack">
      <div class="card">
        <h2>${ib("af_expedition", "#22d3ee")} ${t("world.title")}</h2>
        <div class="pro-duo"><div><b id="hub-chunks">${fmtNum(st.chunks)}</b><small>${t("world.chunks")}</small></div><div><b id="hub-ents">${fmtNum(st.entities)}</b><small>${t("world.entities")}</small></div></div>
      </div>
      ${api.can("audit") ? `<div class="card">
        <h2>${t("dash.activity")} <a class="more" href="#/journal">${t("page.journal")}</a></h2>
        <div class="feed">${s.audit.slice(0, 4).map((e) => `
          <div class="item">${ib(AUDIT_ICON(e.action), "#7c3aed")}<div><p><b>${esc(e.who)}</b> ${auditText(e)}</p><small>${ago(e.time)}</small></div></div>`).join("") || `<p class="dim">${t("common.nothingYet")}</p>`}</div>
      </div>` : ""}
    </div>
  </section>

  <section>
    <div class="row between" style="margin-bottom:12px"><h2 style="font:600 22px var(--f-pixel)">${t("dash.suite")}</h2><a class="btn ghost" href="#/modules">${t("common.viewAll")}</a></div>
    <div class="grid g4">${MODULES.slice(0, 4).map(modCard).join("")}</div>
  </section>`;
};

/** Les 4 mesures en direct (TPS, MSPT, joueurs, mémoire) : tableau de bord et accueil Pro. */
function kpiRow() {
  const s = api.state, st = api.stats, tps = s.tps.at(-1) ?? 20, mspt = s.mspt.at(-1) ?? 0, on = st.online;
  const memPct = Math.round((st.memUsed / st.memMax) * 100);
  return `
  <section class="grid g4">
    <div class="card kpi">
      <div class="top-line">${ib("redstone", "#22c55e")}<span class="label">TPS</span><canvas class="ring" id="ring-tps"></canvas></div>
      <div class="value" id="k-tps">${tps.toFixed(1)}<small>/ 20</small></div>
      <div class="sub"><span class="${tps >= 18 ? "ok" : ""}">● ${t(tps >= 18 ? "kpi.smooth" : "kpi.slow")}</span> · ${t("kpi.avg")}</div>
    </div>
    <div class="card kpi">
      <div class="top-line">${ib("af_recharge", "#0ea5e9")}<span class="label">MSPT</span></div>
      <div class="value" id="k-mspt">${mspt.toFixed(1)}<small>ms</small></div>
      <canvas class="spark" id="sp-mspt"></canvas>
    </div>
    <div class="card kpi">
      <div class="top-line">${ib("emerald", "#a855f7")}<span class="label">${t("kpi.players")}</span></div>
      <div class="value" id="k-players">${on}<small>/ ${st.maxPlayers}</small></div>
      <div class="avatars">${NAMES.slice(0, 8).map((n) => head(n, "")).join("")}</div>
    </div>
    <div class="card kpi">
      <div class="top-line">${ib("amethyst_shard", "#dd6cf2")}<span class="label">${t("kpi.memory")}</span></div>
      <div class="value" id="k-mem">${fmtGo(st.memUsed)}<small>/ ${fmtGo(st.memMax)} ${t("unit.gb")}</small></div>
      <div class="bar"><i id="k-mem-bar" style="width:${memPct}%"></i></div>
      <div class="sub">${t("kpi.world", { chunks: fmtNum(st.chunks), ents: fmtNum(st.entities) })}</div>
    </div>
  </section>
`;
}

function modCard(m) {
  return `<a class="mod-card" href="${modHref(m)}">
    <div class="row">${ib(m.icon, m.color, "lg")}<strong>${m.name}</strong></div>
    <p>${m.pitch}</p>
    <div class="row between">${modTag(m)}<span class="dim" style="font-size:12px">${t(m.status === "installed" ? "mod.openArrow" : "mod.discoverArrow")}</span></div>
  </a>`;
}

V.joueurs = () => {
  const worlds = [...new Set(api.state.online.map((p) => p.world))];
  return `
  <div class="h-title">${ib("emerald", "#22c55e", "lg")}<div><h1>${t("page.joueurs")}</h1><p id="p-count">${t("players.count", { n: NAMES.length })}</p></div></div>
  <div class="card">
    <div class="toolbar"><input class="input" id="psearch" placeholder="${esc(t("players.search"))}">
      <div class="chips"><button class="chip on" data-world="">${t("players.all")}</button>${worlds.map((w) => `<button class="chip" data-world="${esc(w)}">${esc(w)}</button>`).join("")}</div></div>
    <table class="table"><thead><tr><th>${t("players.th.player")}</th><th>${t("players.th.world")}</th><th class="hide-sm">${t("players.th.ping")}</th><th class="hide-sm">${t("players.th.playtime")}</th><th>${t("players.th.mode")}</th></tr></thead>
      <tbody id="ptable">${playerRows()}</tbody></table>
  </div>`;
};
function playerRows() {
  return api.state.online.map(prow).join("") || `<tr><td colspan="5" class="dim" style="padding:24px 12px">${t("common.noOne")}</td></tr>`;
}
let worldFilter = "", searchFilter = "";
function prow(p) {
  const q = p.ping < 60 ? "" : p.ping < 150 ? "mid" : "bad";
  const bars = [4, 7, 10, 12].map((hh, i) => `<i style="height:${hh}px;opacity:${i < (p.ping < 60 ? 4 : p.ping < 150 ? 3 : 1) ? 1 : .25}"></i>`).join("");
  const mode = esc(modeName(p.mode)), h = Math.floor(p.playMinutes / 60);
  const hidden = (worldFilter && p.world !== worldFilter) || (searchFilter && !p.name.toLowerCase().includes(searchFilter));
  return `<tr class="click" data-player="${esc(p.name)}" ${hidden ? "hidden" : ""}><td><span class="who">${head(p.name)}${esc(p.name)}</span></td><td class="muted">${esc(p.world)}</td>
    <td class="hide-sm"><span class="ping ${q}">${bars}</span>${p.ping} ms</td><td class="hide-sm muted">${t("time.hm", { h, m: p.playMinutes % 60 })}</td>
    <td><span class="tag ${p.mode === "CREATIVE" ? "buy" : ""}">${mode}</span></td></tr>`;
}

V.console = () => `
  <div class="h-title">${ib("af_codex", "#8b5cf6", "lg")}<div><h1>${t("page.console")}</h1><p>${t("console.lead")} ${t(api.can("console.execute") ? "console.canRun" : "console.readOnly")}</p></div>
    <div class="actions chips"><button class="chip on" data-lvl="ALL">${t("console.all")}</button><button class="chip" data-lvl="WARN">${t("console.warn")}</button><button class="chip" data-lvl="ERROR">${t("console.error")}</button></div></div>
  <div class="card">
    <div class="con-wrap"><div class="console" id="console"></div></div>
    <p class="con-hint">${t("console.hint")}</p>
    ${api.can("console.execute") ? `<form class="cmd" id="cmd"><span class="prompt">/</span><input class="input" id="cmd-in" placeholder="${esc(t("console.placeholder"))}" autocomplete="off"><button class="btn primary">${t("common.send")}</button></form>` : ""}
  </div>`;

const DEMO_LOGS = [
  ["INFO", "Server", "Done (11.204s)! For help, type \"help\""], ["INFO", "NyxCore", "Panel ready on port 8199"],
  ["INFO", "Server", "Lunaria joined the game"], ["INFO", "Server", "Lunaria issued server command: /home base"],
  ["WARN", "Server", "Can't keep up! Is the server overloaded? Running 2140ms or 42 ticks behind"],
  ["INFO", "Server", "<Kryos> quelqu'un a du fer ?"], ["ERROR", "SomePlugin", "Could not pass event PlayerMoveEvent to SomePlugin v2.3"],
  ["INFO", "Server", "Mira_ has made the advancement [Diamonds!]"], ["INFO", "NyxCore", "[panel] Hugo opened the panel"],
].map(([level, source, text]) => ({ level, source, text, time: Date.now() }));
let consoleFilter = "ALL";
function logLine(l) {
  const hms = new Date(l.time || Date.now()).toTimeString().slice(0, 8);
  const lv = esc(l.level);
  return `<div class="ln" data-l="${lv}"><span class="t">[${hms} </span><span class="${lv}">${lv}</span><span class="t">]</span> <span class="src">[${esc(l.source)}]</span> ${esc(l.text)}</div>`;
}
function pushLog(l) {
  api.lastLog = `[${l.level}] ${l.text}`; set2("hub-log", api.lastLog);
  (api.recentLogs ||= []).push(l); if (api.recentLogs.length > 8) api.recentLogs.shift();
  const c = document.getElementById("console"); if (!c) return;
  const atBottom = c.scrollTop + c.clientHeight >= c.scrollHeight - 30;
  c.insertAdjacentHTML("beforeend", logLine(l));
  const el = c.lastElementChild; if (consoleFilter !== "ALL" && el.dataset.l !== consoleFilter) el.hidden = true;
  while (c.childElementCount > 600) c.firstElementChild.remove();
  if (atBottom) c.scrollTop = c.scrollHeight;
}
async function pollConsole() {
  if (api.mode !== "live" || !api.can("console")) return;
  try {
    const lines = await api.get(`/api/console?since=${api.consoleSeq}`);
    lines.forEach((l) => { api.consoleSeq = Math.max(api.consoleSeq, l.seq); pushLog(l); });
  } catch { /* le prochain passage réessaie */ }
}

/* ---------- console : sélectionner des lignes et les faire expliquer par Nyxie ----------
   Clic ou glisser sur des lignes ; Maj étend depuis la dernière, Ctrl en ajoute une. Une barre apparaît près de la
   sélection : « Demander à Nyxie » (assistant/assistant.js, window.NyxAssistant), copier, tout désélectionner.
   Ses effets (bord qui tourne, reflet) sont animés en JS : ils restent visibles quand le système réduit les animations CSS. */
const CON = { anchor: null, drag: false, raf: 0 };
const conLines = () => [...document.querySelectorAll("#console .ln:not([hidden])")];
const conSelected = () => [...document.querySelectorAll("#console .ln.sel")];
function conSelect(a, b, add) {
  const ls = conLines(), i = ls.indexOf(a), j = ls.indexOf(b); if (i < 0 || j < 0) return;
  if (!add) conSelected().forEach((l) => l.classList.remove("sel"));
  for (let k = Math.min(i, j); k <= Math.max(i, j); k++) ls[k].classList.add("sel");
  conAsk();
}
function conClear() { conSelected().forEach((l) => l.classList.remove("sel")); CON.anchor = null; conAsk(); }
function conAsk() {
  const wrap = document.querySelector(".con-wrap"); if (!wrap) return;
  const sel = conSelected(); let bar = document.getElementById("con-ask");
  if (!sel.length) { bar?.remove(); return; }
  if (!bar) {
    wrap.insertAdjacentHTML("beforeend", `<div class="con-ask" id="con-ask" role="toolbar" aria-label="${esc(t("console.askAria"))}">
      <button class="con-ask-main" data-con="ask"><canvas class="con-nyx px" aria-hidden="true"></canvas><span class="con-nyx-hx" aria-hidden="true"><img class="na-skin-icon" src="assets/dungeons/nyxie-fiole.png" alt=""></span><span>${t("console.ask")}</span><b class="cnt"></b></button>
      <button class="con-ask-btn" data-con="copy" title="${esc(t("console.copyTitle"))}">${t("console.copy")}</button>
      <button class="con-ask-btn x" data-con="clear" title="${esc(t("console.clearTitle"))}">×</button></div>`);
    bar = document.getElementById("con-ask");
    window.NyxAssistant?.icon?.(bar.querySelector(".con-nyx"));
    bar.animate?.([{ opacity: 0, transform: "translateY(14px) scale(.75)" }, { opacity: 1, transform: "none" }], { duration: 480, easing: "cubic-bezier(.34,1.56,.64,1)" });
    conPlace(); conBurst(bar);
    const spin = (t) => {
      if (!bar.isConnected) { CON.raf = 0; return; }
      bar.style.setProperty("--a", `${(t / 10) % 360}deg`); bar.style.setProperty("--sh", `${((t / 1600) % 1.8) * 100 - 40}%`);
      CON.raf = requestAnimationFrame(spin);
    };
    if (!CON.raf) CON.raf = requestAnimationFrame(spin);
  }
  bar.querySelector(".cnt").textContent = t("console.lines", { n: sel.length });
  conPlace();
}
/** La barre suit la dernière ligne choisie, sans sortir de la console. */
function conPlace() {
  const bar = document.getElementById("con-ask"), c = document.getElementById("console"); if (!bar || !c) return;
  const last = conSelected().at(-1); if (!last) return;
  const wr = bar.parentElement.getBoundingClientRect(), cr = c.getBoundingClientRect(), lr = last.getBoundingClientRect();
  const top = Math.min(Math.max(lr.bottom - wr.top + 8, cr.top - wr.top + 10), cr.bottom - wr.top - bar.offsetHeight - 12);
  bar.style.top = `${Math.round(top)}px`;
}
/** Gerbe de pixels quand la barre apparaît. */
function conBurst(bar) {
  if (!bar.animate) return;
  const cols = ["#ffffff", "#f0c6ff", "#ff9cf6", "#c4b5fd", "#67e8f9", "#ff5fd8"];
  for (let i = 0; i < 14; i++) {
    const p = document.createElement("i"); p.className = "con-spark"; p.style.background = cols[i % cols.length];
    bar.appendChild(p);
    const a = (i / 14) * Math.PI * 2 + Math.random() * .4, d = 40 + Math.random() * 46;
    p.animate([{ transform: "translate(0,0) scale(1)", opacity: 1 }, { transform: `translate(${Math.cos(a) * d * 1.6}px, ${Math.sin(a) * d}px) scale(.4)`, opacity: 0 }],
      { duration: 650 + Math.random() * 350, easing: "cubic-bezier(.2,.7,.2,1)" }).onfinish = () => p.remove();
  }
}
document.addEventListener("mousedown", (e) => {
  const ln = e.target.closest?.("#console .ln"); if (!ln || e.button !== 0) return;
  e.preventDefault();
  if (e.shiftKey && CON.anchor?.isConnected) { conSelect(CON.anchor, ln, e.ctrlKey || e.metaKey); return; }
  if (e.ctrlKey || e.metaKey) { ln.classList.toggle("sel"); CON.anchor = ln; conAsk(); return; }
  if (ln.classList.contains("sel") && conSelected().length === 1) { conClear(); return; } // re-clic : on retire
  CON.anchor = ln; CON.drag = true; conSelect(ln, ln, false);
});
document.addEventListener("mouseover", (e) => { if (!CON.drag) return; const ln = e.target.closest?.("#console .ln"); if (ln && CON.anchor) conSelect(CON.anchor, ln, false); });
document.addEventListener("mouseup", () => { CON.drag = false; });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && conSelected().length && !e.target.closest?.("#nyx-assistant-root")) conClear(); });
document.addEventListener("scroll", (e) => { if (e.target.id === "console") conPlace(); }, true);
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-con]"); if (!b) return;
  const sel = conSelected();
  if (b.dataset.con === "clear") conClear();
  if (b.dataset.con === "copy") {
    const txt = sel.map((l) => l.textContent).join("\n");
    try { await navigator.clipboard.writeText(txt); } catch {
      const ta = document.createElement("textarea"); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    toast(t("console.copied", { n: sel.length }));
  }
  if (b.dataset.con === "ask") {
    if (!window.NyxAssistant) { toast(t("console.noNyxie"), true); return; }
    window.NyxAssistant.explain(sel.map((l) => ({ level: l.dataset.l, text: l.textContent })));
    conClear();
  }
});

const RULES = ["keep_inventory", "mob_griefing", "advance_time", "pvp", "show_advancement_messages"]; // libellés : t("rule.<id>")
V.reglages = () => {
  const st = api.settings || { motd: api.info.motd, maxPlayers: api.stats.maxPlayers, whitelist: false, rules: {} };
  const [l1 = "", l2 = ""] = st.motd.split(/\n|<newline>|<br>/);
  return `
  <div class="h-title">${ib("af_recharge", "#0ea5e9", "lg")}<div><h1>${t("page.reglages")}</h1><p>${t("set.lead")}</p></div></div>
  <section class="grid g2">
    <div class="card">
      <h2>${t("set.motd")}</h2>
      <div class="stack">
        <label class="field">${t("set.line", { n: 1 })}<input class="input mono" id="motd1" value="${esc(l1)}"></label>
        <label class="field">${t("set.line", { n: 2 })}<input class="input mono" id="motd2" value="${esc(l2)}"></label>
        <div class="dim" style="font-size:12px">${t("set.preview")}</div>
        <div class="mc-list"><img class="px" src="assets/logo.png" alt=""><div class="mc-text"><div class="mc-name">${esc(api.info.name)}</div><div class="mc-motd" id="motd-prev"></div></div><div class="mc-side">${api.stats.online}/${st.maxPlayers} ▮▮▮▮</div></div>
        <div class="row"><button class="btn primary" id="motd-save">${t("set.save")}</button></div>
      </div>
    </div>
    <div class="card">
      <h2>${t("set.rules")} <span class="more dim" style="font:500 11px var(--f-body)">${t("set.allWorlds")}</span></h2>
      ${RULES.map((id) => `
        <div class="rule"><div><strong>${t(`rule.${id}`)}</strong><small class="mono">${id}</small></div><label class="switch"><input type="checkbox" data-rule="${id}" ${st.rules[id] ? "checked" : ""}><span></span></label></div>`).join("")}
    </div>
    <div class="card">
      <h2>${t("set.access")}</h2>
      <div class="rule"><div><strong>${t("set.whitelist")}</strong><small>${t("set.whitelistSub")}</small></div><label class="switch"><input type="checkbox" id="set-whitelist" ${st.whitelist ? "checked" : ""}><span></span></label></div>
      <div class="rule"><div><strong>${t("set.max")}</strong><small>${t("set.maxSub")}</small></div><input class="input" id="set-max" type="number" min="1" style="width:100px" value="${st.maxPlayers}"></div>
      <div class="wl">
        <div class="wl-head"><strong>${t("wl.title")}</strong><span class="dim">${(st.whitelistPlayers || []).length}</span></div>
        <form class="wl-add" id="wl-form"><input class="input" id="wl-name" maxlength="17" autocomplete="off" placeholder="${esc(t("wl.placeholder"))}"><button class="btn">${t("wl.add")}</button></form>
        <div class="wl-list">${(st.whitelistPlayers || []).map((n) => `<span class="wl-chip">${head(n, "head-20")}${esc(n)}<button type="button" data-wl-del="${esc(n)}" title="${esc(t("wl.remove", { name: n }))}">×</button></span>`).join("")
          || `<p class="dim" style="font-size:12.5px">${t("wl.empty")}</p>`}</div>
      </div>
    </div>
    ${annCard()}
  </section>`;
};
/* ---------- annonces automatiques (Réglages) ---------- */
const annRow = (m) => `
  <div class="ann-row"><input class="input mono ann-text" value="${esc(m)}" placeholder="${esc(t("ann.placeholder"))}">
    <button type="button" class="btn ghost ann-send" title="${esc(t("ann.sendNow"))}">▶</button><button type="button" class="btn ghost ann-del" title="${esc(t("ann.remove"))}">×</button>
    <div class="ann-prev">${miniToHtml(m)}</div></div>`;
function annCard() {
  const a = api.ann || { enabled: false, interval: 10, messages: [] };
  return `
    <div class="card ann-card">
      <h2>${t("set.ann")} <label class="switch more"><input type="checkbox" id="ann-on" ${a.enabled ? "checked" : ""}><span></span></label></h2>
      <div class="rule"><div><strong>${t("ann.every")}</strong><small>${t("ann.everySub")}</small></div><span class="row" style="gap:6px"><input class="input" id="ann-interval" type="number" min="1" max="1440" style="width:80px" value="${a.interval}"><span class="dim">${t("ann.minutes")}</span></span></div>
      <div class="ann-list" id="ann-list">${a.messages.map(annRow).join("") || `<p class="dim ann-empty" style="font-size:12.5px">${t("ann.empty")}</p>`}</div>
      <p class="dim" style="font-size:12px">${t("ann.help")}</p>
      <div class="row"><button type="button" class="btn" id="ann-add">+ ${t("ann.add")}</button><button type="button" class="btn primary" id="ann-save">${t("set.save")}</button></div>
    </div>`;
}
const annTexts = () => [...document.querySelectorAll(".ann-text")].map((i) => i.value.trim()).filter(Boolean);
async function annSave(body, msg) {
  if (api.mode !== "live") { api.ann = { ...(api.ann || {}), ...body }; toast(msg); return; }
  try { api.ann = await api.post("/api/announcements", body); toast(msg); } catch (e) { toast(t("common.denied", { msg: e.message }), true); }
}
async function wlChange(action, name) {
  if (!/^[.*]?[A-Za-z0-9_]{1,16}$/.test(name)) { toast(t("wl.bad"), true); return; }
  const st = api.settings || (api.settings = { motd: api.info.motd, maxPlayers: api.stats.maxPlayers, whitelist: false, rules: {}, whitelistPlayers: [] });
  if (api.mode !== "live") {
    const list = new Set(st.whitelistPlayers || []); action === "add" ? list.add(name) : list.delete(name);
    st.whitelistPlayers = [...list].sort((a, b) => a.localeCompare(b));
  } else {
    try { const r = await api.post(`/api/whitelist/${action}`, { name }); st.whitelistPlayers = r.players; const has = r.players.some((x) => x.toLowerCase() === name.toLowerCase());
      if (r.messages?.length && has !== (action === "add")) { toast(r.messages.at(-1), true); refreshContent(V.reglages); updateMotd(); return; } }
    catch (e) { toast(t("common.denied", { msg: e.message }), true); return; }
  }
  toast(t(action === "add" ? "wl.added" : "wl.removed", { name }));
  refreshContent(V.reglages); updateMotd();
}
async function loadSettings() {
  if (api.mode !== "live") return;
  try { [api.settings, api.ann] = await Promise.all([api.get("/api/settings"), api.get("/api/announcements")]); } catch { return; }
  if (location.hash.startsWith("#/reglages")) { refreshContent(V.reglages); updateMotd(); }
}
async function saveSetting(body, msg) {
  if (api.mode !== "live") { toast(msg); return; }
  try { const r = await api.post("/api/settings", body); toast(msg); api.settings = await api.get("/api/settings"); if (body.motd !== undefined) api.info.motd = body.motd; return r; }
  catch (e) { toast(t("common.denied", { msg: e.message }), true); }
}

/* Aperçu MiniMessage : les balises que le serveur accepte pour le MOTD et les annonces (SafeText.java) : couleurs
   (<#rrggbb>, <color:…>, les 16 nommées), styles (<bold>/<b>, <italic>/<i>, <underlined>/<u>, <strikethrough>/<st>,
   <obfuscated>/<obf>, et <!bold>…), <gradient:…>, <rainbow>, <transition:…>, <reset>, <newline>. Une autre balise
   (<click>, <hover>…) reste du texte, comme en jeu. */
const MC_NAMED = { black: "#000000", dark_blue: "#0000aa", dark_green: "#00aa00", dark_aqua: "#00aaaa", dark_red: "#aa0000",
  dark_purple: "#aa00aa", gold: "#ffaa00", gray: "#aaaaaa", grey: "#aaaaaa", dark_gray: "#555555", dark_grey: "#555555", blue: "#5555ff",
  green: "#55ff55", aqua: "#55ffff", red: "#ff5555", light_purple: "#ff55ff", yellow: "#ffff55", white: "#ffffff" };
const MC_DECO = { bold: "b", b: "b", italic: "i", i: "i", em: "i", underlined: "u", u: "u", strikethrough: "s", st: "s", obfuscated: "o", obf: "o" };
function miniToHtml(s) {
  const col = (c) => (c = String(c || "").toLowerCase(), /^#[0-9a-f]{6}$/.test(c) ? c : MC_NAMED[c] || null);
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (stops, f) => { // couleur à la fraction f (0..1) d'un dégradé
    if (stops.length === 1) return stops[0];
    const x = Math.min(stops.length - 1.0001, Math.max(0, f) * (stops.length - 1)), i = Math.floor(x), k = x - i;
    const [a, b] = [rgb(stops[i]), rgb(stops[i + 1])];
    return "#" + a.map((v, j) => Math.round(v + (b[j] - v) * k).toString(16).padStart(2, "0")).join("");
  };
  const hue = (h) => { const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return "#" + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, "0")).join(""); };
  const parts = String(s).split(/(<[^<>]+>)/).filter(Boolean);
  // longueur du texte visible jusqu'à la balise fermante d'un dégradé (pour répartir ses couleurs)
  const spanLen = (from, name) => {
    let n = 0, depth = 0;
    for (let j = from + 1; j < parts.length; j++) {
      const p = parts[j], m = p.match(/^<(\/?)(\w+)/);
      if (m && m[2] === name) { if (m[1]) { if (!depth--) break; } else depth++; continue; }
      if (!/^<[^<>]+>$/.test(p)) n += [...p].length;
    }
    return n;
  };
  let out = "", colors = [], deco = {};
  parts.forEach((p, idx) => {
    const tag = p.match(/^<(\/?)(!?)([\w#]+)((?::[^:>]+)*)>$/);
    if (tag) {
      const [, close, neg, rawName, argStr] = tag, name = rawName.toLowerCase(), args = argStr.split(":").slice(1);
      if (name === "reset") { colors = []; deco = {}; return; }
      if (name === "newline" || name === "br") { out += "\n"; return; }
      if (MC_DECO[name]) { deco[MC_DECO[name]] = !close && !neg; return; }
      if (name === "gradient" || name === "rainbow") {
        if (close) { const i = colors.map((c) => c.kind).lastIndexOf(name); if (i >= 0) colors.splice(i, 1); return; }
        const stops = args.map(col).filter(Boolean);
        colors.push({ kind: name, stops: stops.length ? stops : ["#ffffff", "#000000"], n: spanLen(idx, name), i: 0 });
        return;
      }
      const named = name === "color" || name === "colour" || name === "c";
      if (close && (named || name === "transition" || col(name))) { colors.pop(); return; }
      const stops = args.map(col).filter(Boolean);
      const c = named ? col(args[0]) : name === "transition" ? mix(stops.length ? stops : ["#ffffff"], Number(args.at(-1)) || 0) : col(name);
      if (c && !close) { colors.push({ kind: "fixed", c }); return; }
      // balise inconnue ou refusée par le serveur : elle s'affiche telle quelle
    }
    const style = () => (deco.b ? "font-weight:700;" : "") + (deco.i ? "font-style:italic;" : "")
      + (deco.u || deco.s ? `text-decoration:${deco.u ? "underline " : ""}${deco.s ? "line-through" : ""};` : "") + (deco.o ? "filter:blur(1.2px);" : "");
    const top = colors.at(-1);
    if (!top || top.kind === "fixed") { out += `<span style="color:${top ? top.c : "#aaaaaa"};${style()}">${esc(p)}</span>`; return; }
    for (const ch of p) { // dégradé ou arc-en-ciel : une couleur par caractère
      const f = top.n > 1 ? top.i / (top.n - 1) : 0;
      out += `<span style="color:${top.kind === "rainbow" ? hue(f * 330) : mix(top.stops, f)};${style()}">${esc(ch)}</span>`;
      top.i++;
    }
  });
  return out;
}
function updateMotd() {
  const a = document.getElementById("motd1"), b = document.getElementById("motd2"), prev = document.getElementById("motd-prev");
  if (a && b && prev) prev.innerHTML = miniToHtml(a.value) + "\n" + miniToHtml(b.value);
}

V.journal = () => `
  <div class="h-title">${ib("af_echo", "#a3a3a3", "lg")}<div><h1>${t("page.journal")}</h1><p>${t("journal.lead")}</p></div>
    <div class="actions"><button class="btn" id="audit-export">${t("journal.export")}</button></div></div>
  <div class="card"><table class="table"><thead><tr><th>${t("journal.th.who")}</th><th>${t("journal.th.action")}</th><th class="hide-sm">${t("journal.th.from")}</th><th>${t("journal.th.when")}</th></tr></thead><tbody>
    ${api.state.audit.map((e) => `<tr><td><span class="who">${isConsole(e.who) ? ib("redstone", "#64748b") : head(e.who)}${esc(e.who)}</span></td><td>${ib(AUDIT_ICON(e.action), "#7c3aed")}&nbsp; ${auditText(e)}</td><td class="hide-sm dim mono">${esc(e.ip)}</td><td class="muted">${ago(e.time)}</td></tr>`).join("")
      || `<tr><td colspan="4" class="dim" style="padding:24px 12px">${t("common.nothingYet")}</td></tr>`}
  </tbody></table></div>`;

V.acces = () => `
  <div class="h-title">${ib("af_verrouille", "#f59e0b", "lg")}<div><h1>${t("page.acces")}</h1><p>${t("access.lead")}</p></div>
    <div class="actions">${api.mode === "live" ? `<button class="btn danger" id="logout">${t("menu.logout")}</button>` : ""}</div></div>
  <div class="linkbox">${ib("af_verrouille", "#f59e0b", "lg")}<div style="flex:1">${t("access.box")}</div></div>
  ${ACC.classic()}
  <section class="grid g2">
    <div class="card role"><div class="row">${meHead("head-32")}<div><b style="font:600 19px var(--f-pixel)">${esc(api.me.name)}</b><div class="dim" style="font-size:12px">${t(api.me.inGame ? "access.inGame" : "access.notInGame")} · ${t("access.sessions", { n: api.info.sessions })}</div></div></div>
      <div class="perm">${RIGHTS.map((k) => `<span class="${api.can(k) ? "on" : ""}">${t(`right.${k}`)}</span>`).join("")}</div></div>
    <div class="card"><h2>${t("access.perms")}</h2>
      <table class="table"><tbody>
        ${[["nyxcore.panel", t("access.open")], ...RIGHTS.map((k) => [`nyxcore.panel.${k}`, t(`right.${k}`)])].map(([p, l]) => `<tr><td class="mono" style="font-size:12px">${p}</td><td class="muted">${l}</td></tr>`).join("")}
      </tbody></table>
      <p class="dim" style="font-size:12px;margin-top:10px">${t("access.default")}</p>
    </div>
  </section>
  <section class="card">
    <h2>${t("sess.title")}</h2>
    ${!api.can("settings") ? `<p class="dim">${t("sess.need")}</p>` : `<div class="sess-list" id="sess-list">${sessRows()}</div><p class="dim" style="font-size:12px;margin-top:10px">${t("sess.restart")}</p>`}
  </section>`;
function sessRows() {
  const list = api.sessions || [];
  return list.map((s) => `
    <div class="sess">${isConsole(s.name) ? ib("redstone", "#64748b") : head(s.name, "head-28")}
      <div class="sess-txt"><b>${esc(s.name)}</b><small>${t("sess.meta", { ago: ago(s.created), h: Math.max(0, Math.round((s.expires - Date.now()) / 3600000)) })}${s.via ? ` · ${t(`sess.via.${s.via}`)}` : ""}${s.ip ? ` · <span class="mono">${esc(s.ip)}</span>` : ""}</small></div>
      ${s.current ? `<span class="tag ok">${t("sess.current")}</span>` : s.closable ? `<button class="btn ghost" data-sess-close="${esc(s.id)}" data-sess-name="${esc(s.name)}">${t("sess.close")}</button>` : ""}
    </div>`).join("") || `<p class="dim">…</p>`;
}
async function loadSessions() {
  if (!api.can("settings")) return;
  if (api.mode !== "live") {
    api.sessions = [{ id: "a", name: api.me.name, created: Date.now() - 600000, expires: Date.now() + 11.8 * 3600000, ip: "192.168.1.20", current: true },
      { id: "b", name: "Lunaria", created: Date.now() - 7200000, expires: Date.now() + 10 * 3600000, ip: "86.214.3.18", current: false, closable: true }];
  } else {
    try { api.sessions = await api.get("/api/sessions"); } catch { return; }
  }
  const box = document.getElementById("sess-list"); if (box) { box.innerHTML = sessRows(); paintHeads(box); }
}

V.modules = () => `
  <div class="h-title">${ib("af_butin", "#d946ef", "lg")}<div><h1>${t("page.modules")}</h1><p>${t("modules.lead")}</p></div></div>
  <div class="grid g3">${MODULES.map(modCard).join("")}</div>`;

V.module = (id) => {
  const m = MODULES.find((x) => x.id === id); if (!m) return V.modules();
  if (m.page) { setTimeout(() => location.replace(modHref(m)), 0); return ""; } // ancienne adresse d'un module qui a sa page
  const installed = m.status === "installed", ver = api.info.modules.find((x) => x.name === m.name)?.version;
  return `
  <section class="mod-hero" style="--c:${m.color}">
    ${ib(m.icon, m.color, "xl")}
    <div><div class="row">${modTag(m)}</div>
      <h1 style="margin-top:8px">${m.name}</h1><p>${m.pitch}</p></div>
    <div class="cta">${installed
      ? `<span class="tag ok">${t("module.version", { v: esc(ver || "?") })}</span><span class="dim" style="font-size:12px">${t("module.tabSoon")}</span>`
      : m.status === "available"
        ? `<span class="dim" style="font-size:12px">${t("module.onBBB", { price: m.price })}</span>`
        : `<span class="dim" style="font-size:12px">${t("module.nextUpdate")}</span>`}</div>
  </section>
  <section class="grid g3">${m.feats.map(([ft, fd]) => `<div class="card feat">${ib(m.icon, m.color)}<div><strong>${ft}</strong><p>${fd}</p></div></div>`).join("")}</section>
  <div class="soon-veil"><div>${ib(m.icon, m.color, "xl")}<br><strong>${t("module.soonTitle", { name: m.name })}</strong><p>${t("module.soonText")}</p></div></div>`;
};

// V.connexion : access.js (pseudo + mot de passe, ou /nyx panel)

/* ---------- routeur ---------- */
/* fond de chaque page : la même vraie capture que sa tuile sur l'accueil */
const PAGE_BG = { tableau: "nyx-tableau", joueurs: "nuit-communaute", joueur: "nuit-communaute", console: "heros-crepuscule", reglages: "nyx-reglages",
  journal: "nuit-chateau", acces: "nyx-acces", integrations: "cite-matin", regions: "paysage-couchant" };
const SANS_PHOTO = new Set(["modules", "module"]); // pages des modules : fond nuit, sans photo
function route() {
  let hash = location.hash.replace(/^#\//, "") || "accueil";
  if (api.mode === "login" && !hash.startsWith("connexion")) hash = "connexion";
  if (!ACC.pageOpen(hash.split("/")[0])) hash = "accueil"; // un onglet fermé (page Accès) n'ouvre rien
  const [page, arg] = hash.split("/");
  const view = document.getElementById("view");
  const fn = (Object.hasOwn(V, page) && V[page]) || V.accueil || V.tableau; // jamais V.constructor & co
  // toutes les pages ont la même barre d'onglets et un fond photo flouté ; seule la connexion a sa propre mise en page
  const own = page === "connexion";
  const bg = page === "x" ? (X.defs[arg] && X.defs[arg].photo) || "cite-matin" : Object.hasOwn(PAGE_BG, page) ? PAGE_BG[page] : null;
  if (page === "x" && X.lastId !== arg && X.st[arg]) X.st[arg].loaded = false; // pages d'intégration relues à chaque arrivée
  X.lastId = page === "x" ? arg : null;
  if (page === "regions") RG.list = null; // régions relues à chaque arrivée sur la page (regions.js)
  view.innerHTML = own ? fn(arg) : `<div class="fs-page">
    ${SANS_PHOTO.has(page) || (page === "x" && X.mod(arg)) ? "" : `<div class="fs-bg" style="background-image:url('assets/photos/photo-${bg || "cite-couchant"}.webp')"></div>`}
    ${fsNav(page === "x" && X.mod(arg) ? "modules" : page === "x" && X.core(arg) ? arg : page)}
    <main class="fs-content">${fn(arg)}</main>
  </div>`;
  const mod = page === "module" ? MODULES.find((m) => m.id === arg) : null;
  const xName = page === "x" && X.defs[arg] ? esc(X.defs[arg].name) : null;
  document.getElementById("crumbs").innerHTML = `NyxCore / <b>${mod ? mod.name : xName || t(tHas(`page.${page}`) ? `page.${page}` : "page.accueil")}</b>`;
  renderNav(page === "module" ? "module/" + arg : page);
  renderChrome();
  document.body.classList.add("fs");
  document.getElementById("side").classList.remove("open");
  paintHeads(); draw(); countUp();
  if (page === "console") {
    if (api.mode === "live") { api.consoleSeq = 0; pollConsole(); } else DEMO_LOGS.forEach(pushLog);
  }
  if (page === "reglages") { updateMotd(); loadSettings(); }
  if (page === "acces") { loadSessions(); ACC.load(); }
  if (page === "x") X.after();
  if (page === "journal" || page === "tableau") api.mode === "live" && api.refreshAudit().then(() => page === "journal" && location.hash.startsWith("#/journal") && refreshContent(V.journal));
  window.scrollTo({ top: 0 });
}

function set2(id, v) { const e = document.getElementById(id); if (e) e.textContent = v; }
/** Redessine le contenu de la page sans toucher à la barre d'onglets ni au fond. */
function refreshContent(fn, arg) {
  const c = document.querySelector(".fs-content");
  if (c) { c.innerHTML = fn(arg); paintHeads(c); countUp(c); }
}
function draw() {
  const s = api.state, st = api.stats, tps = s.tps.at(-1) ?? 20, mspt = s.mspt.at(-1) ?? 0;
  const big = document.getElementById("big"); if (big) bigChart(big);
  const hub = document.getElementById("hub-chart"); if (hub) spark(hub, s.tps.map((t, i) => t - (s.mspt[i] || 0) / 20), "rgb(244,63,94)", 15, 21);
  set2("hub-tps", tps.toFixed(1)); set2("hub-tps-v", tps.toFixed(1)); set2("hub-mspt", mspt.toFixed(1));
  const r = document.getElementById("ring-tps"); if (r) ring(r, tps, 20, "#4ade80");
  const sp = document.getElementById("sp-mspt"); if (sp) spark(sp, s.mspt, "rgb(14,165,233)", 0, 50);
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.firstChild.nodeValue = v; };
  set("k-tps", tps.toFixed(1)); set("k-mspt", mspt.toFixed(1)); set("k-players", String(st.online)); set("k-mem", fmtGo(st.memUsed));
  const bar = document.getElementById("k-mem-bar"); if (bar) bar.style.width = `${Math.round((st.memUsed / st.memMax) * 100)}%`;
  // hub-players : la pastille de la barre d'onglets (top-players est celle de l'ancienne barre du haut, cachée)
  set2("top-tps", tps.toFixed(1)); set2("top-players", st.online); set2("hub-players", st.online); set2("hub-mem", `${fmtGo(st.memUsed)} ${t("unit.gb")}`);
  set2("hub-chunks", fmtNum(st.chunks)); set2("hub-ents", fmtNum(st.entities));
}

/* ---------- interactions ---------- */
let toastTimer;
function toast(msg, bad) {
  const box = document.getElementById("toast");
  box.innerHTML = `<img src="${I(bad ? "af_critique" : "emerald")}" alt="">${esc(msg)}`; box.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (box.hidden = true), 2600);
}
document.addEventListener("click", (e) => {
  const tst = e.target.closest("[data-toast]"); if (tst) { if (tst.tagName !== "INPUT") e.preventDefault(); toast(tst.dataset.toast); }
  const row = e.target.closest("[data-player]"); if (row) location.hash = `#/joueur/${encodeURIComponent(row.dataset.player)}`;
  const lvl = e.target.closest("[data-lvl]");
  if (lvl) {
    consoleFilter = lvl.dataset.lvl;
    document.querySelectorAll("[data-lvl]").forEach((c) => c.classList.toggle("on", c === lvl));
    document.querySelectorAll("#console .ln").forEach((l) => (l.hidden = consoleFilter !== "ALL" && l.dataset.l !== consoleFilter));
  }
  const wf = e.target.closest("[data-world]");
  if (wf) {
    worldFilter = wf.dataset.world;
    document.querySelectorAll("[data-world]").forEach((c) => c.classList.toggle("on", c === wf));
    document.getElementById("ptable").innerHTML = playerRows(); paintHeads();
  }
  if (e.target.id === "motd-save") {
    const l1 = document.getElementById("motd1").value, l2 = document.getElementById("motd2").value;
    saveSetting({ motd: l2 ? `${l1}\n${l2}` : l1 }, t("set.motdSaved"));
  }
  if (e.target.id === "logout") api.post("/api/logout").finally(() => { api.mode = "login"; location.hash = "#/connexion"; route(); });
  if (e.target.id === "audit-export") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(api.state.audit, null, 2)], { type: "application/json" }));
    a.download = "nyxcore-audit.json"; a.click();
  }
  if (e.target.closest("#assistant-fab")) document.getElementById("assistant").hidden = !document.getElementById("assistant").hidden;
  if (e.target.closest("#assistant-close")) document.getElementById("assistant").hidden = true;
  if (e.target.closest("#burger")) document.getElementById("side").classList.toggle("open");
  // étape 1.4 : liste blanche, annonces, sessions
  const wlDel = e.target.closest("[data-wl-del]"); if (wlDel) wlChange("remove", wlDel.dataset.wlDel);
  if (e.target.id === "ann-add") { document.querySelector(".ann-empty")?.remove(); document.getElementById("ann-list").insertAdjacentHTML("beforeend", annRow("")); document.querySelector(".ann-row:last-child .ann-text")?.focus(); }
  if (e.target.closest(".ann-del")) e.target.closest(".ann-row").remove();
  if (e.target.closest(".ann-send")) {
    const text = e.target.closest(".ann-row").querySelector(".ann-text").value.trim();
    if (text) (api.mode === "live" ? api.post("/api/announcements/send", { text }) : Promise.resolve()).then(() => toast(t("ann.sent")), (er) => toast(t("common.denied", { msg: er.message }), true));
  }
  if (e.target.id === "ann-save") annSave({ messages: annTexts(), interval: Number(document.getElementById("ann-interval").value) || 10 }, t("ann.saved"));
  const sc = e.target.closest("[data-sess-close]");
  if (sc) (api.mode === "live" ? api.post(`/api/sessions/${sc.dataset.sessClose}/close`) : Promise.resolve()).then(() => {
    api.sessions = (api.sessions || []).filter((s) => s.id !== sc.dataset.sessClose); toast(t("sess.closed", { name: sc.dataset.sessName }));
    const box = document.getElementById("sess-list"); if (box) { box.innerHTML = sessRows(); paintHeads(box); }
  }, (er) => toast(t("common.denied", { msg: er.message }), true));
});
document.addEventListener("change", (e) => {
  const rule = e.target.dataset && e.target.dataset.rule;
  if (rule) saveSetting({ rules: { [rule]: e.target.checked } }, t(e.target.checked ? "set.ruleOn" : "set.ruleOff", { rule }));
  if (e.target.id === "set-whitelist") saveSetting({ whitelist: e.target.checked }, t(e.target.checked ? "set.wlOn" : "set.wlOff"));
  if (e.target.id === "set-max") saveSetting({ maxPlayers: Number(e.target.value) }, t("set.maxToast", { n: e.target.value }));
});
document.addEventListener("input", (e) => {
  if (e.target.id === "motd1" || e.target.id === "motd2") updateMotd();
  if (e.target.id === "psearch") {
    searchFilter = e.target.value.toLowerCase();
    document.getElementById("ptable").innerHTML = playerRows(); paintHeads();
  }
});
document.addEventListener("submit", async (e) => {
  if (e.target.id !== "cmd") return; e.preventDefault();
  const v = document.getElementById("cmd-in"), cmd = v.value.trim(); if (!cmd) return;
  v.value = "";
  if (api.mode !== "live") { pushLog({ level: "INFO", source: "NyxCore", text: `${api.me.name} issued server command: /${cmd}` }); return; }
  try { await api.post("/api/console", { command: cmd }); pollConsole(); } catch (err) { toast(t("common.denied", { msg: err.message }), true); }
});

window.addEventListener("hashchange", route);
window.addEventListener("resize", draw);

/* ---------- boucles de rafraîchissement ---------- */
/** Bandeau « connexion perdue » pendant un redémarrage du serveur ; il disparaît tout seul au retour. */
let netDown = false;
function netState(down) {
  if (down === netDown) return;
  netDown = down;
  let bar = document.getElementById("netbar");
  if (!bar) { bar = document.createElement("div"); bar.id = "netbar"; bar.className = "netbar"; bar.setAttribute("role", "status"); document.body.appendChild(bar); }
  bar.innerHTML = `<i class="spin"></i><span>${t("net.lost")}</span>`;
  bar.hidden = !down;
  if (!down) toast(t("net.back"));
}
/** Un administrateur vient d'ouvrir ou de fermer un de nos onglets (page Accès), ou nos permissions en jeu ont changé. */
async function refreshMe() {
  const me = await api.get("/api/me"), was = [...api.me.rights].sort().join(), full = api.me.full;
  api.me = me;
  if ([...me.rights].sort().join() === was && me.full === full) return;
  if (document.getElementById("nx-modal")) closeModal();
  document.dispatchEvent(new CustomEvent("nyxcore:rights")); // nouveau design : redessine tout, barre comprise (v2/main.js)
  route();
}
async function liveTick(n) {
  try {
    api.applyStats(await api.get("/api/stats"));
    netState(false);
    draw();
    if (n % 3 === 0) {
      await api.refreshPlayers();
      if (location.hash.startsWith("#/joueurs")) { document.getElementById("ptable").innerHTML = playerRows(); set2("p-count", t("players.count", { n: NAMES.length })); paintHeads(); }
    }
    if (n % 5 === 0) await refreshMe();
    if (location.hash.startsWith("#/console") || (n % 3 === 0 && document.getElementById("hub-log"))) pollConsole();
  } catch (e) {
    if (api.mode === "login") { netState(false); if (!location.hash.startsWith("#/connexion")) location.hash = "#/connexion/session"; else route(); return; }
    if (e instanceof TypeError) netState(true); // fetch impossible : serveur arrêté ou injoignable
  }
}
// hub.js complète V.accueil : premier affichage une fois tous les scripts lus et le plugin interrogé
// (la langue du serveur n'est connue qu'après api.init() : i18n.js la retient si l'utilisateur n'a rien choisi)
document.addEventListener("DOMContentLoaded", async () => {
  await api.init();
  initLang(api.info.language);
  route();
  let n = 0;
  setInterval(() => {
    n++;
    if (api.mode === "live") liveTick(n);
    else if (api.mode === "demo") {
      api.tickDemo(); draw();
      if (Math.random() < .5) pushLog({ ...DEMO_LOGS[Math.floor(Math.random() * DEMO_LOGS.length)], time: Date.now() });
    }
  }, 2000);
});

/* étape 1.4 : aperçu des annonces en direct, interrupteur, ajout à la liste blanche */
document.addEventListener("input", (e) => {
  if (e.target.classList?.contains("ann-text")) e.target.closest(".ann-row").querySelector(".ann-prev").innerHTML = miniToHtml(e.target.value);
});
document.addEventListener("change", (e) => {
  if (e.target.id === "ann-on") annSave({ enabled: e.target.checked }, t(e.target.checked ? "ann.on" : "ann.off"));
});
document.addEventListener("submit", (e) => {
  if (e.target.id !== "wl-form") return;
  e.preventDefault();
  const name = document.getElementById("wl-name").value.trim(); if (name) wlChange("add", name);
});
