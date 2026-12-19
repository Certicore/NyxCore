/* NyxCore — page d'accueil (thème Donjons) : la Vitrine
   .
   La mosaïque de photos en jeu (id hub-* tenus à jour par app.js), habillée de la DA : tuiles carrées à filet gris et équerres,
   étiquettes en plaques, titres en police du jeu avec l'objet de l'onglet dans un hexagone, flèche en plaque dorée, bouton
   vert du jeu ; modules en fiches carrées. Styles : dungeons-home.css. */
(() => {
  const IC = "assets/dungeons/";
  const MC = (n) => `assets/mc/item/${n}.png`;

  function dgVitrine() {
    const s = api.state, st = api.stats;
    if (!api.lastLog && api.mode !== "live") { const l = DEMO_LOGS.at(-1); if (l) api.lastLog = `[${l.level}] ${l.text}`; }
    const soon = MODULES.filter((m) => m.status === "soon");
    const tile = (href, area, photo, icon, label, title, body = "") => `
      <a class="dv-tile" ${ACC.pageOpen(href.slice(2)) ? `href="${href}"` : `aria-disabled="true"`} style="grid-area:${area}${ACC.pageOpen(href.slice(2)) ? "" : ";filter:grayscale(1) brightness(.5);pointer-events:none"}">
        <span class="dv-photo" style="background-image:url('${PH(photo)}')"></span>
        <div class="dv-top"><span class="dv-tag">${label}</span></div>
        <div class="dv-body">${body}</div>
        <div class="dv-title"><span class="dv-hx"><img src="${icon}" alt=""></span><h3>${title}</h3><span class="dv-go"></span></div>
      </a>`;
    const plate = (icon, id, v, label) => `<div class="dv-plate"><img src="${icon}" alt=""><b${id ? ` id="${id}"` : ""}>${v}</b><small>${label}</small></div>`;
    return `
    <div class="dv-home">
      <header class="dv-head">
        <div><span class="dg-kicker">${hello()}, ${esc(api.me.name)}</span><h1 class="dg-name">${esc(api.info.name)}</h1></div>
      </header>
      <main class="dv-grid">
        <a class="dv-tile dv-hero" href="#/tableau" style="grid-area:hero">
          <span class="dv-photo" style="background-image:url('${PH("nyx-tableau")}')"></span>
          <div class="dv-top"><span class="dv-live"><i></i>${t("hub.live")}</span><span class="dv-tag">${esc(api.info.software)} ${esc(api.info.minecraft)}</span></div>
          <div class="dv-body dv-hero-body">
            <div class="dv-tps"><strong id="hub-tps">${(s.tps.at(-1) ?? 20).toFixed(1)}</strong><span>TPS</span></div>
            <div class="dv-plates">
              ${plate(IC + "t-cooldown.png", "hub-mspt", (s.mspt.at(-1) ?? 0).toFixed(1), "MSPT")}
              ${plate(IC + "fiole-ether.png", "hub-mem", `${fmtGo(st.memUsed)} ${t("unit.gb")}`, t("kpi.memory"))}
              ${plate(IC + "gemme-bleue.png", "", `${st.online}/${st.maxPlayers}`, t("kpi.players"))}
              ${plate(IC + "parchemin.png", "", fmtUptime(api.info.uptimeMs), t("hub.uptime"))}
            </div>
            <canvas class="dv-chart" id="hub-chart"></canvas>
          </div>
          <div class="dv-title"><span class="dv-hx"><img src="${MC("recovery_compass_16")}" alt=""></span><h3>${t("page.tableau")}</h3><span class="dv-open">${t("common.open")}</span></div>
        </a>
        ${tile("#/joueurs", "players", "nuit-communaute", MC("totem_of_undying"), t("hub.online", { n: st.online }), t("page.joueurs"),
          `<div class="dv-heads">${NAMES.slice(0, 8).map((n) => head(n, "")).join("")}</div>`)}
        ${tile("#/tableau", "world", "paysage-couchant", IC + "carte-monde.png", t("hub.worldLabel"), t("world.title"),
          `<div class="dv-plates">${plate(IC + "carte-tresor.png", "hub-chunks", fmtNum(st.chunks), t("world.chunks"))}${plate(IC + "t-fighting.png", "hub-ents", fmtNum(st.entities), t("world.entities"))}</div>`)}
        ${tile("#/console", "console", "heros-crepuscule", IC + "bloc-commande.png", t("hub.consoleLabel"), t("page.console"),
          `<div class="dv-log mono" id="hub-log">${esc(api.lastLog || "…")}</div>`)}
        ${tile("#/reglages", "settings", "nyx-reglages", MC("comparator"), t("hub.settingsLabel"), t("tab.reglages"))}
        ${tile("#/journal", "log", "nuit-chateau", MC("writable_book"), t("hub.journalLabel"), t("page.journal"))}
        ${tile("#/acces", "access", "nyx-acces", IC + "cle-or.png", t("hub.accessLabel"), t("hub.access"))}
      </main>
      <section class="dv-mods">
        <div class="dv-mods-text">
          <span class="dv-tag">Nyx Suite</span>
          <h2 class="dg-name dg-name-md">${t("page.modules")}</h2>
          <p>${t("hub.installed", { n: MODULES.filter((m) => m.status === "installed").length })} · ${t("hub.comingSoon", { n: soon.length })}</p>
          <a class="dv-open" href="#/modules">${t("hub.allModules")}</a>
        </div>
        <div class="dv-mod-row">${MODULES.filter((m) => m.page).map((m) => `
          <a class="dv-mod ${m.status}" href="${modHref(m)}" style="--c:${m.color}">
            <span class="dv-hx"><img src="${I(m.icon)}" alt=""></span>
            <b>${m.name.replace("Nyx", "")}</b>
            ${m.status === "soon" ? `<img class="dv-lock" src="${I("af_verrouille")}" alt="">` : `<span class="dv-mod-tag">${modTag(m)}</span>`}
          </a>`).join("")}</div>
      </section>
    </div>`;
  }

  V.accueil = dgVitrine;
})();
