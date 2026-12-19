/* NyxCore — page WorldGuard (1.3, page de référence des intégrations, voir x/x.js).

   Onglet Régions : carte vue du dessus d'après les vraies coordonnées (couleur = PvP, hachures = construction refusée,
   région choisie en blanc), liste, et la fiche de la région : taille, priorité, parent, propriétaires et membres (têtes),
   tous ses drapeaux (changer, retirer, en ajouter un du catalogue de WorldGuard), téléportation, modification, suppression.
   Onglet Monde entier : les drapeaux de __global__ (tout le monde, sous les régions). API : WorldGuardPage.java. */
"use strict";

const WG_COL = { allow: "#4ade80", deny: "#f87171", none: "#a78bfa" };
const wgId = "worldguard";
const wgGlobal = (r) => r.type === "global";
const wgReal = (s) => (s.list || []).filter((r) => !wgGlobal(r));
const wgSel = (s) => (s.list || []).find((r) => r.id === s.sel) || null;
const wgShown = (s) => wgReal(s).filter((r) => !s.q || r.id.toLowerCase().includes(s.q));
const wgSize = (r) => (r.min ? r.max.map((v, i) => v - r.min[i] + 1).join(" × ") : t("x.worldguard.whole"));
const wgFlag = (r, f) => (r.flags || {})[f] || "none";
const wgPeople = (r) => [...(r.owners || []), ...(r.members || [])];
const wgCat = (s, name) => (s.cat || []).find((f) => f.name === name);

async function wgLoadWorld(s) {
  s.list = await X.get(wgId, `regions/${encodeURIComponent(s.world)}`);
  if (s.sel && !s.list.some((r) => r.id === s.sel)) s.sel = null;
}

X.def(wgId, {
  name: "WorldGuard", color: "#3b82f6", icon: "shield", photo: "paysage-couchant",
  async load(s) {
    const [worlds, cat] = await Promise.all([X.get(wgId, "worlds"), s.cat ? s.cat : X.get(wgId, "flags")]);
    s.worlds = worlds; s.cat = cat;
    const ok = worlds.filter((w) => w.enabled !== false);
    if (!ok.some((w) => w.name === s.world)) s.world = (ok[0] || worlds[0] || {}).name;
    s.q = s.q || "";
    if (s.world) await wgLoadWorld(s); else s.list = [];
  },
  kpis: (s) => {
    const real = wgReal(s), people = new Set(real.flatMap(wgPeople));
    return [["filled_map", s.worlds.reduce((n, w) => n + (w.regions || 0), 0), t("x.worldguard.kpi.regions")],
      ["iron_sword", real.filter((r) => wgFlag(r, "pvp") === "deny").length, t("x.worldguard.kpi.noPvp")],
      ["oak_sign", real.reduce((n, r) => n + Object.keys(r.flags || {}).length, 0), t("x.worldguard.kpi.flags")],
      ["totem_of_undying", people.size, t("x.worldguard.kpi.people")]];
  },
  tabs: [
    { id: "regions", icon: "filled_map", label: "x.worldguard.tab.regions", count: (s) => wgReal(s).length, render: wgRegions, after: wgAfter },
    { id: "global", icon: "grass_block", label: "x.worldguard.tab.global", render: wgGlobalTab },
  ],
  actions: {
    world: async (el, s) => { s.world = el.dataset.xArg; s.sel = null; s.list = null; s.vxArea = null; X.render(); await wgLoadWorld(s); X.render(); },
    select: (el, s) => { s.sel = s.sel === el.dataset.xArg ? null : el.dataset.xArg; X.render(); },
    view: (el, s) => { s.view = el.dataset.xArg; X.render(); },
    create: (el, s) => wgCreate(s),
    edit: (el, s) => wgEdit(s, wgSel(s)),
    people: (el, s) => wgPeopleDialog(s, wgSel(s)),
    flag: (el, s) => wgFlagDialog(s, el.dataset.xArg === "__global__" ? wgGlobalOf(s) : wgSel(s), el.dataset.flag || ""),
    unflag: (el, s) => wgSetFlag(s, el.dataset.xArg === "__global__" ? wgGlobalOf(s) : wgSel(s), el.dataset.flag, ""),
    teleport: async (el, s) => { await X.post(wgId, `teleport/${encodeURIComponent(s.world)}/${encodeURIComponent(s.sel)}`); toast(t("x.worldguard.teleported", { id: s.sel })); },
    delete: async (el, s) => {
      const r = wgSel(s); if (!r) return;
      if (!await X.confirm({ title: t("x.confirmDelete", { name: esc(r.id) }), text: t("x.worldguard.deleteText") })) return;
      await X.post(wgId, `delete/${encodeURIComponent(s.world)}/${encodeURIComponent(r.id)}`);
      s.list = s.list.filter((x) => x.id !== r.id); s.sel = null;
      const w = s.worlds.find((x) => x.name === s.world); if (w) w.regions--;
      toast(t("x.worldguard.deleted", { id: r.id })); X.render();
    },
  },
  inputs: {
    search: (v, el, s) => { s.q = v.trim().toLowerCase(); X.swap("wg-list", wgRows(s)); if ((s.view || "3d") === "plan") wgDraw(s); },
    // trois états posés directement dans la fiche (PvP, construction, apparition des mobs…)
    quick: async (v, el, s) => {
      const r = el.dataset.xArg === "__global__" ? wgGlobalOf(s) : wgSel(s);
      await wgSetFlag(s, r, el.dataset.flag, v === "none" ? "" : v);
    },
  },
  demo: wgDemo,
});

