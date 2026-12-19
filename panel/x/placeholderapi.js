/* NyxCore — page PlaceholderAPI (1.3, voir x/x.js).

   Onglet Testeur : un texte avec des placeholders, un joueur (en ligne, déjà venu, ou aucun), et le rendu en direct avec
   les vraies couleurs du jeu (codes & et §, hexadécimaux, gras, barré, souligné, lettres magiques) dans trois cadres du
   jeu : le chat, l'infobulle d'un objet, le tableau de score ; puis chaque placeholder seul (résolu, inchangé, extension
   absente) ; à droite les exemples des extensions installées, qu'un clic insère. Onglet Extensions : la grille des
   extensions (identifiant, auteur, version, placeholders en pastilles qui remplissent le testeur), recharger. Onglet
   eCloud : le catalogue en ligne, télécharger ou mettre à jour (administrateurs seulement : c'est du code tiers).
   API : PlaceholderApiPage.java. */
"use strict";

const paId = "placeholderapi";

/* ---------- texte du jeu ---------- */
const PA_COL = { 0: "#000000", 1: "#0000aa", 2: "#00aa00", 3: "#00aaaa", 4: "#aa0000", 5: "#aa00aa", 6: "#ffaa00", 7: "#aaaaaa",
  8: "#555555", 9: "#5555ff", a: "#55ff55", b: "#55ffff", c: "#ff5555", d: "#ff55ff", e: "#ffff55", f: "#ffffff" };
const paShadow = (hex) => "#" + [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) >> 2).toString(16).padStart(2, "0")).join("");
/** HTML d'une ligne du jeu : &/§ (couleurs, gras, barré, souligné, magique, reset), &#rrggbb, &x&r&r&g&g&b&b, {#rrggbb},
    <#rrggbb>, et MiniMessage s'il y en a. L'italique (&o) est ignoré : aucune écriture penchée dans le panneau. */
