/* NyxCore — régions WorldGuard (1.1). Les régions de chaque monde avec leur taille, propriétaires et membres, et deux
   drapeaux qu'on change d'un clic : PvP et construction (autorisé, par défaut, refusé). Route #/regions, droit
   nyxcore.panel.regions ; on y arrive depuis la carte WorldGuard de la page Intégrations.
   Chiffres du monde en tête, carte vue du dessus dessinée d'après les
   vraies coordonnées (couleur = PvP, hachures = construction refusée), liée à la liste (survol et clic dans les deux sens). */
"use strict";

/* list = null : à recharger (chaque arrivée sur la page, voir route() ; chaque changement de monde) */
const RG = { worlds: null, world: null, list: null, q: "", seq: 0, hot: null };
const RG_ERRORS = ["region", "flag", "storage", "world", "integration"]; // codes du plugin ; messages : t("err.<code>")
const RG_COLORS = { allow: "#4ade80", deny: "#f87171", none: "#a78bfa" };

/** Les mondes, puis les régions du monde choisi ; seul le dernier chargement lancé s'affiche. */
async function loadRegions() {
  const seq = ++RG.seq;
  const worlds = await api.list("/api/regions");
  const world = worlds.some((w) => w.name === RG.world) ? RG.world : (worlds[0] && worlds[0].name) || null;
  const list = world ? await api.list(`/api/regions/${encodeURIComponent(world)}`) : [];
  if (seq !== RG.seq) return;
  Object.assign(RG, { worlds, world, list });
  if (location.hash.startsWith("#/regions")) { refreshContent(V.regions); rgDraw(); }
}
const rgGlobal = (r) => r.type === "global" || r.id === "__global__";
const rgShown = () => (RG.list || []).filter((r) => !RG.q || r.id.toLowerCase().includes(RG.q));

/** Trois boutons : autorisé, par défaut (le drapeau n'est pas posé), refusé. */
const rgTri = (r, flag) => `<div class="tri" data-rg="${esc(r.id)}" data-flag="${flag}">${["allow", "none", "deny"].map((v) =>
  `<button class="${r[flag] === v ? `on ${v}` : ""}" data-val="${v}" title="${esc(t(`rg.val.${v}`))}">${t(`rg.short.${v}`)}</button>`).join("")}</div>`;
function rgCard(r) {
  const size = rgGlobal(r) || !r.min ? t("rg.whole") : r.max.map((v, i) => v - r.min[i] + 1).join(" × ");
  const people = [...r.owners, ...r.members];
  return `<article class="card lux fx-spot rg-card" data-rg-id="${esc(r.id)}" style="--s:${RG_COLORS[r.pvp] || RG_COLORS.none}">
    <div class="rg-name"><i></i><b>${esc(r.id)}</b></div>
    <div class="rg-meta">${esc(r.type)} · ${t("rg.prio", { n: r.priority })} · <span class="mono">${size}</span></div>
    <div class="rg-people" title="${esc(people.join(", "))}">${people.length
      ? people.slice(0, 4).map((n) => head(n, "")).join("") + (people.length > 4 ? `<span class="rg-more">+${people.length - 4}</span>` : "")
      : `<span class="dim">${t("rg.noPeople")}</span>`}</div>
    <div class="rg-flags">
      <div class="rg-flag"><span>${itemIcon("iron_sword")}${t("rg.flag.pvp")}</span>${rgTri(r, "pvp")}</div>
      <div class="rg-flag"><span>${itemIcon("bricks")}${t("rg.flag.build")}</span>${rgTri(r, "build")}</div>
    </div>
  </article>`;
}
const rgCards = () => rgShown().map(rgCard).join("") || `<div class="card empty dim">${t(RG.q ? "rg.noMatch" : "rg.none")}</div>`;

