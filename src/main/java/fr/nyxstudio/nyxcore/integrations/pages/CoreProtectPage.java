package fr.nyxstudio.nyxcore.integrations.pages;

import fr.nyxstudio.nyxcore.integrations.Page;
import fr.nyxstudio.nyxcore.integrations.Terrain;
import java.io.File;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Pattern;
import net.coreprotect.CoreProtect;
import net.coreprotect.CoreProtectAPI;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.configuration.file.FileConfiguration;
import org.bukkit.entity.Player;
import org.bukkit.plugin.Plugin;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * Page CoreProtect : chercher qui a fait quoi (joueurs, rayon autour d'un point ou d'un joueur, période, actions, blocs),
 * voir les changements sur la carte 3D, puis revenir en arrière (rollback) ou annuler un retour arrière (restore), sans
 * taper les commandes {@code /co}. API de CoreProtect v10 et plus ({@code performPartialLookup},
 * {@code performRollback}, {@code performRestore}) ; la recherche dans les coffres demande l'API 11+.
 * <pre>
 * GET  status                      version de l'API, base utilisée, ce que CoreProtect enregistre, derniers retours arrière
 * GET  lookup?filtres&amp;page&amp;per       une page de changements, les plus récents d'abord ({@code more} : il y en a d'autres)
 * GET  count?filtres               combien de changements (50 000 au plus), par action, bloc et joueur, et leur emprise
 * POST rollback {filtres, sure}    retour arrière, puis le résumé des blocs remis
 * POST restore  {filtres, sure}    annule un retour arrière sur les mêmes filtres
 * POST purge    {days, sure}       efface l'historique plus vieux que days jours (30 au moins) ; c.full() seulement
 * GET  terrain/&lt;monde&gt;?x0&amp;z0&amp;x1&amp;z1  terrain de la carte 3D
 * </pre>
 * Filtres (adresse ou corps, listes séparées par des virgules) : {@code users}, {@code time} (secondes), {@code where}
 * (none, me, player, pos), {@code radius}, {@code player}, {@code world}, {@code x y z}, {@code actions} (break, place,
 * click, kill), {@code blocks}, {@code mode} (blocks ou containers).
 * <p>
 * Toutes ces routes tournent hors du fil principal (base de données ; CoreProtect refuse un retour arrière lancé du fil
 * principal) ; la position d'un joueur se lit sur le fil principal.
 */
public final class CoreProtectPage implements Page {

    private static final int MAX_COUNT = 50_000, MAX_RADIUS = 512, MAX_PER = 100, LOG = 30;
    private static final int MAX_TIME = 10 * 365 * 86_400;
    private static final Pattern SOURCE = Pattern.compile("#[a-z_]{1,24}");
    private static final Map<String, Integer> ACTIONS = Map.of("break", 0, "place", 1, "click", 2, "kill", 3);
    /** Réglages de config.yml montrés dans l'onglet État (ce que CoreProtect enregistre). */
    private static final List<String> LOGGING = List.of("block-place", "block-break", "natural-break", "block-movement", "pistons",
            "block-burn", "block-ignite", "explosions", "entity-change", "entity-kills", "sign-text", "buckets", "leaf-decay", "tree-growth",
            "mushroom-growth", "vine-growth", "sculk-spread", "portals", "water-flow", "lava-flow", "liquid-tracking", "item-transactions",
            "item-drops", "item-pickups", "hopper-transactions", "player-interactions", "player-messages", "player-commands",
            "player-sessions", "username-changes", "worldedit");

    private final Plugin self;
    private final Deque<Map<String, Object>> log = new ArrayDeque<>();

    /** Filtres d'une recherche, déjà vérifiés. */
    private record Filters(int time, List<String> users, List<Object> blocks, List<Integer> actions, int radius, Location center,
                           boolean containers, String text) {
    }

    public CoreProtectPage() {
        self = JavaPlugin.getProvidingPlugin(CoreProtectPage.class);
        api(); // CoreProtect doit répondre (sinon la page saute)
    }

    private static CoreProtectAPI api() {
        CoreProtect cp = CoreProtect.getInstance();
        CoreProtectAPI api = cp == null ? null : cp.getAPI();
        if (api == null || !api.isEnabled()) {
            throw new Fail("disabled");
        }
        return api;
    }

    @Override
    public boolean async(Call c) {
        return true; // base de données ou fichiers partout ; ce qui touche au monde repasse par le fil principal (inMain)
    }

