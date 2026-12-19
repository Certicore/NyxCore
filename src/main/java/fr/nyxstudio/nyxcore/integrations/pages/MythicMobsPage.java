package fr.nyxstudio.nyxcore.integrations.pages;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import fr.nyxstudio.nyxcore.integrations.Page;
import fr.nyxstudio.nyxcore.integrations.Terrain;
import io.lumine.mythic.api.config.MythicConfig;
import io.lumine.mythic.api.mobs.MythicMob;
import io.lumine.mythic.api.mobs.entities.MythicEntityType;
import io.lumine.mythic.api.skills.placeholders.PlaceholderInt;
import io.lumine.mythic.bukkit.BukkitAdapter;
import io.lumine.mythic.bukkit.MythicBukkit;
import io.lumine.mythic.core.mobs.ActiveMob;
import io.lumine.mythic.core.mobs.MobExecutor;
import io.lumine.mythic.core.mobs.MobType;
import io.lumine.mythic.core.items.ItemExecutor;
import io.lumine.mythic.core.items.MythicItem;
import io.lumine.mythic.core.spawning.spawners.MythicSpawner;
import io.lumine.mythic.core.spawning.spawners.SpawnerManager;
import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.bukkit.Bukkit;
import org.bukkit.Difficulty;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.NamespacedKey;
import org.bukkit.Registry;
import org.bukkit.World;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.configuration.InvalidConfigurationException;
import org.bukkit.configuration.file.YamlConfiguration;
import org.bukkit.entity.Enemy;
import org.bukkit.entity.EntityType;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.util.Vector;

/**
 * Page MythicMobs : les mobs (grille façon inventaire, fiche, apparition, modification, création, suppression), les
 * objets Mythic (donner, créer, modifier, supprimer), les générateurs (carte 3D, création, réglages, marche/arrêt) et
 * les compétences et les butins (édition des lignes, voir MythicMobsLines).
 *
 * <p>
 * Ce que l'API de MythicMobs fait d'elle-même passe par elle : apparition, mobs vivants, suppression d'un mob ou d'un
 * objet ({@code deleteMob}, {@code deleteItem}), tous les réglages des générateurs (enregistrés par MythicMobs). Ce
 * qu'elle n'offre pas (vie, dégâts, armure, options d'un mob ; nom, description, matériau d'un objet) s'écrit dans le
 * fichier YAML d'origine (relu du disque, commentaires gardés), puis {@code mm reload} au tic suivant : la réponse part
 * tout de suite, et la lecture suivante du panneau passe après le rechargement (même file du fil principal).
 * <pre>
 * GET  mobs                         mobs, fichiers, types de créature, compteurs (objets, générateurs, compétences, vivants)
 * GET  items | spawners | skills
 * GET  terrain/&lt;monde&gt;?x0&amp;z0&amp;x1&amp;z1  terrain de la carte 3D des générateurs (Terrain.sample)
 * POST mobs/create                  {id, type, display, health, damage, armor, faction, options}   dans mobs/nyxcore.yml
 * POST mobs/&lt;id&gt;/edit               mêmes champs (vide : retiré du fichier)
 * POST mobs/&lt;id&gt;/spawn              {amount, player} ou {amount, world, at:[x,y,z]}
 * POST mobs/&lt;id&gt;/kill               tous les mobs vivants de ce type
 * POST mobs/&lt;id&gt;/delete
 * POST items/create                 {id, material, display, lore[]}   dans items/nyxcore.yml
 * POST items/&lt;id&gt;/edit | give {player, amount} | delete
 * POST spawners/create              {name, mob, here | world + at, cooldown, max, perSpawn, radius, activation, leash}
 * POST spawners/&lt;nom&gt;/edit | toggle {on} | activate | teleport | delete
 * POST reload                       mm reload
 * GET  catalog                      mécaniques, ciblages, conditions, déclencheurs connus de MythicMobs (son registre)
 * GET  droptables                   tables de butins (fichiers du dossier droptables)
 * POST skills/create                {name, cooldown, skills[], conditions[], targetConditions[], triggerConditions[]}
 * POST skills/&lt;nom&gt;/edit | delete | cast   cast : le joueur en jeu de la session lance la compétence
 * POST mobs/&lt;id&gt;/skills              {skills[]}     lignes Skills du mob
 * POST mobs/&lt;id&gt;/drops               {drops[]}      lignes Drops du mob
 * POST droptables/create            {name, min, max, total, drops[], conditions[]}   dans droptables/nyxcore.yml
 * POST droptables/&lt;nom&gt;/edit | delete
 * </pre>
 * Lignes de compétences et de butins : une ligne qui lance une commande
 * ou du code (mécanique command/cmd et autres du registre, butin COMMAND), ou qui appelle une compétence ou une table de
 * butins qui en contient, ne s'écrit qu'avec tous les droits du panneau ({@code c.full()}) ; une liste qui en contient
 * déjà ne se réécrit pas sans eux. Après le rechargement, une ligne que MythicMobs n'a pas su lire est signalée (mécaniques
 * chargées comparées aux lignes du fichier).
 */
public final class MythicMobsPage implements Page {

