/* NyxCore — l'Atelier : assistant de création rapide des pages Oraxen, Nexo et ItemsAdder (1.3).
    Mêmes étapes et mêmes mots que l'assistant en jeu de NyxPack : 1 Modèle, 2 Texture, 3 Aperçu, 4 Type,
   5 Réglages, puis « Créer ».

   Onglet « Créer » des trois pages (#/x/<id>/create, ajouté par CUST.def de x/oraxen.js), droit items.create.
   API (ItemsWizard.java, par la page du plugin) :
     GET  wizard                 ce que sait le plugin : types, génération des minerais, dossier, version
     GET  models                 modèles 3D du pack (icône dessinée par le plugin)
     GET  model?key=espace:chemin  un modèle (éléments, textures en data:) pour l'aperçu
     GET  textures               textures du pack (déjà là : x/oraxen.js)
     POST wizard/create          {id, name, lore, model, cube, modelKey | modelJson, tex, type, set, worn, dry}
                                 dry : rien n'est écrit, la réponse donne le YAML et les fichiers
   Aperçu en Three.js (le même que la carte 3D, chargé à la demande) : objet plat extrudé comme en main, cube, modèle JSON
   de Blockbench (format Java) ; « dans le monde » : minerai pris dans la pierre, meuble sur un plancher avec sa boîte de
   collision, objet posé au sol qui tourne ; la case d'inventaire est dessinée par la même scène (vue « gui » du modèle).
   Un seul accent : le violet d'éther de la DA Donjons. */
"use strict";

const ATL = {
  STEPS: ["model", "texture", "preview", "type", "settings"],
  STEP_ICON: { model: "armor_stand", texture: "painting", preview: "spyglass", type: "crafting_table", settings: "comparator" },
  MODELS: { flat: "paper", handheld: "iron_sword", cube: "bricks", custom: "armor_stand" },
  TYPES: { item: "emerald", block: "bricks", ore: "diamond_ore", furniture: "lantern", tool: "iron_pickaxe", weapon: "iron_sword", armor: "iron_chestplate" },
  /** Types possibles pour chaque modèle (le premier est proposé par défaut). */
  FOR: { flat: ["item", "armor", "tool", "weapon"], handheld: ["tool", "weapon", "item"], cube: ["block", "ore", "furniture"], custom: ["furniture", "item", "tool", "weapon", "block", "ore"] },
  TIERS: ["wood", "stone", "iron", "gold", "diamond", "netherite"],
  ARMOR_TIERS: ["leather", "chainmail", "iron", "gold", "diamond", "netherite"],
  TOOLS: ["pickaxe", "axe", "shovel", "hoe"],
  WEAPONS: ["sword", "axe", "mace", "bow", "crossbow", "trident"],
  SOUNDS: ["stone", "wood", "metal", "glass", "gravel", "grass", "wool", "amethyst"],
  /** Valeurs du jeu (1.21) : solidité des outils, dégâts et vitesse des armes, solidité des armures. */
  DURA: { wood: 59, stone: 131, iron: 250, gold: 32, diamond: 1561, netherite: 2031 },
  SWORD: { wood: 4, stone: 5, iron: 6, gold: 4, diamond: 7, netherite: 8 },
  AXE: { wood: [7, .8], stone: [9, .8], iron: [9, .9], gold: [7, 1], diamond: [9, 1], netherite: [10, 1] },
  ARMOR_DURA: { leather: 5, chainmail: 15, iron: 15, gold: 7, diamond: 33, netherite: 37 },
  ARMOR_SLOT_DURA: { head: 11, chest: 16, legs: 15, feet: 13 },
  DROPS: ["diamond", "emerald", "raw_iron", "raw_gold", "raw_copper", "coal", "lapis_lazuli", "redstone", "quartz", "amethyst_shard"],
  views: new Map(),
  timer: null,
};

/* ====================================================================== état */
ATL.fresh = () => ({ step: 0, max: 0, model: null, cube: "all", src: "file", modelKey: null, json: null, jsonName: "", data: null,
  tex: {}, slot: null, type: null, set: {}, id: "", idEdited: false, name: "", lore: "", worn: null, done: null, yaml: null, world: true, view: "3d" });
ATL.of = (s) => { const a = s.atl || (s.atl = ATL.fresh()); a.caps = s.atlCaps || null; return a; };
ATL.caps = (s) => s.atlCaps || { types: Object.keys(ATL.TYPES), oreGen: false, plugin: "" };
/** Formes et types : ce que dit le plugin s'il le dit (NyxPack), sinon la table commune. */
ATL.forOf = (s) => ATL.caps(s).for || ATL.FOR;
/** Texture du jeu nommée par un modèle (« minecraft:block/oak_planks ») : le panneau a déjà ces images. */
ATL.vanillaTex = (p) => { const m = /^(?:minecraft:)?(block|item)\/(.+?)(?:\.png)?$/.exec(String(p || "")); return m ? `assets/mc/${m[1]}/${m[2]}.png` : null; };
ATL.slug = (v) => String(v || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/<[^>]*>|&[0-9a-fk-or]|§./gi, "")
  .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 48);
ATL.pretty = (v) => String(v || "").replace(/\.(png|json)$/i, "").replace(/[_\-.]+/g, " ").trim().replace(/\b\w/g, (c) => c.toUpperCase());
ATL.isPlaced = (a) => ["block", "ore", "furniture"].includes(a.type);

/** Réglages par défaut d'un type (valeurs du jeu). */
ATL.defaults = function (type, a) {
  const tex = a.tex.layer0 && a.tex.layer0.name || "";
  switch (type) {
    case "item": return { stack: 64, glint: false };
    case "block": return { hardness: 3, tool: "pickaxe", tier: "none", light: 0, sound: "stone" };
    case "ore": return { hardness: 3, tool: "pickaxe", tier: "stone", light: 0, sound: "stone", drop: "self", min: 1, max: 1, fortune: true, xpMin: 0, xpMax: 2,
      gen: false, worlds: "world", minY: -48, maxY: 32, veins: 6, size: 5 };
    case "furniture": return { floor: true, wall: false, ceiling: false, w: 1, h: 1, d: 1, solid: true, seat: false, light: 0, rotate: true, scale: 1 };
    case "tool": { const kind = /axe(?!.*pick)/.test(tex) && !/pickaxe/.test(tex) ? "axe" : /shovel|spade/.test(tex) ? "shovel" : /hoe/.test(tex) ? "hoe" : "pickaxe";
      return { kind, tier: "iron", durability: ATL.DURA.iron }; }
    case "weapon": { const kind = /bow/.test(tex) && !/cross/.test(tex) ? "bow" : /crossbow/.test(tex) ? "crossbow" : /trident|spear/.test(tex) ? "trident" : /mace|hammer/.test(tex) ? "mace" : /axe/.test(tex) ? "axe" : "sword";
      return ATL.weaponStats({ kind, tier: "iron", stats: false }); }
    case "armor": { const slot = /helmet|hat|cap|crown/.test(tex) ? "head" : /legging|pants/.test(tex) ? "legs" : /boot|shoe/.test(tex) ? "feet" : "chest";
      return { slot, tier: "iron", durability: ATL.ARMOR_DURA.iron * ATL.ARMOR_SLOT_DURA[slot] }; }
    default: return {};
  }
};
/** Dégâts, vitesse et solidité du jeu pour une arme (les champs repartent de là quand on change de sorte ou de niveau). */
ATL.weaponStats = function (w) {
  const k = w.kind, tr = w.tier;
  let damage = 1, speed = 4, dura = ATL.DURA[tr] || 250;
  if (k === "sword") { damage = ATL.SWORD[tr]; speed = 1.6; }
  else if (k === "axe") { [damage, speed] = ATL.AXE[tr]; }
  else if (k === "mace") { damage = 6; speed = .6; dura = 500; }
  else if (k === "trident") { damage = 9; speed = 1.1; dura = 250; }
  else if (k === "bow") { dura = 384; }
  else if (k === "crossbow") { dura = 465; }
  return { ...w, damage, speed, durability: dura };
};
ATL.ranged = (w) => ["bow", "crossbow"].includes(w.kind);
ATL.tiered = (w) => ["sword", "axe"].includes(w.kind);

/* ---------- textures demandées par le modèle ---------- */
/** Les cases de texture : [[id, libellé, variables du modèle]]. */
ATL.slots = function (a) {
  if (a.model === "flat" || a.model === "handheld") return [["layer0", t("x.atl.slot.layer0"), ["layer0"]]];
  if (a.model === "cube") return a.cube === "all" ? [["all", t("x.atl.slot.all"), ["all"]]]
    : [["top", t("x.atl.slot.top"), ["top"]], ["side", t("x.atl.slot.side"), ["side"]], ["bottom", t("x.atl.slot.bottom"), ["bottom"]]];
  if (a.model === "custom") {
    const vars = (a.src === "pack" ? a.data && a.data.vars : a.json && a.json.textures) || {};
    const res = (k) => { let v = vars[k]; for (let i = 0; i < 8 && typeof v === "string" && v.startsWith("#"); i++) v = vars[v.slice(1)]; return v; };
    const by = new Map();
    for (const k of Object.keys(vars)) {
      const v = res(k);
      if (typeof v !== "string" || !v) continue;
      if (!by.has(v)) by.set(v, []);
      by.get(v).push(k);
    }
    // « particle » seule et déjà vue ailleurs : pas de case à part
    return [...by.entries()].map(([path, ks]) => [ks[0], ks.length > 1 ? ks.join(" · ") : ks[0] === "particle" ? t("x.atl.slot.particle") : `#${ks[0]}`, ks, path]);
  }
  return [];
};
ATL.filled = (a) => ATL.slots(a).every(([k]) => a.tex[k]);

/* ---------- étapes ---------- */
ATL.ok = function (a, step, s) {
  switch (step) {
    case "model": return !!a.model && (a.model !== "custom" || (a.src === "pack" ? !!a.modelKey && !!a.data : !!a.json));
    case "texture": return ATL.ok(a, "model", s) && ATL.filled(a) && ATL.slots(a).length > 0;
    case "preview": return ATL.ok(a, "texture", s) && !ATL.checks(a).some((c) => c[0] === "bad");
    case "type": return ATL.ok(a, "preview", s) && !!a.type && ATL.allowed(a, s).includes(a.type);
    case "settings": return ATL.ok(a, "type", s) && !ATL.invalid(a, s);
    default: return false;
  }
};
ATL.allowed = (a, s) => [...new Set([...(ATL.forOf(s)[a.model] || []), ...(a.lockType ? [a.lockType] : [])])].filter((k) => ATL.caps(s).types.includes(k));

/**
 * Recolorer un objet existant (bouton de sa fiche) : l'Atelier repart de sa forme et de ses textures (même modèle, même
 * type), ouvre la recoloration sur sa première texture, et créera une variante (nouvel identifiant) sans toucher à l'original.
 */
