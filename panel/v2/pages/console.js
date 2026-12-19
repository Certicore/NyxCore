/* Nouveau design : la Console. Le journal à gauche, les commandes
   rapides et le lieu en blocs à droite. Tout ce qui agit reste dans app.js, servi par les mêmes repères : les lignes
   (#console, .ln, data-l : pushLog, pollConsole), les filtres ([data-lvl]), la saisie (form#cmd, #cmd-in) et la
   sélection de lignes pour Nyxie (.con-wrap, .ln.sel, #con-ask). Ici : le dessin, les commandes rapides (envoyées par
   le même formulaire), la 3D, la petite fiole des alertes et des erreurs, et l'envol des lignes vers Nyxie. */
import { $, $$, page, strings, item, hex, scene, stageNow, hints, keys, go } from "../core.js";

strings({
  en: { "n2.console.live": "Live", "n2.console.placeholder": "Type a command, Enter to send", "n2.console.quick": "Quick commands",
    "n2.console.q.day": "Set day", "n2.console.q.weather": "Clear the weather", "n2.console.q.save": "Save the world", "n2.console.q.list": "List players", "n2.console.q.restart": "Announce a restart", "n2.console.q.wl": "Reload the whitelist", "n2.console.q.restartCmd": "say Restart in 5 minutes",
    "n2.console.click": "Click", "n2.console.pick": "Pick lines for Nyxie (drag for several)", "n2.console.shift": "Shift", "n2.console.range": "Range", "n2.console.ctrl": "Ctrl", "n2.console.add": "Add one", "n2.console.type": "Type a command",
    "n2.console.empty": "No new line yet.", "n2.console.none": "No line at this level.", "n2.console.noRight": "Your session can't read the console.", "n2.console.askLine": "Ask Nyxie about this line" },
  fr: { "n2.console.live": "En direct", "n2.console.placeholder": "Tape une commande, Entrée pour l'envoyer", "n2.console.quick": "Commandes rapides",
    "n2.console.q.day": "Mettre le jour", "n2.console.q.weather": "Arrêter la pluie", "n2.console.q.save": "Sauvegarder le monde", "n2.console.q.list": "Lister les joueurs", "n2.console.q.restart": "Annoncer un redémarrage", "n2.console.q.wl": "Recharger la liste blanche", "n2.console.q.restartCmd": "say Redémarrage dans 5 minutes",
    "n2.console.click": "Clic", "n2.console.pick": "Choisir des lignes pour Nyxie (glisser pour plusieurs)", "n2.console.shift": "Maj", "n2.console.range": "Une plage", "n2.console.ctrl": "Ctrl", "n2.console.add": "En ajouter une", "n2.console.type": "Écrire une commande",
    "n2.console.empty": "Pas encore de nouvelle ligne.", "n2.console.none": "Aucune ligne de ce niveau.", "n2.console.noRight": "Ta session n'a pas le droit de lire la console.", "n2.console.askLine": "Demander à Nyxie pour cette ligne" },
  es: { "n2.console.live": "En directo", "n2.console.placeholder": "Escribe un comando y pulsa Intro", "n2.console.quick": "Comandos rápidos",
    "n2.console.q.day": "Poner de día", "n2.console.q.weather": "Quitar la lluvia", "n2.console.q.save": "Guardar el mundo", "n2.console.q.list": "Ver los jugadores", "n2.console.q.restart": "Anunciar un reinicio", "n2.console.q.wl": "Recargar la lista blanca", "n2.console.q.restartCmd": "say Reinicio en 5 minutos",
    "n2.console.click": "Clic", "n2.console.pick": "Elegir líneas para Nyxie (arrastra para varias)", "n2.console.shift": "Mayús", "n2.console.range": "Un rango", "n2.console.ctrl": "Ctrl", "n2.console.add": "Añadir una", "n2.console.type": "Escribir un comando",
    "n2.console.empty": "Aún no hay líneas nuevas.", "n2.console.none": "No hay líneas de este nivel.", "n2.console.noRight": "Tu sesión no puede leer la consola.", "n2.console.askLine": "Preguntar a Nyxie por esta línea" },
  de: { "n2.console.live": "Live", "n2.console.placeholder": "Befehl eingeben, Enter zum Senden", "n2.console.quick": "Schnellbefehle",
    "n2.console.q.day": "Tag einstellen", "n2.console.q.weather": "Regen stoppen", "n2.console.q.save": "Welt speichern", "n2.console.q.list": "Spieler auflisten", "n2.console.q.restart": "Neustart ankündigen", "n2.console.q.wl": "Whitelist neu laden", "n2.console.q.restartCmd": "say Neustart in 5 Minuten",
    "n2.console.click": "Klick", "n2.console.pick": "Zeilen für Nyxie wählen (ziehen für mehrere)", "n2.console.shift": "Shift", "n2.console.range": "Ein Bereich", "n2.console.ctrl": "Strg", "n2.console.add": "Eine ergänzen", "n2.console.type": "Befehl schreiben",
    "n2.console.empty": "Noch keine neue Zeile.", "n2.console.none": "Keine Zeile auf dieser Stufe.", "n2.console.noRight": "Deine Sitzung darf die Konsole nicht lesen.", "n2.console.askLine": "Nyxie zu dieser Zeile fragen" },
});

