package fr.nyxstudio.nyxcore.integrations.pages;

import fr.nyxstudio.nyxcore.integrations.Page;
import fr.nyxstudio.nyxcore.integrations.Terrain;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Pattern;
import org.bukkit.Bukkit;
import org.bukkit.Difficulty;
import org.bukkit.GameMode;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.WorldType;
import org.bukkit.entity.Player;
import org.bukkit.entity.SpawnCategory;
import org.bukkit.plugin.Plugin;
import org.bukkit.plugin.java.JavaPlugin;
import org.mvplugins.multiverse.core.MultiverseCoreApi;
import org.mvplugins.multiverse.core.utils.result.Attempt;
import org.mvplugins.multiverse.core.world.LoadedMultiverseWorld;
import org.mvplugins.multiverse.core.world.MultiverseWorld;
import org.mvplugins.multiverse.core.world.WorldManager;
import org.mvplugins.multiverse.core.world.entity.EntitySpawnConfig;
import org.mvplugins.multiverse.core.world.options.CreateWorldOptions;
import org.mvplugins.multiverse.core.world.options.DeleteWorldOptions;
import org.mvplugins.multiverse.core.world.options.ImportWorldOptions;
import org.mvplugins.multiverse.core.world.options.RegenWorldOptions;
import org.mvplugins.multiverse.core.world.options.UnloadWorldOptions;
import org.mvplugins.multiverse.external.vavr.control.Try;

/**
 * Page Multiverse (API de Multiverse-Core 5) : les mondes du serveur en cartes (environnement, chargé, joueurs, graine,
 * difficulté, mode de jeu, PvP, alias en couleur) ; fiche pour changer leurs réglages, poser le point d'apparition,
 * téléporter le joueur de la session, charger ou décharger ; créer, importer, et pour les administrateurs du panneau
 * supprimer ou régénérer un monde
 * .
 * <pre>
 * GET  worlds                          mondes connus de Multiverse, monde par défaut, générateurs, dossiers à importer
 * POST edit/&lt;monde&gt;     {alias, difficulty, gamemode, pvp, monsters, animals, hidden, weather, hunger, flight, autoload, playerLimit}
 * POST spawn/&lt;monde&gt;    {here} ou {pos: [x, y, z]}    point d'apparition (à sa position : il faut être dans ce monde)
 * POST teleport/&lt;monde&gt;                          le joueur de la session, au point d'apparition
 * POST load/&lt;monde&gt;, unload/&lt;monde&gt;
 * POST create   {name, env, type, generator, seed, structures}
 * POST import   {name, env, generator}       un dossier de monde déjà présent sur le serveur
 * POST delete/&lt;monde&gt;   {sure}                    c.full() seulement : le dossier du monde est effacé
 * POST regen/&lt;monde&gt;    {seed, random, sure}      c.full() seulement : même nom, terrain refait (réglages gardés)
 * GET  terrain/&lt;monde&gt;?x0&amp;z0&amp;x1&amp;z1             terrain de la carte 3D (autour du point d'apparition)
 * </pre>
 * Créer, importer, charger, décharger, supprimer et régénérer prennent plusieurs secondes : la requête attend sur son fil
 * (2 minutes au plus) que le fil principal ait fini.
 */
public final class MultiversePage implements Page {

    private static final Pattern NAME = Pattern.compile("[A-Za-z0-9_\\-]{1,32}");
    private static final Pattern GENERATOR = Pattern.compile("[A-Za-z0-9_\\-:;.,=]{0,96}");

    private final Plugin self;

    public MultiversePage() {
        self = JavaPlugin.getProvidingPlugin(MultiversePage.class);
        MultiverseCoreApi.isLoaded(); // l'API de Multiverse 5 doit être là (Multiverse 4 : la page saute)
    }

    private static WorldManager manager() {
        if (!MultiverseCoreApi.isLoaded()) {
            throw new Fail("disabled");
        }
        return MultiverseCoreApi.get().getWorldManager();
    }

    private static MultiverseWorld world(String name) {
        Page.id(name);
        MultiverseWorld w = manager().getWorld(name).getOrNull();
        if (w == null) {
            throw new Fail("missing");
        }
        return w;
    }

