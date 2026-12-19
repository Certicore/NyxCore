/* NyxCore — page NyxMobs : la frise des compétences et la carte des points d'apparition. La frise lit les
   vraies lignes des compétences (trigger, actions, delay) ; la carte montre le vrai terrain, la zone du point d'apparition et
   les mobs vivants autour. */
"use strict";

const NBP = {
  VERBS: { particles: "firework_star", sound: "note_block", delay: "clock_00", projectile: "fire_charge", message: "paper", animation: "armor_stand", summon: "zombie_spawn_egg", damage: "iron_sword", heal: "golden_apple", leap: "feather", teleport: "ender_pearl", potion: "potion", command: "repeater", ignite: "flint_and_steel", knockback: "piston", pull: "fishing_rod", lightning: "lightning_rod", mount: "saddle", dismount: "saddle" },
  ALIAS: { particle: "particles", wait: "delay", shoot: "projectile", msg: "message", effect: "potion", tp: "teleport", cmd: "command", push: "knockback", ride: "mount" },
  trigIcon(x) {
    const k = String(x).toLowerCase();
    return k.startsWith("timer") || k.startsWith("every") ? "clock_00" : k.startsWith("spawn") ? "ender_eye" : k.includes("death") || k.includes("die") ? "bone" : k.includes("damaged") ? "shield" : k.includes("attack") || k.includes("hit") ? "iron_sword" : k.includes("target") ? "spyglass" : k.includes("interact") ? "lead" : k.includes("health") ? "red_dye" : "blaze_powder";
  },
  /** « delay 6t » → 0,3 s ; « delay 1s » → 1 s. */
  secs(arg) { const m = /^(\d+(?:\.\d+)?)(t|s|m)?$/.exec(String(arg || "")); if (!m) return 0; const n = Number(m[1]); return m[2] === "t" || !m[2] ? n / 20 : m[2] === "m" ? n * 60 : n; },
  parse(line) {
    const clean = String(line).trim(), parts = clean.split(/\s+/), raw0 = parts[0].replace(/^mm:/, "").toLowerCase(), verb = NBP.ALIAS[raw0] || raw0;
    const arg = (parts[1] || "").replace(/^["'<]|[>"']$/g, "");
    return { verb, arg: arg.includes("=") || arg.startsWith("<") || arg.startsWith("@") || parts[1]?.startsWith("\"") ? "" : arg, raw: clean, icon: NBP.VERBS[verb] || "blaze_powder", wait: verb === "delay" ? NBP.secs(parts[1]) : null };
  },
  /** « timer 160t » → « toutes les 8 s » ; « health-below 60% » → « sous 60% de vie ». */
  trigText(x) {
    const [k, v] = String(x).trim().split(/\s+/);
    if (k === "timer") return t("x.nyxmobs.t.timer", { s: fmtNum(NBP.secs(v), 1) });
    if (k === "health-below") return t("x.nyxmobs.t.below", { v: esc(v || "") });
    return tHas(`x.nyxmobs.t.${k}`) ? t(`x.nyxmobs.t.${k}`) : esc(String(x));
  },
  verbName: (v) => (tHas(`x.nyxmobs.v.${v}`) ? t(`x.nyxmobs.v.${v}`) : v),
  /** Les phases d'un boss, de sa pleine vie à la dernière. */
  phases(m) {
    const list = (m && m.phases) || []; if (!list.length) return "";
    const C = { red: "#f87171", yellow: "#f5c74b", green: "#54d35c", blue: "#60a5fa", purple: "#c084fc", pink: "#f472b6", white: "#e9e4ee" };
    return `<div class="nbp-phases"><div class="nbp-phase" style="--p:#54d35c"><b>${t("x.nyxmobs.plus.start")}</b><small>100 %</small></div>${list.map((p) => `<div class="nbp-phase" style="--p:${C[String(p.color || "").toLowerCase()] || "#a8a4ad"}"><b>${CUST.plain(p.name || "") || esc(p.below)}</b><small>${t("x.nyxmobs.t.below", { v: esc(p.below) })}${(p.skills || []).length ? ` · ${p.skills.map(esc).join(", ")}` : ""}</small></div>`).join("")}</div>`;
  },
  /** Tous les mobs : ceux qui ont des compétences d'abord (un mob sans compétence peut en recevoir une). */
  mobsWith(s) { const has = new Set((s.skills || []).map((k) => k.mob).filter(Boolean)); return [...NB.mobs(s).map((m) => m.id)].sort((a, b) => Number(has.has(b)) - Number(has.has(a))); },
  lane(k) {
    const steps = (k.steps || []).map(NBP.parse), total = steps.reduce((n, p) => n + (p.wait || 0), 0);
    return `<div class="nbp-lane">
      <div class="nbp-trig">${itemIcon(NBP.trigIcon((k.triggers || [])[0] || ""))}<div><b>${esc(k.id)}</b><small>${(k.triggers || []).map(NBP.trigText).join(" · ")}${total ? ` · ${t("x.nyxmobs.plus.lasts", { s: fmtNum(total, 1) })}` : ""}${k.cooldown ? `<span class="nbp-cd">${t("x.nyxmobs.plus.cooldown", { s: fmtNum(k.cooldown, 1) })}</span>` : ""}</small></div></div>
      <div class="nbp-steps">${k.mob ? `<button class="x-ic-btn nbp-edit" data-x-act="skedit" data-x-arg="${esc(k.id)}" title="${t("x.edit")}">${itemIcon("writable_book")}</button>` : ""}${steps.map((p) => (p.wait != null ? `<span class="nbp-wait" style="--w:${Math.min(120, 26 + p.wait * 34)}px" title="${esc(p.raw)}"><em>${fmtNum(p.wait, p.wait < 1 ? 2 : 1)} s</em></span>`
        : `<span class="nbp-step" title="${esc(p.raw)}">${itemIcon(p.icon)}<b>${esc(NBP.verbName(p.verb))}</b>${p.arg ? `<small>${esc(p.arg)}</small>` : ""}</span>`)).join("") || `<span class="dim">—</span>`}</div>
    </div>`;
  },
  skillsTab(s) {
    const mobs = NBP.mobsWith(s);
    if (!mobs.length) return X.card(t("x.nyxmobs.tab.skills"), X.rows(s.skills || [], (k) => X.row({ icon: "blaze_powder", title: esc(k.id) }), "x.nyxmobs.noSkills"), { icon: "blaze_powder" });
    if (s.skEdit) return NBE.editorHtml(s);
    if (!mobs.includes(s.skMob)) s.skMob = (NB.mobs(s).find((m) => m.boss && (s.skills || []).some((k) => k.mob === m.id)) || { id: mobs[0] }).id;
    const m = NB.mobs(s).find((x) => x.id === s.skMob), list = (s.skills || []).filter((k) => k.mob === s.skMob);
    return `<div class="nbp">
      <div class="nbp-mobs">${mobs.map((id) => { const x = NB.mobs(s).find((y) => y.id === id) || { id }; return `<button class="nms-pick ${id === s.skMob ? "on" : ""}" data-x-act="skmob" data-x-arg="${esc(id)}">${itemIcon(NB.egg(x))}<b>${esc(NB.name(x))}</b><small>${t("x.nyxmobs.plus.skillsN", { n: (s.skills || []).filter((k) => k.mob === id).length })}</small></button>`; }).join("")}</div>
      ${X.card(t("x.nyxmobs.plus.timeline", { name: esc(m ? NB.name(m) : s.skMob) }), `${NBP.phases(m)}${list.length ? `<div class="nbp-lanes">${list.map(NBP.lane).join("")}</div>` : X.empty("x.nyxmobs.noSkills", "blaze_powder")}`, { icon: "blaze_powder", tools: `<span class="x-pill">${t("x.nyxmobs.plus.real")}</span>${X.btn(t("x.nyxmobs.k.new"), "sknew", { kind: "primary", icon: "blaze_powder" })}` })}
    </div>`;
  },
  spawner(s) { const all = s.spawners || []; return all.find((p) => p.id === s.spawnSel) || all[0] || null; },
  spawnersAfter(s) {
    const p = NBP.spawner(s); if (!p) return;
    const r = Math.min(120, Math.max(32, Number(p.radius) + 20));
    const near = (s.active || []).filter((a) => a.world === p.world && Math.abs(a.x - p.x) <= r && Math.abs(a.z - p.z) <= r).slice(0, 24);
    const col = p.enabled ? "#54d35c" : "#a8a4ad";
    X.voxelDraw("nb-spawn", { page: NB.id, world: p.world, area: [Math.floor(p.x - r), Math.floor(p.z - r), Math.ceil(p.x + r), Math.ceil(p.z + r)],
      boxes: [{ id: "zone", min: [p.x - p.radius, p.y - 1, p.z - p.radius], max: [p.x + p.radius, p.y + 4, p.z + p.radius], color: col, label: "", on: true }],
      markers: [{ id: "spawn", at: [p.x, p.y + 1, p.z], color: col, icon: "spawner", label: p.id }, ...near.map((a, i) => ({ id: `m${i}`, at: [a.x, a.y + 1, a.z], color: "#f87171", icon: NB.egg(NB.mobs(s).find((m) => m.id === a.mob) || {}), label: `${CUST.plain(a.name || a.mob)} · ${Math.ceil(a.health)} / ${Math.ceil(a.maxHealth)}` }))] }).catch(() => {});
  },
  actions: {
    skmob: (el, s) => { s.skMob = el.dataset.xArg; X.render(); },
    spawnsel: (el, s) => { s.spawnSel = el.dataset.xArg; X.render(); },
  },
};
