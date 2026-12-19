/* NyxCore — chargé dans <head>, avant l'affichage. Dans un fichier (pas dans index.html) pour que la
   Content-Security-Policy du plugin interdise tout script écrit dans la page.
   Thème : un seul depuis le 2026-11-06, Donjons (DA d'Aetherfall) = la mise en page de l'ancien thème Pro (pro.css,
   data-theme="pro") + data-skin="dungeons" (dungeons*.css).
   Animations : « auto » suit le système (Windows « Effets d'animation » coupés = page figée) ; « on » les garde toujours. */
(() => {
  const root = document.documentElement;
  root.dataset.theme = "pro";
  root.dataset.skin = "dungeons";
  try { ["nyxcore:theme", "nyxcore:dg-home", "nyxcore:motion"].forEach((k) => localStorage.removeItem(k)); } catch (e) { /* stockage bloqué */ }
})();