/* ---------- onglet Régions ---------- */
function wgRegions(s) {
  const sel = wgSel(s);
  const worlds = `<div class="wg-worlds">${s.worlds.map((w) => `<button class="wg-world ${w.name === s.world ? "on" : ""}" data-x-act="world" data-x-arg="${esc(w.name)}"${w.enabled === false ? " disabled" : ""}>
      ${itemIcon(worldIcon(w.name))}<span>${esc(w.name)}</span><em>${w.regions}</em></button>`).join("")}</div>`;
  const tools = `${X.search("search", s.q, t("x.worldguard.search"))}${X.btn(t("x.worldguard.new"), "create", { kind: "primary", icon: "golden_axe" })}`;
  return `<div class="wg-top">${worlds}<div class="wg-tools">${tools}</div></div>
  <div class="x-split wide">
    <div class="wg-left">
      ${X.card(t("x.worldguard.map", { world: esc(s.world || "") }), `${(s.view || "3d") === "3d" ? X.voxel("wg", { height: 470 }) : `<canvas class="wg-map" id="wg-map"></canvas>`}
        <div class="wg-legend"><span><i style="--l:${WG_COL.allow}"></i>${t("x.worldguard.leg.pvpOn")}</span><span><i style="--l:${WG_COL.deny}"></i>${t("x.worldguard.leg.pvpOff")}</span>
        <span><i style="--l:${WG_COL.none}"></i>${t("x.worldguard.leg.pvpDefault")}</span><span><i class="hatch"></i>${t("x.worldguard.leg.noBuild")}</span></div>`,
        { icon: "map", cls: "wg-map-card", tools: `<span class="wg-seg">${[["3d", "x.vx.view3d"], ["plan", "x.vx.plan"]].map(([id, k]) =>
          `<button class="${(s.view || "3d") === id ? "on" : ""}" data-x-act="view" data-x-arg="${id}">${t(k)}</button>`).join("")}</span>` })}
      ${X.card(t("x.worldguard.list"), wgRows(s), { icon: "writable_book", part: "wg-list" })}
    </div>
    ${sel ? wgDetail(s, sel) : wgIdle(s)}
  </div>`;
}
function wgRows(s) {
  const list = wgShown(s);
  return X.rows(list, (r) => X.row({
    icon: wgFlag(r, "build") === "deny" ? "bricks" : "grass_block", act: "select", arg: r.id, on: r.id === s.sel, r: WG_COL[wgFlag(r, "pvp")],
    title: esc(r.id), sub: `${esc(t(`x.worldguard.type.${r.type}`))} · ${t("x.worldguard.prio", { n: r.priority })} · <span class="mono">${wgSize(r)}</span>`,
    meta: `${wgPeople(r).slice(0, 4).map((n) => n.startsWith("g:") ? X.tag(esc(n.slice(2)), "blue") : head(n, "head-24")).join("")}${wgPeople(r).length > 4 ? X.tag(`+${wgPeople(r).length - 4}`) : ""}
      ${X.tag(`${Object.keys(r.flags || {}).length} ${t("x.worldguard.flagsShort")}`, "ether")}`,
  }), s.q ? "x.noMatch" : "x.worldguard.none");
}
function wgIdle(s) {
  const real = wgReal(s);
  return `<aside class="card x-detail wg-idle">
    <div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("filled_map")}</div>
    <h2>${esc(s.world || "")}</h2><p class="x-detail-sub">${t("x.worldguard.idle", { n: real.length })}</p>
    <div class="x-stats">${X.stat(t("x.worldguard.kpi.regions"), fmtNum(real.length), "filled_map")}
      ${X.stat(t("x.worldguard.kpi.noPvp"), fmtNum(real.filter((r) => wgFlag(r, "pvp") === "deny").length), "iron_sword")}
      ${X.stat(t("x.worldguard.kpi.noBuild"), fmtNum(real.filter((r) => wgFlag(r, "build") === "deny").length), "bricks")}</div>
    <div class="x-detail-act">${X.btn(t("x.worldguard.new"), "create", { kind: "primary", icon: "golden_axe" })}</div>
  </aside>`;
}
/** Les trois drapeaux qu'on change le plus, en trois états, directement dans la fiche. */
const WG_QUICK = [["pvp", "iron_sword"], ["build", "bricks"], ["mob-spawning", "zombie_spawn_egg"], ["entry", "oak_door"]];
function wgQuick(r, arg) {
  return `<div class="wg-quick">${WG_QUICK.map(([f, icon]) => `<div class="wg-q">${itemIcon(icon)}<span>${esc(f)}</span>
    <span data-x-input="quick" data-x-arg="${esc(arg)}" data-flag="${f}">${X.f.tri(`q-${f}`, wgFlag(r, f))}</span></div>`).join("")}</div>`;
}
function wgFlagRows(r, arg) {
  const entries = Object.entries(r.flags || {});
  if (!entries.length) return `<p class="dim wg-noflag">${t("x.worldguard.noFlags")}</p>`;
  return `<div class="wg-flags">${entries.map(([f, v]) => `<div class="wg-flag">
      <span class="wg-fname">${esc(f)}</span>
      <span class="wg-fval ${v === "allow" || v === "deny" ? v : ""}">${esc(v === "allow" ? t("x.allow") : v === "deny" ? t("x.deny") : v)}</span>
      <button class="wg-ic" data-x-act="flag" data-x-arg="${esc(arg)}" data-flag="${esc(f)}" title="${esc(t("x.edit"))}">✎</button>
      <button class="wg-ic del" data-x-act="unflag" data-x-arg="${esc(arg)}" data-flag="${esc(f)}" title="${esc(t("x.remove"))}">×</button></div>`).join("")}</div>`;
}
function wgDetail(s, r) {
  const owners = r.owners || [], members = r.members || [];
  const who = (list) => list.length ? `<div class="wg-heads">${list.map((n) => n.startsWith("g:")
    ? `<span class="wg-who">${itemIcon("name_tag")}<b>${esc(n.slice(2))}</b></span>` : `<span class="wg-who">${head(n, "head-24")}<b>${esc(n)}</b></span>`).join("")}</div>`
    : `<p class="dim">${t("x.worldguard.nobody")}</p>`;
  return X.detail({
    icon: wgFlag(r, "build") === "deny" ? "bricks" : "grass_block", r: WG_COL[wgFlag(r, "pvp")], title: r.id,
    sub: `${esc(t(`x.worldguard.type.${r.type}`))} · ${esc(s.world)}`,
    tags: [X.tag(`PvP ${t(`x.worldguard.v.${wgFlag(r, "pvp")}`)}`, wgFlag(r, "pvp") === "deny" ? "red" : wgFlag(r, "pvp") === "allow" ? "green" : ""),
      X.tag(`${t("x.worldguard.build")} ${t(`x.worldguard.v.${wgFlag(r, "build")}`)}`, wgFlag(r, "build") === "deny" ? "red" : wgFlag(r, "build") === "allow" ? "green" : "")],
    stats: [[t("x.worldguard.size"), `<span class="mono">${wgSize(r)}</span>`, "scaffolding"],
      [t("x.worldguard.volume"), r.volume != null ? fmtNum(r.volume) : "∞", "barrel"],
      [t("x.worldguard.priority"), fmtNum(r.priority), "t-level"],
      [t("x.worldguard.parent"), r.parent ? esc(r.parent) : `<span class="dim">${t("x.none")}</span>`, "lead"],
      [t("x.worldguard.corners"), r.min ? `<span class="mono">${r.min.join(" ")} → ${r.max.join(" ")}</span>` : "—", "compass_16"]],
    body: `<div class="wg-sec"><h4>${t("x.worldguard.quick")}</h4>${wgQuick(r, r.id)}</div>
      <div class="wg-sec"><h4>${t("x.worldguard.owners")} <em>${owners.length}</em></h4>${who(owners)}
        <h4>${t("x.worldguard.members")} <em>${members.length}</em></h4>${who(members)}
        <button class="btn ghost wg-small" data-x-act="people">${itemIcon("totem_of_undying", "x-bi")}${t("x.worldguard.editPeople")}</button></div>
      <div class="wg-sec"><h4>${t("x.worldguard.flags")} <em>${Object.keys(r.flags || {}).length}</em></h4>${wgFlagRows(r, r.id)}
        <button class="btn ghost wg-small" data-x-act="flag" data-x-arg="${esc(r.id)}">${itemIcon("oak_sign", "x-bi")}${t("x.worldguard.addFlag")}</button></div>`,
    actions: `${X.btn(t("x.teleport"), "teleport", { icon: "ender_pearl", disabled: api.mode === "live" && !api.me.inGame, title: api.me.inGame || api.mode !== "live" ? "" : t("x.worldguard.notInGame") })}
      ${X.btn(t("x.edit"), "edit", { icon: "golden_axe" })}${X.btn(t("x.delete"), "delete", { kind: "danger", icon: "tnt" })}`,
  });
}

