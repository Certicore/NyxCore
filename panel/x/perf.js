/* NyxCore — page Performance.
   Bilan du serveur, analyse en direct, liste des chunks, page d'un chunk (son terrain en voxel), optimisations réversibles.
   Données : /api/perf/<route> (perf/Perf.java) ; un faux rapport sans le plugin (maquette). */
"use strict";

const LAG_ID = "perf";
const LAG = { status: null, report: null, opts: [], detail: {}, world: null, poll: null, demo: null };
const lagT = (k, v) => t(`x.perf.${k}`, v);
const lagName = (k) => (tHas(`x.perf.src.${k.id}`) ? t(`x.perf.src.${k.id}`) : k.name || k.id);
const lagTip = (k) => (tHas(`x.perf.src.${k.id}.tip`) ? t(`x.perf.src.${k.id}.tip`) : k.tip || "");
const lagImpact = (c) => t(`x.perf.impact.${c.impact}`);
const lagHere = () => location.hash.startsWith(`#/x/${LAG_ID}`);

/* ---------- données ---------- */
async function lagLoad(full = true) {
  if (api.mode !== "live") { lagDemo(); return; }
  LAG.status = await X.get(LAG_ID, "status");
  if (full) {
    const [rep, opts] = await Promise.all([X.get(LAG_ID, "report"), X.get(LAG_ID, "optimizations")]);
    LAG.report = rep.report ? rep : null; LAG.opts = opts;
  }
}
async function lagPost(route, body, okMsg) {
  if (api.mode !== "live") { toast(okMsg || lagT("done")); lagDemoAct(route, body); LAG.detail = {}; lagRender(); return; }
  try {
    await X.post(LAG_ID, route, body);
    LAG.detail = {};
    toast(okMsg || lagT("done"));
    if (route === "scan") { setTimeout(async () => { await lagLoad(); lagRender(); }, 300); lagWatch(); return; }
    await lagLoad(); lagRender();
  } catch (e) { if (route === "scan") LAG.status.scanning = false; X.fail(LAG_ID, e); lagRender(); }
}
/** Pendant une analyse : état chaque seconde, puis rapport complet à la fin. */
function lagWatch() {
  clearInterval(LAG.poll);
  LAG.poll = setInterval(async () => {
    if (!lagHere()) { clearInterval(LAG.poll); return; }
    if (api.mode !== "live") return;
    try { await lagLoad(false); } catch { clearInterval(LAG.poll); return; }
    lagScanUi();
    if (!LAG.status.scanning) { clearInterval(LAG.poll); await lagLoad(); LAG.detail = {}; lagRender(); toast(lagT("finished")); }
  }, 1000);
}

/* ---------- faux rapport (maquette sans plugin) ---------- */
const DEMO_CAUSES = [["hoppers", "Entonnoirs", "hopper", "Un entonnoir vérifie au-dessus de lui à chaque tick. Mettez des blocs pleins (ou des composteurs) au-dessus des entonnoirs qui ne servent pas."],
  ["redstone", "Redstone", "redstone", "Une horloge redstone tourne en continu. Coupez-la quand personne ne s'en sert, ou ralentissez-la."],
  ["villagers", "Villageois", "emerald", "Les créatures les plus coûteuses : elles cherchent sans arrêt lits, métiers et chemins."],
  ["animals", "Animaux", "wheat", "Chaque animal réfléchit et bouge à chaque tick. Répartissez les grands élevages."],
  ["items", "Objets au sol", "rotten_flesh", "Les objets au sol tournent jusqu'à leur disparition. Souvent une ferme dont la collecte est pleine."],
  ["pistons", "Pistons", "piston", "Des pistons qui bougent sans arrêt : une machine qui tourne à vide."],
  ["spawners", "Générateurs", "spawner", "Un générateur actif fait apparaître des créatures en continu."],
  ["vehicles", "Wagonnets", "hopper_minecart", "Les tas de wagonnets sont un grand classique du lag."]];