    /** Nom de mob, d'objet ou de générateur : pas de point (séparateur des chemins YAML), pas de barre (fichiers). */
    private static final Pattern KEY = Pattern.compile("[A-Za-z0-9_\\-]{1,64}");
    /** Options de mob modifiables depuis le panneau : nombres, oui/non, et la disparition. */
    static final List<String> NUM_OPTS = List.of("MovementSpeed", "KnockbackResistance", "FollowRange", "AttackSpeed");
    static final List<String> BOOL_OPTS = List.of("AlwaysShowName", "Glowing", "Invincible", "Silent", "NoAI", "PreventOtherDrops",
            "PreventSunburn", "PreventItemPickup", "Collidable");
    private static final List<String> DESPAWN = List.of("true", "false", "persistent", "never", "chunk");
    /** Compétence ModelEngine dans la liste Skills d'un mob : {@code model{mid=…}} (alias m, model, modelid). */
    private static final Pattern MODEL_LINE = Pattern.compile("(?i)^\\s*model\\s*\\{([^}]*)}");
    private static final Set<String> MODEL_KEYS = Set.of("m", "mid", "model", "modelid");
    private static boolean reloadQueued;

    @Override
    public boolean async(Call c) {
        return !c.post() && c.is("terrain", "*");
    }

    @Override
    public Object handle(Call c) throws Exception {
        if (!c.post()) {
            if (c.is("terrain", "*")) {
                return Terrain.sample(Page.world(c.at(1)), c.query());
            }
            if (c.is("mobs")) {
                return mobs();
            }
            if (c.is("items")) {
                return items();
            }
            if (c.is("spawners")) {
                return spawners();
            }
            if (c.is("skills")) {
                return skills();
            }
            if (c.is("catalog")) {
                return MythicMobsLines.catalog(c.full());
            }
            if (c.is("droptables")) {
                return MythicMobsLines.dropTables();
            }
            throw new Fail(404, "route");
        }
        if (c.is("reload")) {
            reloadSoon();
            c.audit("reloaded", "MythicMobs");
            return Map.of("ok", true, "reload", true);
        }
        String what = c.at(0);
        if (c.path().size() == 2 && c.at(1).equals("create")) {
            return switch (what) {
                case "mobs" -> createMob(c);
                case "items" -> createItem(c);
                case "spawners" -> createSpawner(c);
                case "skills" -> MythicMobsLines.createSkill(c);
                case "droptables" -> MythicMobsLines.createTable(c);
                default -> throw new Fail(404, "route");
            };
        }
        if (c.path().size() != 3) {
            throw new Fail(404, "route");
        }
        String id = key(c.at(1));
        return switch (what + "/" + c.at(2)) {
            case "mobs/edit" -> editMob(c, id);
            case "mobs/spawn" -> spawn(c, id);
            case "mobs/kill" -> kill(c, id);
            case "mobs/delete" -> deleteMob(c, id);
            case "mobs/skills" -> MythicMobsLines.mobSkills(c, id);
            case "mobs/drops" -> MythicMobsLines.mobDrops(c, id);
            case "skills/edit" -> MythicMobsLines.editSkill(c, id);
            case "skills/delete" -> MythicMobsLines.deleteSkill(c, id);
            case "skills/cast" -> MythicMobsLines.castSkill(c, id);
            case "droptables/edit" -> MythicMobsLines.editTable(c, id);
            case "droptables/delete" -> MythicMobsLines.deleteTable(c, id);
            case "items/edit" -> editItem(c, id);
            case "items/give" -> give(c, id);
            case "items/delete" -> deleteItem(c, id);
            case "spawners/edit" -> editSpawner(c, id);
            case "spawners/toggle" -> toggleSpawner(c, id);
            case "spawners/activate" -> activateSpawner(c, id);
            case "spawners/teleport" -> teleportSpawner(c, id);
            case "spawners/delete" -> deleteSpawner(c, id);
            default -> throw new Fail(404, "route");
        };
    }

    /* =====================================================================================================================
       mobs
       ===================================================================================================================== */

    private static MobExecutor mobManager() {
        return MythicBukkit.inst().getMobManager();
    }

    static MythicMob mob(String id) {
        MythicMob mm = mobManager().getMythicMob(id).orElse(null);
        if (mm == null) {
            throw new Fail("missing");
        }
        return mm;
    }

