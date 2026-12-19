/* Nouveau design : les Modules. La liste et les états sont ceux d'app.js
   (MODULES : installé / disponible / bientôt d'après GET /api/server), les textes ceux du panneau (i18n mod.<id>.*) et
   chaque carte mène à la vraie page du module (modHref). Les emblèmes sont de vrais objets en volume (un seul rendu 3D
   pour toute la grille, calé sur les cartes) ; sans WebGL, l'image à plat reste dans l'hexagone. */
import { $, $$, page, strings, title, item, burst, backHints } from "../core.js";
import { THREE, itemMesh, loadImg } from "../engine/monde.js";

strings({
  en: { "n2.modules.avail": "Available", "n2.modules.all": "All", "n2.modules.open": "Open", "n2.modules.discover": "Discover", "n2.modules.none": "No module in this state." },
  fr: { "n2.modules.avail": "Disponible", "n2.modules.all": "Tout", "n2.modules.open": "Ouvrir", "n2.modules.discover": "Découvrir", "n2.modules.none": "Aucun module dans cet état." },
  es: { "n2.modules.avail": "Disponible", "n2.modules.all": "Todo", "n2.modules.open": "Abrir", "n2.modules.discover": "Descubrir", "n2.modules.none": "Ningún módulo en este estado." },
  de: { "n2.modules.avail": "Verfügbar", "n2.modules.all": "Alle", "n2.modules.open": "Öffnen", "n2.modules.discover": "Entdecken", "n2.modules.none": "Kein Modul in diesem Zustand." },
});

/* statut réel → classe de la maquette, ordre (installés devant) et nom de l'état */
const STATES = { installed: { cls: "on", label: () => t("tag.installed") }, available: { cls: "dispo", label: () => t("n2.modules.avail") }, soon: { cls: "bientot", label: () => t("tag.soon") } };
const ORDER = Object.keys(STATES);
/* un objet du jeu par atout, pour les plugins qui existent (dans l'ordre de mod.<id>.f1, f2, f3) ; les autres : un losange */
const FEAT_ICONS = {
  nyxpack: ["nether_star", "writable_book", "lantern"],
  nyxmodels: ["armor_stand", "saddle", "item_frame"],
  nyxmobs: ["wither_skeleton_spawn_egg", "blaze_rod", "egg"],
};
const GRID = { nyxmobs: 32 }; // côté du dessin de l'emblème, en pixels (les autres : 16)
let filter = "all";

const sorted = () => [...MODULES].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
const version = (m) => (m.status === "installed" ? (api.info.modules || []).find((x) => x.name === m.name)?.version : null);

function card(m, i) {
  const st = STATES[m.status] || STATES.soon, v = version(m), icons = FEAT_ICONS[m.id] || [];
  const foot = m.status === "installed" ? `<span class="nbtn go">${t("n2.modules.open")}</span>`
    : m.status === "available" ? `<span class="nbtn">${t("n2.modules.discover")}</span>` : `<span class="tot">${t("pro.soon")}</span>`;
  return `<a class="fr modc ${st.cls}" href="${modHref(m)}" data-id="${m.id}" data-st="${m.status}" style="--i:${i}"><div class="mod-in">
      <div class="mod-t"><div class="emb"><i class="ray"></i><i class="ray b"></i><i class="imp"></i><i class="gl"></i><i class="gl"></i><i class="gl"></i><img class="md-flat" src="${I(m.icon)}" alt=""></div>
        <div class="mod-id"><h3>${esc(m.name)}</h3><span class="etat">${st.label()}${v ? ` · v${esc(v)}` : ""}</span></div>${m.status === "soon" ? `<img class="verrou" src="${I("af_verrouille")}" alt="${esc(t("pro.locked"))}">` : ""}</div>
      <p class="mod-p">${m.pitch}</p>
      <ul>${m.feats.map(([name, text], k) => `<li>${icons[k] ? `<img src="${item(icons[k])}" alt="">` : "<i></i>"}<div><b>${name}</b><span>${text}</span></div></li>`).join("")}</ul>
      <div class="mod-f">${foot}</div>
    </div><i class="brume"></i></a>`;
}

/** Les emblèmes en volume : au repos chacun se balance de face (de profil, un objet épais d'un pixel ne se lit plus) ;
    au survol il fait des tours complets, puis revient de face. La caméra compte en pixels ; chaque objet est posé, à
    chaque image, sur l'hexagone de sa carte (qui défile et se penche). Rend null sans WebGL. */
