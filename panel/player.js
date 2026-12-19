/* NyxCore — page joueur (skin en 3D, vie, inventaire, statistiques, actions) et fenêtres du panneau.
   Le skin vient de Mojang (adresse donnée par le serveur) ; hors ligne, Steve ou Alex. */
"use strict";

/* ---------- textures d'objets et de blocs (index généré à l'extraction) ---------- */
const TEX = { item: new Set(), block: new Set(), ready: null };
TEX.ready = fetch("assets/mc/textures.json").then((r) => r.json())
  .then((j) => { j.item.forEach((i) => TEX.item.add(i)); j.block.forEach((b) => TEX.block.add(b)); }).catch(() => {});
/** Objets sans texture à eux dans le jeu (même image qu'un autre, ou dessinés par un modèle). */
const TEX_ALIAS = { enchanted_golden_apple: "golden_apple", debug_stick: "stick", knowledge_book: "book" };
function texUrl(id) {
  id = TEX_ALIAS[id] || id;
  if (TEX.item.has(id)) return `assets/mc/item/${id}.png`;
  for (const v of [id, `${id}_side`, `${id}_front`, `${id}_top`]) if (TEX.block.has(v)) return `assets/mc/block/${v}.png`;
  return null;
}
/** Icône d'objet : la texture du jeu (première image des textures animées), sinon le nom abrégé. */
function itemIcon(id, cls = "") {
  const url = texUrl(id);
  return url ? `<span class="mci ${cls}" style="background-image:url('${esc(url)}')"></span>` : `<span class="abbr">${esc(id.replace(/_/g, " ").slice(0, 3))}</span>`;
}
const niceName = (id) => id.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
function slotCell(it, cls = "") {
  if (!it) return `<div class="mslot ${cls}"></div>`;
  return `<div class="mslot ${cls} ${it.enchanted ? "ench" : ""}" title="${esc(it.name || niceName(it.id))}">${itemIcon(it.id)}${it.amount > 1 ? `<b>${it.amount}</b>` : ""}</div>`;
}

/* ---------- skin en 3D (CSS) ---------- */
/* chaque partie : taille [l, h, p] et origine de sa texture dans le skin 64×64 (disposition standard de Minecraft) */
function skinParts(slim) {
  const a = slim ? 3 : 4;
  return [
    { id: "head", size: [8, 8, 8], uv: [0, 0], pos: [0, 4, 0], over: [32, 0] },
    { id: "body", size: [8, 12, 4], uv: [16, 16], pos: [0, 14, 0], over: [16, 32] },
    { id: "arm-r", size: [a, 12, 4], uv: [40, 16], pos: [-(4 + a / 2), 14, 0], over: [40, 32], pivot: true },
    { id: "arm-l", size: [a, 12, 4], uv: [32, 48], pos: [4 + a / 2, 14, 0], over: [48, 48], pivot: true },
    { id: "leg-r", size: [4, 12, 4], uv: [0, 16], pos: [-2, 26, 0], over: [0, 32], pivot: true },
    { id: "leg-l", size: [4, 12, 4], uv: [16, 48], pos: [2, 26, 0], over: [0, 48], pivot: true },
  ];
}
const S = 9; // pixels d'écran par pixel de skin
function box(url, [w, h, d], [u, v], inflate = 0) {
  const k = 1 + inflate; // calque extérieur : un peu plus grand
  const W = w * S * k, H = h * S * k, D = d * S * k;
  const face = (fw, fh, fu, fv, tf) => `<i style="width:${fw}px;height:${fh}px;margin:${-fh / 2}px 0 0 ${-fw / 2}px;background-image:url('${esc(url)}');background-size:${64 * S * k}px ${64 * S * k}px;background-position:${-fu * S * k}px ${-fv * S * k}px;transform:${tf}"></i>`;
  return [
    face(W, H, u + d, v + d, `translateZ(${D / 2}px)`),                       // devant
    face(W, H, u + 2 * d + w, v + d, `rotateY(180deg) translateZ(${D / 2}px)`), // derrière
    face(D, H, u, v + d, `rotateY(-90deg) translateZ(${W / 2}px)`),            // côté droit du personnage (à gauche à l'écran)
    face(D, H, u + d + w, v + d, `rotateY(90deg) translateZ(${W / 2}px)`),     // côté gauche
    face(W, D, u + d, v, `rotateX(90deg) translateZ(${H / 2}px)`),             // dessus
    face(W, D, u + d + w, v, `rotateX(-90deg) translateZ(${H / 2}px) rotateZ(180deg)`), // dessous
  ].join("");
}
function skin3d(url, slim) {
  const parts = skinParts(slim).map((p) => {
    const [x, y, z] = p.pos, [, h] = p.size;
    const inner = `<div class="sk-box">${box(url, p.size, p.uv)}</div><div class="sk-box sk-over">${box(url, p.size, p.over, p.id === "head" ? .14 : .08)}</div>`;
    // les membres pivotent à l'épaule ou à la hanche
    return p.pivot
      ? `<div class="sk-part sk-${p.id}" style="transform:translate3d(${x * S}px,${(y - h / 2) * S}px,${z * S}px)"><div class="sk-swing" style="transform:translateY(${(h / 2) * S}px)">${inner}</div></div>`
      : `<div class="sk-part sk-${p.id}" style="transform:translate3d(${x * S}px,${y * S}px,${z * S}px)">${inner}</div>`;
  }).join("");
  return `<div class="sk-stage" data-skin-stage><div class="sk-rot"><div class="sk-model">${parts}</div></div></div>`;
}
/* rotation à la souris (glisser), sinon rotation lente */
let skDrag = null;
document.addEventListener("pointerdown", (e) => {
  const st = e.target.closest("[data-skin-stage]"); if (!st) return;
  const rot = st.querySelector(".sk-rot");
  const cur = Number(rot.dataset.ry || 0) || (performance.now() / 60) % 360;
  skDrag = { rot, x: e.clientX, y: e.clientY, ry: cur, rx: Number(rot.dataset.rx || -8) };
  rot.classList.add("held"); st.setPointerCapture(e.pointerId);
});
document.addEventListener("pointermove", (e) => {
  if (!skDrag) return;
  const ry = skDrag.ry + (e.clientX - skDrag.x) * .6, rx = Math.max(-35, Math.min(25, skDrag.rx - (e.clientY - skDrag.y) * .3));
  skDrag.rot.dataset.ry = ry; skDrag.rot.dataset.rx = rx;
  skDrag.rot.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
});
document.addEventListener("pointerup", () => { skDrag = null; });