/* ---------- onglet Monde entier (__global__) ---------- */
const wgGlobalOf = (s) => (s.list || []).find(wgGlobal) || { id: "__global__", type: "global", priority: 0, owners: [], members: [], flags: {} };
function wgGlobalTab(s) {
  const g = wgGlobalOf(s);
  const worlds = `<div class="wg-worlds">${s.worlds.map((w) => `<button class="wg-world ${w.name === s.world ? "on" : ""}" data-x-act="world" data-x-arg="${esc(w.name)}"${w.enabled === false ? " disabled" : ""}>
      ${itemIcon(worldIcon(w.name))}<span>${esc(w.name)}</span></button>`).join("")}</div>`;
  return `<div class="wg-top">${worlds}</div>
  <div class="x-cols">
    ${X.card(t("x.worldguard.globalQuick", { world: esc(s.world) }), `<p class="dim wg-lead">${t("x.worldguard.globalLead")}</p>${wgQuick(g, "__global__")}`, { icon: "grass_block" })}
    ${X.card(t("x.worldguard.flags"), `${wgFlagRows(g, "__global__")}<div style="margin-top:12px">${X.btn(t("x.worldguard.addFlag"), "flag", { kind: "primary", icon: "oak_sign", arg: "__global__" })}</div>`,
      { icon: "oak_sign" })}
  </div>`;
}

