/* NyxCore — page WorldEdit / FastAsyncWorldEdit (1.3, voir x/x.js).

   Onglet Schémas : les fichiers du dossier de WorldEdit (taille, dimensions lues du fichier, date), fiche avec l'aperçu
   vu du dessus dessiné d'après les blocs du schéma (couleurs des cartes du jeu, rendu côté Java), blocs les plus
   présents ; coller (à sa position ou à des coordonnées, rotation, air ignoré), charger dans son presse-papiers,
   enregistrer le sien, renommer, supprimer.
   Onglet Outils de zone : une zone (deux coins ou la sélection WorldEdit du joueur de la session) montrée sur la carte 3D
   du vrai terrain, remplir / remplacer / vider avec un sélecteur de blocs aux vraies icônes, plafond de 2 millions de
   blocs (confirmation au-delà de 100 000), journal des opérations et annulation de la dernière. API : WorldEditPage.java. */
"use strict";

const weId = "worldedit";
const WE_C = "#84cc16";
/** Icônes des opérations du journal. */
const WE_OPS = { set: "iron_shovel", replace: "brush", clear: "tnt", paste: "structure_block" };
/** Blocs proposés d'abord dans le sélecteur. */
const WE_BLOCKS = ["stone", "cobblestone", "stone_bricks", "smooth_stone", "deepslate_bricks", "polished_andesite", "oak_planks", "spruce_planks",
  "dark_oak_planks", "bricks", "sandstone", "quartz_block", "white_concrete", "light_gray_concrete", "black_concrete", "terracotta", "glass",
  "tinted_glass", "grass_block", "dirt", "sand", "gravel", "oak_log", "oak_leaves", "white_wool", "red_wool", "obsidian", "sea_lantern",
  "glowstone", "ice", "water", "lava", "air"];
/** Blocs sans icône à eux : on montre l'objet qui les représente. */
const WE_ICON = { water: "water_bucket", lava: "lava_bucket", air: "structure_void", fire: "flint_and_steel" };
/** Icône d'un bloc : sa texture, sinon celle de sa matière (escaliers, dalles, murets… n'ont pas d'image à eux). */
function weIcon(b) {
  if (!b) return "structure_block";
  if (WE_ICON[b]) return WE_ICON[b];
  if (texUrl(b)) return b;
  const base = b.replace(/_(stairs|slab|wall|fence_gate|fence|pressure_plate|button|door|trapdoor|wall_sign|sign|carpet|pane)$/, "");
  for (const v of [base, `${base}s`, `${base}_planks`, base.replace(/_brick$/, "_bricks"), `${base}_block`, base.replace(/^waxed_/, "")]) if (texUrl(v)) return v;
  return b;
}
const weName = (b) => (tHas(`x.worldedit.b.${b}`) ? t(`x.worldedit.b.${b}`) : niceName(b));
const weDims = (d) => (d ? d.join(" × ") : "?");
const weVol = (min, max) => (max[0] - min[0] + 1) * (max[1] - min[1] + 1) * (max[2] - min[2] + 1);
const weSort = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
const weSortMax = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
function weBytes(n) {
  if (n < 1024) return `${fmtNum(n)} o`.replace(" o", " B");
  if (n < 1048576) return `${fmtNum(n / 1024, 1)} KB`;
  return `${fmtNum(n / 1048576, 1)} MB`;
}
const weFiles = (s) => (s.files || []).filter((f) => !s.q || f.name.toLowerCase().includes(s.q));
const weFile = (s) => (s.files || []).find((f) => f.name === s.sel) || null;
const weMe = (s) => (s.ov && s.ov.me) || null;
const weInGame = (s) => api.mode !== "live" || !!weMe(s);
/** Format du fichier : une icône pour reconnaître d'un coup d'œil un schéma moderne d'un vieux .schematic. */
const weFmtIcon = (f) => (/mcedit/i.test(f.format || "") || /\.schematic$/i.test(f.name) ? "map" : f.error ? "barrier" : "structure_block");