ATL.fromItem = async function (id, s, it) {
  if (!it) return;
  const a = ATL.fresh();
  const base = String(it.id).split(":").pop();
  a.name = it.name || base; a.lore = (it.lore || []).join("\n");
  a.id = `${base}_recolor`.slice(0, 48); a.idEdited = true;
  const mat = String(it.material || "");
  if (!it.render && it.img && it.kind === "block") { // bloc dont l'icône est sa texture : un cube de cette texture
    a.model = "cube"; a.cube = "all";
    a.tex.all = { key: it.texture || null, img: it.img, w: 0, h: 0, name: base };
  } else if (!it.render && it.img) { // icône à plat : c'est sa texture (le modèle généré par le plugin n'apporte rien de plus)
    a.model = /sword|_axe|pickaxe|shovel|_hoe|trident|mace|bow|rod/.test(mat) ? "handheld" : "flat";
    a.tex.layer0 = { key: it.texture || null, img: it.img, w: 0, h: 0, name: base };
  } else if (it.model) {
    a.model = "custom"; a.src = "pack"; a.modelKey = it.model.includes(":") ? it.model : `minecraft:${it.model}`;
    try {
      a.data = await ATL.get(id, "model", { key: a.modelKey });
      for (const [k, , , path] of ATL.slots(a)) { const img = (a.data.textures || {})[k]; if (img) a.tex[k] = { key: path, img, name: String(path).split("/").pop(), w: 0, h: 0 }; }
    } catch {
      toast(t("x.rc.cant"), true); return; // modèle illisible ici : son icône dessinée n'est pas une texture
    }
  } else { toast(t("x.rc.cant"), true); return; }
  // un minerai qui donne une gemme du plugin : la gemme suit la même couleur, le nouveau minerai donnera la nouvelle gemme
  const drops = (it.props && it.props.drops) || [];
  const gem = it.kind === "block" ? CUST.list(s).find((x) => !CUST.placed(x) && x.img && !x.render && x.id !== it.id
    && drops.some((d) => d === x.id || d === String(x.id).split(":").pop())) : null;
  if (gem) {
    const gb = String(gem.id).split(":").pop();
    a.family = { on: true, src: gem, id: `${gb}_recolor`.slice(0, 48), name: gem.name || gb, img: null };
  }
  const guess = it.kind === "furniture" ? "furniture" : gem ? "ore" : it.kind === "block" ? "block"
    : /helmet|chestplate|leggings|boots/.test(mat) ? "armor" : /sword|_axe|mace|bow|trident/.test(mat) ? "weapon" : /pickaxe|shovel|_hoe/.test(mat) ? "tool" : "item";
  a.lockType = guess === "ore" ? "ore" : guess;
  a.type = null; a.set = {};
  if (ATL.allowed(a, s).includes(guess) || guess === a.lockType) ATL.setType(a, guess); // minerai avec sa gemme : butin « family »
  a.name = it.name || base; // setType ne change pas un nom déjà là ; l'identifiant reste celui de la variante
  a.id = `${base}_recolor`.slice(0, 48); a.idEdited = true;
  a.step = 1; a.max = 4;
  s.atl = a;
  location.hash = X.href(id, "create");
  const first = ATL.slots(a).find(([k]) => a.tex[k]);
  if (first) setTimeout(() => { if (ATL.here(id)) ATL.act.recolor(id, s, first[0]); }, 500);
};
/** Premier problème des réglages, ou null. */
ATL.invalid = function (a, s) {
  if (!/^[a-z0-9_]{1,48}$/.test(a.id)) return t("x.cust.err.newId");
  if (CUST.list(s).some((x) => x.id === a.id || x.id.endsWith(":" + a.id))) return t("x.err.exists");
  if (!a.name.trim()) return t("x.err.text");
  const v = a.set;
  const num = (x, lo, hi) => typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi;
  if (a.type === "item" && !num(v.stack, 1, 99)) return t("x.err.number");
  if (["block", "ore"].includes(a.type) && (!num(v.hardness, 0, 50) || !num(v.light, 0, 15))) return t("x.err.number");
  if (a.type === "ore" && v.drop === "family" && a.family && a.family.on) {
    if (!/^[a-z0-9_]{1,48}$/.test(a.family.id) || a.family.id === a.id) return t("x.cust.err.newId");
    if (CUST.list(s).some((x) => x.id === a.family.id || x.id.endsWith(":" + a.family.id))) return t("x.err.exists");
    if (!a.family.name.trim() || !a.family.img) return t("x.rc.familyMissing");
  }
  if (a.type === "ore" && (!num(v.min, 1, 64) || !num(v.max, v.min, 64) || !num(v.xpMin, 0, 100) || !num(v.xpMax, v.xpMin, 100))) return t("x.err.number");
  if (a.type === "ore" && v.gen && (!num(v.minY, -64, 319) || !num(v.maxY, v.minY, 320) || !num(v.veins, 1, 64) || !num(v.size, 1, 32))) return t("x.err.number");
  if (a.type === "furniture" && (![v.w, v.h, v.d].every((x) => num(x, 0, ATL.caps(s).hitboxMax || 4)) || !num(v.light, 0, 15) || !num(v.scale, .1, 4))) return t("x.err.number");
  if (a.type === "furniture" && ATL.caps(s).furnitureSurfaces !== false && !v.floor && !v.wall && !v.ceiling) return t("x.atl.err.place");
  if (["tool", "weapon", "armor"].includes(a.type) && ATL.caps(s).durability !== false && !num(v.durability, 1, 100000)) return t("x.err.number");
  if (a.type === "weapon" && v.stats && (!num(v.damage, 0, 2048) || !num(v.speed, .1, 20))) return t("x.err.number");
  return null;
};

/* ---------- vérifications de l'aperçu : [ok|warn|bad, texte] ---------- */
ATL.checks = function (a) {
  const out = [];
  for (const [k, label] of ATL.slots(a)) {
    const x = a.tex[k];
    if (!x) { out.push(["bad", t("x.atl.chk.missing", { slot: esc(label) })]); continue; }
    if (!x.w) continue;
    const pow2 = (n) => (n & (n - 1)) === 0;
    const frames = x.h > x.w && x.h % x.w === 0 ? x.h / x.w : 1;
    out.push([pow2(x.w) ? "ok" : "warn", t(pow2(x.w) ? "x.atl.chk.size" : "x.atl.chk.pow2", { slot: esc(label), w: x.w, h: frames > 1 ? x.w : x.h })]);
    if (frames > 1) out.push(["ok", t("x.atl.chk.anim", { n: frames })]);
    else if (x.h !== x.w) out.push(["bad", t("x.atl.chk.square", { slot: esc(label) })]);
    if ((a.model === "flat" || a.model === "handheld") && x.opaque) out.push(["warn", t("x.atl.chk.opaque")]);
    if (a.model === "cube" && x.alpha) out.push(["warn", t("x.atl.chk.holes")]);
  }
  if (a.model === "custom") {
    const els = (a.src === "pack" ? a.data && a.data.elements : a.json && a.json.elements) || [];
    out.push([els.length ? "ok" : "bad", t(els.length ? "x.atl.chk.elements" : "x.atl.chk.noElements", { n: els.length })]);
    const out3 = els.some((e) => [...(e.from || []), ...(e.to || [])].some((v) => v < -16 || v > 32));
    if (out3) out.push(["bad", t("x.atl.chk.bounds")]);
    const rot = els.some((e) => e.rotation && ![-45, -22.5, 0, 22.5, 45].includes(Number(e.rotation.angle)));
    if (rot) out.push(["warn", t("x.atl.chk.angle")]);
    const big = els.some((e) => [0, 1, 2].some((i) => Math.max(e.from[i], e.to[i]) > 16 || Math.min(e.from[i], e.to[i]) < 0));
    if (big && !out3) out.push(["ok", t("x.atl.chk.bigModel")]);
  }
  if (!out.length) out.push(["warn", t("x.atl.chk.empty")]);
  return out;
};

/* ====================================================================== rendu de l'onglet */
ATL.tab = function (id, s) {
  const cfg = CUST.cfg[id], a = ATL.of(s);
  if (api.mode === "live" && !api.can("items.create")) {
    return X.card(null, `${X.empty(t("x.need", { perm: "nyxcore.panel.items.create" }), "barrier")}`);
  }
  if (s.data && s.data.loaded === false) return X.card(null, X.empty("x.cust.loading", "clock_00"));
  if (a.done) return ATL.doneView(id, s, a);
  const step = ATL.STEPS[a.step];
  return `<div class="atl" data-atl-page="${esc(id)}">
    ${ATL.stepper(a, s)}
    <div class="atl-grid">
      <section class="card atl-main" data-atl-part="main">${ATL.stepView(id, s, a, step)}</section>
      ${ATL.previewCard(id, s, a)}
    </div>
    ${ATL.nav(id, s, a)}
  </div>`;
};
ATL.stepper = function (a, s) {
  return `<nav class="atl-steps">${ATL.STEPS.map((st, i) => {
    const done = ATL.ok(a, st, s) && i < a.step, on = i === a.step, open = i <= a.max;
    return `<button class="atl-step ${on ? "on" : ""} ${done ? "done" : ""}" data-atl="step" data-arg="${i}" ${open ? "" : "disabled"}>
      <span class="atl-hex"><b>${done ? "✓" : i + 1}</b></span>${itemIcon(ATL.STEP_ICON[st])}
      <span class="atl-step-t"><small>${t("x.atl.stepN", { n: i + 1 })}</small>${t(`x.atl.step.${st}`)}</span></button>`;
  }).join(`<i class="atl-link" aria-hidden="true"></i>`)}</nav>`;
};
ATL.nav = function (id, s, a) {
  const last = a.step === ATL.STEPS.length - 1, ok = ATL.ok(a, ATL.STEPS[a.step], s);
  const why = ok ? "" : ATL.why(a, s);
  return `<div class="atl-nav">
    ${a.step > 0 ? `<button class="btn ghost" data-atl="back">‹ ${t("x.atl.back")}</button>` : `<span></span>`}
    <span class="atl-why" data-atl-part="why">${why ? `${itemIcon("barrier")}${why}` : ""}</span>
    ${last ? `<button class="btn primary atl-go" data-atl="create" ${ok ? "" : "disabled"}>${itemIcon("smithing_table", "x-bi")}${t("x.create")}</button>`
      : `<button class="btn primary atl-go" data-atl="next" ${ok ? "" : "disabled"}>${t("x.atl.next")} ›</button>`}
  </div>`;
};
/** Ce qui manque pour passer à l'étape suivante. */
ATL.why = function (a, s) {
  const st = ATL.STEPS[a.step];
  if (st === "model") return !a.model ? t("x.atl.why.model") : a.model === "custom" ? t("x.atl.why.custom") : "";
  if (st === "texture") return t("x.atl.why.texture");
  if (st === "preview") return t("x.atl.why.preview");
  if (st === "type") return t("x.atl.why.type");
  return ATL.invalid(a, s) || "";
};

ATL.stepView = function (id, s, a, step) {
  if (step === "model") return ATL.modelStep(id, s, a);
  if (step === "texture") return ATL.textureStep(id, s, a);
  if (step === "preview") return ATL.previewStep(id, s, a);
  if (step === "type") return ATL.typeStep(id, s, a);
  return ATL.settingsStep(id, s, a);
};
ATL.head = (step, lead) => `<header class="atl-h">${itemIcon(ATL.STEP_ICON[step])}<div><h3>${t(`x.atl.step.${step}`)}</h3><p>${lead}</p></div></header>`;

/* ---------- 1. Modèle ---------- */
ATL.modelStep = function (id, s, a) {
  const card = (k) => `<button class="atl-pick ${a.model === k ? "on" : ""}" data-atl="model" data-arg="${k}">
      <span class="atl-pick-art">${itemIcon(ATL.MODELS[k])}</span><b>${t(`x.atl.model.${k}`)}</b><small>${t(`x.atl.model.${k}.d`)}</small>
      <em>${t(`x.atl.model.${k}.for`)}</em></button>`;
  let more = "";
  const caps = ATL.caps(s);
  if (a.model === "cube" && caps.cubeTbs !== false) {
    more = `<div class="atl-sub"><span>${t("x.atl.cube.faces")}</span><div class="atl-seg">
      <button class="${a.cube === "all" ? "on" : ""}" data-atl="cube" data-arg="all">${itemIcon("stone")}${t("x.atl.cube.all")}</button>
      <button class="${a.cube === "tbs" ? "on" : ""}" data-atl="cube" data-arg="tbs">${itemIcon("oak_log")}${t("x.atl.cube.tbs")}</button></div></div>`;
  }
  if (a.model === "custom") {
    const models = s.atlModels;
    const list = a.src === "pack" ? (models == null ? X.loading()
      : models.length ? `<div class="atl-models">${models.map((m) => `<button class="atl-mdl ${a.modelKey === m.key ? "on" : ""}" data-atl="pick-model" data-arg="${esc(m.key)}" title="${esc(m.key)}">
          ${m.img ? `<img src="${esc(m.img)}" alt="">` : itemIcon("armor_stand")}<span>${esc(m.key.split("/").pop())}</span></button>`).join("")}</div>`
        : X.empty("x.atl.noModels", "armor_stand")) : "";
    if (caps.modelUpload === false) a.src = "pack"; // ce plugin ne prend que les modèles de son pack
    const file = a.src === "file" ? `<div class="atl-drop ${a.json ? "has" : ""}" data-atl="upload-model" data-atl-drop="model" tabindex="0" role="button">
        ${itemIcon(a.json ? "armor_stand" : "writable_book")}
        <div><b>${a.json ? esc(a.jsonName) : t("x.atl.dropModel")}</b><small>${a.json ? t("x.atl.modelInfo", { n: (a.json.elements || []).length, t: Object.keys(a.json.textures || {}).length }) : t("x.atl.dropModelHint")}</small></div>
        <span class="btn">${t(a.json ? "x.atl.replace" : "x.atl.browse")}</span></div>` : "";
    more = caps.modelUpload === false ? list : `<div class="atl-sub"><span>${t("x.atl.custom.src")}</span><div class="atl-seg">
      <button class="${a.src === "file" ? "on" : ""}" data-atl="src" data-arg="file">${itemIcon("writable_book")}${t("x.atl.custom.file")}</button>
      <button class="${a.src === "pack" ? "on" : ""}" data-atl="src" data-arg="pack">${itemIcon("bundle")}${t("x.atl.custom.pack")}</button></div></div>${file}${list}`;
  }
  return `${ATL.head("model", t("x.atl.lead.model"))}
    <div class="atl-picks four">${Object.keys(ATL.MODELS).filter((k) => (ATL.forOf(s)[k] || []).length).map(card).join("")}</div>
    <div data-atl-part="model-more">${more}</div>`;
};

