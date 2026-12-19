/* NyxCore — palette de couleurs des champs de texte (1.3).

   On sélectionne du texte dans le champ, on clique une couleur, une couleur libre, un dégradé ou un style : la palette
   écrit le code dans le format du plugin (sans sélection : le code est posé au curseur) :
     mini    MiniMessage (Oraxen, Nexo, ItemsAdder) : <red>…</red>, <color:#hex>…</color>, <gradient:#a:#b>…</gradient>, <b>…</b>
     legacy  codes & (MythicMobs, Essentials, LuckPerms, Citizens, Multiverse, PlaceholderAPI) : &c…, &#rrggbb…, dégradé
             écrit lettre par lettre en &#rrggbb, styles &l &n &m &k
     dh      comme legacy, dégradé dans la syntaxe de DecentHolograms : <#a>…</#b>
     basic   les 16 couleurs et les styles seulement (WorldGuard : pas d'hexadécimal)
   Une sélection sur plusieurs lignes (description d'objet, lignes d'hologramme) est traitée ligne par ligne : chaque
   ligne est lue à part par le jeu. Après chaque changement, l'événement « input » part : les aperçus se mettent à jour.
   Usage : X.f.text(..., { colors: "mini" }) / X.f.area(..., { colors: "legacy" }), ou X.ink(mode) juste avant un champ
   qui porte data-x-colors="<mode>" dans le même parent. */
"use strict";

const INK_MC = [ // les 16 couleurs du jeu : nom MiniMessage, code &, couleur
  ["black", "0", "#000000"], ["dark_blue", "1", "#0000aa"], ["dark_green", "2", "#00aa00"], ["dark_aqua", "3", "#00aaaa"],
  ["dark_red", "4", "#aa0000"], ["dark_purple", "5", "#aa00aa"], ["gold", "6", "#ffaa00"], ["gray", "7", "#aaaaaa"],
  ["dark_gray", "8", "#555555"], ["blue", "9", "#5555ff"], ["green", "a", "#55ff55"], ["aqua", "b", "#55ffff"],
  ["red", "c", "#ff5555"], ["light_purple", "d", "#ff55ff"], ["yellow", "e", "#ffff55"], ["white", "f", "#ffffff"],
];
const INK_GRAD = [ // dégradés prêts : deux couleurs
  ["#e48ef0", "#7b5cff"], ["#dd6cf2", "#06b6d4"], ["#ff8a00", "#e52e71"], ["#f7d046", "#ff8a00"],
  ["#a8ff78", "#22c55e"], ["#00c6ff", "#0072ff"], ["#fa7cbb", "#f14658"], ["#7fc794", "#46c392"],
];
const INK_STYLE = { mini: { b: "b", u: "u", s: "st", k: "obf" }, legacy: { b: "l", u: "n", s: "m", k: "k" } };

X.ink = (mode = "legacy") => {
  const hex = mode !== "basic";
  return `<span class="x-ink" data-ink-mode="${mode}" role="toolbar" aria-label="${esc(t("x.ink.colors"))}">
    <span class="x-ink-sw">${INK_MC.map(([n, c, h]) => `<button type="button" data-ink="named" data-v="${n}" data-c="${c}" style="--k:${h}" title="${esc(n.replace(/_/g, " "))}"></button>`).join("")}</span>
    ${hex ? `<label class="x-ink-b x-ink-pick" title="${esc(t("x.ink.custom"))}"><input type="color" data-ink="hex" value="#e48ef0"><i></i></label>
    <button type="button" class="x-ink-b x-ink-grad" data-ink="gradOpen" title="${esc(t("x.ink.gradient"))}"><i></i></button>` : ""}
    <span class="x-ink-sep"></span>
    ${["b", "u", "s", "k"].map((k) => `<button type="button" class="x-ink-b st-${k}" data-ink="style" data-v="${k}" title="${esc(t(`x.ink.${k}`))}">${{ b: "B", u: "U", s: "S", k: "?" }[k]}</button>`).join("")}
    <button type="button" class="x-ink-b" data-ink="clear" title="${esc(t("x.ink.clear"))}">⌫</button>
    ${hex ? `<span class="x-ink-pop" hidden>
      <span class="x-ink-pre">${INK_GRAD.map(([a, b]) => `<button type="button" data-ink="grad" data-a="${a}" data-b="${b}" style="--a:${a};--b:${b}"></button>`).join("")}</span>
      <span class="x-ink-mix"><input type="color" data-ink-a value="#e48ef0"><i class="x-ink-strip"></i><input type="color" data-ink-b value="#06b6d4">
        <button type="button" class="btn primary" data-ink="gradMix">${t("x.ink.apply")}</button></span>
    </span>` : ""}
    <small class="x-ink-tip">${t("x.ink.tip")}</small>
  </span>`;
};