/* ---------- page joueur ---------- */
let playerData = null;
async function loadPlayer(name) {
  await TEX.ready; // aussi : laisse la page de chargement se poser avant de la remplacer
  const row = api.state.online.find((x) => x.name === name);
  let d;
  if (api.mode === "live") {
    try { d = await api.get(`/api/players/${encodeURIComponent(name)}`); } catch { d = null; }
  } else if (row) {
    const demo = ["diamond_sword", "bow", "golden_apple", "torch", "cooked_beef", "ender_pearl", "oak_log", null, "spyglass"];
    d = { name, level: 31, exp: .62, firstPlayed: Date.now() - 41 * 864e5, skin: null, slim: false, selected: 0,
      inventory: demo.map((id, i) => id && { slot: i, id, amount: [1, 1, 12, 64, 23, 16, 48, 0, 1][i], enchanted: i === 0 }).filter(Boolean)
        .concat([{ slot: 9, id: "arrow", amount: 64 }, { slot: 10, id: "cobblestone", amount: 64 }, { slot: 14, id: "diamond", amount: 9 }, { slot: 20, id: "experience_bottle", amount: 32 }]),
      armor: [{ id: "diamond_boots", amount: 1, enchanted: true }, { id: "iron_leggings", amount: 1 }, { id: "diamond_chestplate", amount: 1 }, { id: "netherite_helmet", amount: 1, enchanted: true }],
      offhand: { id: "shield", amount: 1 }, stats: { deaths: 7, mobKills: 1342, playerKills: 12, walkedKm: 84.2, jumps: 15230 },
      extras: { money: { balance: 1250.5, text: "$1,250.50" },
        groups: { primary: "vip", prefix: "[VIP]", list: [{ name: "default", expires: 0, weight: 0 }, { name: "vip", expires: Date.now() + 12 * 864e5 + 3e6, weight: 10 }] },
        essentials: { nick: name === "Hugo" ? null : `~${name.slice(0, 5)}`, homes: [{ name: "base", world: "world", x: 214, y: 71, z: -388 }, { name: "mine", world: "world", x: -1022, y: -42, z: 615 }] } } };
  }
  playerData = d && row ? { ...row, ...d } : null;
  if (location.hash.startsWith("#/joueur/")) refreshContent(V.joueur, encodeURIComponent(name));
}
function hearts(v, full, half, empty) {
  return Array.from({ length: 10 }, (_, i) => {
    const n = v - i * 2;
    return `<span class="hud-ic" style="background-image:url('assets/mc/hud/${empty}.png')">${n >= 2 ? `<span style="background-image:url('assets/mc/hud/${full}.png')"></span>` : n >= 1 ? `<span style="background-image:url('assets/mc/hud/${half}.png')"></span>` : ""}</span>`;
  }).join("");
}
/* ---------- intégrations sur la fiche : argent (Vault), groupes (LuckPerms), homes (Essentials) ---------- */
/** Un droit par sorte d'action, comme côté plugin (Api.java) ; le reste (tp, soin, message, warp, expulser) : players.manage. */
const ACT_RIGHT = { give: "players.give", gamemode: "players.gamemode", money: "players.money", group: "players.groups", spawn: "mobs" };
const canAct = (a) => api.mode !== "live" || api.can(ACT_RIGHT[a] || "players.manage");
/** Jours restants d'un groupe temporaire (au moins 1 tant qu'il court). */
const daysLeft = (ms) => Math.max(1, Math.ceil((ms - Date.now()) / 864e5));
/** Cartes (lux.css) : une couleur par carte (--c), l'objet du jeu qui flotte, le chiffre qui défile. */
function ppExtras(name, x) {
  const cards = [], off = (a) => (canAct(a) ? "" : "disabled");
  const top = (label, src) => `<div class="lux-top"><span class="label">${label}</span>${src ? `<span class="lux-src">${esc(src)}</span>` : ""}</div>`;
  if (x.money) cards.push(`
    <div class="card lux px fx-spot">
      ${top(t("pp.money"), api.integ.money || "Vault")}
      <div class="px-hero">${itemIcon("gold_ingot", "lux-item")}<b class="lux-big" data-count="${Number(x.money.balance) || 0}" data-count-key="money:${esc(name)}" data-text="${esc(x.money.text)}">${esc(x.money.text)}</b></div>
      <div class="px-foot"><button class="btn lux-main" data-money="give" ${off("money")}>+ ${t("money.give")}</button><button class="btn ghost" data-money="take" ${off("money")}>− ${t("money.take")}</button></div>
    </div>`);
  if (x.groups) {
    const list = x.groups.list || [], prim = x.groups.primary;
    cards.push(`
    <div class="card lux px fx-spot">
      ${top(t("pp.rank"), "LuckPerms")}
      <div class="px-hero">${itemIcon("name_tag", "lux-item")}<div class="px-rank"><b class="lux-big">${esc(prim)}</b>${x.groups.prefix ? `<small>${esc(x.groups.prefix)}</small>` : ""}</div></div>
      <div class="px-chips">${list.map((g) => `<span class="px-chip ${g.name === prim ? "on" : ""}"><i></i>${esc(g.name)}${g.expires ? `<em title="${esc(t("grp.left", { n: daysLeft(g.expires) }))}">${fmtUptime(Math.max(0, g.expires - Date.now()))}</em>` : ""}${canAct("group") && g.name !== "default" ? `<button data-grp-del="${esc(g.name)}" title="${esc(t("grp.remove"))}">×</button>` : ""}</span>`).join("")}</div>
      <div class="px-foot"><button class="btn lux-main" data-grp-add ${off("group")}>+ ${t("grp.add")}</button></div>
    </div>`);
  }
  if (x.essentials) {
    const homes = x.essentials.homes || [];
    cards.push(`
    <div class="card lux px fx-spot">
      ${top(t("pp.homes"), "EssentialsX")}
      <div class="px-hero">${itemIcon("oak_door", "lux-item")}<b class="lux-big" data-count="${homes.length}">${homes.length}</b><small class="px-unit">${t("pp.homesUnit", { n: homes.length })}</small></div>
      <div class="px-homes">${homes.slice(0, 3).map((h) => `<button class="px-home" ${h.world ? `data-copy="${h.x} ${h.y} ${h.z}"` : "disabled"} title="${esc(t("pp.copyCoords"))}">${itemIcon(worldIcon(h.world || ""))}<b>${esc(h.name)}</b><span class="mono">${h.world ? `${h.x} ${h.y} ${h.z}` : "–"}</span></button>`).join("") || `<p class="dim">${t("pp.noHomes")}</p>`}
        ${homes.length > 3 ? `<small class="dim">${t("pp.moreHomes", { n: homes.length - 3 })}</small>` : ""}</div>
    </div>`);
  }
  return cards.length ? `<div class="pp-extras">${cards.join("")}</div>` : "";
}


