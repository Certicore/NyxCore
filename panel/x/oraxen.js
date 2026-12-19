/* NyxCore — page Oraxen (1.3), et module commun CUST des trois pages d'objets custom (Oraxen, Nexo, ItemsAdder).
   x/nexo.js et x/itemsadder.js sont chargés après ce fichier (index.html) et n'appellent que CUST.def(…).


   Onglets : Objets (grille façon inventaire avec la vraie texture du pack ; les modèles 3D, meubles et blocs sont dessinés
   par le plugin en vue isométrique), Blocs et meubles (mêmes objets, avec dureté, outil, lumière, places assises…), Pack
   (fichier, taille, date, hôte, contenu ; régénérer, recharger, renvoyer aux joueurs), Glyphes / émojis (image et code à
   copier). Fiche d'un objet : infobulle du jeu (nom et lore en couleurs, MiniMessage et codes &), matériau, modèle,
   CustomModelData, mécaniques, fichier ; donner à un joueur en ligne, renommer et changer le lore, supprimer ; créer un
   objet simple avec une texture du pack. API : ItemsPackSupport.java (routes communes), OraxenPage.java. */
"use strict";

/* ====================================================================== module commun */
const CUST = {
  cfg: {},
  CODES: { 0: "#000000", 1: "#0000AA", 2: "#00AA00", 3: "#00AAAA", 4: "#AA0000", 5: "#AA00AA", 6: "#FFAA00", 7: "#AAAAAA",
    8: "#555555", 9: "#5555FF", a: "#55FF55", b: "#55FFFF", c: "#FF5555", d: "#FF55FF", e: "#FFFF55", f: "#FFFFFF" },
  NAMED: { black: "0", dark_blue: "1", dark_green: "2", dark_aqua: "3", dark_red: "4", dark_purple: "5", gold: "6", gray: "7", grey: "7",
    dark_gray: "8", dark_grey: "8", blue: "9", green: "a", aqua: "b", red: "c", light_purple: "d", yellow: "e", white: "f" },
  KIND_ICON: { item: "diamond_sword", block: "grass_block", furniture: "armor_stand" },
  KIND_COL: { block: "#a8a4ad", furniture: "#d39a5b" },
  /** Matériaux proposés pour un nouvel objet (le plugin accepte tout objet du jeu). */
  MATERIALS: ["paper", "stick", "flint", "feather", "amethyst_shard", "emerald", "diamond", "nether_star", "gold_nugget", "book", "enchanted_book",
    "wooden_sword", "iron_sword", "golden_sword", "diamond_sword", "netherite_sword", "bow", "crossbow", "trident", "shield", "mace",
    "iron_pickaxe", "diamond_pickaxe", "netherite_pickaxe", "diamond_axe", "diamond_shovel", "diamond_hoe", "fishing_rod",
    "leather_helmet", "iron_helmet", "diamond_helmet", "diamond_chestplate", "diamond_leggings", "diamond_boots", "elytra",
    "apple", "bread", "cooked_beef", "golden_apple", "potion", "totem_of_undying", "blaze_rod", "note_block", "leather_horse_armor"],
};

