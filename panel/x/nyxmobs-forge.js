/* NyxCore — page NyxMobs : la forge (éditeur de mob sans YAML) et l'arène d'essai en direct.
   Forge : mob/save, le plugin passe chaque fichier par son vrai chargeur avant de l'écrire (dry : voir le YAML sans écrire).
   Arène : test/start, test/stop, test/state lu deux fois par seconde : vie, phases, coups reçus, compétences jouées. */
"use strict";

const NBF = {
  TYPES: ["zombie", "husk", "drowned", "skeleton", "stray", "wither_skeleton", "spider", "cave_spider", "creeper", "enderman", "witch", "vindicator", "pillager", "evoker", "ravager", "blaze", "piglin_brute", "hoglin", "slime", "magma_cube", "phantom", "vex", "wolf", "pig", "cow", "sheep", "horse", "fox", "iron_golem", "villager"],
  ITEMS: ["bone", "rotten_flesh", "string", "gunpowder", "ender_pearl", "blaze_rod", "iron_ingot", "gold_ingot", "gold_nugget", "emerald", "diamond", "netherite_scrap", "nether_star", "leather", "porkchop", "beef", "arrow", "experience_bottle", "amethyst_shard", "echo_shard"],
  st: (s) => (s.forge = s.forge || { id: null, d: null, q: "" }),
  of(m) { return { id: m.id, name: m.name || "", type: m.type || "zombie", health: m.health ?? 20, damage: m.damage ?? 3, speed: m.speed ?? .25, boss: !!m.boss, model: m.model || "", healthbar: m.healthbar || "", drops: (m.drops || []).map((x) => ({ item: x.item, min: x.min ?? 1, max: x.max ?? 1, chance: x.chance ?? 1 })), create: false }; },
  fresh: () => ({ id: "", name: "", type: "zombie", health: 40, damage: 5, speed: .25, boss: false, model: "", healthbar: "", drops: [], create: true }),
  body(s, d, dry) {
    const o = { id: d.id.trim(), ...(dry ? { dry: true } : {}), ...(d.create ? { create: true } : {}) }, m = NB.mobs(s).find((x) => x.id === d.id);
    for (const k of ["name", "type", "health", "damage", "speed"]) if (d.create || d[k] !== (m ? m[k] : undefined)) o[k] = d[k];
    if (d.create || d.boss !== !!(m && m.boss)) o.boss = d.boss;
    if (d.create || d.model !== ((m && m.model) || "")) o.model = d.model;
    if (d.create || d.healthbar !== ((m && m.healthbar) || "")) o.healthbar = d.healthbar;
    const old = JSON.stringify(((m && m.drops) || []).map((x) => [x.item, x.min, x.max, x.chance])), now = JSON.stringify(d.drops.map((x) => [x.item, x.min, x.max, x.chance]));
    if (d.create || old !== now) o.drops = d.drops;
    return o;
  },
  dropIcon: (item) => { const n = String(item).split(":").pop(); return itemIcon(texUrl(n) ? n : "paper"); },
  slider(key, label, icon, v, min, max, step) {
    return `<div class="nbf-stat"><span class="nbf-stat-ic">${itemIcon(icon)}</span><label>${label}<input type="range" data-x-input="fstat" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${esc(v)}"></label><input class="input nbf-num" type="number" data-x-input="fstat" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${esc(v)}"></div>`;
  },
  dropsHtml(d) {
    return `${d.drops.map((x, i) => `<div class="nbf-drop">${NBF.dropIcon(x.item)}<input class="input mono" list="nbf-items" data-x-input="fdrop" data-i="${i}" data-k="item" value="${esc(x.item)}">
      <label>${t("x.nyxmobs.f.min")}<input class="input" type="number" min="0" max="64" data-x-input="fdrop" data-i="${i}" data-k="min" value="${esc(x.min)}"></label>
      <label>${t("x.nyxmobs.f.max")}<input class="input" type="number" min="0" max="64" data-x-input="fdrop" data-i="${i}" data-k="max" value="${esc(x.max)}"></label>
      <label class="nbf-chance">${t("x.nyxmobs.f.chance")}<input type="range" min="0" max="1" step=".01" data-x-input="fdrop" data-i="${i}" data-k="chance" value="${esc(x.chance)}"><em>${Math.round(x.chance * 100)} %</em></label>
      <button class="x-ic-btn" data-x-act="fdropdel" data-x-arg="${i}" title="${t("x.remove")}">${itemIcon("shears")}</button></div>`).join("") || `<p class="dim nbf-none">${t("x.nyxmobs.f.noDrops")}</p>`}
      <datalist id="nbf-items">${NBF.ITEMS.map((x) => `<option value="${x}">`).join("")}</datalist>`;
  },
  barsHtml(s, d) {
    const bars = s.mBars || [];
    if (!bars.length) return "";
    const pick = (id, label, img) => `<button class="nbf-bar ${d.healthbar === id ? "on" : ""}" data-x-act="fbar" data-x-arg="${esc(id)}">${img ? `<img src="${esc(img)}" alt="">` : itemIcon("barrier")}<small>${label}</small></button>`;
    return `<h4 class="np-h">${t("x.nyxmobs.f.bar")}</h4><div class="nbf-bars">${pick("", t("x.nyxmobs.f.barDefault"), null)}${pick("none", t("x.none"), null)}${bars.map((b) => pick(b.id, esc(b.name || b.id), b.img)).join("")}</div>`;
  },
  tab(s) {
    const f = NBF.st(s), d = f.d, list = NB.mobs(s), withModel = MOD.has("NyxModels");
    const cells = `<div class="nbp-mobs nbf-mobs"><button class="nms-pick nbf-new ${d && d.create ? "on" : ""}" data-x-act="fnew">${itemIcon("nether_star")}<b>${t("x.nyxmobs.f.new")}</b><small>${t("x.nyxmobs.f.newSub")}</small></button>${list.map((m) => `<button class="nms-pick ${d && !d.create && d.id === m.id ? "on" : ""}" data-x-act="fpick" data-x-arg="${esc(m.id)}">${itemIcon(NB.egg(m))}<b>${esc(NB.name(m))}</b><small>${m.health != null ? t("x.nyxmobs.hpN", { n: fmtNum(m.health) }) : esc(m.type || "")}</small></button>`).join("")}</div>`;
    if (!d) return `<div class="nbp">${cells}${X.card(null, `<div class="npr-idle plain">${itemIcon("mace", "xl")}<b>${t("x.nyxmobs.f.idleT")}</b><p>${t("x.nyxmobs.f.idle")}</p></div>`)}</div>`;
    return `<div class="nbp">${cells}
      <div class="nbf">
        <div class="nbf-main">
          ${X.card(t("x.nyxmobs.f.who"), `<div class="nbf-id">
            <label>${t("x.nyxmobs.nameF")}<input class="input" data-x-input="fname" value="${esc(d.name)}" placeholder="&lt;#b266ff&gt;The Hollow King"></label>
            <label>${t("x.nyxmobs.f.id")}<input class="input mono" data-x-input="fid" value="${esc(d.id)}" ${d.create ? "" : "readonly"} placeholder="hollow_king"></label></div>
            <div class="nbf-preview" id="nbf-preview">${CUST.mc(d.name, "#ffffff", new Map()) || "&nbsp;"}</div>
            <h4 class="np-h">${t("x.nyxmobs.f.type")}</h4><div class="nbf-types">${NBF.TYPES.map((k) => `<button class="nbf-type ${d.type === k ? "on" : ""}" data-x-act="ftype" data-x-arg="${k}" title="${k}">${itemIcon(meEgg(k))}</button>`).join("")}</div>`, { icon: "name_tag" })}
          ${X.card(t("x.nyxmobs.f.stats"), `${NBF.slider("health", t("x.nyxmobs.health"), "golden_apple", d.health, .5, 1024, .5)}${NBF.slider("damage", t("x.nyxmobs.damage"), "iron_sword", d.damage, 0, 200, .5)}${NBF.slider("speed", t("x.nyxmobs.speed"), "feather", d.speed, 0, 1.5, .01)}<label class="nbf-boss"><input type="checkbox" data-x-input="fboss" ${d.boss ? "checked" : ""}><span>${itemIcon("nether_star")}<b>${t("x.nyxmobs.boss")}</b><small>${t("x.nyxmobs.f.bossHint")}</small></span></label>${NBF.barsHtml(s, d)}`, { icon: "golden_apple" })}
          ${X.card(t("x.nyxmobs.drops"), `<div id="nbf-drops">${NBF.dropsHtml(d)}</div>${X.btn(t("x.nyxmobs.f.addDrop"), "fdropadd", { icon: "chest_minecart" })}`, { icon: "chest_minecart" })}
          ${NBE.advanced(s, f)}
        </div>
        <aside class="nbf-side">
          ${X.card(t("x.nyxmobs.f.look"), `${withModel && d.model ? X.model3d("nbf", { height: 300 }) : `<div class="nbf-egg">${itemIcon(meEgg(d.type), "xl")}</div>`}${withModel ? `<label class="nbf-l">${t("x.nyxmobs.f.model")}<select class="input" data-x-input="fmodel"><option value="">${t("x.none")}</option>${(s.mModels || []).map((m) => `<option ${d.model === m.id ? "selected" : ""}>${esc(m.id)}</option>`).join("")}</select></label>` : `<p class="nms-hint">${t("x.nyxmobs.f.noModels")}</p>`}`, { icon: "armor_stand", cls: "me-stage" })}
          ${X.card(t("x.nyxmobs.f.file"), `<pre class="nb-yaml nbf-yaml" id="nbf-yaml">${esc(f.yaml || t("x.nyxmobs.f.yamlHint"))}</pre><div class="np-actions">${X.btn(t("x.nyxmobs.f.check"), "fdry", { icon: "spyglass" })}<button class="btn primary" data-x-act="fsave">${itemIcon("mace")}${t(d.create ? "x.nyxmobs.f.create" : "x.save")}</button></div><div id="nbf-problems"></div>`, { icon: "writable_book" })}
        </aside>
      </div></div>`;
  },
  async after(s) {
    const f = NBF.st(s), d = f.d;
    if (d && !d.create && (f.rawId !== d.id || !s.schema)) {
      f.rawId = d.id;
      const [m, sc] = await Promise.all([X.get(NB.id, `mob/${encodeURIComponent(d.id)}`), s.schema ? s.schema : X.get(NB.id, "schema").catch(() => [])]);
      f.raw = (m && m.raw) || {}; s.schema = sc;
      if (X.cur().tab === "forge") X.render();
      return;
    }
    if (MOD.has("NyxModels") && !s.mModels) {
      const [m, b] = await Promise.all([X.get("nyxmodels", "models").catch(() => []), X.get("nyxmodels", "healthbars").catch(() => [])]);
      s.mModels = m; s.mBars = b;
      if (X.cur().tab === "forge" && (m.length || b.length)) X.render();
      return;
    }
    if (d && d.model && MOD.has("NyxModels")) X.modelDraw("nbf", { page: "nyxmodels", id: d.model });
  },
  showProblems(list) { const b = document.getElementById("nbf-problems"); if (b) b.innerHTML = list && list.length ? `<ul class="md-problems">${list.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""; },
  async post(s, dry) {
    const f = NBF.st(s), d = f.d;
    NBF.showProblems(null);
    let out;
    try { out = await api_post_mob(NBF.body(s, d, dry)); } catch (e) { X.fail(NB.id, e); return; }
    if (out && out.error === "invalid") { NBF.showProblems(out.problems || []); toast(t("x.nyxmobs.err.invalid"), true); return; }
    if (out && out.error) { X.fail(NB.id, new Error(out.error)); return; }
    if (dry) { f.yaml = (out && out.yaml) || ""; const b = document.getElementById("nbf-yaml"); if (b) b.textContent = f.yaml; return; }
    toast(t(d.create ? "x.nyxmobs.f.created" : "x.nyxmobs.saved", { id: d.id }));
    s.mobs = await X.get(NB.id, "mobs");
    const m = NB.mobs(s).find((x) => x.id === d.id); f.d = m ? NBF.of(m) : d; f.yaml = null; f.rawId = null; X.render();
  },
  actions: {
    fpick: (el, s) => { const f = NBF.st(s), m = NB.mobs(s).find((x) => x.id === el.dataset.xArg); if (m) { f.d = NBF.of(m); f.yaml = null; f.raw = null; f.rawId = null; X.render(); } },
    fnew: (el, s) => { const f = NBF.st(s); f.d = NBF.fresh(); f.yaml = null; X.render(); },
    ftype: (el, s) => { NBF.st(s).d.type = el.dataset.xArg; X.render(); },
    fbar: (el, s) => { NBF.st(s).d.healthbar = el.dataset.xArg; X.render(); },
    fdropadd: (el, s) => { const d = NBF.st(s).d; d.drops.push({ item: "bone", min: 1, max: 1, chance: 1 }); document.getElementById("nbf-drops").innerHTML = NBF.dropsHtml(d); },
    fdropdel: (el, s) => { const d = NBF.st(s).d; d.drops.splice(Number(el.dataset.xArg), 1); document.getElementById("nbf-drops").innerHTML = NBF.dropsHtml(d); },
    fdry: (el, s) => NBF.post(s, true),
    fsave: (el, s) => NBF.post(s, false),
    goforge: (el, s) => { const m = NB.sel(s); const f = NBF.st(s); if (m) { f.d = NBF.of(m); f.yaml = null; } location.hash = X.href(NB.id, "forge"); },
  },
  inputs: {
    fname: (v, el, s) => { NBF.st(s).d.name = v; const b = document.getElementById("nbf-preview"); if (b) b.innerHTML = CUST.mc(v, "#ffffff", new Map()) || "&nbsp;"; },
    fid: (v, el, s) => { NBF.st(s).d.id = v.toLowerCase().replace(/[^a-z0-9_]/g, "_"); },
    fstat: (v, el, s) => { const k = el.dataset.k, n = Number(v); NBF.st(s).d[k] = n; document.querySelectorAll(`[data-x-input="fstat"][data-k="${k}"]`).forEach((x) => { if (x !== el) x.value = n; }); },
    fboss: (v, el, s) => { NBF.st(s).d.boss = el.checked; },
    fmodel: (v, el, s) => { NBF.st(s).d.model = v; X.render(); },
    fdrop: (v, el, s) => { const x = NBF.st(s).d.drops[Number(el.dataset.i)], k = el.dataset.k; x[k] = k === "item" ? v.trim() : Number(v); if (k === "chance") el.nextElementSibling.textContent = `${Math.round(x.chance * 100)} %`; },
  },

  /* ---------- l'arène ---------- */
  A: { poll: null, last: null, demoT: 0 },
  mobOf(s, id) { return NB.mobs(s).find((m) => m.id === id) || null; },
  arenaTab(s) {
    const st = NBF.A.last, running = st && st.running, sel = s.arenaMob || (NB.mobs(s).find((m) => m.boss) || NB.mobs(s)[0] || {}).id, players = NAMES;
    return `<div class="nba">
      <div class="nbp-mobs">${NB.mobs(s).map((m) => `<button class="nms-pick ${m.id === sel ? "on" : ""}" data-x-act="apick" data-x-arg="${esc(m.id)}" ${running ? "disabled" : ""}>${itemIcon(NB.egg(m))}<b>${esc(NB.name(m))}</b><small>${m.boss ? t("x.nyxmobs.boss") : t("x.nyxmobs.hpN", { n: fmtNum(m.health ?? 0) })}</small></button>`).join("")}</div>
      <section class="card nba-stage ${running ? "live" : ""}" id="nba-stage">${NBF.stageHtml(s, sel, st)}</section>
      <div class="nba-row">
        ${X.card(t("x.nyxmobs.a.hits"), `<div class="nba-feed" id="nba-feed">${NBF.feedHtml(st)}</div>`, { icon: "iron_sword" })}
        ${X.card(t("x.nyxmobs.a.skills"), `<div class="nba-skills" id="nba-skills">${NBF.skillsHtml(st)}</div>`, { icon: "blaze_powder" })}
        ${X.card(t("x.nyxmobs.a.rate"), `<canvas class="nba-chart" id="nba-chart" width="520" height="190"></canvas>`, { icon: "repeater" })}
      </div>
      <label class="nba-who">${t("x.nyxmobs.a.player")}<select class="input" id="nba-player" ${players.length ? "" : "disabled"}>${players.map((p) => `<option>${esc(p)}</option>`).join("") || `<option>${t("x.nyxmobs.a.noPlayer")}</option>`}</select></label>
    </div>`;
  },
  stageHtml(s, sel, st) {
    const running = st && st.running, m = NBF.mobOf(s, (running && st.mob) || sel) || {}, hp = running ? st.health : m.health ?? 0, max = running ? st.maxHealth : m.health ?? 1, pct = max ? Math.max(0, hp / max) * 100 : 0;
    const secs = running ? st.seconds || 0 : 0, total = running ? st.total || 0 : 0;
    return `<div class="nba-hero"><span class="nba-hx">${itemIcon(NB.egg(m))}</span>
      <div class="nba-id"><b class="nba-name">${(running && st.name) ? CUST.mc(st.name, "#ffffff", new Map()) : esc(NB.name(m))}</b>
        <small>${running && st.phaseName ? `${t("x.nyxmobs.a.phase")} : ${CUST.mc(st.phaseName, "#f5c74b", new Map())}` : running ? t("x.nyxmobs.a.fighting") : t("x.nyxmobs.a.ready")}</small></div>
      <div class="nba-act">${running ? X.btn(t("x.nyxmobs.a.stop"), "astop", { kind: "danger", icon: "barrier" }) : `<button class="btn primary nba-go" data-x-act="astart" ${NAMES.length ? "" : "disabled"}>${itemIcon("netherite_sword")}${t("x.nyxmobs.a.start")}</button>`}</div></div>
      <div class="nba-life"><div class="nba-bar"><i style="width:${pct}%"></i>${(m.phases || []).map((p) => `<u style="left:${parseFloat(p.below) || 0}%" title="${esc(CUST.plain(p.name || ""))}"></u>`).join("")}</div><b>${fmtNum(Math.ceil(hp))} / ${fmtNum(Math.ceil(max))}</b></div>
      <div class="nba-kpis">${[["clock_00", `${fmtNum(secs, 1)} s`, t("x.nyxmobs.a.time")], ["iron_sword", fmtNum(Math.round(total)), t("x.nyxmobs.a.total")], ["blaze_powder", secs > 0 ? fmtNum(total / secs, 1) : "0", t("x.nyxmobs.a.dps")], ["arrow", fmtNum(running ? st.count || 0 : 0), t("x.nyxmobs.a.count")]].map(([ic, v, l]) => `<div class="nm-tile">${itemIcon(ic)}<div><b>${esc(v)}</b><small>${l}</small></div></div>`).join("")}</div>
      ${!NAMES.length && !running ? `<p class="nms-hint">${t("x.nyxmobs.a.needPlayer")}</p>` : ""}`;
  },
  feedHtml(st) {
    const hits = st && st.running ? (st.hits || []).slice(-12).reverse() : [];
    return hits.map((h) => `<div class="nba-hit ${h.skill ? "skill" : ""}"><b>-${fmtNum(h.amount, 1)}</b><span>${esc(h.source || "?")}</span>${h.skill ? `<em>${esc(h.skill)}</em>` : ""}</div>`).join("") || X.empty("x.nyxmobs.a.noHits", "shield");
  },
  skillsHtml(st) {
    const all = st && st.running ? Object.entries(st.skills || {}).sort((a, b) => b[1] - a[1]) : [], max = all.length ? all[0][1] : 1;
    return all.map(([id, n]) => `<div class="nm-costrow nba-sk ${st.lastSkill === id ? "on" : ""}">${itemIcon("blaze_powder")}<span>${esc(id)}</span><u><i style="width:${(n / max) * 100}%"></i></u><b>× ${n}</b></div>`).join("") || X.empty("x.nyxmobs.a.noSkills", "blaze_powder");
  },
  chart(st) {
    const c = document.getElementById("nba-chart"); if (!c) return;
    const g = c.getContext("2d"); g.clearRect(0, 0, c.width, c.height);
    const hits = st && st.running ? st.hits || [] : []; if (!hits.length) return;
    const t0 = hits[0].at, N = 20, by = new Array(N).fill(0), span = Math.max(1000, hits[hits.length - 1].at - t0 + 1);
    hits.forEach((h) => { by[Math.min(N - 1, Math.floor(((h.at - t0) / span) * N))] += h.amount; });
    const max = Math.max(...by, 1), w = c.width / N;
    g.fillStyle = "#f87171"; by.forEach((v, i) => { const h = (v / max) * (c.height - 8); g.fillRect(Math.round(i * w) + 2, c.height - h, Math.round(w) - 4, h); });
  },
  paintArena(s) {
    const st = NBF.A.last, sel = s.arenaMob || (NB.mobs(s).find((m) => m.boss) || NB.mobs(s)[0] || {}).id;
    const a = document.getElementById("nba-stage"), f = document.getElementById("nba-feed"), k = document.getElementById("nba-skills");
    if (!a) return;
    a.classList.toggle("live", !!(st && st.running)); a.innerHTML = NBF.stageHtml(s, sel, st); f.innerHTML = NBF.feedHtml(st); k.innerHTML = NBF.skillsHtml(st); NBF.chart(st);
  },
  arenaAfter(s) {
    clearInterval(NBF.A.poll);
    const tick = async () => {
      if (X.cur().id !== NB.id || X.cur().tab !== "arena") { clearInterval(NBF.A.poll); return; }
      try { const was = NBF.A.last && NBF.A.last.running; NBF.A.last = await X.get(NB.id, "test/state"); if (was || NBF.A.last.running) NBF.paintArena(s); } catch { clearInterval(NBF.A.poll); }
    };
    tick(); NBF.A.poll = setInterval(tick, 500);
  },
  arenaActions: {
    apick: (el, s) => { s.arenaMob = el.dataset.xArg; X.render(); },
    astart: async (el, s) => {
      const mob = s.arenaMob || (NB.mobs(s).find((m) => m.boss) || NB.mobs(s)[0]).id, player = document.getElementById("nba-player").value;
      await X.post(NB.id, "test/start", { mob, player }); NBF.A.last = await X.get(NB.id, "test/state");
      if (!NBF.A.last.running) { toast(t("x.nyxmobs.a.ended"), true); return; } // un monstre disparaît aussitôt sur un serveur en Paisible
      toast(t("x.nyxmobs.a.started")); X.render();
    },
    astop: async () => { await X.post(NB.id, "test/stop"); toast(t("x.nyxmobs.a.stopped")); NBF.A.last = { running: false }; X.render(); },
  },
};
/** mob/save répond 200 avec { error, problems } : on veut ces « problems », pas une exception. */
async function api_post_mob(body) { return api.mode !== "live" ? X.post(NB.id, "mob/save", body) : api.post("/api/module/NyxMobs/mob/save", body); }