/* ---------- écritures ---------- */
function wgReplace(s, r) {
  const i = s.list.findIndex((x) => x.id === r.id);
  if (i >= 0) s.list[i] = r; else s.list.push(r);
}
async function wgSetFlag(s, r, flag, value) {
  if (!r) return;
  const out = await X.post(wgId, `flag/${encodeURIComponent(s.world)}/${encodeURIComponent(r.id)}`, { flag, value });
  if (out && out.id) wgReplace(s, out);
  else { r.flags = { ...(r.flags || {}) }; if (value) r.flags[flag] = value; else delete r.flags[flag]; if (!s.list.includes(r)) s.list.push(r); }
  toast(value ? t("x.worldguard.flagSet", { flag, value, id: r.id }) : t("x.worldguard.flagRemoved", { flag, id: r.id }));
  X.render();
}
function wgCorners() {
  const me = api.state.online.find((p) => p.name === api.me.name);
  const c = me ? [Math.round(me.x), Math.round(me.y), Math.round(me.z)] : [0, 64, 0];
  return [[c[0] - 16, Math.max(-64, c[1] - 16), c[2] - 16], [c[0] + 16, c[1] + 32, c[2] + 16]];
}
async function wgCreate(s) {
  const [a, b] = wgCorners(), parents = [["", t("x.none")], ...wgReal(s).map((r) => [r.id, r.id])];
  const v = await X.dialog({
    title: t("x.worldguard.newTitle", { world: esc(s.world) }), lead: t("x.worldguard.newLead"), icon: "golden_axe", color: "#3b82f6", wide: true, ok: t("x.create"),
    body: `${X.f.text("id", t("x.worldguard.id"), "", { ph: "spawn", hint: t("x.worldguard.idHint"), max: 64, mono: true })}
      ${X.f.num("priority", t("x.worldguard.priority"), 0, { min: -1000, max: 1000, hint: t("x.worldguard.prioHint") })}
      ${X.f.toggle("selection", t("x.worldguard.useSel"), false, t("x.worldguard.useSelHint"))}
      ${X.f.xyz("min", t("x.worldguard.corner1"), a)}${X.f.xyz("max", t("x.worldguard.corner2"), b)}
      ${X.f.select("parent", t("x.worldguard.parent"), "", parents)}
      ${X.f.chips("owners", t("x.worldguard.owners"), api.me.inGame ? [api.me.name] : [], { player: true, hint: t("x.worldguard.groupHint") })}
      ${X.f.chips("members", t("x.worldguard.members"), [], { player: true })}`,
    check: (v) => (!/^[A-Za-z0-9_.\-]{1,64}$/.test(v.id) ? t("x.err.name") : s.list.some((r) => r.id.toLowerCase() === v.id.toLowerCase()) ? t("x.err.exists") : null),
  });
  if (!v) return;
  const r = await X.post(wgId, `create/${encodeURIComponent(s.world)}`, v);
  wgReplace(s, r && r.id ? r : wgDemoRegion(v)); s.sel = v.id;
  const w = s.worlds.find((x) => x.name === s.world); if (w) w.regions++;
  toast(t("x.worldguard.created", { id: v.id })); X.render();
}
async function wgEdit(s, r) {
  if (!r) return;
  const parents = [["", t("x.none")], ...wgReal(s).filter((x) => x.id !== r.id).map((x) => [x.id, x.id])];
  const v = await X.dialog({
    title: t("x.worldguard.editTitle", { id: esc(r.id) }), icon: "golden_axe", color: "#3b82f6", wide: true,
    body: `${X.f.num("priority", t("x.worldguard.priority"), r.priority, { min: -1000, max: 1000, hint: t("x.worldguard.prioHint") })}
      ${X.f.select("parent", t("x.worldguard.parent"), r.parent || "", parents)}
      ${r.min ? `${X.f.toggle("reshape", t("x.worldguard.reshape"), false, t("x.worldguard.reshapeHint"))}
      ${X.f.toggle("selection", t("x.worldguard.useSel"), false, t("x.worldguard.useSelHint"))}
      ${X.f.xyz("min", t("x.worldguard.corner1"), r.min)}${X.f.xyz("max", t("x.worldguard.corner2"), r.max)}` : ""}`,
  });
  if (!v) return;
  const body = { priority: v.priority, parent: v.parent };
  if (v.reshape) { if (v.selection) body.selection = true; else { body.min = v.min; body.max = v.max; } }
  const out = await X.post(wgId, `edit/${encodeURIComponent(s.world)}/${encodeURIComponent(r.id)}`, body);
  wgReplace(s, out && out.id ? out : { ...r, priority: v.priority, parent: v.parent || null, ...(body.min ? { min: body.min, max: body.max } : {}) });
  toast(t("x.saved")); X.render();
}
async function wgPeopleDialog(s, r) {
  if (!r) return;
  const v = await X.dialog({
    title: t("x.worldguard.peopleTitle", { id: esc(r.id) }), lead: t("x.worldguard.peopleLead"), icon: "totem_of_undying", color: "#3b82f6",
    body: `${X.f.chips("owners", t("x.worldguard.owners"), r.owners || [], { player: true, hint: t("x.worldguard.groupHint") })}
      ${X.f.chips("members", t("x.worldguard.members"), r.members || [], { player: true })}`,
    check: (v) => [...v.owners, ...v.members].some((n) => !/^(g:[A-Za-z0-9_.\-]{1,64}|[A-Za-z0-9_]{1,16})$/.test(n)) ? t("x.err.player") : null,
  });
  if (!v) return;
  const out = await X.post(wgId, `people/${encodeURIComponent(s.world)}/${encodeURIComponent(r.id)}`, v);
  wgReplace(s, out && out.id ? out : { ...r, owners: v.owners, members: v.members });
  toast(t("x.saved")); X.render();
}
/** Contrôle de la valeur d'un drapeau, selon sa sorte (catalogue de WorldGuard). */
function wgValueField(f, value) {
  const kind = f ? f.kind : "text";
  if (kind === "state") return `<div class="x-field wide"><span>${t("x.worldguard.value")}</span>${X.f.tri("value", value === "allow" || value === "deny" ? value : "none")}
    <small>${t("x.worldguard.stateHint", { def: t(`x.worldguard.v.${f.default || "none"}`) })}</small></div>`;
  if (kind === "bool") return X.f.select("value", t("x.worldguard.value"), value || "true", [["true", t("x.yes")], ["false", t("x.no")]], { wide: true });
  if (kind === "int" || kind === "double") return X.f.text("value", t("x.worldguard.value"), value, { ph: "0", wide: true, mono: true });
  if (kind === "set") return X.f.text("value", t("x.worldguard.value"), value, { ph: "a, b, c", hint: t("x.worldguard.setHint"), wide: true, mono: true });
  if (kind === "location") return X.f.text("value", t("x.worldguard.value"), value, { ph: "here", hint: t("x.worldguard.locHint"), wide: true, mono: true });
  return X.f.text("value", t("x.worldguard.value"), value, { colors: "basic", ph: t("x.worldguard.textPh"), hint: t("x.worldguard.textHint"), wide: true, max: 512 });
}
async function wgFlagDialog(s, r, flag) {
  if (!r) return;
  const cat = s.cat || [];
  const opts = cat.map((f) => [f.name, `${f.name}${f.common != null ? " ★" : ""}`]);
  const first = flag || (cat.find((f) => !(r.flags || {})[f.name]) || cat[0] || {}).name || "pvp";
  const p = X.dialog({
    title: flag ? t("x.worldguard.flagEdit", { flag: esc(flag), id: esc(r.id) }) : t("x.worldguard.flagAdd", { id: esc(r.id) }),
    lead: t("x.worldguard.flagLead"), icon: "oak_sign", color: "#3b82f6",
    body: `${flag ? `<input type="hidden" name="flag" value="${esc(flag)}">` : X.f.select("flag", t("x.worldguard.flag"), first, opts, { wide: true })}
      <div class="wg-val" style="grid-column:1/-1">${wgValueField(wgCat(s, first), (r.flags || {})[first] || "")}</div>`,
  });
  const form = document.getElementById("x-dialog"), sel = form && form.querySelector('select[name="flag"]');
  if (sel) sel.addEventListener("change", () => { form.querySelector(".wg-val").innerHTML = wgValueField(wgCat(s, sel.value), (r.flags || {})[sel.value] || ""); });
  const v = await p;
  if (!v) return;
  await wgSetFlag(s, r, v.flag, v.value === "none" ? "" : v.value);
}

