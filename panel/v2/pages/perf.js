/* Nouveau design : la Performance, branchée sur le vrai moteur : les routes
   /api/perf/… (perf/Perf.java), avec les outils de x/perf.js (l'état LAG, lagLoad, ses données de démonstration, les
   textes x.perf.*) et X.get / X.post. Tout ce que faisait l'ancienne page #/x/perf est ici (elle y renvoie désormais) :
   - à gauche, le bilan (les huit points du plugin) et l'analyse (30 s, 1 min, 2 min) ;
   - au milieu, le chunk choisi en 3D (scenes.js, décrit avec ses vraies causes) ou son vrai relief en voxel avec ses
     voisins et ses repères ; dessous, les pires chunks, les causes du serveur et la fiche du chunk (pourquoi il pèse,
     ce qu'il y a dedans, ses points actifs, ses voisins) ;
   - à droite, les optimisations : celle du chunk (et la retirer), regrouper ses objets, la distance de simulation, les
     5 pires d'un coup, celles en cours, tout retirer, annuler la dernière.
   Droits : « perf » pour voir ; « perf.fix » pour tout ce qui envoie quelque chose au serveur, analyse comprise
   (Api.java le demande pour tout POST). */
import { $, $$, page, strings, title, item, dg, hex, nsw, clamp, countTo, now, level, worlds, scene, stopScenes, stageNow, backHints, keys } from "../core.js";
import { setChunk, trimChunks } from "../engine/scenes.js";