X.def(weId, {
  name: "WorldEdit", color: WE_C, icon: "wooden_axe", photo: "paysage-couchant",
  async load(s) {
    const [ov, files] = await Promise.all([X.get(weId, "overview"), X.get(weId, "schematics")]);
    s.ov = ov; s.files = files; s.det = s.det || {}; s.q = s.q || "";
    if (s.sel && !files.some((f) => f.name === s.sel)) s.sel = null;
    if (!s.zone) s.zone = weZoneStart(s);
    s.kind = s.kind || "set"; s.block = s.block || "stone"; s.from = s.from || "dirt";
  },
  kpis: (s) => {
    const sel = weMe(s) && weMe(s).selection, live = (s.ov.history || []).filter((h) => !h.undone);
    return [["structure_block", (s.files || []).length, t("x.worldedit.kpi.schematics")],
      ["wooden_axe", sel ? fmtNum(sel.volume) : "—", t("x.worldedit.kpi.selection")],
      ["golden_axe", (s.ov.history || []).length, t("x.worldedit.kpi.ops")],
      ["grass_block", live.reduce((n, h) => n + (h.count || 0), 0), t("x.worldedit.kpi.blocks")]];
  },
  tabs: [
    { id: "schematics", icon: "structure_block", label: "x.worldedit.tab.schematics", count: (s) => (s.files || []).length, render: weSchematics },
    { id: "tools", icon: "golden_axe", label: "x.worldedit.tab.tools", count: (s) => (s.ov.history || []).filter((h) => !h.undone).length, render: weTools, after: weAfter },
  ],
  actions: {
    select: (el, s) => { s.sel = s.sel === el.dataset.xArg ? null : el.dataset.xArg; X.render(); if (s.sel) weDetailLoad(s, s.sel); },
    refresh: async (el, s) => { s.det = {}; await X.reload(weId); toast(t("x.worldedit.refreshed")); },
    paste: (el, s) => wePaste(s, weFile(s)),
    load: async (el, s) => {
      const f = weFile(s); if (!f) return;
      await X.post(weId, "load", { name: f.name });
      if (s.ov.me) s.ov.me.clipboard = (s.det[f.name] || {}).dims || f.dims || null;
      toast(t("x.worldedit.loaded", { name: f.name })); X.render();
    },
    save: (el, s) => weSave(s),
    rename: (el, s) => weRename(s, weFile(s)),
    delete: async (el, s) => {
      const f = weFile(s); if (!f) return;
      if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(f.name) }), text: `${t("x.worldedit.deleteText")} ${t("x.cantUndo")}` })) return;
      await X.post(weId, "delete", { name: f.name });
      s.files = s.files.filter((x) => x.name !== f.name); s.sel = null;
      toast(t("x.worldedit.deleted", { name: f.name })); X.render();
    },
    // outils de zone
    use: (el, s) => { s.zone.use = el.dataset.xArg; X.render(); },
    kind: (el, s) => { s.kind = el.dataset.xArg; X.render(); },
    pick: (el, s) => wePick(s, el.dataset.xArg),
    here: (el, s) => {
      const me = weMe(s) || weDemoMe(); if (!me) return;
      weZoneRead(s);
      s.zone[el.dataset.xArg] = [...me.pos]; s.zone.world = me.world; X.render();
    },
    around: (el, s) => { const me = weMe(s) || weDemoMe(); if (!me) return; s.zone = { ...weZoneStart(s, true), use: "corners" }; s.vxArea = null; X.render(); },
    fromSel: (el, s) => {
      const sel = weMe(s) && weMe(s).selection; if (!sel) return;
      s.zone = { use: "corners", world: sel.world, min: [...sel.min], max: [...sel.max] }; s.vxArea = null; X.render();
    },
    mySel: async (el, s) => {
      weZoneRead(s);
      const z = s.zone, out = await X.post(weId, "select", { world: z.world, min: z.min, max: z.max });
      if (s.ov.me) s.ov.me.selection = out && out.min ? out : { world: z.world, type: "cuboid", min: weSort(z.min, z.max), max: weSortMax(z.min, z.max), volume: weVol(weSort(z.min, z.max), weSortMax(z.min, z.max)) };
      toast(t("x.worldedit.selected")); X.render();
    },
    run: (el, s) => weRun(s),
    undo: async (el, s) => {
      const last = (s.ov.history || []).find((h) => !h.undone);
      if (!last || !await X.confirm({ title: t("x.worldedit.undoTitle", { n: last.id }), text: t("x.worldedit.undoText", { what: weOpText(last), n: fmtNum(last.count) }), icon: "recovery_compass", ok: t("x.worldedit.undo"), danger: false })) return;
      const r = await X.post(weId, "undo");
      const row = r && r.id ? r : { ...last, undone: true };
      s.ov.history = s.ov.history.map((h) => (h.id === row.id ? { ...h, ...row, undone: true } : h));
      s.ov.canUndo = s.ov.history.some((h) => !h.undone);
      toast(t("x.worldedit.undone", { what: weOpText(row) })); X.render();
    },
    op: (el, s) => { s.hot = Number(el.dataset.xArg) === s.hot ? null : Number(el.dataset.xArg); X.render(); },
  },
  inputs: {
    search: (v, el, s) => { s.q = v.trim().toLowerCase(); X.swap("we-files", weRows(s)); },
    zone: (v, el, s) => { weZoneRead(s); X.swap("we-size", weSize(s)); X.swap("we-sum", weSummary(s)); weAfter(s); },
  },
  demo: weDemo,
});