/* ---------- 2. Texture ---------- */
ATL.textureStep = function (id, s, a) {
  const slots = ATL.slots(a);
  if (!a.slot || !slots.some(([k]) => k === a.slot)) a.slot = (slots.find(([k]) => !a.tex[k]) || slots[0] || [null])[0];
  const fromPack = a.model === "custom" && a.src === "pack";
  const slotCard = ([k, label, vars]) => {
    const x = a.tex[k];
    return `<div class="atl-slot ${a.slot === k ? "on" : ""} ${x ? "has" : ""}" data-atl="slot" data-arg="${esc(k)}" data-atl-drop="${esc(k)}" tabindex="0" role="button">
      <span class="atl-slot-pic">${x ? `<img src="${esc(x.img)}" alt="">` : itemIcon("painting")}</span>
      <span class="atl-slot-t"><b>${esc(label)}</b><small>${x ? `${x.w ? `${x.w}×${x.h} · ` : ""}${esc(x.up ? x.name : x.key || x.name || "")}` : t("x.atl.slotEmpty")}</small></span>
      <span class="atl-slot-act">${x ? `<button type="button" class="btn atl-rc" data-atl="recolor" data-arg="${esc(k)}" title="${esc(t("x.rc.btnHint"))}">${itemIcon("magenta_dye", "x-bi")}${t("x.rc.btn")}</button>` : ""}<button type="button" class="btn" data-atl="upload" data-arg="${esc(k)}">${itemIcon("writable_book", "x-bi")}${t("x.atl.upload")}</button>
        ${x && !(fromPack && !x.up) ? `<button type="button" class="vx-b" data-atl="clear" data-arg="${esc(k)}" title="${esc(t("x.atl.clear"))}">×</button>` : ""}</span></div>`;
  };
  const q = s.atlTexQ || "";
  const tex = s.tex == null ? X.loading() : ATL.texGrid(s, a, q);
  return `${ATL.head("texture", t(fromPack ? "x.atl.lead.texturePack" : "x.atl.lead.texture"))}
    <div class="atl-slots ${slots.length > 1 ? "many" : ""}">${slots.map(slotCard).join("")}</div>
    ${a.family ? ATL.familyCard(a) : ""}
    <div class="atl-texhead"><span>${t("x.atl.fromPack", { slot: esc((slots.find(([k]) => k === a.slot) || [, ""])[1]) })}</span>
      <input class="input x-search" data-atl-in="texq" value="${esc(q)}" placeholder="${esc(t("x.cust.texSearch"))}" autocomplete="off" spellcheck="false"></div>
    <div class="atl-texgrid" data-atl-part="texgrid">${tex}</div>`;
};
/** La gemme d'un minerai recoloré : avant, après, créer aussi, recolorer à la main. */
ATL.familyCard = function (a) {
  const f = a.family, src = f.src;
  return `<div class="atl-family ${f.on ? "on" : ""}">
    <span class="atl-fam-pics"><img src="${esc(src.img)}" alt=""><b>›</b>${f.img ? `<img src="${esc(f.img)}" alt="">` : itemIcon("magenta_dye")}</span>
    <span class="atl-slot-t"><b>${t("x.rc.family")}</b><small>${t("x.rc.familyLead", { name: esc(CUST.plain(src.name) || src.id) })}</small></span>
    <span class="atl-slot-act"><button type="button" class="btn" data-atl="family-recolor">${itemIcon("brush", "x-bi")}${t("x.rc.familyManual")}</button>
      <button type="button" class="btn ${f.on ? "primary" : "ghost"}" data-atl="family-toggle">${t(f.on ? "x.rc.familyOn" : "x.rc.familyOff")}</button></span>
  </div>`;
};
ATL.texGrid = function (s, a, q) {
  const cur = a.slot && a.tex[a.slot] && a.tex[a.slot].key;
  const list = (s.tex || []).filter((x) => !q || x.key.includes(q)).slice(0, 300);
  if (!list.length) return X.empty(q ? "x.noMatch" : "x.atl.noTextures", "painting");
  return list.map((x) => `<button type="button" class="cust-tex ${cur === x.key ? "on" : ""}" data-atl="pick-tex" data-arg="${esc(x.key)}" title="${esc(x.key)}"><img src="${esc(x.img)}" alt=""></button>`).join("");
};

/* ---------- 3. Aperçu ---------- */
ATL.previewStep = function (id, s, a) {
  const ch = ATL.checks(a), bad = ch.some((c) => c[0] === "bad"), warn = ch.some((c) => c[0] === "warn");
  const icon = { ok: "lime_dye", warn: "glowstone_dust", bad: "redstone" };
  return `${ATL.head("preview", t("x.atl.lead.preview"))}
    <div class="atl-verdict ${bad ? "bad" : warn ? "warn" : "ok"}">${itemIcon(bad ? "barrier" : warn ? "glowstone_dust" : "emerald")}
      <div><b>${t(bad ? "x.atl.verdict.bad" : warn ? "x.atl.verdict.warn" : "x.atl.verdict.ok")}</b><small>${t("x.atl.verdict.sub")}</small></div></div>
    <ul class="atl-checks">${ch.map(([k, txt]) => `<li class="${k}">${itemIcon(icon[k])}<span>${txt}</span></li>`).join("")}</ul>
    <div class="atl-views">
      <button class="${a.view === "3d" ? "on" : ""}" data-atl="view" data-arg="3d">${itemIcon("ender_eye")}${t("x.atl.view.3d")}</button>
      <button class="${a.world ? "on" : ""}" data-atl="world">${itemIcon("grass_block")}${t("x.atl.view.world")}</button>
    </div>
    <p class="dim atl-tip">${t("x.atl.previewTip")}</p>`;
};

/* ---------- 4. Type ---------- */
ATL.typeStep = function (id, s, a) {
  const caps = ATL.caps(s), forModel = ATL.forOf(s)[a.model] || [];
  const card = (k) => {
    const can = caps.types.includes(k), fits = forModel.includes(k);
    const why = !fits ? t("x.atl.type.notModel", { model: t(`x.atl.model.${a.model}`) }) : !can ? t("x.atl.type.notPlugin", { plugin: esc(CUST.cfg[id].name) }) : "";
    return `<button class="atl-pick ${a.type === k ? "on" : ""}" data-atl="type" data-arg="${k}" ${can && fits ? "" : "disabled"} title="${esc(why)}">
      <span class="atl-pick-art">${itemIcon(ATL.TYPES[k])}</span><b>${t(`x.atl.type.${k}`)}</b><small>${why || t(`x.atl.type.${k}.d`)}</small></button>`;
  };
  const others = caps.noteblockOthers || [];
  const warn = others.length && ["block", "ore"].some((k) => forModel.includes(k))
    ? `<p class="atl-note atl-warn">${itemIcon("note_block")}<span>${t("x.atl.noteShared", { plugin: esc(CUST.cfg[id].name), others: esc(others.join(", ")) })}</span></p>` : "";
  return `${ATL.head("type", t("x.atl.lead.type", { plugin: esc(CUST.cfg[id].name) }))}${warn}
    <div class="atl-picks types">${Object.keys(ATL.TYPES).sort((x, y) => (forModel.includes(y) && caps.types.includes(y)) - (forModel.includes(x) && caps.types.includes(x))).map(card).join("")}</div>`;
};

