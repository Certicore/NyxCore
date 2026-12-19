/* NyxCore — page Vault (1.3, voir x/x.js).

   Onglet Économie : fournisseur et monnaie, argent en circulation, podium et classement des plus riches (têtes, jauges
   d'une seule couleur), fiche d'un joueur (même hors ligne) pour donner, retirer ou fixer son solde, et les derniers
   mouvements d'argent du journal du panneau (lu dans /api/audit, filtré).
   Onglet Fournisseurs : ce qui est inscrit sur Vault (économie, permissions, chat, avec leur plugin) et les groupes et
   préfixes tels que Vault les voit. API : VaultPage.java. */
"use strict";

const vaId = "vault";
const VA_C = "#eab308";
const VA_PODIUM = [["gold_block", "#f5c74b"], ["iron_block", "#cfd8e3"], ["copper_block", "#e0874f"]];
const vaShown = (s) => ((s.rich || {}).list || []).filter((r) => !s.q || r.name.toLowerCase().includes(s.q));
const vaRank = (s, name) => ((s.rich || {}).list || []).findIndex((r) => r.name === name) + 1;

/* couleurs du jeu (&a, §l…) en HTML pour les préfixes, sans italique */
const VA_MC = { 0: "#000000", 1: "#0000aa", 2: "#00aa00", 3: "#00aaaa", 4: "#aa0000", 5: "#aa00aa", 6: "#ffaa00", 7: "#aaaaaa", 8: "#555555", 9: "#5555ff",
  a: "#55ff55", b: "#55ffff", c: "#ff5555", d: "#ff55ff", e: "#ffff55", f: "#ffffff" };