/* ---------- onglet Schémas ---------- */
function weSchematics(s) {
  const f = weFile(s), me = weMe(s);
  const tools = `${X.search("search", s.q, t("x.worldedit.search"))}
    ${X.btn(t("x.worldedit.save"), "save", { icon: "writable_book", disabled: !weInGame(s) || (me && !me.clipboard), title: !weInGame(s) ? t("x.worldedit.notInGame") : me && !me.clipboard ? t("x.worldedit.noClipboard") : "" })}
    ${X.btn(t("x.refresh"), "refresh", { icon: "compass" })}`;
  return `<div class="we-top"><p class="we-folder">${itemIcon("chiseled_bookshelf")}<span>${t("x.worldedit.folder")}</span><code>${esc(s.ov.folder || "")}</code>
      ${s.ov.fawe ? X.tag("FAWE", "gold") : ""}</p><div class="we-tools">${tools}</div></div>
  <div class="x-split wide">
    ${X.card(t("x.worldedit.files"), weRows(s), { icon: "chiseled_bookshelf", part: "we-files", tools: `<span class="x-pill">${fmtNum((s.files || []).length)}</span>` })}
    ${f ? weDetail(s, f) : weIdle(s)}
  </div>`;
}
function weRows(s) {
  return X.rows(weFiles(s), (f) => {
    const dir = f.name.includes("/") ? f.name.slice(0, f.name.lastIndexOf("/") + 1) : "", base = f.name.slice(dir.length);
    return X.row({
      icon: f.main ? weIcon(f.main) : weFmtIcon(f), act: "select", arg: f.name, on: f.name === s.sel, r: f.error ? "#f87171" : WE_C,
      title: `${dir ? `<span class="we-dir">${esc(dir)}</span>` : ""}${esc(base)}`,
      sub: f.error ? `<span class="we-bad">${esc(X.errText(weId, f.error))}</span>` : `<span class="mono">${weDims(f.dims)}</span> · ${esc(f.format || "?")}`,
      meta: `${X.tag(weBytes(f.size))}<span class="we-ago">${ago(f.modified)}</span>`,
    });
  }, s.q ? "x.noMatch" : "x.worldedit.none");
}
function weIdle(s) {
  const files = s.files || [], total = files.reduce((n, f) => n + (f.size || 0), 0), me = weMe(s);
  const biggest = [...files].filter((f) => f.dims).sort((a, b) => b.dims[0] * b.dims[1] * b.dims[2] - a.dims[0] * a.dims[1] * a.dims[2])[0];
  return `<aside class="card x-detail we-idle" style="--r:${WE_C}">
    <div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("structure_block")}</div>
    <h2>${t("x.worldedit.idleTitle")}</h2><p class="x-detail-sub">${t("x.worldedit.idle", { n: files.length })}</p>
    <div class="x-stats">${X.stat(t("x.worldedit.kpi.schematics"), fmtNum(files.length), "structure_block")}
      ${X.stat(t("x.worldedit.weight"), weBytes(total), "barrel")}
      ${X.stat(t("x.worldedit.biggest"), biggest ? `${esc(biggest.name)} <span class="dim">${weDims(biggest.dims)}</span>` : "—", "scaffolding")}
      ${X.stat(t("x.worldedit.clipboard"), me && me.clipboard ? `<span class="mono">${weDims(me.clipboard)}</span>` : `<span class="dim">${t("x.none")}</span>`, "paper")}</div>
    <p class="we-tip">${itemIcon("knowledge_book")}<span>${t("x.worldedit.tip")}</span></p>
  </aside>`;
}
function weDetail(s, f) {
  const d = s.det[f.name], ready = d && d !== "…" && !d.error;
  // agrandi sans lissage : l'image a un pixel par colonne (160 au plus de côté), montrée sur 300 × 260 au plus
  let width = 0;
  if (ready && d.dims) {
    const step = Math.max(1, Math.ceil(Math.max(d.dims[0], d.dims[2]) / 160)), iw = Math.ceil(d.dims[0] / step), ih = Math.ceil(d.dims[2] / step);
    const k = Math.min(300 / iw, 260 / ih); width = Math.round(iw * (k >= 2 ? Math.floor(k) : k));
  }
  const preview = ready && d.preview
    ? `<div class="we-shot"><img src="${esc(d.preview)}" alt="" style="width:${width}px"><b class="we-n">${t("x.worldedit.north")}</b>
        <span class="we-ruler w">${fmtNum(d.dims[0])}</span><span class="we-ruler l">${fmtNum(d.dims[2])}</span></div>`
    : `<div class="we-shot wait">${d && d.error ? `<p>${esc(X.errText(weId, d.error))}</p>` : ready ? `<p>${t("x.worldedit.noPreview")}</p>` : `<i class="spin"></i>`}</div>`;
  const blocks = ready && d.blocks ? `<div class="we-sec"><h4>${t("x.worldedit.made")} <em>${fmtNum(d.kinds)}</em></h4>
      <div class="we-mats">${d.blocks.map(([b, n]) => `<span class="we-mat" title="${esc(weName(b))}">${itemIcon(weIcon(b))}<b>${n >= 10000 ? `${fmtNum(Math.round(n / 1000))}k` : fmtNum(n)}</b></span>`).join("")}</div></div>` : "";
  const dims = (ready && d.dims) || f.dims;
  return X.detail({
    icon: (ready && d.main) || f.main ? weIcon((ready && d.main) || f.main) : weFmtIcon(f), r: WE_C, title: f.name.slice(f.name.lastIndexOf("/") + 1),
    sub: `${esc(f.format || (ready && d.format) || "?")} · ${weBytes(f.size)} · ${ago(f.modified)}`,
    tags: [X.tag(`<span class="mono">${weDims(dims)}</span>`, "green"), ready && d.solid != null ? X.tag(t("x.worldedit.solid", { n: fmtNum(d.solid) }), "ether") : ""].filter(Boolean),
    body: `<div class="we-sec first"><h4>${t("x.worldedit.topView")}</h4>${preview}</div>
      <div class="x-stats">${X.stat(t("x.worldedit.size"), `<span class="mono">${weDims(dims)}</span>`, "scaffolding")}
        ${X.stat(t("x.worldedit.volume"), ready ? fmtNum(d.volume) : dims ? fmtNum(dims[0] * dims[1] * dims[2]) : "?", "barrel")}
        ${X.stat(t("x.worldedit.offset"), ready && d.offset ? `<span class="mono">${d.offset.join(" ")}</span>` : "—", "compass_16")}
        ${X.stat(t("x.worldedit.modified"), new Date(f.modified).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" }), "clock_00")}</div>
      ${blocks}`,
    actions: `${X.btn(t("x.worldedit.paste"), "paste", { kind: "primary", icon: "structure_block" })}
      ${X.btn(t("x.worldedit.load"), "load", { icon: "paper", disabled: !weInGame(s), title: weInGame(s) ? t("x.worldedit.loadHint") : t("x.worldedit.notInGame") })}
      ${X.btn(t("x.worldedit.rename"), "rename", { icon: "name_tag" })}${X.btn(t("x.delete"), "delete", { kind: "danger", icon: "tnt" })}`,
  });
}
async function weDetailLoad(s, name) {
  if (s.det[name] && s.det[name] !== "…" && !s.det[name].error) return;
  s.det[name] = "…";
  try { s.det[name] = await X.get(weId, "schematic", { name }); } catch (er) { s.det[name] = { error: String(er.message || er) }; }
  if (X.cur().id === weId && s.sel === name) X.render();
}

