/* NyxCore — Recolorer une texture d'objet custom
   .

   Tout se passe dans le navigateur, sur les pixels : aucune IA, aucun service. RC.analyze range les couleurs de la texture en
   familles (contour sombre, gris, puis teintes voisines regroupées) et choisit seule la partie à recolorer : la plus grande
   famille colorée, sans le contour ni le bois d'un manche ; une lame grise (fer) est prise quand le reste n'est que du bois.
   RC.apply garde le modelé : chaque pixel choisi prend la teinte visée, avec sa clarté relative d'origine. En manuel, un clic
   sur un pixel ajoute ou retire sa couleur, et les familles se cochent une à une.
   Utilisé par l'Atelier (x/atelier.js) : bouton « Recolorer » sur chaque texture, et « Recolorer » sur la fiche d'un objet
   (une variante de l'objet, avec la même forme et une autre couleur). RC.open(...) → l'image recolorée en data:, ou null. */
"use strict";

const RC = {
  /** Teintes proposées (couleur, colorant du jeu pour l'icône). */
  PRESETS: [["ruby", "#e0325a", "red_dye"], ["sapphire", "#3b6fe0", "blue_dye"], ["emerald", "#2fbf71", "lime_dye"], ["amethyst", "#a855f7", "purple_dye"],
    ["gold", "#f5c74b", "yellow_dye"], ["copper", "#d27d46", "orange_dye"], ["ice", "#8fd8f0", "light_blue_dye"], ["obsidian", "#3a2a55", "black_dye"],
    ["netherite", "#5a4a4f", "gray_dye"], ["snow", "#eef2f5", "white_dye"]],
};

/* ====================================================================== couleurs */
RC.hsl = function (r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
};
RC.rgb = function (h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  if (!s) { const v = Math.round(l * 255); return [v, v, v]; }
  const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [Math.round(f(h + 1 / 3) * 255), Math.round(f(h) * 255), Math.round(f(h - 1 / 3) * 255)];
};
RC.hex = (r, g, b) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
RC.fromHex = (x) => { const v = parseInt(String(x).replace("#", ""), 16) || 0; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const rcClamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/* ====================================================================== analyse */
/**
 * Les familles de couleurs d'une image RGBA (tableau d'octets) : { groups: [{ id, kind (dark|neutral|hue), n, h, s, l,
 * swatch, keys, wood, auto }], keyOf(i) } ; une famille « auto » au moins (celle que l'on recolore sans rien demander).
 */
RC.analyze = function (px) {
  const colors = new Map();
  let total = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 24) continue;
    const k = (px[i] << 16) | (px[i + 1] << 8) | px[i + 2];
    let c = colors.get(k);
    if (!c) { const [h, s, l] = RC.hsl(px[i], px[i + 1], px[i + 2]); c = { k, h, s, l, n: 0 }; colors.set(k, c); }
    c.n++; total++;
  }
  // familles : contour sombre, gris (peu saturé ou presque blanc), puis teintes par secteurs de 30° voisins fusionnés
  const bins = Array.from({ length: 12 }, () => []);
  const dark = [], neutral = [], wood = [];
  // le bois (brun peu saturé, assez sombre) à part : sinon il rejoint le rouge ou l'orange voisin (manche collé à la lame)
  const woody = (c) => c.h >= 12 && c.h <= 50 && c.s < .8 && c.l < .55;
  for (const c of colors.values()) {
    if (c.l < .16) dark.push(c);
    else if (c.s < .16 || c.l > .93) neutral.push(c);
    else if (woody(c)) wood.push(c);
    else bins[Math.floor(((c.h + 15) % 360) / 30)].push(c);
  }
  const runs = [];
  const start = bins.findIndex((b) => !b.length); // un secteur vide pour commencer : les suites ne se coupent pas en deux
  if (start < 0) runs.push(bins.flat());
  else {
    let cur = null;
    for (let j = 1; j <= 12; j++) {
      const b = bins[(start + j) % 12];
      if (b.length) { if (!cur) { cur = []; runs.push(cur); } cur.push(...b); } else cur = null;
    }
  }
  const make = (id, kind, list) => {
    let n = 0, sx = 0, sy = 0, ss = 0, sl = 0, best = null;
    for (const c of list) {
      n += c.n; sx += Math.cos(c.h * Math.PI / 180) * c.n; sy += Math.sin(c.h * Math.PI / 180) * c.n; ss += c.s * c.n; sl += c.l * c.n;
      if (!best || c.n > best.n) best = c;
    }
    const h = (Math.atan2(sy, sx) * 180 / Math.PI + 360) % 360, s = ss / n, l = sl / n;
    const k = best.k;
    return { id, kind, n, h, s, l, keys: new Set(list.map((c) => c.k)), swatch: RC.hex((k >> 16) & 255, (k >> 8) & 255, k & 255), share: n / Math.max(1, total), wood: false };
  };
  const groups = [];
  if (dark.length) groups.push(make("dark", "dark", dark));
  if (neutral.length) groups.push(make("neutral", "neutral", neutral));
  if (wood.length) groups.push(Object.assign(make("wood", "hue", wood), { wood: true }));
  runs.forEach((r, i) => groups.push(make(`hue${i}`, "hue", r)));
  const full = total >= px.length / 4 * .95; // texture pleine (bloc) : ce sont les taches de couleur qui font le bloc
  const best = RC.choose(groups, full);
  // le choix auto prend aussi l'ombre teintée de la même couleur (bord vert foncé d'une lame verte), pas le contour noir
  const autoKeys = new Set(best ? best.keys : []);
  if (best && best.kind === "hue") {
    const near = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b)) < 30;
    for (const c of dark) if (c.s > .3 && c.l > .04 && near(c.h, best.h)) autoKeys.add(c.k);
  }
  return { groups, total, colors: colors.size, full, autoKeys };
};
/**
 * Le choix automatique : la partie colorée la plus grande, sans le contour sombre ni le bois ; le gris (lame de fer) s'il
 * n'y a que du bois à côté. Sur une texture pleine (bloc, minerai), la couleur l'emporte sur le gris de la pierre.
 */