/* ---------- texte du jeu : MiniMessage et codes & / § (une couleur par lettre pour les dégradés, aucun italique) ---------- */
CUST.color = (v) => {
  if (!v) return null;
  const x = String(v).toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(x)) return x;
  if (CUST.NAMED[x]) return CUST.CODES[CUST.NAMED[x]];
  return null;
};
/** Découpe un texte du jeu en lettres stylées : [{c, color, b, u, s, img}]. */
CUST.parse = function (raw, def = "#ffffff", glyphs) {
  const s = String(raw ?? ""), out = [], stack = [], grads = [];
  const base = { color: def, b: false, u: false, s: false };
  let st = { ...base };
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if ((ch === "&" || ch === "§") && i + 1 < s.length) {
      const rest = s.slice(i, i + 14);
      let m = /^[&§]#([0-9a-fA-F]{6})/.exec(rest);
      if (m) { st = { ...base, color: "#" + m[1].toLowerCase() }; i += 8; continue; }
      m = /^[&§][xX]((?:[&§][0-9a-fA-F]){6})/.exec(rest);
      if (m) { st = { ...base, color: "#" + m[1].replace(/[&§]/g, "").toLowerCase() }; i += 14; continue; }
      const k = s[i + 1].toLowerCase();
      if (CUST.CODES[k]) { st = { ...base, color: CUST.CODES[k] }; i += 2; continue; }
      if ("lnmokr".includes(k)) {
        if (k === "l") st = { ...st, b: true };
        else if (k === "n") st = { ...st, u: true };
        else if (k === "m") st = { ...st, s: true };
        else if (k === "r") st = { ...base };
        i += 2; continue; // o (italique) et k (brouillé) : ignorés
      }
    }
    if (ch === "<") {
      const end = s.indexOf(">", i);
      const tag = end > i ? s.slice(i + 1, end) : "";
      if (tag && tag.length < 120 && /^\/?!?[a-z_#][\w:#.\-!'" ]*$/i.test(tag)) {
        const close = tag.startsWith("/"), parts = (close ? tag.slice(1) : tag).replace(/['"]/g, "").split(":"), name = parts[0].toLowerCase();
        i = end + 1;
        if (close) {
          for (let j = stack.length - 1; j >= 0; j--) {
            if (stack[j].name === name || (name === "color" && stack[j].color) || (CUST.color(name) && stack[j].color)) {
              if (stack[j].grad) stack[j].grad.end = out.length;
              st = stack[j].prev; stack.length = j; break;
            }
          }
          continue;
        }
        const col = name.startsWith("#") ? CUST.color(name) : ["color", "colour", "c"].includes(name) ? CUST.color(parts[1]) : CUST.color(name);
        if (col) { stack.push({ name: name.startsWith("#") ? name : CUST.color(name) && !["color", "colour", "c"].includes(name) ? name : "color", prev: st, color: true }); st = { ...st, color: col }; continue; }
        if (["bold", "b"].includes(name)) { stack.push({ name, prev: st }); st = { ...st, b: true }; continue; }
        if (["underlined", "u"].includes(name)) { stack.push({ name, prev: st }); st = { ...st, u: true }; continue; }
        if (["strikethrough", "st"].includes(name)) { stack.push({ name, prev: st }); st = { ...st, s: true }; continue; }
        if (["reset", "r"].includes(name)) { st = { ...base }; stack.forEach((x) => x.grad && x.grad.end == null && (x.grad.end = out.length)); stack.length = 0; continue; }
        if (name === "gradient" || name === "rainbow") {
          const cols = name === "rainbow" ? ["#ff5555", "#ffaa00", "#ffff55", "#55ff55", "#55ffff", "#5555ff", "#ff55ff"] : parts.slice(1).map(CUST.color).filter(Boolean);
          const grad = { start: out.length, end: null, cols: cols.length ? cols : [st.color] };
          grads.push(grad); stack.push({ name, prev: st, grad });
          continue;
        }
        if (name === "glyph" && parts[1]) {
          const g = glyphs && glyphs[parts[1]];
          out.push(g ? { img: g, ...st } : { c: "◆", ...st, color: "#8d8993" });
          continue;
        }
        if (name.startsWith("!") || ["italic", "i", "em", "obfuscated", "obf", "shadow", "font", "lang", "key", "hover", "click", "insert", "shift", "sprite", "head", "newline", "br", "pride", "transition", "selector", "score", "nbt"].includes(name)) {
          if (["italic", "i", "em", "obfuscated", "obf", "font", "hover", "click", "insert", "shadow", "transition", "pride"].includes(name)) stack.push({ name, prev: st });
          continue; // balise sans rendu ici
        }
        i -= tag.length + 2; // balise inconnue : texte tel quel
      }
    }
    const code = ch.charCodeAt(0);
    if (code >= 0xe000 && code <= 0xf8ff) { out.push({ c: "◆", ...st, color: "#8d8993" }); i++; continue; } // caractère d'une image de police
    out.push({ c: ch, ...st });
    i++;
  }
  for (const g of grads) {
    const a = g.start, b = g.end == null ? out.length : g.end, n = b - a;
    if (n <= 0) continue;
    const rgb = g.cols.map((h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)));
    for (let j = 0; j < n; j++) {
      const tt = n === 1 ? 0 : j / (n - 1), seg = Math.min(rgb.length - 2, Math.floor(tt * (rgb.length - 1)));
      let col;
      if (rgb.length === 1) col = rgb[0];
      else { const lt = tt * (rgb.length - 1) - seg; col = rgb[seg].map((v, k) => Math.round(v + (rgb[seg + 1][k] - v) * lt)); }
      if (!out[a + j].img) out[a + j].color = "#" + col.map((v) => v.toString(16).padStart(2, "0")).join("");
    }
  }
  return out;
};
/** HTML d'un texte du jeu (couleurs, gras, souligné, barré ; images de police si connues). */
CUST.mc = function (raw, def, glyphs) {
  const parts = CUST.parse(raw, def, glyphs);
  let html = "", run = "", key = null;
  const flush = () => { if (run) { const [c, b, u, s] = key.split("|"); html += `<span style="color:${c}${b === "1" ? ";font-weight:800" : ""}${u === "1" || s === "1" ? `;text-decoration:${u === "1" ? "underline" : ""} ${s === "1" ? "line-through" : ""}` : ""}">${esc(run)}</span>`; } run = ""; };
  for (const p of parts) {
    if (p.img) { flush(); key = null; html += `<img class="cust-gl-in" src="${esc(p.img)}" alt="">`; continue; }
    const k = `${p.color}|${p.b ? 1 : 0}|${p.u ? 1 : 0}|${p.s ? 1 : 0}`;
    if (k !== key) { flush(); key = k; }
    run += p.c;
  }
  flush();
  return html;
};
CUST.plain = (raw) => CUST.parse(raw).map((p) => p.c || "").join("").trim();
/** Première couleur choisie dans un nom (la teinte de sa case), ou null. */
CUST.firstColor = (raw) => { const p = CUST.parse(raw, "").find((x) => x.color && x.c && x.c.trim()); return p ? p.color : null; };

/* ---------- état ---------- */
CUST.list = (s) => (s.data && s.data.items) || [];
CUST.placed = (it) => it.kind === "block" || it.kind === "ore" || it.kind === "furniture";
CUST.group = (id, it) => (CUST.cfg[id].group === "ns" ? (it.id.includes(":") ? it.id.split(":")[0] : "") : CUST.fileLabel(it.file));
CUST.fileLabel = (f) => String(f || "?").split("/").pop().replace(/\.yml$/, "");
CUST.shown = (id, s, tab) => {
  const q = (s.q || "").toLowerCase(), cat = tab === "blocks" ? s.catB : s.cat;
  return CUST.list(s).filter((it) => (tab === "blocks" ? CUST.placed(it) && (!s.kindB || it.kind === s.kindB) : !CUST.placed(it))
    && (!cat || CUST.group(id, it) === cat)
    && (!q || it.id.toLowerCase().includes(q) || CUST.plain(it.name).toLowerCase().includes(q) || (it.material || "").includes(q)));
};
CUST.rarity = (id, it) => CUST.firstColor(it.name) || CUST.KIND_COL[it.kind] || CUST.cfg[id].color;
CUST.pic = (it, cls = "") => (it.img ? `<img class="x-img ${cls}" src="${esc(it.img)}" alt="">` : itemIcon(it.material || "paper", cls));
CUST.glyphMap = (s) => {
  if (!s.glyphs) return null;
  if (!s.glyphMap) { s.glyphMap = {}; for (const g of s.glyphs) if (g.img) { s.glyphMap[g.id] = g.img; s.glyphMap[g.id.split(":").pop()] = g.img; } }
  return s.glyphMap;
};
CUST.sel = (s, tab) => CUST.list(s).find((x) => x.id === (tab === "blocks" ? s.selB : s.selI)) || null;
CUST.tab = () => (X.cur().tab === "blocks" ? "blocks" : "items");

/* ---------- erreurs : x.<id>.err.<code>, puis x.cust.err.<code> (codes communs aux trois pages), puis x.err.<code> ---------- */
CUST.fail = (id, er) => {
  const code = String((er && er.message) || er);
  if (!tHas(`x.${id}.err.${code}`) && tHas(`x.cust.err.${code}`)) toast(t(`x.cust.err.${code}`), true);
  else X.fail(id, er);
};
CUST.guard = (id, acts) => Object.fromEntries(Object.entries(acts).map(([k, fn]) => [k, async (el, s, e) => {
  try { await fn(el, s, e); } catch (er) { CUST.fail(id, er); }
}]));

/* ---------- déclarer une page ---------- */
/** cfg : { name, color, icon, photo, group: "file"|"ns", glyphLabel, glyphLead, createLead, demo } */
CUST.def = function (id, cfg) {
  CUST.cfg[id] = cfg;
  X.def(id, {
    name: cfg.name, color: cfg.color, icon: cfg.icon, photo: cfg.photo, module: cfg.module, logo: cfg.logo,
    async load(s) {
      s.data = CUST.merge(s, await X.get(id, "items"));
      if (cfg.load) await cfg.load(s);
      s.q = s.q || ""; s.cat = s.cat || ""; s.catB = s.catB || ""; s.kindB = s.kindB || "";
      s.glyphMap = null;
      if (!s.glyphs) X.get(id, "glyphs").then((g) => { s.glyphs = g || []; s.glyphMap = null; if (X.cur().id === id && X.cur().tab !== "pack") X.render(); }).catch(() => {});
    },
    kpis: (s) => {
      const l = CUST.list(s);
      return [[cfg.icon, l.filter((x) => !CUST.placed(x)).length, t("x.cust.kpi.items")],
        ["grass_block", l.filter((x) => x.kind === "block" || x.kind === "ore").length, t("x.cust.kpi.blocks")],
        ["armor_stand", l.filter((x) => x.kind === "furniture").length, t("x.cust.kpi.furniture")],
        ["painting", (s.data && s.data.textures) || 0, t("x.cust.kpi.textures")]];
    },
    tabs: [
      { id: "items", icon: "diamond_sword", label: "x.cust.tab.items", count: (s) => CUST.list(s).filter((x) => !CUST.placed(x)).length, render: (s) => (cfg.banner ? cfg.banner(s) : "") + (cfg.itemsTab || CUST.itemsTab)(id, s, "items"), after: cfg.itemsAfter ? (s) => cfg.itemsAfter(id, s, "items") : undefined },
      { id: "blocks", icon: "crafting_table", label: "x.cust.tab.blocks", count: (s) => CUST.list(s).filter(CUST.placed).length, render: (s) => (cfg.itemsTab || CUST.itemsTab)(id, s, "blocks"), after: cfg.itemsAfter ? (s) => cfg.itemsAfter(id, s, "blocks") : undefined },
      { id: "pack", icon: "bundle", label: "x.cust.tab.pack", load: async (s) => { s.pack = await X.get(id, "pack"); }, render: (s) => (cfg.packTab || CUST.packTab)(id, s) },
      { id: "glyphs", icon: "painting", label: cfg.glyphLabel || "x.cust.tab.glyphs", count: (s) => (s.glyphs ? s.glyphs.length : null),
        load: async (s) => { if (!s.glyphs) { s.glyphs = await X.get(id, "glyphs") || []; s.glyphMap = null; } }, render: (s) => (cfg.glyphView || CUST.glyphTab)(id, s) },
      // l'Atelier : assistant de création rapide (x/atelier.js, chargé après ce fichier)
      { id: "create", icon: "smithing_table", label: "x.atl.tab", load: (s) => ATL.load(id, s), render: (s) => ATL.tab(id, s), after: (s) => ATL.after(id, s) },
      ...(cfg.tabs || []), // onglets propres à une page (NyxPack : joueurs, vitrine)
    ],
    actions: CUST.guard(id, {
      ...(cfg.actions || {}),
      cat: (el, s) => { if (CUST.tab() === "blocks") s.catB = el.dataset.xArg; else s.cat = el.dataset.xArg; X.render(); },
      kind: (el, s) => { s.kindB = el.dataset.xArg; X.render(); },
      select: (el, s) => {
        const k = CUST.tab() === "blocks" ? "selB" : "selI";
        s[k] = !cfg.keepSel && s[k] === el.dataset.xArg ? null : el.dataset.xArg; X.render();
      },
      give: (el, s) => CUST.give(id, s, CUST.sel(s, CUST.tab())),
      edit: (el, s) => CUST.edit(id, s, CUST.sel(s, CUST.tab())),
      create: () => { location.hash = X.href(id, "create"); },
      recolor: (el, s) => ATL.fromItem(id, s, CUST.sel(s, CUST.tab())), // une variante d'une autre couleur (x/recolor.js, x/atelier.js) // l'Atelier remplace l'ancienne fenêtre « Nouvel objet » (CUST.create)
      delete: (el, s) => CUST.remove(id, s, CUST.sel(s, CUST.tab())),
      copy: (el) => CUST.copy(el.dataset.xArg),
      refresh: async () => { await X.reload(id); toast(t("x.cust.refreshed")); },
      regen: (el, s) => CUST.packAct(id, s, "regen"),
      reload: (el, s) => CUST.packAct(id, s, "reload"),
      send: (el, s) => CUST.packAct(id, s, "send"),
    }),
    inputs: {
      search: (v, el, s) => { s.q = v.trim(); X.swap("cust-grid", CUST.grid(id, s, CUST.tab())); },
      gsearch: (v, el, s) => { s.gq = v.trim().toLowerCase(); X.swap("cust-glyphs", CUST.glyphGrid(id, s)); },
      ...(cfg.inputs || {}),
    },
    demo: cfg.demo,
  });
};

/* ---------- onglets Objets / Blocs et meubles ---------- */
CUST.itemsTab = function (id, s, tab) {
  const cfg = CUST.cfg[id];
  if (s.data && s.data.loaded === false) {
    return X.card(null, `${X.empty("x.cust.loading", "clock_00")}<p style="text-align:center;margin-bottom:18px">${X.btn(t("x.refresh"), "refresh", { kind: "primary", icon: "recovery_compass_00" })}</p>`);
  }
  const all = CUST.list(s).filter((it) => (tab === "blocks" ? CUST.placed(it) : !CUST.placed(it)));
  const groups = {};
  for (const it of all) { const g = CUST.group(id, it); groups[g] = (groups[g] || 0) + 1; }
  const cur = tab === "blocks" ? s.catB : s.cat;
  const chip = (arg, label, n, icon) => `<button class="cust-chip ${cur === arg ? "on" : ""}" data-x-act="cat" data-x-arg="${esc(arg)}">${itemIcon(icon)}<span>${label}</span><em>${fmtNum(n)}</em></button>`;
  const chips = `<div class="cust-chips">${chip("", t("x.all"), all.length, tab === "blocks" ? "crafting_table" : "chest_minecart")}
    ${Object.entries(groups).sort((a, b) => b[1] - a[1]).map(([g, n]) => chip(g, esc(g || "—"), n, cfg.group === "ns" ? "name_tag" : "writable_book")).join("")}</div>`;
  const kinds = tab === "blocks" ? `<div class="cust-kinds">${[["", t("x.all"), "crafting_table"], ["block", t("x.cust.kind.block"), "grass_block"], ["furniture", t("x.cust.kind.furniture"), "armor_stand"]]
    .map(([k, l, ic]) => `<button class="cust-kind ${s.kindB === k ? "on" : ""}" data-x-act="kind" data-x-arg="${k}">${itemIcon(ic)}${l}</button>`).join("")}</div>` : "";
  const sel = CUST.sel(s, tab);
  const shown = CUST.shown(id, s, tab);
  return `<div class="cust-top">${chips}<div class="cust-tools">${X.search("search", s.q, t("x.cust.search"))}${X.btn(t("x.cust.new"), "create", { kind: "primary", icon: "smithing_table" })}</div></div>
  <div class="x-split wide">
    ${X.card(`${t(tab === "blocks" ? "x.cust.tab.blocks" : "x.cust.tab.items")} <span class="cust-count">${fmtNum(shown.length)}</span>`, CUST.grid(id, s, tab),
      { icon: tab === "blocks" ? "crafting_table" : "chest_minecart", part: "cust-grid", cls: "cust-grid-card", tools: kinds })}
    ${sel ? CUST.detail(id, s, sel) : CUST.idle(id, s, tab, all)}
  </div>`;
};
CUST.grid = function (id, s, tab) {
  if (CUST.cfg[id].grid) return CUST.cfg[id].grid(id, s, tab);
  const list = CUST.shown(id, s, tab), on = tab === "blocks" ? s.selB : s.selI;
  const slot = (it) => X.slot({ img: it.img, icon: it.material || "paper", r: CUST.rarity(id, it), arg: it.id, on: it.id === on, title: CUST.plain(it.name) || it.id });
  return X.inv(list, (it) => (it.render ? slot(it).replace('class="x-img"', 'class="x-img cust-3d"') : slot(it)),
    s.q ? "x.noMatch" : tab === "blocks" ? "x.cust.noBlocks" : "x.cust.none");
};
CUST.tip = function (s, name, lore) {
  const g = CUST.glyphMap(s);
  return `<div class="x-lore cust-tip"><b class="cust-tip-name">${CUST.mc(name, "#ffffff", g) || "&nbsp;"}</b>${(lore || []).map((l) => `<span>${CUST.mc(l, "#aa00aa", g) || "&nbsp;"}</span>`).join("")}</div>`;
};
CUST.yes = (v) => (v === true || v === "true" ? t("x.yes") : v === false || v === "false" ? t("x.no") : esc(String(v)));
CUST.propsOf = function (it) {
  const p = it.props || {};
  return CUST.placed(it) ? [
    p.type != null && [t("x.cust.p.type"), esc(String(p.type).toLowerCase().replace(/_/g, " ")), "command_block"],
    p.hardness != null && [t("x.cust.p.hardness"), esc(String(p.hardness)), "iron_pickaxe"],
    p.tool != null && [t("x.cust.p.tool"), esc(String(p.tool).toLowerCase()), "diamond_pickaxe"],
    p.minTool != null && [t("x.cust.p.minTool"), esc(String(p.minTool).toLowerCase()), "iron_ingot"],
    p.light != null && [t("x.cust.p.light"), esc(String(p.light)), "glowstone_dust"],
    p.silktouch != null && [t("x.cust.p.silktouch"), CUST.yes(p.silktouch), "enchanted_book"],
    p.seats != null && [t("x.cust.p.seats"), esc(String(p.seats)), "saddle"],
    p.hitbox != null && [t("x.cust.p.hitbox"), CUST.yes(p.hitbox), "barrier"],
    p.placing != null && [t("x.cust.p.placing"), esc(p.placing), "item_frame"],
    p.rotatable != null && [t("x.cust.p.rotatable"), CUST.yes(p.rotatable), "compass_16"],
  ].filter(Boolean) : [];
};
/** Les chiffres d'un objet : matière, propriétés, modèle (fiche et projecteur). */
CUST.statsOf = (it) => [...CUST.propsOf(it), [t("x.cust.material"), `<span class="cust-mat">${esc(it.material || "paper")}</span>`, it.material || "paper"], ...(it.cmd != null ? [[t("x.cust.cmd"), fmtNum(it.cmd), "name_tag"]] : [])];
/** Les boutons d'un objet (fiche et projecteur). */
CUST.actionsOf = (id, s, it) => { const can = it.editable !== false; return `${X.btn(t("x.give"), "give", { kind: "primary", icon: "chest_minecart" })}${X.btn(t("x.rc.btn"), "recolor", { icon: "magenta_dye", title: t("x.rc.itemHint"), disabled: !(it.img || it.model) || (api.mode === "live" && !api.can("items.create")) })}${X.btn(t("x.edit"), "edit", { icon: "name_tag", disabled: !can })}${CUST.cfg[id].detailActions ? CUST.cfg[id].detailActions(it, s) : ""}${X.btn(t("x.delete"), "delete", { kind: "danger", icon: "tnt", disabled: !can })}`; };
CUST.detail = function (id, s, it) {
  const r = CUST.rarity(id, it), tab = CUST.tab();
  const kind = X.tag(t(`x.cust.kind.${it.kind}`), it.kind === "furniture" ? "gold" : it.kind === "block" ? "blue" : "ether");
  const same = ["furniture", "block", "noteblock", "stringblock", "chorusblock", "custom_block"];
  const mech = (it.mechanics || []).filter((m) => !same.includes(String(m).toLowerCase())).slice(0, 8).map((m) => X.tag(esc(m), "green"));
  const mono = (v) => (v ? `<span class="mono">${esc(v)}</span>` : `<span class="dim">—</span>`);
  const props = CUST.propsOf(it);
  const can = it.editable !== false;
  const html = X.detail({
    img: it.img, icon: it.material || "paper", r, title: CUST.plain(it.name) || it.id,
    sub: `<button class="cust-id" data-x-act="copy" data-x-arg="${esc(it.id)}" title="${esc(t("x.cust.copy"))}">${esc(it.id)}</button>`,
    tags: [kind, it.render ? X.tag("3D", "") : "", ...mech].filter(Boolean),
    stats: [[t("x.cust.material"), `<span class="cust-mat">${esc(it.material || "paper")}</span>`, it.material || "paper"],
      ...props,
      [t("x.cust.cmd"), it.cmd != null ? fmtNum(it.cmd) : `<span class="dim">—</span>`, "name_tag"],
      [t("x.cust.model"), mono(it.model || it.itemModel), "item_frame"],
      [t("x.cust.file"), mono(it.file), "writable_book"]],
    body: `<div class="cust-sec"><h4>${t("x.cust.inGame")}</h4>${CUST.tip(s, it.name, it.lore)}</div>
      ${it.texture ? `<p class="cust-texkey">${itemIcon("painting")}<span class="mono">${esc(it.texture)}</span></p>` : ""}
      ${can ? "" : `<p class="dim cust-note">${t("x.cust.readOnly")}</p>`}`,
    actions: `${X.btn(t("x.give"), "give", { kind: "primary", icon: "chest_minecart" })}
      ${X.btn(t("x.rc.btn"), "recolor", { icon: "magenta_dye", title: t("x.rc.itemHint"), disabled: !(it.img || it.model) || (api.mode === "live" && !api.can("items.create")) })}
      ${X.btn(t("x.edit"), "edit", { icon: "name_tag", disabled: !can })}${CUST.cfg[id].detailActions ? CUST.cfg[id].detailActions(it, s) : ""}${X.btn(t("x.delete"), "delete", { kind: "danger", icon: "tnt", disabled: !can })}`,
  });
  return html.replace('class="x-img"', `class="x-img ${it.render ? "cust-3d" : "cust-flat"}"`);
};
CUST.idle = function (id, s, tab, all) {
  const cfg = CUST.cfg[id], l = CUST.list(s);
  const with3d = all.filter((x) => x.render).length, withTex = all.filter((x) => x.img).length;
  return `<aside class="card x-detail cust-idle" style="--r:${cfg.color}">
    <div class="x-detail-art"><div class="x-detail-glow"></div>${X.logo(X.defs[id], "cust-idle-logo")}</div>
    <h2>${esc(cfg.name)}</h2><p class="x-detail-sub">${t(tab === "blocks" ? "x.cust.idleBlocks" : "x.cust.idle", { n: fmtNum(all.length) })}</p>
    <div class="x-stats">${X.stat(t("x.cust.withTexture"), `${fmtNum(withTex)} / ${fmtNum(all.length)}`, "painting")}
      ${X.stat(t("x.cust.with3d"), fmtNum(with3d), "armor_stand")}
      ${X.stat(t("x.cust.files"), fmtNum(new Set(l.map((x) => x.file)).size), "writable_book")}
      ${X.stat(t("x.cust.kpi.textures"), fmtNum((s.data && s.data.textures) || 0), "item_frame")}</div>
    <div class="cust-bars">${["item", "block", "furniture"].map((k) => { const n = l.filter((x) => x.kind === k).length; return `<div class="cust-barrow">${itemIcon(CUST.KIND_ICON[k])}<span>${t(`x.cust.kind.${k}`)}</span><b>${fmtNum(n)}</b>${X.bar(n, l.length, cfg.color)}</div>`; }).join("")}</div>
    <div class="x-detail-act">${X.btn(t("x.cust.new"), "create", { kind: "primary", icon: "smithing_table" })}${X.btn(t("x.refresh"), "refresh", { icon: "recovery_compass_00" })}</div>
  </aside>`;
};

/* ---------- écritures ---------- */
/** Changements faits ici que le plugin n'a peut-être pas encore relus (Nexo, ItemsAdder : rechargement en tâche de
    fond) : gardés par-dessus la liste du serveur jusqu'à ce qu'elle les montre, 40 s au plus. */
CUST.note = function (s, op, it) {
  s.local = s.local || { add: {}, del: {}, edit: {} };
  const until = Date.now() + 40e3;
  if (op === "add") s.local.add[it.id] = { it, until };
  if (op === "del") { s.local.del[it.id] = until; delete s.local.add[it.id]; delete s.local.edit[it.id]; }
  if (op === "edit") s.local.edit[it.id] = { name: it.name, lore: it.lore, until };
};
CUST.merge = function (s, d) {
  const L = s.local, now = Date.now();
  if (!L || !d || !Array.isArray(d.items)) return d;
  for (const [k, v] of Object.entries(L.add)) { if (v.until < now || d.items.some((x) => x.id === k)) delete L.add[k]; else d.items.push(v.it); }
  for (const [k, until] of Object.entries(L.del)) { if (until < now || !d.items.some((x) => x.id === k)) delete L.del[k]; else d.items = d.items.filter((x) => x.id !== k); }
  for (const [k, v] of Object.entries(L.edit)) {
    const it = d.items.find((x) => x.id === k);
    if (v.until < now || !it || it.name === v.name) delete L.edit[k]; else { it.name = v.name; it.lore = v.lore; }
  }
  return d;
};
CUST.later = function (id) {
  // le plugin recharge ses objets (Nexo et ItemsAdder : en tâche de fond) : on relit la liste un peu après
  if (api.mode !== "live") return;
  for (const ms of [1800, 7000]) {
    setTimeout(async () => {
      try { const s = X.st[id]; s.data = CUST.merge(s, await X.get(id, "items")); if (X.cur().id === id) X.render(); } catch { /* le prochain passage relira */ }
    }, ms);
  }
};
CUST.give = async function (id, s, it) {
  if (!it) return;
  const me = api.mode !== "live" || api.me.inGame ? api.me.name : NAMES[0] || "";
  const v = await X.dialog({
    title: t("x.cust.giveTitle", { name: esc(CUST.plain(it.name) || it.id) }), lead: t("x.cust.giveLead"), icon: "chest_minecart", color: CUST.cfg[id].color,
    body: `<div class="cust-give" style="grid-column:1/-1"><span class="cust-give-pic" style="--r:${CUST.rarity(id, it)}">${CUST.pic(it)}</span>${CUST.tip(s, it.name, it.lore)}</div>
      ${X.f.player("player", t("x.player"), me)}
      ${X.f.num("amount", t("x.amount"), 1, { min: 1, max: 2304, hint: t("x.cust.amountHint") })}
      <div class="cust-amts" style="grid-column:1/-1">${[1, 16, 32, 64, 128].map((n) => `<button type="button" class="cust-amt" data-cust-amt="${n}">×${n}</button>`).join("")}</div>`,
    ok: t("x.give"),
    check: (v) => (!/^[A-Za-z0-9_]{1,16}$/.test(v.player) ? t("x.err.player") : !(v.amount >= 1 && v.amount <= 2304) ? t("x.err.number") : null),
  });
  if (!v) return;
  await X.post(id, `give/${encodeURIComponent(it.id)}`, { player: v.player, amount: v.amount });
  toast(t("x.cust.given", { n: v.amount, name: CUST.plain(it.name) || it.id, player: v.player }));
};
CUST.loreOf = (txt) => String(txt || "").split("\n").map((l) => l.replace(/\s+$/, "")).filter((l, i, a) => l || i < a.length - 1);
CUST.edit = async function (id, s, it) {
  if (!it) return;
  const v = await X.dialog({
    title: t("x.cust.editTitle", { name: esc(CUST.plain(it.name) || it.id) }), lead: t("x.cust.editLead"), icon: "name_tag", color: CUST.cfg[id].color, wide: true,
    body: `${X.f.text("name", t("x.cust.name"), it.name, { colors: "mini", wide: true, mono: true, max: 256, hint: esc(t("x.cust.nameHint")) })}
      ${X.f.area("lore", t("x.cust.lore"), (it.lore || []).join("\n"), { colors: "mini", rows: 5, mono: true, hint: t("x.cust.loreHint") })}
      <div class="cust-live" style="grid-column:1/-1" data-cust-live="${esc(id)}"><span>${t("x.cust.preview")}</span><div>${CUST.tip(s, it.name, it.lore)}</div></div>`,
    check: (v) => (!v.name ? t("x.err.text") : null),
  });
  if (!v) return;
  const lore = CUST.loreOf(v.lore);
  await X.post(id, `edit/${encodeURIComponent(it.id)}`, { name: v.name, lore });
  it.name = v.name; it.lore = lore; CUST.note(s, "edit", it);
  toast(t("x.saved")); X.render(); CUST.later(id);
};
CUST.remove = async function (id, s, it) {
  if (!it) return;
  if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(CUST.plain(it.name) || it.id) }), text: `${t("x.cust.deleteText", { file: esc(it.file || "") })}${CUST.cfg[id].deleteNote ? ` ${CUST.cfg[id].deleteNote(it)}` : ""}` })) return;
  await X.post(id, `delete/${encodeURIComponent(it.id)}`);
  s.data.items = CUST.list(s).filter((x) => x.id !== it.id); CUST.note(s, "del", it);
  if (s.selI === it.id) s.selI = null;
  if (s.selB === it.id) s.selB = null;
  toast(t("x.cust.deleted", { id: it.id })); X.render(); CUST.later(id);
};
CUST.create = async function (id, s) {
  const cfg = CUST.cfg[id];
  const p = X.dialog({
    title: t("x.cust.newTitle", { plugin: esc(cfg.name) }), lead: cfg.createLead ? t(cfg.createLead) : t("x.cust.newLead"), icon: "smithing_table", color: cfg.color, wide: true, ok: t("x.create"),
    body: `${X.f.text("id", t("x.cust.newId"), "", { ph: "ruby_sword", max: 48, mono: true, hint: t("x.cust.newIdHint") })}
      ${X.f.select("material", t("x.cust.material"), "paper", CUST.MATERIALS.map((m) => [m, m]))}
      ${X.f.text("name", t("x.cust.name"), "", { colors: "mini", wide: true, mono: true, max: 256, ph: "<gradient:#FA7CBB:#F14658>Ruby Sword", hint: esc(t("x.cust.nameHint")) })}
      ${X.f.area("lore", t("x.cust.lore"), "", { colors: "mini", rows: 3, mono: true, ph: "<gray>Forged in the deep caves", hint: t("x.cust.loreHint") })}
      <div class="x-field wide"><span>${t("x.cust.texture")}</span><input class="input cust-texq" data-cust-texq placeholder="${esc(t("x.cust.texSearch"))}" autocomplete="off" spellcheck="false">
        <div class="cust-picker" data-cust-picker>${X.loading()}</div><input type="hidden" name="texture" value=""><small>${t("x.cust.textureHint")}</small></div>
      <div class="cust-live" style="grid-column:1/-1" data-cust-live="${esc(id)}"><span>${t("x.cust.preview")}</span><div>${CUST.tip(s, "", [])}</div></div>`,
    check: (v) => (!/^[a-z0-9_]{1,48}$/.test(v.id) ? t("x.cust.err.newId") : !v.name ? t("x.err.text")
      : CUST.list(s).some((x) => x.id === v.id || x.id.endsWith(":" + v.id)) ? t("x.err.exists") : null),
  });
  CUST.fillPicker(id, s);
  const v = await p;
  if (!v) return;
  const lore = CUST.loreOf(v.lore);
  const out = await X.post(id, "create", { id: v.id, material: v.material, name: v.name, lore, texture: v.texture });
  const tex = (s.tex || []).find((x) => x.key === v.texture);
  const full = (out && out.id) || v.id;
  const made = { id: full, name: v.name, lore, material: v.material, kind: "item", mechanics: [], file: (out && out.file) || "items/nyxcore.yml",
    img: tex ? tex.img : null, texture: v.texture || null, editable: true };
  s.data.items = [...CUST.list(s), made]; CUST.note(s, "add", made);
  s.selI = full; s.q = "";
  toast(t("x.cust.created", { id: full }));
  if (!["", "items"].includes(X.cur().tab)) location.hash = X.href(id, "items"); else X.render();
  CUST.later(id);
  if (v.texture) setTimeout(() => toast(t("x.cust.regenHint")), 2600);
};
CUST.fillPicker = async function (id, s) {
  const box = document.querySelector("[data-cust-picker]");
  if (!box) return;
  try { if (!s.tex) s.tex = await X.get(id, "textures") || []; } catch (er) { box.innerHTML = X.empty(X.errText(id, er), "barrier"); return; }
  CUST.drawPicker(s, "");
};
CUST.drawPicker = function (s, q) {
  const box = document.querySelector("[data-cust-picker]");
  if (!box) return;
  const cur = (box.parentElement.querySelector('input[name="texture"]') || {}).value || "";
  const list = (s.tex || []).filter((x) => !q || x.key.includes(q)).slice(0, 240);
  box.innerHTML = `<button type="button" class="cust-tex ${cur ? "" : "on"}" data-cust-tex="" title="${esc(t("x.cust.noTexture"))}">${itemIcon("barrier")}</button>`
    + list.map((x) => `<button type="button" class="cust-tex ${cur === x.key ? "on" : ""}" data-cust-tex="${esc(x.key)}" title="${esc(x.key)}"><img src="${esc(x.img)}" alt=""></button>`).join("")
    + (list.length ? "" : `<p class="dim cust-pick-none">${t("x.noMatch")}</p>`);
};
/** Aperçu de l'infobulle pendant qu'on tape (fenêtres Modifier et Nouvel objet). */
CUST.livePreview = function () {
  const live = document.querySelector("[data-cust-live]"), form = document.getElementById("x-dialog");
  if (!live || !form) return;
  const id = live.dataset.custLive, s = X.st[id];
  const name = (form.querySelector('[name="name"]') || {}).value || "", lore = CUST.loreOf((form.querySelector('[name="lore"]') || {}).value || "");
  live.querySelector("div").innerHTML = CUST.tip(s, name, lore);
};
document.addEventListener("input", (e) => {
  if (!e.target.closest || !e.target.closest("#x-dialog")) return;
  if (e.target.matches("[data-cust-texq]")) { const id = (document.querySelector("[data-cust-live]") || {}).dataset; if (id) CUST.drawPicker(X.st[id.custLive], e.target.value.trim().toLowerCase()); return; }
  if (e.target.matches('[name="name"], [name="lore"]')) CUST.livePreview();
});
document.addEventListener("click", (e) => {
  const tex = e.target.closest && e.target.closest("[data-cust-tex]");
  if (tex) {
    e.preventDefault();
    const field = tex.closest(".x-field"), input = field.querySelector('input[name="texture"]');
    input.value = tex.dataset.custTex;
    field.querySelectorAll(".cust-tex").forEach((b) => b.classList.toggle("on", b === tex));
    return;
  }
  const amt = e.target.closest && e.target.closest("[data-cust-amt]");
  if (amt) { e.preventDefault(); const f = document.querySelector('#x-dialog [name="amount"]'); if (f) f.value = amt.dataset.custAmt; }
});
CUST.copy = async function (txt) {
  try { await navigator.clipboard.writeText(txt); } catch {
    const ta = document.createElement("textarea"); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
  }
  toast(t("x.cust.copied", { text: txt }));
};

