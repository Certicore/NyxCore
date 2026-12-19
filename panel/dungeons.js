/* NyxCore — effets du thème « Donjons » (dungeons.css). Rien ne tourne quand le thème n'est pas choisi.
   - Intro (une fois par session du navigateur) : le logo arrive, les glyphes de la table d'enchantement tournent autour,
     la fiole d'éther se remplit, puis l'écran s'ouvre en blocs. Un clic la passe.
   - Rideau de blocs à chaque changement de page : une vague de carrés part de l'onglet cliqué et s'efface.
   - Glyphes d'enchantement qui montent et lueurs d'éther qui dérivent derrière les cartes ; fond qui suit la souris.
   - Cartes de la page qui arrivent en cascade.
   Animations : coupées si le système en demande moins, sauf menu du profil > Animations « on » (comme le reste du panneau). */
(() => {
  const root = document.documentElement;
  const ON = () => root.dataset.skin === "dungeons";
  const GLYPHS = "abcdefghijklmnopqrstuvwxyz".split("").map((c) => { const i = new Image(); i.src = `assets/mc/particle/sga_${c}.png`; return i; });
  let origin = null; // point de départ de la vague (dernier clic sur un onglet)
  let lastPage = null;

  /* ---------------------------------------------------------------- rideau de blocs */
  function curtain(fromX, fromY, opts = {}) {
    const c = document.createElement("canvas"); c.className = "dg-curtain";
    const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    c.width = W * dpr; c.height = H * dpr; document.body.appendChild(c);
    const g = c.getContext("2d"); g.scale(dpr, dpr);
    const S = Math.ceil(Math.max(W, H) / 30), cols = Math.ceil(W / S), rows = Math.ceil(H / S);
    const maxD = Math.hypot(Math.max(fromX, W - fromX), Math.max(fromY, H - fromY));
    const shade = [];
    for (let i = 0; i < cols * rows; i++) shade.push(8 + Math.floor(Math.random() * 9));
    const T = opts.duration || 620, spread = opts.spread || 360, t0 = performance.now();
    (function frame(now) {
      const t = now - t0;
      g.clearRect(0, 0, W, H);
      let alive = false;
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const cx = x * S + S / 2, cy = y * S + S / 2;
        const d = Math.hypot(cx - fromX, cy - fromY) / maxD;      // 0 près du clic, 1 au plus loin
        const k = Math.min(1, Math.max(0, (t - d * spread) / (T - spread))); // 0 = bloc plein, 1 = parti
        if (k >= 1) continue;
        alive = true;
        const e = 1 - Math.pow(k, 2), s = S * e;
        const v = shade[y * cols + x];
        g.fillStyle = `rgb(${v + 3},${v},${v + 6})`;
        g.fillRect(cx - s / 2, cy - s / 2, s + .5, s + .5);
        if (k > .02 && k < .6) { // liseré d'éther sur le front de la vague
          g.fillStyle = `rgba(228,142,240,${(.6 - k) * .55})`;
          g.fillRect(cx - s / 2, cy - s / 2, s, 2);
        }
      }
      if (alive && t < T + spread + 100) requestAnimationFrame(frame); else c.remove();
    })(t0);
  }

  /* ---------------------------------------------------------------- intro */
  function intro() {
    let seen = false;
    try { seen = sessionStorage.getItem("nyxcore:dg-intro") === "1"; sessionStorage.setItem("nyxcore:dg-intro", "1"); } catch { seen = true; }
    if (seen || new URLSearchParams(location.search).has("capture")) return;
    const el = document.createElement("div"); el.className = "dg-intro";
    const ring = [...Array(12)].map((_, i) => {
      const a = (i / 12) * Math.PI * 2, r = 96;
      return `<img src="assets/mc/particle/sga_${"nyxcoreabdfg"[i]}.png" alt="" style="left:${Math.cos(a) * r}px;top:${Math.sin(a) * r}px;animation-delay:${200 + i * 50}ms">`;
    }).join("");
    el.innerHTML = `<div class="dg-intro-in">
      <div class="dg-intro-logo"><div class="dg-orbit">${ring}</div><img src="assets/logo.png" alt=""></div>
      <div class="dg-intro-name">Nyx<b>Core</b></div>
      <div class="dg-vial"><i></i></div></div>`;
    document.body.appendChild(el);
    let done = false;
    const end = () => {
      if (done) return; done = true;
      curtain(innerWidth / 2, innerHeight / 2, { duration: 900, spread: 520 });
      el.classList.add("out"); setTimeout(() => el.remove(), 400);
    };
    el.addEventListener("click", end);
    setTimeout(end, 1900);
  }

  /* ---------------------------------------------------------------- glyphes et lueurs */
  const fx = document.createElement("canvas"); fx.className = "dg-fx";
  const P = [];
  let fxRun = false;
  function spawn(initial) {
    const glyph = Math.random() < .55;
    return {
      glyph, img: GLYPHS[Math.floor(Math.random() * GLYPHS.length)],
      x: Math.random() * innerWidth, y: initial ? Math.random() * innerHeight : innerHeight + 20,
      vy: -(glyph ? 10 + Math.random() * 16 : 6 + Math.random() * 10), sway: Math.random() * Math.PI * 2,
      size: glyph ? (Math.random() < .3 ? 24 : 16) : 2 + Math.floor(Math.random() * 2) * 2,
      a: 0, life: 0, max: 9 + Math.random() * 9,
    };
  }
  function fxLoop() {
    if (!fxRun) return;
    const now = performance.now(), dt = Math.min(.05, (now - (fxLoop.t || now)) / 1000); fxLoop.t = now;
    const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    if (fx.width !== W * dpr || fx.height !== H * dpr) { fx.width = W * dpr; fx.height = H * dpr; }
    const g = fx.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, W, H);
    while (P.length < Math.round(W * H / 52000)) P.push(spawn(true));
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.life += dt; p.y += p.vy * dt; p.sway += dt * .8;
      const x = p.x + Math.sin(p.sway) * 14;
      const fade = Math.min(1, p.life / 2) * Math.min(1, (p.max - p.life) / 2);
      if (p.life > p.max || p.y < -30) { P[i] = spawn(false); continue; }
      if (p.glyph) {
        if (!p.img.complete) continue;
        g.globalAlpha = .22 * fade;
        g.drawImage(p.img, Math.round(x), Math.round(p.y), p.size, p.size);
      } else {
        g.globalAlpha = .55 * fade;
        g.fillStyle = "#e48ef0"; g.shadowColor = "#e48ef0"; g.shadowBlur = 8;
        g.fillRect(Math.round(x), Math.round(p.y), p.size, p.size);
        g.shadowBlur = 0;
      }
    }
    g.globalAlpha = 1;
    requestAnimationFrame(fxLoop);
  }
  function fxPlace() {
    const page = document.querySelector(".fs-page");
    if (!ON() || !page) { fxRun = false; fx.remove(); return; }
    if (fx.parentNode !== page) { const bg = page.querySelector(":scope > .fs-bg"); if (bg) bg.after(fx); else page.prepend(fx); } // juste après la photo de fond
    if (!fxRun) { fxRun = true; fxLoop.t = 0; requestAnimationFrame(fxLoop); }
  }

  /* ---------------------------------------------------------------- arrivée d'une page */
  function enter() {
    const content = document.querySelector(".fs-content");
    if (!content) return;
    let i = 0;
    content.querySelectorAll(":scope > *, :scope > .grid > *, :scope > section > .card").forEach((el) => el.style.setProperty("--dg-i", i++ < 12 ? i : 12));
    root.classList.add("dg-enter");
    clearTimeout(enter.t); enter.t = setTimeout(() => root.classList.remove("dg-enter"), 1700);
  }

  /* ---------------------------------------------------------------- branchements */
  document.addEventListener("click", (e) => {
    const a = e.target.closest(".fs-tabs a, .fs-brand, a[href^='#/']");
    if (a) { const r = a.getBoundingClientRect(); origin = [r.left + r.width / 2, r.top + r.height / 2]; }
  }, true);

  function onView() {
    if (!ON()) { fxPlace(); return; }
    const page = (location.hash.replace(/^#\//, "") || "accueil").split("/")[0];
    fxPlace();
    if (page !== lastPage) {
      if (lastPage !== null) { const [x, y] = origin || [innerWidth / 2, 48]; curtain(x, y); }
      lastPage = page; origin = null;
      enter();
    }
  }
  new MutationObserver(onView).observe(document.getElementById("view") || document.body, { childList: true });
  onView(); // la première page a pu être dessinée avant ce script

  // fond en profondeur : la photo glisse un peu à l'opposé de la souris
  let raf = 0;
  addEventListener("pointermove", (e) => {
    if (!ON() || raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      root.style.setProperty("--dg-px", `${(.5 - e.clientX / innerWidth) * 26}px`);
      root.style.setProperty("--dg-py", `${(.5 - e.clientY / innerHeight) * 18}px`);
    });
  }, { passive: true });

  /** relance le rideau d'arrivée (gardé pour la console du navigateur ; plus de changement de thème) */
  window.nyxDungeons = {
    activated() { lastPage = null; onView(); curtain(innerWidth - 120, 48, { duration: 800, spread: 480 }); },
  };

  if (ON()) {
    if (document.readyState === "loading") addEventListener("DOMContentLoaded", intro); else intro();
  }
})();