/* 1.3 : la page WorldGuard (x/worldguard.js) remplace celle-ci ; l'ancienne adresse y mène. */
V.regions = () => { if (typeof X !== "undefined" && X.defs.worldguard) { setTimeout(() => { location.hash = "#/x/worldguard"; }, 0); return ""; } return V.regionsOld(); };
V.regionsOld = () => {
  const title = `<div class="h-title rg-head"><img class="integ-logo lux-logo" src="assets/integrations/worldguard.png" alt=""><div><h1>${t("page.regions")}</h1><p>${t("rg.lead")}</p></div></div>`;
  if (!api.integ.regions) return `${title}<div class="card"><p class="dim">${t("rg.missing")}</p><p style="margin-top:10px"><a class="btn" href="#/integrations">${t("page.integrations")}</a></p></div>`;
  if (api.mode === "live" && !api.can("regions")) return `${title}<div class="card"><p class="dim">${t("rg.need")}</p></div>`;
  if (!RG.list) { loadRegions(); return `${title}<div class="card">${loadingBox()}</div>`; }
  const real = RG.list.filter((r) => !rgGlobal(r));
  const people = new Set(real.flatMap((r) => [...r.owners, ...r.members]));
  const kpi = (icon, n, label) => `<div class="card lux fx-spot rg-kpi">${itemIcon(icon, "lux-item")}<div><b class="lux-big" data-count="${n}">${n}</b><small>${label}</small></div></div>`;
  return `${title}
  <section class="rg-kpis">
    ${kpi("filled_map", real.length, t("rg.kpi.regions"))}
    ${kpi("iron_sword", real.filter((r) => r.pvp === "deny").length, t("rg.kpi.noPvp"))}
    ${kpi("bricks", real.filter((r) => r.build === "deny").length, t("rg.kpi.noBuild"))}
    ${kpi("emerald", people.size, t("rg.kpi.people"))}
  </section>
  <div class="rg-bar">
    <div class="rg-worlds">${RG.worlds.map((w) => `<button class="rg-world ${w.name === RG.world ? "on" : ""}" data-rg-world="${esc(w.name)}">${itemIcon(worldIcon(w.name))}${esc(w.name)}<em>${w.regions}</em></button>`).join("")}</div>
    <input class="input rg-search" id="rg-search" placeholder="${esc(t("rg.search"))}" value="${esc(RG.q)}" autocomplete="off">
  </div>
  <section class="rg-layout">
    <div class="card lux rg-map-card">
      <div class="lux-top"><span class="label">${t("rg.map", { world: esc(RG.world || "") })}</span><span class="lux-src">${t("rg.topView")}</span></div>
      <canvas class="rg-map" id="rg-map"></canvas>
      <div class="rg-legend"><span><i class="l-allow"></i>${t("rg.leg.allow")}</span><span><i class="l-deny"></i>${t("rg.leg.deny")}</span><span><i class="l-none"></i>${t("rg.leg.none")}</span><span><i class="l-build"></i>${t("rg.leg.build")}</span></div>
    </div>
    <div class="rg-list" id="rg-body">${rgCards()}</div>
  </section>
  <p class="dim" style="font-size:12px">${t("rg.foot")}</p>`;
};

