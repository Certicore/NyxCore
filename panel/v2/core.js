/* NyxCore — nouveau design. Outils communs des pages.
   Principe : le nouveau design est une couche posée sur le panneau d'origine (app.js, player.js, x/…), qui garde toute
   la logique : données (`api`), actions, fenêtres, droits, langues. Une page d'ici redessine l'écran et GARDE les mêmes
   repères (id, data-…) que l'ancienne, pour que les gestionnaires d'app.js continuent de marcher. L'ancien panneau
   (classic.html, réglage panel.design: classic) ne charge rien de ce dossier.
   Les fichiers classiques (scripts sans module) exposent leurs fonctions et constantes à tous les modules : api, t, esc,
   head, toast, V, I18N, fmtNum… s'utilisent ici directement.

   Écrire une page : page("nom", { view(arg) → HTML, mount(el, arg) → { tick?, resize?, leave? }, immersive? }).
   - view() ne rend que du HTML (appelée par route() et refreshContent()) ;
   - mount() branche ce qui vit : scènes 3D (scene / scenes), mesures, raccourcis (keys, hints). `el` est le .n2-page.
   - tick() est appelée toutes les 2 s, après les nouvelles mesures. */
import { Stage } from "./engine/scenes.js";
import { loadImg, mk } from "./engine/monde.js";

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/* ------------------------------------------------------------------ textes -- */
/** Ajoute les textes d'une page aux quatre langues du panneau : { en: { "clé": "…" }, fr, es, de }. Clés en « n2.… ». */
export function strings(dict) { for (const [l, d] of Object.entries(dict)) Object.assign(I18N[l], d); }

/* ------------------------------------------------------------------ pièces du design -- */
export const item = (id) => `assets/mc/item/${id}.png`;
export const block = (id) => `assets/mc/block/${id}.png`;
export const dg = (n) => `assets/dungeons/${n}.png`;
/** Une icône dans son hexagone. */
export const hex = (src, cls = "") => `<span class="hex ${cls}"><img src="${src}" alt=""></span>`;
export const nsw = (on, attrs = "") => `<label class="sw-l"><input type="checkbox" ${attrs} ${on ? "checked" : ""}><span class="sw"><i></i></span></label>`;
/** Titre de page : icône, nom en police du jeu, phrase. `narrow` : colonne étroite. */
export const title = (ico, name, sub, narrow, extra = "") => `<div class="ph ${narrow ? "n" : ""}">${hex(ico, "lg")}<div><h1 class="title">${name}</h1><p>${sub}</p></div>${extra}</div>`;

/* ------------------------------------------------------------------ mesures -- */
export const level = (tps = last(api.state.tps, 20)) => (tps < 15 ? "bad" : tps < 18 ? "warn" : "ok");
export const last = (a, d = 0) => (a && a.length ? a[a.length - 1] : d);
/** Les mesures du moment, en nombres prêts à afficher. */
export function now() {
  const st = api.stats;
  return { tps: last(api.state.tps, 20), mspt: last(api.state.mspt, 0), online: st.online ?? api.state.online.length, max: st.maxPlayers,
    mem: (st.memUsed || 0) / 1073741824, memMax: (st.memMax || 0) / 1073741824, chunks: st.chunks || 0, entities: st.entities || 0 };
}
/** Les mondes : ceux du plugin (chunks, entités), sinon ceux où se trouvent les joueurs. */
export function worlds() {
  const on = api.state.online, count = (n) => on.filter((p) => p.world === n).length;
  const list = api.stats.worlds?.length ? api.stats.worlds : [...new Set(on.map((p) => p.world))].map((name) => ({ name, env: /nether/i.test(name) ? "NETHER" : /end/i.test(name) ? "THE_END" : "NORMAL" }));
  return list.map((w) => ({ ...w, players: count(w.name), tex: block(w.env === "NETHER" ? "netherrack" : w.env === "THE_END" ? "end_stone" : "grass_block_side") }));
}
/** Adresse du serveur à montrer : « *:25565 » (aucune server-ip) devient l'hôte par lequel on voit le panneau. */
export function serverAddress() {
  const a = String(api.info.address || "");
  return /^(\*|0\.0\.0\.0|\[?::\]?):\d+$/.test(a) ? `${location.hostname}:${a.slice(a.lastIndexOf(":") + 1)}` : a;
}
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); } catch {
    const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
  }
}