/* ---------- carte 3D (vrai terrain, x/voxel.js) ----------
   La zone montrée reste la même tant que la région choisie y tient : choisir une autre région recentre la caméra sans
   relire le terrain. Au départ : les régions proches les unes des autres autour de la plus proche du centre du monde. */
const wgBox = (r) => [r.min[0], r.min[2], r.max[0], r.max[2]];
const wgInside = (a, b) => b[0] >= a[0] && b[1] >= a[1] && b[2] <= a[2] && b[3] <= a[3];
function wgPad(b, min = 112) {
  const w = b[2] - b[0], h = b[3] - b[1], pad = Math.max(20, Math.round(Math.max(w, h) * .3));
  const cx = (b[0] + b[2]) / 2, cz = (b[1] + b[3]) / 2, half = Math.max(min / 2, Math.max(w, h) / 2 + pad);
  return [Math.round(cx - half), Math.round(cz - half), Math.round(cx + half), Math.round(cz + half)];
}
function wgArea(s) {
  const real = wgReal(s).filter((r) => r.min), sel = wgSel(s);
  if (sel && sel.min) { const b = wgBox(sel); if (!s.vxArea || !wgInside(s.vxArea, b)) s.vxArea = wgPad(b); return s.vxArea; }
  if (s.vxArea) return s.vxArea;
  if (!real.length) return (s.vxArea = [-64, -64, 64, 64]);
  const d = (r) => Math.hypot((r.min[0] + r.max[0]) / 2, (r.min[2] + r.max[2]) / 2);
  const sorted = [...real].sort((a, b) => d(a) - d(b));
  let b = wgBox(sorted[0]);
  for (const r of sorted.slice(1)) {
    const n = [Math.min(b[0], r.min[0]), Math.min(b[1], r.min[2]), Math.max(b[2], r.max[0]), Math.max(b[3], r.max[2])];
    if (n[2] - n[0] <= 120 && n[3] - n[1] <= 120) b = n;
  }
  return (s.vxArea = wgPad(b));
}
function wgAfter(s) {
  if ((s.view || "3d") === "plan") { wgDraw(s); return; }
  if (typeof X.voxelDraw !== "function" || !s.world) return;
  const area = wgArea(s), sel = wgSel(s);
  const boxes = wgReal(s).filter((r) => r.min && r.max[0] >= area[0] && r.min[0] <= area[2] && r.max[2] >= area[1] && r.min[2] <= area[3])
    .map((r) => ({ id: r.id, min: r.min, max: r.max, color: WG_COL[wgFlag(r, "pvp")], label: r.id, on: r.id === s.sel }));
  X.voxelDraw("wg", { page: wgId, world: s.world, area, boxes, onPick: (id) => { s.sel = id; X.render(); } }).then(() => {
    if (sel && sel.min) X.voxelFocus("wg", [(sel.min[0] + sel.max[0]) / 2, null, (sel.min[2] + sel.max[2]) / 2]);
  }).catch(() => {});
}

