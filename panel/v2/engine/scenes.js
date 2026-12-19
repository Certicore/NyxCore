/* NyxCore — les scènes : l'illustration vivante de chaque page.
   Idée : chaque page du panneau est un LIEU, bâti en vrais blocs. La balise = Tableau (son faisceau
   dit la santé du serveur), l'autel du bloc de commande = Console, la tour de guet = Performance, l'atelier =
   Réglages, l'étal = Modules, le portail = Intégrations ; plus le lutrin (Journal) et la grille (Accès). Au-dessus de
   chaque lieu flotte l'objet de son onglet, en 3D, comme un objet lâché au sol dans le jeu.
   - Stage : un seul rendu 3D derrière l'interface ; chaque page lui prête un emplacement et la scène s'y cadre seule.
   - place:<page> : le lieu de la page, seul sur son îlot, en illustration de la page.
   - heros : le joueur choisi sur son estrade, avec son skin seul.
   - chunk:<clé> : un chunk lourd de la page Performance (décrit par setChunk), avec ses points chauds.
   L'accueil n'est plus une scène : c'est la carte en pixels d'accueil.js. */
import { THREE, MC, loadImg, hash, clamp, Atlas, Voxels, voxelMesh, Strip, Hero, itemMesh, Particles, glow, runeRing, mk } from "./monde.js";

const GRASS = "#84b65a", ETHER = 0xe48ef0;
const TILES = {
  grass_top: ["grass_block_top", GRASS], grass_side: ["grass_block_side", null, "grass_block_side_overlay", GRASS],
  dirt: "dirt", stone: "stone", cobble: "cobblestone", mossy: "mossy_cobblestone",
  andesite: "andesite", deep: "deepslate", tuff: "tuff", bricks: "stone_bricks", mossbricks: "mossy_stone_bricks", chis: "chiseled_stone_bricks",
  dtiles: "deepslate_tiles", dbricks: "deepslate_bricks", dchis: "chiseled_deepslate", pdeep: "polished_deepslate",
  black: "polished_blackstone", bbricks: "polished_blackstone_bricks", gilded: "gilded_blackstone", ameth: "amethyst_block", budding: "budding_amethyst",
  planks: "spruce_planks", slog: "spruce_log",
  wool_p: "purple_wool", wool_w: "white_wool", barrel_s: "barrel_side", barrel_t: "barrel_top", craft_t: "crafting_table_top", craft_f: "crafting_table_front",
  beacon: "beacon", obsidian: "obsidian", crying: "crying_obsidian", anvil: "anvil",
  shelf_s: "bookshelf", cshelf_s: "chiseled_bookshelf_occupied", lectern: "lectern_top", bars: "iron_bars",
  lant_s: ["lantern", null, null, null, [0, 2, 6, 7]], allium: "allium", tuft: ["short_grass", GRASS],
  netherrack: "netherrack", endstone: "end_stone", nbricks: "nether_bricks", hopper_s: "hopper_outside", hopper_t: "hopper_top", hay_s: "hay_block_side", hay_t: "hay_block_top",
  farm_t: "farmland_moist", wheat: "wheat_stage7", rail: "rail",
};
const one = (t, o) => ({ t, s: t, b: t, ...o });
const DEFS = {
  grass: { t: "grass_top", s: "grass_side", b: "dirt" },
  barrel: { t: "barrel_t", s: "barrel_s", b: "barrel_t" }, craft: { t: "craft_t", s: "craft_f", b: "planks" },
  shelf: { t: "planks", s: "shelf_s", b: "planks" }, cshelf: { t: "planks", s: "cshelf_s", b: "planks" },
  hopper: { t: "hopper_t", s: "hopper_s", b: "hopper_s" }, hay: { t: "hay_t", s: "hay_s", b: "hay_t" }, farmland: { t: "farm_t", s: "dirt", b: "dirt" },
};
for (const k of ["dirt", "stone", "cobble", "mossy", "andesite", "deep", "tuff", "bricks", "mossbricks", "chis", "dtiles", "dbricks", "dchis", "pdeep", "black", "bbricks", "gilded", "ameth", "budding", "planks", "wool_p", "wool_w", "beacon", "obsidian", "crying", "netherrack", "endstone", "nbricks"]) DEFS[k] = one(k);
/** L'objet qui flotte au-dessus de chaque lieu : celui de son onglet. */
const ITEM = { tableau: "recovery_compass_16", heros: "totem_of_undying", console: "writable_book", perf: "spyglass", reglages: "comparator", modules: "chest_minecart", integrations: "nether_star", journal: "book", acces: "trial_key" };

let shared;
const assets = () => (shared ??= (async () => {
  const atlas = new Atlas(), names = { ameth: "amethyst_block", cmdF: "command_block_front", cmdS: "command_block_side", cmdB: "command_block_back", portal: "nether_portal" };
  const keys = Object.keys(names), letters = "abcdefghijklmnopqrstuvwxyz".split("");
  const [, imgs, glyphs] = await Promise.all([atlas.load(TILES), Promise.all(keys.map((k) => loadImg(`${MC}block/${names[k]}.png`))), Promise.all(letters.map((c) => loadImg(`${MC}particle/sga_${c}.png`)))]);
  return { atlas, img: Object.fromEntries(keys.map((k, i) => [k, imgs[i]])), glyphs };
})());
const itemImgs = new Map(), itemImage = (id) => { if (!itemImgs.has(id)) itemImgs.set(id, loadImg(`${MC}item/${id}.png`)); return itemImgs.get(id); };
const rnd = (k = 1) => (Math.random() - .5) * 2 * k;

/** Caméra qui tourne autour d'un point : glisser, élan, léger balancement, profondeur à la souris. */
function orbiter(target, { yaw = 0, pitch = .4, sway = .05, par = .09 } = {}) {
  const o = { yaw, vy: 0, held: false, target };
  o.place = (cam, dist, ptr, dt, t) => {
    if (!o.held) { o.yaw += o.vy * dt; o.vy *= Math.pow(.04, dt); }
    const y = o.yaw + Math.sin(t * .22) * sway + ptr.x * par, p = pitch - ptr.y * par * .4;
    cam.position.set(target.x + Math.sin(y) * Math.cos(p) * dist, target.y + Math.sin(p) * dist, target.z + Math.cos(y) * Math.cos(p) * dist);
    cam.lookAt(target);
  };
  return o;
}
function sun(color, power, pos, size, map = 2048) {
  const l = new THREE.DirectionalLight(color, power); l.position.set(...pos); l.castShadow = true;
  Object.assign(l.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 1, far: 80 });
  l.shadow.mapSize.set(map, map); l.shadow.bias = -.0005; l.shadow.normalBias = .04;
  return l;
}
/** Nuit claire : ciel lilas, lune violette derrière (elle détoure les blocs), appoint chaud devant. */
function nightLights(scene, size, map) {
  scene.add(new THREE.HemisphereLight(0x9c93d6, 0x2a1d36, 1.25));
  const moon = sun(0xb3a8ff, 1.9, [-10, 15, -8], size, map); scene.add(moon, moon.target);
  const fill = new THREE.DirectionalLight(0xffdcc4, .6); fill.position.set(6, 5, 12); scene.add(fill);
}

