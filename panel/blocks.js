/* NyxCore — blocs du jeu dessinés en cube (1.3).
    : les icônes des blocs pleins sont rendues comme dans l'inventaire de
   Minecraft (cube vu de biais : dessus clair, flanc gauche à 80 %, flanc droit à 60 %), à partir des vraies textures du
   jeu (assets/mc/block). Les blocs qui ne sont pas des cubes (dalles, escaliers, fleurs, torches, portes…) et les objets
   gardent leur image à plat.
   Partagé avec la carte 3D (x/voxel.js) : faces de chaque bloc (dessus, côté, dessous), teintes d'herbe et de feuillage
   par biome, peinture d'une face 16×16.
   itemIcon(id) (player.js) est enveloppée : la première fois, l'icône s'affiche à plat le temps que le cube soit dessiné
   (images chargées), puis toutes les icônes de ce bloc passent en cube ; ensuite, le cube sort du cache directement. */
"use strict";

/* ---------- textures et faces ---------- */
const BLOCK_TINT = { // teintes du jeu par biome : herbe, feuillage (approchées des couleurs de Minecraft)
  plains: ["#91bd59", "#77ab2f"], sunflower_plains: ["#91bd59", "#77ab2f"], meadow: ["#83bb6d", "#63a948"], forest: ["#79c05a", "#59ae30"],
  flower_forest: ["#79c05a", "#59ae30"], birch_forest: ["#88bb67", "#6ba941"], old_growth_birch_forest: ["#88bb67", "#6ba941"],
  dark_forest: ["#507a32", "#59ae30"], taiga: ["#86b783", "#68a464"], snowy_taiga: ["#80b497", "#60a17b"], old_growth_pine_taiga: ["#86b87f", "#68a55f"],
  old_growth_spruce_taiga: ["#86b783", "#68a464"], snowy_plains: ["#80b497", "#60a17b"], ice_spikes: ["#80b497", "#60a17b"], grove: ["#80b497", "#60a17b"],
  jungle: ["#59c93c", "#30bb0b"], sparse_jungle: ["#64c73f", "#3eb80f"], bamboo_jungle: ["#59c93c", "#30bb0b"], swamp: ["#6a7039", "#6a7039"],
  mangrove_swamp: ["#6a7039", "#8db127"], savanna: ["#bfb755", "#aea42a"], savanna_plateau: ["#bfb755", "#aea42a"], desert: ["#bfb755", "#aea42a"],
  badlands: ["#90814d", "#9e814d"], wooded_badlands: ["#90814d", "#9e814d"], beach: ["#91bd59", "#77ab2f"], river: ["#8eb971", "#71a74d"],
  cherry_grove: ["#b6db61", "#b6db61"], windswept_hills: ["#8ab689", "#6da36b"], stony_peaks: ["#9abe4b", "#82ac1e"], mushroom_fields: ["#55c93f", "#2bbb0f"],
};
const blockImgs = new Map();
function blockImg(url) {
  if (!url) return Promise.resolve(null);
  if (!blockImgs.has(url)) blockImgs.set(url, new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = url; }));
  return blockImgs.get(url);
}
const blockUrl = (n) => (TEX.block.has(n) ? `assets/mc/block/${n}.png` : null);
/** Les trois faces d'un bloc (dessus, côté, dessous) : noms de textures, teinte (herbe, feuillage, eau), calque. */
function blockFaces(n) {
  const has = (v) => TEX.block.has(v);
  const base = n.replace(/^stripped_(.*)_(wood|hyphae)$/, (m, a, w) => `stripped_${a}_${w === "wood" ? "log" : "stem"}`)
    .replace(/_(wood|hyphae)$/, (m, w) => (w === "wood" ? "_log" : "_stem"));
  if (n === "grass_block") return { top: "grass_block_top", side: "grass_block_side", bottom: "dirt", tint: { top: "grass" }, overlay: "grass_block_side_overlay" };
  if (n === "water") return { top: "water_still", side: "water_still", bottom: "water_still", tint: { all: "water" }, alpha: .78 };
  if (n === "lava") return { top: "lava_still", side: "lava_still", bottom: "lava_still" };
  if (/_leaves$/.test(n)) return { top: n, side: n, bottom: n, tint: /cherry|azalea|pale_oak/.test(n) ? null : { all: n.startsWith("spruce") ? "spruce" : n.startsWith("birch") ? "birch" : "foliage" }, cut: true };
  if (n === "snow") return { top: "snow", side: "snow", bottom: "snow" };
  if (n === "dirt_path") return { top: "dirt_path_top", side: "dirt_path_side", bottom: "dirt" };
  if (n === "podzol" || n === "mycelium") return { top: `${n}_top`, side: `${n}_side`, bottom: "dirt" };
  if (n === "farmland") return { top: "farmland", side: "dirt", bottom: "dirt" };
  if (/_slab$|_stairs$/.test(n)) { const b = n.replace(/_(slab|stairs)$/, ""); const m = [b, `${b}s`, b.replace(/_brick$/, "_bricks"), `${b}_planks`].find(has) || b; return blockFaces(m); }
  const top = [`${base}_top`, base].find(has), side = [`${base}_side`, base, `${base}_front`].find(has), bottom = [`${base}_bottom`, `${base}_top`, base].find(has);
  return { top: top || side, side: side || top, bottom: bottom || top || side };
}
function blockTint(kind, bio) {
  if (!kind) return null;
  if (kind === "water") return "#3f76e4";
  if (kind === "spruce") return "#619961";
  if (kind === "birch") return "#80a755";
  const c = BLOCK_TINT[bio] || BLOCK_TINT.plains;
  return kind === "grass" ? c[0] : c[1];
}
/** Une face 16×16 (première image des textures animées), teintée, avec son calque teinté par-dessus (herbe). */
async function blockFace(name, tint, overlay, overlayTint) {
  const img = await blockImg(name && blockUrl(name));
  const cv = document.createElement("canvas"); cv.width = cv.height = 16;
  const g = cv.getContext("2d"); g.imageSmoothingEnabled = false;
  const draw = (i) => g.drawImage(i, 0, 0, i.width, i.width, 0, 0, 16, 16);
  if (img) draw(img); else { g.fillStyle = "#7d7a80"; g.fillRect(0, 0, 16, 16); }
  if (tint && img) {
    g.globalCompositeOperation = "multiply"; g.fillStyle = tint; g.fillRect(0, 0, 16, 16);
    g.globalCompositeOperation = "destination-in"; draw(img); g.globalCompositeOperation = "source-over";
  }
  if (overlay) {
    const o = await blockImg(blockUrl(overlay));
    if (o) {
      const oc = document.createElement("canvas"); oc.width = oc.height = 16; const og = oc.getContext("2d");
      og.drawImage(o, 0, 0, 16, 16); og.globalCompositeOperation = "multiply"; og.fillStyle = overlayTint; og.fillRect(0, 0, 16, 16);
      og.globalCompositeOperation = "destination-in"; og.drawImage(o, 0, 0, 16, 16);
      g.drawImage(oc, 0, 0);
    }
  }
  return cv;
}