/* ------------------------------------------------------------------ petits dessins -- */
/** Fait défiler un nombre jusqu'à sa nouvelle valeur. */
export function countTo(el, to, dec = 0, dur = 900) {
  if (!el) return; const from = el._v ?? 0, t0 = performance.now(); el._v = to;
  const step = (at) => { const k = clamp((at - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = fmtNum(from + (to - from) * e, dec); if (k < 1 && el.isConnected) requestAnimationFrame(step); };
  requestAnimationFrame(step); setTimeout(() => { if (el.isConnected) el.textContent = fmtNum(el._v, dec); }, dur + 80);
}
/** Petite courbe en marches, d'une seule couleur (les 90 dernières mesures au plus). lo / hi : bornes de l'axe. */
export function spark(cv, data, lo = 13, hi = 20) {
  if (!cv || !cv.clientWidth) return;
  let h = (data || []).slice(-90); if (h.length < 2) h = [h[0] ?? lo, h[0] ?? lo];
  const r = Math.min(devicePixelRatio || 1, 2), W = cv.width = cv.clientWidth * r, H = cv.height = cv.clientHeight * r, g = cv.getContext("2d"), n = h.length;
  const X = (i) => Math.round(i / (n - 1) * (W - 8 * r)) + 4 * r, Y = (v) => Math.round(H - 6 * r - (clamp(v, lo, hi) - lo) / (hi - lo || 1) * (H - 16 * r));
  g.strokeStyle = "rgba(241,228,247,.14)"; g.lineWidth = r; g.setLineDash([3 * r, 5 * r]); g.beginPath(); g.moveTo(0, Y(hi) + .5); g.lineTo(W, Y(hi) + .5); g.stroke(); g.setLineDash([]);
  g.beginPath(); g.moveTo(X(0), Y(h[0])); for (let i = 1; i < n; i++) { g.lineTo(X(i), Y(h[i - 1])); g.lineTo(X(i), Y(h[i])); }
  g.strokeStyle = "#e48ef0"; g.lineWidth = 2 * r; g.shadowColor = "#e48ef0"; g.shadowBlur = 10 * r; g.stroke(); g.shadowBlur = 0;
  g.lineTo(X(n - 1), H); g.lineTo(X(0), H); g.closePath(); const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "rgba(228,142,240,.26)"); gr.addColorStop(1, "rgba(228,142,240,0)"); g.fillStyle = gr; g.fill();
  const ex = X(n - 1), ey = Y(h[n - 1]); g.save(); g.translate(ex, ey); g.rotate(Math.PI / 4); g.fillStyle = "#fff"; g.shadowColor = "#e48ef0"; g.shadowBlur = 12 * r; g.fillRect(-3.5 * r, -3.5 * r, 7 * r, 7 * r); g.restore();
}
/** Numérote les blocs d'une page pour leur arrivée en cascade (variable --i). */
export function cascade(el) { $$(".in > * > *, .in > .solo", el).forEach((e, i) => e.style.setProperty("--i", i)); }
/** L'éclat d'Aetherfall (sept images), joué une fois sur `el`. */
export function burst(el) {
  if (!el) return; let f = 1; clearInterval(el._t);
  el._t = setInterval(() => { el.style.backgroundImage = f <= 7 ? `url("v2/assets/aetherfall/dusk_impact_${f}.png")` : "none"; if (f++ > 7) clearInterval(el._t); }, 55);
}

/* ------------------------------------------------------------------ la 3D -- */
/* Les scènes ont besoin des textures du jeu (assets/mc, téléchargées par le plugin au premier démarrage) et de WebGL.
   Sans l'un ou l'autre (textures.download: false, vieux navigateur), le panneau marche pareil, sans les scènes. */
let stagePromise = null, stageObj = null;
async function makeStage() {
  const probe = await loadImg("assets/mc/block/stone.png");
  if (!probe) { stagePromise = null; document.documentElement.classList.add("n2-flat"); return null; } // textures pas encore là : on réessaiera
  try {
    let cv = document.getElementById("n2-stage");
    if (!cv) { cv = document.createElement("canvas"); cv.id = "n2-stage"; cv.className = "n2-scope"; document.body.appendChild(cv); }
    stageObj = new Stage(cv); document.documentElement.classList.remove("n2-flat");
    return stageObj;
  } catch (e) { console.warn("[NyxCore] 3D off:", e); document.documentElement.classList.add("n2-flat"); return null; }
}
export const getStage = () => (stagePromise ??= makeStage());
export const stageNow = () => stageObj;
let sceneToken = 0;
/** Une scène (« place:console », « heros », « chunk:2 ») dans `slot`. Rend la scène, ou null sans 3D. */
export async function scene(name, slot) {
  const tok = ++sceneToken, s = await getStage();
  if (!s || tok !== sceneToken || !slot.isConnected) return null;
  try { const r = await s.use(name, slot); return tok === sceneToken ? r : null; } catch (e) { console.warn("[NyxCore] scene", name, e); return null; }
}
/** Plusieurs scènes à la fois : [[nom, emplacement, cadre]…]. Rend { nom: scène } (vide sans 3D). */
export async function scenes(list) {
  const tok = ++sceneToken, s = await getStage();
  if (!s || tok !== sceneToken) return {};
  try { const r = await s.tout(list); return tok === sceneToken ? r : {}; } catch (e) { console.warn("[NyxCore] scenes", e); return {}; }
}
export function stopScenes() { sceneToken++; stageObj?.stop(); }

/** Le skin d'un joueur en image dessinable (pour la 3D) : relayé par le plugin, sinon Steve (ou Alex). */
const skinCache = new Map();
export function skinCanvas(name, slim = false) {
  const key = `${name}|${slim ? 1 : 0}`;
  if (!skinCache.has(key)) skinCache.set(key, (async () => {
    let img = null;
    if (api.mode === "live" && SKINS.has(name)) img = await loadImg(`/api/skin/${encodeURIComponent(name)}`);
    // sans skin (serveur hors ligne) : celui que le jeu lui donne par défaut
    if (!img && api.mode === "live" && BASES.has(name)) img = await loadImg(`assets/mc/skin/${BASES.get(name)}.png`);
    if (!img) { img = await loadImg(`assets/mc/skin/${slim ? "alex" : "steve"}.png`); setTimeout(() => skinCache.delete(key), 30_000); }
    if (!img) return null;
    const c = mk(img.width, img.height); c.getContext("2d").drawImage(img, 0, 0); return c;
  })());
  return skinCache.get(key);
}

/* ------------------------------------------------------------------ pages, raccourcis, barre du bas -- */
export const PAGES = {};
export function page(names, def) { for (const n of [].concat(names)) PAGES[n] = def; }

export const KEYS = {}; // touche → action de la page en cours
export function keys(map) { Object.assign(KEYS, map); }
export function clearKeys() { for (const k of Object.keys(KEYS)) delete KEYS[k]; }
/** La barre du bas : [{ key, cap, text, opt }], « - » pour pousser la suite à droite. Nyxie est ajoutée à la fin. */
export function hints(list) {
  let bar = document.getElementById("n2-hints");
  if (!bar) { bar = document.createElement("footer"); bar.id = "n2-hints"; bar.className = "hints n2-scope"; document.body.appendChild(bar); }
  bar.innerHTML = list.map((h) => (h === "-" ? `<span class="sp"></span>` : `<button class="hint ${h.opt ? "opt" : ""}" data-key="${esc(h.key)}"><kbd>${esc(h.cap || h.key)}</kbd><span>${esc(h.text)}</span></button>`)).join("")
    + `<button class="hint opt" data-key="n"><kbd>N</kbd><span>Nyxie</span></button>`;
}
export const go = (h) => { if (location.hash !== h) location.hash = h; };
/** La barre « Échap : retour au camp » commune à toutes les pages, plus les raccourcis de la page. */
export function backHints(...more) {
  hints([{ key: "Escape", cap: t("n2.key.esc"), text: t("n2.key.back") }, "-", ...more]);
  KEYS.Escape = () => go("#/accueil");
}
strings({
  en: { "n2.key.esc": "Esc", "n2.key.back": "Back to camp", "n2.tab.camp": "Camp", "n2.tab.dashboard": "Dashboard" },
  fr: { "n2.key.esc": "Échap", "n2.key.back": "Retour au camp", "n2.tab.camp": "Camp", "n2.tab.dashboard": "Tableau" },
  es: { "n2.key.esc": "Esc", "n2.key.back": "Volver al campamento", "n2.tab.camp": "Campamento", "n2.tab.dashboard": "Panel" },
  de: { "n2.key.esc": "Esc", "n2.key.back": "Zurück zum Lager", "n2.tab.camp": "Lager", "n2.tab.dashboard": "Übersicht" },
});