/* ================================================================== terrain == */
/** Une île flottante : herbe, terre, pierre, pointe d'ardoise et d'améthyste. Rend la hauteur du sol de chaque colonne. */
function island(v, cx, cz, R, { seed = 0, deep = 5.4 } = {}) {
  const top = new Map(), n = Math.ceil(R) + 3, wob = Math.min(1, R / 7);
  for (let x = Math.floor(cx) - n; x <= cx + n; x++) for (let z = Math.floor(cz) - n; z <= cz + n; z++) {
    const dx = x + .5 - cx, dz = z + .5 - cz, r = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
    const edge = R + (Math.sin(a * 3 + 1 + seed) * .7 + Math.sin(a * 5 + 2.4 + seed * 2) * .45) * wob + (hash(x, z, seed) - .5) * .5;
    if (r > edge) continue;
    const k = 1 - (r / edge) ** 2, depth = 1 + Math.floor(k * deep + hash(x, 9 + seed, z) * 1.7 + (hash(x * 3, 2 + seed, z * 3) > .93 ? 2.6 : 0));
    for (let d = 1; d <= depth; d++) {
      const h = hash(x, d + seed, z);
      v.set(x, -d, z, d === 1 ? "grass" : d <= 2 ? "dirt" : d === depth && k > .45 && h > .45 ? (h > .8 ? "budding" : "ameth") : d > 4 ? (h > .8 ? "tuff" : "deep") : h > .86 ? "mossy" : h > .7 ? "cobble" : h > .6 ? "andesite" : "stone");
    }
    top.set(`${x},${z}`, 0);
  }
  return top;
}
/** Ce qu'on pose doit avoir de la terre dessous, même au bord de l'île. */
function land(v, top, x0, z0, x1, z1) {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (!top.has(`${x},${z}`)) { v.set(x, -1, z, "grass").set(x, -2, z, "dirt").set(x, -3, z, "stone"); top.set(`${x},${z}`, 0); }
}
/** Herbes et alliums sur l'herbe restée libre. */
function flora(v, top, keep) {
  for (const key of top.keys()) {
    const [x, z] = key.split(",").map(Number), g = top.get(key), h = hash(x, 31, z);
    if (g < 0 || v.get(x, g, z) || v.get(x, g - 1, z) !== "grass" || !keep(x, z)) continue;
    if (v.boxes.some((b) => b.a[0] < x + 1 && b.b[0] > x && b.a[2] < z + 1 && b.b[2] > z && b.a[1] < g + 1)) continue;
    if (h > .93) v.cross(x, g, z, "allium", .9); else if (h > .7) v.cross(x, g, z, "tuft", .8);
  }
}
const post = (v, x0, z0, x1, z1, y0, y1, tile, o) => { for (let y = y0; y < y1 - .001; y++) v.box(x0, y, z0, x1, Math.min(y + 1, y1), z1, tile, o); };
const lantern = (v, x, y, z) => v.box(x - .19, y, z - .19, x + .19, y + .44, z + .19, "lant_s", { full: true, shade: 1.5 });

/* ================================================================== les lieux == */
/* (v, x, z, g) : bâtit le lieu sur la case (x, z), sol à la hauteur g. Rend : h (hauteur), r (rayon), item (où
   flotte l'objet, depuis le centre de la case), fx (pièces animées), lamps (lueurs), cx (décalage du centre). */
const PLACES = {
  tableau(v, x, z, g) {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) v.set(x + a, g, z + b, hash(x + a, z + b, 3) > .6 ? "mossbricks" : "bricks");
    v.set(x, g + 1, z, "chis").set(x, g + 2, z, "beacon");
    return { h: 3, r: 1.7, item: [0, 4.7, 0], fx: [["beam", 0, 3, 0]] };
  },
  console(v, x, z, g) {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) v.set(x + a, g, z + b, a && b ? "bbricks" : "dtiles");
    v.set(x, g + 1, z, "dchis");
    return { h: 3.4, r: 1.7, item: null, fx: [["cmd", 0, 2.8, 0]] };
  },
  perf(v, x, z, g) {
    const C = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    for (const [a, b] of C) post(v, x + .5 + a * 1.08 - .14, z + .5 + b * 1.08 - .14, x + .5 + a * 1.08 + .14, z + .5 + b * 1.08 + .14, g, g + 3.4, "slog");
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) v.box(x + a, g + 3.4, z + b, x + a + 1, g + 3.65, z + b + 1, "planks");
    for (let a = -1; a <= 1; a++) {
      v.box(x + a, g + 4.05, z - 1, x + a + 1, g + 4.2, z - .88, "planks", { shade: .8 }).box(x + a, g + 4.05, z + 1.88, x + a + 1, g + 4.2, z + 2, "planks", { shade: .8 });
      v.box(x - 1, g + 4.05, z + a, x - .88, g + 4.2, z + a + 1, "planks", { shade: .8 }).box(x + 1.88, g + 4.05, z + a, x + 2, g + 4.2, z + a + 1, "planks", { shade: .8 });
    }
    for (const [a, b] of C) v.box(x + .5 + a * 1.44 - .07, g + 3.65, z + .5 + b * 1.44 - .07, x + .5 + a * 1.44 + .07, g + 4.2, z + .5 + b * 1.44 + .07, "slog");
    v.set(x, g, z, "barrel"); lantern(v, x + 1.5, g + 3.65, z + 1.5);
    return { h: 4.3, r: 1.9, item: [0, 5.4, 0], lamps: [[1, 3.9, 1]] };
  },
  reglages(v, x, z, g) {
    v.set(x, g, z, "craft").set(x + 1, g, z, "barrel");
    v.box(x - .8, g, z + .15, x - .2, g + .3, z + .85, "anvil").box(x - .68, g + .3, z + .3, x - .32, g + .5, z + .7, "anvil", { shade: .8 }).box(x - .9, g + .5, z + .2, x - .1, g + .75, z + .8, "anvil");
    for (const [a, b] of [[-.95, -.45], [1.75, -.45], [-.95, 1.25], [1.75, 1.25]]) post(v, x + a, z + b, x + a + .2, z + b + .2, g, g + 2.3, "slog");
    for (let a = -1; a <= 1; a++) for (const b of [0, 1]) v.box(x + a, g + 2.3, z - .6 + b * 1.1, x + a + 1, g + 2.5, z + .5 + b * 1.1, "planks");
    lantern(v, x + .5, g + 1.86, z + .5);
    return { h: 2.6, r: 1.9, item: [0, 3.7, 0], lamps: [[0, 2.05, 0]] };
  },
  modules(v, x, z, g) {
    v.set(x - 1, g, z, "barrel").set(x, g, z, "barrel").set(x + 1, g, z, "barrel").set(x + 1, g, z + 1, "barrel");
    v.box(x + .16, g + 1, z + .2, x + .76, g + 1.55, z + .8, "barrel_s", { full: true });
    for (const [a, b] of [[-.95, -.6], [1.75, -.6], [-.95, 1.5], [1.75, 1.5]]) post(v, x + a, z + b, x + a + .2, z + b + .2, g, g + 2.6, "slog");
    for (let a = -1; a <= 1; a++) for (const b of [0, 1]) v.box(x + a, g + 2.6 + b * .22, z - .7 + b * 1.2, x + a + 1, g + 2.84 + b * .22, z + .5 + b * 1.2, (a + 3) % 2 ? "wool_w" : "wool_p");
    return { h: 3.1, r: 1.9, item: [0, 4.3, .3] };
  },
  integrations(v, x, z, g) {
    for (let a = -1; a <= 2; a++) for (let b = 0; b <= 4; b++) if (a === -1 || a === 2 || b === 0 || b === 4) v.set(x + a, g + b, z, hash(a, b, 9) > .7 ? "crying" : "obsidian");
    return { h: 5, r: 2.2, cx: .5, item: [.5, 6.1, 0], fx: [["portal", .5, 2.5, 0]] };
  },
  journal(v, x, z, g) {
    v.set(x - 1, g, z, "shelf").set(x - 1, g + 1, z, "cshelf").set(x + 1, g, z, "cshelf");
    v.box(x + .28, g, z + .28, x + .72, g + .85, z + .72, "planks").box(x + .06, g + .85, z + .12, x + .94, g + 1.02, z + .88, "lectern", { full: true });
    lantern(v, x + 1.5, g + 1, z + .5);
    return { h: 2.2, r: 1.7, item: [0, 2.6, 0], lamps: [[1, 1.25, 0]] };
  },
  acces(v, x, z, g) {
    for (let b = 0; b <= 2; b++) v.set(x - 1, g + b, z, b === 1 ? "mossbricks" : "bricks").set(x + 1, g + b, z, "bricks");
    for (let a = -1; a <= 1; a++) v.set(x + a, g + 3, z, a ? "bricks" : "chis");
    for (let b = 0; b <= 2; b++) v.box(x, g + b, z + .44, x + 1, g + b + 1, z + .56, "bars", { full: true });
    return { h: 4, r: 1.7, item: [0, 5.2, 0] };
  },
};
function mkStation(key, v, x, z, g) {
  const p = PLACES[key](v, x, z, g);
  return { key, ox: x + .5, oy: g, oz: z + .5, ax: x + .5 + (p.cx || 0), k: 0, hot: 0, live: [], ...p };
}

