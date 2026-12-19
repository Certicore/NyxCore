/* NyxCore — Intégrations. Pour ceux qui n'ont pas nos plugins Nyx : NyxCore reconnaît les plugins
   connus déjà installés sur le serveur (MythicMobs, Nexo, Essentials…) et leur donne une interface graphique (objets
   custom, mobs, régions…). Le catalogue, la détection (nom et version, d'après la liste des plugins de /api/server) et ce
   que chaque intégration apporte. Depuis la 1.1, six sont branchées (INTEG_LIVE, d'après /api/integrations) : leur carte
   dit ce qu'elles font déjà (integ.<id>.now) et où ; les autres arrivent l'une après l'autre.
   Ajouter une intégration : une ligne dans INTEGRATIONS (plugin = noms possibles dans plugin.yml, icon = objet du jeu de
   secours, logo = son logo officiel est dans assets/integrations/<id>.png, pris sur Modrinth ou SpigotMC) et ses textes
   integ.<id>.pitch / integ.<id>.feats dans i18n/en.js et i18n/fr.js. */
"use strict";

const INTEGRATIONS = [
  { id: "mythicmobs", logo: true, name: "MythicMobs", plugin: ["MythicMobs"], icon: "bone", color: "#ef4444", cat: "mobs" },
  { id: "modelengine", logo: true, name: "ModelEngine", plugin: ["ModelEngine"], icon: "armor_stand", color: "#f97316", cat: "mobs" },
  { id: "citizens", name: "Citizens", plugin: ["Citizens"], icon: "villager_spawn_egg", color: "#d946ef", cat: "mobs" },
  { id: "shopkeepers", name: "Shopkeepers", plugin: ["Shopkeepers"], icon: "emerald", color: "#10b981", cat: "mobs" },
  { id: "mmoitems", name: "MMOItems", plugin: ["MMOItems"], icon: "netherite_sword", color: "#f59e0b", cat: "items" },
  { id: "nexo", logo: true, name: "Nexo", plugin: ["Nexo"], icon: "amethyst_shard", color: "#a855f7", cat: "items" },
  { id: "oraxen", logo: true, name: "Oraxen", plugin: ["Oraxen"], icon: "echo_shard", color: "#22d3ee", cat: "items" },
  { id: "itemsadder", logo: true, name: "ItemsAdder", plugin: ["ItemsAdder"], icon: "nether_star", color: "#eab308", cat: "items" },
  { id: "worldguard", logo: true, name: "WorldGuard", plugin: ["WorldGuard"], icon: "shield", color: "#3b82f6", cat: "world" },
  { id: "worldedit", logo: true, name: "WorldEdit / FAWE", plugin: ["WorldEdit", "FastAsyncWorldEdit"], icon: "wooden_axe", color: "#84cc16", cat: "world" },
  { id: "coreprotect", logo: true, name: "CoreProtect", plugin: ["CoreProtect"], icon: "spyglass", color: "#f59e0b", cat: "world" },
  { id: "multiverse", logo: true, name: "Multiverse", plugin: ["Multiverse-Core"], icon: "ender_eye", color: "#8b5cf6", cat: "world" },
  { id: "essentials", logo: true, name: "EssentialsX", plugin: ["Essentials"], icon: "compass_16", color: "#22c55e", cat: "server" },
  { id: "vault", name: "Vault", plugin: ["Vault", "VaultUnlocked"], icon: "gold_ingot", color: "#eab308", cat: "server" },
  { id: "luckperms", logo: true, name: "LuckPerms", plugin: ["LuckPerms"], icon: "name_tag", color: "#14b8a6", cat: "server" },
  { id: "placeholderapi", logo: true, name: "PlaceholderAPI", plugin: ["PlaceholderAPI"], icon: "paper", color: "#64748b", cat: "server" },
  { id: "decentholograms", logo: true, name: "DecentHolograms", plugin: ["DecentHolograms"], icon: "glow_ink_sac", color: "#06b6d4", cat: "server" },
];
const INTEG_CATS = ["all", "found", "mobs", "items", "world", "server"];
/** Intégrations branchées par le plugin 1.1 (GET /api/integrations, dans api.integ). */
const INTEG_LIVE = {
  vault: () => !!api.integ.money,
  essentials: () => api.integ.essentials,
  luckperms: () => api.integ.groups,
  worldguard: () => api.integ.regions,
  mythicmobs: () => api.integ.mobs || api.integ.items.includes("mythic"),
  oraxen: () => api.integ.items.includes("oraxen"),
};
const integLive = (it) => (api.integ.pages || []).includes(it.id) || !!(INTEG_LIVE[it.id] && INTEG_LIVE[it.id]());
/** Sa page de gestion (1.3, x/<id>.js) est-elle prête et branchée ? */
const integPage = (it) => typeof X !== "undefined" && !!X.defs[it.id] && X.defs[it.id].ready !== false && (api.integ.pages || []).includes(it.id);
/** Où se trouve ce qu'elle apporte : sa page, sinon la fiche de chaque joueur. */
const INTEG_LINK = { worldguard: ["#/regions", "integ.openRegions"] };

