/* NyxCore — langues du panneau : anglais par défaut ; français, espagnol et allemand au choix
   .
   t("clé", { nom: valeur }) rend le texte dans la langue en cours ; {nom} est remplacé par la valeur, sans échappement
   (passer esc(...) pour tout ce qui vient du serveur ou d'un joueur). Les textes sont dans i18n/en.js, fr.js, es.js et
   de.js, rangés par écran, avec les mêmes clés. Une entrée peut être :
     - un texte ;
     - un pluriel { one, other }, choisi d'après vars.n (français : 0 et 1 au singulier ; anglais, espagnol, allemand : 1 seul) ;
     - une liste [..] (répliques tirées au hasard par Nyxie), lue avec tl().
   Une clé absente d'une langue retombe sur l'anglais, puis sur la clé elle-même (visible à l'écran : facile à repérer).
   Langue : ?lang=en|fr|es|de dans l'adresse (mémorisé, comme ?theme=), sinon le choix de l'utilisateur (menu du profil >
   Language, localStorage nyxcore:lang), sinon la langue du serveur (config panel.language, renvoyée par GET /api/server,
   appliquée par initLang() juste après api.init()), sinon l'anglais.
   Ajouter un texte : une clé dans chacun des quatre fichiers de i18n/, puis t("la.clé") dans le code
   (node dev/test/cles_i18n.js vérifie que les quatre fichiers ont les mêmes clés).
   Changer de langue émet l'événement « nyxcore:lang » sur document (Nyxie s'en sert pour ses textes fixes). */
"use strict";

const I18N = { en: {}, fr: {}, es: {}, de: {} }; // remplis par i18n/en.js, fr.js, es.js et de.js
const LANGS = { en: "English", fr: "Français", es: "Español", de: "Deutsch" }; // noms affichés dans le menu, chacun dans sa langue
const LANG_KEY = "nyxcore:lang";
const isLang = (l) => typeof l === "string" && Object.prototype.hasOwnProperty.call(LANGS, l);
let LANG = "en", LANG_CHOSEN = null; // LANG_CHOSEN : choix de l'utilisateur (adresse ou menu), prioritaire sur le serveur
(() => {
  let l = null;
  try {
    l = new URLSearchParams(location.search).get("lang");
    if (isLang(l)) localStorage.setItem(LANG_KEY, l); else l = localStorage.getItem(LANG_KEY);
  } catch (e) { /* stockage bloqué : langue par défaut */ }
  if (isLang(l)) LANG = LANG_CHOSEN = l;
  document.documentElement.lang = LANG;
})();

const lang = () => LANG;
const LOCALES = { en: "en-US", fr: "fr-FR", es: "es-ES", de: "de-DE" };
const locale = () => LOCALES[LANG] || "en-US";

function tRaw(key) {
  const d = I18N[LANG] || I18N.en;
  if (key in d) return d[key];
  return key in I18N.en ? I18N.en[key] : undefined;
}
const tHas = (key) => tRaw(key) !== undefined;
function plural(n) {
  n = Math.abs(Number(n) || 0);
  return LANG === "fr" ? (n < 2 ? "one" : "other") : (n === 1 ? "one" : "other");
}
/** Le texte de `key` dans la langue en cours, {nom} remplacés par vars.nom. */
function t(key, vars) {
  let s = tRaw(key);
  if (s === undefined) return key;
  if (Array.isArray(s)) s = s[0];
  else if (s && typeof s === "object") s = s[plural(vars && vars.n)] ?? s.other;
  s = String(s);
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
}
/** Une liste de textes (répliques au hasard). */
function tl(key) {
  const s = tRaw(key);
  return Array.isArray(s) ? s : s === undefined ? [key] : [String(s)];
}
/** Nombre à la façon de la langue : 1,284 / 1 284 ; d = nombre de décimales (sinon celles du nombre). */
function fmtNum(v, d) {
  const n = Number(v);
  if (!isFinite(n)) return String(v);
  return d == null ? n.toLocaleString(locale()) : n.toLocaleString(locale(), { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** Textes fixes d'index.html : data-i18n (texte), data-i18n-aria, data-i18n-title, data-i18n-ph (placeholder). */
function i18nApply(root = document) {
  root.querySelectorAll("[data-i18n]").forEach((e) => { e.textContent = t(e.dataset.i18n); });
  root.querySelectorAll("[data-i18n-aria]").forEach((e) => e.setAttribute("aria-label", t(e.dataset.i18nAria)));
  root.querySelectorAll("[data-i18n-title]").forEach((e) => { e.title = t(e.dataset.i18nTitle); });
  root.querySelectorAll("[data-i18n-ph]").forEach((e) => { e.placeholder = t(e.dataset.i18nPh); });
}
/** Change la langue ; save = false pour la langue par défaut du serveur (ce n'est pas un choix de l'utilisateur).
    Ne redessine pas la page : l'appelant lance route() (voir hub.js). */
function setLang(l, save = true) {
  if (!isLang(l)) return;
  const changed = l !== LANG;
  LANG = l;
  if (save) {
    LANG_CHOSEN = l;
    try { localStorage.setItem(LANG_KEY, l); } catch (e) { /* stockage bloqué : le choix vaut pour cette page */ }
  }
  document.documentElement.lang = l;
  i18nApply();
  if (changed) document.dispatchEvent(new CustomEvent("nyxcore:lang", { detail: l }));
}
/** Après api.init() : le choix de l'utilisateur, sinon la langue du serveur, sinon l'anglais. */
function initLang(serverLang) {
  setLang(LANG_CHOSEN || (isLang(serverLang) ? serverLang : "en"), false);
}
