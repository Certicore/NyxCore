/* NyxCore — carte 3D du monde pour les pages d'intégration (1.3).
    (référence : la carte d'Aetherfall, diorama vu de biais avec épingles).
   Le vrai terrain du serveur (Terrain.java : blocs visibles d'une zone) dessiné en vrais blocs avec les textures du jeu
   (assets/mc/block, teintes d'herbe et de feuillage selon le biome), vue de biais façon diorama, ombres, île découpée ;
   zones en verre lumineux avec leur nom sur une plaque, repères en épingles ; on tourne (glisser), zoome (molette),
   déplace (clic droit ou Maj + glisser) ; clic sur une zone ou un repère = onPick(id). L'île sort du sol à l'ouverture
   (animations permises seulement). Sans le plugin (maquette), le terrain est inventé ici (bruit, arbres, lac).
   Three.js 0.156.1 (licence MIT, vendor/three-LICENSE.txt), chargé seulement quand une carte s'affiche (import relatif à
   ce fichier : ../vendor). Faces des blocs et teintes : blocks.js (partagé avec les icônes en cube).

   X.voxel("cle", { height }) : le cadre (HTML) ; X.voxelDraw("cle", { page, world, area: [x0, z0, x1, z1], boxes,
   markers, onPick }) après le rendu : charge le terrain (GET /api/x/<page>/terrain/<monde>?x0&z0&x1&z1), garde la scène
   d'un rendu à l'autre et ne refait que les zones et repères. */
"use strict";

const VX = { three: null, views: new Map(), terrain: new Map() };
const VX_SKIP = /^(short_grass|tall_grass|fern|large_fern|dead_bush|.*_sapling|.*_tulip|dandelion|poppy|blue_orchid|allium|azure_bluet|oxeye_daisy|cornflower|lily_of_the_valley|torch|wall_torch|lantern|soul_lantern|sugar_cane|seagrass|tall_seagrass|kelp|kelp_plant|vine|.*_button|lever|.*_pressure_plate|.*_sign|.*_wall_sign|.*_banner|redstone_wire|rail|.*_rail|tripwire|cobweb|bush|firefly_bush|leaf_litter|short_dry_grass|tall_dry_grass|wildflowers|pink_petals)$/;
const VX_THIN = { snow: .14, moss_carpet: .07 };

/* ---------- cadre ---------- */
X.voxel = (key, { height = 440 } = {}) => `<div class="x-voxel" data-x-voxel="${esc(key)}" style="--vx-h:${height}px">
  <div class="vx-stage"></div><div class="vx-labels"></div>
  <div class="vx-ui"><button class="vx-b" data-vx="spin" title="${esc(t("x.vx.spin"))}">⟲</button><button class="vx-b" data-vx="top" title="${esc(t("x.vx.top"))}">▣</button><button class="vx-b" data-vx="reset" title="${esc(t("x.vx.reset"))}">⌂</button></div>
  <div class="vx-hint">${t("x.vx.hint")}</div>
  <div class="vx-wait"><i class="spin"></i><span>${t("x.vx.loading")}</span></div></div>`;