    private static Map<String, Object> mobs() {
        MobExecutor mx = mobManager();
        Map<String, Integer> alive = new HashMap<>();
        int total = 0;
        for (ActiveMob am : mx.getActiveMobs()) {
            alive.merge(am.getMobType(), 1, Integer::sum);
            total++;
        }
        List<Map<String, Object>> list = new ArrayList<>();
        Set<String> files = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
        for (String name : mx.getMobNames()) {
            MythicMob mm = mx.getMythicMob(name).orElse(null);
            if (mm == null) {
                continue;
            }
            Map<String, Object> m = mob(mm, alive);
            list.add(m);
            if (!String.valueOf(m.get("file")).isEmpty()) {
                files.add(String.valueOf(m.get("file")));
            }
        }
        list.sort(Comparator.comparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        Map<String, Object> counts = new LinkedHashMap<>();
        counts.put("items", MythicBukkit.inst().getItemManager().getItemNames().size());
        counts.put("spawners", MythicBukkit.inst().getSpawnerManager().getSpawners().size());
        counts.put("skills", skills().size());
        counts.put("alive", total);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("mobs", list);
        out.put("files", List.copyOf(files));
        out.put("types", Arrays.stream(MythicEntityType.values()).map(Enum::name).sorted().toList());
        out.put("counts", counts);
        out.put("version", MythicBukkit.inst().getVersion());
        return out;
    }

    static Map<String, Object> mob(MythicMob mm, Map<String, Integer> alive) {
        MythicConfig cfg = mm.getConfig();
        String id = mm.getInternalName();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id);
        String display = raw(cfg, "Display");
        String plain = plain(display);
        m.put("display", display == null ? "" : display);
        m.put("name", plain == null || plain.isEmpty() ? id : plain);
        // les mobs qui reprennent une créature du jeu sous son propre nom (CAVE_SPIDER…) n'ont pas de type à eux
        String type = mm.getEntityTypeString();
        m.put("type", (type == null ? id : type).toLowerCase(Locale.ROOT));
        m.put("vanilla", type == null);
        m.put("health", number(raw(cfg, "Health")));
        m.put("damage", number(raw(cfg, "Damage")));
        m.put("armor", number(raw(cfg, "Armor")));
        m.put("speed", number(raw(cfg, "Options.MovementSpeed")));
        m.put("faction", mm.hasFaction() ? mm.getFaction() : null);
        List<String> skills = cfg == null ? List.of() : cfg.getStringList("Skills");
        m.put("skills", skills.size());
        m.put("models", models(skills));
        m.put("drops", drops(cfg == null ? List.of() : cfg.getStringList("Drops")));
        m.put("equipment", equipment(cfg == null ? List.of() : cfg.getStringList("Equipment")));
        Map<String, Object> opts = new LinkedHashMap<>();
        for (String o : NUM_OPTS) {
            opts.put(o, raw(cfg, "Options." + o));
        }
        for (String o : BOOL_OPTS) {
            opts.put(o, raw(cfg, "Options." + o));
        }
        opts.put("Despawn", raw(cfg, "Options.Despawn"));
        m.put("options", opts);
        m.put("file", rel(mm.getFile()));
        m.put("alive", alive.getOrDefault(id, 0));
        m.put("boss", mm.usesBossBar());
        m.put("hostile", hostile(mm));
        MythicMobsLines.mobLines(mm, m);
        return m;
    }