/* ---------- 5. Réglages ---------- */
ATL.settingsStep = function (id, s, a) {
  const v = a.set, ty = a.type;
  const num = (k, label, o = {}) => X.f.num(k, label, v[k], o);
  const sel = (k, label, opts, o) => X.f.select(k, label, v[k], opts, o);
  const tog = (k, label, hint) => X.f.toggle(k, label, !!v[k], hint);
  const tierOpts = (list, pre) => list.map((x) => [x, t(`x.atl.${pre}.${x}`)]);
  let fields = "";
  if (ty === "item") fields = `${num("stack", t("x.atl.f.stack"), { min: 1, max: 99, hint: t("x.atl.f.stackHint") })}${ATL.caps(s).glint === false ? "" : tog("glint", t("x.atl.f.glint"), t("x.atl.f.glintHint"))}`;
  if (ty === "block" || ty === "ore") {
    fields = `${num("hardness", t("x.atl.f.hardness"), { min: 0, max: 50, step: .1, hint: t("x.atl.f.hardnessHint") })}
      <div class="atl-presets" style="grid-column:1/-1">${[[.6, "dirt"], [1.5, "stone"], [3, "iron_ore"], [5, "iron_block"], [50, "obsidian"]].map(([h, b]) =>
        `<button type="button" class="cust-amt" data-atl="hard" data-arg="${h}">${itemIcon(b)}${fmtNum(h, 1)}</button>`).join("")}</div>
      ${sel("tool", t("x.atl.f.tool"), [...ATL.TOOLS, "any"].map((x) => [x, t(`x.atl.tool.${x}`)]))}
      ${sel("tier", t("x.atl.f.tier"), [["none", t("x.atl.tier.none")], ...tierOpts(ATL.TIERS.filter((x) => x !== "gold"), "tier")], { hint: t("x.atl.f.tierHint") })}
      ${sel("sound", t("x.atl.f.sound"), ATL.SOUNDS.map((x) => [x, t(`x.atl.sound.${x}`)]))}
      ${num("light", t("x.atl.f.light"), { min: 0, max: 15, hint: t("x.atl.f.lightHint") })}
`;
  }
  if (ty === "ore") {
    const items = CUST.list(s).filter((x) => !CUST.placed(x));
    const fam = a.family && a.family.on;
    const opts = [...(fam ? [["family", t("x.rc.familyDrop", { id: esc(a.family.id) })]] : []), ["self", t("x.atl.f.dropSelf")], ...items.map((x) => [x.id, `${CUST.plain(x.name) || x.id} (${x.id})`]), ...(ATL.caps(s).vanillaDrops === false ? [] : ATL.DROPS).map((m) => [`minecraft:${m}`, `${m.replace(/_/g, " ")} (minecraft)`])];
    fields += `<h4 class="atl-sep">${itemIcon("diamond")}${t("x.atl.f.drops")}</h4>
      ${sel("drop", t("x.atl.f.drop"), opts, { wide: true, hint: t("x.atl.f.dropHint") })}
      ${fam && v.drop === "family" ? `${X.f.text("famName", t("x.rc.familyName"), a.family.name, { colors: "mini", mono: true, max: 256 })}${X.f.text("famId", t("x.rc.familyId"), a.family.id, { mono: true, max: 48 })}` : ""}
      ${num("min", t("x.atl.f.min"), { min: 1, max: 64 })}${num("max", t("x.atl.f.max"), { min: 1, max: 64 })}
      ${tog("fortune", t("x.atl.f.fortune"), t("x.atl.f.fortuneHint"))}
      ${ATL.caps(s).oreXp === false ? "" : `${num("xpMin", t("x.atl.f.xpMin"), { min: 0, max: 100 })}${num("xpMax", t("x.atl.f.xpMax"), { min: 0, max: 100 })}`}
      <h4 class="atl-sep">${itemIcon("filled_map")}${t("x.atl.f.gen")}</h4>
      ${ATL.caps(s).oreGen ? `${ATL.caps(s).oreGenRequired ? "" : tog("gen", t("x.atl.f.genOn"), t("x.atl.f.genHint"))}
        ${v.gen ? `${ATL.caps(s).oreWorlds === false ? "" : X.f.text("worlds", t("x.atl.f.worlds"), v.worlds, { max: 200, hint: t("x.atl.f.worldsHint") })}
        ${num("minY", t("x.atl.f.minY"), { min: -64, max: 319 })}${num("maxY", t("x.atl.f.maxY"), { min: -64, max: 320 })}
        ${num("veins", t("x.atl.f.veins"), { min: 1, max: 64, hint: t("x.atl.f.veinsHint") })}${num("size", t("x.atl.f.size"), { min: 1, max: 32, hint: t("x.atl.f.sizeHint") })}` : ""}`
        : `<p class="dim atl-note" style="grid-column:1/-1">${t("x.atl.f.noGen", { plugin: esc(CUST.cfg[id].name) })}</p>`}`;
  }
  if (ty === "furniture") {
    fields = `<div class="x-field wide" ${ATL.caps(s).furnitureSurfaces === false ? "hidden" : ""}><span>${t("x.atl.f.place")}</span><div class="atl-seg multi">
        ${["floor", "wall", "ceiling"].map((k) => `<label class="${v[k] ? "on" : ""}"><input type="checkbox" name="${k}" ${v[k] ? "checked" : ""}>${itemIcon({ floor: "oak_planks", wall: "item_frame", ceiling: "lantern" }[k])}${t(`x.atl.f.${k}`)}</label>`).join("")}</div></div>
      <div class="x-field wide"><span>${t("x.atl.f.hitbox")}</span><span class="atl-xyz">${["w", "h", "d"].map((k) => `<label><em>${t(`x.atl.f.${k}`)}</em><input class="input" type="number" name="${k}" value="${esc(v[k])}" min="0" max="${ATL.caps(s).hitboxMax || 4}" step="1"></label>`).join("<i>×</i>")}</span></div>
      ${tog("solid", t("x.atl.f.solid"), t("x.atl.f.hitboxHint"))}${tog("seat", t("x.atl.f.seat"), t("x.atl.f.seatHint"))}${tog("rotate", t("x.atl.f.rotate"), t("x.atl.f.rotateHint"))}
      ${num("light", t("x.atl.f.light"), { min: 0, max: 15, hint: t("x.atl.f.lightHint") })}
      ${num("scale", t("x.atl.f.scale"), { min: .1, max: 4, step: .05, hint: t("x.atl.f.scaleHint") })}`;
  }
  if (ty === "tool") {
    fields = `${sel("kind", t("x.atl.f.toolKind"), ATL.TOOLS.map((x) => [x, t(`x.atl.tool.${x}`)]))}
      ${sel("tier", t("x.atl.f.toolTier"), tierOpts(ATL.TIERS, "tier"), { hint: t("x.atl.f.toolTierHint") })}
      ${ATL.caps(s).durability === false ? "" : num("durability", t("x.atl.f.durability"), { min: 1, max: 100000, hint: t("x.atl.f.durabilityHint", { n: fmtNum(ATL.DURA[v.tier] || 250) }) })}`;
  }
  if (ty === "weapon") {
    fields = `${sel("kind", t("x.atl.f.weaponKind"), ATL.WEAPONS.map((x) => [x, t(`x.atl.weapon.${x}`)]))}
      ${ATL.tiered(v) ? sel("tier", t("x.atl.f.toolTier"), tierOpts(ATL.TIERS, "tier")) : ""}
      ${ATL.caps(s).durability === false ? "" : num("durability", t("x.atl.f.durability"), { min: 1, max: 100000 })}
      ${ATL.ranged(v) || ATL.caps(s).weaponStats === false ? "" : `${tog("stats", t("x.atl.f.stats"), t("x.atl.f.statsHint"))}
        ${v.stats ? `${num("damage", t("x.atl.f.damage"), { min: 0, max: 2048, step: .5 })}${num("speed", t("x.atl.f.speed"), { min: .1, max: 20, step: .1 })}` : ""}`}`;
  }
  if (ty === "armor") {
    const pals = ATL.caps(s).palettes || [];
    if (ATL.caps(s).armorTextures === false) { // armure faite par recoloration : pas de pièce à choisir, pas d'image portée
      fields = `${sel("tier", t("x.atl.f.armorTier"), tierOpts(ATL.ARMOR_TIERS, "armorTier"), { hint: t("x.atl.f.armorTierHint") })}
        ${sel("palette", t("x.atl.f.palette"), pals, { hint: t("x.atl.f.paletteHint") })}`;
    } else fields = `${sel("slot", t("x.atl.f.slot"), ["head", "chest", "legs", "feet"].map((x) => [x, t(`x.atl.slot.${x}`)]))}
      ${sel("tier", t("x.atl.f.armorTier"), tierOpts(ATL.ARMOR_TIERS, "armorTier"), { hint: t("x.atl.f.armorTierHint") })}
      ${num("durability", t("x.atl.f.durability"), { min: 1, max: 100000 })}
      <div class="atl-slot atl-worn ${a.worn ? "has" : ""}" data-atl="upload" data-arg="worn" data-atl-drop="worn" tabindex="0" role="button" style="grid-column:1/-1">
        <span class="atl-slot-pic wide">${a.worn ? `<img src="${esc(a.worn.img)}" alt="">` : itemIcon("leather_chestplate")}</span>
        <span class="atl-slot-t"><b>${t(v.slot === "legs" ? "x.atl.f.worn2" : "x.atl.f.worn1")}</b><small>${a.worn ? `${a.worn.w}×${a.worn.h} · ${esc(a.worn.name)}` : t("x.atl.f.wornHint")}</small></span>
        <span class="atl-slot-act"><span class="btn">${itemIcon("writable_book", "x-bi")}${t("x.atl.upload")}</span></span></div>`;
  }
  return `${ATL.head("settings", t("x.atl.lead.settings"))}
    <form class="x-form atl-form" data-atl-form>
      ${X.f.text("name", t("x.cust.name"), a.name, { colors: "mini", wide: true, mono: true, max: 256, ph: "<gradient:#e48ef0:#a855f7>Ruby Sword", hint: esc(t("x.cust.nameHint")) })}
      ${X.f.text("id", t("x.cust.newId"), a.id, { ph: "ruby_sword", max: 48, mono: true, hint: t("x.atl.f.idHint", { file: esc(ATL.caps(s).file || "nyxcore.yml") }) })}
      ${X.f.area("lore", t("x.cust.lore"), a.lore, { colors: "mini", rows: 2, mono: true, ph: "<gray>Forged in the deep caves", hint: t("x.cust.loreHint") })}
      <h4 class="atl-sep">${itemIcon(ATL.TYPES[ty])}${t(`x.atl.type.${ty}`)}</h4>
      ${fields}
    </form>
    <details class="atl-yaml-box" ${s.atlYamlOpen ? "open" : ""} data-atl-yaml-toggle><summary>${itemIcon("writable_book")}${t("x.atl.yaml")}</summary>
      <div data-atl-part="yaml">${ATL.yamlView(a)}</div></details>`;
};
ATL.yamlView = function (a) {
  const y = a.yaml;
  if (!y) return X.loading();
  if (y.error) return `<p class="dim">${esc(y.error)}</p>`;
  const hl = (txt) => esc(txt).replace(/^(\s*)(- )?([\w.\-]+):/gm, (m, sp, dash, k) => `${sp}${dash || ""}<b>${k}</b>:`).replace(/(#.*)$/gm, "<i>$1</i>");
  return `<p class="atl-yaml-file">${itemIcon("writable_book")}<span class="mono">${esc(y.file || "")}</span></p>
    <pre class="atl-yaml">${hl(y.yaml || "")}</pre>
    ${(y.files || []).length ? `<ul class="atl-files">${y.files.map((f) => `<li>${itemIcon(/\.png$/.test(f) ? "painting" : /\.json$/.test(f) ? "armor_stand" : "paper")}<span class="mono">${esc(f)}</span></li>`).join("")}</ul>` : ""}
    ${y.reload ? `<p class="dim atl-reload">${itemIcon("repeater")}${t("x.atl.reloadCmd", { cmd: `<span class="mono">/${esc(y.reload)}</span>` })}</p>` : ""}`;
};

/* ---------- aperçu (colonne de droite, toutes les étapes) ---------- */
ATL.previewCard = function (id, s, a) {
  return `<aside class="card atl-side">
    <div class="atl-stage ${a.view}" data-atl-stage="${esc(id)}">
      <div class="atl-stage-c"></div>
      <div class="atl-stage-ui"><button class="vx-b ${a.world ? "on" : ""}" data-atl="world" title="${esc(t("x.atl.view.world"))}">${itemIcon("grass_block")}</button>
        <button class="vx-b" data-atl="spin" title="${esc(t("x.vx.spin"))}">⟲</button></div>
      <div class="atl-stage-empty">${itemIcon("armor_stand")}<span>${t("x.atl.stageEmpty")}</span></div>
      <span class="atl-stage-tag">${a.type ? `${itemIcon(ATL.TYPES[a.type])}${t(`x.atl.type.${a.type}`)}` : a.model ? `${itemIcon(ATL.MODELS[a.model])}${t(`x.atl.model.${a.model}`)}` : ""}</span>
    </div>
    <div class="atl-under" data-atl-part="under">${ATL.under(id, s, a)}</div>
  </aside>`;
};
/** Sous la scène : la case d'inventaire, la barre d'objets et l'infobulle du jeu. */
ATL.under = function (id, s, a) {
  const pic = ATL.guiPic(a);
  const name = a.name || (a.tex.layer0 && ATL.pretty(a.tex.layer0.name)) || t("x.atl.unnamed");
  const lore = CUST.loreOf(a.lore);
  return `<div class="atl-inv">
      <div class="atl-bigslot" style="--r:var(--dg-ether)">${pic}</div>
      <div class="atl-hotbar">${Array.from({ length: 9 }, (_, i) => `<span class="${i === 0 ? "sel" : ""}">${i === 0 ? pic : ""}</span>`).join("")}</div>
    </div>
    ${CUST.tip(s, name, lore)}
    <div class="atl-sum">${[
      a.model && [t("x.atl.step.model"), t(`x.atl.model.${a.model}`)],
      a.type && [t("x.atl.step.type"), t(`x.atl.type.${a.type}`)],
      a.id && [t("x.cust.newId"), `<span class="mono">${esc(ATL.fullId(id, s, a))}</span>`],
    ].filter(Boolean).map(([k, v]) => `<span><small>${k}</small>${v}</span>`).join("")}</div>`;
};
ATL.fullId = (id, s, a) => (CUST.cfg[id].group === "ns" ? `${ATL.caps(s).ns || "nyxcore"}:${a.id}` : a.id);
/** L'icône d'inventaire : la texture à plat (objets), sinon le rendu de la scène (blocs, modèles). */
ATL.guiPic = function (a) {
  if ((a.model === "flat" || a.model === "handheld") && a.tex.layer0) return `<img class="x-img" src="${esc(a.tex.layer0.img)}" alt="">`;
  if (a.gui) return `<img class="x-img atl-gui" src="${esc(a.gui)}" alt="">`;
  return itemIcon(a.model ? ATL.MODELS[a.model] : "barrier");
};

/* ---------- après la création ---------- */
ATL.doneView = function (id, s, a) {
  const d = a.done, cfg = CUST.cfg[id];
  return `<div class="atl atl-done" data-atl-page="${esc(id)}">
    <section class="card atl-win">
      <div class="atl-win-art"><div class="x-detail-glow"></div>${ATL.guiPic(a)}</div>
      <h2>${t("x.atl.done.title")}</h2>
      <p class="atl-win-sub">${X.tag(`${itemIcon(ATL.TYPES[a.type])}${t(`x.atl.type.${a.type}`)}`, "ether")} ${t("x.atl.done.sub", { plugin: esc(cfg.name) })}</p>
      ${CUST.tip(s, a.name, CUST.loreOf(a.lore))}
      <div class="x-stats">${X.stat(t("x.cust.newId"), `<button class="cust-id" data-atl="copy" data-arg="${esc(d.id)}">${esc(d.id)}</button>`, "name_tag")}
        ${X.stat(t("x.cust.file"), `<span class="mono">${esc(d.file || "")}</span>`, "writable_book")}
        ${X.stat(t("x.atl.done.files"), fmtNum((d.files || []).length), "painting")}
        ${X.stat(t("x.atl.done.reload"), d.reload ? `<span class="mono">/${esc(d.reload)}</span>` : "—", "repeater")}</div>
      ${d.family ? `<p class="atl-win-fam"><img src="${esc(d.familyImg)}" alt="">${t("x.atl.done.family", { id: `<span class="mono">${esc(d.family)}</span>` })}</p>` : ""}
      <p class="dim atl-win-hint">${t(cfg.group === "ns" ? "x.atl.done.hintIa" : "x.atl.done.hint")}</p>
      <div class="x-detail-act">
        <button class="btn primary" data-atl="give">${itemIcon("chest_minecart", "x-bi")}${t("x.atl.done.give")}</button>
        <button class="btn" data-atl="see">${itemIcon("spyglass", "x-bi")}${t("x.atl.done.see")}</button>
        <button class="btn ghost" data-atl="again">${itemIcon("smithing_table", "x-bi")}${t("x.atl.done.again")}</button>
      </div>
    </section></div>`;
};

/* ====================================================================== données et actions */
/** Appels au plugin ; en maquette (sans plugin), les réponses de démonstration d'ATL.demo. */
ATL.get = (id, path, q) => (api.mode === "live" ? X.get(id, path, q) : ATL.demo(id, "GET", path, q || {}));
ATL.post = (id, path, body) => (api.mode === "live" ? X.post(id, path, body) : ATL.demo(id, "POST", path, body || {}));
ATL.load = async function (id, s) {
  if (!s.atlCaps) s.atlCaps = await ATL.get(id, "wizard");
  if (!s.tex) X.get(id, "textures").then((x) => { s.tex = x || []; ATL.swapTex(id, s); }).catch(() => { s.tex = []; ATL.swapTex(id, s); });
};
ATL.swapTex = (id, s) => { if (ATL.here(id)) { const a = ATL.of(s); X.swap("texgrid", ""); const box = document.querySelector('[data-atl-part="texgrid"]'); if (box) box.innerHTML = s.tex ? ATL.texGrid(s, a, s.atlTexQ || "") : X.loading(); } };
ATL.here = (id) => X.cur().id === id && X.cur().tab === "create";
ATL.part = (name, html) => { const b = document.querySelector(`[data-atl-part="${name}"]`); if (b) { b.innerHTML = html; paintHeads(b); } };
/** Redessine ce qui dépend des réglages sans toucher au formulaire (le curseur reste où il est). */
ATL.soft = function (id, s) {
  const a = ATL.of(s);
  ATL.part("under", ATL.under(id, s, a));
  ATL.part("why", ATL.ok(a, ATL.STEPS[a.step], s) ? "" : `${itemIcon("barrier")}${ATL.why(a, s)}`);
  const go = document.querySelector(".atl-go");
  if (go) go.disabled = !ATL.ok(a, ATL.STEPS[a.step], s);
  ATL.draw(id, s);
  if (ATL.STEPS[a.step] === "settings") ATL.yamlSoon(id, s);
};
ATL.go = function (id, s, step) {
  const a = ATL.of(s);
  a.step = Math.max(0, Math.min(ATL.STEPS.length - 1, step));
  a.max = Math.max(a.max, a.step);
  if (ATL.STEPS[a.step] === "type" && !a.type) { const al = ATL.allowed(a, s); if (al.length) ATL.setType(a, al[0]); }
  if (ATL.STEPS[a.step] === "settings") { a.yaml = null; ATL.yamlSoon(id, s, 10); }
  X.render();
  const top = document.querySelector(".atl-steps");
  if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ behavior: "smooth", block: "start" });
};
ATL.setType = function (a, k) {
  if (a.type === k) return;
  a.type = k; a.set = ATL.defaults(k, a);
  if (k === "ore" && a.family && a.family.on) a.set.drop = "family";
  if (!a.name && a.tex.layer0) a.name = ATL.pretty(a.tex.layer0.name);
  if (!a.name && a.jsonName) a.name = ATL.pretty(a.jsonName);
  if (!a.name && a.modelKey) a.name = ATL.pretty(a.modelKey.split("/").pop());
  if (!a.idEdited) a.id = ATL.slug(a.name);
};
/** Ce qu'on envoie au plugin. */
ATL.body = function (a, dry) {
  const tex = {};
  for (const [k, , vars] of ATL.slots(a)) {
    const x = a.tex[k];
    if (!x || (a.model === "custom" && a.src === "pack" && !x.up)) continue;
    for (const v of vars) tex[v] = x.up ? { png: x.img } : { key: x.key };
  }
  const changed = Object.keys(tex).length > 0;
  let set = a.type === "ore" && a.set.drop === "family" && a.family ? { ...a.set, drop: ATL.familyFull } : a.set;
  if (a.type === "ore" && a.caps && a.caps.oreGenRequired) set = { ...set, gen: true };
  if (a.type === "armor" && a.caps && a.caps.armorTextures === false) { set = { tier: set.tier, palette: set.palette || (a.caps.palettes || [])[0] }; for (const k of Object.keys(tex)) delete tex[k]; }
  return {
    id: a.id, name: a.name.trim(), lore: CUST.loreOf(a.lore), model: a.model, cube: a.cube, type: a.type, set, tex, dry: !!dry,
    ...(a.model === "custom" ? a.src === "pack" && !changed ? { modelKey: a.modelKey } : { modelJson: ATL.withDisplay(a.src === "pack" ? a.data.json : a.json) } : {}),
    ...(a.type === "armor" && a.worn ? { worn: { png: a.worn.img } } : {}),
  };
};
/** Un modèle sans réglage d'affichage (fréquent à la sortie de Blockbench) est énorme en main et au sol. On complète les vues
    absentes, sans toucher à celles du fichier, avec les valeurs d'un bloc du jeu réduites à sa taille : les mêmes que les meubles
    livrés avec NyxPack. Jamais « fixed » ni « head » : selon le plugin, le meuble posé s'affiche par l'une de ces vues. */
