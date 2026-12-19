/* NyxCore — page NyxPack, onglet Mur des blocs.
   Tous les blocs du pack rangés par couleur comme un nuancier, à partir de leurs vraies textures ; un clic compose une palette
   de 9 blocs (la barre d'objets du jeu), qu'on voit posée sur un mur et qu'on reçoit en jeu. Les dons passent par give/<id> :
   mêmes contrôles et même journal qu'ailleurs. */
"use strict";

const NPW = {
  COLORS: new Map(), // id du bloc → teinte moyenne, gardée d'un rechargement à l'autre
  IMG: new Map(),
  FAMILIES: [["red", "#d9483f"], ["orange", "#e08a2e"], ["yellow", "#e6c93a"], ["green", "#57a83f"], ["cyan", "#3cb6ad"], ["blue", "#3f74d9"], ["purple", "#8a52d6"], ["pink", "#dd62a8"], ["neutral", "#9a958f"]],
  MAX: 9,
  st: (s) => (s.wall = s.wall || { fam: "", q: "", sort: "color", pick: null, pal: [], amount: 64 }),
  blocks: (s) => CUST.list(s).filter((it) => ["block", "ore"].includes(it.kind) && (it.top || it.img)),
  byId: (s, id) => CUST.list(s).find((it) => it.id === id),
  face: (it) => it.top || it.img,
  name: (it) => CUST.plain(it.name) || it.id,
  image(src) {
    if (!NPW.IMG.has(src)) NPW.IMG.set(src, new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; }));
    return NPW.IMG.get(src);
  },
  /** La teinte moyenne d'une image (les pixels transparents ne comptent pas). */
  async measure(src) {
    const img = await NPW.image(src), c = document.createElement("canvas"); c.width = c.height = 12;
    const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0, img.width, img.width, 0, 0, 12, 12);
    const d = g.getImageData(0, 0, 12, 12).data; let r = 0, gr = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40) { r += d[i]; gr += d[i + 1]; b += d[i + 2]; n++; }
    if (!n) return { h: 0, s: 0, l: .5 };
    r /= n * 255; gr /= n * 255; b /= n * 255;
    const max = Math.max(r, gr, b), min = Math.min(r, gr, b), l = (max + min) / 2, dl = max - min;
    if (!dl) return { h: 0, s: 0, l };
    const h = (max === r ? ((gr - b) / dl + 6) % 6 : max === gr ? (b - r) / dl + 2 : (r - gr) / dl + 4) * 60;
    return { h, s: dl / (1 - Math.abs(2 * l - 1) || 1), l };
  },
  family(c) {
    if (!c || c.s < .16 || c.l < .1 || c.l > .92) return "neutral";
    const h = c.h;
    return h < 15 || h >= 345 ? "red" : h < 42 ? "orange" : h < 68 ? "yellow" : h < 160 ? "green" : h < 195 ? "cyan" : h < 255 ? "blue" : h < 300 ? "purple" : "pink";
  },
  async paint(s) {
    const todo = NPW.blocks(s).filter((it) => !NPW.COLORS.has(it.id));
    if (!todo.length || NPW.painting) return;
    NPW.painting = true;
    let n = 0;
    for (const it of todo) {
      try { NPW.COLORS.set(it.id, await NPW.measure(NPW.face(it))); } catch { NPW.COLORS.set(it.id, { h: 0, s: 0, l: .5 }); }
      if (++n % 40 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    NPW.painting = false;
    NPW.refresh(s);
  },
  shown(s) {
    const w = NPW.st(s), order = NPW.FAMILIES.map((f) => f[0]);
    const col = (it) => NPW.COLORS.get(it.id) || { h: 0, s: 0, l: .5 }, fam = (it) => NPW.family(NPW.COLORS.get(it.id));
    const list = NPW.blocks(s).filter((it) => (!w.fam || fam(it) === w.fam) && (!w.q || `${it.id} ${NPW.name(it)}`.toLowerCase().includes(w.q)));
    if (w.sort === "name") return list.sort((a, b) => NPW.name(a).localeCompare(NPW.name(b)));
    if (w.sort === "pack") return list.sort((a, b) => String(a.source || "").localeCompare(String(b.source || "")) || NPW.name(a).localeCompare(NPW.name(b)));
    return list.sort((a, b) => order.indexOf(fam(a)) - order.indexOf(fam(b)) || col(a).h - col(b).h || col(b).l - col(a).l);
  },
  wallHtml(s) {
    const w = NPW.st(s), list = NPW.shown(s);
    if (!list.length) return X.empty("x.nyxpack.wall.none", "barrier");
    return `<div class="np-wall">${list.map((it) => { const at = w.pal.indexOf(it.id); return `<button class="np-bk ${at >= 0 ? "on" : ""}" data-x-act="wallpick" data-x-arg="${esc(it.id)}" data-np-bk="${esc(it.id)}" title="${esc(NPW.name(it))}"><img src="${esc(it.img || it.top)}" alt="" loading="lazy">${at >= 0 ? `<em>${at + 1}</em>` : ""}</button>`; }).join("")}</div>`;
  },
  showHtml(s, it) {
    if (!it) return `<div class="np-show-none">${itemIcon("spyglass")}<span>${t("x.nyxpack.wall.hover")}</span></div>`;
    const top = esc(it.top || it.img), side = esc(it.side || it.top || it.img), low = esc(it.bottom || it.top || it.img), p = it.props || {};
    return `<div class="np-cube-wrap"><div class="np-cube"><i class="f" style="background-image:url('${side}')"></i><i class="b" style="background-image:url('${side}')"></i><i class="l" style="background-image:url('${side}')"></i><i class="r" style="background-image:url('${side}')"></i><i class="t" style="background-image:url('${top}')"></i><i class="d" style="background-image:url('${low}')"></i></div></div>
      <b class="np-show-name">${CUST.mc(it.name, "#ffffff", new Map()) || esc(it.id)}</b>
      <div class="np-show-tags">${X.tag(esc(it.id))}${it.source ? X.tag(esc(it.source), "ether") : ""}${p.tool ? X.tag(`${t("x.nyxpack.wall.tool")} : ${esc(p.tool)}`) : ""}${p.hardness != null ? X.tag(`${t("x.nyxpack.wall.hardness")} : ${esc(String(p.hardness))}`) : ""}</div>`;
  },
  palHtml(s) {
    const w = NPW.st(s);
    return `<div class="np-bar">${Array.from({ length: NPW.MAX }, (_, i) => { const it = NPW.byId(s, w.pal[i]); return `<button class="np-slot" ${it ? `data-x-act="walldrop" data-x-arg="${esc(it.id)}" title="${esc(NPW.name(it))}"` : "disabled"}>${it ? `<img src="${esc(it.img || it.top)}" alt="">` : ""}</button>`; }).join("")}</div>`;
  },
  /** La palette posée sur un mur : de la gauche à la droite on passe d'un bloc au suivant, avec le mélange qu'on fait à la main. */
  async drawWall(s) {
    const cv = document.getElementById("npw-preview"); if (!cv) return;
    const w = NPW.st(s), items = w.pal.map((id) => NPW.byId(s, id)).filter(Boolean);
    const g = cv.getContext("2d"), T = 16, COLS = cv.width / T, ROWS = cv.height / T; g.imageSmoothingEnabled = false; g.clearRect(0, 0, cv.width, cv.height);
    if (!items.length) return;
    const imgs = (await Promise.all(items.map((it) => NPW.image(NPW.face(it)).catch(() => null)))).filter(Boolean);
    if (!imgs.length || !cv.isConnected) return;
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const f = (x / Math.max(1, COLS - 1)) * (imgs.length - 1) + (rnd() - .5) * 1.4, im = imgs[Math.max(0, Math.min(imgs.length - 1, Math.round(f)))];
      g.drawImage(im, 0, 0, im.width, im.width, x * T, y * T, T, T);
    }
  },
  /** Une palette qui va ensemble : teintes voisines du bloc choisi, du plus clair au plus sombre. */
  suggest(s, it) {
    const base = NPW.COLORS.get(it.id); if (!base) return [it.id];
    const dist = (c) => { const dh = Math.min(Math.abs(c.h - base.h), 360 - Math.abs(c.h - base.h)); return base.s < .16 ? c.s * 200 : dh + Math.abs(c.s - base.s) * 30; };
    const near = NPW.blocks(s).filter((b) => NPW.COLORS.has(b.id)).sort((a, b) => dist(NPW.COLORS.get(a.id)) - dist(NPW.COLORS.get(b.id))).slice(0, 40)
      .sort((a, b) => NPW.COLORS.get(b.id).l - NPW.COLORS.get(a.id).l);
    if (near.length <= 7) return near.map((b) => b.id);
    const ids = Array.from({ length: 7 }, (_, i) => near[Math.round((i / 6) * (near.length - 1))].id);
    return ids.includes(it.id) ? ids : [...ids.slice(0, 6), it.id];
  },
  refresh(s) {
    const box = document.getElementById("npw-wall"); if (box) box.innerHTML = NPW.wallHtml(s);
    const chips = document.getElementById("npw-chips"); if (chips) chips.innerHTML = NPW.chips(s);
    const pal = document.getElementById("npw-pal"); if (pal) pal.innerHTML = NPW.palHtml(s);
    const w = NPW.st(s), give = document.getElementById("npw-give"); if (give) give.disabled = !w.pal.length;
    NPW.drawWall(s);
  },
  chips(s) {
    const w = NPW.st(s), tally = {}; NPW.blocks(s).forEach((it) => { const f = NPW.family(NPW.COLORS.get(it.id)); tally[f] = (tally[f] || 0) + 1; });
    return `<button class="np-fam ${w.fam ? "" : "on"}" data-x-act="wallfam" data-x-arg="">${t("x.all")}<em>${fmtNum(NPW.blocks(s).length)}</em></button>${NPW.FAMILIES.filter(([f]) => tally[f]).map(([f, c]) => `<button class="np-fam ${w.fam === f ? "on" : ""}" data-x-act="wallfam" data-x-arg="${f}"><i style="background:${c}"></i>${t(`x.nyxpack.wall.fam.${f}`)}<em>${fmtNum(tally[f])}</em></button>`).join("")}`;
  },
  tab(s) {
    const w = NPW.st(s), n = NPW.blocks(s).length;
    if (!n) return X.card(t("x.nyxpack.tab.wall"), X.empty("x.nyxpack.wall.none", "bricks"), { icon: "bricks" });
    const pick = NPW.byId(s, w.pick);
    const sorts = [["color", "x.nyxpack.wall.sort.color"], ["name", "x.nyxpack.wall.sort.name"], ["pack", "x.nyxpack.wall.sort.pack"]];
    const players = NAMES.length ? NAMES : [];
    return `<div class="np-wallpage">
      ${X.card(`${t("x.nyxpack.wall.title")} <span class="cust-count">${fmtNum(n)}</span>`, `<div class="np-fams" id="npw-chips">${NPW.chips(s)}</div><div id="npw-wall">${NPW.wallHtml(s)}</div>`,
        { icon: "bricks", cls: "np-wallcard", tools: `${sorts.map(([k, l]) => `<button class="chip ${w.sort === k ? "on" : ""}" data-x-act="wallsort" data-x-arg="${k}">${t(l)}</button>`).join("")}${X.search("wallsearch", w.q, t("x.cust.search"))}` })}
      <aside class="np-side">
        ${X.card(null, `<div id="npw-show" class="np-show">${NPW.showHtml(s, pick)}</div>${pick ? `<div class="np-show-act">${X.btn(t("x.nyxpack.wall.suggest"), "wallsuggest", { icon: "brush" })}</div>` : ""}`, { cls: "np-showcard" })}
        ${X.card(t("x.nyxpack.wall.pal"), `<div id="npw-pal">${NPW.palHtml(s)}</div><p class="np-hint">${t("x.nyxpack.wall.palHint")}</p>
          <h4 class="np-h">${t("x.nyxpack.wall.preview")}</h4><canvas id="npw-preview" class="np-preview" width="384" height="144"></canvas>
          <div class="np-give"><label>${t("x.nyxpack.wall.for")}<select class="input" id="npw-player" ${players.length ? "" : "disabled"}>${players.map((p) => `<option>${esc(p)}</option>`).join("") || `<option>${t("x.nyxpack.wall.noPlayer")}</option>`}</select></label>
          <label>${t("x.nyxpack.wall.amount")}<select class="input" id="npw-amount">${[1, 16, 64].map((a) => `<option ${a === w.amount ? "selected" : ""}>${a}</option>`).join("")}</select></label></div>
          <div class="np-actions"><button class="btn primary" id="npw-give" data-x-act="wallgive" ${w.pal.length && players.length ? "" : "disabled"}>${itemIcon("chest_minecart")}${t("x.nyxpack.wall.give")}</button>${X.btn(t("x.nyxpack.wall.clear"), "wallclear", { kind: "ghost" })}</div>`, { icon: "chest_minecart" })}
      </aside></div>`;
  },
  after(s) { NPW.paint(s); NPW.drawWall(s); },
  actions: {
    wallpick: (el, s) => {
      const w = NPW.st(s), id = el.dataset.xArg, at = w.pal.indexOf(id);
      w.pick = id;
      if (at >= 0) w.pal.splice(at, 1);
      else if (w.pal.length >= NPW.MAX) { toast(t("x.nyxpack.wall.full"), true); return; }
      else w.pal.push(id);
      NPW.refresh(s);
      const box = document.getElementById("npw-show"); if (box && !document.querySelector(".np-show-act")) X.render();
    },
    walldrop: (el, s) => { const w = NPW.st(s); w.pal = w.pal.filter((x) => x !== el.dataset.xArg); NPW.refresh(s); },
    wallclear: (el, s) => { NPW.st(s).pal = []; NPW.refresh(s); },
    wallfam: (el, s) => { NPW.st(s).fam = el.dataset.xArg; NPW.refresh(s); },
    wallsort: (el, s) => { NPW.st(s).sort = el.dataset.xArg; X.render(); },
    wallsuggest: (el, s) => { const w = NPW.st(s), it = NPW.byId(s, w.pick); if (!it) return; w.pal = NPW.suggest(s, it); NPW.refresh(s); },
    wallgive: async (el, s) => {
      const w = NPW.st(s), player = document.getElementById("npw-player").value, amount = Number(document.getElementById("npw-amount").value) || 64;
      w.amount = amount;
      for (const id of w.pal) await X.post("nyxpack", `give/${encodeURIComponent(id)}`, { player, amount });
      toast(t("x.nyxpack.wall.given", { n: w.pal.length, player }));
    },
  },
  inputs: { wallsearch: (v, el, s) => { NPW.st(s).q = v.trim().toLowerCase(); const box = document.getElementById("npw-wall"); if (box) box.innerHTML = NPW.wallHtml(s); } },
};

/* survol d'un bloc : on l'inspecte à droite sans toucher à la palette */
document.addEventListener("mouseover", (e) => {
  const b = e.target.closest && e.target.closest("[data-np-bk]"); if (!b || NPW.hover === b.dataset.npBk) return;
  const s = X.st && X.st.nyxpack, box = document.getElementById("npw-show"); if (!s || !box) return;
  NPW.hover = b.dataset.npBk; box.innerHTML = NPW.showHtml(s, NPW.byId(s, NPW.hover));
});
