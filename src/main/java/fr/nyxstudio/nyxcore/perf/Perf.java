package fr.nyxstudio.nyxcore.perf;

import com.google.gson.JsonObject;
import fr.nyxstudio.nyxcore.NyxCore;
import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.bukkit.Bukkit;
import org.bukkit.Chunk;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.NamespacedKey;
import org.bukkit.Tag;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.block.BlockState;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.configuration.file.YamlConfiguration;
import org.bukkit.entity.AbstractVillager;
import org.bukkit.entity.Animals;
import org.bukkit.entity.Boss;
import org.bukkit.entity.Enemy;
import org.bukkit.entity.Entity;
import org.bukkit.entity.ExperienceOrb;
import org.bukkit.entity.Item;
import org.bukkit.entity.LivingEntity;
import org.bukkit.entity.Mob;
import org.bukkit.entity.Player;
import org.bukkit.entity.Tameable;
import org.bukkit.entity.Vehicle;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.HandlerList;
import org.bukkit.event.Listener;
import org.bukkit.event.block.BlockPistonExtendEvent;
import org.bukkit.event.block.BlockPistonRetractEvent;
import org.bukkit.event.block.BlockRedstoneEvent;
import org.bukkit.event.entity.CreatureSpawnEvent;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.entity.EntityExplodeEvent;
import org.bukkit.event.entity.ItemSpawnEvent;
import org.bukkit.event.entity.SpawnerSpawnEvent;
import org.bukkit.event.inventory.InventoryMoveItemEvent;
import org.bukkit.event.player.PlayerInteractEntityEvent;
import org.bukkit.event.world.EntitiesLoadEvent;
import org.bukkit.inventory.ItemStack;
import org.bukkit.persistence.PersistentDataType;
import org.bukkit.scheduler.BukkitTask;

/**
 * Performance. Une analyse écoute le
 * serveur quelques dizaines de secondes (redstone, entonnoirs, pistons, apparitions, objets, explosions), puis recense chaque
 * chunk chargé (créatures, objets au sol, blocs actifs) et les classe du plus coûteux au moins coûteux. Hors analyse, aucun
 * écouteur d'activité n'est inscrit.
 *
 * <p>Les optimisations sont sûres et réversibles, rien n'est supprimé : créatures en surnombre mises au repos (réveillées
 * si on les frappe ou leur parle), entonnoirs et générateurs ralentis. La redstone n'est jamais touchée, pour ne pas casser
 * une machine : le panneau montre où elle tourne. Tout passe sur le fil principal.
 */
public final class Perf {

    /** Refus attendu : le code est traduit par le panneau (x.perf.err.code). */
    public static final class Fail extends RuntimeException {
        public Fail(String code) {
            super(code);
        }
    }

    /** Ce qui peut coûter dans un chunk : compté à la fin (créatures, blocs) ou par minute pendant l'analyse. */
    enum Source {
        ANIMALS("animals", false, 1.0, "wheat"), MONSTERS("monsters", false, 1.0, "rotten_flesh"), VILLAGERS("villagers", false, 4.0, "emerald"),
        ITEMS("items", false, 0.25, "apple"), XP("xp", false, 0.2, "experience_bottle"), VEHICLES("vehicles", false, 1.0, "hopper_minecart"),
        HOPPERS("hoppers", false, 0.6, "hopper"), FURNACES("furnaces", false, 0.3, "furnace"), SPAWNERS("spawners", false, 1.0, "spawner"),
        TILES("tiles", false, 0.1, "beacon"), REDSTONE("redstone", true, 0.02, "redstone"), TRANSFERS("transfers", true, 0.01, "barrel"),
        PISTONS("pistons", true, 0.2, "piston"), SPAWNS("spawns", true, 0.5, "zombie_spawn_egg"), DROPS("drops", true, 0.05, "dropper"),
        EXPLOSIONS("explosions", true, 2.0, "tnt");

        final String id;
        final boolean activity;
        final double weight;
        final String icon;

        Source(String id, boolean activity, double weight, String icon) {
            this.id = id;
            this.activity = activity;
            this.weight = weight;
            this.icon = icon;
        }
    }

    enum Measure {
        REST("rest-mobs"), HOPPERS("hoppers"), SPAWNERS("spawners");

        final String id;

        Measure(String id) {
            this.id = id;
        }
    }

    private static final int KEEP_PER_TYPE = 6;   // créatures de chaque espèce laissées actives dans un chunk optimisé
    private static final int LISTED = 120;        // chunks gardés dans le rapport
    private static final int CENSUS_PER_TICK = 40;
    private static final int SIMULATION_LOW = 6;
    private static final int MAX_SPOTS = 64;

    private final NyxCore plugin;
    private final NamespacedKey restKey;
    private final File file;
    private final Map<String, Opt> opts = new LinkedHashMap<>();
    private final Map<UUID, Set<Long>> slowHoppers = new HashMap<>();
    private final Map<UUID, Set<Long>> slowSpawners = new HashMap<>();
    private final Map<String, Integer> simulationBefore = new HashMap<>();
    private final Throttle throttle = new Throttle();
    private final Wake wake = new Wake();
    private boolean throttling;
    private boolean waking;
    private boolean restedEver;
    private String lastOpt;
    private Scan scan;
    private Report last;