/* ---------- icônes en cube ---------- */
/** Blocs qui ne sont pas des cubes : leur icône reste à plat. */
const NOT_CUBE = /(slab|stairs|fence|_wall$|pane|door|trapdoor|torch|lantern|_sapling|flower|tulip|dandelion|poppy|orchid|allium|bluet|daisy|cornflower|lily|rose|peony|lilac|_bush|^fern$|^short_grass$|^tall_grass$|carpet|rail|button|pressure_plate|_sign|banner|_bed$|^chest$|ender_chest|chain|bars|ladder|vine|_coral|kelp|seagrass|candle|lever|repeater|comparator|hopper|cauldron|anvil|bell|campfire|scaffolding|cobweb|mushroom$|fungus|roots|sprouts|_head$|_skull$|dripleaf|azalea$|sugar_cane|bamboo$|cactus|cake|brewing_stand|enchanting_table|lectern|grindstone|stonecutter|end_rod|lightning_rod|pointed_dripstone|amethyst_bud|amethyst_cluster|sea_pickle|turtle_egg|frogspawn|snow$|_plate$|^water$|^lava$|crop|wheat|carrots|potatoes|beetroots|stem$|_pot$|flower_pot|^tripwire|^string$|^redstone_wire$|^fire$|portal$|^glow_lichen$|^sculk_vein$|^moss_carpet$|^leaf_litter$|petals|wildflowers|^light$|^barrier$|^structure_void$)/;
const CUBES = new Map();   // id → adresse data: du cube dessiné
const CUBING = new Set();  // en cours de dessin
/** Ce bloc s'affiche-t-il en cube ? (il a des textures de bloc et pas d'image d'objet à lui) */
function cubeable(id) {
  if (!id || NOT_CUBE.test(id) || TEX.item.has(id)) return false;
  const f = blockFaces(id);
  return !!(f.top && f.side && TEX.block.has(f.top) && TEX.block.has(f.side));
}
/** Dessine le cube (64×64, vue de l'inventaire du jeu), le met en cache et met à jour les icônes déjà à l'écran. */
async function cubeDraw(id) {
  if (CUBES.has(id) || CUBING.has(id)) return;
  CUBING.add(id);
  try {
    const f = blockFaces(id);
    const all = f.tint && f.tint.all ? blockTint(f.tint.all) : null;
    const [top, side] = await Promise.all([
      blockFace(f.top, all || (f.tint && f.tint.top ? blockTint(f.tint.top) : null)),
      blockFace(f.side, all, f.overlay, f.overlay ? blockTint("grass") : null),
    ]);
    const S = 64, cv = document.createElement("canvas"); cv.width = cv.height = S;
    const g = cv.getContext("2d"); g.imageSmoothingEnabled = false;
    // une face : sa texture posée par une transformation affine, assombrie sur ses seuls pixels (trous des feuilles gardés)
    const face = (tex, m, shade) => {
      const fc = document.createElement("canvas"); fc.width = fc.height = S; const fg = fc.getContext("2d");
      fg.imageSmoothingEnabled = false; fg.setTransform(...m); fg.drawImage(tex, 0, 0, 16, 16);
      if (shade < 1) { fg.setTransform(1, 0, 0, 1, 0, 0); fg.globalCompositeOperation = "source-atop"; fg.fillStyle = `rgba(0,0,0,${1 - shade})`; fg.fillRect(0, 0, S, S); }
      g.drawImage(fc, 0, 0);
    };
    // cube isométrique 2:1 dans 64×64 : dessus (32,0)-(64,16)-(32,32)-(0,16), flancs de 32 px de haut
    face(side, [2, 1, 0, 2, 0, 16], .8);   // flanc gauche (sud)
    face(side, [2, -1, 0, 2, 32, 32], .6); // flanc droit (est)
    face(top, [2, 1, -2, 1, 32, 0], 1);    // dessus
    const url = cv.toDataURL("image/png");
    CUBES.set(id, url);
    document.querySelectorAll(`.mci[data-cube="${CSS.escape(id)}"]`).forEach((el) => { el.style.backgroundImage = `url('${url}')`; el.classList.add("cube"); });
  } finally { CUBING.delete(id); }
}
/* itemIcon de player.js : les blocs pleins en cube */
const flatItemIcon = itemIcon;
// eslint-disable-next-line no-func-assign
itemIcon = function (id, cls = "") {
  if (!id || !TEX.block.size || !cubeable(id)) return flatItemIcon(id, cls);
  const url = CUBES.get(id);
  if (url) return `<span class="mci cube ${cls}" data-cube="${esc(id)}" style="background-image:url('${url}')"></span>`;
  setTimeout(() => cubeDraw(id), 0);
  return flatItemIcon(id, cls).replace('<span class="mci', `<span data-cube="${esc(id)}" class="mci`);
};
