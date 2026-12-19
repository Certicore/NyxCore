/* Nouveau design : l'Accès. app.js garde loadSessions() et ses écouteurs.
   Deux vues : « Équipe » (1.4 : mots de passe et onglets de chacun ; réservée à qui a tous les droits) et « Mon accès »
   (entrer dans le panneau, ses droits, ses sessions ; la seule pour les autres). La liste et la fiche de l'équipe sont
   écrites par ACC (access.js, commun aux deux designs) dans [data-acc-list] et [data-acc-sheet].
   Repères gardés : #sess-list, [data-sess-close] + data-sess-name, #logout. La liste des sessions, réécrite après coup
   par app.js, passe par window.sessRows. « Copier » n'utilise pas [data-copy] : player.js l'écoute aussi et annonce
   des « coordonnées ». */
import { $, page, strings, title, item, stageNow, backHints, copy } from "../core.js";
import { actor, steady } from "./journal.js";

strings({
  en: { "n2.acc.step2m": { one: "Click the link: it works <b>only once</b>, for <b>{n} minute</b>.", other: "Click the link: it works <b>only once</b>, for <b>{n} minutes</b>." }, "n2.acc.step2s": "Click the link: it works <b>only once</b>, for <b>{n} seconds</b>.",
    "n2.acc.title": "Access", "n2.acc.sub": "A link given in game opens the panel.", "n2.acc.enter": "Getting into the panel",
    "n2.acc.step1": "In game or in the console, type <b>/nyx panel</b>.", "n2.acc.step2": "Click the link: it works <b>only once</b>, for <b>2 minutes</b> (default setting).",
    "n2.acc.step3": { one: "Your session lasts <b>{n} hour</b> and follows your in-game permissions.", other: "Your session lasts <b>{n} hours</b> and follows your in-game permissions." },
    "n2.acc.step3d": "Your session lasts <b>12 hours</b> (default setting) and follows your in-game permissions.", "n2.acc.copy": "Copy",
    "n2.acc.rights": "Your rights", "n2.acc.missing": "Greyed out: rights this session does not have.", "n2.acc.recheck": "Checked again every 30 seconds while you are in game: a removed permission is removed here too." },
  fr: { "n2.acc.step2m": { one: "Clique le lien : il marche <b>une seule fois</b>, pendant <b>{n} minute</b>.", other: "Clique le lien : il marche <b>une seule fois</b>, pendant <b>{n} minutes</b>." }, "n2.acc.step2s": "Clique le lien : il marche <b>une seule fois</b>, pendant <b>{n} secondes</b>.",
    "n2.acc.title": "Accès", "n2.acc.sub": "Un lien donné en jeu ouvre le panneau.", "n2.acc.enter": "Entrer dans le panneau",
    "n2.acc.step1": "En jeu ou dans la console, tape <b>/nyx panel</b>.", "n2.acc.step2": "Clique le lien : il marche <b>une seule fois</b>, pendant <b>2 minutes</b> (réglage par défaut).",
    "n2.acc.step3": { one: "Ta session dure <b>{n} heure</b> et suit tes permissions du jeu.", other: "Ta session dure <b>{n} heures</b> et suit tes permissions du jeu." },
    "n2.acc.step3d": "Ta session dure <b>12 heures</b> (réglage par défaut) et suit tes permissions du jeu.", "n2.acc.copy": "Copier",
    "n2.acc.rights": "Tes droits", "n2.acc.missing": "En grisé : les droits que cette session n'a pas.", "n2.acc.recheck": "Revérifiés toutes les 30 secondes tant que tu es en jeu : une permission retirée l'est ici aussi." },
  es: { "n2.acc.step2m": { one: "Haz clic en el enlace: funciona <b>una sola vez</b>, durante <b>{n} minuto</b>.", other: "Haz clic en el enlace: funciona <b>una sola vez</b>, durante <b>{n} minutos</b>." }, "n2.acc.step2s": "Haz clic en el enlace: funciona <b>una sola vez</b>, durante <b>{n} segundos</b>.",
    "n2.acc.title": "Acceso", "n2.acc.sub": "Un enlace dado en el juego abre el panel.", "n2.acc.enter": "Entrar en el panel",
    "n2.acc.step1": "En el juego o en la consola, escribe <b>/nyx panel</b>.", "n2.acc.step2": "Haz clic en el enlace: funciona <b>una sola vez</b>, durante <b>2 minutos</b> (ajuste por defecto).",
    "n2.acc.step3": { one: "Tu sesión dura <b>{n} hora</b> y sigue tus permisos del juego.", other: "Tu sesión dura <b>{n} horas</b> y sigue tus permisos del juego." },
    "n2.acc.step3d": "Tu sesión dura <b>12 horas</b> (ajuste por defecto) y sigue tus permisos del juego.", "n2.acc.copy": "Copiar",
    "n2.acc.rights": "Tus permisos", "n2.acc.missing": "En gris: los permisos que esta sesión no tiene.", "n2.acc.recheck": "Se revisan cada 30 segundos mientras estás en el juego: un permiso retirado también se retira aquí." },
  de: { "n2.acc.step2m": { one: "Klicke den Link: Er gilt <b>nur einmal</b>, für <b>{n} Minute</b>.", other: "Klicke den Link: Er gilt <b>nur einmal</b>, für <b>{n} Minuten</b>." }, "n2.acc.step2s": "Klicke den Link: Er gilt <b>nur einmal</b>, für <b>{n} Sekunden</b>.",
    "n2.acc.title": "Zugang", "n2.acc.sub": "Ein Link aus dem Spiel öffnet das Panel.", "n2.acc.enter": "Ins Panel kommen",
    "n2.acc.step1": "Tippe im Spiel oder in der Konsole <b>/nyx panel</b>.", "n2.acc.step2": "Klicke den Link: Er gilt <b>nur einmal</b>, für <b>2 Minuten</b> (Standardeinstellung).",
    "n2.acc.step3": { one: "Deine Sitzung dauert <b>{n} Stunde</b> und folgt deinen Rechten im Spiel.", other: "Deine Sitzung dauert <b>{n} Stunden</b> und folgt deinen Rechten im Spiel." },
    "n2.acc.step3d": "Deine Sitzung dauert <b>12 Stunden</b> (Standardeinstellung) und folgt deinen Rechten im Spiel.", "n2.acc.copy": "Kopieren",
    "n2.acc.rights": "Deine Rechte", "n2.acc.missing": "Ausgegraut: Rechte, die diese Sitzung nicht hat.", "n2.acc.recheck": "Alle 30 Sekunden neu geprüft, solange du im Spiel bist: Ein entzogenes Recht ist auch hier weg." },
});