    public Perf(NyxCore plugin) {
        this.plugin = plugin;
        this.restKey = new NamespacedKey(plugin, "rested");
        this.file = new File(plugin.getDataFolder(), "performance.yml");
        load();
    }

    public void stop() {
        if (scan != null) {
            scan.cancel();
        }
        HandlerList.unregisterAll(throttle);
        HandlerList.unregisterAll(wake);
    }

    /* ---------- routes ---------- */

    /** Une route du panneau, sur le fil principal. {@code audit} reçoit {action, cible} pour le journal. */
    public Object handle(String route, boolean post, JsonObject body, String by, UUID uuid, List<String[]> audit) {
        if (!post) {
            return switch (route) {
                case "status" -> status();
                case "report" -> report();
                case "optimizations" -> optimizations();
                case "chunk" -> chunk(cell(body));
                default -> throw new Fail("unknown");
            };
        }
        return switch (route) {
            case "scan" -> {
                start(clamp(num(body, "seconds", 60), 10, 300));
                audit.add(new String[] {"started a performance scan", ""});
                yield Map.of("ok", true);
            }
            case "optimize" -> {
                Cell c = cell(body);
                int rested = optimize(c, by);
                audit.add(new String[] {"optimized a chunk", c.label()});
                yield Map.of("ok", true, "rested", rested);
            }
            case "merge" -> {
                Cell c = cell(body);
                int merged = merge(c);
                audit.add(new String[] {"merged the items of a chunk", c.label()});
                yield Map.of("ok", true, "merged", merged);
            }
            case "top" -> {
                int n = top(clamp(num(body, "n", 5), 1, 20), by);
                audit.add(new String[] {"optimized the worst chunks", String.valueOf(n)});
                yield Map.of("ok", true, "optimized", n);
            }
            case "off" -> {
                Cell c = cell(body);
                if (!off(c.key())) {
                    throw new Fail("not_optimized");
                }
                audit.add(new String[] {"removed the optimization of a chunk", c.label()});
                yield Map.of("ok", true);
            }
            case "offall" -> {
                int n = 0;
                for (String k : new ArrayList<>(opts.keySet())) {
                    n += off(k) ? 1 : 0;
                }
                audit.add(new String[] {"removed all chunk optimizations", String.valueOf(n)});
                yield Map.of("ok", true, "removed", n);
            }
            case "undo" -> {
                if (lastOpt == null || !off(lastOpt)) {
                    throw new Fail("nothing");
                }
                audit.add(new String[] {"undid the last optimization", ""});
                yield Map.of("ok", true);
            }
            case "simulation" -> {
                boolean low = body.has("low") && body.get("low").getAsBoolean();
                int n = low ? lowerSimulation() : restoreSimulation();
                audit.add(new String[] {low ? "lowered the simulation distance" : "restored the simulation distance", ""});
                yield Map.of("ok", true, "worlds", n);
            }
            case "tp" -> {
                Cell c = cell(body);
                teleport(c, uuid);
                yield Map.of("ok", true);
            }
            default -> throw new Fail("unknown");
        };
    }

    private Cell cell(JsonObject body) {
        if (last == null) {
            throw new Fail("no_report");
        }
        int rank = num(body, "rank", 0);
        if (rank < 1 || rank > last.listed.size()) {
            throw new Fail("no_chunk");
        }
        return last.listed.get(rank - 1);
    }

    private static int num(JsonObject o, String k, int def) {
        try {
            return o.has(k) ? o.get(k).getAsInt() : def;
        } catch (RuntimeException e) {
            return def;
        }
    }

    private static int clamp(int v, int min, int max) {
        return Math.max(min, Math.min(max, v));
    }

    /* ---------- état ---------- */

