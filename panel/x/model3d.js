/* NyxCore — visionneuse 3D des modèles (1.3).
    Les modèles de ModelEngine sont des fichiers Blockbench (.bbmodel) : cubes, os, textures intégrées et
   animations. On les dessine ici en Three.js (le même que la carte 3D, chargé à la demande) : textures en pixels nets,
   os imbriqués avec leurs pivots, animations jouées comme dans Blockbench (rotation, position, échelle ; interpolation
   linéaire, par paliers ou Catmull-Rom), ombre au sol, boîte de collision en option. On tourne (glisser) et zoome
   (molette) ; le modèle tourne seul tant qu'on n'y touche pas (animations permises seulement).
   Conventions de Blockbench reprises telles quelles : unités = pixels (16 par bloc), pivots (origin) et rotations en
   degrés dans l'ordre ZYX ; dans les animations, rotations X et Y et position X de signe inverse (format Bedrock).
   Les valeurs Molang (texte) ne sont pas calculées (pas d'eval : la CSP du panneau l'interdit) : seulement les nombres
   et la forme simple « math.sin(q.anim_time * k) * a ». En maquette : x/demo/swamp_toad.bbmodel (notre crapaud).

   X.model3d("cle", { height }) : le cadre (HTML) ; X.modelDraw("cle", { page, id, anim, hitbox: { w, h }, onAnim })
   après le rendu : charge GET /api/x/<page>/bbmodel/<id>, garde la scène d'un rendu à l'autre. */
"use strict";

const M3 = { views: new Map(), files: new Map() };

X.model3d = (key, { height = 380 } = {}) => `<div class="x-m3" data-x-m3="${esc(key)}" style="--m3-h:${height}px">
  <div class="m3-stage"></div>
  <div class="m3-ui"><button class="vx-b" data-m3="spin" title="${esc(t("x.vx.spin"))}">⟲</button><button class="vx-b" data-m3="box" title="${esc(t("x.m3.hitbox"))}">▢</button><button class="vx-b" data-m3="reset" title="${esc(t("x.vx.reset"))}">⌂</button></div>
  <div class="m3-anims"></div>
  <div class="vx-wait"><i class="spin"></i><span>${t("x.m3.loading")}</span></div></div>`;

/* ---------- fichier ---------- */
async function m3File(o) {
  const k = `${o.page}|${o.id}`;
  if (!M3.files.has(k)) {
    M3.files.set(k, (async () => {
      if (api.mode !== "live") return (await fetch("x/demo/swamp_toad.bbmodel")).json();
      return X.get(o.page, `bbmodel/${encodeURIComponent(o.id)}`); // /api/x/… ou /api/module/… selon la page
    })());
    M3.files.get(k).catch(() => M3.files.delete(k));
  }
  return [k, await M3.files.get(k)];
}