V.joueur = (arg) => {
  const name = decodeURIComponent(arg || "");
  if (!playerData || playerData.name !== name) {
    loadPlayer(name);
    return `<div class="pp-loading">${head(name, "head-80")}<p>${t("pp.loading", { name: esc(name) })}</p></div>`;
  }
  const p = playerData, x = p.extras || {};
  // sans skin (serveur hors ligne) : le skin par défaut que le jeu lui donne, sinon Steve ou Alex
  const skin = p.skin || (p.base && typeof TEX !== "undefined" && TEX.item.size ? `assets/mc/skin/${p.base}.png` : p.slim ? "assets/mc/skin/alex.png" : "assets/mc/skin/steve.png");
  // warp (Essentials) et mob (MythicMobs) seulement quand l'intégration est là ; « Expulser » finit la dernière ligne
  const acts = [["goto", "ender_pearl"], ["heal", "golden_apple"], ["message", "writable_book"], ["give", "bundle"], ["gamemode", "grass_block"],
    ...(api.integ.essentials ? [["warp", "compass"]] : []), ...(api.integ.mobs ? [["spawn", "zombie_spawn_egg"]] : []), ["kick", "barrier"]];
  const inv = new Map(p.inventory.map((it) => [it.slot, it]));
  const mine = api.state.audit.filter((e) => e.target === p.name).slice(0, 6);
  const st = p.stats || {};
  const days = Math.max(0, Math.floor((Date.now() - p.firstPlayed) / 864e5));
  return `
  <a class="pp-back" href="#/joueurs">${t("pp.back")}</a>
  <div class="pp">
    <section class="pp-left">
      <div class="pp-stage-wrap">
        <span class="pp-ring"></span><span class="pp-glow"></span>
        ${skin3d(skin, p.slim)}
        <span class="pp-pedestal"></span>
      </div>
      <div class="pp-id">
        <h1>${esc(p.name)}</h1>
        ${x.essentials && x.essentials.nick ? `<p class="pp-nick">${t("pp.nick", { nick: esc(x.essentials.nick) })}</p>` : ""}
        <div class="pp-chips">
          <span class="live-tag"><span class="dot live"></span>${t("pp.online")}</span>
          <span class="chip-glass">${esc(modeName(p.mode))}</span>
          <span class="chip-glass">${esc(p.world)}</span>
          <span class="chip-glass">${p.ping} ms</span>
        </div>
        <p class="mono dim">x ${p.x} · y ${p.y} · z ${p.z}</p>
        ${p.skin ? "" : `<p class="dim" style="font-size:12px">${t("pp.noSkin")}</p>`}
      </div>
      <div class="pp-actions">
        ${acts.map(([a, ic], i) =>
          `<button class="pp-act ${a === "kick" ? "danger" : ""}" data-act="${a}" ${canAct(a) ? "" : "disabled"} ${i === acts.length - 1 ? `style="grid-column:span ${3 - i % 3}"` : ""}>${itemIcon(ic, "lg")}<span>${t(`pp.act.${a}`)}</span></button>`).join("")}
      </div>
    </section>

    <section class="pp-right">
      <div class="card pp-vitals">
        <div><small class="label">${t("pp.health")}</small><div class="hud-row">${hearts(Math.round(p.health), "heart_full", "heart_half", "heart_container")}</div></div>
        <div><small class="label">${t("pp.food")}</small><div class="hud-row food">${hearts(p.food, "food_full", "food_half", "food_empty")}</div></div>
        <div class="pp-xp"><b>${p.level}</b><div class="xpbar"><i style="width:${Math.round(p.exp * 100)}%"></i></div><small class="label">${t("pp.level")}</small></div>
      </div>
      ${ppExtras(p.name, x)}

      <div class="card">
        <h2>${t("pp.inventory")}</h2>
        <div class="mc-inv">
          <div class="mc-armor">${[3, 2, 1, 0].map((i) => slotCell(p.armor[i], "armor")).join("")}<div class="mc-off">${slotCell(p.offhand, "off")}</div></div>
          <div class="mc-main">
            <div class="mc-grid">${Array.from({ length: 27 }, (_, i) => slotCell(inv.get(i + 9))).join("")}</div>
            <div class="mc-grid hot">${Array.from({ length: 9 }, (_, i) => slotCell(inv.get(i), i === p.selected ? "sel" : "")).join("")}</div>
          </div>
        </div>
      </div>

      <div class="pp-stats">
        ${[["playtime", t("time.hm", { h: Math.floor(p.playMinutes / 60), m: p.playMinutes % 60 }), "clock_00"], ["since", t("time.d", { n: days }), "compass_16"],
           ["deaths", st.deaths != null ? fmtNum(st.deaths) : "–", "bone"], ["mobs", st.mobKills != null ? fmtNum(st.mobKills) : "–", "iron_sword"],
           ["pvp", st.playerKills != null ? fmtNum(st.playerKills) : "–", "diamond_sword"], ["dist", st.walkedKm != null ? `${fmtNum(st.walkedKm, 1)} km` : "–", "leather_boots"]]
          .map(([l, v, ic]) => `<div class="card pp-stat">${itemIcon(ic, "lg")}<div><b>${v}</b><small>${t(`pp.st.${l}`)}</small></div></div>`).join("")}
      </div>

      <div class="grid g2">
        <div class="card"><h2>${t("pp.inLog")}</h2>
          <div class="feed">${mine.map((e) => `<div class="item"><div><p><b>${esc(e.who)}</b> ${auditText(e)}</p><small>${ago(e.time)}</small></div></div>`).join("") || `<p class="dim">${t("pp.noLog")}</p>`}</div>
        </div>
        <div class="locked">${ib("af_defense", "#f87171", "lg off")}<div><b>${t("pp.sanctions")}</b><p>${t("pp.sanctionsText")}</p></div><span class="tag soon">${t("tag.soon")}</span></div>
      </div>
    </section>
  </div>`;
};

