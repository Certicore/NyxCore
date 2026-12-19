/* NyxCore — page ItemsAdder (1.3). Même page qu'Oraxen et Nexo (module CUST de x/oraxen.js, chargé avant ce fichier)
   branchée sur l'API d'ItemsAdder : ItemsAdderPage.java. Différences : objets rangés par espace de noms
   (« espace:id »), onglet Émojis et images de police (FontImageWrapper : image, caractère, codes « :nom: » et
   « %img_nom% » à copier), pack régénéré par /iazip, objets rechargés par /iareload (en tâche de fond : la liste est
   relue un peu après). Maquette : les textures de celle d'Oraxen (ORX_PIX), rangées comme un pack
   ItemsAdder typique. */
"use strict";

CUST.def("itemsadder", {
  name: "ItemsAdder", color: "#eab308", icon: "nether_star", photo: "nyx-reglages", group: "ns",
  glyphLabel: "x.itemsadder.tab.glyphs", glyphLead: "x.itemsadder.glyphLead", createLead: "x.itemsadder.createLead", packHint: "x.itemsadder.packHint",
  demo: (method, path) => iaDemo(method, path),
});

/* ---------- maquette (sans plugin) ---------- */
function iaDemo(method, path) {
  if (method === "GET" && path === "items") return iaDemoItems();
  if (method === "GET" && path === "textures") return ORX_DEMO_TEX.map((k) => ({ key: `nyxsurvival:item/${k}`, img: ORX_PIX[k], w: 16, h: 16 })).filter((x) => x.img);
  if (method === "GET" && path === "glyphs") {
    return orxDemoGlyphs(":{id}:", "nyxemojis").map((g) => {
      const short = g.id.split(":")[1].replace(/_tag$/, "");
      return { ...g, id: `nyxemojis:${short}`, codes: [`:${short}:`, `%img_${short}%`], file: "contents/nyxemojis/configs/emojis.yml" };
    });
  }
  if (method === "GET" && path === "pack") return { plugin: "ItemsAdder", exists: true, file: "plugins/ItemsAdder/output/generated.zip", size: 1843207, modified: Date.now() - 26 * 60e3, format: 75,
    description: "&6ItemsAdder &7resourcepack", icon: null, counts: { textures: 412, models: 288, items: 214, sounds: 37, fonts: 6, lang: 9, shaders: 14, other: 21 },
    host: { type: "simple_self_host", enabled: true, url: "http://play.example.net:25573/generated.zip" }, sendable: true, online: 14, sourceTextures: 396, sourceModels: 251 };
  if (method === "POST" && path === "create") return { id: "", file: "contents/nyxsurvival/configs/nyxcore.yml" };
  if (method === "POST" && path === "pack/send") return { sent: 14 };
  return undefined;
}
function iaDemoItems() {
  const flat = ORX_DEMO_TEX;
  const I = (ns, id, file, name, material, extra = {}) => ({ id: `${ns}:${id}`, file: `contents/${ns}/configs/${file}.yml`, name, lore: [], material,
    cmd: 10000 + (id.length * 53) % 900, model: `${ns}:item/${id}`, kind: "item", mechanics: [], editable: true, img: ORX_PIX[id] || null, render: !flat.includes(id), ...extra });
  const B = (ns, id, file, name, props) => I(ns, id, file, name, "paper", { kind: "block", mechanics: ["placed_block"], props: { type: "REAL_NOTE", hardness: 6, tool: "PICKAXE", ...props } });
  const F = (id, name, props) => I("nyxdecor", id, "furniture", name, "paper", { kind: "furniture", mechanics: ["furniture"], props: { solid: true, placing: "floor", ...props } });
  const items = [
    I("nyxsurvival", "ruby", "gems", "&cRuby", "paper", { lore: ["&7Rare gem found deep underground"] }),
    I("nyxsurvival", "amethyst", "gems", "&dAmethyst", "paper"), I("nyxsurvival", "onyx", "gems", "&8Onyx", "paper"), I("nyxsurvival", "orax", "gems", "&bOrax", "paper"),
    I("nyxsurvival", "emerald_hammer", "tools", "&aEmerald Hammer", "diamond_pickaxe", { lore: ["&7Breaks 3x3 blocks"], mechanics: ["multiple_break"] }),
    I("nyxsurvival", "amethyst_hammer", "tools", "&dAmethyst Hammer", "diamond_pickaxe", { lore: ["&7Breaks 3x3 blocks"], mechanics: ["multiple_break"] }),
    I("nyxsurvival", "orax_hammer", "tools", "&bOrax Hammer", "diamond_pickaxe", { lore: ["&7Breaks 5x5 blocks"], mechanics: ["multiple_break"] }),
    I("nyxsurvival", "fire_hammer", "tools", "&6Fire Hammer", "diamond_pickaxe", { lore: ["&7Smelts what it mines"], mechanics: ["multiple_break", "furnace"] }),
    I("nyxsurvival", "iron_cog", "tools", "&fIron Cog", "paper", { lore: ["&7Repairs 10% of an item"] }),
    I("nyxsurvival", "miner_sandwitch", "food", "&eMiner's Sandwich", "bread", { lore: ["&7Restores 8 hunger"], mechanics: ["food"] }),
    I("nyxsurvival", "grape", "food", "&5Grape", "sweet_berries"),
    I("medieval", "crown", "royal", "<gradient:#F06966:#FAD6A6>Royal Crown", "paper", { lore: ["<gray>Worn by the king of the server"], mechanics: ["hat"] }),
    I("medieval", "pharaoh_head", "royal", "<gradient:#F06966:#FAD6A6>Pharaoh Head", "paper", { mechanics: ["hat"] }),
    I("medieval", "katana", "weapons", "&fKatana", "iron_sword"), I("medieval", "dagger", "weapons", "&cDagger", "iron_sword"),
    I("medieval", "blood_sword", "weapons", "&4Blood Sword", "netherite_sword", { lore: ["&7Heals you on every hit"], mechanics: ["life_steal"] }),
    I("medieval", "great_sword", "weapons", "&bGreat Sword", "diamond_sword"), I("medieval", "bone_sword", "weapons", "&fBone Sword", "stone_sword"),
    I("medieval", "obsidian_sword", "weapons", "&5Obsidian Sword", "netherite_sword"), I("medieval", "glass_sword", "weapons", "&bGlass Sword", "iron_sword", { lore: ["&7Fragile"] }),
    I("medieval", "divine_shield", "weapons", "&6Divine Shield", "shield"), I("medieval", "combat_bow", "weapons", "&eCombat Bow", "bow"),
    B("nyxsurvival", "ruby_ore", "ores", "&cRuby Ore", { hardness: 7 }), B("nyxsurvival", "amethyst_ore", "ores", "&dAmethyst Ore", { hardness: 6 }),
    B("nyxsurvival", "orax_ore", "ores", "&bOrax Ore", { hardness: 8 }),
    F("table", "&fOak Table", { light: null }), F("chair", "&fRed Chair", { seats: 1 }), F("shelf", "&fWall Shelf", { placing: "wall" }),
    F("cart", "&fMine Cart"), F("turntable", "&fTurntable", { light: 7 }),
  ];
  items.forEach((it) => { if (it.props) for (const k of Object.keys(it.props)) if (it.props[k] == null) delete it.props[k]; });
  return { loaded: true, items, files: [], textures: 396 };
}
