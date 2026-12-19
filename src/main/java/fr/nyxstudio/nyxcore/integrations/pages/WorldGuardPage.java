package fr.nyxstudio.nyxcore.integrations.pages;

import com.sk89q.worldedit.IncompleteRegionException;
import com.sk89q.worldedit.WorldEdit;
import com.sk89q.worldedit.bukkit.BukkitAdapter;
import com.sk89q.worldedit.math.BlockVector2;
import com.sk89q.worldedit.math.BlockVector3;
import com.sk89q.worldedit.regions.Polygonal2DRegion;
import com.sk89q.worldedit.regions.Region;
import com.sk89q.worldguard.WorldGuard;
import com.sk89q.worldguard.bukkit.WorldGuardPlugin;
import com.sk89q.worldguard.domains.DefaultDomain;
import com.sk89q.worldguard.protection.flags.BooleanFlag;
import com.sk89q.worldguard.protection.flags.DoubleFlag;
import com.sk89q.worldguard.protection.flags.Flag;
import com.sk89q.worldguard.protection.flags.FlagContext;
import com.sk89q.worldguard.protection.flags.IntegerFlag;
import com.sk89q.worldguard.protection.flags.InvalidFlagFormat;
import com.sk89q.worldguard.protection.flags.LocationFlag;
import com.sk89q.worldguard.protection.flags.SetFlag;
import com.sk89q.worldguard.protection.flags.StateFlag;
import com.sk89q.worldguard.protection.flags.StringFlag;
import com.sk89q.worldguard.protection.managers.RegionManager;
import com.sk89q.worldguard.protection.managers.storage.StorageException;
import com.sk89q.worldguard.protection.regions.GlobalProtectedRegion;
import com.sk89q.worldguard.protection.regions.ProtectedCuboidRegion;
import com.sk89q.worldguard.protection.regions.ProtectedPolygonalRegion;
import com.sk89q.worldguard.protection.regions.ProtectedRegion;
import fr.nyxstudio.nyxcore.integrations.Page;
import fr.nyxstudio.nyxcore.integrations.Terrain;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.OfflinePlayer;
import org.bukkit.World;
import org.bukkit.entity.Player;

/**
 * Page WorldGuard : les régions de chaque monde, créées, modifiées et supprimées depuis le panneau, avec tous leurs
 * drapeaux, propriétaires et membres
 * .
 * <pre>
 * GET  worlds                                  mondes et nombre de régions
 * GET  regions/&lt;monde&gt;                         régions du monde (avec __global__ s'il existe)
 * GET  terrain/&lt;monde&gt;?x0&amp;z0&amp;x1&amp;z1        terrain de la carte 3D (Terrain.sample)
 * GET  flags                                   catalogue des drapeaux connus de WorldGuard (et des plugins qui en ajoutent)
 * POST create/&lt;monde&gt;   {id, min, max, priority, parent, owners, members, selection}
 * POST edit/&lt;monde&gt;/&lt;id&gt;  {priority, parent, min, max, selection}
 * POST flag/&lt;monde&gt;/&lt;id&gt;  {flag, value}       value vide : drapeau retiré
 * POST people/&lt;monde&gt;/&lt;id&gt; {owners, members}  listes complètes ; « g:nom » pour un groupe
 * POST teleport/&lt;monde&gt;/&lt;id&gt;                  le joueur de la session, au centre de la région
 * POST delete/&lt;monde&gt;/&lt;id&gt;
 * </pre>
 */
public final class WorldGuardPage implements Page {

    /** Drapeaux qu'un admin cherche d'abord : en tête du catalogue. */
    private static final List<String> COMMON = List.of("pvp", "build", "block-break", "block-place", "use", "interact", "chest-access",
            "mob-spawning", "mob-damage", "creeper-explosion", "tnt", "other-explosion", "fire-spread", "lava-fire", "invincible", "fall-damage",
            "entry", "exit", "greeting", "farewell", "greeting-title", "farewell-title", "item-drop", "item-pickup", "exp-drops", "hunger",
            "snow-fall", "ice-melt", "leaf-decay", "vine-growth", "deny-message", "teleport", "spawn", "game-mode", "time-lock", "weather-lock",
            "heal-amount", "heal-delay", "feed-amount", "blocked-cmds", "allowed-cmds", "enderpearl", "chorus-fruit-teleport", "ride", "vehicle-place",
            "vehicle-destroy", "sleep", "respawn-anchors", "damage-animals", "potion-splash", "firework-damage", "elytra-flight");