ATL.withDisplay = function (json) {
  if (!json || !Array.isArray(json.elements) || !json.elements.length) return json;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const e of json.elements) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], e.from[i], e.to[i]); hi[i] = Math.max(hi[i], e.from[i], e.to[i]); }
  const [dx, dy, dz] = [0, 1, 2].map((n) => hi[n] - lo[n]), c = [0, 1, 2].map((n) => (lo[n] + hi[n]) / 2 - 8), r = (v) => Math.round(v * 1e4) / 1e4;
  const deg = Math.PI / 180, k = 16 / Math.max(16, dx, dy, dz);
  // inventaire : ce qui compte est la place à l'écran sous l'angle de vue (30°, 225°), un bloc plein servant de référence
  const across = (dx + dz) * Math.SQRT1_2, tall = across / 2 + dy * Math.cos(30 * deg), kGui = Math.min(1, 32 * Math.SQRT1_2 / across, (16 * Math.SQRT1_2 + 16 * Math.cos(30 * deg)) / tall);
  const view = (rotation, up, size, fit) => {
    const s = size * fit, ax = rotation[0] * deg, ay = rotation[1] * deg; // recentrer le modèle dans le repère tourné
    const x = c[0] * Math.cos(ay) + c[2] * Math.sin(ay), z = -c[0] * Math.sin(ay) + c[2] * Math.cos(ay);
    return { rotation, translation: [r(-s * x), r(up - s * (c[1] * Math.cos(ax) - z * Math.sin(ax))), r(-s * (c[1] * Math.sin(ax) + z * Math.cos(ax)))], scale: [r(s), r(s), r(s)] };
  };
  const add = { gui: view([30, 225, 0], 0, .625, kGui), ground: view([0, 0, 0], 3, .25, k), thirdperson_righthand: view([75, 45, 0], 2.5, .375, k), firstperson_righthand: view([0, 45, 0], 0, .4, k) };
  return { ...json, display: { ...add, ...(json.display || {}) } };
};
ATL.yamlSoon = function (id, s, ms = 450) {
  clearTimeout(ATL.timer);
  ATL.timer = setTimeout(async () => {
    const a = ATL.of(s);
    if (!ATL.here(id) || ATL.STEPS[a.step] !== "settings") return;
    if (ATL.invalid(a, s) && !a.id) { a.yaml = { error: ATL.invalid(a, s) }; ATL.part("yaml", ATL.yamlView(a)); return; }
    if (a.family) ATL.familyFull = ATL.fullId(id, s, { id: a.family.id });
    try { a.yaml = await ATL.post(id, "wizard/create", ATL.body(a, true)); } catch (er) { a.yaml = { error: X.errText(id, er) }; }
    ATL.part("yaml", ATL.yamlView(a));
  }, ms);
};

/* ---------- fichiers déposés ---------- */
ATL.readPng = (file) => new Promise((ok, ko) => {
  if (!file || !/png$/i.test(file.type || file.name)) { ko(new Error("png")); return; }
  if (file.size > 256 * 1024) { ko(new Error("big")); return; }
  const r = new FileReader();
  r.onload = async () => {
    const img = await blockImg(r.result);
    if (!img) { ko(new Error("png")); return; }
    if (img.width > 512 || img.height > 4096 || img.width < 1) { ko(new Error("big")); return; }
    const cv = document.createElement("canvas"); cv.width = img.width; cv.height = Math.min(img.height, img.width);
    const cx = cv.getContext("2d"); cx.drawImage(img, 0, 0);
    const px = cx.getImageData(0, 0, cv.width, cv.height).data;
    let clear = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] < 250) clear++;
    ok({ img: r.result, w: img.width, h: img.height, name: file.name.replace(/\.png$/i, ""), up: true, opaque: clear === 0, alpha: clear > 0 });
  };
  r.onerror = () => ko(new Error("png"));
  r.readAsDataURL(file);
});
ATL.readModel = (file) => new Promise((ok, ko) => {
  if (!file || !/\.json$/i.test(file.name)) { ko(new Error("model")); return; }
  if (file.size > 512 * 1024) { ko(new Error("big")); return; }
  const r = new FileReader();
  r.onload = () => {
    try {
      const j = JSON.parse(r.result);
      if (!j || typeof j !== "object" || !Array.isArray(j.elements) || !j.elements.length) throw new Error("model");
      ok({ json: j, name: file.name.replace(/\.json$/i, "") });
    } catch { ko(new Error("model")); }
  };
  r.onerror = () => ko(new Error("model"));
  r.readAsText(file);
});
ATL.ask = (accept) => new Promise((ok) => {
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = accept;
  inp.onchange = () => ok(inp.files[0] || null); inp.click();
});
ATL.upErr = (er) => toast(t(`x.atl.err.${er.message === "big" ? "big" : er.message === "model" ? "model" : "png"}`), true);
/** Une image déposée ou choisie pour une case (ou « worn », la texture portée de l'armure). */
ATL.putPng = async function (id, s, slot, file) {
  const a = ATL.of(s);
  let x;
  try { x = await ATL.readPng(file); } catch (er) { ATL.upErr(er); return; }
  if (slot === "worn") {
    if (x.w !== x.h * 2) { toast(t("x.atl.err.worn"), true); return; }
    a.worn = x; X.render(); return;
  }
  a.tex[slot] = x;
  if (!a.name && !["top", "bottom", "particle"].includes(slot)) a.name = ATL.pretty(x.name.replace(/_(side|top|bottom|all)$/, ""));
  const next = ATL.slots(a).find(([k]) => !a.tex[k]);
  if (next) a.slot = next[0];
  X.render();
};
ATL.putModel = async function (id, s, file) {
  const a = ATL.of(s);
  let m;
  try { m = await ATL.readModel(file); } catch (er) { ATL.upErr(er); return; }
  a.json = m.json; a.jsonName = m.name; a.tex = {}; a.slot = null; a.gui = null;
  if (!a.name) a.name = ATL.pretty(m.name);
  X.render();
};

ATL.act = {
  step: (id, s, arg) => { if (Number(arg) <= ATL.of(s).max) ATL.go(id, s, Number(arg)); },
  next: (id, s) => { const a = ATL.of(s); if (ATL.ok(a, ATL.STEPS[a.step], s)) ATL.go(id, s, a.step + 1); },
  back: (id, s) => ATL.go(id, s, ATL.of(s).step - 1),
  model: (id, s, arg) => {
    const a = ATL.of(s);
    if (a.model === arg) return;
    a.model = arg; a.tex = {}; a.slot = null; a.gui = null; a.type = null; a.set = {};
    a.max = 0;
    if (arg === "custom" && (a.src === "pack" || ATL.caps(s).modelUpload === false) && !s.atlModels) ATL.act.src(id, s, "pack");
    X.render();
  },
  cube: (id, s, arg) => { const a = ATL.of(s); a.cube = arg; const keep = a.tex.all || a.tex.side; a.tex = arg === "all" ? (keep ? { all: keep } : {}) : (keep ? { side: keep } : {}); a.gui = null; X.render(); },
  src: async (id, s, arg) => {
    const a = ATL.of(s);
    a.src = arg; a.tex = {}; a.gui = null;
    X.render();
    if (arg === "pack" && !s.atlModels) { try { s.atlModels = await ATL.get(id, "models") || []; } catch (er) { s.atlModels = []; X.fail(id, er); } if (ATL.here(id)) X.render(); }
  },
  "pick-model": async (id, s, arg) => {
    const a = ATL.of(s);
    a.modelKey = arg; a.data = null; a.tex = {}; a.gui = null;
    X.render();
    try {
      const d = await ATL.get(id, "model", { key: arg });
      if (a.modelKey !== arg) return;
      a.data = d;
      for (const [k, , , path] of ATL.slots(a)) { const img = (d.textures || {})[k] || ATL.vanillaTex(path); if (img) a.tex[k] = { key: path, img, name: path, w: 0, h: 0 }; }
      if (!a.name) a.name = ATL.pretty(arg.split("/").pop());
    } catch (er) { X.fail(id, er); a.modelKey = null; }
    if (ATL.here(id)) X.render();
  },
  "upload-model": async (id, s) => { const f = await ATL.ask(".json,application/json"); if (f) ATL.putModel(id, s, f); },
  slot: (id, s, arg) => { ATL.of(s).slot = arg; X.render(); },
  upload: async (id, s, arg) => { const f = await ATL.ask("image/png"); if (f) ATL.putPng(id, s, arg, f); },
  clear: (id, s, arg) => { const a = ATL.of(s); delete a.tex[arg]; a.slot = arg; a.gui = null; X.render(); },
  "pick-tex": (id, s, arg) => {
    const a = ATL.of(s), x = (s.tex || []).find((y) => y.key === arg);
    if (!x || !a.slot) return;
    a.tex[a.slot] = { key: x.key, img: x.img, w: x.w, h: x.h, name: x.key.split("/").pop() };
    if (!a.name && !["top", "bottom", "particle"].includes(a.slot)) a.name = ATL.pretty(x.key.split("/").pop());
    const next = ATL.slots(a).find(([k]) => !a.tex[k]);
    if (next) a.slot = next[0];
    a.gui = null; X.render();
  },
  type: (id, s, arg) => { const a = ATL.of(s); ATL.setType(a, arg); X.render(); },
  view: (id, s, arg) => { ATL.of(s).view = arg; X.render(); },
  world: (id, s) => { const a = ATL.of(s); a.world = !a.world; document.querySelectorAll('[data-atl="world"]').forEach((b) => b.classList.toggle("on", a.world)); ATL.draw(id, s); },
  spin: (id) => { const v = ATL.views.get(id); if (v) { v.spin = !v.spin; ATL.loop(v); } },
  hard: (id, s, arg) => { const a = ATL.of(s); a.set.hardness = Number(arg); const f = document.querySelector('.atl-form [name="hardness"]'); if (f) f.value = arg; ATL.soft(id, s); },
  copy: (id, s, arg) => CUST.copy(arg),
  /** Recolorer la texture d'une case (x/recolor.js) : le résultat devient un PNG envoyé avec l'objet. */
  recolor: async (id, s, arg) => {
    const a = ATL.of(s), x = a.tex[arg];
    if (!x) return;
    const slots = ATL.slots(a), label = (slots.find(([k]) => k === arg) || [, arg])[1];
    const out = await RC.open({ img: x.img, title: slots.length > 1 || !a.name ? label : CUST.plain(a.name) });
    if (!out) return;
    const im = await blockImg(out);
    a.tex[arg] = { img: out, up: true, w: im ? im.width : x.w, h: im ? im.height : x.h, name: `${String(x.name || "texture").replace(/_recolor$/, "")}_recolor`, opaque: x.opaque, alpha: x.alpha };
    a.gui = null; a.recolored = true;
    if (a.family && a.family.on && !a.family.manual && RC.last) a.family.img = await RC.auto(a.family.src.img, RC.last);
    X.render();
  },
  "family-toggle": (id, s) => { const a = ATL.of(s); if (!a.family) return; a.family.on = !a.family.on; if (a.type === "ore") a.set.drop = a.family.on ? "family" : "self"; X.render(); },
  "family-recolor": async (id, s) => {
    const a = ATL.of(s); if (!a.family) return;
    const out = await RC.open({ img: a.family.src.img, title: CUST.plain(a.family.src.name) || a.family.src.id });
    if (out) { a.family.img = out; a.family.manual = true; X.render(); }
  },
  create: async (id, s, arg, el) => {
    const a = ATL.of(s);
    if (!ATL.ok(a, "settings", s)) return;
    el.disabled = true; el.classList.add("busy");
    try {
      let famOut = null;
      if (a.type === "ore" && a.set.drop === "family" && a.family && a.family.on) {
        const g = a.family.src, gm = String(g.material || "");
        famOut = await ATL.post(id, "wizard/create", { id: a.family.id, name: a.family.name.trim(), lore: g.lore || [], model: /sword|_axe|pickaxe|shovel|_hoe|trident|mace|bow|rod/.test(gm) ? "handheld" : "flat",
          type: "item", tex: { layer0: { png: a.family.img } }, set: { stack: 64, glint: false }, dry: false });
        ATL.familyFull = (famOut && famOut.id) || ATL.fullId(id, s, { id: a.family.id });
        const madeGem = { id: ATL.familyFull, name: a.family.name, lore: g.lore || [], material: (famOut && famOut.material) || "paper", kind: "item", mechanics: [],
          file: famOut && famOut.file, img: a.family.img, render: false, editable: true };
        s.data.items = [...CUST.list(s), madeGem]; CUST.note(s, "add", madeGem);
      }
      const out = await ATL.post(id, "wizard/create", ATL.body(a, false));
      const full = (out && out.id) || ATL.fullId(id, s, a);
      a.done = { id: full, file: out && out.file, files: [...((famOut && famOut.files) || []), ...((out && out.files) || [])], reload: out && out.reload, family: famOut ? ATL.familyFull : null, familyImg: famOut ? a.family.img : null };
      const made = { id: full, name: a.name, lore: CUST.loreOf(a.lore), material: (out && out.material) || "paper", kind: a.type === "furniture" ? "furniture" : ATL.isPlaced(a) ? "block" : "item",
        mechanics: [], file: a.done.file, img: (a.tex.layer0 && a.tex.layer0.img) || a.gui || null, render: !a.tex.layer0, editable: true };
      s.data.items = [...CUST.list(s), made]; CUST.note(s, "add", made);
      toast(t("x.cust.created", { id: full }));
      X.render(); CUST.later(id);
      ATL.cheer();
    } catch (er) { CUST.fail(id, er); el.disabled = false; el.classList.remove("busy"); }
  },
  give: (id, s) => { const a = ATL.of(s); const it = CUST.list(s).find((x) => x.id === a.done.id); if (it) CUST.give(id, s, it); },
  see: (id, s) => {
    const a = ATL.of(s), placed = ATL.isPlaced(a);
    if (placed) s.selB = a.done.id; else s.selI = a.done.id;
    s.q = ""; s.atl = null;
    location.hash = X.href(id, placed ? "blocks" : "items");
  },
  again: (id, s) => { s.atl = null; X.render(); },
};