/* ---------- terrain ---------- */
function vxDecode(raw) {
  const bin = atob(raw.data), bio = atob(raw.bio || "");
  const cols = [], n = raw.cols * raw.rows;
  let p = 0;
  for (let i = 0; i < n; i++) {
    let top = (bin.charCodeAt(p) << 8) | bin.charCodeAt(p + 1); if (top & 0x8000) top -= 0x10000;
    const cnt = bin.charCodeAt(p + 2); p += 3;
    const blocks = [];
    for (let k = 0; k < cnt; k++, p += 3) blocks.push([bin.charCodeAt(p), (bin.charCodeAt(p + 1) << 8) | bin.charCodeAt(p + 2)]);
    cols.push(top === -32768 ? null : { top, blocks, bio: bio.charCodeAt(i) || 0 });
  }
  return { x0: raw.x0, z0: raw.z0, cols: raw.cols, rows: raw.rows, step: raw.step, palette: raw.palette, biomes: raw.biomes, columns: cols };
}
/** Terrain inventé pour la maquette : collines, forêt, lac, plage, montagne au nord. */
function vxDemo(area) {
  const [x0, z0, x1, z1] = area, step = Math.max(1, Math.ceil(Math.max(x1 - x0 + 1, z1 - z0 + 1) / 176));
  const cols = Math.floor((x1 - x0) / step) + 1, rows = Math.floor((z1 - z0) / step) + 1;
  const h = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vn = (x, z) => { const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    const a = h(xi, zi), b = h(xi + 1, zi), c = h(xi, zi + 1), d = h(xi + 1, zi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
  const fbm = (x, z) => vn(x, z) * .55 + vn(x * 2.1, z * 2.1) * .3 + vn(x * 4.3, z * 4.3) * .15;
  const palette = ["grass_block", "dirt", "stone", "oak_log", "oak_leaves", "water", "sand", "spruce_log", "spruce_leaves", "snow_block", "gravel", "andesite", "birch_log", "birch_leaves"];
  const P = Object.fromEntries(palette.map((n, i) => [n, i]));
  const SEA = 62, tops = [], columns = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = x0 + c * step, z = z0 + r * step;
    let y = 64 + fbm(x * .018, z * .018) * 16 - 6 + Math.max(0, fbm(x * .01 + 7, z * .01) - .58) * 90;
    y -= Math.max(0, 1 - Math.hypot(x - (x0 + (x1 - x0) * .7), z - (z0 + (z1 - z0) * .66)) / 34) * 14; // un lac
    tops.push(Math.round(y));
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c, x = x0 + c * step, z = z0 + r * step;
    const t = tops[i], edge = !r || !c || r === rows - 1 || c === cols - 1;
    const nb = [tops[i - 1], tops[i + 1], tops[i - cols], tops[i + cols]].filter((v) => v !== undefined);
    const down = edge ? Math.min(...tops) - 4 : Math.min(t - 1, ...nb);
    const blocks = [];
    const water = t < SEA, high = t > 92, snowy = t > 100;
    let top = Math.max(t, SEA);
    if (water) { for (let y = SEA; y > t; y--) blocks.push([top + 1 - y, P.water]); }
    for (let y = t; y >= down; y--) {
      const d = t - y;
      const b = high ? (snowy && d === 0 ? P.snow_block : d < 3 && h(x, y) > .6 ? P.andesite : P.stone)
        : water ? (d < 2 ? (h(x, z) > .5 ? P.sand : P.gravel) : P.stone)
        : t <= SEA + 1 ? (d < 3 ? P.sand : P.stone) : d === 0 ? P.grass_block : d < 4 ? P.dirt : P.stone;
      blocks.push([top + 1 - y, b]);
    }
    // arbres (chêne, bouleau, sapin en altitude)
    if (!water && !high && t > SEA + 1 && !edge && step === 1 && h(x * 3 + 1, z * 7 + 2) > (fbm(x * .03, z * .03) > .5 ? .955 : .985)) {
      const kind = t > 80 ? "spruce" : h(x, z * 3) > .7 ? "birch" : "oak", log = P[`${kind}_log`], leaf = P[`${kind}_leaves`];
      const ht = kind === "spruce" ? 7 : 5;
      top = t + ht + 2;
      const extra = [];
      for (let k = 1; k <= ht; k++) extra.push([top + 1 - (t + k), log]);
      for (let k = ht - 2; k <= ht + 1; k++) extra.push([top + 1 - (t + k), leaf]);
      blocks.unshift(...extra.sort((a, b) => a[0] - b[0]));
      // feuillage autour : posé sur les colonnes voisines (on les marque ; elles l'ajoutent plus bas)
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const j = (r + dz) * cols + (c + dx);
        if (r + dz <= 0 || c + dx <= 0 || r + dz >= rows - 1 || c + dx >= cols - 1) continue;
        (VX.demoLeaves = VX.demoLeaves || new Map()).set(j, { top: t + ht + (Math.abs(dx) + Math.abs(dz) > 1 ? 0 : 1), from: t + ht - 2, leaf });
      }
    }
    columns.push({ top, blocks, bio: 0 });
  }
  if (VX.demoLeaves) {
    for (const [j, L] of VX.demoLeaves) {
      const col = columns[j]; if (!col || col.top >= L.top) continue;
      const add = []; for (let y = L.top; y >= L.from; y--) if (y > col.top) add.push(y);
      const newTop = L.top; col.blocks = col.blocks.map(([dy, b]) => [dy + (newTop - col.top), b]);
      col.blocks.unshift(...add.map((y) => [newTop + 1 - y, L.leaf]));
      col.top = newTop;
    }
    VX.demoLeaves = null;
  }
  return { x0, z0, cols, rows, step, palette, biomes: ["forest"], columns };
}
async function vxTerrain(o) {
  const a = o.area.map((v) => Math.round(v)), key = `${o.page}|${o.world}|${a.join(",")}`;
  if (!VX.terrain.has(key)) {
    VX.terrain.set(key, (async () => {
      if (api.mode !== "live") return vxDemo(a);
      const raw = await api.get(`${X.core(o.page) || (X.mod(o.page) ? `/api/module/${X.mod(o.page)}` : `/api/x/${o.page}`)}/terrain/${encodeURIComponent(o.world)}?x0=${a[0]}&z0=${a[1]}&x1=${a[2]}&z1=${a[3]}`);
      return vxDecode(raw);
    })());
    VX.terrain.get(key).catch(() => VX.terrain.delete(key));
  }
  return [key, await VX.terrain.get(key)];
}

