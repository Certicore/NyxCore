/* Nouveau design : l'écran de connexion. Le formulaire (pseudo + mot de passe, ou /nyx panel) est celui d'ACC.login
   (access.js) ; ici, il est posé à côté du lieu « Accès » en blocs, vivant, comme les autres pages. */
import { $, scene, stopScenes } from "../core.js";

const form = V.connexion;
V.connexion = (arg) => `<div class="n2-page n2-scope n2-connexion"><div class="cx"><div class="nslot cx-slot" id="cx-slot"></div>${form(arg)}</div></div>`;

/** Appelée par main.js une fois la page posée. */
export function mountLogin() {
  const slot = $("#cx-slot");
  if (slot) scene("place:acces", slot);
  const first = $("#acc-signin [name=name]");
  if (first && innerWidth > 780) first.focus({ preventScroll: true });
  return { leave: stopScenes };
}
