/* NyxCore — nouveau design : la barre du haut (onglets, mesures, menu du profil), le ciel de nuit, le rideau de blocs,
   l'intro et les raccourcis. La barre garde les repères de l'ancienne (hub.js) : #hub-tps-v, #hub-players, #fs-me,
   #fs-menu, data-lang-set, #logout, que les gestionnaires d'origine continuent de servir. */
import { $, item, dg, hex, level, now, KEYS, go, clamp, copy } from "./core.js";
import { hash } from "./engine/monde.js";

const TABS = [
  ["accueil", "campfire", () => t("n2.tab.camp")], ["tableau", "recovery_compass_16", () => t("n2.tab.dashboard")], ["joueurs", "totem_of_undying", () => t("page.joueurs")],
  ["console", "writable_book", () => t("page.console")], ["perf", "spyglass", () => t("page.perf")], ["reglages", "comparator", () => t("tab.reglages")],
  ["modules", "chest_minecart", () => t("page.modules")], ["integrations", "nether_star", () => t("page.integrations")],
];

export function nav(active) {
  const m = now(), tab = TAB_OF[active] ?? active;
  return `<header class="ntop n2-scope">
    <a class="nbrand fs-brand" href="#/accueil"><img src="assets/logo.png" alt=""><span>Nyx<b>Core</b></span></a>
    <nav class="tabs">${TABS.filter(([k]) => ACC.pageOpen(k)).map(([k, i, label]) => `<a class="tab ${k === tab ? "on" : ""}" href="#/${k}" data-k="${k}"><i style="--i:url('${new URL(item(i), location.href).href}')"></i><span>${label()}</span></a>`).join("")}</nav>
    <div class="top-r">
      <div class="plate tps-p ${level(m.tps)}" id="n2-tps">${hex(dg("t-health"), "sm")}<b id="hub-tps-v">${m.tps.toFixed(1)}</b><span>TPS</span></div>
      <div class="plate pl-p">${hex(dg("gemme-bleue"), "sm")}<b id="hub-players">${m.online}</b><span>/${m.max}</span></div>
      <div class="n2-me-wrap">
        <button class="plate nme" id="fs-me">${meHead("head-32")}<div><b>${esc(api.me.name)}</b><em>${t(isAdmin() ? "role.admin" : "role.staff")}</em></div></button>
        <div class="fr menu" id="fs-menu" hidden>
          ${ACC.pageOpen("journal") ? `<a href="#/journal" class="${active === "journal" ? "on" : ""}"><img src="${item("book")}" alt="">${t("page.journal")}</a>` : ""}
          <a href="#/acces" class="${active === "acces" ? "on" : ""}"><img src="${item("trial_key")}" alt="">${t("page.acces")}</a><hr>
          <div class="lang">${Object.entries(LANGS).map(([id, name]) => `<button data-lang-set="${id}" lang="${id}" class="${lang() === id ? "on" : ""}">${name}</button>`).join("")}</div>
          ${api.mode === "live" ? `<hr><button id="logout"><img src="${item("barrier")}" alt="">${t("menu.logout")}</button>` : ""}
        </div>
      </div>
    </div></header>`;
}

/** La plaque du TPS change de couleur avec la santé du serveur (les chiffres sont écrits par draw()). */
export function shellTick() {
  const p = document.getElementById("n2-tps");
  if (p) p.className = `plate tps-p ${level()}`;
}