/* ------------------------------------------------------------------ pièces animées des lieux -- */
let beamTex;
function fxBeam(g, x, y, z, H = 15) {
  if (!beamTex) { const c = mk(8, 256), k = c.getContext("2d"), gr = k.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(.35, "rgba(255,255,255,.55)"); gr.addColorStop(1, "rgba(255,255,255,1)"); k.fillStyle = gr; k.fillRect(0, 0, 8, 256); beamTex = new THREE.CanvasTexture(c); }
  const mat = new THREE.MeshBasicMaterial({ map: beamTex, color: 0xf1e4f7, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), halo = mat.clone();
  const b = new THREE.Group(); for (const r of [0, Math.PI / 2]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(.5, H), mat), h = new THREE.Mesh(new THREE.PlaneGeometry(2.2, H), halo); m.rotation.y = h.rotation.y = r; b.add(m, h); }
  const spot = glow(0xf1e4f7, 3.4, 0); spot.position.set(x, y - .4, z); g.add(b, spot); b.position.set(x, y, z);
  const col = new THREE.Color(0xf1e4f7), goal = new THREE.Color(0xf1e4f7); let acc = 0;
  return { goal, tick(t, dt, on, parts, o) {
    col.lerp(goal, Math.min(1, dt * 3)); mat.color.copy(col); halo.color.copy(col); spot.material.color.copy(col);
    mat.opacity = on * (.7 + Math.sin(t * 2.2) * .1); halo.opacity = on * .1; spot.material.opacity = .8 * on; b.scale.set(1, Math.max(.001, on), 1); b.position.y = y + H / 2 * on;
    if (on > .9) for (acc += dt * 5; acc > 1; acc--) parts.emit({ x: o.x + x + rnd(.3), y: o.y + y + Math.random() * 2, z: o.z + z + rnd(.3), vy: 1.6, life: 2.2, size: .05, col: [col.r, col.g, col.b], a: .9, tw: 8 });
  } };
}
function fxPortal(A, g, x, y, z, w = 2, h = 3) {
  const strip = new Strip(A.img.portal, { fps: 16, flipY: true }); strip.tex.wrapS = strip.tex.wrapT = THREE.RepeatWrapping;
  const geo = new THREE.PlaneGeometry(w, h), uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: strip.tex, transparent: true, opacity: 0, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }));
  m.position.set(x, y, z); const halo = glow(0xa64dff, 6.5, 0); halo.position.set(x, y, z + .15);
  const light = new THREE.PointLight(0xa64dff, 0, 9, 1.6); light.position.set(x, y, z + .9); g.add(m, halo, light); let acc = 0;
  return { tick(t, dt, on, parts, o) {
    strip.tick(t); m.material.opacity = .92 * on; m.scale.set(1, Math.max(.001, on), 1); halo.material.opacity = .42 * on * (.9 + Math.sin(t * 2) * .1); light.intensity = 24 * on;
    if (on > .9) for (acc += dt * 7; acc > 1; acc--) parts.emit({ x: o.x + x + rnd(w / 2), y: o.y + y + rnd(h / 2), z: o.z + z + .15, vz: .5 + Math.random() * .6, vy: rnd(.2), life: 1.6, size: .055, col: [.74, .42, 1], a: .95, tw: 6 });
  } };
}
function fxCmd(A, g, x, y, z, size = .9) {
  const strips = [new Strip(A.img.cmdS, { fps: 4, flipY: true }), new Strip(A.img.cmdF, { fps: 4, flipY: true }), new Strip(A.img.cmdB, { fps: 4, flipY: true })];
  const face = (k) => new THREE.MeshStandardMaterial({ map: strips[k].tex, roughness: .55, metalness: .15, emissive: 0xff8a3c, emissiveMap: strips[k].tex, emissiveIntensity: .35 });
  const block = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), [face(0), face(0), face(0), face(0), face(1), face(2)]); block.castShadow = true;
  const halo = glow(0xff9a4a, size * 4.4, 0); g.add(block, halo); let kick = -9;
  return { pulse(t) { kick = t; }, tick(t, dt, on) {
    const k = clamp(1 - (t - kick) / .5); strips.forEach((s) => s.tick(t));
    block.position.set(x, y + Math.sin(t * 1.1) * .14 + k * .25, z); block.rotation.set(Math.sin(t * .6) * .12, t * .45 + k * 2, Math.sin(t * .47) * .1); block.scale.setScalar(Math.max(.001, on) * (1 + k * .14));
    halo.position.copy(block.position); halo.material.opacity = (.32 + k * .5) * on;
  } };
}
function fxLamp(g, x, y, z, s = 2.6) { const h = glow(0xffb65c, s, 0); h.position.set(x, y, z); g.add(h); return { tick(t, dt, on) { h.material.opacity = .7 * on * (.9 + Math.sin(t * 6 + x * 2) * .1); } }; }
/** L'objet de l'onglet, épais d'un pixel, qui tourne et flotte comme un objet lâché ; il grossit quand le lieu réagit. */
function fxItem(image, g, x, y, z, size = 1.15) {
  const m = itemMesh(image, true), halo = glow(ETHER, size * 2.6, 0), pivot = new THREE.Group(); m.castShadow = false;
  pivot.position.set(x, y, z); pivot.add(m, halo); g.add(pivot); let a = x * 2;
  return { pivot, tick(t, dt, on, hot = 0) {
    a += dt * (1 + hot * 3.2); m.rotation.y = a; m.scale.setScalar(size / 16 * Math.max(.001, on) * (1 + hot * .38));
    pivot.position.y = y + Math.sin(t * 1.6 + x * 2) * .14 + hot * .3; halo.material.opacity = on * (.26 + hot * .5);
  } };
}
/** Pose les pièces animées d'un lieu, son objet et son cercle de runes. */
async function dress(st, g, A) {
  for (const [kind, dx, dy, dz] of st.fx || []) {
    const p = [g, st.ox + dx, st.oy + dy, st.oz + dz], f = kind === "beam" ? fxBeam(...p) : kind === "cmd" ? fxCmd(A, ...p) : fxPortal(A, ...p);
    st.live.push(f); st[kind] = f;
  }
  for (const [dx, dy, dz] of st.lamps || []) st.live.push(fxLamp(g, st.ox + dx, st.oy + dy, st.oz + dz));
  if (st.item) st.icon = fxItem(await itemImage(ITEM[st.key]), g, st.ox + st.item[0], st.oy + st.item[1], st.oz + st.item[2]);
  st.ring = runeRing(A.glyphs, st.r + .6, 16, ETHER, 0); st.ring.position.set(st.ax, st.oy + .05, st.oz); g.add(st.ring);
}
const ZERO = { x: 0, y: 0, z: 0 };
function tickStation(st, t, dt, on, parts, o = ZERO, idle = .14) {
  st.k += (st.hot - st.k) * Math.min(1, dt * 9);
  for (const f of st.live) f.tick(t, dt, on, parts, o);
  st.icon?.tick(t, dt, on, st.k);
  st.ring.rotation.z = t * .25; st.ring.material.opacity = on * (idle + st.k * .75);
}
const healthColor = (lv) => (lv === "bad" ? 0xff5a48 : lv === "warn" ? 0xf5c74b : 0xf1e4f7);