/* ---------- écritures (schémas) ---------- */
/** Envoie une opération ; si le serveur demande confirmation (gros volume), on la demande puis on renvoie avec sure. */
async function wePost(path, body, n) {
  try { return await X.post(weId, path, body); } catch (er) {
    if (String(er.message || er) !== "confirm") throw er;
    if (!await X.confirm({ title: t("x.worldedit.bigTitle"), text: t("x.worldedit.bigText", { n: n ? fmtNum(n) : "100 000+" }), icon: "tnt" })) return null;
    return X.post(weId, path, { ...body, sure: true });
  }
}
function weWorlds(s) {
  const names = new Set((api.state.online || []).map((p) => p.world).filter(Boolean));
  if (weMe(s)) names.add(weMe(s).world);
  (s.ov.worlds || []).forEach((w) => names.add(w));
  if (!names.size) names.add("world");
  return [...names];
}
async function wePaste(s, f) {
  if (!f) return;
  const d = s.det[f.name], me = weMe(s) || weDemoMe(), vol = d && d.volume ? d.volume : f.dims ? f.dims[0] * f.dims[1] * f.dims[2] : 0;
  const v = await X.dialog({
    title: t("x.worldedit.pasteTitle", { name: esc(f.name) }), lead: t("x.worldedit.pasteLead"), icon: "structure_block", color: WE_C, wide: true, ok: t("x.worldedit.paste"),
    body: `${X.f.select("at", t("x.worldedit.where"), weInGame(s) ? "me" : "pos", [["me", t("x.worldedit.atMe")], ["pos", t("x.worldedit.atPos")]], { wide: true })}
      ${X.f.select("world", t("x.world"), me ? me.world : weWorlds(s)[0], weWorlds(s).map((w) => [w, w]))}
      ${X.f.select("rotate", t("x.worldedit.rotate"), 0, [[0, "0°"], [90, "90°"], [180, "180°"], [270, "270°"]], { hint: t("x.worldedit.rotateHint") })}
      ${X.f.xyz("pos", t("x.worldedit.pos"), me ? me.pos : [0, 64, 0], t("x.worldedit.posHint"))}
      ${X.f.toggle("air", t("x.worldedit.skipAir"), true, t("x.worldedit.skipAirHint"))}
      <p class="we-vol" style="grid-column:1/-1">${itemIcon("barrel")}<span>${t("x.worldedit.pasteVol", { n: fmtNum(vol) })}</span></p>`,
    check: (v) => (v.at === "me" && !weInGame(s) ? t("x.worldedit.notInGame") : vol > s.ov.maxVolume ? X.errText(weId, "volume") : null),
  });
  if (!v) return;
  const body = { name: f.name, at: v.at, world: v.world, pos: v.pos, rotate: Number(v.rotate) || 0, air: v.air };
  if (vol > s.ov.confirmVolume && !await X.confirm({ title: t("x.worldedit.bigTitle"), text: t("x.worldedit.bigText", { n: fmtNum(vol) }), icon: "tnt" })) return;
  const r = await X.post(weId, "paste", vol > s.ov.confirmVolume ? { ...body, sure: true } : body);
  weLog(s, r && r.id ? r : weDemoRow("paste", v.at === "me" ? me.world : v.world, v.at === "me" ? me.pos : v.pos, v.at === "me" ? me.pos : v.pos, vol, { schematic: f.name, rotate: body.rotate }));
  toast(t("x.worldedit.pasted", { name: f.name, n: fmtNum((r && r.count) || vol) })); X.render();
}
async function weSave(s) {
  const v = await X.dialog({
    title: t("x.worldedit.saveTitle"), lead: t("x.worldedit.saveLead"), icon: "writable_book", color: WE_C, ok: t("x.save"),
    body: X.f.text("name", t("x.worldedit.fileName"), "", { ph: "my_build", hint: t("x.worldedit.fileHint"), wide: true, max: 80, mono: true }),
    check: (v) => (!/^[A-Za-z0-9_\- .()]{1,80}$/.test(v.name) || v.name.startsWith(".") ? t("x.err.name") : null),
  });
  if (!v) return;
  const r = await X.post(weId, "save", { name: v.name });
  const name = (r && r.name) || `${v.name}.schem`, me = weMe(s) || weDemoMe();
  s.files = [{ name, size: 4096, modified: Date.now(), format: "Sponge Schematic", dims: me && me.clipboard ? me.clipboard : [9, 7, 11] }, ...(s.files || []).filter((f) => f.name !== name)];
  s.sel = name; toast(t("x.worldedit.saved", { name })); X.render(); weDetailLoad(s, name);
}
async function weRename(s, f) {
  if (!f) return;
  const base = f.name.slice(f.name.lastIndexOf("/") + 1), ext = base.includes(".") ? base.slice(base.lastIndexOf(".")) : "";
  const v = await X.dialog({
    title: t("x.worldedit.renameTitle", { name: esc(base) }), icon: "name_tag", color: WE_C,
    body: X.f.text("to", t("x.worldedit.fileName"), base.slice(0, base.length - ext.length), { hint: t("x.worldedit.renameHint", { ext }), wide: true, max: 80, mono: true }),
    check: (v) => (!/^[A-Za-z0-9_\- .()]{1,80}$/.test(v.to) || v.to.startsWith(".") ? t("x.err.name") : null),
  });
  if (!v || v.to + ext === base) return;
  const r = await X.post(weId, "rename", { name: f.name, to: v.to });
  const name = (r && r.name) || f.name.slice(0, f.name.length - base.length) + v.to + (v.to.endsWith(ext) ? "" : ext);
  if (s.det[f.name]) { s.det[name] = s.det[f.name]; delete s.det[f.name]; }
  f.name = name; s.sel = name; toast(t("x.worldedit.renamed", { name })); X.render();
}