/* ---------- carte vue du dessus (plan) ---------- */
let wgView = null;
function wgDraw(s) {
  s = s || X.st[wgId];
  const cv = document.getElementById("wg-map"); if (!cv || !s.list) return;
  const [g, w, h] = sizeCanvas(cv);
  g.fillStyle = "#0b0910"; g.fillRect(0, 0, w, h);
  const list = wgReal(s).filter((r) => r.min && r.max), shown = new Set(wgShown(s).map((r) => r.id));
  const font = (px) => `${px}px Minecraft, 'Pixelify Sans', monospace`;
  if (!list.length) { g.fillStyle = "#8a847c"; g.font = font(14); g.textAlign = "center"; g.fillText(t("x.worldguard.mapEmpty"), w / 2, h / 2); g.textAlign = "left"; wgView = null; return; }
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const r of list) { x0 = Math.min(x0, r.min[0]); z0 = Math.min(z0, r.min[2]); x1 = Math.max(x1, r.max[0] + 1); z1 = Math.max(z1, r.max[2] + 1); }
  const pad = 34, k = Math.min((w - pad * 2) / Math.max(x1 - x0, 1), (h - pad * 2) / Math.max(z1 - z0, 1), (Math.min(w, h) - pad * 2) / 32);
  const ox = (w - (x1 - x0) * k) / 2 - x0 * k, oz = (h - (z1 - z0) * k) / 2 - z0 * k, X_ = (x) => ox + x * k, Z_ = (z) => oz + z * k;
  wgView = { k, ox, oz, list };
  // quadrillage des tronçons (16 blocs) ou plus large selon l'échelle
  const step = [16, 64, 256, 1024, 4096].find((v) => v * k >= 16) || 4096;
  g.strokeStyle = "rgba(255,255,255,.045)"; g.lineWidth = 1;
  for (let x = Math.ceil((-ox / k) / step) * step; X_(x) < w; x += step) { g.beginPath(); g.moveTo(Math.round(X_(x)) + .5, 0); g.lineTo(Math.round(X_(x)) + .5, h); g.stroke(); }
  for (let z = Math.ceil((-oz / k) / step) * step; Z_(z) < h; z += step) { g.beginPath(); g.moveTo(0, Math.round(Z_(z)) + .5); g.lineTo(w, Math.round(Z_(z)) + .5); g.stroke(); }
  if (X_(0) > 0 && X_(0) < w && Z_(0) > 0 && Z_(0) < h) { g.strokeStyle = "rgba(245,199,75,.35)"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X_(0), 0); g.lineTo(X_(0), h); g.moveTo(0, Z_(0)); g.lineTo(w, Z_(0)); g.stroke(); g.setLineDash([]); }
  const area = (r) => (r.max[0] - r.min[0]) * (r.max[2] - r.min[2]);
  const order = [...list].sort((a, b) => area(b) - area(a));
  const path = (r) => {
    g.beginPath();
    if (r.points && r.points.length > 2) { r.points.forEach(([px, pz], i) => (i ? g.lineTo(X_(px + .5), Z_(pz + .5)) : g.moveTo(X_(px + .5), Z_(pz + .5)))); g.closePath(); }
    else g.rect(X_(r.min[0]), Z_(r.min[2]), Math.max(3, (r.max[0] + 1 - r.min[0]) * k), Math.max(3, (r.max[2] + 1 - r.min[2]) * k));
  };
  for (const r of order) {
    const col = WG_COL[wgFlag(r, "pvp")], on = r.id === s.sel, hot = r.id === s.hot;
    g.globalAlpha = shown.has(r.id) ? 1 : .22;
    path(r); g.fillStyle = col + (on ? "50" : hot ? "40" : "26"); g.fill();
    if (wgFlag(r, "build") === "deny") {
      g.save(); path(r); g.clip(); g.strokeStyle = col + "70"; g.lineWidth = 2;
      const bx = X_(r.min[0]), bz = Z_(r.min[2]), bw = (r.max[0] + 1 - r.min[0]) * k, bh = (r.max[2] + 1 - r.min[2]) * k;
      for (let d = -bh; d < bw; d += 8) { g.beginPath(); g.moveTo(bx + d, bz + bh); g.lineTo(bx + d + bh, bz); g.stroke(); }
      g.restore();
    }
    path(r); g.strokeStyle = on ? "#fff" : col; g.lineWidth = on ? 3 : hot ? 2.5 : 2;
    if (on || hot) { g.shadowColor = on ? "#fff" : col; g.shadowBlur = 14; }
    g.stroke(); g.shadowBlur = 0; g.globalAlpha = 1;
  }
  // noms dans une plaque carrée à la Donjons, sans chevauchement (la région choisie d'abord)
  g.font = font(12); g.textBaseline = "middle";
  const taken = [];
  for (const r of [...order].sort((a, b) => (b.id === s.sel) - (a.id === s.sel))) {
    if (!shown.has(r.id)) continue;
    const col = WG_COL[wgFlag(r, "pvp")], tw = g.measureText(r.id).width;
    const cx = X_((r.min[0] + r.max[0] + 1) / 2), cz = Z_(r.min[2]) - 2;
    const box = [Math.min(w - tw - 22, Math.max(4, cx - tw / 2 - 8)), Math.max(4, cz - 22), tw + 16, 20];
    if (taken.some((b) => box[0] < b[0] + b[2] && b[0] < box[0] + box[2] && box[1] < b[1] + b[3] && b[1] < box[1] + box[3])) continue;
    taken.push(box);
    g.fillStyle = r.id === s.sel ? "#f1e4f7" : "rgba(13,10,16,.92)"; g.fillRect(box[0], box[1], box[2], box[3]);
    g.strokeStyle = r.id === s.sel ? "#fff" : col; g.lineWidth = 2; g.strokeRect(box[0] + 1, box[1] + 1, box[2] - 2, box[3] - 2);
    g.fillStyle = r.id === s.sel ? "#120d16" : "#fff"; g.fillText(r.id, box[0] + 8, box[1] + 11);
  }
  // échelle et nord
  const nice = [8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192].find((v) => v * k >= 70) || 8192;
  g.fillStyle = "#e9e4ee"; g.fillRect(14, h - 16, nice * k, 4); g.fillStyle = "#0d0a10"; g.fillRect(14, h - 12, nice * k, 2);
  g.font = font(11); g.fillStyle = "#bdb7ad"; g.fillText(t("x.worldguard.blocks", { n: fmtNum(nice) }), 14, h - 28);
  g.font = font(13); g.textAlign = "center"; g.fillStyle = "#f5c74b"; g.fillText(t("x.worldguard.north"), w - 20, 20); g.textAlign = "left"; g.textBaseline = "alphabetic";
}
function wgAt(ev) {
  if (!wgView) return null;
  const b = ev.target.getBoundingClientRect(), x = (ev.clientX - b.left - wgView.ox) / wgView.k, z = (ev.clientY - b.top - wgView.oz) / wgView.k;
  const hits = wgView.list.filter((r) => x >= r.min[0] && x <= r.max[0] + 1 && z >= r.min[2] && z <= r.max[2] + 1);
  hits.sort((a, c) => (a.max[0] - a.min[0]) * (a.max[2] - a.min[2]) - (c.max[0] - c.min[0]) * (c.max[2] - c.min[2]));
  return hits[0] || null;
}
document.addEventListener("pointermove", (e) => {
  if (e.target.id !== "wg-map") return;
  const s = X.st[wgId], r = wgAt(e), id = r ? r.id : null;
  e.target.style.cursor = id ? "pointer" : "";
  if (s.hot !== id) { s.hot = id; wgDraw(s); }
}, { passive: true });
document.addEventListener("click", (e) => {
  if (e.target.id !== "wg-map") return;
  const s = X.st[wgId], r = wgAt(e);
  if (r) { s.sel = r.id; X.render(); }
});

