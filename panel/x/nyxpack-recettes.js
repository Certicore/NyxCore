/* NyxCore — page NyxPack : l'atelier de recettes et le poids du pack.
   Recettes : la vraie table de craft dans le navigateur, on pose les objets, le plugin vérifie avec son propre chargeur
   (recipe/save, dry pour voir le YAML). Poids : une carte où chaque fichier du pack prend la place de son poids (pack/files). */
"use strict";

const NPR = {
  TYPES: ["shaped", "shapeless", "smelting", "blasting", "smoking", "campfire", "stonecutting"],
  ICON: { shaped: "crafting_table", shapeless: "crafting_table", smelting: "furnace", blasting: "blast_furnace", smoking: "smoker", campfire: "campfire", stonecutting: "stonecutter" },
  FIRE: ["smelting", "blasting", "smoking", "campfire"],
  VANILLA: ["stick", "iron_ingot", "gold_ingot", "copper_ingot", "netherite_ingot", "diamond", "emerald", "amethyst_shard", "quartz", "redstone", "lapis_lazuli", "coal", "charcoal", "flint", "string", "leather", "feather", "paper", "book", "bone", "gunpowder", "blaze_powder", "ender_pearl", "nether_star", "slime_ball", "honeycomb", "glass_bottle", "bucket", "water_bucket", "lava_bucket", "wheat", "sugar", "egg", "milk_bucket", "apple", "carrot", "iron_nugget", "gold_nugget", "cobblestone", "stone", "oak_planks", "oak_log", "sand", "gravel", "clay_ball", "brick", "glass", "wool", "iron_block", "gold_block", "diamond_block", "obsidian", "chest", "furnace", "crafting_table", "hopper", "piston", "tnt"],
  TAGS: ["#minecraft:planks", "#minecraft:logs", "#minecraft:wool", "#minecraft:stone_tool_materials", "#minecraft:coals"],
  st: (s) => (s.rec = s.rec || { q: "", type: "", sel: null, draft: null, brush: null, pq: "", from: "custom" }),
  list(s) { return s.recipes || []; },
  shown(s) { const r = NPR.st(s); return NPR.list(s).filter((x) => (!r.type || x.type === r.type) && (!r.q || `${x.id} ${NPR.ref(x.result)}`.toLowerCase().includes(r.q))); },
  /** Le texte d'un objet : { item, amount } ou déjà un texte. */
  ref: (v) => (v && typeof v === "object" ? v.item : v) || "",
  plain: (r) => String(r).replace(/^minecraft:/, ""),
  custom: (s, r) => CUST.list(s).find((it) => it.id === r || it.id === String(r).replace(/^nyxpack:/, "")),
  /** L'image d'un objet : le vrai rendu d'un objet du pack, l'objet du jeu sinon ; un tag porte une étiquette. */
  pic(s, r) {
    if (!r) return "";
    if (String(r).startsWith("#")) return itemIcon("name_tag");
    const it = NPR.custom(s, r);
    if (it && (it.img || it.top)) return `<img class="npr-img" src="${esc(it.img || it.top)}" alt="">`;
    return itemIcon(it ? it.material || "paper" : NPR.plain(r));
  },
  label(s, r) { if (!r) return ""; const it = NPR.custom(s, r); return it ? CUST.plain(it.name) || it.id : NPR.plain(r); },
  /** Une recette du plugin → ce que manipule l'atelier : neuf cases, ou une seule entrée. */
  toDraft(x) {
    const d = { id: x.id, type: x.type, result: NPR.ref(x.result), amount: (x.result && x.result.amount) || 1, grid: Array(9).fill(""), input: "", time: x.time ?? "", exp: x.exp ?? "", group: x.group || "", blasting: !!x.blasting, isNew: false };
    if (x.type === "shaped") (x.pattern || []).forEach((line, y) => [...line].forEach((c, i) => { if (c !== " ") d.grid[y * 3 + i] = x.ingredients[c] || ""; }));
    else if (x.type === "shapeless") (x.ingredients || []).slice(0, 9).forEach((r, i) => { d.grid[i] = r; });
    else d.input = (x.ingredients || [])[0] || "";
    return d;
  },
  fresh: () => ({ id: "", type: "shaped", result: "", amount: 1, grid: Array(9).fill(""), input: "", time: "", exp: "", group: "", blasting: false, isNew: true }),
  /** L'atelier → le corps de recipe/save. */
  body(d, dry) {
    const out = { id: d.id.trim(), type: d.type, result: { item: d.result, amount: Number(d.amount) || 1 }, ...(dry ? { dry: true } : {}), ...(d.isNew ? { new: true } : {}), ...(d.group ? { group: d.group } : {}) };
    if (d.type === "shaped") {
      const letters = new Map(), abc = "ABCDEFGHI", pattern = ["", "", ""];
      d.grid.forEach((r, i) => { if (r && !letters.has(r)) letters.set(r, abc[letters.size]); pattern[Math.floor(i / 3)] += r ? letters.get(r) : " "; });
      out.pattern = pattern; out.ingredients = Object.fromEntries([...letters].map(([r, c]) => [c, r]));
    } else if (d.type === "shapeless") out.ingredients = d.grid.filter(Boolean);
    else out.ingredients = d.input ? [d.input] : [];
    if (NPR.FIRE.includes(d.type)) { if (d.time !== "") out.time = Number(d.time); if (d.exp !== "") out.exp = Number(d.exp); if (d.type === "smelting") out.blasting = !!d.blasting; }
    return out;
  },
  miniIngr(s, x) {
    const refs = x.type === "shaped" ? [...new Set(Object.values(x.ingredients || {}))] : (x.ingredients || []);
    return refs.slice(0, 5).map((r) => `<span title="${esc(NPR.label(s, r))}">${NPR.pic(s, r)}</span>`).join("");
  },
  listHtml(s) {
    const r = NPR.st(s), list = NPR.shown(s);
    if (!list.length) return X.empty(s.q ? "x.noMatch" : "x.nyxpack.rec.none", "crafting_table");
    return `<div class="npr-list">${list.map((x) => `<button class="npr-card ${r.sel === x.id ? "on" : ""} ${x.loaded === false ? "bad" : ""}" data-x-act="recsel" data-x-arg="${esc(x.id)}">
      <span class="npr-res">${NPR.pic(s, NPR.ref(x.result))}${(x.result && x.result.amount > 1) ? `<em>${x.result.amount}</em>` : ""}</span>
      <span class="npr-txt"><b>${esc(NPR.label(s, NPR.ref(x.result)) || x.id)}</b><small>${t(`x.nyxpack.rec.type.${x.type}`)}${x.loaded === false ? ` · ${t("x.nyxpack.rec.notLoaded")}` : ""}</small></span>
      <span class="npr-ingr">${NPR.miniIngr(s, x)}</span></button>`).join("")}</div>`;
  },
  slot(s, zone, i, ref) { return `<button class="mc-slot" data-rec-zone="${zone}" data-rec-i="${i}" title="${esc(NPR.label(s, ref))}">${NPR.pic(s, ref)}</button>`; },
  /** La vraie interface du jeu : établi, four ou tailleur de pierre. */
  benchHtml(s, d) {
    const craft = ["shaped", "shapeless"].includes(d.type), fire = NPR.FIRE.includes(d.type);
    const out = `<div class="mc-out">${NPR.slot(s, "result", 0, d.result)}${d.result ? `<input class="mc-amount" data-x-input="recamount" type="number" min="1" max="64" value="${esc(d.amount)}">` : ""}</div>`;
    return `<div class="mc-gui"><span class="mc-title">${t(`x.nyxpack.rec.bench.${craft ? "craft" : fire ? "fire" : "cut"}`)}</span>
      <div class="mc-row">${craft ? `<div class="mc-grid">${d.grid.map((r, i) => NPR.slot(s, "grid", i, r)).join("")}</div>` : `<div class="mc-in">${NPR.slot(s, "input", 0, d.input)}${fire ? `<i class="mc-flame"></i><span class="mc-fuel">${itemIcon("coal")}</span>` : ""}</div>`}
      <i class="mc-arrow"></i>${out}</div></div>`;
  },
  pickerHtml(s) {
    const r = NPR.st(s), q = r.pq;
    const refs = r.from === "custom" ? CUST.list(s).map((it) => it.id) : [...NPR.VANILLA.map((x) => `minecraft:${x}`), ...NPR.TAGS];
    const list = refs.filter((x) => !q || `${x} ${NPR.label(s, x)}`.toLowerCase().includes(q)).slice(0, 180);
    return list.length ? `<div class="npr-pick">${list.map((x) => `<button class="npr-p ${r.brush === x ? "on" : ""}" data-x-act="recbrush" data-x-arg="${esc(x)}" draggable="true" data-rec-drag="${esc(x)}" title="${esc(NPR.label(s, x))}">${NPR.pic(s, x)}</button>`).join("")}</div>` : X.empty("x.noMatch", "spyglass");
  },
  editorHtml(s) {
    const r = NPR.st(s), d = r.draft;
    if (!d) return `<aside class="card npr-idle">${itemIcon("crafting_table", "xl")}<b>${t("x.nyxpack.rec.idleT")}</b><p>${t("x.nyxpack.rec.idle")}</p>${X.btn(t("x.nyxpack.rec.new"), "recnew", { kind: "primary", icon: "crafting_table" })}</aside>`;
    const fire = NPR.FIRE.includes(d.type);
    return `<aside class="npr-edit">
      <div class="npr-types">${NPR.TYPES.map((k) => `<button class="npr-t ${d.type === k ? "on" : ""}" data-x-act="rectype" data-x-arg="${k}">${itemIcon(NPR.ICON[k])}<span>${t(`x.nyxpack.rec.type.${k}`)}</span></button>`).join("")}</div>
      <div id="npr-bench">${NPR.benchHtml(s, d)}</div>
      <p class="npr-how">${t("x.nyxpack.rec.how")}</p>
      <div class="npr-fields">
        <label>${t("x.nyxpack.rec.id")}<input class="input mono" data-x-input="recid" value="${esc(d.id)}" ${d.isNew ? "" : "readonly"} placeholder="ruby_sword"></label>
        ${fire ? `<label>${t("x.nyxpack.rec.time")}<input class="input" type="number" min="0" step=".5" data-x-input="rectime" value="${esc(d.time)}" placeholder="10"></label><label>${t("x.nyxpack.rec.exp")}<input class="input" type="number" min="0" step=".1" data-x-input="recexp" value="${esc(d.exp)}" placeholder="0.7"></label>` : `<label>${t("x.nyxpack.rec.group")}<input class="input mono" data-x-input="recgroup" value="${esc(d.group)}"></label>`}
        ${d.type === "smelting" ? `<label class="npr-check"><input type="checkbox" data-x-input="recblast" ${d.blasting ? "checked" : ""}>${t("x.nyxpack.rec.blasting")}</label>` : ""}
      </div>
      <div class="npr-save">${d.isNew ? "" : X.btn(t("x.delete"), "recdel", { kind: "danger", icon: "tnt" })}${X.btn(t("x.nyxpack.rec.yaml"), "recdry", { icon: "writable_book" })}${X.btn(t(d.isNew ? "x.nyxpack.rec.create" : "x.save"), "recsave", { kind: "primary", icon: "crafting_table" })}</div>
    </aside>`;
  },
  tab(s) {
    const r = NPR.st(s), tally = {};
    NPR.list(s).forEach((x) => { tally[x.type] = (tally[x.type] || 0) + 1; });
    return `<div class="npr">
      <div class="npr-left">
        ${X.card(`${t("x.nyxpack.tab.recipes")} <span class="cust-count">${fmtNum(NPR.list(s).length)}</span>`, `<div class="np-fams"><button class="np-fam ${r.type ? "" : "on"}" data-x-act="recfilter" data-x-arg="">${t("x.all")}</button>${NPR.TYPES.filter((k) => tally[k]).map((k) => `<button class="np-fam ${r.type === k ? "on" : ""}" data-x-act="recfilter" data-x-arg="${k}">${itemIcon(NPR.ICON[k])}${t(`x.nyxpack.rec.type.${k}`)}<em>${fmtNum(tally[k])}</em></button>`).join("")}</div><div id="npr-list">${NPR.listHtml(s)}</div>`,
          { icon: "crafting_table", tools: `${X.search("recsearch", r.q, t("x.cust.search"))}${X.btn(t("x.nyxpack.rec.new"), "recnew", { kind: "primary", icon: "crafting_table" })}` })}
      </div>
      <div class="npr-right">
        ${NPR.editorHtml(s)}
        ${r.draft ? X.card(t("x.nyxpack.rec.pickT"), `<div class="npr-pickbar"><span class="atl-seg"><button class="${r.from === "custom" ? "on" : ""}" data-x-act="recfrom" data-x-arg="custom">${t("x.nyxpack.rec.fromPack")}</button><button class="${r.from === "game" ? "on" : ""}" data-x-act="recfrom" data-x-arg="game">${t("x.nyxpack.rec.fromGame")}</button></span>${X.search("recpick", r.pq, t("x.cust.search"))}</div><div id="npr-picker">${NPR.pickerHtml(s)}</div>`, { icon: "chest_minecart" }) : ""}
      </div></div>`;
  },
  refreshBench(s) { const b = document.getElementById("npr-bench"), r = NPR.st(s); if (b && r.draft) b.innerHTML = NPR.benchHtml(s, r.draft); },
  put(s, zone, i, ref) {
    const d = NPR.st(s).draft; if (!d) return;
    if (zone === "grid") d.grid[i] = d.grid[i] === ref ? "" : ref;
    else if (zone === "input") d.input = d.input === ref ? "" : ref;
    else { d.result = d.result === ref ? "" : ref.startsWith("#") ? d.result : ref; if (!d.id && d.isNew && d.result) d.id = `${NPR.plain(d.result).replace(/[^a-z0-9_]/g, "_")}_recipe`; }
    NPR.refreshBench(s);
    const id = document.querySelector('[data-x-input="recid"]'); if (id && d.isNew) id.value = d.id;
  },
  async save(s, dry) {
    const r = NPR.st(s), d = r.draft;
    if (!d.id.trim()) { toast(t("x.nyxpack.err.name"), true); return; }
    const out = await X.post("nyxpack", "recipe/save", NPR.body(d, dry));
    if (dry) { await X.dialog({ title: esc(d.id), icon: "writable_book", ok: t("x.mod.close"), wide: true, body: `<pre class="nb-yaml">${esc((out && out.yaml) || "")}</pre>` }); return; }
    toast(t(out && out.created ? "x.nyxpack.rec.created" : "x.nyxpack.rec.saved", { id: d.id }));
    s.recipes = await X.get("nyxpack", "recipes");
    r.sel = d.id; const x = NPR.list(s).find((y) => y.id === d.id); r.draft = x ? NPR.toDraft(x) : d; X.render();
    if (api.mode === "live") setTimeout(async () => { try { s.recipes = await X.get("nyxpack", "recipes"); if (X.cur().tab === "recipes") { const b = document.getElementById("npr-list"); if (b) b.innerHTML = NPR.listHtml(s); } } catch { /* plus tard */ } }, 2500); // le pack se reconstruit 1,5 s après
  },
  actions: {
    recsel: (el, s) => { const r = NPR.st(s), x = NPR.list(s).find((y) => y.id === el.dataset.xArg); if (!x) return; r.sel = x.id; r.draft = NPR.toDraft(x); X.render(); },
    recnew: (el, s) => { const r = NPR.st(s); r.sel = null; r.draft = NPR.fresh(); X.render(); },
    recfilter: (el, s) => { NPR.st(s).type = el.dataset.xArg; X.render(); },
    rectype: (el, s) => { const d = NPR.st(s).draft; if (d) { d.type = el.dataset.xArg; X.render(); } },
    recbrush: (el, s) => { const r = NPR.st(s); r.brush = r.brush === el.dataset.xArg ? null : el.dataset.xArg; document.querySelectorAll(".npr-p").forEach((b) => b.classList.toggle("on", b.dataset.xArg === r.brush)); },
    recfrom: (el, s) => { NPR.st(s).from = el.dataset.xArg; X.render(); },
    recsave: (el, s) => NPR.save(s, false),
    recdel: async (el, s) => {
      const r = NPR.st(s), id = r.draft.id;
      if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(id) }), text: t("x.nyxpack.x.deleteTrash") })) return;
      await X.post("nyxpack", `delete/${encodeURIComponent(id)}`, { folder: "recipes" });
      r.draft = null; r.sel = null; s.recipes = await X.get("nyxpack", "recipes"); toast(t("x.nyxpack.rec.deleted", { id })); X.render();
    },
    recdry: (el, s) => NPR.save(s, true),
  },
  inputs: {
    recsearch: (v, el, s) => { NPR.st(s).q = v.trim().toLowerCase(); const b = document.getElementById("npr-list"); if (b) b.innerHTML = NPR.listHtml(s); },
    recpick: (v, el, s) => { NPR.st(s).pq = v.trim().toLowerCase(); const b = document.getElementById("npr-picker"); if (b) b.innerHTML = NPR.pickerHtml(s); },
    recid: (v, el, s) => { NPR.st(s).draft.id = v.replace(/[^a-z0-9_]/g, "_"); },
    recamount: (v, el, s) => { NPR.st(s).draft.amount = Math.max(1, Math.min(64, Number(v) || 1)); },
    rectime: (v, el, s) => { NPR.st(s).draft.time = v; },
    recexp: (v, el, s) => { NPR.st(s).draft.exp = v; },
    recgroup: (v, el, s) => { NPR.st(s).draft.group = v.trim(); },
    recblast: (v, el, s) => { NPR.st(s).draft.blasting = el.checked; },
  },

  /* ---------- poids du pack ---------- */
  CAT: [["textures", "#e48ef0", /\/textures\//], ["models", "#67e8f9", /\/(models|items|blockstates)\//], ["sounds", "#f5c74b", /\/sounds?(\/|\.json)/], ["fonts", "#54d35c", /\/font\//], ["other", "#a8a4ad", /./]],
  catOf: (p) => NPR.CAT.find((c) => c[2].test(p)),
  /** Répartit les rectangles au plus près du carré (treemap « squarified »). */
  squarify(items, x, y, w, h, out = []) {
    if (!items.length) return out;
    const total = items.reduce((n, i) => n + i.area, 0);
    if (items.length === 1 || w <= 0 || h <= 0) { items.forEach((i) => out.push({ ...i, x, y, w, h })); return out; }
    const side = Math.min(w, h); let row = [], sum = 0, best = Infinity, k = 0;
    for (; k < items.length; k++) {
      const a = items[k].area, s2 = sum + a, c = s2 / side, big = Math.max(...row.map((i) => i.area), a), small = Math.min(...row.map((i) => i.area), a), worst = Math.max((big / c) / c, c / (small / c));
      if (worst > best) break;
      best = worst; row.push(items[k]); sum = s2;
    }
    const thick = (sum / total) * (w >= h ? w : h); let pos = 0;
    row.forEach((i) => { const len = (i.area / sum) * side; if (w >= h) out.push({ ...i, x, y: y + pos, w: thick, h: len }); else out.push({ ...i, x: x + pos, y, w: len, h: thick }); pos += len; });
    return w >= h ? NPR.squarify(items.slice(k), x + thick, y, w - thick, h, out) : NPR.squarify(items.slice(k), x, y + thick, w, h - thick, out);
  },
  weightTab(s) {
    const d = s.packFiles;
    if (!d || !(d.files || []).length) return X.card(t("x.nyxpack.tab.weight"), X.empty("x.nyxpack.w.none", "bundle"), { icon: "bundle" });
    const files = d.files, total = d.total || files.reduce((n, f) => n + f.size, 0);
    const by = NPR.CAT.map(([id, col]) => ({ id, col, size: 0, n: 0 }));
    files.forEach((f) => { const b = by[NPR.CAT.indexOf(NPR.catOf(f.path))]; b.size += f.size; b.n++; });
    // les 300 plus lourds un par un ; les petits, regroupés par dossier pour rester lisibles
    const folders = new Map();
    files.slice(300).forEach((f) => { const dir = f.path.split("/").slice(0, -1).join("/") + "/", b = folders.get(dir) || { path: dir, size: 0, n: 0 }; b.size += f.size; b.n++; folders.set(dir, b); });
    const blocks = [...files.slice(0, 300), ...folders.values()].sort((a, c) => c.size - a.size), W = 100, H = 100, sum = blocks.reduce((n, f) => n + f.size, 0) || 1;
    const rects = NPR.squarify(blocks.map((f) => ({ f, area: (f.size / sum) * W * H })), 0, 0, W, H);
    const short = (p) => p.split("/").pop();
    return `<div class="npw">
      <div class="npw-tiles">${[["bundle", CUST.bytes(total), t("x.nyxpack.w.zip")], ["painting", CUST.bytes(by[0].size), t("x.nyxpack.w.k.textures")], ["paper", fmtNum(files.length), t("x.nyxpack.w.files")], ["spyglass", short(files[0].path), t("x.nyxpack.w.heaviest")]].map(([ic, v, l]) => `<div class="nm-tile">${itemIcon(ic)}<div><b>${esc(v)}</b><small>${l}</small></div></div>`).join("")}</div>
      ${X.card(t("x.nyxpack.w.map"), `<div class="npw-map" id="npw-map">${rects.map((r) => { const col = NPR.catOf(r.f.path)[1]; return `<i style="left:${r.x}%;top:${r.y}%;width:${r.w}%;height:${r.h}%;--c:${col}" data-w-path="${esc(r.f.n ? t("x.nyxpack.w.rest", { n: r.f.n, dir: r.f.path }) : r.f.path)}" data-w-size="${r.f.size}">${r.w * r.h > 90 ? `<span>${esc(r.f.n ? r.f.path.split("/").filter(Boolean).pop() : short(r.f.path))}<em>${CUST.bytes(r.f.size)}</em></span>` : ""}</i>`; }).join("")}</div><div class="npw-tip" id="npw-tip">${t("x.nyxpack.w.hover")}</div>`, { icon: "bundle", cls: "npw-mapcard", tools: `${X.btn(t("x.nyxpack.w.send"), "resendall", { kind: "primary", icon: "ender_pearl" })}` })}
      <div class="npw-row">
        ${X.card(t("x.nyxpack.w.kinds"), `<div class="nm-costs">${by.filter((b) => b.n).sort((a, b) => b.size - a.size).map((b) => `<div class="npw-kind"><i style="background:${b.col}"></i><span>${t(`x.nyxpack.w.k.${b.id}`)} <small>${fmtNum(b.n)}</small></span><u><i style="width:${(b.size / total) * 100}%;background:${b.col}"></i></u><b>${CUST.bytes(b.size)}</b></div>`).join("")}</div>`, { icon: "paper" })}
        ${X.card(t("x.nyxpack.w.top"), `<div class="npw-top">${files.slice(0, 10).map((f) => `<div><i style="background:${NPR.catOf(f.path)[1]}"></i><code title="${esc(f.path)}">${esc(f.path.replace(/^assets\//, ""))}</code><b>${CUST.bytes(f.size)}</b></div>`).join("")}</div>`, { icon: "spyglass" })}
      </div></div>`;
  },
};

/* poser un objet : pinceau + clic, ou glisser depuis la réserve ; clic droit pour vider une case */
document.addEventListener("click", (e) => {
  const c = e.target.closest && e.target.closest("[data-rec-zone]"); if (!c) return;
  const s = X.st.nyxpack, r = NPR.st(s), d = r.draft; if (!d) return;
  const zone = c.dataset.recZone, i = Number(c.dataset.recI), cur = zone === "grid" ? d.grid[i] : zone === "input" ? d.input : d.result;
  if (r.brush) NPR.put(s, zone, i, r.brush); else if (cur) NPR.put(s, zone, i, cur);
});
document.addEventListener("contextmenu", (e) => {
  const c = e.target.closest && e.target.closest("[data-rec-zone]"); if (!c) return;
  e.preventDefault();
  const s = X.st.nyxpack, d = NPR.st(s).draft; if (!d) return;
  const zone = c.dataset.recZone, i = Number(c.dataset.recI), cur = zone === "grid" ? d.grid[i] : zone === "input" ? d.input : d.result;
  if (cur) NPR.put(s, zone, i, cur);
});
document.addEventListener("dragstart", (e) => { const b = e.target.closest && e.target.closest("[data-rec-drag]"); if (b) e.dataTransfer.setData("text/plain", b.dataset.recDrag); });
document.addEventListener("dragover", (e) => { if (e.target.closest && e.target.closest("[data-rec-zone]")) e.preventDefault(); });
document.addEventListener("drop", (e) => {
  const c = e.target.closest && e.target.closest("[data-rec-zone]"); if (!c) return;
  e.preventDefault();
  const ref = e.dataTransfer.getData("text/plain"); if (ref) NPR.put(X.st.nyxpack, c.dataset.recZone, Number(c.dataset.recI), ref);
});
document.addEventListener("mouseover", (e) => {
  const b = e.target.closest && e.target.closest("[data-w-path]"), tip = document.getElementById("npw-tip"); if (!b || !tip) return;
  tip.innerHTML = `<code>${esc(b.dataset.wPath)}</code><b>${CUST.bytes(Number(b.dataset.wSize))}</b>`;
});