    private static RegionManager manager(World w) {
        RegionManager rm = WorldGuard.getInstance().getPlatform().getRegionContainer().get(BukkitAdapter.adapt(w));
        if (rm == null) {
            throw new Fail("disabled"); // régions coupées dans ce monde (config de WorldGuard)
        }
        return rm;
    }

    private static ProtectedRegion region(RegionManager rm, String id) {
        ProtectedRegion r = rm.getRegion(id);
        if (r == null) {
            throw new Fail("missing");
        }
        return r;
    }

    private static void save(RegionManager rm) {
        try {
            rm.saveChanges();
        } catch (StorageException e) {
            throw new Fail("storage");
        }
    }

    /** Le terrain de la carte 3D se lit hors du fil principal (instantanés des tronçons). */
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
            if (c.is("worlds")) {
                return worlds();
            }
            if (c.is("regions", "*")) {
                return regions(Page.world(c.at(1)));
            }
            if (c.is("flags")) {
                return flags();
            }
            throw new Fail(404, "route");
        }
        World w = Page.world(c.at(1));
        RegionManager rm = manager(w);
        String what = c.at(0);
        if (what.equals("create") && c.path().size() == 2) {
            return create(c, w, rm);
        }
        if (c.path().size() != 3) {
            throw new Fail(404, "route");
        }
        String id = c.at(2);
        String where = id + " (" + w.getName() + ")";
        switch (what) {
            case "edit" -> {
                ProtectedRegion r = edit(c, w, rm, region(rm, id));
                save(rm);
                c.audit("edited region", where);
                return json(r);
            }
            case "flag" -> {
                ProtectedRegion r = id.equals("__global__") ? global(rm) : region(rm, id);
                String flag = c.str("flag", ""), value = c.str("value", "");
                setFlag(r, flag, value);
                save(rm);
                c.audit(value.isBlank() ? "removed flag " + flag + " from" : "set flag " + flag + " = " + clip(value) + " on", "region " + where);
                return json(r);
            }
            case "people" -> {
                ProtectedRegion r = region(rm, id);
                r.setOwners(domain(c.list("owners")));
                r.setMembers(domain(c.list("members")));
                save(rm);
                c.audit("changed owners and members of", "region " + where);
                return json(r);
            }
            case "teleport" -> {
                Player p = c.player();
                if (p == null) {
                    throw new Fail("ingame");
                }
                p.teleport(center(w, region(rm, id)));
                c.audit("teleported to", "region " + where);
                return null;
            }
            case "delete" -> {
                if (id.equals("__global__")) {
                    throw new Fail("global");
                }
                region(rm, id);
                rm.removeRegion(id);
                save(rm);
                c.audit("deleted region", where);
                return null;
            }
            default -> throw new Fail(404, "route");
        }
    }

    /* ---------- lecture ---------- */

    private static List<Map<String, Object>> worlds() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (World w : Bukkit.getWorlds()) {
            RegionManager rm = WorldGuard.getInstance().getPlatform().getRegionContainer().get(BukkitAdapter.adapt(w));
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", w.getName());
            m.put("env", w.getEnvironment().name().toLowerCase());
            m.put("regions", rm == null ? 0 : (int) rm.getRegions().keySet().stream().filter(k -> !k.equals("__global__")).count());
            m.put("enabled", rm != null);
            out.add(m);
        }
        return out;
    }

    private static List<Map<String, Object>> regions(World w) {
        RegionManager rm = manager(w);
        List<Map<String, Object>> out = new ArrayList<>();
        for (ProtectedRegion r : rm.getRegions().values()) {
            out.add(json(r));
        }
        out.sort(Comparator.comparing((Map<String, Object> m) -> !"global".equals(m.get("type")))
                .thenComparing(m -> -(int) m.get("priority")).thenComparing(m -> String.valueOf(m.get("id"))));
        return out;
    }

    static Map<String, Object> json(ProtectedRegion r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.getId());
        boolean global = r instanceof GlobalProtectedRegion;
        m.put("type", global ? "global" : r instanceof ProtectedPolygonalRegion ? "polygon" : "cuboid");
        m.put("priority", r.getPriority());
        m.put("parent", r.getParent() == null ? null : r.getParent().getId());
        if (!global) {
            BlockVector3 a = r.getMinimumPoint(), b = r.getMaximumPoint();
            m.put("min", List.of(a.x(), a.y(), a.z()));
            m.put("max", List.of(b.x(), b.y(), b.z()));
            m.put("volume", r.volume());
            if (r instanceof ProtectedPolygonalRegion) {
                m.put("points", r.getPoints().stream().map(p -> List.of(p.x(), p.z())).toList());
            }
        }
        m.put("owners", names(r.getOwners()));
        m.put("members", names(r.getMembers()));
        Map<String, String> flags = new LinkedHashMap<>();
        r.getFlags().entrySet().stream().sorted(Comparator.comparing(e -> e.getKey().getName()))
                .forEach(e -> flags.put(e.getKey().getName(), show(e.getKey(), e.getValue())));
        m.put("flags", flags);
        return m;
    }

    @SuppressWarnings("unchecked")
    private static <T> String show(Flag<T> f, Object v) {
        if (v instanceof StateFlag.State s) {
            return s == StateFlag.State.ALLOW ? "allow" : "deny";
        }
        Object o = f.marshal((T) v);
        if (o instanceof Collection<?> col) {
            return String.join(", ", col.stream().map(String::valueOf).toList());
        }
        if (o instanceof Map<?, ?> map && v instanceof com.sk89q.worldedit.util.Location loc) { // drapeau de position
            return Math.round(loc.getX()) + " " + Math.round(loc.getY()) + " " + Math.round(loc.getZ());
        }
        // WorldGuard garde les couleurs en « § » : le panneau les montre et les renvoie en « & »
        return String.valueOf(o).replace('§', '&');
    }

    private static List<Map<String, Object>> flags() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Flag<?> f : WorldGuard.getInstance().getFlagRegistry()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", f.getName());
            m.put("kind", f instanceof StateFlag ? "state" : f instanceof BooleanFlag ? "bool" : f instanceof StringFlag ? "text"
                    : f instanceof IntegerFlag ? "int" : f instanceof DoubleFlag ? "double" : f instanceof SetFlag ? "set"
                    : f instanceof LocationFlag ? "location" : "other");
            if (f instanceof StateFlag s) {
                m.put("default", s.getDefault() == StateFlag.State.ALLOW ? "allow" : s.getDefault() == StateFlag.State.DENY ? "deny" : "none");
            }
            int i = COMMON.indexOf(f.getName());
            m.put("common", i >= 0 ? i : null);
            out.add(m);
        }
        out.sort(Comparator.comparing((Map<String, Object> m) -> m.get("common") == null ? 9999 : (int) m.get("common"))
                .thenComparing(m -> String.valueOf(m.get("name"))));
        return out;
    }

    private static List<String> names(DefaultDomain d) {
        List<String> out = new ArrayList<>();
        for (String n : d.getPlayers()) { // ajoutés par leur nom (gardés en minuscules par WorldGuard) : le vrai pseudo s'il est connu
            OfflinePlayer op = Bukkit.getOfflinePlayerIfCached(n);
            out.add(op != null && op.getName() != null ? op.getName() : n);
        }
        for (UUID u : d.getUniqueIds()) {
            String n = Bukkit.getOfflinePlayer(u).getName();
            out.add(n == null ? u.toString().substring(0, 8) : n);
        }
        d.getGroups().forEach(g -> out.add("g:" + g));
        return out;
    }

    /* ---------- écriture ---------- */

    private static Object create(Call c, World w, RegionManager rm) {
        String id = Page.id(c.str("id"));
        if (!ProtectedRegion.isValidId(id) || id.equalsIgnoreCase("__global__")) {
            throw new Fail("name");
        }
        if (rm.hasRegion(id)) {
            throw new Fail("exists");
        }
        ProtectedRegion r = shape(c, w, id);
        r.setPriority((int) Page.num(c.str("priority", "0"), -1000, 1000));
        r.setOwners(domain(c.list("owners")));
        r.setMembers(domain(c.list("members")));
        parent(rm, r, c.str("parent", ""));
        rm.addRegion(r);
        save(rm);
        c.audit("created region", id + " (" + w.getName() + ")");
        return json(r);
    }

    private static ProtectedRegion edit(Call c, World w, RegionManager rm, ProtectedRegion old) {
        ProtectedRegion r = old;
        boolean global = old instanceof GlobalProtectedRegion;
        if (!global && (c.bool("selection") || c.body().has("min"))) { // nouvelles limites : même région, nouvelle forme
            r = shape(c, w, old.getId());
            r.copyFrom(old);
            rm.addRegion(r);
        }
        if (c.body().has("priority")) {
            r.setPriority((int) Page.num(c.str("priority"), -1000, 1000));
        }
        if (c.body().has("parent")) {
            parent(rm, r, c.str("parent", ""));
        }
        return r;
    }

    /** Forme d'une nouvelle région : la sélection WorldEdit du joueur de la session, ou deux coins (min, max). */
    private static ProtectedRegion shape(Call c, World w, String id) {
        if (c.bool("selection")) {
            Player p = c.player();
            if (p == null) {
                throw new Fail("ingame");
            }
            Region sel;
            try {
                sel = WorldEdit.getInstance().getSessionManager().get(BukkitAdapter.adapt(p)).getSelection(BukkitAdapter.adapt(w));
            } catch (IncompleteRegionException e) {
                throw new Fail("selection");
            }
            if (sel instanceof Polygonal2DRegion poly) {
                List<BlockVector2> pts = new ArrayList<>(poly.getPoints());
                return new ProtectedPolygonalRegion(id, pts, poly.getMinimumY(), poly.getMaximumY());
            }
            return new ProtectedCuboidRegion(id, sel.getMinimumPoint(), sel.getMaximumPoint());
        }
        int[] a = xyz(c, "min", w), b = xyz(c, "max", w);
        return new ProtectedCuboidRegion(id, BlockVector3.at(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])),
                BlockVector3.at(Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])));
    }

    private static int[] xyz(Call c, String key, World w) {
        if (!c.body().has(key) || !c.body().get(key).isJsonArray() || c.body().getAsJsonArray(key).size() != 3) {
            throw new Fail("number");
        }
        var a = c.body().getAsJsonArray(key);
        int x = (int) Page.num(a.get(0).getAsString(), -30_000_000, 30_000_000);
        int y = (int) Page.num(a.get(1).getAsString(), w.getMinHeight(), w.getMaxHeight());
        int z = (int) Page.num(a.get(2).getAsString(), -30_000_000, 30_000_000);
        return new int[] {x, y, z};
    }

    private static void parent(RegionManager rm, ProtectedRegion r, String parent) {
        try {
            if (parent == null || parent.isBlank()) {
                r.setParent(null);
                return;
            }
            ProtectedRegion p = rm.getRegion(Page.id(parent));
            if (p == null || p == r) {
                throw new Fail("parent");
            }
            r.setParent(p);
        } catch (ProtectedRegion.CircularInheritanceException e) {
            throw new Fail("circular");
        }
    }

    private static DefaultDomain domain(List<String> names) {
        if (names.size() > 200) {
            throw new Fail("text");
        }
        DefaultDomain d = new DefaultDomain();
        for (String n : names) {
            if (n.startsWith("g:")) {
                d.addGroup(Page.id(n.substring(2)));
                continue;
            }
            Page.playerName(n);
            OfflinePlayer op = Bukkit.getOfflinePlayerIfCached(n); // jamais de recherche chez Mojang depuis le fil principal
            if (op != null) {
                d.addPlayer(op.getUniqueId());
            } else {
                d.addPlayer(n);
            }
        }
        return d;
    }

    private static ProtectedRegion global(RegionManager rm) {
        ProtectedRegion g = rm.getRegion("__global__");
        if (g == null) {
            g = new GlobalProtectedRegion("__global__");
            rm.addRegion(g);
        }
        return g;
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private static void setFlag(ProtectedRegion r, String name, String value) {
        Flag<?> f = WorldGuard.getInstance().getFlagRegistry().get(Page.id(name));
        if (f == null) {
            throw new Fail("flag");
        }
        if (value == null || value.isBlank() || value.equals("none")) {
            r.setFlag((Flag) f, null);
            return;
        }
        Page.text(value, 512);
        try {
            FlagContext ctx = FlagContext.create().setSender(WorldGuardPlugin.inst().wrapCommandSender(Bukkit.getConsoleSender()))
                    .setInput(value).setObject("region", r).build();
            Object v = f.parseInput(ctx);
            r.setFlag((Flag) f, v);
        } catch (InvalidFlagFormat e) {
            throw new Fail("value");
        }
    }

    private static Location center(World w, ProtectedRegion r) {
        if (r instanceof GlobalProtectedRegion) {
            return w.getSpawnLocation();
        }
        BlockVector3 a = r.getMinimumPoint(), b = r.getMaximumPoint();
        int x = (a.x() + b.x()) / 2, z = (a.z() + b.z()) / 2;
        int top = w.getHighestBlockYAt(x, z) + 1;
        int y = Math.max(a.y(), Math.min(b.y(), top));
        return new Location(w, x + .5, y, z + .5);
    }

    private static String clip(String s) {
        return s.length() > 60 ? s.substring(0, 57) + "..." : s;
    }

    /** Pour les tests : noms de drapeaux mis en avant. */
    static Set<String> common() {
        return Set.copyOf(COMMON);
    }
}
