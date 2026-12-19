/* Le Camp, l'accueil : une grande
   tuile pour le Tableau (TPS, tick, mémoire, joueurs, durée, courbe), une tuile par page avec son lieu en blocs,
   vivant, et son contenu en direct. Journal et Accès sont deux plaques en haut à droite. */
import { $, $$, page, strings, item, dg, hex, level, now, spark, scenes, stageNow, skinCanvas, hints, keys, go, serverAddress, burst } from "../core.js";

strings({
  en: { "n2.camp.online": "Online", "n2.camp.live": "Live", "n2.camp.open": "Open", "n2.camp.tick": "ms a tick", "n2.camp.players": "players", "n2.camp.uptime": "uptime",
    "n2.camp.perfect": "Perfect", "n2.camp.slowing": "Slowing down", "n2.camp.lagging": "Lagging", "n2.camp.onlineN": { one: "{n} online", other: "{n} online" }, "n2.camp.nobody": "Nobody online",
    "n2.camp.console": "Logs and commands", "n2.camp.noConsole": "No new line yet", "n2.camp.perfTag": "Chunks and entities", "n2.camp.chunks": "loaded chunks", "n2.camp.entities": "entities",
    "n2.camp.settingsTag": "MOTD and rules", "n2.camp.modulesN": "{n} of {total} installed", "n2.camp.integN": { one: "{n} plugin detected", other: "{n} plugins detected" }, "n2.camp.integNone": "Link your other plugins" },
  fr: { "n2.camp.online": "En ligne", "n2.camp.live": "En direct", "n2.camp.open": "Ouvrir", "n2.camp.tick": "ms par tick", "n2.camp.players": "joueurs", "n2.camp.uptime": "allumé",
    "n2.camp.perfect": "Parfait", "n2.camp.slowing": "Ralentit", "n2.camp.lagging": "Ça rame", "n2.camp.onlineN": { one: "{n} en ligne", other: "{n} en ligne" }, "n2.camp.nobody": "Personne en ligne",
    "n2.camp.console": "Journal et commandes", "n2.camp.noConsole": "Pas encore de nouvelle ligne", "n2.camp.perfTag": "Chunks et entités", "n2.camp.chunks": "chunks chargés", "n2.camp.entities": "entités",
    "n2.camp.settingsTag": "MOTD et règles", "n2.camp.modulesN": "{n} sur {total} installés", "n2.camp.integN": { one: "{n} plugin détecté", other: "{n} plugins détectés" }, "n2.camp.integNone": "Relie tes autres plugins" },
  es: { "n2.camp.online": "En línea", "n2.camp.live": "En directo", "n2.camp.open": "Abrir", "n2.camp.tick": "ms por tick", "n2.camp.players": "jugadores", "n2.camp.uptime": "encendido",
    "n2.camp.perfect": "Perfecto", "n2.camp.slowing": "Va más lento", "n2.camp.lagging": "Con lag", "n2.camp.onlineN": { one: "{n} en línea", other: "{n} en línea" }, "n2.camp.nobody": "Nadie en línea",
    "n2.camp.console": "Registro y comandos", "n2.camp.noConsole": "Aún no hay líneas nuevas", "n2.camp.perfTag": "Chunks y entidades", "n2.camp.chunks": "chunks cargados", "n2.camp.entities": "entidades",
    "n2.camp.settingsTag": "MOTD y reglas", "n2.camp.modulesN": "{n} de {total} instalados", "n2.camp.integN": { one: "{n} plugin detectado", other: "{n} plugins detectados" }, "n2.camp.integNone": "Conecta tus otros plugins" },
  de: { "n2.camp.online": "Online", "n2.camp.live": "Live", "n2.camp.open": "Öffnen", "n2.camp.tick": "ms pro Tick", "n2.camp.players": "Spieler", "n2.camp.uptime": "Laufzeit",
    "n2.camp.perfect": "Perfekt", "n2.camp.slowing": "Wird langsam", "n2.camp.lagging": "Es laggt", "n2.camp.onlineN": { one: "{n} online", other: "{n} online" }, "n2.camp.nobody": "Niemand online",
    "n2.camp.console": "Protokoll und Befehle", "n2.camp.noConsole": "Noch keine neue Zeile", "n2.camp.perfTag": "Chunks und Entities", "n2.camp.chunks": "geladene Chunks", "n2.camp.entities": "Entities",
    "n2.camp.settingsTag": "MOTD und Regeln", "n2.camp.modulesN": "{n} von {total} installiert", "n2.camp.integN": { one: "{n} Plugin erkannt", other: "{n} Plugins erkannt" }, "n2.camp.integNone": "Verbinde deine anderen Plugins" },
});