/** Petite fête quand l'objet est créé : des éclats d'éther qui montent autour de l'icône. */
ATL.cheer = function () {
  const art = document.querySelector(".atl-win-art");
  if (!art) return;
  for (let i = 0; i < 18; i++) {
    const p = document.createElement("i");
    p.className = "atl-spark";
    p.style.cssText = `--x:${Math.round((Math.random() - .5) * 220)}px;--y:${Math.round(-60 - Math.random() * 120)}px;--d:${(.7 + Math.random() * .8).toFixed(2)}s;--s:${(.6 + Math.random()).toFixed(2)}`;
    art.appendChild(p);
    setTimeout(() => p.remove(), 1800);
  }
};

/* ---------- événements (délégués, seulement dans l'Atelier) ---------- */
document.addEventListener("click", async (e) => {
  const el = e.target.closest && e.target.closest("[data-atl]");
  if (!el || el.disabled || !el.closest(".atl")) return;
  const page = el.closest("[data-atl-page]").dataset.atlPage, s = X.st[page];
  const fn = ATL.act[el.dataset.atl];
  if (!fn || !s) return;
  e.preventDefault(); e.stopPropagation();
  try { await fn(page, s, el.dataset.arg, el); } catch (er) { CUST.fail(page, er); }
});
document.addEventListener("keydown", (e) => {
  const el = e.target.closest && e.target.closest('.atl [role="button"][data-atl]');
  if (el && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); el.click(); }
});
for (const type of ["input", "change"]) {
  document.addEventListener(type, (e) => {
    const root = e.target.closest && e.target.closest(".atl");
    if (!root) return;
    const page = root.dataset.atlPage, s = X.st[page], a = ATL.of(s);
    if (e.target.matches('[data-atl-in="texq"]')) { s.atlTexQ = e.target.value.trim().toLowerCase(); ATL.part("texgrid", ATL.texGrid(s, a, s.atlTexQ)); return; }
    const form = e.target.closest("[data-atl-form]");
    if (!form) return;
    const v = X.vals(form);
    const before = { ...a.set };
    a.name = v.name || ""; a.lore = (form.querySelector('[name="lore"]') || {}).value || "";
    if (a.family && "famName" in v) { a.family.name = v.famName || ""; a.family.id = String(v.famId || "").toLowerCase(); }
    if (e.target.name === "id") { a.id = v.id.toLowerCase(); a.idEdited = !!v.id; }
    else if (!a.idEdited) { a.id = ATL.slug(a.name); const f = form.querySelector('[name="id"]'); if (f) f.value = a.id; }
    for (const k of Object.keys(a.set)) if (k in v) a.set[k] = typeof before[k] === "number" ? (v[k] == null ? NaN : Number(v[k])) : v[k];
    // une arme ou une armure change de sorte ou de niveau : les valeurs du jeu suivent ; certaines listes changent les champs
    let redraw = false;
    if (a.type === "weapon" && (before.kind !== a.set.kind || before.tier !== a.set.tier)) { a.set = ATL.weaponStats(a.set); redraw = true; }
    if (a.type === "tool" && before.tier !== a.set.tier) { a.set.durability = ATL.DURA[a.set.tier]; redraw = true; }
    if (a.type === "armor" && (before.tier !== a.set.tier || before.slot !== a.set.slot)) { a.set.durability = ATL.ARMOR_DURA[a.set.tier] * ATL.ARMOR_SLOT_DURA[a.set.slot]; redraw = true; }
    if ((a.type === "weapon" && before.stats !== a.set.stats) || (a.type === "ore" && (before.gen !== a.set.gen || before.drop !== a.set.drop))) redraw = true;
    if (a.type === "furniture") form.querySelectorAll(".atl-seg.multi label").forEach((l) => l.classList.toggle("on", l.querySelector("input").checked));
    if (redraw && type === "change") { X.render(); return; }
    ATL.soft(page, s);
  });
}
// Entrée dans un champ des réglages : pas d'envoi du formulaire (la CSP du panneau interdit les gestionnaires en ligne)
document.addEventListener("submit", (e) => { if (e.target.matches && e.target.matches("[data-atl-form]")) e.preventDefault(); }, true);
document.addEventListener("toggle", (e) => { if (e.target.matches && e.target.matches("[data-atl-yaml-toggle]")) { const p = e.target.closest("[data-atl-page]"); if (p) X.st[p.dataset.atlPage].atlYamlOpen = e.target.open; } }, true);
/* glisser-déposer : sur une case de texture, la zone du modèle, ou n'importe où dans l'étape (case active) */
document.addEventListener("dragover", (e) => {
  const root = e.target.closest && e.target.closest(".atl");
  if (!root || !e.dataTransfer || ![...e.dataTransfer.types].includes("Files")) return;
  e.preventDefault();
  document.querySelectorAll(".atl .drag").forEach((x) => x.classList.remove("drag"));
  const z = e.target.closest("[data-atl-drop]");
  if (z) z.classList.add("drag");
});
document.addEventListener("dragleave", (e) => { const z = e.target.closest && e.target.closest("[data-atl-drop]"); if (z && !z.contains(e.relatedTarget)) z.classList.remove("drag"); });
document.addEventListener("drop", (e) => {
  const root = e.target.closest && e.target.closest(".atl");
  if (!root || !e.dataTransfer || !e.dataTransfer.files.length) return;
  e.preventDefault();
  document.querySelectorAll(".atl .drag").forEach((x) => x.classList.remove("drag"));
  const page = root.dataset.atlPage, s = X.st[page], a = ATL.of(s), f = e.dataTransfer.files[0];
  const z = e.target.closest("[data-atl-drop]"), where = z ? z.dataset.atlDrop : null;
  if (/\.json$/i.test(f.name)) { if (a.model === "custom") { a.src = "file"; ATL.putModel(page, s, f); } return; }
  const slot = where && where !== "model" ? where : a.slot || (ATL.slots(a)[0] || [])[0];
  if (slot) ATL.putPng(page, s, slot, f);
});