/* ---------- géométrie d'un cube (6 faces, UV de Blockbench) ---------- */
const M3_FACES = { // coins vus de l'extérieur : haut-gauche, haut-droite, bas-droite, bas-gauche ; a = from, b = to
  north: (a, b) => [[b[0], b[1], a[2]], [a[0], b[1], a[2]], [a[0], a[1], a[2]], [b[0], a[1], a[2]]],
  south: (a, b) => [[a[0], b[1], b[2]], [b[0], b[1], b[2]], [b[0], a[1], b[2]], [a[0], a[1], b[2]]],
  east: (a, b) => [[b[0], b[1], b[2]], [b[0], b[1], a[2]], [b[0], a[1], a[2]], [b[0], a[1], b[2]]],
  west: (a, b) => [[a[0], b[1], a[2]], [a[0], b[1], b[2]], [a[0], a[1], b[2]], [a[0], a[1], a[2]]],
  up: (a, b) => [[a[0], b[1], a[2]], [b[0], b[1], a[2]], [b[0], b[1], b[2]], [a[0], b[1], b[2]]],
  down: (a, b) => [[a[0], a[1], b[2]], [b[0], a[1], b[2]], [b[0], a[1], a[2]], [a[0], a[1], a[2]]],
};
/** UV « box » (uv_offset) : la disposition classique des modèles d'entités. */
function m3BoxUv(el) {
  const s = [0, 1, 2].map((i) => Math.abs(el.to[i] - el.from[i])), [u, v] = el.uv_offset || [0, 0];
  const f = (x, y, w, h) => [u + x, v + y, u + x + w, v + y + h];
  return { north: f(s[2], s[2], s[0], s[1]), east: f(0, s[2], s[2], s[1]), south: f(s[2] * 2 + s[0], s[2], s[0], s[1]),
    west: f(s[2] + s[0], s[2], s[2], s[1]), up: f(s[2] + s[0], s[2], -s[0], -s[2]), down: f(s[2] + s[0] * 2, 0, -s[0], s[2]) };
}
function m3Cube(T, el, origin, texInfo, mats) {
  const inf = el.inflate || 0;
  const a = el.from.map((v, i) => v - inf - origin[i]), b = el.to.map((v, i) => v + inf - origin[i]);
  const box = el.box_uv && el.uv_offset ? m3BoxUv(el) : null;
  const pos = [], uv = [], groups = [];
  let n = 0;
  for (const [name, corners] of Object.entries(M3_FACES)) {
    const face = (el.faces || {})[name];
    if (!face || face.texture === null || face.texture === undefined && !box) continue;
    const ti = texInfo.index(face.texture);
    if (ti < 0) continue;
    const t = texInfo.list[ti], uvs = box ? box[name] : face.uv;
    if (!uvs) continue;
    const [u1, v1, u2, v2] = uvs, W = t.uvw, H = t.uvh;
    let c = [[u1, v1], [u2, v1], [u2, v2], [u1, v2]].map(([x, y]) => [x / W, 1 - (y / H) / t.frames]);
    for (let r = ((face.rotation || 0) / 90) % 4; r > 0; r--) c = [c[3], c[0], c[1], c[2]];
    const p = corners(a, b), tri = [0, 3, 2, 0, 2, 1];
    tri.forEach((k) => { pos.push(...p[k]); uv.push(...c[k]); });
    groups.push([n, 6, ti]); n += 6;
  }
  if (!n) return null;
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  groups.forEach(([s, c, m]) => g.addGroup(s, c, m));
  const mesh = new T.Mesh(g, mats);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
const m3Rad = (d) => (Number(d) || 0) * Math.PI / 180;
function m3Rot(obj, r) { obj.rotation.order = "ZYX"; if (r) obj.rotation.set(m3Rad(r[0]), m3Rad(r[1]), m3Rad(r[2])); }

/* ---------- modèle : textures, os, cubes ---------- */
async function m3Build(T, data) {
  const res = data.resolution || { width: 16, height: 16 };
  const list = await Promise.all((data.textures || []).map(async (tx) => {
    const img = await new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = tx.source || ""; });
    const uvw = tx.uv_width || res.width, uvh = tx.uv_height || res.height;
    const frames = img ? Math.max(1, Math.round((img.height / img.width) / (uvh / uvw))) : 1;
    const map = img ? new T.Texture(img) : null;
    if (map) { map.magFilter = T.NearestFilter; map.minFilter = T.NearestFilter; map.colorSpace = T.SRGBColorSpace; map.generateMipmaps = false; map.needsUpdate = true; }
    return { uuid: tx.uuid, uvw, uvh, frames, mat: new T.MeshLambertMaterial({ map, transparent: true, alphaTest: .1, side: T.DoubleSide, color: map ? 0xffffff : 0x9a8fa8 }) };
  }));
  if (!list.length) list.push({ uvw: res.width, uvh: res.height, frames: 1, mat: new T.MeshLambertMaterial({ color: 0x9a8fa8, side: T.DoubleSide }) });
  const texInfo = { list, index: (t) => (typeof t === "number" ? (t < list.length ? t : -1) : typeof t === "string" ? list.findIndex((x) => x.uuid === t) : 0) };
  const mats = list.map((x) => x.mat);
  const boxDefault = !!(data.meta || {}).box_uv; // UV « box » : réglage du modèle, sauf si le cube dit autre chose
  const els = new Map((data.elements || []).filter((e) => e.type === undefined || e.type === "cube").map((e) => [e.uuid, { ...e, box_uv: e.box_uv ?? boxDefault }]));
  const bones = new Map(); // uuid → { obj, rest } (pour les animations)
  // Blockbench 5 range les os à part (« groups ») ; l'arbre (« outliner ») ne garde que uuid et enfants
  const groupsById = new Map((data.groups || []).map((g) => [g.uuid, g]));
  const root = new T.Group();
  const walk = (raw, parent, porigin) => {
    const node = raw && typeof raw === "object" && groupsById.has(raw.uuid) ? { ...groupsById.get(raw.uuid), children: raw.children } : raw;
    if (typeof node === "string") { // un cube
      const el = els.get(node); if (!el || el.visibility === false) return;
      const o = el.origin || [0, 0, 0], piv = new T.Group();
      piv.position.set(o[0] - porigin[0], o[1] - porigin[1], o[2] - porigin[2]); m3Rot(piv, el.rotation);
      const m = m3Cube(T, el, o, texInfo, mats); if (m) piv.add(m);
      parent.add(piv); return;
    }
    if (node.visibility === false) return;
    const o = node.origin || [0, 0, 0], g = new T.Group();
    g.position.set(o[0] - porigin[0], o[1] - porigin[1], o[2] - porigin[2]); m3Rot(g, node.rotation);
    bones.set(node.uuid, { obj: g, pos: g.position.clone(), rot: g.rotation.clone(), name: node.name });
    parent.add(g);
    (node.children || []).forEach((ch) => walk(ch, g, o));
  };
  (data.outliner || [...els.keys()]).forEach((n) => walk(n, root, [0, 0, 0]));
  return { root, bones, anims: data.animations || [] };
}