    @Override
    public Object handle(Call c) throws Exception {
        if (!c.post()) {
            if (c.is("terrain", "*")) {
                return Terrain.sample(Page.world(c.at(1)), c.query());
            }
            if (c.is("status")) {
                return status();
            }
            if (c.is("lookup")) {
                return lookup(c);
            }
            if (c.is("count")) {
                return count(filters(c, c::q));
            }
            throw new Fail(404, "route");
        }
        if (c.is("rollback") || c.is("restore")) {
            return rollback(c, c.is("rollback"));
        }
        if (c.is("purge")) {
            return purge(c);
        }
        throw new Fail(404, "route");
    }

    private <T> T inMain(Callable<T> task) throws Exception {
        try {
            return Bukkit.getScheduler().callSyncMethod(self, task).get(5, TimeUnit.SECONDS);
        } catch (ExecutionException e) {
            if (e.getCause() instanceof Fail f) {
                throw f;
            }
            throw e;
        } catch (TimeoutException e) {
            throw new Fail("timeout");
        }
    }

    /* ---------- filtres ---------- */

    private interface Source {
        String get(String key, String def);
    }

    private Filters filters(Call c, Source q) throws Exception {
        int time = (int) Page.num(q.get("time", "86400"), 1, MAX_TIME);
        List<String> users = new ArrayList<>();
        for (String u : split(q.get("users", ""), 20)) {
            users.add(SOURCE.matcher(u).matches() ? u : Page.playerName(u));
        }
        List<Object> blocks = new ArrayList<>();
        for (String b : split(q.get("blocks", ""), 30)) {
            Material m = b.matches("[a-z0-9_:]{1,64}") ? Material.matchMaterial(b) : null;
            if (m == null || m.isLegacy()) {
                throw new Fail("block");
            }
            blocks.add(m);
        }
        List<Integer> actions = new ArrayList<>();
        for (String a : split(q.get("actions", ""), 4)) {
            Integer id = ACTIONS.get(a);
            if (id == null) {
                throw new Fail("action");
            }
            actions.add(id);
        }
        boolean containers = "containers".equals(q.get("mode", "blocks"));
        String where = q.get("where", "none");
        int radius = 0;
        Location center = null;
        if (!where.equals("none")) {
            radius = (int) Page.num(q.get("radius", "10"), 1, MAX_RADIUS);
            String who = q.get("player", "");
            switch (where) {
                case "me" -> center = inMain(() -> {
                    Player p = c.player();
                    if (p == null) {
                        throw new Fail("ingame");
                    }
                    return p.getLocation();
                });
                case "player" -> {
                    Page.playerName(who);
                    center = inMain(() -> {
                        Player p = Bukkit.getPlayerExact(who);
                        if (p == null) {
                            throw new Fail("offline");
                        }
                        return p.getLocation();
                    });
                }
                case "pos" -> {
                    World w = Page.world(q.get("world", null));
                    center = new Location(w, Page.num(q.get("x", null), -30_000_000, 30_000_000), Page.num(q.get("y", null), w.getMinHeight(), w.getMaxHeight()),
                            Page.num(q.get("z", null), -30_000_000, 30_000_000));
                }
                default -> throw new Fail("where");
            }
        }
        if (users.isEmpty() && center == null) {
            throw new Fail("scope"); // CoreProtect ne cherche pas partout pour tout le monde
        }
        if (containers && users.size() > 1) {
            throw new Fail("oneUser");
        }
        String text = (users.isEmpty() ? "" : "u:" + String.join(",", users) + " ") + "t:" + time + "s"
                + (center == null ? "" : " r:" + radius + " @" + center.getWorld().getName() + " " + center.getBlockX() + " " + center.getBlockY() + " " + center.getBlockZ())
                + (actions.isEmpty() ? "" : " a:" + q.get("actions", "")) + (blocks.isEmpty() ? "" : " b:" + q.get("blocks", ""));
        return new Filters(time, users, blocks, actions, radius, center, containers, text);
    }

    private static List<String> split(String s, int max) {
        List<String> out = new ArrayList<>();
        if (s == null || s.isBlank()) {
            return out;
        }
        for (String p : s.split(",")) {
            String v = p.trim();
            if (!v.isEmpty()) {
                out.add(v.length() > 64 ? v.substring(0, 64) : v);
            }
        }
        if (out.size() > max) {
            throw new Fail("text");
        }
        return out;
    }