/* ====================================================================== aperçu 3D */
ATL.three = async () => VX.three || (VX.three = await import("../vendor/three-0.156.1.module.min.js"));
ATL.texture = (T, img) => {
  const m = new T.Texture(img);
  m.magFilter = T.NearestFilter; m.minFilter = T.NearestFilter; m.generateMipmaps = false; m.colorSpace = T.SRGBColorSpace; m.needsUpdate = true;
  return m;
};
/** Objet plat en volume, comme en main dans le jeu : faces avant et arrière, et un bord d'un pixel autour de chaque pixel opaque. */
ATL.sprite = async function (T, src) {
  const img = await blockImg(src);
  if (!img) return null;
  const w = img.width, fh = Math.min(img.height, img.width), H = img.height;
  const cv = document.createElement("canvas"); cv.width = w; cv.height = fh;
  const cx = cv.getContext("2d"); cx.drawImage(img, 0, 0);
  const d = cx.getImageData(0, 0, w, fh).data;
  const op = (x, y) => x >= 0 && y >= 0 && x < w && y < fh && d[(y * w + x) * 4 + 3] > 24;
  const S = 16 / w, z0 = 7.5, z1 = 8.5, vb = 1 - fh / H;
  const pos = [], uv = [];
  const quad = (p, q) => { for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...p[k]); uv.push(...(Array.isArray(q[0]) ? q[k] : q)); } };
  quad([[0, 0, z1], [16, 0, z1], [16, 16, z1], [0, 16, z1]], [[0, vb], [1, vb], [1, 1], [0, 1]]);
  quad([[16, 0, z0], [0, 0, z0], [0, 16, z0], [16, 16, z0]], [[1, vb], [0, vb], [0, 1], [1, 1]]);
  for (let y = 0; y < fh; y++) {
    for (let x = 0; x < w; x++) {
      if (!op(x, y)) continue;
      const X0 = x * S, X1 = (x + 1) * S, Y1 = 16 - y * S, Y0 = 16 - (y + 1) * S, c = [(x + .5) / w, 1 - (y + .5) / H];
      if (!op(x - 1, y)) quad([[X0, Y0, z0], [X0, Y0, z1], [X0, Y1, z1], [X0, Y1, z0]], c);
      if (!op(x + 1, y)) quad([[X1, Y0, z1], [X1, Y0, z0], [X1, Y1, z0], [X1, Y1, z1]], c);
      if (!op(x, y - 1)) quad([[X0, Y1, z1], [X1, Y1, z1], [X1, Y1, z0], [X0, Y1, z0]], c);
      if (!op(x, y + 1)) quad([[X0, Y0, z0], [X1, Y0, z0], [X1, Y0, z1], [X0, Y0, z1]], c);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const mesh = new T.Mesh(g, new T.MeshLambertMaterial({ map: ATL.texture(T, img), alphaTest: .5, side: T.DoubleSide }));
  mesh.castShadow = true;
  mesh.position.set(-8, 0, -8); // centré comme les blocs et les modèles (ATL.build)
  const root = new T.Group(); root.add(mesh);
  return root;
};
/** Coordonnées de texture par défaut d'une face (modèles Java sans « uv »). */
ATL.autoUv = (dir, a, b) => ({
  north: [16 - b[0], 16 - b[1], 16 - a[0], 16 - a[1]], south: [a[0], 16 - b[1], b[0], 16 - a[1]], west: [a[2], 16 - b[1], b[2], 16 - a[1]],
  east: [16 - b[2], 16 - b[1], 16 - a[2], 16 - a[1]], up: [a[0], a[2], b[0], b[2]], down: [a[0], 16 - b[2], b[0], 16 - a[2]] }[dir]);
/** Modèle Java (éléments, textures par variable) → la forme lue par m3Build (x/model3d.js). */
ATL.toM3 = function (json, images) {
  const vars = json.textures || {};
  const res = (ref) => { let k = String(ref || "").replace(/^#/, ""); for (let i = 0; i < 8; i++) { const v = vars[k]; if (typeof v === "string" && v.startsWith("#")) k = v.slice(1); else break; } return k; };
  const textures = Object.entries(images).map(([k, src]) => ({ uuid: k, source: src, uv_width: 16, uv_height: 16 }));
  const elements = (json.elements || []).slice(0, 2000).map((e, i) => {
    const r = e.rotation, rot = [0, 0, 0];
    if (r && r.axis) rot[{ x: 0, y: 1, z: 2 }[r.axis]] = Number(r.angle) || 0;
    const faces = {};
    for (const [dir, f] of Object.entries(e.faces || {})) {
      if (!f) continue;
      faces[dir] = { uv: Array.isArray(f.uv) && f.uv.length === 4 ? f.uv : ATL.autoUv(dir, e.from, e.to), texture: res(f.texture), rotation: f.rotation || 0 };
    }
    return { uuid: `e${i}`, from: e.from, to: e.to, origin: r && r.origin ? r.origin : [8, 8, 8], rotation: r ? rot : null, faces };
  });
  return { resolution: { width: 16, height: 16 }, textures, elements };
};
/** Le cube d'un bloc : une texture partout, ou dessus / côté / dessous. */
ATL.cubeJson = (a) => {
  const f = (k) => ({ texture: `#${k}` });
  const top = a.cube === "all" ? "all" : "top", side = a.cube === "all" ? "all" : "side", bot = a.cube === "all" ? "all" : "bottom";
  return { textures: {}, elements: [{ from: [0, 0, 0], to: [16, 16, 16], faces: { up: f(top), down: f(bot), north: f(side), south: f(side), east: f(side), west: f(side) } }] };
};
/** Le modèle de l'état courant (groupe Three centré sur l'origine, unités : pixels), ou null. */
ATL.build = async function (T, a) {
  if (a.model === "flat" || a.model === "handheld") return a.tex.layer0 ? ATL.sprite(T, a.tex.layer0.img) : null;
  let json, images = {};
  if (a.model === "cube") {
    json = ATL.cubeJson(a);
    for (const k of ["all", "top", "side", "bottom"]) if (a.tex[k]) images[k] = a.tex[k].img;
    if (!Object.keys(images).length) return null;
  } else if (a.model === "custom") {
    json = a.src === "pack" ? a.data && a.data.json : a.json;
    if (!json) return null;
    const vars = json.textures || {};
    for (const [k, , ks] of ATL.slots(a)) if (a.tex[k]) for (const v of ks) images[v] = a.tex[k].img;
    for (const k of Object.keys(vars)) if (!images[k] && a.src === "pack" && a.data.textures && a.data.textures[k]) images[k] = a.data.textures[k];
  } else return null;
  const m = await m3Build(T, ATL.toM3(json, images));
  const g = new T.Group(); m.root.position.set(-8, 0, -8); g.add(m.root);
  return g;
};
/** Rotation « gui » du modèle (vue d'inventaire). */
ATL.guiRot = (a) => {
  const json = a.model === "custom" ? (a.src === "pack" ? a.data && a.data.json : a.json) : null;
  const r = json && json.display && json.display.gui && json.display.gui.rotation;
  return Array.isArray(r) && r.length === 3 ? r : [30, 225, 0];
};
/** Blocs du jeu autour (vue « dans le monde ») : textures du jeu servies par le plugin, sinon rien. */
ATL.ctxBlocks = async function (T, a) {
  const g = new T.Group();
  const cube = async (name, x, y, z) => {
    const url = typeof blockUrl === "function" ? blockUrl(name) : null;
    const img = url ? await blockImg(url) : null;
    if (!img) return;
    const mat = new T.MeshLambertMaterial({ map: ATL.texture(T, img) });
    const m = new T.Mesh(new T.BoxGeometry(16, 16, 16), mat);
    m.position.set(x * 16, y * 16 + 8, z * 16); m.receiveShadow = true; m.castShadow = true; g.add(m);
  };
  const v = a.set || {};
  const jobs = [];
  if (a.type === "furniture" && v.wall && !v.floor) for (let x = -1; x <= 1; x++) for (let y = 0; y <= 2; y++) jobs.push(cube("oak_planks", x, y - 1, -1));
  else if (a.type === "furniture" && v.ceiling && !v.floor) for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) jobs.push(cube("oak_planks", x, Math.max(1, Math.ceil(v.h || 1)), z));
  else {
    const floor = a.type === "furniture" ? "oak_planks" : ["block", "ore"].includes(a.type) || a.model === "cube" ? "stone" : "moss_block";
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) jobs.push(cube(a.type === "ore" && (x + z) % 2 ? "deepslate" : floor, x, -1, z));
    if (a.type === "ore") { jobs.push(cube("stone", -1, 0, 0)); jobs.push(cube("stone", 0, 0, -1)); jobs.push(cube("deepslate", -1, 0, -1)); }
  }
  await Promise.all(jobs);
  return g;
};
ATL.sig = (a) => JSON.stringify([a.model, a.cube, a.src, a.modelKey, a.json && a.jsonName, Object.entries(a.tex).map(([k, x]) => [k, x.img.length, x.img.slice(-24)]), !!a.data]);
ATL.ctxSig = (a) => JSON.stringify([a.world, a.type, a.model, a.set.floor, a.set.wall, a.set.ceiling, a.set.h]);

ATL.after = function (id, s) { ATL.draw(id, s); if (ATL.STEPS[ATL.of(s).step] === "settings" && !ATL.of(s).yaml) ATL.yamlSoon(id, s, 10); };
ATL.draw = async function (id, s) {
  const host = document.querySelector(`[data-atl-stage="${CSS.escape(id)}"]`);
  if (!host) return;
  const a = ATL.of(s), T = await ATL.three();
  let v = ATL.views.get(id);
  if (!v) {
    v = { T, orbit: { az: 32, el: 22, zoom: 1 }, spin: true, t: 0 };
    v.renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    v.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    v.renderer.shadowMap.enabled = true; v.renderer.shadowMap.type = T.PCFSoftShadowMap; v.renderer.outputColorSpace = T.SRGBColorSpace;
    v.scene = new T.Scene();
    v.scene.add(new T.HemisphereLight(0xeee6ff, 0x2a2232, 1.6));
    v.sun = new T.DirectionalLight(0xfff2e0, 2.1); v.sun.castShadow = true; v.sun.shadow.mapSize.set(1024, 1024);
    v.scene.add(v.sun, v.sun.target);
    const rim = new T.DirectionalLight(0xe48ef0, 1.1); rim.position.set(40, 30, -60); v.scene.add(rim);
    v.ground = new T.Mesh(new T.CircleGeometry(60, 48), new T.ShadowMaterial({ opacity: .4 }));
    v.ground.rotation.x = -Math.PI / 2; v.ground.receiveShadow = true; v.scene.add(v.ground);
    v.cam = new T.PerspectiveCamera(32, 1, .5, 2000);
    v.holder = new T.Group(); v.scene.add(v.holder);
    v.ctx = new T.Group(); v.scene.add(v.ctx);
    ATL.bind(v);
    ATL.views.set(id, v);
  }
  v.host = host.querySelector(".atl-stage-c");
  if (v.renderer.domElement.parentElement !== v.host) v.host.appendChild(v.renderer.domElement);
  v.a = a;
  const sig = ATL.sig(a);
  if (v.sig !== sig) {
    v.sig = sig;
    const job = (v.job = (v.job || 0) + 1);
    const obj = await ATL.build(T, a);
    if (job !== v.job) return;
    v.holder.clear();
    v.model = obj;
    if (obj) v.holder.add(obj);
    ATL.guiShot(T, a, id, s);
  }
  const csig = ATL.ctxSig(a);
  if (v.csig !== csig) {
    v.csig = csig;
    v.ctx.clear();
    if (a.world && v.model) { const c = await ATL.ctxBlocks(T, a); if (v.csig === csig) v.ctx.add(c); }
  }
  ATL.place(v);
  host.classList.toggle("ready", !!v.model);
  ATL.resize(v); ATL.loop(v);
};
/** Où se tient le modèle : posé (blocs, meubles : échelle, boîte de collision), ou flottant comme un objet tombé au sol. */
ATL.place = function (v) {
  const T = v.T, a = v.a, set = a.set || {};
  if (v.hb) { v.scene.remove(v.hb); v.hb = null; }
  const m = v.model;
  if (!m) return;
  const placed = a.type === "furniture" || ["block", "ore"].includes(a.type) || (!a.type && a.model === "cube");
  v.float = !placed && a.world;
  m.scale.setScalar(a.type === "furniture" ? Number(set.scale) || 1 : v.float ? .75 : 1);
  m.position.set(0, 0, 0); m.rotation.set(0, 0, 0);
  if (a.type === "furniture" && set.wall && !set.floor) { m.position.set(0, -8, -8 + 8 * (Number(set.scale) || 1)); }
  if (a.type === "furniture" && set.ceiling && !set.floor) { const top = Math.max(1, Math.ceil(set.h || 1)) * 16; const bb = new T.Box3().setFromObject(m); m.position.y = top - (bb.max.y - bb.min.y); }
  if (a.type === "furniture" && (set.w || set.h || set.d) && set.solid !== false) {
    const w = (set.w || 1) * 16, h = (set.h || 1) * 16, d = (set.d || 1) * 16;
    v.hb = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(w, h, d)), new T.LineBasicMaterial({ color: 0xe48ef0, transparent: true, opacity: .85 }));
    v.hb.position.set(0, h / 2 + (set.ceiling && !set.floor ? m.position.y : 0), set.wall && !set.floor ? -8 + d / 2 : 0); v.scene.add(v.hb);
  }
  // cadrage sur le modèle (et sa boîte de collision) ; « dans le monde », un peu plus large pour voir les blocs autour
  const box = new T.Box3().setFromObject(v.holder);
  if (v.hb) box.union(new T.Box3().setFromObject(v.hb));
  if (v.float) box.expandByPoint(new T.Vector3(0, 0, 0));
  const size = box.getSize(new T.Vector3()), c = box.getCenter(new T.Vector3());
  v.fit = { c, r: (Math.max(size.x, size.y, size.z) * .55 + 3) * (v.ctx.children.length || a.world ? 1.3 : 1) };
  v.ground.position.y = (v.ctx.children.length ? -16 : Math.min(0, box.min.y)) - .02;
  const r = v.fit.r;
  v.sun.position.set(c.x - r * 1.4, c.y + r * 2.6, c.z + r * 1.6); v.sun.target.position.copy(c);
  const sc = v.sun.shadow.camera; sc.left = sc.bottom = -r * 2; sc.right = sc.top = r * 2; sc.near = 1; sc.far = r * 10; sc.updateProjectionMatrix();
};
ATL.resize = function (v) {
  if (!v.host) return;
  const b = v.host.getBoundingClientRect(), w = Math.max(10, b.width), h = Math.max(10, b.height);
  v.renderer.setSize(w, h, false); v.cam.aspect = w / h; v.cam.updateProjectionMatrix();
};
ATL.loop = function (v) {
  if (v.raf) return;
  const tick = (now) => {
    v.raf = 0;
    if (!v.renderer.domElement.isConnected) return;
    const dt = Math.min(.1, (now - (v.last || now)) / 1000); v.last = now; v.t += dt;
    if (v.spin && !v.drag) v.orbit.az += dt * 16;
    if (v.model && v.float) { v.model.position.y = 3 + Math.sin(v.t * 2) * 1.4; v.model.rotation.y = v.t * 1.1; }
    const o = v.orbit, f = v.fit || { c: new v.T.Vector3(0, 8, 0), r: 14 };
    const dist = f.r / Math.tan((v.cam.fov / 2) * Math.PI / 180) * 1.12 / o.zoom, az = o.az * Math.PI / 180, el = o.el * Math.PI / 180;
    v.cam.position.set(f.c.x + Math.cos(el) * Math.sin(az) * dist, f.c.y + Math.sin(el) * dist, f.c.z + Math.cos(el) * Math.cos(az) * dist);
    v.cam.lookAt(f.c);
    v.renderer.render(v.scene, v.cam);
    if (v.spin || v.float || v.drag) v.raf = requestAnimationFrame(tick); // animations toujours actives (2026-11-08)
  };
  v.raf = requestAnimationFrame(tick);
};
ATL.bind = function (v) {
  const c = v.renderer.domElement;
  let d = null;
  c.addEventListener("pointerdown", (e) => { d = { x: e.clientX, y: e.clientY, o: { ...v.orbit } }; v.drag = true; v.spin = false; c.setPointerCapture(e.pointerId); ATL.loop(v); });
  c.addEventListener("pointermove", (e) => { if (!d) return; v.orbit.az = d.o.az - (e.clientX - d.x) * .5; v.orbit.el = Math.max(-25, Math.min(85, d.o.el + (e.clientY - d.y) * .3)); });
  c.addEventListener("pointerup", () => { d = null; v.drag = false; });
  c.addEventListener("dblclick", () => { v.orbit = { az: 32, el: 22, zoom: 1 }; v.spin = true; ATL.loop(v); });
  c.addEventListener("wheel", (e) => { e.preventDefault(); v.orbit.zoom = Math.max(.5, Math.min(5, v.orbit.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12))); ATL.loop(v); }, { passive: false });
};
/** La case d'inventaire des blocs et des modèles : la même scène, vue « gui » (rotation du modèle), sans perspective. */
ATL.guiShot = async function (T, a, id, s) {
  if (a.model === "flat" || a.model === "handheld" || !a.model) { a.gui = null; return; }
  const obj = await ATL.build(T, a);
  if (!obj) { a.gui = null; return; }
  if (!ATL.gr) { ATL.gr = new T.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true }); ATL.gr.setSize(128, 128, false); ATL.gr.outputColorSpace = T.SRGBColorSpace; }
  const scene = new T.Scene();
  scene.add(new T.AmbientLight(0xffffff, 1.25));
  const key = new T.DirectionalLight(0xffffff, 1.6); key.position.set(-.6, 1, .8); scene.add(key);
  const [rx, ry, rz] = ATL.guiRot(a);
  const pivot = new T.Group();
  obj.position.set(0, -8, 0); // centre du bloc à l'origine
  pivot.add(obj); pivot.rotation.set(rx * Math.PI / 180, ry * Math.PI / 180, rz * Math.PI / 180, "XYZ");
  scene.add(pivot);
  const bb = new T.Box3().setFromObject(pivot), sz = bb.getSize(new T.Vector3()), c = bb.getCenter(new T.Vector3()), half = Math.max(sz.x, sz.y) / 2 * 1.06;
  const cam = new T.OrthographicCamera(c.x - half, c.x + half, c.y + half, c.y - half, -500, 500);
  cam.position.set(0, 0, 100); cam.lookAt(0, 0, 0);
  ATL.gr.render(scene, cam);
  a.gui = ATL.gr.domElement.toDataURL("image/png");
  if (ATL.here(id)) ATL.part("under", ATL.under(id, s, a));
};
window.addEventListener("resize", () => { for (const v of ATL.views.values()) if (v.renderer.domElement.isConnected) { ATL.resize(v); ATL.loop(v); } });

