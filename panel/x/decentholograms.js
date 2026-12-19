/* NyxCore — page DecentHolograms (1.3, voir x/x.js ; page de référence : x/worldguard.js).

   Onglet Hologrammes : liste (monde, position, pages, lignes, activé), carte 3D autour de l'hologramme choisi (x/voxel.js,
   ou plan vu du dessus), et sa fiche : aperçu fidèle des lignes comme en jeu (couleurs & et hexadécimales, dégradés,
   arc-en-ciel, #ICON: avec la vraie icône de l'objet, #HEAD:/#SMALLHEAD: avec la tête du joueur, #ENTITY:), pages,
   éditeur de lignes (ajouter, modifier avec aperçu en direct, monter, descendre, supprimer), actions au clic, réglages,
   déplacement, téléportation, activer/désactiver, suppression. Onglet Carte : tous les hologrammes d'un monde en 3D.
   API : DecentHologramsPage.java. Le rendu des couleurs (dhText) et le plan vu du dessus (dhTopMap) servent aussi à la
   page Citizens (x/citizens.js). */
"use strict";

const dhId = "decentholograms";
const DH_COL = "#06b6d4";
const DH_OFF = "#8d8993";
/** Hauteur par défaut d'une ligne (en blocs, réglages de DecentHolograms) : un bloc = 64 px dans l'aperçu. */
const DH_H = { TEXT: .3, ICON: .6, HEAD: .75, SMALLHEAD: .6, ENTITY: 1 };
const DH_KINDS = ["TEXT", "ICON", "HEAD", "SMALLHEAD", "ENTITY"];
const DH_CLICKS = ["LEFT", "RIGHT", "SHIFT_LEFT", "SHIFT_RIGHT"];
/** Actions au clic : celles qui agissent avec des droits (commande du joueur ou de la console) sont réservées aux admins. */
const DH_ACTIONS = ["MESSAGE", "NEXT_PAGE", "PREV_PAGE", "PAGE", "SOUND", "TELEPORT", "CONNECT", "PERMISSION", "COMMAND", "CONSOLE"];
const DH_ADMIN_ACTIONS = new Set(["COMMAND", "CONSOLE"]);

const dhSel = (s) => (s.list || []).find((h) => h.name === s.sel) || null;
const dhLineCount = (h) => h.pages.reduce((n, p) => n + p.lines.length, 0);
const dhPg = (s, h) => Math.max(0, Math.min(s.page || 0, h.pages.length - 1));
const dhShown = (s) => (s.list || []).filter((h) => (s.world === "*" || h.world === s.world)
  && (!s.q || h.name.toLowerCase().includes(s.q) || h.pages.some((p) => p.lines.some((l) => dhPlain(l.content).toLowerCase().includes(s.q)))));
const dhNPages = (n) => t(n === 1 ? "x.decentholograms.onePage" : "x.decentholograms.nPages", { n });
const dhNLines = (n) => t(n === 1 ? "x.decentholograms.oneLine" : "x.decentholograms.nLines", { n });
const dhWhere = (h) => `${esc(h.world || "?")} · <span class="mono">${h.at.map((v) => Math.round(v)).join(" ")}</span>`;
const dhMe = () => api.state.online.find((p) => p.name === api.me.name) || null;
const dhCtx = (h, pg) => ({ player: isConsole(api.me.name) ? "Steve" : api.me.name, page: pg + 1, pages: h ? h.pages.length : 1 });

/** L'objet qui représente un hologramme : sa première icône (ou entité), sinon la poche d'encre lumineuse. */
function dhIcon(h) {
  for (const p of h.pages) for (const l of p.lines) {
    if (l.type === "ICON" && l.item && texUrl(l.item)) return l.item;
    if (l.type === "ENTITY" && l.entity && texUrl(`${l.entity}_spawn_egg`)) return `${l.entity}_spawn_egg`;
  }
  return h.enabled ? "glow_ink_sac" : "ink_sac";
}
/** Objets sans texture plate dans le jeu (coffres, têtes, bouclier… dessinés par un modèle) : un objet proche. */
const DH_ALT = { chest: "barrel", trapped_chest: "barrel", ender_chest: "ender_eye", shield: "iron_ingot", player_head: "name_tag", decorated_pot: "brick" };
const dhItem = (id) => (id && texUrl(id) ? id : DH_ALT[id] || "item_frame");
const dhFirstText = (h) => { for (const p of h.pages) for (const l of p.lines) if (l.type === "TEXT" && dhPlain(l.content)) return l.content; return ""; };

/* ---------- couleurs comme en jeu (partagé avec x/citizens.js) ----------
   DecentHolograms : codes & et §, &#rrggbb, {#rrggbb}, <#rrggbb>, #rrggbb, &x&r&r&g&g&b&b, dégradés <#a>texte</#b> (ou {#a}…{/#b}),
   <RAINBOW80>texte</RAINBOW> ; {player}, {page}, {pages} remplacés ; %espaces_réservés% mis en évidence.
   mini = true (noms Citizens) : balises MiniMessage en plus (<red>, <color:#…>, <gradient:…>, <rainbow>, <bold>…).
   Repères internes : \u0001 couleur seule (dégradé), \u0002 couleur qui remet le style à zéro, \u0003/\u0004 style on/off,
   \u0005…\u0006 espace réservé. Jamais d'italique (règle de la DA : &o est ignoré). */
const DH_LEGACY = { 0: "#000000", 1: "#0000aa", 2: "#00aa00", 3: "#00aaaa", 4: "#aa0000", 5: "#aa00aa", 6: "#ffaa00", 7: "#aaaaaa",
  8: "#555555", 9: "#5555ff", a: "#55ff55", b: "#55ffff", c: "#ff5555", d: "#ff55ff", e: "#ffff55", f: "#ffffff" };
const DH_NAMED = { black: "0", dark_blue: "1", dark_green: "2", dark_aqua: "3", dark_red: "4", dark_purple: "5", gold: "6", gray: "7", grey: "7",
  dark_gray: "8", dark_grey: "8", blue: "9", green: "a", aqua: "b", red: "c", light_purple: "d", yellow: "e", white: "f" };