strings({
  en: { "n2.perf.report": "Report", "n2.perf.opts": "Optimizations", "n2.perf.fine": "Your server is doing fine.", "n2.perf.watch": "A few things to watch.", "n2.perf.struggle": "Your server is struggling.",
    "n2.perf.tick": "Tick time", "n2.perf.over": "Above 50 ms the server falls behind.", "n2.perf.checkup": "Server check-up", "n2.perf.mb": "MB",
    "n2.perf.scan": "Scan", "n2.perf.scanWhat": "NyxCore listens to the server for {d}, then counts what is in every loaded chunk, a few at a time.",
    "n2.perf.listening": "Listening to the server… {n} s left.", "n2.perf.counting": "Counting every loaded chunk…", "n2.perf.left": "{n} s left", "n2.perf.run": "Run a {d} scan",
    "n2.perf.sec": "{n} s", "n2.perf.min": "{n} min", "n2.perf.needFix": "Scanning and optimizing need the “Apply optimizations” right (nyxcore.panel.perf.fix).",
    "n2.perf.heaviest": "Heaviest chunks", "n2.perf.causes": "Causes", "n2.perf.why": "Why", "n2.perf.inside": "Inside", "n2.perf.spots": "Busy spots", "n2.perf.near": "Around", "n2.perf.allWorlds": "All worlds",
    "n2.perf.first": "the heaviest chunk of the server", "n2.perf.nth": "heaviest chunk no. {n}", "n2.perf.share": "{p} % of all lag", "n2.perf.view3d": "3D chunk", "n2.perf.viewMap": "Real map",
    "n2.perf.optimize": "Optimize", "n2.perf.remove": "Remove", "n2.perf.merge": "Merge dropped items", "n2.perf.mergeSub": "Chunk #{n}: items and experience orbs are stacked, nothing is lost.", "n2.perf.mergeBtn": "Merge",
    "n2.perf.d.rest-mobs": "6 of each kind stay active; never a named, tamed, leashed or ridden mob, nor a boss. Hit or talk to one and it wakes.",
    "n2.perf.d.hoppers": "One move per second in this chunk.", "n2.perf.d.spawners": "One wave every 30 seconds at most.",
    "n2.perf.st.on": "Active", "n2.perf.st.plan": "Will apply", "n2.perf.st.no": "Not needed", "n2.perf.nothingSafe": "Nothing safe to optimize here: redstone and machines are left alone.",
    "n2.perf.rescan": "Run a new scan to measure the gain.", "n2.perf.sim": "Simulation distance to {t}", "n2.perf.simOn": "Lowered, until you put it back or the next restart.",
    "n2.perf.simOff": "Now {v}. The change lasts until the next restart.", "n2.perf.noRedstone": "Redstone is never touched, so no machine breaks." },
  fr: { "n2.perf.report": "Bilan", "n2.perf.opts": "Optimisations", "n2.perf.fine": "Ton serveur va bien.", "n2.perf.watch": "Quelques points à surveiller.", "n2.perf.struggle": "Ton serveur peine.",
    "n2.perf.tick": "Temps d'un tick", "n2.perf.over": "Au-delà de 50 ms, le serveur prend du retard.", "n2.perf.checkup": "Contrôle du serveur", "n2.perf.mb": "Mo",
    "n2.perf.scan": "Analyse", "n2.perf.scanWhat": "NyxCore écoute le serveur pendant {d}, puis compte ce qu'il y a dans chaque chunk chargé, petit à petit.",
    "n2.perf.listening": "J'écoute le serveur… encore {n} s.", "n2.perf.counting": "Je compte chaque chunk chargé…", "n2.perf.left": "encore {n} s", "n2.perf.run": "Lancer une analyse de {d}",
    "n2.perf.sec": "{n} s", "n2.perf.min": "{n} min", "n2.perf.needFix": "Analyser et optimiser demandent le droit « Appliquer des optimisations » (nyxcore.panel.perf.fix).",
    "n2.perf.heaviest": "Les plus lourds", "n2.perf.causes": "Causes", "n2.perf.why": "Pourquoi", "n2.perf.inside": "Dedans", "n2.perf.spots": "Points actifs", "n2.perf.near": "Voisins", "n2.perf.allWorlds": "Tous les mondes",
    "n2.perf.first": "le chunk le plus lourd du serveur", "n2.perf.nth": "chunk le plus lourd n° {n}", "n2.perf.share": "{p} % de tout le lag", "n2.perf.view3d": "Chunk 3D", "n2.perf.viewMap": "Vraie carte",
    "n2.perf.optimize": "Optimiser", "n2.perf.remove": "Retirer", "n2.perf.merge": "Objets au sol regroupés", "n2.perf.mergeSub": "Chunk #{n} : objets et orbes d'expérience mis en piles, rien n'est perdu.", "n2.perf.mergeBtn": "Regrouper",
    "n2.perf.d.rest-mobs": "6 de chaque espèce restent actives ; jamais une créature nommée, apprivoisée, en laisse ou montée, ni un boss. Un coup ou une discussion la réveille.",
    "n2.perf.d.hoppers": "Une action par seconde dans ce chunk.", "n2.perf.d.spawners": "Une vague toutes les 30 secondes au plus.",
    "n2.perf.st.on": "Actif", "n2.perf.st.plan": "Prévu", "n2.perf.st.no": "Inutile ici", "n2.perf.nothingSafe": "Rien à optimiser sans risque ici : la redstone et les machines ne sont pas touchées.",
    "n2.perf.rescan": "Relance une analyse pour mesurer le gain.", "n2.perf.sim": "Distance de simulation à {t}", "n2.perf.simOn": "Baissée, jusqu'à ce que tu la remettes ou au prochain redémarrage.",
    "n2.perf.simOff": "Elle est à {v}. Le changement dure jusqu'au prochain redémarrage.", "n2.perf.noRedstone": "La redstone n'est jamais touchée, pour ne casser aucune machine." },
  es: { "n2.perf.report": "Informe", "n2.perf.opts": "Optimizaciones", "n2.perf.fine": "Tu servidor va bien.", "n2.perf.watch": "Hay cosas que vigilar.", "n2.perf.struggle": "A tu servidor le cuesta.",
    "n2.perf.tick": "Tiempo de un tick", "n2.perf.over": "Por encima de 50 ms, el servidor se retrasa.", "n2.perf.checkup": "Revisión del servidor", "n2.perf.mb": "MB",
    "n2.perf.scan": "Análisis", "n2.perf.scanWhat": "NyxCore escucha el servidor durante {d} y luego cuenta lo que hay en cada chunk cargado, poco a poco.",
    "n2.perf.listening": "Escuchando el servidor… quedan {n} s.", "n2.perf.counting": "Contando cada chunk cargado…", "n2.perf.left": "quedan {n} s", "n2.perf.run": "Analizar durante {d}",
    "n2.perf.sec": "{n} s", "n2.perf.min": "{n} min", "n2.perf.needFix": "Analizar y optimizar requieren el permiso «Aplicar optimizaciones» (nyxcore.panel.perf.fix).",
    "n2.perf.heaviest": "Los más pesados", "n2.perf.causes": "Causas", "n2.perf.why": "Por qué", "n2.perf.inside": "Dentro", "n2.perf.spots": "Puntos activos", "n2.perf.near": "Alrededor", "n2.perf.allWorlds": "Todos los mundos",
    "n2.perf.first": "el chunk más pesado del servidor", "n2.perf.nth": "chunk más pesado n.º {n}", "n2.perf.share": "{p} % de todo el lag", "n2.perf.view3d": "Chunk 3D", "n2.perf.viewMap": "Mapa real",
    "n2.perf.optimize": "Optimizar", "n2.perf.remove": "Quitar", "n2.perf.merge": "Agrupar objetos del suelo", "n2.perf.mergeSub": "Chunk #{n}: los objetos y orbes de experiencia se apilan, nada se pierde.", "n2.perf.mergeBtn": "Agrupar",
    "n2.perf.d.rest-mobs": "6 de cada especie siguen activas; nunca una criatura con nombre, domesticada, atada o montada, ni un jefe. Un golpe o hablarle la despierta.",
    "n2.perf.d.hoppers": "Una acción por segundo en este chunk.", "n2.perf.d.spawners": "Como máximo una oleada cada 30 segundos.",
    "n2.perf.st.on": "Activo", "n2.perf.st.plan": "Previsto", "n2.perf.st.no": "No hace falta", "n2.perf.nothingSafe": "Nada que optimizar sin riesgo aquí: la redstone y las máquinas no se tocan.",
    "n2.perf.rescan": "Lanza otro análisis para medir la mejora.", "n2.perf.sim": "Distancia de simulación a {t}", "n2.perf.simOn": "Bajada, hasta que la restaures o hasta el próximo reinicio.",
    "n2.perf.simOff": "Ahora está en {v}. El cambio dura hasta el próximo reinicio.", "n2.perf.noRedstone": "La redstone nunca se toca, para no romper ninguna máquina." },
  de: { "n2.perf.report": "Bericht", "n2.perf.opts": "Optimierungen", "n2.perf.fine": "Deinem Server geht es gut.", "n2.perf.watch": "Ein paar Dinge zu beachten.", "n2.perf.struggle": "Dein Server tut sich schwer.",
    "n2.perf.tick": "Dauer eines Ticks", "n2.perf.over": "Über 50 ms gerät der Server in Rückstand.", "n2.perf.checkup": "Server-Check", "n2.perf.mb": "MB",
    "n2.perf.scan": "Analyse", "n2.perf.scanWhat": "NyxCore hört dem Server {d} lang zu und zählt dann nach und nach, was in jedem geladenen Chunk ist.",
    "n2.perf.listening": "Ich höre dem Server zu… noch {n} s.", "n2.perf.counting": "Ich zähle jeden geladenen Chunk…", "n2.perf.left": "noch {n} s", "n2.perf.run": "Analyse über {d} starten",
    "n2.perf.sec": "{n} s", "n2.perf.min": "{n} Min", "n2.perf.needFix": "Analysieren und Optimieren brauchen das Recht „Optimierungen anwenden“ (nyxcore.panel.perf.fix).",
    "n2.perf.heaviest": "Die schwersten", "n2.perf.causes": "Ursachen", "n2.perf.why": "Warum", "n2.perf.inside": "Inhalt", "n2.perf.spots": "Aktive Punkte", "n2.perf.near": "Umgebung", "n2.perf.allWorlds": "Alle Welten",
    "n2.perf.first": "der schwerste Chunk des Servers", "n2.perf.nth": "schwerster Chunk Nr. {n}", "n2.perf.share": "{p} % des gesamten Lags", "n2.perf.view3d": "3D-Chunk", "n2.perf.viewMap": "Echte Karte",
    "n2.perf.optimize": "Optimieren", "n2.perf.remove": "Entfernen", "n2.perf.merge": "Items am Boden zusammenfassen", "n2.perf.mergeSub": "Chunk #{n}: Items und Erfahrungskugeln werden gestapelt, nichts geht verloren.", "n2.perf.mergeBtn": "Zusammenfassen",
    "n2.perf.d.rest-mobs": "6 jeder Art bleiben aktiv; nie ein benannter, gezähmter, angeleinter oder berittener Mob und nie ein Boss. Ein Schlag oder Ansprechen weckt ihn.",
    "n2.perf.d.hoppers": "Eine Aktion pro Sekunde in diesem Chunk.", "n2.perf.d.spawners": "Höchstens eine Welle alle 30 Sekunden.",
    "n2.perf.st.on": "Aktiv", "n2.perf.st.plan": "Geplant", "n2.perf.st.no": "Nicht nötig", "n2.perf.nothingSafe": "Hier lässt sich nichts gefahrlos optimieren: Redstone und Maschinen bleiben unberührt.",
    "n2.perf.rescan": "Starte eine neue Analyse, um den Gewinn zu messen.", "n2.perf.sim": "Simulationsdistanz auf {t}", "n2.perf.simOn": "Gesenkt, bis du sie zurücksetzt oder bis zum nächsten Neustart.",
    "n2.perf.simOff": "Derzeit {v}. Die Änderung gilt bis zum nächsten Neustart.", "n2.perf.noRedstone": "Redstone bleibt immer unberührt, damit keine Maschine kaputtgeht." },
});