/** Les commandes rapides : [objet du jeu, nom, commande]. La dernière phrase dite aux joueurs suit la langue du panneau. */
const QUICK = [["clock_00", "day", () => "time set day"], ["water_bucket", "weather", () => "weather clear"], ["writable_book", "save", () => "save-all"],
  ["name_tag", "list", () => "list"], ["bell", "restart", () => t("n2.console.q.restartCmd")], ["paper", "wl", () => "whitelist reload"]];
/** Les journaux du serveur lui-même : leur nom n'apprend rien, il n'est pas affiché (il reste dans la ligne copiée). */
const GENERIC = /^(Server|Minecraft|MinecraftServer|DedicatedServer|PlayerList|CraftServer|Server\w*PacketListenerImpl)$/;
let fresh = false; // les lignes arrivées après l'ouverture de la page s'illuminent
const phial = () => "assets/dungeons/nyxie-fiole.png";

/* Une ligne du journal (appelée par pushLog d'app.js). Son texte (textContent) reste EXACTEMENT celui de l'ancien
   panneau, « [heure NIVEAU] [source] message » : c'est ce que « Copier » copie et ce que Nyxie lit (readLines enlève les
   deux crochets). Les crochets sont donc là, cachés (.k-raw). */
window.logLine = function logLine(l) {
  const hms = new Date(l.time || Date.now()).toTimeString().slice(0, 8);
  const level = String(l.level || "INFO"), source = String(l.source ?? ""), text = String(l.text ?? "");
  const bad = level === "ERROR" || level === "FATAL", warn = level === "WARN";
  const sent = source === "NyxCore" && text.startsWith(`${api.me.name} issued server command: /`); // envoyée depuis ce panneau
  const quiet = !source || GENERIC.test(source) || text.startsWith(`[${source}]`);
  const cls = ["ln", bad ? "err" : warn ? "warn" : "", sent ? "ncmd" : "", fresh ? "new" : ""].filter(Boolean).join(" ");
  const src = quiet ? `<i class="k-raw">[${esc(source)}] </i>` : `<span class="l-src">[${esc(source)}]</span> `;
  const ask = bad || warn ? `<button type="button" class="qk" title="${esc(t("n2.console.askLine"))}" aria-label="${esc(t("n2.console.askLine"))}"><img src="${phial()}" alt=""></button>` : "";
  return `<div class="${cls}" data-l="${bad ? "ERROR" : esc(level)}"><time><i class="k-raw">[</i>${hms}<i class="k-raw"> </i></time><span class="lv">${esc(level)}<i class="k-raw">]</i></span><span class="l-tx"><i class="k-raw"> </i>${src}${esc(text)}</span>${ask}</div>`;
};