RC.choose = function (groups, full) {
  const colored = groups.filter((g) => g.kind === "hue" && !g.wood);
  if (full && colored.length) {
    const best = colored.reduce((x, y) => (y.n > x.n ? y : x));
    if (best.share >= .03) { groups.forEach((g) => { g.auto = g === best; }); return best; }
  }
  let best = null, bestScore = -1;
  for (const g of groups) {
    let score = g.n;
    if (g.kind === "dark") score *= groups.length > 1 ? 0 : 1;
    if (g.wood) score *= .3;
    if (g.kind === "neutral") score *= colored.length ? (g.l > .8 ? .25 : .45) : 1.2;
    if (score > bestScore) { bestScore = score; best = g; }
  }
  groups.forEach((g) => { g.auto = g === best; });
  return best;
};

/* ====================================================================== recoloration */
/**
 * Recolore les pixels dont la couleur est dans sel (Set de clés 0xRRGGBB) : teinte et saturation visées, clarté relative
 * d'origine (le modelé reste), puis réglages : force (0..1), clarté (-0.5..0.5), saturation (0..2). Renvoie une copie.
 */
RC.apply = function (px, sel, { hex = "#a855f7", strength = 1, light = 0, sat = 1 } = {}) {
  const out = new Uint8ClampedArray(px);
  const [th, ts, tl] = RC.hsl(...RC.fromHex(hex));
  let n = 0, sl = 0, ss = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 24 || !sel.has((px[i] << 16) | (px[i + 1] << 8) | px[i + 2])) continue;
    const [, s, l] = RC.hsl(px[i], px[i + 1], px[i + 2]);
    n++; sl += l; ss += s;
  }
  if (!n) return out;
  const mL = sl / n, mS = ss / n;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 24 || !sel.has((px[i] << 16) | (px[i + 1] << 8) | px[i + 2])) continue;
    const [, s, l] = RC.hsl(px[i], px[i + 1], px[i + 2]);
    const nl = rcClamp(tl + (l - mL) + light, .02, .98);
    const ns = rcClamp((mS > .08 ? ts * (s / mS) : ts) * sat);
    const [r, g, b] = RC.rgb(th, ns, nl);
    out[i] = Math.round(px[i] + (r - px[i]) * strength);
    out[i + 1] = Math.round(px[i + 1] + (g - px[i + 1]) * strength);
    out[i + 2] = Math.round(px[i + 2] + (b - px[i + 2]) * strength);
  }
  return out;
};

