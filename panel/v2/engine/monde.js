/* NyxCore — refonte graphique (maquette du 2026-11-10, jamais publiée telle quelle).
   Moteur des dioramas : les illustrations du panneau sont des scènes en vrais blocs, construites dans le navigateur à
   partir des textures du jeu (assets/mc, celles que le plugin tire du client officiel). Rien n'est peint ni généré.
   - Atlas : les textures 16×16 rangées dans une image, teintées comme le jeu teinte l'herbe et les feuilles.
   - Voxels : des blocs posés sur une grille, fondus en un seul maillage (faces cachées retirées, ombre de contact
     dans les angles), plus des boîtes libres (dalles, bûches, lanternes) et des plantes en croix.
   - wave() : chaque bloc sort de son centre selon un délai, pour la construction « bloc par bloc » de la DA Donjons.
   - Hero : un joueur en 3D depuis son skin 64×64 (deux couches, bras fins), animé (respire, regarde, salue, s'assoit).
   - itemMesh : un objet du jeu épaissi pixel par pixel (l'objet qui flotte au-dessus de chaque lieu).
   - Particles, glow, runeRing, Strip : braises, fumée, pétales, lueurs, cercle de glyphes, textures animées. */
import * as THREE from "../../vendor/three-0.156.1.module.min.js";
export { THREE };

export const MC = "assets/mc/";
export const loadImg = (url) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = url; });
export const mk = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
export const hash = (x, y = 0, z = 0) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** Rebond d'arrivée (dépasse un peu puis se pose). */
export const back = (k) => { const x = clamp(k) - 1; return 1 + 2.70158 * x * x * x + 1.70158 * x * x; };

/** Une image 16×16 d'une texture (la n-ième d'une bande animée), teintée sur ses seuls pixels. */
export function frame(image, tint, n = 0) {
  const c = mk(16, 16), g = c.getContext("2d"); g.imageSmoothingEnabled = false;
  if (!image) { g.fillStyle = "#7d7a80"; g.fillRect(0, 0, 16, 16); return c; }
  const draw = () => g.drawImage(image, 0, n * image.width, image.width, image.width, 0, 0, 16, 16);
  draw();
  if (tint) { g.globalCompositeOperation = "multiply"; g.fillStyle = tint; g.fillRect(0, 0, 16, 16); g.globalCompositeOperation = "destination-in"; draw(); g.globalCompositeOperation = "source-over"; }
  return c;
}
function pixelTex(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.flipY = false; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ------------------------------------------------------------------ atlas -- */
export class Atlas {
  constructor() { this.cv = mk(256, 256); this.g = this.cv.getContext("2d"); this.g.imageSmoothingEnabled = false; this.at = new Map(); this.tex = pixelTex(this.cv); }
  /** spec : { nom: "texture" } ou { nom: ["texture", teinte, calque, teinteDuCalque, [x, y, l, h] du morceau à garder] } */
  async load(spec) {
    const base = this.at.size, keys = Object.keys(spec);
    keys.forEach((k, i) => this.at.set(k, base + i));
    await Promise.all(keys.map(async (key) => {
      const [src, tint, over, overTint, crop] = [].concat(spec[key]), i = this.at.get(key);
      const [a, b] = await Promise.all([loadImg(`${MC}block/${src}.png`), over ? loadImg(`${MC}block/${over}.png`) : null]);
      const x = (i % 16) * 16, y = (i >> 4) * 16;
      if (crop) this.g.drawImage(frame(a, tint), ...crop, x, y, 16, 16); else this.g.drawImage(frame(a, tint), x, y);
      if (b) this.g.drawImage(frame(b, overTint), x, y);
    }));
    this.tex.needsUpdate = true;
  }
  uv(key) { const i = this.at.get(key) ?? 0, e = .0005, x = i % 16, y = i >> 4; return [x / 16 + e, y / 16 + e, (x + 1) / 16 - e, (y + 1) / 16 - e]; }
}

/* ------------------------------------------------------------------ blocs -- */
const FACES = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0], k: "s" }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], k: "s" },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], k: "t" }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], k: "b" },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], k: "s" }, { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0], k: "s" },
];
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const AO = [.46, .66, .84, 1];

