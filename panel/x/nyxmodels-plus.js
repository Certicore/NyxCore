/* NyxCore — page NyxModels : déposer un .bbmodel, placer les sièges en 3D (un personnage assis, qu'on déplace à la souris),
   animations automatiques, réglages d'un modèle vivant, galerie en jeu. Routes : upload, seats/<modèle>, model/states, speed, tint,
   mount, dismount, healthbar/set, gallery, pack/send du plugin. */
"use strict";

const NMX = {
  KEY: "nmseats",
  MAX: 24 * 1024 * 1024,
  r2: (n) => Math.round(Number(n) * 100) / 100,
  /* ---------- déposer un modèle ---------- */
  dropHtml: () => `<label class="nmx-drop" id="nmx-drop"><input type="file" id="nmx-file" accept=".bbmodel,.json,.png" multiple hidden>${itemIcon("armor_stand")}<span id="nmx-drop-t">${t("x.nyxmodels.x.drop")}</span></label>`,
  /** Un .bbmodel seul, ou les fichiers d'un modèle GeckoLib ensemble (.geo.json, .png, .animation.json). */
  async uploadFiles(s, files) {
    const list = [...files], geo = list.find((f) => /\.geo\.json$/i.test(f.name));
    if (!geo) return NMX.upload(s, list[0]);
    const png = list.find((f) => /\.png$/i.test(f.name)), anim = list.find((f) => /\.animation\.json$/i.test(f.name));
    if (!png) { toast(t("x.nyxmodels.x.geoNeedPng"), true); return; }
    if (list.reduce((n, f) => n + f.size, 0) > NMX.MAX) { toast(t("x.nyxmodels.err.too_big"), true); return; }
    const read = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
    const label = document.getElementById("nmx-drop-t"); if (label) label.textContent = t("x.nyxmodels.x.sending");
    try {
      const name = geo.name.replace(/\.geo\.json$/i, "").toLowerCase().replace(/[^a-z0-9_-]/g, "_");
      const out = await X.post(NM.id, "upload", { name, geo: await read(geo), png: await read(png), ...(anim ? { animation: await read(anim) } : {}) });
      toast(t("x.nyxmodels.x.uploaded", { id: (out && out.id) || name }));
      await X.reload(NM.id);
      X.st[NM.id].sel = (out && out.id) || name; X.render();
    } catch (er) { X.fail(NM.id, er); if (label) label.textContent = t("x.nyxmodels.x.drop"); }
  },
  async upload(s, file) {
    if (!file) return;
    if (!/\.bbmodel$/i.test(file.name)) { toast(t("x.nyxmodels.err.bad_file"), true); return; }
    if (file.size > NMX.MAX) { toast(t("x.nyxmodels.err.too_big"), true); return; }
    const label = document.getElementById("nmx-drop-t"); if (label) label.textContent = t("x.nyxmodels.x.sending");
    try {
      const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
      const name = file.name.replace(/\.bbmodel$/i, "").toLowerCase().replace(/[^a-z0-9_-]/g, "_");
      const out = await X.post(NM.id, "upload", { name, data });
      toast(t("x.nyxmodels.x.uploaded", { id: (out && out.id) || name }));
      await X.reload(NM.id);
      X.st[NM.id].sel = (out && out.id) || name; X.render();
    } catch (er) { X.fail(NM.id, er); if (label) label.textContent = t("x.nyxmodels.x.drop"); }
  },

  /* ---------- sièges ---------- */
  ed: (s) => (s.seatEd = s.seatEd || { model: null, list: [], sel: 0, loaded: null }),
  modelOf(s) { const list = NM.drawable(s), e = NMX.ed(s); return list.find((m) => m.id === e.model) || list.find((m) => m.id === s.sel) || list[0] || null; },
  seatRow(x, i, sel) {
    return `<div class="nmx-seat ${i === sel ? "on" : ""}" data-seat="${i}"><button class="nmx-seat-pick" data-x-act="seatsel" data-x-arg="${i}">${itemIcon(x.kind === "driver" ? "saddle" : "lead")}</button>
      <label>${t("x.nyxmodels.f.id")}<input class="input mono" data-x-input="seatf" data-i="${i}" data-k="id" value="${esc(x.id)}"></label>
      <label>${t("x.nyxmodels.x.kind")}<select class="input" data-x-input="seatf" data-i="${i}" data-k="kind"><option value="driver" ${x.kind === "driver" ? "selected" : ""}>${t("x.nyxmodels.x.driver")}</option><option value="passenger" ${x.kind !== "driver" ? "selected" : ""}>${t("x.nyxmodels.x.passenger")}</option></select></label>
      ${["x", "y", "z"].map((k) => `<label>${k.toUpperCase()}<input class="input" type="number" step=".5" data-x-input="seatf" data-i="${i}" data-k="${k}" value="${NMX.r2(x[k])}"></label>`).join("")}
      <button class="x-ic-btn" data-x-act="seatdel" data-x-arg="${i}">${itemIcon("shears")}</button></div>`;
  },
  listHtml: (e) => (e.list.length ? e.list.map((x, i) => NMX.seatRow(x, i, e.sel)).join("") : X.empty("x.nyxmodels.x.noSeats", "saddle")),
  tab(s) {
    const m = NMX.modelOf(s), e = NMX.ed(s);
    if (!m) return X.card(t("x.nyxmodels.x.seats"), X.empty("x.nyxmodels.noModels", "armor_stand"), { icon: "saddle" });
    return `<div class="nms">
      <div class="nms-strip">${NM.drawable(s).map((x) => `<button class="nms-pick ${x.id === m.id ? "on" : ""}" data-x-act="seatmodel" data-x-arg="${esc(x.id)}">${itemIcon(meIcon(x.id))}<b>${esc(x.id)}</b><small>${t("x.nyxmodels.animsN", { n: (x.animations || []).length })}</small></button>`).join("")}</div>
      <div class="nmx-seats">
        ${X.card(t("x.m3.title", { id: esc(m.id) }), `${X.model3d(NMX.KEY, { height: 560 })}<p class="nms-hint">${t("x.nyxmodels.x.seatHint")}</p>`, { icon: "armor_stand", cls: "me-stage nmx-stage" })}
        ${X.card(t("x.nyxmodels.x.seats"), `<div id="nmx-list">${NMX.listHtml(e)}</div><div class="np-actions nmx-acts">${X.btn(t("x.nyxmodels.x.addSeat"), "seatadd", { icon: "saddle" })}${X.btn(t("x.nyxmodels.x.resetSeats"), "seatreset", { kind: "ghost" })}<button class="btn primary" data-x-act="seatsave">${itemIcon("saddle")}${t("x.save")}</button></div>`, { icon: "saddle" })}
      </div></div>`;
  },
  mannequin(T, x, on) {
    const col = x.kind === "driver" ? 0xf5c74b : 0x67e8f9, mat = new T.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: on ? .75 : .18, transparent: true, opacity: on ? .95 : .72 });
    const g = new T.Group(), box = (w, h, d, px, py, pz) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat); m.position.set(px, py, pz); g.add(m); };
    box(8, 12, 4, 0, 6, 0); box(8, 8, 8, 0, 16, 0); box(4, 12, 4, -6, 6, 0); box(4, 12, 4, 6, 6, 0); box(4, 4, 12, -2, 2, -6); box(4, 4, 12, 2, 2, -6);
    g.position.set(x.x, x.y, x.z); return g;
  },
  paint(s) {
    const v = X.modelView(NMX.KEY); if (!v) return;
    const e = NMX.ed(s);
    if (v.seatG) v.scene.remove(v.seatG);
    v.seatG = new v.T.Group();
    e.list.forEach((x, i) => { const g = NMX.mannequin(v.T, x, i === e.sel); g.traverse((o) => { o.userData.seat = i; }); v.seatG.add(g); });
    v.scene.add(v.seatG); X.modelRedraw(NMX.KEY);
  },
  bind(s, v) {
    if (v.seatBound) return; v.seatBound = true;
    const c = v.renderer.domElement, T = v.T, ray = new T.Raycaster();
    const at = (ev) => { const b = c.getBoundingClientRect(); ray.setFromCamera(new T.Vector2(((ev.clientX - b.left) / b.width) * 2 - 1, -((ev.clientY - b.top) / b.height) * 2 + 1), v.cam); };
    let drag = null;
    c.addEventListener("pointerdown", (ev) => {
      if (!v.seatG) return; at(ev);
      const hit = ray.intersectObjects(v.seatG.children, true)[0]; if (!hit) return;
      ev.stopImmediatePropagation();
      const st = X.st[NM.id], e = NMX.ed(st), i = hit.object.userData.seat, n = v.cam.getWorldDirection(new T.Vector3()), p = e.list[i];
      e.sel = i; drag = { i, plane: new T.Plane().setFromNormalAndCoplanarPoint(n, hit.point), off: new T.Vector3(p.x, p.y, p.z).sub(hit.point) };
      c.setPointerCapture(ev.pointerId); NMX.paint(st); NMX.repaintList(st);
    }, true);
    c.addEventListener("pointermove", (ev) => {
      if (!drag) return; ev.stopImmediatePropagation(); at(ev);
      const pt = ray.ray.intersectPlane(drag.plane, new T.Vector3()); if (!pt) return;
      const st = X.st[NM.id], x = NMX.ed(st).list[drag.i]; pt.add(drag.off);
      x.x = NMX.r2(pt.x); x.y = NMX.r2(pt.y); x.z = NMX.r2(pt.z); NMX.paint(st);
      for (const k of ["x", "y", "z"]) { const inp = document.querySelector(`[data-x-input="seatf"][data-i="${drag.i}"][data-k="${k}"]`); if (inp) inp.value = x[k]; }
    }, true);
    c.addEventListener("pointerup", (ev) => { if (drag) { ev.stopImmediatePropagation(); drag = null; } }, true);
  },
  repaintList(s) { const b = document.getElementById("nmx-list"); if (b) b.innerHTML = NMX.listHtml(NMX.ed(s)); },
  async after(s) {
    const m = NMX.modelOf(s), e = NMX.ed(s); if (!m) return;
    if (e.loaded !== m.id) { e.model = m.id; e.list = await X.get(NM.id, `seats/${encodeURIComponent(m.id)}`).catch(() => []) || []; e.sel = 0; e.loaded = m.id; NMX.repaintList(s); }
    await X.modelDraw(NMX.KEY, { page: NM.id, id: m.id });
    const v = X.modelView(NMX.KEY); if (!v) return;
    if (!v.seatInit) { v.seatInit = true; v.spin = false; v.anim = null; v.playing = false; }
    NMX.bind(s, v); NMX.paint(s);
  },

  /* ---------- animations automatiques (dans le studio) ---------- */
  statesHtml(s, m) {
    const d = (s.mStates || {})[m.id]; if (!d) return X.loading ? X.loading() : "";
    const opts = (cur) => `<option value="" ${cur == null ? "selected" : ""}>${t("x.nyxmodels.x.auto")}</option><option value="none" ${cur === "" ? "selected" : ""}>${t("x.none")}</option>${(m.animations || []).map((a) => `<option ${cur === a.name ? "selected" : ""}>${esc(a.name)}</option>`).join("")}`;
    return `<div class="nmx-states">${["idle", "walk", "run", "death"].map((k) => `<label>${t(`x.nyxmodels.x.st.${k}`)}<select class="input" data-x-input="mstate" data-k="${k}">${opts((d.states || {})[k])}</select></label>`).join("")}</div>
      <label class="nmx-auto"><input type="checkbox" data-x-input="mauto" ${d.automatic !== false ? "checked" : ""}>${t("x.nyxmodels.x.automatic")}</label>`;
  },
  async loadStates(s, m) {
    s.mStates = s.mStates || {};
    if (!s.mStates[m.id]) s.mStates[m.id] = await X.get(NM.id, "model/states", { model: m.id }).catch(() => ({ states: {}, automatic: true }));
    const b = document.getElementById("nmx-states"); if (b) b.innerHTML = NMX.statesHtml(s, m);
  },

  /* ---------- un modèle vivant ---------- */
  async tune(s, i) {
    const bars = [["", t("x.nyxmodels.x.keep")], ["default", t("x.nyxmodels.barDefault")], ["none", t("x.none")], ...(s.bars || []).map((b) => [b.id, b.name || b.id])];
    const v = await X.dialog({ title: t("x.nyxmodels.x.tune", { id: esc(i.model) }), icon: "comparator", ok: t("x.save"), body: `${X.f.num("speed", t("x.nyxmodels.x.speed"), "", { min: 0, max: 10, step: .1, hint: t("x.nyxmodels.x.speedHint") })}${X.f.text("tint", t("x.nyxmodels.x.tint"), "", { mono: true, ph: "#ff8844", hint: t("x.nyxmodels.x.tintHint") })}${X.f.select("bar", t("x.nyxmodels.bar"), "", bars)}${X.f.player("mount", t("x.nyxmodels.x.mount"), "", { hint: t("x.nyxmodels.x.mountHint") })}` });
    if (!v) return;
    if (v.speed != null && v.speed !== "") await X.post(NM.id, "speed", { id: i.id, speed: v.speed });
    if (v.tint) await X.post(NM.id, "tint", { id: i.id, color: v.tint });
    if (v.bar) await X.post(NM.id, "healthbar/set", { id: i.id, bar: v.bar });
    if (v.mount) await X.post(NM.id, "mount", { id: i.id, player: v.mount });
    toast(t("x.saved"));
  },
  async askPlayer(title, route, msg, extra) {
    const v = await X.dialog({ title, icon: "totem_of_undying", ok: "OK", body: X.f.player("player", t("x.nyxmodels.near"), NM.who()) });
    if (!v) return null;
    const out = await X.post(NM.id, route, { player: v.player, ...(extra || {}) }); toast(msg); return out;
  },
  tools: () => `${X.btn(t("x.nyxmodels.x.gallery"), "mgallery", { icon: "armor_stand" })}${X.btn(t("x.nyxmodels.x.galleryClear"), "mgclear", { icon: "shears" })}${X.btn(t("x.nyxmodels.x.dismount"), "mdismount", { icon: "saddle" })}${X.btn(t("x.nyxmodels.x.packSend"), "mpack", { icon: "ender_pearl" })}`,
  actions: {
    seatmodel: (el, s) => { NMX.ed(s).model = el.dataset.xArg; X.render(); },
    seatsel: (el, s) => { NMX.ed(s).sel = Number(el.dataset.xArg); NMX.repaintList(s); NMX.paint(s); },
    seatadd: (el, s) => { const e = NMX.ed(s), has = e.list.some((x) => x.kind === "driver"); let n = e.list.length + 1; while (e.list.some((x) => x.id === `seat_${n}`)) n++; e.list.push({ id: has ? `seat_${n}` : "mount", kind: has ? "passenger" : "driver", x: 0, y: 16, z: 0 }); e.sel = e.list.length - 1; NMX.repaintList(s); NMX.paint(s); },
    seatdel: (el, s) => { const e = NMX.ed(s); e.list.splice(Number(el.dataset.xArg), 1); e.sel = 0; NMX.repaintList(s); NMX.paint(s); },
    seatsave: async (el, s) => { const e = NMX.ed(s), out = await X.post(NM.id, `seats/${encodeURIComponent(e.model)}`, { seats: e.list }); if (Array.isArray(out)) e.list = out; toast(t("x.saved")); NMX.repaintList(s); NMX.paint(s); },
    seatreset: async (el, s) => { const e = NMX.ed(s); if (!await X.confirm({ title: t("x.nyxmodels.x.resetSeats"), text: t("x.nyxmodels.x.resetText"), ok: t("x.nyxmodels.x.resetSeats"), icon: "saddle" })) return; const out = await X.post(NM.id, `seats/${encodeURIComponent(e.model)}`, { reset: true }); e.list = Array.isArray(out) ? out : await X.get(NM.id, `seats/${encodeURIComponent(e.model)}`); e.sel = 0; NMX.repaintList(s); NMX.paint(s); },
    tune: (el, s) => { const i = (s.instances || []).find((x) => String(x.id) === el.dataset.xArg); if (i) return NMX.tune(s, i); },
    mgallery: async (el, s) => { await NMX.askPlayer(t("x.nyxmodels.x.gallery"), "gallery", t("x.nyxmodels.x.galleryDone")); await NM.later(s); X.render(); },
    mgclear: async (el, s) => { await X.post(NM.id, "gallery/clear"); toast(t("x.nyxmodels.x.galleryCleared")); await NM.later(s); X.render(); },
    mdismount: () => NMX.askPlayer(t("x.nyxmodels.x.dismount"), "dismount", t("x.saved")),
    mpack: async () => { const out = await X.post(NM.id, "pack/send", {}); toast(t("x.nyxpack.sent", { n: (out && out.sent) ?? 0 })); },
  },
  inputs: {
    seatf: (v, el, s) => { const x = NMX.ed(s).list[Number(el.dataset.i)], k = el.dataset.k; if (["x", "y", "z"].includes(k)) x[k] = Number(v) || 0; else x[k] = v.trim(); NMX.paint(s); },
    mstate: async (v, el, s) => { const m = NMS.model(s), k = el.dataset.k, out = await X.post(NM.id, "model/states", { model: m.id, states: { [k]: v === "" ? null : v === "none" ? "" : v } }); s.mStates[m.id] = out; toast(t("x.saved")); },
    mauto: async (v, el, s) => { const m = NMS.model(s), out = await X.post(NM.id, "model/states", { model: m.id, automatic: el.checked }); s.mStates[m.id] = out; toast(t("x.saved")); },
  },
};
document.addEventListener("change", (e) => { if (e.target.id === "nmx-file") NMX.uploadFiles(X.st[NM.id], e.target.files); });
document.addEventListener("dragover", (e) => { const b = e.target.closest && e.target.closest("#nmx-drop"); if (b) { e.preventDefault(); b.classList.add("over"); } });
document.addEventListener("dragleave", (e) => { const b = e.target.closest && e.target.closest("#nmx-drop"); if (b) b.classList.remove("over"); });
document.addEventListener("drop", (e) => { const b = e.target.closest && e.target.closest("#nmx-drop"); if (!b) return; e.preventDefault(); b.classList.remove("over"); NMX.uploadFiles(X.st[NM.id], e.dataTransfer.files); });