/* ================================================================== l'îlot d'un lieu == */
async function makeIslet(A, key, uT, R = 3) {
  const v = new Voxels(A.atlas, DEFS), seed = key.length * 7.3 + key.charCodeAt(0), top = island(v, .5, .5, R, { seed, deep: 3.4 });
  land(v, top, -2, -1, 2, 1);
  const st = mkStation(key, v, 0, 0, 0);
  flora(v, top, (x, z) => Math.hypot(x + .5 - st.ax, z + .5 - st.oz) > st.r + .2);
  const group = new THREE.Group(); group.add(voxelMesh(v.build((x, y, z) => Math.hypot(x - .5, z - .5) * .1 + Math.max(0, y) * .06 + Math.max(0, -y) * .03), A.atlas, uT));
  await dress(st, group, A);
  const under = glow(ETHER, R * 2.6, .26); under.position.set(.5, -R * .9, .5); group.add(under);
  return { group, st };
}

/* ================================================================== le lieu d'une page, seul sur son îlot == */
async function place(key) {
  const A = await assets();
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(22, 1, 1, 200), world = new THREE.Group(); scene.add(world);
  const uT = { value: -1 }, big = key === "integrations";
  const { group, st } = await makeIslet(A, key, uT, big ? 3.3 : 3);
  world.add(group); nightLights(scene, 7, 1024);
  const rim = new THREE.PointLight(ETHER, 16, 12, 1.8); rim.position.set(.5, -4, 2.5); world.add(rim);
  const parts = new Particles(320); world.add(parts.points);
  let born = 0, mote = 0, logo = null, want = null, lk = 0;
  const loader = new THREE.TextureLoader(), logos = new Map();
  const s = { scene, cam, fit: { w: big ? 8.4 : 7.4, h: Math.max(6.4, st.h + 3.8) }, cy: .5, orb: orbiter(new THREE.Vector3(st.ax, st.h * .5 + .2, .5), { yaw: .55, pitch: .3, sway: .12 }) };
  s.enter = (stage) => { born = stage.t; uT.value = 0; };
  s.setHealth = (lv) => st.beam?.goal.set(healthColor(lv));
  /** La tuile du lieu est survolée (accueil en mosaïque) : son objet tourne plus vite, son cercle de runes s'allume. */
  s.setHot = (on) => { st.hot = on ? 1 : 0; };
  /** Intégrations : le logo du plugin survolé sort du portail (url vide : il y retourne). pixel : image d'objet du jeu. */
  s.summon = (url, pixel) => {
    if (url === want) return; want = url; if (!url) return;
    if (!logos.has(url)) { const t = loader.load(url); t.colorSpace = THREE.SRGBColorSpace; if (pixel) t.magFilter = THREE.NearestFilter; logos.set(url, t); }
    if (!logo) { logo = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, toneMapped: false, depthTest: false })); logo.renderOrder = 5; world.add(logo); }
    logo.material.map = logos.get(url); logo.material.needsUpdate = true; lk = Math.min(lk, .25); st.hot = 1;
    const at = st.portal ? [st.ox + .5, st.oy + 2.5, st.oz + .2] : [st.ox + (st.item?.[0] || 0), st.oy + (st.item?.[1] || st.h + 1), st.oz + (st.item?.[2] || 0)];
    for (let i = 0; i < 26; i++) { const a = Math.random() * 7; parts.emit(st.portal ? { x: at[0] + rnd(.9), y: at[1] + rnd(1.3), z: at[2], vx: rnd(.6), vy: rnd(.6), vz: 1.2 + Math.random() * 1.6, life: .8, size: .07, col: [.8, .5, 1], a: 1 }
      : { x: at[0], y: at[1], z: at[2], vx: Math.cos(a) * 1.8, vy: rnd(1.2), vz: Math.sin(a) * 1.8, life: .7, size: .07, col: [.95, .62, .98], a: 1, g: 1.5 }); }
  };
  /** Une action vient de partir (commande, analyse, enregistrement) : le lieu réagit. */
  s.pulse = (stage) => {
    st.cmd?.pulse(stage.t); st.hot = 1; setTimeout(() => { st.hot = 0; }, 700);
    const y = st.cmd ? 2.8 : st.item ? st.item[1] : st.h;
    for (let i = 0; i < 40; i++) { const a = Math.random() * 7; parts.emit({ x: st.ax, y: st.oy + y, z: st.oz, vx: Math.cos(a) * 2, vy: rnd(1.5), vz: Math.sin(a) * 2, life: .7, size: .07, col: st.cmd ? [1, .62, .3] : [.95, .62, .98], g: 2 }); }
  };
  s.update = (dt, t, stage) => {
    const age = t - born; uT.value = age; world.position.y = Math.sin(t * .6) * .1;
    tickStation(st, t, dt, clamp((age - .7) / .8), parts, ZERO, .5);
    if (logo) {
      lk += ((want ? 1 : 0) - lk) * Math.min(1, dt * 7); if (!want) st.hot = 0; logo.visible = lk > .02; logo.material.opacity = lk;
      if (st.portal) { logo.scale.setScalar(2.1 * lk); logo.position.set(st.ox + .5, st.oy + 2.5 + Math.sin(t * 2) * .08, st.oz + .3 + lk * 1.6); }
      else { const p = st.item || [0, st.h + 1, 0]; logo.scale.setScalar(1.9 * lk); logo.position.set(st.ox + p[0], st.oy + p[1] + .25 + Math.sin(t * 1.6) * .12, st.oz + p[2] + .2); if (st.icon) st.icon.pivot.visible = lk < .4; }
    }
    for (mote += dt * 6; mote > 1; mote--) { const a = Math.random() * 7, r = st.r + .2 + Math.random() * 1.2; parts.emit({ x: st.ax + Math.cos(a) * r, y: .05, z: st.oz + Math.sin(a) * r, vy: .35 + Math.random() * .6, life: 2, size: .05, col: [.94, .6, .98], a: .9, tw: 7, sway: .08 }); }
    parts.update(dt, t, stage.pointScale(cam));
  };
  return s;
}