function lagDemo() {
  if (LAG.demo) return;
  const chunks = [], rnd = (a, b) => a + Math.random() * (b - a);
  const hot = [[12, -8], [3, 5], [-6, 2], [20, 14], [-15, -11]];
  let rank = 0;
  hot.forEach(([cx, cz], h) => {
    for (let i = 0; i < 9; i++) {
      const x = cx + Math.round(rnd(-2, 2)), z = cz + Math.round(rnd(-2, 2));
      if (chunks.some((c) => c.x === x && c.z === z)) continue;
      const score = (h === 0 ? 1300 : 700 / (h + 1)) * (i === 0 ? 1 : rnd(.08, .5));
      const picks = [...DEMO_CAUSES].sort(() => Math.random() - .5).slice(0, 2 + (i % 3));
      chunks.push({ x, z, world: "world", score, causes: picks.map(([id, name, icon, tip], k) => ({ id, name, icon, tip, points: score * (k === 0 ? .55 : .45 / picks.length), value: `${Math.round(rnd(4, 90))}`, activity: id === "redstone" || id === "pistons" })),
        types: [{ type: "cow", count: Math.round(rnd(3, 60)) }, { type: "villager", count: Math.round(rnd(0, 12)) }], spot: i === 0 ? { source: "redstone", x: x * 16 + 7, y: 70, z: z * 16 + 4, perMinute: 2400 } : null,
        optimized: null, plan: ["hoppers", "rest-mobs"] });
    }
  });
  chunks.sort((a, b) => b.score - a.score).forEach((c) => { c.rank = ++rank; const im = c.score > 900 ? ["critical", "CRITIQUE", "#FF3B3B"] : c.score > 300 ? ["high", "ÉLEVÉ", "#FF8A2B"] : c.score > 100 ? ["medium", "MOYEN", "#FFD23F"] : ["low", "FAIBLE", "#5FD35F"]; [c.impact, c.impactName, c.color] = im; });
  const tot = {}; chunks.forEach((c) => c.causes.forEach((k) => { tot[k.id] = tot[k.id] || { id: k.id, name: k.name, icon: k.icon, points: 0 }; tot[k.id].points += k.points; }));
  LAG.demo = true;
  LAG.report = { report: true, finishedAt: Date.now() - 6 * 60000, seconds: 60, chunksScanned: 1284, entities: 2913, tiles: 4120, tps: 18.9, mspt: 41.2,
    totalScore: chunks.reduce((s, c) => s + c.score, 0) * 1.2, listed: chunks.length, top5Share: .62, chunks, causes: Object.values(tot).sort((a, b) => b.points - a.points) };
  LAG.status = { scanning: false, secondsLeft: 0, optimized: 1, canUndo: true, advice: [["tps", "ok", 19.6, 20], ["mspt", "warn", 41.2, 50], ["memory", "ok", 2840, 8192], ["heap", "ok", 8192, 2048], ["view", "ok", 10, 12], ["entities", "warn", 2913, 2500], ["chunks", "ok", 1284, 21000]].map(([id, level, value, limit]) => ({ id, level, value, limit })).concat([{ id: "simulation", level: "warn", value: 10, limit: 8, fix: true, lowered: false, target: 6 }]) };
  chunks[2].optimized = { measures: ["hoppers", "rest-mobs"], since: Date.now() - 20 * 60000, by: "Hugo", rested: 4 };
  LAG.opts = [{ world: "world", x: chunks[2].x, z: chunks[2].z, ...chunks[2].optimized }];
}
function lagDemoAct(route, body) {
  const c = LAG.report?.chunks.find((k) => k.rank === body?.rank);
  if (route === "optimize" && c) c.optimized = { measures: c.plan, since: Date.now(), by: api.me.name, rested: 3 };
  if (route === "off" && c) c.optimized = null;
  if (route === "top") LAG.report.chunks.slice(0, 5).forEach((k) => { k.optimized = k.optimized || { measures: k.plan, since: Date.now(), by: api.me.name, rested: 2 }; });
  if (route === "offall") LAG.report.chunks.forEach((k) => (k.optimized = null));
  if (route === "scan") {
    LAG.status.scanning = true; LAG.status.secondsLeft = Number(body.seconds) || 60;
    clearInterval(LAG.poll);
    LAG.poll = setInterval(() => { LAG.status.secondsLeft--; lagScanUi(); if (LAG.status.secondsLeft <= 0) { clearInterval(LAG.poll); LAG.status.scanning = false; LAG.report.finishedAt = Date.now(); lagRender(); toast("Analyse terminée"); } }, 1000);
  }
  LAG.opts = LAG.report.chunks.filter((k) => k.optimized).map((k) => ({ world: k.world, x: k.x, z: k.z, ...k.optimized }));
}