/** Les lignes des sessions ouvertes (remplace celles d'app.js, appelée par loadSessions() et après une fermeture). */
window.sessRows = function sessRows() {
  const open = api.sessions || [];
  return open.map((s) => `<div class="nsess" data-sess-row>${actor(s.name, "")}
    <div><b>${esc(s.name)}</b><small>${t("sess.meta", { ago: ago(s.created), h: Math.max(0, Math.round((s.expires - Date.now()) / 3600000)) })}${s.via && s.via !== "link" ? ` · ${t(`sess.via.${s.via}`)}` : ""}${s.ip ? ` · <code>${esc(s.ip)}</code>` : ""}</small></div>
    ${s.current ? `<span class="role">${t("sess.current")}</span>` : s.closable ? `<button type="button" class="nbtn bad sm" data-sess-close="${esc(s.id)}" data-sess-name="${esc(s.name)}">${t("sess.close")}</button>` : `<span></span>`}
  </div>`).join("") || `<p class="txt">…</p>`;
};

/** La durée d'une session, lue sur la sienne (elle se règle dans la config) ; sinon la valeur par défaut. */
/** La durée du lien : celle de config.yml (donnée par le plugin), sinon la valeur par défaut. */
function stepTwo() {
  const s = api.info.linkSeconds;
  if (!s) return t("n2.acc.step2");
  return s % 60 ? t("n2.acc.step2s", { n: s }) : t("n2.acc.step2m", { n: s / 60 });
}
function stepThree() {
  const mine = (api.sessions || []).find((s) => s.current), h = api.info.sessionHours || (mine ? Math.round((mine.expires - mine.created) / 3600000) : 0);
  return h > 0 ? t("n2.acc.step3", { n: h }) : t("n2.acc.step3d");
}
const sessTitle = () => `${t("sess.title")}${api.can("settings") && api.sessions?.length ? ` · ${api.sessions.length}` : ""}`;
const step = (n, html, id = "") => `<div><span class="hex rank"><b>${n}</b></span><p${id ? ` id="${id}"` : ""}>${html}</p></div>`;

const still = steady();
const teamView = () => ACC.full() && ACC.mode === "team";
const sessions = () => `<div class="fr ac-sess"><div class="h"><span id="ac-count">${sessTitle()}</span></div>
  ${api.can("settings") ? `<div class="scroll" id="sess-list">${sessRows()}</div><p class="note">${t("sess.restart")}</p>` : `<p class="txt">${t("sess.need")}</p>`}</div>`;
function heading() {
  const seg = ACC.full() ? `<div class="ac-seg" role="tablist">${["team", "mine"].map((m) => `<button type="button" role="tab" aria-selected="${ACC.mode === m}" class="${ACC.mode === m ? "on" : ""}" data-ac-mode="${m}">${t(`acc.${m}`)}</button>`).join("")}</div>` : "";
  // (la déconnexion est aussi dans le menu du profil ; comme sur l'ancienne page, elle n'existe qu'avec le plugin)
  const out = api.mode === "live" && !teamView() ? `<button type="button" class="nbtn bad sm" id="logout">${t("menu.logout")}</button>` : "";
  return title(item("trial_key"), t("n2.acc.title"), t(teamView() ? "acc.lead" : "n2.acc.sub"), false, `<div class="ac-right">${out}${seg}</div>`);
}