    private Map<String, Object> status() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("scanning", scan != null);
        out.put("secondsLeft", scan == null ? 0 : scan.left);
        out.put("optimized", opts.size());
        out.put("canUndo", lastOpt != null && opts.containsKey(lastOpt));
        out.put("advice", advice());
        out.put("simulationLowered", !simulationBefore.isEmpty());
        return out;
    }

    /** Le bilan du serveur, lu à chaque fois : ce qui va, ce qui mérite un coup d'œil. */
    private List<Map<String, Object>> advice() {
        List<Map<String, Object>> out = new ArrayList<>();
        double tps = Math.min(20, Bukkit.getTPS()[0]);
        double mspt = Bukkit.getAverageTickTime();
        add(out, "tps", tps < 15 ? "bad" : tps < 18.5 ? "warn" : "ok", round(tps), 20);
        add(out, "mspt", mspt > 50 ? "bad" : mspt > 40 ? "warn" : "ok", round(mspt), 50);
        Runtime rt = Runtime.getRuntime();
        long max = rt.maxMemory() >> 20;
        long used = (rt.totalMemory() - rt.freeMemory()) >> 20;
        double share = used / (double) max;
        add(out, "memory", share > .92 ? "bad" : share > .8 ? "warn" : "ok", used, max);
        add(out, "heap", max < 2048 ? "warn" : "ok", max, 2048);
        int view = Bukkit.getViewDistance();
        add(out, "view", view > 12 ? "warn" : "ok", view, 12);
        int sim = 0;
        long entities = 0;
        long chunks = 0;
        for (World w : Bukkit.getWorlds()) {
            sim = Math.max(sim, w.getSimulationDistance());
            entities += w.getEntityCount();
            chunks += w.getChunkCount();
        }
        Map<String, Object> s = add(out, "simulation", sim > 8 ? "warn" : "ok", sim, 8);
        s.put("fix", sim > SIMULATION_LOW || !simulationBefore.isEmpty());
        s.put("lowered", !simulationBefore.isEmpty());
        s.put("target", SIMULATION_LOW);
        add(out, "entities", entities > 6000 ? "bad" : entities > 2500 ? "warn" : "ok", entities, 2500);
        int online = Math.max(1, Bukkit.getOnlinePlayers().size());
        add(out, "chunks", chunks / online > 1500 ? "warn" : "ok", chunks, 1500L * online);
        return out;
    }

    private static Map<String, Object> add(List<Map<String, Object>> out, String id, String level, Number value, Number limit) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id);
        m.put("level", level);
        m.put("value", value);
        m.put("limit", limit);
        out.add(m);
        return m;
    }

    private static double round(double v) {
        return Math.round(v * 10) / 10.0;
    }

    private Map<String, Object> report() {
        Report r = last;
        if (r == null) {
            return Map.of("report", false);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("report", true);
        out.put("finishedAt", r.finishedAt);
        out.put("seconds", r.seconds);
        out.put("chunksScanned", r.chunks);
        out.put("entities", r.entities);
        out.put("tiles", r.tiles);
        out.put("tps", round(r.tps));
        out.put("mspt", round(r.mspt));
        out.put("totalScore", r.total);
        out.put("listed", r.listed.size());
        out.put("top5Share", r.topShare(5));
        List<Map<String, Object>> list = new ArrayList<>();
        double[] totals = new double[Source.values().length];
        for (Cell c : r.listed) {
            for (Source s : Source.values()) {
                totals[s.ordinal()] += c.points(s);
            }
            list.add(json(c));
        }
        out.put("chunks", list);
        List<Map<String, Object>> causes = new ArrayList<>();
        for (Source s : Source.values()) {
            if (totals[s.ordinal()] > 0) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", s.id);
                m.put("icon", s.icon);
                m.put("points", totals[s.ordinal()]);
                causes.add(m);
            }
        }
        causes.sort(Comparator.comparingDouble((Map<String, Object> m) -> (double) m.get("points")).reversed());
        out.put("causes", causes);
        return out;
    }

    private Map<String, Object> json(Cell c) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("rank", c.rank);
        m.put("world", c.world);
        m.put("x", c.x);
        m.put("z", c.z);
        m.put("score", c.score);
        String[] impact = c.impact();
        m.put("impact", impact[0]);
        m.put("color", impact[1]);
        List<Map<String, Object>> causes = new ArrayList<>();
        List<Source> sorted = new ArrayList<>(List.of(Source.values()));
        sorted.sort(Comparator.comparingDouble(c::points).reversed());
        for (Source s : sorted) {
            if (c.points(s) < 0.5) {
                break;
            }
            Map<String, Object> k = new LinkedHashMap<>();
            k.put("id", s.id);
            k.put("icon", s.icon);
            k.put("value", Math.round(c.values[s.ordinal()]));
            k.put("points", c.points(s));
            k.put("activity", s.activity);
            causes.add(k);
        }
        m.put("causes", causes);
        List<Map<String, Object>> types = new ArrayList<>();
        c.types.entrySet().stream().sorted(Map.Entry.<String, Integer>comparingByValue().reversed()).limit(8)
                .forEach(e -> types.add(Map.of("type", e.getKey(), "count", e.getValue())));
        m.put("types", types);
        if (c.spot != null) {
            m.put("spot", Map.of("source", c.spot[0], "x", c.spot[1], "y", c.spot[2], "z", c.spot[3], "perMinute", c.spot[4]));
        }
        Opt o = opts.get(c.key());
        if (o != null) {
            m.put("optimized", json(o));
        }
        m.put("plan", plan(c).stream().map(x -> x.id).toList());
        return m;
    }

    private static Map<String, Object> json(Opt o) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("measures", o.measures.stream().map(x -> x.id).toList());
        m.put("since", o.since);
        m.put("by", o.by);
        m.put("rested", o.rested);
        return m;
    }

    /** La fiche d'un chunk : le rapport, ses points les plus actifs, ce qu'il contient maintenant, ses voisins du rapport. */
    private Map<String, Object> chunk(Cell c) {
        Map<String, Object> m = json(c);
        m.put("spots", c.spots.stream().map(s -> Map.of("source", s[0], "x", s[1], "y", s[2], "z", s[3], "perMinute", s[4])).toList());
        World w = Bukkit.getWorld(c.world);
        boolean loaded = w != null && w.isChunkLoaded(c.x, c.z);
        m.put("loaded", loaded);
        if (loaded) {
            Map<String, long[]> mobs = new LinkedHashMap<>(), blocks = new LinkedHashMap<>();
            Chunk ch = w.getChunkAt(c.x, c.z);
            for (Entity e : ch.getEntities()) {
                boolean resting = e instanceof Mob mob && !mob.isAware();
                if (resting || of(e) != null) {
                    long[] v = mobs.computeIfAbsent(e.getType().getKey().getKey(), k -> new long[5]);
                    v[0]++;
                    v[1] += e.getLocation().getBlockX();
                    v[2] += e.getLocation().getBlockY();
                    v[3] += e.getLocation().getBlockZ();
                    v[4] += resting ? 1 : 0;
                }
            }
            for (BlockState b : ch.getTileEntities(false)) {
                if (ofTile(b.getType()) != null) {
                    long[] v = blocks.computeIfAbsent(b.getType().getKey().getKey(), k -> new long[5]);
                    v[0]++;
                    v[1] += b.getX();
                    v[2] += b.getY();
                    v[3] += b.getZ();
                }
            }
            m.put("entities", groups(mobs));
            m.put("blocks", groups(blocks));
        }
        List<Map<String, Object>> near = new ArrayList<>();
        for (Cell o : last.listed) {
            if (o != c && o.world.equals(c.world) && Math.abs(o.x - c.x) <= 2 && Math.abs(o.z - c.z) <= 2) {
                Map<String, Object> n = new LinkedHashMap<>();
                n.put("rank", o.rank);
                n.put("x", o.x);
                n.put("z", o.z);
                n.put("score", o.score);
                n.put("impact", o.impact()[0]);
                n.put("color", o.impact()[1]);
                near.add(n);
            }
        }
        m.put("near", near);
        return m;
    }

    /** Par type : combien, et le point moyen (pour poser un repère sur la carte). */
    private static List<Map<String, Object>> groups(Map<String, long[]> by) {
        List<Map<String, Object>> out = new ArrayList<>();
        by.entrySet().stream().sorted((a, b) -> Long.compare(b.getValue()[0], a.getValue()[0])).forEach(e -> {
            long[] v = e.getValue();
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("type", e.getKey());
            m.put("count", v[0]);
            m.put("x", v[1] / v[0]);
            m.put("y", v[2] / v[0]);
            m.put("z", v[3] / v[0]);
            m.put("resting", v[4]);
            out.add(m);
        });
        return out;
    }

    private List<Map<String, Object>> optimizations() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Opt o : opts.values()) {
            Map<String, Object> m = json(o);
            m.put("world", o.world);
            m.put("x", o.x);
            m.put("z", o.z);
            out.add(m);
        }
        return out;
    }

    /* ---------- l'analyse ---------- */

    private void start(int seconds) {
        if (scan != null) {
            throw new Fail("scanning");
        }
        scan = new Scan(seconds);
        scan.begin();
    }

    private static long chunkKey(int x, int z) {
        return ((long) x << 32) ^ (z & 0xffffffffL);
    }

    private final class Scan implements Listener {
        final int seconds;
        int left;
        double msptSum;
        double tpsSum;
        int samples;
        BukkitTask task;
        final Map<UUID, Map<Long, long[]>> activity = new HashMap<>();
        final Map<UUID, Map<Long, Map<Long, int[]>>> spots = new HashMap<>();

        Scan(int seconds) {
            this.seconds = seconds;
            this.left = seconds;
        }

        void begin() {
            Bukkit.getPluginManager().registerEvents(this, plugin);
            task = Bukkit.getScheduler().runTaskTimer(plugin, this::second, 20L, 20L);
        }

        void cancel() {
            HandlerList.unregisterAll(this);
            if (task != null) {
                task.cancel();
            }
        }

        void second() {
            msptSum += Bukkit.getAverageTickTime();
            tpsSum += Math.min(20, Bukkit.getTPS()[0]);
            samples++;
            if (--left <= 0) {
                cancel();
                census();
            }
        }

        void add(Source s, World w, int x, int y, int z) {
            long key = chunkKey(x >> 4, z >> 4);
            activity.computeIfAbsent(w.getUID(), u -> new HashMap<>()).computeIfAbsent(key, k -> new long[Source.values().length])[s.ordinal()]++;
            if (s == Source.DROPS) {
                return;
            }
            Map<Long, int[]> m = spots.computeIfAbsent(w.getUID(), u -> new HashMap<>()).computeIfAbsent(key, k -> new HashMap<>());
            long pos = ((long) (x & 0x3ffffff) << 38) | ((long) (z & 0x3ffffff) << 12) | (y & 0xfffL);
            int[] v = m.get(pos);
            if (v != null) {
                v[1]++;
            } else if (m.size() < MAX_SPOTS) {
                m.put(pos, new int[] {s.ordinal(), 1, x, y, z});
            }
        }

        void add(Source s, Block b) {
            add(s, b.getWorld(), b.getX(), b.getY(), b.getZ());
        }

        void add(Source s, Location l) {
            if (l != null && l.getWorld() != null) {
                add(s, l.getWorld(), l.getBlockX(), l.getBlockY(), l.getBlockZ());
            }
        }

        @EventHandler(priority = EventPriority.MONITOR)
        public void redstone(BlockRedstoneEvent e) {
            if (e.getOldCurrent() != e.getNewCurrent()) {
                add(Source.REDSTONE, e.getBlock());
            }
        }

        @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
        public void hopper(InventoryMoveItemEvent e) {
            add(Source.TRANSFERS, e.getInitiator().getLocation());
        }

        @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
        public void pistonOut(BlockPistonExtendEvent e) {
            add(Source.PISTONS, e.getBlock());
        }

        @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
        public void pistonIn(BlockPistonRetractEvent e) {
            add(Source.PISTONS, e.getBlock());
        }

        @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
        public void spawn(CreatureSpawnEvent e) {
            CreatureSpawnEvent.SpawnReason r = e.getSpawnReason();
            if (r != CreatureSpawnEvent.SpawnReason.COMMAND && r != CreatureSpawnEvent.SpawnReason.CUSTOM) {
                add(Source.SPAWNS, e.getLocation());
            }
        }

        @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
        public void drop(ItemSpawnEvent e) {
            add(Source.DROPS, e.getLocation());
        }

        @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
        public void explode(EntityExplodeEvent e) {
            add(Source.EXPLOSIONS, e.getLocation());
        }

        /** Recense les chunks chargés, quelques-uns par tick : une analyse ne doit pas faire le lag qu'elle cherche. */
        void census() {
            List<Chunk> todo = new ArrayList<>();
            for (World w : Bukkit.getWorlds()) {
                todo.addAll(List.of(w.getLoadedChunks()));
            }
            List<Cell> cells = new ArrayList<>(todo.size());
            long[] totals = new long[2];
            int[] at = new int[1];
            task = Bukkit.getScheduler().runTaskTimer(plugin, () -> {
                for (int n = 0; n < CENSUS_PER_TICK && at[0] < todo.size(); n++) {
                    Chunk c = todo.get(at[0]++);
                    if (c.isLoaded()) {
                        cells.add(count(c, totals));
                    }
                }
                if (at[0] >= todo.size()) {
                    task.cancel();
                    finish(cells, totals);
                }
            }, 1L, 1L);
        }

        Cell count(Chunk c, long[] totals) {
            Cell cell = new Cell(c.getWorld().getName(), c.getX(), c.getZ());
            for (Entity e : c.getEntities()) {
                Source s = of(e);
                if (s != null) {
                    cell.values[s.ordinal()]++;
                    totals[0]++;
                    cell.types.merge(e.getType().getKey().getKey(), 1, Integer::sum);
                }
            }
            for (BlockState b : c.getTileEntities(false)) {
                Source s = ofTile(b.getType());
                if (s != null) {
                    cell.values[s.ordinal()]++;
                    totals[1]++;
                }
            }
            Map<Long, long[]> world = activity.get(c.getWorld().getUID());
            long[] counted = world == null ? null : world.get(chunkKey(c.getX(), c.getZ()));
            if (counted != null) {
                for (Source s : Source.values()) {
                    if (s.activity) {
                        cell.values[s.ordinal()] = counted[s.ordinal()] * 60.0 / seconds;
                    }
                }
            }
            Map<Long, Map<Long, int[]>> ws = spots.get(c.getWorld().getUID());
            Map<Long, int[]> sp = ws == null ? null : ws.get(chunkKey(c.getX(), c.getZ()));
            if (sp != null) {
                List<int[]> top = new ArrayList<>(sp.values());
                top.sort((a, b) -> b[1] - a[1]);
                for (int[] v : top.subList(0, Math.min(12, top.size()))) {
                    cell.spots.add(new Object[] {Source.values()[v[0]].id, v[2], v[3], v[4], Math.round(v[1] * 60.0 / seconds)});
                }
                cell.spot = cell.spots.isEmpty() ? null : cell.spots.get(0);
            }
            cell.compute();
            return cell;
        }

        void finish(List<Cell> cells, long[] totals) {
            cells.sort(Comparator.comparingDouble((Cell c) -> c.score).reversed());
            Report r = new Report();
            r.finishedAt = System.currentTimeMillis();
            r.seconds = seconds;
            r.chunks = cells.size();
            r.entities = totals[0];
            r.tiles = totals[1];
            r.tps = samples == 0 ? 20 : tpsSum / samples;
            r.mspt = samples == 0 ? 0 : msptSum / samples;
            for (Cell c : cells) {
                r.total += c.score;
                if (c.score > 0 && r.listed.size() < LISTED) {
                    c.rank = r.listed.size() + 1;
                    r.listed.add(c);
                }
            }
            last = r;
            scan = null;
        }
    }

    private static Source of(Entity e) {
        if (e instanceof Player) {
            return null;
        }
        if (e instanceof Item) {
            return Source.ITEMS;
        }
        if (e instanceof ExperienceOrb) {
            return Source.XP;
        }
        if (e instanceof Mob m && !m.isAware()) {
            return null; // au repos : il ne coûte presque plus rien
        }
        if (e instanceof AbstractVillager) {
            return Source.VILLAGERS;
        }
        if (e instanceof Animals) {
            return Source.ANIMALS;
        }
        if (e instanceof Enemy || e instanceof Mob) {
            return Source.MONSTERS;
        }
        if (e instanceof Vehicle && !(e instanceof LivingEntity)) {
            return Source.VEHICLES;
        }
        return null;
    }

    private static final Map<Material, Source> TILE = new HashMap<>();

    static {
        tiles(Source.HOPPERS, "HOPPER");
        tiles(Source.FURNACES, "FURNACE", "BLAST_FURNACE", "SMOKER");
        tiles(Source.SPAWNERS, "SPAWNER", "TRIAL_SPAWNER");
        tiles(Source.TILES, "BEACON", "BREWING_STAND", "CAMPFIRE", "SOUL_CAMPFIRE", "CONDUIT", "BELL", "BEEHIVE", "BEE_NEST", "SCULK_SENSOR",
                "CALIBRATED_SCULK_SENSOR", "SCULK_CATALYST", "SCULK_SHRIEKER", "CRAFTER", "END_GATEWAY", "VAULT", "CREAKING_HEART");
        for (Material m : Tag.SHULKER_BOXES.getValues()) {
            TILE.put(m, Source.TILES);
        }
    }

    private static void tiles(Source s, String... names) {
        for (String n : names) {
            Material m = Material.matchMaterial(n);
            if (m != null) {
                TILE.put(m, s); // lu par nom : un bloc absent d'une autre version est ignoré
            }
        }
    }

    private static Source ofTile(Material m) {
        return TILE.get(m);
    }

    private static final class Cell {
        final String world;
        final int x;
        final int z;
        final double[] values = new double[Source.values().length];
        final Map<String, Integer> types = new HashMap<>();
        double score;
        int rank;
        Object[] spot;
        final List<Object[]> spots = new ArrayList<>();

        Cell(String world, int x, int z) {
            this.world = world;
            this.x = x;
            this.z = z;
        }

        double points(Source s) {
            return values[s.ordinal()] * s.weight;
        }

        void compute() {
            double sum = 0;
            for (Source s : Source.values()) {
                sum += points(s);
            }
            score = sum;
        }

        String key() {
            return world + ":" + x + ":" + z;
        }

        String label() {
            return world + " " + x + ", " + z;
        }

        String[] impact() {
            return score >= 300 ? new String[] {"critical", "#FF3B3B"} : score >= 90 ? new String[] {"high", "#FF8A2B"}
                    : score >= 25 ? new String[] {"medium", "#FFD23F"} : new String[] {"low", "#5FD35F"};
        }
    }

    private static final class Report {
        long finishedAt;
        int seconds;
        int chunks;
        long entities;
        long tiles;
        double tps;
        double mspt;
        double total;
        final List<Cell> listed = new ArrayList<>();

        double topShare(int n) {
            if (total <= 0) {
                return 0;
            }
            double sum = 0;
            for (int i = 0; i < Math.min(n, listed.size()); i++) {
                sum += listed.get(i).score;
            }
            return sum / total;
        }
    }

    /* ---------- les optimisations ---------- */

    private static final class Opt {
        String world;
        int x;
        int z;
        Set<Measure> measures = EnumSet.noneOf(Measure.class);
        long since;
        String by;
        int rested;

        String key() {
            return world + ":" + x + ":" + z;
        }
    }

    private Set<Measure> plan(Cell c) {
        Set<Measure> set = EnumSet.noneOf(Measure.class);
        if (c.points(Source.ANIMALS) + c.points(Source.MONSTERS) + c.points(Source.VILLAGERS) >= 1) {
            set.add(Measure.REST);
        }
        if (c.points(Source.TRANSFERS) >= 1) {
            set.add(Measure.HOPPERS);
        }
        if (c.points(Source.SPAWNS) >= 1 && c.values[Source.SPAWNERS.ordinal()] > 0) {
            set.add(Measure.SPAWNERS);
        }
        return set;
    }

    private int optimize(Cell c, String by) {
        Set<Measure> plan = plan(c);
        if (plan.isEmpty()) {
            throw new Fail("nothing");
        }
        World w = Bukkit.getWorld(c.world);
        if (w == null) {
            throw new Fail("no_chunk");
        }
        boolean loaded = w.isChunkLoaded(c.x, c.z);
        if (!loaded && plan.equals(EnumSet.of(Measure.REST))) {
            throw new Fail("not_loaded");
        }
        Opt o = opts.computeIfAbsent(c.key(), k -> new Opt());
        o.world = c.world;
        o.x = c.x;
        o.z = c.z;
        o.measures = plan;
        o.since = System.currentTimeMillis();
        o.by = by;
        if (plan.contains(Measure.REST) && loaded) {
            o.rested += rest(w.getChunkAt(c.x, c.z));
        }
        lastOpt = c.key();
        changed();
        return o.rested;
    }

    private int top(int n, String by) {
        if (last == null) {
            throw new Fail("no_report");
        }
        int done = 0;
        for (Cell c : last.listed) {
            if (done >= n) {
                break;
            }
            World w = Bukkit.getWorld(c.world);
            if (!opts.containsKey(c.key()) && !plan(c).isEmpty() && w != null && w.isChunkLoaded(c.x, c.z)) {
                optimize(c, by);
                done++;
            }
        }
        if (done == 0) {
            throw new Fail("nothing");
        }
        return done;
    }

    private boolean off(String key) {
        Opt o = opts.remove(key);
        if (o == null) {
            return false;
        }
        World w = Bukkit.getWorld(o.world);
        if (w != null) { // 3 × 3 : une créature au repos peut avoir été poussée dans le chunk d'à côté
            for (int dx = -1; dx <= 1; dx++) {
                for (int dz = -1; dz <= 1; dz++) {
                    String near = o.world + ":" + (o.x + dx) + ":" + (o.z + dz);
                    if (w.isChunkLoaded(o.x + dx, o.z + dz) && !opts.containsKey(near)) {
                        for (Entity e : w.getChunkAt(o.x + dx, o.z + dz).getEntities()) {
                            wakeUp(e);
                        }
                    }
                }
            }
        } // chunks non chargés : réveillés à leur prochain chargement (Wake)
        if (key.equals(lastOpt)) {
            lastOpt = null;
        }
        changed();
        return true;
    }

    /** Met au repos les créatures en surnombre. Jamais une créature nommée, apprivoisée, en laisse, montée, ni un boss. */
    private int rest(Chunk c) {
        Map<String, Integer> seen = new HashMap<>();
        int n = 0;
        for (Entity e : c.getEntities()) {
            if (!(e instanceof Mob m) || !m.isAware() || m instanceof Boss || m.customName() != null || m.isLeashed() || m.isInsideVehicle()
                    || !m.getPassengers().isEmpty() || (m instanceof Tameable t && t.isTamed())) {
                continue;
            }
            if (seen.merge(m.getType().getKey().getKey(), 1, Integer::sum) <= KEEP_PER_TYPE) {
                continue;
            }
            m.setAware(false);
            m.getPersistentDataContainer().set(restKey, PersistentDataType.BYTE, (byte) 1);
            n++;
        }
        if (n > 0) {
            restedEver = true;
        }
        return n;
    }

    private void wakeUp(Entity e) {
        if (e instanceof Mob m && m.getPersistentDataContainer().has(restKey, PersistentDataType.BYTE)) {
            m.setAware(true);
            m.getPersistentDataContainer().remove(restKey);
        }
    }

    /** Regroupe les objets identiques au sol et les orbes d'expérience du chunk : rien n'est perdu. */
    private int merge(Cell c) {
        World w = Bukkit.getWorld(c.world);
        if (w == null || !w.isChunkLoaded(c.x, c.z)) {
            throw new Fail("not_loaded");
        }
        List<Item> stacks = new ArrayList<>();
        ExperienceOrb orb = null;
        int merged = 0;
        for (Entity e : w.getChunkAt(c.x, c.z).getEntities()) {
            if (e instanceof Item item && !item.isDead()) {
                ItemStack add = item.getItemStack();
                for (Item target : stacks) {
                    ItemStack have = target.getItemStack();
                    if (have.isSimilar(add) && have.getAmount() < have.getMaxStackSize()) {
                        int moved = Math.min(add.getAmount(), have.getMaxStackSize() - have.getAmount());
                        have.setAmount(have.getAmount() + moved);
                        target.setItemStack(have);
                        add.setAmount(add.getAmount() - moved);
                        if (add.getAmount() <= 0) {
                            break;
                        }
                    }
                }
                if (add.getAmount() <= 0) {
                    item.remove();
                    merged++;
                } else {
                    item.setItemStack(add);
                    stacks.add(item);
                }
            } else if (e instanceof ExperienceOrb o) {
                if (orb == null) {
                    orb = o;
                } else {
                    orb.setExperience(orb.getExperience() + o.getExperience());
                    o.remove();
                    merged++;
                }
            }
        }
        if (merged == 0) {
            throw new Fail("nothing");
        }
        return merged;
    }

    private void teleport(Cell c, UUID uuid) {
        Player p = uuid == null ? null : Bukkit.getPlayer(uuid);
        World w = Bukkit.getWorld(c.world);
        if (p == null || w == null) {
            throw new Fail("offline");
        }
        int x = c.x * 16 + 8;
        int z = c.z * 16 + 8;
        w.getChunkAtAsync(c.x, c.z).thenAccept(ch -> p.teleportAsync(new Location(w, x + .5, w.getHighestBlockYAt(x, z) + 1.0, z + .5, p.getLocation().getYaw(), p.getLocation().getPitch())));
    }

    private int lowerSimulation() {
        int n = 0;
        for (World w : Bukkit.getWorlds()) {
            int v = w.getSimulationDistance();
            if (v > SIMULATION_LOW) {
                simulationBefore.putIfAbsent(w.getName(), v);
                w.setSimulationDistance(SIMULATION_LOW);
                n++;
            }
        }
        if (n == 0) {
            throw new Fail("nothing");
        }
        return n;
    }

    private int restoreSimulation() {
        int n = 0;
        for (Map.Entry<String, Integer> e : simulationBefore.entrySet()) {
            World w = Bukkit.getWorld(e.getKey());
            if (w != null) {
                w.setSimulationDistance(e.getValue());
                n++;
            }
        }
        simulationBefore.clear();
        if (n == 0) {
            throw new Fail("nothing");
        }
        return n;
    }

    /* ---------- ce qui reste actif ---------- */

    private void changed() {
        slowHoppers.clear();
        slowSpawners.clear();
        for (Opt o : opts.values()) {
            World w = Bukkit.getWorld(o.world);
            if (w == null) {
                continue;
            }
            if (o.measures.contains(Measure.HOPPERS)) {
                slowHoppers.computeIfAbsent(w.getUID(), u -> new HashSet<>()).add(chunkKey(o.x, o.z));
            }
            if (o.measures.contains(Measure.SPAWNERS)) {
                slowSpawners.computeIfAbsent(w.getUID(), u -> new HashSet<>()).add(chunkKey(o.x, o.z));
            }
        }
        boolean need = !slowHoppers.isEmpty() || !slowSpawners.isEmpty();
        if (need != throttling) {
            throttling = need;
            if (need) {
                Bukkit.getPluginManager().registerEvents(throttle, plugin);
            } else {
                HandlerList.unregisterAll(throttle);
                throttle.windows.clear();
            }
        }
        if (restedEver && !waking) {
            waking = true;
            Bukkit.getPluginManager().registerEvents(wake, plugin);
        }
        save();
    }

    /** Un entonnoir d'un chunk optimisé agit une fois par seconde, un générateur une fois toutes les 30 s. */
    private final class Throttle implements Listener {
        final Map<Long, long[]> windows = new HashMap<>();

        boolean allow(World w, int x, int y, int z, int period) {
            if (windows.size() > 20000) {
                windows.clear();
            }
            long now = System.currentTimeMillis() / 1000 / period;
            long key = w.getUID().getLeastSignificantBits() ^ ((long) x * 31 ^ (long) z << 21 ^ (long) y << 44);
            long[] v = windows.computeIfAbsent(key, k -> new long[] {-1});
            if (v[0] == now) {
                return false;
            }
            v[0] = now;
            return true;
        }

        boolean in(Map<UUID, Set<Long>> map, Location l) {
            if (l == null || l.getWorld() == null) {
                return false;
            }
            Set<Long> set = map.get(l.getWorld().getUID());
            return set != null && set.contains(chunkKey(l.getBlockX() >> 4, l.getBlockZ() >> 4));
        }

        @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
        public void hopper(InventoryMoveItemEvent e) {
            Location l = e.getInitiator().getLocation();
            if (in(slowHoppers, l) && !allow(l.getWorld(), l.getBlockX(), l.getBlockY(), l.getBlockZ(), 1)) {
                e.setCancelled(true);
            }
        }

        @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
        public void spawner(SpawnerSpawnEvent e) {
            Location l = e.getSpawner() == null ? e.getLocation() : e.getSpawner().getLocation();
            if (in(slowSpawners, l) && !allow(l.getWorld(), l.getBlockX(), l.getBlockY(), l.getBlockZ(), 30)) {
                e.setCancelled(true);
            }
        }
    }

    /** Une créature au repos se réveille si on la frappe ou lui parle, ou si son chunk n'est plus optimisé. */
    private final class Wake implements Listener {
        @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
        public void hit(EntityDamageEvent e) {
            wakeUp(e.getEntity());
        }

        @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
        public void talk(PlayerInteractEntityEvent e) {
            wakeUp(e.getRightClicked());
        }

        @EventHandler(priority = EventPriority.MONITOR)
        public void load(EntitiesLoadEvent e) {
            if (!opts.containsKey(e.getChunk().getWorld().getName() + ":" + e.getChunk().getX() + ":" + e.getChunk().getZ())) {
                e.getEntities().forEach(Perf.this::wakeUp);
            }
        }
    }

    /* ---------- fichier : les optimisations survivent à un redémarrage ---------- */

    private void load() {
        if (!file.exists()) {
            return;
        }
        YamlConfiguration y = YamlConfiguration.loadConfiguration(file);
        restedEver = y.getBoolean("rested-ever", false);
        ConfigurationSection list = y.getConfigurationSection("chunks");
        if (list != null) {
            for (String k : list.getKeys(false)) {
                ConfigurationSection s = list.getConfigurationSection(k);
                if (s == null) {
                    continue;
                }
                Opt o = new Opt();
                o.world = s.getString("world", "");
                o.x = s.getInt("x");
                o.z = s.getInt("z");
                o.since = s.getLong("since");
                o.by = s.getString("by", "?");
                o.rested = s.getInt("rested");
                for (Measure m : Measure.values()) {
                    if (s.getStringList("measures").contains(m.id)) {
                        o.measures.add(m);
                    }
                }
                opts.put(o.key(), o);
            }
        }
        changed();
    }

    private void save() {
        YamlConfiguration y = new YamlConfiguration();
        y.set("rested-ever", restedEver);
        int i = 0;
        for (Opt o : opts.values()) {
            String p = "chunks.c" + i++ + ".";
            y.set(p + "world", o.world);
            y.set(p + "x", o.x);
            y.set(p + "z", o.z);
            y.set(p + "since", o.since);
            y.set(p + "by", o.by);
            y.set(p + "rested", o.rested);
            y.set(p + "measures", o.measures.stream().map(m -> m.id).toList());
        }
        try {
            y.save(file);
        } catch (IOException e) {
            plugin.getLogger().warning("Could not save performance.yml: " + e.getMessage());
        }
    }
}
