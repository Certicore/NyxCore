/* NyxCore — Nyx Assistant, version DÉMO.
   Aucune IA : tout ce que dit l'assistant est écrit ici (salutation, conseils par page, diagnostic qui lit les vraies
   valeurs de `api` quand elles existent, réponses à quelques mots-clés).
   La mascotte, Nyxie, est un esprit-fiole en pixel art dessiné en code (aucune image). Elle vit dans la conversation :
   assise à côté de son dernier message, elle parle pendant que le texte s'écrit, suit la souris du regard, réagit au
   survol et au clic, s'endort quand on ne bouge plus.
   Se monte seul, n'utilise que des ids/classes #nyx-assistant-* / .na-*, ne modifie rien du panneau et lit `api`
   sans jamais y écrire. Brancher : assistant/assistant.css dans le <head>, assistant/assistant.js en dernier script.
   Langues (2026-11-02) : tous ses textes sont dans i18n/en.js et i18n/fr.js du panneau (clés nyx.*), lus par t() de
   i18n.js ; elle comprend les mots-clés anglais et français quelle que soit la langue, et répond dans celle du panneau.
   1.1 : Nyxie agit. assistant/actions.js reconnaît une demande (« donne 16 diamants à Lunaria »), vérifie tout, et
   chat.proposal() la montre sur une carte : l'action ne part qu'après un clic sur Valider, par les routes du panneau. */
