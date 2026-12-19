/* NyxCore — Nyxie qui agit (1.1, sans IA).
   Nyxie reconnaît des demandes d'action en anglais, français, espagnol et allemand, quelle que soit la langue du
   panneau : « donne 16 diamants à Lunaria », « give $500 to Mira_ », « da 16 diamantes a Kryos », « gib Lunaria die
   Gruppe vip für 7 Tage », « désactive le pvp dans la région spawn »… Elle vérifie ce qu'il faut (joueur en ligne, objet, plugin installé, droit de la session), puis
   propose l'action sur une carte : rien ne part sans un clic sur Valider (assistant.js, chat.proposal).
   Les actions passent par les routes des boutons du panneau (POST /api/players/<nom>/<action>,
   POST /api/regions/<monde>/<id>) : mêmes droits, mêmes garde-fous côté plugin, même journal.

   NyxActions.understand(texte, page) :
     - null : ce n'est pas une demande d'action, Nyxie répond comme avant ;
     - sinon une promesse de { ok: false, msg } (ce qui manque, dit simplement)
       ou de { ok: true, icon, title, rows: [[libellé, valeur]], danger, run } ; run() lance l'action et rend { ok, msg }.
   Lit les globales du panneau (api, NAMES, TEX, texUrl, t…) ; sans elles (assistant/test.html), ne fait rien. */