/* ---------- vue ---------- */
const lagMeasure = (m) => (tHas(`x.perf.m.${m}`) ? lagT(`m.${m}`) : m);
const fmtN = (n) => Math.round(n).toLocaleString(lang());
const lagGo = (rank) => { location.hash = X.href(LAG_ID, "map", rank); };

/* la page d'ensemble : l'état du serveur, puis la liste des chunks */
function lagView() {
  const r = LAG.report, s = LAG.status;
  const worlds = r ? [...new Set(r.chunks.map((c) => c.world))] : [];
  if (!LAG.world || !worlds.includes(LAG.world)) LAG.world = worlds[0] || null;
  const mspt = api.state.mspt.at(-1) ?? 0, tps = api.state.tps.at(-1) ?? 20;
  const list = r ? r.chunks.filter((c) => c.world === LAG.world) : [];
  return `
  <section class="ls-hero card">
    <div class="ls-title"><p>${r ? lagT("lastScan", { ago: ago(r.finishedAt), c: fmtN(r.chunksScanned), e: fmtN(r.entities), t: fmtN(r.tiles) }) : lagT("noScan")}</p></div>
    <div class="ls-gauges">
      <div class="ls-gauge"><b id="ls-tps">${tps.toFixed(1)}</b><small>${lagT("tpsNow")}</small></div>
      <div class="ls-gauge ${mspt > 50 ? "bad" : mspt > 35 ? "mid" : ""}"><b id="ls-mspt">${mspt.toFixed(1)}</b><small>${lagT("msptNow")}</small></div>
      ${r ? `<div class="ls-gauge"><b>${r.mspt > 0 ? r.mspt.toFixed(1) : "–"}</b><small>${lagT("msptScan")}</small></div><div class="ls-gauge"><b>${Math.round(r.top5Share * 100)} %</b><small>${lagT("top5")}</small></div>` : ""}
    </div>
    <div class="ls-scan" id="ls-scan">${lagScanBox()}</div>
  </section>
  ${r ? `
  <section class="card ls-rank">
    <div class="ls-rank-head"><h2>${lagT("worst")}</h2>
      ${worlds.length > 1 ? `<div class="chips">${worlds.map((w) => `<button class="chip ${w === LAG.world ? "on" : ""}" data-lsworld="${esc(w)}">${esc(w)}</button>`).join("")}</div>` : ""}
      <span class="more"><button class="btn primary" data-ls="top">${lagT("top5btn")}</button></span></div>
    <div class="ls-list">${list.map(lagRow).join("") || `<p class="dim">${lagT("noChunks")}</p>`}</div>
  </section>
  ${lagAdvice(s)}
  <section class="ls-row">
    <div class="card"><h2>${lagT("causes")}</h2>
      <div class="ls-causes">${(() => { const max = r.causes[0]?.points || 1, tot = r.causes.reduce((a, k) => a + k.points, 0) || 1; return r.causes.slice(0, 7).map((k) => `
        <div class="ls-cause">${itemIcon(k.icon)}<span>${esc(lagName(k))}</span><span class="ls-bar"><i style="width:${(k.points / max) * 100}%"></i></span><b>${Math.round((k.points / tot) * 100)} %</b></div>`).join(""); })()}</div>
    </div>
    <div class="card"><h2>${lagT("opts")} <span class="more">${LAG.opts.length ? `<button class="btn ghost" data-ls="offall">${lagT("removeAll")}</button>` : ""}</span></h2>
      ${LAG.opts.length ? LAG.opts.slice(0, 6).map((o) => `<div class="ls-opt"><b>${esc(o.world)} ${o.x}, ${o.z}</b><small>${o.measures.map(lagMeasure).join(" · ")} · ${lagT("restN", { n: o.rested })} · ${ago(o.since)}</small></div>`).join("")
        : `<p class="dim" style="font-size:13px">${lagT("optsNone")}</p>`}
      ${s.canUndo ? `<button class="btn" data-ls="undo" style="margin-top:12px">${lagT("undo")}</button>` : ""}
    </div>
  </section>` : `
  ${lagAdvice(s)}
  <section class="ls-empty card">${itemIcon("spyglass", "xl")}<h2>${lagT("emptyTitle")}</h2><p>${lagT("emptyText")}</p></section>`}`;
}
/** Une ligne de la liste : rang, position, ce qui pèse (objets du jeu), points, gravité. */
function lagRow(c) {
  const maxScore = LAG.report.chunks[0].score;
  return `<button class="ls-item" data-lsrank="${c.rank}" style="--ic:${c.color}">
    <span class="ls-rk">#${c.rank}</span>
    <span class="ls-it-main"><b>${esc(c.world)} · ${c.x}, ${c.z}</b>
      <span class="ls-why">${c.causes.slice(0, 4).map((k) => `<span>${itemIcon(k.icon)}${esc(lagName(k))}</span>`).join("")}</span></span>
    <span class="ls-score"><b>${fmtN(c.score)}</b><span class="ls-bar"><i style="width:${Math.max(4, (c.score / maxScore) * 100)}%"></i></span></span>
    ${c.optimized ? `<span class="tag ok">${lagT("optimized")}</span>` : `<span class="tag" style="color:${c.color}">${esc(lagImpact(c))}</span>`}
    <i class="ls-go-arrow">›</i>
  </button>`;
}