const SCENES = { tableau: "place:tableau", joueurs: "heros", console: "place:console", perf: "place:perf", reglages: "place:reglages", modules: "place:modules", integrations: "place:integrations" };
const verdict = (lv) => t(lv === "ok" ? "n2.camp.perfect" : lv === "warn" ? "n2.camp.slowing" : "n2.camp.lagging");
const plate = (ico, id, v, label) => `<div class="vt-pl"><img src="${ico}" alt=""><b${id ? ` id="${id}"` : ""}>${v}</b><small>${label}</small></div>`;
/** Le titre d'une tuile : l'objet de la page dans son hexagone (avec ses effets), le nom, puis la flèche ou le bouton. */
const label = (ico, name, end) => `<div class="vt-t"><span class="emb ico"><i class="ray"></i><i class="ray b"></i><i class="imp"></i><i class="gl"></i><i class="gl"></i><i class="gl"></i><img src="${ico}" alt=""></span><h3>${name}</h3>${end}</div>`;
/** Un onglet fermé à cette session (page Accès) : sa tuile reste, éteinte, sans lien ni contenu. */
const shut = (k, ico, name, i) => `<div class="fr vt shut" data-k="${k}" style="grid-area:${k === "joueurs" ? "heros" : k};--i:${i}">
  <div class="vt-sc" data-scene="${SCENES[k]}"></div><div class="vt-top"><span class="vt-tag">${t("acc.closed")}</span></div>
  <div class="vt-b"></div>${label(ico, name, `<span class="vt-lock"><img src="${item("iron_door")}" alt=""></span>`)}<i class="brume"></i></div>`;
const tile = (k, ico, name, tag, body, i) => !ACC.pageOpen(k) ? shut(k, ico, name, i) : `<a class="fr vt" href="#/${k}" data-k="${k}" style="grid-area:${k === "joueurs" ? "heros" : k};--i:${i}">
  <div class="vt-sc" data-scene="${SCENES[k]}"></div><div class="vt-top"><span class="vt-tag">${tag}</span></div>
  <div class="vt-b">${body}</div>${label(ico, name, `<span class="vt-go"></span>`)}<i class="brume"></i></a>`;

const headsRow = () => (NAMES.length ? `${NAMES.slice(0, 8).map((n) => head(n, "")).join("")}${NAMES.length > 8 ? `<span>+${NAMES.length - 8}</span>` : ""}` : "");
const lastLines = () => (api.recentLogs || []).slice();