/* ---------- onglet Outils de zone ---------- */
function weZoneStart(s, here) {
  const me = weMe(s) || weDemoMe(), sel = me && me.selection;
  if (sel && !here) return { use: "selection", world: sel.world, min: [...sel.min], max: [...sel.max] };
  const p = me ? me.pos : [0, 64, 0];
  return { use: "corners", world: me ? me.world : "world", min: [p[0] - 8, p[1] - 1, p[2] - 8], max: [p[0] + 8, p[1] + 6, p[2] + 8] };
}
/** Relit les champs de la zone (coins tapés à la main). */
function weZoneRead(s) {
  const box = document.getElementById("we-zone"); if (!box || s.zone.use !== "corners") return;
  const v = X.vals(box);
  if (v.world) s.zone.world = v.world;
  if (v.min) s.zone.min = v.min;
  if (v.max) s.zone.max = v.max;
}
/** La zone visée : la sélection du joueur, ou les deux coins (rangés min / max). */
function weZone(s) {
  const z = s.zone, sel = weMe(s) && weMe(s).selection;
  if (z.use === "selection") return sel ? { world: sel.world, min: sel.min, max: sel.max, type: sel.type, sel: true } : null;
  return { world: z.world, min: weSort(z.min, z.max), max: weSortMax(z.min, z.max), type: "cuboid" };
}
function weTools(s) {
  const z = weZone(s), me = weMe(s), sel = me && me.selection;
  const seg = `<span class="we-seg">${[["corners", "x.worldedit.useCorners"], ["selection", "x.worldedit.useSel"]].map(([id, k]) =>
    `<button class="${s.zone.use === id ? "on" : ""}" data-x-act="use" data-x-arg="${id}">${t(k)}</button>`).join("")}</span>`;
  const corners = `<div class="x-form we-zone" id="we-zone" data-x-input="zone">
      ${X.f.select("world", t("x.world"), s.zone.world, weWorlds(s).map((w) => [w, w]), { wide: true })}
      <div class="we-corner">${X.f.xyz("min", t("x.worldedit.corner1"), s.zone.min)}${X.btn(t("x.worldedit.here"), "here", { arg: "min", icon: "compass", disabled: !weInGame(s) })}</div>
      <div class="we-corner">${X.f.xyz("max", t("x.worldedit.corner2"), s.zone.max)}${X.btn(t("x.worldedit.here"), "here", { arg: "max", icon: "compass", disabled: !weInGame(s) })}</div>
    </div>
    <div class="we-row-btns">${X.btn(t("x.worldedit.around"), "around", { icon: "ender_eye", disabled: !weInGame(s) })}
      ${sel ? X.btn(t("x.worldedit.fromSel"), "fromSel", { icon: "wooden_axe" }) : ""}
      ${X.btn(t("x.worldedit.mySel"), "mySel", { icon: "golden_axe", disabled: !weInGame(s), title: weInGame(s) ? t("x.worldedit.mySelHint") : t("x.worldedit.notInGame") })}</div>`;
  const selBox = sel ? `<div class="we-selinfo">${itemIcon("wooden_axe")}<div><b>${t("x.worldedit.selOf", { name: esc(me.name) })}</b>
      <small>${esc(t(`x.worldedit.type.${sel.type}`))} · ${esc(sel.world)} · <span class="mono">${sel.min.join(" ")} → ${sel.max.join(" ")}</span></small></div>
      ${X.tag(fmtNum(sel.volume), "green")}</div>`
    : X.empty(weInGame(s) ? "x.worldedit.noSel" : "x.worldedit.noSelOff", "wooden_axe");
  return `<div class="x-split wide">
    <div class="we-left">
      ${X.card(t("x.worldedit.mapTitle", { world: esc(z ? z.world : s.zone.world) }), `${typeof X.voxel === "function" ? X.voxel("we", { height: 430 }) : `<canvas class="we-flat" id="we-flat"></canvas>`}
        <div class="we-legend"><span><i style="--l:${WE_C}"></i>${t("x.worldedit.leg.zone")}</span><span><i style="--l:#e9e4ee"></i>${t("x.worldedit.leg.sel")}</span>
        <span><i style="--l:#f59e0b"></i>${t("x.worldedit.leg.ops")}</span></div>`, { icon: "filled_map", cls: "we-map-card", tools: `<span class="x-pill">${t("x.worldedit.realTerrain")}</span>` })}
      ${X.card(t("x.worldedit.zone"), `${s.zone.use === "corners" ? corners : selBox}<div data-x-part="we-size">${weSize(s)}</div>`, { icon: "scaffolding", tools: seg })}
    </div>
    <div class="x-side we-side">
      ${weOpCard(s)}
      ${weHistory(s)}
    </div>
  </div>`;
}
function weSize(s) {
  const z = weZone(s);
  if (!z) return "";
  const vol = weVol(z.min, z.max), max = s.ov.maxVolume, big = vol > max, warn = vol > s.ov.confirmVolume;
  const col = big ? "#f87171" : warn ? "#f59e0b" : WE_C;
  return `<div class="we-size ${big ? "big" : warn ? "warn" : ""}">
    <div class="we-size-n"><b class="mono">${weDims(z.max.map((v, i) => v - z.min[i] + 1))}</b><span>${t("x.worldedit.blocksN", { n: fmtNum(vol) })}</span></div>
    ${X.bar(Math.min(vol, max), max, col)}
    <small>${big ? X.errText(weId, "volume") : warn ? t("x.worldedit.warnConfirm", { n: fmtNum(s.ov.confirmVolume) }) : t("x.worldedit.capHint", { n: fmtNum(max) })}</small></div>`;
}
function weSlot(s, key) {
  const b = s[key];
  return `<button class="we-pickslot" data-x-act="pick" data-x-arg="${key}" title="${esc(t("x.worldedit.choose"))}">
    <span class="x-slot on" style="--r:${WE_C}">${itemIcon(weIcon(b))}</span><span class="we-pick-txt"><small>${t(key === "from" ? "x.worldedit.fromBlock" : "x.worldedit.toBlock")}</small><b>${esc(weName(b))}</b></span><i>✎</i></button>`;
}
function weOpCard(s) {
  const k = s.kind;
  const seg = `<div class="we-ops">${["set", "replace", "clear"].map((id) => `<button class="we-op ${k === id ? "on" : ""} ${id}" data-x-act="kind" data-x-arg="${id}">
      ${itemIcon(WE_OPS[id])}<b>${t(`x.worldedit.op.${id}`)}</b><small>${t(`x.worldedit.opHint.${id}`)}</small></button>`).join("")}</div>`;
  const slots = k === "clear" ? `<p class="we-clear">${itemIcon("structure_void")}<span>${t("x.worldedit.clearHint")}</span></p>`
    : `<div class="we-slots">${k === "replace" ? `${weSlot(s, "from")}<span class="we-arrow">➜</span>` : ""}${weSlot(s, "block")}</div>`;
  return X.card(t("x.worldedit.operation"), `${seg}${slots}<div data-x-part="we-sum">${weSummary(s)}</div>`, { icon: "golden_axe" });
}
function weSummary(s) {
  const z = weZone(s), k = s.kind;
  if (!z) return `<p class="we-sum dim">${t("x.worldedit.needZone")}</p>`;
  const vol = weVol(z.min, z.max), big = vol > s.ov.maxVolume;
  const what = k === "set" ? t("x.worldedit.sum.set", { n: fmtNum(vol), b: esc(weName(s.block)) })
    : k === "replace" ? t("x.worldedit.sum.replace", { a: esc(weName(s.from)), b: esc(weName(s.block)), n: fmtNum(vol) })
      : t("x.worldedit.sum.clear", { n: fmtNum(vol) });
  return `<p class="we-sum">${what}</p>${X.btn(t(`x.worldedit.run.${k}`), "run", { kind: k === "clear" ? "danger" : "primary", icon: WE_OPS[k], disabled: big })}`;
}
const weOpText = (h) => (h.op === "paste" ? t("x.worldedit.h.paste", { name: esc(h.schematic || "") }) : h.op === "replace"
  ? t("x.worldedit.h.replace", { a: esc(weName(h.from)), b: esc(weName(h.block)) }) : h.op === "set" ? t("x.worldedit.h.set", { b: esc(weName(h.block)) }) : t("x.worldedit.h.clear"));