function vaLegacy(text) {
  let out = "", color = "", bold = false;
  for (const p of String(text || "").replace(/<[^<>]{1,40}>/g, "").split(/([&§](?:#[0-9a-fA-F]{6}|[0-9a-fk-orA-FK-OR]))/)) {
    const m = /^[&§](#[0-9a-fA-F]{6}|.)$/.exec(p);
    if (m) { const c = m[1].toLowerCase(); if (c.startsWith("#")) { color = c; bold = false; } else if (VA_MC[c]) { color = VA_MC[c]; bold = false; } else if (c === "l") bold = true; else if (c === "r") { color = ""; bold = false; } continue; }
    if (p) out += color || bold ? `<span style="${color ? `color:${color};` : ""}${bold ? "font-weight:800" : ""}">${esc(p)}</span>` : esc(p);
  }
  return out;
}

/** Derniers mouvements d'argent du journal du panneau (fiche joueur, page Vault, Nyxie…). */
function vaMoves() {
  const src = api.mode === "live" ? api.state.audit || [] : VA_DEMO.moves;
  const out = [];
  for (const e of src) {
    let m, kind = null, amount = null;
    if ((m = /^gave (.+) to$/.exec(e.action)) && !/^\d+ [A-Za-z0-9_:.\-]+$/.test(m[1]) && !/^kit /.test(m[1])) { kind = "give"; amount = m[1]; }
    else if ((m = /^took (.+) from$/.exec(e.action))) { kind = "take"; amount = m[1]; }
    else if ((m = /^set the balance to (.+) of$/.exec(e.action))) { kind = "set"; amount = m[1]; }
    if (kind) out.push({ ...e, kind, amount });
    if (out.length >= 14) break;
  }
  return out;
}

async function vaLoadRich(s, fresh) {
  s.rich = s.ov.economy ? await X.get(vaId, "rich", fresh ? { fresh: "1" } : undefined) : null;
}
async function vaOpen(s, name) {
  s.sel = name; s.bal = null; X.render();
  try { s.bal = await X.get(vaId, `balance/${encodeURIComponent(name)}`); } catch (er) { s.sel = null; X.fail(vaId, er); }
  X.render();
}

X.def(vaId, {
  name: "Vault", color: VA_C, icon: "gold_ingot", photo: "nyx-tableau",
  async load(s) {
    s.ov = await X.get(vaId, "overview");
    await vaLoadRich(s);
  },
  kpis: (s) => {
    const r = s.rich, top = r && r.list[0];
    return [["gold_ingot", r ? r.totalText : "—", t("x.vault.kpi.total")], ["gold_block", top ? top.text : "—", t("x.vault.kpi.top")],
      ["totem_of_undying", r ? r.counted : 0, t("x.vault.kpi.accounts")], ["sunflower", r ? r.averageText : "—", t("x.vault.kpi.average")]];
  },
  tabs: [
    { id: "economy", icon: "gold_ingot", label: "x.vault.tab.economy", render: vaEcoTab },
    { id: "providers", icon: "redstone_torch", label: "x.vault.tab.providers", load: async (s) => { s.prov = await X.get(vaId, "providers"); }, render: vaProvTab },
  ],
  actions: {
    pick: (el, s) => (s.sel === el.dataset.xArg ? (s.sel = null, X.render()) : vaOpen(s, el.dataset.xArg)),
    open: (el, s) => {
      const inp = document.getElementById("va-who"), name = (inp && inp.value.trim()) || "";
      if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) { toast(t("x.err.player"), true); return; }
      vaOpen(s, name);
    },
    close: (el, s) => { s.sel = null; s.bal = null; X.render(); },
    refresh: async (el, s) => { await vaLoadRich(s, true); toast(t("x.vault.refreshed")); X.render(); },
    quick: (el) => { const i = document.getElementById("va-amount"); if (i) { i.value = el.dataset.xArg; i.focus(); } },
    give: (el, s) => vaWrite(s, "give"),
    take: (el, s) => vaWrite(s, "take"),
    set: (el, s) => vaWrite(s, "set"),
  },
  inputs: {
    search: (v, el, s) => { s.q = v.trim().toLowerCase(); X.swap("va-rich", vaRichRows(s)); },
  },
  demo: vaDemo,
});

/* ---------- écritures ---------- */
async function vaWrite(s, op) {
  const inp = document.getElementById("va-amount"), amount = Number(inp && inp.value);
  if (!isFinite(amount) || amount < 0 || (op !== "set" && amount <= 0) || amount > 1e12) { toast(t("x.vault.err.amount"), true); return; }
  if (op === "set" && !await X.confirm({ title: t("x.vault.setTitle", { name: esc(s.bal.name) }), text: t("x.vault.setText", { amount: esc(fmtNum(amount, s.ov.economy.digits || 0)) }),
    ok: t("x.vault.set"), danger: false, icon: "anvil" })) return;
  const out = await X.post(vaId, `${op}/${encodeURIComponent(s.bal.name)}`, { amount });
  if (out && out.text) s.bal = out;
  await vaLoadRich(s, true).catch(() => {});
  if (api.mode === "live") await api.refreshAudit().catch(() => {});
  toast(t(`x.vault.done.${op}`, { name: s.bal.name, amount: s.bal.text }));
  X.render();
}

/* ---------- onglet Économie ---------- */
function vaEcoTab(s) {
  const eco = s.ov.economy;
  if (!eco) return X.card(null, X.empty("x.vault.noEco", "barrier"));
  const r = s.rich || { list: [] };
  return `${vaCurrency(s)}
  <div class="x-split">
    <div class="va-left">
      ${X.card(t("x.vault.rich"), `${vaPodium(s)}<div data-x-part="va-rich">${vaRichRows(s)}</div>
        <p class="dim va-foot">${r.capped ? t("x.vault.capped", { n: fmtNum(r.counted), all: fmtNum(r.known) }) : t("x.vault.counted", { n: fmtNum(r.counted) })} · ${t("x.vault.cache", { when: esc(ago(r.at || Date.now())) })}</p>`,
        { icon: "gold_block", tools: `${X.search("search", s.q, t("x.vault.search"))}${X.btn(t("x.refresh"), "refresh", { icon: "clock" })}` })}
      ${X.card(t("x.vault.moves"), vaMoveRows(), { icon: "writable_book" })}
    </div>
    ${s.sel ? (s.bal ? vaDetail(s, s.bal) : `<aside class="card x-detail">${X.loading()}</aside>`) : vaIdle(s)}
  </div>`;
}
function vaCurrency(s) {
  const e = s.ov.economy;
  const cell = (icon, label, value) => `<div class="va-cur">${itemIcon(icon)}<span>${label}</span><b>${value}</b></div>`;
  return `<section class="card va-bank">
    <div class="va-coin">${itemIcon("gold_ingot")}</div>
    <div class="va-bank-txt"><small>${t("x.vault.provider")}</small><h3>${esc(e.name)}</h3><p>${t("x.vault.via", { plugin: esc(e.plugin || "?"), v: esc(e.version || "?") })}
      ${s.ov.vault ? ` · ${esc(s.ov.unlocked ? "VaultUnlocked" : "Vault")} ${esc(s.ov.vault)}` : ""}</p></div>
    <div class="va-curs">${cell("sunflower", t("x.vault.currency"), `${esc(e.singular || "—")} / ${esc(e.plural || "—")}`)}${cell("gold_nugget", t("x.vault.sample"), esc(e.sample || "—"))}
      ${cell("comparator", t("x.vault.digits"), fmtNum(e.digits || 0))}${cell("barrel", t("x.vault.banks"), e.banks ? t("x.yes") : t("x.no"))}</div>
  </section>`;
}
function vaPodium(s) {
  const top = ((s.rich || {}).list || []).slice(0, 3);
  if (!top.length) return "";
  const order = [1, 0, 2].filter((i) => top[i]); // 2e, 1er, 3e : le premier au centre, plus haut
  return `<div class="va-podium">${order.map((i) => {
    const p = top[i], [block, col] = VA_PODIUM[i];
    return `<button class="va-step s${i + 1} ${p.name === s.sel ? "on" : ""}" data-x-act="pick" data-x-arg="${esc(p.name)}" style="--p:${col}">
      <span class="va-crown">${i + 1}</span>${head(p.name, "head-48")}<b>${esc(p.name)}</b><em>${esc(p.text)}</em>
      <span class="va-block">${itemIcon(block)}</span></button>`;
  }).join("")}</div>`;
}
function vaRichRows(s) {
  const list = vaShown(s), max = ((s.rich || {}).list || [])[0];
  const top = max ? Math.max(max.balance, 1e-9) : 1;
  return X.rows(list, (p) => {
    const rank = vaRank(s, p.name);
    return X.row({
      who: p.name, act: "pick", arg: p.name, on: p.name === s.sel, r: rank <= 3 ? VA_PODIUM[rank - 1][1] : VA_C,
      title: `<span class="va-rank">#${rank}</span> ${esc(p.name)}${p.online ? ` <i class="va-dot" title="${esc(t("x.vault.online"))}"></i>` : ""}`,
      sub: `<span class="va-barw">${X.bar(p.balance, top, VA_C)}</span>`, meta: `<b class="va-amt">${esc(p.text)}</b>`,
    });
  }, s.q ? "x.noMatch" : "x.vault.noRich");
}
function vaMoveRows() {
  if (api.mode === "live" && !api.can("audit")) return X.empty("x.vault.noAudit", "barrier");
  const list = vaMoves();
  const icon = { give: "emerald", take: "redstone", set: "anvil" };
  return X.rows(list, (e) => X.row({
    who: e.target || "?", r: e.kind === "give" ? "#4ade80" : e.kind === "take" ? "#f87171" : VA_C,
    title: `<span class="va-mv ${e.kind}">${e.kind === "give" ? "+" : e.kind === "take" ? "−" : "="} ${esc(e.amount)}</span> ${esc(e.target || "?")}`,
    sub: t(`x.vault.mv.${e.kind}`, { who: esc(e.who || "?") }) + (e.via ? ` · ${esc(e.via)}` : ""),
    meta: `${itemIcon(icon[e.kind], "va-mvi")}<span class="dim">${esc(ago(e.time))}</span>`,
  }), "x.vault.noMoves");
}
function vaIdle(s) {
  const r = s.rich || {};
  return `<aside class="card x-detail va-idle" style="--r:${VA_C}">
    <div class="x-detail-art"><div class="x-detail-glow"></div>${itemIcon("gold_ingot")}</div>
    <h2>${t("x.vault.manage")}</h2><p class="x-detail-sub">${t("x.vault.manageLead")}</p>
    <div class="va-find"><input class="input" id="va-who" list="x-players" maxlength="16" placeholder="${esc(t("x.playerPh"))}" autocomplete="off" spellcheck="false">
      ${X.btn(t("x.vault.open"), "open", { kind: "primary", icon: "spyglass" })}</div>
    <div class="x-stats">${X.stat(t("x.vault.kpi.total"), esc(r.totalText || "—"), "gold_ingot")}${X.stat(t("x.vault.kpi.average"), esc(r.averageText || "—"), "sunflower")}
      ${X.stat(t("x.vault.median"), esc(r.medianText || "—"), "comparator")}${X.stat(t("x.vault.kpi.accounts"), fmtNum(r.counted || 0), "totem_of_undying")}</div>
  </aside>`;
}
function vaDetail(s, b) {
  const r = s.rich || {}, rank = vaRank(s, b.name), total = r.total || 0, share = total > 0 ? b.balance / total : 0, digits = (s.ov.economy || {}).digits || 0;
  const quick = [10, 100, 1000, 10000];
  return X.detail({
    head: b.name, r: VA_C, title: b.name,
    sub: b.online ? `<span class="va-on">${t("x.vault.online")}</span>` : t("x.vault.offline"),
    tags: [rank ? X.tag(t("x.vault.rankN", { n: rank }), rank <= 3 ? "gold" : "") : X.tag(t("x.vault.unranked")), b.account === false ? X.tag(t("x.vault.noAccount"), "red") : ""].filter(Boolean),
    stats: [[t("x.vault.balance"), `<span class="va-big">${esc(b.text)}</span>`, "gold_ingot"], [t("x.vault.share"), `${fmtNum(share * 100, 2)} %`, "comparator"]],
    body: `<div class="va-share">${X.bar(share, 1, VA_C)}</div>
      <div class="va-sec"><h4>${t("x.vault.change")}</h4>
        <div class="va-op"><input class="input" type="number" id="va-amount" min="0" step="${digits ? 1 / Math.pow(10, digits) : 1}" placeholder="0" value="100">
          <span class="va-chips">${quick.map((q) => `<button type="button" data-x-act="quick" data-x-arg="${q}">${fmtNum(q)}</button>`).join("")}</span></div>
        <div class="va-ops">${X.btn(t("x.give"), "give", { kind: "primary", icon: "emerald" })}${X.btn(t("x.vault.take"), "take", { icon: "redstone" })}${X.btn(t("x.vault.set"), "set", { icon: "anvil" })}</div>
        <p class="dim va-hint">${t("x.vault.opHint")}</p></div>`,
    actions: X.btn(t("x.vault.close"), "close", { kind: "ghost" }),
  });
}

/* ---------- onglet Fournisseurs ---------- */
function vaProvTab(s) {
  const p = s.prov || { services: [], groups: [] }, ov = s.ov;
  const ICON = { economy: "gold_ingot", permission: "name_tag", chat: "oak_sign", other: "redstone_torch" };
  const card = (kind, reg) => `<section class="card va-prov ${reg ? "" : "off"}">
    <div class="va-prov-ic">${itemIcon(ICON[kind])}</div>
    <div><small>${t(`x.vault.kind.${kind}`)}</small><h3>${reg ? esc(reg.name) : t("x.vault.nothing")}</h3>
      <p>${reg ? t("x.vault.via", { plugin: esc(reg.plugin || "?"), v: esc(reg.version || "?") }) : t(`x.vault.need.${kind}`)}</p></div>
    ${reg ? X.tag(t("x.vault.active"), "green") : X.tag(t("x.vault.missing"), "red")}</section>`;
  return `<div class="va-provs">${card("economy", ov.economy)}${card("permission", ov.permission)}${card("chat", ov.chat)}</div>
  <div class="x-cols">
    ${X.card(t("x.vault.services"), X.rows(p.services || [], (r) => X.row({
      icon: ICON[r.kind] || "redstone_torch", r: r.active ? "#4ade80" : "#6b6772", title: esc(r.name),
      sub: `${t(`x.vault.kind.${r.kind}`)} · ${esc(r.plugin || "?")} ${esc(r.version || "")}`,
      meta: `${X.tag(esc(r.api), r.api === "VaultUnlocked" ? "ether" : "blue")}${X.tag(esc(r.priority || ""))}${r.active ? X.tag(t("x.vault.active"), "green") : ""}`,
    }), "x.vault.noServices"), { icon: "redstone_torch" })}
    ${X.card(t("x.vault.groups"), p.groupSupport ? X.rows(p.groups || [], (g) => X.row({
      icon: "name_tag", r: VA_C, title: esc(g.name),
      sub: g.prefix || g.suffix ? `<span class="va-prefix">${vaLegacy(g.prefix || "")}<span class="dim">${esc(g.name)}</span>${vaLegacy(g.suffix || "")}</span>` : t("x.vault.noPrefix"),
      meta: X.tag(t("x.vault.onlineN", { n: g.players || 0 }), g.players ? "green" : ""),
    }), "x.vault.noGroups") : X.empty(p.groupSupport === false && ov.permission ? "x.vault.noGroupSupport" : "x.vault.noPerms", "name_tag"),
      { icon: "name_tag", tools: p.chat ? "" : X.tag(t("x.vault.noChat")) })}
  </div>`;
}

/* ---------- maquette (sans plugin) : soldes qui bougent pour de vrai ---------- */
const VA_DEMO = (() => {
  const now = Date.now(), m = 60e3;
  const names = ["Lunaria", "Kryos", "Hugo", "Mira_", "xXNoctisXx", "Batoo", "Elowen", "Sefa", "Tarkan", "Pixel42", "Orion_", "Rhune", "Vexy", "Mewmew", "OldTimer", "Nyxia_", "Brumm", "Calypso"];
  const base = [184250.5, 97310, 76420.75, 54300, 41875.2, 33120, 25990, 19840.4, 15200, 11780, 8420.5, 6100, 4320, 2875.25, 1980, 1240, 610, 95];
  return {
    bal: Object.fromEntries(names.map((n, i) => [n, base[i]])),
    moves: [["Hugo", "gave $500.00 to", "Mira_", 3], ["Lunaria", "took $120.00 from", "Pixel42", 14], ["Hugo", "set the balance to $10,000.00 of", "Tarkan", 42],
      ["Kryos", "gave 16 emerald to", "Mira_", 48], ["Nyxie", "gave $250.00 to", "Elowen", 95], ["Hugo", "took $1,000.00 from", "xXNoctisXx", 180]]
      .map(([who, action, target, ago]) => ({ who, action, target, time: now - ago * m })),
  };
})();
const vaFmt = (v) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function vaDemoBal(name) {
  const D = VA_DEMO.bal, online = (api.state.online || []).some((p) => p.name === name);
  if (!(name in D)) D[name] = 0;
  return { name, online, account: true, balance: D[name], text: vaFmt(D[name]) };
}
function vaDemo(method, path, body) {
  const D = VA_DEMO, p = path.split("/").map((x) => decodeURIComponent(x)), online = (api.state.online || []).map((o) => o.name);
  if (method === "GET") {
    if (path === "overview") return { vault: "2.20.3", unlocked: true,
      economy: { name: "EssentialsX Economy", plugin: "Essentials", version: "2.22.0", priority: "normal", singular: "Dollar", plural: "Dollars", digits: 2, banks: false, sample: "$1,234.50" },
      permission: { name: "LuckPerms", plugin: "LuckPerms", version: "5.5.71", priority: "highest" }, chat: { name: "LuckPerms", plugin: "LuckPerms", version: "5.5.71", priority: "highest" } };
    if (path === "rich") {
      const rows = Object.entries(D.bal).map(([name, balance]) => ({ name, balance, online: online.includes(name), text: vaFmt(balance) })).sort((a, b) => b.balance - a.balance);
      const total = rows.reduce((n, r) => n + r.balance, 0);
      return { list: rows.slice(0, 50), total, totalText: vaFmt(total), counted: rows.length, known: rows.length, capped: false, average: total / rows.length,
        averageText: vaFmt(total / rows.length), median: rows[rows.length >> 1].balance, medianText: vaFmt(rows[rows.length >> 1].balance), at: Date.now() - 20e3 };
    }
    if (p[0] === "balance") return vaDemoBal(p[1]);
    if (path === "providers") return { groupSupport: true, chat: true,
      services: [{ kind: "economy", name: "EssentialsX Economy", plugin: "Essentials", version: "2.22.0", priority: "normal", api: "Vault", service: "Economy", active: true },
        { kind: "economy", name: "Essentials Economy", plugin: "Essentials", version: "2.22.0", priority: "normal", api: "VaultUnlocked", service: "Economy", active: true },
        { kind: "permission", name: "LuckPerms", plugin: "LuckPerms", version: "5.5.71", priority: "highest", api: "Vault", service: "Permission", active: true },
        { kind: "permission", name: "SuperPerms", plugin: "Vault", version: "2.20.3", priority: "lowest", api: "Vault", service: "Permission", active: false },
        { kind: "chat", name: "LuckPerms", plugin: "LuckPerms", version: "5.5.71", priority: "highest", api: "Vault", service: "Chat", active: true }],
      groups: [["owner", "&4&l[Owner] &c", "", 1], ["admin", "&c[Admin] &f", "", 1], ["mod", "&9[Mod] &b", "", 2], ["builder", "&2[Builder] &a", "", 1], ["vip", "&6[VIP] &e", " &6✦", 3], ["default", "&7", "", 6]]
        .map(([name, prefix, suffix, players]) => ({ name, prefix, suffix: suffix || null, players })) };
    return undefined;
  }
  if (["give", "take", "set"].includes(p[0])) {
    const a = Number(body.amount) || 0, cur = vaDemoBal(p[1]).balance;
    if (p[0] === "take" && a > cur) throw new Error("funds");
    D.bal[p[1]] = Math.round((p[0] === "give" ? cur + a : p[0] === "take" ? cur - a : a) * 100) / 100;
    const verb = p[0] === "give" ? `gave ${vaFmt(a)} to` : p[0] === "take" ? `took ${vaFmt(a)} from` : `set the balance to ${vaFmt(a)} of`;
    D.moves.unshift({ who: api.me.name, action: verb, target: p[1], time: Date.now() });
    return vaDemoBal(p[1]);
  }
  return undefined;
}