const DH_DECO = { bold: "l", b: "l", underlined: "n", u: "n", strikethrough: "m", st: "m", obfuscated: "k", obf: "k", italic: "o", i: "o", em: "o" };
const dhRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const dhHex = (rgb) => "#" + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
function dhMix(stops, f) {
  if (stops.length < 2) return stops[0] || "#ffffff";
  const x = Math.min(stops.length - 1.0001, Math.max(0, f) * (stops.length - 1)), i = Math.floor(x), k = x - i;
  const a = dhRgb(stops[i]), b = dhRgb(stops[i + 1]);
  return dhHex(a.map((v, j) => v + (b[j] - v) * k));
}
function dhHue(f, sat = 1) {
  const h = f * 6, c = sat, x = c * (1 - Math.abs((h % 2) - 1)), m = 1 - c;
  const [r, g, b] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
  return dhHex([(r + m) * 255, (g + m) * 255, (b + m) * 255]);
}
const DH_CODE = /([&§]#[0-9a-f]{6}|[&§][0-9a-fk-or]|[\u0001\u0002][0-9a-f]{6}|[\u0003\u0004][a-z]|[\u0005\u0006])/i;
/** Une couleur par caractère visible (les codes de style restent en place). */
function dhPaint(inner, colorAt) {
  const parts = inner.split(DH_CODE);
  const n = parts.reduce((k, p, i) => k + (i % 2 ? 0 : [...p].length), 0);
  let i = 0;
  return parts.map((p, j) => (j % 2 ? p : [...p].map((ch) => `\u0001${colorAt(i++, n).slice(1)}${ch}`).join(""))).join("");
}
function dhColor(v) {
  v = String(v || "").toLowerCase().replace(/^color:/, "");
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  return DH_NAMED[v] ? DH_LEGACY[DH_NAMED[v]] : null;
}
function dhPrepare(raw, ctx = {}, mini = false) {
  let s = String(raw ?? "");
  s = s.replace(/\{player\}/gi, ctx.player || "Steve").replace(/\{page\}/gi, ctx.page || 1).replace(/\{pages\}/gi, ctx.pages || 1);
  s = s.replace(/<#ANIM:[^>]{1,40}>|<\/#ANIM>/gi, "");
  s = s.replace(/[&§]x((?:[&§][0-9a-f]){6})/gi, (m, h) => "\u0002" + h.replace(/[&§]/g, "").toLowerCase());
  if (mini) {
    s = s.replace(/<gradient((?::[#\w]+)+)>([\s\S]*?)(<\/gradient>|$)/gi, (m, args, txt) => {
      const stops = args.split(":").slice(1).map(dhColor).filter(Boolean);
      return dhPaint(txt, (i, n) => dhMix(stops.length ? stops : ["#ffffff"], n > 1 ? i / (n - 1) : 0));
    });
    s = s.replace(/<rainbow(?::!?\d*)?>([\s\S]*?)(<\/rainbow>|$)/gi, (m, txt) => dhPaint(txt, (i, n) => dhHue(n > 1 ? (i / n) : 0)));
  }
  s = s.replace(/[<{]#([0-9a-f]{6})[}>]((?:(?![<{]#[0-9a-f]{6}[}>])[\s\S])*?)[<{]\/#([0-9a-f]{6})[}>]/gi,
    (m, a, txt, b) => dhPaint(txt, (i, n) => dhMix([`#${a}`, `#${b}`], n > 1 ? i / (n - 1) : 0)));
  s = s.replace(/<gradient:([0-9a-f]{6})>([\s\S]*?)<\/gradient:([0-9a-f]{6})>/gi,
    (m, a, txt, b) => dhPaint(txt, (i, n) => dhMix([`#${a}`, `#${b}`], n > 1 ? i / (n - 1) : 0)));
  s = s.replace(/<RAINBOW(\d{1,3})>([\s\S]*?)<\/RAINBOW>/gi, (m, sat, txt) => dhPaint(txt, (i, n) => dhHue(n > 1 ? i / n : 0, Math.min(100, Number(sat)) / 100)));
  s = s.replace(/[<{]#([0-9a-f]{6})[}>]|[&§]?#([0-9a-f]{6})/gi, (m, a, b) => "\u0002" + (a || b).toLowerCase());
  if (mini) {
    s = s.replace(/<(\/?)(!?)([a-z_]+|color:[#\w]+|c:[#\w]+)>/gi, (m, close, neg, name) => {
      const n = name.toLowerCase().replace(/^c:/, "color:");
      if (n === "reset") return "&r";
      if (DH_DECO[n]) return (close || neg ? "\u0004" : "\u0003") + DH_DECO[n];
      const c = dhColor(n);
      if (c) return close ? "\u0002ffffff" : "\u0002" + c.slice(1);
      return /^(click|hover|insert|font|key|lang|newline|br|transition|selector|score|nbt)/.test(n.replace(/^color:/, "")) ? "" : m;
    });
  }
  return s.replace(/%[A-Za-z0-9_:.\-]{1,64}%/g, (m) => `\u0005${m}\u0006`);
}
/** Texte d'une ligne en HTML : un span par style, couleurs du jeu, ombre portée comme en jeu (CSS .dh-tx). */
function dhText(raw, ctx, { mini = false, base = "#ffffff" } = {}) {
  const s = dhPrepare(raw, ctx, mini);
  let col = base, f = {}, ph = false, buf = "", out = "";
  const flush = () => {
    if (!buf) return;
    const deco = [f.n ? "underline" : "", f.m ? "line-through" : ""].filter(Boolean).join(" ");
    out += `<span class="${f.k ? "dh-obf" : ""}${ph ? " dh-ph" : ""}" style="color:${col}${f.l ? ";font-weight:700" : ""}${deco ? `;text-decoration:${deco}` : ""}">${esc(buf)}</span>`;
    buf = "";
  };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if ((ch === "&" || ch === "§") && i + 1 < s.length) {
      const c = s[i + 1].toLowerCase();
      if (DH_LEGACY[c]) { flush(); col = DH_LEGACY[c]; f = {}; i++; continue; }
      if ("klmno".includes(c)) { flush(); if (c !== "o") f[c] = 1; i++; continue; }
      if (c === "r") { flush(); col = base; f = {}; i++; continue; }
    }
    if (ch === "\u0001" || ch === "\u0002") { flush(); col = "#" + s.slice(i + 1, i + 7); if (ch === "\u0002") f = {}; i += 6; continue; }
    if (ch === "\u0003" || ch === "\u0004") { flush(); const c = s[i + 1]; if (c !== "o") f[c] = ch === "\u0003" ? 1 : 0; i++; continue; }
    if (ch === "\u0005" || ch === "\u0006") { flush(); ph = ch === "\u0005"; continue; }
    buf += ch;
  }
  flush();
  return out;
}
/** Le même texte sans couleurs (recherche, titres, journal). */
function dhPlain(raw, mini = true) {
  return dhPrepare(raw, {}, mini).replace(/[&§](#[0-9a-f]{6}|[0-9a-fk-or])/gi, "").replace(/[\u0001\u0002][0-9a-f]{6}|[\u0003\u0004][a-z]|[\u0005\u0006]/gi, "").trim();
}

/* ---------- aperçu comme en jeu ---------- */
/** Une ligne décrite par son contenu seul (aperçu d'une ligne pas encore enregistrée). */
function dhLineOf(content) {
  const p = dhParse(content);
  const l = { content, type: p.kind, height: DH_H[p.kind] };
  if (p.kind === "ICON") { l.item = p.value; l.enchanted = p.ench; }
  if (p.kind === "HEAD" || p.kind === "SMALLHEAD") { l.item = "player_head"; if (p.value) l.owner = p.value; }
  if (p.kind === "ENTITY") l.entity = p.value;
  return l;
}
function dhParse(content) {
  const m = /^#(ICON|HEAD|SMALLHEAD|ENTITY):\s*(.*)$/i.exec(content || "");
  if (!m) return { kind: "TEXT", value: content || "" };
  const kind = m[1].toUpperCase(), rest = m[2].trim();
  if (kind === "ENTITY") return { kind, value: rest.toLowerCase() };
  const mat = (rest.split(/[\s({!]/)[0] || "").toLowerCase(), owner = (/\(([^)]*)\)/.exec(rest) || [])[1] || "";
  return kind === "ICON" ? { kind, value: mat, ench: /!ENCHANTED/i.test(rest) } : { kind, value: owner };
}
function dhCompose(kind, value, ench) {
  value = String(value || "").trim();
  if (kind === "ICON") return `#ICON: ${value.toUpperCase()}${ench ? " !ENCHANTED" : ""}`;
  if (kind === "HEAD" || kind === "SMALLHEAD") return `#${kind}: PLAYER_HEAD${value ? ` (${value})` : ""}`;
  if (kind === "ENTITY") return `#ENTITY: ${value.toUpperCase()}`;
  return value;
}
function dhHead(l, ctx, cls) {
  if (l.skinUrl) { const key = `#${l.skinUrl.slice(-10)}`; SKINS.set(key, l.skinUrl); return head(key, cls); }
  const who = String(l.owner || "").replace(/\{player\}|%player(_name)?%/gi, ctx.player);
  return head(/^[A-Za-z0-9_]{1,16}$/.test(who) ? who : ctx.player, cls);
}
function dhLineHtml(l, ctx, i, on) {
  const px = Math.max(12, Math.round((l.height || DH_H[l.type] || .3) * 64));
  const attr = `class="dh-l dh-${l.type.toLowerCase()} ${l.enchanted ? "ench" : ""} ${on ? "on" : ""}" style="--h:${px}px"${i != null ? ` data-x-act="line" data-x-arg="${i}"` : ""}`;
  if (l.type === "ICON") return `<div ${attr}><span class="dh-item">${itemIcon(dhItem(l.item))}</span></div>`;
  if (l.type === "HEAD" || l.type === "SMALLHEAD") return `<div ${attr}>${dhHead(l, ctx, "dh-hd")}</div>`;
  if (l.type === "ENTITY") return `<div ${attr}><span class="dh-item">${itemIcon(texUrl(`${l.entity}_spawn_egg`) ? `${l.entity}_spawn_egg` : "spawner")}</span><small>${esc(niceName(l.entity || "?"))}</small></div>`;
  const html = dhText(l.content, ctx);
  return `<div ${attr}>${html ? `<span class="dh-tx">${html}</span>` : ""}</div>`;
}
/** Le décor : ciel de nuit, l'hologramme qui flotte, une rangée de vrais blocs d'herbe en bas. */
function dhStage(lines, ctx, { off, sel, small } = {}) {
  const body = lines.length ? lines.map((l, i) => dhLineHtml(l, ctx, small ? null : i, i === sel)).join("") : `<p class="dh-void">${t("x.decentholograms.noLines")}</p>`;
  return `<div class="dh-stage ${off ? "off" : ""} ${small ? "small" : ""}"><div class="dh-holo">${body}</div><div class="dh-ground"></div>
    ${off ? `<span class="dh-offtag">${t("x.decentholograms.offStage")}</span>` : ""}</div>`;
}

/* ---------- la page ---------- */
X.def(dhId, {
  name: "DecentHolograms", color: DH_COL, icon: "glow_ink_sac", photo: "cite-couchant",
  async load(s) {
    const [list, worlds] = await Promise.all([X.get(dhId, "holograms"), X.get(dhId, "worlds")]);
    s.list = list; s.worlds = worlds;
    s.q = s.q || ""; s.world = s.world || "*";
    if (s.sel && !dhSel(s)) s.sel = null;
    if (!s.mapWorld || !worlds.some((w) => w.name === s.mapWorld)) s.mapWorld = (list[0] || worlds[0] || {}).world || (worlds[0] || {}).name;
  },
  kpis: (s) => [["glow_ink_sac", s.list.length, t("x.decentholograms.kpi.holos")],
    ["oak_sign", s.list.reduce((n, h) => n + dhLineCount(h), 0), t("x.decentholograms.kpi.lines")],
    ["book", s.list.reduce((n, h) => n + h.pages.length, 0), t("x.decentholograms.kpi.pages")],
    ["ender_eye", s.list.filter((h) => h.enabled).length, t("x.decentholograms.kpi.shown")]],
  tabs: [
    { id: "holograms", icon: "glow_ink_sac", label: "x.decentholograms.tab.holos", count: (s) => s.list.length, render: dhMain, after: (s) => dhAfter(s, "dh") },
    { id: "map", icon: "filled_map", label: "x.decentholograms.tab.map", render: dhMapTab, after: (s) => dhAfter(s, "dh-big") },
  ],
  actions: {
    world: (el, s) => { s.world = el.dataset.xArg; X.render(); },
    mapWorld: (el, s) => { s.mapWorld = el.dataset.xArg; s.vxArea = null; X.render(); },
    view: (el, s) => { s.view = el.dataset.xArg; X.render(); },
    select: (el, s) => { const n = el.dataset.xArg; s.sel = s.sel === n ? null : n; s.page = 0; s.line = null; X.render(); },
    open: (el, s) => { s.sel = el.dataset.xArg; s.page = 0; location.hash = X.href(dhId, "holograms"); },
    page: (el, s) => { s.page = Number(el.dataset.xArg) || 0; s.line = null; X.render(); },
    line: (el, s) => { const i = Number(el.dataset.xArg); s.line = s.line === i ? null : i; X.render(); },
    create: (el, s) => dhCreate(s),
    lineAdd: (el, s) => dhLineDialog(s, dhSel(s), null),
    lineEdit: (el, s) => dhLineDialog(s, dhSel(s), Number(el.dataset.xArg)),
    lineUp: (el, s) => dhMoveLine(s, Number(el.dataset.xArg), -1),
    lineDown: (el, s) => dhMoveLine(s, Number(el.dataset.xArg), 1),
    lineDel: async (el, s) => {
      const h = dhSel(s), pg = dhPg(s, h), i = Number(el.dataset.xArg);
      await dhWrite(s, `line-del/${dhUrl(h)}/${pg}/${i}`, {}, t("x.decentholograms.lineRemoved", { n: i + 1 }));
      s.line = null; X.render();
    },
    pageAdd: async (el, s) => {
      const h = dhSel(s);
      await dhWrite(s, `page-add/${dhUrl(h)}`, { lines: [`&fPage ${h.pages.length + 1}`, "&7{page}/{pages}"] }, t("x.decentholograms.pageAdded"));
      s.page = dhSel(s).pages.length - 1; X.render();
    },
    pageDel: async (el, s) => {
      const h = dhSel(s), pg = dhPg(s, h);
      if (!await X.confirm({ title: t("x.decentholograms.pageDelTitle", { n: pg + 1 }), text: t("x.decentholograms.pageDelText") })) return;
      await dhWrite(s, `page-del/${dhUrl(h)}/${pg}`, {}, t("x.decentholograms.pageRemoved", { n: pg + 1 }));
      s.page = Math.max(0, pg - 1); X.render();
    },
    actionAdd: (el, s) => dhActionDialog(s, dhSel(s)),
    actionDel: async (el, s) => {
      const h = dhSel(s), pg = dhPg(s, h);
      await dhWrite(s, `action-del/${dhUrl(h)}/${pg}`, { click: el.dataset.click, index: Number(el.dataset.xArg) }, t("x.decentholograms.actionRemoved"));
      X.render();
    },
    move: (el, s) => dhMoveDialog(s, dhSel(s)),
    settings: (el, s) => dhSettings(s, dhSel(s)),
    toggle: async (el, s) => {
      const h = dhSel(s), on = !h.enabled;
      await dhWrite(s, `enable/${dhUrl(h)}`, { on }, t(on ? "x.decentholograms.enabledToast" : "x.decentholograms.disabledToast", { name: h.name }));
      X.render();
    },
    teleport: async (el, s) => { const h = dhSel(s); await X.post(dhId, `teleport/${dhUrl(h)}`); toast(t("x.decentholograms.teleported", { name: h.name })); },
    delete: async (el, s) => {
      const h = dhSel(s); if (!h) return;
      if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(h.name) }), text: t("x.decentholograms.deleteText") })) return;
      await X.post(dhId, `delete/${dhUrl(h)}`);
      s.list = s.list.filter((x) => x.name !== h.name); s.sel = null;
      toast(t("x.decentholograms.deleted", { name: h.name })); X.render();
    },
  },
  inputs: { search: (v, el, s) => { s.q = v.trim().toLowerCase(); X.swap("dh-list", dhRows(s)); } },
  demo: dhDemo,
});
const dhUrl = (h) => encodeURIComponent(h.name);

/* ---------- onglet Hologrammes ---------- */
function dhWorldChips(s, act, cur, all) {
  const count = (w) => s.list.filter((h) => h.world === w).length;
  const chips = s.worlds.map((w) => [w.name, worldIcon(w.name), count(w.name)]);
  return `<div class="dh-worlds">${(all ? [["*", "compass", s.list.length]] : []).concat(chips).map(([name, icon, n]) =>
    `<button class="dh-world ${name === cur ? "on" : ""}" data-x-act="${act}" data-x-arg="${esc(name)}">${itemIcon(icon)}<span>${name === "*" ? t("x.all") : esc(name)}</span><em>${n}</em></button>`).join("")}</div>`;
}
function dhMapCard(s, key, height, title) {
  const plan = s.view === "plan";
  const seg = `<span class="dh-seg">${[["3d", "x.vx.view3d"], ["plan", "x.vx.plan"]].map(([id, k]) =>
    `<button class="${(plan ? "plan" : "3d") === id ? "on" : ""}" data-x-act="view" data-x-arg="${id}">${t(k)}</button>`).join("")}</span>`;
  const map = plan || typeof X.voxel !== "function" ? `<canvas class="dh-plan" id="${key}-plan" style="height:${height}px"></canvas>` : X.voxel(key, { height });
  return X.card(title, map, { icon: "map", cls: "dh-map-card", tools: typeof X.voxel === "function" ? seg : "" });
}
function dhMain(s) {
  const sel = dhSel(s);
  const tools = `${X.search("search", s.q, t("x.decentholograms.search"))}${X.btn(t("x.decentholograms.new"), "create", { kind: "primary", icon: "glow_ink_sac" })}`;
  const mapTitle = sel ? t("x.decentholograms.around", { name: esc(sel.name) }) : t("x.decentholograms.mapOf", { world: esc(dhMapWorld(s) || "") });
  return `<div class="dh-top">${dhWorldChips(s, "world", s.world, true)}<div class="dh-tools">${tools}</div></div>
  <div class="x-split wide">
    <div class="dh-left">
      ${dhMapCard(s, "dh", 380, mapTitle)}
      ${X.card(t("x.decentholograms.list"), dhRows(s), { icon: "writable_book", part: "dh-list" })}
    </div>
    ${sel ? dhDetail(s, sel) : dhIdle(s)}
  </div>`;
}
function dhRows(s) {
  return X.rows(dhShown(s), (h) => {
    const first = dhFirstText(h);
    return X.row({
      icon: dhIcon(h), act: "select", arg: h.name, on: h.name === s.sel, r: h.enabled ? DH_COL : DH_OFF,
      title: esc(h.name), sub: `${first ? `<span class="dh-sub">${dhText(first, dhCtx(h, 0))}</span> · ` : ""}${dhWhere(h)}`,
      meta: `${h.pages.length > 1 ? X.tag(dhNPages(h.pages.length), "blue") : ""}${X.tag(dhNLines(dhLineCount(h)), "ether")}
        ${h.enabled ? "" : X.tag(t("x.decentholograms.off"), "red")}`,
    });
  }, s.q ? "x.noMatch" : "x.decentholograms.none");
}
function dhIdle(s) {
  const lines = s.list.reduce((n, h) => n + dhLineCount(h), 0);
  const sample = ["&#06b6d4&lDecentHolograms", `&7${t("x.decentholograms.idleSample")}`, "#ICON: GLOW_INK_SAC"].map(dhLineOf);
  return `<aside class="card x-detail dh-detail dh-idle" style="--r:${DH_COL}">
    ${dhStage(sample, dhCtx(null, 0), { small: true })}
    <h2>${t("x.decentholograms.kpi.holos")}</h2><p class="x-detail-sub">${t("x.decentholograms.idle", { n: s.list.length })}</p>
    <div class="x-stats">${X.stat(t("x.decentholograms.kpi.holos"), fmtNum(s.list.length), "glow_ink_sac")}
      ${X.stat(t("x.decentholograms.kpi.lines"), fmtNum(lines), "oak_sign")}
      ${X.stat(t("x.decentholograms.kpi.off"), fmtNum(s.list.filter((h) => !h.enabled).length), "ink_sac")}</div>
    <div class="x-detail-act">${X.btn(t("x.decentholograms.new"), "create", { kind: "primary", icon: "glow_ink_sac" })}</div>
  </aside>`;
}
function dhDetail(s, h) {
  const pg = dhPg(s, h), page = h.pages[pg], ctx = dhCtx(h, pg), inGame = api.mode !== "live" || api.me.inGame;
  const pages = `<div class="dh-pages">${h.pages.map((p, i) => `<button class="${i === pg ? "on" : ""}" data-x-act="page" data-x-arg="${i}">${t("x.decentholograms.page", { n: i + 1 })}</button>`).join("")}
    <button class="add" data-x-act="pageAdd" title="${esc(t("x.decentholograms.pageAdd"))}">+</button>
    ${h.pages.length > 1 ? `<button class="del" data-x-act="pageDel" title="${esc(t("x.decentholograms.pageDel"))}">×</button>` : ""}</div>`;
  const rows = page.lines.map((l, i) => `<div class="dh-ln ${i === s.line ? "on" : ""}">
      <span class="dh-ln-n">${i + 1}</span>
      <span class="dh-ln-ic">${l.type === "TEXT" ? itemIcon("oak_sign") : l.type === "ICON" ? itemIcon(dhItem(l.item)) : l.type === "ENTITY" ? itemIcon(texUrl(`${l.entity}_spawn_egg`) ? `${l.entity}_spawn_egg` : "spawner") : dhHead(l, ctx, "dh-hd-s")}</span>
      <button class="dh-ln-raw mono" data-x-act="lineEdit" data-x-arg="${i}" title="${esc(l.content)}">${esc(l.content) || `<span class="dim">${t("x.decentholograms.blank")}</span>`}</button>
      <span class="dh-ln-b"><button class="dh-ic" data-x-act="lineUp" data-x-arg="${i}"${i === 0 ? " disabled" : ""} title="${esc(t("x.decentholograms.up"))}">▲</button>
      <button class="dh-ic" data-x-act="lineDown" data-x-arg="${i}"${i === page.lines.length - 1 ? " disabled" : ""} title="${esc(t("x.decentholograms.down"))}">▼</button>
      <button class="dh-ic" data-x-act="lineEdit" data-x-arg="${i}" title="${esc(t("x.edit"))}">✎</button>
      <button class="dh-ic del" data-x-act="lineDel" data-x-arg="${i}" title="${esc(t("x.remove"))}">×</button></span></div>`).join("");
  const acts = Object.entries(page.actions || {}).flatMap(([click, list]) => list.map((a, i) => `<div class="dh-act">
      <span class="x-pill">${t(`x.decentholograms.click.${click}`)}</span><b>${esc(a.type)}</b><span class="dh-act-d mono" title="${esc(a.data || "")}">${esc(a.data || "")}</span>
      <button class="dh-ic del" data-x-act="actionDel" data-x-arg="${i}" data-click="${click}" title="${esc(t("x.remove"))}">×</button></div>`)).join("");
  return `<aside class="card x-detail dh-detail" style="--r:${h.enabled ? DH_COL : DH_OFF}">
    ${dhStage(page.lines, ctx, { off: !h.enabled, sel: s.line })}
    <h2>${esc(h.name)}</h2><p class="x-detail-sub">${dhWhere(h)}</p>
    <div class="x-tags">${h.enabled ? X.tag(t("x.decentholograms.on"), "green") : X.tag(t("x.decentholograms.off"), "red")}
      ${X.tag(dhNPages(h.pages.length), "blue")}${X.tag(dhNLines(dhLineCount(h)), "ether")}
      ${h.permission ? X.tag(`${itemIcon("tripwire_hook")} ${esc(h.permission)}`) : ""}</div>
    ${pages}
    <div class="dh-sec"><h4>${t("x.decentholograms.lines")} <em>${page.lines.length}</em></h4>
      <div class="dh-lns">${rows || `<p class="dim">${t("x.decentholograms.noLines")}</p>`}</div>
      <button class="btn ghost dh-small" data-x-act="lineAdd">${itemIcon("oak_sign", "x-bi")}${t("x.decentholograms.lineAdd")}</button></div>
    <div class="dh-sec"><h4>${t("x.decentholograms.actions")} <em>${Object.values(page.actions || {}).reduce((n, l) => n + l.length, 0)}</em></h4>
      ${acts ? `<div class="dh-acts">${acts}</div>` : `<p class="dim">${t("x.decentholograms.noActions")}</p>`}
      <button class="btn ghost dh-small" data-x-act="actionAdd">${itemIcon("lever", "x-bi")}${t("x.decentholograms.actionAdd")}</button></div>
    <div class="x-stats">${X.stat(t("x.decentholograms.range"), t("x.decentholograms.blocks", { n: h.displayRange }), "spyglass")}
      ${X.stat(t("x.decentholograms.interval"), t("x.decentholograms.ticks", { n: h.updateInterval }), "clock")}
      ${X.stat(t("x.decentholograms.facing"), `${h.facing}°`, "compass")}
      ${X.stat(t("x.decentholograms.origin"), t(h.downOrigin ? "x.decentholograms.originDown" : "x.decentholograms.originUp"), "lead")}</div>
    <div class="x-detail-act">
      ${X.btn(t("x.teleport"), "teleport", { icon: "ender_pearl", disabled: !inGame, title: inGame ? "" : t("x.decentholograms.notInGame") })}
      ${X.btn(t("x.decentholograms.move"), "move", { icon: "piston" })}
      ${X.btn(t(h.enabled ? "x.decentholograms.disable" : "x.decentholograms.enable"), "toggle", { icon: h.enabled ? "ink_sac" : "glow_ink_sac" })}
      ${X.btn(t("x.decentholograms.settings"), "settings", { icon: "comparator" })}
      ${X.btn(t("x.delete"), "delete", { kind: "danger", icon: "tnt" })}</div>
  </aside>`;
}

/* ---------- onglet Carte ---------- */
const dhMapWorld = (s) => { const sel = dhSel(s); return sel ? sel.world : s.world !== "*" ? s.world : s.mapWorld; };
function dhMapTab(s) {
  const w = s.mapWorld, list = s.list.filter((h) => h.world === w);
  return `<div class="dh-top">${dhWorldChips(s, "mapWorld", w, false)}</div>
  <div class="x-split">
    ${dhMapCard(s, "dh-big", 600, t("x.decentholograms.mapOf", { world: esc(w || "") }))}
    ${X.card(t("x.decentholograms.inWorld", { n: list.length }), X.rows(list, (h) => X.row({
      icon: dhIcon(h), act: "open", arg: h.name, r: h.enabled ? DH_COL : DH_OFF, title: esc(h.name), sub: dhWhere(h),
    }), "x.decentholograms.noneHere"), { icon: "glow_ink_sac", cls: "x-side" })}
  </div>`;
}

/* ---------- carte 3D (x/voxel.js) ou plan ----------
   Zone de 112 à 168 blocs autour de l'hologramme choisi, gardée tant qu'il y tient (sinon le terrain est relu). */
function dhAreaAround(points, at) {
  let b = [at[0], at[2], at[0], at[2]];
  const near = [...points].sort((p, q) => Math.hypot(p[0] - at[0], p[2] - at[2]) - Math.hypot(q[0] - at[0], q[2] - at[2]));
  for (const p of near) {
    const n = [Math.min(b[0], p[0]), Math.min(b[1], p[2]), Math.max(b[2], p[0]), Math.max(b[3], p[2])];
    if (n[2] - n[0] <= 110 && n[3] - n[1] <= 110) b = n;
  }
  const cx = (b[0] + b[2]) / 2, cz = (b[1] + b[3]) / 2, half = Math.max(56, Math.max(b[2] - b[0], b[3] - b[1]) / 2 + 24);
  return [Math.round(cx - half), Math.round(cz - half), Math.round(cx + half), Math.round(cz + half)];
}
const dhFits = (a, p) => p[0] >= a[0] + 10 && p[0] <= a[2] - 10 && p[2] >= a[1] + 10 && p[2] <= a[3] - 10;
function dhArea(s, key, world) {
  const store = (s.vx = s.vx || {}), cur = store[key], sel = dhSel(s), pts = s.list.filter((h) => h.world === world).map((h) => h.at);
  if (sel && sel.world === world) {
    if (!cur || cur.world !== world || !dhFits(cur.area, sel.at)) store[key] = { world, area: dhAreaAround(pts, sel.at) };
    return store[key].area;
  }
  if (cur && cur.world === world) return cur.area;
  const start = [...pts].sort((p, q) => Math.hypot(p[0], p[2]) - Math.hypot(q[0], q[2]))[0] || [0, 64, 0];
  store[key] = { world, area: dhAreaAround(pts, start) };
  return store[key].area;
}
function dhAfter(s, key) {
  const world = key === "dh-big" ? s.mapWorld : dhMapWorld(s);
  if (!world) return;
  const area = dhArea(s, key, world), sel = dhSel(s);
  const markers = s.list.filter((h) => h.world === world && h.at[0] >= area[0] && h.at[0] <= area[2] && h.at[2] >= area[1] && h.at[2] <= area[3])
    .map((h) => ({ id: h.name, at: h.at, color: h.enabled ? DH_COL : DH_OFF, label: h.name, icon: dhIcon(h), on: h.name === s.sel }));
  const pick = (id) => { s.sel = id; s.page = 0; s.line = null; if (key === "dh-big") location.hash = X.href(dhId, "holograms"); else X.render(); };
  if (s.view === "plan" || typeof X.voxelDraw !== "function") {
    dhTopMap(document.getElementById(`${key}-plan`), { area, markers, onPick: pick, empty: t("x.decentholograms.noneHere") });
    return;
  }
  X.voxelDraw(key, { page: dhId, world, area, markers, onPick: pick }).then(() => {
    if (sel && sel.world === world && typeof X.voxelFocus === "function") X.voxelFocus(key, sel.at);
  }).catch(() => {});
}
/** Plan vu du dessus (partagé avec x/citizens.js) : quadrillage des tronçons, repères en plaques carrées avec leur objet. */
const dhImg = new Map();
function dhTopMap(cv, { area, markers, onPick, empty }) {
  if (!cv) return;
  const [g, w, h] = sizeCanvas(cv);
  g.fillStyle = "#0b0910"; g.fillRect(0, 0, w, h);
  const font = (px) => `${px}px Minecraft, 'Pixelify Sans', monospace`;
  const [x0, z0, x1, z1] = area, k = Math.min(w / (x1 - x0), h / (z1 - z0));
  const ox = (w - (x1 - x0) * k) / 2 - x0 * k, oz = (h - (z1 - z0) * k) / 2 - z0 * k, X_ = (x) => ox + x * k, Z_ = (z) => oz + z * k;
  g.strokeStyle = "rgba(255,255,255,.05)"; g.lineWidth = 1;
  for (let x = Math.ceil(x0 / 16) * 16; x <= x1; x += 16) { g.beginPath(); g.moveTo(Math.round(X_(x)) + .5, 0); g.lineTo(Math.round(X_(x)) + .5, h); g.stroke(); }
  for (let z = Math.ceil(z0 / 16) * 16; z <= z1; z += 16) { g.beginPath(); g.moveTo(0, Math.round(Z_(z)) + .5); g.lineTo(w, Math.round(Z_(z)) + .5); g.stroke(); }
  if (!markers.length) { g.fillStyle = "#8a847c"; g.font = font(14); g.textAlign = "center"; g.fillText(empty || "", w / 2, h / 2); g.textAlign = "left"; }
  const hits = [];
  g.textBaseline = "middle";
  for (const m of [...markers].sort((a, b) => (a.on ? 1 : 0) - (b.on ? 1 : 0))) {
    const cx = X_(m.at[0]), cz = Z_(m.at[2]), r = m.on ? 17 : 13;
    if (m.on) { g.shadowColor = m.color; g.shadowBlur = 18; }
    g.fillStyle = "#120d16"; g.fillRect(cx - r, cz - r, r * 2, r * 2); g.shadowBlur = 0;
    g.strokeStyle = m.on ? "#fff" : m.color; g.lineWidth = m.on ? 3 : 2; g.strokeRect(cx - r + 1, cz - r + 1, r * 2 - 2, r * 2 - 2);
    const url = m.icon && texUrl(m.icon);
    if (url) {
      if (!dhImg.has(url)) { const im = new Image(); im.onload = () => dhTopMap(cv, { area, markers, onPick, empty }); im.src = url; dhImg.set(url, im); }
      const im = dhImg.get(url);
      if (im.complete && im.naturalWidth) { g.imageSmoothingEnabled = false; g.drawImage(im, cx - r + 5, cz - r + 5, r * 2 - 10, r * 2 - 10); }
    }
    if (m.label) {
      g.font = font(m.on ? 12 : 11); const tw = g.measureText(m.label).width;
      const bx = Math.max(4, Math.min(w - tw - 16, cx - tw / 2 - 6)), by = cz - r - 22;
      g.fillStyle = m.on ? "#f1e4f7" : "rgba(13,10,16,.92)"; g.fillRect(bx, by, tw + 12, 18);
      g.strokeStyle = m.on ? "#fff" : m.color; g.lineWidth = 2; g.strokeRect(bx + 1, by + 1, tw + 10, 16);
      g.fillStyle = m.on ? "#120d16" : "#fff"; g.fillText(m.label, bx + 6, by + 10);
    }
    hits.push([m.id, cx, cz, r]);
  }
  const nice = [8, 16, 32, 64, 128].find((v) => v * k >= 60) || 128;
  g.fillStyle = "#e9e4ee"; g.fillRect(14, h - 16, nice * k, 4);
  g.font = font(11); g.fillStyle = "#bdb7ad"; g.fillText(t("x.decentholograms.blocks", { n: nice }), 14, h - 28);
  g.font = font(13); g.textAlign = "center"; g.fillStyle = "#f5c74b"; g.fillText("N", w - 20, 20); g.textAlign = "left"; g.textBaseline = "alphabetic";
  const at = (e) => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; return hits.find(([, cx, cz, r]) => Math.abs(x - cx) <= r + 4 && Math.abs(y - cz) <= r + 4); };
  cv.onclick = (e) => { const hit = at(e); if (hit && onPick) onPick(hit[0]); };
  cv.onpointermove = (e) => { cv.style.cursor = at(e) ? "pointer" : ""; };
}

/* ---------- écritures ---------- */
/** Une écriture qui renvoie l'hologramme à jour : il remplace l'ancien dans la liste. */
async function dhWrite(s, path, body, msg) {
  const out = await X.post(dhId, path, body);
  if (out && out.name) { const i = s.list.findIndex((h) => h.name === out.name); if (i >= 0) s.list[i] = out; else s.list.push(out); }
  if (msg) toast(msg);
  return out;
}
async function dhMoveLine(s, i, d) {
  const h = dhSel(s), pg = dhPg(s, h);
  await dhWrite(s, `line-move/${dhUrl(h)}/${pg}/${i}`, { to: i + d });
  s.line = i + d; X.render();
}
/** Position : ici (le joueur de la session) ou des coordonnées. */
function dhPosFields(s, at, world) {
  const me = dhMe(), inGame = api.mode !== "live" || api.me.inGame;
  const pos = at || (me ? [Math.round(me.x), Math.round(me.y) + 2, Math.round(me.z)] : [0, 66, 0]);
  const worlds = s.worlds.map((w) => [w.name, w.name]);
  return `<i data-dh-form hidden></i>${X.f.toggle("here", t("x.decentholograms.here"), inGame && !at, inGame ? t("x.decentholograms.hereHint") : t("x.decentholograms.notInGame"))}
    ${X.f.select("world", t("x.world"), world || (me && me.world) || (s.worlds[0] || {}).name, worlds)}
    ${X.f.xyz("at", t("x.decentholograms.coords"), pos)}`;
}
function dhPreviewInDialog(read) {
  const form = document.getElementById("x-dialog"); if (!form) return;
  const box = form.querySelector(".dh-dprev");
  const draw = () => { box.innerHTML = read(form); paintHeads(box); };
  paintHeads(form);
  form.addEventListener("input", draw); form.addEventListener("change", draw); draw();
}
async function dhCreate(s) {
  const sample = ["&#06b6d4&l✦ " + t("x.decentholograms.sampleTitle") + " ✦", "&7" + t("x.decentholograms.sampleLine"), "#ICON: NETHER_STAR"];
  const p = X.dialog({
    title: t("x.decentholograms.newTitle"), lead: t("x.decentholograms.newLead"), icon: "glow_ink_sac", color: DH_COL, wide: true, ok: t("x.create"),
    body: `${X.f.text("name", t("x.decentholograms.name"), "", { ph: "spawn_welcome", hint: t("x.decentholograms.nameHint"), max: 64, mono: true })}
      ${dhPosFields(s)}
      ${X.f.area("lines", t("x.decentholograms.linesField"), sample.join("\n"), { colors: "dh", rows: 5, mono: true, hint: esc(t("x.decentholograms.linesHint")) })}
      <div class="x-field wide"><span>${t("x.decentholograms.preview")}</span><div class="dh-dprev"></div></div>`,
    check: (v) => (!/^[A-Za-z0-9_-]{1,64}$/.test(v.name) ? t("x.decentholograms.err.name") : s.list.some((h) => h.name === v.name) ? t("x.err.exists") : null),
  });
  dhPreviewInDialog((form) => dhStage(form.querySelector('[name="lines"]').value.split("\n").map(dhLineOf), dhCtx(null, 0), { small: true }));
  const v = await p;
  if (!v) return;
  const body = { name: v.name, lines: v.lines.split("\n").map((l) => l.replace(/\r/g, "")).filter((l, i, a) => l || i < a.length - 1) };
  if (v.here) body.here = true; else { body.world = v.world; body.at = v.at; }
  const out = await X.post(dhId, "create", body);
  if (out && out.name) s.list.push(out);
  s.sel = v.name; s.page = 0;
  toast(t("x.decentholograms.created", { name: v.name })); X.render();
}
/** Contrôle de la valeur d'une ligne selon sa sorte : texte, objet (liste des objets du jeu), tête (pseudo), entité. */
function dhValueField(kind, value, ench) {
  if (kind === "ICON") {
    return `${X.f.text("value", t("x.decentholograms.kindValue.ICON"), value, { ph: "diamond_sword", mono: true, wide: true, hint: t("x.decentholograms.itemHint") }).replace("<input ", '<input list="dh-items" ')}
      ${X.f.toggle("ench", t("x.decentholograms.enchanted"), !!ench)}`;
  }
  if (kind === "HEAD" || kind === "SMALLHEAD") return X.f.text("value", t("x.decentholograms.kindValue.HEAD"), value, { ph: "{player}", wide: true, hint: t("x.decentholograms.headHint") });
  if (kind === "ENTITY") {
    const types = [...TEX.item].filter((n) => n.endsWith("_spawn_egg")).map((n) => n.slice(0, -10)).sort();
    return X.f.select("value", t("x.decentholograms.kindValue.ENTITY"), value || "zombie", types.map((n) => [n, niceName(n)]), { wide: true });
  }
  return X.f.text("value", t("x.decentholograms.kindValue.TEXT"), value, { colors: "dh", ph: "&b&lHello &f{player}", wide: true, max: 512, mono: true, hint: esc(t("x.decentholograms.textHint")) });
}
async function dhLineDialog(s, h, i) {
  if (!h) return;
  const pg = dhPg(s, h), page = h.pages[pg], old = i == null ? null : page.lines[i];
  const p0 = dhParse(old ? old.content : "");
  if (!document.getElementById("dh-items")) document.body.insertAdjacentHTML("beforeend", `<datalist id="dh-items">${[...TEX.item].sort().map((n) => `<option value="${n}">`).join("")}</datalist>`);
  const p = X.dialog({
    title: old ? t("x.decentholograms.lineEditTitle", { n: i + 1, name: esc(h.name) }) : t("x.decentholograms.lineAddTitle", { name: esc(h.name) }),
    lead: t("x.decentholograms.lineLead"), icon: "oak_sign", color: DH_COL, wide: true, ok: old ? t("x.save") : t("x.add"),
    body: `${X.f.select("kind", t("x.decentholograms.kind"), p0.kind, DH_KINDS.map((k) => [k, t(`x.decentholograms.kindName.${k}`)]), { wide: true })}
      <div class="dh-val" style="grid-column:1/-1;display:grid;gap:12px">${dhValueField(p0.kind, p0.value, p0.ench)}</div>
      ${old ? "" : X.f.select("index", t("x.decentholograms.where"), String(page.lines.length), [...page.lines.map((l, k) => [String(k), t("x.decentholograms.before", { n: k + 1 })]), [String(page.lines.length), t("x.decentholograms.atEnd")]])}
      <div class="x-field wide"><span>${t("x.decentholograms.preview")}</span><div class="dh-dprev"></div></div>`,
  });
  const form = document.getElementById("x-dialog"), kind = form && form.querySelector('select[name="kind"]');
  const content = (f) => { const v = X.vals(f); return dhCompose(v.kind, v.value, v.ench); };
  if (kind) kind.addEventListener("change", () => { form.querySelector(".dh-val").innerHTML = dhValueField(kind.value, kind.value === "HEAD" || kind.value === "SMALLHEAD" ? "{player}" : "", false); });
  // l'aperçu montre toute la page, la ligne modifiée en surbrillance
  dhPreviewInDialog((f) => {
    const lines = page.lines.slice(), l = dhLineOf(content(f)), at = old ? i : Number(X.vals(f).index ?? lines.length);
    if (old) lines[i] = l; else lines.splice(at, 0, l);
    return dhStage(lines, dhCtx(h, pg), { small: true, sel: at });
  });
  const v = await p;
  if (!v) return;
  const c = dhCompose(v.kind, v.value, v.ench);
  if (old) await dhWrite(s, `line/${dhUrl(h)}/${pg}/${i}`, { content: c }, t("x.decentholograms.lineSaved", { n: i + 1 }));
  else await dhWrite(s, `line-add/${dhUrl(h)}/${pg}`, { content: c, index: Number(v.index) }, t("x.decentholograms.lineAdded"));
  s.line = old ? i : Number(v.index); X.render();
}
async function dhMoveDialog(s, h) {
  if (!h) return;
  const v = await X.dialog({
    title: t("x.decentholograms.moveTitle", { name: esc(h.name) }), lead: t("x.decentholograms.moveLead"), icon: "piston", color: DH_COL, wide: true, ok: t("x.decentholograms.move"),
    body: dhPosFields(s, (api.mode !== "live" || api.me.inGame) ? null : h.at.map((n) => Math.round(n)), h.world),
  });
  if (!v) return;
  const body = v.here ? { here: true } : { world: v.world, at: v.at };
  await dhWrite(s, `move/${dhUrl(h)}`, body, t("x.decentholograms.moved", { name: h.name }));
  if (s.vx) s.vx = {};
  X.render();
}
async function dhSettings(s, h) {
  if (!h) return;
  const v = await X.dialog({
    title: t("x.decentholograms.settingsTitle", { name: esc(h.name) }), icon: "comparator", color: DH_COL, wide: true,
    body: `${X.f.num("displayRange", t("x.decentholograms.range"), h.displayRange, { min: 1, max: 256, hint: t("x.decentholograms.rangeHint") })}
      ${X.f.num("updateRange", t("x.decentholograms.updateRange"), h.updateRange, { min: 1, max: 256 })}
      ${X.f.num("updateInterval", t("x.decentholograms.interval"), h.updateInterval, { min: 1, max: 1200, hint: t("x.decentholograms.intervalHint") })}
      ${X.f.num("facing", t("x.decentholograms.facing"), h.facing, { min: -180, max: 360, hint: t("x.decentholograms.facingHint") })}
      <i data-dh-form hidden></i>${X.f.toggle("downOrigin", t("x.decentholograms.downOrigin"), h.downOrigin, t("x.decentholograms.downOriginHint"))}
      ${X.f.text("permission", t("x.decentholograms.permission"), h.permission || "", { ph: "server.vip", wide: true, mono: true, max: 128, hint: t("x.decentholograms.permissionHint") })}`,
    check: (v) => (v.permission && !/^[A-Za-z0-9_.\-*]{1,128}$/.test(v.permission) ? t("x.decentholograms.err.permission") : null),
  });
  if (!v) return;
  await dhWrite(s, `settings/${dhUrl(h)}`, v, t("x.saved"));
  X.render();
}
async function dhActionDialog(s, h) {
  if (!h) return;
  const pg = dhPg(s, h), admin = isAdmin();
  const types = DH_ACTIONS.filter((a) => admin || !DH_ADMIN_ACTIONS.has(a)).map((a) => [a, `${a}${DH_ADMIN_ACTIONS.has(a) ? " ★" : ""}`]);
  const hint = (type) => t(`x.decentholograms.act.${type}`);
  const p = X.dialog({
    title: t("x.decentholograms.actionTitle", { name: esc(h.name), n: pg + 1 }), lead: admin ? t("x.decentholograms.actionLead") : t("x.decentholograms.actionLeadStaff"),
    icon: "lever", color: DH_COL, wide: true, ok: t("x.add"),
    body: `${X.f.select("click", t("x.decentholograms.clickField"), "RIGHT", DH_CLICKS.map((c) => [c, t(`x.decentholograms.click.${c}`)]))}
      ${X.f.select("type", t("x.decentholograms.actionType"), h.pages.length > 1 ? "NEXT_PAGE" : "MESSAGE", types)}
      ${X.f.text("data", t("x.decentholograms.actionData"), "", { ph: "", wide: true, max: 256, mono: true, hint: hint(h.pages.length > 1 ? "NEXT_PAGE" : "MESSAGE") })}`,
  });
  const form = document.getElementById("x-dialog"), sel = form && form.querySelector('select[name="type"]');
  if (sel) sel.addEventListener("change", () => { const sm = form.querySelector('[name="data"]').closest(".x-field").querySelector("small"); if (sm) sm.textContent = hint(sel.value); });
  const v = await p;
  if (!v) return;
  await dhWrite(s, `action/${dhUrl(h)}/${pg}`, v, t("x.decentholograms.actionAdded"));
  X.render();
}

/* ---------- maquette (sans plugin) : se comporte comme DecentHologramsPage.java ---------- */
let dhStore = null;
function dhDemoStore() {
  if (dhStore) return dhStore;
  const L = (content, extra = {}) => ({ ...dhLineOf(content), ...extra });
  const H = (name, world, at, pages, extra = {}) => ({ name, world, at, enabled: true, displayRange: 48, updateRange: 48, updateInterval: 20, facing: 0, downOrigin: false,
    permission: null, saved: true, flags: [], pages: pages.map((lines, i) => ({ lines: lines.map((l) => (typeof l === "string" ? L(l) : l)), actions: (extra.actions || [])[i] || {} })), ...extra.h });
  dhStore = [
    H("spawn_welcome", "world", [0.5, 71.5, 6.5], [["&#d36cf2&l✦ SURVIE NYX ✦", "&7Bienvenue, &f{player}&7 !", "#ICON: NETHER_STAR !ENCHANTED", "&eClic droit &7pour les règles", "&8%server_online% joueurs en ligne"],
      ["&6&lRÈGLES", "&f1. &7Pas de grief", "&f2. &7Pas de triche", "&f3. &7Respect de tous", "&8Page {page}/{pages}"]],
    { actions: [{ RIGHT: [{ type: "NEXT_PAGE", data: "spawn_welcome" }] }, { RIGHT: [{ type: "PREV_PAGE", data: "spawn_welcome" }], LEFT: [{ type: "MESSAGE", data: "&dBon jeu sur Survie Nyx !" }] }] }),
    H("shop_lunaria", "world", [138.5, 66, -101.5], [[L("#HEAD: PLAYER_HEAD (Lunaria)", { owner: "Lunaria" }), "<#06b6d4>Boutique de Lunaria</#a855f7>", "&7Objets rares & enchantés", "&a▶ &fClic pour entrer"]],
      { actions: [{ RIGHT: [{ type: "TELEPORT", data: "world:140:64:-104" }] }] }),
    H("top_kills", "world", [-18.5, 70, 22.5], [["&c&l⚔ TOP KILLS ⚔", "&61. &fKryos &8- &c142", "&72. &fMira_ &8- &c98", "&63. &fBatoo &8- &c77", "#SMALLHEAD: PLAYER_HEAD (Kryos)"]]),
    H("crate_legend", "world", [24.5, 67.2, -14.5], [["#ICON: TRIAL_KEY !ENCHANTED", "<RAINBOW80>Caisse Légendaire</RAINBOW>", "&7Clé : &e/warp crates", "&8&m-----------"]]),
    H("portal_nether", "world", [0.5, 66, 100.5], [["#ENTITY: BLAZE", "&4&lPORTAIL DU NETHER", "&cPvP activé de l'autre côté"]], { h: { enabled: false } }),
    H("arena_board", "world", [-308.5, 74, 455.5], [["&4&l☠ ARÈNE ☠", "&7Prochain combat dans &f%arena_next%", "#ICON: NETHERITE_SWORD !ENCHANTED"]], { h: { displayRange: 64 } }),
    H("nether_hub", "world_nether", [2.5, 72, -3.5], [["&6&lHUB DU NETHER", "&7Retour au spawn : &e/spawn"]]),
  ];
  return dhStore;
}
function dhDemo(method, path, body) {
  const db = dhDemoStore(), seg = path.split("/").map((p) => decodeURIComponent(p));
  if (method === "GET") {
    if (path === "holograms") return db;
    if (path === "worlds") return [{ name: "world", env: "normal" }, { name: "world_nether", env: "nether" }, { name: "world_the_end", env: "the_end" }];
    if (seg[0] === "hologram") return db.find((h) => h.name === seg[1]) || null;
    return undefined;
  }
  if (seg[0] === "create") {
    const me = dhMe(), at = body.here ? (me ? [me.x, me.y + 2.2, me.z] : [0, 66, 0]) : body.at.map(Number), world = body.here ? (me ? me.world : "world") : body.world;
    const h = { name: body.name, world, at, enabled: true, displayRange: 48, updateRange: 48, updateInterval: 20, facing: 0, downOrigin: false, permission: null, saved: true, flags: [],
      pages: [{ lines: (body.lines.length ? body.lines : [`&f${body.name}`]).map(dhLineOf), actions: {} }] };
    db.push(h); return h;
  }
  const h = db.find((x) => x.name === seg[1]);
  if (!h) throw new Error("missing");
  const page = h.pages[Number(seg[2]) || 0];
  switch (seg[0]) {
    case "line": page.lines[Number(seg[3])] = dhLineOf(body.content); break;
    case "line-add": page.lines.splice(Math.min(body.index ?? page.lines.length, page.lines.length), 0, dhLineOf(body.content)); break;
    case "line-del": page.lines.splice(Number(seg[3]), 1); break;
    case "line-move": { const a = Number(seg[3]), b = body.to; [page.lines[a], page.lines[b]] = [page.lines[b], page.lines[a]]; break; }
    case "page-add": h.pages.push({ lines: (body.lines || []).map(dhLineOf), actions: {} }); break;
    case "page-del": if (h.pages.length < 2) throw new Error("lastPage"); h.pages.splice(Number(seg[2]), 1); break;
    case "action": {
      const data = body.data || (/PAGE$/.test(body.type) ? h.name : "");
      if (!data) throw new Error("data");
      (page.actions[body.click] = page.actions[body.click] || []).push({ type: body.type, data: body.type === "PAGE" && /^\d+$/.test(data) ? `${h.name}:${data}` : data });
      break;
    }
    case "action-del": page.actions[body.click].splice(body.index, 1); if (!page.actions[body.click].length) delete page.actions[body.click]; break;
    case "move": { const me = dhMe(); h.at = body.here ? (me ? [me.x, me.y + 2.2, me.z] : h.at) : body.at.map(Number); h.world = body.here ? (me ? me.world : h.world) : body.world; break; }
    case "enable": h.enabled = !!body.on; break;
    case "settings": Object.assign(h, { displayRange: body.displayRange, updateRange: body.updateRange, updateInterval: body.updateInterval, facing: body.facing, downOrigin: body.downOrigin, permission: body.permission || null }); break;
    case "teleport": return { ok: true };
    case "delete": db.splice(db.indexOf(h), 1); return { ok: true };
    default: return undefined;
  }
  return h;
}
