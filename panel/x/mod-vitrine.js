/* NyxCore — les onglets des modules au niveau de la Vitrine : un projecteur
   sur l'élément choisi (l'objet ou le modèle en grand, son infobulle du jeu, ses chiffres, ses actions) et une galerie de cartes.
   PV = les pièces communes ; NPV = NyxPack ; NMV = NyxModels ; NBV = NyxMobs. */
"use strict";

const PV = {
  card({ act = "select", arg = "", on, art, name, sub = "", badge = "", c = "", cls = "" }) {
    return `<button class="pv-card ${cls} ${on ? "on" : ""}" data-x-act="${act}" data-x-arg="${esc(arg)}" title="${esc(arg)}" ${c ? `style="--pc:${c}"` : ""}><span class="pv-art">${art}</span><b>${name}</b>${sub ? `<small>${sub}</small>` : ""}${badge ? `<em>${badge}</em>` : ""}</button>`;
  },
  plate: (icon, value, label, cls = "") => `<div class="pv-plate ${cls}">${itemIcon(icon)}<div><b>${value}</b><small>${label}</small></div></div>`,
  spot({ c = "var(--dg-ether)", art, title, sub = "", tags = "", plates = [], body = "", actions = "", cls = "" }) {
    return `<section class="pv-spot ${cls}" style="--pc:${c}"><div class="pv-stage">${art}</div><div class="pv-info"><h2 class="pv-title">${title}</h2>${sub ? `<div class="pv-sub">${sub}</div>` : ""}${tags ? `<div class="x-tags">${tags}</div>` : ""}${plates.length ? `<div class="pv-plates">${plates.join("")}</div>` : ""}${body}${actions ? `<div class="pv-acts">${actions}</div>` : ""}</div></section>`;
  },
  empty: (icon, title, text = "") => `<div class="pv-empty"><span>${itemIcon(icon)}</span><b>${title}</b>${text ? `<p>${text}</p>` : ""}</div>`,
  chip: (act, arg, on, label, n, swatch = "") => `<button class="np-fam ${on ? "on" : ""}" data-x-act="${act}" data-x-arg="${esc(arg)}">${swatch}${label}${n != null ? `<em>${fmtNum(n)}</em>` : ""}</button>`,
  /** Un modèle de meuble (JSON de Minecraft) qui tourne dans le projecteur ; une seule vue à la fois. */
  async mesh(host, build) {
    if (!host) return;
    const T = await ATL.three(), job = (PV.job = (PV.job || 0) + 1), obj = await build(T);
    if (!obj || job !== PV.job || !host.isConnected) return;
    if (!PV.r) { PV.r = new T.WebGLRenderer({ antialias: true, alpha: true }); PV.r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); PV.r.outputColorSpace = T.SRGBColorSpace; }
    const scene = new T.Scene(), pivot = new T.Group(); scene.add(new T.HemisphereLight(0xeee6ff, 0x2a2232, 1.7));
    const sun = new T.DirectionalLight(0xfff2e0, 2.2); sun.position.set(-30, 60, 40); scene.add(sun);
    const box = new T.Box3().setFromObject(obj), c = box.getCenter(new T.Vector3()), sz = box.getSize(new T.Vector3());
    obj.position.sub(c); pivot.add(obj); pivot.rotation.x = .38; scene.add(pivot);
    const b = host.getBoundingClientRect(), cam = new T.PerspectiveCamera(30, b.width / b.height, .5, 4000), d = (Math.max(sz.x, sz.y, sz.z) * .72 + 4) / Math.tan(Math.PI / 12);
    cam.position.set(0, 0, d); PV.r.setSize(b.width, b.height, false); host.appendChild(PV.r.domElement);
    const tick = () => { if (job !== PV.job || !PV.r.domElement.isConnected) return; pivot.rotation.y += .012; PV.r.render(scene, cam); requestAnimationFrame(tick); };
    tick();
  },
};

