package fr.nyxstudio.nyxcore.integrations.pages;

import com.sk89q.worldedit.EditSession;
import com.sk89q.worldedit.EmptyClipboardException;
import com.sk89q.worldedit.IncompleteRegionException;
import com.sk89q.worldedit.LocalConfiguration;
import com.sk89q.worldedit.LocalSession;
import com.sk89q.worldedit.MaxChangedBlocksException;
import com.sk89q.worldedit.WorldEdit;
import com.sk89q.worldedit.bukkit.BukkitAdapter;
import com.sk89q.worldedit.extent.clipboard.Clipboard;
import com.sk89q.worldedit.extent.clipboard.io.ClipboardFormat;
import com.sk89q.worldedit.extent.clipboard.io.ClipboardFormats;
import com.sk89q.worldedit.extent.clipboard.io.ClipboardWriter;
import com.sk89q.worldedit.function.mask.BlockTypeMask;
import com.sk89q.worldedit.function.operation.Operations;
import com.sk89q.worldedit.math.BlockVector3;
import com.sk89q.worldedit.math.transform.AffineTransform;
import com.sk89q.worldedit.regions.CuboidRegion;
import com.sk89q.worldedit.regions.Region;
import com.sk89q.worldedit.regions.selector.CuboidRegionSelector;
import com.sk89q.worldedit.session.ClipboardHolder;
import com.sk89q.worldedit.world.block.BlockState;
import com.sk89q.worldedit.world.block.BlockTypes;
import fr.nyxstudio.nyxcore.integrations.Page;
import fr.nyxstudio.nyxcore.integrations.Terrain;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.entity.Player;
import org.bukkit.plugin.Plugin;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * Page WorldEdit (ou FastAsyncWorldEdit, même API) : les schémas du dossier de WorldEdit (aperçu vu du dessus, coller,
 * renommer, supprimer, charger dans le presse-papiers du joueur, enregistrer le sien) et les outils de zone (remplir,
 * remplacer, vider deux coins ou la sélection du joueur de la session), avec un journal et l'annulation des opérations
 * faites depuis le panneau.
 * <pre>
 * GET  overview                          plugin, limites, joueur de la session (position, sélection, presse-papiers), journal
 * GET  schematics                        fichiers de schémas (nom, taille, date, format, dimensions lues du fichier, bloc principal)
 * GET  schematic?name=                   fiche d'un schéma : dimensions, origine, aperçu PNG, blocs les plus présents
 * POST paste    {name, at: me|pos, world, pos, rotate, air, sure}   colle (rotation 0/90/180/270, air ignoré ou non)
 * POST load     {name}                   le schéma dans le presse-papiers WorldEdit du joueur de la session
 * POST save     {name}                   le presse-papiers du joueur de la session devient un schéma
 * POST rename   {name, to}
 * POST delete   {name}
 * POST select   {world, min, max}        les deux coins deviennent la sélection WorldEdit du joueur de la session
 * POST op       {op: set|replace|clear, world, min, max | selection, block, from, sure}
 * POST undo                              annule la dernière opération du panneau encore active
 * GET  terrain/&lt;monde&gt;?x0&amp;z0&amp;x1&amp;z1      terrain de la carte 3D
 * </pre>
 * Plafond : 2 millions de blocs par opération ; au-delà de 100 000, le panneau demande confirmation ({@code sure}).
 * Sous WorldEdit, les opérations passent par le fil principal (2 minutes au plus) ; sous FastAsyncWorldEdit, elles
 * tournent sur le fil de la requête, comme les commandes de FAWE.
 */
public final class WorldEditPage implements Page {

    static final long MAX_VOLUME = 2_000_000, CONFIRM_VOLUME = 100_000;
    private static final int HISTORY = 20, LOG = 60, MAX_FILES = 500;
    /** Un morceau de chemin d'un schéma (sous-dossiers permis, sans « .. » ni fichier caché). */
    private static final Pattern PART = Pattern.compile("[A-Za-z0-9_\\- .()]{1,80}");

    /** Une opération du panneau, gardée pour pouvoir l'annuler. */
    private record Op(int id, EditSession session, Map<String, Object> row) {
    }

    private final Deque<Op> history = new ArrayDeque<>();
    private final Deque<Map<String, Object>> log = new ArrayDeque<>();
    private int nextId = 1;
    /** Dimensions et format déjà lus, par fichier (clé : nom, taille, date). */
    private final Map<String, Map<String, Object>> infos = new ConcurrentHashMap<>();
    private final Map<String, Map<String, Object>> details = new ConcurrentHashMap<>();
    private final String pluginName;
    private final boolean fawe;
    private final Plugin self;