/* ---------- fenêtres ---------- */
/** color : couleur d'accent de la fenêtre (filet et lumière en haut, ombre de l'objet ; voir lux.css). */
function openModal(html, cls = "", color = "") {
  closeModal();
  const back = document.createElement("div");
  back.className = "nx-modal-back"; back.id = "nx-modal";
  back.innerHTML = `<div class="nx-modal ${cls}" role="dialog"${color ? ` style="--modal-c:${color}"` : ""}>${html}</div>`;
  document.body.appendChild(back);
  back.addEventListener("click", (e) => { if (e.target === back || e.target.closest("[data-modal-close]")) closeModal(); });
  setTimeout(() => back.querySelector("input, textarea")?.focus(), 60);
  return back;
}
function closeModal() { document.getElementById("nx-modal")?.remove(); }
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

const POPULAR = ["diamond", "emerald", "iron_ingot", "gold_ingot", "netherite_ingot", "ender_pearl", "golden_apple", "enchanted_golden_apple",
  "cooked_beef", "bread", "torch", "oak_log", "cobblestone", "glass", "diamond_sword", "diamond_pickaxe", "bow", "arrow", "shield", "elytra",
  "firework_rocket", "totem_of_undying", "experience_bottle", "name_tag", "saddle", "lead", "water_bucket", "tnt", "redstone", "spyglass",
  "map", "compass", "beacon", "enchanted_book", "blaze_rod", "nether_star", "shulker_shell", "trident", "mace", "anvil"];