/* ------------------------------------------------------------------- NyxPack */
const NPV = {
  key: (tab) => (tab === "blocks" ? "selB" : "selI"),
  all(s, tab) { return CUST.list(s).filter((it) => (tab === "blocks" ? CUST.placed(it) : !CUST.placed(it))); },
  kindLabel: (it) => t(`x.cust.kind.${it.kind}`),
  art(it) {
    if (["block", "ore"].includes(it.kind) && it.top) return NPW.showHtml(null, it).split('<b class="np-show-name">')[0];
    if (it.kind === "furniture" && it.modelKey) return `<div class="pv-mesh" id="pv-mesh">${it.img ? `<img class="pv-big" src="${esc(it.img)}" alt="">` : ""}</div>`;
    return it.img ? `<img class="pv-big flat" src="${esc(it.img)}" alt="">` : `<span class="pv-big-ic">${itemIcon(it.material || "paper", "xl")}</span>`;
  },
  grid(id, s, tab) {
    const list = CUST.shown(id, s, tab), on = s[NPV.key(tab)];
    if (!list.length) return PV.empty("barrier", t(s.q ? "x.noMatch" : tab === "blocks" ? "x.cust.noBlocks" : "x.cust.none"));
    return `<div class="pv-gal">${list.map((it) => PV.card({ arg: it.id, on: it.id === on, art: it.img ? `<img src="${esc(it.img)}" alt="">` : itemIcon(it.material || "paper"), name: esc(CUST.plain(it.name) || it.id), sub: NPV.kindLabel(it), badge: it.source ? esc(it.source) : "" })).join("")}</div>`;
  },
  tab(id, s, tab) {
    if (s.data && s.data.loaded === false) return X.card(null, PV.empty("clock_00", t("x.cust.loading")));
    const all = NPV.all(s, tab), k = NPV.key(tab);
    if (!all.length) return X.card(null, `${PV.empty(tab === "blocks" ? "bricks" : "chest_minecart", t(tab === "blocks" ? "x.cust.noBlocks" : "x.cust.none"))}<div class="pv-center">${X.btn(t("x.cust.new"), "create", { kind: "primary", icon: "smithing_table" })}</div>`);
    if (!CUST.sel(s, tab)) s[k] = (CUST.shown(id, s, tab)[0] || all[0]).id;
    const it = CUST.sel(s, tab), groups = {}, cur = tab === "blocks" ? s.catB : s.cat;
    all.forEach((x) => { const g = CUST.group(id, x); groups[g] = (groups[g] || 0) + 1; });
    const stats = CUST.statsOf(it).slice(0, 6).map(([l, v, ic]) => `<div class="pv-plate">${ic ? itemIcon(ic) : ""}<div><b>${v}</b><small>${l}</small></div></div>`);
    const kinds = tab === "blocks" ? [["", t("x.all")], ["block", t("x.cust.kind.block")], ["furniture", t("x.cust.kind.furniture")]].map(([v, l]) => PV.chip("kind", v, (s.kindB || "") === v, l)).join("") : "";
    return `${PV.spot({ c: CUST.rarity(id, it) || "var(--dg-ether)", art: NPV.art(it), title: CUST.mc(it.name, "#ffffff", CUST.glyphMap(s)) || esc(it.id),
      sub: `<button class="cust-id" data-x-act="copy" data-x-arg="${esc(it.id)}">${esc(it.id)}</button>`,
      tags: [X.tag(NPV.kindLabel(it), "ether"), it.source ? X.tag(esc(it.source), "gold") : "", ...(it.mechanics || []).slice(0, 4).map((m) => X.tag(esc(m), "green"))].join(""), plates: stats,
      body: (it.lore || []).length ? `<div class="cust-sec">${CUST.tip(s, it.name, it.lore)}</div>` : "", actions: CUST.actionsOf(id, s, it) })}
      <div class="pv-bar"><div class="np-fams">${PV.chip("cat", "", !cur, t("x.all"), all.length)}${Object.entries(groups).sort((a, b) => b[1] - a[1]).map(([g, n]) => PV.chip("cat", g, cur === g, esc(g || "—"), n)).join("")}${kinds}</div><div class="cust-tools">${X.search("search", s.q, t("x.cust.search"))}${X.btn(t("x.cust.new"), "create", { kind: "primary", icon: "smithing_table" })}</div></div>
      <section class="card x-card pv-galcard"><div class="x-card-b" data-x-part="cust-grid">${NPV.grid(id, s, tab)}</div></section>`;
  },
  after(id, s, tab) {
    const it = CUST.sel(s, tab), host = document.getElementById("pv-mesh");
    if (!it || !host || it.kind !== "furniture" || !it.modelKey) return;
    PV.mesh(host, async (T) => {
      const d = await X.get("nyxpack", "model", { key: it.modelKey });
      const a = { ...ATL.fresh(), model: "custom", src: "pack", modelKey: it.modelKey, data: d };
      for (const [k, , , path] of ATL.slots(a)) { const img = (d.textures || {})[k] || ATL.vanillaTex(path); if (img) a.tex[k] = { key: path, img, name: path, w: 0, h: 0 }; }
      const obj = await ATL.build(T, a); if (obj) { const old = host.querySelector("img"); if (old) old.remove(); }
      return obj;
    }).catch(() => {});
  },
  /** Le texte du chat : les codes (:coin:, <glyph:coin>) deviennent le vrai glyphe, comme en jeu. */
  chatLine(s, txt) {
    let out = txt;
    for (const g of s.glyphs || []) for (const c of g.codes || []) if (!c.startsWith("<glyph:")) out = out.split(c).join(`<glyph:${g.id}>`);
    return `<span class="pv-chatwho">&lt;${esc(NPX.who() || "Steve")}&gt;</span> ${CUST.mc(out, "#ffffff", CUST.glyphMap(s))}`;
  },
  chatPreview(s) {
    const txt = s.chatT ?? ":coin: Welcome to the server!";
    return `<section class="pv-chat"><header>${itemIcon("name_tag")}<b>${t("x.pv.chatTitle")}</b></header><div class="pv-chatline" id="pv-chatline">${NPV.chatLine(s, txt)}</div><div class="pv-chatbar"><input class="input mono" data-x-input="chatT" value="${esc(txt)}" spellcheck="false">${X.btn(t("x.nyxpack.x.show"), "npxshowt", { kind: "primary", icon: "name_tag" })}</div></section>`;
  },
  glyphTab(id, s) {
    if (!(s.glyphs || []).length) return `<div class="me-top"><span></span><div class="cust-tools">${NPX.glyphTools()}</div></div>${X.card(null, PV.empty("painting", t("x.cust.noGlyphs")))}`;
    return `${NPV.chatPreview(s)}<div class="pv-glyphs">${CUST.glyphTab(id, s)}</div>`;
  },
  packTab(id, s) {
    const p = s.pack || {}, cfg = CUST.cfg[id], counts = p.counts || {}, ICON = { textures: "painting", models: "armor_stand", items: "item_frame", sounds: "note_block", fonts: "oak_sign", lang: "book", shaders: "glass", other: "paper" };
    const art = p.icon ? `<img class="pv-big" src="${esc(p.icon)}" alt="">` : `<span class="pv-big-ic">${itemIcon("bundle", "xl")}</span>`;
    const host = typeof p.host === "string" ? p.host : (p.host && p.host.type) || "—";
    return `${PV.spot({ c: cfg.color || "var(--dg-ether)", art, title: esc((p.file || "pack.zip").split("/").pop()), sub: p.description ? CUST.mc(p.description, "#d8d2e0") : "",
      tags: `${p.exists ? X.tag(t("x.cust.pack.ready"), "green") : X.tag(t("x.cust.pack.missing"), "red")}${p.format ? X.tag(`format ${esc(String(p.format))}`) : ""}${X.tag(esc(host), "blue")}`,
      plates: [PV.plate("bundle", p.size != null ? CUST.bytes(p.size) : "—", t("x.cust.pack.size")), PV.plate("clock_00", p.modified ? ago(p.modified) : "—", t("x.cust.pack.date")), PV.plate("painting", fmtNum(p.sourceTextures || 0), t("x.cust.kpi.textures")), PV.plate("armor_stand", fmtNum(p.sourceModels || 0), t("x.cust.pack.c.models")), PV.plate("totem_of_undying", fmtNum(p.online || 0), t("x.nyxpack.tab.players"))],
      actions: `${X.btn(t("x.cust.pack.send", { n: p.online || 0 }), "send", { kind: "primary", icon: "ender_pearl", disabled: !p.sendable || !p.online, title: p.sendable ? "" : t("x.cust.pack.noSend") })}${X.btn(t("x.cust.pack.regen"), "regen", { icon: "anvil" })}${X.btn(t("x.cust.pack.reload"), "reload", { icon: "repeater" })}<a class="btn" href="${X.href(id, "weight")}">${itemIcon("spyglass")}${t("x.nyxpack.tab.weight")}</a>` })}
      <div class="pv-tiles">${Object.keys(ICON).filter((k) => counts[k]).map((k) => `<div class="pv-tile">${itemIcon(ICON[k])}<b>${fmtNum(counts[k])}</b><small>${t(`x.cust.pack.c.${k}`)}</small></div>`).join("")}</div>`;
  },
  playersTab(s) {
    const list = s.players || [], tally = {};
    NP.STATES.forEach(([k]) => { tally[k] = 0; });
    list.forEach((p) => { tally[p.state] = (tally[p.state] || 0) + 1; });
    const ICON = { loaded: "emerald", downloading: "clock_00", declined: "barrier", failed: "tnt", none: "gray_dye" };
    return `<div class="pv-bar"><div class="pv-states">${NP.STATES.map(([k, c]) => `<div class="pv-state" style="--pc:${c}">${itemIcon(ICON[k])}<b>${fmtNum(tally[k])}</b><small>${t(`x.nyxpack.st.${k}`)}</small></div>`).join("")}</div>${list.length ? X.btn(t("x.nyxpack.resendAll", { n: list.length }), "resendall", { kind: "primary", icon: "ender_pearl" }) : ""}</div>
      ${list.length ? `<div class="pv-players">${list.map((p) => `<article class="pv-player" style="--pc:${NP.stateCol(p.state)}">${head(p.name, "pv-head")}<b>${esc(p.name)}</b><span class="pv-pill">${t(`x.nyxpack.st.${p.state}`)}</span><small>${p.at ? t("x.nyxpack.sentAt", { ago: ago(p.at) }) : "&nbsp;"}</small>${X.btn(t("x.nyxpack.resend"), "resend", { arg: p.name, icon: "ender_pearl" })}</article>`).join("")}</div>` : X.card(null, PV.empty("totem_of_undying", t("x.nyxpack.noPlayers")))}`;
  },
  actions: { npxshowt: (el, s) => NPX.show(s.chatT ?? ":coin: Welcome to the server!") },
  inputs: { chatT: (v, el, s) => { s.chatT = v; const b = document.getElementById("pv-chatline"); if (b) b.innerHTML = NPV.chatLine(s, v); } },
};