/** Les lignes choisies s'envolent vers la fiole de Nyxie (décor seulement : Nyxie les a déjà reçues). */
function fly(lines) {
  const from = lines.slice(0, 8).map((l) => ({ r: l.getBoundingClientRect(), text: $(".l-tx", l)?.innerText || "" }));
  setTimeout(() => {
    const to = (document.querySelector("#nyx-assistant-root.is-open .na-avatar") || document.getElementById("nyx-assistant-fab"))?.getBoundingClientRect();
    if (!to) return;
    const tx = to.left + to.width / 2, ty = to.top + to.height / 2;
    from.forEach(({ r, text }, i) => {
      const g = document.createElement("div"); g.className = "n2-ghost n2-scope"; g.textContent = text;
      Object.assign(g.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }); document.body.appendChild(g);
      const a = g.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${tx - r.left}px, ${ty - r.top - r.height / 2}px) scale(.03, .25)`, opacity: .15 }],
        { duration: 620, delay: i * 80, easing: "cubic-bezier(.55,-.25,.7,1)", fill: "both" });
      a.onfinish = () => g.remove(); setTimeout(() => g.remove(), 900 + i * 80);
    });
  }, 40);
}

page("console", {
  view() {
    const read = api.can("console"), run = api.can("console.execute");
    const filters = [["ALL", "console.all"], ["WARN", "console.warn"], ["ERROR", "console.error"]];
    return `<section class="cons in ${run ? "" : "ro"}">
      <div class="col"><div class="fr term">
        <div class="term-head">${hex(item("writable_book"), "lg")}<h1 class="title">${t("page.console")}</h1>${read ? `<span class="live" title="${esc(t("console.lead"))}">${t("n2.console.live")}</span>` : ""}<span class="sp"></span>
          <div class="fil">${filters.map(([k, label]) => `<button type="button" class="${consoleFilter === k ? "on" : ""}" data-lvl="${k}">${t(label)}${k === "ALL" ? "" : `<i data-n="${k}"></i>`}</button>`).join("")}</div>
        </div>
        <div class="con-wrap"><div class="lines" id="console" role="log"></div><p class="con-empty" hidden></p></div>
        ${run ? `<form class="cmdbar" id="cmd"><b title="${esc(t("console.canRun"))}">/</b><input id="cmd-in" placeholder="${esc(t("n2.console.placeholder"))}" aria-label="${esc(t("n2.console.type"))}" autocomplete="off" spellcheck="false"><button class="nbtn go">${t("common.send")}</button></form>`
    : `<div class="cmdbar ro">${hex(item("barrier"), "sm")}<span>${t("console.readOnly")}</span></div>`}
      </div></div>
      <div class="col side-col">
        <div class="nslot" id="slot"></div>
        ${run ? `<div class="fr quick"><div class="h">${t("n2.console.quick")}</div><div class="list">${QUICK.map(([ic, id, cmd]) => `<button type="button" class="qc" data-cmd="${esc(cmd())}">${hex(item(ic), "sm")}<span><b>${t(`n2.console.q.${id}`)}</b><code>/${esc(cmd())}</code></span></button>`).join("")}</div></div>` : ""}
      </div></section>`;
  },

  mount(el) {
    const box = $("#console", el), input = $("#cmd-in", el), form = $("#cmd", el);
    let sc = null, alive = true;

    /* compteurs des filtres, message quand il n'y a rien à montrer */
    const count = () => {
      $$(".fil i[data-n]", el).forEach((i) => { i.textContent = box.querySelectorAll(`.ln[data-l="${i.dataset.n}"]`).length || ""; });
      const empty = $(".con-empty", el), visible = box.querySelector(".ln:not([hidden])");
      empty.hidden = !!visible;
      if (!visible) empty.textContent = t(!api.can("console") ? "n2.console.noRight" : box.childElementCount ? "n2.console.none" : "n2.console.empty");
    };
    const bottom = () => { box.scrollTop = box.scrollHeight; };
    const watch = new MutationObserver(() => { count(); fresh = true; }); watch.observe(box, { childList: true });
    fresh = box.childElementCount > 0; // en démonstration, route() a déjà posé les premières lignes
    count(); bottom(); requestAnimationFrame(bottom); document.fonts?.ready.then(() => alive && bottom());

    // après le gestionnaire d'app.js (qui cache les lignes) : une ligne cachée ne reste pas choisie
    $(".fil", el).addEventListener("click", (e) => {
      if (!e.target.closest("[data-lvl]")) return;
      setTimeout(() => { if (!alive) return; $$(".ln.sel[hidden]", box).forEach((l) => l.classList.remove("sel")); conAsk(); count(); bottom(); });
    });

    /* la petite fiole d'une alerte ou d'une erreur : une question en un clic, sans passer par la sélection */
    box.addEventListener("mousedown", (e) => { if (e.target.closest(".qk")) { e.preventDefault(); e.stopPropagation(); } });
    box.addEventListener("click", (e) => {
      const line = e.target.closest(".qk")?.closest(".ln"); if (!line) return;
      if (!window.NyxAssistant) { toast(t("console.noNyxie"), true); return; }
      conClear(); fly([line]);
      window.NyxAssistant.explain([{ level: line.dataset.l, text: line.textContent }]);
    });
    // la barre « Demander à Nyxie » est servie par app.js ; on passe juste avant lui pour l'envol
    $(".con-wrap", el).addEventListener("click", (e) => { if (e.target.closest('[data-con="ask"]') && window.NyxAssistant) fly(conSelected()); });

    /* la saisie : app.js envoie la commande ; ici le lieu réagit */
    form?.addEventListener("submit", () => {
      const cmd = input.value.trim(); if (!cmd) return;
      sc?.pulse?.(stageNow()); bottom();
      // le plugin n'écrit pas la commande dans le journal : on la note ici (la démonstration le fait déjà dans app.js)
      if (api.mode === "live") pushLog({ level: "INFO", source: "NyxCore", text: `${api.me.name} issued server command: /${cmd.replace(/^\//, "")}` });
    });
    // les commandes rapides passent par le même formulaire ; ce qui était en train d'être tapé reste
    $(".quick", el)?.addEventListener("click", (e) => {
      const b = e.target.closest("[data-cmd]"); if (!b || !form || !api.can("console.execute")) return;
      const typed = input.value; input.value = b.dataset.cmd; form.requestSubmit(); input.value = typed;
    });

    /* Échap : d'abord lâcher la sélection (avant app.js et la barre du bas), sinon retour au camp */
    const esc0 = (e) => {
      if (e.key !== "Escape" || !conSelected().length || e.target.closest?.("#nyx-assistant-root, #nx-modal") || document.getElementById("nx-modal")) return;
      e.preventDefault(); conClear();
    };
    window.addEventListener("keydown", esc0, true);
    input?.addEventListener("keydown", (e) => { if (e.key === "Escape") input.blur(); });

    const bar = [{ key: "Escape", cap: t("n2.key.esc"), text: t("n2.key.back") }];
    if (api.can("console")) bar.push({ key: "", cap: t("n2.console.click"), text: t("n2.console.pick"), opt: 1 },
      { key: "", cap: t("n2.console.shift"), text: t("n2.console.range"), opt: 1 }, { key: "", cap: t("n2.console.ctrl"), text: t("n2.console.add"), opt: 1 });
    bar.push("-");
    if (input) bar.push({ key: "/", cap: "/", text: t("n2.console.type") });
    hints(bar);
    keys({ Escape: () => (conSelected().length ? conClear() : go("#/accueil")), ...(input ? { "/": () => input.focus() } : {}) });

    scene("place:console", $("#slot", el)).then((s) => { sc = s; });
    return {
      resize: () => conPlace(),
      leave: () => { alive = false; fresh = false; watch.disconnect(); window.removeEventListener("keydown", esc0, true); $$(".n2-ghost").forEach((g) => g.remove()); },
    };
  },
});