/* la page d'un chunk : le vrai terrain en voxel avec lui et ses voisins, et tout ce qu'on sait */
function lagChunkView(rank) {
  const c = LAG.report && LAG.report.chunks.find((x) => x.rank === Number(rank));
  if (!c) return `<section class="ls-empty card">${itemIcon("barrier", "xl")}<h2>${lagT("err.no_chunk")}</h2><p><a class="btn" href="${X.href(LAG_ID, "map")}">${lagT("backList")}</a></p></section>`;
  const d = LAG.detail[c.rank], opt = c.optimized, s = LAG.status;
  const piece = (x, egg) => `<div class="ls-in">${egg ? itemIcon(lagThing(x.type)) : itemIcon(x.type)}<div><b>${fmtN(x.count)}</b><small>${esc(niceName(x.type))}${x.resting ? ` · ${lagT("restN", { n: x.resting })}` : ""}</small></div></div>`;
  const inside = !d ? X.loading() : !d.loaded ? `<p class="dim">${lagT("notLoaded")}</p>`
    : (d.entities.length || d.blocks.length) ? `<div class="ls-ins">${d.entities.map((x) => piece(x, true)).join("")}${d.blocks.map((x) => piece(x, false)).join("")}</div>` : `<p class="dim">${lagT("nothingInside")}</p>`;
  const spots = !d ? "" : d.spots.length ? d.spots.slice(0, 8).map((p) => `<div class="ls-spot">${itemIcon(LAG_SPOT[p.source] || "redstone")}<span>${esc(lagName({ id: p.source }))}</span><code>${p.x} ${p.y} ${p.z}</code><b>${fmtN(p.perMinute)} /min</b></div>`).join("") : `<p class="dim">${lagT("noSpots")}</p>`;
  const near = !d ? "" : d.near.length ? d.near.map((n) => `<button class="ls-near" data-lsrank="${n.rank}" style="--ic:${n.color}"><span class="ls-rk">#${n.rank}</span><span>${n.x}, ${n.z}</span><b>${fmtN(n.score)}</b><i class="ls-go-arrow">›</i></button>`).join("") : `<p class="dim">${lagT("noNear")}</p>`;
  return `
  <section class="ls-ch-head card" style="--ic:${c.color}">
    <a class="x-back" href="${X.href(LAG_ID, "map")}">‹ ${lagT("backList")}</a>
    <div class="ls-ch-id"><span class="ls-d-rank">#${c.rank}</span>
      <div><h2>${esc(c.world)} · ${c.x}, ${c.z}</h2><p class="mono dim">${lagT("blocks", { a: c.x * 16, b: c.x * 16 + 15, c: c.z * 16, d: c.z * 16 + 15 })}</p></div>
      <span class="ls-impact" style="background:${c.color}">${esc(lagImpact(c))}</span>
      <div class="ls-d-score"><b>${fmtN(c.score)}</b><small>${lagT("points")}</small></div>
      ${opt ? `<span class="tag ok">${lagT("optimizedAgo", { ago: ago(opt.since) })}</span>` : ""}
    </div>
    <div class="ls-d-actions">
      ${opt ? `<button class="btn" data-ls="off" data-r="${c.rank}">${lagT("removeOpt")}</button>` : `<button class="btn primary" data-ls="optimize" data-r="${c.rank}">${lagT("optimize")}</button>`}
      <button class="btn" data-ls="merge" data-r="${c.rank}">${lagT("merge")}</button>
      <button class="btn" data-ls="tp" data-r="${c.rank}">${lagT("tp")}</button>
      ${s.canUndo ? `<button class="btn ghost" data-ls="undo">${lagT("undo")}</button>` : ""}
    </div>
    <p class="dim ls-ch-note">${opt ? lagT("byLine", { m: opt.measures.map(lagMeasure).join(" · "), n: opt.rested, by: esc(opt.by) }) : lagT("explain")}</p>
  </section>
  <section class="ls-ch-main">
    <div class="ls-ch-col">
      ${X.card(lagT("mapTitle"), X.voxel("perf-chunk", { height: 560 }), { icon: "filled_map", cls: "ls-ch-map" })}
      ${X.card(lagT("nearTitle"), `<div class="ls-nears">${near}</div>`, { icon: "compass_00" })}
    </div>
    <div class="ls-ch-col">
      ${X.card(lagT("whyTitle"), `<div class="ls-d-causes">${c.causes.map((k) => `
        <div class="ls-d-cause">${itemIcon(k.icon)}<div><b>${esc(lagName(k))} <span class="dim">· ${esc(fmtN(k.value))}${k.activity ? " /min" : ""}</span></b><p>${esc(lagTip(k))}</p></div><span class="ls-pts">${fmtN(k.points)}</span></div>`).join("")}</div>`, { icon: "spyglass" })}
      ${X.card(lagT("insideTitle"), inside, { icon: "chest_minecart" })}
      ${X.card(lagT("spotsTitle"), `<div class="ls-spots">${spots}</div>`, { icon: "redstone" })}
    </div>
  </section>`;
}
const LAG_THING = { item: "apple", experience_orb: "experience_bottle" };
/** L'icône d'une entité : son œuf si elle en a un, sinon son objet (wagonnets, bateaux…). */
const lagThing = (type) => LAG_THING[type] || (texUrl(`${type}_spawn_egg`) || !texUrl(type) ? meEgg(type) : type);
const LAG_SPOT = { redstone: "redstone", transfers: "hopper", pistons: "piston", spawns: "zombie_spawn_egg", explosions: "tnt" };
/** Après l'affichage de la page d'un chunk : ses détails si besoin, puis le terrain 5 × 5 chunks et les repères. */
async function lagChunkAfter(rank) {
  const c = LAG.report && LAG.report.chunks.find((x) => x.rank === Number(rank));
  if (!c) return;
  if (!LAG.detail[c.rank]) {
    if (LAG.loadingDetail === c.rank) return;
    LAG.loadingDetail = c.rank;
    try { LAG.detail[c.rank] = await X.get(LAG_ID, "chunk", { rank: c.rank }); } catch (e) { X.fail(LAG_ID, e); LAG.detail[c.rank] = { loaded: false, spots: [], near: [], entities: [], blocks: [] }; }
    LAG.loadingDetail = null;
    if (lagHere()) X.render();
    return;
  }
  const d = LAG.detail[c.rank], x0 = (c.x - 2) * 16, z0 = (c.z - 2) * 16, x1 = (c.x + 3) * 16 - 1, z1 = (c.z + 3) * 16 - 1, h = [-64, 320];
  const bx = (cx, cz) => ({ min: [cx * 16, h[0], cz * 16], max: [cx * 16 + 15, h[1], cz * 16 + 15] });
  const boxes = [{ id: "c", ...bx(c.x, c.z), color: c.color, label: `#${c.rank}`, on: true },
    ...d.near.map((n) => ({ id: `n${n.rank}`, ...bx(n.x, n.z), color: n.color, label: `#${n.rank}`, on: false }))];
  const pin = (id, x, icon, label) => ({ id, at: [x.x, x.y + 1, x.z], color: c.color, icon, label });
  const markers = [...d.spots.slice(0, 4).map((p, i) => pin(`s${i}`, p, LAG_SPOT[p.source] || "redstone", `${lagName({ id: p.source })} · ${fmtN(p.perMinute)}/min`)),
    ...d.entities.slice(0, 4).map((x, i) => pin(`e${i}`, x, lagThing(x.type), `${x.count} × ${niceName(x.type)}`)),
    ...d.blocks.slice(0, 4).map((x, i) => pin(`b${i}`, x, x.type, `${x.count} × ${niceName(x.type)}`))];
  X.voxelDraw("perf-chunk", { page: LAG_ID, world: c.world, area: [x0, z0, x1, z1], boxes, markers, onPick: (id) => { if (id[0] === "n") lagGo(id.slice(1)); } }).catch(() => {});
}