page("acces", {
  view: () => (teamView() ? team() : mine()),
  mount(el) {
    let sc = null, shown = api.can("settings") ? (api.sessions || []).length : 0;
    const again = still.enter(el);
    still.scene("place:acces", $("#ac-slot", el), again).then((s) => { sc = s; });
    const cmd = $("[data-ac-copy]", el);
    cmd?.addEventListener("click", () => copy(cmd.dataset.acCopy).then(() => toast(t("n2.copied"))));
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ac-mode]");
      if (b && b.dataset.acMode !== ACC.mode) { ACC.mode = b.dataset.acMode; window.refreshContent(V.acces); loadSessions(); }
    });
    // app.js réécrit #sess-list (lecture, fermeture) : le titre, la 3e étape et le lieu suivent
    const box = $("#sess-list", el);
    const follow = () => {
      const n = (api.sessions || []).length, three = $("#ac-step3", el);
      $("#ac-count", el).textContent = sessTitle(); if (three) three.innerHTML = stepThree();
      if (n < shown) sc?.pulse(stageNow());
      shown = n;
    };
    const watch = box && new MutationObserver(follow);
    if (watch) { watch.observe(box, { childList: true }); follow(); } // (en démonstration, loadSessions() est passée avant)
    // le lieu réagit quand un réglage de l'équipe vient d'être pris
    let seen = !!ACC.data;
    const react = () => { if (seen) sc?.pulse(stageNow()); seen = true; };
    document.addEventListener("nyxcore:access", react);
    backHints();
    return { leave: () => { watch?.disconnect(); document.removeEventListener("nyxcore:access", react); still.leave(); } };
  },
});

/** L'équipe : qui entre, avec quels onglets et quel mot de passe. */
function team() {
  return `<section class="pg in ac-team" style="--cols: minmax(0, 1fr) minmax(300px, 380px)">
    <div class="col">${heading()}
      <div class="ac-two">
        <div class="fr ac-people"><div class="h"><span>${t("acc.people")} · <span data-acc-count>${ACC.data ? ACC.data.people.length : "…"}</span></span></div>
          <div class="scroll"><div class="acc-list" data-acc-list>${ACC.list()}</div></div>
          <button type="button" class="nbtn sm ac-add" data-acc-do="add">+ ${t("acc.add")}</button></div>
        <div class="fr ac-sheet"><div class="scroll acc-sheet" data-acc-sheet>${ACC.sheet()}</div></div>
      </div></div>
    <div class="col"><div class="nslot" id="ac-slot"></div>${sessions()}</div></section>`;
}

/** Mon accès : comment entrer, mes droits, les permissions à donner. */
function mine() {
  const granted = RIGHTS.filter((k) => api.can(k)).length;
  const nodes = [["nyxcore.panel", t("access.open")], ...RIGHTS.map((k) => [`nyxcore.panel.${k}`, t(`right.${k}`)])];
  const own = api.mode === "live" && api.me.password && api.me.via !== "shared" ? `<button type="button" class="nbtn sm" data-acc-do="mine">${t("acc.pw.mine")}</button>` : "";
  return `<section class="pg in" style="--cols: minmax(0, 1fr) minmax(300px, 400px)">
    <div class="col">${heading()}
      <div class="fr ac-enter"><div class="h">${t("n2.acc.enter")}</div>
        <div class="steps">${step(1, t("n2.acc.step1"))}${step(2, stepTwo())}${step(3, stepThree(), "ac-step3")}</div>
        <div class="code"><span>/nyx panel</span><span class="ac-cmd">${own}<button type="button" class="nbtn sm" data-ac-copy="/nyx panel">${t("n2.acc.copy")}</button></span></div></div>
      <div class="fr grow ac-mine"><div class="h">${t("n2.acc.rights")} · ${granted}</div><div class="scroll">
        <div class="ac-me">${actor(api.me.name)}<div><b>${esc(api.me.name)}</b><small>${t(api.me.inGame ? "access.inGame" : "access.notInGame")} · ${t("access.sessions", { n: api.info.sessions })}</small></div><span class="role ${isAdmin() ? "" : "plain"}">${t(isAdmin() ? "role.admin" : "role.staff")}</span></div>
        <div class="rights">${RIGHTS.map((k) => `<span class="${api.can(k) ? "" : "off"}" title="nyxcore.panel.${k}">${t(`right.${k}`)}</span>`).join("")}</div>
        ${granted < RIGHTS.length ? `<p class="ac-missing">${t("n2.acc.missing")}</p>` : ""}
        <p class="note">${t("n2.acc.recheck")}</p>
        <div class="h ac-sub">${t("access.perms")}</div>
        <div class="ac-perms">${nodes.map(([node, label]) => `<div><code>${node}</code><span>${label}</span></div>`).join("")}</div>
        <p class="note">${t("access.default")}</p>
      </div></div>
    </div>
    <div class="col"><div class="nslot" id="ac-slot"></div>${sessions()}</div></section>`;
}