/* ---------- carte vue du dessus (canvas) ---------- */
let rgView = null; // dernière mise à l'échelle : pour retrouver la région sous la souris
function rgDraw() {
  const cv = document.getElementById("rg-map"); if (!cv) return;
  const [g, w, h] = sizeCanvas(cv);
  g.clearRect(0, 0, w, h);
  const shown = new Set(rgShown().map((r) => r.id));
  const list = (RG.list || []).filter((r) => !rgGlobal(r) && r.min && r.max);
  // fond : carte de nuit, quadrillage des tronçons (16 blocs) ou plus large selon l'échelle
  g.fillStyle = "#0a0612"; g.fillRect(0, 0, w, h);
  if (!list.length) {
    g.fillStyle = "#6f6489"; g.font = "600 14px 'Pixelify Sans', monospace"; g.textAlign = "center";
    g.fillText(t("rg.mapEmpty"), w / 2, h / 2); g.textAlign = "left"; rgView = null; return;
  }
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const r of list) { x0 = Math.min(x0, r.min[0]); z0 = Math.min(z0, r.min[2]); x1 = Math.max(x1, r.max[0] + 1); z1 = Math.max(z1, r.max[2] + 1); }
  const pad = 28;
  const k = Math.min((w - pad * 2) / Math.max(x1 - x0, 1), (h - pad * 2) / Math.max(z1 - z0, 1), (Math.min(w, h) - pad * 2) / 32);
  const ox = (w - (x1 - x0) * k) / 2 - x0 * k, oz = (h - (z1 - z0) * k) / 2 - z0 * k;
  const X = (x) => ox + x * k, Z = (z) => oz + z * k;
  rgView = { k, ox, oz, list };
  const step = [16, 64, 256, 1024, 4096].find((s) => s * k >= 14) || 4096;
  g.strokeStyle = "rgba(205,160,255,.06)"; g.lineWidth = 1;
  for (let x = Math.ceil((-ox / k) / step) * step; X(x) < w; x += step) { g.beginPath(); g.moveTo(Math.round(X(x)) + .5, 0); g.lineTo(Math.round(X(x)) + .5, h); g.stroke(); }
  for (let z = Math.ceil((-oz / k) / step) * step; Z(z) < h; z += step) { g.beginPath(); g.moveTo(0, Math.round(Z(z)) + .5); g.lineTo(w, Math.round(Z(z)) + .5); g.stroke(); }
  // origine du monde
  if (X(0) > 0 && X(0) < w && Z(0) > 0 && Z(0) < h) {
    g.strokeStyle = "rgba(255,255,255,.18)"; g.setLineDash([3, 4]);
    g.beginPath(); g.moveTo(X(0), 0); g.lineTo(X(0), h); g.moveTo(0, Z(0)); g.lineTo(w, Z(0)); g.stroke(); g.setLineDash([]);
  }
  // les plus grandes d'abord : les petites restent visibles par-dessus
  const order = [...list].sort((a, b) => (b.max[0] - b.min[0]) * (b.max[2] - b.min[2]) - (a.max[0] - a.min[0]) * (a.max[2] - a.min[2]));
  g.font = "600 13px 'Pixelify Sans', monospace"; g.textBaseline = "middle";
  const labels = [];
  for (const r of order) {
    const rx = X(r.min[0]), rz = Z(r.min[2]), rw = Math.max(3, (r.max[0] + 1 - r.min[0]) * k), rh = Math.max(3, (r.max[2] + 1 - r.min[2]) * k);
    const col = RG_COLORS[r.pvp] || RG_COLORS.none, hot = RG.hot === r.id, dim = !shown.has(r.id);
    g.globalAlpha = dim ? .25 : 1;
    g.fillStyle = col + (hot ? "55" : "2e"); g.fillRect(rx, rz, rw, rh);
    if (r.build === "deny") { // hachures : construction refusée
      g.save(); g.beginPath(); g.rect(rx, rz, rw, rh); g.clip();
      g.strokeStyle = col + "66"; g.lineWidth = 1.5;
      for (let d = -rh; d < rw; d += 7) { g.beginPath(); g.moveTo(rx + d, rz + rh); g.lineTo(rx + d + rh, rz); g.stroke(); }
      g.restore();
    }
    g.strokeStyle = hot ? "#fff" : col; g.lineWidth = hot ? 2.5 : 1.5;
    if (hot) { g.shadowColor = col; g.shadowBlur = 16; }
    g.strokeRect(rx + .5, rz + .5, rw - 1, rh - 1); g.shadowBlur = 0;
    labels.push({ r, rx, rz, rw, rh, col, dim });
    g.globalAlpha = 1;
  }
  // noms : dans le cadre s'il est assez grand, sinon sur une pastille à côté (sans chevaucher une autre étiquette)
  const taken = [];
  for (const L of labels.reverse()) {
    if (L.r.id === RG.hot) continue; // la région survolée a sa propre étiquette, plus bas
    const tw = g.measureText(L.r.id).width;
    g.globalAlpha = L.dim ? .3 : 1;
    if (tw + 12 < L.rw && L.rh > 20) {
      g.fillStyle = "rgba(0,0,0,.55)"; g.fillText(L.r.id, L.rx + 7, L.rz + 13);
      g.fillStyle = "#fff"; g.fillText(L.r.id, L.rx + 6, L.rz + 12);
    } else {
      let lx = L.rx + L.rw + 6, lz = L.rz + L.rh / 2;
      if (lx + tw + 12 > w) lx = L.rx - tw - 18;
      const box = [lx - 5, lz - 10, tw + 12, 20];
      if (!taken.some((b) => box[0] < b[0] + b[2] && b[0] < box[0] + box[2] && box[1] < b[1] + b[3] && b[1] < box[1] + box[3])) {
        taken.push(box);
        g.fillStyle = "rgba(10,6,18,.85)"; g.beginPath(); g.roundRect(box[0], box[1], box[2], box[3], 5); g.fill();
        g.fillStyle = L.col; g.fillRect(box[0], box[1] + 4, 2, 12);
        g.fillStyle = "#e9ddff"; g.fillText(L.r.id, lx + 1, lz);
      }
    }
    g.globalAlpha = 1;
  }
  // étiquette de la région survolée, même petite
  const hr = RG.hot && list.find((r) => r.id === RG.hot);
  if (hr) {
    const label = `${hr.id} · ${hr.max[0] - hr.min[0] + 1} × ${hr.max[2] - hr.min[2] + 1}`, tw = g.measureText(label).width;
    const lx = Math.min(w - tw - 18, Math.max(6, X(hr.min[0]))), lz = Math.max(16, Z(hr.min[2]) - 14);
    g.fillStyle = "rgba(10,6,18,.92)"; g.strokeStyle = RG_COLORS[hr.pvp] || RG_COLORS.none; g.lineWidth = 1;
    g.beginPath(); g.roundRect(lx - 2, lz - 11, tw + 16, 22, 6); g.fill(); g.stroke();
    g.fillStyle = "#fff"; g.fillText(label, lx + 6, lz);
  }
  // échelle et nord
  const nice = [8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192].find((s) => s * k >= 70) || 8192;
  g.fillStyle = "rgba(255,255,255,.75)"; g.fillRect(14, h - 16, nice * k, 3);
  g.font = "600 11px Manrope, sans-serif"; g.fillStyle = "#a99bc4"; g.fillText(t("rg.blocks", { n: fmtNum(nice) }), 14, h - 28);
  g.font = "600 13px 'Pixelify Sans', monospace"; g.fillStyle = "#a99bc4"; g.textAlign = "center"; g.fillText(t("rg.north"), w - 18, 18); g.textAlign = "left";
  g.textBaseline = "alphabetic";
}
/** La plus petite région visible sous ce point de la carte. */
function rgAt(ev) {
  if (!rgView) return null;
  const cv = ev.target, b = cv.getBoundingClientRect();
  const x = (ev.clientX - b.left - rgView.ox) / rgView.k, z = (ev.clientY - b.top - rgView.oz) / rgView.k;
  const hits = rgView.list.filter((r) => x >= r.min[0] && x <= r.max[0] + 1 && z >= r.min[2] && z <= r.max[2] + 1);
  hits.sort((a, b2) => (a.max[0] - a.min[0]) * (a.max[2] - a.min[2]) - (b2.max[0] - b2.min[0]) * (b2.max[2] - b2.min[2]));
  return hits[0] || null;
}
function rgHot(id) {
  if (RG.hot === id) return;
  RG.hot = id;
  document.querySelectorAll(".rg-card").forEach((c) => c.classList.toggle("hot", c.dataset.rgId === id));
  rgDraw();
}