/* ---------- textures des blocs (faces peintes par blocks.js) ---------- */
async function vxFaceTex(T, name, tint, overlay, overlayTint) {
  const tx = new T.CanvasTexture(await blockFace(name, tint, overlay, overlayTint));
  tx.magFilter = T.NearestFilter; tx.minFilter = T.NearestMipmapLinearFilter; tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4;
  return tx;
}

/* ---------- scène ---------- */
async function vxBuild(T, v, data) {
  const { step, columns, cols, rows, palette, biomes } = data;
  // classe chaque bloc par (sorte, biome si teinté) ; position en blocs, origine au centre de la zone
  const cx = data.x0 + ((cols - 1) * step) / 2, cz = data.z0 + ((rows - 1) * step) / 2;
  let yMin = Infinity, yMax = -Infinity;
  const groups = new Map();
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const col = columns[r * cols + c]; if (!col) continue;
    const bio = biomes[col.bio] || "plains";
    for (const [dy, p] of col.blocks) {
      const name = palette[p]; if (!name || VX_SKIP.test(name)) continue;
      const y = col.top + 1 - dy;
      const f = blockFaces(name), tinted = f.tint && !["water"].includes((f.tint.all || f.tint.top));
      const key = tinted ? `${name}|${bio}` : name;
      if (!groups.has(key)) groups.set(key, { name, bio, f, list: [] });
      groups.get(key).list.push([data.x0 + c * step - cx, y, data.z0 + r * step - cz, dy]);
      yMin = Math.min(yMin, y); yMax = Math.max(yMax, y);
    }
  }
  if (!groups.size) { yMin = 60; yMax = 70; }
  const yMid = Math.round((yMin + yMax) / 2);
  v.center = [cx, yMid, cz]; v.yRange = [yMin, yMax]; v.span = Math.max(cols, rows) * step;
  const world = new T.Group(); world.name = "terrain";
  const geo = new T.BoxGeometry(1, 1, 1);
  const m4 = new T.Matrix4(), col = new T.Color();
  v.instances = [];
  for (const gr of groups.values()) {
    const f = gr.f, tintOf = (face) => (f.tint ? blockTint(f.tint.all || (face === "top" ? f.tint.top : null), gr.bio) : null);
    const tAll = f.tint && f.tint.all ? blockTint(f.tint.all, gr.bio) : null;
    const [top, side, bottom] = await Promise.all([
      vxFaceTex(T, f.top, tAll || (f.tint && f.tint.top ? tintOf("top") : null)),
      vxFaceTex(T, f.side, tAll, f.overlay, f.overlay ? blockTint("grass", gr.bio) : null),
      vxFaceTex(T, f.bottom, tAll),
    ]);
    const mk = (map) => new T.MeshLambertMaterial({ map, transparent: !!f.alpha, opacity: f.alpha || 1, alphaTest: f.cut ? .4 : 0, depthWrite: !f.alpha });
    const sideM = mk(side), mats = [sideM, sideM, mk(top), mk(bottom), sideM, sideM];
    const thin = VX_THIN[gr.name] || 1;
    const mesh = new T.InstancedMesh(geo, mats, gr.list.length);
    mesh.castShadow = !f.alpha; mesh.receiveShadow = true;
    gr.list.forEach(([x, y, z, dy], i) => {
      m4.makeScale(step, thin, step); m4.setPosition(x, y - yMid - (1 - thin) / 2, z);
      mesh.setMatrixAt(i, m4);
      // ombre douce des flancs : plus sombre en profondeur, comme l'occlusion du jeu
      const k = Math.max(.55, 1 - Math.max(0, dy - 1) * .07);
      mesh.setColorAt(i, col.setRGB(k, k, k));
    });
    mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    world.add(mesh);
    v.instances.push({ mesh, list: gr.list, thin, step, yMid });
  }
  // socle : ombre portée sous l'île
  const shadowPlane = new T.Mesh(new T.PlaneGeometry(v.span * 3, v.span * 3), new T.ShadowMaterial({ opacity: .35 }));
  shadowPlane.rotation.x = -Math.PI / 2; shadowPlane.position.y = yMin - yMid - 1.5; shadowPlane.receiveShadow = true;
  world.add(shadowPlane);
  return world;
}
function vxLights(T, v) {
  const s = v.span;
  v.scene.add(new T.HemisphereLight(0xe4ecff, 0x4a3e34, 1.6));
  const sun = new T.DirectionalLight(0xffe7c4, 2.3);
  sun.position.set(-s * .55, s * .9, -s * .35);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera; c.left = c.bottom = -s * .75; c.right = c.top = s * .75; c.near = 1; c.far = s * 3;
  sun.shadow.bias = -.0006; sun.shadow.normalBias = .6;
  v.scene.add(sun);
  const rim = new T.DirectionalLight(0xc89cff, .55); rim.position.set(s * .6, s * .3, s * .7); v.scene.add(rim);
}