/** Le bilan : ce qui va, ce qui mérite un coup d'œil, et le seul réglage qu'on peut baisser d'un clic. */
function lagAdvice(s) {
  const ICON = { tps: "clock_00", mspt: "repeater", memory: "bundle", heap: "barrel", view: "spyglass", simulation: "ender_eye", entities: "zombie_spawn_egg", chunks: "filled_map" };
  const list = s.advice || [];
  if (!list.length) return "";
  const lv = { ok: "#54d35c", warn: "#f5c74b", bad: "#f87171" };
  const unit = { memory: " Mo", heap: " Mo" };
  return `<section class="ls-adv">${list.map((a) => `<article class="ls-adv-c ${a.level}" style="--l:${lv[a.level] || lv.ok}">
      ${itemIcon(ICON[a.id] || "paper")}<div><small>${lagT(`adv.${a.id}`)}</small><b>${fmtN(a.value)}${unit[a.id] || ""}</b></div>
      <p>${lagT(`adv.${a.id}.${a.level === "ok" ? "ok" : "warn"}`, { v: fmtN(a.value), l: fmtN(a.limit), t: a.target ?? "" })}</p>
      ${a.fix ? `<button class="btn" data-ls="${a.lowered ? "simuback" : "simulow"}">${a.lowered ? lagT("simuBack") : lagT("simuLow", { t: a.target })}</button>` : ""}
    </article>`).join("")}</section>`;
}
function lagScanBox() {
  const s = LAG.status;
  if (s?.scanning) {
    return `<div class="ls-scanning"><svg viewBox="-12 -12 144 144"><circle cx="60" cy="60" r="52" class="bg"/><circle cx="60" cy="60" r="52" class="fg" id="ls-ring"/></svg>
      <div><b id="ls-left">${s.secondsLeft}</b><small>${lagT("seconds")}</small></div></div><span class="ls-scan-label">${lagT("scanning")}</span>`;
  }
  return `<button class="ls-go" data-ls="scan">${lagT("scan")}</button>
    <div class="ls-dur">${[30, 60, 120].map((d) => `<button class="chip ${d === (LAG.dur || 60) ? "on" : ""}" data-lsdur="${d}">${d < 60 ? `${d} s` : `${d / 60} min`}</button>`).join("")}</div>`;
}
function lagScanUi() {
  const box = document.getElementById("ls-scan"); if (!box) return;
  if (LAG.status?.scanning && document.getElementById("ls-left")) {
    document.getElementById("ls-left").textContent = LAG.status.secondsLeft;
    const total = LAG.scanTotal || 60, ring = document.getElementById("ls-ring");
    if (ring) ring.style.strokeDashoffset = `${327 * (LAG.status.secondsLeft / total)}`;
  } else box.innerHTML = lagScanBox();
}