    private static Map<String, Object> place(Location l, int radius) {
        if (l == null) {
            return null;
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("world", l.getWorld().getName());
        m.put("at", List.of(l.getBlockX(), l.getBlockY(), l.getBlockZ()));
        m.put("radius", radius);
        return m;
    }

    /* ---------- lecture ---------- */

    private Map<String, Object> status() {
        CoreProtectAPI api = api();
        CoreProtect cp = CoreProtect.getInstance();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("api", api.APIVersion());
        m.put("version", cp.getPluginMeta().getVersion());
        m.put("enabled", api.isEnabled());
        m.put("containers", CoreProtectContainers.available());
        FileConfiguration cfg = cp.getConfig(); // lecture seule de config.yml de CoreProtect (l'API ne dit pas quelle base)
        boolean mysql = cfg.getBoolean("use-mysql", false);
        Map<String, Object> db = new LinkedHashMap<>();
        db.put("type", mysql ? "mysql" : "sqlite");
        if (mysql) {
            db.put("host", cfg.getString("mysql-host", "?") + ":" + cfg.getInt("mysql-port", 3306));
            db.put("name", cfg.getString("mysql-database", "?"));
        } else {
            File f = new File(cp.getDataFolder(), "database.db");
            db.put("file", "plugins/" + cp.getDataFolder().getName() + "/" + f.getName());
            db.put("size", f.isFile() ? f.length() : null);
        }
        db.put("prefix", cfg.getString("table-prefix", "co_"));
        m.put("database", db);
        Map<String, Object> logging = new LinkedHashMap<>();
        for (String k : LOGGING) {
            if (cfg.contains(k)) {
                logging.put(k, cfg.getBoolean(k));
            }
        }
        m.put("logging", logging);
        Map<String, Object> rules = new LinkedHashMap<>();
        rules.put("default-radius", cfg.getInt("default-radius", 10));
        rules.put("max-radius", cfg.getInt("max-radius", 100));
        rules.put("rollback-items", cfg.getBoolean("rollback-items", true));
        rules.put("rollback-entities", cfg.getBoolean("rollback-entities", true));
        rules.put("skip-generic-data", cfg.getBoolean("skip-generic-data", true));
        m.put("rules", rules);
        synchronized (log) {
            m.put("history", List.copyOf(log));
        }
        return m;
    }

    private Map<String, Object> lookup(Call c) throws Exception {
        Filters f = filters(c, c::q);
        int per = (int) Page.num(c.q("per", "50"), 1, MAX_PER), page = (int) Page.num(c.q("page", "0"), 0, 10_000);
        List<Map<String, Object>> rows;
        if (f.containers()) {
            if (!CoreProtectContainers.available()) {
                throw new Fail("containers");
            }
            rows = CoreProtectContainers.lookup(api(), f.users().isEmpty() ? null : f.users().get(0), f.time(), f.center(), f.radius(), page * per, per + 1);
        } else {
            List<String[]> raw = api().performPartialLookup(f.time(), f.users(), null, f.blocks(), null, f.actions(), f.radius(), f.center(), page * per, per + 1);
            if (raw == null) {
                throw new Fail("lookup");
            }
            rows = new ArrayList<>();
            CoreProtectAPI api = api();
            for (String[] r : raw) {
                rows.add(row(api, r));
            }
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("rows", rows.size() > per ? rows.subList(0, per) : rows);
        m.put("more", rows.size() > per);
        m.put("page", page);
        m.put("per", per);
        m.put("center", place(f.center(), f.radius()));
        return m;
    }

    private static Map<String, Object> row(CoreProtectAPI api, String[] r) {
        CoreProtectAPI.ParseResult p = api.parseResult(r);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("t", p.getTimestamp());
        m.put("user", p.getPlayer());
        m.put("action", p.getActionString());
        Material type = p.getType();
        m.put("block", type == null ? null : type.getKey().getKey().toLowerCase(Locale.ROOT));
        m.put("x", p.getX());
        m.put("y", p.getY());
        m.put("z", p.getZ());
        m.put("world", p.worldName());
        m.put("rolled", p.isRolledBack());
        return m;
    }

    /** Combien de changements, et lesquels : ce que montre l'aperçu d'un retour arrière. */
    private Map<String, Object> count(Filters f) {
        if (f.containers()) {
            throw new Fail("containers");
        }
        List<String[]> raw = api().performPartialLookup(f.time(), f.users(), null, f.blocks(), null, f.actions(), f.radius(), f.center(), 0, MAX_COUNT + 1);
        if (raw == null) {
            throw new Fail("lookup");
        }
        Map<String, Object> m = summary(raw.size() > MAX_COUNT ? raw.subList(0, MAX_COUNT) : raw);
        m.put("total", Math.min(raw.size(), MAX_COUNT));
        m.put("capped", raw.size() > MAX_COUNT);
        m.put("center", place(f.center(), f.radius()));
        return m;
    }

    /** Par action, bloc et joueur ; l'emprise (boîte) dans le monde le plus touché. */
    private Map<String, Object> summary(List<String[]> raw) {
        Map<String, Integer> byAction = new HashMap<>(), byBlock = new HashMap<>(), byUser = new HashMap<>(), byWorld = new HashMap<>();
        int rolled = 0;
        long first = Long.MAX_VALUE, last = 0;
        Map<String, int[]> box = new HashMap<>();
        CoreProtectAPI api = api();
        for (String[] r : raw) {
            CoreProtectAPI.ParseResult p = api.parseResult(r);
            byAction.merge(p.getActionString(), 1, Integer::sum);
            Material type = p.getType();
            if (type != null) {
                byBlock.merge(type.getKey().getKey(), 1, Integer::sum);
            }
            byUser.merge(p.getPlayer(), 1, Integer::sum);
            String w = p.worldName();
            byWorld.merge(w, 1, Integer::sum);
            int[] b = box.computeIfAbsent(w, k -> new int[] {Integer.MAX_VALUE, Integer.MAX_VALUE, Integer.MAX_VALUE, Integer.MIN_VALUE, Integer.MIN_VALUE, Integer.MIN_VALUE});
            b[0] = Math.min(b[0], p.getX());
            b[1] = Math.min(b[1], p.getY());
            b[2] = Math.min(b[2], p.getZ());
            b[3] = Math.max(b[3], p.getX());
            b[4] = Math.max(b[4], p.getY());
            b[5] = Math.max(b[5], p.getZ());
            if (p.isRolledBack()) {
                rolled++;
            }
            first = Math.min(first, p.getTimestamp());
            last = Math.max(last, p.getTimestamp());
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("actions", byAction);
        m.put("blocks", top(byBlock, 18));
        m.put("users", top(byUser, 10));
        m.put("rolled", rolled);
        m.put("first", first == Long.MAX_VALUE ? null : first);
        m.put("last", last == 0 ? null : last);
        String world = byWorld.entrySet().stream().max(Map.Entry.comparingByValue()).map(Map.Entry::getKey).orElse(null);
        if (world != null) {
            int[] b = box.get(world);
            m.put("area", Map.of("world", world, "min", List.of(b[0], b[1], b[2]), "max", List.of(b[3], b[4], b[5])));
        }
        m.put("worlds", byWorld);
        return m;
    }

    private static List<List<Object>> top(Map<String, Integer> count, int n) {
        return count.entrySet().stream().sorted((a, b) -> b.getValue() - a.getValue()).limit(n).map(e -> List.<Object>of(e.getKey(), e.getValue())).toList();
    }

    /* ---------- écriture ---------- */

    private Object rollback(Call c, boolean back) throws Exception {
        Filters f = filters(c, (k, d) -> {
            String v = c.str(k);
            return v == null ? d : v;
        });
        if (f.containers()) {
            throw new Fail("containers");
        }
        if (!c.bool("sure")) {
            throw new Fail("confirm");
        }
        List<String[]> raw = back
                ? api().performRollback(f.time(), f.users(), null, f.blocks(), null, f.actions(), f.radius(), f.center())
                : api().performRestore(f.time(), f.users(), null, f.blocks(), null, f.actions(), f.radius(), f.center());
        if (raw == null) {
            throw new Fail("lookup");
        }
        Map<String, Object> m = summary(raw);
        m.put("total", raw.size());
        m.put("kind", back ? "rollback" : "restore");
        m.put("filters", f.text());
        m.put("who", c.who());
        m.put("at", System.currentTimeMillis());
        m.put("center", place(f.center(), f.radius()));
        synchronized (log) {
            Map<String, Object> short_ = new LinkedHashMap<>(m);
            short_.remove("worlds");
            log.addFirst(short_);
            while (log.size() > LOG) {
                log.removeLast();
            }
        }
        c.audit((back ? "rolled back " : "restored ") + raw.size() + " changes (CoreProtect) for", f.text());
        return m;
    }

    private Object purge(Call c) throws Exception {
        if (!c.full()) {
            throw new Fail(403, "admin");
        }
        int days = (int) Page.num(c.str("days", ""), 30, 3650);
        if (!c.bool("sure")) {
            throw new Fail("confirm");
        }
        CoreProtectAPI api = api();
        inMain(() -> { // l'API lance « co purge » comme la console : sur le fil principal, CoreProtect purge ensuite à part
            api.performPurge(days * 86_400);
            return null;
        });
        c.audit("purged CoreProtect history older than " + days + " days", "");
        return Map.of("days", days);
    }
}