/* ====================================================================== la fenêtre */
/** Recolore une image en automatique avec les réglages donnés (la gemme d'un minerai prend la couleur choisie pour lui). */
RC.auto = async function (img, opts) {
  const im = await RC.load(img);
  if (!im) return null;
  const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height;
  const cx = cv.getContext("2d"); cx.drawImage(im, 0, 0);
  const src = cx.getImageData(0, 0, im.width, im.height);
  const out = RC.apply(src.data, RC.analyze(src.data).autoKeys, opts);
  cx.putImageData(new ImageData(out, im.width, im.height), 0, 0);
  return cv.toDataURL("image/png");
};
RC.load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
/** Ouvre la fenêtre sur une image (data: ou adresse du panneau) ; résout avec l'image recolorée en data:, ou null. */
RC.open = async function ({ img, title = "", color = "var(--dg-ether)" }) {
  const im = await RC.load(img);
  if (!im) { toast(t("x.rc.err"), true); return null; }
  const w = im.width, h = im.height, fh = Math.min(w, h);
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const cx = cv.getContext("2d"); cx.drawImage(im, 0, 0);
  const src = cx.getImageData(0, 0, w, h);
  const info = RC.analyze(src.data);
  const st = { mode: "auto", sel: new Set(info.autoKeys), hex: RC.PRESETS[1][1], strength: 1, light: 0, sat: 1, out: null };
  const chips = () => info.groups.filter((g) => g.n > 0).map((g) => {
    const on = [...g.keys].every((k) => st.sel.has(k)), part = !on && [...g.keys].some((k) => st.sel.has(k));
    return `<button type="button" class="rc-chip ${on ? "on" : part ? "part" : ""}" data-rc-group="${g.id}" title="${esc(t(`x.rc.kind.${g.kind}${g.wood ? "Wood" : ""}`))}">
      <i style="background:${g.swatch}"></i><span>${t(`x.rc.kind.${g.kind}${g.wood ? "Wood" : ""}`)}</span><em>${Math.round(g.share * 100)} %</em>${g.auto ? `<b>${t("x.rc.auto")}</b>` : ""}</button>`;
  }).join("");
  const body = `<div class="rc" style="grid-column:1/-1">
    <div class="rc-views">
      <figure><canvas class="rc-cv" data-rc-src width="224" height="224"></canvas><figcaption>${t("x.rc.before")}<small>${t("x.rc.clickHint")}</small></figcaption></figure>
      <span class="rc-arrow">›</span>
      <figure><canvas class="rc-cv" data-rc-out width="224" height="224"></canvas><figcaption>${t("x.rc.after")}<span class="rc-real"><canvas data-rc-real width="${w}" height="${fh}"></canvas></span></figcaption></figure>
    </div>
    <div class="rc-side">
      <div class="atl-seg rc-mode"><button type="button" data-rc-mode="auto" class="on">${itemIcon("ender_eye")}${t("x.rc.modeAuto")}</button><button type="button" data-rc-mode="manual">${itemIcon("brush")}${t("x.rc.modeManual")}</button></div>
      <p class="dim rc-lead" data-rc-lead>${t("x.rc.leadAuto")}</p>
      <div class="rc-chips" data-rc-chips>${chips()}</div>
      <span class="rc-h">${t("x.rc.color")}</span>
      <div class="rc-presets">${RC.PRESETS.map(([k, hx, ic]) => `<button type="button" class="rc-pre ${hx === st.hex ? "on" : ""}" data-rc-hex="${hx}" title="${esc(t(`x.rc.c.${k}`))}" style="--c:${hx}">${itemIcon(ic)}</button>`).join("")}
        <label class="rc-pick" title="${esc(t("x.rc.custom"))}"><input type="color" value="${st.hex}" data-rc-color><span>${t("x.rc.custom")}</span></label></div>
      <label class="rc-range"><span>${t("x.rc.strength")}</span><input type="range" min="0" max="100" value="100" data-rc-range="strength"></label>
      <label class="rc-range"><span>${t("x.rc.light")}</span><input type="range" min="-40" max="40" value="0" data-rc-range="light"></label>
      <label class="rc-range"><span>${t("x.rc.sat")}</span><input type="range" min="0" max="200" value="100" data-rc-range="sat"></label>
      <input type="hidden" name="out" value="">
    </div></div>`;
  const p = X.dialog({ title: t("x.rc.title", { name: esc(title) }), lead: t("x.rc.lead"), icon: "magenta_dye", body, ok: t("x.rc.use"), color, wide: true, cls: "rc-form" });
  const root = await new Promise((ok) => setTimeout(() => ok(document.querySelector("#x-dialog .rc")), 30));
  if (!root) return null;
  const form = root.closest("form");
  const draw = () => {
    const out = RC.apply(src.data, st.sel, st);
    st.out = out;
    const big = (canvas, data, dim) => {
      const c2 = document.createElement("canvas"); c2.width = w; c2.height = h;
      c2.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
      const g = canvas.getContext("2d"); g.imageSmoothingEnabled = false; g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(c2, 0, 0, w, fh, 0, 0, canvas.width, canvas.height);
      if (dim) { // pixels non choisis assombris : on voit tout de suite ce qui sera recoloré
        const k = canvas.width / w;
        g.fillStyle = "rgba(8,6,12,.62)";
        for (let y = 0; y < fh; y++) for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          if (data[i + 3] >= 24 && !st.sel.has((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])) g.fillRect(x * k, y * k, Math.ceil(k), Math.ceil(k));
        }
      }
      return c2;
    };
    big(root.querySelector("[data-rc-src]"), src.data, true);
    const c2 = big(root.querySelector("[data-rc-out]"), out, false);
    const real = root.querySelector("[data-rc-real]"); real.getContext("2d").clearRect(0, 0, w, fh); real.getContext("2d").drawImage(c2, 0, 0, w, fh, 0, 0, w, fh);
    form.querySelector('[name="out"]').value = c2.toDataURL("image/png");
    root.querySelector("[data-rc-chips]").innerHTML = chips();
  };
  const setMode = (m) => {
    st.mode = m;
    root.querySelectorAll("[data-rc-mode]").forEach((b) => b.classList.toggle("on", b.dataset.rcMode === m));
    root.querySelector("[data-rc-lead]").textContent = t(m === "auto" ? "x.rc.leadAuto" : "x.rc.leadManual");
    if (m === "auto") st.sel = new Set(info.autoKeys);
    draw();
  };
  root.addEventListener("click", (e) => {
    const m = e.target.closest("[data-rc-mode]"); if (m) { e.preventDefault(); setMode(m.dataset.rcMode); return; }
    const gch = e.target.closest("[data-rc-group]");
    if (gch) {
      e.preventDefault();
      const g = info.groups.find((x) => x.id === gch.dataset.rcGroup), on = [...g.keys].every((k) => st.sel.has(k));
      g.keys.forEach((k) => (on ? st.sel.delete(k) : st.sel.add(k)));
      if (st.mode === "auto") setMode("manual"); else draw();
      return;
    }
    const pre = e.target.closest("[data-rc-hex]");
    if (pre) {
      e.preventDefault(); st.hex = pre.dataset.rcHex;
      root.querySelectorAll("[data-rc-hex]").forEach((b) => b.classList.toggle("on", b === pre));
      root.querySelector("[data-rc-color]").value = st.hex; draw(); return;
    }
    const cvs = e.target.closest("[data-rc-src]");
    if (cvs) { // un clic sur un pixel : sa couleur entre ou sort de la sélection (et l'on passe en manuel)
      const r = cvs.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * w), y = Math.floor((e.clientY - r.top) / r.height * fh);
      const i = (y * w + x) * 4;
      if (x < 0 || y < 0 || x >= w || y >= fh || src.data[i + 3] < 24) return;
      const k = (src.data[i] << 16) | (src.data[i + 1] << 8) | src.data[i + 2];
      if (st.sel.has(k)) st.sel.delete(k); else st.sel.add(k);
      if (st.mode === "auto") { st.mode = "manual"; root.querySelectorAll("[data-rc-mode]").forEach((b) => b.classList.toggle("on", b.dataset.rcMode === "manual")); root.querySelector("[data-rc-lead]").textContent = t("x.rc.leadManual"); }
      draw();
    }
  });
  root.addEventListener("input", (e) => {
    if (e.target.matches("[data-rc-color]")) { st.hex = e.target.value; root.querySelectorAll("[data-rc-hex]").forEach((b) => b.classList.remove("on")); draw(); }
    const rg = e.target.closest("[data-rc-range]");
    if (rg) { const v = Number(rg.value); st[rg.dataset.rcRange] = rg.dataset.rcRange === "light" ? v / 100 : v / 100; draw(); }
  });
  draw();
  const v = await p;
  if (v && v.out) RC.last = { hex: st.hex, strength: st.strength, light: st.light, sat: st.sat }; // pour la gemme d'un minerai
  return v && v.out ? v.out : null;
};
