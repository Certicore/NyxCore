/* Nouveau design : le Tableau. Le premier écran est celui de la maquette
   (4 mesures, courbe des 30 minutes, balise, mondes) ; ce que l'ancien tableau montrait en plus (le serveur et son MOTD,
   l'activité, les modules de la suite) est juste dessous (touche A). */
import { $, page, strings, title, item, dg, hex, level, now, worlds, countTo, spark, clamp, scene, backHints, keys } from "../core.js";
import { actor } from "./journal.js";

strings({
  en: { "n2.tb.tick": "Tick time", "n2.tb.memPct": "{n}% used", "n2.tb.playersOnline": "Players online", "n2.tb.peak": "(peak: {n})", "n2.tb.ago": "{n} min ago", "n2.tb.now": "now",
    "n2.tb.beacon": "The beacon", "n2.tb.beacon.ok": "White beam: ticks are on time. It turns amber when the server slows down, red when it lags.",
    "n2.tb.beacon.warn": "Amber beam: the server is slowing down.", "n2.tb.beacon.bad": "Red beam: the server is lagging.",
    "n2.tb.worlds": "Worlds", "n2.tb.pl": { one: "player", other: "players" }, "n2.tb.worldSub": "{chunks} chunks · {ents} entities", "n2.tb.noWorld": "No world to show yet.",
    "n2.tb.server": "Your server", "n2.tb.below": "Server, activity and modules" },
  fr: { "n2.tb.tick": "Temps d'un tick", "n2.tb.memPct": "{n} % utilisée", "n2.tb.playersOnline": "Joueurs en ligne", "n2.tb.peak": "(pic : {n})", "n2.tb.ago": "il y a {n} min", "n2.tb.now": "maintenant",
    "n2.tb.beacon": "La balise", "n2.tb.beacon.ok": "Faisceau blanc : les ticks sont à l'heure. Il passe à l'ambre quand le serveur ralentit, au rouge quand il rame.",
    "n2.tb.beacon.warn": "Faisceau ambre : le serveur ralentit.", "n2.tb.beacon.bad": "Faisceau rouge : le serveur rame.",
    "n2.tb.worlds": "Mondes", "n2.tb.pl": { one: "joueur", other: "joueurs" }, "n2.tb.worldSub": "{chunks} chunks · {ents} entités", "n2.tb.noWorld": "Aucun monde à montrer pour l'instant.",
    "n2.tb.server": "Ton serveur", "n2.tb.below": "Serveur, activité et modules" },
  es: { "n2.tb.tick": "Duración de un tick", "n2.tb.memPct": "{n} % en uso", "n2.tb.playersOnline": "Jugadores en línea", "n2.tb.peak": "(pico: {n})", "n2.tb.ago": "hace {n} min", "n2.tb.now": "ahora",
    "n2.tb.beacon": "La baliza", "n2.tb.beacon.ok": "Haz blanco: los ticks van a su hora. Se vuelve ámbar cuando el servidor va más lento y rojo cuando hay lag.",
    "n2.tb.beacon.warn": "Haz ámbar: el servidor va más lento.", "n2.tb.beacon.bad": "Haz rojo: el servidor tiene lag.",
    "n2.tb.worlds": "Mundos", "n2.tb.pl": { one: "jugador", other: "jugadores" }, "n2.tb.worldSub": "{chunks} chunks · {ents} entidades", "n2.tb.noWorld": "Aún no hay mundos que mostrar.",
    "n2.tb.server": "Tu servidor", "n2.tb.below": "Servidor, actividad y módulos" },
  de: { "n2.tb.tick": "Dauer eines Ticks", "n2.tb.memPct": "{n} % belegt", "n2.tb.playersOnline": "Spieler online", "n2.tb.peak": "(Spitze: {n})", "n2.tb.ago": "vor {n} Min.", "n2.tb.now": "jetzt",
    "n2.tb.beacon": "Das Leuchtfeuer", "n2.tb.beacon.ok": "Weißer Strahl: Die Ticks sind pünktlich. Er wird bernsteinfarben, wenn der Server langsamer wird, und rot, wenn es laggt.",
    "n2.tb.beacon.warn": "Bernsteinfarbener Strahl: Der Server wird langsamer.", "n2.tb.beacon.bad": "Roter Strahl: Der Server laggt.",
    "n2.tb.worlds": "Welten", "n2.tb.pl": { one: "Spieler", other: "Spieler" }, "n2.tb.worldSub": "{chunks} Chunks · {ents} Entities", "n2.tb.noWorld": "Noch keine Welt anzuzeigen.",
    "n2.tb.server": "Dein Server", "n2.tb.below": "Server, Aktivität und Module" },
});