/* ------------------------------------------------------------------ NyxModels */
const NMV = {
  shots: new Map(), queue: [], busy: false,
  /** Une vignette 3D par modèle, l'une après l'autre ; un fichier GeckoLib garde son icône. */
  ask(page, id) { if (!NMV.shots.has(`${page}|${id}`)) { NMV.shots.set(`${page}|${id}`, null); NMV.queue.push([page, id]); NMV.run(); } },
  async run() {
    if (NMV.busy) return; NMV.busy = true;
    while (NMV.queue.length) {
      const [page, id] = NMV.queue.shift();
      try { const url = await X.modelThumb(page, id); if (url) { NMV.shots.set(`${page}|${id}`, url); document.querySelectorAll(`[data-thumb="${CSS.escape(id)}"]`).forEach((b) => { b.innerHTML = `<img src="${url}" alt="">`; }); } } catch { /* il garde son icône */ }
      await new Promise((r) => setTimeout(r, 30));
    }
    NMV.busy = false;
  },
  thumb(page, id, fallback) { const u = NMV.shots.get(`${page}|${id}`); return `<span class="pv-thumb" data-thumb="${esc(id)}">${u ? `<img src="${u}" alt="">` : fallback}</span>`; },
  gecko: (m) => !!m && m.source === "geckolib",
  noPreview: (icon) => `<div class="pv-nog"><span class="pv-big-ic">${itemIcon(icon, "xl")}</span><p>${t("x.pv.geckoNote")}</p></div>`,
  grid(s) {
    const list = NM.shown(s);
    return list.length ? `<div class="pv-gal big">${list.map((m) => PV.card({ arg: m.id, on: s.sel === m.id, c: NM.col(m), art: NMV.thumb(NM.id, m.id, itemIcon(meIcon(m.id))), name: esc(m.id), sub: t("x.nyxmodels.animsN", { n: (m.animations || []).length }), badge: m.displays ? `${fmtNum(m.displays)} ▣` : "" })).join("")}</div>` : PV.empty("armor_stand", t(s.q ? "x.noMatch" : "x.nyxmodels.noModels"), t("x.nyxmodels.x.drop"));
  },
  modelsTab(s) {
    if (!NM.list(s).length) return `${NM.problems(s)}${NMX.dropHtml()}${X.card(null, PV.empty("armor_stand", t("x.nyxmodels.noModels"), t("x.nyxmodels.x.drop")))}`;
    if (!NM.sel(s)) s.sel = NM.list(s)[0].id;
    const m = NM.sel(s), hasBars = (s.bars || []).length > 0, alive = (s.instances || []).filter((i) => i.model === m.id).length;
    return `${NM.problems(s)}${PV.spot({ c: NM.col(m), art: NMV.gecko(m) ? NMV.noPreview(meIcon(m.id)) : X.model3d("nm", { height: 430 }), title: esc(m.id), sub: m.source ? esc(m.source) : "", tags: `${X.tag(t("x.m3.real"))}${m.healthbar ? X.tag(NM.barName(s, m.healthbar), "gold") : ""}${alive ? X.tag(`${alive} ${t("x.nyxmodels.kpi.world")}`, "green") : ""}`,
      plates: [PV.plate("bone", fmtNum(m.bones || 0), t("x.nyxmodels.bones")), PV.plate("brick", fmtNum(m.cubes || 0), t("x.nyxmodels.cubes")), PV.plate("item_frame", fmtNum(m.displays || 0), t("x.nyxmodels.displays")), PV.plate("goat_horn", fmtNum((m.animations || []).length), t("x.nyxmodels.anims")), PV.plate("spyglass", String(m.size ?? 1), t("x.nyxmodels.size")), PV.plate("lead", m.hitbox ? `${m.hitbox[0]} × ${m.hitbox[1]}` : "—", t("x.nyxmodels.hitbox"))],
      actions: `${X.btn(t("x.nyxmodels.spawn"), "spawn", { kind: "primary", icon: "ender_eye" })}${X.btn(t("x.nyxmodels.attach"), "attach", { icon: "saddle" })}${X.btn(t("x.nyxmodels.fit"), "fit", { icon: "smithing_table" })}${hasBars ? X.btn(t("x.nyxmodels.setBar"), "setbar", { icon: "red_dye" }) : ""}${NMV.gecko(m) ? "" : `<a class="btn" href="${X.href(NM.id, "studio")}">${itemIcon("goat_horn")}${t("x.nyxmodels.tab.studio")}</a>`}` })}
      <div class="pv-bar">${NMX.dropHtml()}<div class="cust-tools">${X.search("search", s.q, t("x.nyxmodels.search"))}${X.btn(t("x.nyxmodels.reload"), "reload", { kind: "ghost", icon: "recovery_compass" })}</div></div>
      <section class="card x-card pv-galcard"><div class="x-card-b" data-x-part="nm-grid">${NMV.grid(s)}</div></section>`;
  },
  after(s) { NM.list(s).forEach((m) => { if (!NMV.gecko(m)) NMV.ask(NM.id, m.id); }); if (!NMV.gecko(NM.sel(s))) NM.after(s); },

  /* ---------- dans le monde : ce qui existe vraiment sur le serveur ---------- */
  worldShown(s) { const q = s.wq || ""; return (s.instances || []).filter((i) => (!s.worldF || i.world === s.worldF) && (!q || `${i.model} ${i.mob || ""} ${i.world} ${i.animation || ""}`.toLowerCase().includes(q))); },
  worldGrid(s) {
    const list = NMV.worldShown(s), on = NM.picked(s);
    if (!list.length) return PV.empty("ender_eye", t("x.noMatch"));
    return `<div class="pv-gal big">${list.map((i) => { const m = NM.list(s).find((x) => x.id === i.model); return PV.card({ act: "locate", arg: String(i.id), on: on && String(on.id) === String(i.id), c: m ? NM.col(m) : "#38bdf8", art: NMV.thumb(NM.id, i.model, itemIcon(i.mob ? meEgg(i.mob) : meIcon(i.model))), name: esc(i.model), sub: `${Math.round(i.x)} ${Math.round(i.y)} ${Math.round(i.z)}`, badge: i.animation ? esc(i.animation) : "" }); }).join("")}</div>`;
  },
  worldTab(s) {
    const list = s.instances || [], worlds = [...new Set(list.map((i) => i.world))];
    const refresh = X.btn(t("x.refresh"), "refresh", { icon: "recovery_compass" }), tools = `${NMX.tools()}${list.length ? X.btn(t("x.nyxmodels.removeAll"), "removeall", { kind: "danger", icon: "tnt" }) : ""}`;
    if (!list.length) return `<div class="pv-bar"><span></span><div class="cust-tools">${refresh}${tools}</div></div>${X.card(null, `${PV.empty("ender_eye", t("x.nyxmodels.noInstances"), t("x.pv.worldHint"))}<div class="pv-center"><a class="btn primary" href="${X.href(NM.id, "models")}">${itemIcon("armor_stand")}${t("x.nyxmodels.tab.models")}</a></div>`)}`;
    const i = NM.picked(s), m = NM.list(s).find((x) => x.id === i.model), icon = i.mob ? meEgg(i.mob) : meIcon(i.model);
    return `${PV.spot({ c: m ? NM.col(m) : "#38bdf8", art: !m ? `<span class="pv-big-ic">${itemIcon(icon, "xl")}</span>` : NMV.gecko(m) ? NMV.noPreview(icon) : X.model3d("nmw", { height: 430 }), title: esc(i.model), sub: `<code class="mono">#${esc(String(i.id))}</code>`,
      tags: `${i.mob ? X.tag(esc(i.mob), "blue") : X.tag(t("x.pv.static"))}${i.animation ? X.tag(esc(i.animation), "ether") : ""}`,
      plates: [PV.plate("filled_map", esc(i.world), t("x.nyxpack.x.world")), PV.plate("compass_00", `${Math.round(i.x)} ${Math.round(i.y)} ${Math.round(i.z)}`, t("x.pv.position"), "wide"), PV.plate("goat_horn", i.animation ? esc(i.animation) : "—", t("x.pv.animNow")), PV.plate("spyglass", String(i.scale ?? 1), t("x.nyxmodels.size")), PV.plate("item_frame", fmtNum(NM.cost(s, i)), t("x.nyxmodels.displays")), PV.plate(i.mob ? meEgg(i.mob) : "armor_stand", i.mob ? esc(i.mob) : "—", t("x.nyxmodels.mob"))],
      actions: `${X.btn(t("x.nyxmodels.play"), "animate", { kind: "primary", arg: i.id, icon: "goat_horn" })}${X.btn(t("x.nyxmodels.x.tuneBtn"), "tune", { arg: i.id, icon: "comparator" })}${m ? `<a class="btn" href="${X.href(NM.id, "models")}" data-x-act="worldmodel" data-x-arg="${esc(i.model)}">${itemIcon("armor_stand")}${t("x.pv.openModel")}</a>` : ""}${X.btn(t("x.remove"), "remove", { arg: i.id, icon: "shears" })}` })}
      <div class="pv-bar">${worlds.length > 1 ? `<div class="np-fams">${PV.chip("worldf", "", !s.worldF, t("x.all"), list.length)}${worlds.map((w) => PV.chip("worldf", w, s.worldF === w, esc(w), list.filter((x) => x.world === w).length)).join("")}</div>` : "<span></span>"}<div class="cust-tools">${tools}</div></div>
      <div class="pv-two">${X.card(t("x.nyxmodels.tab.world"), NMV.worldGrid(s), { icon: "ender_eye", cls: "pv-galcard", part: "nm-world-grid", tools: `${X.search("wq", s.wq, t("x.nyxmodels.search"))}${refresh}` })}${X.card(t("x.nyxmodels.cost.where", { id: esc(i.model) }), X.voxel("nm-world", { height: 460 }), { icon: "filled_map" })}</div>
      ${NM.costCard(s)}`;
  },
  worldAfter(s) {
    const i = NM.picked(s); if (!i) return;
    const m = NM.list(s).find((x) => x.id === i.model);
    [...new Set((s.instances || []).map((x) => x.model))].forEach((id) => { const b = NM.list(s).find((x) => x.id === id); if (b && !NMV.gecko(b)) NMV.ask(NM.id, id); });
    NM.worldAfter(s);
    if (!m || NMV.gecko(m)) return;
    X.modelDraw("nmw", { page: NM.id, id: i.model, anim: i.animation }).then(() => {
      // même modèle, autre exemplaire : la vue est réutilisée, on lui remet l'animation de celui-ci
      const v = X.modelView("nmw"); if (!v || !i.animation || (v.anim && v.anim.name === i.animation)) return;
      const n = v.model.anims.findIndex((a) => a.name === i.animation);
      if (n >= 0) { const b = document.querySelector(`[data-x-m3="nmw"] [data-m3-anim="${n}"]`); if (b) b.click(); }
    }).catch(() => {});
  },
  barsTab(s) {
    const list = s.bars || [];
    if (!list.length) return X.card(null, PV.empty("red_dye", t("x.nyxmodels.noBars")));
    const b = list.find((x) => x.id === s.barSel) || list[0], life = s.barLife ?? 72, used = NM.list(s).filter((m) => m.healthbar === b.id);
    const bar = (x, p) => (x.img ? `<span class="pv-hb" style="--p:${p}%"><img class="dim" src="${esc(x.img)}" alt=""><img class="full" src="${esc(x.img)}" alt=""></span>` : itemIcon("red_dye"));
    return `${PV.spot({ c: "#f87171", art: `<div class="pv-hbscene"><span class="pv-hbname">Hollow King</span>${bar(b, life)}<span class="pv-hbmob">${itemIcon("wither_skeleton_spawn_egg", "xl")}</span></div>`, title: esc(b.name || b.id), sub: `<code class="mono">${esc(b.id)}</code>`,
      tags: used.length ? used.slice(0, 5).map((m) => X.tag(esc(m.id), "blue")).join("") : X.tag(t("x.nyxmodels.x.barFree")),
      body: `<label class="pv-life">${t("x.nyxmodels.x.barLife")}<input type="range" min="0" max="100" value="${life}" data-x-input="barlife"><b id="pv-life">${life} %</b></label><label class="pv-life">${t("x.nyxmodels.x.barOn")}<select class="input" id="pv-barmodel">${NM.list(s).map((m) => `<option ${m.healthbar === b.id ? "selected" : ""}>${esc(m.id)}</option>`).join("")}</select></label>`,
      actions: X.btn(t("x.nyxmodels.x.barApply"), "barapply", { kind: "primary", icon: "red_dye" }) })}
      <section class="card x-card pv-galcard"><div class="x-card-b"><div class="pv-bars">${list.map((x) => `<button class="pv-barcard ${x.id === b.id ? "on" : ""}" data-x-act="barsel" data-x-arg="${esc(x.id)}">${x.img ? `<img src="${esc(x.img)}" alt="">` : itemIcon("red_dye")}<b>${esc(x.name || x.id)}</b></button>`).join("")}</div></div></section>`;
  },
  actions: {
    worldf: (el, s) => { s.worldF = el.dataset.xArg; X.render(); },
    worldmodel: (el, s) => { s.sel = el.dataset.xArg; },
    barsel: (el, s) => { s.barSel = el.dataset.xArg; X.render(); },
    barapply: async (el, s) => { const b = (s.bars || []).find((x) => x.id === s.barSel) || s.bars[0], id = document.getElementById("pv-barmodel").value, m = NM.list(s).find((x) => x.id === id); await X.post(NM.id, "healthbar", { model: id, bar: b.id }); if (m) m.healthbar = b.id; toast(t("x.saved")); X.render(); },
  },
  inputs: { wq: (v, el, s) => { s.wq = v.trim().toLowerCase(); X.swap("nm-world-grid", NMV.worldGrid(s)); }, barlife: (v, el, s) => { s.barLife = Number(v); const h = document.querySelector(".pv-hbscene .pv-hb"), l = document.getElementById("pv-life"); if (h) h.style.setProperty("--p", `${v}%`); if (l) l.textContent = `${v} %`; } },
};

/* -------------------------------------------------------------------- NyxMobs */
const NBV = {
  filter: (s, list) => (s.mobF === "boss" ? list.filter((m) => m.boss) : s.mobF === "model" ? list.filter((m) => m.model) : list),
  grid(s) {
    const list = NBV.filter(s, NB.shown(s)).slice().sort((a, b) => (s.mobSort === "hp" ? (b.health || 0) - (a.health || 0) : NB.name(a).localeCompare(NB.name(b))));
    return list.length ? `<div class="pv-gal big">${list.map((m) => PV.card({ arg: m.id, on: s.sel === m.id, c: NB.col(m), art: m.model && MOD.has("NyxModels") ? NMV.thumb("nyxmodels", m.model, itemIcon(NB.egg(m))) : itemIcon(NB.egg(m)), name: esc(NB.name(m)), sub: m.health != null ? t("x.nyxmobs.hpN", { n: fmtNum(m.health) }) : esc(m.type || ""), badge: m.boss ? "★" : "" })).join("")}</div>` : PV.empty("zombie_spawn_egg", t(s.q ? "x.noMatch" : "x.nyxmobs.noMobs"));
  },
  tab(s) {
    const all = NB.mobs(s), problems = (s.status && s.status.problems) || [];
    const pb = problems.length ? `<ul class="md-problems">${problems.map((p) => `<li>${esc(typeof p === "string" ? p : p.message || JSON.stringify(p))}</li>`).join("")}</ul>` : "";
    if (!all.length) return `${pb}${X.card(null, `${PV.empty("zombie_spawn_egg", t("x.nyxmobs.noMobs"))}<div class="pv-center"><a class="btn primary" href="${X.href(NB.id, "forge")}">${t("x.nyxmobs.f.new")}</a></div>`)}`;
    if (!NB.sel(s)) s.sel = (all.find((m) => m.boss) || all[0]).id;
    const m = NB.sel(s), withModel = m.model && MOD.has("NyxModels"), skills = m.skills || [], drops = m.drops || [];
    const dropIc = (d) => { const n = String(d.item).split(":").pop(); return itemIcon(texUrl(n) ? n : "paper"); };
    return `${pb}${PV.spot({ c: NB.col(m), art: withModel ? X.model3d("nb", { height: 430 }) : `<span class="pv-big-ic egg">${itemIcon(NB.egg(m), "xl")}</span>`, title: CUST.mc(m.name || m.id, "#ffffff", new Map()), sub: `<code class="mono">${esc(m.id)}</code> · ${esc(m.type || "")}`,
      tags: [m.boss ? X.tag(t("x.nyxmobs.boss"), "gold") : "", m.model ? X.tag(esc(m.model), "blue") : "", m.healthbar ? X.tag(esc(m.healthbar)) : "", m.rideable ? X.tag(t("x.nyxmobs.rideable"), "ether") : ""].join(""),
      plates: [PV.plate("golden_apple", m.health != null ? fmtNum(m.health) : "—", t("x.nyxmobs.health")), PV.plate("iron_sword", m.damage != null ? fmtNum(m.damage) : "—", t("x.nyxmobs.damage")), PV.plate("feather", m.speed != null ? fmtNum(m.speed, 2) : "—", t("x.nyxmobs.speed")), PV.plate("blaze_powder", fmtNum(skills.length), t("x.nyxmobs.tab.skills")), PV.plate("rotten_flesh", fmtNum((s.active || []).filter((a) => a.mob === m.id).length), t("x.nyxmobs.tab.active"))],
      body: `${NBP.phases(m)}${skills.length ? `<div class="pv-skills">${skills.map((k) => `<a class="pv-skill" href="${X.href(NB.id, "skills")}" data-x-act="skmobgo" data-x-arg="${esc(m.id)}">${itemIcon("blaze_powder")}${esc(k)}</a>`).join("")}</div>` : ""}${drops.length ? `<div class="pv-drops">${drops.map((d) => `<span title="${esc(d.item)}">${dropIc(d)}<b>${d.min === d.max ? d.min : `${d.min}-${d.max}`}</b><small>${Math.round((d.chance ?? 1) * 100)} %</small></span>`).join("")}</div>` : ""}`,
      actions: `${X.btn(t("x.nyxmobs.spawn"), "spawn", { kind: "primary", icon: "ender_eye" })}${X.btn(t("x.nyxmobs.edit"), "goforge", { icon: "mace" })}<a class="btn" href="${X.href(NB.id, "arena")}" data-x-act="arenago" data-x-arg="${esc(m.id)}">${itemIcon("netherite_sword")}${t("x.nyxmobs.tab.arena")}</a>${X.btn(t("x.nyxmobs.e.killTypeBtn"), "killtype", { icon: "iron_sword" })}${X.btn(t("x.nyxmobs.yaml"), "yaml", { icon: "writable_book" })}` })}
      <div class="pv-bar"><div class="np-fams">${PV.chip("mobf", "", !s.mobF, t("x.all"), all.length)}${PV.chip("mobf", "boss", s.mobF === "boss", t("x.nyxmobs.boss"), all.filter((x) => x.boss).length)}${PV.chip("mobf", "model", s.mobF === "model", t("x.pv.withModel"), all.filter((x) => x.model).length)}<span class="pv-sep"></span>${PV.chip("mobsort", "", !s.mobSort, t("x.nyxpack.wall.sort.name"))}${PV.chip("mobsort", "hp", s.mobSort === "hp", t("x.nyxmobs.health"))}</div><div class="cust-tools">${X.search("search", s.q, t("x.nyxmobs.search"))}${X.btn(t("x.nyxmobs.reload"), "reload", { kind: "ghost", icon: "recovery_compass" })}</div></div>
      <section class="card x-card pv-galcard"><div class="x-card-b" data-x-part="nb-grid">${NBV.grid(s)}</div></section>`;
  },
  after(s) { NBV.thumbs(s); NB.mobsAfter(s); },
  thumbs(s) { if (MOD.has("NyxModels")) NB.mobs(s).forEach((m) => { if (m.model) NMV.ask("nyxmodels", m.model); }); },
  mobOf: (s, a) => NB.mobs(s).find((x) => x.id === a.mob) || { id: a.mob },
  mobArt: (m) => (m.model && MOD.has("NyxModels") ? NMV.thumb("nyxmodels", m.model, itemIcon(NB.egg(m))) : itemIcon(NB.egg(m))),

  /* ---------- en vie : ce que chaque mob fait, en direct ---------- */
  alive(s) { const list = s.active || []; return list.find((a) => a.uuid === s.aliveSel) || list[0] || null; },
  aliveShown(s) {
    const q = s.aq || "";
    return (s.active || []).filter((a) => {
      const m = NBV.mobOf(s, a), ok = !s.aliveF || (s.aliveF === "boss" ? m.boss : s.aliveF === "fight" ? a.target : a.health < a.maxHealth);
      return ok && (!q || `${a.mob} ${CUST.plain(a.name || "")} ${a.target || ""} ${a.world}`.toLowerCase().includes(q));
    });
  },
  aliveGrid(s) {
    const list = NBV.aliveShown(s), on = NBV.alive(s);
    if (!list.length) return PV.empty("rotten_flesh", t("x.noMatch"));
    return `<div class="pv-gal big">${list.map((a) => { const m = NBV.mobOf(s, a), pct = a.maxHealth ? Math.min(100, (a.health / a.maxHealth) * 100) : 0; return PV.card({ act: "alivesel", arg: a.uuid, on: on && on.uuid === a.uuid, c: NB.col(m), art: NBV.mobArt(m), name: esc(CUST.plain(a.name || a.mob)), sub: `<span class="pv-hp"><i style="width:${pct}%"></i></span>${fmtNum(Math.ceil(a.health))} / ${fmtNum(Math.ceil(a.maxHealth))}`, badge: a.target ? esc(a.target) : "" }); }).join("")}</div>`;
  },
  /** La partie de la fiche qui bouge toutes les 4 s, sans toucher au modèle 3D. */
  liveHtml(s, a) {
    const pct = a.maxHealth ? Math.min(100, (a.health / a.maxHealth) * 100) : 0, goals = a.goals || [];
    return `<div class="pv-hpbig"><div class="nba-bar"><i style="width:${pct}%"></i></div><b>${fmtNum(Math.ceil(a.health))} / ${fmtNum(Math.ceil(a.maxHealth))}</b></div>
      <div class="pv-plates">${PV.plate("spyglass", a.target ? esc(a.target) : t("x.nyxmobs.a.noTarget"), t("x.pv.target"))}${PV.plate("blaze_powder", a.lastSkill ? esc(a.lastSkill) : "—", t("x.pv.lastSkill"))}${PV.plate("compass_00", `${Math.round(a.x)} ${Math.round(a.y)} ${Math.round(a.z)}`, esc(a.world), "wide")}</div>
      ${goals.length ? `<div class="pv-goals"><small>${t("x.pv.thinking")}</small>${goals.map((g) => `<em>${esc(String(g).replace(/_/g, " "))}</em>`).join("")}</div>` : ""}`;
  },
  activeTab(s) {
    const list = s.active || [], live = api.mode === "live" ? `<span class="x-pill pv-livepill">${t("x.pv.live")}</span>` : "", refresh = X.btn(t("x.refresh"), "refresh", { icon: "recovery_compass" });
    if (!list.length) return `<div class="pv-bar"><span></span><div class="cust-tools">${live}${refresh}</div></div>${X.card(null, `${PV.empty("rotten_flesh", t("x.nyxmobs.noActive"), t("x.pv.aliveHint"))}<div class="pv-center"><a class="btn primary" href="${X.href(NB.id, "mobs")}">${itemIcon("zombie_spawn_egg")}${t("x.nyxmobs.tab.mobs")}</a></div>`)}`;
    const a = NBV.alive(s), m = NBV.mobOf(s, a), withModel = m.model && MOD.has("NyxModels");
    const n = (f) => list.filter(f).length;
    return `${PV.spot({ c: NB.col(m), art: withModel ? X.model3d("nbl", { height: 430 }) : `<span class="pv-big-ic egg">${itemIcon(NB.egg(m), "xl")}</span>`, title: CUST.mc(a.name || a.mob, "#ffffff", new Map()), sub: `<code class="mono">${esc(a.mob)}</code>`,
      tags: `${m.boss ? X.tag(t("x.nyxmobs.boss"), "gold") : ""}${a.target ? X.tag(t("x.pv.fight"), "red") : ""}${m.model ? X.tag(esc(m.model), "blue") : ""}`,
      body: `<div class="pv-live" data-x-part="nbl-live">${NBV.liveHtml(s, a)}</div>`,
      actions: `<a class="btn primary" href="${X.href(NB.id, "mobs")}" data-x-act="mobgo" data-x-arg="${esc(a.mob)}">${itemIcon(NB.egg(m))}${t("x.pv.openSheet")}</a>${X.btn(t("x.remove"), "kill", { arg: a.uuid, icon: "iron_sword" })}` })}
      <div class="pv-bar"><div class="np-fams">${PV.chip("alivef", "", !s.aliveF, t("x.all"), list.length)}${PV.chip("alivef", "boss", s.aliveF === "boss", t("x.nyxmobs.boss"), n((x) => NBV.mobOf(s, x).boss))}${PV.chip("alivef", "fight", s.aliveF === "fight", t("x.pv.fight"), n((x) => x.target))}${PV.chip("alivef", "hurt", s.aliveF === "hurt", t("x.pv.hurt"), n((x) => x.health < x.maxHealth))}</div><div class="cust-tools">${live}${refresh}${X.btn(t("x.nyxmobs.killAll"), "killall", { kind: "danger", icon: "tnt" })}</div></div>
      <div class="pv-two">${X.card(t("x.nyxmobs.tab.active"), NBV.aliveLast = NBV.aliveGrid(s), { icon: "rotten_flesh", cls: "pv-galcard", part: "nbl-grid", tools: X.search("aq", s.aq, t("x.nyxmobs.search")) })}${X.card(t("x.pv.around", { name: esc(CUST.plain(a.name || a.mob)) }), X.voxel("nb-alive", { height: 460 }), { icon: "filled_map" })}</div>`;
  },
  /** La carte garde le même terrain tant que le mob reste dedans : seules les épingles bougent. */
  aliveMap(s, a) {
    const r = 30; let k = s.aliveArea;
    if (!k || k.uuid !== a.uuid || k.world !== a.world || Math.abs(a.x - k.x) > r - 8 || Math.abs(a.z - k.z) > r - 8) k = s.aliveArea = { uuid: a.uuid, world: a.world, x: Math.round(a.x), z: Math.round(a.z) };
    const near = (s.active || []).filter((o) => o.world === a.world && Math.abs(o.x - k.x) <= r && Math.abs(o.z - k.z) <= r).slice(0, 30);
    X.voxelDraw("nb-alive", { page: NB.id, world: a.world, area: [k.x - r, k.z - r, k.x + r, k.z + r], markers: near.map((o) => ({ id: o.uuid, at: [o.x, o.y + 1, o.z], color: o.uuid === a.uuid ? "#f87171" : "#a8a4ad", icon: NB.egg(NBV.mobOf(s, o)), label: `${CUST.plain(o.name || o.mob)} · ${Math.ceil(o.health)}`, on: o.uuid === a.uuid })), onPick: (id) => { s.aliveSel = id; X.render(); } }).catch(() => {});
  },
  activeAfter(s) {
    const a = NBV.alive(s);
    if (a) { NBV.thumbs(s); const m = NBV.mobOf(s, a); if (m.model && MOD.has("NyxModels")) X.modelDraw("nbl", { page: "nyxmodels", id: m.model }); NBV.aliveMap(s, a); }
    clearInterval(NB.poll);
    if (api.mode !== "live") return;
    const here = () => X.cur().id === NB.id && X.tabOf(X.defs[NB.id]).id === "active";
    NB.poll = setInterval(async () => {
      if (!here()) { clearInterval(NB.poll); return; }
      if (document.getElementById("nx-modal")) return; // une fenêtre est ouverte : on reprendra au prochain passage
      try {
        const was = NBV.alive(s), count = (s.active || []).length, fresh = await X.get(NB.id, "active");
        if (!here()) return;
        s.active = fresh;
        const now = NBV.alive(s);
        if (!now || !was || now.uuid !== was.uuid || fresh.length !== count) { X.render(); return; }
        X.swap("nbl-live", NBV.liveHtml(s, now));
        const g = NBV.aliveGrid(s); if (g !== NBV.aliveLast) { NBV.aliveLast = g; X.swap("nbl-grid", g); }
        NBV.aliveMap(s, now);
      } catch { clearInterval(NB.poll); }
    }, 4000);
  },

  /* ---------- points d'apparition : le vrai terrain en grand ---------- */
  spShown(s) { const q = s.spQ || ""; return (s.spawners || []).filter((p) => (!s.spF || (s.spF === "on") === !!p.enabled) && (!q || `${p.id} ${p.mob} ${p.world}`.toLowerCase().includes(q))); },
  spGrid(s) {
    const list = NBV.spShown(s), on = NBP.spawner(s);
    if (!list.length) return PV.empty("spawner", t("x.noMatch"));
    return `<div class="pv-gal big">${list.map((p) => { const m = NBV.mobOf(s, p); return PV.card({ act: "spawnsel", arg: p.id, on: on && on.id === p.id, cls: p.enabled ? "" : "off", c: p.enabled ? "#54d35c" : "#a8a4ad", art: NBV.mobArt(m), name: esc(p.id), sub: esc(NB.name(m)), badge: t(p.enabled ? "x.nyxmobs.on" : "x.nyxmobs.off") }); }).join("")}</div>`;
  },
  spawnersTab(s) {
    const all = s.spawners || [], add = X.btn(t("x.nyxmobs.e.spNew"), "spnew", { kind: "primary", icon: "spawner" });
    if (!all.length) return X.card(null, `${PV.empty("spawner", t("x.nyxmobs.noSpawners"), t("x.pv.spawnHint"))}<div class="pv-center">${add}</div>`);
    const p = NBP.spawner(s), m = NBV.mobOf(s, p), secs = Math.round(p.interval / 2) / 10, here = (s.active || []).filter((a) => a.mob === p.mob && a.world === p.world && Math.hypot(a.x - p.x, a.z - p.z) <= Number(p.radius) + 4).length;
    return `${PV.spot({ cls: "map", c: p.enabled ? "#54d35c" : "#a8a4ad", art: X.voxel("nb-spawn", { height: 440 }), title: esc(p.id), sub: `<code class="mono">${esc(p.world)} · ${Math.round(p.x)} ${Math.round(p.y)} ${Math.round(p.z)}</code>`,
      tags: `${X.tag(t(p.enabled ? "x.nyxmobs.on" : "x.nyxmobs.off"), p.enabled ? "green" : "")}${m.boss ? X.tag(t("x.nyxmobs.boss"), "gold") : ""}`,
      plates: [PV.plate(NB.egg(m), `${fmtNum(here)} / ${fmtNum(p.max)}`, t("x.pv.aliveHere")), PV.plate("compass_00", fmtNum(p.radius), t("x.nyxmobs.e.radius")), PV.plate("clock_00", `${secs} s`, t("x.pv.between"))],
      body: `<p class="pv-sentence">${t("x.pv.spawnSentence", { s: secs, max: p.max, mob: esc(NB.name(m)), r: p.radius })}</p>`,
      actions: `${X.btn(t(p.enabled ? "x.nyxmobs.turnOff" : "x.nyxmobs.turnOn"), "toggle", { kind: "primary", arg: p.id, icon: "redstone_torch" })}${X.btn(t("x.edit"), "spedit", { arg: p.id, icon: "writable_book" })}<a class="btn" href="${X.href(NB.id, "mobs")}" data-x-act="mobgo" data-x-arg="${esc(p.mob)}">${itemIcon(NB.egg(m))}${t("x.pv.openSheet")}</a>${X.btn(t("x.remove"), "spdel", { arg: p.id, icon: "shears" })}` })}
      <div class="pv-bar"><div class="np-fams">${PV.chip("spf", "", !s.spF, t("x.all"), all.length)}${PV.chip("spf", "on", s.spF === "on", t("x.nyxmobs.on"), all.filter((x) => x.enabled).length)}${PV.chip("spf", "off", s.spF === "off", t("x.nyxmobs.off"), all.filter((x) => !x.enabled).length)}</div><div class="cust-tools">${X.search("spq", s.spQ, t("x.nyxmobs.search"))}${add}</div></div>
      <section class="card x-card pv-galcard"><div class="x-card-b" data-x-part="nb-sp-grid">${NBV.spGrid(s)}</div></section>`;
  },
  spawnersAfter(s) { NBV.thumbs(s); NBP.spawnersAfter(s); },
  actions: {
    mobgo: (el, s) => { s.sel = el.dataset.xArg; },
    alivesel: (el, s) => { s.aliveSel = el.dataset.xArg; X.render(); },
    alivef: (el, s) => { s.aliveF = el.dataset.xArg; X.render(); },
    spf: (el, s) => { s.spF = el.dataset.xArg; X.render(); },
    mobf: (el, s) => { s.mobF = el.dataset.xArg; X.render(); },
    mobsort: (el, s) => { s.mobSort = el.dataset.xArg; X.render(); },
    skmobgo: (el, s) => { s.skMob = el.dataset.xArg; },
    arenago: (el, s) => { s.arenaMob = el.dataset.xArg; },
  },
  inputs: {
    aq: (v, el, s) => { s.aq = v.trim().toLowerCase(); X.swap("nbl-grid", NBV.aliveLast = NBV.aliveGrid(s)); },
    spq: (v, el, s) => { s.spQ = v.trim().toLowerCase(); X.swap("nb-sp-grid", NBV.spGrid(s)); },
  },
};