    public WorldEditPage() {
        fawe = Bukkit.getPluginManager().isPluginEnabled("FastAsyncWorldEdit");
        pluginName = fawe ? "FastAsyncWorldEdit" : "WorldEdit";
        self = JavaPlugin.getProvidingPlugin(WorldEditPage.class);
        WorldEdit.getInstance(); // la classe de WorldEdit doit être là (sinon la page saute)
    }

    @Override
    public boolean async(Call c) {
        if (!c.post()) {
            return c.is("terrain", "*") || c.is("schematics") || c.is("schematic");
        }
        return c.is("paste") || c.is("op") || c.is("undo") || c.is("save") || c.is("load");
    }

    @Override
    public Object handle(Call c) throws Exception {
        if (!c.post()) {
            if (c.is("terrain", "*")) {
                return Terrain.sample(Page.world(c.at(1)), c.query());
            }
            if (c.is("overview")) {
                return overview(c);
            }
            if (c.is("schematics")) {
                return schematics();
            }
            if (c.is("schematic")) {
                return schematic(c.q("name", null));
            }
            throw new Fail(404, "route");
        }
        if (c.path().size() != 1) {
            throw new Fail(404, "route");
        }
        return switch (c.at(0)) {
            case "paste" -> paste(c);
            case "load" -> load(c);
            case "save" -> save(c);
            case "rename" -> rename(c);
            case "delete" -> delete(c);
            case "select" -> select(c);
            case "op" -> op(c);
            case "undo" -> undo(c);
            default -> throw new Fail(404, "route");
        };
    }

    /* ---------- fils ---------- */