/* données de la maquette (sans plugin) pour les listes des intégrations, lues par api.list() */
const DEMO_LISTS = {
  "/api/items": [
    { id: "mythic:KingsCrown", name: "King's Crown", material: "golden_helmet", source: "mythic" },
    { id: "mythic:VoidBlade", name: "Void Blade", material: "netherite_sword", source: "mythic" },
    { id: "mythic:FrostBow", name: "Frost Bow", material: "bow", source: "mythic" },
    { id: "mythic:DragonScale", name: "Dragon Scale", material: "phantom_membrane", source: "mythic" },
    { id: "mythic:HealingDraught", name: "Healing Draught", material: "potion", source: "mythic" },
    { id: "mythic:LunarShard", name: "Lunar Shard", material: "amethyst_shard", source: "mythic" },
    { id: "mmoitems:SWORD.EMBER_BLADE", name: "Ember Blade", material: "golden_sword", source: "mmoitems" },
    { id: "mmoitems:SWORD.KINGS_GUARD", name: "King's Guard", material: "netherite_sword", source: "mmoitems" },
    { id: "mmoitems:BOW.WIND_BOW", name: "Wind Bow", material: "bow", source: "mmoitems" },
    { id: "mmoitems:ARMOR.WARDEN_PLATE", name: "Warden Plate", material: "netherite_chestplate", source: "mmoitems" },
    { id: "mmoitems:CONSUMABLE.MOON_TONIC", name: "Moon Tonic", material: "potion", source: "mmoitems" },
    { id: "mmoitems:GEM_STONE.VOID_GEM", name: "Void Gem", material: "amethyst_shard", source: "mmoitems" },
  ],
  "/api/mobs": [
    { id: "SkeletalKnight", name: "Skeletal Knight", entity: "skeleton" }, { id: "AngrySludge", name: "Angry Sludge", entity: "slime" },
    { id: "BloodWitch", name: "Blood Witch", entity: "witch" }, { id: "FrostWolf", name: "Frost Wolf", entity: "wolf" },
    { id: "GoblinThief", name: "Goblin Thief", entity: "zombie" }, { id: "StaticallyChargedSheep", name: "Static Sheep", entity: "sheep" },
  ],
  "/api/groups": [
    { name: "admin", display: "Admin", weight: 100, allowed: false }, { name: "mod", display: "Moderator", weight: 50, allowed: true },
    { name: "mvp", display: "MVP", weight: 20, allowed: true }, { name: "vip", display: "VIP", weight: 10, allowed: true },
    { name: "default", display: "default", weight: 0, allowed: true },
  ],
  "/api/warps": [
    { name: "spawn", world: "world", x: 0, y: 72, z: 0 }, { name: "shop", world: "world", x: 142, y: 68, z: -96 },
    { name: "arena", world: "world", x: -310, y: 64, z: 455 }, { name: "nether_hub", world: "world_nether", x: 12, y: 70, z: -8 },
  ],
  "/api/regions": [{ name: "world", regions: 5 }, { name: "world_nether", regions: 1 }, { name: "world_the_end", regions: 0 }],
  "/api/regions/world": [
    { id: "spawn", type: "cuboid", priority: 10, min: [-48, -64, -48], max: [48, 320, 48], owners: ["Hugo"], members: ["Lunaria", "Kryos"], pvp: "deny", build: "deny" },
    { id: "arena", type: "cuboid", priority: 5, min: [-340, 50, 420], max: [-280, 110, 490], owners: ["Kryos"], members: [], pvp: "allow", build: "deny" },
    { id: "shop", type: "polygon", priority: 5, min: [120, 60, -120], max: [170, 90, -70], owners: ["Lunaria"], members: ["Mira_", "Batoo", "Elowen"], pvp: "deny", build: "none" },
    { id: "lunaria_base", type: "cuboid", priority: 0, min: [880, -20, 1210], max: [960, 140, 1290], owners: ["Lunaria"], members: ["Sefa"], pvp: "none", build: "none" },
    { id: "__global__", type: "global", priority: 0, min: [0, 0, 0], max: [0, 0, 0], owners: [], members: [], pvp: "none", build: "none" },
  ],
  "/api/regions/world_nether": [
    { id: "nether_hub", type: "cuboid", priority: 0, min: [-20, 60, -20], max: [20, 90, 20], owners: ["Hugo"], members: [], pvp: "deny", build: "deny" },
  ],
};
let integFilter = "all";