    /** Butins d'un mob : objet (ou table de butins), quantité, chance, et l'objet du jeu qui sert d'icône. */
    static List<Map<String, Object>> drops(List<String> lines) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (String line : lines) {
            String[] parts = line.trim().replaceAll("\\{[^}]*}", "").split("\\s+");
            if (parts.length == 0 || parts[0].isEmpty()) {
                continue;
            }
            String name = parts[0];
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("raw", line);
            d.put("item", name);
            d.put("amount", parts.length > 1 ? parts[1] : "1");
            d.put("chance", parts.length > 2 ? parts[2] : "1");
            boolean table = MythicBukkit.inst().getDropManager().getDropTable(name).isPresent();
            d.put("table", table);
            String low = name.toLowerCase(Locale.ROOT);
            d.put("icon", table ? "bundle" : low.startsWith("exp") || low.equals("mcmmo-exp") || low.equals("heroesexp") ? "experience_bottle"
                    : low.equals("money") || low.equals("vault") ? "gold_ingot" : icon(name));
            out.add(d);
        }
        return out;
    }

    /** Équipement d'un mob ({@code IRON_HELMET HEAD}, {@code KingsCrown HEAD}) : objet, emplacement, icône. */
    private static List<Map<String, Object>> equipment(List<String> lines) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (String line : lines) {
            String s = line.trim().replaceAll("\\{[^}]*}", "");
            String[] parts = s.split("\\s+");
            String item = parts[0], slot = parts.length > 1 ? parts[1] : "";
            if (parts.length == 1 && item.contains(":")) { // ancienne écriture objet:emplacement
                slot = item.substring(item.indexOf(':') + 1);
                item = item.substring(0, item.indexOf(':'));
            }
            if (item.isEmpty()) {
                continue;
            }
            out.add(Map.of("item", item, "slot", slot.toLowerCase(Locale.ROOT), "icon", icon(item)));
        }
        return out;
    }

    /** L'objet du jeu qui représente un nom : objet Mythic (son matériau), matériau du jeu, sinon du papier. */
    private static String icon(String name) {
        MythicItem mi = MythicBukkit.inst().getItemManager().getItem(name).orElse(null);
        if (mi != null && mi.getMaterial() != null) {
            return mi.getMaterial().getKey().getKey();
        }
        Material mat = Material.matchMaterial(name);
        return mat != null ? mat.getKey().getKey() : "paper";
    }

    private static boolean hostile(MythicMob mm) {
        String type = mm.getEntityTypeString();
        try {
            EntityType et = Registry.ENTITY_TYPE.get(NamespacedKey.minecraft((type == null ? mm.getInternalName() : type).toLowerCase(Locale.ROOT)));
            return et == null || et.getEntityClass() == null || Enemy.class.isAssignableFrom(et.getEntityClass());
        } catch (IllegalArgumentException e) { // type écrit à la MythicMobs (BABY_ZOMBIE…), pas un identifiant du jeu
            return true;
        }
    }

    private static Object createMob(Call c) {
        String id = key(c.str("id"));
        MobExecutor mx = mobManager();
        if (mx.getMobNames().stream().anyMatch(n -> n.equalsIgnoreCase(id))) {
            throw new Fail("exists");
        }
        File f = new File(folder("mobs"), "nyxcore.yml");
        YamlConfiguration y = read(f);
        if (section(y, id) != null) {
            throw new Fail("exists");
        }
        if (!f.exists()) {
            y.options().setHeader(List.of("Mobs created from the NyxCore web panel. Edit them here or in the panel."));
        }
        applyMob(c, y.createSection(id), true);
        write(y, f);
        reloadSoon();
        c.audit("created mythic mob", id);
        return Map.of("ok", true, "id", id, "reload", true);
    }

    private static Object editMob(Call c, String id) {
        MythicMob mm = mob(id);
        File f = checked(mm.getFile());
        YamlConfiguration y = read(f);
        ConfigurationSection sec = section(y, mm.getInternalName());
        if (sec == null) {
            throw new Fail("missing");
        }
        applyMob(c, sec, false);
        write(y, f);
        reloadSoon();
        c.audit("edited mythic mob", mm.getInternalName());
        return Map.of("ok", true, "id", mm.getInternalName(), "reload", true);
    }

    /** Champs principaux d'un mob, vérifiés ; un champ vide est retiré du fichier (valeur par défaut de MythicMobs). */
    private static void applyMob(Call c, ConfigurationSection sec, boolean creating) {
        JsonObject b = c.body();
        if (b.has("type") || creating) {
            String type = c.str("type", "").trim();
            if (type.isEmpty()) {
                if (creating) {
                    throw new Fail("type");
                }
                put(sec, "Type", null);
            } else {
                if (!type.matches("[A-Za-z_]{1,40}") || MythicEntityType.get(type) == null) {
                    throw new Fail("type");
                }
                put(sec, "Type", type.toUpperCase(Locale.ROOT));
            }
        }
        if (b.has("display")) {
            String d = c.str("display", "").strip();
            put(sec, "Display", d.isEmpty() ? null : Page.text(d, 160));
        }
        numField(c, sec, "health", "Health", 0.01, 1e9, creating ? 20d : null);
        numField(c, sec, "damage", "Damage", 0, 1e9, null);
        numField(c, sec, "armor", "Armor", 0, 1e6, null);
        if (b.has("faction")) {
            String fa = c.str("faction", "").trim();
            put(sec, "Faction", fa.isEmpty() ? null : key(fa));
        }
        if (b.has("options") && b.get("options").isJsonObject()) {
            JsonObject o = b.getAsJsonObject("options");
            ConfigurationSection opts = sub(sec, "Options");
            for (Map.Entry<String, JsonElement> e : o.entrySet()) {
                String k = e.getKey();
                String v = e.getValue() == null || e.getValue().isJsonNull() ? "" : e.getValue().getAsString().trim();
                Object val;
                if (v.isEmpty() || v.equals("none")) {
                    val = null;
                } else if (NUM_OPTS.contains(k)) {
                    val = clean(Page.num(v, 0, 2048));
                } else if (BOOL_OPTS.contains(k)) {
                    if (!v.equals("true") && !v.equals("false")) {
                        throw new Fail("option");
                    }
                    val = Boolean.parseBoolean(v);
                } else if (k.equals("Despawn")) {
                    if (!DESPAWN.contains(v.toLowerCase(Locale.ROOT))) {
                        throw new Fail("option");
                    }
                    val = v.equals("true") || v.equals("false") ? (Object) Boolean.parseBoolean(v) : v.toLowerCase(Locale.ROOT);
                } else {
                    throw new Fail("option");
                }
                put(opts, k, val);
            }
            if (opts.getKeys(false).isEmpty()) {
                put(sec, "Options", null);
            }
        }
    }

    private static void numField(Call c, ConfigurationSection sec, String field, String yamlKey, double min, double max, Double def) {
        if (!c.body().has(field)) {
            if (def != null) {
                put(sec, yamlKey, clean(def));
            }
            return;
        }
        String v = c.str(field, "").trim();
        if (v.isEmpty()) {
            put(sec, yamlKey, def == null ? null : clean(def));
            return;
        }
        put(sec, yamlKey, clean(Page.num(v, min, max)));
    }

    private static Object spawn(Call c, String id) {
        MythicMob mm = mob(id);
        int n = (int) Page.num(c.str("amount", "1"), 1, 50);
        Location at;
        String target;
        if (c.str("player") != null && !c.str("player").isBlank()) {
            Player p = online(c.str("player"));
            // trois blocs devant le joueur, à sa hauteur (s'il regarde droit en haut ou en bas : vers l'est)
            Vector dir = p.getLocation().getDirection().setY(0);
            at = p.getLocation().add(dir.lengthSquared() < 1e-4 ? new Vector(3, 0, 0) : dir.normalize().multiply(3));
            target = p.getName();
        } else {
            at = location(c);
            target = at.getWorld().getName() + " " + at.getBlockX() + " " + at.getBlockY() + " " + at.getBlockZ();
        }
        int done = 0;
        for (int i = 0; i < n; i++) {
            if (mobManager().spawnMob(mm.getInternalName(), at) != null) {
                done++;
            }
        }
        c.audit("spawned " + done + " " + mm.getInternalName() + (c.str("player") != null && !c.str("player").isBlank() ? " next to" : " at"), target);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("spawned", done);
        World w = at.getWorld();
        if ((w.getDifficulty() == Difficulty.PEACEFUL || !w.getAllowMonsters()) && hostile(mm)) {
            out.put("warning", "peaceful"); // un mob hostile disparaît aussitôt sur un monde paisible
        }
        return out;
    }

    private static Object kill(Call c, String id) {
        MythicMob mm = mob(id);
        MobExecutor mx = mobManager();
        List<ActiveMob> list = new ArrayList<>(mx.getActiveMobs(am -> am.getMobType().equalsIgnoreCase(mm.getInternalName())));
        for (ActiveMob am : list) { // comme « mm mobs kill » : retiré du suivi, puis du monde
            am.setDespawned();
            mx.unregisterActiveMob(am);
            am.getEntity().remove();
        }
        c.audit("killed " + list.size() + " living", mm.getInternalName());
        return Map.of("killed", list.size());
    }

    private static Object deleteMob(Call c, String id) {
        MythicMob mm = mob(id);
        if (!(mm instanceof MobType mt)) {
            throw new Fail("missing");
        }
        checked(mm.getFile());
        mobManager().deleteMob(mt); // retire le mob de MythicMobs et sa section du fichier
        c.audit("deleted mythic mob", mm.getInternalName());
        return null;
    }

    /* =====================================================================================================================
       objets
       ===================================================================================================================== */

    private static ItemExecutor itemManager() {
        return MythicBukkit.inst().getItemManager();
    }

    private static MythicItem item(String id) {
        MythicItem mi = itemManager().getItem(id).orElse(null);
        if (mi == null) {
            throw new Fail("missing");
        }
        return mi;
    }

    private static List<Map<String, Object>> items() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (MythicItem mi : itemManager().getItems()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", mi.getInternalName());
            String display = mi.getDisplayName();
            String plain = plain(display);
            m.put("display", display == null ? "" : display);
            m.put("name", plain == null || plain.isEmpty() ? mi.getInternalName() : plain);
            m.put("material", mi.getMaterial() == null ? "paper" : mi.getMaterial().getKey().getKey());
            List<String> lore = mi.getLore();
            m.put("lore", lore == null ? List.of() : lore);
            List<String> ench = new ArrayList<>();
            try {
                mi.getEnchantments().forEach((e, lvl) -> ench.add(e.getKey().getKey() + " " + lvl.get()));
            } catch (RuntimeException ignored) {
                // niveau donné par une variable : on n'en montre rien
            }
            m.put("enchants", ench);
            m.put("amount", mi.getAmount());
            m.put("model", mi.getCustomModelData());
            m.put("file", rel(mi.getFile()));
            out.add(m);
        }
        out.sort(Comparator.comparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    private static Object createItem(Call c) {
        String id = key(c.str("id"));
        if (itemManager().getItemNames().stream().anyMatch(n -> n.equalsIgnoreCase(id))) {
            throw new Fail("exists");
        }
        File f = new File(folder("items"), "nyxcore.yml");
        YamlConfiguration y = read(f);
        if (section(y, id) != null) {
            throw new Fail("exists");
        }
        if (!f.exists()) {
            y.options().setHeader(List.of("Items created from the NyxCore web panel. Edit them here or in the panel."));
        }
        applyItem(c, y.createSection(id), true);
        write(y, f);
        reloadSoon();
        c.audit("created mythic item", id);
        return Map.of("ok", true, "id", id, "reload", true);
    }

    private static Object editItem(Call c, String id) {
        MythicItem mi = item(id);
        File f = checked(mi.getFile());
        YamlConfiguration y = read(f);
        ConfigurationSection sec = section(y, mi.getInternalName());
        if (sec == null) {
            throw new Fail("missing");
        }
        applyItem(c, sec, false);
        write(y, f);
        reloadSoon();
        c.audit("edited mythic item", mi.getInternalName());
        return Map.of("ok", true, "id", mi.getInternalName(), "reload", true);
    }

    private static void applyItem(Call c, ConfigurationSection sec, boolean creating) {
        if (c.body().has("material") || creating) {
            String v = c.str("material", "").trim();
            Material mat = v.matches("[A-Za-z0-9_:]{1,64}") ? Material.matchMaterial(v) : null;
            if (mat == null || !mat.isItem() || mat.isAir()) {
                throw new Fail("material");
            }
            // MythicMobs lit « Id », puis « Material » : on écrit là où le fichier l'a déjà mis
            String k = has(sec, "Id") ? "Id" : "Material";
            put(sec, k, mat.name());
        }
        if (c.body().has("display")) {
            String d = c.str("display", "").strip();
            put(sec, "Display", d.isEmpty() ? null : Page.text(d, 160));
        }
        if (c.body().has("lore")) {
            List<String> lore = c.list("lore");
            if (lore.size() > 30) {
                throw new Fail("text");
            }
            List<String> clean = new ArrayList<>();
            for (String l : lore) {
                clean.add(Page.text(l, 200));
            }
            while (!clean.isEmpty() && clean.get(clean.size() - 1).isBlank()) {
                clean.remove(clean.size() - 1);
            }
            put(sec, "Lore", clean.isEmpty() ? null : clean);
        }
    }

    private static Object give(Call c, String id) {
        MythicItem mi = item(id);
        Player p = online(c.str("player"));
        int amount = (int) Page.num(c.str("amount", "1"), 1, 2304);
        ItemStack base = itemManager().getItemStack(mi.getInternalName(), 1);
        if (base == null) {
            throw new Fail("missing");
        }
        int left = amount, stack = Math.max(1, base.getMaxStackSize());
        while (left > 0) {
            ItemStack it = base.clone();
            it.setAmount(Math.min(stack, left));
            left -= it.getAmount();
            // inventaire plein : le reste tombe à ses pieds
            p.getInventory().addItem(it).values().forEach(rest -> p.getWorld().dropItemNaturally(p.getLocation(), rest));
        }
        c.audit("gave " + amount + " mythic:" + mi.getInternalName() + " to", p.getName());
        return null;
    }

    private static Object deleteItem(Call c, String id) {
        MythicItem mi = item(id);
        checked(mi.getFile());
        itemManager().deleteItem(mi); // retire l'objet de MythicMobs et sa section du fichier
        c.audit("deleted mythic item", mi.getInternalName());
        return null;
    }

    /* =====================================================================================================================
       générateurs (spawners MythicMobs : enregistrés par MythicMobs lui-même à chaque réglage)
       ===================================================================================================================== */

    private static SpawnerManager spawnerManager() {
        return MythicBukkit.inst().getSpawnerManager();
    }

    private static MythicSpawner spawner(String name) {
        MythicSpawner sp = spawnerManager().getSpawnerByName(name);
        if (sp == null) {
            throw new Fail("missing");
        }
        return sp;
    }

    private static List<Map<String, Object>> spawners() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (MythicSpawner sp : spawnerManager().getSpawners()) {
            out.add(json(sp));
        }
        out.sort(Comparator.comparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    private static Map<String, Object> json(MythicSpawner sp) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", sp.getName());
        m.put("group", sp.getGroup());
        m.put("world", sp.getWorldName());
        m.put("at", List.of(sp.getBlockX(), sp.getBlockY(), sp.getBlockZ()));
        m.put("mob", sp.getTypeName());
        m.put("cooldown", sp.getCooldownSeconds());
        m.put("remaining", sp.getRemainingCooldownSeconds());
        m.put("warmup", sp.getWarmupSeconds());
        m.put("max", intOf(sp.getMaxMobs()));
        m.put("perSpawn", sp.getMobsPerSpawn());
        m.put("radius", sp.getSpawnRadius());
        m.put("activation", sp.getActivationRange());
        m.put("leash", sp.getLeashRange());
        m.put("level", intOf(sp.getMobLevel()));
        m.put("active", sp.getNumberOfMobs());
        m.put("timer", sp.getUseTimer());
        m.put("checkPlayers", sp.isCheckForPlayers());
        return m;
    }

    private static int intOf(PlaceholderInt p) {
        try {
            return p == null ? 0 : p.get();
        } catch (RuntimeException e) { // valeur donnée par une variable
            return 0;
        }
    }

    private static Object createSpawner(Call c) {
        String name = key(c.str("name"));
        SpawnerManager sm = spawnerManager();
        if (sm.getSpawnerByName(name) != null || sm.getSpawnerByHashcode(name.hashCode()).isPresent()) {
            throw new Fail("exists");
        }
        MythicMob mm = mob(key(c.str("mob")));
        Location at;
        if (c.bool("here")) {
            Player p = c.player();
            if (p == null) {
                throw new Fail("ingame");
            }
            at = p.getLocation().getBlock().getLocation();
        } else {
            at = location(c).getBlock().getLocation();
        }
        MythicSpawner sp = sm.createSpawner(name, at, mm.getInternalName());
        if (sp == null) {
            throw new Fail("exists");
        }
        applySpawner(c, sp);
        c.audit("created mythic spawner", name + " (" + at.getWorld().getName() + " " + at.getBlockX() + " " + at.getBlockY() + " " + at.getBlockZ() + ")");
        return json(sp);
    }

    private static Object editSpawner(Call c, String name) {
        MythicSpawner sp = spawner(name);
        applySpawner(c, sp);
        if (c.body().has("at")) {
            Location at = location(c).getBlock().getLocation();
            if (!spawnerManager().moveSpawner(sp, BukkitAdapter.adapt(at))) {
                throw new Fail("move");
            }
        }
        c.audit("edited mythic spawner", sp.getName());
        return json(sp);
    }

    /** Réglages d'un générateur ; chaque setter de MythicMobs enregistre le fichier du générateur. */
    private static void applySpawner(Call c, MythicSpawner sp) {
        JsonObject b = c.body();
        if (b.has("mob") && !c.str("mob", "").isBlank()) {
            MythicMob mm = mob(key(c.str("mob")));
            if (!sp.setType(mm.getInternalName())) {
                throw new Fail("mob");
            }
        }
        if (b.has("cooldown")) {
            sp.setCooldownSeconds((int) Page.num(c.str("cooldown"), 0, 86_400));
        }
        if (b.has("max")) {
            sp.setMaxMobs(PlaceholderInt.of(String.valueOf((int) Page.num(c.str("max"), 1, 1000))));
        }
        if (b.has("perSpawn")) {
            sp.setMobsPerSpawn((int) Page.num(c.str("perSpawn"), 1, 100));
        }
        if (b.has("radius")) {
            sp.setSpawnRadius(Page.num(c.str("radius"), 0, 64));
        }
        if (b.has("activation")) {
            sp.setActivationRange(Page.num(c.str("activation"), 0, 512));
        }
        if (b.has("leash")) {
            sp.setLeashRange(Page.num(c.str("leash"), 0, 512));
        }
    }

    /** Marche / arrêt : l'apparition automatique (UseTimer de MythicMobs, gardé dans son fichier). */
    private static Object toggleSpawner(Call c, String name) {
        MythicSpawner sp = spawner(name);
        boolean on = c.bool("on");
        sp.setUseTimer(on);
        c.audit(on ? "turned on mythic spawner" : "turned off mythic spawner", sp.getName());
        return json(sp);
    }

    private static Object activateSpawner(Call c, String name) {
        MythicSpawner sp = spawner(name);
        sp.ActivateSpawner();
        c.audit("activated mythic spawner", sp.getName());
        return json(sp);
    }

    private static Object teleportSpawner(Call c, String name) {
        MythicSpawner sp = spawner(name);
        Player p = c.player();
        if (p == null) {
            throw new Fail("ingame");
        }
        World w = Page.world(sp.getWorldName());
        p.teleport(new Location(w, sp.getBlockX() + .5, sp.getBlockY() + 1, sp.getBlockZ() + .5, p.getLocation().getYaw(), p.getLocation().getPitch()));
        c.audit("teleported to mythic spawner", sp.getName());
        return null;
    }

    private static Object deleteSpawner(Call c, String name) {
        MythicSpawner sp = spawner(name);
        if (!spawnerManager().removeSpawner(sp)) {
            throw new Fail("storage");
        }
        c.audit("deleted mythic spawner", sp.getName());
        return null;
    }

    /* =====================================================================================================================
       compétences
       ===================================================================================================================== */

    private static List<Map<String, Object>> skills() {
        return MythicMobsLines.skills();
    }

    /* =====================================================================================================================
       lien ModelEngine (appelé par ModelEnginePage quand MythicMobs est là)
       ===================================================================================================================== */

    /** Modèles posés par la compétence {@code model{mid=…}} dans une liste Skills. */
    static List<String> models(List<String> skills) {
        List<String> out = new ArrayList<>();
        for (String line : skills) {
            String mid = modelOf(line);
            if (mid != null && !out.contains(mid)) {
                out.add(mid);
            }
        }
        return out;
    }

    private static String modelOf(String line) {
        Matcher m = MODEL_LINE.matcher(line);
        if (!m.find()) {
            return null;
        }
        for (String kv : m.group(1).split(";")) {
            int i = kv.indexOf('=');
            if (i > 0 && MODEL_KEYS.contains(kv.substring(0, i).trim().toLowerCase(Locale.ROOT))) {
                return kv.substring(i + 1).trim().replaceAll("^[\"']|[\"']$", "");
            }
        }
        return null;
    }

    /** Les mobs MythicMobs pour la page ModelEngine : identifiant, nom, créature, modèles posés. */
    static List<Map<String, Object>> linkList() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (String name : mobManager().getMobNames()) {
            MythicMob mm = mobManager().getMythicMob(name).orElse(null);
            if (mm == null) {
                continue;
            }
            Map<String, Object> m = new LinkedHashMap<>();
            String plain = plain(raw(mm.getConfig(), "Display"));
            String type = mm.getEntityTypeString();
            m.put("id", mm.getInternalName());
            m.put("name", plain == null || plain.isEmpty() ? mm.getInternalName() : plain);
            m.put("type", (type == null ? mm.getInternalName() : type).toLowerCase(Locale.ROOT));
            m.put("models", mm.getConfig() == null ? List.of() : models(mm.getConfig().getStringList("Skills")));
            out.add(m);
        }
        out.sort(Comparator.comparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    /** Le type MythicMobs d'une entité vivante (null si ce n'est pas un mob MythicMobs). */
    static String mythicType(org.bukkit.entity.Entity e) {
        return mobManager().getMythicType(e).orElse(null);
    }

    /**
     * Pose ({@code add}) ou retire le modèle d'un mob : la ligne {@code model{mid=<modèle>} @self ~onSpawn} dans sa liste
     * Skills, puis rechargement. Retirer enlève toutes les compétences {@code model} de ce modèle (et elles seules).
     */
    static String setModel(String mobId, String model, boolean add) {
        MythicMob mm = mob(key(mobId));
        File f = checked(mm.getFile());
        YamlConfiguration y = read(f);
        ConfigurationSection sec = section(y, mm.getInternalName());
        if (sec == null) {
            throw new Fail("missing");
        }
        String k = keyOf(sec, "Skills");
        List<?> rawList = sec.getList(k, List.of());
        if (rawList.stream().anyMatch(o -> !(o instanceof String))) {
            throw new Fail("yaml"); // liste écrite autrement : on n'y touche pas plutôt que de perdre des lignes
        }
        List<String> lines = new ArrayList<>(sec.getStringList(k));
        boolean has = lines.stream().anyMatch(l -> model.equalsIgnoreCase(modelOf(l)));
        if (add) {
            if (has) {
                throw new Fail("exists");
            }
            lines.add("model{mid=" + model + "} @self ~onSpawn");
        } else if (!lines.removeIf(l -> model.equalsIgnoreCase(modelOf(l)))) {
            throw new Fail("missing");
        }
        sec.set(k, lines.isEmpty() ? null : lines);
        write(y, f);
        reloadSoon();
        return mm.getInternalName();
    }

    /* =====================================================================================================================
       outils
       ===================================================================================================================== */

    /** {@code mm reload} au tic suivant (une seule fois même si plusieurs écritures se suivent). */
    static void reloadSoon() {
        if (reloadQueued) {
            return;
        }
        reloadQueued = true;
        Bukkit.getScheduler().runTask(JavaPlugin.getProvidingPlugin(MythicMobsPage.class), () -> {
            reloadQueued = false;
            Page.console("mm reload");
        });
    }

    static String key(String s) {
        if (s == null || !KEY.matcher(s).matches()) {
            throw new Fail("name");
        }
        return s;
    }

    private static Player online(String name) {
        Player p = Bukkit.getPlayerExact(Page.playerName(name));
        if (p == null) {
            throw new Fail("player");
        }
        return p;
    }

    /** {@code world} et {@code at:[x,y,z]} du corps. */
    private static Location location(Call c) {
        World w = Page.world(c.str("world"));
        JsonElement e = c.body().get("at");
        if (e == null || !e.isJsonArray() || e.getAsJsonArray().size() != 3) {
            throw new Fail("number");
        }
        JsonArray a = e.getAsJsonArray();
        int x = (int) Page.num(a.get(0).getAsString(), -30_000_000, 30_000_000);
        int y = (int) Page.num(a.get(1).getAsString(), w.getMinHeight(), w.getMaxHeight() - 1);
        int z = (int) Page.num(a.get(2).getAsString(), -30_000_000, 30_000_000);
        return new Location(w, x + .5, y, z + .5);
    }

    static File root() {
        return MythicBukkit.inst().getDataFolder();
    }

    /** Un dossier de MythicMobs ({@code mobs}, {@code items}) tel qu'il est écrit sur le disque. */
    static File folder(String name) {
        File[] kids = root().listFiles(File::isDirectory);
        if (kids != null) {
            for (File k : kids) {
                if (k.getName().equalsIgnoreCase(name)) {
                    return k;
                }
            }
        }
        return new File(root(), name);
    }

    /** Un fichier donné par MythicMobs, vérifié : un .yml dans son propre dossier. */
    static File checked(File f) {
        if (f == null) {
            throw new Fail("file");
        }
        try {
            String base = root().getCanonicalPath() + File.separator, path = f.getCanonicalPath();
            String low = path.toLowerCase(Locale.ROOT);
            if (!path.startsWith(base) || !(low.endsWith(".yml") || low.endsWith(".yaml")) || !f.isFile()) {
                throw new Fail("file");
            }
        } catch (IOException e) {
            throw new Fail("file");
        }
        return f;
    }

    static String rel(File f) {
        if (f == null) {
            return "";
        }
        try {
            return root().toPath().toAbsolutePath().normalize().relativize(f.toPath().toAbsolutePath().normalize()).toString().replace('\\', '/');
        } catch (IllegalArgumentException e) {
            return f.getName();
        }
    }

    static YamlConfiguration read(File f) {
        YamlConfiguration y = new YamlConfiguration();
        if (f.isFile()) {
            try {
                y.load(f);
            } catch (IOException | InvalidConfigurationException e) {
                throw new Fail("yaml");
            }
        }
        return y;
    }

    static void write(YamlConfiguration y, File f) {
        try {
            File dir = f.getParentFile();
            if (dir != null && !dir.isDirectory() && !dir.mkdirs()) {
                throw new Fail("storage");
            }
            y.save(f);
        } catch (IOException e) {
            throw new Fail("storage");
        }
    }

    /** La section d'un mob ou d'un objet : MythicMobs ne tient pas compte de la casse des noms. */
    static ConfigurationSection section(ConfigurationSection y, String id) {
        for (String k : y.getKeys(false)) {
            if (k.equalsIgnoreCase(id) && y.isConfigurationSection(k)) {
                return y.getConfigurationSection(k);
            }
        }
        return null;
    }

    /** La clé telle qu'elle est écrite dans la section (MythicMobs lit « health » comme « Health »). */
    static String keyOf(ConfigurationSection s, String key) {
        for (String k : s.getKeys(false)) {
            if (k.equalsIgnoreCase(key)) {
                return k;
            }
        }
        return key;
    }

    private static boolean has(ConfigurationSection s, String key) {
        return s.getKeys(false).stream().anyMatch(k -> k.equalsIgnoreCase(key));
    }

    static void put(ConfigurationSection s, String key, Object v) {
        s.set(keyOf(s, key), v);
    }

    private static ConfigurationSection sub(ConfigurationSection s, String key) {
        String k = keyOf(s, key);
        ConfigurationSection x = s.getConfigurationSection(k);
        return x != null ? x : s.createSection(k);
    }

    /** 40.0 s'écrit 40 dans le fichier. */
    static Object clean(double v) {
        return v == Math.rint(v) && Math.abs(v) < 1e9 ? (Object) (int) v : (Object) v;
    }

    static String raw(MythicConfig cfg, String path) {
        if (cfg == null) {
            return null;
        }
        try {
            String v = cfg.getString(path);
            return v == null || v.isEmpty() ? null : v;
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** Un nombre si la valeur en est un, sinon le texte (variable MythicMobs), sinon null. */
    static Object number(String raw) {
        if (raw == null) {
            return null;
        }
        try {
            double d = Double.parseDouble(raw.trim());
            return Double.isFinite(d) ? d : raw;
        } catch (NumberFormatException e) {
            return raw;
        }
    }

    /** Couleurs et balises retirées (codes &amp; et §, MiniMessage). */
    static String plain(String s) {
        if (s == null) {
            return null;
        }
        return s.replaceAll("<[^<>]{1,80}>", "").replaceAll("(?i)[&§](#[0-9a-f]{6}|[0-9a-fk-orx])", "").strip();
    }
}