page("accueil", {
  immersive: true,
  view() {
    const m = now(), motd = api.info.motd.split(/\n|<newline>|<br>/), mods = MODULES.filter((x) => x.page);
    const installed = MODULES.filter((x) => x.status === "installed").length;
    const found = INTEGRATIONS.filter((it) => integFound(it));
    return `<section class="full in v-vitrine">
      <div class="full-top"><div class="hello">
        <div><div class="eyebrow">${hello()}, ${esc(api.me.name)}</div><h1 class="title">${esc(api.info.name)}</h1></div>
        <div class="sub"><span class="live">${t("n2.camp.online")}</span><span class="chipx">${esc(api.info.software)} ${esc(api.info.minecraft)}</span><button class="addr" data-n2-copy="${esc(serverAddress())}">${esc(serverAddress())}</button></div>
      </div></div>
      <div class="full-body" id="full"><div class="vit">
        <div class="vit-liens">${api.can("audit") ? `<a class="vit-l" href="#/journal">${hex(item("book"), "sm")}<span>${t("page.journal")}</span></a>` : ""}<a class="vit-l" href="#/acces">${hex(item("trial_key"), "sm")}<span>${t("page.acces")}</span></a></div>
        <div class="vit-g">
          <a class="fr vt hero" href="#/tableau" data-k="tableau" style="grid-area:tableau;--i:0">
            <div class="vt-sc" data-scene="place:tableau"></div>
            <div class="vt-top"><span class="live">${t("n2.camp.live")}</span><span class="vt-tag">${esc(api.info.software)} ${esc(api.info.minecraft)}</span></div>
            <div class="vt-b">
              <div class="vt-tps"><b id="v-tps">${fmtNum(m.tps, 1)}</b><span>TPS</span><em class="verdict" id="v-verdict"></em></div>
              <div class="vt-pls">${plate(dg("t-cooldown"), "v-ms", fmtNum(m.mspt, 1), t("n2.camp.tick"))}${plate(dg("fiole-ether"), "v-mem", fmtNum(m.mem, 1), `/ ${fmtNum(m.memMax, 1)} ${t("unit.gb")}`)}${plate(dg("gemme-bleue"), "v-pl", `${m.online} / ${m.max}`, t("n2.camp.players"))}${plate(dg("parchemin"), "", fmtUptime(api.info.uptimeMs), t("n2.camp.uptime"))}</div>
              <canvas class="spark" id="v-spark"></canvas>
            </div>${label(item("recovery_compass_16"), t("n2.tab.dashboard"), `<span class="nbtn go">${t("n2.camp.open")}</span>`)}<i class="brume"></i></a>
          ${tile("joueurs", item("totem_of_undying"), t("page.joueurs"), `<span id="v-online">${m.online ? t("n2.camp.onlineN", { n: m.online }) : t("n2.camp.nobody")}</span>`, `<div class="vt-heads" id="v-heads">${headsRow()}</div>`, 1)}
          ${tile("console", item("writable_book"), t("page.console"), t("n2.camp.console"), `<div class="vt-log" id="v-log"></div><span id="hub-log" hidden></span>`, 2)}
          ${tile("perf", item("spyglass"), t("page.perf"), t("n2.camp.perfTag"), `<div class="vt-pls">${plate(dg("carte-tresor"), "v-chunks", fmtNum(m.chunks), t("n2.camp.chunks"))}${plate(dg("t-fighting"), "v-ents", fmtNum(m.entities), t("n2.camp.entities"))}</div>`, 3)}
          ${tile("reglages", item("comparator"), t("tab.reglages"), t("n2.camp.settingsTag"), `<div class="vt-motd"><img src="assets/logo.png" alt=""><div><b>${esc(api.info.name)}</b><span>${miniToHtml(motd[motd.length - 1] || "")}</span></div></div>`, 4)}
          ${tile("modules", item("chest_minecart"), t("page.modules"), "Nyx Suite", `<div class="vt-ic">${mods.map((x) => `<img class="${x.status === "installed" ? "" : "off"}" src="${I(x.icon)}" alt="">`).join("")}</div><p class="vt-n">${t("n2.camp.modulesN", { n: installed, total: MODULES.length })}</p>`, 5)}
          ${tile("integrations", item("nether_star"), t("page.integrations"), found.length ? t("n2.camp.integN", { n: found.length }) : t("n2.camp.integNone"), `<div class="vt-ic lg">${found.slice(0, 5).map((it) => (it.logo ? `<img src="assets/integrations/${it.id}.png" alt="">` : itemIcon(it.icon))).join("")}${found.length > 5 ? `<span>+${found.length - 5}</span>` : ""}</div>`, 6)}
        </div></div></div></section>`;
  },
  mount(el) {
    const tiles = $$(".vt", el); let live = {}, alive = true, li = 0;
    scenes(tiles.map((tl) => [$(".vt-sc", tl).dataset.scene, $(".vt-sc", tl), tl])).then(async (s) => {
      if (!alive) return; live = s;
      live["place:tableau"]?.setHealth(level());
      const first = api.state.online[0]?.name ?? api.me.name, skin = await skinCanvas(first);
      if (alive && skin && live.heros) live.heros.setHero({ name: first, slim: !!api.state.online[0]?.slim }, skin, stageNow());
    });
    tiles.forEach((tl) => {
      const sc = () => live[$(".vt-sc", tl).dataset.scene];
      if (tl.classList.contains("shut")) return;
      tl.onpointerenter = () => { burst($(".imp", tl)); sc()?.setHot?.(true); };
      tl.onpointerleave = () => sc()?.setHot?.(false);
    });
    // la tuile Console montre les dernières lignes à tour de rôle ; quand le serveur ralentit, elle garde la dernière alerte
    const log = () => {
      const box = $("#v-log", el); if (!box) return;
      const lines = lastLines(), warn = level() !== "ok" && [...lines].reverse().find((l) => l.level === "WARN" || l.level === "ERROR");
      const l = warn || lines[lines.length - 1 - (li++ % Math.min(6, lines.length || 1))];
      if (!l) { box.className = "vt-log"; box.textContent = t(api.can("console") ? "n2.camp.noConsole" : "common.noOne"); return; }
      box.className = `vt-log ${l.level === "WARN" ? "warn" : l.level === "ERROR" ? "err" : ""}`;
      box.innerHTML = `<time>${new Date(l.time || Date.now()).toTimeString().slice(0, 5)}</time>${esc(l.text)}`;
    };
    if (api.mode === "live") pollConsole(); else if (!api.recentLogs?.length) DEMO_LOGS.forEach(pushLog);
    log(); const iv = setInterval(log, 3400);
    const paint = () => {
      const m = now(), lv = level(m.tps), v = $("#v-verdict", el); if (!v) return;
      const set = (id, text) => { const e = $(id, el); if (e) e.textContent = text; };
      set("#v-tps", fmtNum(m.tps, 1)); $("#v-tps", el).className = lv === "ok" ? "" : lv; set("#v-ms", fmtNum(m.mspt, 1)); set("#v-mem", fmtNum(m.mem, 1));
      set("#v-pl", `${m.online} / ${m.max}`); set("#v-chunks", fmtNum(m.chunks)); set("#v-ents", fmtNum(m.entities));
      set("#v-online", m.online ? t("n2.camp.onlineN", { n: m.online }) : t("n2.camp.nobody"));
      const hr = $("#v-heads", el), names = NAMES.join("|"); if (hr && hr.dataset.names !== names) { hr.dataset.names = names; hr.innerHTML = headsRow(); paintHeads(hr); }
      v.className = `verdict ${lv === "ok" ? "" : lv}`; v.textContent = verdict(lv); spark($("#v-spark", el), api.state.tps); live["place:tableau"]?.setHealth(lv);
    };
    setTimeout(paint, 60);
    const quick = [["j", "joueurs"], ["c", "console"]].filter(([, k]) => ACC.pageOpen(k));
    hints([...quick.map(([key, k]) => ({ key, cap: key.toUpperCase(), text: t(`page.${k}`), opt: 1 })), "-"]);
    keys(Object.fromEntries(quick.map(([key, k]) => [key, () => go(`#/${k}`)])));
    return { tick: paint, resize: () => spark($("#v-spark", el), api.state.tps), leave: () => { alive = false; clearInterval(iv); tiles.forEach((tl) => clearInterval($(".imp", tl)._t)); } };
  },
});
