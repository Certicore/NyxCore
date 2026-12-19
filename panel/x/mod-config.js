/* NyxCore — l'onglet Réglages des pages de modules : tout le config.yml d'un plugin Nyx (routes config et config/set, mêmes contrôles
   qu'au chargement, commentaires gardés). Un seul composant pour tous les modules : le plugin décrit ses réglages (section, type,
   bornes, choix), la page les dessine en tuiles, section par section, et enregistre à chaque changement. */
"use strict";

const MCF = {
  ICON: { general: "comparator", pack: "bundle", "pack-server": "ender_pearl", send: "ender_pearl", blocks: "grass_block", "hot-reload": "repeater", wizard: "smithing_table", furniture: "armor_stand", items: "chest_minecart", "world-generation": "diamond_pickaxe", recipes: "crafting_table", compatibility: "lead", "vanilla-textures": "painting", chat: "name_tag", glyphs: "name_tag", models: "armor_stand", spawners: "spawner", mobs: "zombie_spawn_egg", mounts: "saddle", "health-bars": "red_dye", animation: "goat_horn", effects: "firework_star", display: "spyglass" },
  nice: (k) => { const s = String(k).split(".").pop().replace(/[-_]/g, " "); return s.charAt(0).toUpperCase() + s.slice(1); },
  isText: (v) => typeof v === "string" && /<[#a-z/]/i.test(v),
  field(c) {
    const a = `data-mcf="${esc(c.key)}" data-t="${esc(c.type)}"`, v = c.value;
    if (c.type === "enum" && (c.options || []).length <= 4) return `<div class="mcv-seg" data-mcf-seg="${esc(c.key)}">${c.options.map((o) => `<button type="button" class="${String(o) === String(v) ? "on" : ""}" data-mcf-pick="${esc(o)}">${esc(o)}</button>`).join("")}</div>`;
    if (c.type === "enum") return `<select class="input" ${a}>${(c.options || []).map((o) => `<option ${String(o) === String(v) ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
    if (c.type === "list") return `<input class="input mono" ${a} value="${esc((v || []).join(", "))}" spellcheck="false">`;
    if (c.type === "int" || c.type === "number") {
      const n = `<input class="input" type="number" ${a} value="${esc(v ?? "")}" ${c.min != null ? `min="${c.min}"` : ""} ${c.max != null ? `max="${c.max}"` : ""} step="${c.type === "int" ? 1 : "any"}">`;
      return c.min != null && c.max != null && c.max - c.min <= 5000 ? `<div class="mcv-num"><input type="range" data-mcf-range="${esc(c.key)}" min="${c.min}" max="${c.max}" step="${c.type === "int" ? 1 : (c.max - c.min) / 100}" value="${esc(v ?? c.min)}">${n}</div>` : n;
    }
    return `<input class="input ${MCF.isText(v) ? "mono" : ""}" ${a} value="${esc(v ?? "")}" spellcheck="false">${MCF.isText(v) ? `<div class="mcv-prev" data-mcf-prev="${esc(c.key)}">${CUST.mc(v, "#ffffff", new Map())}</div>` : ""}`;
  },
  tile(c) {
    return `<div class="mcv-tile" data-mcf-row="${esc(c.key)}"><div class="mcv-top"><div><b>${esc(MCF.nice(c.key))}</b><code>${esc(c.key)}</code>${c.restart ? `<br><em>${t("x.mod.restart")}</em>` : ""}</div>${c.type === "bool" ? `<span class="switch"><input type="checkbox" data-mcf="${esc(c.key)}" data-t="bool" ${c.value ? "checked" : ""}><span></span></span>` : ""}</div>${c.type === "bool" ? "" : MCF.field(c)}<small class="mcv-st"></small></div>`;
  },
  tab(id, s) {
    const q = s.cfgQ || "", all = s.config || [];
    if (!all.length) return X.card(null, PV.empty("comparator", t("x.mod.configNone")));
    const secs = [...new Set(all.map((c) => c.section || "general"))];
    if (!secs.includes(s.cfgSec)) s.cfgSec = secs[0];
    const list = q ? all.filter((c) => c.key.toLowerCase().includes(q)) : all.filter((c) => (c.section || "general") === s.cfgSec);
    const head = q ? `<div class="mcv-head">${itemIcon("spyglass")}<div><h2>${esc(q)}</h2><p>${t("x.mod.found", { n: list.length })}</p></div></div>` : `<div class="mcv-head">${itemIcon(MCF.ICON[s.cfgSec] || "comparator")}<div><h2>${esc(MCF.nice(s.cfgSec))}</h2><p>${t("x.mod.configLead", { n: list.length })}</p></div></div>`;
    return `<div class="mcv"><nav class="mcv-nav">${X.search("cfgsearch", q, t("x.cust.search"))}${secs.map((sec) => `<button class="${!q && sec === s.cfgSec ? "on" : ""}" data-x-act="cfgsec" data-x-arg="${esc(sec)}">${itemIcon(MCF.ICON[sec] || "comparator")}<span>${esc(MCF.nice(sec))}</span><em>${all.filter((c) => (c.section || "general") === sec).length}</em></button>`).join("")}</nav>
      <div>${head}${list.length ? `<div class="mcv-grid">${list.map(MCF.tile).join("")}</div>` : X.card(null, PV.empty("spyglass", t("x.noMatch")))}</div></div>`;
  },
  read(el) {
    const ty = el.dataset.t;
    if (ty === "bool") return el.checked;
    if (ty === "int" || ty === "number") return el.value === "" ? null : Number(el.value);
    if (ty === "list") return el.value.split(",").map((x) => x.trim()).filter(Boolean);
    return el.value;
  },
  async send(key, value, undo) {
    const id = X.cur().id, s = X.st[id], row = document.querySelector(`[data-mcf-row="${CSS.escape(key)}"]`), st = row && row.querySelector(".mcv-st"), c = (s.config || []).find((x) => x.key === key); if (!c || !row) return;
    row.classList.remove("ok", "bad"); st.textContent = "";
    try {
      const out = await X.post(id, "config/set", { key, value });
      c.value = out && out.value !== undefined ? out.value : value;
      row.classList.add("ok"); st.textContent = t("x.saved");
      setTimeout(() => { row.classList.remove("ok"); st.textContent = ""; }, 1800);
    } catch (er) { row.classList.add("bad"); st.textContent = X.errText(id, er); if (undo) undo(c); }
  },
  commit(el) {
    const key = el.dataset.mcf;
    return MCF.send(key, MCF.read(el), (c) => {
      if (c.type === "bool") el.checked = !!c.value; else el.value = c.type === "list" ? (c.value || []).join(", ") : c.value ?? "";
      const r = document.querySelector(`[data-mcf-range="${CSS.escape(key)}"]`); if (r && c.value != null) r.value = c.value;
    });
  },
  /** L'onglet, à poser tel quel dans les onglets d'un module. */
  spec: (id) => ({ id: "config", icon: "comparator", label: "x.mod.config", load: async (s) => { s.config = await X.get(id, "config"); }, render: (s) => MCF.tab(id, s) }),
  actions: { cfgsec: (el, s) => { s.cfgSec = el.dataset.xArg; s.cfgQ = ""; X.render(); } },
  inputs: { cfgsearch: (v, el, s) => { s.cfgQ = v.trim().toLowerCase(); X.render(); const i = document.querySelector('[data-x-input="cfgsearch"]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } },
};
document.addEventListener("change", (e) => {
  if (!e.target.closest) return;
  const el = e.target.closest("[data-mcf]"); if (el) { MCF.commit(el); return; }
  const r = e.target.closest("[data-mcf-range]"); if (r) { const n = document.querySelector(`[data-mcf="${CSS.escape(r.dataset.mcfRange)}"]`); if (n) { n.value = r.value; MCF.commit(n); } }
});
document.addEventListener("input", (e) => {
  if (!e.target.closest) return;
  const r = e.target.closest("[data-mcf-range]"); if (r) { const n = document.querySelector(`[data-mcf="${CSS.escape(r.dataset.mcfRange)}"]`); if (n) n.value = r.value; return; }
  const el = e.target.closest("[data-mcf]"); if (!el) return;
  const p = document.querySelector(`[data-mcf-prev="${CSS.escape(el.dataset.mcf)}"]`); if (p) p.innerHTML = CUST.mc(el.value, "#ffffff", new Map());
  const rg = document.querySelector(`[data-mcf-range="${CSS.escape(el.dataset.mcf)}"]`); if (rg) rg.value = el.value;
});
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("[data-mcf-pick]"); if (!b) return;
  const box = b.closest("[data-mcf-seg]"), key = box.dataset.mcfSeg, before = box.querySelector(".on");
  box.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
  MCF.send(key, b.dataset.mcfPick, () => { box.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === before)); });
});