/* ------------------------------------------------------------------ mesures gardées par la page -- */
/* La mémoire n'est pas dans l'historique du plugin : sa petite courbe se remplit de ce que le panneau a lu, à partir de la
   première visite du tableau. */
const MEM = [];
let memTimer = 0;
const readMem = () => { const m = now().mem; if (m) { MEM.push(m); if (MEM.length > 90) MEM.shift(); } };

/* La grande courbe : l'historique du plugin (un point toutes les 10 s, 30 minutes), avec ses heures. (api.state, lui,
   reçoit aussi un point toutes les 2 s : au bout de quelques minutes il ne couvre plus 30 minutes.) */
let history_ = null;
function points() {
  if (api.mode === "live" && history_?.length) {
    const m = now(), at = api.stats.time || Date.now(), list = history_.slice();
    if (at > list[list.length - 1].time) list.push({ time: at, tps: m.tps, online: m.online });
    return list;
  }
  if (api.mode === "live") return [];
  const s = api.state, n = s.tps.length, end = Date.now(), step = 30 * 60000 / Math.max(1, n - 1); // démonstration : 30 minutes
  return s.tps.map((tps, i) => ({ time: end - (n - 1 - i) * step, tps, online: s.players[i] ?? 0 }));
}

function bigGraph(cv, list) {
  if (!cv || !cv.clientWidth || !cv.clientHeight) return;
  const r = Math.min(devicePixelRatio || 1, 2), W = cv.width = cv.clientWidth * r, H = cv.height = cv.clientHeight * r, g = cv.getContext("2d");
  const X0 = 34 * r, B = 24 * r, wide = W - X0 - 10 * r, tall = H - B - 14 * r;
  const lo = Math.min(20, ...list.map((p) => p.tps)) >= 9 ? 8 : 0, hi = 20.6, Y = (v) => H - B - (clamp(v, lo, hi) - lo) / (hi - lo) * tall;
  g.font = `700 ${10 * r}px Manrope, sans-serif`; g.textBaseline = "middle"; g.lineWidth = r;
  for (const v of lo ? [20, 15, 10] : [20, 15, 10, 5]) {
    const y = Math.round(Y(v)) + .5; g.strokeStyle = "rgba(241,228,247,.11)"; g.setLineDash(v === 20 ? [] : [3 * r, 5 * r]);
    g.beginPath(); g.moveTo(X0, y); g.lineTo(W, y); g.stroke(); g.fillStyle = "#8a847c"; g.textAlign = "left"; g.fillText(v, 8 * r, y);
  }
  g.setLineDash([]);
  if (list.length < 2) return;
  const t0 = list[0].time, span = Math.max(1, list[list.length - 1].time - t0), X = (time) => X0 + (time - t0) / span * wide, mins = span / 60000;
  const marks = mins >= 3 ? [[0, t("n2.tb.ago", { n: Math.round(mins) })], [1 / 3, `${Math.round(mins * 2 / 3)} min`], [2 / 3, `${Math.round(mins / 3)} min`], [1, t("n2.tb.now")]]
    : [[0, mins >= 1 ? t("n2.tb.ago", { n: Math.round(mins) }) : ""], [1, t("n2.tb.now")]];
  g.fillStyle = "#8a847c";
  for (const [f, text] of marks) { g.textAlign = f === 0 ? "left" : f === 1 ? "right" : "center"; g.fillText(text, X0 + f * wide, H - 9 * r); }
  // les joueurs en barres, au plus une soixantaine
  const n = Math.min(60, list.length), top = Math.max(8, ...list.map((p) => p.online)) * 2.4, bw = wide / n;
  let at = 0; // chaque barre : le dernier compte lu avant la fin de sa tranche (jamais de trou)
  const bars = Array.from({ length: n }, (_, i) => { while (at + 1 < list.length && list[at + 1].time <= t0 + (i + 1) / n * span) at++; return list[at].online; });
  g.fillStyle = "rgba(241,228,247,.15)";
  bars.forEach((v, i) => { if (!v) return; const h = Math.round(v / top * tall); g.fillRect(Math.round(X0 + i * bw + bw * .14), H - B - h, Math.max(2, Math.round(bw * .72)), h); });
  // le TPS en marches
  g.beginPath(); g.moveTo(X(t0), Y(list[0].tps));
  for (let i = 1; i < list.length; i++) { g.lineTo(X(list[i].time), Y(list[i - 1].tps)); g.lineTo(X(list[i].time), Y(list[i].tps)); }
  g.strokeStyle = "#e48ef0"; g.lineWidth = 2.5 * r; g.shadowColor = "#e48ef0"; g.shadowBlur = 12 * r; g.stroke(); g.shadowBlur = 0;
  g.lineTo(X0 + wide, H - B); g.lineTo(X0, H - B); g.closePath();
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "rgba(228,142,240,.2)"); gr.addColorStop(1, "rgba(228,142,240,0)"); g.fillStyle = gr; g.fill();
  const end = list[list.length - 1];
  g.save(); g.translate(X(end.time), Y(end.tps)); g.rotate(Math.PI / 4); g.fillStyle = "#fff"; g.shadowColor = "#e48ef0"; g.shadowBlur = 14 * r; g.fillRect(-4 * r, -4 * r, 8 * r, 8 * r); g.restore();
}