(() => {
  "use strict";
  if (typeof api === "undefined" || typeof t !== "function" || typeof NAMES === "undefined") return;

  const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’`]/g, "'");
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  /** Le mot ou l'expression `w` (déjà repliée) seule, pas au milieu d'un autre mot (« _ » compte comme une lettre : pseudos). */
  const word = (w) => new RegExp(`(^|[^a-z0-9_])${escRe(w)}(?=$|[^a-z0-9_])`);
  const has = (q, ...ws) => ws.some((w) => word(w).test(q));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ok = (o) => ({ ok: true, ...o }), no = (msg) => ({ ok: false, msg });
  /** Icône d'objet pour la carte (chemin sous assets/, comme PIC() de l'assistant). */
  const tex = (id) => { const u = texUrl(id); return u ? u.replace(/^assets\//, "") : "mc/item/paper.png"; };
  /** Noms en CamelCase (mobs MythicMobs, objets) : aussi lisibles en mots séparés (« SkeletalKnight » = « skeletal knight »). */
  const spaced = (s) => String(s).replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ");

  /* ---------------------------------------------------------------- ce qu'on reconnaît -- */
  // une question sur le panneau n'est pas une demande : « comment donner un objet ? » garde la réponse d'avant
  const QUESTION = /^(comment|how|pourquoi|why|ou est|ou sont|where|quand|when|c'est quoi|qu'est|what is|what's|est-ce qu'on peut|can i|como|por que|donde|cuando|que es|wie|warum|wo ist|wann|was ist)\b/;
  const VERBS = [
    // une ligne par sorte d'action ; les mots anglais, français, espagnols et allemands sur la même ligne
    ["flag", (q) => /(pvp|build|constru|bauen)/.test(q) && has(q, "region", "regions", "zone", "zona", "rg")],
    ["kick", (q) => /(^|[^a-z])(kick\w*|expulse\w*|vire[rz]?|ejecte\w*|expulsa\w*|echa(?:le|lo)?(?![a-z])|rauswerf\w*|wirf)/.test(q)],
    ["warp", (q) => has(q, "warp")],
    ["spawn", (q) => /(^|[^a-z])(spawn\w*|summon\w*|invoque\w*|fai[st]? apparaitre|faire apparaitre|invoca\w*|haz aparecer|beschwor\w*)/.test(q)],
    ["group", (q) => has(q, "groupe", "groupes", "group", "groups", "grade", "grades", "rank", "ranks", "role", "roles", "grupo", "grupos", "rango", "rangos", "gruppe", "gruppen", "rang")],
    ["money", (q) => /[$€£]/.test(q) || has(q, "coin", "coins", "money", "argent", "dollar", "dollars", "euro", "euros", "thune", "thunes", "credits", "pieces d'or",
      "dinero", "plata", "moneda", "monedas", "geld", "munze", "munzen")],
    ["gamemode", (q) => /(^|[^a-z])(creati\w*|survi\w*|aventure|adventure|spectat\w*|supervivencia|aventura|espectador\w*|kreativ\w*|uberleb\w*|abenteuer\w*|zuschau\w*)/.test(q)],
    ["heal", (q) => /(^|[^a-z])(heal\w*|soigne\w*|gueri\w*|regenere\w*|cura(?:lo|la|le|r)?(?![a-z])|sana(?:lo|la|r)?(?![a-z])|heil\w*)/.test(q)],
    ["message", (q) => /(^|[^a-z])(dis|ecris|envoie un message|message|msg|tell|whisper|chuchote|di|dile|escribe\w*|mensaje|sag|sage|schreib\w*|nachricht)($|[^a-z])/.test(q) && /[:"«“]/.test(q)],
    ["goto", (q) => /(^|[^a-z])(tp|teleporte?\w*|rejoin\w*|emmene-moi|amene-moi|bring me|take me|teletransporta\w*|llevame|bring mich)($|[^a-z])/.test(q)],
    ["give", (q) => /(^|[^a-z])(give|donne\w*|file[rz]?|offre[rz]?|da|dale|dales|dame|dar|regala\w*|gib|gebe|geben)($|[^a-z])/.test(q)],
  ];
  const STOP = new Set(["give", "donne", "donner", "donnes", "donnez", "file", "filer", "offre", "offrir", "to", "a", "an", "the", "some", "of", "de", "des",
    "du", "d", "la", "le", "les", "l", "un", "une", "stack", "stacks", "pile", "x", "him", "her", "them", "lui", "leur", "me", "moi", "please", "pls", "stp",
    "svp", "plait", "s'il", "te", "en", "et", "and", "for", "pour", "peux", "tu", "can", "you", "could", "nyxie", "item", "items", "objet", "objets",
    "da", "dale", "dales", "dame", "dar", "regala", "al", "el", "los", "las", "unos", "unas", "del", "y", "por", "favor", "para", "con", "lo", "les", "pila",
    "gib", "gebe", "geben", "der", "die", "das", "dem", "den", "ein", "eine", "einen", "einem", "und", "bitte", "zu", "zum", "zur", "mit", "fur", "ihm", "ihn",
    "mir", "mich", "stapel", "stuck"]);
  const NUMS = [["one", 1], ["deux", 2], ["two", 2], ["trois", 3], ["three", 3], ["quatre", 4], ["four", 4], ["cinq", 5], ["five", 5], ["six", 6], ["sept", 7],
    ["seven", 7], ["huit", 8], ["eight", 8], ["neuf", 9], ["nine", 9], ["dix", 10], ["ten", 10], ["douze", 12], ["twelve", 12], ["seize", 16], ["sixteen", 16],
    ["vingt", 20], ["twenty", 20], ["trente", 30], ["cinquante", 50], ["cent", 100], ["hundred", 100],
    ["dos", 2], ["cuatro", 4], ["cinco", 5], ["seis", 6], ["siete", 7], ["ocho", 8], ["nueve", 9], ["diez", 10], ["doce", 12], ["dieciseis", 16], ["veinte", 20],
    ["zwei", 2], ["drei", 3], ["vier", 4], ["funf", 5], ["sechs", 6], ["sieben", 7], ["acht", 8], ["neun", 9], ["zehn", 10], ["zwolf", 12], ["sechzehn", 16], ["zwanzig", 20]];
  /* noms courants en français, espagnol et allemand → objet du jeu (repliés, sans accents ni trémas, au singulier ;
     les pluriels -s, -x, -es, -e, -n, -en sont acceptés : diamants, diamantes, Diamanten) */
  const ITEM_WORDS = Object.entries({
    "diamant": "diamond", "emeraude": "emerald", "lingot de fer": "iron_ingot", "fer": "iron_ingot", "lingot d'or": "gold_ingot", "l'or": "gold_ingot",
    "pepite d'or": "gold_nugget", "netherite": "netherite_ingot", "lingot de netherite": "netherite_ingot", "pomme doree": "golden_apple",
    "pomme de notch": "enchanted_golden_apple", "pomme doree enchantee": "enchanted_golden_apple", "pomme": "apple", "pain": "bread", "steak": "cooked_beef",
    "boeuf cuit": "cooked_beef", "poulet cuit": "cooked_chicken", "carotte doree": "golden_carrot", "carotte": "carrot", "gateau": "cake",
    "torche": "torch", "buche": "oak_log", "bois": "oak_log", "planche": "oak_planks", "pierre": "stone", "pierre taillee": "cobblestone", "verre": "glass",
    "sable": "sand", "terre": "dirt", "laine": "white_wool", "obsidienne": "obsidian", "charbon": "coal", "lapis": "lapis_lazuli", "quartz": "quartz",
    "epee en diamant": "diamond_sword", "epee en netherite": "netherite_sword", "epee en fer": "iron_sword", "epee": "iron_sword",
    "pioche en diamant": "diamond_pickaxe", "pioche en netherite": "netherite_pickaxe", "pioche": "iron_pickaxe", "hache": "iron_axe", "pelle": "iron_shovel",
    "arc": "bow", "arbalete": "crossbow", "fleche": "arrow", "bouclier": "shield", "trident": "trident", "masse": "mace", "elytre": "elytra",
    "casque en diamant": "diamond_helmet", "plastron en diamant": "diamond_chestplate", "jambiere en diamant": "diamond_leggings", "botte en diamant": "diamond_boots",
    "perle de l'ender": "ender_pearl", "perle": "ender_pearl", "oeil de l'ender": "ender_eye", "totem": "totem_of_undying", "totem d'immortalite": "totem_of_undying",
    "fusee": "firework_rocket", "seau d'eau": "water_bucket", "seau de lave": "lava_bucket", "seau": "bucket", "etiquette": "name_tag", "selle": "saddle",
    "laisse": "lead", "livre enchante": "enchanted_book", "livre": "book", "fiole d'experience": "experience_bottle", "bouteille d'experience": "experience_bottle",
    "xp": "experience_bottle", "enclume": "anvil", "coffre": "chest", "table d'enchantement": "enchanting_table", "balise": "beacon",
    "baton de blaze": "blaze_rod", "etoile du nether": "nether_star", "carapace de shulker": "shulker_shell", "boite de shulker": "shulker_box",
    "os": "bone", "ficelle": "string", "poudre a canon": "gunpowder", "cuir": "leather", "papier": "paper", "lanterne": "lantern", "boussole": "compass",
    "carte": "map", "longue-vue": "spyglass", "canne a peche": "fishing_rod", "tnt": "tnt", "redstone": "redstone",
    // español
    "diamante": "diamond", "esmeralda": "emerald", "lingote de hierro": "iron_ingot", "hierro": "iron_ingot", "lingote de oro": "gold_ingot", "oro": "gold_ingot",
    "manzana dorada": "golden_apple", "manzana": "apple", "pan": "bread", "filete": "cooked_beef", "antorcha": "torch", "tronco": "oak_log", "madera": "oak_log",
    "piedra": "stone", "cristal": "glass", "espada de diamante": "diamond_sword", "espada de netherite": "netherite_sword", "espada": "iron_sword",
    "pico de diamante": "diamond_pickaxe", "pico": "iron_pickaxe", "hacha": "iron_axe", "arco": "bow", "ballesta": "crossbow", "flecha": "arrow",
    "escudo": "shield", "elitro": "elytra", "perla de ender": "ender_pearl", "totem de la inmortalidad": "totem_of_undying", "cohete": "firework_rocket",
    "cubo de agua": "water_bucket", "cubo": "bucket", "etiqueta": "name_tag", "silla de montar": "saddle", "libro encantado": "enchanted_book", "libro": "book",
    "botella de experiencia": "experience_bottle", "yunque": "anvil", "cofre": "chest", "faro": "beacon", "carbon": "coal", "hueso": "bone",
    // Deutsch
    "smaragd": "emerald", "eisenbarren": "iron_ingot", "eisen": "iron_ingot", "goldbarren": "gold_ingot", "gold": "gold_ingot", "goldener apfel": "golden_apple",
    "goldene apfel": "golden_apple", "apfel": "apple", "brot": "bread", "fackel": "torch", "holz": "oak_log", "stamm": "oak_log", "stein": "stone", "glas": "glass",
    "diamantschwert": "diamond_sword", "netheriteschwert": "netherite_sword", "schwert": "iron_sword", "diamantspitzhacke": "diamond_pickaxe", "spitzhacke": "iron_pickaxe",
    "axt": "iron_axe", "bogen": "bow", "armbrust": "crossbow", "pfeil": "arrow", "schild": "shield", "elytren": "elytra", "enderperle": "ender_pearl",
    "totem der unsterblichkeit": "totem_of_undying", "rakete": "firework_rocket", "feuerwerksrakete": "firework_rocket", "wassereimer": "water_bucket", "eimer": "bucket",
    "namensschild": "name_tag", "sattel": "saddle", "verzaubertes buch": "enchanted_book", "buch": "book", "erfahrungsflasche": "experience_bottle",
    "amboss": "anvil", "truhe": "chest", "leuchtfeuer": "beacon", "kohle": "coal", "knochen": "bone",
  }).sort((a, b) => b[0].length - a[0].length);
  const ITEM_RE = ITEM_WORDS.map(([k, id]) => [new RegExp(`(^|[^a-z'])${k.split(" ").map((w) => escRe(w) + "(?:s|x|es|e|n|en)?").join(" ")}(?=$|[^a-z])`), id]);

  function detect(q) {
    for (const [kind, test] of VERBS) if (test(q)) return kind;
    return null;
  }
  /** Joueurs en ligne nommés dans la phrase (les plus longs pseudos d'abord). */
  const named = (q) => [...NAMES].sort((a, b) => b.length - a.length).filter((n) => word(fold(n)).test(q));
  function count(q) {
    const m = /(?:^|[^a-z0-9_])(\d{1,5})(?=$|[^0-9.,])/.exec(q);
    if (m) return Number(m[1]);
    if (has(q, "stack", "stacks", "pile", "piles", "pila", "pilas", "stapel")) return 64;
    for (const [w, n] of NUMS) if (has(q, w)) return n;
    return null;
  }
  /** Montant : « 500 », « 1 250,50 », « 2.5k », « $500 », « 500€ ». */
  function money(q) {
    const m = /(\d[\d\s.,]*)(\s*k(?![a-z]))?/.exec(q); if (!m) return NaN;
    let s = m[1].replace(/\s+/g, "").replace(/[.,]$/, "");
    s = /^\d{1,3}([.,]\d{3})+$/.test(s) ? s.replace(/[.,]/g, "") : s.replace(",", ".");
    return parseFloat(s) * (m[2] ? 1000 : 1);
  }
  /** Durée d'un groupe en jours : « 7 jours », « 2 semaines », « 1 mois », « 3d », « 7 días », « 2 Wochen » ; 0 = pour toujours. */
  function days(q) {
    const m = /(\d{1,4})\s*(j|jours?|d|days?|semaines?|weeks?|w|mois|months?|dias?|semanas?|meses|mes|tagen|tage|tag|wochen|woche|monaten|monate|monat)(?=$|[^a-z])/.exec(q);
    if (!m) return 0;
    const n = Number(m[1]), u = m[2];
    return clamp(/^(semaine|week|w|semana|woche)/.test(u) ? n * 7 : /^(mois|month|mes|monat)/.test(u) ? n * 30 : n, 0, 3650);
  }
  /** Le texte libre d'un message ou d'une raison : entre guillemets, sinon après « : ». */
  function freeText(raw) {
    const m = /["«“]\s*(.+?)\s*["»”]/.exec(raw) || /[:：]\s*(.+)$/.exec(raw);
    return m ? m[1].trim() : "";
  }
  function reason(raw) {
    const m = /["«“]\s*(.+?)\s*["»”]/.exec(raw) || /(?:[:：]|\b(?:pour|parce que|car|because|reason|raison|for|por|porque|wegen|weil|grund)\b)\s*(.+)$/i.exec(raw);
    return m ? m[1].trim() : "";
  }
  /** L'élément de la liste dont un des noms apparaît dans la phrase (le plus long gagne). Les apostrophes ne comptent
      pas : « King's Crown » trouve aussi l'identifiant KingsCrown. */
  function best(list, keys, q) {
    const bare = q.replace(/'/g, "");
    let hit = null, len = 0;
    for (const x of list) {
      for (const k of keys(x)) {
        for (const f of new Set([fold(k), fold(spaced(k))].map((s) => s.replace(/'/g, "")))) {
          if (f.length >= 2 && f.length > len && word(f).test(bare)) { hit = x; len = f.length; }
        }
      }
    }
    return hit;
  }

  /* ---------------------------------------------------------------- objets -- */
  let ALL = null;
  const allItems = () => ALL || (ALL = new Set([...TEX.item, ...[...TEX.block].filter((b) => !SKIP.test(b))]));
  const singular = (w) => [w, w.replace(/ies$/, "y"), w.replace(/ves$/, "f"), w.replace(/es$/, ""), w.replace(/s$/, "")];
  /** Objet du jeu de base. Ordre : les noms anglais du jeu en plusieurs mots (« netherite swords » = netherite_sword),
      puis les noms courants en français, espagnol ou allemand (« épée en diamant », « diamantes », « Fackeln »),
      puis un nom anglais d'un seul mot (« torches » = torch). */
  function vanilla(q) {
    const set = allItems();
    const toks = q.split(/[^a-z0-9_']+/).map((w) => w.replace(/^'+|'+$/g, "")).filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w));
    const game = (min) => {
      for (let len = Math.min(4, toks.length); len >= min; len--) {
        for (let i = 0; i + len <= toks.length; i++) {
          const head = toks.slice(i, i + len - 1), last = toks[i + len - 1];
          for (const l of singular(last)) { const id = [...head, l].join("_"); if (set.has(id)) return id; }
        }
      }
      return null;
    };
    const long = game(2);
    if (long) return long;
    for (const [re, id] of ITEM_RE) if (re.test(q)) return id;
    return game(1);
  }
  /** Objet custom (MythicMobs, Oraxen) nommé dans la phrase, par son nom affiché ou son identifiant. */
  async function custom(q) {
    if (!api.integ.items.length) return null;
    const list = await api.list("/api/items");
    return best(list, (it) => [it.name, it.id.slice(it.id.indexOf(":") + 1)], q);
  }

  /* ---------------------------------------------------------------- lancer -- */
  async function post(path, body) {
    if (api.mode !== "live") return { ok: true, data: {} }; // maquette : rien n'est envoyé
    try { return { ok: true, data: await api.post(path, body, { "X-NyxCore-Via": "nyxie" }) }; } catch (e) {
      const c = e && e.message;
      return { ok: false, msg: tHas(`err.${c}`) ? t(`err.${c}`) : t("common.denied", { msg: c }) };
    }
  }
  /** Fiche du joueur et journal à jour après l'action, comme après un clic sur les boutons du panneau. */
  function after(name, kicked) {
    if (api.mode === "live") api.refreshAudit().catch(() => {});
    if (!location.hash.startsWith("#/joueur/") || !playerData || playerData.name !== name) return;
    if (kicked) location.hash = "#/joueurs"; else setTimeout(() => loadPlayer(name), 400);
  }
  const act = (name, a, body, done) => async () => {
    const r = await post(`/api/players/${encodeURIComponent(name)}/${a}`, body);
    if (!r.ok) return r;
    after(name, a === "kick");
    return { ok: true, msg: r.data && r.data.warning ? t(`warn.${r.data.warning}`) : done, warn: !!(r.data && r.data.warning) };
  };
  const noRight = (right) => no(t("nyx.do.noRight", { right: t(`right.${right}`), perm: `nyxcore.panel.${right}` }));
  const noPlugin = (plugin) => no(t("nyx.do.noPlugin", { plugin }));
  const sample = (list, f) => list.slice(0, 5).map(f).join(", ");

  /* ---------------------------------------------------------------- régions -- */
  async function flagPlan(q) {
    if (!api.integ.regions) return noPlugin("WorldGuard");
    if (api.mode === "live" && !api.can("regions")) return noRight("regions");
    const flag = /pvp/.test(q) ? "pvp" : "build";
    const value = /(desactiv|deaktiv|interdi|prohib|verbiet|coupe|bloque|empeche|refuse|(^|[^a-z])(off|aus|disable|deny|no|sans|sin|ohne|pas de)($|[^a-z])|turn off)/.test(q) ? "deny"
      : /(defaut|default|por defecto|predeterminad|standard|zurucksetz|reset|unset|clear|retire le drapeau|remove the flag)/.test(q) ? "none"
      : /(activ|aktiv|autoris|allow|enable|permet|permit|erlaub|turn on|(^|[^a-z])on($|[^a-z]))/.test(q) ? "allow" : null;
    if (!value) return no(t("nyx.do.noValue", { flag: t(`rg.flag.${flag}`) }));
    let found = null;
    for (const w of await api.list("/api/regions")) {
      if (!w.regions) continue;
      const r = best(await api.list(`/api/regions/${encodeURIComponent(w.name)}`), (x) => [x.id], q);
      if (r) { found = { r, world: w.name }; break; }
    }
    if (!found) return no(t("nyx.do.noRegion"));
    const { r, world } = found;
    if (r[flag] === value) return no(t("nyx.do.already", { region: r.id, flag: t(`rg.flag.${flag}`), value: t(`rg.val.${value}`) }));
    return ok({
      icon: tex(flag === "pvp" ? "iron_sword" : "bricks"), title: t("nyx.do.t.flag"),
      rows: [[t("nyx.do.r.region"), `${r.id} (${world})`], [t("rg.flag." + flag), `${t(`rg.val.${r[flag]}`)} → ${t(`rg.val.${value}`)}`]],
      run: async () => {
        const res = await post(`/api/regions/${encodeURIComponent(world)}/${encodeURIComponent(r.id)}`, { flag, value });
        if (!res.ok) return res;
        if (api.mode === "live") api.refreshAudit().catch(() => {});
        if (location.hash.startsWith("#/regions") && typeof RG !== "undefined") { RG.list = null; refreshContent(V.regions); }
        return { ok: true, msg: t("rg.done", { flag: t(`rg.flag.${flag}`), value: t(`rg.val.${value}`), region: r.id }) };
      },
    });
  }

  /* ---------------------------------------------------------------- plan -- */
  async function plan(kind, q, raw, names, self, page) {
    if (has(q, "tout le monde", "tous les joueurs", "everyone", "everybody", "all players", "todos", "todo el mundo", "alle", "jeden", "jeder")) return no(t("nyx.do.oneAtATime"));
    if (kind === "flag") return flagPlan(q);
    if (!canAct(kind)) return noRight(ACT_RIGHT[kind] || "players.manage");
    if (kind === "goto" && names.length > 1) return no(t("nyx.do.gotoTwo"));
    const target = names[0] || (self && kind !== "goto" && api.me.inGame ? api.me.name : null) || page;
    if (!target) return no(NAMES.length ? t("nyx.do.noPlayer", { names: NAMES.slice(0, 5).join(", ") }) : t("nyx.do.nobody"));
    if (!NAMES.includes(target)) return no(t("nyx.do.offline", { name: target }));
    let q2 = q;
    for (const n of names) q2 = q2.replace(word(fold(n)), " ");
    const P = [t("nyx.do.r.player"), target];
    switch (kind) {
      case "give": {
        const it = await custom(q2);
        const id = it ? it.id : vanilla(q2);
        if (!id) return no(t("nyx.do.noItem"));
        const n = clamp(count(q2) || 1, 1, 2304), label = it ? it.name : niceName(id);
        return ok({ icon: tex(it ? it.material : id), title: t("nyx.do.t.give"),
          rows: [P, [t("nyx.do.r.item"), label], [t("nyx.do.r.amount"), `× ${n}`]],
          run: act(target, "give", { item: id, amount: n }, t("give.done", { n, item: label, name: target })) });
      }
      case "money": {
        if (!api.integ.money) return noPlugin("Vault");
        const sum = money(q2);
        if (!(sum > 0)) return no(t("nyx.do.noAmount"));
        const take = /(^|[^a-z])(retire\w*|enleve\w*|prends?|preleve\w*|take|remove|withdraw|deduis|deduct|quita\w*|resta\w*|nimm|entfern\w*|abzieh\w*)($|[^a-z])/.test(q2);
        const bal = playerData && playerData.name === target && playerData.extras && playerData.extras.money;
        const rows = [P, [t("nyx.do.r.sum"), `${take ? "−" : "+"} ${fmtNum(sum)}`]];
        if (bal && isFinite(bal.balance)) rows.push([t("money.after"), fmtLike(bal.text, bal.balance + (take ? -sum : sum)) ?? fmtNum(bal.balance + (take ? -sum : sum), 2)]);
        return ok({ icon: tex(take ? "gold_nugget" : "gold_ingot"), title: t(take ? "nyx.do.t.take" : "nyx.do.t.pay"), rows,
          run: act(target, "money", { op: take ? "take" : "give", amount: sum }, t(take ? "money.tookDone" : "money.gaveDone", { amount: fmtNum(sum), name: target })) });
      }
      case "group": {
        if (!api.integ.groups) return noPlugin("LuckPerms");
        const list = await api.list("/api/groups");
        const g = best(list, (x) => [x.name, x.display || x.name], q2);
        if (!g) return no(t("nyx.do.noGroup", { groups: sample(list, (x) => x.name) || "–" }));
        if (g.allowed === false) return no(t("nyx.do.tooStrong", { group: g.name }));
        const remove = /(^|[^a-z])(retire\w*|enleve\w*|supprime\w*|remove|take|revoque\w*|demote|unrank|quita\w*|elimina\w*|entfern\w*|nimm)($|[^a-z])/.test(q2);
        // la fiche ouverte de ce joueur dit déjà s'il a le groupe : inutile de proposer ce que le serveur refusera
        const mine = playerData && playerData.name === target && playerData.extras && playerData.extras.groups;
        if (mine) {
          const owned = (mine.list || []).some((x) => x.name === g.name);
          if (!remove && owned) return no(t("nyx.do.hasGroup", { name: target, group: g.name }));
          if (remove && !owned) return no(t("nyx.do.lacksGroup", { name: target, group: g.name }));
        }
        const d = remove ? 0 : days(q2);
        return ok({ icon: tex("name_tag"), title: t(remove ? "nyx.do.t.ungroup" : "nyx.do.t.group"),
          rows: [P, [t("nyx.do.r.group"), g.display || g.name], ...(remove ? [] : [[t("grp.duration"), d ? t("grp.days", { n: d }) : t("grp.perm")]])],
          run: act(target, "group", remove ? { op: "remove", group: g.name } : { op: "add", group: g.name, days: d },
            remove ? t("grp.removed", { group: g.name, name: target }) : t(d ? "grp.doneFor" : "grp.done", { group: g.name, name: target, n: d })) });
      }
      case "gamemode": {
        const mode = /creati|kreativ/.test(q2) ? "creative" : /survi|supervivencia|uberleb/.test(q2) ? "survival" : /aventur|adventure|abenteuer/.test(q2) ? "adventure" : "spectator";
        const icon = { creative: "grass_block", survival: "iron_sword", adventure: "map", spectator: "ender_eye" }[mode];
        return ok({ icon: tex(icon), title: t("nyx.do.t.gamemode"), rows: [P, [t("nyx.do.r.mode"), modeName(mode)]],
          run: act(target, "gamemode", { mode }, t("gm.done", { name: target, mode: modeName(mode) })) });
      }
      case "heal":
        return ok({ icon: tex("golden_apple"), title: t("nyx.do.t.heal"), rows: [P], run: act(target, "heal", {}, t("heal.done", { name: target })) });
      case "kick": {
        const why = reason(raw) || t("kick.fallback");
        return ok({ icon: tex("barrier"), title: t("nyx.do.t.kick"), danger: true, rows: [P, [t("nyx.do.r.reason"), why]],
          run: act(target, "kick", { reason: why }, t("kick.done", { name: target })) });
      }
      case "goto":
        if (api.mode === "live" && !api.me.inGame) return no(t("err.not_in_game"));
        return ok({ icon: tex("ender_pearl"), title: t("nyx.do.t.goto"), rows: [[t("nyx.do.r.to"), target]], run: act(target, "goto", {}, t("goto.done", { name: target })) });
      case "message": {
        const text = freeText(raw);
        if (!text) return no(t("nyx.do.noText"));
        return ok({ icon: tex("writable_book"), title: t("nyx.do.t.message"), rows: [P, [t("nyx.do.r.text"), text]],
          run: act(target, "message", { text }, t("msg.done", { name: target })) });
      }
      case "warp": {
        if (!api.integ.essentials) return noPlugin("EssentialsX");
        const list = await api.list("/api/warps");
        const w = best(list, (x) => [x.name], q2);
        if (!w) return no(t("nyx.do.noWarp", { warps: sample(list, (x) => x.name) || "–" }));
        return ok({ icon: tex("compass"), title: t("nyx.do.t.warp"), rows: [P, [t("nyx.do.r.warp"), w.name]],
          run: act(target, "warp", { warp: w.name }, t("warp.done", { name: target, warp: w.name })) });
      }
      case "spawn": {
        if (!api.integ.mobs) return noPlugin("MythicMobs");
        const list = await api.list("/api/mobs");
        const m = best(list, (x) => [x.id, x.name], q2);
        if (!m) return no(t("nyx.do.noMob", { mobs: sample(list, (x) => x.name) || "–" }));
        const n = clamp(count(q2) || 1, 1, 10);
        return ok({ icon: tex(texUrl(`${m.entity}_spawn_egg`) ? `${m.entity}_spawn_egg` : "spawner"), title: t("nyx.do.t.spawn"),
          rows: [[t("nyx.do.r.near"), target], [t("nyx.do.r.mob"), m.name], [t("nyx.do.r.amount"), `× ${n}`]],
          run: act(target, "spawn", { mob: m.id, amount: n }, t("spawn.done", { n, mob: m.name, name: target })) });
      }
      default: return null;
    }
  }

  function understand(text, w) {
    const q = fold(text).replace(/^[\s¿¡]+/, "").trim(); // « ¿cómo…? » est une question comme « comment… ? »
    if (!q || QUESTION.test(q)) return null;
    const kind = detect(q);
    if (!kind) return null;
    const names = named(q), self = has(q, "me", "moi", "myself", "dame", "mir", "mich");
    const page = w && w.page === "joueur" && w.arg ? w.arg : null;
    // sans joueur nommé, sans page joueur et sans rien de précis, c'est une question vague : Nyxie répond comme avant
    if (kind !== "flag" && !names.length && !page && !self && !/\d/.test(q)) return null;
    return plan(kind, q, text, names, self, page).then((r) => r || no(t("nyx.do.noItem")), (e) => no(t("nyx.do.oops", { msg: (e && e.message) || String(e) })));
  }

  window.NyxActions = { understand };
})();