function weHistory(s) {
  const list = s.ov.history || [];
  const rows = X.rows(list, (h) => X.row({
    icon: h.op === "set" || h.op === "replace" ? weIcon(h.block) : WE_OPS[h.op], act: "op", arg: h.id, on: s.hot === h.id, r: h.undone ? "#6b6772" : h.op === "clear" ? "#f87171" : WE_C,
    title: `${h.op === "replace" ? `<span class="we-mini">${itemIcon(weIcon(h.from))}➜</span>` : ""}${weOpText(h)}`,
    sub: `${esc(h.world)} · <span class="mono">${h.min.join(" ")}${h.min.join() === h.max.join() ? "" : ` → ${h.max.join(" ")}`}</span> · ${t("x.worldedit.blocksN", { n: fmtNum(h.count) })}`,
    meta: `${h.undone ? X.tag(t("x.worldedit.undoneTag"), "") : ""}${head(h.who, "head-24")}<span class="we-ago">${ago(h.at)}</span>`,
  }), "x.worldedit.noOps");
  return X.card(t("x.worldedit.journal"), `<div class="we-hist">${rows}</div>`, { icon: "writable_book", cls: "we-hist-card",
    tools: X.btn(t("x.worldedit.undo"), "undo", { icon: "recovery_compass", disabled: !list.some((h) => !h.undone), title: t("x.worldedit.undoHint") }) });
}
async function weRun(s) {
  weZoneRead(s);
  const z = weZone(s); if (!z) return;
  const vol = weVol(z.min, z.max), k = s.kind;
  if (vol > s.ov.maxVolume) { X.fail(weId, "volume"); return; }
  const body = { op: k, block: s.block, from: s.from, ...(z.sel ? { selection: true } : { world: z.world, min: z.min, max: z.max }) };
  if (k === "clear" && vol <= s.ov.confirmVolume && !await X.confirm({ title: t("x.worldedit.clearTitle"), text: t("x.worldedit.clearText", { n: fmtNum(vol) }), icon: "tnt", ok: t("x.worldedit.run.clear") })) return;
  if (vol > s.ov.confirmVolume && !await X.confirm({ title: t("x.worldedit.bigTitle"), text: t("x.worldedit.bigText", { n: fmtNum(vol) }), icon: "tnt" })) return;
  const r = await wePost("op", vol > s.ov.confirmVolume ? { ...body, sure: true } : body, vol);
  if (r === null) return;
  weLog(s, r && r.id ? r : weDemoRow(k, z.world, z.min, z.max, vol, { block: k === "clear" ? "air" : s.block, from: k === "replace" ? s.from : undefined }));
  toast(t("x.worldedit.done", { what: weOpText((s.ov.history || [])[0]), n: fmtNum((r && r.count) || vol) })); X.render();
}
function weLog(s, row) {
  s.ov.history = [row, ...(s.ov.history || []).filter((h) => h.id !== row.id)].slice(0, 60);
  s.ov.canUndo = true;
}
/** Sélecteur de bloc : les vraies icônes du jeu, recherche dans tous les blocs qui ont une texture. */
function weBlockList(q) {
  const isBlock = (id) => [id, `${id}_top`, `${id}_side`, `${id}_front`].some((b) => TEX.block.has(b)) || !!WE_ICON[id];
  if (!q.trim()) return WE_BLOCKS;
  const extra = Object.keys(WE_ICON).filter((id) => id.includes(q.trim().toLowerCase()));
  return [...new Set([...extra, ...searchItems(q).filter(isBlock)])].slice(0, 96);
}
async function wePick(s, key) {
  let cur = s[key];
  const grid = (q) => weBlockList(q).map((b) => `<button type="button" class="x-slot ${b === cur ? "on" : ""}" data-we-b="${esc(b)}" title="${esc(weName(b))}" style="--r:${WE_C}">${itemIcon(weIcon(b))}</button>`).join("")
    || `<p class="dim">${t("x.noMatch")}</p>`;
  const p = X.dialog({
    title: t(key === "from" ? "x.worldedit.pickFrom" : "x.worldedit.pickTo"), lead: t("x.worldedit.pickLead"), icon: "grass_block", color: WE_C, wide: true, ok: t("x.worldedit.choose"),
    body: `<div class="we-picker" style="grid-column:1/-1"><input class="input" id="we-pick-q" placeholder="${esc(t("x.worldedit.pickSearch"))}" autocomplete="off" spellcheck="false">
      <div class="we-pick-grid" id="we-pick-grid">${grid("")}</div>
      <p class="we-pick-now">${itemIcon(weIcon(cur))}<b id="we-pick-name">${esc(weName(cur))}</b><code id="we-pick-id">${esc(cur)}</code></p>
      <input type="hidden" name="block" value="${esc(cur)}"></div>`,
  });
  const form = document.getElementById("x-dialog");
  if (form) {
    const q = form.querySelector("#we-pick-q"), g = form.querySelector("#we-pick-grid");
    q.addEventListener("input", () => { g.innerHTML = grid(q.value); });
    g.addEventListener("click", (e) => {
      const b = e.target.closest("[data-we-b]"); if (!b) return;
      cur = b.dataset.weB; form.querySelector('[name="block"]').value = cur;
      g.querySelectorAll(".x-slot").forEach((x) => x.classList.toggle("on", x === b));
      form.querySelector(".we-pick-now").innerHTML = `${itemIcon(weIcon(cur))}<b>${esc(weName(cur))}</b><code>${esc(cur)}</code>`;
    });
    g.addEventListener("dblclick", (e) => { if (e.target.closest("[data-we-b]")) document.getElementById("x-dialog-ok").click(); });
  }
  const v = await p;
  if (!v || !v.block) return;
  s[key] = v.block; X.render();
}