/* ce que la page garde d'une visite à l'autre */
const ui = { sel: 1, tab: "list", world: "", view: "3d", dur: 60, open: new Set(), report: null };
const DURATIONS = [30, 60, 120], MEASURES = ["rest-mobs", "hoppers", "spawners"];
const TOASTS = { optimize: "toastOpt", off: "toastOff", merge: "toastMerge", top: "toastTop", offall: "toastOffAll", undo: "toastUndo", tp: "toastTp" };
const IMPACT = { critical: "bad", high: "warn", medium: "warn", low: "" };
const SERVER_TABS = [["list", "n2.perf.heaviest"], ["causes", "n2.perf.causes"]];
const CHUNK_TABS = [["why", "n2.perf.why"], ["inside", "n2.perf.inside"], ["spots", "n2.perf.spots"], ["near", "n2.perf.near"]];

const chunkAt = (rank) => LAG.report?.chunks.find((c) => c.rank === rank) || null;
const canFix = () => api.can("perf.fix");
const duration = (s) => (s < 60 ? t("n2.perf.sec", { n: s }) : t("n2.perf.min", { n: s / 60 }));
const name = (k) => esc(lagName(k));
const measures = (list) => list.map(lagMeasure).join(" · ");
const note = (key) => `<p class="txt pf-pad">${t(key)}</p>`;

/* ------------------------------------------------------------------ le chunk en 3D : sa description d'après les vraies données -- */
const ANIMALS = new Set(("allay armadillo axolotl bat bee camel cat chicken cod cow dolphin donkey fox frog glow_squid goat happy_ghast horse llama mooshroom mule ocelot panda parrot pig polar_bear "
  + "pufferfish rabbit salmon sheep sniffer squid strider tadpole trader_llama tropical_fish turtle wolf").split(" "));
/** La cause (au sens de Perf.java) à laquelle appartient une créature ou un bloc compté dans un chunk. */
const entityCause = (type) => (type === "item" ? "items" : type === "experience_orb" ? "xp" : /minecart|boat|raft/.test(type) ? "vehicles"
  : type === "villager" || type === "wandering_trader" ? "villagers" : ANIMALS.has(type) ? "animals" : "monsters");
const blockCause = (type) => (type === "hopper" ? "hoppers" : /^(furnace|blast_furnace|smoker)$/.test(type) ? "furnaces" : /spawner$/.test(type) ? "spawners" : "tiles");
const ICONS = { villagers: "villager_spawn_egg", items: "apple", xp: "experience_bottle", vehicles: "hopper_minecart", hoppers: "hopper", furnaces: "coal", spawners: "zombie_spawn_egg",
  tiles: "bell", redstone: "redstone", transfers: "chest_minecart", pistons: "slime_ball", spawns: "egg", drops: "feather", explosions: "gunpowder", animals: "wheat", monsters: "rotten_flesh" };
/** L'objet qui flotte au-dessus d'un point chaud : l'œuf de la créature la plus nombreuse, sinon l'objet de la cause. */
function spotIcon(cause, c) {
  if (cause === "animals" || cause === "monsters") {
    const most = (c.types || []).filter((x) => entityCause(x.type) === cause).sort((a, b) => b.count - a.count)[0];
    if (most && TEX.item.has(`${most.type}_spawn_egg`)) return `${most.type}_spawn_egg`;
  }
  return ICONS[cause] || "spyglass";
}
/** Où se trouve une cause dans le chunk (0 à 15) : son point le plus actif, sinon le milieu de ses créatures ou de ses blocs. */
function spotAt(k, c, d) {
  const local = (x, z) => [x - c.x * 16, z - c.z * 16];
  const busy = k.activity && d?.spots?.find((p) => p.source === k.id);
  if (busy) return local(busy.x, busy.z);
  const found = [...(d?.entities || []).filter((e) => entityCause(e.type) === k.id), ...(d?.blocks || []).filter((b) => blockCause(b.type) === k.id)];
  const n = found.reduce((a, f) => a + f.count, 0);
  if (n) return local(found.reduce((a, f) => a + f.x * f.count, 0) / n, found.reduce((a, f) => a + f.z * f.count, 0) / n);
  return c.spot && c.spot.source === k.id ? local(c.spot.x, c.spot.z) : null;
}
/** Les quatre premières causes du chunk ; la couleur du faisceau suit la gravité du chunk (une cause bien plus faible descend d'un cran). */
function chunkDef(c, d) {
  const causes = [...c.causes].sort((a, b) => b.points - a.points);
  const shown = causes.filter((k, i) => !i || k.points >= c.score * .04).slice(0, 4);
  const heavy = { critical: 2, high: 1, medium: 1, low: 0 }[c.impact] ?? 0;
  const env = worlds().find((w) => w.name === c.world)?.env || (/nether/i.test(c.world) ? "NETHER" : /(^|_)(the_)?end$/i.test(c.world) ? "THE_END" : "NORMAL");
  return { bio: env === "NETHER" ? "nether" : env === "THE_END" ? "end" : "over", seed: Math.abs((c.x * 73856093) ^ (c.z * 19349663)) % 997,
    spots: shown.map((k, i) => ({ source: k.id, icon: spotIcon(k.id, c), at: spotAt(k, c, d), w: [.15, .45, .9][Math.max(0, heavy - (i && k.points < shown[0].points * .5 ? 1 : 0))] })) };
}
const chunkKey = (c) => `${LAG.report.finishedAt}_${c.world}_${c.x}_${c.z}`.replace(/[^\w-]/g, "_"); // pas de « : » (nom de scène)

/* ------------------------------------------------------------------ démonstration -- */
/* Les données sont celles de la maquette de x/perf.js (lagDemo, lagDemoAct) ; « annuler », la distance de simulation
   et l'état des boutons, qu'elle ne simulait pas, le sont ici. */
