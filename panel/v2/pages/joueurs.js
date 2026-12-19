/* Nouveau design : les Joueurs, la page « héros » validée. Une seule
   page pour #/joueurs et #/joueur/<pseudo> : la liste à gauche, le joueur choisi debout en 3D au milieu (avec son skin
   seul), son état, son équipement et les actions à droite ; son inventaire entier sous la scène ; argent, grade, homes,
   statistiques et journal sous les actions.
   Elle remplace V.joueurs (app.js) et V.joueur (player.js) en gardant leurs repères : #psearch, [data-world], #ptable,
   [data-player] (app.js) ; [data-act], [data-money], [data-grp-add], [data-grp-del], [data-copy] (player.js). Les
   fenêtres et les actions restent celles de player.js, les données aussi (loadPlayer).
   RÈGLE DE SÛRETÉ : les boutons de player.js agissent sur `playerData.name`. paint() le remet à chaque passage sur le
   joueur AFFICHÉ, ou sur personne (parti, liste vide) : une réponse en retard ne doit jamais faire agir sur un autre. */
import { $, $$, page, strings, item, dg, hex, scene, stopScenes, stageNow, skinCanvas, backHints, keys, serverAddress } from "../core.js";

strings({
  en: { "n2.joueurs.roster": "Online players", "n2.joueurs.noMatch": "Nobody by that name.", "n2.joueurs.noWorldMatch": "Nobody matches these filters.", "n2.joueurs.prev": "Previous", "n2.joueurs.next": "Next", "n2.joueurs.condition": "Condition",
    "n2.joueurs.equipment": "Equipment", "n2.joueurs.stats": "Statistics", "n2.joueurs.left": "{name} left the server.", "n2.joueurs.nextPlayer": "Next player", "n2.joueurs.emptySub": "Players show up here as soon as they join.",
    "n2.joueurs.noRight": "Your access doesn't include seeing the players.", "n2.joueurs.fail": "This player's sheet couldn't be loaded.", "n2.joueurs.retry": "Try again", "n2.joueurs.more": "More below" },
  fr: { "n2.joueurs.roster": "Joueurs en ligne", "n2.joueurs.noMatch": "Personne à ce nom.", "n2.joueurs.noWorldMatch": "Personne avec ces filtres.", "n2.joueurs.prev": "Précédent", "n2.joueurs.next": "Suivant", "n2.joueurs.condition": "État",
    "n2.joueurs.equipment": "Équipement", "n2.joueurs.stats": "Statistiques", "n2.joueurs.left": "{name} a quitté le serveur.", "n2.joueurs.nextPlayer": "Joueur suivant", "n2.joueurs.emptySub": "Les joueurs apparaissent ici dès qu'ils se connectent.",
    "n2.joueurs.noRight": "Ton accès ne permet pas de voir les joueurs.", "n2.joueurs.fail": "La fiche de ce joueur n'a pas pu être chargée.", "n2.joueurs.retry": "Réessayer", "n2.joueurs.more": "Suite plus bas" },
  es: { "n2.joueurs.roster": "Jugadores en línea", "n2.joueurs.noMatch": "Nadie con ese nombre.", "n2.joueurs.noWorldMatch": "Nadie coincide con estos filtros.", "n2.joueurs.prev": "Anterior", "n2.joueurs.next": "Siguiente", "n2.joueurs.condition": "Estado",
    "n2.joueurs.equipment": "Equipo", "n2.joueurs.stats": "Estadísticas", "n2.joueurs.left": "{name} salió del servidor.", "n2.joueurs.nextPlayer": "Siguiente jugador", "n2.joueurs.emptySub": "Los jugadores aparecen aquí en cuanto entran.",
    "n2.joueurs.noRight": "Tu acceso no permite ver a los jugadores.", "n2.joueurs.fail": "No se pudo cargar la ficha de este jugador.", "n2.joueurs.retry": "Reintentar", "n2.joueurs.more": "Más abajo" },
  de: { "n2.joueurs.roster": "Spieler online", "n2.joueurs.noMatch": "Niemand mit diesem Namen.", "n2.joueurs.noWorldMatch": "Kein Spieler passt zu diesen Filtern.", "n2.joueurs.prev": "Zurück", "n2.joueurs.next": "Weiter", "n2.joueurs.condition": "Zustand",
    "n2.joueurs.equipment": "Ausrüstung", "n2.joueurs.stats": "Statistiken", "n2.joueurs.left": "{name} hat den Server verlassen.", "n2.joueurs.nextPlayer": "Nächster Spieler", "n2.joueurs.emptySub": "Spieler erscheinen hier, sobald sie beitreten.",
    "n2.joueurs.noRight": "Dein Zugang erlaubt es nicht, die Spieler zu sehen.", "n2.joueurs.fail": "Das Profil dieses Spielers konnte nicht geladen werden.", "n2.joueurs.retry": "Erneut versuchen", "n2.joueurs.more": "Weiter unten" },
});