function emblems(wrap, cv, list, hot) {
  let R;
  try { R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); } catch (e) { console.warn("[NyxCore] 3D off:", e); return null; }
  const scn = new THREE.Scene(), cam = new THREE.OrthographicCamera(0, 1, 0, -1, -400, 400), meshes = [];
  const cards = $$(".modc", wrap), embs = cards.map((c) => $(".emb", c));
  let alive = true;
  R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const size = () => { const w = wrap.clientWidth, h = wrap.clientHeight; if (!w || !h) return; R.setSize(w, h, false); cam.right = w; cam.bottom = -h; cam.updateProjectionMatrix(); };
  list.forEach((m, i) => loadImg(I(m.icon)).then((im) => {
    if (!alive || !im) return;
    const o = itemMesh(im, true, GRID[m.id] || 16); if (m.status === "soon") o.material.color.setRGB(.5, .47, .58);
    o.userData = { k: 0, a: 0 }; meshes[i] = o; scn.add(o); cards[i].classList.add("md-3d");
  }));
  const t0 = performance.now(); let before = t0;
  const loop = (at) => {
    if (!alive || !wrap.isConnected) return; requestAnimationFrame(loop);
    const s0 = (at - t0) / 1000, dt = Math.min(.05, (at - before) / 1000), b = wrap.getBoundingClientRect(); before = at;
    meshes.forEach((o, i) => {
      if (!o) return; const r = embs[i].getBoundingClientRect(), u = o.userData; o.visible = r.width > 0 && r.bottom > b.top - 50 && r.top < b.bottom + 50; if (!o.visible) return;
      const on = hot() === i;
      u.k += ((on ? 1 : 0) - u.k) * Math.min(1, dt * 9);
      if (on) u.a += dt * 5.2; else u.a += (Math.round(u.a / 6.2832) * 6.2832 - u.a) * Math.min(1, dt * 5);
      const s = r.width * .74 / 16 * (1 + u.k * .3); o.scale.set(s, s, s * 1.5);
      o.position.set(r.left - b.left + r.width / 2, -(r.top - b.top + r.height / 2) + Math.sin(s0 * 1.7 + i) * 3 + u.k * 6, 0);
      o.rotation.set(.2, Math.sin(s0 * .9 + i * 1.3) * .6 * (1 - u.k) + u.a, 0);
    });
    R.render(scn, cam);
  };
  size(); requestAnimationFrame(loop);
  return {
    size,
    stop() { alive = false; meshes.forEach((o) => { o?.geometry.dispose(); o?.material.dispose(); }); R.dispose(); R.forceContextLoss(); },
  };
}

page("modules", {
  view() {
    const list = sorted(), count = (s) => list.filter((m) => m.status === s).length;
    if (filter !== "all" && !count(filter)) filter = "all";
    const chip = (key, label, n) => `<button type="button" class="${filter === key ? "on" : ""}" data-mdf="${key}" aria-pressed="${filter === key}">${label}<i>${n}</i></button>`;
    return `<section class="mods in">
      <div class="mods-h">${title(item("chest_minecart"), t("page.modules"), t("pro.modsLead"))}
        <div class="fil" id="md-fil">${chip("all", t("n2.modules.all"), list.length)}${ORDER.map((s) => chip(s, STATES[s].label(), count(s))).join("")}</div></div>
      <div class="mods-w"><div class="mods-s"><div class="mods-g">${list.map(card).join("")}</div><p class="txt md-none" hidden>${t("n2.modules.none")}</p></div><canvas class="mods-gl"></canvas></div></section>`;
  },
  mount(el) {
    const list = sorted(), cards = $$(".modc", el), wrap = $(".mods-w", el);
    let hot = -1;
    const show = () => {
      cards.forEach((c) => { c.hidden = filter !== "all" && c.dataset.st !== filter; });
      $(".md-none", el).hidden = cards.some((c) => !c.hidden);
    };
    show();
    $("#md-fil", el).addEventListener("click", (e) => {
      const b = e.target.closest("[data-mdf]"); if (!b) return;
      filter = b.dataset.mdf;
      $$("#md-fil button", el).forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
      show();
    });
    const gl = emblems(wrap, $(".mods-gl", el), list, () => hot);
    // un objet de jeu absent (textures pas encore téléchargées) : le losange des autres cartes à sa place
    $$(".mod-in li img", el).forEach((img) => img.addEventListener("error", () => img.replaceWith(document.createElement("i")), { once: true }));
    /* survol : la carte se penche vers la souris ; l'éclat d'Aetherfall part une fois de l'emblème */
    cards.forEach((c, i) => {
      c.onpointerenter = () => { hot = i; burst($(".imp", c)); };
      c.onpointermove = (e) => {
        const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        c.style.setProperty("--ry", `${(x * 9).toFixed(2)}deg`); c.style.setProperty("--rx", `${(-y * 7).toFixed(2)}deg`);
      };
      c.onpointerleave = () => { if (hot === i) hot = -1; c.style.setProperty("--rx", "0deg"); c.style.setProperty("--ry", "0deg"); };
      c.onfocus = () => { hot = i; burst($(".imp", c)); };
      c.onblur = () => { if (hot === i) hot = -1; };
    });
    backHints();
    return { resize: () => gl?.size(), leave: () => { gl?.stop(); cards.forEach((c) => clearInterval($(".imp", c)._t)); } };
  },
});