/* ================================================================== l'estrade du héros == */
async function heros() {
  const { atlas, img, glyphs } = await assets();
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(22, 1, 1, 200), world = new THREE.Group(); scene.add(world);
  const uT = { value: -1 }, v = new Voxels(atlas, DEFS), C = .5;
  for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) {
    const r = Math.hypot(x + .5 - C, z + .5 - C), h = hash(x, 5, z);
    if (r <= 3.75) v.set(x, -1, z, r < .8 ? "budding" : r < 2.3 ? "dtiles" : r < 3.15 ? "bbricks" : h > .68 ? "gilded" : "black");
    if (r <= 3.15) v.set(x, -2, z, h > .8 ? "dchis" : "dbricks");
    if (r <= 2.3) v.set(x, -3, z, h > .7 ? "tuff" : "deep");
    if (r <= 1.5) v.set(x, -4, z, h > .6 ? "ameth" : "deep");
    if (r <= .8) v.set(x, -5, z, "ameth").set(x, -6, z, "budding");
  }
  const pillars = [[-3, -2], [3, -2]];
  for (const [x, z] of pillars) { v.set(x, 0, z, "pdeep").set(x, 1, z, "dchis"); lantern(v, x + .5, 2, z + .5); }
  world.add(voxelMesh(v.build((x, y, z) => Math.hypot(x - C, z - C) * .1 + Math.max(0, -y - 1) * .05), atlas, uT));
  const ringA = runeRing(glyphs, 2.75, 28, ETHER, .85), ringB = runeRing(glyphs, 1.55, 13, 0xf6d9ff, .6);
  ringA.position.set(C, .03, C); ringB.position.set(C, .04, C); world.add(ringA, ringB);
  const aura = glow(ETHER, 7, .3); aura.position.set(C, .7, C - .4); world.add(aura);
  const amethTex = new Strip(img.ameth, { flipY: true }).tex;
  const crystals = [0, 1, 2, 3, 4].map(() => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(.24, .24, .24), new THREE.MeshStandardMaterial({ map: amethTex, roughness: .4, emissive: 0x7a2fb0, emissiveIntensity: .8 }));
    m.add(glow(ETHER, 1.1, .5)); m.castShadow = true; world.add(m); return m;
  });
  const lamps = pillars.map(([x, z]) => fxLamp(world, x + .5, 2.25, z + .5, 2.8));
  scene.add(new THREE.HemisphereLight(0xa59be0, 0x241a30, 1.15));
  const key = sun(0xfff1e0, 2.5, [5, 9, 8], 6, 1024); scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xc98bff, 2.4); rim.position.set(-6, 5, -8); scene.add(rim);
  const floor = new THREE.PointLight(ETHER, 9, 9, 1.6); floor.position.set(C, .5, C + .9); world.add(floor);
  const parts = new Particles(420); world.add(parts.points);
  let hero = null, born = 0, swapAt = -9, acc = 0;
  const s = { scene, cam, fit: { w: 6.1, h: 4.5 }, cy: .55, orb: orbiter(new THREE.Vector3(C, 1.0, C), { yaw: -.36, pitch: .27, sway: .04, par: .1 }) };
  /** Le joueur choisi arrive sur l'estrade avec son skin seul, et salue. */
  s.setHero = (player, skin, stage) => {
    if (hero) world.remove(hero.root);
    hero = new Hero(skin, { slim: player.slim, seed: 3 }); hero.root.position.set(C, 0, C); hero.born = stage.t; hero.look = [.25, -.05]; hero.waveTo = stage.t + 1.7;
    world.add(hero.root); swapAt = stage.t;
    for (let i = 0; i < 70; i++) { const a = Math.random() * 7, sp = 1.2 + Math.random() * 2.4; parts.emit({ x: C, y: .9 + rnd(.8), z: C, vx: Math.cos(a) * sp, vy: rnd(1.2) + .6, vz: Math.sin(a) * sp, life: .7 + Math.random() * .6, size: .07, col: [.95, .62, .98], a: 1, g: 1.5 }); }
  };
  s.enter = (stage) => { born = stage.t; uT.value = 0; };
  s.update = (dt, t, stage) => {
    const age = t - born; uT.value = age; world.position.y = Math.sin(t * .6) * .06;
    ringA.rotation.z = t * .12; ringB.rotation.z = -t * .22;
    const pulse = clamp(1 - (t - swapAt) / .9), on = clamp((age - .6) / .7);
    ringA.material.opacity = (.75 + Math.sin(t * 1.4) * .1 + pulse * .6) * on; ringB.material.opacity = (.5 + pulse * .5) * on; ringA.scale.setScalar(1 + pulse * .08);
    aura.material.opacity = (.26 + pulse * .5) * on; floor.intensity = (9 + pulse * 40) * on;
    // les cristaux restent derrière le héros, pour ne jamais passer devant son visage
    crystals.forEach((m, i) => { const a = -Math.PI / 2 - .36 + (i - 2) * .52 + Math.sin(t * .23 + i * 1.9) * .2, r = 3.3 + Math.sin(i * 2.1) * .5; m.position.set(C + Math.cos(a) * r, 1.2 + Math.sin(t * .8 + i * 1.7) * .3 + (i % 3) * .7, C + Math.sin(a) * r); m.rotation.set(t * .5 + i, t * .7 + i * 2, .6); m.scale.setScalar(on); });
    lamps.forEach((l) => l.tick(t, dt, on));
    if (hero) hero.update(t, dt);
    for (acc += dt * 16 * on; acc > 1; acc--) { const a = Math.random() * 7, r = 1.1 + Math.random() * 1.7; parts.emit({ x: C + Math.cos(a) * r, y: .05, z: C + Math.sin(a) * r, vy: .35 + Math.random() * .7, life: 1.8 + Math.random() * 1.4, size: .05 + Math.random() * .03, col: [.94, .6, .98], a: .9, tw: 7, sway: .08 }); }
    parts.update(dt, t, stage.pointScale(cam));
  };
  return s;
}