/* ---------- onglet Pack ---------- */
CUST.bytes = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);
CUST.packTab = function (id, s) {
  const cfg = CUST.cfg[id], p = s.pack || {}, h = typeof p.host === "string" ? { enabled: true, type: p.host } : p.host || {}; // NyxPack donne un texte
  const counts = p.counts || {}, max = Math.max(1, ...Object.values(counts));
  const ICON = { textures: "painting", models: "armor_stand", items: "item_frame", sounds: "note_block", fonts: "oak_sign", lang: "book", shaders: "glass", other: "paper" };
  const date = p.modified ? new Date(p.modified) : null;
  const hero = `<div class="cust-pack-hero">
      <div class="cust-pack-ic">${p.icon ? `<img src="${esc(p.icon)}" alt="">` : itemIcon("bundle")}</div>
      <div class="cust-pack-txt"><h4>${esc((p.file || "pack.zip").split("/").pop())}</h4>
        ${p.description ? `<p class="cust-pack-desc">${CUST.mc(p.description, "#d8d2e0")}</p>` : ""}
        <div class="x-tags">${p.exists ? X.tag(t("x.cust.pack.ready"), "green") : X.tag(t("x.cust.pack.missing"), "red")}
          ${X.tag(h.enabled ? t("x.cust.pack.hosted", { type: esc(h.type || "?") }) : t("x.cust.pack.noHost"), h.enabled ? "blue" : "")}
          ${p.format ? X.tag(`format ${esc(String(p.format))}`) : ""}</div></div></div>`;
  const stats = `<div class="x-stats">${X.stat(t("x.cust.pack.file"), `<span class="mono">${esc(p.file || "—")}</span>`, "writable_book")}
      ${X.stat(t("x.cust.pack.size"), p.size != null ? CUST.bytes(p.size) : "—", "bundle")}
      ${X.stat(t("x.cust.pack.date"), date ? `${esc(date.toLocaleString())} · ${ago(p.modified)}` : "—", "clock_00")}
      ${X.stat(t("x.cust.pack.host"), esc(h.type || "none"), "ender_pearl")}
      ${X.stat(t("x.cust.pack.url"), h.url ? `<span class="mono cust-url" title="${esc(h.url)}">${esc(h.url)}</span>` : `<span class="dim">—</span>`, "lead")}
      ${X.stat(t("x.cust.pack.sources"), t("x.cust.pack.sourcesV", { t: fmtNum(p.sourceTextures || 0), m: fmtNum(p.sourceModels || 0) }), "painting")}</div>`;
  const acts = `<div class="cust-pack-act">${X.btn(t("x.cust.pack.regen"), "regen", { kind: "primary", icon: "anvil" })}
      ${X.btn(t("x.cust.pack.reload"), "reload", { icon: "repeater" })}
      ${X.btn(t("x.cust.pack.send", { n: p.online || 0 }), "send", { icon: "ender_pearl", disabled: !p.sendable || !p.online, title: p.sendable ? "" : t("x.cust.pack.noSend") })}</div>
      <p class="dim cust-pack-hint">${t(cfg.packHint || "x.cust.pack.hint")}</p>`;
  const rows = Object.keys(ICON).filter((k) => counts[k] != null).map((k) => `<div class="cust-barrow">${itemIcon(ICON[k])}<span>${t(`x.cust.pack.c.${k}`)}</span><b>${fmtNum(counts[k])}</b>${X.bar(counts[k], max, cfg.color)}</div>`).join("");
  return `<div class="cust-pack">
    ${X.card(t("x.cust.pack.title"), `${hero}${stats}${acts}`, { icon: "bundle", cls: "cust-pack-main" })}
    ${X.card(t("x.cust.pack.content"), rows ? `<div class="cust-bars big">${rows}</div><p class="dim cust-pack-total">${t("x.cust.pack.total", { n: fmtNum(Object.values(counts).reduce((a, b) => a + b, 0)) })}</p>` : X.empty("x.cust.pack.empty", "bundle"),
      { icon: "chest_minecart" })}
  </div>`;
};
CUST.packAct = async function (id, s, what) {
  const cfg = CUST.cfg[id];
  if (what === "regen" && !await X.confirm({ title: t("x.cust.pack.regenTitle"), text: t("x.cust.pack.regenText", { plugin: esc(cfg.name) }), ok: t("x.cust.pack.regen"), danger: false, icon: "anvil" })) return;
  if (what === "reload" && !await X.confirm({ title: t("x.cust.pack.reloadTitle", { plugin: esc(cfg.name) }), text: t("x.cust.pack.reloadText"), ok: t("x.cust.pack.reload"), danger: false, icon: "repeater" })) return;
  const out = await X.post(id, (cfg.packRoutes && cfg.packRoutes[what]) || `pack/${what}`);
  toast(what === "send" ? t("x.cust.pack.sent", { n: (out && out.sent) ?? (s.pack && s.pack.online) ?? 0 }) : what === "regen" ? t("x.cust.pack.regening") : t("x.cust.pack.reloading", { plugin: cfg.name }));
  if (what !== "send" && api.mode === "live") {
    // génération en tâche de fond : on relit l'état du pack et les objets un peu après
    for (const ms of [3000, 9000]) setTimeout(async () => { try { s.pack = await X.get(id, "pack"); s.data = CUST.merge(s, await X.get(id, "items")); if (X.cur().id === id) X.render(); } catch { /* plus tard */ } }, ms);
  }
};