const SKIP = /_(top|side|bottom|front|back|inner|end|stage\d|particle|overlay|on|off|open|tip|base|stem|lit|powered|occupied|corner|moist|still|flow|layer_\d|\d+)$/;
function searchItems(q) {
  q = q.trim().toLowerCase().replace(/\s+/g, "_");
  if (!q) return POPULAR;
  const all = new Set([...TEX.item, ...[...TEX.block].filter((b) => !SKIP.test(b))]);
  return [...all].filter((id) => id.includes(q)).sort((a, b) => (a.startsWith(q) ? 0 : 1) - (b.startsWith(q) ? 0 : 1) || a.length - b.length).slice(0, 120);
}
const loadingBox = () => `<div class="pick-wait"><i class="spin"></i></div>`;
/** Onglets : le jeu de base, puis les objets custom de chaque intégration branchée (MythicMobs, Oraxen), chargés au premier clic. */
function giveModal(name) {
  let picked = { id: "diamond", name: niceName("diamond"), icon: "diamond" }, tab = "mc", custom = null, customP = null;
  const amount = 16;
  const sources = ["mc", ...api.integ.items.filter((s) => s === "mythic" || s === "oraxen" || s === "mmoitems")];
  const vanilla = (list) => list.map((id) => `<button class="gm-item ${id === picked.id ? "on" : ""}" data-pick="${esc(id)}" data-icon="${esc(id)}" data-name="${esc(niceName(id))}" title="${esc(niceName(id))}">${itemIcon(id)}</button>`).join("") || `<p class="dim">${t("give.none")}</p>`;
  const named = (list) => list.map((it) => `<button class="pick ${it.id === picked.id ? "on" : ""}" data-pick="${esc(it.id)}" data-icon="${esc(it.material)}" data-name="${esc(it.name)}">${itemIcon(it.material)}<span><b>${esc(it.name)}</b><small>${esc(it.id.slice(it.id.indexOf(":") + 1))}</small></span></button>`).join("") || `<p class="dim">${t("give.none")}</p>`;
  const fill = () => {
    const q = m.querySelector("#gm-search").value, box = m.querySelector("#gm-grid");
    box.className = tab === "mc" ? "gm-grid" : "gm-grid list";
    if (tab === "mc") { box.innerHTML = vanilla(searchItems(q)); return; }
    if (!custom) { box.innerHTML = loadingBox(); return; }
    const s = q.trim().toLowerCase();
    box.innerHTML = named(custom.filter((it) => it.source === tab && (!s || it.name.toLowerCase().includes(s) || it.id.toLowerCase().includes(s))).slice(0, 200));
  };
  const m = openModal(`
    <div class="nx-modal-head">${itemIcon("bundle", "lg")}<div><h2>${t("give.title", { name: esc(name) })}</h2><p>${t("give.lead")}</p></div><button class="x" data-modal-close>×</button></div>
    <div class="gm">
      <div class="gm-left">
        ${sources.length > 1 ? `<div class="chips gm-tabs">${sources.map((s) => `<button class="chip ${s === tab ? "on" : ""}" data-gm-tab="${s}">${s === "mc" ? itemIcon("grass_block") : s === "mmoitems" ? itemIcon("netherite_sword") : `<img src="assets/integrations/${s === "mythic" ? "mythicmobs" : "oraxen"}.png" alt="">`}${t(`give.tab.${s}`)}</button>`).join("")}</div>` : ""}
        <input class="input" id="gm-search" placeholder="${esc(t("give.search"))}" autocomplete="off">
        <div class="gm-grid" id="gm-grid">${vanilla(POPULAR)}</div>
      </div>
      <div class="gm-right">
        <div class="gm-preview" id="gm-preview">${itemIcon(picked.icon, "xl")}</div>
        <b class="gm-name" id="gm-name">${esc(picked.name)}</b>
        <div class="gm-qty"><button class="btn" data-qty="-1">−</button><input class="input" id="gm-amount" type="number" min="1" max="2304" value="${amount}"><button class="btn" data-qty="1">+</button></div>
        <div class="chips">${[1, 16, 32, 64, 128].map((n) => `<button class="chip" data-qset="${n}">${n}</button>`).join("")}</div>
        <button class="btn primary gm-go" id="gm-go">${t("give.go")}</button>
      </div>
    </div>`, "wide");
  const setPick = (b) => {
    picked = { id: b.dataset.pick, name: b.dataset.name, icon: b.dataset.icon };
    m.querySelector("#gm-preview").innerHTML = itemIcon(picked.icon, "xl");
    m.querySelector("#gm-name").textContent = picked.name;
    m.querySelectorAll("[data-pick]").forEach((x) => x.classList.toggle("on", x === b));
  };
  m.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pick]"); if (b) setPick(b);
    const tb = e.target.closest("[data-gm-tab]");
    if (tb) {
      tab = tb.dataset.gmTab;
      m.querySelectorAll("[data-gm-tab]").forEach((x) => x.classList.toggle("on", x === tb));
      fill();
      if (tab !== "mc" && !customP) customP = api.list("/api/items").then((l) => { custom = l; fill(); });
    }
    const q = e.target.closest("[data-qty]"); if (q) { const i = m.querySelector("#gm-amount"); i.value = Math.max(1, Number(i.value) + Number(q.dataset.qty)); }
    const s = e.target.closest("[data-qset]"); if (s) m.querySelector("#gm-amount").value = s.dataset.qset;
    if (e.target.id === "gm-go") submitAction(name, "give", { item: picked.id, amount: Number(m.querySelector("#gm-amount").value) || 1 }, t("give.done", { n: m.querySelector("#gm-amount").value, item: picked.name, name }));
  });
  m.querySelector("#gm-search").addEventListener("input", fill);
}
function messageModal(name) {
  const m = openModal(`
    <div class="nx-modal-head">${itemIcon("writable_book", "lg")}<div><h2>${t("msg.title", { name: esc(name) })}</h2><p>${t("msg.lead")}</p></div><button class="x" data-modal-close>×</button></div>
    <textarea class="input nx-text" id="mm-text" placeholder="${esc(t("msg.placeholder"))}"></textarea>
    <div class="nx-modal-foot"><button class="btn ghost" data-modal-close>${t("common.cancel")}</button><button class="btn primary" id="mm-go">${t("common.send")}</button></div>`, "");
  m.querySelector("#mm-go").addEventListener("click", () => {
    const txt = m.querySelector("#mm-text").value.trim(); if (!txt) return;
    submitAction(name, "message", { text: txt }, t("msg.done", { name }));
  });
}
function gamemodeModal(name) {
  const modes = [["survival", "iron_sword"], ["creative", "grass_block"], ["adventure", "map"], ["spectator", "ender_eye"]];
  const m = openModal(`
    <div class="nx-modal-head">${itemIcon("grass_block", "lg")}<div><h2>${t("gm.title", { name: esc(name) })}</h2><p>${t("gm.lead")}</p></div><button class="x" data-modal-close>×</button></div>
    <div class="gmode">${modes.map(([id, ic]) => `<button class="gmode-b" data-mode="${id}">${itemIcon(ic, "xl")}<b>${esc(modeName(id))}</b></button>`).join("")}</div>`, "");
  m.addEventListener("click", (e) => { const b = e.target.closest("[data-mode]"); if (b) submitAction(name, "gamemode", { mode: b.dataset.mode }, t("gm.done", { name, mode: b.querySelector("b").textContent })); });
}
function kickModal(name) {
  const reasons = tl("kick.reasons");
  const m = openModal(`
    <div class="nx-modal-head">${itemIcon("barrier", "lg")}<div><h2>${t("kick.title", { name: esc(name) })}</h2><p>${t("kick.lead")}</p></div><button class="x" data-modal-close>×</button></div>
    <div class="chips">${reasons.map((r) => `<button class="chip" data-reason="${esc(r)}">${esc(r)}</button>`).join("")}</div>
    <input class="input" id="km-reason" value="${esc(t("kick.default"))}">
    <div class="nx-modal-foot"><button class="btn ghost" data-modal-close>${t("common.cancel")}</button><button class="btn danger" id="km-go">${t("kick.go")}</button></div>`, "danger", "#f87171");
  m.addEventListener("click", (e) => {
    const r = e.target.closest("[data-reason]"); if (r) m.querySelector("#km-reason").value = r.dataset.reason;
    if (e.target.id === "km-go") submitAction(name, "kick", { reason: m.querySelector("#km-reason").value || t("kick.fallback") }, t("kick.done", { name }));
  });
}