document.addEventListener("pointermove", (e) => {
  if (e.target.id === "rg-map") { const r = rgAt(e); rgHot(r ? r.id : null); return; }
  const c = e.target.closest && e.target.closest(".rg-card");
  if (document.getElementById("rg-map")) rgHot(c ? c.dataset.rgId : null);
}, { passive: true });
window.addEventListener("resize", () => { if (location.hash.startsWith("#/regions")) rgDraw(); });

document.addEventListener("click", async (e) => {
  if (e.target.id === "rg-map") { // clic sur la carte : la fiche de la région dans la liste
    const r = rgAt(e), card = r && document.querySelector(`.rg-card[data-rg-id="${CSS.escape(r.id)}"]`);
    if (card) card.scrollIntoView({ block: "center", behavior: "smooth" });
    return;
  }
  const w = e.target.closest("[data-rg-world]");
  if (w) { RG.world = w.dataset.rgWorld; RG.list = null; RG.hot = null; refreshContent(V.regions); return; }
  const b = e.target.closest("[data-rg] [data-val]"); if (!b || b.classList.contains("on")) return;
  const box = b.parentElement, id = box.dataset.rg, flag = box.dataset.flag, value = b.dataset.val;
  const r = (RG.list || []).find((x) => x.id === id); if (!r) return;
  try {
    if (api.mode === "live") await api.post(`/api/regions/${encodeURIComponent(RG.world)}/${encodeURIComponent(id)}`, { flag, value });
    r[flag] = value;
    box.outerHTML = rgTri(r, flag);
    const card = document.querySelector(`.rg-card[data-rg-id="${CSS.escape(id)}"]`);
    if (card && flag === "pvp") card.style.setProperty("--s", RG_COLORS[value]);
    rgDraw();
    toast(t("rg.done", { flag: t(`rg.flag.${flag}`), value: t(`rg.val.${value}`), region: id }));
    if (api.mode === "live") api.refreshAudit().catch(() => {});
  } catch (er) { toast(RG_ERRORS.includes(er.message) ? t(`err.${er.message}`) : t("common.denied", { msg: er.message }), true); }
});
document.addEventListener("input", (e) => {
  if (e.target.id !== "rg-search") return;
  RG.q = e.target.value.trim().toLowerCase();
  const body = document.getElementById("rg-body");
  body.innerHTML = rgCards(); paintHeads(body);
  rgDraw();
});