/* ---------- caméra : orbite, zoom, déplacement ---------- */
function vxCamera(v) {
  const { cam, orbit } = v, d = v.span * 2;
  const az = orbit.az * Math.PI / 180, el = orbit.el * Math.PI / 180;
  cam.position.set(orbit.tx + Math.cos(el) * Math.sin(az) * d, orbit.ty + Math.sin(el) * d, orbit.tz + Math.cos(el) * Math.cos(az) * d);
  cam.lookAt(orbit.tx, orbit.ty, orbit.tz);
  cam.zoom = orbit.zoom; cam.updateProjectionMatrix();
}
function vxResize(v) {
  const box = v.host.getBoundingClientRect(), w = Math.max(10, box.width), h = Math.max(10, box.height), half = v.span * .62;
  v.renderer.setSize(w, h, false);
  const a = w / h;
  Object.assign(v.cam, { left: -half * a, right: half * a, top: half, bottom: -half }); v.cam.updateProjectionMatrix();
}
function vxRender(v) {
  if (!v.renderer) return;
  if (v.raf) return;
  v.raf = requestAnimationFrame(() => { v.raf = 0; vxCamera(v); v.renderer.render(v.scene, v.cam); vxLabels(v); });
}

/* ---------- zones et repères ---------- */
function vxOverlays(T, v, o) {
  if (v.over) { v.scene.remove(v.over); v.over.traverse((m) => { m.geometry && m.geometry.dispose(); m.material && m.material.dispose && m.material.dispose(); }); }
  const g = new T.Group(); v.over = g; v.pick = [];
  const [cx, yMid, cz] = v.center, [ty0, ty1] = v.yRange;
  for (const b of o.boxes || []) {
    // hauteur ramenée au terrain montré (une région de -64 à 320 ferait une colonne immense)
    const y0 = Math.max(b.min[1], ty0 - 2), y1 = Math.min(b.max[1] + 1, ty1 + 10);
    if (y1 <= y0) continue;
    const sx = b.max[0] + 1 - b.min[0], sz = b.max[2] + 1 - b.min[2], sy = y1 - y0;
    const color = new T.Color(b.color || "#e48ef0");
    const glass = new T.Mesh(new T.BoxGeometry(sx, sy, sz), new T.MeshBasicMaterial({ color, transparent: true, opacity: b.on ? .2 : .1, depthWrite: false }));
    glass.position.set(b.min[0] + sx / 2 - .5 - cx, y0 + sy / 2 - .5 - yMid, b.min[2] + sz / 2 - .5 - cz);
    glass.userData = { id: b.id };
    const edges = new T.LineSegments(new T.EdgesGeometry(glass.geometry), new T.LineBasicMaterial({ color: b.on ? 0xffffff : color, transparent: true, opacity: b.on ? 1 : .85 }));
    edges.position.copy(glass.position);
    // sol de la zone : un liseré lumineux posé sur le terrain
    const floor = new T.Mesh(new T.PlaneGeometry(sx, sz), new T.MeshBasicMaterial({ color, transparent: true, opacity: b.on ? .28 : .14, depthWrite: false, side: T.DoubleSide }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(glass.position.x, y0 - .45 - yMid, glass.position.z);
    g.add(glass, edges, floor); v.pick.push(glass);
  }
  v.scene.add(g);
  v.tags = [
    ...(o.boxes || []).filter((b) => b.label !== "").map((b) => ({ id: b.id, kind: "box", label: b.label || b.id, color: b.color, on: b.on,
      at: [(b.min[0] + b.max[0] + 1) / 2 - .5, Math.min(b.max[1] + 1, v.yRange[1] + 10), (b.min[2] + b.max[2] + 1) / 2 - .5] })),
    ...(o.markers || []).map((m) => ({ id: m.id, kind: "pin", label: m.label, color: m.color, icon: m.icon, on: m.on, at: m.at })),
  ];
  const box = v.el.querySelector(".vx-labels");
  box.innerHTML = v.tags.map((tg, i) => tg.kind === "pin"
    ? `<button class="vx-pin ${tg.on ? "on" : ""}" data-vx-pick="${esc(tg.id)}" data-i="${i}" style="--c:${tg.color || "#e0453a"}"><i>${tg.icon ? itemIcon(tg.icon) : ""}</i>${tg.label ? `<span>${esc(tg.label)}</span>` : ""}</button>`
    : `<button class="vx-tag ${tg.on ? "on" : ""}" data-vx-pick="${esc(tg.id)}" data-i="${i}" style="--c:${tg.color || "#e48ef0"}"><b>${esc(tg.label)}</b></button>`).join("");
}
function vxLabels(v) {
  if (!v.tags || !v.el) return;
  const T = v.T, p = new T.Vector3(), w = v.host.clientWidth, h = v.host.clientHeight, [cx, yMid, cz] = v.center;
  v.el.querySelectorAll("[data-i]").forEach((el) => {
    const tg = v.tags[Number(el.dataset.i)];
    p.set(tg.at[0] - cx, tg.at[1] - yMid + (tg.kind === "pin" ? 1 : 0), tg.at[2] - cz).project(v.cam);
    const x = (p.x + 1) / 2 * w, y = (1 - p.y) / 2 * h, out = x < -40 || y < -40 || x > w + 40 || y > h + 40;
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    el.hidden = out;
  });
}

/* ---------- interactions ---------- */
function vxBind(v) {
  const c = v.renderer.domElement;
  let drag = null, moved = false;
  c.addEventListener("contextmenu", (e) => e.preventDefault());
  c.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey, o: { ...v.orbit } }; moved = false; c.setPointerCapture(e.pointerId); v.spin = false; });
  c.addEventListener("pointermove", (e) => {
    if (!drag) { vxHover(v, e); return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
    if (drag.pan) {
      const k = v.span * 1.24 / v.host.clientHeight / v.orbit.zoom, az = v.orbit.az * Math.PI / 180;
      v.orbit.tx = drag.o.tx - (dx * Math.cos(az) + dy * Math.sin(az) * 1.4) * k;
      v.orbit.tz = drag.o.tz - (-dx * Math.sin(az) + dy * Math.cos(az) * 1.4) * k;
    } else {
      v.orbit.az = drag.o.az - dx * .35;
      v.orbit.el = Math.max(12, Math.min(89, drag.o.el + dy * .25));
    }
    vxRender(v);
  });
  c.addEventListener("pointerup", (e) => { const was = drag; drag = null; if (was && !moved) vxClick(v, e); });
  c.addEventListener("wheel", (e) => { e.preventDefault(); v.orbit.zoom = Math.max(.6, Math.min(7, v.orbit.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12))); vxRender(v); }, { passive: false });
}
function vxRay(v, e) {
  const T = v.T, b = v.renderer.domElement.getBoundingClientRect();
  const ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1), v.cam);
  const hit = ray.intersectObjects(v.pick || [], false)
    .sort((a, b2) => a.object.geometry.parameters.width * a.object.geometry.parameters.depth - b2.object.geometry.parameters.width * b2.object.geometry.parameters.depth)[0];
  return hit ? hit.object.userData.id : null;
}
function vxHover(v, e) {
  const id = vxRay(v, e);
  v.renderer.domElement.style.cursor = id ? "pointer" : "grab";
  if (id !== v.hot) { v.hot = id; v.el.querySelectorAll(".vx-tag").forEach((t2) => t2.classList.toggle("hot", t2.dataset.vxPick === id)); }
}
function vxClick(v, e) { const id = vxRay(v, e); if (id && v.onPick) v.onPick(id); }
document.addEventListener("click", (e) => {
  const pick = e.target.closest("[data-vx-pick]");
  const host = e.target.closest("[data-x-voxel]");
  if (!host) return;
  const v = VX.views.get(host.dataset.xVoxel); if (!v) return;
  if (pick) { v.onPick && v.onPick(pick.dataset.vxPick); return; }
  const b = e.target.closest("[data-vx]"); if (!b) return;
  if (b.dataset.vx === "reset") { Object.assign(v.orbit, v.home); vxRender(v); }
  if (b.dataset.vx === "top") { v.orbit.el = v.orbit.el > 80 ? 35 : 89; vxRender(v); }
  if (b.dataset.vx === "spin") { v.spin = !v.spin; if (v.spin) vxSpin(v); }
});
function vxSpin(v) {
  if (!v.spin || !v.renderer.domElement.isConnected) { v.spin = false; return; }
  v.orbit.az += .25; vxRender(v); requestAnimationFrame(() => vxSpin(v));
}
/** L'île sort du sol, tronçon par tronçon, du centre vers les bords (1,4 s). */
function vxRise(v) {
  const t0 = performance.now(), dur = 1400, m4 = new v.T.Matrix4();
  const far = v.span * .72;
  const frame = (now) => {
    const k = Math.min(1, (now - t0) / dur);
    for (const it of v.instances) {
      it.list.forEach(([x, y, z], i) => {
        const d = Math.hypot(Math.floor(x / 16), Math.floor(z / 16)) * 16 / far, local = Math.max(0, Math.min(1, (k * 1.6 - d * .6) / .55));
        const e = 1 - Math.pow(1 - local, 3), drop = (1 - e) * 26;
        m4.makeScale(it.step * Math.max(.001, e), it.thin * Math.max(.001, e), it.step * Math.max(.001, e));
        m4.setPosition(x, y - it.yMid - (1 - it.thin) / 2 - drop, z);
        it.mesh.setMatrixAt(i, m4);
      });
      it.mesh.instanceMatrix.needsUpdate = true;
    }
    vxCamera(v); v.renderer.render(v.scene, v.cam); vxLabels(v);
    if (k < 1 && v.renderer.domElement.isConnected) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/* ---------- point d'entrée ---------- */
X.voxelDraw = async (key, o) => {
  const el = document.querySelector(`[data-x-voxel="${CSS.escape(key)}"]`);
  if (!el) return;
  let v = VX.views.get(key);
  // même terrain qu'au dernier rendu : la scène revient tout de suite dans le nouveau cadre, sans écran d'attente
  const same = v && v.tkey === `${o.page}|${o.world}|${o.area.map((n) => Math.round(n)).join(",")}`;
  if (same) { el.classList.add("ready", "instant"); v.el = el; v.host = el.querySelector(".vx-stage"); v.host.appendChild(v.renderer.domElement); vxResize(v); }
  const T = VX.three || (VX.three = await import("../vendor/three-0.156.1.module.min.js"));
  await TEX.ready;
  const [tkey, data] = await vxTerrain(o).catch((er) => { el.querySelector(".vx-wait span").textContent = X.errText(o.page, er); return [null, null]; });
  if (!data || !el.isConnected) return;
  const fresh = !v || v.tkey !== tkey;
  if (fresh) {
    if (v && v.renderer) { v.renderer.dispose(); }
    v = { T, tkey, orbit: null };
    v.renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    v.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    v.renderer.shadowMap.enabled = true; v.renderer.shadowMap.type = T.PCFSoftShadowMap;
    v.renderer.outputColorSpace = T.SRGBColorSpace;
    v.scene = new T.Scene();
    v.scene.add(await vxBuild(T, v, data));
    vxLights(T, v);
    v.cam = new T.OrthographicCamera(-1, 1, 1, -1, -v.span * 6, v.span * 6);
    v.home = { az: 225, el: 36, zoom: 1.5, tx: 0, ty: 0, tz: 0 };
    v.orbit = { ...v.home };
    VX.views.set(key, v);
    vxBind(v);
  }
  v.el = el; v.host = el.querySelector(".vx-stage"); v.onPick = o.onPick;
  v.host.appendChild(v.renderer.domElement);
  el.classList.add("ready");
  vxResize(v);
  vxOverlays(T, v, o);
  if (fresh) vxRise(v); else vxRender(v);
};
/** Centre la caméra sur une zone ou un point (en blocs). */
X.voxelFocus = (key, at, zoom) => {
  const v = VX.views.get(key); if (!v || !v.center) return;
  v.orbit.tx = at[0] - v.center[0]; v.orbit.ty = (at[1] ?? v.center[1]) - v.center[1]; v.orbit.tz = at[2] - v.center[2];
  if (zoom) v.orbit.zoom = zoom;
  vxRender(v);
};
window.addEventListener("resize", () => { for (const v of VX.views.values()) if (v.renderer && v.renderer.domElement.isConnected) { vxResize(v); vxRender(v); } });