/* ---------- fenêtres des intégrations (1.1) ---------- */
function moneyModal(name, op) {
  const money = (playerData && playerData.extras && playerData.extras.money) || { text: "", balance: NaN };
  const bal = money.text;
  const m = openModal(`
    <div class="nx-modal-head">${itemIcon("gold_ingot", "lg")}<div><h2>${t("money.title", { name: esc(name) })}</h2><p>${t("money.lead", { balance: `<b>${esc(bal)}</b>` })}</p></div><button class="x" data-modal-close>×</button></div>
    <div class="gmode">${["give", "take"].map((o) => `<button class="gmode-b sm ${o === op ? "on" : ""}" data-mo-op="${o}">${itemIcon(o === "give" ? "gold_ingot" : "gold_nugget", "xl")}<b>${t(`money.${o}`)}</b></button>`).join("")}</div>
    <input class="input mo-amount" id="mo-amount" type="number" min="0.01" step="any" value="100">
    <div class="chips">${[10, 100, 1000, 10000].map((n) => `<button class="chip" data-mo-set="${n}">${fmtNum(n)}</button>`).join("")}</div>
    ${isFinite(money.balance) ? `<div class="mo-preview"><div><small>${t("money.now")}</small><b>${esc(bal)}</b></div><span class="mo-arrow">›</span><div class="mo-after" id="mo-after"><small>${t("money.after")}</small><b></b></div></div>` : ""}
    <div class="nx-modal-foot"><button class="btn ghost" data-modal-close>${t("common.cancel")}</button><button class="btn lux-main" id="mo-go">${t("common.confirm")}</button></div>`, "");
  // solde après l'opération, écrit comme le serveur l'écrit (devise, séparateurs)
  const preview = () => {
    const box = m.querySelector("#mo-after"); if (!box) return;
    const after = money.balance + (op === "give" ? 1 : -1) * (Number(m.querySelector("#mo-amount").value) || 0);
    box.querySelector("b").textContent = fmtLike(bal, after) ?? fmtNum(after, 2);
    box.classList.toggle("neg", after < 0);
  };
  preview();
  m.querySelector("#mo-amount").addEventListener("input", preview);
  m.addEventListener("click", (e) => {
    const o = e.target.closest("[data-mo-op]");
    if (o) { op = o.dataset.moOp; m.querySelectorAll("[data-mo-op]").forEach((b) => b.classList.toggle("on", b === o)); preview(); }
    const s = e.target.closest("[data-mo-set]"); if (s) { m.querySelector("#mo-amount").value = s.dataset.moSet; preview(); }
    if (e.target.id === "mo-go") {
      const amount = Number(m.querySelector("#mo-amount").value);
      if (!(amount > 0)) { toast(t("err.amount"), true); return; }
      submitAction(name, "money", { op, amount }, t(op === "give" ? "money.gaveDone" : "money.tookDone", { amount: fmtNum(amount), name }));
    }
  });
}
/** Groupes LuckPerms : ceux aussi forts que les siens sont grisés (le plugin les refuse de toute façon). */
async function groupModal(name) {
  let picked = null, days = 0;
  const has = new Set(((playerData && playerData.extras && playerData.extras.groups) || { list: [] }).list.map((g) => g.name));
  const m = openModal(`
    <div class="nx-modal-head">${itemIcon("name_tag", "lg")}<div><h2>${t("grp.title", { name: esc(name) })}</h2><p>${t("grp.lead")}</p></div><button class="x" data-modal-close>×</button></div>
    <div class="pick-list" id="gp-list">${loadingBox()}</div>
    <div><small class="label">${t("grp.duration")}</small>
      <div class="chips gp-days">${[0, 1, 7, 30, 90].map((d) => `<button class="chip ${d === days ? "on" : ""}" data-gp-days="${d}">${d ? t("grp.days", { n: d }) : t("grp.perm")}</button>`).join("")}</div></div>
    <div class="nx-modal-foot"><button class="btn ghost" data-modal-close>${t("common.cancel")}</button><button class="btn lux-main" id="gp-go" disabled>${t("grp.go")}</button></div>`, "");
  m.addEventListener("click", (e) => {
    const g = e.target.closest("[data-gp]");
    if (g && !g.disabled) { picked = g.dataset.gp; m.querySelectorAll("[data-gp]").forEach((b) => b.classList.toggle("on", b === g)); m.querySelector("#gp-go").disabled = false; }
    const d = e.target.closest("[data-gp-days]");
    if (d) { days = Number(d.dataset.gpDays); m.querySelectorAll("[data-gp-days]").forEach((b) => b.classList.toggle("on", b === d)); }
    if (e.target.id === "gp-go" && picked) submitAction(name, "group", { op: "add", group: picked, days }, t(days ? "grp.doneFor" : "grp.done", { group: picked, name, n: days }));
  });
  const list = (await api.list("/api/groups")).sort((a, b) => b.weight - a.weight);
  m.querySelector("#gp-list").innerHTML = list.map((g) => {
    const why = has.has(g.name) ? t("grp.has") : g.allowed === false ? t("grp.tooStrong") : "";
    return `<button class="pick" data-gp="${esc(g.name)}" ${why ? "disabled" : ""}>${itemIcon("name_tag")}<span><b>${esc(g.display || g.name)}</b><small>${t("grp.weight", { n: g.weight })}${why ? ` · ${why}` : ""}</small></span></button>`;
  }).join("") || `<p class="dim">${t("grp.none")}</p>`;
}
function groupRemoveModal(name, group) {
  const m = openModal(`
    <div class="nx-modal-head">${itemIcon("name_tag", "lg")}<div><h2>${t("grp.removeTitle", { group: esc(group) })}</h2><p>${t("grp.removeLead", { name: esc(name) })}</p></div><button class="x" data-modal-close>×</button></div>
    <div class="nx-modal-foot"><button class="btn ghost" data-modal-close>${t("common.cancel")}</button><button class="btn danger" id="gr-go">${t("grp.remove")}</button></div>`, "danger", "#f87171");
  m.querySelector("#gr-go").addEventListener("click", () => submitAction(name, "group", { op: "remove", group }, t("grp.removed", { group, name })));
}
function warpModal(name) {
  const m = openModal(`
    <div class="nx-modal-head">${itemIcon("compass", "lg")}<div><h2>${t("warp.title", { name: esc(name) })}</h2><p>${t("warp.lead")}</p></div><button class="x" data-modal-close>×</button></div>
    <div class="pick-list" id="wp-list">${loadingBox()}</div>`, "");
  m.addEventListener("click", (e) => { const w = e.target.closest("[data-wp]"); if (w) submitAction(name, "warp", { warp: w.dataset.wp }, t("warp.done", { name, warp: w.dataset.wp })); });
  api.list("/api/warps").then((list) => {
    m.querySelector("#wp-list").innerHTML = list.map((w) => `<button class="pick" data-wp="${esc(w.name)}">${itemIcon("compass")}<span><b>${esc(w.name)}</b><small class="mono">${w.world ? `${esc(w.world)} · ${w.x} ${w.y} ${w.z}` : t("warp.noWorld")}</small></span></button>`).join("")
      || `<p class="dim">${t("warp.none")}</p>`;
  });
}
/** Mobs MythicMobs : l'œuf de leur créature de base comme icône (une cage à monstres si le jeu n'en a pas). */
function spawnModal(name) {
  let picked = null, count = 1, mobs = [];
  const egg = (x) => (texUrl(`${x.entity}_spawn_egg`) ? `${x.entity}_spawn_egg` : "spawner");
  const rows = (q) => {
    q = q.trim().toLowerCase();
    return mobs.filter((x) => !q || x.name.toLowerCase().includes(q) || x.id.toLowerCase().includes(q) || x.entity.includes(q)).slice(0, 150)
      .map((x) => `<button class="pick ${x.id === picked ? "on" : ""}" data-mob="${esc(x.id)}">${itemIcon(egg(x))}<span><b>${esc(x.name)}</b><small>${esc(x.id)} · ${esc(x.entity)}</small></span></button>`).join("")
      || `<p class="dim">${t("spawn.none")}</p>`;
  };
  const m = openModal(`
    <div class="nx-modal-head">${itemIcon("zombie_spawn_egg", "lg")}<div><h2>${t("spawn.title", { name: esc(name) })}</h2><p>${t("spawn.lead")}</p></div><button class="x" data-modal-close>×</button></div>
    <input class="input" id="sp-search" placeholder="${esc(t("spawn.search"))}" autocomplete="off">
    <div class="pick-list tall eggs" id="sp-list">${loadingBox()}</div>
    <div class="sp-foot"><div class="chips">${[1, 2, 5, 10].map((n) => `<button class="chip ${n === count ? "on" : ""}" data-sp-n="${n}">× ${n}</button>`).join("")}</div>
      <button class="btn lux-main" id="sp-go" disabled>${t("spawn.go")}</button></div>`, "wide");
  m.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mob]");
    if (b) { picked = b.dataset.mob; m.querySelectorAll("[data-mob]").forEach((x) => x.classList.toggle("on", x === b)); m.querySelector("#sp-go").disabled = false; }
    const c = e.target.closest("[data-sp-n]");
    if (c) { count = Number(c.dataset.spN); m.querySelectorAll("[data-sp-n]").forEach((x) => x.classList.toggle("on", x === c)); }
    if (e.target.id === "sp-go" && picked) {
      const mob = mobs.find((x) => x.id === picked);
      submitAction(name, "spawn", { mob: picked, amount: count }, t("spawn.done", { n: count, mob: mob ? mob.name : picked, name }));
    }
  });
  m.querySelector("#sp-search").addEventListener("input", (e) => { m.querySelector("#sp-list").innerHTML = rows(e.target.value); });
  api.list("/api/mobs").then((l) => { mobs = l; m.querySelector("#sp-list").innerHTML = rows(m.querySelector("#sp-search").value); });
}