/* ---------- animations (comme l'animateur de Blockbench) ---------- */
function m3Num(v, time) {
  if (typeof v === "number") return v;
  const s = String(v ?? "").trim();
  if (s === "") return 0;
  if (/^-?[\d.]+(e-?\d+)?$/i.test(s)) return Number(s);
  // forme simple : math.sin(q.anim_time * k) * a  (Molang : degrés)
  const m = /^(-?[\d.]*)\s*\*?\s*math\.(sin|cos)\(\s*(?:q|query)\.anim_time\s*\*\s*(-?[\d.]+)\s*\)\s*(?:\*\s*(-?[\d.]+))?$/i.exec(s);
  if (m) { const f = m[2] === "sin" ? Math.sin : Math.cos; return (Number(m[1]) || 1) * f(m3Rad(time * Number(m[3]))) * (m[4] !== undefined ? Number(m[4]) : 1); }
  return 0;
}
function m3Sample(frames, time) {
  if (!frames.length) return null;
  const k = frames;
  const val = (f) => { const d = (f.data_points || [])[0] || {}; return [m3Num(d.x, time), m3Num(d.y, time), m3Num(d.z, time)]; };
  if (time <= k[0].time) return val(k[0]);
  if (time >= k[k.length - 1].time) return val(k[k.length - 1]);
  let i = 0; while (i < k.length - 1 && k[i + 1].time < time) i++;
  const a = k[i], b = k[i + 1], t = (time - a.time) / Math.max(1e-6, b.time - a.time);
  const va = val(a), vb = val(b);
  if (a.interpolation === "step") return va;
  if (a.interpolation === "catmullrom" || b.interpolation === "catmullrom") {
    const p0 = val(k[Math.max(0, i - 1)]), p3 = val(k[Math.min(k.length - 1, i + 2)]), t2 = t * t, t3 = t2 * t;
    return va.map((p1, j) => .5 * ((2 * p1) + (-p0[j] + vb[j]) * t + (2 * p0[j] - 5 * p1 + 4 * vb[j] - p3[j]) * t2 + (-p0[j] + 3 * p1 - 3 * vb[j] + p3[j]) * t3));
  }
  return va.map((x, j) => x + (vb[j] - x) * t);
}
function m3Pose(v, time) {
  for (const b of v.model.bones.values()) { b.obj.position.copy(b.pos); b.obj.rotation.copy(b.rot); b.obj.scale.set(1, 1, 1); }
  const an = v.anim; if (!an) return;
  for (const [uuid, a] of Object.entries(an.animators || {})) {
    const b = v.model.bones.get(uuid); if (!b) continue;
    const by = { rotation: [], position: [], scale: [] };
    (a.keyframes || []).forEach((f) => by[f.channel] && by[f.channel].push(f));
    for (const ch of Object.keys(by)) by[ch].sort((x, y) => x.time - y.time);
    const r = m3Sample(by.rotation, time), p = m3Sample(by.position, time), s = m3Sample(by.scale, time);
    if (r) { b.obj.rotation.x += m3Rad(-r[0]); b.obj.rotation.y += m3Rad(-r[1]); b.obj.rotation.z += m3Rad(r[2]); }
    if (p) { b.obj.position.x -= p[0]; b.obj.position.y += p[1]; b.obj.position.z += p[2]; }
    if (s) b.obj.scale.set(s[0] || 1, s[1] || 1, s[2] || 1);
  }
}