    private static LoadedMultiverseWorld loaded(MultiverseWorld w) {
        LoadedMultiverseWorld lw = manager().getLoadedWorld(w).getOrNull();
        if (lw == null) {
            throw new Fail("unloaded");
        }
        return lw;
    }

    @Override
    public boolean async(Call c) {
        if (!c.post()) {
            return c.is("terrain", "*");
        }
        String a = c.at(0);
        return a.equals("create") || a.equals("import") || a.equals("delete") || a.equals("regen") || a.equals("load") || a.equals("unload");
    }

    @Override
    public Object handle(Call c) throws Exception {
        if (!c.post()) {
            if (c.is("terrain", "*")) {
                return Terrain.sample(Page.world(c.at(1)), c.query());
            }
            if (c.is("worlds")) {
                return worlds();
            }
            throw new Fail(404, "route");
        }
        if (c.is("create")) {
            return create(c);
        }
        if (c.is("import")) {
            return importWorld(c);
        }
        if (c.path().size() != 2) {
            throw new Fail(404, "route");
        }
        String name = c.at(1);
        return switch (c.at(0)) {
            case "edit" -> edit(c, world(name));
            case "spawn" -> spawn(c, world(name));
            case "teleport" -> teleport(c, world(name));
            case "load" -> load(c, name);
            case "unload" -> unload(c, name);
            case "delete" -> delete(c, name);
            case "regen" -> regen(c, name);
            default -> throw new Fail(404, "route");
        };
    }

    /** Sur le fil principal, en attendant 2 minutes au plus (créer un monde prépare ses tronçons de départ). */
    private <T> T inMain(Callable<T> task) throws Exception {
        if (Bukkit.isPrimaryThread()) {
            return task.call();
        }
        Future<T> f = Bukkit.getScheduler().callSyncMethod(self, task);
        try {
            return f.get(120, TimeUnit.SECONDS);
        } catch (ExecutionException e) {
            if (e.getCause() instanceof Fail fail) {
                throw fail;
            }
            throw e.getCause() instanceof Exception ex ? ex : e;
        } catch (TimeoutException e) {
            throw new Fail("timeout");
        }
    }

    /* ---------- lecture ---------- */

    private static String defaultWorld() {
        return Bukkit.getWorlds().isEmpty() ? "" : Bukkit.getWorlds().get(0).getName();
    }

    private Map<String, Object> worlds() {
        WorldManager wm = manager();
        String def = defaultWorld();
        List<Map<String, Object>> list = new ArrayList<>();
        for (MultiverseWorld w : wm.getWorlds()) {
            list.add(json(wm, w, def));
        }
        list.sort(Comparator.comparing((Map<String, Object> m) -> !Boolean.TRUE.equals(m.get("default")))
                .thenComparing(m -> !Boolean.TRUE.equals(m.get("loaded"))).thenComparing(m -> String.valueOf(m.get("name"))));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("worlds", list);
        out.put("default", def);
        out.put("potential", wm.getPotentialWorlds());
        List<String> gens = new ArrayList<>();
        try {
            MultiverseCoreApi.get().getGeneratorProvider().getRegisteredGeneratorPlugins().forEach(g -> gens.add(g.getPluginName()));
        } catch (RuntimeException ignored) {
            // liste des générateurs : seulement une aide à la saisie
        }
        out.put("generators", gens);
        Plugin mv = Bukkit.getPluginManager().getPlugin("Multiverse-Core");
        out.put("version", mv == null ? "?" : mv.getPluginMeta().getVersion());
        return out;
    }