/* ---------- carte 3D de la zone (x/voxel.js) ---------- */
/** Zone de la carte : 112 à ~170 blocs autour de la zone visée (détail plein), gardée tant que la zone y tient. */
function weArea(s, z) {
  const inside = (a) => a && a[4] === z.world && z.min[0] >= a[0] && z.min[2] >= a[1] && z.max[0] <= a[2] && z.max[2] <= a[3];
  if (inside(s.vxArea)) return s.vxArea;
  const w = z.max[0] - z.min[0], h = z.max[2] - z.min[2], pad = Math.max(20, Math.round(Math.max(w, h) * .3));
  const half = Math.min(512, Math.max(56, Math.max(w, h) / 2 + pad));
  const cx = Math.round((z.min[0] + z.max[0]) / 2 / 8) * 8, cz = Math.round((z.min[2] + z.max[2]) / 2 / 8) * 8;
  return (s.vxArea = [Math.round(cx - half), Math.round(cz - half), Math.round(cx + half), Math.round(cz + half), z.world]);
}
function weAfter(s) {
  s = s || X.st[weId];
  const z = weZone(s) || { world: s.zone.world, min: weSort(s.zone.min, s.zone.max), max: weSortMax(s.zone.min, s.zone.max) };
  const me = weMe(s) || weDemoMe(), sel = me && me.selection;
  const boxes = [{ id: "zone", min: z.min, max: z.max, color: WE_C, label: t("x.worldedit.leg.zone"), on: true }];
  if (sel && sel.world === z.world && s.zone.use !== "selection") boxes.push({ id: "sel", min: sel.min, max: sel.max, color: "#e9e4ee", label: t("x.worldedit.leg.sel") });
  (s.ov.history || []).filter((h) => !h.undone && h.world === z.world && `${h.min}|${h.max}` !== `${z.min}|${z.max}`).slice(0, 4)
    .forEach((h) => boxes.push({ id: `op-${h.id}`, min: h.min, max: h.max, color: "#f59e0b", label: `#${h.id}`, on: s.hot === h.id }));
  const markers = me && me.world === z.world ? [{ id: "me", at: me.pos, color: "#f5c74b", label: me.name, icon: "golden_helmet" }] : [];
  const area = weArea(s, z).slice(0, 4);
  if (typeof X.voxelDraw !== "function") { weFlat(area, boxes, markers); return; }
  X.voxelDraw("we", { page: weId, world: z.world, area, boxes, markers, onPick: (id) => {
    if (id === "sel" && sel) { s.zone = { use: "corners", world: sel.world, min: [...sel.min], max: [...sel.max] }; X.render(); }
    else if (id.startsWith("op-")) { s.hot = Number(id.slice(3)); X.render(); }
  } }).then(() => { if (X.voxelFocus) X.voxelFocus("we", [(z.min[0] + z.max[0]) / 2, null, (z.min[2] + z.max[2]) / 2]); }).catch(() => {});
}
/** Repli sans la carte 3D : les zones vues du dessus. */
function weFlat(area, boxes, markers) {
  const cv = document.getElementById("we-flat"); if (!cv) return;
  const [g, w, h] = sizeCanvas(cv), k = Math.min(w / (area[2] - area[0] + 1), h / (area[3] - area[1] + 1));
  const X_ = (x) => (w - (area[2] - area[0]) * k) / 2 + (x - area[0]) * k, Z_ = (z) => (h - (area[3] - area[1]) * k) / 2 + (z - area[1]) * k;
  g.fillStyle = "#0b0910"; g.fillRect(0, 0, w, h);
  for (const b of boxes) { g.fillStyle = b.color + "30"; g.strokeStyle = b.on ? "#fff" : b.color; g.lineWidth = 2;
    g.fillRect(X_(b.min[0]), Z_(b.min[2]), (b.max[0] - b.min[0] + 1) * k, (b.max[2] - b.min[2] + 1) * k); g.strokeRect(X_(b.min[0]), Z_(b.min[2]), (b.max[0] - b.min[0] + 1) * k, (b.max[2] - b.min[2] + 1) * k); }
  for (const m of markers) { g.fillStyle = m.color; g.beginPath(); g.arc(X_(m.at[0]), Z_(m.at[2]), 6, 0, 7); g.fill(); }
}