/* ====================================================================== maquette (sans plugin) */
/** Réponses de démonstration : mêmes formes que ItemsWizard.java ; le YAML est une version simplifiée de ce qu'écrit le plugin. */
ATL.demo = async function (id, method, path, body) {
  await new Promise((r) => setTimeout(r, 140));
  const ia = id === "itemsadder", nexo = id === "nexo";
  if (method === "GET" && path === "wizard") {
    return { plugin: CUST.cfg[id].name, version: ia ? "4.0.18" : nexo ? "1.29.1" : "1.220.1", types: Object.keys(ATL.TYPES), models: Object.keys(ATL.MODELS),
      oreGen: ia, oreXp: ia, vanillaDrops: true, dropMin: id !== "oraxen", blockLight: !nexo, hitboxMax: ia ? 3 : 4,
      file: ia ? "contents/nyxcore/configs/nyxcore.yml" : "items/nyxcore.yml", ns: "nyxcore", armorSets: { ruby: [1, 2] }, reload: ia ? "iazip" : nexo ? "nexo reload" : "oraxen reload all" };
  }
  if (method === "GET" && path === "models") {
    const s = X.st[id];
    return [{ key: "minecraft:nyxcore/demo_table", img: null }].concat(CUST.list(s).filter((x) => x.render && x.img && x.kind === "furniture")
      .map((x) => ({ key: `minecraft:default/${x.id.split(":").pop()}`, img: x.img })));
  }
  if (method === "GET" && path === "model") { if (body.key !== "minecraft:nyxcore/demo_table") throw new Error("missing"); return ATL.demoModel(body.key); }
  if (method === "POST" && path === "wizard/create") {
    const full = ia ? `nyxcore:${body.id}` : body.id;
    const base = ia ? "contents/nyxcore/resourcepack/assets/nyxcore/" : nexo ? "pack/assets/nyxcore/" : "pack/";
    const dir = id === "oraxen" ? "nyxcore/" : ["block", "ore"].includes(body.type) ? "block/" : "item/";
    const files = [];
    for (const [k, x] of Object.entries(body.tex || {})) if (x.png) files.push(`${base}textures/${dir}${body.id}${["layer0", "all"].includes(k) ? "" : "_" + k}.png`);
    if (body.model !== "flat" && !(body.model === "handheld" && !ia) && !body.modelKey) files.push(`${base}models/${dir}${body.id}.json`);
    const out = { id: full, file: ia ? "contents/nyxcore/configs/nyxcore.yml" : "items/nyxcore.yml", files: [...new Set(files)], material: "paper",
      reload: ia ? "iazip" : nexo ? "nexo reload" : "oraxen reload all" };
    if (body.dry) out.yaml = ATL.yaml(ATL.demoEntry(id, body));
    return out;
  }
  return null;
};
/** Une petite table en cubes (planches du jeu) : le modèle 3D « du pack » de la maquette. */
ATL.demoModel = function (key) {
  const all = (fs) => Object.fromEntries(fs.map((f) => [f, { texture: "#0" }]));
  const leg = (x, z) => ({ from: [x, 0, z], to: [x + 2, 13, z + 2], faces: all(["north", "south", "east", "west", "down"]) });
  const json = { textures: { 0: "minecraft:block/oak_planks", particle: "minecraft:block/oak_planks" },
    elements: [{ from: [0, 13, 0], to: [16, 16, 16], faces: all(["north", "south", "east", "west", "up", "down"]) }, leg(1, 1), leg(13, 1), leg(1, 13), leg(13, 13)],
    display: { gui: { rotation: [30, 225, 0], scale: [0.625, 0.625, 0.625] } } };
  const img = typeof blockUrl === "function" ? blockUrl("oak_planks") : null;
  return { key, json, vars: json.textures, elements: json.elements, textures: img ? { 0: img, particle: img } : {} };
};
/** L'entrée YAML de la maquette (simplifiée), d'après la demande. */
ATL.demoEntry = function (id, b) {
  const v = b.set || {}, ia = id === "itemsadder", nexo = id === "nexo", ty = b.type;
  const tex = ia ? `item/${b.id}` : nexo ? `nyxcore:item/${b.id}` : `nyxcore/${b.id}`;
  const model = b.modelKey ? b.modelKey.replace(/^minecraft:/, "") : tex;
  const gen = b.model === "flat" || (b.model === "handheld" && !ia);
  const up = (x) => String(x || "").toUpperCase();
  const tierName = (x) => (x === "wood" ? "WOODEN" : x === "gold" ? "GOLDEN" : up(x));
  const e = {};
  e[ia ? "name" : "itemname"] = b.name;
  const mat = ty === "tool" ? `${tierName(v.tier)}_${up(v.kind)}` : ty === "weapon" ? (["sword", "axe"].includes(v.kind) ? `${tierName(v.tier)}_${up(v.kind)}` : up(v.kind))
    : ty === "armor" ? `${v.tier === "gold" ? "GOLDEN" : up(v.tier)}_${{ head: "HELMET", chest: "CHESTPLATE", legs: "LEGGINGS", feet: "BOOTS" }[v.slot]}` : "PAPER";
  if (!ia || !["block", "ore", "furniture"].includes(ty)) e.material = mat;
  if ((b.lore || []).length) e.lore = b.lore;
  if (ia) e.graphics = gen ? { texture: tex } : { model };
  else if (nexo) e.Pack = gen ? { parent_model: b.model === "handheld" ? "item/handheld" : "item/generated", texture: tex } : { model };
  else e.pack = gen ? { generate_model: true, parent_model: b.model === "handheld" ? "item/handheld" : "item/generated", textures: [tex] } : { generate_model: false, model };
  const snd = `block.${v.sound === "amethyst" ? "amethyst_block" : v.sound || "stone"}`;
  if (ty === "block" || ty === "ore") {
    if (ia) {
      e.behaviours = { block: { placed_model: { type: "REAL_NOTE" }, hardness: v.hardness, ...(v.light ? { light_level: v.light } : {}), drop_when_mined: ty !== "ore",
        sound: { break: { name: `minecraft:${snd}.break` }, place: { name: `minecraft:${snd}.place` } } } };
    } else {
      const own = nexo ? "nexo_item" : "oraxen_item";
      const what = ty === "ore" && v.drop && v.drop !== "self" ? (v.drop.startsWith("minecraft:") ? { minecraft_type: up(v.drop.slice(10)) } : { [own]: v.drop }) : { [own]: b.id };
      const drop = { silktouch: ty === "ore", ...(ty === "ore" ? { fortune: !!v.fortune } : {}), ...(v.tier && v.tier !== "none" ? { minimal_type: tierName(v.tier) } : {}),
        ...(v.tool && v.tool !== "any" ? (nexo ? { best_tool: up(v.tool) } : { best_tools: [up(v.tool)] }) : {}),
        loots: [{ ...what, ...(nexo && ty === "ore" ? { amount: v.min === v.max ? v.min : `${v.min}..${v.max}` } : {}), probability: 1.0 }] };
      const m = { ...(nexo ? { type: "NOTEBLOCK", model: b.id } : { type: "FULL", custom_variation: 3, model }), hardness: v.hardness, ...(v.light && !nexo ? { light: v.light } : {}),
        block_sounds: { place_sound: `${snd}.place`, break_sound: `${snd}.break` }, drop };
      e[nexo ? "Mechanics" : "mechanics"] = { [nexo ? "custom_block" : "block"]: m };
    }
  }
  if (ty === "furniture") {
    const cells = [];
    for (let y = 0; y < Math.max(1, v.h); y++) for (let x = -Math.floor((v.w - 1) / 2); x <= Math.floor(v.w / 2); x++) for (let z = -Math.floor((v.d - 1) / 2); z <= Math.floor(v.d / 2); z++) cells.push(`${x},${y},${z}`);
    if (ia) {
      e.behaviours = { furniture: { entity: "item_display", solid: !!v.solid, hitbox: { length: v.d, width: v.w, height: v.h }, fixed_rotation: !v.rotate, ...(v.light ? { light_level: v.light } : {}),
        placeable_on: { floor: !!v.floor, walls: !!v.wall, ceiling: !!v.ceiling } }, ...(v.seat ? { furniture_sit: { sit_height: 0.5 } } : {}) };
    } else if (nexo) {
      e.Mechanics = { furniture: { limited_placing: { roof: !!v.ceiling, floor: !!v.floor, wall: !!v.wall }, rotatable: !!v.rotate,
        hitbox: v.solid ? { barriers: cells } : { interactions: [`0,0,0 ${Math.max(v.w, v.d)},${v.h}`] }, ...(v.seat ? { seats: ["0,0,0"] } : {}), ...(v.light ? { lights: { light: `0,0,0 ${v.light}` } } : {}) } };
    } else {
      e.mechanics = { furniture: { type: "DISPLAY_ENTITY", ...(v.solid ? { barriers: cells.map((c) => { const [x, y, z] = c.split(","); return { x: +x, y: +y, z: +z }; }) } : { hitboxes: [`0,0,0 ${Math.max(v.w, v.d)},${v.h}`] }),
        ...(v.seat ? { seats: ["0,-1.2,0"] } : {}), ...(v.light ? { lights: [`0,0,0 ${v.light}`] } : {}), rotatable: !!v.rotate,
        limited_placing: { floor: !!v.floor, wall: !!v.wall, roof: !!v.ceiling }, properties: { display_transform: "NONE" }, drop: { silktouch: false, loots: [{ oraxen_item: b.id, probability: 1.0 }] } } };
    }
  }
  if (["tool", "weapon", "armor"].includes(ty)) {
    if (ia) e.durability = { max_durability: v.durability };
    else if (nexo) e.Components = { max_damage: v.durability, ...(ty === "armor" ? { equippable: { slot: up(v.slot) } } : {}) };
    else e.components = { durability: { value: v.durability, damage_block_break: ty !== "armor", damage_entity_hit: true }, ...(ty === "armor" ? { equippable: { slot: up(v.slot), model: `oraxen:${v.armorSet || "ruby"}` } } : {}) };
  }
  if (ty === "item" && (v.stack !== 64 || v.glint)) {
    if (ia) { if (v.stack !== 64) e.max_stack_size = v.stack; if (v.glint) e.glint = true; }
    else e[nexo ? "Components" : "components"] = { ...(v.stack !== 64 ? { max_stack_size: v.stack } : {}), ...(v.glint ? { enchantment_glint_override: true } : {}) };
  }
  return ia ? { info: { namespace: "nyxcore" }, items: { [b.id]: e } } : { [b.id]: e };
};
/** YAML simple (objets, listes, textes, nombres) : assez pour l'aperçu de la maquette. */
ATL.yaml = function (o, ind = "") {
  const sc = (v) => (typeof v === "string" ? (/^[\w.\-/:]+$/.test(v) && !/^(true|false|null|[\d.]+)$/.test(v) ? v : `'${v.replace(/'/g, "''")}'`) : String(v));
  let out = "";
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) {
      out += `${ind}${k}:\n`;
      for (const x of v) {
        if (x && typeof x === "object") {
          const lines = ATL.yaml(x, "").trimEnd().split("\n");
          out += lines.map((l, i) => `${ind}${i ? "  " : "- "}${l}`).join("\n") + "\n";
        } else out += `${ind}- ${sc(x)}\n`;
      }
    } else if (typeof v === "object") out += `${ind}${k}:\n${ATL.yaml(v, ind + "  ")}`;
    else out += `${ind}${k}: ${sc(v)}\n`;
  }
  return out;
};