function paMc(src, base = "#ffffff") {
  const raw = String(src ?? "");
  if (/<\/?(?:[a-z_]+|#[0-9a-f]{6})(?::[^<>]*)?>/i.test(raw.replace(/<#[0-9a-f]{6}>/gi, "")) && typeof miniToHtml === "function") {
    return `<span class="pa-mm">${miniToHtml(`<color:${base}>` + raw.replace(/[&§]([0-9a-f])/gi, (m, k) => `<${PA_COL[k.toLowerCase()]}>`)).replace(/font-style:italic;/g, "")}</span>`;
  }
  const s = raw.replace(/[&§]x((?:[&§][0-9a-f]){6})/gi, (m, h) => "\u0001" + h.replace(/[&§]/g, ""))
    .replace(/[&§]#([0-9a-f]{6})/gi, "\u0001$1").replace(/\{#([0-9a-f]{6})\}/gi, "\u0001$1").replace(/<#([0-9a-f]{6})>/gi, "\u0001$1");
  let out = "", color = base, deco = {}, buf = "";
  const flush = () => {
    if (!buf) return;
    const st = `color:${color};text-shadow:2px 2px 0 ${paShadow(color)}${deco.l ? ";font-weight:700" : ""}${deco.n || deco.m ? `;text-decoration:${deco.n ? "underline " : ""}${deco.m ? "line-through" : ""}` : ""}`;
    out += `<span${deco.k ? ' class="pa-k"' : ""} style="${st}">${esc(buf)}</span>`; buf = "";
  };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "\u0001") { flush(); color = "#" + s.slice(i + 1, i + 7).toLowerCase(); deco = {}; i += 6; continue; }
    if ((ch === "&" || ch === "§") && i + 1 < s.length) {
      const k = s[i + 1].toLowerCase();
      if (PA_COL[k]) { flush(); color = PA_COL[k]; deco = {}; i++; continue; }
      if ("klmnor".includes(k)) { flush(); if (k === "r") { color = base; deco = {}; } else deco[k] = true; i++; continue; }
    }
    buf += ch;
  }
  flush();
  return out;
}
const paPlain = (src) => String(src ?? "").replace(/[&§]x(?:[&§][0-9a-f]){6}|[&§]#[0-9a-f]{6}|\{#[0-9a-f]{6}\}|<[^<>]*>|[&§][0-9a-fk-or]/gi, "");
/** Lettres magiques (&k) : elles changent sans cesse, comme en jeu (seulement si les animations sont permises). */
let paObfTimer = 0;
function paObf() {
  clearInterval(paObfTimer);
  if (!document.querySelector(".pa-k")) return;
  const glyphs = "ABCDEFGHJKLMNOPQRSTUVWXYZabcdeghkmnopqrsuvwxyz0123456789#$%&@";
  paObfTimer = setInterval(() => {
    const list = document.querySelectorAll(".pa-k");
    if (!list.length) { clearInterval(paObfTimer); return; }
    list.forEach((el) => { el.dataset.t = el.dataset.t || el.textContent; el.textContent = [...el.dataset.t].map((c) => (c === " " ? c : glyphs[Math.floor(Math.random() * glyphs.length)])).join(""); });
  }, 70);
}

/* ---------- extensions : icône et exemples ---------- */
const PA_ICONS = { player: "name_tag", server: "command_block", vault: "gold_ingot", luckperms: "golden_helmet", statistic: "clock", math: "comparator",
  essentials: "compass", worldguard: "shield", bungee: "ender_pearl", otherplayer: "spyglass", localtime: "clock", time: "clock", string: "oak_sign",
  formatter: "oak_sign", changeoutput: "repeater", progress: "experience_bottle", pinger: "bell", world: "grass_block", multiverse: "grass_block",
  mythicmobs: "zombie_spawn_egg", checkitem: "bundle", javascript: "redstone_torch", rng: "lodestone", coreprotect: "observer", nexo: "amethyst_shard",
  oraxen: "amethyst_shard", itemsadder: "amethyst_shard", decentholograms: "glow_item_frame", citizens: "villager_spawn_egg", modelengine: "armor_stand",
  playerlist: "writable_book", parseother: "spyglass", random: "lodestone", animations: "firework_rocket", rel: "lead", ptm: "bell" };
const paIcon = (id) => PA_ICONS[String(id || "").toLowerCase()] || "paper";
const PA_SAMPLES = {
  player: ["%player_name%", "%player_displayname%", "%player_health_rounded%", "%player_level%", "%player_world%", "%player_ping%", "%player_x%", "%player_gamemode%"],
  server: ["%server_online%", "%server_max_players%", "%server_tps_1_colored%", "%server_uptime%", "%server_ram_used%", "%server_version%"],
  vault: ["%vault_eco_balance_formatted%", "%vault_eco_balance_commas%", "%vault_rank%", "%vault_prefix%"],
  luckperms: ["%luckperms_prefix%", "%luckperms_suffix%", "%luckperms_primary_group_name%", "%luckperms_expiry_time_vip%", "%luckperms_has_permission_essentials.fly%"],
  statistic: ["%statistic_deaths%", "%statistic_mob_kills%", "%statistic_player_kills%", "%statistic_time_played%", "%statistic_jump%"],
  math: ["%math_0_{player_level}*100%", "%math_2_{server_online}/{server_max_players}*100%"],
  essentials: ["%essentials_nickname%", "%essentials_afk%", "%essentials_homes_set%", "%essentials_vanished%"],
  worldguard: ["%worldguard_region_name%", "%worldguard_region_owner%"],
  localtime: ["%localtime_time_HH:mm%", "%localtime_timezone_Europe/Paris,HH:mm%"],
};
/** Placeholders connus d'une extension : ceux qu'elle déclare, sinon nos exemples, sinon « %id_… % ». */
function paKnown(e) {
  const own = (e.placeholders || []).map((p) => (p.startsWith("%") ? p : `%${p}%`));
  return own.length ? own : PA_SAMPLES[e.id] || [];
}

/* ---------- appels ---------- */
/** Le testeur appelle le plugin à chaque frappe : pas de relecture du journal (X.post le ferait), rien n'est écrit. */
async function paParse(body) {
  if (api.mode !== "live") return X.demo(paId, "POST", "parse", body);
  return api.post(`/api/x/${paId}/parse`, body);
}
let paTimer = 0;
function paSoon(s, ms = 280) { clearTimeout(paTimer); paTimer = setTimeout(() => paRun(s).catch((er) => X.fail(paId, er)), ms); }
async function paRun(s) {
  const lines = String(s.text || "").split("\n").slice(0, 12).map((l) => l.slice(0, 512));
  if (!lines.join("").trim()) { s.res = null; s.err = null; paSwap(s); return; }
  const seq = (s.seq = (s.seq || 0) + 1);
  try {
    const r = await paParse({ lines, player: (s.player || "").trim(), brackets: !!s.brackets });
    if (seq !== s.seq) return;
    s.res = r; s.err = null;
  } catch (er) {
    if (seq !== s.seq) return;
    s.err = X.errText(paId, er);
  }
  paSwap(s);
}
function paSwap(s) { X.swap("pa-preview", paPreview(s)); X.swap("pa-tokens", paTokens(s)); X.swap("pa-timing", paTiming(s)); paObf(); }
function paTry(s, text) {
  s.text = text; s.res = null;
  location.hash = X.href(paId, "tester");
  setTimeout(() => { const ta = document.getElementById("pa-text"); if (ta) { ta.value = text; ta.focus(); } paSoon(s, 10); }, 60);
}

X.def(paId, {
  name: "PlaceholderAPI", color: "#64748b", icon: "paper", photo: "nyx-reglages",
  async load(s) {
    s.ov = await X.get(paId, "overview");
    if (s.text == null) s.text = t("x.placeholderapi.sample");
    if (s.player == null) s.player = api.me && NAMES.includes(api.me.name) ? api.me.name : NAMES[0] || "";
    s.view = s.view || "chat"; s.exq = s.exq || ""; s.eq = s.eq || ""; s.cq = s.cq || ""; s.cf = s.cf || "all";
    if (!s.esel || !s.ov.expansions.some((e) => e.id === s.esel)) s.esel = (s.ov.expansions[0] || {}).id || null;
  },
  kpis: (s) => [["bookshelf", s.ov.expansions.length, t("x.placeholderapi.kpi.expansions")],
    ["name_tag", s.ov.expansions.reduce((n, e) => n + paKnown(e).length, 0), t("x.placeholderapi.kpi.placeholders")],
    ["ender_eye", s.ov.cloud.enabled ? s.ov.cloud.count : t("x.placeholderapi.off"), t("x.placeholderapi.kpi.cloud")],
    ["experience_bottle", s.ov.cloud.updates || 0, t("x.placeholderapi.kpi.updates")]],
  tabs: [
    { id: "tester", icon: "writable_book", label: "x.placeholderapi.tab.tester", render: paTester, after: (s) => { if (!s.res && !s.err && (s.text || "").trim()) paSoon(s, 0); else paObf(); } },
    { id: "expansions", icon: "bookshelf", label: "x.placeholderapi.tab.expansions", count: (s) => s.ov.expansions.length, render: paExpansions },
    { id: "ecloud", icon: "ender_eye", label: "x.placeholderapi.tab.ecloud", load: async (s) => { s.cloud = await X.get(paId, "cloud"); }, render: paCloudTab,
      count: (s) => (s.ov.cloud.enabled ? s.ov.cloud.count : null) },
  ],
  actions: {
    view: (el, s) => { s.view = el.dataset.xArg; document.querySelectorAll(".pa-view").forEach((b) => b.classList.toggle("on", b === el)); X.swap("pa-preview", paPreview(s)); paObf(); },
    insert: (el, s) => paInsert(s, el.dataset.xArg),
    clear: (el, s) => { s.text = ""; s.res = null; const ta = document.getElementById("pa-text"); if (ta) { ta.value = ""; ta.focus(); } paSwap(s); },
    example: (el, s) => { const ta = document.getElementById("pa-text"); s.text = t("x.placeholderapi.sample"); if (ta) ta.value = s.text; paSoon(s, 0); },
    cloudfind: (el, s) => { s.cq = el.dataset.xArg.toLowerCase(); s.cf = "all"; location.hash = X.href(paId, "ecloud"); },
    // extensions
    esel: (el, s) => { s.esel = el.dataset.xArg; X.render(); },
    tryall: (el, s) => { const e = s.ov.expansions.find((x) => x.id === s.esel); if (e) paTry(s, paKnown(e).slice(0, 12).join("\n")); },
    tryone: (el, s) => paTry(s, el.dataset.xArg),
    reload: async (el, s) => {
      el.disabled = true;
      await X.post(paId, "reload");
      toast(t("x.placeholderapi.reloaded"));
      setTimeout(async () => { s.ov = await X.get(paId, "overview"); X.render(); }, api.mode === "live" ? 1500 : 0);
    },
    // eCloud
    csel: (el, s) => { s.csel = el.dataset.xArg; X.render(); },
    cfilter: (el, s) => { s.cf = el.dataset.xArg; s.cmore = 0; X.render(); },
    cmore: (el, s) => { s.cmore = (s.cmore || 0) + 60; X.swap("pa-clist", paCloudRows(s)); },
    crefresh: async (el, s) => {
      await X.post(paId, "cloud/refresh");
      toast(t("x.placeholderapi.refreshing"));
      setTimeout(async () => { s.cloud = await X.get(paId, "cloud"); X.render(); }, api.mode === "live" ? 3000 : 0);
    },
    cenable: async (el, s) => {
      if (!await X.confirm({ title: t("x.placeholderapi.enableTitle"), text: t("x.placeholderapi.enableText"), ok: t("x.placeholderapi.enable"), danger: false, icon: "ender_eye" })) return;
      await X.post(paId, "cloud/enable");
      toast(t("x.placeholderapi.enabled"));
      setTimeout(async () => { s.cloud = await X.get(paId, "cloud"); s.ov = await X.get(paId, "overview"); X.render(); }, api.mode === "live" ? 3000 : 0);
    },
    download: (el, s) => paDownload(s, el.dataset.xArg),
  },
  inputs: {
    text: (v, el, s) => { s.text = v; paSoon(s); },
    player: (v, el, s) => {
      s.player = v.trim();
      const pic = el.previousElementSibling;
      if (pic && (!s.player || /^[A-Za-z0-9_]{3,16}$/.test(s.player))) { pic.outerHTML = s.player ? head(s.player, "head-28") : itemIcon("structure_void"); paintHeads(el.parentElement); paSoon(s, 400); }
    },
    brackets: (v, el, s) => { s.brackets = !!v; paSoon(s, 0); },
    exq: (v, el, s) => { s.exq = v.trim().toLowerCase(); X.swap("pa-examples", paExampleList(s)); },
    eq: (v, el, s) => { s.eq = v.trim().toLowerCase(); X.swap("pa-grid", paGrid(s)); },
    cq: (v, el, s) => { s.cq = v.trim().toLowerCase(); s.cmore = 0; X.swap("pa-clist", paCloudRows(s)); },
  },
  demo: paDemo,
});

/* ---------- onglet Testeur ---------- */
const PA_VIEWS = [["chat", "writable_book"], ["tooltip", "diamond_sword"], ["board", "oak_sign"]];
function paTester(s) {
  const who = (s.player || "").trim();
  return `${X.card(t("x.placeholderapi.render"), `<div data-x-part="pa-preview">${paPreview(s)}</div>`, { icon: "spyglass", cls: "pa-render-card",
      tools: `<span data-x-part="pa-timing">${paTiming(s)}</span>` })}
  <div class="x-split wide">
    <div class="pa-left">
      ${X.card(t("x.placeholderapi.input"), `
        <div class="pa-editor">${X.ink ? X.ink("legacy") : ""}<textarea class="input pa-text" id="pa-text" data-x-colors="legacy" data-x-input="text" rows="5" maxlength="4000" spellcheck="false" autocomplete="off"
          placeholder="${esc(t("x.placeholderapi.textPh"))}">${esc(s.text || "")}</textarea></div>
        <div class="pa-opts">
          <label class="pa-who">${who ? head(who, "head-28") : itemIcon("structure_void")}<input class="input" data-x-input="player" list="x-players" maxlength="16" value="${esc(who)}"
            placeholder="${esc(t("x.placeholderapi.noPlayer"))}" autocomplete="off" spellcheck="false"></label>
          <span class="pa-views">${PA_VIEWS.map(([v, ic]) => `<button class="pa-view ${s.view === v ? "on" : ""}" data-x-act="view" data-x-arg="${v}">${itemIcon(ic)}<span>${t(`x.placeholderapi.view.${v}`)}</span></button>`).join("")}</span>
          <label class="pa-br" title="${esc(t("x.placeholderapi.bracketsHint"))}"><span class="switch"><input type="checkbox" data-x-input="brackets"${s.brackets ? " checked" : ""}><span></span></span>{ }</label>
        </div>
        <p class="pa-hint">${t("x.placeholderapi.hint")}</p>`,
        { icon: "writable_book", tools: `${X.btn(t("x.placeholderapi.example"), "example", { icon: "book" })}${X.btn(t("x.placeholderapi.clear"), "clear", { icon: "bucket" })}` })}
      ${X.card(t("x.placeholderapi.each"), `<div data-x-part="pa-tokens">${paTokens(s)}</div>`, { icon: "comparator" })}
    </div>
    <aside class="card x-side pa-side">
      <header class="x-card-h">${itemIcon("knowledge_book")}<h3>${t("x.placeholderapi.examples")}</h3></header>
      <div class="pa-side-b">${X.search("exq", s.exq, t("x.placeholderapi.searchPh"))}
        <div data-x-part="pa-examples">${paExampleList(s)}</div></div>
    </aside>
  </div>`;
}
function paTiming(s) {
  const r = s.res;
  if (s.err) return X.tag(t("x.placeholderapi.error"), "red");
  if (!r) return "";
  const who = r.player ? `${esc(r.player.name)} · ${t(r.player.online ? "x.placeholderapi.online" : "x.placeholderapi.offline")}` : t("x.placeholderapi.nobody");
  return `${X.tag(who, r.player && r.player.online ? "green" : "")}${X.tag(t("x.placeholderapi.micros", { n: `${(r.micros / 1000).toFixed(r.micros < 10000 ? 2 : 0)} ms` }), "ether")}`;
}
function paPreview(s) {
  if (s.err) return `<div class="pa-stage">${X.empty(s.err, "barrier")}</div>`;
  const lines = s.res ? s.res.lines : null;
  if (!lines) return `<div class="pa-stage pa-wait"><p>${t("x.placeholderapi.waiting")}</p></div>`;
  if (s.view === "tooltip") {
    return `<div class="pa-stage"><div class="pa-tipbox"><span class="pa-tipslot">${itemIcon("diamond_sword")}</span>
      <div class="pa-tip">${lines.map((l, i) => `<div class="pa-line">${paMc(l || " ", i ? "#aa00aa" : "#ffffff")}</div>`).join("")}</div></div></div>`;
  }
  if (s.view === "board") {
    const [title, ...rest] = lines;
    return `<div class="pa-stage"><div class="pa-board"><div class="pa-board-t">${paMc(title || " ")}</div>
      ${rest.map((l, i) => `<div class="pa-board-l"><span>${paMc(l || " ")}</span><b>${rest.length - i}</b></div>`).join("")}</div></div>`;
  }
  return `<div class="pa-stage"><div class="pa-chat">${lines.map((l) => `<div class="pa-line">${paMc(l || " ")}</div>`).join("")}</div>
    <div class="pa-hotbar" aria-hidden="true">${["diamond_sword", "bow", "golden_apple", "cooked_beef", "torch", "oak_planks", "ender_pearl", "water_bucket", "compass"].map((ic, i) => `<span class="${i ? "" : "on"}">${itemIcon(ic)}</span>`).join("")}</div></div>`;
}
function paTokens(s) {
  const list = (s.res && s.res.tokens) || [];
  if (!list.length) return `<p class="dim pa-none">${t("x.placeholderapi.noTokens")}</p>`;
  return `<div class="pa-toks">${list.map((x) => {
    const same = x.value === x.token, state = !x.known ? "bad" : same ? "same" : "ok";
    const pill = state === "ok" ? X.tag(t("x.placeholderapi.resolved"), "green") : state === "same" ? X.tag(t("x.placeholderapi.unchanged"), "gold")
      : `${X.tag(t("x.placeholderapi.missing", { id: esc(x.id) }), "red")}<button class="btn ghost pa-small" data-x-act="cloudfind" data-x-arg="${esc(x.id)}">${itemIcon("ender_eye", "x-bi")}${t("x.placeholderapi.findCloud")}</button>`;
    return `<div class="pa-tok ${state}"><span class="pa-tic">${itemIcon(paIcon(x.id))}</span><code>${esc(x.token)}</code><span class="pa-arrow">→</span>
      <span class="pa-val">${same ? `<span class="dim">${t("x.placeholderapi.asIs")}</span>` : x.value === "" ? `<span class="dim">${t("x.placeholderapi.empty")}</span>` : paMc(x.value)}</span><span class="pa-pill">${pill}</span></div>`;
  }).join("")}</div>`;
}
function paExampleList(s) {
  const q = s.exq || "";
  const groups = s.ov.expansions.map((e) => [e, paKnown(e).filter((p) => !q || p.toLowerCase().includes(q) || e.id.includes(q))]).filter(([, l]) => l.length);
  if (!groups.length) return X.empty(q ? "x.noMatch" : "x.placeholderapi.noExamples", "paper");
  return groups.map(([e, l]) => `<div class="pa-exg"><div class="pa-exh">${itemIcon(paIcon(e.id))}<b>${esc(e.id)}</b><small>${esc(e.version || "")}</small></div>
    <div class="pa-chips">${l.slice(0, 14).map((p) => `<button class="pa-chip" data-x-act="insert" data-x-arg="${esc(p)}" title="${esc(t("x.placeholderapi.insert"))}">${esc(p)}</button>`).join("")}</div></div>`).join("");
}
function paInsert(s, ph) {
  const ta = document.getElementById("pa-text");
  if (!ta) { paTry(s, ph); return; }
  const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a;
  ta.value = ta.value.slice(0, a) + ph + ta.value.slice(b);
  ta.focus(); ta.selectionStart = ta.selectionEnd = a + ph.length;
  s.text = ta.value; paSoon(s, 0);
}

/* ---------- onglet Extensions ---------- */
const paShown = (s) => s.ov.expansions.filter((e) => !s.eq || e.id.toLowerCase().includes(s.eq) || String(e.author || "").toLowerCase().includes(s.eq));
const paRarity = (e) => (e.update ? "#f5c74b" : e.type === "internal" ? "#3fa7ff" : "#54d35c");
function paGrid(s) {
  const list = paShown(s);
  if (!list.length) return X.empty(s.eq ? "x.noMatch" : "x.placeholderapi.noExpansions", "bookshelf");
  return `<div class="pa-grid">${list.map((e) => `<div class="pa-cell ${e.id === s.esel ? "on" : ""}">${X.slot({ icon: paIcon(e.id), r: paRarity(e), on: e.id === s.esel, act: "esel", arg: e.id,
    title: `${e.id} · ${e.version || ""}`, badge: e.update ? "↑" : paKnown(e).length || "" })}<span>${esc(e.id)}</span></div>`).join("")}</div>`;
}
function paExpansions(s) {
  const e = s.ov.expansions.find((x) => x.id === s.esel);
  return `<div class="pa-top"><div class="pa-legend"><span><i style="--l:#3fa7ff"></i>${t("x.placeholderapi.leg.internal")}</span><span><i style="--l:#54d35c"></i>${t("x.placeholderapi.leg.external")}</span>
      <span><i style="--l:#f5c74b"></i>${t("x.placeholderapi.leg.update")}</span></div>
    <div class="pa-tools">${X.search("eq", s.eq, t("x.placeholderapi.searchExp"))}${X.btn(t("x.placeholderapi.reload"), "reload", { kind: "primary", icon: "repeater" })}</div></div>
  <div class="x-split">
    ${X.card(t("x.placeholderapi.installed", { n: s.ov.expansions.length }), paGrid(s), { icon: "bookshelf", part: "pa-grid" })}
    ${e ? paExpDetail(s, e) : `<aside class="card x-detail">${X.empty("x.pick", "bookshelf")}</aside>`}
  </div>`;
}
function paExpDetail(s, e) {
  const list = paKnown(e), declared = (e.placeholders || []).length > 0;
  return X.detail({
    icon: paIcon(e.id), r: paRarity(e), title: e.name && e.name !== e.id ? e.name : e.id,
    sub: `${t("x.placeholderapi.by", { a: esc(e.author || "?") })} · <span class="mono">%${esc(e.id)}_…%</span>`,
    tags: [X.tag(t(e.type === "internal" ? "x.placeholderapi.leg.internal" : "x.placeholderapi.leg.external"), e.type === "internal" ? "blue" : "green"),
      e.update ? X.tag(t("x.placeholderapi.updateTo", { v: esc(e.latest) }), "gold") : "", e.plugin ? X.tag(t("x.placeholderapi.needs", { p: esc(e.plugin) }), "ether") : ""].filter(Boolean),
    stats: [[t("x.placeholderapi.version"), esc(e.version || "?"), "experience_bottle"], [t("x.placeholderapi.author"), esc(e.author || "?"), "writable_book"],
      [t("x.placeholderapi.kpi.placeholders"), declared ? fmtNum(list.length) : "—", "name_tag"], [t("x.placeholderapi.cloudShort"), e.cloud ? esc(e.latest || "?") : t("x.no"), "ender_eye"]],
    body: `${e.description ? `<p class="x-desc">${esc(e.description)}</p>` : ""}
      <div class="pa-sec"><h4>${t("x.placeholderapi.kpi.placeholders")} <em>${list.length}</em></h4>
        ${list.length ? `<div class="pa-chips">${list.slice(0, 60).map((p) => `<button class="pa-chip" data-x-act="tryone" data-x-arg="${esc(p)}" title="${esc(t("x.placeholderapi.tryIt"))}">${esc(p)}</button>`).join("")}</div>`
          : `<p class="dim pa-none">${t("x.placeholderapi.undeclared", { id: esc(e.id) })}</p>`}
        ${declared ? "" : list.length ? `<p class="dim pa-none">${t("x.placeholderapi.ourSamples")}</p>` : ""}</div>`,
    actions: `${X.btn(t("x.placeholderapi.tryAll"), "tryall", { kind: "primary", icon: "spyglass", disabled: !list.length })}
      ${e.update && e.cloud ? X.btn(t("x.placeholderapi.update"), "download", { icon: "experience_bottle", arg: e.name || e.id, disabled: !(api.mode !== "live" || isAdmin()), title: api.mode !== "live" || isAdmin() ? "" : t("x.err.admin") }) : ""}`,
  });
}

/* ---------- onglet eCloud ---------- */
const PA_FILTERS = ["all", "installed", "updates", "verified"];
function paCloudShown(s) {
  const q = s.cq || "", f = s.cf || "all";
  return ((s.cloud && s.cloud.list) || []).filter((e) => (!q || e.name.toLowerCase().includes(q) || String(e.author || "").toLowerCase().includes(q))
    && (f === "all" || (f === "installed" && e.installed) || (f === "updates" && e.update) || (f === "verified" && e.verified)))
    .sort((a, b) => (b.update - a.update) || (b.installed - a.installed) || (b.ratings - a.ratings) || a.name.localeCompare(b.name));
}
function paStars(r) { const n = Math.round(Number(r) || 0); return `<span class="pa-stars" title="${esc(String(r))}">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? "on" : ""}">${itemIcon("nether_star")}</i>`).join("")}</span>`; }
function paCloudRows(s) {
  const list = paCloudShown(s), max = 60 + (s.cmore || 0);
  return `${X.rows(list.slice(0, max), (e) => X.row({
    icon: paIcon(e.name.toLowerCase()), act: "csel", arg: e.name, on: e.name === s.csel, r: e.update ? "#f5c74b" : e.installed ? "#54d35c" : e.verified ? "#3fa7ff" : "#6b6772",
    title: esc(e.name), sub: `${t("x.placeholderapi.by", { a: esc(e.author || "?") })} · v${esc(e.latest || "?")}${e.ratings ? ` · ★ ${e.rating} (${fmtNum(e.ratings)})` : ""}`,
    meta: `${e.update ? X.tag(t("x.placeholderapi.leg.update"), "gold") : e.installed ? X.tag(t("x.placeholderapi.isInstalled"), "green") : ""}${e.verified ? "" : X.tag(t("x.placeholderapi.manual"), "red")}`,
  }), s.cq ? "x.noMatch" : "x.placeholderapi.cloudEmpty")}
  ${list.length > max ? `<div class="pa-more">${X.btn(t("x.placeholderapi.more", { n: fmtNum(list.length - max) }), "cmore", { icon: "hopper" })}</div>` : ""}`;
}
function paCloudTab(s) {
  const c = s.cloud || { enabled: false, list: [] }, admin = api.mode !== "live" || isAdmin();
  if (!c.enabled) {
    return X.card(null, `<div class="pa-hello">${itemIcon("ender_eye")}<h3>${t("x.placeholderapi.cloudOffTitle")}</h3><p>${t("x.placeholderapi.cloudOffLead")}</p>
      ${X.btn(t("x.placeholderapi.enable"), "cenable", { kind: "primary", icon: "ender_eye", disabled: !admin, title: admin ? "" : t("x.err.admin") })}</div>`);
  }
  if (!c.list.length) {
    return X.card(null, `<div class="pa-hello">${itemIcon("ender_eye")}<h3>${t("x.placeholderapi.cloudLoadingTitle")}</h3><p>${t("x.placeholderapi.cloudLoadingLead")}</p>
      ${X.btn(t("x.refresh"), "crefresh", { kind: "primary", icon: "repeater" })}</div>`);
  }
  if (!s.csel || !c.list.some((e) => e.name === s.csel)) s.csel = (paCloudShown(s)[0] || c.list[0]).name;
  const e = c.list.find((x) => x.name === s.csel);
  const count = (f) => c.list.filter((x) => f === "all" || (f === "installed" && x.installed) || (f === "updates" && x.update) || (f === "verified" && x.verified)).length;
  return `<div class="pa-top"><div class="pa-filters">${PA_FILTERS.map((f) => `<button class="pa-filter ${s.cf === f ? "on" : ""}" data-x-act="cfilter" data-x-arg="${f}">${t(`x.placeholderapi.f.${f}`)}<em>${fmtNum(count(f))}</em></button>`).join("")}</div>
    <div class="pa-tools">${X.search("cq", s.cq, t("x.placeholderapi.searchCloud"))}${X.btn(t("x.refresh"), "crefresh", { icon: "repeater" })}</div></div>
  <div class="x-split wide">
    ${X.card(t("x.placeholderapi.catalog"), paCloudRows(s), { icon: "ender_eye", part: "pa-clist" })}
    ${e ? paCloudDetail(s, e, admin) : `<aside class="card x-detail">${X.empty("x.pick", "ender_eye")}</aside>`}
  </div>`;
}
function paCloudDetail(s, e, admin) {
  const verb = e.update ? t("x.placeholderapi.update") : e.installed ? t("x.placeholderapi.reinstall") : t("x.placeholderapi.download");
  const why = !admin ? t("x.err.admin") : !e.verified ? t("x.placeholderapi.manualHint") : "";
  return X.detail({
    icon: paIcon(e.name.toLowerCase()), r: e.update ? "#f5c74b" : e.installed ? "#54d35c" : e.verified ? "#3fa7ff" : "#6b6772", title: e.name,
    sub: t("x.placeholderapi.by", { a: esc(e.author || "?") }),
    tags: [e.verified ? X.tag(t("x.placeholderapi.verified"), "blue") : X.tag(t("x.placeholderapi.manual"), "red"),
      e.update ? X.tag(t("x.placeholderapi.leg.update"), "gold") : e.installed ? X.tag(t("x.placeholderapi.isInstalled"), "green") : ""].filter(Boolean),
    stats: [[t("x.placeholderapi.latest"), `v${esc(e.latest || "?")}`, "experience_bottle"], [t("x.placeholderapi.rating"), e.ratings ? paStars(e.rating) : "—", "nether_star"],
      [t("x.placeholderapi.ratings"), fmtNum(e.ratings || 0), "totem_of_undying"], [t("x.placeholderapi.updated"), e.updated ? ago(e.updated) : "—", "clock"]],
    body: `${e.description ? `<p class="x-desc">${esc(e.description)}</p>` : ""}
      ${(e.placeholders || []).length ? `<div class="pa-sec"><h4>${t("x.placeholderapi.kpi.placeholders")} <em>${e.placeholders.length}</em></h4>
        <div class="pa-chips">${e.placeholders.map((p) => `<button class="pa-chip" data-x-act="tryone" data-x-arg="${esc(p.startsWith("%") ? p : `%${p}%`)}">${esc(p)}</button>`).join("")}</div>
        ${e.installed ? "" : `<p class="dim pa-none">${t("x.placeholderapi.notYet")}</p>`}</div>` : ""}
      ${(e.versions || []).length > 1 ? `<div class="pa-sec"><h4>${t("x.placeholderapi.versions")}</h4><div class="pa-vers">${e.versions.map((v) => X.tag(esc(v), v === e.latest ? "gold" : "")).join("")}</div></div>` : ""}
      ${e.notes ? `<div class="pa-sec"><h4>${t("x.placeholderapi.notes")}</h4><p class="x-desc">${esc(e.notes)}</p></div>` : ""}
      ${e.source && /^https:\/\//.test(e.source) ? `<a class="pa-src" href="${esc(e.source)}" target="_blank" rel="noopener noreferrer">${itemIcon("map", "x-bi")}${t("x.placeholderapi.source")}</a>` : ""}`,
    actions: X.btn(verb, "download", { kind: e.update || !e.installed ? "primary" : "", icon: "hopper", arg: e.name, disabled: !!why, title: why }),
  });
}
async function paDownload(s, name) {
  const e = ((s.cloud && s.cloud.list) || []).find((x) => x.name === name) || { name, latest: "" };
  if (!await X.confirm({ title: t("x.placeholderapi.dlTitle", { n: esc(name) }), text: t("x.placeholderapi.dlText", { v: esc(e.latest || "?") }), ok: t("x.placeholderapi.download"), danger: false, icon: "hopper" })) return;
  toast(t("x.placeholderapi.downloading", { n: name }));
  const r = await X.post(paId, `cloud/download/${encodeURIComponent(name)}`, { version: e.latest || "" });
  toast(t("x.placeholderapi.downloaded", { n: (r && r.downloaded) || name }));
  setTimeout(async () => { s.ov = await X.get(paId, "overview"); if (s.cloud) s.cloud = await X.get(paId, "cloud"); X.render(); }, api.mode === "live" ? 1500 : 0);
}