/* ------------------------------------------------------------------ état -- */
let sel = "";        // le joueur choisi (gardé d'une visite à l'autre)
let detail = null;   // sa fiche complète (inventaire, niveau, statistiques…), rendue par loadPlayer (player.js)
let lastRow = null;  // sa dernière ligne vue dans la liste : reste à l'écran s'il part
let failed = false;  // la fiche n'a pas pu être chargée
let ui = null;       // la page montée : { loaded(nom) }

const enc = encodeURIComponent;
const dec = (s) => { try { return decodeURIComponent(s || ""); } catch { return s || ""; } };
const routeName = () => location.hash.replace(/^#\//, "").split("/")[0];
const canSee = () => api.can("players");
const online = () => (canSee() ? api.state.online : []);
const rowOf = (name) => online().find((p) => p.name === name);
const pickDefault = () => (rowOf(sel) || rowOf(api.me.name) || online()[0])?.name ?? "";
/** Change de joueur : sa fiche repart de zéro. */
function choose(name) {
  if (name === sel) return false;
  sel = name; detail = null; failed = false; lastRow = null; return true;
}
/** Ce qu'on sait du joueur choisi : sa ligne (en direct), sa fiche, et les deux réunies. */
function model() {
  if (!canSee()) return { row: undefined, d: null, p: null }; // sans le droit : aucune donnée à l'écran, même gardée
  const row = rowOf(sel);
  if (row) lastRow = row;
  const last = lastRow?.name === sel ? lastRow : null, d = detail?.name === sel ? detail : null;
  return { row, d, p: last ? { ...(d || {}), ...last } : null };
}
function stateNow() {
  if (!canSee()) return "noright";
  if (rowOf(sel)) return "on";
  return sel && (lastRow?.name === sel || online().length) ? "gone" : "empty";
}

/* ------------------------------------------------------------------ la liste -- */
const isHidden = (p) => !!((worldFilter && p.world !== worldFilter) || (searchFilter && !p.name.toLowerCase().includes(searchFilter)));
const visible = () => online().filter((p) => !isHidden(p));
const playtime = (p) => t("time.hm", { h: Math.floor((p.playMinutes || 0) / 60), m: (p.playMinutes || 0) % 60 });
const quality = (ping) => (ping < 60 ? 4 : ping < 150 ? 3 : 1); // mêmes seuils que l'ancien tableau
const rowSmall = (p) => `<em>${esc(modeName(p.mode))}</em> · ${esc(p.world)} · ${playtime(p)}`;
const noMatch = () => t(worldFilter ? "n2.joueurs.noWorldMatch" : "n2.joueurs.noMatch");
const rosterRow = (p) => `<button class="pl ${p.name === sel ? "on" : ""}" data-player="${esc(p.name)}" data-skin="${SKINS.has(p.name)}" ${isHidden(p) ? "hidden" : ""}>${head(p.name, "")}
  <span class="n2j-who"><b>${esc(p.name)}</b><small title="${esc(`${modeName(p.mode)} · ${p.world} · ${playtime(p)}`)}">${rowSmall(p)}</small></span>
  <span class="n2j-ping" title="${Number(p.ping)} ms"><span class="ping" data-q="${quality(p.ping)}"><i></i><i></i><i></i><i></i></span><em>${Number(p.ping)} ms</em></span></button>`;
/* app.js écrit playerRows() dans #ptable (recherche, filtre de monde, liste relue toutes les 6 s) : ici, nos lignes. */
window.playerRows = () => {
  if (!canSee()) return `<p class="n2j-none">${t("n2.joueurs.noRight")}</p>`;
  if (!online().length) return `<p class="n2j-none">${t("common.noOne")}</p>`;
  return `${online().map(rosterRow).join("")}<p class="n2j-none n2j-nomatch" ${visible().length ? "hidden" : ""}>${noMatch()}</p>`;
};
/* liveTick (app.js) écrit dans #ptable dès que l'adresse commence par #/joueurs, y compris pendant le rideau, quand la
   page n'est pas encore là : sans cible il lève une TypeError et le panneau affiche « connexion perdue ». Ce double caché,
   dernier du document (la vraie liste passe donc avant lui), reçoit ces écritures. */
const sink = document.createElement("div");
sink.id = "ptable"; sink.hidden = true; document.body.appendChild(sink);

/* ------------------------------------------------------------------ raccords avec player.js -- */
/* loadPlayer redessine toute la page quand la fiche arrive : ici la page reste, seule la fiche se met à jour. */
const classicLoad = window.loadPlayer;
window.loadPlayer = async (name) => {
  // relecture après une action : la vie, le mode… de la liste sont relus tout de suite, sans attendre 6 s
  if (ui && api.mode === "live" && detail?.name === name) await api.refreshPlayers().catch(() => {});
  await classicLoad(name);
  ui?.loaded(name);
};
let hooked = false;
function hookRefresh() { // après main.js, qui enveloppe lui aussi refreshContent : posé au premier montage
  if (hooked) return;
  hooked = true;
  const prev = window.refreshContent;
  window.refreshContent = (fn, arg) => { if (!(ui && fn === V.joueur)) prev(fn, arg); };
}
/* Après une expulsion réussie, player.js renvoie à la liste : l'expulsé sort tout de suite de la nôtre, pour que la
   page ne se rouvre pas sur lui (la vraie liste n'est relue que toutes les 6 s). */
const classicSubmit = window.submitAction;
window.submitAction = async (name, act, body, done) => {
  await classicSubmit(name, act, body, done);
  if (act === "kick" && api.mode === "live" && location.hash === "#/joueurs") {
    api.state.online = api.state.online.filter((p) => p.name !== name);
    const i = NAMES.indexOf(name); if (i >= 0) NAMES.splice(i, 1);
  }
};

/* ------------------------------------------------------------------ morceaux de la fiche -- */
const slotHTML = (it, cls = "") => (!it ? `<div class="sl ${cls}"></div>`
  : `<div class="sl ${cls} ${it.enchanted ? "ench" : ""}" data-tip="${esc(it.name || niceName(it.id))}">${itemIcon(it.id)}${it.amount > 1 ? `<u>${Number(it.amount)}</u>` : ""}</div>`);
const hud = (v, kind) => {
  const [full, half, empty] = kind === "food" ? ["food_full", "food_half", "food_empty"] : ["heart_full", "heart_half", "heart_container"];
  return `<div class="icons">${Array.from({ length: 10 }, (_, i) => `<span class="n2j-ic" style="background-image:url('assets/mc/hud/${empty}.png')">${v - i * 2 >= 1 ? `<img src="assets/mc/hud/${v - i * 2 >= 2 ? full : half}.png" alt="">` : ""}</span>`).join("")}</div>`;
};
const fact = (ico, k, v) => `<div class="fact">${hex(dg(ico), "sm")}<div><div class="k">${k}</div><div class="v ${String(v).length > 9 ? "long" : ""}" title="${esc(v)}">${esc(v)}</div></div></div>`;

function idHTML(p, d) {
  const x = d?.extras || {}, rank = x.groups?.primary, nick = x.essentials?.nick;
  return `<div class="n2j-badges"><span class="live">${t("pp.online")}</span>${rank ? `<span class="role ${rank === "default" ? "plain" : ""}">${esc(rank)}</span>` : ""}</div>
    <h1 class="title ${p.name.length > 11 ? "long" : ""}">${esc(p.name)}</h1>
    <div class="sub">${esc(modeName(p.mode))} · ${esc(p.world)} · ${Number(p.ping)} ms</div>
    ${nick ? `<div class="sub n2j-nick">${t("pp.nick", { nick: esc(nick) })}</div>` : ""}
    ${d && !d.skin ? `<div class="n2j-noskin">${t("pp.noSkin")}</div>` : ""}`;
}
function vitHTML(p, d) {
  const hp = Math.round(p.health ?? 0), food = p.food ?? 0, pct = d ? Math.round((d.exp || 0) * 100) : 0, xyz = `${p.x} ${p.y} ${p.z}`;
  return `<div class="h">${t("n2.joueurs.condition")}</div>
    <div class="bars"><span class="k">${t("pp.health")}</span>${hud(hp, "heart")}<span class="v">${fmtNum(hp / 2)}</span><span class="k">${t("pp.food")}</span>${hud(food, "food")}<span class="v">${fmtNum(food / 2)}</span></div>
    <div class="lvl">${hex(dg("t-level"), "lg")}<span class="n">${d ? Number(d.level) : "–"}</span><div class="w"><div class="k"><span>${t("pp.level")}</span><span>${d ? `${pct} %` : ""}</span></div><div class="vial"><i style="width:${pct}%"></i></div></div></div>
    <div class="facts">${fact("t-luck", t("pp.act.gamemode"), modeName(p.mode))}${fact("carte-monde", t("players.th.world"), p.world)}${fact("t-mana", t("players.th.ping"), `${Number(p.ping)} ms`)}${fact("t-cooldown", t("pp.st.playtime"), playtime(p))}</div>
    <button class="addr n2j-xyz" data-copy="${esc(xyz)}" title="${esc(t("pp.copyCoords"))}">x ${Number(p.x)} · y ${Number(p.y)} · z ${Number(p.z)}</button>`;
}
function gearHTML(d) {
  const worn = d ? [d.armor[3], d.armor[2], d.armor[1], d.armor[0], d.inventory.find((it) => it.slot === d.selected), d.offhand] : Array(6).fill(null);
  return `<div class="h">${t("n2.joueurs.equipment")}</div><div class="slots ${d ? "" : "wait"}">${worn.map((it) => slotHTML(it)).join("")}</div>`;
}
/* un droit par sorte d'action (canAct, player.js) ; warp et mob seulement quand l'intégration est là ; « Expulser » finit
   la dernière ligne */
const actions = () => [["give", "emerald"], ["message", "writable_book"], ["heal", "golden_apple"], ["gamemode", "nether_star"], ["goto", "ender_pearl"],
  ...(api.integ.essentials ? [["warp", "compass_16"]] : []), ...(api.integ.mobs ? [["spawn", "zombie_spawn_egg"]] : []), ["kick", "barrier"]];
function actsHTML(on) {
  const list = actions();
  return list.map(([a, ic], i) => `<button class="nbtn ${a === "kick" ? "bad" : ""}" data-act="${a}" ${on && canAct(a) ? "" : "disabled"} ${i === list.length - 1 && i % 3 !== 2 ? `style="grid-column:span ${3 - (i % 3)}"` : ""}><img src="${item(ic)}" alt=""><span>${t(`pp.act.${a}`)}</span></button>`).join("");
}
/** L'inventaire entier, rangé comme en jeu : les 27 cases, puis la barre en main. Replié, il ne reste que la barre. */
function invHTML(d, open) {
  const inv = new Map((d?.inventory || []).map((it) => [it.slot, it]));
  const body = failed && !d ? `<div class="n2j-fail"><span>${t("n2.joueurs.fail")}</span><button class="nbtn" data-n2j-retry>${t("n2.joueurs.retry")}</button></div>`
    : `<div class="n2j-grid n2j-main ${d ? "" : "wait"}">${Array.from({ length: 27 }, (_, i) => slotHTML(inv.get(i + 9))).join("")}</div>
       <div class="n2j-grid n2j-hot ${d ? "" : "wait"}">${Array.from({ length: 9 }, (_, i) => slotHTML(inv.get(i), d && i === d.selected ? "sel" : "")).join("")}</div>`;
  return `<button class="n2j-invh" data-n2j-inv aria-expanded="${open}"><span>${t("pp.inventory")}</span><em>${d ? `${d.inventory.length} / 36` : t("pp.loading", { name: esc(sel) })}</em><span class="sp"></span><kbd>I</kbd><i></i></button>${body}`;
}
/* sous les actions : les cartes des intégrations (argent, grade, homes), les statistiques, le journal, les sanctions */
const panel = (cls, name, body, src) => `<div class="fr n2j-panel ${cls}"><div class="h">${name}${src ? `<span class="n2j-src">${esc(src)}</span>` : ""}</div>${body}</div>`;
function moreHTML(d, on) {
  if (!d) return "";
  const x = d.extras || {}, off = (a) => (on && canAct(a) ? "" : "disabled"), out = [];
  if (x.money) out.push(panel("n2j-money", t("pp.money"), `
    <div class="n2j-big">${itemIcon("gold_ingot")}<b data-count="${Number(x.money.balance) || 0}" data-count-key="money:${esc(d.name)}" data-text="${esc(x.money.text)}">${esc(x.money.text)}</b></div>
    <div class="n2j-foot"><button class="nbtn go" data-money="give" ${off("money")}>+ ${t("money.give")}</button><button class="nbtn" data-money="take" ${off("money")}>− ${t("money.take")}</button></div>`, api.integ.money || "Vault"));
  if (x.groups) {
    const list = x.groups.list || [], prim = x.groups.primary;
    out.push(panel("n2j-rank", t("pp.rank"), `
    <div class="n2j-big">${itemIcon("name_tag")}<div><b>${esc(prim)}</b>${x.groups.prefix ? `<small>${esc(x.groups.prefix)}</small>` : ""}</div></div>
    <div class="n2j-chips">${list.map((g) => `<span class="n2j-chip ${g.name === prim ? "on" : ""}"><span>${esc(g.name)}</span>${g.expires ? `<em title="${esc(t("grp.left", { n: daysLeft(g.expires) }))}">${fmtUptime(Math.max(0, g.expires - Date.now()))}</em>` : ""}${on && canAct("group") && g.name !== "default" ? `<button data-grp-del="${esc(g.name)}" title="${esc(t("grp.remove"))}" aria-label="${esc(t("grp.remove"))}">×</button>` : ""}</span>`).join("")}</div>
    <div class="n2j-foot"><button class="nbtn" data-grp-add ${off("group")}>+ ${t("grp.add")}</button></div>`, "LuckPerms"));
  }
  if (x.essentials) {
    const homes = x.essentials.homes || [];
    out.push(panel("n2j-homes", `${t("pp.homes")} · ${homes.length}`, `<div class="n2j-list">${homes.map((h) => `<button class="n2j-home" ${h.world ? `data-copy="${esc(`${h.x} ${h.y} ${h.z}`)}"` : "disabled"} title="${esc(t("pp.copyCoords"))}">${itemIcon(worldIcon(h.world || ""))}<b>${esc(h.name)}</b><span>${h.world ? esc(`${h.x} ${h.y} ${h.z}`) : "–"}</span></button>`).join("") || `<p class="n2j-dim">${t("pp.noHomes")}</p>`}</div>`, "EssentialsX"));
  }
  const st = d.stats || {}, n = (v) => (v != null ? fmtNum(v) : "–");
  const stats = [["since", t("time.d", { n: Math.max(0, Math.floor((Date.now() - d.firstPlayed) / 864e5)) }), "compass_16"], ["deaths", n(st.deaths), "bone"],
    ["mobs", n(st.mobKills), "iron_sword"], ["pvp", n(st.playerKills), "diamond_sword"], ["dist", st.walkedKm != null ? `${fmtNum(st.walkedKm, 1)} km` : "–", "leather_boots"]];
  out.push(panel("n2j-stats", t("n2.joueurs.stats"), `<div class="n2j-nums">${stats.map(([k, v, ic]) => `<div>${itemIcon(ic)}<span><b>${v}</b><small>${t(`pp.st.${k}`)}</small></span></div>`).join("")}</div>`));
  if (api.can("audit")) {
    const mine = api.state.audit.filter((e) => e.target === d.name).slice(0, 6);
    out.push(panel("n2j-log", t("pp.inLog"), mine.map((e) => `<div class="n2j-entry"><p><b>${esc(e.who)}</b> ${auditText(e)}</p><small>${ago(e.time)}</small></div>`).join("") || `<p class="n2j-dim">${t("pp.noLog")}</p>`));
  }
  out.push(`<div class="n2j-soon">${hex(item("barrier"), "sm")}<div><b>${t("pp.sanctions")}</b><p>${t("pp.sanctionsText")}</p></div><span class="chipx">${t("tag.soon")}</span></div>`);
  return out.join("");
}
/** Au milieu, quand il n'y a personne à montrer. */
function voidHTML(st) {
  if (st === "noright") return `<div class="fr n2j-card no-drag">${hex(item("totem_of_undying"), "lg")}<p>${t("n2.joueurs.noRight")}</p></div>`;
  if (st === "empty") return `<div class="fr n2j-card no-drag">${hex(item("totem_of_undying"), "lg")}<h2>${t("common.noOne")}</h2><p>${t("n2.joueurs.emptySub")}</p><button class="addr" data-copy="${esc(serverAddress())}">${esc(serverAddress())}</button></div>`;
  return `<div class="fr n2j-card no-drag">${head(sel, "n2j-bighead")}<h2>${esc(sel)}</h2><p>${lastRow?.name === sel ? t("n2.joueurs.left", { name: esc(sel) }) : t("err.offline")}</p>${online().length ? `<button class="nbtn go" data-swap="1">${t("n2.joueurs.nextPlayer")}</button>` : ""}</div>`;
}
/** N'écrit que si quelque chose a changé (le survol et les infobulles ne clignotent pas toutes les 2 s). */
function put(box, html) {
  if (!box || box._html === html) return false;
  box._html = html; box.innerHTML = html; paintHeads(box); return true;
}
const replay = (els) => els.forEach((e, i) => {
  e.style.animation = "none"; void e.offsetWidth; e.style.animation = `n2-rise .6s var(--spring) ${i * 30}ms both`;
  e.addEventListener("animationend", () => { e.style.animation = ""; }, { once: true });
});

/* ------------------------------------------------------------------ la page -- */
page(["joueurs", "joueur"], {
  view(arg) {
    const asked = dec(arg);
    choose(asked || pickDefault());
    /* #/joueurs prend aussitôt l'adresse du joueur montré : main.js ne voit alors qu'une page (« joueur »), et changer
       de joueur appelle update() sans rien reconstruire */
    if (!asked && sel) history.replaceState(null, "", `#/joueur/${enc(sel)}`);
    return `<section class="heros in n2j" data-state="empty">
      <div class="col n2j-left"><div class="fr roster">
        <div class="h">${t("n2.joueurs.roster")} · <span id="n2j-n">${online().length}</span></div>
        <label class="search"><img src="${item("spyglass")}" alt=""><input id="psearch" placeholder="${esc(t("players.search"))}" value="${esc(searchFilter)}" autocomplete="off" spellcheck="false"></label>
        <div class="n2j-worlds" id="n2j-worlds"></div>
        <div class="list scroll" id="ptable"></div>
        <p id="p-count" hidden></p>
      </div></div>
      <div class="n2j-mid">
        <div class="nslot n2j-stage" id="n2j-slot">
          <div class="hero-id" id="n2j-id"></div>
          <div class="n2j-flat" id="n2j-flat" aria-hidden="true"></div>
          <div class="n2j-void" id="n2j-void"></div>
          <button class="swap prev" data-swap="-1" aria-label="${esc(t("n2.joueurs.prev"))}"></button><button class="swap next" data-swap="1" aria-label="${esc(t("n2.joueurs.next"))}"></button>
        </div>
        <div class="hotbar n2j-inv no-drag" id="n2j-inv"></div>
      </div>
      <div class="col n2j-side scroll" id="n2j-side">
        <div class="fr nvitals" id="n2j-vit"></div>
        <div class="fr gear" id="n2j-gear"></div>
        <div class="acts" id="n2j-acts"></div>
        <div class="n2j-more" id="n2j-more"></div>
        <button class="n2j-cue off" id="n2j-cue" data-n2j-cue><span>${t("n2.joueurs.more")}</span></button>
      </div></section>`;
  },
  mount(el) {
    const root = $(".n2j", el), box = (id) => $(`#n2j-${id}`, el), list = $("#ptable", el), side = box("side"), slot = box("slot");
    const mountedAs = routeName(), builtLang = lang();
    let alive = true, was = null, hero = null, heroKey = "", staged = false, retryAt = 0, open = true;
    // sans choix gardé, sur un écran très bas (portable en 768 de haut), l'inventaire s'ouvre replié : la barre en main
    // reste, et la scène garde de la place
    try { const kept = localStorage.getItem("nyxcore:n2-inv"); open = kept ? kept !== "closed" : innerHeight >= 700 || innerWidth < 1040; } catch { /* stockage bloqué : ouvert */ }

    /* la 3D : le joueur sur son estrade, avec son skin seul */
    const showHero = () => {
      const { row, d } = model(); if (!hero || !row) return;
      const name = sel, slim = !!(row.slim ?? d?.slim), key = `${name}|${slim}|${api.mode === "live" && SKINS.has(name)}`;
      if (key === heroKey) return;
      heroKey = key;
      skinCanvas(name, slim).then((skin) => { if (alive && hero && skin && key === heroKey) hero.setHero({ name, slim }, skin, stageNow()); });
    };
    const stage = (on) => {
      if (!on) { if (staged) stopScenes(); staged = false; hero = null; heroKey = ""; return; }
      if (staged) { showHero(); return; }
      if (performance.now() < retryAt) return;
      staged = true;
      scene("heros", slot).then((s) => {
        if (!alive || !staged) return;
        if (!s) { staged = false; retryAt = performance.now() + 20_000; return; } // pas de 3D (textures pas encore là, pas de WebGL)
        hero = s; showHero();
      });
    };

    /* « Suite plus bas » : visible tant que la colonne de droite a quelque chose sous le bord (la marge laissée à Nyxie,
       sous la dernière carte, ne compte pas) */
    const cue = () => box("cue")?.classList.toggle("off", side.scrollHeight - side.clientHeight - side.scrollTop < 96);

    const roster = () => {
      const all = online(), rows = $$("[data-player]", list);
      const same = all.length && rows.length === all.length && all.every((p, i) => rows[i].dataset.player === p.name && rows[i].dataset.skin === String(SKINS.has(p.name)));
      if (!same) { // quelqu'un arrive ou part : la liste est refaite, sans perdre le défilement
        const html = window.playerRows();
        if (list._html !== html) { const y = list.scrollTop; list._html = html; list.innerHTML = html; list.scrollTop = y; paintHeads(list); }
      } else { // sinon chaque ligne est retouchée en place
        all.forEach((p, i) => {
          const b = rows[i], small = $("small", b), line = rowSmall(p);
          b.classList.toggle("on", p.name === sel); b.hidden = isHidden(p);
          if (small._v !== line) { small._v = line; small.innerHTML = line; small.title = `${modeName(p.mode)} · ${p.world} · ${playtime(p)}`; }
          $(".ping", b).dataset.q = quality(p.ping); $(".n2j-ping em", b).textContent = `${p.ping} ms`; $(".n2j-ping", b).title = `${p.ping} ms`;
        });
        const none = $(".n2j-nomatch", list); if (none) { none.hidden = !!visible().length; none.textContent = noMatch(); }
      }
      $("#n2j-n", el).textContent = online().length;
      // les mondes (filtre de l'ancienne page) : ceux où il y a quelqu'un, plus celui qu'on filtre déjà
      const names = [...new Set([...all.map((p) => p.world), ...(worldFilter ? [worldFilter] : [])])];
      put(box("worlds"), names.length > 1 || worldFilter ? `<button class="${worldFilter ? "" : "on"}" data-world="">${t("players.all")}</button>${names.map((w) => `<button class="${worldFilter === w ? "on" : ""}" data-world="${esc(w)}">${esc(w)}</button>`).join("")}` : "");
    };
    /** Garde la ligne choisie visible, sans faire défiler la page (positions de mise en page : l'arrivée en cascade, qui
        met la liste à l'échelle, ne les fausse pas). */
    const reveal = () => {
      const b = $("[data-player].on", list); if (!b) return;
      const top = b.offsetTop, bottom = top + b.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = top - 6; else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 6;
    };

    const paint = (swap = false) => {
      const st = stateNow(), { row, d, p } = model(), on = st === "on", came = on && was !== null && was !== "on";
      was = st;
      playerData = on ? d || { ...row } : null; // voir la règle de sûreté en tête de fichier
      root.dataset.state = st; root.toggleAttribute("data-nodata", !p || st === "empty" || st === "noright");
      root.toggleAttribute("data-alone", online().length < (on ? 2 : 1));
      roster();
      put(box("id"), on ? idHTML(p, d) : "");
      put(box("void"), on ? "" : voidHTML(st));
      put(box("flat"), on ? head(sel, "n2j-bighead") : "");
      // sans rien à montrer, la fiche est vidée : il n'y reste ni les données ni les boutons d'un autre
      put(box("vit"), p ? vitHTML(p, d) : "");
      put(box("gear"), p ? gearHTML(d) : "");
      put(box("acts"), p ? actsHTML(on) : "");
      put(box("inv"), p ? invHTML(d, open) : "");
      if (put(box("more"), p ? moreHTML(d, on) : "")) countUp(box("more"));
      box("inv").classList.toggle("closed", !open);
      stage(on);
      if (swap && on) {
        replay([...box("id").children, ...$$(".sl", box("inv")), ...$$(".sl", box("gear"))]);
        const bar = $(".vial i", box("vit")), w = bar?.style.width;
        if (bar) { bar.style.transition = "none"; bar.style.width = "0"; void bar.offsetWidth; bar.style.transition = ""; bar.style.width = w; }
      }
      cue();
      if (came) load(); // il est revenu : sa fiche est relue
    };
    const load = () => { if (rowOf(sel)) { failed = false; window.loadPlayer(sel); } };

    const select = (name) => {
      const changed = choose(name);
      if (changed) { was = null; side.scrollTop = 0; }
      paint(changed); reveal(); load();
      // en colonne (écran étroit), la liste est tout en bas : on remonte voir le joueur choisi
      if (changed && matchMedia("(max-width: 1039px)").matches && slot.getBoundingClientRect().bottom < 160) slot.scrollIntoView({ block: "start", behavior: "smooth" });
    };
    /** Joueur d'avant ou d'après, parmi ceux que la recherche et le filtre montrent. */
    const step = (way) => {
      const shown = visible().length ? visible() : online(); if (!shown.length) return;
      const i = shown.findIndex((p) => p.name === sel);
      const next = shown[i < 0 ? (way > 0 ? 0 : shown.length - 1) : (i + way + shown.length) % shown.length];
      if (next.name !== sel) location.replace(`#/joueur/${enc(next.name)}`);
    };
    const toggleInv = () => {
      open = !open;
      try { localStorage.setItem("nyxcore:n2-inv", open ? "open" : "closed"); } catch { /* stockage bloqué */ }
      $("[data-n2j-inv]", el)?.setAttribute("aria-expanded", open); box("inv").classList.toggle("closed", !open);
      box("inv")._html = null; paint();
    };

    el.addEventListener("click", (e) => {
      const sw = e.target.closest("[data-swap]"), line = e.target.closest("[data-player]");
      if (sw) step(+sw.dataset.swap);
      else if (line && line.dataset.player === sel) load(); // un autre joueur : app.js change l'adresse ; le même : relu
      else if (e.target.closest("[data-n2j-inv]")) toggleInv();
      else if (e.target.closest("[data-n2j-retry]")) { box("inv")._html = null; load(); paint(); }
      else if (e.target.closest("[data-n2j-cue]")) side.scrollBy({ top: side.clientHeight * .75, behavior: "smooth" });
    });
    side.addEventListener("scroll", cue, { passive: true });
    /* Échap ferme d'abord la fenêtre ouverte : sans cela le raccourci « retour au camp » partait en même temps */
    const onEscape = (e) => { if (e.key === "Escape" && document.getElementById("nx-modal")) { e.preventDefault(); closeModal(); } };
    window.addEventListener("keydown", onEscape, true);

    const quick = [["g", "give"], ["h", "heal"]].filter(([, a]) => canAct(a));
    backHints({ key: "ArrowLeft", cap: "←", text: t("n2.joueurs.prev"), opt: 1 }, { key: "ArrowRight", cap: "→", text: t("n2.joueurs.next"), opt: 1 },
      ...quick.map(([k, a]) => ({ key: k, cap: k.toUpperCase(), text: t(`pp.act.${a}`), opt: 1 })), { key: "i", cap: "I", text: t("pp.inventory"), opt: 1 });
    keys({ ArrowLeft: () => step(-1), ArrowRight: () => step(1), i: toggleInv, ...Object.fromEntries(quick.map(([k, a]) => [k, () => $(`[data-act="${a}"]`, el)?.click()])) });

    hookRefresh();
    ui = {
      /** La fiche demandée est arrivée (ou pas) ; `playerData` vient d'être écrit par player.js. */
      loaded(name) {
        if (name === sel) {
          if (playerData?.name === name && playerData.inventory) { detail = playerData; failed = false; }
          else if (!detail) failed = true;
        }
        paint(); // remet aussi playerData sur le joueur affiché, si la réponse était pour un autre
      },
    };
    paint(true);
    requestAnimationFrame(reveal);
    const late = setTimeout(cue, 1000); // après l'arrivée en cascade
    load();

    const ctl = {
      update(arg) {
        // la langue change : main.js garderait la page telle quelle, on lui fait tout reconstruire, barre comprise
        if (lang() !== builtLang) { ctl.update = null; window.route(); return; }
        const name = dec(arg) || pickDefault();
        if (!arg && name) history.replaceState(null, "", `#/joueur/${enc(name)}`);
        select(name);
      },
      tick() {
        // la page s'est ouverte vide et quelqu'un arrive : on le montre
        if (!sel && online().length) {
          if (mountedAs === "joueurs") { window.refreshContent(V.joueurs); return; } // remontée sous l'adresse « joueur »
          history.replaceState(null, "", `#/joueur/${enc(pickDefault())}`); select(pickDefault()); return;
        }
        paint();
      },
      resize: cue,
      leave() { alive = false; ui = null; clearTimeout(late); window.removeEventListener("keydown", onEscape, true); },
    };
    return ctl;
  },
});