/* ---------- codes ---------- */
const inkHex = (h) => String(h || "").toLowerCase();
function inkLerp(a, b, k) {
  const p = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return "#" + [0, 1, 2].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * k).toString(16).padStart(2, "0")).join("");
}
/** Retire les codes de couleur et de style d'un texte (MiniMessage, &, §, &#hex). */
const inkStrip = (s) => String(s).replace(/<\/?[#a-z_:!0-9.-]{1,60}>/gi, "").replace(/[&§]#[0-9a-f]{6}/gi, "").replace(/[&§][0-9a-fk-or]/gi, "");
/** Le texte choisi, transformé (une ligne). total/at : position dans l'ensemble, pour un dégradé continu sur plusieurs lignes. */
function inkLine(mode, op, line, o, at, total) {
  const m = mode === "mini" ? "mini" : "legacy";
  if (op === "named") return m === "mini" ? `<${o.name}>${line}</${o.name}>` : `&${o.code}${line}`;
  if (op === "hex") return m === "mini" ? `<color:${o.hex}>${line}</color>` : `&#${o.hex.slice(1)}${line}`;
  if (op === "style") { const s = INK_STYLE[m][o.k]; return m === "mini" ? `<${s}>${line}</${s}>` : `&${s}${line}`; }
  if (op === "grad") {
    if (mode === "mini") return `<gradient:${o.a}:${o.b}>${line}</gradient>`;
    if (mode === "dh") return `<${o.a}>${line}</${o.b}>`;
    const plain = inkStrip(line);
    let out = "", i = at;
    for (const ch of plain) { out += ch === " " ? ch : `&#${inkLerp(o.a, o.b, total > 1 ? i / (total - 1) : 0).slice(1)}${ch}`; i++; }
    return out;
  }
  if (op === "clear") return inkStrip(line);
  return line;
}
/** Applique une opération au champ : sur la sélection (ligne par ligne), ou au curseur s'il n'y en a pas. */
function inkApply(el, op, o) {
  const v = el.value, a = el.selectionStart ?? v.length, b = el.selectionEnd ?? v.length;
  let sel = v.slice(a, b), pre = v.slice(0, a), post = v.slice(b);
  const mode = el.dataset.xColors || "legacy", legacy = mode !== "mini";
  if (!sel && op === "clear") { sel = v; pre = ""; post = ""; }
  let out;
  if (!sel) {
    // pas de sélection : le code ouvrant au curseur (un mot d'exemple sélectionné pour un dégradé ou un style en MiniMessage)
    if (op === "grad" && mode !== "legacy" && mode !== "basic") out = inkLine(mode, op, "text", o, 0, 4);
    else if (op === "grad") out = inkLine(mode, op, "text", o, 0, 4);
    else if (legacy) out = inkLine(mode, op, "", o, 0, 0);
    else out = op === "named" ? `<${o.name}>` : op === "hex" ? `<color:${o.hex}>` : op === "style" ? `<${INK_STYLE.mini[o.k]}>` : "";
  } else {
    const lines = sel.split("\n"), total = lines.reduce((n, l) => n + inkStrip(l).length, 0);
    let at = 0;
    out = lines.map((l) => { if (!l.trim()) return l; const r = inkLine(mode, op, l, o, at, total); at += inkStrip(l).length; return r; }).join("\n");
    // en codes &, la suite du texte reprend sans couleur ni style (&r) si la sélection ne va pas jusqu'au bout de la ligne
    if (legacy && op !== "clear" && post && !post.startsWith("\n") && !/^[&§]/.test(post)) out += "&r";
  }
  el.value = pre + out + post;
  const selStart = !sel && op === "grad" ? pre.length + out.indexOf("text") : pre.length, selEnd = !sel && op === "grad" ? selStart + 4 : pre.length + out.length;
  el.focus(); el.setSelectionRange(selStart, selEnd);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  if (el.maxLength > 0 && el.value.length > el.maxLength) toast(t("x.ink.tooLong", { n: el.maxLength }), true);
}
const inkTarget = (bar) => bar.parentElement.querySelector("[data-x-colors]");

/* ---------- événements ---------- */
// les boutons ne prennent pas le focus : la sélection du champ reste
document.addEventListener("mousedown", (e) => { const b = e.target.closest(".x-ink button"); if (b) e.preventDefault(); });
document.addEventListener("click", (e) => {
  const b = e.target.closest(".x-ink [data-ink]"); if (!b || b.tagName === "INPUT") return;
  const bar = b.closest(".x-ink"), el = inkTarget(bar); if (!el) return;
  const k = b.dataset.ink;
  if (k === "gradOpen") { const pop = bar.querySelector(".x-ink-pop"); pop.hidden = !pop.hidden; b.classList.toggle("on", !pop.hidden); return; }
  if (k === "named") inkApply(el, "named", { name: b.dataset.v, code: b.dataset.c });
  if (k === "style") inkApply(el, "style", { k: b.dataset.v });
  if (k === "clear") inkApply(el, "clear", {});
  if (k === "grad") inkApply(el, "grad", { a: b.dataset.a, b: b.dataset.b });
  if (k === "gradMix") inkApply(el, "grad", { a: inkHex(bar.querySelector("[data-ink-a]").value), b: inkHex(bar.querySelector("[data-ink-b]").value) });
});
document.addEventListener("change", (e) => {
  const i = e.target.closest && e.target.closest('.x-ink input[data-ink="hex"]'); if (!i) return;
  const el = inkTarget(i.closest(".x-ink")); if (el) inkApply(el, "hex", { hex: inkHex(i.value) });
});
document.addEventListener("input", (e) => {
  const i = e.target.closest && e.target.closest(".x-ink-mix input"); if (!i) return;
  const mix = i.closest(".x-ink-mix");
  mix.style.setProperty("--a", mix.querySelector("[data-ink-a]").value); mix.style.setProperty("--b", mix.querySelector("[data-ink-b]").value);
});