/* ================================================================== un chunk lourd (page Performance) == */
/*
   Le chunk choisi dans la liste sort du sol : une tranche de 16 × 16 blocs, avec ce qui la charge. Chaque point chaud a
   son faisceau (rouge, ambre ou lilas selon son poids), son cercle au sol et l'objet de sa cause qui flotte au-dessus.
   « Optimiser » calme les faisceaux. La page décrit chaque chunk avec les vraies données du plugin (setChunk) :
   { bio: "over" | "nether" | "end", seed, spots: [{ source (cause de Perf.java), icon (objet du jeu),
   at: [x, z] dans le chunk, ou null si le plugin n'a pas de position, w: poids de 0 à 1 }] }.
   Le sol est une illustration ; le vrai relief est sur la carte voxel de la page. */
const chunkDefs = new Map(), CHUNKS_KEPT = 4;
export function setChunk(key, def) { chunkDefs.set(key, def); }
/** Ne garde que les derniers chunks montrés (`key` : celui à l'écran) : une longue visite ne doit pas remplir la carte graphique. */
export function trimChunks(stage, key) {
  if (!stage) return;
  const name = `chunk:${key}`, cur = stage.scenes.get(name);
  if (cur) { stage.scenes.delete(name); stage.scenes.set(name, cur); } // le plus récent en dernier
  const all = [...stage.scenes.keys()].filter((k) => k.startsWith("chunk:"));
  for (const old of all.slice(0, Math.max(0, all.length - CHUNKS_KEPT))) {
    const made = stage.scenes.get(old); stage.scenes.delete(old); chunkDefs.delete(old.slice(6));
    Promise.resolve(made).then((s) => s?.dispose?.()).catch(() => {});
  }
}
/* les blocs que seuls les chunks utilisent : ajoutés à l'atlas au premier chunk */
const CHUNK_TILES = { fur_f: "furnace_front", fur_s: "furnace_side", fur_t: "furnace_top", pist_t: "piston_top", pist_s: "piston_side", tnt_t: "tnt_top", tnt_s: "tnt_side", cage_t: "spawner", rstone_t: "redstone_block" };
const CHUNK_DEFS = { furnace: { t: "fur_t", s: "fur_f", b: "fur_t" }, piston: { t: "pist_t", s: "pist_s", b: "pist_s" }, tnt: { t: "tnt_t", s: "tnt_s", b: "tnt_t" },
  cage: { t: "cage_t", s: "cage_t", b: "cage_t", cut: true }, rstone: one("rstone_t") };