/* ---------- maquette (sans plugin) ---------- */
function wgDemoRegion(v) {
  return { id: v.id, type: "cuboid", priority: v.priority || 0, parent: v.parent || null, min: v.min || [0, 0, 0], max: v.max || [10, 10, 10],
    volume: 1000, owners: v.owners || [], members: v.members || [], flags: {} };
}
function wgDemo(method, path) {
  const R = (id, prio, min, max, owners, members, flags, extra = {}) => ({ id, type: "cuboid", priority: prio, parent: null, min, max,
    volume: (max[0] - min[0] + 1) * (max[1] - min[1] + 1) * (max[2] - min[2] + 1), owners, members, flags, ...extra });
  if (method === "GET" && path === "worlds") return [{ name: "world", env: "normal", regions: 6, enabled: true }, { name: "world_nether", env: "nether", regions: 1, enabled: true }, { name: "world_the_end", env: "the_end", regions: 0, enabled: true }];
  if (method === "GET" && path === "flags") return ["pvp", "build", "block-break", "block-place", "use", "chest-access", "mob-spawning", "creeper-explosion", "tnt", "fire-spread",
    "invincible", "entry", "exit", "greeting", "farewell", "greeting-title", "item-drop", "deny-message", "teleport", "game-mode", "heal-amount", "blocked-cmds", "elytra-flight"]
    .map((name, i) => ({ name, kind: ["greeting", "farewell", "greeting-title", "deny-message"].includes(name) ? "text" : name === "teleport" ? "location" : name === "game-mode" ? "other"
      : name === "heal-amount" ? "int" : name === "blocked-cmds" ? "set" : "state", default: ["build", "block-break", "block-place", "use", "chest-access"].includes(name) ? "deny" : "allow", common: i }));
  if (method === "GET" && path === "regions/world") return [
    { id: "__global__", type: "global", priority: 0, parent: null, owners: [], members: [], flags: { "creeper-explosion": "deny", "fire-spread": "deny" } },
    R("spawn", 10, [-48, -64, -48], [48, 320, 48], ["Hugo"], ["Lunaria", "Kryos"], { pvp: "deny", build: "deny", "mob-spawning": "deny", greeting: "&dWelcome to spawn!", invincible: "allow" }),
    R("arena", 5, [-340, 50, 420], [-280, 110, 490], ["Kryos"], [], { pvp: "allow", build: "deny", "item-drop": "deny" }),
    R("shop", 5, [120, 60, -120], [170, 90, -70], ["Lunaria"], ["Mira_", "Batoo", "Elowen"], { pvp: "deny", "chest-access": "allow" }, { type: "polygon", points: [[120, -120], [170, -120], [170, -95], [145, -70], [120, -70]] }),
    R("market_stalls", 6, [128, 60, -112], [150, 80, -96], ["Lunaria"], ["g:vip"], { use: "allow", "chest-access": "allow" }, { parent: "shop" }),
    R("lunaria_base", 0, [880, -20, 1210], [960, 140, 1290], ["Lunaria"], ["Sefa"], {}),
    R("nether_portal", 2, [-8, 60, 92], [8, 80, 108], ["Hugo"], [], { build: "deny", "mob-spawning": "deny" }),
  ];
  if (method === "GET" && path === "regions/world_nether") return [R("nether_hub", 0, [-20, 60, -20], [20, 90, 20], ["Hugo"], [], { pvp: "deny", build: "deny" })];
  if (method === "GET" && path.startsWith("regions/")) return [];
  return undefined;
}