let demoLast;
function demoAct(route, body) {
  const s = LAG.status, r = LAG.report;
  if (route === "optimize") { lagDemoAct(route, body); demoLast = body.rank; }
  else if (route === "off" || route === "offall") lagDemoAct(route, body);
  else if (route === "top") {
    const fresh = r.chunks.slice(0, 5).filter((c) => !c.optimized); if (!fresh.length) throw new Error("nothing");
    lagDemoAct(route, body); demoLast = fresh[fresh.length - 1].rank;
  } else if (route === "undo") { if (!demoLast) throw new Error("nothing"); lagDemoAct("off", { rank: demoLast }); demoLast = null; }
  else if (route === "simulation") { const a = s.advice.find((x) => x.id === "simulation"); Object.assign(a, { lowered: body.low, value: body.low ? a.target : 10, level: body.low ? "ok" : "warn" }); }
  s.optimized = LAG.opts.length; s.canUndo = !!chunkAt(demoLast)?.optimized;
}

/* ------------------------------------------------------------------ les morceaux de la page -- */
function verdict() {
  const list = LAG.status?.advice || [];
  const lv = !list.length ? level() : list.some((a) => a.level === "bad") ? "bad" : list.some((a) => a.level === "warn") ? "warn" : "ok";
  return t(lv === "ok" ? "n2.perf.fine" : lv === "warn" ? "n2.perf.watch" : "n2.perf.struggle");
}
const fact = (ico, label, id) => `<div class="fact3">${hex(ico, "sm")}<span>${label}</span><b id="${id}"></b></div>`;
/** Un point du bilan : ceux qui vont bien tiennent sur une ligne, un clic montre leur phrase. */
function adviceRow(a) {
  const big = a.id === "tps" || a.id === "mspt", unit = a.id === "memory" || a.id === "heap" ? ` ${t("n2.perf.mb")}` : "";
  const text = t(`x.perf.adv.${a.id}.${a.level === "ok" ? "ok" : "warn"}`, { v: fmtN(a.value), l: fmtN(a.limit), t: a.target ?? "" });
  const open = a.level !== "ok" || ui.open.has(a.id);
  return `<button type="button" class="pf-ck ${esc(a.level)} ${open ? "open" : ""}" data-ck="${esc(a.id)}" aria-expanded="${open}"><i></i><span>${t(`x.perf.adv.${a.id}`)}</span><b>${fmtNum(a.value, big ? 1 : 0)}${unit}</b><small>${text}</small></button>`;
}
function reportHTML() {
  const r = LAG.report, list = LAG.status?.advice || [];
  return `<p class="big">${verdict()}</p>
    <p class="txt pf-last">${r ? t("x.perf.lastScan", { ago: ago(r.finishedAt), c: fmtN(r.chunksScanned), e: fmtN(r.entities), t: fmtN(r.tiles) }) : LAG.status ? t("x.perf.noScan") : ""}</p>
    <div class="budget"><div class="k"><span>${t("n2.perf.tick")}</span><span><b id="pf-ms"></b> / 50 ms</span></div><div class="vial"><i id="pf-msv"></i></div><small>${t("n2.perf.over")}</small></div>
    ${fact(dg("carte-monde"), t("x.perf.adv.chunks"), "pf-ch")}${fact(dg("t-fighting"), t("x.perf.adv.entities"), "pf-en")}
    ${r ? `<div class="nums pf-nums"><div><b>${r.mspt > 0 ? fmtNum(r.mspt, 1) : "–"}</b><span title="${esc(t("x.perf.msptScan"))}">${t("x.perf.msptScan")}</span></div>
      <div><b>${Math.round(r.top5Share * 100)} %</b><span title="${esc(t("x.perf.top5"))}">${t("x.perf.top5")}</span></div></div>` : ""}
    ${list.length ? `<div class="h pf-sub">${t("n2.perf.checkup")}</div>${list.map(adviceRow).join("")}` : ""}`;
}

function emptyHTML() {
  return `<div class="pf-empty">${hex(item("spyglass"), "lg")}<b>${t("x.perf.emptyTitle")}</b><p>${t("n2.perf.scanWhat", { d: duration(ui.dur) })}</p></div>`;
}
function listHTML() {
  const r = LAG.report, names = [...new Set(r.chunks.map((c) => c.world))];
  if (ui.world && !names.includes(ui.world)) ui.world = "";
  const list = r.chunks.filter((c) => !ui.world || c.world === ui.world), top = r.chunks[0]?.score || 1;
  const chip = (w, label) => `<button type="button" class="${ui.world === w ? "on" : ""}" data-pfw="${esc(w)}">${esc(label)}</button>`;
  return `${names.length > 1 ? `<div class="fil pf-worlds">${chip("", t("n2.perf.allWorlds"))}${names.map((w) => chip(w, w)).join("")}</div>` : ""}
    ${list.map((c) => `<button type="button" class="crow ${c.rank === ui.sel ? "on" : ""}" data-rank="${c.rank}" aria-pressed="${c.rank === ui.sel}" style="--ic:${esc(c.color)}">
      <span class="hex rank sm"><b>${c.rank}</b></span><span class="t">${esc(c.world)} · ${c.x}, ${c.z}</span>
      <span class="c" title="${c.causes.map(name).join(", ")}">${c.causes.slice(0, 4).map((k) => itemIcon(k.icon)).join("")}</span>
      <span class="vial"><i style="width:${Math.max(4, c.score / top * 100)}%"></i></span><b class="p">${fmtN(c.score)}</b>
      <em class="pf-tag ${c.optimized ? "done" : ""}">${c.optimized ? t("x.perf.optimized") : lagImpact(c)}</em></button>`).join("") || note("x.perf.noChunks")}`;
}
function causesHTML() {
  const list = LAG.report.causes, max = list[0]?.points || 1, total = list.reduce((a, k) => a + k.points, 0) || 1;
  return `<p class="txt pf-lead">${t("x.perf.causes")}</p>${list.map((k) => `<div class="pf-cause" title="${esc(lagTip(k))}">${itemIcon(k.icon)}<span>${name(k)}</span>
    <span class="vial"><i style="width:${k.points / max * 100}%"></i></span><b>${Math.round(k.points / total * 100)} %</b></div>`).join("") || note("x.perf.noChunks")}`;
}
const whyHTML = (c) => c.causes.map((k) => `<div class="pf-why">${itemIcon(k.icon)}<div><b>${name(k)} <span>· ${fmtN(k.value)}${k.activity ? " /min" : ""}</span></b><p>${esc(lagTip(k))}</p></div>
  <em title="${esc(t("x.perf.points"))}">${fmtN(k.points)}</em></div>`).join("") || note("x.perf.nothingInside");