/* ---------- rendu et interactions ---------- */
function lagStart() {
  const rank = X.cur().rest[0];
  if (rank) { lagChunkAfter(rank); return; }
  clearInterval(LAG.gauge);
  LAG.gauge = setInterval(() => {
    if (!document.getElementById("ls-tps")) { clearInterval(LAG.gauge); return; }
    set2("ls-tps", (api.state.tps.at(-1) ?? 20).toFixed(1)); set2("ls-mspt", (api.state.mspt.at(-1) ?? 0).toFixed(1));
  }, 1000);
  if (LAG.status?.scanning && api.mode === "live") lagWatch();
}
function lagRender() { if (lagHere()) X.render(); }
document.addEventListener("click", (e) => {
  if (!lagHere()) return;
  const rk = e.target.closest("[data-lsrank]"); if (rk) { lagGo(rk.dataset.lsrank); return; }
  const w = e.target.closest("[data-lsworld]"); if (w) { LAG.world = w.dataset.lsworld; lagRender(); return; }
  const du = e.target.closest("[data-lsdur]"); if (du) { LAG.dur = Number(du.dataset.lsdur); document.getElementById("ls-scan").innerHTML = lagScanBox(); return; }
  const b = e.target.closest("[data-ls]"); if (!b) return;
  const a = b.dataset.ls, rank = Number(b.dataset.r);
  if (a === "scan") { LAG.scanTotal = LAG.dur || 60; LAG.status.scanning = true; LAG.status.secondsLeft = LAG.scanTotal; lagScanUi(); lagPost("scan", { seconds: LAG.scanTotal }, lagT("started")); }
  if (a === "optimize") lagPost("optimize", { rank }, lagT("toastOpt", { n: rank }));
  if (a === "off") lagPost("off", { rank }, lagT("toastOff", { n: rank }));
  if (a === "merge") lagPost("merge", { rank }, lagT("toastMerge", { n: rank }));
  if (a === "top") lagPost("top", { n: 5 }, lagT("toastTop"));
  if (a === "offall") lagPost("offall", {}, lagT("toastOffAll"));
  if (a === "undo") lagPost("undo", {}, lagT("toastUndo"));
  if (a === "tp") lagPost("tp", { rank }, lagT("toastTp"));
  if (a === "simulow") lagPost("simulation", { low: true }, lagT("toastSimLow"));
  if (a === "simuback") lagPost("simulation", { low: false }, lagT("toastSimBack"));
});