/* ---------- onglet Glyphes / émojis ---------- */
CUST.glyphTab = function (id, s) {
  const cfg = CUST.cfg[id], list = s.glyphs || [];
  return `<div class="cust-top"><p class="dim cust-glead">${t(cfg.glyphLead || "x.cust.glyphLead")}</p><div class="cust-tools">${X.search("gsearch", s.gq || "", t("x.cust.gsearch"))}${cfg.glyphTools ? cfg.glyphTools(s) : ""}</div></div>
    ${X.card(`${t(cfg.glyphLabel || "x.cust.tab.glyphs")} <span class="cust-count">${fmtNum(list.length)}</span>`, CUST.glyphGrid(id, s), { icon: "painting", part: "cust-glyphs" })}`;
};
/** Agrandissement d'une petite image : entier au-delà de ×2 (pixels nets), sinon juste ce qu'il faut pour la case. */
CUST.zoom = (w, h, bw, bh) => { const k = Math.min(bw / w, bh / h); return k >= 2 ? Math.floor(k) : k; };
CUST.glyphGrid = function (id, s) {
  const q = s.gq || "", list = (s.glyphs || []).filter((g) => !q || g.id.toLowerCase().includes(q) || (g.codes || []).some((c) => c.toLowerCase().includes(q)));
  if (!list.length) return X.empty(q ? "x.noMatch" : "x.cust.noGlyphs", "painting");
  return `<div class="cust-glyphs">${list.map((g) => {
    const big = g.w && g.h && (g.w > 64 || g.h > 64);
    return `<div class="cust-gl ${big ? "wide" : ""}" style="--r:${CUST.cfg[id].color}">
      <div class="cust-gl-art">${g.img ? `<img src="${esc(g.img)}" alt=""${g.w && g.h ? ` style="width:${Math.round(g.w * CUST.zoom(g.w, g.h, big ? 120 : 56, 56))}px"` : ""}>` : itemIcon("barrier")}</div>
      <div class="cust-gl-txt"><b title="${esc(g.id)}">${esc(g.id)}</b><small>${g.w ? `${g.w}×${g.h}px` : ""}${g.file ? ` · ${esc(CUST.fileLabel(g.file))}` : ""}</small>
        <div class="cust-codes">${(g.codes || []).map((c) => `<button class="cust-code" data-x-act="copy" data-x-arg="${esc(c)}" title="${esc(t("x.cust.copy"))}">${esc(c)}</button>`).join("")}
          ${g.char ? `<button class="cust-code ch" data-x-act="copy" data-x-arg="${esc(g.char)}" title="${esc(t("x.cust.copyChar"))}">U+${g.char.codePointAt(0).toString(16).toUpperCase()}</button>` : ""}${CUST.cfg[id].glyphExtra ? CUST.cfg[id].glyphExtra(g) : ""}</div></div>
    </div>`;
  }).join("")}</div>`;
};