/* ---------- scène, caméra, boucle ---------- */
function m3Frame(v) {
  const T = v.T, box = new T.Box3().setFromObject(v.model.root), size = box.getSize(new T.Vector3()), c = box.getCenter(new T.Vector3());
  v.fit = { c, r: Math.max(size.x, size.y, size.z) * .5 + 4, floor: box.min.y };
}
function m3Camera(v) {
  const o = v.orbit, d = v.fit.r / Math.tan(m3Rad(v.cam.fov / 2)) * 1.15 / o.zoom;
  const az = m3Rad(o.az), el = m3Rad(o.el);
  v.cam.position.set(v.fit.c.x + Math.cos(el) * Math.sin(az) * d, v.fit.c.y + Math.sin(el) * d, v.fit.c.z + Math.cos(el) * Math.cos(az) * d);
  v.cam.lookAt(v.fit.c);
}
function m3Resize(v) {
  const r = v.host.getBoundingClientRect(), w = Math.max(10, r.width), h = Math.max(10, r.height);
  v.renderer.setSize(w, h, false); v.cam.aspect = w / h; v.cam.updateProjectionMatrix();
}
function m3Loop(v) {
  if (v.raf) return;
  const tick = (now) => {
    v.raf = 0;
    if (!v.renderer.domElement.isConnected) return;
    const dt = Math.min(.1, (now - (v.last || now)) / 1000); v.last = now;
    if (v.anim && v.playing) {
      v.time += dt * (v.speed || 1);
      const len = Number(v.anim.length) || 1;
      if (v.time > len && v.once) { v.time = len; v.playing = false; }
      else if (v.time > len) v.time = v.anim.loop === "loop" ? v.time % len : v.anim.loop === "hold" ? len : 0;
    }
    if (v.spin) v.orbit.az += dt * 14;
    m3Pose(v, v.time); m3Camera(v); v.renderer.render(v.scene, v.cam);
    if (v.onTick) v.onTick(v);
    if ((v.anim && v.playing) || v.spin || v.drag) v.raf = requestAnimationFrame(tick);
  };
  v.raf = requestAnimationFrame(tick);
}
function m3Bind(v) {
  const c = v.renderer.domElement;
  let d = null;
  c.addEventListener("pointerdown", (e) => { d = { x: e.clientX, y: e.clientY, o: { ...v.orbit } }; v.spin = false; v.drag = true; c.setPointerCapture(e.pointerId); m3Loop(v); });
  c.addEventListener("pointermove", (e) => { if (!d) return; v.orbit.az = d.o.az - (e.clientX - d.x) * .5; v.orbit.el = Math.max(-10, Math.min(80, d.o.el + (e.clientY - d.y) * .3)); });
  c.addEventListener("pointerup", () => { d = null; v.drag = false; });
  c.addEventListener("wheel", (e) => { e.preventDefault(); v.orbit.zoom = Math.max(.5, Math.min(4, v.orbit.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12))); m3Loop(v); }, { passive: false });
}
function m3Hitbox(v, hb) {
  const T = v.T;
  if (v.hbObj) { v.scene.remove(v.hbObj); v.hbObj = null; }
  if (!hb || !v.showBox) return;
  const w = (hb.w || 1) * 16, h = (hb.h || 1) * 16;
  const g = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(w, h, w)), new T.LineBasicMaterial({ color: 0xf5c74b }));
  g.position.set(0, h / 2, 0); v.hbObj = g; v.scene.add(g);
}
function m3AnimBar(v) {
  const box = v.el.querySelector(".m3-anims");
  box.innerHTML = v.model.anims.length ? `<button class="m3-a ${!v.anim ? "on" : ""}" data-m3-anim="">${t("x.m3.rest")}</button>` + v.model.anims.map((a, i) =>
    `<button class="m3-a ${v.anim === a ? "on" : ""}" data-m3-anim="${i}">${esc(a.name)}<em>${fmtNum(Number(a.length) || 0, 1)} s</em></button>`).join("") : "";
}
function m3Play(v, a) { v.anim = a || null; v.time = 0; v.playing = !!a; m3AnimBar(v); if (v.onAnim) v.onAnim(a ? a.name : null); m3Loop(v); }

