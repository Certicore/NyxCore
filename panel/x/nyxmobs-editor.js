/* NyxCore — page NyxMobs : tout ce qui se règle dans le YAML d'un mob (dessiné d'après le schéma du plugin, mob/set à chaque
   changement), l'éditeur de compétences (skill/save, skill/help) et les points d'apparition (spawner/create, update, remove). */
"use strict";

const NBE = {
  /** mob/set, skill/save… répondent 200 avec { error, detail, problems } : la page montre la phrase au lieu d'une exception. */
  raw: (route, body) => (api.mode !== "live" ? X.post(NB.id, route, body) : api.post(`/api/module/NyxMobs/${route}`, body)),
  fail(out) { return [X.errText(NB.id, new Error(out.error)), ...(out.detail ? [String(out.detail)] : []), ...(out.problems || [])].filter((x, i, a) => a.indexOf(x) === i); },
  GROUPS: [["attributes", "iron_chestplate"], ["equipment", "diamond_sword"], ["options", "comparator"], ["ai", "ender_eye"], ["natural-spawn", "grass_block"], ["entrance", "goat_horn"], ["bossbar", "dragon_breath"], ["model", "armor_stand"], ["healthbar", "red_dye"], ["riding", "saddle"], ["mount", "lead"]],
  MAIN: ["type", "name", "health", "damage", "speed"],
  groupOf(path) { const r = path.split(".")[0]; return NBE.GROUPS.some((g) => g[0] === r) ? r : "attributes"; },
  at(raw, path) { let v = raw; for (const k of path.split(".")) { if (v === true || v == null || typeof v !== "object") return undefined; v = v[k]; } return v; },
  nice: (p) => { const s = p.split(".").pop().replace(/-/g, " "); return s.charAt(0).toUpperCase() + s.slice(1); },
  field(f, c, v) {
    const a = `data-nbe="${esc(c.path)}" data-t="${esc(c.type)}"`;
    if (c.type === "bool") return `<span class="switch"><input type="checkbox" ${a} ${v === true || (v && typeof v === "object") ? "checked" : ""}><span></span></span>`;
    if (c.type === "enum") return `<select class="input" ${a}><option value=""></option>${(c.options || []).map((o) => `<option ${String(o) === String(v) ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
    if (c.type === "list") return `<input class="input mono" ${a} value="${esc(Array.isArray(v) ? v.join(", ") : v ?? "")}" placeholder="${esc(c.hint || "")}" spellcheck="false">`;
    if (c.type === "int" || c.type === "number") return `<input class="input" type="number" ${a} value="${esc(v ?? "")}" ${c.min != null ? `min="${c.min}"` : ""} ${c.max != null ? `max="${c.max}"` : ""} step="${c.type === "int" ? 1 : "any"}">`;
    return `<input class="input mono" ${a} value="${esc(v ?? "")}" placeholder="${esc(c.hint || "")}" spellcheck="false" ${c.type === "item" ? 'list="nbf-items"' : ""}>`;
  },
  phaseRow: (p, i) => `<div class="nbe-ph" data-ph="${i}">${[["below", "60%", 78], ["name", "", 0], ["title", "", 0], ["subtitle", "", 0], ["sound", "entity.wither.ambient", 0]].map(([k, ph]) => `<label>${t(`x.nyxmobs.e.ph.${k}`)}<input class="input mono" data-phk="${k}" value="${esc(p[k] ?? "")}" placeholder="${ph}" spellcheck="false"></label>`).join("")}<label>${t("x.nyxmobs.e.ph.color")}<select class="input" data-phk="color">${["", "pink", "blue", "red", "green", "yellow", "purple", "white"].map((o) => `<option ${o === (p.color || "") ? "selected" : ""}>${o}</option>`).join("")}</select></label><button class="x-ic-btn" data-x-act="phdel" data-x-arg="${i}">${itemIcon("shears")}</button></div>`,
  phases(f) { const list = NBE.at(f.raw, "bossbar.phases") || []; return `<div id="nbe-phs">${list.map(NBE.phaseRow).join("")}</div><div class="np-actions">${X.btn(t("x.nyxmobs.e.phAdd"), "phadd", { icon: "dragon_breath" })}${X.btn(t("x.save"), "phsave", { kind: "primary" })}</div><div class="nbe-err" id="nbe-pherr"></div>`; },
  advanced(s, f) {
    const schema = s.schema || []; if (!f.d || f.d.create || !f.raw || !schema.length) return "";
    const fields = schema.filter((c) => !NBE.MAIN.includes(c.path));
    f.group = f.group || "attributes";
    const list = fields.filter((c) => NBE.groupOf(c.path) === f.group);
    const count = (g) => fields.filter((c) => NBE.groupOf(c.path) === g && c.type !== "phases" && NBE.at(f.raw, c.path) !== undefined).length;
    return X.card(t("x.nyxmobs.e.title"), `<div class="nbe"><nav class="nbe-nav">${NBE.GROUPS.map(([g, ic]) => `<button class="${g === f.group ? "on" : ""}" data-x-act="egroup" data-x-arg="${g}">${itemIcon(ic)}<span>${t(`x.nyxmobs.e.g.${g}`)}</span>${count(g) ? `<em>${count(g)}</em>` : ""}</button>`).join("")}</nav>
      <div class="nbe-body">${list.map((c) => (c.type === "phases" ? `<div class="nbe-phases"><h4 class="np-h">${t("x.nyxmobs.e.phases")}</h4>${NBE.phases(f)}</div>` : `<div class="nbe-f" data-nbe-row="${esc(c.path)}"><div class="nbe-l"><b>${esc(NBE.nice(c.path))}</b><code>${esc(c.path)}</code></div><div class="nbe-c">${NBE.field(f, c, NBE.at(f.raw, c.path))}</div><small class="nbe-st"></small></div>`)).join("")}</div></div>`, { icon: "comparator", cls: "nbe-card" });
  },
  read(el) {
    const ty = el.dataset.t;
    if (ty === "bool") return el.checked;
    if (ty === "int" || ty === "number") return el.value === "" ? null : Number(el.value);
    if (ty === "list") { const a = el.value.split(",").map((x) => x.trim()).filter(Boolean); return a.length ? a : null; }
    return el.value === "" ? null : el.value;
  },
  setRaw(raw, path, value) {
    const keys = path.split("."); let o = raw;
    keys.slice(0, -1).forEach((k) => { if (typeof o[k] !== "object" || o[k] === null) o[k] = {}; o = o[k]; });
    if (value === null) delete o[keys[keys.length - 1]]; else o[keys[keys.length - 1]] = value;
  },
  async commit(el) {
    const s = X.st[NB.id], f = NBF.st(s), path = el.dataset.nbe, row = el.closest("[data-nbe-row]"), st = row.querySelector(".nbe-st"), value = NBE.read(el);
    row.classList.remove("ok", "bad"); st.textContent = "";
    const out = await NBE.raw("mob/set", { id: f.d.id, path, value });
    if (out && out.error) { row.classList.add("bad"); st.textContent = NBE.fail(out).join(" · "); return; }
    NBE.setRaw(f.raw, path, value); row.classList.add("ok"); st.textContent = "✓"; setTimeout(() => { row.classList.remove("ok"); if (st.textContent === "✓") st.textContent = ""; }, 1800);
    s.mobs = await X.get(NB.id, "mobs");
  },
  collectPhases() { return [...document.querySelectorAll("#nbe-phs .nbe-ph")].map((r) => { const o = {}; r.querySelectorAll("[data-phk]").forEach((i) => { if (i.value) o[i.dataset.phk] = i.value; }); return o; }); },

  /* ---------- compétences ---------- */
  draftOf(mob, id, raw) { const k = (raw && raw.skills && raw.skills[id]) || {}, [trig, ...arg] = String(k.trigger || "timer 5s").split(/\s+/), conds = {}; ((X.st[NB.id].help || {}).conditions || []).forEach((c) => { if (k[c.key] !== undefined) conds[c.key] = k[c.key]; }); return { mob, id, isNew: !raw || !raw.skills || !raw.skills[id], trig, arg: arg.join(" "), chance: k.chance ?? "", cooldown: k.cooldown ?? "", conds, actions: (k.actions || []).slice(), yaml: null, err: [] }; },
  editorHtml(s) {
    const e = s.skEdit, h = s.help || { triggers: [], mechanics: [], conditions: [], targeters: [] }, q = s.mechQ || "";
    const trig = h.triggers.find((x) => x.id === e.trig);
    const mechs = h.mechanics.filter((m) => !q || `${m.id} ${m.text}`.toLowerCase().includes(q));
    return `<div class="nbk">
      <div class="nbk-main">
        ${X.card(e.isNew ? t("x.nyxmobs.k.new") : esc(e.id), `<div class="nbk-head">
          <label>${t("x.nyxmobs.f.id")}<input class="input mono" data-x-input="kid" value="${esc(e.id)}" ${e.isNew ? "" : "readonly"} placeholder="ground_slam"></label>
          <label>${t("x.nyxmobs.k.trigger")}<select class="input" data-x-input="ktrig">${h.triggers.map((x) => `<option value="${esc(x.id)}" ${x.id === e.trig ? "selected" : ""}>${esc(NBP.trigText(x.example || x.id))}</option>`).join("")}</select></label>
          ${trig && (trig.args || []).length ? `<label>${t("x.nyxmobs.k.arg")}<input class="input mono" data-x-input="karg" value="${esc(e.arg)}" placeholder="${esc(String(trig.example || "").split(" ").slice(1).join(" "))}"></label>` : ""}
          <label>${t("x.nyxmobs.k.chance")}<input class="input" type="number" min="0" max="1" step=".05" data-x-input="kchance" value="${esc(e.chance)}" placeholder="1"></label>
          <label>${t("x.nyxmobs.k.cooldown")}<input class="input mono" data-x-input="kcd" value="${esc(e.cooldown)}" placeholder="2s"></label></div>
          ${trig ? `<p class="nms-hint">${esc(trig.text)}</p>` : ""}`, { icon: "blaze_powder" })}
        ${X.card(t("x.nyxmobs.k.actions"), `<div id="nbk-actions">${NBE.linesHtml(e)}</div><div class="nbk-preview" id="nbk-preview">${NBE.previewHtml(e)}</div>`, { icon: "repeater" })}
        ${X.card(t("x.nyxmobs.k.conditions"), `<div class="nbk-conds">${h.conditions.map((c) => `<label>${esc(NBE.nice(c.key))}<input class="input mono" data-x-input="kcond" data-k="${esc(c.key)}" value="${esc(Array.isArray(e.conds[c.key]) ? e.conds[c.key].join(", ") : e.conds[c.key] ?? "")}" placeholder="${esc(c.hint || "")}"></label>`).join("")}</div>`, { icon: "spyglass" })}
        <div class="nbe-err" id="nbk-err">${NPX.problems(e.err)}</div>
        ${e.yaml ? `<pre class="nb-yaml">${esc(e.yaml)}</pre>` : ""}
        <div class="np-actions nbk-save">${X.btn(t("x.nyxmobs.f.check"), "kdry", { icon: "spyglass" })}<button class="btn primary" data-x-act="ksave">${itemIcon("blaze_powder")}${t("x.save")}</button>${e.isNew ? "" : X.btn(t("x.remove"), "kdel", { kind: "danger", icon: "shears" })}${X.btn(t("common.cancel"), "kcancel", { kind: "ghost" })}</div>
      </div>
      <aside class="nbk-side">${X.card(t("x.nyxmobs.k.mechanics"), `${X.search("kmech", q, t("x.cust.search"))}<div class="nbk-mechs" id="nbk-mechs">${mechs.map((m) => `<button class="nbk-m" data-x-act="kadd" data-x-arg="${esc(m.id)}" title="${esc(m.example || "")}">${itemIcon(NBP.VERBS[m.id] || "blaze_powder")}<div><b>${esc(NBP.verbName(m.id))}</b><small>${esc(m.text)}</small></div></button>`).join("")}</div>`, { icon: "chest_minecart" })}${h.targeters.length ? X.card(t("x.nyxmobs.k.targets"), `<div class="nbk-tg">${h.targeters.map((x) => `<span title="${esc(x.text)}"><code>${esc(x.id)}${x.radius ? ":16" : ""}</code>${esc(x.text)}</span>`).join("")}</div>`, { icon: "spyglass" }) : ""}</aside>
    </div>`;
  },
  linesHtml(e) { return e.actions.map((l, i) => { const p = NBP.parse(l); return `<div class="nbk-line">${itemIcon(p.icon)}<input class="input mono" data-x-input="kline" data-i="${i}" value="${esc(l)}" spellcheck="false"><button class="x-ic-btn" data-x-act="kup" data-x-arg="${i}">↑</button><button class="x-ic-btn" data-x-act="kdown" data-x-arg="${i}">↓</button><button class="x-ic-btn" data-x-act="kx" data-x-arg="${i}">${itemIcon("shears")}</button></div>`; }).join("") || `<p class="dim nbf-none">${t("x.nyxmobs.k.noActions")}</p>`; },
  previewHtml(e) { return NBP.lane({ id: e.id || "…", triggers: [`${e.trig}${e.arg ? ` ${e.arg}` : ""}`], steps: e.actions.filter(Boolean), cooldown: 0 }); },
  repaint(s) { const a = document.getElementById("nbk-actions"), p = document.getElementById("nbk-preview"); if (a) a.innerHTML = NBE.linesHtml(s.skEdit); if (p) p.innerHTML = NBE.previewHtml(s.skEdit); },
  body(e, dry) {
    const conds = {}; Object.entries(e.conds).forEach(([k, v]) => { if (v !== "" && v != null) conds[k] = v; });
    return { mob: e.mob, id: e.id, trigger: `${e.trig}${e.arg ? ` ${e.arg}` : ""}`, actions: e.actions.filter(Boolean), ...(e.chance !== "" ? { chance: Number(e.chance) } : {}), ...(e.cooldown !== "" ? { cooldown: e.cooldown } : {}), ...(Object.keys(conds).length ? { conditions: conds } : {}), ...(dry ? { dry: true } : {}) };
  },
  async openSkill(s, mob, id) {
    s.help = s.help || await X.get(NB.id, "skill/help");
    const m = await X.get(NB.id, `mob/${encodeURIComponent(mob)}`);
    s.skEdit = NBE.draftOf(mob, id || "", m && m.raw); s.skEdit.isNew = !id; X.render();
  },
  async saveSkill(s, dry) {
    const e = s.skEdit; e.err = []; e.yaml = null;
    const out = await NBE.raw("skill/save", NBE.body(e, dry));
    if (out && out.error) { e.err = NBE.fail(out); X.render(); return; }
    if (dry) { e.yaml = out.yaml || out.skill || ""; X.render(); return; }
    toast(t("x.nyxmobs.saved", { id: e.id })); s.skEdit = null;
    [s.skills, s.mobs] = await Promise.all([X.get(NB.id, "skills"), X.get(NB.id, "mobs")]); X.render();
  },

  /* ---------- points d'apparition ---------- */
  async spawnerDialog(s, p) {
    const pl = (api.state.online || [])[0] || {};
    const cur = p || { id: "", mob: (NB.mobs(s)[0] || {}).id || "", world: pl.world || "world", x: Math.round(pl.x ?? 0), y: Math.round(pl.y ?? 64), z: Math.round(pl.z ?? 0), radius: 4, max: 3, interval: 200 };
    const v = await X.dialog({ title: t(p ? "x.nyxmobs.e.spEdit" : "x.nyxmobs.e.spNew"), icon: "spawner", ok: t("x.save"), body: `${p ? "" : X.f.text("id", t("x.nyxmobs.f.id"), "", { mono: true })}${X.f.select("mob", t("x.nyxmobs.tab.mobs"), cur.mob, NB.mobs(s).map((m) => [m.id, NB.name(m)]))}${X.f.text("world", t("x.nyxpack.x.world"), cur.world)}${X.f.xyz("at", t("x.nyxpack.x.where"), [cur.x, cur.y, cur.z])}${X.f.num("radius", t("x.nyxmobs.e.radius"), cur.radius, { min: 0, max: 64 })}${X.f.num("max", t("x.nyxmobs.e.max"), cur.max, { min: 1, max: 100 })}${X.f.num("interval", t("x.nyxmobs.e.interval"), cur.interval, { min: 20, max: 72000 })}`, check: (x) => (!p && !x.id ? t("x.nyxmobs.err.bad_id") : null) });
    if (!v) return;
    await X.post(NB.id, p ? "spawner/update" : "spawner/create", { id: p ? p.id : v.id, mob: v.mob, world: v.world, x: v.at[0], y: v.at[1], z: v.at[2], radius: v.radius, max: v.max, interval: v.interval });
    toast(t("x.saved")); s.spawners = await X.get(NB.id, "spawners"); s.spawnSel = p ? p.id : v.id; X.render();
  },
  actions: {
    egroup: (el, s) => { NBF.st(s).group = el.dataset.xArg; X.render(); },
    phadd: () => { const b = document.getElementById("nbe-phs"), n = b.children.length; b.insertAdjacentHTML("beforeend", NBE.phaseRow({ below: "50%" }, n)); },
    phdel: (el) => { el.closest(".nbe-ph").remove(); },
    phsave: async (el, s) => {
      const f = NBF.st(s), value = NBE.collectPhases(), box = document.getElementById("nbe-pherr"); box.innerHTML = "";
      const out = await NBE.raw("mob/set", { id: f.d.id, path: "bossbar.phases", value: value.length ? value : null });
      if (out && out.error) { box.innerHTML = NPX.problems(NBE.fail(out)); return; }
      NBE.setRaw(f.raw, "bossbar.phases", value.length ? value : null); toast(t("x.saved")); s.mobs = await X.get(NB.id, "mobs");
    },
    sknew: (el, s) => NBE.openSkill(s, s.skMob, null),
    skedit: (el, s) => NBE.openSkill(s, s.skMob, el.dataset.xArg),
    kcancel: (el, s) => { s.skEdit = null; X.render(); },
    kadd: (el, s) => { const m = (s.help.mechanics || []).find((x) => x.id === el.dataset.xArg); if (m) { s.skEdit.actions.push(m.example || m.id); NBE.repaint(s); } },
    kup: (el, s) => { const a = s.skEdit.actions, i = Number(el.dataset.xArg); if (i > 0) { [a[i - 1], a[i]] = [a[i], a[i - 1]]; NBE.repaint(s); } },
    kdown: (el, s) => { const a = s.skEdit.actions, i = Number(el.dataset.xArg); if (i < a.length - 1) { [a[i + 1], a[i]] = [a[i], a[i + 1]]; NBE.repaint(s); } },
    kx: (el, s) => { s.skEdit.actions.splice(Number(el.dataset.xArg), 1); NBE.repaint(s); },
    kdry: (el, s) => NBE.saveSkill(s, true),
    ksave: (el, s) => NBE.saveSkill(s, false),
    kdel: async (el, s) => {
      const e = s.skEdit; if (!await X.confirm({ title: t("x.remove"), text: t("x.nyxmobs.k.delText", { id: esc(e.id) }), ok: t("x.remove"), icon: "shears" })) return;
      await X.post(NB.id, "skill/remove", { mob: e.mob, id: e.id }); s.skEdit = null; [s.skills, s.mobs] = await Promise.all([X.get(NB.id, "skills"), X.get(NB.id, "mobs")]); toast(t("x.nyxmobs.k.removed")); X.render();
    },
    spnew: (el, s) => NBE.spawnerDialog(s, null),
    spedit: (el, s) => NBE.spawnerDialog(s, (s.spawners || []).find((p) => p.id === el.dataset.xArg)),
    spdel: async (el, s) => {
      if (!await X.confirm({ title: t("x.remove"), text: t("x.nyxmobs.e.spDel", { id: esc(el.dataset.xArg) }), ok: t("x.remove"), icon: "shears" })) return;
      await X.post(NB.id, "spawner/remove", { id: el.dataset.xArg }); s.spawners = await X.get(NB.id, "spawners"); if (s.spawnSel === el.dataset.xArg) s.spawnSel = null; X.render();
    },
    killtype: async (el, s) => {
      const m = NB.sel(s); if (!m) return;
      if (!await X.confirm({ title: t("x.nyxmobs.killAll"), text: t("x.nyxmobs.e.killType", { name: esc(NB.name(m)) }), ok: t("x.remove"), icon: "tnt" })) return;
      const out = await X.post(NB.id, "killtype", { mob: m.id }); toast(t("x.nyxmobs.e.killed", { n: (out && out.removed) ?? 0 })); s.active = await X.get(NB.id, "active"); X.render();
    },
  },
  inputs: {
    kid: (v, el, s) => { s.skEdit.id = v.toLowerCase().replace(/[^a-z0-9_]/g, "_"); },
    ktrig: (v, el, s) => { s.skEdit.trig = v; s.skEdit.arg = ""; X.render(); },
    karg: (v, el, s) => { s.skEdit.arg = v.trim(); },
    kchance: (v, el, s) => { s.skEdit.chance = v; },
    kcd: (v, el, s) => { s.skEdit.cooldown = v.trim(); },
    kline: (v, el, s) => { s.skEdit.actions[Number(el.dataset.i)] = v; const p = document.getElementById("nbk-preview"); if (p) p.innerHTML = NBE.previewHtml(s.skEdit); },
    kcond: (v, el, s) => { const c = (s.help.conditions || []).find((x) => x.key === el.dataset.k); s.skEdit.conds[el.dataset.k] = c && c.type === "list" ? v.split(",").map((x) => x.trim()).filter(Boolean) : c && c.type === "number" ? (v === "" ? "" : Number(v)) : v; },
    kmech: (v, el, s) => { s.mechQ = v.trim().toLowerCase(); const b = document.getElementById("nbk-mechs"), q = s.mechQ; if (b) [...b.children].forEach((x) => { x.hidden = q && !x.textContent.toLowerCase().includes(q) && !x.dataset.xArg.includes(q); }); },
  },
};
document.addEventListener("change", (e) => { const el = e.target.closest && e.target.closest("[data-nbe]"); if (el) NBE.commit(el).catch((er) => X.fail(NB.id, er)); });
