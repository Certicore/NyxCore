/* NyxCore — page NyxModels, onglet Studio. Le modèle en grand, ses animations, une frise image par image
   (une ligne par os, un losange par image clé) qu'on parcourt à la souris, la vitesse, la boucle, et « jouer en jeu » sur un
   modèle vivant du serveur. Lecture : x/model3d.js, le vrai fichier .bbmodel. */
"use strict";

const NMS = {
  KEY: "nms",
  SPEEDS: [.25, .5, 1, 1.5, 2],
  CHANNELS: { rotation: "#e48ef0", position: "#67e8f9", scale: "#f5c74b" },
  st: (s) => (s.studio = s.studio || { speed: 1, once: false }),
  model(s) { const list = NM.drawable(s); return list.find((m) => m.id === s.studioId) || list.find((m) => (m.animations || []).length) || list[0] || null; },
  view: () => X.modelView(NMS.KEY),
  tab(s) {
    const list = NM.drawable(s), m = NMS.model(s), w = NMS.st(s);
    if (!m) return X.card(t("x.nyxmodels.tab.studio"), X.empty("x.nyxmodels.noModels", "armor_stand"), { icon: "goat_horn" });
    const here = (s.instances || []).filter((i) => i.model === m.id);
    const anims = m.animations || [];
    return `<div class="nms">
      <div class="nms-strip">${list.map((x) => `<button class="nms-pick ${x.id === m.id ? "on" : ""}" data-x-act="studiopick" data-x-arg="${esc(x.id)}">${itemIcon(meIcon(x.id))}<b>${esc(x.id)}</b><small>${t("x.nyxmodels.animsN", { n: (x.animations || []).length })}</small></button>`).join("")}</div>
      <div class="nms-main">
        ${X.card(t("x.m3.title", { id: esc(m.id) }), X.model3d(NMS.KEY, { height: 500 }), { icon: "armor_stand", cls: "me-stage nms-stage", tools: `<span class="x-pill">${t("x.m3.real")}</span>` })}
        <aside class="nms-side">
          ${X.card(t("x.nyxmodels.anims"), anims.length ? `<div class="nms-anims" id="nms-anims"><button class="nms-a" data-m3-for="${NMS.KEY}" data-m3-play=""><b>${t("x.m3.rest")}</b></button>${anims.map((a) => `<button class="nms-a" data-m3-for="${NMS.KEY}" data-m3-play="${esc(a.name)}" data-anim="${esc(a.name)}"><b>${esc(a.name)}</b><em>${fmtNum(Number(a.length) || 0, 1)} s</em></button>`).join("")}</div>` : X.empty("x.nyxmodels.noAnims", "goat_horn"), { icon: "goat_horn" })}
          ${X.card(t("x.nyxmodels.studio.ingame"), `<label class="nms-l">${t("x.nyxmodels.studio.where")}<select class="input" id="nms-target"><option value="">${t("x.nyxmodels.studio.near", { name: esc(NM.who() || "?") })}</option>${here.map((i) => `<option value="${esc(i.id)}">${esc(i.world)} · ${Math.round(i.x)} ${Math.round(i.z)}${i.animation ? ` · ${esc(i.animation)}` : ""}</option>`).join("")}</select></label><button class="btn primary nms-go" data-x-act="studioplay" ${anims.length ? "" : "disabled"}>${itemIcon("ender_eye")}${t("x.nyxmodels.studio.play")}</button><p class="nms-hint">${t("x.nyxmodels.studio.hint")}</p>`, { icon: "ender_eye" })}
          ${anims.length ? X.card(t("x.nyxmodels.x.states"), `<div id="nmx-states">${NMX.statesHtml(s, m)}</div>`, { icon: "repeater" }) : ""}
        </aside>
      </div>
      ${X.card(t("x.nyxmodels.studio.timeline"), `<div class="nms-bar"><button class="btn" id="nms-toggle" data-x-act="studiotoggle">${itemIcon("clock_00")}<span id="nms-toggle-t">${t("x.nyxmodels.studio.pause")}</span></button><b class="nms-time" id="nms-time">0.00 / 0.00 s</b><span class="nms-speeds">${NMS.SPEEDS.map((v) => `<button class="chip ${w.speed === v ? "on" : ""}" data-x-act="studiospeed" data-x-arg="${v}">× ${v}</button>`).join("")}</span><button class="chip ${w.once ? "" : "on"}" data-x-act="studioloop">${t("x.nyxmodels.studio.loop")}</button><span class="nms-legend">${Object.entries(NMS.CHANNELS).map(([k, c]) => `<span><i style="background:${c}"></i>${t(`x.nyxmodels.studio.${k}`)}</span>`).join("")}</span></div><div class="nms-tl" id="nms-tl"></div>`, { icon: "repeater", cls: "nms-tlcard" })}
    </div>`;
  },
  async after(s) {
    const m = NMS.model(s); if (!m) return;
    await X.modelDraw(NMS.KEY, { page: NM.id, id: m.id, hitbox: m.hitbox ? { w: m.hitbox[0], h: m.hitbox[1] } : null, onAnim: () => NMS.paint(s), onTick: NMS.tick });
    const v = NMS.view(); if (!v) return;
    if (!v.studio) { v.studio = true; v.spin = false; }
    NMS.apply(s); NMS.paint(s); NMX.loadStates(s, m);
  },
  apply(s) { const v = NMS.view(), w = NMS.st(s); if (v) { v.speed = w.speed; v.once = w.once; } },
  /** La frise de l'animation en cours : les os qui bougent le plus d'abord. */
  paint() {
    const v = NMS.view(), box = document.getElementById("nms-tl"); if (!v || !box) return;
    document.querySelectorAll("#nms-anims .nms-a").forEach((b) => b.classList.toggle("on", (b.dataset.anim || "") === (v.anim ? v.anim.name : "")));
    const an = v.anim;
    if (!an) { box.innerHTML = X.empty("x.nyxmodels.studio.pickAnim", "goat_horn"); NMS.tick(v); return; }
    const len = Math.max(.01, Number(an.length) || 1);
    const rows = Object.values(an.animators || {}).filter((a) => (a.keyframes || []).length).sort((a, b) => b.keyframes.length - a.keyframes.length).slice(0, 14);
    const step = len <= 1 ? .1 : len <= 4 ? .5 : 1, marks = [];
    for (let x = 0; x <= len + 1e-6; x += step) marks.push(x);
    box.innerHTML = `<div class="nms-ruler"><span></span><div>${marks.map((x) => `<i style="left:${(x / len) * 100}%">${fmtNum(x, 1)}</i>`).join("")}</div></div>
      <div class="nms-rows">${rows.map((a) => `<div class="nms-row"><span title="${esc(a.name || "")}">${esc(a.name || "?")}</span><div class="nms-lane">${a.keyframes.map((f) => `<i style="left:${(Math.min(len, Number(f.time) || 0) / len) * 100}%;background:${NMS.CHANNELS[f.channel] || "#a8a4ad"}" title="${esc(f.channel || "")} · ${fmtNum(Number(f.time) || 0, 2)} s"></i>`).join("")}</div></div>`).join("") || X.empty("x.nyxmodels.studio.noKeys", "goat_horn")}</div>
      <div class="nms-head" id="nms-head"></div>`;
    NMS.tick(v);
  },
  tick(v) {
    const time = document.getElementById("nms-time"), head = document.getElementById("nms-head"), label = document.getElementById("nms-toggle-t");
    if (!time) return;
    const len = v.anim ? Math.max(.01, Number(v.anim.length) || 1) : 0;
    time.textContent = `${fmtNum(v.time || 0, 2)} / ${fmtNum(len, 2)} s`;
    if (head) head.style.setProperty("--p", len ? Math.min(1, v.time / len) : 0);
    const k = v.playing ? "x.nyxmodels.studio.pause" : "x.nyxmodels.studio.resume", txt = t(k);
    if (label && label.textContent !== txt) label.textContent = txt;
  },
  seek(e) {
    const v = NMS.view(), lane = document.querySelector("#nms-tl .nms-ruler > div"); if (!v || !v.anim || !lane) return;
    const r = lane.getBoundingClientRect(), p = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    X.modelSeek(NMS.KEY, p * (Number(v.anim.length) || 1));
  },
  actions: {
    studiopick: (el, s) => { s.studioId = el.dataset.xArg; X.render(); },
    studiospeed: (el, s) => { NMS.st(s).speed = Number(el.dataset.xArg) || 1; NMS.apply(s); X.render(); },
    studioloop: (el, s) => { const w = NMS.st(s); w.once = !w.once; NMS.apply(s); X.render(); },
    studiotoggle: () => { const v = NMS.view(); if (v && v.anim) X.modelSeek(NMS.KEY, v.time, !v.playing); },
    studioplay: async (el, s) => {
      const m = NMS.model(s), v = NMS.view(), name = v && v.anim ? v.anim.name : null, target = document.getElementById("nms-target").value;
      if (!m || !name) { toast(t("x.nyxmodels.studio.pickAnim"), true); return; }
      if (target) { await X.post(NM.id, "animate", { id: (s.instances.find((x) => String(x.id) === target) || {}).id ?? target, animation: name }); const i = s.instances.find((x) => String(x.id) === target); if (i) i.animation = name; }
      else await X.post(NM.id, "spawn", { model: m.id, player: NM.who(), animation: name });
      toast(t("x.nyxmodels.playing", { name }));
      await NM.later(s); X.render();
    },
  },
};

/* parcourir la frise à la souris */
let nmsDrag = false;
document.addEventListener("pointerdown", (e) => { if (e.target.closest && e.target.closest("#nms-tl .nms-ruler, #nms-tl .nms-lane")) { nmsDrag = true; NMS.seek(e); e.preventDefault(); } });
document.addEventListener("pointermove", (e) => { if (nmsDrag) NMS.seek(e); });
document.addEventListener("pointerup", () => { nmsDrag = false; });