    private static Map<String, Object> json(WorldManager wm, MultiverseWorld w, String def) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", w.getName());
        m.put("alias", w.getAlias());
        m.put("env", w.getEnvironment() == null ? "normal" : w.getEnvironment().name().toLowerCase(Locale.ROOT));
        m.put("loaded", w.isLoaded());
        m.put("default", w.getName().equals(def));
        m.put("seed", String.valueOf(w.getSeed())); // texte : un long ne tient pas dans un nombre JavaScript
        m.put("difficulty", w.getDifficulty() == null ? "normal" : w.getDifficulty().name().toLowerCase(Locale.ROOT));
        m.put("gamemode", w.getGameMode() == null ? "survival" : w.getGameMode().name().toLowerCase(Locale.ROOT));
        m.put("pvp", w.getPvp());
        m.put("monsters", spawns(w, SpawnCategory.MONSTER));
        m.put("animals", spawns(w, SpawnCategory.ANIMAL));
        m.put("hidden", w.isHidden());
        m.put("weather", w.isAllowWeather());
        m.put("hunger", w.isHunger());
        m.put("flight", w.isAllowFlight());
        m.put("autoload", w.isAutoLoad());
        m.put("playerLimit", w.getPlayerLimit());
        m.put("generator", w.getGenerator());
        Location sp = w.getSpawnLocation();
        if (sp != null) {
            m.put("spawn", List.of(sp.getBlockX(), sp.getBlockY(), sp.getBlockZ()));
        }
        LoadedMultiverseWorld lw = wm.getLoadedWorld(w).getOrNull();
        World bw = lw == null ? null : lw.getBukkitWorld().getOrNull();
        if (bw != null) {
            m.put("players", bw.getPlayers().stream().map(Player::getName).sorted().toList());
            WorldType type = lw.getWorldType().getOrNull();
            m.put("type", type == null ? null : type.name().toLowerCase(Locale.ROOT));
            m.put("structures", lw.canGenerateStructures().getOrElse(true));
            m.put("time", bw.getTime());
            m.put("storm", bw.hasStorm());
            m.put("chunks", bw.getLoadedChunks().length);
            m.put("entities", bw.getEntityCount());
            m.put("border", (int) bw.getWorldBorder().getSize());
        } else {
            m.put("players", List.of());
        }
        return m;
    }

    private static boolean spawns(MultiverseWorld w, SpawnCategory cat) {
        try {
            return w.getEntitySpawnConfig().getSpawnCategoryConfig(cat).isSpawn();
        } catch (RuntimeException e) {
            return true;
        }
    }

    /* ---------- écriture ---------- */

    private static void check(Try<Void> t) {
        if (t != null && t.isFailure()) {
            throw new Fail("value");
        }
    }

    private Object edit(Call c, MultiverseWorld w) {
        var b = c.body();
        List<String> changed = new ArrayList<>();
        if (b.has("alias")) {
            String a = Page.text(c.str("alias", ""), 64);
            check(w.setAlias(a));
            changed.add("alias");
        }
        if (b.has("difficulty")) {
            check(w.setDifficulty(enumOf(Difficulty.class, c.str("difficulty"))));
            changed.add("difficulty");
        }
        if (b.has("gamemode")) {
            check(w.setGameMode(enumOf(GameMode.class, c.str("gamemode"))));
            changed.add("gamemode");
        }
        if (b.has("pvp")) {
            check(w.setPvp(c.bool("pvp")));
            changed.add("pvp");
        }
        if (b.has("hidden")) {
            check(w.setHidden(c.bool("hidden")));
            changed.add("hidden");
        }
        if (b.has("weather")) {
            check(w.setAllowWeather(c.bool("weather")));
            changed.add("weather");
        }
        if (b.has("hunger")) {
            check(w.setHunger(c.bool("hunger")));
            changed.add("hunger");
        }
        if (b.has("flight")) {
            check(w.setAllowFlight(c.bool("flight")));
            changed.add("flight");
        }
        if (b.has("autoload")) {
            check(w.setAutoLoad(c.bool("autoload")));
            changed.add("autoload");
        }
        if (b.has("playerLimit")) {
            check(w.setPlayerLimit((int) Page.num(c.str("playerLimit"), -1, 10_000)));
            changed.add("playerLimit");
        }
        if (b.has("monsters") || b.has("animals")) {
            EntitySpawnConfig esc = w.getEntitySpawnConfig();
            if (b.has("monsters")) {
                check(esc.getSpawnCategoryConfig(SpawnCategory.MONSTER).setSpawn(c.bool("monsters")));
                changed.add("monsters");
            }
            if (b.has("animals")) {
                check(esc.getSpawnCategoryConfig(SpawnCategory.ANIMAL).setSpawn(c.bool("animals")));
                changed.add("animals");
            }
            check(w.setEntitySpawnConfig(esc));
            if (w.isLoaded()) {
                esc.applyConfigToWorld();
            }
        }
        if (changed.isEmpty()) {
            throw new Fail("nothing");
        }
        save();
        c.audit("changed " + String.join(", ", changed) + " of world", w.getName());
        return json(manager(), w, defaultWorld());
    }

    private static void save() {
        if (manager().saveWorldsConfig().isFailure()) {
            throw new Fail("storage");
        }
    }

    private static <E extends Enum<E>> E enumOf(Class<E> type, String v) {
        try {
            return Enum.valueOf(type, String.valueOf(v).toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new Fail("value");
        }
    }

    private Object spawn(Call c, MultiverseWorld w) {
        World bw = loaded(w).getBukkitWorld().getOrNull();
        if (bw == null) {
            throw new Fail("unloaded");
        }
        Location at;
        if (c.bool("here")) {
            Player p = c.player();
            if (p == null) {
                throw new Fail("ingame");
            }
            if (!p.getWorld().equals(bw)) {
                throw new Fail("elsewhere");
            }
            at = p.getLocation();
        } else {
            var a = c.body().has("pos") && c.body().get("pos").isJsonArray() ? c.body().getAsJsonArray("pos") : null;
            if (a == null || a.size() != 3) {
                throw new Fail("number");
            }
            at = new Location(bw, Page.num(a.get(0).getAsString(), -30_000_000, 30_000_000) + .5, Page.num(a.get(1).getAsString(), bw.getMinHeight(), bw.getMaxHeight()),
                    Page.num(a.get(2).getAsString(), -30_000_000, 30_000_000) + .5);
        }
        check(w.setSpawnLocation(at));
        save();
        c.audit("set the spawn of world " + w.getName() + " to", at.getBlockX() + " " + at.getBlockY() + " " + at.getBlockZ());
        return json(manager(), w, defaultWorld());
    }

    private Object teleport(Call c, MultiverseWorld w) {
        Player p = c.player();
        if (p == null) {
            throw new Fail("ingame");
        }
        loaded(w);
        Location at = w.getSpawnLocation();
        if (at == null || at.getWorld() == null) {
            throw new Fail("unloaded");
        }
        p.teleportAsync(at);
        c.audit("teleported to world", w.getName());
        return null;
    }

    private Object load(Call c, String name) throws Exception {
        Map<String, Object> out = inMain(() -> {
            MultiverseWorld w = world(name);
            if (w.isLoaded()) {
                throw new Fail("loaded");
            }
            fail(manager().loadWorld(w));
            return json(manager(), w, defaultWorld());
        });
        c.audit("loaded world", name);
        return out;
    }

    private Object unload(Call c, String name) throws Exception {
        Map<String, Object> out = inMain(() -> {
            MultiverseWorld w = world(name);
            LoadedMultiverseWorld lw = loaded(w);
            if (name.equals(defaultWorld())) {
                throw new Fail("default");
            }
            World bw = lw.getBukkitWorld().getOrNull();
            if (bw != null && !bw.getPlayers().isEmpty()) {
                throw new Fail("occupied");
            }
            fail(manager().unloadWorld(UnloadWorldOptions.world(lw).saveBukkitWorld(true)));
            return json(manager(), manager().getWorld(name).getOrElse(w), defaultWorld());
        });
        c.audit("unloaded world", name);
        return out;
    }

    private Object create(Call c) throws Exception {
        String name = c.str("name", "");
        if (!NAME.matcher(name).matches()) {
            throw new Fail("name");
        }
        World.Environment env = enumOf(World.Environment.class, c.str("env", "normal"));
        if (env == World.Environment.CUSTOM) {
            throw new Fail("value");
        }
        WorldType type = switch (c.str("type", "normal")) {
            case "flat" -> WorldType.FLAT;
            case "large_biomes" -> WorldType.LARGE_BIOMES;
            case "amplified" -> WorldType.AMPLIFIED;
            case "normal" -> WorldType.NORMAL;
            default -> throw new Fail("value");
        };
        String gen = generator(c), seed = c.str("seed", "").trim();
        if (!seed.isEmpty()) {
            Page.text(seed, 64);
        }
        boolean structures = !c.body().has("structures") || c.bool("structures");
        Map<String, Object> out = inMain(() -> {
            CreateWorldOptions o = CreateWorldOptions.worldName(name).environment(env).worldType(type).generateStructures(structures);
            if (!gen.isEmpty()) {
                o.generator(gen);
            }
            if (!seed.isEmpty()) {
                o.seed(seed);
            }
            LoadedMultiverseWorld lw = fail(manager().createWorld(o));
            return json(manager(), lw, defaultWorld());
        });
        c.audit("created world", name + " (" + env.name().toLowerCase(Locale.ROOT) + (gen.isEmpty() ? "" : ", " + gen) + ")");
        return out;
    }

    private Object importWorld(Call c) throws Exception {
        String name = c.str("name", "");
        if (!NAME.matcher(name).matches()) {
            throw new Fail("name");
        }
        World.Environment env = enumOf(World.Environment.class, c.str("env", "normal"));
        String gen = generator(c);
        Map<String, Object> out = inMain(() -> {
            if (!manager().getPotentialWorlds().contains(name)) {
                throw new Fail("folder"); // seulement un dossier de monde du serveur que Multiverse ne connaît pas encore
            }
            ImportWorldOptions o = ImportWorldOptions.worldName(name).environment(env);
            if (!gen.isEmpty()) {
                o.generator(gen);
            }
            LoadedMultiverseWorld lw = fail(manager().importWorld(o));
            return json(manager(), lw, defaultWorld());
        });
        c.audit("imported world", name);
        return out;
    }

    private Object delete(Call c, String name) throws Exception {
        if (!c.full()) {
            throw new Fail(403, "admin");
        }
        if (!c.bool("sure")) {
            throw new Fail("confirm");
        }
        inMain(() -> {
            MultiverseWorld w = world(name);
            if (name.equals(defaultWorld())) {
                throw new Fail("default");
            }
            fail(manager().deleteWorld(DeleteWorldOptions.world(w)));
            return null;
        });
        c.audit("deleted world", name);
        return null;
    }

    private Object regen(Call c, String name) throws Exception {
        if (!c.full()) {
            throw new Fail(403, "admin");
        }
        if (!c.bool("sure")) {
            throw new Fail("confirm");
        }
        boolean random = c.bool("random");
        String seed = c.str("seed", "").trim();
        if (!seed.isEmpty()) {
            Page.text(seed, 64);
        }
        Map<String, Object> out = inMain(() -> {
            MultiverseWorld w = world(name);
            if (name.equals(defaultWorld())) {
                throw new Fail("default");
            }
            RegenWorldOptions o = RegenWorldOptions.world(loaded(w)).randomSeed(random).keepGameRule(true).keepWorldConfig(true).keepWorldBorder(true);
            if (!random && !seed.isEmpty()) {
                o.seed(seed);
            }
            LoadedMultiverseWorld lw = fail(manager().regenWorld(o));
            return json(manager(), lw, defaultWorld());
        });
        c.audit("regenerated world", name + (random ? " (new seed)" : seed.isEmpty() ? "" : " (seed " + seed + ")"));
        return out;
    }

    private static String generator(Call c) {
        String g = c.str("generator", "").trim();
        if (!GENERATOR.matcher(g).matches()) {
            throw new Fail("generator");
        }
        return g;
    }

    /** La valeur d'un essai de Multiverse, ou son échec traduit en code court. */
    private static <T> T fail(Attempt<T, ?> a) {
        if (a.isSuccess()) {
            return a.get();
        }
        String r = a.getFailureReason() instanceof Enum<?> e ? e.name() : String.valueOf(a.getFailureReason());
        throw new Fail(r.contains("EXIST") ? "exists" : r.contains("WORLDNAME") || r.contains("NAMESPACED") ? "name"
                : r.contains("FOLDER") ? "folder" : r.contains("NON_EXISTENT") ? "missing" : r.contains("LOADING") ? "busy"
                : r.contains("UNLOAD_FAILED") ? "occupied" : r.contains("CANCELLED") ? "cancelled" : r.contains("ENVIRONMENT") ? "env"
                : r.contains("CREATOR") || r.contains("CREATE") ? "creator" : "failed");
    }
}