X.def(LAG_ID, {
  get name() { return t("page.perf"); },
  color: "#22d3ee", icon: "spyglass", photo: "nyx-tableau", api: "/api/perf", right: "perf",
  async load() { await lagLoad(); },
  kpis: () => { const r = LAG.report; return [["filled_map", r ? r.chunksScanned : 0, lagT("kpi.chunks")], ["zombie_spawn_egg", r ? r.entities : 0, lagT("kpi.entities")], ["redstone", r ? r.tiles : 0, lagT("kpi.tiles")], ["clock_00", LAG.status ? LAG.status.optimized : 0, lagT("kpi.opts")]]; },
  tabs: [{ id: "map", icon: "spyglass", label: "page.perf", render: (s, rest) => (rest && rest[0] ? lagChunkView(rest[0]) : lagView()), after: lagStart }],
  actions: {},
  /* maquette : la fiche d'un chunk, à partir du faux rapport */
  demo(method, path, body) {
    if (method !== "GET" || path !== "chunk") return undefined;
    const c = LAG.report.chunks.find((x) => x.rank === Number(body.rank)), cx = c.x * 16 + 8, cz = c.z * 16 + 8, y = 66;
    return { ...c, loaded: true,
      spots: [["transfers", 2, 4, 1200], ["redstone", -3, 2, 840], ["pistons", 5, -3, 240]].map(([source, dx, dz, perMinute]) => ({ source, x: cx + dx, y, z: cz + dz, perMinute })),
      entities: c.types.map((x, i) => ({ type: x.type, count: x.count, x: cx - 4 + i * 4, y, z: cz - 3, resting: 0 })),
      blocks: [["hopper", 14], ["furnace", 6], ["spawner", 1]].map(([type, count], i) => ({ type, count, x: cx + 2 + i * 2, y, z: cz + 3, resting: 0 })),
      near: LAG.report.chunks.filter((n) => n !== c && n.world === c.world && Math.abs(n.x - c.x) <= 2 && Math.abs(n.z - c.z) <= 2).map((n) => ({ rank: n.rank, x: n.x, z: n.z, score: n.score, impact: n.impact, color: n.color })) };
  },
});
V.perf = () => { setTimeout(() => location.replace("#/x/perf"), 0); return ""; };