const ACT_ERRORS = ["not_in_game", "offline", "item", "mode", "empty", // codes d'erreur du plugin ; messages : t("err.<code>")
  "integration", "amount", "funds", "economy", "op", "group", "weight", "already", "warp", "mob"];
async function submitAction(name, act, body, done) {
  if (api.mode !== "live") { closeModal(); toast(done); return; }
  try {
    const r = await api.post(`/api/players/${encodeURIComponent(name)}/${act}`, body);
    // fait, mais avec une réserve (mob hostile sur un serveur paisible : il disparaît aussitôt)
    closeModal(); toast(r && r.warning ? t(`warn.${r.warning}`) : done, !!(r && r.warning));
    api.refreshAudit();
    if (act === "kick") { location.hash = "#/joueurs"; return; }
    setTimeout(() => loadPlayer(name), 400);
  } catch (e) { toast(ACT_ERRORS.includes(e.message) ? t(`err.${e.message}`) : t("common.denied", { msg: e.message }), true); }
}
document.addEventListener("click", (e) => {
  const cp = e.target.closest("[data-copy]");
  if (cp) { // coordonnées d'un home : copiées si le navigateur le permet (adresse sûre), affichées dans tous les cas
    const txt = cp.dataset.copy, done = () => toast(t("pp.copied", { coords: txt }));
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(txt).then(done, done); else done();
    return;
  }
  if (!playerData || e.target.closest("#nx-modal")) return;
  const name = playerData.name;
  const mo = e.target.closest("[data-money]"); if (mo && !mo.disabled) { moneyModal(name, mo.dataset.money); return; }
  const ga = e.target.closest("[data-grp-add]"); if (ga && !ga.disabled) { groupModal(name); return; }
  const gd = e.target.closest("[data-grp-del]"); if (gd) { groupRemoveModal(name, gd.dataset.grpDel); return; }
  const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
  const act = b.dataset.act;
  if (act === "give") giveModal(name);
  else if (act === "message") messageModal(name);
  else if (act === "gamemode") gamemodeModal(name);
  else if (act === "kick") kickModal(name);
  else if (act === "warp") warpModal(name);
  else if (act === "spawn") spawnModal(name);
  else submitAction(name, act, {}, act === "heal" ? t("heal.done", { name }) : t("goto.done", { name }));
});