let chunkTiles;
/* ce qu'on pose pour chaque cause, sur 5 × 5 cases autour de (x, z) */
const ring5 = (fn) => { for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) fn(a, b, Math.abs(a) === 2 || Math.abs(b) === 2); };
const litter = (n, tiles, size) => (v, x, z) => { for (let i = 0; i < n; i++) { const a = x + .5 + (hash(i, 5, x) - .5) * 4.6, b = z + .5 + (hash(i, 6, z) - .5) * 4.6; v.box(a - size, 0, b - size, a + size, size * 2, b + size, tiles[i % tiles.length]); } };
const floor = (v, x, z, a, b, tiles) => v.set(x + a, -1, z + b, tiles[hash(x + a, z + b, 7) > .6 ? 1 : 0]);
function spawnerPad(v, x, z) {
  ring5((a, b) => floor(v, x, z, a, b, ["cobble", "mossy"]));
  v.set(x, 0, z, "cage");
  for (const [a, b] of [[-2, -2], [2, -2], [-2, 2]]) v.set(x + a, 0, z + b, "mossy");
}
const DECOR = {
  animals(v, x, z) {
    ring5((a, b, edge) => {
      if (!edge || (a === 0 && b === 2)) return; const side = Math.abs(b) === 2;
      v.box(x + a + .4, 0, z + b + .4, x + a + .6, .9, z + b + .6, "planks").box(x + a + (side ? 0 : .42), .52, z + b + (side ? .42 : 0), x + a + (side ? 1 : .58), .7, z + b + (side ? .58 : 1), "planks", { shade: .85 });
    });
    v.set(x - 1, 0, z - 1, "hay").set(x, 0, z - 1, "hay");
  },
  monsters(v, x, z) {
    ring5((a, b) => floor(v, x, z, a, b, ["deep", "mossy"]));
    for (const [a, b, h] of [[-2, -2, 2], [2, -2, 2], [-2, 2, 1], [2, 2, 1]]) for (let y = 0; y < h; y++) v.set(x + a, y, z + b, "dbricks");
  },
  villagers(v, x, z) {
    ring5((a, b, edge) => { v.set(x + a, -1, z + b, "planks"); if (edge && !(a === 0 && b === 2)) v.set(x + a, 0, z + b, "cobble"); });
    v.set(x - 1, 0, z - 1, "barrel").set(x + 1, 0, z - 1, "craft");
  },
  items: litter(12, ["gilded", "ameth", "planks", "bricks"], .15),
  drops: litter(7, ["planks", "bricks", "gilded"], .14),
  xp: litter(14, ["ameth", "budding"], .11),
  vehicles(v, x, z) { ring5((a, b, edge) => { if (edge) v.box(x + a, 0, z + b, x + a + 1, .06, z + b + 1, "rail", { full: true }); }); },
  hoppers(v, x, z) { for (let i = -2; i <= 2; i++) v.set(x + i, 0, z, "hopper").set(x + i, 1, z, "barrel"); v.set(x - 2, 0, z + 1, "hopper").set(x + 2, 0, z + 1, "hopper"); },
  transfers(v, x, z) { for (let i = -2; i <= 1; i++) v.set(x + i, 0, z, "hopper"); v.set(x + 1, 0, z + 1, "hopper").set(x + 1, 0, z + 2, "barrel").set(x - 2, 1, z, "barrel"); },
  furnaces(v, x, z) { for (let i = -2; i <= 1; i++) v.set(x + i, 0, z, "furnace"); v.set(x - 1, 1, z, "furnace").set(x, 1, z, "furnace"); },
  spawners: spawnerPad,
  spawns: spawnerPad,
  tiles(v, x, z) { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) v.set(x + a, -1, z + b, "dtiles"); v.set(x, 0, z, "beacon").set(x - 2, 0, z + 1, "barrel").set(x + 2, 0, z - 1, "chis"); },
  redstone(v, x, z) {
    for (let i = -2; i <= 2; i++) v.box(x + i, 0, z + .38, x + i + 1, .07, z + .62, "rstone_t").box(x + .38, 0, z + i, x + .62, .07, z + i + 1, "rstone_t");
    v.set(x - 2, 0, z, "rstone").set(x + 2, 0, z, "rstone").set(x, 0, z - 2, "piston");
  },
  pistons(v, x, z) { for (const i of [-2, 0, 2]) v.set(x + i, 0, z - 1, "piston").set(x + i, 0, z + 1, "piston"); v.set(x - 1, 0, z, "planks").set(x + 1, 0, z, "planks"); },
  explosions(v, x, z) {
    ring5((a, b) => { if (Math.hypot(a, b) <= 2.3) floor(v, x, z, a, b, ["black", "deep"]); });
    v.set(x - 1, 0, z, "tnt").set(x + 1, 0, z - 1, "tnt").set(x, 0, z + 1, "tnt").set(x - 1, 1, z, "tnt");
  },
};
const heat = (w) => (w >= .6 ? 0xff5a48 : w >= .3 ? 0xf5c74b : 0xf1e4f7);
/** Chaque point chaud à sa place, assez loin des bords et des autres pour se lire (ils s'écartent le moins possible). */
function layout(spots) {
  const spare = [[5, 5], [10, 10], [11, 4], [4, 11]], fit = (k) => clamp(k, 2, 13);
  const P = spots.map((s, i) => (s.at ? [fit(s.at[0]), fit(s.at[1])] : [...spare[i % spare.length]]));
  for (let n = 0; n < 80; n++) {
    let moved = false;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      let dx = P[j][0] - P[i][0], dz = P[j][1] - P[i][1], d = Math.hypot(dx, dz);
      if (d >= 6.5) continue;
      if (d < .05) { dx = Math.cos(i * 2.4 + j); dz = Math.sin(i * 2.4 + j); d = 1; }
      const len = Math.hypot(dx, dz), push = (6.6 - d) / 2, ux = dx / len, uz = dz / len;
      P[i] = [fit(P[i][0] - ux * push), fit(P[i][1] - uz * push)]; P[j] = [fit(P[j][0] + ux * push), fit(P[j][1] + uz * push)]; moved = true;
    }
    if (!moved) break;
  }
  return P.map(([x, z]) => [Math.round(x), Math.round(z)]);
}
async function chunk(arg) {
  const def = chunkDefs.get(arg) || { bio: "over", seed: 0, spots: [] }, n = def.seed || 0, A = await assets();
  await (chunkTiles ??= A.atlas.load(CHUNK_TILES));
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(20, 1, 1, 400), world = new THREE.Group(); scene.add(world);
  const uT = { value: -1 }, v = new Voxels(A.atlas, { ...DEFS, ...CHUNK_DEFS }), topB = { over: "grass", nether: "netherrack", end: "endstone" }[def.bio] || "grass", rock = topB === "grass";
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) {
    const depth = 3 + Math.floor(hash(x, n, z) * 2.4 + (1 - Math.max(Math.abs(x - 7.5), Math.abs(z - 7.5)) / 8) * 2.6);
    for (let d = 1; d <= depth; d++) v.set(x, -d, z, d === 1 ? topB : !rock ? topB : d <= 2 ? "dirt" : hash(x, d, z) > .82 ? "cobble" : d > 4 ? "deep" : "stone");
  }
  const at = layout(def.spots);
  def.spots.forEach((s, i) => (DECOR[s.source] || DECOR.items)(v, at[i][0], at[i][1]));
  if (rock) for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) { const h = hash(x, 31 + n, z); if (h > .78 && !v.get(x, 0, z) && v.get(x, -1, z) === "grass" && !v.boxes.some((b) => b.a[0] < x + 1 && b.b[0] > x && b.a[2] < z + 1 && b.b[2] > z)) v.cross(x, 0, z, h > .95 ? "allium" : "tuft", .8); }
  world.add(voxelMesh(v.build((x, y, z) => (x + z) * .035 + Math.max(0, y) * .05 + Math.max(0, -y) * .03), A.atlas, uT));
  // le bord du chunk : un filet d'éther au sol et quatre bornes
  const line = new THREE.MeshBasicMaterial({ color: ETHER, transparent: true, opacity: 0, toneMapped: false }), frame = new THREE.Group();
  for (const [w, d, x, z] of [[16.2, .1, 8, -.05], [16.2, .1, 8, 16.05], [.1, 16.2, -.05, 8], [.1, 16.2, 16.05, 8]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, .1, d), line); m.position.set(x, .06, z); frame.add(m); }
  for (const [x, z] of [[0, 0], [16, 0], [0, 16], [16, 16]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(.16, 1.6, .16), line); m.position.set(x, .8, z); frame.add(m); }
  world.add(frame);
  const spots = [];
  for (const [i, spot] of def.spots.entries()) {
    const [x, z] = at[i], col = heat(spot.w), beam = fxBeam(world, x + .5, .1, z + .5, 8); beam.goal.set(col);
    const ring = runeRing(A.glyphs, 2.4, 16, col, 0); ring.position.set(x + .5, .09, z + .5); world.add(ring);
    const image = (await itemImage(spot.icon)) || (await itemImage("spyglass"));
    spots.push({ beam, ring, col, icon: fxItem(image, world, x + .5, 4.1, z + .5, 1.6), x: x + .5, z: z + .5, k: 1 });
  }
  const under = glow(ETHER, 16, 0); under.position.set(8, -5, 8); world.add(under);
  const etherLight = new THREE.PointLight(ETHER, 24, 20, 1.8); etherLight.position.set(8, -6, 10); world.add(etherLight);
  nightLights(scene, 14);
  const lamp = new THREE.PointLight(0xfff0dd, 70, 34, 1.4); lamp.position.set(8, 9, 12); world.add(lamp);   // le chunk doit se lire : un éclairage de table
  const parts = new Particles(360); world.add(parts.points);
  let born = 0, calm = false;
  const s = { scene, cam, fit: { w: 25, h: 13.4 }, cy: .52, orb: orbiter(new THREE.Vector3(8, .4, 8), { yaw: .62, pitch: .5, sway: .1 }) };
  s.enter = (stage) => { born = stage.t; uT.value = 0; };
  /** Le chunk vient d'être optimisé : les faisceaux retombent et blanchissent. quiet : sans gerbe (chunk déjà optimisé). */
  s.calm = (quiet) => {
    calm = true; spots.forEach((sp) => { sp.beam.goal.set(0xf1e4f7); if (!quiet) for (let i = 0; i < 46; i++) { const a = Math.random() * 7; parts.emit({ x: sp.x, y: 1 + Math.random() * 3, z: sp.z, vx: Math.cos(a) * 2.2, vy: rnd(1) + .8, vz: Math.sin(a) * 2.2, life: .9, size: .08, col: [.86, 1, .88], g: 2.4 }); } });
  };
  /** L'optimisation est retirée : les faisceaux reprennent leur couleur. */
  s.rouse = () => { calm = false; spots.forEach((sp) => sp.beam.goal.set(sp.col)); };
  s.dispose = () => {
    spots.forEach((sp) => sp.ring.material.map?.dispose()); // les textures de l'atlas, des halos et des faisceaux sont communes : gardées
    scene.traverse((o) => { if (!o.isSprite) o.geometry?.dispose(); [].concat(o.material || []).forEach((m) => m.dispose()); o.customDepthMaterial?.dispose(); o.customDistanceMaterial?.dispose(); o.shadow?.dispose?.(); });
  };
  s.update = (dt, t, stage) => {
    const age = t - born, on = clamp((age - 1.3) / .8); uT.value = age; world.position.y = Math.sin(t * .55) * .12;
    line.opacity = on * (.55 + Math.sin(t * 2) * .15); under.material.opacity = .3 * clamp(age / 1.2);
    spots.forEach((sp, i) => {
      sp.k += ((calm ? .32 : 1) - sp.k) * Math.min(1, dt * 3); const o = clamp((age - 1.4 - i * .25) / .7);
      sp.beam.tick(t, dt, o * sp.k, parts, ZERO); sp.icon.tick(t, dt, o, calm ? 0 : .35 + Math.sin(t * 3 + i) * .2);
      sp.ring.rotation.z = t * (calm ? .15 : .6); sp.ring.material.opacity = o * (calm ? .3 : .75 + Math.sin(t * 4 + i) * .2); sp.ring.scale.setScalar(calm ? .8 : 1 + Math.sin(t * 2.5 + i) * .06);
    });
    parts.update(dt, t, stage.pointScale(cam));
  };
  return s;
}