/* ---------- point d'entrée ---------- */
/** Le studio de NyxModels : la vue d'une clé, et aller à un instant précis (play : relancer ou arrêter la lecture). */
X.modelView = (key) => M3.views.get(key) || null;
/** Une vignette du modèle (image), pour les galeries : un seul moteur de rendu caché, une vignette à la fois. */
X.modelThumb = async (page, id) => {
  const T = VX.three || (VX.three = await import("../vendor/three-0.156.1.module.min.js"));
  const [, data] = await m3File({ page, id });
  if (!M3.thumb) { M3.thumb = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); M3.thumb.setSize(240, 240, false); M3.thumb.outputColorSpace = T.SRGBColorSpace; }
  const m = await m3Build(T, data), scene = new T.Scene(); scene.add(m.root, new T.HemisphereLight(0xe8eeff, 0x40342c, 1.7));
  const sun = new T.DirectionalLight(0xffecd2, 2.2); sun.position.set(-40, 80, 50); scene.add(sun);
  const box = new T.Box3().setFromObject(m.root), c = box.getCenter(new T.Vector3()), r = Math.max(...box.getSize(new T.Vector3()).toArray()) * .56 + 2, cam = new T.PerspectiveCamera(26, 1, .5, r * 40), d = r / Math.tan(m3Rad(13));
  cam.position.set(c.x - d * .5, c.y + d * .3, c.z + d * .81); cam.lookAt(c);
  M3.thumb.render(scene, cam);
  return M3.thumb.domElement.toDataURL("image/png");
};
X.modelRedraw = (key) => { const v = M3.views.get(key); if (v) m3Loop(v); };
X.modelSeek = (key, time, play = false) => { const v = M3.views.get(key); if (!v || !v.anim) return; v.time = Math.max(0, Math.min(Number(v.anim.length) || 1, time)); v.playing = play; m3Loop(v); };
X.modelDraw = async (key, o) => {
  const el = document.querySelector(`[data-x-m3="${CSS.escape(key)}"]`); if (!el) return;
  const T = VX.three || (VX.three = await import("../vendor/three-0.156.1.module.min.js"));
  let k, data;
  try { [k, data] = await m3File(o); } catch (er) { el.querySelector(".vx-wait span").textContent = er.message === "nofile" ? t("x.m3.nofile") : X.errText(o.page, er); el.classList.add("m3-none"); return; }
  if (!el.isConnected) return;
  let v = M3.views.get(key);
  if (!v || v.k !== k) {
    if (v && v.renderer) v.renderer.dispose();
    v = { T, k, orbit: { az: 210, el: 18, zoom: 1 }, time: 0, spin: true, showBox: false };
    v.renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    v.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    v.renderer.shadowMap.enabled = true; v.renderer.shadowMap.type = T.PCFSoftShadowMap; v.renderer.outputColorSpace = T.SRGBColorSpace;
    v.scene = new T.Scene();
    v.model = await m3Build(T, data);
    v.scene.add(v.model.root);
    m3Frame(v);
    v.scene.add(new T.HemisphereLight(0xe8eeff, 0x40342c, 1.5));
    const sun = new T.DirectionalLight(0xffecd2, 2.2); sun.position.set(-v.fit.r * 1.2, v.fit.r * 2.4, v.fit.r * 1.5); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024); const sc = sun.shadow.camera, R = v.fit.r * 1.6; sc.left = sc.bottom = -R; sc.right = sc.top = R; sc.near = 1; sc.far = v.fit.r * 8;
    sun.target.position.copy(v.fit.c); v.scene.add(sun, sun.target);
    const rim = new T.DirectionalLight(0xc89cff, .7); rim.position.set(v.fit.r * 1.5, v.fit.r, -v.fit.r * 2); v.scene.add(rim);
    const ground = new T.Mesh(new T.CircleGeometry(v.fit.r * 2.2, 48), new T.ShadowMaterial({ opacity: .38 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = Math.min(0, v.fit.floor) - .01; ground.receiveShadow = true; v.scene.add(ground);
    v.cam = new T.PerspectiveCamera(30, 1, .5, v.fit.r * 40);
    M3.views.set(key, v);
    m3Bind(v);
    const first = v.model.anims.find((a) => /idle/i.test(a.name)) || null;
    v.anim = o.anim ? v.model.anims.find((a) => a.name === o.anim) || first : first; v.playing = !!v.anim;
  }
  v.el = el; v.host = el.querySelector(".m3-stage"); v.onAnim = o.onAnim; v.onTick = o.onTick; v.hb = o.hitbox;
  v.host.appendChild(v.renderer.domElement);
  el.classList.add("ready");
  m3Resize(v); m3AnimBar(v); m3Hitbox(v, v.hb); m3Loop(v);
};
document.addEventListener("click", (e) => {
  const host = e.target.closest("[data-x-m3]"); if (!host) return;
  const v = M3.views.get(host.dataset.xM3); if (!v) return;
  const a = e.target.closest("[data-m3-anim]");
  if (a) { m3Play(v, a.dataset.m3Anim === "" ? null : v.model.anims[Number(a.dataset.m3Anim)]); return; }
  const b = e.target.closest("[data-m3]"); if (!b) return;
  if (b.dataset.m3 === "spin") { v.spin = !v.spin; m3Loop(v); }
  if (b.dataset.m3 === "reset") { v.orbit = { az: 210, el: 18, zoom: 1 }; m3Loop(v); }
  if (b.dataset.m3 === "box") { v.showBox = !v.showBox; b.classList.toggle("on", v.showBox); m3Hitbox(v, v.hb); m3Loop(v); }
});
document.addEventListener("click", (e) => {
  const p = e.target.closest("[data-m3-for][data-m3-play]"); if (!p) return;
  const v = M3.views.get(p.dataset.m3For); if (!v) return;
  m3Play(v, v.model.anims.find((a) => a.name === p.dataset.m3Play) || null);
});
window.addEventListener("resize", () => { for (const v of M3.views.values()) if (v.renderer && v.renderer.domElement.isConnected) { m3Resize(v); m3Loop(v); } });