(() => {
  "use strict";
  if (document.getElementById("nyx-assistant-root")) return;

  /* ------------------------------------------------------------------ chemins, outils -- */
  const SRC = (document.currentScript && document.currentScript.src) || "";
  const BASE = SRC ? new URL("./", SRC).href : new URL("assistant/", document.baseURI).href;
  const PANEL = new URL("../", BASE).href;
  const PIC = (p) => PANEL + "assets/" + p;  // icônes pixel et textures vanilla du panneau

  const store = {
    get(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* stockage bloqué : tant pis */ } },
    sget(k) { try { return window.sessionStorage.getItem(k); } catch (e) { return null; } },
    sset(k, v) { try { window.sessionStorage.setItem(k, v); } catch (e) { /* idem */ } },
  };
  const coarse = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  const PACE = 1.4; // laisse le temps de lire entre deux messages
  const wait = (ms) => new Promise((r) => setTimeout(r, ms * PACE));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const num = (v) => (typeof v === "number" && isFinite(v) ? v : NaN);
  // textes et nombres : i18n.js du panneau (t, tl, fmtNum, lang) ; sans lui (page isolée), les clés et des nombres bruts
  const tr = (k, v) => (typeof t === "function" ? t(k, v) : k);
  const trl = (k) => (typeof tl === "function" ? tl(k) : [k]);
  const nf = (v, d = 1) => (typeof fmtNum === "function" ? fmtNum(v, d) : v.toFixed(d));
  const ni = (v) => (typeof fmtNum === "function" ? fmtNum(v) : String(v));
  const isFr = () => typeof lang === "function" && lang() === "fr";
  /** Virgule décimale (12,5 s) : français, espagnol, allemand. */
  const commaDec = () => typeof lang === "function" && ["fr", "es", "de"].includes(lang());
  const el = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  const mkCanvas = (w, h) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    return [c, g];
  };

  /* --------------------------------------------------------- lecture de l'état du panneau -- */
  /** L'objet `api` de app.js (lecture seule), ou null s'il n'existe pas (encore). */
  function A() {
    try { return typeof api !== "undefined" && api ? api : null; } catch (e) { return null; }
  }
  function myName() {
    const a = A();
    const n = a && a.me && a.me.name;
    return n ? String(n) : "";
  }
  function where() {
    const raw = (location.hash || "").replace(/^#\/?/, "");
    const parts = raw.split("/");
    let page = parts[0] || "accueil";
    let arg = "";
    try { arg = parts[1] ? decodeURIComponent(parts[1]) : ""; } catch (e) { arg = parts[1] || ""; }
    const a = A();
    if (a && a.mode === "login") page = "connexion";
    return { page, arg, key: page + "/" + arg };
  }
  const MOD_NAMES = { gui: "NyxGUI", ranks: "NyxRanks", moderation: "NyxModeration", network: "NyxNetwork",
    npc: "NyxNPC", dungeons: "NyxDungeons", build: "NyxBuild", atlas: "NyxAtlas" };
  /** Les mesures du serveur, telles que le panneau les connaît (NaN quand une valeur manque). */
  function readings() {
    const a = A();
    const st = (a && a.stats) || {};
    const s = (a && a.state) || {};
    const info = (a && a.info) || {};
    const last = (v) => (Array.isArray(v) && v.length ? num(Number(v[v.length - 1])) : NaN);
    let tps = last(s.tps); if (isNaN(tps)) tps = num(st.tps);
    let mspt = last(s.mspt); if (isNaN(mspt)) mspt = num(st.mspt);
    return {
      mode: a ? a.mode : "none",
      tps, mspt,
      memUsed: num(st.memUsed), memMax: num(st.memMax),
      online: num(st.online), maxPlayers: num(st.maxPlayers) || num(info.maxPlayers),
      chunks: num(st.chunks), entities: num(st.entities),
      software: info.software || "", minecraft: info.minecraft || "", server: info.name || "",
    };
  }
  const go = (n) => nf(n / 1073741824, 1);

  /* ------------------------------------------------------------------------- persos -- */
  // ce que Nyxie dit d'elle-même : nyx.hello, nyx.who et nyx.hint dans i18n/en.js et i18n/fr.js

  /* ===================================================================================
     Nyxie, l'esprit-fiole (pixel art dessiné en code)
     Sprite logique 34 × 40 : bouchon, col, fiole d'Erlenmeyer ; le liquide ondule par colonne, des bulles montent,
     le visage (yeux, joues, bouche) est posé sur le liquide et suit la souris. Deux tailles : « mini » dans le bouton
     flottant, et la mascotte de la conversation (halo, ombre, particules).
     =================================================================================== */
  const NW = 34, NH = 40;
  const PAL = {
    o: "#1c0b2e", cork: "#b8763c", corkD: "#8c5226", corkL: "#dc9c5c", corkS: "#6e3c19",
    glass: "#efe5ff", glassD: "#cdbaf0", glassL: "#ffffff", rim: "#fbf6ff", rimD: "#d6c4f4",
    liq: ["#ff9cf6", "#fa86f3", "#ef6ff0", "#e05deb", "#ce4fe7", "#b843e2", "#a138da"],
    liqD: ["#e06fe0", "#d65fdc", "#c64fd8", "#b443d3", "#a13acc", "#8c31c4", "#7a2bb8"],
    liqL: "#ffb8f8", gem: "#ffe0fd", surf: "#ffd0fb", bub: "#fff0fe",
    eye: "#1c0b2e", shine: "#ffffff", blush: "#ff6fc0", tongue: "#ff5f9e",
  };
  const SPARK_COLORS = ["#ffffff", "#f0c6ff", "#ff9cf6", "#c4b5fd", "#67e8f9", "#ff5fd8"];
  function nyxSpan(y) {
    if (y === 1) return [14, 19];
    if (y >= 2 && y <= 4) return [13, 20];
    if (y === 5) return [11, 22];
    if (y >= 6 && y <= 10) return [12, 21];
    if (y >= 11 && y <= 35) { const hw = Math.round(5 + (y - 11) * 11 / 24); return [17 - hw, 16 + hw]; }
    if (y === 36) return [3, 30];
    if (y === 37) return [5, 28];
    return null;
  }
  const inNyx = (x, y) => { const s = nyxSpan(y); return !!s && x >= s[0] && x <= s[1]; };

  function drawOutline(g, w, h, inside) {
    g.fillStyle = PAL.o;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (inside(x, y)) continue;
        if (inside(x - 1, y) || inside(x + 1, y) || inside(x, y - 1) || inside(x, y + 1)) g.fillRect(x, y, 1, 1);
      }
    }
  }
  const SPR = (() => {
    // couche fixe : contour, bouchon, col, verre
    const [base, gb] = mkCanvas(NW, NH);
    drawOutline(gb, NW, NH, inNyx);
    const cork = (x, y, x0, x1) => {
      if ((x === 15 && y === 2) || (x === 18 && y === 3) || (x === 14 && y === 3)) return PAL.corkS;
      if (y === 4 || x === x1) return PAL.corkD;
      if (y === 1 || x === x0) return PAL.corkL;
      return PAL.cork;
    };
    for (let y = 1; y <= 37; y++) {
      const s = nyxSpan(y); if (!s) continue;
      const [x0, x1] = s, w = x1 - x0 + 1;
      for (let x = x0; x <= x1; x++) {
        let c;
        if (y <= 4) c = cork(x, y, x0, x1);
        else if (y === 5) c = (x === x0 || x >= x1 - 2) ? PAL.rimD : PAL.rim;
        else {
          const rel = (x - x0) / Math.max(1, w - 1);
          c = rel > .72 || y === 6 ? PAL.glassD : PAL.glass;
          if ((x === 13 && y >= 7 && y <= 9) || (x === x0 + 2 && y >= 12 && y <= 18)) c = PAL.glassL;
        }
        gb.fillStyle = c; gb.fillRect(x, y, 1, 1);
      }
    }
    // couche liquide (on n'en montre que le bas de chaque colonne, sous la surface)
    const [liq, gl] = mkCanvas(NW, NH);
    const gems = new Set(["6,31", "5,32", "6,32", "7,32", "6,33", "9,35", "26,24", "26,25"]);
    for (let y = 11; y <= 37; y++) {
      const [x0, x1] = nyxSpan(y), w = x1 - x0 + 1;
      for (let x = x0; x <= x1; x++) {
        const k = clamp((y - 19) / 18, 0, 1) * (PAL.liq.length - 1);
        let i = Math.floor(k);
        if ((x + y) % 2 && k - i > .5) i++;
        i = clamp(i, 0, PAL.liq.length - 1);
        const rel = (x - x0) / Math.max(1, w - 1);
        let c = rel > .74 ? PAL.liqD[i] : PAL.liq[i];
        if (x === x0 + 1 && y > 21) c = PAL.liqL;
        if (gems.has(x + "," + y)) c = PAL.gem;
        gl.fillStyle = c; gl.fillRect(x, y, 1, 1);
      }
    }
    const cols = [];
    for (let x = 0; x < NW; x++) {
      let top = -1, bot = -1;
      for (let y = 11; y <= 37; y++) if (inNyx(x, y)) { if (top < 0) top = y; bot = y; }
      cols[x] = top < 0 ? null : [top, bot];
    }
    return { base, liq, cols };
  })();

  // petits motifs pixel (1 = pixel plein)
  const PAT = {
    plus: ["010", "111", "010"],
    dot: ["1"],
    heart: ["11011", "11111", "01110", "00100"],
    z: ["111", "001", "010", "100", "111"],
    ring: ["010", "101", "010"],
  };

  class NyxieView {
    constructor(canvas, mini) {
      this.cv = canvas;
      this.g = canvas.getContext("2d");
      this.mini = mini;
      const [sp, sg] = mkCanvas(NW, NH);
      this.sp = sp; this.sg = sg;
      this.surf = new Array(NW).fill(21);
      this.t = 0;
      this.blinkAt = rnd(1, 3); this.blinkEnd = 0;
      this.lx = 0; this.ly = 0;
      this.mood = "idle"; this.moodUntil = 0;
      this.talking = false; this.busy = false;
      this.h = 0; this.v = 0; this.squash = 0; this.slosh = 0;
      this.parts = [];
      this.sparkAt = 0;
      this.hover = false; this.hoverSince = 0; this.heartAt = 0;
      this.bubbles = Array.from({ length: mini ? 2 : 4 }, () => this.newBubble(true));
      this.rect = null;
      this.layout();
    }
    newBubble(anywhere) {
      const x = Math.round(rnd(6, 27));
      const col = SPR.cols[x];
      const y = anywhere ? rnd(24, col ? col[1] : 34) : (col ? col[1] - rnd(0, 2) : 35);
      return { x, y, v: rnd(2.5, 6), wait: anywhere ? 0 : rnd(.2, 2.5) };
    }
    layout() {
      // taille de mise en page (sans les transformations de l'animation d'ouverture), position à l'écran à part
      this.rect = this.cv.getBoundingClientRect(); this.rectAt = performance.now();
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      this.dpr = dpr;
      const w = Math.max(1, Math.round(this.cv.clientWidth * dpr)), h = Math.max(1, Math.round(this.cv.clientHeight * dpr));
      if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
      // conversation : le canevas dépasse vers le haut, pour les particules
      this.S = this.mini ? Math.max(1, Math.floor(h * .92 / NH)) : Math.max(2, Math.floor(h * .66 / NH));
      this.cx = Math.round(w / 2);
      this.base = Math.round(this.mini ? (h + NH * this.S) / 2 : h - 7 * dpr);
    }
    setMood(m, sec, then = "idle") { this.mood = m; this.moodUntil = sec ? this.t + sec : 0; this.moodThen = then; }
    poke() {
      if (this.h <= .5) this.v = rnd(230, 280);
      this.slosh = Math.min(1.6, this.slosh + .9);
      this.setMood("surprised", .35, "happy");
      this.burst(16);
    }
    burst(n, kind = "dot") {
      const S = this.S, cx = this.cx, top = this.base - NH * S * .55;
      for (let i = 0; i < n; i++) {
        const a = rnd(-Math.PI, 0), sp = rnd(120, 300) * this.dpr;
        this.parts.push({ kind, x: cx + rnd(-6, 6) * S, y: top, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60 * this.dpr,
          g: 520 * this.dpr, life: 0, max: rnd(.6, 1.1), c: pick(SPARK_COLORS), u: S });
      }
    }
    emit(kind, x, y, opts = {}) {
      this.parts.push(Object.assign({ kind, x, y, vx: rnd(-10, 10) * this.dpr, vy: -rnd(25, 45) * this.dpr, g: 0, life: 0, max: rnd(1.4, 2.2), c: pick(SPARK_COLORS), u: Math.max(1, Math.round(this.S * .75)) }, opts));
    }
    /** Où regarder : vers le pointeur (coordonnées écran). */
    lookTarget() {
      if (performance.now() - (this.rectAt || 0) > 600) { this.rect = this.cv.getBoundingClientRect(); this.rectAt = performance.now(); }
      const r = this.rect; if (!r || !r.width) return [0, 0];
      const fx = this.mini ? r.left + r.width / 2 : r.left + (this.cx / this.dpr);
      const fy = this.mini ? r.top + r.height * .6 : r.top + (this.base - NH * this.S * .35) / this.dpr;
      if (this.busy) return [-.2, 1];
      const dx = PTR.x - fx, dy = PTR.y - fy;
      if (!isFinite(dx) || !isFinite(dy)) return [0, 0];
      return [clamp(dx / 140, -1, 1), clamp(dy / 140, -1, 1)];
    }
    frame(t, dt) {
      this.t = t;
      const S = this.S, g = this.g, W = this.cv.width, H = this.cv.height;
      if (this.moodUntil && t > this.moodUntil) { this.mood = this.moodThen || "idle"; this.moodUntil = 0; if (this.mood === "happy") this.moodUntil = t + 1.2; this.moodThen = "idle"; }
      // sommeil après un long moment sans bouger la souris
      const idleFor = (performance.now() - PTR.t) / 1000;
      const sleepy = !this.mini && !this.talking && !this.busy && !this.hover && idleFor > 40;
      if (sleepy && this.mood !== "sleep") this.setMood("sleep");
      if (!sleepy && this.mood === "sleep") { this.setMood("surprised", .4, "happy"); if (!this.mini) quip(pick(trl("nyx.quip.wake"))); }
      // état lisible par le CSS (thème Donjons : la fiole du pack remplace le dessin et suit ces états)
      if (!this.mini) {
        const box = this.cv.parentElement, st = (this.mood === "idle" && this.hover ? "happy" : this.mood) + (this.talking ? " talk" : "");
        if (box && box.dataset.state !== st) box.dataset.state = st;
      }
      // clignement
      if (t > this.blinkAt) { this.blinkEnd = t + .12; this.blinkAt = t + (Math.random() < .2 ? .3 : rnd(2.2, 5.5)); }
      const blink = t < this.blinkEnd;
      // regard
      const [tx, ty] = this.lookTarget();
      const k = 1 - Math.exp(-dt * 10);
      this.lx += (tx - this.lx) * k; this.ly += (ty - this.ly) * k;
      const fx = this.lx > .4 ? 1 : this.lx < -.4 ? -1 : 0;
      const fy = this.ly > .55 ? 1 : this.ly < -.6 ? -1 : 0;
      // saut et rebond
      if (this.h > 0 || this.v > 0) {
        this.v -= 1500 * dt; this.h += this.v * dt;
        if (this.h <= 0) { this.h = 0; if (this.v < -80) { this.squash = Math.min(1, -this.v / 520); this.slosh = Math.min(1.6, this.slosh + .5); } this.v = 0; }
      }
      this.squash *= Math.exp(-dt * 14);
      this.slosh *= Math.exp(-dt * 2.2);

      /* ---- sprite logique ---- */
      const sg = this.sg;
      sg.clearRect(0, 0, NW, NH);
      sg.drawImage(SPR.base, 0, 0);
      const amp = .55 + this.slosh * 1.6;
      const tilt = this.slosh * Math.sin(t * 7) * 2.2;
      for (let x = 0; x < NW; x++) {
        const col = SPR.cols[x]; if (!col) continue;
        let sy = Math.round(21 + Math.sin(t * 2.6 + x * .6) * amp + tilt * (x - 16.5) / 16);
        sy = clamp(sy, 19, 23); sy = Math.max(sy, col[0]);
        this.surf[x] = sy;
        if (sy > col[1]) continue;
        sg.drawImage(SPR.liq, x, sy, 1, col[1] - sy + 1, x, sy, 1, col[1] - sy + 1);
        sg.fillStyle = PAL.surf; sg.fillRect(x, sy, 1, 1);
      }
      // bulles dans le liquide
      sg.fillStyle = PAL.bub;
      for (const b of this.bubbles) {
        if (b.wait > 0) { b.wait -= dt; continue; }
        b.y -= b.v * dt * (this.mood === "happy" ? 1.8 : 1);
        if (b.y <= this.surf[b.x] + 1) Object.assign(b, this.newBubble(false));
        else sg.fillRect(b.x, Math.round(b.y), 1, 1);
      }
      // visage
      this.drawFace(sg, fx, fy, blink, t);

      /* ---- composition à l'écran ---- */
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, H);
      g.imageSmoothingEnabled = false;
      const dpr = this.dpr, cx = this.cx, base = this.base;
      const sleep = this.mood === "sleep";
      const bob = this.mini ? Math.sin(t * 2.2) * 1.2 * dpr : (sleep ? Math.sin(t * 1.1) * 1.5 : Math.sin(t * 1.9) * 2.4) * dpr + 3 * dpr;
      const talkBob = this.talking ? Math.abs(Math.sin(t * 9)) * 1.6 * dpr : 0;
      const lift = Math.round(bob + talkBob + this.h * dpr);
      const sw = NW * S, sh = NH * S;
      if (!this.mini) {
        // halo
        const gy = base - lift - sh * .45;
        const rad = sh * .78;
        const grd = g.createRadialGradient(cx, gy, 0, cx, gy, rad);
        const pulse = .26 + Math.sin(t * 2.1) * .06 + (this.talking ? .08 : 0);
        grd.addColorStop(0, `rgba(221,108,242,${pulse})`);
        grd.addColorStop(.55, "rgba(168,85,247,.10)");
        grd.addColorStop(1, "rgba(168,85,247,0)");
        g.fillStyle = grd; g.fillRect(cx - rad, gy - rad, rad * 2, rad * 2);
        // ombre au sol (ellipse en pixels), plus petite quand la fiole s'élève
        const sc = clamp(1 - (lift / dpr) / 70, .45, 1);
        const sw2 = Math.round(sw * .62 * sc / S) * S;
        g.fillStyle = "rgba(8,2,16,.55)";
        g.fillRect(cx - sw2 / 2 + S * 2, base - S, sw2 - S * 4, S);
        g.fillRect(cx - sw2 / 2, base, sw2, S);
        g.fillRect(cx - sw2 / 2 + S * 2, base + S, sw2 - S * 4, S);
      }
      // Nyxie
      const sq = this.squash;
      const dw = Math.round(sw * (1 + sq * .14)), dh = Math.round(sh * (1 - sq * .14));
      g.drawImage(this.sp, Math.round(cx - dw / 2), Math.round(base - lift - dh), dw, dh);
      this.box = { x: (cx - dw / 2) / dpr, y: (base - lift - dh) / dpr, w: dw / dpr, h: dh / dpr };
      if (this.mini) return;

      /* ---- particules ---- */
      if (t > this.sparkAt) {
        this.sparkAt = t + (this.talking ? .18 : .42);
        this.emit(Math.random() < .7 ? "plus" : "dot", cx + rnd(-sw * .55, sw * .55), base - lift - rnd(sh * .2, sh * .9));
      }
      if (sleep && t > (this.zAt || 0)) { this.zAt = t + 1.3; this.emit("z", cx + sw * .22, base - lift - sh * .95, { c: "#d8c7ff", vx: 14 * dpr, max: 2.4 }); }
      if (this.hover && t - this.hoverSince > 1.1 && t > this.heartAt) { this.heartAt = t + .5; this.emit("heart", cx + rnd(-sw * .3, sw * .3), base - lift - sh * .9, { c: "#ff6fc0", max: 1.6 }); }
      if (this.mood === "happy" && Math.random() < dt * 2.5) this.emit("ring", cx + rnd(-2, 2) * S, base - lift - sh + S * 2, { c: "#f6e9ff", vy: -rnd(40, 70) * dpr, max: 1.2 });
      for (let i = this.parts.length - 1; i >= 0; i--) {
        const p = this.parts[i];
        p.life += dt;
        if (p.life >= p.max) { this.parts.splice(i, 1); continue; }
        p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.kind === "plus" || p.kind === "z" || p.kind === "heart") p.vx += Math.sin(t * 3 + i) * 6 * dpr * dt;
        const a = 1 - p.life / p.max;
        g.globalAlpha = Math.min(1, a * 1.6);
        g.fillStyle = p.c;
        const pat = PAT[p.kind] || PAT.dot, u = p.u;
        const ox = Math.round(p.x / u) * u - Math.floor(pat[0].length / 2) * u, oy = Math.round(p.y / u) * u;
        for (let r = 0; r < pat.length; r++) for (let c = 0; c < pat[r].length; c++) if (pat[r][c] === "1") g.fillRect(ox + c * u, oy + r * u, u, u);
      }
      g.globalAlpha = 1;
    }
    drawFace(sg, fx, fy, blink, t) {
      const ex1 = 11 + fx, ex2 = 20 + fx, ey = 25 + fy;
      const mood = this.mood === "idle" && this.hover ? "happy" : this.mood;
      sg.fillStyle = PAL.eye;
      const shut = (ex) => sg.fillRect(ex, ey + 2, 3, 1);
      if (mood === "sleep") { shut(ex1); shut(ex2); }
      else if (mood === "happy" && !this.talking) {
        for (const ex of [ex1, ex2]) { sg.fillRect(ex, ey + 2, 1, 1); sg.fillRect(ex + 1, ey + 1, 1, 1); sg.fillRect(ex + 2, ey + 2, 1, 1); }
      } else if (blink) { shut(ex1); shut(ex2); }
      else {
        const big = mood === "surprised";
        for (const ex of [ex1, ex2]) {
          sg.fillStyle = PAL.eye; sg.fillRect(ex, ey - (big ? 1 : 0), 3, big ? 5 : 4);
          sg.fillStyle = PAL.shine; sg.fillRect(ex + (fx > 0 ? 1 : 0), ey - (big ? 1 : 0), 1, 1);
          if (big) sg.fillRect(ex + 2, ey + 2, 1, 1);
        }
      }
      // joues
      sg.fillStyle = PAL.blush;
      sg.fillRect(8 + fx, 29 + fy, 2, 1); sg.fillRect(24 + fx, 29 + fy, 2, 1);
      // bouche
      const mx = 15 + fx, my = 30 + fy;
      sg.fillStyle = PAL.eye;
      if (this.talking) {
        const f = Math.floor(t * 11) % 3;
        if (f === 0) { sg.fillRect(mx, my, 4, 2); sg.fillStyle = PAL.tongue; sg.fillRect(mx + 1, my + 1, 2, 1); }
        else if (f === 1) { sg.fillRect(mx, my, 4, 1); sg.fillRect(mx + 1, my + 1, 2, 1); }
        else { sg.fillRect(mx + 1, my, 2, 2); }
      } else if (mood === "surprised") { sg.fillRect(mx + 1, my, 2, 2); }
      else if (mood === "sleep") { sg.fillRect(mx + 1, my + 1, 2, 1); }
      else { sg.fillRect(mx, my, 1, 1); sg.fillRect(mx + 1, my + 1, 2, 1); sg.fillRect(mx + 3, my, 1, 1); }
    }
    hit(clientX, clientY) {
      const r = this.rect, b = this.box; if (!r || !b) return false;
      const x = clientX - r.left, y = clientY - r.top;
      return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    }
  }

  /* ===================================================================================
     Interface
     =================================================================================== */
  const ICON = {
    close: '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    send: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h10M8 3.5L12.5 8 8 12.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square"/></svg>',
    ok: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="rgba(74,222,128,.16)" stroke="#4ade80" stroke-width="1.5"/><path d="M7 12.5l3.3 3.3L17 9" fill="none" stroke="#bbf7d0" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    warn: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="rgba(251,191,36,.16)" stroke="#fbbf24" stroke-width="1.5"/><path d="M12 6.5v7M12 17v.4" fill="none" stroke="#fde68a" stroke-width="2.6" stroke-linecap="round"/></svg>',
    bad: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="rgba(248,113,113,.16)" stroke="#f87171" stroke-width="1.5"/><path d="M8 8l8 8M16 8l-8 8" fill="none" stroke="#fecaca" stroke-width="2.4" stroke-linecap="round"/></svg>',
    info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="rgba(96,165,250,.16)" stroke="#60a5fa" stroke-width="1.5"/><path d="M12 11v6.2M12 7v.4" fill="none" stroke="#bfdbfe" stroke-width="2.6" stroke-linecap="round"/></svg>',
  };
  const ui = {};
  let isOpen = false, mini = null, nyx = null;

  function build() {
    const root = el("div", "na-root");
    root.id = "nyx-assistant-root";
    root.innerHTML = `
      <div class="na-hint" id="nyx-assistant-hint" aria-hidden="true"></div>
      <section class="na-panel" id="nyx-assistant-panel" role="dialog" aria-modal="false" aria-labelledby="nyx-assistant-title" hidden>
        <header class="na-head">
          <span class="na-avatar"><img src="${PIC("logo.png")}" alt=""><img class="na-skin-icon na-px" src="${PIC("dungeons/nyxie-fiole.png")}" alt=""></span>
          <div class="na-id">
            <div class="na-title"><strong id="nyx-assistant-title">Nyx Assistant</strong><span class="na-tag"></span></div>
            <div class="na-sub"><i class="na-dot"></i><span></span></div>
          </div>
          <button type="button" class="na-close">${ICON.close}</button>
        </header>
        <div class="na-thread" id="nyx-assistant-thread"></div>
        <div class="na-sr" aria-live="polite"></div>
        <div class="na-chips" role="group"></div>
        <form class="na-form" autocomplete="off">
          <input class="na-input" id="nyx-assistant-input" type="text" maxlength="200">
          <button type="submit" class="na-send">${ICON.send}</button>
        </form>
      </section>
      <button type="button" class="na-fab" id="nyx-assistant-fab" aria-expanded="false" aria-controls="nyx-assistant-panel">
        <span class="na-fab-core">
          <canvas class="na-fab-mascot na-px" aria-hidden="true"></canvas>
          <img class="na-skin-icon na-px" src="${PIC("dungeons/nyxie-fiole.png")}" alt="" aria-hidden="true">
          <span class="na-fab-x">${ICON.close}</span>
        </span>
        <span class="na-fab-badge"></span>
      </button>`;
    document.body.appendChild(root);
    const $ = (s) => root.querySelector(s);
    // Nyxie, posée dans la conversation à côté de son dernier message (voir seat)
    const seatBox = el("div", "na-nyx", `<img class="na-skin-icon na-px" src="${PIC("dungeons/nyxie-fiole.png")}" alt="" aria-hidden="true"><canvas class="na-px" role="img"></canvas><div class="na-quip" aria-hidden="true"></div>`);
    Object.assign(ui, {
      root, panel: $(".na-panel"), fab: $(".na-fab"), hint: $(".na-hint"), head: $(".na-head"),
      thread: $(".na-thread"), sr: $(".na-sr"), chips: $(".na-chips"), form: $(".na-form"), input: $(".na-input"),
      close: $(".na-close"), fabCv: $(".na-fab-mascot"),
      nyxBox: seatBox, cvA: seatBox.querySelector("canvas"), quip: seatBox.querySelector(".na-quip"),
    });
    mini = new NyxieView(ui.fabCv, true);
    nyx = new NyxieView(ui.cvA, false);
    scrollChips(ui.chips);
    setPage();
    texts(); // textes fixes dans la langue du panneau

    ui.fab.addEventListener("click", () => (isOpen ? close() : open()));
    ui.fab.addEventListener("pointerenter", () => { mini.hover = true; mini.setMood("happy"); });
    ui.fab.addEventListener("pointerleave", () => { mini.hover = false; mini.setMood("idle"); });
    ui.close.addEventListener("click", () => close());
    ui.form.addEventListener("submit", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const text = ui.input.value.trim();
      if (!text) return;
      ui.input.value = "";
      chat.user(text);
      chat.answer(text);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && isOpen && ui.root.contains(document.activeElement)) { close(); ui.fab.focus(); }
    });
    // Nyxie réagit au survol et au clic
    ui.cvA.addEventListener("pointermove", (e) => {
      const h = nyx.hit(e.clientX, e.clientY);
      if (h && !nyx.hover) { nyx.hover = true; nyx.hoverSince = nyx.t; if (!chat.talking) quip(pick(trl("nyx.quip.hover"))); }
      if (!h && nyx.hover) nyx.hover = false;
      ui.cvA.style.cursor = h ? "pointer" : "default";
    });
    ui.cvA.addEventListener("pointerleave", () => { nyx.hover = false; });
    let pokes = 0, pokeT = 0;
    ui.cvA.addEventListener("click", (e) => {
      if (!nyx.hit(e.clientX, e.clientY)) return;
      const now = performance.now();
      pokes = now - pokeT < 1400 ? pokes + 1 : 1; pokeT = now;
      nyx.poke();
      if (pokes >= 5) { quip(tr("nyx.quip.stop")); nyx.burst(30); pokes = 0; }
      else quip(pick(trl("nyx.quip.poke")));
    });

    const ro = window.ResizeObserver ? new ResizeObserver(() => relayout()) : null;
    if (ro) { ro.observe(ui.cvA); ro.observe(ui.fabCv); }
    window.addEventListener("resize", relayout, { passive: true });
    window.addEventListener("hashchange", onRoute);
    // le panneau change de langue (menu du profil > Language) : textes fixes et suggestions suivent ;
    // les messages déjà dans la conversation restent tels quels
    document.addEventListener("nyxcore:lang", () => { texts(); renderChips(); });
    renderChips();
    kick();
    // petite bulle d'invitation, une fois par session
    if (!store.sget("nyx-assistant:hint")) {
      setTimeout(() => {
        if (isOpen) return;
        store.sset("nyx-assistant:hint", "1");
        ui.hint.innerHTML = tr("nyx.hint");
        ui.hint.classList.add("on");
        setTimeout(() => ui.hint.classList.remove("on"), 5200);
      }, 2400);
    }
  }

  /** Assied Nyxie à côté d'une ligne de la conversation ; la ligne qu'elle quitte garde sa place (alignement). */
  function seat(row) {
    const from = ui.nyxBox.parentElement;
    if (from === row) return;
    if (from) from.insertBefore(el("span", "na-nyx-sp"), ui.nyxBox);
    row.insertBefore(ui.nyxBox, row.firstChild);
    nyx.layout();
    kick();
  }

  /** Textes fixes de l'interface (en-tête, champ, libellés pour lecteurs d'écran), dans la langue du panneau. */
  function texts() {
    const txt = (sel, k) => { const n = ui.root.querySelector(sel); if (n) n.textContent = tr(k); };
    const aria = (n, k) => { if (n) n.setAttribute("aria-label", tr(k)); };
    txt(".na-tag", "nyx.ui.tag");
    txt(".na-sub span", "nyx.ui.sub");
    txt(".na-fab-badge", "nyx.ui.badge");
    aria(ui.close, "nyx.ui.close");
    aria(ui.chips, "nyx.ui.chips");
    aria(ui.input, "nyx.ui.input");
    aria(ui.root.querySelector(".na-send"), "nyx.ui.send");
    aria(ui.fab, "nyx.ui.fab");
    aria(ui.cvA, "nyx.ui.mascot");
    ui.input.placeholder = tr("nyx.ui.placeholder");
    if (ui.hint.classList.contains("on")) ui.hint.innerHTML = tr("nyx.hint");
  }
  function relayout() {
    if (mini) mini.layout();
    if (nyx && isOpen) nyx.layout();
  }
  function setPage() {
    const w = where();
    ui.root.dataset.page = w.page === "accueil" && !w.arg ? "home" : "page";
  }
  /* -------------------------------------------------------------- ouverture / fermeture -- */
  let anims = [];
  function open() {
    if (isOpen) return;
    isOpen = true;
    ui.hint.classList.remove("on");
    ui.root.classList.add("is-open");
    ui.fab.setAttribute("aria-expanded", "true");
    ui.panel.hidden = false;
    anims.forEach((a) => a.cancel()); anims = [];
    nyx.layout();
    if (ui.panel.animate) {
      const f = ui.fab.getBoundingClientRect(), p = ui.panel.getBoundingClientRect();
      const ox = f.left + f.width / 2 - p.left, oy = f.top + f.height / 2 - p.top;
      const R = Math.hypot(Math.max(ox, p.width - ox), Math.max(oy, p.height - oy)) + 30;
      anims.push(ui.panel.animate([{ clipPath: `circle(0px at ${ox}px ${oy}px)` }, { clipPath: `circle(${R}px at ${ox}px ${oy}px)` }],
        { duration: 680, easing: "cubic-bezier(.22,.8,.2,1)" }));
      const parts = [ui.head, ui.thread, ui.chips, ui.form];
      parts.forEach((n, i) => anims.push(n.animate([{ opacity: 0, transform: "translateY(18px) scale(.97)" }, { opacity: 1, transform: "none" }],
        { duration: 520, delay: 140 + i * 70, easing: "cubic-bezier(.34,1.56,.64,1)", fill: "backwards" })));
      fx(f.left + f.width / 2, f.top + f.height / 2);
      nyx.h = 0; nyx.v = 330; nyx.slosh = 1.5; nyx.setMood("happy", 1.4);
    } else {
      ui.panel.animate && anims.push(ui.panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 }));
    }
    kick();
    if (!chat.greeted) chat.greet();
    else chat.routeTip(true);
    if (!coarse) setTimeout(() => { if (isOpen) ui.input.focus({ preventScroll: true }); }, 520);
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    ui.root.classList.remove("is-open");
    ui.fab.setAttribute("aria-expanded", "false");
    anims.forEach((a) => a.cancel()); anims = [];
    const done = () => { if (!isOpen) ui.panel.hidden = true; };
    if (ui.panel.animate) {
      const f = ui.fab.getBoundingClientRect(), p = ui.panel.getBoundingClientRect();
      const ox = f.left + f.width / 2 - p.left, oy = f.top + f.height / 2 - p.top;
      const R = Math.hypot(Math.max(ox, p.width - ox), Math.max(oy, p.height - oy)) + 30;
      const a = ui.panel.animate([{ clipPath: `circle(${R}px at ${ox}px ${oy}px)`, opacity: 1 }, { clipPath: `circle(0px at ${ox}px ${oy}px)`, opacity: .6 }],
        { duration: 380, easing: "cubic-bezier(.55,0,.75,.2)" });
      anims.push(a);
      a.onfinish = done;
    } else done();
    mini.layout();
    kick();
  }

  /** Effet d'ouverture : onde de choc et gerbe de pixels qui jaillissent du bouton. */
  function fx(x, y) {
    const wave = el("div", "na-wave");
    wave.style.left = x + "px"; wave.style.top = y + "px";
    ui.root.appendChild(wave);
    const wa = wave.animate([{ transform: "scale(.6)", opacity: 1 }, { transform: "scale(9)", opacity: 0 }], { duration: 750, easing: "cubic-bezier(.2,.7,.2,1)" });
    wa.onfinish = () => wave.remove();
    const cv = el("canvas", "na-burst");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(window.innerWidth * dpr); cv.height = Math.round(window.innerHeight * dpr);
    ui.root.appendChild(cv);
    const g = cv.getContext("2d");
    const ps = Array.from({ length: 70 }, (_, i) => {
      const a = -Math.PI / 2 - rnd(0, Math.PI * .9) + (i % 2 ? .3 : -.1), sp = rnd(260, 900);
      return { x: x * dpr, y: y * dpr, vx: Math.cos(a) * sp * dpr, vy: Math.sin(a) * sp * dpr, s: Math.round(rnd(2, 5)) * dpr, c: pick(SPARK_COLORS), life: 0, max: rnd(.55, 1.05) };
    });
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(.04, (now - last) / 1000); last = now;
      g.clearRect(0, 0, cv.width, cv.height);
      let alive = 0;
      for (const p of ps) {
        p.life += dt; if (p.life >= p.max) continue;
        alive++;
        p.vx *= Math.exp(-dt * 3.2); p.vy = p.vy * Math.exp(-dt * 3.2) + 380 * dpr * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        g.globalAlpha = 1 - p.life / p.max;
        g.fillStyle = p.c;
        g.fillRect(Math.round(p.x / p.s) * p.s, Math.round(p.y / p.s) * p.s, p.s, p.s);
      }
      if (alive) requestAnimationFrame(step); else cv.remove();
    };
    requestAnimationFrame(step);
  }

  /* ------------------------------------------------------------------------ boucle -- */
  const PTR = { x: NaN, y: NaN, t: performance.now() }; // NaN : pas encore de souris, on regarde droit devant
  window.addEventListener("pointermove", (e) => { PTR.x = e.clientX; PTR.y = e.clientY; PTR.t = performance.now(); }, { passive: true });
  window.addEventListener("pointerdown", () => { PTR.t = performance.now(); }, { passive: true });
  window.addEventListener("keydown", () => { PTR.t = performance.now(); }, { passive: true });
  let raf = 0, last = 0;
  function loop(ts) {
    raf = 0;
    const t = ts / 1000, dt = last ? Math.min(.05, t - last) : 1 / 60;
    last = t;
    let more = false;
    try {
      if (!isOpen) mini.frame(t, dt);
      else if (ui.nyxBox.isConnected) nyx.frame(t, dt);
      more = true;
    } catch (e) {
      if (window.console) console.warn("[Nyx Assistant]", e);
    }
    if (more) raf = requestAnimationFrame(loop); else last = 0;
  }
  function kick() { if (!raf) raf = requestAnimationFrame(loop); }
  let quipT = 0;
  function quip(text, ms = 2300) {
    if (!ui.quip) return;
    ui.quip.textContent = text;
    ui.quip.classList.add("on");
    clearTimeout(quipT);
    quipT = setTimeout(() => ui.quip.classList.remove("on"), ms);
  }

  /* ===================================================================================
     Conversation (démo scriptée)
     =================================================================================== */
  /** Pages qui ont leur nom (nyx.page.<page>) et leur conseil (nyx.tip.<page>) dans i18n. */
  const TIP_PAGES = ["accueil", "tableau", "joueurs", "console", "reglages", "modules", "integrations", "journal", "acces", "connexion"];
  function tipFor(w) {
    if (w.page === "joueur") return tr("nyx.tip.joueur", { name: w.arg || tr("nyx.tip.joueurFallback") });
    if (w.page === "module") return tr("nyx.tip.module", { name: MOD_NAMES[w.arg] || tr("nyx.tip.moduleFallback") });
    return tr(TIP_PAGES.includes(w.page) ? `nyx.tip.${w.page}` : "nyx.tip.default");
  }
  function pageLabel(w) {
    if (w.page === "joueur") return tr("nyx.page.joueur", { name: w.arg || tr("nyx.page.joueurFallback") });
    if (w.page === "module") return tr("nyx.page.module", { name: MOD_NAMES[w.arg] || tr("nyx.page.moduleFallback") });
    return tr(TIP_PAGES.includes(w.page) ? `nyx.page.${w.page}` : "nyx.page.other");
  }

  /* suggestions : libellé dans i18n (nyx.chip.<id>), icône et couleur ici */
  const CH = {
    diag: { icon: "mc/item/compass_16.png", k: "#a855f7", main: true },
    lag: { icon: "items/redstone.png", k: "#f43f5e" },
    motd: { icon: "mc/item/name_tag.png", k: "#0ea5e9" },
    players: { icon: "items/emerald.png", k: "#22c55e" },
    console: { icon: "mc/item/command_block_minecart.png", k: "#8b5cf6" },
    access: { icon: "mc/item/ominous_trial_key.png", k: "#f59e0b" },
    journal: { icon: "mc/item/enchanted_book.png", k: "#c084fc" },
    modules: { icon: "items/amethyst_shard.png", k: "#dd6cf2" },
    login: { icon: "mc/item/bell.png", k: "#f59e0b" },
    help: { icon: "mc/item/ender_eye.png", k: "#2dd4bf" },
    do: { icon: "mc/item/firework_rocket.png", k: "#a855f7" },
  };
  const ORDER = {
    accueil: ["diag", "do", "lag", "motd", "players", "help"],
    tableau: ["diag", "lag", "players", "console", "help"],
    joueurs: ["do", "diag", "players", "journal", "help"],
    joueur: ["do", "players", "journal", "diag", "help"],
    regions: ["do", "diag", "help"],
    console: ["console", "diag", "lag", "access", "help"],
    reglages: ["motd", "diag", "access", "help"],
    modules: ["modules", "diag", "help"],
    module: ["modules", "diag", "help"],
    journal: ["journal", "access", "diag", "help"],
    acces: ["access", "journal", "diag", "help"],
    connexion: ["login", "help"],
  };
  /* suggestions plus larges que le panneau : la molette défile à l'horizontale, on peut glisser à la souris,
     et les bords ne s'estompent que du côté où il reste quelque chose (classes na-l / na-r) */
  function scrollChips(box) {
    const edges = () => {
      const max = box.scrollWidth - box.clientWidth;
      box.classList.toggle("na-l", box.scrollLeft > 2);
      box.classList.toggle("na-r", box.scrollLeft < max - 2);
    };
    box.addEventListener("scroll", edges, { passive: true });
    new ResizeObserver(edges).observe(box);
    new MutationObserver(edges).observe(box, { childList: true });
    box.addEventListener("wheel", (e) => {
      if (box.scrollWidth <= box.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      box.scrollLeft += e.deltaY;
    }, { passive: false });
    let drag = null;
    box.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      drag = { x: e.clientX, left: box.scrollLeft, moved: false, id: e.pointerId };
    });
    box.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 5) { drag.moved = true; box.setPointerCapture(drag.id); box.classList.add("na-drag"); }
      if (drag.moved) box.scrollLeft = drag.left - dx;
    });
    const end = () => { if (drag && drag.moved) setTimeout(() => box.classList.remove("na-drag"), 0); drag = null; };
    box.addEventListener("pointerup", end);
    box.addEventListener("pointercancel", end);
    // un glisser ne doit pas déclencher la suggestion sous le curseur
    box.addEventListener("click", (e) => { if (box.classList.contains("na-drag")) { e.stopPropagation(); e.preventDefault(); } }, true);
  }
  function renderChips() {
    const w = where();
    const ids = (ORDER[w.page] || ["diag", "lag", "motd", "players", "help"]).filter((id) => id !== "do" || window.NyxActions);
    ui.chips.innerHTML = "";
    ids.forEach((id, i) => {
      const c = CH[id];
      const b = el("button", "na-chip" + (c.main ? " na-main" : ""), `<i style="--k:${c.k}"><img class="na-px" src="${PIC(c.icon)}" alt=""></i><span></span>`);
      b.type = "button";
      b.querySelector("span").textContent = tr(`nyx.chip.${id}`);
      b.style.animationDelay = (i * 45) + "ms";
      b.addEventListener("click", () => { chat.user(tr(`nyx.chip.${id}`)); chat.intent(id); });
      ui.chips.appendChild(b);
    });
  }
  let routeTimer = 0;
  function onRoute() {
    setPage();
    renderChips();
    if (mini) setTimeout(() => mini.layout(), 480);
    clearTimeout(routeTimer);
    if (isOpen) routeTimer = setTimeout(() => chat.routeTip(false), 700);
  }

  /** Découpe **gras** et `code` en morceaux à taper. */
  function parse(text) {
    const out = [], re = /\*\*(.+?)\*\*|`([^`]+)`/g;
    let i = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > i) out.push(["", text.slice(i, m.index)]);
      out.push(m[1] != null ? ["strong", m[1]] : ["code", m[2]]);
      i = re.lastIndex;
    }
    if (i < text.length) out.push(["", text.slice(i)]);
    return out;
  }


  /* ------------------------------------------------- lignes de la console, expliquées -- */
  /* Démo : des motifs connus (Paper, spark, RCON, NyxCore, erreurs Java…) et une explication écrite à
     l'avance pour chacun. s : ok (normal), info, warn (à surveiller), bad (à corriger). act : suggestion à la fin.
     k : clé des textes dans i18n (nyx.log.<k>.t = titre, nyx.log.<k>.x = explication) ; v : valeurs tirées de la ligne. */
  const LOG_RULES = [
    { re: /Can't keep up!.*?Running (\d+)ms or (\d+) ticks behind/i, s: "bad", k: "cantKeepUp", act: "lag", v: (m) => ({ ms: m[1], ticks: m[2] }) },
    { re: /OutOfMemoryError|Java heap space/i, s: "bad", k: "oom" },
    { re: /Could not pass event (\w+) to (\S+)/i, s: "bad", k: "event", v: (m) => ({ event: m[1], plugin: m[2] }) },
    { re: /([A-Za-z_$][\w$]*(?:\.[\w$]+)+(?:Exception|Error))(?::\s*(.*))?/, s: "bad", k: "java",
      v: (m) => ({ cls: m[1].split(".").pop(), msg: m[2] ? tr("nyx.log.java.msg", { msg: m[2].slice(0, 90) }) : "" }) },
    { re: /^at [\w.$<>]+\(/, s: "info", k: "stack" },
    { re: /running the latest build for your Minecraft version|release\(s\) behind|recommended that you update|papermc\.io\/downloads/i, s: "warn", k: "paper" },
    { re: /async-profiler engine is not supported/i, s: "ok", k: "sparkEngine" },
    { re: /^\[spark\]|Starting background profiler/i, s: "ok", k: "spark" },
    { re: /RCON running on|remote control listener|RCON Listener|RCON Client/i, s: "info", k: "rcon" },
    { re: /Done \(([\d.,]+)s\)!/, s: "ok", k: "done",
      v: (m) => ({ s: commaDec() ? m[1].replace(".", ",") : m[1].replace(",", "."), verdict: tr(parseFloat(m[1]) < 30 ? "nyx.log.done.fast" : "nyx.log.done.slow") }) },
    { re: /UUID of player (\w+)|^(\w+)\[\/[\d.:]+\] logged in|^(\w+) joined the game/, s: "ok", k: "join", v: (m) => ({ name: m[1] || m[2] || m[3] }) },
    { re: /^(\w+) (?:left the game|lost connection)/, s: "ok", k: "leave", v: (m) => ({ name: m[1] }) },
    { re: /^(\w+) issued server command: (\/.+)/, s: "info", k: "cmd", v: (m) => ({ name: m[1], cmd: m[2].slice(0, 60) }) },
    { re: /\[panel\] (\w+) opened the panel/, s: "ok", k: "panelOpen", v: (m) => ({ name: m[1] }) },
    { re: /\[panel\] (\w+) used (Nyx\w+) (\w+)/, s: "ok", k: "panelUse", v: (m) => ({ name: m[1], mod: m[2], act: m[3] }) },
    { re: /^(?:\[Not Secure\] )?<(\w+)> (.*)/, s: "ok", k: "chat", v: (m) => ({ name: m[1], msg: m[2].slice(0, 80) }) },
    { re: /has made the advancement|has completed the challenge|has reached the goal/, s: "ok", k: "adv" },
    { re: /^Enabling (\S+) v|^(\S+) [\d.]+ enabled/i, s: "ok", k: "enable", v: (m) => ({ name: m[1] || m[2] }) },
    { re: /Saving (?:chunks|the game|players)|Saved the game|ThreadedAnvilChunkStorage/i, s: "ok", k: "save" },
    { re: /moved too quickly|moved wrongly/i, s: "warn", k: "moved" },
    { re: /^Thread .* (?:started|shutting down)|Running delayed init tasks/, s: "ok", k: "thread" },
  ];
  /** Titre et explication d'une règle dans la langue du panneau (ligne inconnue : k = bad, warn ou ok). */
  const ruleTitle = (rule) => tr(`nyx.log.${rule.k}.t`);
  const ruleText = (rule, m) => tr(`nyx.log.${rule.k}.x`, rule.v ? rule.v(m) : undefined);
  const escH = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  /** **gras** et `code` → HTML échappé. */
  const md = (text) => parse(text).map(([tag, s]) => (tag ? `<${tag}>${escH(s)}</${tag}>` : escH(s))).join("");
  /** Regroupe les lignes par sujet ; les lignes décoratives (*****) sont ignorées. */
  function readLines(lines) {
    const groups = new Map();
    for (const l of lines) {
      const body = String(l.text || "").replace(/^\[[^\]]*\]\s*/, "").replace(/^\[[^\]]*\]\s*/, "").trim();
      if (!body || /^[*=\-#]{6,}$/.test(body)) continue;
      let hit = null;
      for (const r of LOG_RULES) { const m = body.match(r.re); if (m) { hit = { r, m }; break; } }
      if (!hit) {
        const lv = l.level === "ERROR" ? "bad" : l.level === "WARN" ? "warn" : "ok";
        hit = { r: { s: lv, k: lv }, m: [] };
      }
      const key = hit.r.k;
      if (!groups.has(key)) groups.set(key, { ...hit, n: 0 });
      groups.get(key).n++;
    }
    return [...groups.values()];
  }

  const chat = {
    greeted: false, talking: false, busy: false, queue: Promise.resolve(), lastTip: "", fallbacks: 0,
    follow(force) {
      const t = ui.thread;
      if (force || t.scrollHeight - t.scrollTop - t.clientHeight < 90) t.scrollTop = t.scrollHeight;
    },
    /** Montre la carte en entier si elle tient, sinon son bas. */
    pin(node) {
      const t = ui.thread;
      const top = t.scrollTop + node.getBoundingClientRect().top - t.getBoundingClientRect().top - 8;
      const fits = node.offsetHeight + 16 <= t.clientHeight;
      t.scrollTop = fits ? Math.min(top, t.scrollHeight - t.clientHeight) : t.scrollHeight;
    },
    trim() { while (ui.thread.children.length > 60) ui.thread.removeChild(ui.thread.firstChild); },
    setTalking(on) {
      this.talking = on;
      nyx.talking = on; mini.talking = false;
      if (!on) nyx.setMood("happy", .9);
    },
    user(text) {
      const row = el("div", "na-msg na-me");
      const b = el("div", "na-bubble");
      b.textContent = text;
      row.appendChild(b);
      ui.thread.appendChild(row);
      this.follow(true);
      this.trim();
    },
    /** Les lignes envoyées par la console, citées dans un message de l'utilisateur. */
    quote(lines) {
      const row = el("div", "na-msg na-me");
      const b = el("div", "na-bubble na-quoting");
      b.appendChild(document.createTextNode(tr("nyx.quote", { n: lines.length })));
      const q = el("div", "na-quote");
      lines.slice(0, 6).forEach((l) => { const d = el("div", "na-q-" + (l.level || "INFO")); d.textContent = l.text; q.appendChild(d); });
      if (lines.length > 6) q.appendChild(el("div", "na-q-more", escH(tr("nyx.quoteMore", { n: lines.length - 6 }))));
      b.appendChild(q);
      row.appendChild(b);
      ui.thread.appendChild(row);
      this.follow(true);
      this.trim();
    },
    /** Nyxie lit les lignes une à une et dit ce qu'elles veulent dire. */
    explain(lines) {
      this.queue = this.queue.then(async () => {
        const name = myName(), groups = readLines(lines);
        const hi = this.fresh ? `${name ? tr("nyx.hiName", { name }) : tr("nyx.hi")} ` : "";
        await this.sayNow(`${hi}${tr("nyx.reading", { n: lines.length })}`, { delay: 320 });
        this.fresh = false;
        nyx.busy = true;
        const card = el("div", "na-diag na-explain");
        card.innerHTML = `<div class="na-diag-head"><img class="na-px" src="${PIC("mc/item/enchanted_book.png")}" alt=""><span>${escH(tr("nyx.readHead"))}</span><em>0/${groups.length}</em></div><div class="na-prog"><i></i></div>`;
        const row = el("div", "na-msg na-bot");
        row.appendChild(card);
        ui.thread.appendChild(row);
        seat(row);
        this.follow(true);
        const count = card.querySelector("em"), bar = card.querySelector(".na-prog i");
        for (let i = 0; i < groups.length; i++) {
          const g = groups[i];
          const line = el("div", "na-xrow", `<span class="na-ic"><i class="na-spin"></i></span><div><b></b><p>${escH(tr("nyx.readRow"))}</p></div>`);
          line.querySelector("b").innerHTML = escH(ruleTitle(g.r)) + (g.n > 1 ? ` <small>× ${g.n}</small>` : "");
          card.appendChild(line);
          this.pin(card);
          await wait(rnd(420, 620));
          line.dataset.s = g.r.s;
          line.querySelector(".na-ic").innerHTML = ICON[g.r.s];
          line.querySelector("p").innerHTML = md(ruleText(g.r, g.m));
          count.textContent = `${i + 1}/${groups.length}`;
          bar.style.width = `${Math.round(((i + 1) / groups.length) * 100)}%`;
          if (g.r.s === "bad" || g.r.s === "warn") nyx.setMood("surprised", .5);
          this.pin(card);
        }
        nyx.busy = false;
        const bad = groups.filter((g) => g.r.s === "bad").length, warn = groups.filter((g) => g.r.s === "warn").length;
        const acts = [];
        if (groups.some((g) => g.r.act === "lag")) acts.push({ label: tr("nyx.act.perf"), icon: "items/redstone.png", go: perfPage() });
        if (bad) acts.push({ label: tr("nyx.chip.diag"), icon: "mc/item/compass_16.png", intent: "diag" });
        if (!groups.length) return this.sayNow(tr("nyx.readDeco"), { delay: 300 });
        if (!bad && !warn) { nyx.setMood("happy", 1.6); nyx.burst(18); }
        await this.sayNow(bad ? tr("nyx.readBad", { n: bad }) : warn ? tr("nyx.readWarn", { n: warn }) : tr("nyx.readOk"), { acts, delay: 380 });
      }).catch((e) => { if (window.console) console.warn("[Nyx Assistant]", e); });
      return this.queue;
    },
    /** Message de l'assistant, tapé lettre par lettre (file d'attente). */
    say(text, opts = {}) {
      this.queue = this.queue.then(() => this.sayNow(text, opts)).catch((e) => { if (window.console) console.warn("[Nyx Assistant]", e); });
      return this.queue;
    },
    async sayNow(text, { acts, delay } = {}) {
      const row = el("div", "na-msg na-bot");
      const dots = el("div", "na-bubble na-typing", "<i></i><i></i><i></i>");
      row.appendChild(dots);
      ui.thread.appendChild(row);
      seat(row);
      this.follow(true);
      await wait(delay != null ? delay : rnd(380, 640));
      dots.remove();
      const b = el("div", "na-bubble");
      row.appendChild(b);
      this.setTalking(true);
      await this.type(b, text);
      this.setTalking(false);
      ui.sr.textContent = b.textContent;
      if (acts && acts.length) {
        const box = el("div", "na-acts");
        acts.forEach((a, i) => {
          const btn = el("button", "na-act", `${a.icon ? `<img class="na-px" src="${PIC(a.icon)}" alt="">` : ""}<span></span>`);
          btn.type = "button";
          btn.querySelector("span").textContent = a.label;
          btn.style.animationDelay = (i * 60) + "ms";
          btn.addEventListener("click", () => {
            if (a.go) { this.user(a.label); navigate(a.go); }
            else if (a.intent) { this.user(a.label); this.intent(a.intent); }
          });
          box.appendChild(btn);
        });
        b.appendChild(box);
      }
      this.follow();
      this.trim();
    },
    type(node, text) {
      const segs = parse(text);
      const caret = el("span", "na-caret");
      node.appendChild(caret);
      const mk = (tag) => {
        const n = tag ? document.createElement(tag) : null;
        const tn = document.createTextNode("");
        if (n) n.appendChild(tn);
        node.insertBefore(n || tn, caret);
        return tn;
      };
      return new Promise((done) => {
        let si = 0, ci = 0, tn = null, acc = 0, prev = performance.now();
        const CPS = 58 + Math.min(22, Math.max(0, text.length - 400) / 20); // posé, et un peu plus vif sur les longues réponses
        const step = (now) => {
          acc += Math.min(.1, (now - prev) / 1000) * CPS; prev = now;
          while (acc >= 1 && si < segs.length) {
            const s = segs[si][1];
            if (!tn) tn = mk(segs[si][0]);
            const ch = s[ci++];
            tn.data += ch; acc -= 1;
            if (".!?…".includes(ch) && ci < s.length) acc -= 7;
            else if (",:;".includes(ch)) acc -= 2.5;
            if (ci >= s.length) { si++; ci = 0; tn = null; }
          }
          this.follow();
          if (si >= segs.length) { caret.remove(); done(); } else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    },

    greet() {
      this.greeted = true;
      const a = A(), name = myName(), w = where();
      if (a && a.mode === "login") {
        this.say(`${tr("nyx.hi")} ${tr("nyx.hello")}`);
        this.say(tr("nyx.notLogged"));
        this.lastTip = w.key;
        return;
      }
      this.say(`${name ? tr("nyx.hiName", { name }) : tr("nyx.hi")} ${tr("nyx.hello")}`, { delay: 650 });
      this.say(tr("nyx.youreOn", { page: pageLabel(w), tip: tipFor(w) }));
      this.lastTip = w.key;
      this.say(tr("nyx.pickHint"));
    },
    routeTip(reopen) {
      const w = where();
      if (w.key === this.lastTip) return;
      this.lastTip = w.key;
      this.say(tr(reopen ? "nyx.backOn" : "nyx.movedTo", { page: pageLabel(w), tip: tipFor(w) }));
    },

    /** Suggestions et mots-clés reconnus. */
    intent(id) {
      /* perfPage() : la page Performance si elle existe et que la session y a droit, sinon le Tableau */
      const w = where(), r = readings();
      const here = (page) => w.page === page;
      switch (id) {
        case "diag": return this.diagnostic();
        case "lag": {
          // les vraies valeurs, puis l'onglet Performance (1.3) qui trouve le chunk en cause ; sans ce droit, le Tableau
          const tps = !isNaN(r.tps) ? tr("nyx.lag.tpsNow", { tps: nf(r.tps), mspt: !isNaN(r.mspt) ? tr("nyx.lag.msptPart", { ms: nf(r.mspt, 0) }) : "" }) : "";
          const verdict = isNaN(r.tps) ? "" : tr(r.tps >= 19 ? "nyx.lag.good" : r.tps >= 15 ? "nyx.lag.busy" : "nyx.lag.bad");
          const go = perfPage(), perf = go === "#/perf";
          if (here(perf ? "perf" : "tableau")) return this.say(`${tps}${verdict}${tr(perf ? "nyx.lag.tipPerf" : "nyx.lag.tip")}`);
          return this.say(`${tps}${verdict}${tr(perf ? "nyx.lag.tipPerf" : "nyx.lag.tip")} ${tr(perf ? "nyx.lag.openPerf" : "nyx.lag.openDash")}`).then(() => navigate(go));
        }
        case "motd":
          if (here("reglages")) return this.say(tr("nyx.motd.tips"));
          return this.say(tr("nyx.motd.open")).then(() => navigate("#/reglages"));
        case "players": {
          const n = !isNaN(r.online) ? tr("nyx.players.count", { n: r.online }) : "";
          if (here("joueurs")) return this.say(tr("nyx.players.here", { count: n }));
          return this.say(tr("nyx.players.open", { count: n })).then(() => navigate("#/joueurs"));
        }
        case "console":
          if (here("console")) return this.say(tr("nyx.console.here"));
          return this.say(tr("nyx.console.open")).then(() => navigate("#/console"));
        case "access":
          if (here("acces")) return this.say(tipFor(w));
          return this.say(tr("nyx.access.open")).then(() => navigate("#/acces"));
        case "journal":
          if (here("journal")) return this.say(tipFor(w));
          return this.say(tr("nyx.journal.open")).then(() => navigate("#/journal"));
        case "modules":
          return this.say(tr("nyx.modules.say")).then(() => { if (!here("modules")) navigate("#/modules"); });
        case "login":
          return this.say(tr("nyx.login.say"));
        case "help":
          return this.say(tr("nyx.help.say"), { acts: [{ label: tr("nyx.chip.diag"), icon: "mc/item/compass_16.png", intent: "diag" },
            ...(window.NyxActions ? [{ label: tr("nyx.chip.do"), icon: "mc/item/firework_rocket.png", intent: "do" }] : [])] });
        case "do": // exemples à essayer, avec le joueur de la page quand il y en a un
          return this.say(here("joueur") && w.arg ? tr("nyx.do.examplesHere", { name: w.arg }) : tr("nyx.do.examples", { name: (typeof NAMES !== "undefined" && NAMES[0]) || "Steve" }));
        default: return this.fallback();
      }
    },
    /** Mots-clés en anglais, français, espagnol et allemand, quelle que soit la langue du panneau (texte replié :
        minuscules, sans accents) ; la réponse est dans la langue du panneau. L'ordre compte : le premier sujet reconnu gagne. */
    answer(text) {
      const plan = window.NyxActions ? window.NyxActions.understand(text, where()) : null;
      if (plan) return this.proposal(plan);
      const q = fold(text);
      const r = readings();
      const has = (re) => re.test(q);
      const diagAct = { label: tr("nyx.chip.diag"), icon: "mc/item/compass_16.png", intent: "diag" };
      if (has(/diagnost|diagnose|bilan|\bcheck|sante|etat du serveur|tout va bien|ca va le serveur|analyse le serveur|health|\bstatus\b|how.?s (?:the|my) server|how is (?:the|my) server|everything (?:ok|okay|fine)|analy[sz]e (?:the|my) server|estado del servidor|como va el servidor|zustand|wie l[a]e?uft/)) return this.diagnostic();
      if (has(/\blag|ralenti|\brame|ramer|freeze|saccad|\btps\b|mspt|latenc|perf(?!ect)|\bslow|stutter|\blento|ruckel|langsam/)) {
        const tps = !isNaN(r.tps) ? tr("nyx.lag.tpsNow", { tps: nf(r.tps), mspt: !isNaN(r.mspt) ? tr("nyx.lag.msptPart", { ms: nf(r.mspt, 0) }) : "" }) : "";
        const verdict = isNaN(r.tps) ? "" : tr(r.tps >= 19 ? "nyx.lag.good" : r.tps >= 15 ? "nyx.lag.busy" : "nyx.lag.bad");
        const perf = perfPage() === "#/perf";
        return this.say(`${tps}${verdict}${tr(perf ? "nyx.lag.shortPerf" : "nyx.lag.short")}`,
          { acts: [diagAct, perf ? { label: tr("nyx.act.perf"), icon: "items/redstone.png", go: "#/perf" } : { label: tr("nyx.act.dash"), icon: "items/redstone.png", go: "#/tableau" }] });
      }
      if (has(/motd|message d.?accueil|description du serveur|liste des serveurs|server list|server description|welcome message|mensaje de bienvenida|servidores|begru[s]+ung|serverbeschreibung|serverliste/)) {
        return this.say(tr("nyx.motd.answer"), { acts: [{ label: tr("nyx.chip.motd"), icon: "mc/item/name_tag.png", go: "#/reglages" }] });
      }
      if (has(/permission|\bdroits?\b|\broles?\b|\bacces\b|\baccess\b|\brights?\b|staff|\bmodos?\b|\bmods?\b|moderat|luckperms|\bops?\b|\badmins?\b|permisos?|acceso|berechtigung|rechte|zugriff/)) {
        return this.say(tr("nyx.access.answer"), { acts: [{ label: tr("nyx.chip.access"), icon: "mc/item/ominous_trial_key.png", go: "#/acces" }] });
      }
      if (has(/nyx ?panel|\/nyx|connexion|connecter|\blien\b|\blink\b|login|\blog ?in\b|sign ?in|mot de passe|password|enlace|contrasena|anmeld|einlogg|passwort/)) return this.intent("login");
      if (has(/joueur|player|\bkick|expuls|\bban|inventaire|inventory|teleport|\btp\b|soigner|\bheal|who.?s (?:on|online)|game ?mode|jugador|inventario|spieler|inventar|spielmodus/)) {
        const n = !isNaN(r.online) ? tr("nyx.players.online", { n: r.online, max: !isNaN(r.maxPlayers) ? tr("nyx.players.of", { max: r.maxPlayers }) : "" }) : "";
        return this.say(`${n}${tr("nyx.players.answer")}`, { acts: [{ label: tr("nyx.chip.players"), icon: "items/emerald.png", go: "#/joueurs" }] });
      }
      // « go » (gigaoctet) seulement quand le panneau est en français : en anglais, c'est un verbe courant
      if (has(/memoire|memory|\bram\b|heap|\bgb\b|xmx|memoria|speicher/) || (isFr() && has(/\bgo\b/))) {
        if (!isNaN(r.memUsed) && !isNaN(r.memMax) && r.memMax > 0) {
          const pct = Math.round(r.memUsed / r.memMax * 100);
          return this.say(tr("nyx.mem.answer", { used: go(r.memUsed), max: go(r.memMax), pct }));
        }
        return this.say(tr("nyx.mem.none"));
      }
      if (has(/console|commande|command|\bcmd\b|consola|comando|konsole|befehl/)) return this.intent("console");
      if (has(/journal|audit|historique|history|qui a fait|who did|\blogs?\b|registro|historial|quien hizo|protokoll|verlauf|wer hat/)) return this.intent("journal");
      if (has(/module|\bmodul|nyx ?suite|acheter|\bprix|builtbybit|plugin|\bbuy\b|price|purchase|addon|modulo|comprar|precio|kaufen|preis/)) return this.intent("modules");
      if (has(/\bia\b|(?<!['’])\bai\b|intelligence|chatgpt|\bgpt|claude|vraie version|full version|real version|quand|\bwhen\b|bientot|\bsoon\b|sortie|release/)) {
        return this.say(tr("nyx.ai"));
      }
      if (has(/qui es.?tu|t.?es qui|ton nom|tu es qui|presente.?toi|t.?es quoi|who are you|your name|what are you|introduce yourself|quien eres|como te llamas|wer bist du|wie hei[s]+t du/)) return this.say(tr("nyx.who"));
      if (has(/\baide\b|help|que sais|tu sais faire|tu peux faire|comment ca marche|quoi faire|what can you do|how does (?:it|this) work|what (?:should|do|can) i do|ayuda|que puedes hacer|hilfe|was kannst du/)) return this.intent("help");
      if (has(/^(bonjour|salut|coucou|hello|hey|yo|bonsoir|wesh|slt|hi|hiya|howdy|good (?:morning|afternoon|evening)|ey|hola|buenas|buenos dias|hallo|servus|moin|guten (?:tag|morgen|abend))\b/)) return this.say(tr("nyx.greet.reply", { hi: pick(trl("nyx.greet.words")), name: myName() ? ` ${myName()}` : "" }));
      if (has(/merci|thank|\bthx|\bty\b|genial|super|\btop\b|parfait|perfect|cool|bravo|great|awesome|\bnice\b|gracias|perfecto|danke|klasse|toll/)) return this.say(pick(trl("nyx.thanks")));
      return this.fallback();
    },
    /** Nyxie qui agit : ce qui manque, ou la carte de l'action ; l'action ne part qu'au clic sur Valider. */
    proposal(p) {
      this.queue = this.queue.then(async () => {
        nyx.busy = true;
        const res = await p;
        nyx.busy = false;
        if (!res.ok) { nyx.setMood("surprised", .6); return this.sayNow(res.msg); }
        await this.sayNow(pick(trl(res.danger ? "nyx.do.introDanger" : "nyx.do.intro")), { delay: 280 });
        const card = el("div", `na-diag na-plan${res.danger ? " na-danger" : ""}`);
        card.innerHTML = `<div class="na-diag-head"><img class="na-px" src="${PIC(res.icon)}" alt=""><span></span></div>
          <div class="na-plan-rows">${res.rows.map(([k, v]) => `<div><small>${escH(k)}</small><b>${escH(v)}</b></div>`).join("")}</div>
          <div class="na-acts"><button type="button" class="na-act na-go"></button><button type="button" class="na-act na-ghost"></button></div>
          <div class="na-plan-state" hidden></div>`;
        card.querySelector(".na-diag-head span").textContent = res.title;
        const [go, cancel] = card.querySelectorAll(".na-acts button"), state = card.querySelector(".na-plan-state");
        go.textContent = tr(res.danger ? "nyx.do.confirmDanger" : "nyx.do.confirm");
        cancel.textContent = tr("nyx.do.cancel");
        const end = (s, label) => { go.disabled = cancel.disabled = true; card.dataset.state = s; state.hidden = false; state.textContent = label; };
        cancel.addEventListener("click", () => { end("no", tr("nyx.do.state.no")); this.user(tr("nyx.do.cancel")); this.say(pick(trl("nyx.do.cancelled"))); });
        go.addEventListener("click", async () => {
          end("busy", tr("nyx.do.state.busy"));
          this.user(go.textContent);
          let out;
          try { out = await res.run(); } catch (e) { out = { ok: false, msg: String((e && e.message) || e) }; }
          end(out.ok ? "done" : "fail", tr(out.ok ? "nyx.do.state.done" : "nyx.do.state.fail"));
          if (out.ok && !out.warn) { nyx.setMood("happy", 1.4); nyx.burst(16); } else nyx.setMood("surprised", .6);
          this.say(out.ok ? tr(out.warn ? "nyx.do.doneWarn" : "nyx.do.done", { what: out.msg }) : tr("nyx.do.failed", { msg: out.msg }));
        });
        const row = el("div", "na-msg na-bot");
        row.appendChild(card);
        ui.thread.appendChild(row);
        seat(row);
        this.pin(card);
        this.trim();
      }).catch((e) => { nyx.busy = false; if (window.console) console.warn("[Nyx Assistant]", e); });
      return this.queue;
    },
    fallback() {
      this.fallbacks++;
      const lines = trl("nyx.fallback");
      return this.say(lines[(this.fallbacks - 1) % lines.length], { acts: [{ label: tr("nyx.chip.help"), icon: "mc/item/ender_eye.png", intent: "help" }] });
    },

    /** Diagnostic express : lit les vraies valeurs (ou celles de la démo), coche les lignes une à une. */
    diagnostic() {
      if (this.busy) return this.queue;
      this.busy = true;
      const r0 = readings();
      this.say(tr("nyx.diag.start", { of: r0.server ? tr("nyx.diag.of", { name: r0.server }) : "" }), { delay: 300 });
      this.queue = this.queue.then(() => this.runDiag()).catch((e) => { if (window.console) console.warn("[Nyx Assistant]", e); })
        .then(() => { this.busy = false; nyx.busy = false; });
      return this.queue;
    },
    async runDiag() {
      nyx.busy = true;
      const r = readings();
      const rows = [];
      const miss = (label) => ({ label, sub: tr("nyx.diag.missing"), value: "—", s: "info" });
      // TPS
      if (isNaN(r.tps)) rows.push(miss(tr("nyx.diag.tps")));
      else rows.push({ label: tr("nyx.diag.tps"), value: nf(r.tps), s: r.tps >= 19 ? "ok" : r.tps >= 15 ? "warn" : "bad",
        sub: tr(r.tps >= 19 ? "nyx.diag.tpsOk" : r.tps >= 15 ? "nyx.diag.tpsBusy" : "nyx.diag.tpsBad") });
      // MSPT
      if (!isNaN(r.mspt)) rows.push({ label: tr("nyx.diag.mspt"), value: `${nf(r.mspt, 0)} ms`, s: r.mspt <= 40 ? "ok" : r.mspt <= 50 ? "warn" : "bad",
        sub: tr(r.mspt <= 40 ? "nyx.diag.msptOk" : r.mspt <= 50 ? "nyx.diag.msptBusy" : "nyx.diag.msptBad") });
      // mémoire
      if (isNaN(r.memUsed) || isNaN(r.memMax) || !r.memMax) rows.push(miss(tr("nyx.diag.mem")));
      else {
        const pct = Math.round(r.memUsed / r.memMax * 100);
        rows.push({ label: tr("nyx.diag.mem"), value: tr("nyx.diag.memValue", { used: go(r.memUsed), max: go(r.memMax) }), s: pct < 75 ? "ok" : pct < 90 ? "warn" : "bad",
          sub: tr("nyx.diag.memUsed", { pct, hint: pct >= 90 ? tr("nyx.diag.memHint") : "" }) });
      }
      // joueurs
      if (isNaN(r.online)) rows.push(miss(tr("nyx.diag.players")));
      else {
        const full = !isNaN(r.maxPlayers) && r.maxPlayers > 0 ? r.online / r.maxPlayers : 0;
        rows.push({ label: tr("nyx.diag.players"), value: !isNaN(r.maxPlayers) ? `${r.online} / ${r.maxPlayers}` : String(r.online), s: full >= .9 ? "warn" : "ok",
          sub: full >= .9 ? tr("nyx.diag.full") : tr("nyx.diag.fill", { pct: Math.round(full * 100) }) });
      }
      // monde
      if (!isNaN(r.entities) || !isNaN(r.chunks)) {
        const heavy = r.entities > 6000 || r.chunks > 4000;
        rows.push({ label: tr("nyx.diag.world"), value: !isNaN(r.entities) ? tr("nyx.diag.ents", { n: ni(r.entities) }) : "—", s: heavy ? "warn" : "ok",
          sub: `${!isNaN(r.chunks) ? tr("nyx.diag.chunks", { n: ni(r.chunks) }) : tr("nyx.diag.chunksUnknown")}${heavy ? tr("nyx.diag.heavy") : ""}` });
      }
      // version
      if (r.software || r.minecraft) rows.push({ label: tr("nyx.diag.version"), value: `${r.software} ${r.minecraft}`.trim(), s: "info", sub: r.server ? tr("nyx.diag.server", { name: r.server }) : tr("nyx.diag.serverNoName") });

      const card = el("div", "na-diag");
      card.innerHTML = `<div class="na-diag-head"><img class="na-px" src="${PIC("mc/item/compass_16.png")}" alt=""><span>${escH(tr("nyx.chip.diag"))}</span><em>0/${rows.length}</em></div><div class="na-prog"><i></i></div>`;
      const row = el("div", "na-msg na-bot");
      row.appendChild(card);
      ui.thread.appendChild(row);
      seat(row);
      this.follow(true);
      const count = card.querySelector("em"), bar = card.querySelector(".na-prog i");
      const tally = { ok: 0, warn: 0, bad: 0, info: 0 };
      for (let i = 0; i < rows.length; i++) {
        const d = rows[i];
        const line = el("div", "na-row", `<span class="na-ic"><i class="na-spin"></i></span><span class="na-row-l"><b></b><small>${escH(tr("nyx.diag.check"))}</small></span><span class="na-row-v">…</span>`);
        line.querySelector("b").textContent = d.label;
        card.appendChild(line);
        this.pin(card);
        await wait(rnd(380, 560));
        line.dataset.s = d.s;
        line.querySelector(".na-ic").innerHTML = ICON[d.s];
        line.querySelector("small").textContent = d.sub;
        line.querySelector(".na-row-v").textContent = d.value;
        tally[d.s]++;
        count.textContent = `${i + 1}/${rows.length}`;
        bar.style.width = `${Math.round((i + 1) / rows.length * 100)}%`;
        if (d.s === "warn" || d.s === "bad") nyx.setMood("surprised", .5);
        this.pin(card);
      }
      const issues = tally.bad + tally.warn, measured = tally.ok + issues;
      const sum = el("div", "na-diag-sum");
      const title = !measured ? tr("nyx.diag.noReadings") : tally.bad ? tr("nyx.diag.toFix", { n: tally.bad }) : tally.warn ? tr("nyx.diag.toWatch", { n: tally.warn }) : tr("nyx.diag.allGreen");
      sum.innerHTML = `<strong>${measured ? `${tally.ok}/${measured}` : "—"}</strong><span><b></b><br></span>`;
      sum.querySelector("b").textContent = title;
      sum.querySelector("span").appendChild(document.createTextNode(tr(r.mode === "live" ? "nyx.diag.live" : r.mode === "demo" ? "nyx.diag.demo" : "nyx.diag.none")));
      card.appendChild(sum);
      this.pin(card);
      this.busy = false; nyx.busy = false;
      if (!issues) { nyx.setMood("happy", 1.6); nyx.burst(22); }
      const acts = [];
      if (!isNaN(r.tps) && r.tps < 18) acts.push({ label: tr("nyx.chip.lag"), icon: "items/redstone.png", intent: "lag" });
      acts.push({ label: tr("nyx.chip.players"), icon: "items/emerald.png", go: "#/joueurs" });
      // en allemand, les noms du titre gardent leur majuscule
      const msg = !measured
        ? tr("nyx.diag.nothing")
        : issues
        ? tr("nyx.diag.sumIssues", { title: typeof lang === "function" && lang() === "de" ? title : title.toLowerCase(), a: tr(tally.bad ? "nyx.diag.startRed" : "nyx.diag.noBig"), b: tr(!isNaN(r.tps) && r.tps < 18 ? "nyx.diag.spark" : "nyx.diag.rerun") })
        : tr("nyx.diag.sumOk", { top: r.tps >= 19.5 ? tr("nyx.diag.top") : "" });
      await this.sayNow(msg, { acts, delay: 420 });
    },
  };

  /** Où envoyer quand on parle de lag : l'onglet Performance (1.3) si la session y a droit, sinon le Tableau. */
  const perfPage = () => (typeof api !== "undefined" && api.can && api.can("perf") ? "#/perf" : "#/tableau");
  /** L'assistant emmène lui-même sur une page : pas de conseil de page en double à l'arrivée. */
  function navigate(hash) {
    if (location.hash === hash) return;
    const parts = hash.replace(/^#\/?/, "").split("/");
    chat.lastTip = (parts[0] || "accueil") + "/" + (parts[1] || "");
    setTimeout(() => { location.hash = hash; }, 380);
  }

  /* ----------------------------------------------------------------------- montage -- */
  function mount() {
    if (document.getElementById("nyx-assistant-root") || !document.body) return;
    try { build(); } catch (e) { if (window.console) console.warn("[Nyx Assistant] montage impossible :", e); return; }

    // pour le reste du panneau (la console envoie des lignes à expliquer)
    window.NyxAssistant = {
      explain(lines) {
        if (!Array.isArray(lines) || !lines.length) return;
        if (!chat.greeted) { chat.greeted = true; chat.fresh = true; chat.lastTip = where().key; }
        open();
        chat.quote(lines);
        chat.explain(lines);
      },
      /** Dessine Nyxie (immobile) dans un canevas déjà affiché. */
      icon(canvas) {
        try { const v = new NyxieView(canvas, true); v.frame(1, 1 / 60); } catch (e) { /* sans gravité */ }
      },
    };
    // page de test seulement (assistant/test.html?debug=1) : accès aux rouages pour les vérifications
    if (window.NA_DEBUG === true) window.NA_DEBUG = { chat, views: () => ({ mini, nyx }) };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
})();
