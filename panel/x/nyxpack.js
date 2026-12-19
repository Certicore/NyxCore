/* NyxCore — page NyxPack. Même page qu'Oraxen, Nexo et ItemsAdder (module CUST de x/oraxen.js) et même
   Atelier, branchés sur le plugin NyxPack par /api/module/NyxPack/… (son PanelBridge, routes de la même forme). En plus :
   qui a le pack (onglet Joueurs), la vitrine des packs à vendre (onglet Packs, x/mod.js), le mur des blocs (x/nyxpack-mur.js), les
   recettes et le poids du pack (x/nyxpack-recettes.js). */
"use strict";

const NP = {
  /** État du pack d'un joueur : clé, couleur (une par état, jamais de dégradé). */
  STATES: [["loaded", "#54d35c"], ["downloading", "#60a5fa"], ["declined", "#f5c74b"], ["failed", "#f87171"], ["none", "#a8a4ad"]],
  stateCol: (k) => (NP.STATES.find((x) => x[0] === k) || NP.STATES[4])[1],
  /** Dans l'onglet Objets : problèmes du pack, puis invitation aux packs pas encore installés. */
  banner(s) {
    const problems = (s.status && s.status.problems) || [];
    const box = problems.length ? `<ul class="md-problems">${problems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : "";
    const missing = !MOD.owned(s, "NyxBlocks") || !MOD.owned(s, "NyxMinerals");
    return box + (missing ? `<div class="md-ribbon"><img src="${I("mod_nyxblocks")}" alt=""><div><b>${t("x.store.ribbon")}</b></div><span>${t("x.store.ribbonText")}</span><a href="${X.href("nyxpack", "store")}">${t("x.store.ribbonGo")} ›</a></div>` : "");
  },
  async send(s, players) {
    const out = await X.post("nyxpack", "send", players ? { players } : {});
    toast(t("x.nyxpack.sent", { n: (out && out.sent) ?? (players ? players.length : (s.players || []).length) }));
    setTimeout(async () => { try { s.players = await X.get("nyxpack", "players"); if (X.cur().tab === "players") X.render(); } catch { /* plus tard */ } }, api.mode === "live" ? 2500 : 0);
  },

  /* ---------- icônes dessinées ici ---------- */
  ICONS: new Map(), // id de l'objet → image, gardée d'un rechargement à l'autre
  /** Un bloc vu en perspective : dessus, face gauche, face droite (trois images, pixels nets). */
  async isoBlock(top, side) {
    const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
    const [t0, s0] = await Promise.all([load(top), load(side)]);
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"); g.imageSmoothingEnabled = false;
    const W = 28 / 16, H = 14 / 16, V = 32 / 16;
    const face = (img, m, shade) => {
      g.setTransform(...m); g.drawImage(img, 0, 0, img.width, img.width, 0, 0, 16, 16);
      if (shade) { g.globalCompositeOperation = "source-atop"; g.fillStyle = `rgba(0,0,0,${shade})`; g.fillRect(0, 0, 16, 16); g.globalCompositeOperation = "source-over"; }
    };
    face(t0, [W, H, -W, H, 32, 4], 0); face(s0, [W, H, 0, V, 4, 18], .2); face(s0, [W, -H, 0, V, 32, 32], .42);
    return c.toDataURL("image/png");
  },
  /** Blocs : perspective ; meubles : leur modèle 3D en vue d'inventaire. L'une après l'autre, la grille suit quand c'est fini. */
  async paintIcons(s) {
    const list = CUST.list(s), apply = () => list.forEach((it) => { const x = NP.ICONS.get(it.id); if (x) { it.img = x; it.render = true; } });
    apply();
    const todo = list.filter((it) => !NP.ICONS.has(it.id) && ((["block", "ore"].includes(it.kind) && it.top && it.side) || (it.kind === "furniture" && !it.img && it.modelKey)));
    if (!todo.length || NP.painting) return;
    NP.painting = true;
    try {
      let n = 0, T = null;
      for (const it of todo) {
        try {
          if (it.kind !== "furniture") NP.ICONS.set(it.id, await NP.isoBlock(it.top, it.side));
          else {
            T = T || await ATL.three();
            const d = await X.get("nyxpack", "model", { key: it.modelKey });
            const a = { ...ATL.fresh(), model: "custom", src: "pack", modelKey: it.modelKey, data: d };
            for (const [k, , , path] of ATL.slots(a)) { const img = (d.textures || {})[k] || ATL.vanillaTex(path); if (img) a.tex[k] = { key: path, img, name: path, w: 0, h: 0 }; }
            await ATL.guiShot(T, a, "", s);
            if (a.gui) NP.ICONS.set(it.id, a.gui);
          }
        } catch { /* cet objet garde son icône du jeu */ }
        if (++n % 24 === 0) await new Promise((r) => setTimeout(r, 0)); // laisse respirer la page
      }
    } finally { NP.painting = false; }
    apply();
    if (X.cur().id === "nyxpack" && ["blocks", "items", ""].includes(X.cur().tab)) X.swap("cust-grid", CUST.grid("nyxpack", s, CUST.tab()));
    if (X.cur().id === "nyxpack" && X.cur().tab === "wall") NPW.refresh(s);
  },

  /* ---------- maquette (sans le plugin) ---------- */
  demoItems() {
    const I2 = (id, name, material, kind = "item", extra = {}) => ({ id, file: extra.file || "items/items.yml", name, lore: [], material, kind, mechanics: [], editable: true, img: null, render: false, model: `item/${id}`, ...extra });
    const M = (id, name, mat, kind) => I2(id, name, mat, kind, { file: "items/nyx_minerals.yml", source: "NyxMinerals" });
    const B = (id, name) => { const tex = `x/demo/nyxpack/block/${id}.png`; return I2(id, name, "note_block", "block", { file: "blocks/blocks.yml", img: tex, top: tex, side: tex, props: { hardness: 3, tool: "pickaxe", minTool: "iron" } }); };
    const F = (id, name) => I2(id, name, "paper", "furniture", { file: "furniture/furniture.yml", modelKey: `nyxpack:furniture/${id}`, props: { hitbox: 1 } });
    /** Les vraies images de NyxPack (dossier écarté du jar : la maquette seule s'en sert). */
    const pic = (list) => list.map((it) => (it.kind === "block" || it.kind === "furniture" ? it : { ...it, img: `x/demo/nyxpack/item/${it.id}.png` }));
    return { loaded: true, textures: 96, files: [], items: pic([
      I2("ruby_ingot", "<#e5484d>Ruby Ingot", "paper"), I2("sapphire_ingot", "<#3b82f6>Sapphire Ingot", "paper"), I2("nyx_coin", "<#f5c74b>Nyx Coin", "paper"),
      I2("ruby_sword", "<#e5484d>Ruby Sword", "iron_sword", "weapon"), I2("ruby_pickaxe", "<#e5484d>Ruby Pickaxe", "iron_pickaxe", "tool"),
      M("raw_silver", "<#c5c5c5>Raw Silver", "paper"), M("silver_ingot", "<#c5c5c5>Silver Ingot", "paper"), M("silver_sword", "<#c5c5c5>Silver Sword", "iron_sword", "weapon"),
      M("amber_ingot", "<#e8a33d>Amber Ingot", "paper"), M("cinnabar_ingot", "<#c8423a>Cinnabar Ingot", "paper"), M("aquamarine_ingot", "<#4fd1c5>Aquamarine Ingot", "paper"),
      B("ruby_ore", "<#e5484d>Ruby Ore"), B("sapphire_block", "<#3b82f6>Sapphire Block"), B("marble_checkered", "<#e8e4dc>Checkered Marble"),
      F("oak_chair", "<#c8a165>Oak Chair"), F("floor_lamp", "<#f5c74b>Floor Lamp"), F("red_sofa", "<#c8423a>Red Sofa"),
    ]) };
  },
  /** Le même format que la route « model » du plugin, lu dans les modèles copiés de NyxPack. */
  async demoModel(key) {
    const m = await (await fetch(`x/demo/nyxpack/model/${String(key).split("/").pop()}.json`)).json();
    return { key, json: m, vars: m.textures || {}, elements: m.elements, textures: {} };
  },
  demo(method, path, body) {
    if (method === "GET") {
      if (path === "items") return NP.demoItems();
      if (path === "status") return { version: "1.1.0", problems: [] };
      if (path === "recipes") return [{ id: "ruby_sword", type: "shaped", result: { item: "ruby_sword", amount: 1 }, pattern: [" R ", " R ", " S "], ingredients: { R: "ruby_ingot", S: "minecraft:stick" }, loaded: true }, { id: "ruby_block", type: "shaped", result: { item: "sapphire_block", amount: 1 }, pattern: ["RRR", "RRR", "RRR"], ingredients: { R: "sapphire_ingot" }, loaded: true }, { id: "coin_pack", type: "shapeless", result: { item: "nyx_coin", amount: 4 }, ingredients: ["ruby_ingot", "minecraft:gold_ingot"], loaded: true }, { id: "silver_ingot_from_raw", type: "smelting", result: { item: "silver_ingot", amount: 1 }, ingredients: ["raw_silver"], exp: .7, time: 10, blasting: true, loaded: true }];
      if (path === "pack/files") { const f = []; for (const [p, n, b] of [["assets/nyxpack/textures/block/", 60, 4200], ["assets/nyxpack/textures/item/", 90, 1800], ["assets/nyxpack/models/item/", 120, 260], ["assets/minecraft/items/", 30, 900], ["assets/nyxpack/sounds/", 3, 90000], ["assets/nyxpack/font/", 1, 700]]) for (let i = 0; i < n; i++) f.push({ path: `${p}f${i}.png`, size: Math.round(b * (.4 + (i % 9) / 6)), raw: Math.round(b * 1.6) }); f.sort((a, c) => c.size - a.size); return { total: f.reduce((n, x) => n + x.size, 0), files: f }; }
      if (path === "content") return [{ id: "NyxBlocks", installed: false, count: 0 }, { id: "NyxMinerals", installed: true, count: 13 }];
      if (path === "players") return [["Hugo", "loaded"], ["Lumi", "loaded"], ["Korvak", "loaded"], ["Mira_07", "downloading"], ["Sevrin", "declined"], ["Oxalis", "failed"]].map(([name, state]) => ({ name, state }));
      if (path === "pack") return { plugin: "NyxPack", exists: true, file: "plugins/NyxPack/output/pack.zip", size: 421300, modified: Date.now() - 9 * 60e3, format: 75, description: "NyxPack", icon: null,
        counts: { textures: 96, models: 41, items: 58, fonts: 2 }, host: { type: "NyxPack", enabled: true, url: "http://127.0.0.1:8164/nyxpack/8f3a1c2e9b.zip" }, sendable: true, online: 6, sourceTextures: 96, sourceModels: 41 };
      if (path === "glyphs") return orxDemoGlyphs("<glyph:{id}>");
      if (path === "textures") return [];
      if (path === "model") return NP.demoModel(body.key);
    }
    if (method === "POST" && path === "pack/send") return { sent: body.players ? body.players.length : 6 };
    return undefined;
  },
};

CUST.def("nyxpack", {
  name: "NyxPack", color: "#a855f7", icon: "bundle", logo: "mod_nyxpack", module: "NyxPack", group: "file",
  async load(s) {
    [s.status, s.content] = await Promise.all([X.get("nyxpack", "status").catch(() => null), X.get("nyxpack", "content").catch(() => [])]);
    setTimeout(() => NP.paintIcons(s), 0);
  },
  banner: NP.banner,
  packRoutes: { send: "send" },
  tabs: [
    { id: "recipes", icon: "crafting_table", label: "x.nyxpack.tab.recipes", count: (s) => (s.recipes ? s.recipes.length : null), load: async (s) => { s.recipes = await X.get("nyxpack", "recipes"); }, render: NPR.tab },
    { id: "weight", icon: "bundle", label: "x.nyxpack.tab.weight", load: async (s) => { s.packFiles = await X.get("nyxpack", "pack/files"); }, render: NPR.weightTab },
    { id: "wall", icon: "bricks", label: "x.nyxpack.tab.wall", count: (s) => NPW.blocks(s).length, render: NPW.tab, after: NPW.after },
    { id: "palettes", icon: "magenta_dye", label: "x.nyxpack.x.palettes", count: (s) => (s.palettes ? s.palettes.length : null), load: async (s) => { s.palettes = await X.get("nyxpack", "palettes"); }, render: NPX.palettesTab },
    { id: "players", icon: "totem_of_undying", label: "x.nyxpack.tab.players", count: (s) => (s.players ? s.players.length : null), load: async (s) => { s.players = await X.get("nyxpack", "players"); }, render: NPV.playersTab },
    MCF.spec("nyxpack"),
    { id: "store", icon: "chest_minecart", label: "x.store.tab", render: (s) => MOD.store(s) },
  ],
  actions: {
    resend: (el, s) => NP.send(s, [el.dataset.xArg]),
    resendall: (el, s) => NP.send(s, null),
    ...NPW.actions,
    ...NPR.actions,
    ...NPX.actions,
    ...NPV.actions,
    ...MCF.actions,
  },
  inputs: { ...NPW.inputs, ...NPR.inputs, ...MCF.inputs, ...NPV.inputs },
  itemsTab: NPV.tab,
  keepSel: true,
  itemsAfter: NPV.after,
  grid: NPV.grid,
  packTab: NPV.packTab,
  glyphView: NPV.glyphTab,
  detailActions: (it) => `${X.btn(t("x.nyxpack.x.entry"), "npxentry", { icon: "writable_book" })}${it.kind === "furniture" ? X.btn(t("x.nyxpack.x.place"), "npxplace", { icon: "armor_stand" }) : ""}`,
  deleteNote: (it) => (["block", "ore"].includes(it.kind) ? t("x.nyxpack.x.deleteBlock") : t("x.nyxpack.x.deleteTrash")),
  glyphTools: NPX.glyphTools,
  glyphExtra: NPX.glyphExtra,
  demo: NP.demo,
});