function insideHTML(d) {
  if (!d.loaded) return note("x.perf.notLoaded");
  if (!d.entities.length && !d.blocks.length) return note("x.perf.nothingInside");
  const piece = (x, mob) => `<div class="pf-in">${itemIcon(mob ? lagThing(x.type) : x.type)}<div><b>${fmtN(x.count)}</b><small>${esc(niceName(x.type))}${x.resting ? ` · ${t("x.perf.restN", { n: fmtN(x.resting) })}` : ""}</small></div></div>`;
  return `<div class="pf-ins">${d.entities.map((x) => piece(x, true)).join("")}${d.blocks.map((x) => piece(x, false)).join("")}</div>`;
}
const spotsHTML = (d) => d.spots.slice(0, 8).map((p) => `<div class="pf-spot">${itemIcon(LAG_SPOT[p.source] || "redstone")}<span>${name({ id: p.source })}</span><code>${Number(p.x)} ${Number(p.y)} ${Number(p.z)}</code><b>${fmtN(p.perMinute)} /min</b></div>`).join("") || note("x.perf.noSpots");
const nearHTML = (d) => (d.near.length ? `<div class="pf-nears">${d.near.map((n) => `<button type="button" class="pf-near" data-rank="${n.rank}" data-then="why" style="--ic:${esc(n.color)}"><span class="hex rank sm"><b>${n.rank}</b></span><span>${n.x}, ${n.z}</span><b>${fmtN(n.score)}</b><i>›</i></button>`).join("")}</div>` : note("x.perf.noNear"));