    /** Ce qui touche au monde : sur le fil principal sous WorldEdit (2 minutes au plus), tel quel sous FAWE. */
    private <T> T inWorld(Callable<T> task) throws Exception {
        if (fawe || Bukkit.isPrimaryThread()) {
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

    /* ---------- vue d'ensemble ---------- */

    private Map<String, Object> overview(Call c) {
        Map<String, Object> m = new LinkedHashMap<>();
        Plugin we = Bukkit.getPluginManager().getPlugin(pluginName);
        m.put("plugin", pluginName);
        m.put("version", we == null ? "?" : we.getPluginMeta().getVersion());
        m.put("fawe", fawe);
        LocalConfiguration cfg = WorldEdit.getInstance().getConfiguration();
        Path dir = folder();
        Path root = Bukkit.getWorldContainer().toPath().toAbsolutePath().normalize();
        m.put("folder", dir.startsWith(root) ? root.relativize(dir).toString().replace('\\', '/') : dir.getFileName().toString());
        m.put("maxVolume", MAX_VOLUME);
        m.put("confirmVolume", CONFIRM_VOLUME);
        m.put("changeLimit", cfg.maxChangeLimit);
        m.put("me", me(c.player()));
        synchronized (this) {
            m.put("history", List.copyOf(log));
            m.put("canUndo", history.stream().anyMatch(o -> !Boolean.TRUE.equals(o.row().get("undone"))));
        }
        return m;
    }

    /** Le joueur de la session : position, sélection WorldEdit, presse-papiers (null s'il n'est pas en jeu). */
    private static Map<String, Object> me(Player p) {
        if (p == null) {
            return null;
        }
        Map<String, Object> m = new LinkedHashMap<>();
        Location l = p.getLocation();
        m.put("name", p.getName());
        m.put("world", l.getWorld().getName());
        m.put("pos", List.of(l.getBlockX(), l.getBlockY(), l.getBlockZ()));
        LocalSession ls = WorldEdit.getInstance().getSessionManager().get(BukkitAdapter.adapt(p));
        m.put("selection", selection(ls));
        try {
            Clipboard cb = ls.getClipboard().getClipboard();
            m.put("clipboard", WorldEditPreview.dims(cb));
        } catch (EmptyClipboardException e) {
            m.put("clipboard", null);
        }
        return m;
    }

    private static Map<String, Object> selection(LocalSession ls) {
        com.sk89q.worldedit.world.World w = ls.getSelectionWorld();
        if (w == null) {
            return null;
        }
        try {
            Region r = ls.getSelection(w);
            BlockVector3 a = r.getMinimumPoint(), b = r.getMaximumPoint();
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("world", w.getName());
            String kind = r.getClass().getSimpleName().toLowerCase(Locale.ROOT);
            m.put("type", kind.contains("cuboid") ? "cuboid" : kind.contains("poly") ? "poly" : kind.contains("ellips") ? "ellipsoid"
                    : kind.contains("cylinder") ? "cylinder" : kind.contains("convex") ? "convex" : "other");
            m.put("min", List.of(a.x(), a.y(), a.z()));
            m.put("max", List.of(b.x(), b.y(), b.z()));
            m.put("volume", box(a, b));
            return m;
        } catch (IncompleteRegionException e) {
            return null;
        }
    }

    private static long box(BlockVector3 a, BlockVector3 b) {
        return (long) (b.x() - a.x() + 1) * (b.y() - a.y() + 1) * (b.z() - a.z() + 1);
    }

    /* ---------- schémas ---------- */

    private static Path folder() {
        WorldEdit we = WorldEdit.getInstance();
        return we.getWorkingDirectoryPath(we.getConfiguration().saveDir).toAbsolutePath().normalize();
    }

    /** Un schéma du dossier d'après son nom relatif (« maisons/chalet.schem »), sans jamais en sortir ; sinon Fail("name"). */
    private static Path file(String name) {
        if (name == null || name.isEmpty() || name.length() > 200) {
            throw new Fail("name");
        }
        String[] parts = name.split("/", -1);
        if (parts.length > 4) {
            throw new Fail("name");
        }
        for (String s : parts) {
            if (!PART.matcher(s).matches() || s.startsWith(".") || s.isBlank()) {
                throw new Fail("name");
            }
        }
        Path root = folder(), p = root.resolve(name).normalize();
        if (!p.startsWith(root) || p.equals(root) || !known(p.getFileName().toString())) {
            throw new Fail("name");
        }
        return p;
    }

    private static boolean known(String fileName) {
        int dot = fileName.lastIndexOf('.');
        if (dot <= 0) {
            return false;
        }
        String ext = fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
        for (String e : ClipboardFormats.getFileExtensionArray()) {
            if (e.equalsIgnoreCase(ext)) {
                return true;
            }
        }
        return false;
    }

    private static Path existing(String name) {
        Path p = file(name);
        if (!Files.isRegularFile(p)) {
            throw new Fail("missing");
        }
        return p;
    }

    private static String rel(Path root, Path p) {
        return root.relativize(p).toString().replace('\\', '/');
    }

    private List<Map<String, Object>> schematics() throws IOException {
        Path root = folder();
        List<Map<String, Object>> out = new ArrayList<>();
        if (!Files.isDirectory(root)) {
            return out;
        }
        List<Path> files;
        try (Stream<Path> s = Files.walk(root, 4)) {
            files = s.filter(Files::isRegularFile).filter(p -> known(p.getFileName().toString()))
                    .filter(p -> !p.getFileName().toString().startsWith(".")).limit(MAX_FILES).toList();
        }
        long deadline = System.currentTimeMillis() + 3000; // dimensions lues dans ce délai ; les autres à l'ouverture de la fiche
        for (Path p : files) {
            long size = Files.size(p), time = Files.getLastModifiedTime(p).toMillis();
            String name = rel(root, p), key = name + "|" + size + "|" + time;
            Map<String, Object> info = infos.get(key);
            if (info == null && size <= WorldEditPreview.MAX_LIST_FILE && System.currentTimeMillis() < deadline) {
                info = new LinkedHashMap<>();
                try {
                    ClipboardFormat f = WorldEditPreview.format(p);
                    info.put("format", f.getName());
                    Clipboard cb = WorldEditPreview.read(p);
                    try {
                        info.put("dims", WorldEditPreview.dims(cb));
                        info.put("main", WorldEditPreview.main(cb));
                    } finally {
                        WorldEditPreview.close(cb);
                    }
                } catch (Fail e) {
                    info.put("error", e.getMessage());
                }
                infos.put(key, info);
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", name);
            m.put("size", size);
            m.put("modified", time);
            if (info != null) {
                m.putAll(info);
            }
            out.add(m);
        }
        out.sort((a, b) -> Long.compare((long) b.get("modified"), (long) a.get("modified")));
        return out;
    }

    private Map<String, Object> schematic(String name) throws IOException {
        Path p = existing(name);
        long size = Files.size(p), time = Files.getLastModifiedTime(p).toMillis();
        if (size > WorldEditPreview.MAX_FILE) {
            throw new Fail("big");
        }
        String key = name + "|" + size + "|" + time;
        Map<String, Object> d = details.get(key);
        if (d == null) {
            ClipboardFormat f = WorldEditPreview.format(p);
            Clipboard cb = WorldEditPreview.read(p);
            try {
                d = new LinkedHashMap<>();
                d.put("format", f.getName());
                d.putAll(WorldEditPreview.detail(cb));
            } finally {
                WorldEditPreview.close(cb);
            }
            if (details.size() > 40) {
                details.clear();
            }
            details.put(key, d);
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", name);
        m.put("size", size);
        m.put("modified", time);
        m.putAll(d);
        return m;
    }

    private Object paste(Call c) throws Exception {
        String name = c.str("name");
        Path p = existing(name);
        if (Files.size(p) > WorldEditPreview.MAX_FILE) {
            throw new Fail("big");
        }
        int rot = (int) Page.num(c.str("rotate", "0"), 0, 270);
        if (rot % 90 != 0) {
            throw new Fail("number");
        }
        boolean skipAir = c.bool("air"), atMe = "me".equals(c.str("at", "me"));
        Clipboard cb = WorldEditPreview.read(p); // lecture du fichier hors du fil principal
        long volume = box(cb.getMinimumPoint(), cb.getMaximumPoint());
        try {
            guard(volume, c.bool("sure"));
        } catch (Fail f) {
            WorldEditPreview.close(cb);
            throw f;
        }
        ClipboardHolder holder = new ClipboardHolder(cb);
        if (rot != 0) {
            holder.setTransform(new AffineTransform().rotateY(-rot)); // même sens que //rotate
        }
        Map<String, Object> row = inWorld(() -> {
            World w;
            BlockVector3 to;
            if (atMe) {
                Player pl = c.player();
                if (pl == null) {
                    throw new Fail("ingame");
                }
                Location l = pl.getLocation();
                w = l.getWorld();
                to = BlockVector3.at(l.getBlockX(), l.getBlockY(), l.getBlockZ());
            } else {
                w = Page.world(c.str("world"));
                int[] a = xyz(c, "pos", w);
                to = BlockVector3.at(a[0], a[1], a[2]);
            }
            EditSession es = session(w);
            try {
                Operations.complete(holder.createPaste(es).to(to).ignoreAirBlocks(skipAir).build());
            } catch (MaxChangedBlocksException e) {
                throw new Fail("limit");
            } finally {
                es.close();
                WorldEditPreview.close(cb);
            }
            Map<String, Object> r = row(c, "paste", w, to, to, es.getBlockChangeCount());
            r.put("schematic", name);
            r.put("rotate", rot);
            remember(es, r);
            return r;
        });
        c.audit("pasted schematic " + name + " (" + row.get("count") + " blocks) in", where(row));
        return row;
    }

    private Object load(Call c) throws Exception {
        String name = c.str("name");
        Path p = existing(name);
        if (Files.size(p) > WorldEditPreview.MAX_FILE) {
            throw new Fail("big");
        }
        Clipboard cb = WorldEditPreview.read(p);
        String who = inWorld(() -> {
            Player pl = c.player();
            if (pl == null) {
                throw new Fail("ingame");
            }
            WorldEdit.getInstance().getSessionManager().get(BukkitAdapter.adapt(pl)).setClipboard(new ClipboardHolder(cb));
            return pl.getName();
        });
        c.audit("loaded schematic " + name + " into the clipboard of", who);
        return Map.of("dims", WorldEditPreview.dims(cb));
    }

    private Object save(Call c) throws Exception {
        String base = Page.text(c.str("name"), 80).trim();
        if (!PART.matcher(base).matches() || base.startsWith(".")) {
            throw new Fail("name");
        }
        ClipboardFormat f = ClipboardFormats.findByAlias("schem");
        if (f == null) {
            f = ClipboardFormats.findByAlias("sponge");
        }
        if (f == null) {
            throw new Fail("format");
        }
        String name = base.toLowerCase(Locale.ROOT).endsWith("." + f.getPrimaryFileExtension()) ? base : base + "." + f.getPrimaryFileExtension();
        Path p = file(name);
        if (Files.exists(p)) {
            throw new Fail("exists");
        }
        Player pl = c.player();
        if (pl == null) {
            throw new Fail("ingame");
        }
        Clipboard cb;
        try {
            cb = WorldEdit.getInstance().getSessionManager().get(BukkitAdapter.adapt(pl)).getClipboard().getClipboard();
        } catch (EmptyClipboardException e) {
            throw new Fail("clipboard");
        }
        Files.createDirectories(p.getParent());
        try (OutputStream out = Files.newOutputStream(p); ClipboardWriter w = f.getWriter(out)) {
            w.write(cb);
        } catch (IOException e) {
            Files.deleteIfExists(p);
            throw new Fail("write");
        }
        c.audit("saved the clipboard of " + pl.getName() + " as schematic", name);
        return Map.of("name", name);
    }

    private Object rename(Call c) throws IOException {
        Path from = existing(c.str("name"));
        String to = Page.text(c.str("to"), 80).trim();
        String file = from.getFileName().toString(), ext = file.substring(file.lastIndexOf('.'));
        if (!to.toLowerCase(Locale.ROOT).endsWith(ext.toLowerCase(Locale.ROOT))) {
            to = to + ext;
        }
        if (to.contains("/") || to.contains("\\")) {
            throw new Fail("name");
        }
        Path root = folder();
        String parent = from.getParent().equals(root) ? "" : rel(root, from.getParent()) + "/";
        Path dest = file(parent + to);
        if (Files.exists(dest)) {
            throw new Fail("exists");
        }
        Files.move(from, dest, StandardCopyOption.ATOMIC_MOVE);
        c.audit("renamed schematic " + rel(root, from) + " to", rel(root, dest));
        return Map.of("name", rel(root, dest));
    }

    private Object delete(Call c) throws IOException {
        Path p = existing(c.str("name"));
        Files.delete(p);
        c.audit("deleted schematic", rel(folder(), p));
        return null;
    }

    /* ---------- outils de zone ---------- */

    private Object select(Call c) {
        Player pl = c.player();
        if (pl == null) {
            throw new Fail("ingame");
        }
        World w = Page.world(c.str("world"));
        int[] a = xyz(c, "min", w), b = xyz(c, "max", w);
        com.sk89q.worldedit.world.World ww = BukkitAdapter.adapt(w);
        LocalSession ls = WorldEdit.getInstance().getSessionManager().get(BukkitAdapter.adapt(pl));
        ls.setRegionSelector(ww, new CuboidRegionSelector(ww, BlockVector3.at(a[0], a[1], a[2]), BlockVector3.at(b[0], b[1], b[2])));
        ls.dispatchCUISelection(BukkitAdapter.adapt(pl));
        c.audit("set the WorldEdit selection of " + pl.getName() + " to", w.getName() + " (" + a[0] + " " + a[1] + " " + a[2] + " → " + b[0] + " " + b[1] + " " + b[2] + ")");
        return selection(ls);
    }

    private Object op(Call c) throws Exception {
        String kind = c.str("op", "");
        if (!kind.equals("set") && !kind.equals("replace") && !kind.equals("clear")) {
            throw new Fail("op");
        }
        BlockState to = kind.equals("clear") ? BlockTypes.AIR.getDefaultState() : block(c.str("block"));
        BlockState from = kind.equals("replace") ? block(c.str("from")) : null;
        boolean sure = c.bool("sure"), useSel = c.bool("selection");
        Map<String, Object> row = inWorld(() -> {
            World w;
            Region region;
            if (useSel) {
                Player pl = c.player();
                if (pl == null) {
                    throw new Fail("ingame");
                }
                LocalSession ls = WorldEdit.getInstance().getSessionManager().get(BukkitAdapter.adapt(pl));
                com.sk89q.worldedit.world.World sw = ls.getSelectionWorld();
                if (sw == null) {
                    throw new Fail("selection");
                }
                try {
                    region = ls.getSelection(sw).clone();
                } catch (IncompleteRegionException e) {
                    throw new Fail("selection");
                }
                w = BukkitAdapter.adapt(sw);
            } else {
                w = Page.world(c.str("world"));
                int[] a = xyz(c, "min", w), b = xyz(c, "max", w);
                region = new CuboidRegion(BukkitAdapter.adapt(w), BlockVector3.at(a[0], a[1], a[2]), BlockVector3.at(b[0], b[1], b[2]));
            }
            BlockVector3 lo = region.getMinimumPoint(), hi = region.getMaximumPoint();
            guard(box(lo, hi), sure);
            EditSession es = session(w);
            try {
                if (kind.equals("replace")) {
                    es.replaceBlocks(region, new BlockTypeMask(es, from.getBlockType()), to);
                } else {
                    es.setBlocks(region, to);
                }
            } catch (MaxChangedBlocksException e) {
                throw new Fail("limit");
            } finally {
                es.close();
            }
            Map<String, Object> r = row(c, kind, w, lo, hi, es.getBlockChangeCount());
            r.put("block", WorldEditPreview.id(to));
            if (from != null) {
                r.put("from", WorldEditPreview.id(from));
            }
            remember(es, r);
            return r;
        });
        String what = switch (kind) {
            case "set" -> "filled " + row.get("count") + " blocks with " + row.get("block") + " in";
            case "replace" -> "replaced " + row.get("from") + " with " + row.get("block") + " (" + row.get("count") + " blocks) in";
            default -> "cleared " + row.get("count") + " blocks in";
        };
        c.audit(what, where(row));
        return row;
    }

    private Object undo(Call c) throws Exception {
        Op op;
        synchronized (this) {
            op = history.stream().filter(o -> !Boolean.TRUE.equals(o.row().get("undone"))).findFirst().orElse(null);
        }
        if (op == null) {
            throw new Fail("nothing");
        }
        Map<String, Object> row = inWorld(() -> {
            try (EditSession back = WorldEdit.getInstance().newEditSessionBuilder().world(op.session().getWorld()).maxBlocks(-1).build()) {
                op.session().undo(back);
            }
            synchronized (this) {
                op.row().put("undone", true);
                op.row().put("undoneBy", c.who());
            }
            return op.row();
        });
        c.audit("undid " + row.get("op") + " #" + row.get("id") + " in", where(row));
        return row;
    }

    /* ---------- outils ---------- */

    private static EditSession session(World w) {
        return WorldEdit.getInstance().newEditSessionBuilder().world(BukkitAdapter.adapt(w)).maxBlocks(-1).build();
    }

    private static void guard(long volume, boolean sure) {
        if (volume > MAX_VOLUME) {
            throw new Fail("volume");
        }
        if (volume > CONFIRM_VOLUME && !sure) {
            throw new Fail("confirm");
        }
    }

    /** Un bloc du jeu (« stone », « minecraft:oak_log ») ; sinon Fail("block"). */
    private static BlockState block(String id) {
        if (id == null || !Page.ID.matcher(id).matches()) {
            throw new Fail("block");
        }
        Material m = Material.matchMaterial(id);
        if (m == null || !m.isBlock() || m.isLegacy()) {
            throw new Fail("block");
        }
        return BukkitAdapter.adapt(m.createBlockData());
    }

    private Map<String, Object> row(Call c, String kind, World w, BlockVector3 lo, BlockVector3 hi, int count) {
        Map<String, Object> r = new LinkedHashMap<>();
        synchronized (this) {
            r.put("id", nextId++);
        }
        r.put("op", kind);
        r.put("world", w.getName());
        r.put("min", List.of(lo.x(), lo.y(), lo.z()));
        r.put("max", List.of(hi.x(), hi.y(), hi.z()));
        r.put("count", count);
        r.put("who", c.who());
        r.put("at", System.currentTimeMillis());
        r.put("undone", false);
        return r;
    }

    private synchronized void remember(EditSession es, Map<String, Object> row) {
        history.addFirst(new Op((int) row.get("id"), es, row));
        while (history.size() > HISTORY) {
            history.removeLast(); // trop vieux pour être annulé : l'opération reste au journal
        }
        log.addFirst(row);
        while (log.size() > LOG) {
            log.removeLast();
        }
    }

    private static String where(Map<String, Object> row) {
        List<?> a = (List<?>) row.get("min"), b = (List<?>) row.get("max");
        return row.get("world") + " (" + a.get(0) + " " + a.get(1) + " " + a.get(2) + (a.equals(b) ? "" : " → " + b.get(0) + " " + b.get(1) + " " + b.get(2)) + ")";
    }

    private static int[] xyz(Call c, String key, World w) {
        if (!c.body().has(key) || !c.body().get(key).isJsonArray() || c.body().getAsJsonArray(key).size() != 3) {
            throw new Fail("number");
        }
        var a = c.body().getAsJsonArray(key);
        int x = (int) Page.num(a.get(0).getAsString(), -30_000_000, 30_000_000);
        int y = (int) Page.num(a.get(1).getAsString(), w.getMinHeight(), w.getMaxHeight() - 1);
        int z = (int) Page.num(a.get(2).getAsString(), -30_000_000, 30_000_000);
        return new int[] {x, y, z};
    }
}