/* ---------- maquette (sans plugin) ---------- */
function weDemoMe() { return api.mode !== "live" ? { name: api.me.name, world: "world", pos: [120, 64, -340], selection: weDemoSel(), clipboard: [9, 7, 11] } : null; }
const weDemoSel = () => ({ world: "world", type: "cuboid", min: [104, 62, -356], max: [131, 79, -331], volume: 28 * 18 * 26 });
let weDemoId = 5;
function weDemoRow(op, world, min, max, count, extra = {}) {
  return { id: weDemoId++, op, world, min: weSort(min, max), max: weSortMax(min, max), count, who: api.me.name, at: Date.now(), undone: false, ...extra };
}
/** Aperçu inventé pour la maquette : un petit plan dessiné à la main (château, maison, arbre…) dans les couleurs des cartes. */
function weDemoShot(kind, w, l) {
  const c = document.createElement("canvas"); c.width = w; c.height = l;
  const g = c.getContext("2d"), px = (x, z, col) => { g.fillStyle = col; g.fillRect(x, z, 1, 1); };
  const rnd = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
  const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); return `rgb(${(n >> 16) * f | 0},${((n >> 8) & 255) * f | 0},${(n & 255) * f | 0})`; };
  for (let z = 0; z < l; z++) for (let x = 0; x < w; x++) {
    const r = rnd(x, z), f = r > .8 ? 1 : r > .3 ? .86 : .71, cx = x - w / 2 + .5, cz = z - l / 2 + .5, d = Math.hypot(cx / (w / 2), cz / (l / 2));
    let col = null;
    if (kind === "castle") {
      const edge = Math.min(x, z, w - 1 - x, l - 1 - z), tx = x < w / 2 ? 5 : w - 6, tz = z < l / 2 ? 5 : l - 6, td = Math.hypot(tx - x, tz - z);
      const keep = Math.abs(cx) < w / 6 && Math.abs(cz) < l / 6;
      col = td < 5.5 ? (td < 4 ? "#8f3a2a" : "#4a4a4a") : edge < 3 ? (edge === 0 && (x + z) % 2 ? "#5a5a5a" : "#707070")
        : keep ? (Math.abs(cx) > w / 6 - 1.5 || Math.abs(cz) > l / 6 - 1.5 ? "#5a5a5a" : Math.abs(cz) < 1 ? "#5a1f15" : cz < 0 ? "#99331f" : "#7d2a1a")
          : Math.abs(cx) < 2 || Math.abs(cz) < 2 ? "#977f5f" : edge < 6 ? "#977f5f" : "#5f9b34";
    } else if (kind === "house") {
      col = x < 1 || z < 1 || x > w - 2 || z > l - 2 ? "#6b4f2f" : (z < l / 2 ? "#99331f" : "#7d2a1a");
      if (Math.abs(cz) < 1) col = "#5a2014";
    } else if (kind === "tree") {
      col = d < .35 ? "#3b7a1f" : d < .95 && r > d * .45 ? "#4f9c2a" : null;
    } else if (kind === "hub") {
      col = d < .18 ? "#3f9fd6" : d < .26 ? "#d7d1c3" : d < .9 ? (Math.abs(cx) < 2.5 || Math.abs(cz) < 2.5 ? "#b9ad8f" : "#5f9b34") : d < 1 ? "#707070" : null;
    } else if (kind === "arena") {
      col = d < .7 ? "#d8c58a" : d < .98 ? (r > .5 ? "#8a8a8a" : "#6f6f6f") : null;
    } else if (kind === "bridge") {
      col = Math.abs(cz) < l / 2 - 1 ? "#a2834f" : "#6b4f2f";
    } else if (kind === "lighthouse") {
      col = d < .5 ? (Math.floor((x + z) / 3) % 2 ? "#d0d0d0" : "#a8352a") : d < .95 ? "#7a7a7a" : null;
    } else if (kind === "portal") {
      col = Math.abs(cx) < 3 && Math.abs(cz) < 1.5 ? "#1a1430" : d < .7 && r > .35 ? "#702020" : d < .9 && r > .6 ? "#5a5a5a" : null;
    } else {
      col = x % 6 < 3 ? "#b33" : "#ddd";
      if (z < 2 || z > l - 3) col = "#6b4f2f";
    }
    if (col) px(x, z, col.startsWith("#") ? shade(col, f) : col);
  }
  return c.toDataURL();
}
const WE_DEMO_FILES = [
  ["castle_keep.schem", [64, 41, 64], "castle", 2_480_112, 2, "stone_bricks"], ["medieval_house.schem", [17, 14, 23], "house", 41_270, 26, "oak_planks"],
  ["spawn_hub.schem", [96, 28, 96], "hub", 1_906_455, 74, "smooth_stone"], ["oak_tree_large.schem", [21, 30, 21], "tree", 18_334, 140, "oak_leaves"],
  ["portal_ruin.schematic", [19, 12, 15], "portal", 9_120, 600, "crying_obsidian"], ["market_stall.schem", [9, 7, 11], "stall", 3_410, 1200, "red_wool"],
  ["lighthouse.schem", [15, 46, 15], "lighthouse", 33_870, 3400, "white_concrete"], ["builds/arena.schem", [72, 22, 54], "arena", 812_644, 9100, "sandstone"],
  ["builds/bridge.schem", [57, 16, 9], "bridge", 61_204, 15000, "spruce_planks"],
];
const WE_DEMO_MATS = {
  castle: [["stone_bricks", 61200], ["cobblestone", 22130], ["dark_oak_planks", 8940], ["grass_block", 4096], ["oak_log", 1820], ["glass", 640], ["lantern", 96], ["red_wool", 220]],
  house: [["oak_planks", 1890], ["spruce_planks", 1120], ["bricks", 610], ["cobblestone", 540], ["glass", 88], ["oak_log", 220], ["torch", 12]],
  tree: [["oak_leaves", 4410], ["oak_log", 380], ["vine", 64]],
  hub: [["smooth_stone", 31200], ["quartz_block", 9200], ["grass_block", 18800], ["water", 1800], ["sea_lantern", 220], ["oak_leaves", 2100]],
};
function weDemo(method, path, body) {
  const now = Date.now(), m = 60000;
  if (method === "GET" && path === "overview") {
    return { plugin: "WorldEdit", version: "7.3.10", fawe: false, folder: "plugins/WorldEdit/schematics", maxVolume: 2_000_000, confirmVolume: 100_000, changeLimit: -1,
      me: weDemoMe(), canUndo: true, history: [
        { id: 4, op: "replace", world: "world", min: [104, 62, -356], max: [131, 79, -331], count: 2214, block: "stone_bricks", from: "cobblestone", who: "Hugo", at: now - 4 * m, undone: false },
        { id: 3, op: "paste", world: "world", min: [96, 64, -300], max: [96, 64, -300], count: 4802, schematic: "medieval_house.schem", rotate: 90, who: "Lunaria", at: now - 38 * m, undone: false },
        { id: 2, op: "clear", world: "world", min: [140, 60, -360], max: [160, 90, -340], count: 13_671, block: "air", who: "Hugo", at: now - 95 * m, undone: true, undoneBy: "Hugo" },
        { id: 1, op: "set", world: "world", min: [80, 63, -380], max: [100, 63, -360], count: 441, block: "grass_block", who: "Kryos", at: now - 300 * m, undone: false },
      ] };
  }
  if (method === "GET" && path === "schematics") {
    return WE_DEMO_FILES.map(([name, dims, , size, mins, main]) => ({ name, size, modified: now - mins * m, format: name.endsWith(".schematic") ? "MCEdit Schematic" : "Sponge Schematic Format v3", dims, main }));
  }
  if (method === "GET" && path === "schematic") {
    const f = WE_DEMO_FILES.find((x) => x[0] === body.name); if (!f) throw new Error("missing");
    const [name, dims, kind, size, mins, main] = f, vol = dims[0] * dims[1] * dims[2];
    const mats = WE_DEMO_MATS[kind] || [["oak_planks", 120], ["red_wool", 60], ["white_wool", 60], ["oak_log", 40]];
    return { name, size, modified: now - mins * m, format: name.endsWith(".schematic") ? "MCEdit Schematic" : "Sponge Schematic Format v3", dims, volume: vol,
      offset: [-Math.floor(dims[0] / 2), 0, -Math.floor(dims[2] / 2)], preview: weDemoShot(kind, dims[0], dims[2]),
      solid: mats.reduce((n, x) => n + x[1], 0), kinds: mats.length + 9, blocks: mats, main };
  }
  if (method === "POST" && path === "select") return weDemoSel();
  return undefined;
}