/* ------------------------------------------------------------------ morceaux -- */
const summary = () => { const m = now(); return `${hello()}, ${esc(api.me.name)}. ${t("dash.summary", { state: t(m.tps >= 18 ? "dash.ok" : "dash.slow"), players: t("dash.connected", { n: m.online }) })}`; };
const kpi = (ico, label, id, unit, sub) => `<div class="fr nkpi"><div class="k">${hex(ico, "sm")}<span>${label}</span></div><div class="v"><b id="tb-${id}">0</b><small>${unit}</small></div><canvas class="spark" id="tb-sp-${id}"></canvas><div class="tb-ksub">${sub}</div></div>`;
const faces = () => `${NAMES.slice(0, 7).map((n) => head(n, "sm")).join("")}${NAMES.length > 7 ? `<span>+${NAMES.length - 7}</span>` : ""}`;

function worldRows() {
  const list = worlds(), measured = list.some((w) => w.chunks != null), weight = (w) => (measured ? w.chunks || 0 : w.players), max = Math.max(1, ...list.map(weight));
  return list.map((w) => `<div class="wrow">${hex(w.tex, "sm")}<div><b title="${esc(w.name)}">${esc(w.name)}</b>${w.chunks != null ? `<small>${t("n2.tb.worldSub", { chunks: fmtNum(w.chunks), ents: fmtNum(w.entities || 0) })}</small>` : ""}</div><span class="v">${w.players}<small>${t("n2.tb.pl", { n: w.players })}</small></span><div class="vial"><i style="width:${Math.round(weight(w) / max * 100)}%"></i></div></div>`).join("")
    || `<p class="txt">${t("n2.tb.noWorld")}</p>`;
}
const worldTotal = () => t("kpi.world", { chunks: fmtNum(api.stats.chunks || 0), ents: fmtNum(api.stats.entities || 0) });
const feed = () => (api.state.audit || []).slice(0, 4).map((e) => `<div class="jrow">${actor(e.who)}<p><b>${esc(e.who)}</b> ${auditText(e)}</p><time>${ago(e.time)}</time></div>`).join("")
  || `<p class="txt">${t("common.nothingYet")}</p>`;