export class Voxels {
  /** defs : { nom: { t, s, b, cut (feuilles : ne cache rien), axis ("x" | "z" : tronc couché) } } */
  constructor(atlas, defs) { this.atlas = atlas; this.defs = defs; this.m = new Map(); this.boxes = []; this.crosses = []; }
  set(x, y, z, name) { if (name) this.m.set(`${x},${y},${z}`, name); else this.m.delete(`${x},${y},${z}`); return this; }
  get(x, y, z) { return this.m.get(`${x},${y},${z}`); }
  fill(x0, y0, z0, x1, y1, z1, name) { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) this.set(x, y, z, name); return this; }
  /** Boîte libre, en blocs (pas de face retirée) : dalle, bûche, lanterne… */
  box(x0, y0, z0, x1, y1, z1, tile, o = {}) { this.boxes.push({ a: [x0, y0, z0], b: [x1, y1, z1], tile, shade: 1, ...o }); return this; }
  /** Plante en croix dans la case (x, y, z). */
  cross(x, y, z, tile, h = 1, w = .72) { this.crosses.push({ x, y, z, tile, h, w }); return this; }

  /** delay(x, y, z) : seconde à laquelle le bloc sort (vague de construction). */
  build(delay = () => 0) {
    const P = [], N = [], U = [], C = [], A = [], D = [], I = [];
    const solid = (x, y, z) => { const n = this.m.get(`${x},${y},${z}`); return n && !this.defs[n].cut ? 1 : 0; };
    const tri = (b, ao) => (ao[0] + ao[2] >= ao[1] + ao[3] ? I.push(b, b + 1, b + 2, b, b + 2, b + 3) : I.push(b + 1, b + 2, b + 3, b + 1, b + 3, b));

    for (const [key, name] of this.m) {
      const [x, y, z] = key.split(",").map(Number), def = this.defs[name];
      const jit = 1 - hash(x, y, z) * .09, d = delay(x + .5, y + .5, z + .5);
      for (const f of FACES) {
        const nx = x + f.n[0], ny = y + f.n[1], nz = z + f.n[2], nb = this.m.get(`${nx},${ny},${nz}`);
        if (nb && (!this.defs[nb].cut || nb === name)) continue;
        const along = def.axis === "x" ? f.n[0] : def.axis === "z" ? f.n[2] : 0;
        const tile = def.axis ? (along ? def.t : def.s) : f.k === "t" ? def.t : f.k === "b" ? def.b : def.s;
        const rot = def.axis && !along && (def.axis === "x" || f.n[0] !== 0);
        const [u0, v0, u1, v1] = this.atlas.uv(tile), base = P.length / 3, ao = [];
        for (const [su, sv] of CORNERS) {
          P.push(x + .5 + (f.n[0] + f.u[0] * su + f.v[0] * sv) * .5, y + .5 + (f.n[1] + f.u[1] * su + f.v[1] * sv) * .5, z + .5 + (f.n[2] + f.u[2] * su + f.v[2] * sv) * .5);
          N.push(...f.n);
          if (rot) U.push(sv < 0 ? u0 : u1, su < 0 ? v0 : v1); else U.push(su < 0 ? u0 : u1, sv < 0 ? v1 : v0);
          const s1 = solid(nx + f.u[0] * su, ny + f.u[1] * su, nz + f.u[2] * su), s2 = solid(nx + f.v[0] * sv, ny + f.v[1] * sv, nz + f.v[2] * sv);
          const co = solid(nx + f.u[0] * su + f.v[0] * sv, ny + f.u[1] * su + f.v[1] * sv, nz + f.u[2] * su + f.v[2] * sv);
          const a = def.cut ? 3 : s1 && s2 ? 0 : 3 - s1 - s2 - co;
          ao.push(a); const sh = AO[a] * jit; C.push(sh, sh, sh); A.push(x + .5, y + .5, z + .5); D.push(d);
        }
        tri(base, ao);
      }
    }
    for (const { a, b, tile, shade, full, rot } of this.boxes) {
      const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], h = [(b[0] - a[0]) / 2, (b[1] - a[1]) / 2, (b[2] - a[2]) / 2];
      const [u0, v0, u1, v1] = this.atlas.uv(tile), d = delay(...c) + .12;
      for (const f of FACES) {
        const hu = Math.abs(f.u[0] * h[0] + f.u[1] * h[1] + f.u[2] * h[2]), hv = Math.abs(f.v[0] * h[0] + f.v[1] * h[1] + f.v[2] * h[2]);
        const turn = rot && f.k !== "s", lu = full ? 1 : Math.min(1, (turn ? hv : hu) * 2), lv = full ? 1 : Math.min(1, (turn ? hu : hv) * 2);
        const base = P.length / 3, lit = shade * (f.k === "b" ? .6 : 1);
        for (const [su, sv] of CORNERS) {
          P.push(c[0] + f.n[0] * h[0] + f.u[0] * su * hu + f.v[0] * sv * hv, c[1] + f.n[1] * h[1] + f.u[1] * su * hu + f.v[1] * sv * hv, c[2] + f.n[2] * h[2] + f.u[2] * su * hu + f.v[2] * sv * hv);
          N.push(...f.n);
          if (turn) U.push(sv < 0 ? u0 : u0 + (u1 - u0) * lu, su < 0 ? v0 : v0 + (v1 - v0) * lv);
          else U.push(su < 0 ? u0 : u0 + (u1 - u0) * lu, sv < 0 ? v0 + (v1 - v0) * lv : v0);
          C.push(lit, lit, lit); A.push(...c); D.push(d);
        }
        I.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    for (const { x, y, z, tile, h, w } of this.crosses) {
      const [u0, v0, u1, v1] = this.atlas.uv(tile), c = [x + .5, y + h / 2, z + .5], d = delay(...c) + .2, k = w / 2;
      for (const [ax, az] of [[1, 1], [1, -1]]) for (const side of [1, -1]) {
        const base = P.length / 3;
        for (const [su, sv] of CORNERS) {
          P.push(c[0] + ax * su * k * side, y + (sv > 0 ? h : 0), c[2] + az * su * k * side);
          N.push(0, 1, 0); U.push(su * side < 0 ? u0 : u1, sv < 0 ? v1 : v0); C.push(1, 1, 1); A.push(...c); D.push(d);
        }
        I.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
    g.setAttribute("aC", new THREE.Float32BufferAttribute(A, 3)); g.setAttribute("aD", new THREE.Float32BufferAttribute(D, 1));
    g.setIndex(I); g.computeBoundingSphere();
    return g;
  }
}

/** Vague de construction : le sommet part du centre de son bloc et monte en place quand uT dépasse son délai. */
export function wave(mat, uT) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = uT;
    sh.vertexShader = "attribute vec3 aC;\nattribute float aD;\nuniform float uT;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      float wk = clamp((uT - aD) / .62, 0., 1.), wx = wk - 1.;
      float wb = 1. + 2.70158 * wx * wx * wx + 1.70158 * wx * wx;
      transformed = aC + (transformed - aC) * wb;
      transformed.y -= (1. - wk) * (1. - wk) * 2.6;`);
  };
  mat.customProgramCacheKey = () => "nyx-wave";
  return mat;
}
/** Le maillage d'un monde de blocs, avec ses ombres qui suivent la vague. */
export function voxelMesh(geo, atlas, uT) {
  const mesh = new THREE.Mesh(geo, wave(new THREE.MeshStandardMaterial({ map: atlas.tex, vertexColors: true, alphaTest: .5, roughness: 1, metalness: 0 }), uT));
  mesh.customDepthMaterial = wave(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlas.tex, alphaTest: .5 }), uT);
  mesh.customDistanceMaterial = wave(new THREE.MeshDistanceMaterial({ map: atlas.tex, alphaTest: .5 }), uT);
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  return mesh;
}

/* ------------------------------------------------------------------ textures animées -- */
export class Strip {
  /** flipY : pour les géométries de Three.js (plan, cube), dont les UV partent du bas. */
  constructor(image, { tint, fps = 8, flipY = false } = {}) {
    this.img = image; this.tint = tint; this.fps = fps; this.n = image ? Math.max(1, Math.round(image.height / image.width)) : 1;
    this.cv = mk(16, 16); this.tex = pixelTex(this.cv); this.tex.flipY = flipY; this.f = -1; this.tick(0);
  }
  tick(t) {
    const f = Math.floor(t * this.fps) % this.n; if (f === this.f) return; this.f = f;
    const g = this.cv.getContext("2d"); g.clearRect(0, 0, 16, 16); g.drawImage(frame(this.img, this.tint, f), 0, 0); this.tex.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------ joueur en 3D -- */
/** Boîte d'un membre, dépliée comme dans un skin : (u, v) = coin de sa zone, en pixels du skin 64×64. */
function skinBox(w, h, d, u, v, inf = 0) {
  const x = w / 2 + inf, y = h / 2 + inf, z = d / 2 + inf, e = .02, P = [], N = [], U = [], I = [];
  const face = (pts, n, ua, ub, va, vb) => {
    const b = P.length / 3; pts.forEach((p) => { P.push(...p); N.push(...n); });
    U.push((ua + e) / 64, (vb - e) / 64, (ub - e) / 64, (vb - e) / 64, (ub - e) / 64, (va + e) / 64, (ua + e) / 64, (va + e) / 64);
    I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  face([[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]], [0, 0, 1], u + d, u + d + w, v + d, v + d + h);                              // devant
  face([[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]], [0, 0, -1], u + 2 * d + w, u + 2 * d + 2 * w, v + d, v + d + h);          // dos
  face([[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]], [-1, 0, 0], u, u + d, v + d, v + d + h);                                  // sa droite
  face([[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]], [1, 0, 0], u + d + w, u + 2 * d + w, v + d, v + d + h);                       // sa gauche
  face([[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]], [0, 1, 0], u + d, u + d + w, v, v + d);                                       // dessus
  face([[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]], [0, -1, 0], u + d + w, u + d + 2 * w, v, v + d);                          // dessous
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
  return g;
}

export class Hero {
  /** skin : canevas 64×64 ; regarde vers +Z ; pieds à l'origine ; 1,87 bloc de haut. */
  constructor(skin, { slim = false, seed = 0 } = {}) {
    const tex = pixelTex(skin);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 });
    const over = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0, alphaTest: .5, side: THREE.DoubleSide });
    const part = (w, h, d, u, v, ou, ov, px, py, oy, inf = .3) => {
      const p = new THREE.Group(); p.position.set(px, py, 0);
      const a = new THREE.Mesh(skinBox(w, h, d, u, v), mat), b = new THREE.Mesh(skinBox(w, h, d, ou, ov, inf), over);
      for (const m of [a, b]) { m.position.y = oy; m.castShadow = m.receiveShadow = true; }
      p.add(a, b); return p;
    };
    const aw = slim ? 3 : 4;
    this.root = new THREE.Group(); this.rig = new THREE.Group(); this.rig.scale.setScalar(.0585); this.root.add(this.rig);
    this.head = part(8, 8, 8, 0, 0, 32, 0, 0, 24, 4, .5);
    this.body = part(8, 12, 4, 16, 16, 16, 32, 0, 18, 0);
    this.armR = part(aw, 12, 4, 40, 16, 40, 32, -(4 + aw / 2), 22, -4);
    this.armL = part(aw, 12, 4, 32, 48, 48, 48, 4 + aw / 2, 22, -4);
    this.legR = part(4, 12, 4, 0, 16, 0, 32, -2, 12, -6);
    this.legL = part(4, 12, 4, 16, 48, 0, 48, 2, 12, -6);
    this.rig.add(this.head, this.body, this.armR, this.armL, this.legR, this.legL);
    this.mats = [mat, over];
    Object.assign(this, { seed, sit: false, born: 0, waveTo: 0, hopAt: -9, look: null, yaw: 0, pitch: 0, baseY: 0, big: 1, size: 1 });
  }
  /* Le joueur est montré avec son skin seul, sans objet en main. */
  update(t, dt) {
    const s = this.seed, b = Math.sin(t * 1.5 + s * 9);
    this.size += (this.big - this.size) * Math.min(1, dt * 10);
    const k = back((t - this.born) / .55); this.root.scale.setScalar(Math.max(.0001, k * this.size));
    const hop = t - this.hopAt, jump = hop > 0 && hop < .5 ? Math.sin(hop / .5 * Math.PI) * .42 : 0;
    this.root.position.y = this.baseY + jump;
    this.body.position.y = 18 + b * .12; this.head.position.y = 24 + b * .18;
    const waving = t < this.waveTo, lift = this.sit ? -.5 : 0;
    this.armR.rotation.set(waving ? 0 : lift + Math.sin(t * .9 + s * 5) * .07, 0, waving ? -2.5 + Math.sin(t * 10) * .32 : -(.06 + b * .03));
    this.armL.rotation.set(lift + Math.sin(t * .9 + s * 5 + 2) * -.07, 0, .06 + b * .03);
    if (this.sit) { this.legR.rotation.set(-1.42, .12, 0); this.legL.rotation.set(-1.42, -.12, 0); }
    else { this.legR.rotation.set(jump * -.5, 0, 0); this.legL.rotation.set(jump * .5, 0, 0); }
    // la tête : suit un point (le curseur, le feu), sinon regarde autour d'elle
    let ty = Math.sin(t * .4 + s * 20) * .45 + Math.sin(t * .13 + s * 7) * .25, tp = Math.sin(t * .31 + s * 3) * .12;
    if (this.look) { ty = clamp(this.look[0], -1, 1); tp = clamp(this.look[1], -.5, .5); }
    this.yaw += (ty - this.yaw) * Math.min(1, dt * 6); this.pitch += (tp - this.pitch) * Math.min(1, dt * 6);
    this.head.rotation.set(this.pitch, this.yaw, 0);
  }
}

/** Skin de démonstration : Steve ou Alex dont on tourne les couleurs des habits (les vrais skins viennent du serveur). */
export function demoSkin(image, seed) {
  const c = mk(64, 64), g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(image, 0, 0);
  if (!seed) return c;
  const id = g.getImageData(0, 0, 64, 64), d = id.data, col = new THREE.Color(), hsl = {};
  const top = hash(seed, 1) * .9 + .05, legs = hash(seed, 2) * .9 + .05, dark = hash(seed, 3) * .28 - .1;
  const px = (x, y) => { const i = (y * 64 + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const near = (i, c, max) => Math.abs(d[i] - c[0]) + Math.abs(d[i + 1] - c[1]) + Math.abs(d[i + 2] - c[2]) < max;
  const hairRef = px(12, 2), skinRef = px(9, 13);                    // dessus de la tête, joue
  const HAIR = [[.07, .5, .2], [.1, .75, .55], [0, 0, .12], [.04, .7, .38], [0, 0, .82], [.08, .55, .3]], hair = HAIR[Math.floor(hash(seed, 4) * HAIR.length)];
  const tone = .74 + hash(seed, 5) * .36;                            // teint : de foncé à clair
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const i = (y * 64 + x) * 4; if (!d[i + 3]) continue;
    col.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255).getHSL(hsl);
    if (y < 16 && near(i, hairRef, 70)) col.setHSL(hair[0], hair[1], clamp(hair[2] + (hsl.l - .2) * .8));
    else if (near(i, skinRef, 110)) col.setHSL(hsl.h, hsl.s, clamp(hsl.l * tone));
    else if (y < 16 || hsl.s < .12) continue;
    else { const isLeg = (y < 48 && x < 16) || (y >= 48 && x < 32); col.setHSL((hsl.h + (isLeg ? legs : top)) % 1, clamp(hsl.s * 1.05), clamp(hsl.l + (isLeg ? dark * .5 : dark))); }
    d[i] = col.r * 255; d[i + 1] = col.g * 255; d[i + 2] = col.b * 255;
  }
  g.putImageData(id, 0, 0);
  return c;
}
/** Le visage d'un skin (avec son chapeau), en image 8×8 à agrandir en pixels nets. */
export function headURL(skin) {
  const c = mk(8, 8), g = c.getContext("2d"); g.imageSmoothingEnabled = false;
  g.drawImage(skin, 8, 8, 8, 8, 0, 0, 8, 8); g.drawImage(skin, 40, 8, 8, 8, 0, 0, 8, 8);
  return c.toDataURL();
}

/** Objet en volume : chaque pixel de son image devient un petit cube, comme un objet lâché au sol dans le jeu.
    n : côté de la grille de l'image (16 pour un objet du jeu, 32 pour un emblème plus fin) ; l'objet garde la même taille. */
export function itemMesh(image, unlit = false, n = 16) {
  const c = mk(n, n), g = c.getContext("2d", { willReadFrequently: true }), h = n / 2; g.imageSmoothingEnabled = false; g.drawImage(image, 0, 0, n, n);
  const d = g.getImageData(0, 0, n, n).data, on = (x, y) => x >= 0 && y >= 0 && x < n && y < n && d[(y * n + x) * 4 + 3] > 100;
  const P = [], N = [], C = [], I = [], col = new THREE.Color();
  const quad = (pts, n, k) => { const b = P.length / 3; pts.forEach((p) => { P.push(...p); N.push(...n); C.push(col.r * k, col.g * k, col.b * k); }); I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!on(x, y)) continue;
    const i = (y * n + x) * 4; col.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace);
    const x0 = x - h, x1 = x - h + 1, y1 = h - y, y0 = h - 1 - y, z = n / 32;
    quad([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [0, 0, 1], 1);
    quad([[x1, y0, -z], [x0, y0, -z], [x0, y1, -z], [x1, y1, -z]], [0, 0, -1], 1);
    if (!on(x - 1, y)) quad([[x0, y0, -z], [x0, y0, z], [x0, y1, z], [x0, y1, -z]], [-1, 0, 0], .8);
    if (!on(x + 1, y)) quad([[x1, y0, z], [x1, y0, -z], [x1, y1, -z], [x1, y1, z]], [1, 0, 0], .8);
    if (!on(x, y - 1)) quad([[x0, y1, z], [x1, y1, z], [x1, y1, -z], [x0, y1, -z]], [0, 1, 0], .9);
    if (!on(x, y + 1)) quad([[x0, y0, -z], [x1, y0, -z], [x1, y0, z], [x0, y0, z]], [0, -1, 0], .7);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); geo.setIndex(I); if (n !== 16) geo.scale(16 / n, 16 / n, 16 / n);
  // unlit : couleurs telles quelles (icône qui flotte, lisible de nuit) ; sinon éclairé par la scène
  const m = new THREE.Mesh(geo, unlit ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, metalness: .1 })); m.castShadow = true;
  return m;
}

/* ------------------------------------------------------------------ particules, lueurs, glyphes -- */
export class Particles {
  constructor(max = 500) {
    this.max = max; this.p = [];
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(max * 3), 3));
    g.setAttribute("aCol", new THREE.BufferAttribute(new Float32Array(max * 4), 4));
    g.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(max), 1));
    this.u = { uScale: { value: 600 } };
    const mat = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: "attribute vec4 aCol; attribute float aSize; uniform float uScale; varying vec4 vCol;\nvoid main(){ vCol = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_PointSize = aSize * uScale / -mv.z; gl_Position = projectionMatrix * mv; }",
      fragmentShader: "varying vec4 vCol;\nvoid main(){ gl_FragColor = vCol; }" });
    this.points = new THREE.Points(g, mat); this.points.frustumCulled = false;
  }
  /** o : x y z, vx vy vz, life, size, grow, col [r, g, b], a, add (lumière), sway, g (pesanteur) */
  emit(o) { if (this.p.length < this.max) this.p.push({ vx: 0, vy: 0, vz: 0, life: 1, size: .08, grow: 0, a: 1, add: true, sway: 0, g: 0, age: 0, s: Math.random() * 9, ...o }); }
  update(dt, t, scale) {
    this.u.uScale.value = scale;
    const P = this.geo.attributes.position.array, C = this.geo.attributes.aCol.array, S = this.geo.attributes.aSize.array;
    let n = 0;
    for (let i = this.p.length - 1; i >= 0; i--) {
      const q = this.p[i]; q.age += dt; if (q.age >= q.life) { this.p.splice(i, 1); continue; }
      q.vy -= q.g * dt; q.x += (q.vx + Math.sin(t * 1.7 + q.s) * q.sway) * dt; q.y += q.vy * dt; q.z += (q.vz + Math.cos(t * 1.3 + q.s) * q.sway) * dt;
      const k = q.age / q.life, fade = Math.min(1, k * 8) * (1 - k * k), a = q.a * fade * (q.tw ? .55 + .45 * Math.sin(t * q.tw + q.s) : 1);
      P[n * 3] = q.x; P[n * 3 + 1] = q.y; P[n * 3 + 2] = q.z; S[n] = q.size + q.grow * k;
      C[n * 4] = q.col[0] * a; C[n * 4 + 1] = q.col[1] * a; C[n * 4 + 2] = q.col[2] * a; C[n * 4 + 3] = q.add ? 0 : a;
      n++;
    }
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = this.geo.attributes.aCol.needsUpdate = this.geo.attributes.aSize.needsUpdate = true;
  }
}

let glowTex;
/** Halo de lumière (image ronde douce, ajoutée à ce qu'il y a derrière). */
export function glow(color, size, opacity = 1) {
  if (!glowTex) {
    const c = mk(128, 128), g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(.25, "rgba(255,255,255,.42)"); r.addColorStop(.6, "rgba(255,255,255,.1)"); r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.fillRect(0, 0, 128, 128); glowTex = new THREE.CanvasTexture(c); glowTex.colorSpace = THREE.SRGBColorSpace;
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  s.scale.setScalar(size); return s;
}
/** Cercle de glyphes de la table d'enchantement, à plat sur le sol. */
export function runeRing(glyphs, radius, count, color, opacity = .9) {
  const S = 512, c = mk(S, S), g = c.getContext("2d"); g.imageSmoothingEnabled = false;
  g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 3; g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 8, 0, 7); g.stroke();
  g.lineWidth = 2; g.strokeStyle = "rgba(255,255,255,.3)"; g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 62, 0, 7); g.stroke();
  const usable = glyphs.filter(Boolean);
  for (let i = 0; i < count && usable.length; i++) {
    const a = i / count * Math.PI * 2, im = usable[(i * 7) % usable.length];
    g.save(); g.translate(S / 2 + Math.cos(a) * (S / 2 - 36), S / 2 + Math.sin(a) * (S / 2 - 36)); g.rotate(a + Math.PI / 2); g.drawImage(im, -16, -16, 32, 32); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), new THREE.MeshBasicMaterial({ map: t, color, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  m.rotation.x = -Math.PI / 2; return m;
}