/* ------------------------------------------------------------------ rideau de blocs -- */
let lastClick = null;
export const curtain = (() => {
  let cv = null, raf = 0, origin = { x: 0, y: 0 };
  const el = () => { if (!cv) { cv = document.createElement("canvas"); cv.id = "n2-curtain"; cv.className = "n2-scope"; document.body.appendChild(cv); } return cv; };
  const size = () => { const c = el(); c.width = innerWidth; c.height = innerHeight; return c; };
  const tone = (e) => { const k = Math.pow(e, .55); return `rgb(${228 - 217 * k | 0},${142 - 132 * k | 0},${240 - 227 * k | 0})`; };
  /** "in" : couvre l'écran depuis le clic ; "out" : le découvre. */
  const run = (mode) => Promise.race([new Promise((done) => {
    const c0 = size(), g = c0.getContext("2d"); cancelAnimationFrame(raf);
    const { x: ox, y: oy } = origin, W = c0.width, H = c0.height, c = Math.max(44, Math.ceil(W / 28)), cols = Math.ceil(W / c), rows = Math.ceil(H / c);
    const far = Math.hypot(Math.max(ox, W - ox), Math.max(oy, H - oy)), spread = mode === "in" ? .2 : .32, each = .2, t0 = performance.now();
    const draw = (at) => {
      const s0 = (at - t0) / 1000; g.clearRect(0, 0, W, H); let busy = false;
      for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
        const x = k * c + c / 2, y = r * c + c / 2, p = clamp((s0 - Math.hypot(x - ox, y - oy) / far * spread) / each);
        if (p < 1) busy = true;
        const s = mode === "in" ? p : 1 - p; if (s <= 0) continue;
        const e = s * s * (3 - 2 * s), sz = Math.ceil(c * e) + (e >= 1 ? 1 : 0);
        g.fillStyle = e > .97 ? "#0b0a0d" : tone(e); g.fillRect(Math.round(x - sz / 2), Math.round(y - sz / 2), sz, sz);
      }
      if (busy) raf = requestAnimationFrame(draw); else { if (mode === "out") g.clearRect(0, 0, W, H); done(); }
    };
    raf = requestAnimationFrame(draw);
  }), new Promise((ok) => setTimeout(ok, 900))]).then(() => { if (mode === "out") { cancelAnimationFrame(raf); el().getContext("2d").clearRect(0, 0, innerWidth, innerHeight); el().width = 0; } });
  return {
    cover() { origin = lastClick && performance.now() - lastClick.t < 600 ? lastClick : { x: innerWidth / 2, y: 42 }; return run("in"); },
    uncover: () => run("out"),
  };
})();

/* ------------------------------------------------------------------ intro (une fois par session du navigateur) -- */
export function intro() {
  let seen = false;
  try { seen = sessionStorage.getItem("nyxcore:n2-intro") === "1"; sessionStorage.setItem("nyxcore:n2-intro", "1"); } catch { seen = true; }
  const q = new URLSearchParams(location.search);
  if (seen || q.has("capture") || q.get("intro") === "0") return;
  const el = document.createElement("div"); el.className = "intro n2-scope";
  const glyphs = "abcdefgh".split("").map((c, i) => { const a = i / 8 * Math.PI * 2; return `<img src="assets/mc/particle/sga_${c}.png" alt="" style="left:${Math.cos(a) * 84}px;top:${Math.sin(a) * 84}px;animation-delay:${.3 + i * .07}s">`; }).join("");
  el.innerHTML = `<div class="intro-in"><div class="intro-logo"><img src="assets/logo.png" alt=""><div class="norbit">${glyphs}</div></div><div class="intro-name">Nyx<b>Core</b></div><div class="vial"><i></i></div></div>`;
  document.body.appendChild(el);
  let done = false;
  const end = () => { if (done) return; done = true; el.classList.add("out"); el.style.transition = "opacity .35s"; el.style.opacity = "0"; setTimeout(() => el.remove(), 380); };
  el.onclick = end; setTimeout(end, 1900);
}

/* ------------------------------------------------------------------ mise en place, une seule fois -- */
export function installShell() {
  const sky = document.createElement("div"); sky.className = "sky n2-scope"; sky.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 120; i++) { const s = document.createElement("i"); if (hash(i, 7) > .86) s.className = "big"; s.style.cssText = `left:${hash(i, 1) * 100}%;top:${hash(i, 2) * 100}%;--d:${2.5 + hash(i, 3) * 5}s;--o:${-hash(i, 4) * 6}s`; sky.append(s); }
  document.body.prepend(sky);
  addEventListener("pointerdown", (e) => { lastClick = { x: e.clientX, y: e.clientY, t: performance.now() }; }, true);
  addEventListener("click", (e) => {
    lastClick = { x: e.clientX, y: e.clientY, t: performance.now() };
    const cp = e.target.closest?.("[data-n2-copy]"), h = e.target.closest?.(".hint[data-key]");
    if (cp) copy(cp.dataset.n2Copy).then(() => toast(t("n2.copied")));
    if (h) (h.dataset.key === "n" ? nyxie : KEYS[h.dataset.key])?.();
  }, true);
  addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    // jamais pendant la saisie, ni quand une fenêtre, un tiroir ou Nyxie a le clavier
    if (e.target.closest?.("input, textarea, select, [contenteditable], #nx-modal, #nyx-assistant-root") || document.getElementById("nx-modal")) return;
    const fn = e.key.toLowerCase() === "n" ? nyxie : KEYS[e.key] || KEYS[e.key.toLowerCase()];
    if (fn) { e.preventDefault(); lastClick = null; fn(); }
  }, true);
}
const nyxie = () => document.getElementById("nyx-assistant-fab")?.click();
Object.assign(I18N.en, { "n2.copied": "Copied." }); Object.assign(I18N.fr, { "n2.copied": "Copié." });
Object.assign(I18N.es, { "n2.copied": "Copiado." }); Object.assign(I18N.de, { "n2.copied": "Kopiert." });