function optRow(o) {
  const c = LAG.report?.chunks.find((k) => k.world === o.world && k.x === o.x && k.z === o.z), tag = c ? "button" : "div";
  return `<${tag} class="pf-run" ${c ? `type="button" data-rank="${c.rank}"` : ""}><b>${esc(o.world)} · ${o.x}, ${o.z}</b><small>${measures(o.measures)} · ${t("x.perf.restN", { n: fmtN(o.rested) })} · ${ago(o.since)}</small></${tag}>`;
}
function optsHTML(busy) {
  const s = LAG.status, c = chunkAt(ui.sel), fix = canFix(), running = LAG.opts || [], off = !fix || busy ? "disabled" : "";
  const opt = (label, sub, control) => `<div class="opt"><div><b>${label}</b><small>${sub}</small></div>${control}</div>`;
  let chunk = "";
  if (c) {
    const o = c.optimized, plan = c.plan || [], useful = !!(o || plan.length);
    const sub = o ? t("x.perf.byLine", { m: measures(o.measures), n: fmtN(o.rested), by: esc(o.by) }) : useful ? t("x.perf.explain") : t("n2.perf.nothingSafe");
    chunk = `<div class="pf-this">${opt(`${t("x.perf.optimize")} <em>#${c.rank}</em>`, sub, nsw(!!o, `data-opt="chunk" aria-label="${esc(t("x.perf.optimize"))}" ${off || (useful ? "" : "disabled")}`))}
      <ul class="pf-meas">${MEASURES.map((m) => {
        const st = o ? (o.measures.includes(m) ? "on" : "no") : plan.includes(m) ? "plan" : "no";
        return `<li class="${st}" title="${esc(t(`n2.perf.d.${m}`))}"><i></i><span>${lagMeasure(m)}</span><em>${t(`n2.perf.st.${st}`)}</em>${st === "no" ? "" : `<small>${t(`n2.perf.d.${m}`)}</small>`}</li>`;
      }).join("")}</ul>
      ${o ? `<p class="pf-since">${t("x.perf.optimizedAgo", { ago: ago(o.since) })}. ${t("n2.perf.rescan")}</p>` : ""}</div>
      ${opt(t("n2.perf.merge"), t("n2.perf.mergeSub", { n: c.rank }), fix ? `<button type="button" class="nbtn sm" data-do="merge" ${off}>${t("n2.perf.mergeBtn")}</button>` : "")}`;
  }
  const sim = s?.advice?.find((a) => a.id === "simulation");
  return `${fix ? "" : `<p class="note pf-need">${t("n2.perf.needFix")}</p>`}${chunk}
    ${sim?.fix ? opt(t("n2.perf.sim", { t: sim.target }), sim.lowered ? t("n2.perf.simOn") : t("n2.perf.simOff", { v: sim.value }), nsw(!!sim.lowered, `data-opt="sim" aria-label="${esc(t("n2.perf.sim", { t: sim.target }))}" ${off}`)) : ""}
    ${fix && LAG.report ? `<button type="button" class="nbtn go pf-top" data-do="top" ${off}>${t("x.perf.top5btn")}</button>` : ""}
    <div class="h pf-sub">${t("x.perf.opts")} · ${running.length}</div>
    ${running.map(optRow).join("") || `<p class="txt pf-small">${t("x.perf.optsNone")}</p>`}
    ${fix && (running.length || s?.canUndo) ? `<div class="pf-btns">${s?.canUndo ? `<button type="button" class="nbtn sm" data-do="undo" ${off}>${t("x.perf.undo")}</button>` : ""}${running.length ? `<button type="button" class="nbtn sm bad" data-do="offall" ${off}>${t("x.perf.removeAll")}</button>` : ""}</div>` : ""}
    <p class="note">${t("n2.perf.noRedstone")}</p>`;
}

/* ------------------------------------------------------------------ la page -- */
const heading = () => title(item("spyglass"), t("page.perf"), t("x.perf.lead"), true);

page("perf", {
  view() {
    if (!api.can("perf")) return `<section class="pg in" style="--cols: minmax(0, 720px)"><div class="col">${heading()}<div class="fr"><p class="txt">${t("x.need", { perm: "nyxcore.panel.perf" })}</p></div></div></section>`;
    return `<section class="pg in pf-pg" style="--cols: minmax(280px, 380px) minmax(0, 1fr) minmax(290px, 350px)">
      <div class="col">
        ${heading()}
        <div class="fr grow pf-report"><div class="h">${t("n2.perf.report")}</div><div class="scroll" id="pf-report"></div></div>
        <div class="fr scan pf-scan"><div class="h">${t("n2.perf.scan")}</div><p class="txt" id="pf-say"></p>
          <div class="vial"><i id="pf-bar"></i></div>
          <div class="fil pf-dur">${DURATIONS.map((d) => `<button type="button" class="${d === ui.dur ? "on" : ""}" data-dur="${d}" aria-pressed="${d === ui.dur}">${duration(d)}</button>`).join("")}</div>
          <button type="button" class="nbtn go" id="pf-run" data-do="scan" disabled></button></div>
      </div>
      <div class="col pf-mid">
        <div class="nslot pslot" id="pf-slot">
          <div class="pf-map no-drag" id="pf-map" hidden></div>
          <div class="radar" id="pf-radar" hidden><i></i><i></i><i></i><u></u><b id="pf-count"></b></div>
          <div class="cap pf-none" id="pf-none" hidden></div>
          <div class="pc tl" id="pf-id" hidden></div><div class="pc tr" id="pf-weight" hidden></div><div class="pc pf-view no-drag" id="pf-view" hidden></div>
          <div class="pc bl" id="pf-causes" hidden></div><div class="pc br no-drag" id="pf-do" hidden></div>
        </div>
        <div class="fr plist"><div class="pf-tabs" id="pf-tabs" role="tablist"></div><div class="scroll" id="pf-panel">${loadingBox()}</div></div>
      </div>
      <div class="col"><div class="fr grow pf-opts"><div class="h">${t("n2.perf.opts")}</div><div class="scroll" id="pf-opts"></div></div></div>
    </section>`;
  },
  mount(el, arg) {
    backHints(...(api.can("perf") ? [{ key: "m", cap: "M", text: t("n2.perf.viewMap"), opt: 1 }] : []));
    if (!api.can("perf")) return {};
    const slot = $("#pf-slot", el), panel = $("#pf-panel", el);
    let alive = true, busy = false, failed = null, timer = 0, polling = false, shown = null, weighed = 0, panelAt = "", wanted = Number(arg) || 0;
    if (!wanted) ui.tab = "list"; // on arrive sur la liste ; un lien vers un chunk ouvre sa fiche

    /* --- le détail d'un chunk (ses points actifs, son contenu, ses voisins), relu après chaque action --- */
    const asked = new Map();
    function detail(rank) {
      if (LAG.detail[rank]) return Promise.resolve(LAG.detail[rank]);
      if (!asked.has(rank)) {
        const box = LAG.detail;
        asked.set(rank, X.get("perf", "chunk", { rank }).catch((e) => { if (alive) X.fail("perf", e); return null; })
          .then((d) => { asked.delete(rank); return (box[rank] = d || { loaded: false, spots: [], near: [], entities: [], blocks: [] }); }));
      }
      return asked.get(rank);
    }

    /* --- la scène du milieu --- */
    /** Montre la scène `scn` si elle n'est pas déjà là ; un chunk optimisé a ses faisceaux calmés. */
    async function use(scn, c) {
      const tune = (s) => { if (c) { if (chunkAt(c.rank)?.optimized) s.calm(true); else s.rouse(); } };
      if (shown?.name === scn) { if (shown.scene) tune(shown.scene); return; }
      const mine = shown = { name: scn, scene: null };
      const s = await scene(scn, slot);
      if (shown !== mine) return;
      if (!s) { shown = null; return; } // sans 3D : la page reste complète, l'emplacement vide
      mine.scene = s;
      if (c) { tune(s); trimChunks(stageNow(), scn.slice(6)); }
    }
    function overlays(c, map) {
      for (const id of ["id", "weight", "causes"]) $(`#pf-${id}`, el).hidden = !c || map;
      $("#pf-view", el).hidden = $("#pf-do", el).hidden = !c;
      if (!c) { weighed = 0; return; }
      const share = LAG.report.totalScore > 0 ? Math.max(1, Math.round(c.score / LAG.report.totalScore * 100)) : 0;
      $("#pf-id", el).innerHTML = `<span class="hex rank"><b>${c.rank}</b></span><div><b>${esc(c.world)} · chunk ${c.x}, ${c.z}</b><small>${c.rank === 1 ? t("n2.perf.first") : t("n2.perf.nth", { n: c.rank })}</small>
        <code>${t("x.perf.blocks", { a: c.x * 16, b: c.x * 16 + 15, c: c.z * 16, d: c.z * 16 + 15 })}</code></div>`;
      $("#pf-weight", el).innerHTML = `<div class="bw-big"><b id="pf-points" class="${IMPACT[c.impact] || ""}">${fmtN(c.score)}</b><span>${t("x.perf.points")}</span></div>
        <p style="--ic:${esc(c.color)}"><i></i>${lagImpact(c)} · ${t("n2.perf.share", { p: share })}</p>`;
      if (weighed !== c.rank) { weighed = c.rank; countTo($("#pf-points", el), Math.round(c.score), 0, 900); }
      $("#pf-causes", el).innerHTML = c.causes.slice(0, 4).map((k) => `<span class="cz">${itemIcon(k.icon)}${name(k)} · ${fmtN(k.value)}${k.activity ? " /min" : ""}</span>`).join("");
      $("#pf-view", el).innerHTML = `<div class="fil">${[["3d", "n2.perf.view3d"], ["map", "n2.perf.viewMap"]].map(([v, key]) => `<button type="button" class="${ui.view === v ? "on" : ""}" data-view="${v}" aria-pressed="${ui.view === v}">${t(key)}</button>`).join("")}</div>`;
      const off = busy ? "disabled" : "";
      $("#pf-do", el).innerHTML = !canFix() ? "" : `<button type="button" class="nbtn" data-do="tp" ${off}>${t("x.perf.tp")}</button>
        ${c.optimized ? `<button type="button" class="nbtn bad" data-do="off" ${off} title="${esc(t("x.perf.removeOpt"))}">${t("n2.perf.remove")}</button>`
          : `<button type="button" class="nbtn go" data-do="optimize" title="${esc(t("x.perf.optimize"))}" ${off || (c.plan?.length ? "" : "disabled")}>${t("n2.perf.optimize")}</button>`}`;
    }
    /** Le vrai terrain du chunk et de ses voisins, avec les repères de l'ancienne page (x/voxel.js). */
    async function drawMap(c) {
      const box = $("#pf-map", el);
      if (box.dataset.chunk !== chunkKey(c)) { box.dataset.chunk = chunkKey(c); box.innerHTML = X.voxel("perf-chunk", { height: 440 }); }
      const d = await detail(c.rank);
      if (!alive || ui.sel !== c.rank || ui.view !== "map" || box.hidden) return;
      const x0 = (c.x - 2) * 16, z0 = (c.z - 2) * 16, x1 = (c.x + 3) * 16 - 1, z1 = (c.z + 3) * 16 - 1;
      const area = (cx, cz) => ({ min: [cx * 16, -64, cz * 16], max: [cx * 16 + 15, 320, cz * 16 + 15] });
      const pin = (id, p, icon, label) => ({ id, at: [p.x, p.y + 1, p.z], color: c.color, icon, label });
      X.voxelDraw("perf-chunk", { page: "perf", world: c.world, area: [x0, z0, x1, z1],
        boxes: [{ id: "c", ...area(c.x, c.z), color: c.color, label: `#${c.rank}`, on: true }, ...d.near.map((n) => ({ id: `n${n.rank}`, ...area(n.x, n.z), color: n.color, label: `#${n.rank}`, on: false }))],
        markers: [...d.spots.slice(0, 4).map((p, i) => pin(`s${i}`, p, LAG_SPOT[p.source] || "redstone", `${lagName({ id: p.source })} · ${fmtN(p.perMinute)}/min`)),
          ...(d.entities || []).slice(0, 4).map((x, i) => pin(`e${i}`, x, lagThing(x.type), `${x.count} × ${niceName(x.type)}`)),
          ...(d.blocks || []).slice(0, 4).map((x, i) => pin(`b${i}`, x, x.type, `${x.count} × ${niceName(x.type)}`))],
        onPick: (id) => { if (alive && id[0] === "n") select(Number(id.slice(1))); } }).catch(() => {});
    }
    async function stage() {
      const scanning = !!LAG.status?.scanning, c = scanning ? null : chunkAt(ui.sel), map = !!c && ui.view === "map";
      $("#pf-radar", el).hidden = !scanning;
      const none = $("#pf-none", el);
      none.hidden = !!(c || scanning || !LAG.status);
      none.innerHTML = `<b>${t("x.perf.emptyTitle")}</b>`;
      $("#pf-map", el).hidden = !map;
      slot.classList.toggle("pf-mapped", map);
      overlays(c, map);
      if (!c) { await use("place:perf"); return; } // la tour de guet : pendant une analyse, et tant qu'il n'y en a pas eu
      if (map) { stopScenes(); shown = null; await drawMap(c); return; }
      const [d] = await Promise.all([detail(c.rank), TEX.ready]);
      if (!alive || ui.sel !== c.rank || ui.view !== "3d" || LAG.status?.scanning || !LAG.report) return;
      const key = chunkKey(c);
      setChunk(key, chunkDef(c, d));
      await use(`chunk:${key}`, c);
    }

    /* --- le reste --- */
    const live = () => { const m = now(); return [["#pf-ms", m.mspt, 1], ["#pf-ch", m.chunks, 0], ["#pf-en", m.entities, 0]]; };
    function paintReport(first) {
      const box = $("#pf-report", el), at = box.scrollTop;
      box.innerHTML = reportHTML(); box.scrollTop = at;
      for (const [id, v, dec] of live()) { const e = $(id, el); if (first) countTo(e, v, dec, 1100); else { e._v = v; e.textContent = fmtNum(v, dec); } }
      $("#pf-msv", el).style.width = `${clamp(now().mspt / 50) * 100}%`;
    }
    function paintScan() {
      const s = LAG.status, scanning = !!s?.scanning, left = s?.secondsLeft || 0, total = Math.max(LAG.scanTotal || 60, left);
      $("#pf-say", el).textContent = scanning ? (left > 0 ? t("n2.perf.listening", { n: left }) : t("n2.perf.counting")) : canFix() ? t("n2.perf.scanWhat", { d: duration(ui.dur) }) : t("n2.perf.needFix");
      $("#pf-bar", el).style.width = scanning ? `${(1 - left / total) * 100}%` : "0";
      $("#pf-count", el).textContent = left > 0 ? t("n2.perf.left", { n: left }) : t("n2.perf.counting");
      const run = $("#pf-run", el); run.disabled = scanning || !canFix() || !s; run.textContent = scanning ? t("x.perf.scanning") : t("n2.perf.run", { d: duration(ui.dur) });
      $$(".pf-dur button", el).forEach((b) => { b.disabled = scanning || !canFix(); });
    }
    function paintTabs() {
      const c = LAG.report && chunkAt(ui.sel);
      if (!c && CHUNK_TABS.some(([id]) => id === ui.tab)) ui.tab = "list";
      const tab = ([id, key]) => `<button type="button" role="tab" class="${ui.tab === id ? "on" : ""}" aria-selected="${ui.tab === id}" data-tab="${id}">${t(key)}</button>`;
      $("#pf-tabs", el).innerHTML = `<div class="fil">${SERVER_TABS.map(tab).join("")}</div>${c ? `<span class="pf-of">#${c.rank}</span><div class="fil">${CHUNK_TABS.map(tab).join("")}</div>` : ""}`;
    }
    function panelHTML() {
      if (failed) return `<div class="pf-empty"><p>${esc(X.errText("perf", failed))}</p><button type="button" class="nbtn" data-retry>${t("x.retry")}</button></div>`;
      if (!LAG.status) return loadingBox();
      if (!LAG.report) return emptyHTML();
      if (ui.tab === "list") return listHTML();
      if (ui.tab === "causes") return causesHTML();
      const c = chunkAt(ui.sel); if (!c) return emptyHTML();
      if (ui.tab === "why") return whyHTML(c);
      const d = LAG.detail[c.rank];
      if (!d) { detail(c.rank).then(() => { if (alive && ui.sel === c.rank) paintPanel(); }); return loadingBox(); }
      return ui.tab === "inside" ? insideHTML(d) : ui.tab === "spots" ? spotsHTML(d) : nearHTML(d);
    }
    function paintPanel() {
      const key = `${ui.tab}|${ui.tab === "list" || ui.tab === "causes" ? "" : ui.sel}`, at = key === panelAt ? panel.scrollTop : 0;
      panelAt = key; panel.innerHTML = panelHTML(); panel.scrollTop = at;
    }
    function paintOpts() {
      const box = $("#pf-opts", el), at = box.scrollTop;
      box.innerHTML = LAG.status ? optsHTML(busy) : ""; box.scrollTop = at;
    }
    function paintAll(first) { paintReport(first); paintScan(); paintTabs(); paintPanel(); paintOpts(); stage(); }
    function select(rank, tab) {
      const c = chunkAt(rank); if (!c) return;
      ui.sel = rank; if (tab) ui.tab = tab; if (ui.world && ui.world !== c.world) ui.world = "";
      paintTabs(); paintPanel(); paintOpts(); stage();
      $(`.crow[data-rank="${rank}"]`, el)?.scrollIntoView({ block: "nearest" });
    }

    /* --- les actions --- */
    async function act(route, body) {
      if (busy || !canFix()) return;
      const was = !!chunkAt(ui.sel)?.optimized;
      const done = route === "simulation" ? (body.low ? "toastSimLow" : "toastSimBack") : TOASTS[route];
      busy = true; paintOpts(); overlays(LAG.status?.scanning ? null : chunkAt(ui.sel), ui.view === "map");
      try {
        if (api.mode === "live") await X.post("perf", route, body); else demoAct(route, body);
        toast(t(`x.perf.${done}`, { n: body.rank }));
        if (route !== "tp") { LAG.detail = {}; if (api.mode === "live") await lagLoad(); }
      } catch (e) { X.fail("perf", e); }
      busy = false;
      if (!alive) return;
      if (!was && chunkAt(ui.sel)?.optimized) shown?.scene?.calm?.(false); // la gerbe verte : le chunk à l'écran vient d'être calmé
      paintAll();
    }
    function scanDone() {
      clearInterval(timer); LAG.detail = {}; Object.assign(ui, { sel: 1, tab: "list", world: "", report: LAG.report?.finishedAt });
      if (!alive) return;
      paintAll();
      $$(".crow", el).forEach((r, i) => { r.style.animation = `flash .9s var(--damp) ${Math.min(i, 12) * 70}ms both`; });
      toast(t("x.perf.finished"));
    }
    /** Pendant une analyse : son état chaque seconde, puis le rapport. */
    function watch() {
      clearInterval(timer);
      timer = setInterval(async () => {
        if (api.mode !== "live") {
          LAG.status.secondsLeft = Math.max(0, LAG.status.secondsLeft - 1);
          if (LAG.status.secondsLeft) { paintScan(); return; }
          LAG.status.scanning = false; if (LAG.report) LAG.report.finishedAt = Date.now(); scanDone(); return;
        }
        if (polling) return; polling = true;
        try {
          await lagLoad(false);
          if (!alive) return;
          if (LAG.status.scanning) paintScan(); else { clearInterval(timer); await lagLoad(); scanDone(); }
        } catch (e) { clearInterval(timer); X.fail("perf", e); } finally { polling = false; }
      }, 1000);
    }
    async function startScan() {
      if (!canFix() || !LAG.status || LAG.status.scanning) return;
      LAG.scanTotal = ui.dur; Object.assign(LAG.status, { scanning: true, secondsLeft: ui.dur });
      paintScan(); stage();
      if (api.mode === "live") {
        try { await X.post("perf", "scan", { seconds: ui.dur }); } catch (e) { LAG.status.scanning = false; X.fail("perf", e); if (alive) paintAll(); return; }
      }
      toast(t("x.perf.started")); watch();
    }
    async function load() {
      failed = null;
      try { await lagLoad(); } catch (e) { failed = e; }
      if (!alive) return;
      if (api.mode !== "live" && demoLast === undefined) demoLast = LAG.report?.chunks.find((c) => c.optimized)?.rank ?? null;
      LAG.detail = {};
      // un autre rapport : on repart du plus lourd
      if (ui.report !== (LAG.report?.finishedAt ?? null)) Object.assign(ui, { report: LAG.report?.finishedAt ?? null, sel: 1, world: "" });
      if (wanted && chunkAt(wanted)) { ui.sel = wanted; ui.tab = "why"; }
      else if (!chunkAt(ui.sel)) ui.sel = 1;
      wanted = 0;
      paintAll(true);
      if (LAG.status?.scanning) watch();
    }

    el.addEventListener("click", (e) => {
      const at = (sel) => e.target.closest(sel);
      let b;
      if ((b = at("[data-ck]"))) { const id = b.dataset.ck, open = !b.classList.contains("open"); b.classList.toggle("open", open); b.setAttribute("aria-expanded", open); if (open) ui.open.add(id); else ui.open.delete(id); }
      else if ((b = at("[data-tab]"))) { ui.tab = b.dataset.tab; paintTabs(); paintPanel(); }
      else if ((b = at("[data-pfw]"))) { ui.world = b.dataset.pfw; paintPanel(); }
      else if ((b = at("[data-dur]"))) { ui.dur = Number(b.dataset.dur); $$(".pf-dur button", el).forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); }); paintScan(); if (!LAG.report) paintPanel(); }
      else if ((b = at("[data-view]"))) { ui.view = b.dataset.view; stage(); }
      else if ((b = at("[data-rank]"))) select(Number(b.dataset.rank), b.dataset.then);
      else if (at("[data-retry]")) load();
      else if ((b = at("[data-do]"))) {
        const what = b.dataset.do;
        if (what === "scan") startScan(); else act(what, what === "top" ? { n: 5 } : what === "offall" || what === "undo" ? {} : { rank: ui.sel });
      }
    });
    el.addEventListener("change", (e) => {
      const sw = e.target.closest("input[data-opt]"); if (!sw) return;
      if (sw.dataset.opt === "sim") act("simulation", { low: sw.checked }); else act(sw.checked ? "optimize" : "off", { rank: ui.sel });
    });
    keys({ m: () => { if (!chunkAt(ui.sel) || LAG.status?.scanning) return; ui.view = ui.view === "map" ? "3d" : "map"; stage(); } });
    paintReport(true); paintScan(); paintTabs();
    load();

    // pas de ctl.update : route() ne reconstruirait plus la page (langue changée, droits, erreur relue)
    return {
      tick() {
        if (!$("#pf-ms", el)) return;
        for (const [id, v, dec] of live()) countTo($(id, el), v, dec, 600);
        $("#pf-msv", el).style.width = `${clamp(now().mspt / 50) * 100}%`;
        if (!LAG.status?.advice?.length) $(".pf-report .big", el).textContent = verdict();
      },
      leave() { alive = false; clearInterval(timer); shown = null; },
    };
  },
});

/* ------------------------------------------------------------------ l'ancienne adresse -- */
/* #/x/perf et #/x/perf/map/<rang> (l'ancienne page, et les liens qui la visent) : la même chose ici. */
const viewX = V.x;
V.x = (...args) => {
  const { id, rest } = X.cur();
  if (id !== "perf") return viewX(...args);
  const rank = Number(rest[0]) || 0;
  setTimeout(() => location.replace(rank ? `#/perf/${rank}` : "#/perf"), 0);
  return "";
};