const suiteTag = (m) => `<em class="tb-tag ${m.status}">${t(m.status === "installed" ? "tag.installed" : m.status === "available" ? "tag.avail" : "tag.soon")}</em>`;
const suite = () => MODULES.slice(0, 4).map((m) => `<a class="tb-mod" href="${modHref(m)}">${hex(I(m.icon), "sm")}<div><b>${esc(m.name)}</b><small>${m.pitch}</small></div>${suiteTag(m)}</a>`).join("");
const fact = (ico, label, value) => `<div class="fact3">${hex(ico, "sm")}<span>${label}</span><b>${value}</b></div>`;

page("tableau", {
  view() {
    const m = now(), motd = api.info.motd.split(/\n|<newline>|<br>/);
    return `<section class="pg in tb-fold" style="--cols: minmax(0, 1fr) minmax(300px, 372px)">
      <div class="col">
        ${title(item("recovery_compass_16"), t("n2.tab.dashboard"), `<span id="tb-sum">${summary()}</span>`)}
        <div class="kpis">
          ${kpi(dg("t-health"), "TPS", "tps", "/ 20", `<em class="verdict" id="tb-verdict"></em><span>${t("kpi.avg")}</span>`)}
          ${kpi(dg("t-cooldown"), t("n2.tb.tick"), "ms", "ms", `<span>MSPT</span>`)}
          ${kpi(dg("gemme-bleue"), t("kpi.players"), "pl", `/ ${m.max}`, `<span class="tb-heads" id="tb-heads">${faces()}</span>`)}
          ${kpi(dg("fiole-ether"), t("kpi.memory"), "mem", `/ ${fmtNum(m.memMax, 1)} ${t("unit.gb")}`, `<span id="tb-mempct"></span>`)}
        </div>
        <div class="fr chart"><div class="h">${t("dash.last30")}</div><div class="cv"><canvas id="tb-chart"></canvas></div>
          <div class="nlegend"><span><i class="l1"></i>TPS</span><span><i class="l2"></i>${t("n2.tb.playersOnline")} <em id="tb-peak"></em></span></div></div>
      </div>
      <div class="col">
        <div class="nslot" id="tb-slot"></div>
        <div class="fr tb-beacon"><div class="h">${t("n2.tb.beacon")}</div><div class="beacon-note" id="tb-beacon"><i></i><span></span></div></div>
        <div class="fr tb-worlds"><div class="h">${t("n2.tb.worlds")}</div><div class="tb-wlist" id="tb-worlds">${worldRows()}</div><p class="note" id="tb-wtotal">${worldTotal()}</p></div>
      </div></section>
    <section class="tb-more in">
      <div class="col"><div class="fr tb-server"><div class="h">${t("n2.tb.server")}</div>
        <div class="srv"><img src="assets/logo.png" alt=""><div><div class="n">${esc(api.info.name)}</div><div class="m">${motd.map(miniToHtml).join("\n")}</div></div></div>
        ${fact(dg("parchemin"), t("dash.uptime"), fmtUptime(api.info.uptimeMs))}
        ${fact(dg("carte-tresor"), esc(api.info.software), esc(api.info.minecraft))}
        ${fact(dg("fiole-ether"), t("dash.memMax"), `${fmtNum(m.memMax, 1)} ${t("unit.gb")}`)}</div></div>
      ${api.can("audit") ? `<div class="col"><div class="fr tb-act"><div class="h">${t("dash.activity")}<a href="#/journal">${t("page.journal")}</a></div><div id="tb-feed">${feed()}</div></div></div>` : ""}
      <div class="col"><div class="fr tb-suite"><div class="h">${t("dash.suite")}<a href="#/modules">${t("common.viewAll")}</a></div><div class="tb-mods">${suite()}</div></div></div>
    </section>`;
  },
  mount(el) {
    let sc = null, alive = true, seenWorlds = $("#tb-worlds", el).innerHTML, seenFeed = $("#tb-feed", el) ? feed() : "", seenNames = NAMES.join("|");
    if (!memTimer) { readMem(); memTimer = setInterval(readMem, 2000); }
    const swap = (id, html) => { const box = $(id, el); if (box) { box.innerHTML = html; paintHeads(box); } };

    const graphs = () => {
      const s = api.state, list = points(), mem = MEM.length ? MEM : [now().mem], memMax = now().memMax || 1;
      spark($("#tb-sp-tps", el), s.tps);
      spark($("#tb-sp-ms", el), s.mspt, 0, Math.max(50, ...s.mspt.slice(-90)));
      spark($("#tb-sp-pl", el), s.players, 0, Math.max(4, ...s.players.slice(-90)) * 1.15);
      spark($("#tb-sp-mem", el), mem, Math.max(0, Math.min(...mem) - .3), Math.min(memMax, Math.max(...mem) + .3));
      bigGraph($("#tb-chart", el), list);
      const peak = $("#tb-peak", el); if (peak) peak.textContent = list.length ? t("n2.tb.peak", { n: Math.max(...list.map((p) => p.online)) }) : "";
    };
    // en une seule colonne, le lieu est plus bas : sans découpe, le haut faisceau de la balise passerait entre les cadres
    const frame3d = () => {
      const cv = document.getElementById("n2-stage"), slot = $("#tb-slot", el); if (!cv || !slot || !alive) return;
      const b = slot.getBoundingClientRect(), px = (v) => `${Math.max(0, Math.round(v))}px`;
      cv.style.clipPath = matchMedia("(max-width: 1240px)").matches ? `inset(${px(b.top)} ${px(innerWidth - b.right)} ${px(innerHeight - b.bottom)} ${px(b.left)})` : "";
    };
    el.addEventListener("scroll", frame3d, { passive: true });
    const paint = (first) => {
      if (!alive || !$("#tb-tps", el)) return;
      const m = now(), lv = level(m.tps), d = first ? 1200 : 600;
      countTo($("#tb-tps", el), m.tps, 1, d); countTo($("#tb-ms", el), m.mspt, 1, d); countTo($("#tb-pl", el), m.online, 0, d); countTo($("#tb-mem", el), m.mem, 1, d);
      const v = $("#tb-verdict", el); v.className = `verdict ${lv === "ok" ? "" : lv}`; v.textContent = t(lv === "ok" ? "kpi.smooth" : "kpi.slow");
      $("#tb-mempct", el).textContent = t("n2.tb.memPct", { n: m.memMax ? Math.round(m.mem / m.memMax * 100) : 0 });
      $("#tb-sum", el).innerHTML = summary();
      const beacon = $("#tb-beacon", el); beacon.className = `beacon-note ${lv === "ok" ? "" : lv}`; beacon.lastElementChild.textContent = t(`n2.tb.beacon.${lv}`);
      // listes : réécrites seulement quand elles changent (les fioles et les têtes ne clignotent pas)
      const names = NAMES.join("|"); if (names !== seenNames) { seenNames = names; swap("#tb-heads", faces()); }
      const rows = worldRows(); if (rows !== seenWorlds) { seenWorlds = rows; swap("#tb-worlds", rows); }
      $("#tb-wtotal", el).textContent = worldTotal();
      if ($("#tb-feed", el)) { const f = feed(); if (f !== seenFeed) { seenFeed = f; swap("#tb-feed", f); } }
      graphs(); sc?.setHealth(lv); frame3d();
    };

    const readHistory = async () => {
      if (api.mode !== "live") return;
      try { const h = await api.get("/api/history"); if (alive) { history_ = h; graphs(); } } catch { /* serveur injoignable : liveTick() le signale */ }
    };
    readHistory(); const every = setInterval(readHistory, 10_000);
    const first = setTimeout(() => paint(true), 220);
    scene("place:tableau", $("#tb-slot", el)).then((s) => { sc = s; s?.setHealth(level()); frame3d(); });

    const below = () => { const more = $(".tb-more", el), down = el.scrollTop < 40; el.scrollTo({ top: down ? more.offsetTop : 0, behavior: "smooth" }); };
    backHints({ key: "a", cap: "A", text: t("n2.tb.below"), opt: 1 }); keys({ a: below });
    const leave = () => { alive = false; clearInterval(every); clearTimeout(first); const cv = document.getElementById("n2-stage"); if (cv) cv.style.clipPath = ""; };
    return { tick: () => paint(false), resize: () => { graphs(); frame3d(); }, leave };
  },
});
