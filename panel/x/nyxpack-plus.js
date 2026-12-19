/* NyxCore — page NyxPack : édition complète d'une entrée (son YAML, vérifié par le vrai chargeur), glyphes, palettes, montrer un
   texte à un joueur, poser un meuble. Tout passe par les routes du plugin : mêmes contrôles que ses commandes, écrit au journal. */
"use strict";

const NPX = {
  /** entry/save et glyph/save répondent 200 avec { error, problems } : on veut les phrases du chargeur. */
  raw: (route, body) => (api.mode !== "live" ? X.post("nyxpack", route, body) : api.post(`/api/module/NyxPack/${route}`, body)),
  problems: (list) => (list && list.length ? `<ul class="md-problems npx-problems">${list.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""),
  yamlField: (text, label) => `<label class="x-field wide npx-yaml"><span>${label}</span><textarea class="input mono" name="yaml" rows="18" spellcheck="false">${esc(text)}</textarea></label>`,
  /** Tout ce qu'une entrée sait faire : on modifie son vrai bloc YAML ; un refus du chargeur rouvre la fenêtre avec ses phrases. */
  async entry(s, id, title) {
    const d = await X.get("nyxpack", `entry/${encodeURIComponent(id)}`);
    let text = d.yaml, problems = [];
    for (;;) {
      const v = await X.dialog({ title: esc(title || d.id), lead: t("x.nyxpack.x.entryLead"), icon: "writable_book", wide: true, ok: t("x.save"), body: `${NPX.problems(problems)}${NPX.yamlField(text, esc(d.file || ""))}` });
      if (!v) return false;
      text = v.yaml;
      const out = await NPX.raw("entry/save", { id: d.id, yaml: text });
      if (out && out.error === "invalid") { problems = out.problems || [t("x.nyxpack.err.invalid")]; continue; }
      if (out && out.error) { problems = [X.errText("nyxpack", new Error(out.error)), ...(out.detail ? [String(out.detail)] : [])]; continue; }
      toast(t("x.saved")); CUST.later("nyxpack");
      return true;
    }
  },
  who: () => NAMES[0] || (api.me && api.me.name) || "",
  spot() { const p = (api.state.online || []).find((x) => x.name === NPX.who()) || {}; return { world: p.world || "world", at: [Math.round(p.x ?? 0), Math.round(p.y ?? 64), Math.round(p.z ?? 0)] }; },
  async place(s, it) {
    const here = NPX.spot();
    const v = await X.dialog({ title: t("x.nyxpack.x.placeTitle", { name: esc(CUST.plain(it.name) || it.id) }), icon: "armor_stand", ok: t("x.nyxpack.x.place"), body: `${X.f.text("world", t("x.nyxpack.x.world"), here.world)}${X.f.xyz("at", t("x.nyxpack.x.where"), here.at)}${X.f.num("yaw", t("x.nyxpack.x.yaw"), 0, { min: -180, max: 180, step: 15 })}` });
    if (!v) return;
    await X.post("nyxpack", "place", { furniture: it.id, world: v.world, x: v.at[0], y: v.at[1], z: v.at[2], yaw: v.yaw });
    toast(t("x.nyxpack.x.placed", { name: CUST.plain(it.name) || it.id }));
  },
  async show(text) {
    const v = await X.dialog({ title: t("x.nyxpack.x.showTitle"), icon: "name_tag", ok: t("x.nyxpack.x.show"), body: `${X.f.player("player", t("x.nyxpack.wall.for"), NPX.who())}${X.f.select("where", t("x.nyxpack.x.showWhere"), "chat", ["chat", "actionbar", "title"].map((k) => [k, t(`x.nyxpack.x.w.${k}`)]))}${X.f.text("text", t("x.nyxpack.x.text"), text || "", { wide: true, mono: true, max: 256 })}`, check: (x) => (!x.text ? t("x.err.text") : !x.player ? t("x.err.text") : null) });
    if (!v) return;
    await X.post("nyxpack", "show", { player: v.player, where: v.where, text: v.text });
    toast(t("x.nyxpack.x.shown", { player: v.player }));
  },

  /* ---------- glyphes ---------- */
  glyphTools: () => X.btn(t("x.nyxpack.x.glyphNew"), "npxglyph", { kind: "primary", icon: "painting" }),
  glyphExtra: (g) => `<button class="cust-code" data-x-act="npxentry" data-x-arg="${esc(g.id)}">${t("x.edit")}</button><button class="cust-code" data-x-act="npxshow" data-x-arg="${esc((g.codes || [])[0] || "")}">${t("x.nyxpack.x.show")}</button>`,
  async glyph(s) {
    let png = null, problems = [], last = { id: "", height: 8, ascent: 7, chat: true, permission: "", shadow: true };
    for (;;) {
      const p = NPX.dialogGlyph(last, problems, (x) => { png = x; });
      const v = await p; if (!v) return;
      last = v;
      if (!png) { problems = [t("x.nyxpack.x.glyphPng")]; continue; }
      const out = await NPX.raw("glyph/save", { id: v.id, png, height: v.height, ascent: v.ascent, chat: v.chat, permission: v.permission || undefined, shadow: v.shadow });
      if (out && out.error) { problems = out.problems || [X.errText("nyxpack", new Error(out.error)), ...(out.detail ? [String(out.detail)] : [])]; continue; }
      toast(t("x.saved"));
      for (const ms of [api.mode === "live" ? 2200 : 0, 5000]) setTimeout(async () => { try { s.glyphs = await X.get("nyxpack", "glyphs"); s.glyphMap = null; if (X.cur().tab === "glyphs") X.render(); } catch { /* plus tard */ } }, ms); // le pack se reconstruit d'abord
      return;
    }
  },
  dialogGlyph(v, problems, onPng) {
    const out = X.dialog({ title: t("x.nyxpack.x.glyphNew"), lead: t("x.nyxpack.x.glyphLead"), icon: "painting", ok: t("x.save"),
      body: `${NPX.problems(problems)}<label class="npx-drop wide"><input type="file" accept="image/png" id="npx-png" hidden><img id="npx-png-img" alt="" hidden><span>${t("x.nyxpack.x.glyphDrop")}</span></label>${X.f.text("id", t("x.nyxpack.rec.id"), v.id, { mono: true })}${X.f.num("height", t("x.nyxpack.x.height"), v.height, { min: 1, max: 256 })}${X.f.num("ascent", t("x.nyxpack.x.ascent"), v.ascent, { min: -256, max: 256 })}${X.f.toggle("chat", t("x.nyxpack.x.chat"), v.chat, t("x.nyxpack.x.chatHint"))}${X.f.toggle("shadow", t("x.nyxpack.x.shadow"), v.shadow)}${X.f.text("permission", t("x.nyxpack.x.permission"), v.permission, { mono: true })}`,
      check: (x) => (!x.id ? t("x.nyxpack.err.name") : null) });
    NPX.onPng = onPng;
    return out;
  },

  /* ---------- palettes ---------- */
  strip: (colors) => `<span class="npx-strip">${colors.map((c) => `<i style="background:${esc(c)}"></i>`).join("")}</span>`,
  palettesTab(s) {
    const list = s.palettes || [];
    return `<div class="me-top"><p class="dim me-lead">${t("x.nyxpack.x.palLead")}</p><div class="me-tools">${X.btn(t("x.nyxpack.x.palNew"), "npxpal", { kind: "primary", icon: "magenta_dye" })}</div></div>
      ${list.length ? `<div class="npx-pals">${list.map((p) => `<button class="npx-pal" data-x-act="npxpal" data-x-arg="${esc(p.id)}">${NPX.strip(p.colors)}<b>${esc(p.id)}</b><small>${t("x.nyxpack.x.colorsN", { n: p.colors.length })} · ${esc(p.file || "")}</small></button>`).join("")}</div>` : X.card(null, X.empty("x.nyxpack.x.palNone", "magenta_dye"))}`;
  },
  colorRow: (c) => `<span class="npx-c"><input type="color" value="${esc(c)}"><button type="button" data-npx-del aria-label="×">×</button></span>`,
  async palette(s, id) {
    const cur = (s.palettes || []).find((p) => p.id === id);
    let colors = null;
    const v = await X.dialog({ title: cur ? esc(cur.id) : t("x.nyxpack.x.palNew"), icon: "magenta_dye", ok: t("x.save"),
      body: `${cur ? "" : X.f.text("id", t("x.nyxpack.rec.id"), "", { mono: true })}<div class="x-field wide"><span>${t("x.nyxpack.x.colors")}</span><div class="npx-cs" id="npx-cs">${(cur ? cur.colors : ["#2b1a4a", "#7a4fd0", "#e9d8ff"]).map(NPX.colorRow).join("")}<button type="button" class="btn" data-npx-add>+</button></div><span class="npx-prev" id="npx-prev"></span></div>`,
      check: (x) => { colors = [...document.querySelectorAll("#npx-cs input[type=color]")].map((i) => i.value); return !cur && !x.id ? t("x.nyxpack.err.name") : colors.length < 2 ? t("x.nyxpack.err.color") : null; } });
    if (!v) return;
    await X.post("nyxpack", "palettes", { id: cur ? cur.id : v.id, colors });
    toast(t("x.saved")); s.palettes = await X.get("nyxpack", "palettes"); X.render();
  },
  actions: {
    npxentry: async (el, s) => { const it = el.dataset.xArg ? { id: el.dataset.xArg } : CUST.sel(s, CUST.tab()); if (it) await NPX.entry(s, it.id, it.name ? CUST.plain(it.name) : it.id); },
    npxplace: (el, s) => { const it = CUST.sel(s, CUST.tab()); if (it) return NPX.place(s, it); },
    npxshow: (el) => NPX.show(el.dataset.xArg || ""),
    npxglyph: (el, s) => NPX.glyph(s),
    npxpal: (el, s) => NPX.palette(s, el.dataset.xArg),
  },
};
document.addEventListener("change", (e) => {
  if (e.target.id !== "npx-png") return;
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { NPX.onPng && NPX.onPng(r.result); const i = document.getElementById("npx-png-img"); if (i) { i.src = r.result; i.hidden = false; } };
  r.readAsDataURL(f);
});
const npxPrev = () => { const b = document.getElementById("npx-prev"); if (b) b.innerHTML = NPX.strip([...document.querySelectorAll("#npx-cs input[type=color]")].map((i) => i.value)); };
document.addEventListener("input", (e) => { if (e.target.closest && e.target.closest("#npx-cs")) npxPrev(); });
document.addEventListener("click", (e) => {
  if (!e.target.closest) return;
  if (e.target.closest("[data-npx-add]")) { e.preventDefault(); const b = e.target.closest("[data-npx-add]"); b.insertAdjacentHTML("beforebegin", NPX.colorRow("#808080")); npxPrev(); }
  if (e.target.closest("[data-npx-del]")) { e.preventDefault(); e.target.closest(".npx-c").remove(); npxPrev(); }
});