const BUILD = { place, heros, chunk };

/* ================================================================== la scène commune == */
export class Stage {
  constructor(canvas) {
    this.cv = canvas;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.12;
    Object.assign(this, { scenes: new Map(), cur: null, slot: null, vues: [], tok: 0, t: 0, dt: .016, last: performance.now(), ptr: { x: 0, y: 0 }, drag: null });
    addEventListener("resize", () => this.resize()); this.resize();
    addEventListener("pointermove", (e) => { this.ptr.tx = e.clientX / innerWidth * 2 - 1; this.ptr.ty = e.clientY / innerHeight * 2 - 1; });
    const loop = (now) => { requestAnimationFrame(loop); this.dt = Math.min(.05, (now - this.last) / 1000); this.last = now; this.t += this.dt; this.frame(); };
    requestAnimationFrame(loop);
  }
  resize() { this.r.setSize(innerWidth, innerHeight, false); }
  /** Montre la scène `name` (« place:console », « heros », « chunk:2 ») dans l'emplacement `slot`. */
  async use(name, slot) {
    const tok = ++this.tok; this.cur = null; this.vues = [];
    if (!this.scenes.has(name)) { const [kind, arg] = name.split(":"); this.scenes.set(name, BUILD[kind](arg)); }
    const s = await this.scenes.get(name); if (tok !== this.tok) return s;
    this.cur = s; this.slot = slot; s.enter?.(this); this.attach(slot);
    return s;
  }
  /** Montre plusieurs scènes à la fois (l'accueil en mosaïque) : [[nom, emplacement, cadre]…]. Chaque scène se cadre dans
      son emplacement et n'est dessinée que dans son cadre (sa tuile) ; toutes passent par le même rendu. Rend { nom: scène }. */
  async tout(liste) {
    const tok = ++this.tok; this.cur = null; this.slot = null; this.vues = [];
    const vues = await Promise.all(liste.map(async ([name, slot, clip]) => {
      if (!this.scenes.has(name)) { const [kind, arg] = name.split(":"); this.scenes.set(name, BUILD[kind](arg)); }
      return { name, s: await this.scenes.get(name), slot, clip: clip || slot };
    }));
    if (tok !== this.tok) return {};
    vues.forEach((v) => v.s.enter?.(this)); this.vues = vues;
    return Object.fromEntries(vues.map((v) => [v.name, v.s]));
  }
  stop() { this.tok++; this.cur = null; this.slot = null; this.vues = []; }
  /** Glisser dans l'emplacement fait tourner la scène. */
  attach(slot) {
    const free = (e) => !e.target.closest("button, a, input, .no-drag");
    slot.onpointerdown = (e) => { if (e.button || !free(e)) return; this.drag = { x: e.clientX }; if (this.cur) this.cur.orb.held = true; slot.setPointerCapture(e.pointerId); slot.classList.add("grabbing"); };
    slot.onpointermove = (e) => { const s = this.cur; if (!s || !this.drag) return; const dx = e.clientX - this.drag.x; this.drag.x = e.clientX; s.orb.yaw -= dx * .007; s.orb.vy = -dx * .007 / Math.max(.008, this.dt); };
    slot.onpointerup = slot.onpointercancel = () => { this.drag = null; slot.classList.remove("grabbing"); if (this.cur) this.cur.orb.held = false; };
  }
  pointScale(cam) { return this.r.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360)); }
  frame() {
    const s = this.cur, p = this.ptr;
    p.x += ((p.tx ?? 0) - p.x) * Math.min(1, this.dt * 4); p.y += ((p.ty ?? 0) - p.y) * Math.min(1, this.dt * 4);
    if (this.vues.length) {   // la mosaïque : chaque scène dans sa tuile (découpe), d'un seul rendu
      const W = innerWidth, H = innerHeight, r = this.r; r.autoClear = false; r.setScissorTest(false); r.clear(); r.setScissorTest(true);
      for (const { s: v, slot, clip } of this.vues) {
        if (!slot.isConnected) continue; const b = slot.getBoundingClientRect(), k = clip.getBoundingClientRect(); if (!b.width || !b.height || k.bottom < 0 || k.top > H) continue;
        const perPx = Math.max(v.fit.w / b.width, v.fit.h / b.height), dist = perPx * H / (2 * Math.tan(v.cam.fov * Math.PI / 360));
        v.orb.place(v.cam, dist, p, this.dt, this.t);
        v.cam.aspect = W / H; v.cam.setViewOffset(W, H, -(b.left + b.width / 2 - W / 2), -(b.top + b.height * v.cy - H / 2), W, H);
        v.update(this.dt, this.t, this);
        r.setScissor(k.left, H - k.bottom, k.width, k.height); r.render(v.scene, v.cam);
      }
      r.setScissorTest(false); r.autoClear = true; this.drawn = true; return;
    }
    if (!s || !this.slot || !this.slot.isConnected) { if (this.drawn) { this.r.clear(); this.drawn = false; } return; }
    const W = innerWidth, H = innerHeight, b = this.slot.getBoundingClientRect(); if (!b.width || !b.height) return;
    const perPx = Math.max(s.fit.w / b.width, s.fit.h / b.height), dist = perPx * H / (2 * Math.tan(s.cam.fov * Math.PI / 360));
    s.orb.place(s.cam, dist, p, this.dt, this.t);
    s.cam.aspect = W / H; s.cam.setViewOffset(W, H, -(b.left + b.width / 2 - W / 2), -(b.top + b.height * s.cy - H / 2), W, H);
    s.update(this.dt, this.t, this);
    this.r.render(s.scene, s.cam); this.drawn = true;
  }
}