/* ---------- maquette (sans plugin) ---------- */
let paDb = null;
function paDemoBase() {
  if (paDb) return paDb;
  const E = (id, author, version, type, placeholders, extra = {}) => ({ id, name: extra.name || id, author, version, plugin: extra.plugin || null, type, description: extra.description || null,
    placeholders, cloud: extra.cloud !== false, latest: extra.latest || version, update: !!extra.latest && extra.latest !== version });
  const C = (name, author, latest, rating, ratings, days, installed, extra = {}) => ({ name, author, latest, verified: extra.verified !== false, notes: extra.notes || null,
    description: extra.description || null, installed, update: !!extra.update, rating, ratings, updated: Date.now() - days * 86400000, source: extra.source || null,
    placeholders: extra.placeholders || [], versions: extra.versions || [latest] });
  paDb = {
    expansions: [
      E("player", "clip", "2.0.8", "external", PA_SAMPLES.player, { description: "Everything about the player: name, health, position, ping, level, gamemode…" }),
      E("server", "clip", "2.7.2", "external", PA_SAMPLES.server, { latest: "2.7.3", description: "Server information: online players, TPS, uptime, memory, version." }),
      E("vault", "clip", "1.8.3", "external", PA_SAMPLES.vault, { plugin: "Vault", description: "Economy balance and permission group through Vault." }),
      E("luckperms", "Luck", "5.4-R2", "external", PA_SAMPLES.luckperms, { plugin: "LuckPerms", description: "Prefixes, suffixes, groups and expiry times from LuckPerms." }),
      E("statistic", "clip", "2.0.1", "external", PA_SAMPLES.statistic, { description: "Vanilla statistics: deaths, kills, time played, blocks mined…" }),
      E("math", "Andre_601", "2.0.2", "external", PA_SAMPLES.math, { description: "Calculations with other placeholders inside, rounded as you like." }),
      E("essentials", "clip", "1.5.2", "external", PA_SAMPLES.essentials, { plugin: "Essentials" }),
      E("worldguard", "clip", "1.4.2", "external", [], { plugin: "WorldGuard", latest: "1.4.3" }),
      E("localtime", "Darxon", "1.2", "external", PA_SAMPLES.localtime),
      E("mythicmobs", "Lumine", "5.7.2", "internal", ["%mythicmobs_stat_damage%", "%mythicmobs_variable_<name>%"], { cloud: false, plugin: "MythicMobs", description: "Registered by MythicMobs itself." }),
      E("coreprotect", "Intelli", "24.1", "internal", [], { cloud: false, plugin: "CoreProtect" }),
    ],
    cloud: [
      C("Player", "clip", "2.0.8", 4.7, 412, 120, true, { placeholders: PA_SAMPLES.player, description: "Player related placeholders.", source: "https://github.com/PlaceholderAPI/Player-Expansion", versions: ["2.0.8", "2.0.7", "2.0.6"] }),
      C("Server", "clip", "2.7.3", 4.6, 388, 34, true, { update: true, placeholders: PA_SAMPLES.server, description: "Server information placeholders.", notes: "TPS colors follow the config; Folia support.", versions: ["2.7.3", "2.7.2", "2.7.1"] }),
      C("Vault", "clip", "1.8.3", 4.5, 301, 400, true, { placeholders: PA_SAMPLES.vault, description: "Vault economy and permissions." }),
      C("LuckPerms", "Luck", "5.4-R2", 4.9, 266, 210, true, { placeholders: PA_SAMPLES.luckperms, description: "LuckPerms placeholders." }),
      C("Statistic", "clip", "2.0.1", 4.4, 190, 600, true, { placeholders: PA_SAMPLES.statistic, description: "Statistic placeholders." }),
      C("Math", "Andre_601", "2.0.2", 4.8, 175, 90, true, { placeholders: PA_SAMPLES.math, description: "Do math with placeholders." }),
      C("WorldGuard", "clip", "1.4.3", 4.1, 98, 21, true, { update: true, placeholders: PA_SAMPLES.worldguard, description: "Region placeholders for WorldGuard 7." }),
      C("Essentials", "clip", "1.5.2", 4.2, 140, 300, true, { placeholders: PA_SAMPLES.essentials }),
      C("LocalTime", "Darxon", "1.2", 4.3, 61, 800, true, { placeholders: PA_SAMPLES.localtime }),
      C("Bungee", "clip", "2.3", 4.0, 120, 500, false, { placeholders: ["%bungee_total%", "%bungee_<server>%"], description: "Player counts of a BungeeCord or Velocity network." }),
      C("Pinger", "clip", "1.1.1", 3.9, 75, 700, false, { placeholders: ["%pinger_online_<ip>:<port>%", "%pinger_motd_<ip>:<port>%"], description: "Ping other servers: online, MOTD, players." }),
      C("Formatter", "Andre_601", "2.2.0", 4.6, 54, 60, false, { placeholders: ["%formatter_number_format_{vault_eco_balance}%", "%formatter_text_uppercase_{player_name}%"], description: "Format numbers, text and times." }),
      C("ChangeOutput", "funnycube", "1.2.3", 4.5, 47, 150, false, { placeholders: ["%changeoutput_equals_input:{player_gamemode}_matcher:CREATIVE_ifmatch:&aBuilder_else:&7Player%"], description: "Change the output of a placeholder from conditions." }),
      C("Progress", "Andre_601", "2.0.0", 4.7, 39, 240, false, { placeholders: ["%progress_bar_{player_health}_m:20_l:10%"], description: "Progress bars from any number." }),
      C("RNG", "funnycube", "1.4.0", 4.0, 21, 400, false, { placeholders: ["%rng_1,10%"] }),
      C("OtherPlayer", "clip", "2.1.0", 3.8, 33, 900, false, { placeholders: ["%otherplayer_name_<player>%"] }),
      C("CheckItem", "cj89898", "2.7.4", 4.2, 58, 45, false, { placeholders: ["%checkitem_mat:diamond,amt:16%"], description: "Check items in the player's inventory." }),
      C("Javascript", "clip", "2.1.2", 3.9, 88, 1000, false, { verified: false, description: "Run JavaScript files as placeholders (manual download only)." }),
      C("ParseOther", "cj89898", "1.4.6", 4.4, 29, 300, false, { placeholders: ["%parseother_{player}_{vault_eco_balance}%"] }),
      C("String", "Andre_601", "1.0.3", 4.1, 17, 500, false, { placeholders: ["%string_replace_{player_name}_a_b%"] }),
    ],
  };
  return paDb;
}
function paDemoValue(tok, player) {
  const p = player ? (api.state.online.find((x) => x.name === player) || { name: player, world: "world", ping: 42, x: 0, y: 64, z: 0, health: 20, mode: "SURVIVAL" }) : null;
  const m = /^[%{]([a-zA-Z0-9]+)_(.+)[%}]$/.exec(tok);
  if (!m) return tok;
  const [, id, arg] = m, known = paDemoBase().expansions.some((e) => e.id === id.toLowerCase());
  if (!known) return tok;
  const grp = { Hugo: ["&4&l[Owner] &c", "owner"], Lunaria: ["&c[Admin] &f", "admin"], Kryos: ["&9[Mod] &f", "mod"], "Mira_": ["&#f5c74b[MVP] &f", "mvp"], Batoo: ["&3[Helper] &f", "helper"] }[player] || ["&a[VIP] &f", "vip"];
  const bal = player ? 1200 + (hash(player) % 90000) : 0;
  const v = {
    player_name: p && p.name, player_displayname: p && `&b${p.name}`, player_health_rounded: p && String(Math.round(p.health)), player_level: p && String(12 + (hash(p.name) % 30)),
    player_world: p && p.world, player_ping: p && String(p.ping), player_x: p && String(Math.round(p.x)), player_gamemode: p && String(p.mode).toLowerCase(),
    server_online: String(NAMES.length), server_max_players: "50", server_tps_1_colored: "&a19.9", server_uptime: "3d 4h 12m", server_ram_used: "3412", server_version: "1.21.11",
    vault_eco_balance_formatted: player ? `${(bal / 1000).toFixed(1)}k` : "0", vault_eco_balance_commas: player ? bal.toLocaleString("en-US") : "0", vault_rank: player && grp[1], vault_prefix: player && grp[0],
    luckperms_prefix: player && grp[0], luckperms_suffix: player && "", luckperms_primary_group_name: player && grp[1], "luckperms_expiry_time_vip": player === "Elowen" ? "2d 23h" : "",
    "luckperms_has_permission_essentials.fly": player ? "yes" : "no",
    statistic_deaths: player && String(hash(player) % 60), statistic_mob_kills: player && String(hash(player + "k") % 3000), statistic_player_kills: player && String(hash(player + "p") % 40),
    statistic_time_played: player && "4d 6h", statistic_jump: player && String(hash(player + "j") % 90000),
    essentials_nickname: p && `&d${p.name}`, essentials_afk: player ? "no" : "", essentials_homes_set: player && "3", essentials_vanished: "no",
    worldguard_region_name: player && "spawn", worldguard_region_owner: player && "Hugo",
    "localtime_time_HH:mm": new Date().toTimeString().slice(0, 5), "localtime_timezone_Europe/Paris,HH:mm": new Date().toTimeString().slice(0, 5),
  }[`${id.toLowerCase()}_${arg}`];
  if (id.toLowerCase() === "math") return String(Math.round(Number(String(arg).replace(/^\d+_/, "").replace(/\{player_level\}/g, "24").replace(/\{server_online\}/g, String(NAMES.length)).replace(/\{server_max_players\}/g, "50").replace(/[^0-9.+\-*/()]/g, "")) || 0) || 0);
  return v === undefined ? tok : v === null ? "" : v;
}
function paDemo(method, path, body) {
  const db = paDemoBase();
  if (method === "GET" && path === "overview") return { version: "2.12.3", expansions: db.expansions, cloud: { enabled: true, count: db.cloud.length, updates: db.cloud.filter((c) => c.update).length } };
  if (method === "GET" && path === "cloud") return { enabled: true, list: db.cloud };
  if (path === "parse") {
    const player = (body.player || "").trim();
    if (player && !NAMES.includes(player) && !["Sefa", "Elowen"].includes(player)) throw new Error("player");
    const re = body.brackets ? /%[a-zA-Z0-9]+_[^%\s]+%|\{[a-zA-Z0-9]+_[^{}\s]+\}/g : /%[a-zA-Z0-9]+_[^%\s]+%/g;
    const sub = (l) => l.replace(re, (tok) => paDemoValue(tok, player || null)).replace(/\{([a-z]+_[a-z_]+)\}/g, (m) => (body.brackets ? paDemoValue(m, player || null) : m));
    const toks = [...new Set((body.lines || []).flatMap((l) => l.match(re) || []))].slice(0, 40);
    return { player: player ? { name: player, online: NAMES.includes(player) } : null, lines: (body.lines || []).map(sub),
      tokens: toks.map((tok) => { const id = /^[%{]([a-zA-Z0-9]+)_/.exec(tok)[1]; return { token: tok, id, known: db.expansions.some((e) => e.id === id.toLowerCase()), value: paDemoValue(tok, player || null) }; }),
      micros: 180 + Math.round(Math.random() * 240) };
  }
  if (path.startsWith("cloud/download/")) {
    const name = decodeURIComponent(path.slice(15)), c = db.cloud.find((x) => x.name === name);
    if (c) { c.installed = true; c.update = false; const e = db.expansions.find((x) => x.id === name.toLowerCase()); if (e) { e.version = c.latest; e.update = false; } else db.expansions.push({ id: name.toLowerCase(), name, author: c.author, version: c.latest, plugin: null, type: "external", description: c.description, placeholders: c.placeholders, cloud: true, latest: c.latest, update: false }); }
    return { downloaded: `${name} ${c ? c.latest : ""}` };
  }
  return undefined;
}
