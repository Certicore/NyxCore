/* NyxCore — page Nexo (1.3). Même page qu'Oraxen (module CUST de x/oraxen.js, chargé avant ce fichier) branchée sur
   l'API de Nexo : NexoPage.java. Ici : la déclaration et la maquette. */
"use strict";

/** Images de la maquette (id -> data URI). Vide ici : le pack par défaut de Nexo n'est pas redistribué. */
const NEXO_PIX = {};

CUST.def("nexo", {
  name: "Nexo", color: "#a855f7", icon: "amethyst_shard", photo: "cite-couchant", group: "file",
  demo: (method, path) => nexoDemo(method, path),
});

/* ---------- maquette (sans plugin) ---------- */
function nexoDemo(method, path) {
  if (method === "GET" && path === "items") return nexoDemoItems();
  if (method === "GET" && path === "textures") return ["forest_chestplate", "forest_leggings", "forest_boots", "forest_elytra", "forest_wolf_armor", "forest_horse_armor"]
    .map((k) => ({ key: `nexo:item/nexo_armor/${k}`, img: NEXO_PIX[k], w: 16, h: 16 })).filter((x) => x.img);
  if (method === "GET" && path === "glyphs") return orxDemoGlyphs("<glyph:{id}>").map((g) => ({ ...g, file: "glyphs/chat_tags.yml" }));
  if (method === "GET" && path === "pack") return { plugin: "Nexo", exists: true, file: "plugins/Nexo/pack/pack.zip", size: 218760, modified: Date.now() - 3 * 3600e3, format: 75,
    description: "<gradient:#A855F7:#46C392>Nexo</gradient> <gray>resource pack", icon: null, counts: { textures: 60, models: 97, items: 44, sounds: 3, fonts: 2, lang: 4, shaders: 0, other: 8 },
    host: { type: "hermes", enabled: true, url: "https://hermes.nexomc.com/packs/2c7f91d0e4.zip" }, sendable: true, online: 14, sourceTextures: 55, sourceModels: 41 };
  if (method === "POST" && path === "create") return { id: "", file: "items/nyxcore.yml" };
  if (method === "POST" && path === "pack/send") return { sent: 14 };
  return undefined;
}
function nexoDemoItems() {
  const flat = ["forest_chestplate", "forest_leggings", "forest_boots", "forest_elytra", "forest_wolf_armor", "forest_horse_armor", "directory_icon"];
  const I = (id, file, name, material, extra = {}) => ({ id, file: `items/nexo_defaults/${file}.yml`, name, lore: [], material, cmd: null, model: `nexo:item/${file}/${id}`, kind: "item",
    mechanics: [], editable: true, img: NEXO_PIX[id] || null, render: !flat.includes(id), ...extra });
  const F = (id, name, props) => I(id, "nexo_furniture", name, "paper", { kind: "furniture", mechanics: ["furniture"], props: { placing: "floor", hitbox: 1, ...props } });
  const items = [
    I("forest_sword", "nexo_tools", "<gradient:#7FC794:#46C392>Forest Sword", "netherite_sword", { lore: ["<gray>Carved from an ancient oak", "<dark_green>+2 <gray>damage in forests"] }),
    I("forest_axe", "nexo_tools", "<gradient:#7FC794:#46C392>Forest Axe", "netherite_axe", { lore: ["<gray>Fells a whole tree at once"], mechanics: ["treecapitator"] }),
    I("forest_pickaxe", "nexo_tools", "<gradient:#7FC794:#46C392>Forest Pickaxe", "netherite_pickaxe", { mechanics: ["bigmining"] }),
    I("forest_shovel", "nexo_tools", "<gradient:#7FC794:#46C392>Forest Shovel", "netherite_shovel"),
    I("forest_hoe", "nexo_tools", "<gradient:#7FC794:#46C392>Forest Hoe", "netherite_hoe", { mechanics: ["harvesting"] }),
    I("forest_shield", "nexo_tools", "<gradient:#7FC794:#46C392>Forest Shield", "shield"),
    I("forest_trident", "nexo_tools", "<gradient:#7FC794:#46C392>Forest Trident", "trident", { mechanics: ["trident"], model: null, itemModel: "nexo:forest_trident" }),
    I("forest_helmet", "nexo_armor", "<#46C392>Forest Helmet", "chainmail_helmet", { lore: ["<gray>Set bonus: <green>Regeneration I"] }),
    I("forest_chestplate", "nexo_armor", "<#46C392>Forest Chestplate", "chainmail_chestplate", { lore: ["<gray>Set bonus: <green>Regeneration I"] }),
    I("forest_leggings", "nexo_armor", "<#46C392>Forest Leggings", "chainmail_leggings", { lore: ["<gray>Set bonus: <green>Regeneration I"] }),
    I("forest_boots", "nexo_armor", "<#46C392>Forest Boots", "chainmail_boots", { lore: ["<gray>Set bonus: <green>Regeneration I"] }),
    I("forest_elytra", "nexo_armor", "<gradient:#46C392:#A855F7>Forest Elytra", "elytra"),
    I("forest_wolf_armor", "nexo_armor", "<#46C392>Forest Wolf Armor", "wolf_armor"),
    I("forest_horse_armor", "nexo_armor", "<#46C392>Forest Horse Armor", "diamond_horse_armor"),
    I("directory_icon", "gui_icons", "<#D5D6D8>Directory", "paper"),
    F("arm_chair", "<#C9A27A>Arm Chair", { seats: 1 }), F("sofa", "<#C9A27A>Sofa", { seats: 2, hitbox: 3, rotatable: false }),
    F("coffee_table", "<#C9A27A>Coffee Table", { hitbox: 2, rotatable: false }), F("end_table", "<#C9A27A>End Table", { rotatable: false }),
    F("storage_chest", "<#C9A27A>Storage Chest", { type: "STORAGE", hitbox: 2, rotatable: false }), F("table_lamp", "<#FFE08A>Table Lamp", { light: 15, rotatable: false }),
    F("double_bed", "<#C9A27A>Double Bed", { rotatable: false }), F("large_wooden_door", "<#C9A27A>Large Wooden Door", { hitbox: "0..1,0..2,0" }),
  ];
  return { loaded: true, items, files: [], textures: 55 };
}