/** Le plugin installé qui correspond à une intégration ({ name, version, enabled }), ou null. */
function integFound(it) {
  const list = api.info.plugins || [];
  return list.find((p) => it.plugin.some((n) => n.toLowerCase() === String(p.name).toLowerCase())) || null;
}
function integFoot(it, p) {
  // pas branché : absent (sa page s'ouvrira une fois installé) ou installé mais pas démarré
  if (!integLive(it)) return `<small>${t(p ? "integ.footFound" : "integ.footMissing")}</small>`;
  const [href, key] = integPage(it) ? [`#/x/${it.id}`, "integ.openPage"] : INTEG_LINK[it.id] || ["#/joueurs", "integ.onPlayer"];
  // l'Atelier (x/atelier.js) : création rapide dans les pages d'objets custom
  const make = integPage(it) && ATL_PLUGINS.includes(it.id) && api.can("items.create")
    ? `<a class="btn integ-make" href="#/x/${it.id}/create">${itemIcon("smithing_table", "x-bi")}${t("x.atl.tab")}</a>` : "";
  return `<span class="tag live-on">${t("integ.active")}</span>${make}<a class="btn integ-go" href="${href}">${t(key)} ›</a>`;
}
function integCard(it) {
  const p = integFound(it), live = integLive(it);
  return `
    <article class="card lux integ ${p || live ? "found" : ""} ${live ? "live" : ""}">
      <div class="integ-head">
        ${it.logo ? `<img class="integ-logo" src="assets/integrations/${it.id}.png" alt="">` : `<span class="ib lg" style="--c:${it.color}">${itemIcon(it.icon)}</span>`}
        <div><h3>${esc(it.name)}</h3>${p
          ? `<span class="tag ok">${t("integ.found", { v: esc(p.version || "?") })}</span>${p.enabled ? "" : ` <span class="tag warn">${t("integ.disabled")}</span>`}`
          : `<span class="tag">${t("integ.missing")}</span>`}</div>
      </div>
      <p>${t(`integ.${it.id}.pitch`)}</p>
      <ul>${integFeats(it).map((f) => `<li>${f}</li>`).join("")}</ul>
      <div class="integ-foot">${integFoot(it, p)}</div>
    </article>`;
}
/** Les puces d'une fiche : ce que fait sa page (.feats) ; sans page, ce que font déjà les fiches des joueurs (.now). */
const integFeats = (it) => tl(`integ.${it.id}.${integLive(it) && !integPage(it) && tHas(`integ.${it.id}.now`) ? "now" : "feats"}`);
/** Les pages d'objets custom qui ont l'Atelier (assistant de création rapide, x/atelier.js). */
const ATL_PLUGINS = ["nexo", "oraxen", "itemsadder"];
/** Bannière de l'Atelier : créer un objet, un bloc ou un meuble sans fichier, dans chaque plugin d'objets branché. */
function integAtelier() {
  const list = INTEGRATIONS.filter((it) => ATL_PLUGINS.includes(it.id) && integPage(it));
  if (!list.length || !api.can("items.create")) return "";
  return `<section class="atl-banner">
    <div class="atl-banner-art">${itemIcon("smithing_table")}${itemIcon("diamond_ore")}${itemIcon("lantern")}${itemIcon("iron_sword")}</div>
    <div><h3>${t("x.atl.banner.title")}</h3><p>${t("x.atl.banner.text")}</p></div>
    <div class="atl-banner-go">${list.map((it) => `<a class="btn primary" href="#/x/${it.id}/create"><img src="assets/integrations/${it.id}.png" alt="">${esc(it.name)}</a>`).join("")}</div>
  </section>`;
}
/** En tête : combien sont branchées, avec leurs logos qui flottent. */
function integHero() {
  const live = INTEGRATIONS.filter(integLive);
  return `<section class="card lux integ-hero" style="--c:#a855f7">
    <div><div class="integ-hero-n"><b class="lux-big" data-count="${live.length}">${live.length}</b><span>${t("integ.heroTitle", { n: live.length })}</span></div>
      <p>${t(live.length ? "integ.heroText" : "integ.heroNone")}</p></div>
    <div class="integ-hero-logos">${live.map((it, i) => it.logo
      ? `<img src="assets/integrations/${it.id}.png" alt="${esc(it.name)}" title="${esc(it.name)}" style="--i:${i}">`
      : `<span title="${esc(it.name)}" style="--i:${i}">${itemIcon(it.icon)}</span>`).join("")}</div>
  </section>`;
}
let integTexWait = false;
V.integrations = () => {
  // l'index des textures du jeu arrive parfois après le premier affichage : on redessine une fois qu'il est là
  if (!TEX.item.size && !integTexWait) {
    integTexWait = true;
    TEX.ready.then(() => { if (TEX.item.size && location.hash.startsWith("#/integrations")) refreshContent(V.integrations); });
  }
  const found = INTEGRATIONS.filter(integFound).length;
  // branchées d'abord, puis détectées, puis le reste
  const rank = (it) => (integLive(it) ? 2 : integFound(it) ? 1 : 0);
  const list = INTEGRATIONS.filter((it) => integFilter === "all" || (integFilter === "found" ? integFound(it) || integLive(it) : it.cat === integFilter))
    .sort((a, b) => rank(b) - rank(a));
  return `
  <div class="h-title">${ib("af_butin", "#06b6d4", "lg")}<div><h1>${t("page.integrations")}</h1><p>${t("integ.lead")}</p></div></div>
  ${integHero()}
  ${integAtelier()}
  <div class="integ-bar">
    <span class="integ-count">${t("integ.count", { n: found, total: INTEGRATIONS.length })}</span>
    <div class="chips">${INTEG_CATS.map((c) => `<button class="chip ${c === integFilter ? "on" : ""}" data-integ-cat="${c}">${t(`integ.cat.${c}`)}</button>`).join("")}</div>
  </div>
  <section class="integ-grid">${list.map(integCard).join("") || `<p class="dim">${t("integ.none")}</p>`}</section>
  <p class="dim integ-more">${t("integ.more")}</p>`;
};
document.addEventListener("click", (e) => {
  const c = e.target.closest("[data-integ-cat]"); if (!c) return;
  integFilter = c.dataset.integCat;
  refreshContent(V.integrations);
});