/* ====================================================================== page Oraxen */
/* Images de la maquette (id -> data URI), partagées avec celle d'ItemsAdder. Vide ici : le pack par défaut d'Oraxen
   n'est pas redistribué. */
const ORX_PIX = {};

CUST.def("oraxen", {
  name: "Oraxen", color: "#22d3ee", icon: "echo_shard", photo: "cite-matin", group: "file",
  demo: (method, path, body) => orxDemo(method, path, body),
});

/* ---------- maquette (sans plugin) ---------- */
function orxDemo(method, path) {
  if (method === "GET" && path === "items") return orxDemoItems();
  if (method === "GET" && path === "textures") return ORX_DEMO_TEX.map((k) => ({ key: `minecraft:default/${k}`, img: ORX_PIX[k], w: 16, h: 16 })).filter((x) => x.img);
  if (method === "GET" && path === "glyphs") return orxDemoGlyphs("<glyph:{id}>");
  if (method === "GET" && path === "pack") return { plugin: "Oraxen", exists: true, file: "plugins/Oraxen/pack/pack.zip", size: 690461, modified: Date.now() - 42 * 60e3, format: 75,
    description: "§9§lOraxen §8| §7Extend the Game", icon: null, counts: { textures: 158, models: 125, items: 96, sounds: 2, fonts: 4, lang: 2, shaders: 6, other: 9 },
    host: { type: "polymath", enabled: true, url: "https://atlas.oraxen.com/pack.zip?id=8f3a1c2e9b" }, sendable: true, online: 14, sourceTextures: 155, sourceModels: 125 };
  if (method === "POST" && path === "create") return { id: "", file: "items/nyxcore.yml" };
  if (method === "POST" && path === "pack/send") return { sent: 14 };
  return undefined;
}
const ORX_DEMO_TEX = ["ruby", "amethyst", "onyx", "orax", "grape", "miner_sandwitch", "gold_cog", "diamond_cog", "emerald_hammer", "fire_hammer", "ruby_helmet", "ruby_chestplate", "brunnera", "daffodil"];
function orxDemoItems() {
  const I = (id, file, name, material, extra = {}) => ({ id, file: `items/${file}.yml`, name, lore: [], material, cmd: 1000 + (id.length * 37) % 400, model: `default/${id}`, kind: "item",
    mechanics: [], editable: true, img: ORX_PIX[id] || null, render: !["ruby", "amethyst", "onyx", "orax", "grape", "miner_sandwitch", "gold_cog", "diamond_cog", "emerald_hammer", "fire_hammer", "ruby_helmet", "ruby_chestplate", "brunnera", "daffodil"].includes(id), ...extra });
  const L = (...l) => l.map((x) => `<#6f737d>➤ <#D5D6D8>${x}`);
  const B = (id, name, props, extra = {}) => I(id, "blocks", name, "paper", { kind: "block", mechanics: ["block"], props: { type: "FULL", hardness: 6, tool: "PICKAXE", minTool: "IRON", silktouch: true, ...props }, ...extra });
  const F = (id, name, props) => I(id, "furniture", name, "paper", { kind: "furniture", mechanics: ["furniture"], props: { type: "DISPLAY_ENTITY", placing: "floor", hitbox: 1, ...props } });
  const items = [
    I("ruby", "items", "<gradient:#FA7CBB:#F14658>Ruby", "paper"), I("amethyst", "items", "<gradient:#4B36B1:#6699FF>Amethyst", "paper"),
    I("onyx", "items", "<#6f737d>Onyx", "paper"), I("orax", "items", "<gradient:#3685EC:#72C1E4>Orax", "paper"),
    I("legendary_hammer", "mystical", "<gradient:#F06966:#FAD6A6>Legendary Hammer", "diamond_axe", { lore: L("Strike your enemies with a devastating blow", "On the 15th hit, the player is launched forward"), mechanics: ["knockback_strike"] }),
    I("magical_wand", "mystical", "<gradient:#3685EC:#72C1E4>Magical Wand", "stick", { mechanics: ["aura", "energyblast"] }),
    I("ice_staff", "mystical", "<gradient:#3685EC:#72C1E4>Ice Staff", "stick"),
    I("storm_sword", "weapons", "<gradient:#3685EC:#72C1E4>Storm Sword", "diamond_sword", { lore: L("Right click to strike lightning"), mechanics: ["thor"] }),
    I("blood_sword", "weapons", "<gradient:#FA7CBB:#F14658>Blood Sword", "netherite_sword", { lore: L("Steal the life of your enemies", "Make your enemies bleed"), mechanics: ["lifeleech", "bleeding"] }),
    I("katana", "weapons", "<gradient:#F69D84:#FAD98D>Katana", "iron_sword"), I("dagger", "weapons", "<gradient:#FA7CBB:#F14658>Dagger", "iron_sword"),
    I("combat_bow", "weapons", "<gradient:#F69D84:#FAD98D>Combat Bow", "bow"), I("divine_shield", "mystical", "<gradient:#F69D84:#FAD98D>Divine Shield", "shield"),
    I("magic_book", "mystical", "<gradient:#3685EC:#72C1E4>Magic Book", "book", { mechanics: ["aura", "energyblast"] }),
    I("emerald_hammer", "tools", "<gradient:#89E59D:#37C6BA>Emerald Hammer", "diamond_pickaxe", { lore: L("Break 3x3 blocks"), mechanics: ["mining"] }),
    I("fire_hammer", "tools", "<gradient:#F06966:#FAD6A6>Fire Hammer", "diamond_pickaxe", { lore: L("Break 3x3 blocks", "Instantly smelt ores"), mechanics: ["smelting", "mining"] }),
    I("gold_cog", "tools", "<gradient:#F06966:#FAD6A6>Gold Cog", "paper", { lore: L("Click on a damaged item to repair", "50% of its maximum durability"), mechanics: ["repair"] }),
    I("diamond_cog", "tools", "<gradient:#3685EC:#72C1E4>Diamond Cog", "paper", { lore: L("Click on a damaged item to repair", "100% of its maximum durability"), mechanics: ["repair"] }),
    I("crown", "hats", "<gradient:#F06966:#FAD6A6>Crown", "paper"), I("witch_hat", "hats", "<gradient:#DF98FA:#9055FF>Witch Hat", "paper"),
    I("anubis_head", "hats", "<gradient:#3948AE:#6699FF>Anubis Head", "paper", { lore: L("NightVision when worn"), mechanics: ["armor_effects"] }),
    I("pharaoh_head", "hats", "<gradient:#F06966:#FAD6A6>Pharaoh Head", "paper"), I("space_helmet", "hats", "<#D5D6D8>Space Helmet", "paper"),
    I("ruby_helmet", "armors", "<gradient:#FA7CBB:#F14658>Ruby Helmet", "chainmail_helmet"), I("ruby_chestplate", "armors", "<gradient:#FA7CBB:#F14658>Ruby Chestplate", "chainmail_chestplate"),
    I("leather_backpack", "items", "<#8B4513>Leather Backpack", "paper", { mechanics: ["backpack", "backpack_cosmetic"] }),
    I("miner_sandwitch", "items", "<gradient:#F69D84:#FAD98D>Miner's sandwitch", "bread", { lore: ["<gray>Restores <red><glyph:heart></red> and hunger"] }),
    I("grape", "plants", "<gradient:#ED7B84:#9055FF>Grape", "sweet_berries"),
    I("example_sword", "items", "<gradient:#FA7CBB:#F14658><bold>My Custom Sword", "wooden_sword", { img: null, render: false, model: null, mechanics: ["misc"] }),
    B("amethyst_ore", "<gradient:#4B36B1:#6699FF>Amethyst Ore", { hardness: 6 }), B("ruby_ore", "<gradient:#FA7CBB:#F14658>Ruby Ore", { hardness: 7 }),
    B("orax_ore", "<gradient:#3685EC:#72C1E4>Orax Ore", { hardness: 8 }), B("caveblock", "<#D5D6D8>Cave Block", { hardness: 1, tool: null, minTool: null, silktouch: false }),
    B("crystalmush_log", "<gradient:#9966FF:#FF66CC>Crystal Mushroom Log", { hardness: 2, tool: "AXE", minTool: null, silktouch: false }, { file: "items/crystalmush.yml" }),
    B("crystalmush_leaves", "<gradient:#9966FF:#FF66CC>Crystal Mushroom Leaves", { type: "GRATE", hardness: 0.2, light: 12, tool: null, minTool: null }, { file: "items/crystalmush.yml" }),
    B("brunnera", "<#34d8eb>Brunnera", { type: "STRING", hardness: 2, tool: null, minTool: null, silktouch: false }, { file: "items/flowers.yml" }),
    B("daffodil", "<#f5ec42>Daffodil", { type: "STRING", hardness: 2, tool: null, minTool: null, silktouch: false }, { file: "items/flowers.yml" }),
    F("table", "<gray>Table", { type: "ARMOR_STAND", light: 1, hitbox: 0 }), F("chair", "<gray>Chair", { seats: 1 }), F("coach", "<gray>Coach", { hitbox: "true" }),
    F("cart", "<gray>Cart", {}), F("shelf", "<gray>Shelf", { type: "ITEM_FRAME", placing: "wall", hitbox: "false" }), F("turntable", "<gray>Turntable", { light: 1, hitbox: "true" }),
  ];
  items.forEach((it) => { for (const k of ["tool", "minTool"]) if (it.props && it.props[k] == null) delete it.props[k]; });
  return { loaded: true, items, files: [], textures: 155 };
}
/** Glyphes de démonstration : les étiquettes de chat d'Oraxen (images à plat). Partagé avec Nexo et ItemsAdder. */
function orxDemoGlyphs(tag, ns) {
  const list = [["heart", "<3", 8], ["king_tag", ":king:", 11], ["god_tag", ":god:", 11], ["hero_tag", ":hero:", 11], ["knight_tag", ":knight:", 11], ["lord_tag", ":lord:", 11],
    ["prince_tag", ":prince:", 11], ["explorer_tag", ":explorer:", 11], ["farmer_tag", ":farmer:", 11]];
  return list.map(([id, ph, h], i) => ({ id: ns ? `${ns}:${id}` : id, texture: `minecraft:default/chat/${id}`, char: String.fromCodePoint(0xa418 + i),
    codes: [tag.replace("{id}", id), ph], height: h, file: ns ? `contents/${ns}/configs/emojis.yml` : "glyphs/emoji.yml", img: ORX_PIX[id] || null, w: id === "heart" ? 9 : 34, h: id === "heart" ? 8 : 11 }));
}
