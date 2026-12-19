/* NyxCore — entrée par le lien de /nyx panel.
   Le plugin sert cette page en GET sur /login?t=… : un aperçu de lien (Discord, Slack…) ne fait que ce GET et ne
   consomme donc pas le jeton. Ici, le navigateur le renvoie en POST, reçoit le cookie de session et ouvre le panneau.
   Quand l'administrateur a réglé « demander aussi le mot de passe après /nyx panel » (page Accès, 1.4), le plugin répond
   401 { error: "password" } : cette page demande alors le mot de passe, et renvoie le même jeton avec lui. */
"use strict";
(async () => {
  const q = new URLSearchParams(location.search);
  const token = q.get("t") || "", go = q.get("go") || "";
  history.replaceState(null, "", "/login"); // le jeton ne reste ni dans la barre d'adresse ni dans l'historique

  const TEXT = {
    en: { own: "{name}, your password", shared: "{name}, the shared password", go: "Sign in", credentials: "Wrong password.", limited: "Too many tries. Wait a few minutes.", net: "The server does not answer." },
    fr: { own: "{name}, ton mot de passe", shared: "{name}, le mot de passe commun", go: "Entrer", credentials: "Mot de passe faux.", limited: "Trop d'essais. Attends quelques minutes.", net: "Le serveur ne répond pas." },
    es: { own: "{name}, tu contraseña", shared: "{name}, la contraseña común", go: "Entrar", credentials: "Contraseña incorrecta.", limited: "Demasiados intentos. Espera unos minutos.", net: "El servidor no responde." },
    de: { own: "{name}, dein Passwort", shared: "{name}, das gemeinsame Passwort", go: "Anmelden", credentials: "Falsches Passwort.", limited: "Zu viele Versuche. Warte ein paar Minuten.", net: "Der Server antwortet nicht." },
  };
  const send = async (password) => {
    const r = await fetch("/login", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-NyxCore": "1" },
      body: JSON.stringify(password === undefined ? { t: token, go } : { t: token, go, password }) });
    const d = await r.json().catch(() => ({}));
    return r.ok && d.ok ? { to: "/#/" + d.go } : d;
  };
  /** Où aller d'après la réponse ; null quand il faut (encore) le mot de passe. */
  const next = (d) => (d.to ? d.to : d.error === "password" || d.error === "credentials" ? null : d.error === "limited" ? "/#/connexion/limite" : "/#/connexion/expire");

  let to = "/#/connexion/expire", first = null;
  if (token) try { first = await send(); to = next(first); } catch { to = "/#/connexion"; /* serveur injoignable */ }
  if (to) { location.replace(to); return; }

  // le lien est bon, reste le mot de passe
  let lang = null;
  try { lang = localStorage.getItem("nyxcore:lang"); } catch { /* stockage bloqué */ }
  if (!TEXT[lang]) try { lang = (await (await fetch("/signin")).json()).language; } catch { /* anglais */ }
  const T = TEXT[lang] || TEXT.en, $ = (id) => document.getElementById(id), form = $("pw");
  document.documentElement.lang = TEXT[lang] ? lang : "en";
  $("who").textContent = (first.kind === "shared" ? T.shared : T.own).replace("{name}", first.name || "");
  $("go").textContent = T.go;
  $("dots").hidden = true; form.hidden = false; $("password").focus();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const pw = $("password"), err = $("err");
    if (!pw.value) return;
    $("go").disabled = true; err.textContent = "";
    try {
      const d = await send(pw.value), there = d.error === "limited" ? null : next(d);
      if (there) { location.replace(there); return; }
      err.textContent = T[d.error] || T.credentials;
    } catch { err.textContent = T.net; }
    pw.value = ""; pw.focus(); $("go").disabled = false;
  });
})();
