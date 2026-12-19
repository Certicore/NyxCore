package fr.nyxstudio.nyxcore.integrations.pages;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import fr.nyxstudio.nyxcore.integrations.Page;
import java.awt.AlphaComposite;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.geom.Path2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import javax.imageio.ImageIO;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.configuration.file.YamlConfiguration;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;
import org.bukkit.plugin.Plugin;

/**
 * Socle commun des pages Oraxen, Nexo et ItemsAdder.
 * Les trois plugins ont la même forme : des objets décrits en YAML,
 * un pack de ressources généré (textures, modèles), des images de police. Ce fichier ne touche à aucune classe de ces
 * plugins (il se charge même sans eux) ; chaque page lui donne ce que l'API de son plugin sait ({@link Base}).
 * <pre>
 * GET  items                 objets, blocs et meubles : nom brut, lore, matériau, modèle, mécaniques, texture du pack
 * GET  textures              textures du pack qu'on peut donner à un nouvel objet (miniatures)
 * GET  pack                  état du pack : fichier, taille, date, hôte, contenu
 * GET  glyphs                images de police (émojis, icônes de chat) avec leurs codes
 * POST give/&lt;id&gt;            {player, amount}
 * POST edit/&lt;id&gt;            {name, lore}           YAML de l'objet, puis rechargement des objets du plugin
 * POST create                {id, material, name, lore, texture}
 * POST delete/&lt;id&gt;
 * POST pack/regen | pack/reload | pack/send
 * </pre>
 * Les textures sont lues dans les dossiers et archives du pack (jamais un chemin venant du navigateur), renvoyées en
 * {@code data:image/png;base64} (64 Ko au plus chacune), gardées en cache jusqu'au prochain rechargement. Les objets en 3D
 * (meubles, armes modelées) sont dessinés ici en vue isométrique d'après leur modèle JSON, comme dans l'inventaire du jeu.
 */
public final class ItemsPackSupport {

    private ItemsPackSupport() {
    }

    /** Taille maximale d'une image renvoyée au panneau. */
    static final int MAX_PNG = 64 * 1024;
    /** Total des images d'une liste d'objets (au-delà : l'icône du matériau du jeu). */
    static final int BUDGET = 6 * 1024 * 1024;
    static final Pattern NEW_ID = Pattern.compile("[a-z0-9_]{1,48}");
    static final Pattern KEY = Pattern.compile("[a-z0-9_.\\-]{1,64}:[a-z0-9_.\\-/]{1,200}");

    /* ======================================================================================== un objet lu par l'API */

    /**
     * Un objet tel que l'API de son plugin le décrit (lu sur le fil principal). Clés de textures et de modèles
     * complètes ({@code espace:chemin}) ; {@code file} : son fichier YAML ; {@code kind} : item, block ou furniture.
     */
    public record Raw(String id, String section, File file, String material, Integer cmd, String model, List<String> textures,
                      String itemModel, String kind, String name, List<String> lore) {
    }

    /* ======================================================================================== la page commune */

    /** Ce que chaque plugin d'objets apporte ; tout le reste (routes, YAML, textures, pack) est ici. */
    public abstract static class Base implements Page {

        private final Map<File, Object[]> yamls = new ConcurrentHashMap<>();
        private volatile Index index;
        private volatile long indexAt;

        /** Nom du plugin (dossier, journal) : « Oraxen ». */
        protected abstract String plugin();

        /** Tous les objets (fil principal). */
        protected abstract List<Raw> raw();

        /** L'objet prêt à donner, ou null s'il n'existe pas (fil principal). */
        protected abstract ItemStack stack(String id);

        /** Les dossiers et archives où chercher textures et modèles, dans l'ordre de priorité. */
        protected abstract void sources(Index idx);

        /** Le pack généré (zip), ou null. */
        protected abstract File packZip();

        /** Hôte d'envoi du pack : {type, enabled, url}. */
        protected abstract Map<String, Object> host();

        /** Le plugin sait-il renvoyer le pack à un joueur ? */
        protected abstract boolean canSend();

        protected abstract void send(Player p);

        /** Commandes console (morceaux fixes, déjà vérifiés sur le plugin). */
        protected abstract String cmdRegen();

        protected abstract String cmdReloadAll();

        protected abstract String cmdReloadItems();

        /** Clé de la section YAML d'un objet dans son fichier (Oraxen, Nexo : l'id ; ItemsAdder : items.&lt;id&gt;). */
        protected String sectionPath(Raw r) {
            return r.section();
        }

        /** Le nom affiché dans la section (itemname, displayname, display_name…). */
        protected abstract String nameKey(ConfigurationSection s);

        /** Le sous-arbre des mécaniques (mechanics, Mechanics, behaviours…). */
        protected abstract ConfigurationSection mechanics(ConfigurationSection s);

        /** Fichier où ranger un nouvel objet (dans le dossier du plugin), et son id complet. */
        protected abstract String[] createTarget(String id, String textureKey);

        /** Écrit un nouvel objet dans le YAML. */
        protected abstract void write(YamlConfiguration y, String section, Material mat, String name, List<String> lore, String textureKey);

        /** L'id existe-t-il déjà (fil principal) ? */
        protected abstract boolean exists(String fullId);

        /** Images de police : {id, texture (clé), char, codes[], file, height}. */
        protected abstract List<Map<String, Object>> glyphsRaw() throws Exception;

        /** Les objets sont-ils chargés (ItemsAdder charge après le démarrage) ? */
        protected boolean loaded() {
            return true;
        }

        /** Cet objet peut-il être modifié ou supprimé d'ici (pas le contenu interne que le plugin réécrit lui-même) ? */
        protected boolean writable(Raw r) {
            return true;
        }

        /** Cette texture peut-elle servir à un nouvel objet de ce plugin ? */
        protected boolean usable(String textureKey) {
            return true;
        }

        protected File folder() {
            Plugin p = Bukkit.getPluginManager().getPlugin(plugin());
            if (p == null) {
                throw new Fail("integration");
            }
            return p.getDataFolder();
        }

        /** L'Atelier, l'assistant de création rapide ({@link ItemsWizard}) : le format de ce plugin, ou null s'il n'en a pas. */
        protected ItemsWizard.Format wizard() {
            return null;
        }

        @Override
        public boolean async(Call c) {
            return !c.post() && (c.is("items") || c.is("textures") || c.is("pack") || c.is("glyphs") || c.is("wizard") || c.is("models") || c.is("model"));
        }

        @Override
        public Object handle(Call c) throws Exception {
            if (!c.post()) {
                if (c.is("items")) {
                    return items();
                }
                if (c.is("textures")) {
                    return textures();
                }
                if (c.is("pack")) {
                    return pack();
                }
                if (c.is("glyphs")) {
                    return glyphs();
                }
                if (wizard() != null && c.is("wizard")) {
                    return ItemsWizard.caps(this, wizard());
                }
                if (wizard() != null && c.is("models")) {
                    return ItemsWizard.models(this);
                }
                if (wizard() != null && c.is("model")) {
                    return ItemsWizard.model(this, c.q("key", ""));
                }
                throw new Fail(404, "route");
            }
            if (c.is("wizard", "create") && wizard() != null) {
                return ItemsWizard.create(this, wizard(), c);
            }
            if (c.is("give", "*")) {
                return give(c, Page.id(c.at(1)));
            }
            if (c.is("edit", "*")) {
                return edit(c, Page.id(c.at(1)));
            }
            if (c.is("create")) {
                return create(c);
            }
            if (c.is("delete", "*")) {
                return delete(c, Page.id(c.at(1)));
            }
            if (c.is("pack", "regen")) {
                Page.console(cmdRegen());
                forget();
                c.audit("regenerated the resource pack of", plugin());
                return null;
            }
            if (c.is("pack", "reload")) {
                Page.console(cmdReloadAll());
                forget();
                c.audit("reloaded", plugin());
                return null;
            }
            if (c.is("pack", "send")) {
                if (!canSend()) {
                    throw new Fail("nosend");
                }
                int n = 0;
                for (Player p : Bukkit.getOnlinePlayers()) {
                    try {
                        send(p);
                        n++;
                    } catch (RuntimeException | LinkageError e) { // pas de pack prêt chez le plugin : refus propre, jamais 500
                        if (n == 0) {
                            throw new Fail("nosend");
                        }
                    }
                }
                c.audit("sent the resource pack to", n + " players (" + plugin() + ")");
                return Map.of("sent", n);
            }
            throw new Fail(404, "route");
        }

        /** Après un rechargement ou une régénération : tout relire au prochain appel. */
        protected void forget() {
            index = null;
            yamls.clear();
        }

        /* ---------------------------------------------------------------- index du pack (en cache 10 min, ou jusqu'au prochain rechargement) */

        protected Index index() {
            Index i = index;
            if (i == null || System.currentTimeMillis() - indexAt > 600_000) {
                i = new Index();
                sources(i);
                index = i;
                indexAt = System.currentTimeMillis();
            }
            return i;
        }

        /* ---------------------------------------------------------------- lectures */

        private Map<String, Object> items() throws Exception {
            boolean ready = sync(this::loaded);
            List<Raw> raw = ready ? sync(this::raw) : List.of();
            Index idx = index();
            File root = folder();
            List<Map<String, Object>> out = new ArrayList<>();
            Map<String, Integer> files = new LinkedHashMap<>();
            int budget = BUDGET;
            for (Raw r : raw) {
                ConfigurationSection s = section(r);
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", r.id());
                String rel = rel(root, r.file());
                m.put("file", rel);
                if (rel != null) {
                    files.merge(rel, 1, Integer::sum);
                }
                String name = s != null && s.isString(nameKey(s)) ? s.getString(nameKey(s)) : r.name();
                m.put("name", name == null || name.isBlank() ? r.id() : name);
                List<String> lore = s != null && s.isList("lore") ? s.getStringList("lore") : r.lore();
                m.put("lore", lore == null ? List.of() : lore);
                m.put("material", r.material());
                m.put("cmd", r.cmd());
                m.put("model", r.model());
                m.put("itemModel", r.itemModel());
                m.put("kind", r.kind());
                ConfigurationSection mech = s == null ? null : mechanics(s);
                m.put("mechanics", mech == null ? List.of() : new ArrayList<>(mech.getKeys(false)));
                if (!"item".equals(r.kind()) && mech != null) {
                    m.put("props", props(mech));
                }
                m.put("editable", s != null && inside(root, r.file()) && writable(r));
                Icon ic = idx.icon(r);
                if (ic != null && ic.data().length() <= budget) {
                    m.put("img", ic.data());
                    m.put("render", ic.render());
                    m.put("texture", ic.texture());
                    budget -= ic.data().length();
                }
                out.add(m);
            }
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("loaded", ready);
            res.put("items", out);
            res.put("files", files.entrySet().stream().map(e -> Map.of("file", e.getKey(), "n", e.getValue())).toList());
            res.put("textures", idx.tex.size());
            return res;
        }

        private List<Map<String, Object>> textures() {
            Index idx = index();
            List<Map<String, Object>> out = new ArrayList<>();
            List<String> keys = new ArrayList<>(idx.tex.keySet());
            keys.sort(Comparator.comparing((String k) -> k.startsWith("minecraft:required") || k.contains(":required/") || k.startsWith("_iainternal:"))
                    .thenComparing(k -> k));
            for (String k : keys) {
                if (out.size() >= 400) {
                    break;
                }
                String path = k.substring(k.indexOf(':') + 1);
                if (!usable(k) || path.contains("_layer_") || path.startsWith("font/") || path.startsWith("gui/") || path.startsWith("entity/")
                        || path.startsWith("models/armor") || path.contains("/ui/") || path.startsWith("hud/")) {
                    continue;
                }
                byte[] b = idx.bytes(idx.tex.get(k), 16 * 1024);
                int[] wh = pngSize(b);
                if (wh == null || wh[0] > 64 || wh[1] % wh[0] != 0) {
                    continue; // pas une icône d'objet (atlas de meuble, interface…)
                }
                out.add(Map.of("key", k, "img", dataUrl(b), "w", wh[0], "h", wh[1]));
            }
            return out;
        }

        private Map<String, Object> pack() throws Exception {
            Map<String, Object> m = new LinkedHashMap<>();
            File zip = packZip();
            File server = Bukkit.getWorldContainer().getAbsoluteFile();
            m.put("plugin", plugin());
            m.put("exists", zip != null && zip.isFile());
            if (zip != null) {
                String r = rel(server, zip);
                m.put("file", r == null ? zip.getName() : r.replace('\\', '/'));
            }
            if (zip != null && zip.isFile()) {
                m.put("size", zip.length());
                m.put("modified", zip.lastModified());
                Map<String, Integer> n = new LinkedHashMap<>();
                for (String k : List.of("textures", "models", "items", "sounds", "fonts", "lang", "shaders", "other")) {
                    n.put(k, 0);
                }
                String desc = null, icon = null;
                try (ZipFile z = new ZipFile(zip)) {
                    Enumeration<? extends ZipEntry> en = z.entries();
                    while (en.hasMoreElements()) {
                        ZipEntry e = en.nextElement();
                        if (e.isDirectory()) {
                            continue;
                        }
                        String p = e.getName();
                        String kind = p.endsWith(".png") && p.contains("/textures/") ? "textures" : p.endsWith(".json") && p.contains("/models/") ? "models"
                                : p.contains("/items/") && p.endsWith(".json") ? "items" : p.endsWith(".ogg") || p.endsWith("sounds.json") ? "sounds"
                                : p.contains("/font/") ? "fonts" : p.contains("/lang/") ? "lang" : p.contains("/shaders/") ? "shaders" : "other";
                        n.merge(kind, 1, Integer::sum);
                        if (p.equals("pack.mcmeta") && e.getSize() < 64 * 1024) {
                            try (InputStream in = z.getInputStream(e)) {
                                JsonObject o = JsonParser.parseString(new String(in.readNBytes(64 * 1024), StandardCharsets.UTF_8)).getAsJsonObject();
                                JsonElement d = o.has("pack") ? o.getAsJsonObject("pack").get("description") : null;
                                desc = d == null ? null : d.isJsonPrimitive() ? d.getAsString() : d.toString();
                                JsonElement f = o.has("pack") ? o.getAsJsonObject("pack").get("pack_format") : null;
                                m.put("format", f == null || !f.isJsonPrimitive() ? null : f.getAsInt());
                            } catch (RuntimeException ignored) {
                                // pack.mcmeta illisible : sans description
                            }
                        }
                        if (p.equals("pack.png") && e.getSize() <= MAX_PNG) {
                            try (InputStream in = z.getInputStream(e)) {
                                icon = dataUrl(in.readNBytes(MAX_PNG));
                            }
                        }
                    }
                } catch (IOException e) {
                    m.put("broken", true); // archive protégée ou en cours d'écriture
                }
                m.put("counts", n);
                m.put("description", desc);
                m.put("icon", icon);
            }
            m.put("host", host());
            m.put("sendable", canSend());
            m.put("online", sync(() -> Bukkit.getOnlinePlayers().size()));
            Index idx = index();
            m.put("sourceTextures", idx.tex.size());
            m.put("sourceModels", idx.models.size());
            return m;
        }

        private List<Map<String, Object>> glyphs() throws Exception {
            Index idx = index();
            List<Map<String, Object>> out = new ArrayList<>();
            int budget = BUDGET;
            for (Map<String, Object> g : glyphsRaw()) {
                Map<String, Object> m = new LinkedHashMap<>(g);
                Object t = g.get("texture");
                Index.Loc loc = t == null ? null : idx.tex.get(String.valueOf(t));
                byte[] b = loc == null ? null : idx.bytes(loc, MAX_PNG);
                if (b != null && b.length * 4 / 3 < budget) {
                    int[] wh = pngSize(b);
                    m.put("img", dataUrl(b));
                    if (wh != null) {
                        m.put("w", wh[0]);
                        m.put("h", wh[1]);
                    }
                    budget -= b.length * 4 / 3;
                }
                out.add(m);
            }
            out.sort(Comparator.comparing(m -> String.valueOf(m.get("id"))));
            return out;
        }

        /* ---------------------------------------------------------------- écritures (fil principal) */

        private Object give(Call c, String id) {
            Player p = Bukkit.getPlayerExact(Page.playerName(c.str("player")));
            if (p == null) {
                throw new Fail("player");
            }
            int amount = (int) Page.num(c.str("amount", "1"), 1, 2304);
            ItemStack base = stack(id);
            if (base == null || base.getType().isAir()) {
                throw new Fail("missing");
            }
            int left = amount;
            while (left > 0) {
                ItemStack s = base.clone();
                int n = Math.min(left, Math.max(1, s.getMaxStackSize()));
                s.setAmount(n);
                p.getInventory().addItem(s).values().forEach(o -> p.getWorld().dropItemNaturally(p.getLocation(), o)); // inventaire plein : à ses pieds
                left -= n;
            }
            c.audit("gave " + amount + " " + id + " to", p.getName());
            return Map.of("given", amount, "player", p.getName());
        }

        private Raw find(String id) {
            for (Raw r : raw()) {
                if (r.id().equals(id)) {
                    return r;
                }
            }
            throw new Fail("missing");
        }

        /** Le fichier YAML d'un objet, s'il est bien dans le dossier du plugin ; sinon Fail("source"). */
        private File source(Raw r) {
            if (!writable(r)) {
                throw new Fail("internal");
            }
            File f = r.file();
            if (f == null || !f.isFile() || !inside(folder(), f) || !f.getName().endsWith(".yml")) {
                throw new Fail("source");
            }
            return f;
        }

        private Object edit(Call c, String id) throws IOException {
            Raw r = find(id);
            File f = source(r);
            YamlConfiguration y = YamlConfiguration.loadConfiguration(f);
            ConfigurationSection s = y.getConfigurationSection(sectionPath(r));
            if (s == null) {
                throw new Fail("source");
            }
            String name = Page.text(c.str("name", ""), 256).strip();
            if (name.isEmpty()) {
                throw new Fail("text");
            }
            List<String> lore = lore(c);
            s.set(nameKey(s), name);
            s.set("lore", lore.isEmpty() ? null : lore);
            y.save(f);
            yamls.remove(f);
            Page.console(cmdReloadItems());
            c.audit("edited item", id + " (" + plugin() + ")");
            return Map.of("id", id, "name", name, "lore", lore);
        }

        private Object delete(Call c, String id) throws IOException {
            Raw r = find(id);
            File f = source(r);
            YamlConfiguration y = YamlConfiguration.loadConfiguration(f);
            if (!y.isConfigurationSection(sectionPath(r))) {
                throw new Fail("source");
            }
            y.set(sectionPath(r), null);
            y.save(f);
            yamls.remove(f);
            Page.console(cmdReloadItems());
            c.audit("deleted item", id + " (" + plugin() + ")");
            return null;
        }

        private Object create(Call c) throws IOException {
            String id = c.str("id", "");
            if (!NEW_ID.matcher(id).matches()) {
                throw new Fail("name");
            }
            String mat0 = c.str("material", "paper");
            Material mat = mat0 == null || !mat0.matches("[A-Za-z0-9_:]{1,64}") ? null : Material.matchMaterial(mat0);
            if (mat == null || !mat.isItem() || mat.isAir()) {
                throw new Fail("material");
            }
            String name = Page.text(c.str("name", ""), 256).strip();
            if (name.isEmpty()) {
                throw new Fail("text");
            }
            List<String> lore = lore(c);
            String tex = c.str("texture", "");
            if (!tex.isEmpty()) {
                if (!KEY.matcher(tex).matches() || !index().tex.containsKey(tex) || !usable(tex)) {
                    throw new Fail("texture");
                }
            } else {
                tex = null;
            }
            String[] target = createTarget(id, tex); // {fichier relatif au dossier du plugin, section, id complet}
            if (exists(target[2])) {
                throw new Fail("exists");
            }
            File f = new File(folder(), target[0]);
            if (!inside(folder(), f)) {
                throw new Fail("source");
            }
            YamlConfiguration y = f.isFile() ? YamlConfiguration.loadConfiguration(f) : new YamlConfiguration();
            if (y.contains(target[1])) {
                throw new Fail("exists");
            }
            write(y, target[1], mat, name, lore, tex);
            File dir = f.getParentFile();
            if (!dir.isDirectory() && !dir.mkdirs()) {
                throw new Fail("storage");
            }
            y.save(f);
            yamls.remove(f);
            Page.console(cmdReloadItems());
            c.audit("created item", target[2] + " (" + plugin() + ")");
            return Map.of("id", target[2], "file", target[0].replace('\\', '/'));
        }

        private static List<String> lore(Call c) {
            List<String> lore = new ArrayList<>();
            for (String l : c.list("lore")) {
                lore.add(Page.text(l, 256));
            }
            if (lore.size() > 30) {
                throw new Fail("text");
            }
            while (!lore.isEmpty() && lore.get(lore.size() - 1).isBlank()) {
                lore.remove(lore.size() - 1);
            }
            return lore;
        }

        /* ---------------------------------------------------------------- YAML lu (cache par date) */

        private ConfigurationSection section(Raw r) {
            if (r.file() == null || !r.file().isFile()) {
                return null;
            }
            Object[] cached = yamls.get(r.file());
            long mod = r.file().lastModified();
            YamlConfiguration y;
            if (cached != null && (long) cached[0] == mod) {
                y = (YamlConfiguration) cached[1];
            } else {
                y = YamlConfiguration.loadConfiguration(r.file());
                yamls.put(r.file(), new Object[] {mod, y});
            }
            return y.getConfigurationSection(sectionPath(r));
        }
    }

    /* ======================================================================================== textures et modèles */

    /** Une icône trouvée : l'image, la texture d'où elle vient, et si elle est dessinée (modèle 3D). */
    public record Icon(String data, String texture, boolean render) {
    }

    /**
     * Index des fichiers du pack : textures, modèles et définitions d'objets (1.21.4+), par clé {@code espace:chemin}
     * (sans extension). Les premières sources ajoutées gagnent.
     */
    public static final class Index {

        record Loc(File file, String entry, long size) {
        }

        final Map<String, Loc> tex = new HashMap<>();
        final Map<String, Loc> models = new HashMap<>();
        final Map<String, Loc> defs = new HashMap<>();
        private final Map<String, String> png = new ConcurrentHashMap<>();
        private final Map<String, JsonObject> json = new ConcurrentHashMap<>();
        private int files;

        /** Un dossier {@code assets/} (assets/&lt;espace&gt;/textures|models|items/…). */
        public void assets(File dir) {
            File[] ns = dir == null ? null : dir.listFiles(File::isDirectory);
            if (ns == null) {
                return;
            }
            for (File n : ns) {
                String space = n.getName().toLowerCase(Locale.ROOT);
                walk(new File(n, "textures"), space, ".png", tex);
                walk(new File(n, "models"), space, ".json", models);
                walk(new File(n, "items"), space, ".json", defs);
            }
        }

        /** Un dossier à la façon d'Oraxen : {@code textures/} et {@code models/} directement dedans (espace minecraft). */
        public void flat(File dir, String space) {
            walk(new File(dir, "textures"), space, ".png", tex);
            walk(new File(dir, "models"), space, ".json", models);
        }

        /** Une archive de pack (zip) : ses entrées {@code …assets/&lt;espace&gt;/…}. */
        public void zip(File z) {
            if (z == null || !z.isFile()) {
                return;
            }
            try (ZipFile zf = new ZipFile(z)) {
                Enumeration<? extends ZipEntry> en = zf.entries();
                while (en.hasMoreElements() && files < 60_000) {
                    ZipEntry e = en.nextElement();
                    String p = e.getName();
                    int a = p.indexOf("assets/");
                    if (e.isDirectory() || a < 0) {
                        continue;
                    }
                    String[] parts = p.substring(a + 7).split("/", 3);
                    if (parts.length < 3) {
                        continue;
                    }
                    Map<String, Loc> into = parts[1].equals("textures") && p.endsWith(".png") ? tex : parts[1].equals("models") && p.endsWith(".json") ? models
                            : parts[1].equals("items") && p.endsWith(".json") ? defs : null;
                    if (into != null) {
                        String path = parts[2].substring(0, parts[2].lastIndexOf('.')).toLowerCase(Locale.ROOT);
                        into.putIfAbsent(parts[0].toLowerCase(Locale.ROOT) + ":" + path, new Loc(z, p, e.getSize()));
                        files++;
                    }
                }
            } catch (IOException | RuntimeException ignored) {
                // archive protégée ou illisible : on fait sans
            }
        }

        private void walk(File dir, String space, String ext, Map<String, Loc> into) {
            if (!dir.isDirectory()) {
                return;
            }
            try (var st = Files.walk(dir.toPath(), 12)) {
                st.filter(p -> p.toString().endsWith(ext)).limit(40_000).forEach(p -> {
                    String rel = dir.toPath().relativize(p).toString().replace('\\', '/');
                    String key = space + ":" + rel.substring(0, rel.length() - ext.length()).toLowerCase(Locale.ROOT);
                    File f = p.toFile();
                    into.putIfAbsent(key, new Loc(f, null, f.length()));
                    files++;
                });
            } catch (IOException | RuntimeException ignored) {
                // dossier qui disparaît pendant la lecture
            }
        }

        /** Les octets d'un fichier du pack (null au-delà de max). */
        byte[] bytes(Loc l, int max) {
            if (l == null || l.size() > max) {
                return null;
            }
            try {
                if (l.entry() == null) {
                    return Files.readAllBytes(l.file().toPath());
                }
                try (ZipFile z = new ZipFile(l.file())) {
                    ZipEntry e = z.getEntry(l.entry());
                    if (e == null) {
                        return null;
                    }
                    try (InputStream in = z.getInputStream(e)) {
                        byte[] b = in.readNBytes(max + 1);
                        return b.length > max ? null : b;
                    }
                }
            } catch (IOException | RuntimeException e) {
                return null;
            }
        }

        /** Texture en data:, ou null (absente, trop lourde). */
        String png(String key) {
            if (key == null) {
                return null;
            }
            String v = png.computeIfAbsent(key, k -> {
                byte[] b = bytes(tex.get(k), MAX_PNG);
                return b == null || pngSize(b) == null ? "" : dataUrl(b);
            });
            return v.isEmpty() ? null : v;
        }

        JsonObject model(Map<String, Loc> from, String key) {
            if (key == null) {
                return null;
            }
            String k = (from == defs ? "d|" : "m|") + key;
            JsonObject o = json.get(k);
            if (o != null) {
                return o.size() == 0 ? null : o;
            }
            byte[] b = bytes(from.get(key), 2 * 1024 * 1024);
            try {
                o = b == null ? new JsonObject() : JsonParser.parseString(new String(b, StandardCharsets.UTF_8)).getAsJsonObject();
            } catch (RuntimeException e) {
                o = new JsonObject();
            }
            json.put(k, o);
            return o.size() == 0 ? null : o;
        }

        /** L'icône d'un objet : son modèle (dessiné s'il est en 3D ou si c'est un bloc), sinon sa texture à plat. */
        Icon icon(Raw r) {
            Icon i = fromModel(r.model());
            if (i == null && r.itemModel() != null) {
                JsonObject def = model(defs, r.itemModel());
                String m = def == null ? null : firstModel(def, 0);
                i = fromModel(m == null ? null : key(m, "minecraft"));
            }
            if (i != null) {
                return i;
            }
            for (String t : r.textures() == null ? List.<String>of() : r.textures()) {
                String d = png(t);
                if (d != null) {
                    return new Icon(d, t, false);
                }
            }
            return null;
        }

        private static final List<String> FLAT = List.of("layer0", "all", "texture", "top", "side", "front", "end", "cross", "particle");
        /** Modèles de blocs du jeu qui ne sont pas des cubes (dessinés à plat). */
        private static final Set<String> NOT_CUBE = Set.of("minecraft:block/cross", "minecraft:block/tinted_cross", "minecraft:block/flower_pot_cross",
                "minecraft:block/rail_flat", "minecraft:block/rail", "minecraft:block/crop", "minecraft:block/template_torch", "minecraft:block/carpet");

        Icon fromModel(String key) {
            JsonObject m = model(models, key);
            if (m == null) {
                return null;
            }
            Map<String, String> vars = vars(m, 0);
            // les éléments (forme 3D) et l'affichage « gui » : du modèle ou de ses parents présents dans le pack
            JsonArray elements = null;
            JsonObject gui = null;
            String vanilla = null;
            JsonObject cur = m;
            for (int depth = 0; depth < 6 && cur != null; depth++) {
                if (gui == null && cur.has("display") && cur.get("display").isJsonObject() && cur.getAsJsonObject("display").has("gui")) {
                    gui = cur.getAsJsonObject("display").getAsJsonObject("gui");
                }
                if (elements == null && cur.has("elements") && cur.get("elements").isJsonArray() && !cur.getAsJsonArray("elements").isEmpty()) {
                    elements = cur.getAsJsonArray("elements");
                }
                if (elements != null || !cur.has("parent") || !cur.get("parent").isJsonPrimitive()) {
                    break;
                }
                String pk = key(cur.get("parent").getAsString(), "minecraft");
                JsonObject p = model(models, pk);
                if (p == null) {
                    vanilla = pk;
                }
                cur = p;
            }
            if (elements == null && vanilla != null && vanilla.startsWith("minecraft:block/") && !NOT_CUBE.contains(vanilla)) {
                elements = Iso.cube(vars); // bloc du jeu (cube_all, cube_column…) : un cube texturé
            }
            if (elements == null) {
                for (String k : FLAT) {
                    String t = vars.get(k);
                    String d = t == null ? null : png(t);
                    if (d != null) {
                        return new Icon(d, t, false);
                    }
                }
                return null;
            }
            String cacheKey = "3d|" + key;
            String done = png.get(cacheKey);
            if (done == null) {
                byte[] out = Iso.render(this, elements, gui, vars);
                done = out == null ? "" : dataUrl(out);
                png.put(cacheKey, done);
            }
            if (!done.isEmpty()) {
                return new Icon(done, null, true);
            }
            String first = vars.values().stream().findFirst().orElse(null);
            String d = png(first);
            return d == null ? null : new Icon(d, first, false);
        }

        /** Variables de textures d'un modèle (avec celles de ses parents dans le pack), références « # » résolues. */
        Map<String, String> vars(JsonObject m, int depth) {
            Map<String, String> raw = new LinkedHashMap<>();
            if (m.has("parent") && depth < 5 && m.get("parent").isJsonPrimitive()) {
                JsonObject p = model(models, key(m.get("parent").getAsString(), "minecraft"));
                if (p != null) {
                    raw.putAll(vars(p, depth + 1));
                }
            }
            if (m.has("textures") && m.get("textures").isJsonObject()) {
                for (Map.Entry<String, JsonElement> e : m.getAsJsonObject("textures").entrySet()) {
                    if (e.getValue().isJsonPrimitive()) {
                        raw.put(e.getKey(), e.getValue().getAsString());
                    }
                }
            }
            Map<String, String> out = new LinkedHashMap<>();
            for (String k : raw.keySet()) {
                String v = raw.get(k);
                for (int i = 0; i < 6 && v != null && v.startsWith("#"); i++) {
                    v = raw.get(v.substring(1));
                }
                if (v != null && !v.startsWith("#")) {
                    out.put(k, key(v, "minecraft"));
                }
            }
            return out;
        }

        private static String firstModel(JsonElement e, int depth) {
            if (depth > 8 || e == null) {
                return null;
            }
            if (e.isJsonObject()) {
                JsonObject o = e.getAsJsonObject();
                if (o.has("model") && o.get("model").isJsonPrimitive()) {
                    return o.get("model").getAsString();
                }
                for (Map.Entry<String, JsonElement> x : o.entrySet()) {
                    String r = firstModel(x.getValue(), depth + 1);
                    if (r != null) {
                        return r;
                    }
                }
            } else if (e.isJsonArray()) {
                for (JsonElement x : e.getAsJsonArray()) {
                    String r = firstModel(x, depth + 1);
                    if (r != null) {
                        return r;
                    }
                }
            }
            return null;
        }

        /** Image décodée d'une texture (première image si animée). */
        BufferedImage image(String key, Map<String, BufferedImage> cache) {
            return cache.computeIfAbsent(key, k -> {
                byte[] b = bytes(tex.get(k), 1024 * 1024);
                if (b == null) {
                    return null;
                }
                try {
                    BufferedImage im = ImageIO.read(new ByteArrayInputStream(b));
                    if (im != null && im.getHeight() > im.getWidth() && im.getHeight() % im.getWidth() == 0) {
                        im = im.getSubimage(0, 0, im.getWidth(), im.getWidth()); // animation : sa première image
                    }
                    return im;
                } catch (IOException | RuntimeException e) {
                    return null;
                }
            });
        }
    }

    /* ======================================================================================== rendu isométrique */

    /**
     * Dessin d'un modèle JSON (éléments cubiques) comme dans l'inventaire du jeu : rotation de la vue « gui » du
     * modèle (sinon 30°, 225°), faces visibles triées de la plus lointaine à la plus proche, ombrage par face. Les
     * rotations d'éléments sont appliquées ; le cadrage s'adapte au modèle (les meubles dépassent souvent 16 pixels).
     */
    static final class Iso {

        private static final int SIZE = 96;
        private static final String[] FACES = {"north", "south", "west", "east", "up", "down"};

        record Face(double[][] pts, BufferedImage img, double[] uv, double depth, float shade) {
        }

        /** Un cube plein (modèles de blocs du jeu) : chaque face prend la texture que le modèle lui donne. */
        static JsonArray cube(Map<String, String> vars) {
            JsonObject faces = new JsonObject();
            Map<String, List<String>> pick = Map.of(
                    "up", List.of("up", "top", "end", "all", "side", "texture", "particle"),
                    "down", List.of("down", "bottom", "end", "all", "side", "texture", "particle"),
                    "north", List.of("north", "front", "side", "all", "texture", "particle"),
                    "south", List.of("south", "side", "all", "texture", "particle"),
                    "east", List.of("east", "side", "all", "texture", "particle"),
                    "west", List.of("west", "side", "all", "texture", "particle"));
            for (Map.Entry<String, List<String>> e : pick.entrySet()) {
                for (String v : e.getValue()) {
                    if (vars.containsKey(v)) {
                        JsonObject f = new JsonObject();
                        f.addProperty("texture", "#" + v);
                        faces.add(e.getKey(), f);
                        break;
                    }
                }
            }
            JsonObject el = new JsonObject();
            JsonArray a = new JsonArray(), b = new JsonArray();
            for (int i = 0; i < 3; i++) {
                a.add(0);
                b.add(16);
            }
            el.add("from", a);
            el.add("to", b);
            el.add("faces", faces);
            JsonArray out = new JsonArray();
            out.add(el);
            return faces.size() == 0 ? null : out;
        }

        static byte[] render(Index idx, JsonArray elements, JsonObject gui, Map<String, String> vars) {
            try {
                double rx = 30, ry = 225, rz = 0;
                if (gui != null && gui.has("rotation") && gui.get("rotation").isJsonArray() && gui.getAsJsonArray("rotation").size() == 3) {
                    JsonArray r = gui.getAsJsonArray("rotation");
                    rx = r.get(0).getAsDouble();
                    ry = r.get(1).getAsDouble();
                    rz = r.get(2).getAsDouble();
                }
                Map<String, BufferedImage> imgs = new HashMap<>();
                List<Face> faces = new ArrayList<>();
                int count = 0;
                for (JsonElement el : elements) {
                    if (!el.isJsonObject() || ++count > 600) {
                        continue;
                    }
                    JsonObject e = el.getAsJsonObject();
                    double[] a = vec(e.getAsJsonArray("from")), b = vec(e.getAsJsonArray("to"));
                    if (a == null || b == null || !e.has("faces")) {
                        continue;
                    }
                    JsonObject fs = e.getAsJsonObject("faces");
                    for (String dir : FACES) {
                        if (!fs.has(dir) || !fs.get(dir).isJsonObject()) {
                            continue;
                        }
                        JsonObject f = fs.getAsJsonObject(dir);
                        String ref = f.has("texture") ? f.get("texture").getAsString() : null;
                        String key = ref == null ? null : ref.startsWith("#") ? vars.get(ref.substring(1)) : key(ref, "minecraft");
                        BufferedImage im = key == null ? null : idx.image(key, imgs);
                        if (im == null) {
                            continue;
                        }
                        double[][] c = corners(dir, a, b);
                        if (e.has("rotation") && e.get("rotation").isJsonObject()) {
                            rotate(c, e.getAsJsonObject("rotation"));
                        }
                        double[] uv = f.has("uv") && f.get("uv").isJsonArray() && f.getAsJsonArray("uv").size() == 4 ? vec4(f.getAsJsonArray("uv")) : autoUv(dir, a, b);
                        int rot = f.has("rotation") ? ((f.get("rotation").getAsInt() % 360) + 360) % 360 / 90 : 0;
                        for (int i = 0; i < rot; i++) { // rotation de la texture sur la face : on décale les coins
                            double[] first = c[0];
                            c[0] = c[3];
                            c[3] = c[2];
                            c[2] = c[1];
                            c[1] = first;
                        }
                        double[][] t = new double[4][];
                        double z = 0;
                        for (int i = 0; i < 4; i++) {
                            t[i] = view(c[i], rx, ry, rz);
                            z += t[i][2];
                        }
                        // face tournée vers la caméra (z vers l'écran) : produit vectoriel en 2D
                        double cross = (t[1][0] - t[0][0]) * (t[3][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[3][0] - t[0][0]);
                        if (cross >= 0) {
                            continue;
                        }
                        float shade = switch (dir) {
                            case "up" -> 1f;
                            case "down" -> .5f;
                            case "north", "south" -> .8f;
                            default -> .62f;
                        };
                        faces.add(new Face(t, im, uv, z / 4, shade));
                    }
                }
                if (faces.isEmpty()) {
                    return null;
                }
                double x0 = Double.MAX_VALUE, y0 = Double.MAX_VALUE, x1 = -Double.MAX_VALUE, y1 = -Double.MAX_VALUE;
                for (Face f : faces) {
                    for (double[] p : f.pts()) {
                        x0 = Math.min(x0, p[0]);
                        x1 = Math.max(x1, p[0]);
                        y0 = Math.min(y0, -p[1]);
                        y1 = Math.max(y1, -p[1]);
                    }
                }
                double k = (SIZE - 8) / Math.max(1e-3, Math.max(x1 - x0, y1 - y0));
                double ox = (SIZE - (x1 - x0) * k) / 2 - x0 * k, oy = (SIZE - (y1 - y0) * k) / 2 - y0 * k;
                faces.sort(Comparator.comparingDouble(Face::depth));
                BufferedImage out = new BufferedImage(SIZE, SIZE, BufferedImage.TYPE_INT_ARGB);
                Graphics2D g = out.createGraphics();
                g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_NEAREST_NEIGHBOR);
                g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_OFF);
                for (Face f : faces) {
                    double[][] s = new double[4][];
                    for (int i = 0; i < 4; i++) {
                        s[i] = new double[] {ox + f.pts()[i][0] * k, oy - f.pts()[i][1] * k};
                    }
                    double tw = f.img().getWidth() / 16.0, th = f.img().getHeight() / 16.0;
                    double u1 = f.uv()[0] * tw, v1 = f.uv()[1] * th, u2 = f.uv()[2] * tw, v2 = f.uv()[3] * th;
                    double du = u2 - u1, dv = v2 - v1;
                    if (Math.abs(du) < 1e-6 || Math.abs(dv) < 1e-6) {
                        continue;
                    }
                    // texture → face : (u1,v1)→coin 0, (u2,v1)→coin 1, (u1,v2)→coin 3
                    AffineTransform at = new AffineTransform((s[1][0] - s[0][0]) / du, (s[1][1] - s[0][1]) / du,
                            (s[3][0] - s[0][0]) / dv, (s[3][1] - s[0][1]) / dv, s[0][0], s[0][1]);
                    at.concatenate(AffineTransform.getTranslateInstance(-u1, -v1));
                    Path2D.Double poly = new Path2D.Double();
                    poly.moveTo(s[0][0], s[0][1]);
                    for (int i = 1; i < 4; i++) {
                        poly.lineTo(s[i][0], s[i][1]);
                    }
                    poly.closePath();
                    // un demi-pixel de marge pour éviter les fentes entre faces voisines
                    java.awt.geom.Area clip = new java.awt.geom.Area(poly);
                    clip.add(new java.awt.geom.Area(new java.awt.BasicStroke(.8f).createStrokedShape(poly)));
                    g.setClip(clip);
                    g.drawImage(f.img(), at, null);
                    if (f.shade() < 1f) {
                        g.setComposite(AlphaComposite.getInstance(AlphaComposite.SRC_ATOP, 1f - f.shade()));
                        g.setColor(Color.BLACK);
                        g.fill(clip);
                        g.setComposite(AlphaComposite.SrcOver);
                    }
                    g.setClip(null);
                }
                g.dispose();
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                ImageIO.write(out, "png", bo);
                return bo.size() > MAX_PNG ? null : bo.toByteArray();
            } catch (RuntimeException | IOException e) {
                return null; // modèle inattendu : l'icône du matériau
            }
        }

        private static double[] vec(JsonArray a) {
            if (a == null || a.size() != 3) {
                return null;
            }
            return new double[] {a.get(0).getAsDouble(), a.get(1).getAsDouble(), a.get(2).getAsDouble()};
        }

        private static double[] vec4(JsonArray a) {
            return new double[] {a.get(0).getAsDouble(), a.get(1).getAsDouble(), a.get(2).getAsDouble(), a.get(3).getAsDouble()};
        }

        /** Coins d'une face dans l'ordre haut-gauche, haut-droite, bas-droite, bas-gauche de sa texture (conventions du jeu). */
        static double[][] corners(String dir, double[] a, double[] b) {
            return switch (dir) {
                case "north" -> new double[][] {{b[0], b[1], a[2]}, {a[0], b[1], a[2]}, {a[0], a[1], a[2]}, {b[0], a[1], a[2]}};
                case "south" -> new double[][] {{a[0], b[1], b[2]}, {b[0], b[1], b[2]}, {b[0], a[1], b[2]}, {a[0], a[1], b[2]}};
                case "west" -> new double[][] {{a[0], b[1], a[2]}, {a[0], b[1], b[2]}, {a[0], a[1], b[2]}, {a[0], a[1], a[2]}};
                case "east" -> new double[][] {{b[0], b[1], b[2]}, {b[0], b[1], a[2]}, {b[0], a[1], a[2]}, {b[0], a[1], b[2]}};
                case "up" -> new double[][] {{a[0], b[1], a[2]}, {b[0], b[1], a[2]}, {b[0], b[1], b[2]}, {a[0], b[1], b[2]}};
                default -> new double[][] {{a[0], a[1], b[2]}, {b[0], a[1], b[2]}, {b[0], a[1], a[2]}, {a[0], a[1], a[2]}};
            };
        }

        /** Coordonnées de texture par défaut d'une face (d'après la position de l'élément). */
        static double[] autoUv(String dir, double[] a, double[] b) {
            return switch (dir) {
                case "north" -> new double[] {16 - b[0], 16 - b[1], 16 - a[0], 16 - a[1]};
                case "south" -> new double[] {a[0], 16 - b[1], b[0], 16 - a[1]};
                case "west" -> new double[] {a[2], 16 - b[1], b[2], 16 - a[1]};
                case "east" -> new double[] {16 - b[2], 16 - b[1], 16 - a[2], 16 - a[1]};
                case "up" -> new double[] {a[0], a[2], b[0], b[2]};
                default -> new double[] {a[0], 16 - b[2], b[0], 16 - a[2]};
            };
        }

        private static void rotate(double[][] pts, JsonObject r) {
            double[] o = vec(r.has("origin") && r.get("origin").isJsonArray() ? r.getAsJsonArray("origin") : null);
            if (o == null || !r.has("angle")) {
                return;
            }
            double ang = Math.toRadians(r.get("angle").getAsDouble());
            String axis = r.has("axis") ? r.get("axis").getAsString() : "y";
            double cs = Math.cos(ang), sn = Math.sin(ang);
            for (double[] p : pts) {
                double x = p[0] - o[0], y = p[1] - o[1], z = p[2] - o[2];
                switch (axis) {
                    case "x" -> {
                        double ny = y * cs - z * sn, nz = y * sn + z * cs;
                        y = ny;
                        z = nz;
                    }
                    case "z" -> {
                        double nx = x * cs - y * sn, ny = x * sn + y * cs;
                        x = nx;
                        y = ny;
                    }
                    default -> {
                        double nx = x * cs + z * sn, nz = -x * sn + z * cs;
                        x = nx;
                        z = nz;
                    }
                }
                p[0] = x + o[0];
                p[1] = y + o[1];
                p[2] = z + o[2];
            }
        }

        /** Vue « gui » : centrée sur le bloc, rotation Z puis Y puis X (comme les transformations d'affichage du jeu). */
        private static double[] view(double[] p, double rx, double ry, double rz) {
            double x = p[0] - 8, y = p[1] - 8, z = p[2] - 8;
            double c = Math.cos(Math.toRadians(rz)), s = Math.sin(Math.toRadians(rz));
            double nx = x * c - y * s, ny = x * s + y * c;
            x = nx;
            y = ny;
            c = Math.cos(Math.toRadians(ry));
            s = Math.sin(Math.toRadians(ry));
            nx = x * c + z * s;
            double nz = -x * s + z * c;
            x = nx;
            z = nz;
            c = Math.cos(Math.toRadians(rx));
            s = Math.sin(Math.toRadians(rx));
            ny = y * c - z * s;
            nz = y * s + z * c;
            return new double[] {x, ny, nz};
        }
    }

    /* ======================================================================================== petits outils */

    /** Clé complète {@code espace:chemin} (sans extension, sans « / » de tête). */
    public static String key(String s, String space) {
        if (s == null || s.isBlank()) {
            return null;
        }
        String v = s.strip().replace('\\', '/');
        if (v.endsWith(".png") || v.endsWith(".json")) {
            v = v.substring(0, v.lastIndexOf('.'));
        }
        while (v.startsWith("/")) {
            v = v.substring(1);
        }
        return (v.indexOf(':') < 0 ? space + ":" + v : v).toLowerCase(Locale.ROOT);
    }

    static String dataUrl(byte[] b) {
        return "data:image/png;base64," + Base64.getEncoder().encodeToString(b);
    }

    /** Largeur et hauteur d'un PNG (en-tête IHDR), ou null si ce n'en est pas un. */
    static int[] pngSize(byte[] b) {
        if (b == null || b.length < 24 || (b[0] & 0xff) != 0x89 || b[1] != 'P' || b[2] != 'N' || b[3] != 'G') {
            return null;
        }
        int w = ((b[16] & 0xff) << 24) | ((b[17] & 0xff) << 16) | ((b[18] & 0xff) << 8) | (b[19] & 0xff);
        int h = ((b[20] & 0xff) << 24) | ((b[21] & 0xff) << 16) | ((b[22] & 0xff) << 8) | (b[23] & 0xff);
        return w > 0 && h > 0 ? new int[] {w, h} : null;
    }

    /** Le fichier est-il bien dans ce dossier (chemins canoniques) ? */
    static boolean inside(File root, File f) {
        if (root == null || f == null) {
            return false;
        }
        try {
            return f.getCanonicalPath().startsWith(root.getCanonicalPath() + File.separator);
        } catch (IOException e) {
            return false;
        }
    }

    /** Chemin d'un fichier relatif au dossier donné (avec « / »), ou null s'il est ailleurs. */
    static String rel(File root, File f) {
        if (!inside(root, f)) {
            return f == null ? null : f.getName();
        }
        try {
            return root.getCanonicalFile().toPath().relativize(f.getCanonicalFile().toPath()).toString().replace('\\', '/');
        } catch (IOException e) {
            return f.getName();
        }
    }

    /** Un enfant d'une section sans tenir compte de la casse (Pack / pack, Mechanics / mechanics). */
    static ConfigurationSection child(ConfigurationSection s, String... names) {
        if (s == null) {
            return null;
        }
        for (String k : s.getKeys(false)) {
            for (String n : names) {
                if (k.equalsIgnoreCase(n) && s.isConfigurationSection(k)) {
                    return s.getConfigurationSection(k);
                }
            }
        }
        return null;
    }

    /** Le premier nom existant dans la section (casse ignorée), sinon le premier proposé. */
    static String keyOf(ConfigurationSection s, String... names) {
        for (String n : names) {
            for (String k : s.getKeys(false)) {
                if (k.equalsIgnoreCase(n)) {
                    return k;
                }
            }
        }
        return names[0];
    }

    /** Propriétés d'un bloc ou d'un meuble lues dans ses mécaniques (noms communs aux trois plugins). */
    static Map<String, Object> props(ConfigurationSection mech) {
        Map<String, Object> m = new LinkedHashMap<>();
        // butin (drop.loots) : objets du plugin qu'il donne, pour recolorer un minerai avec sa gemme (l'Atelier)
        List<String> drops = new ArrayList<>();
        List<ConfigurationSection> holders = new ArrayList<>(List.of(mech));
        for (String k : mech.getKeys(false)) {
            if (mech.isConfigurationSection(k)) {
                holders.add(mech.getConfigurationSection(k));
            }
        }
        for (ConfigurationSection h : holders) {
            for (Map<?, ?> loot : h.getMapList("drop.loots")) {
                for (String key : List.of("oraxen_item", "nexo_item")) {
                    if (loot.get(key) instanceof String id && !drops.contains(id)) {
                        drops.add(id);
                    }
                }
            }
        }
        if (!drops.isEmpty()) {
            m.put("drops", drops);
        }
        Map<String, Object> flat = new LinkedHashMap<>();
        flatten(mech, "", flat, 0);
        for (Map.Entry<String, Object> e : flat.entrySet()) {
            String k = e.getKey(), leaf = k.substring(k.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
            Object v = e.getValue();
            switch (leaf) {
                case "hardness" -> m.putIfAbsent("hardness", v);
                case "light", "light_level", "lights" -> m.putIfAbsent("light", v instanceof List<?> l ? l.size() + "" : v);
                case "type" -> m.putIfAbsent("type", v);
                case "best_tools", "best_tool", "tool", "break_tools_whitelist" -> m.putIfAbsent("tool", v instanceof List<?> l ? String.join(", ", l.stream().map(String::valueOf).toList()) : v);
                case "minimal_type", "minimal_tier", "minimal_tool" -> m.putIfAbsent("minTool", v);
                case "silktouch" -> m.putIfAbsent("silktouch", v);
                case "seats", "seat" -> m.putIfAbsent("seats", v instanceof List<?> l ? l.size() : 1);
                case "sittable" -> m.putIfAbsent("seats", Boolean.TRUE.equals(v) ? 1 : 0);
                case "barriers", "hitboxes", "hitbox", "barrier" -> m.putIfAbsent("hitbox", v instanceof List<?> l ? l.size() : String.valueOf(v));
                case "rotatable", "rotation" -> m.putIfAbsent("rotatable", v);
                case "solid" -> m.putIfAbsent("solid", v);
                case "floor", "wall", "roof" -> {
                    if (k.toLowerCase(Locale.ROOT).contains("limited_placing") && Boolean.TRUE.equals(v)) {
                        m.merge("placing", leaf, (x, y) -> x + ", " + y);
                    }
                }
                default -> {
                    // autre réglage : pas montré
                }
            }
        }
        return m;
    }

    private static void flatten(ConfigurationSection s, String pre, Map<String, Object> out, int depth) {
        if (depth > 4) {
            return;
        }
        for (String k : s.getKeys(false)) {
            if (s.isConfigurationSection(k)) {
                flatten(s.getConfigurationSection(k), pre + k + ".", out, depth + 1);
            } else {
                Object v = s.get(k);
                if (v instanceof String || v instanceof Number || v instanceof Boolean || v instanceof List<?>) {
                    out.put(pre + k, v instanceof List<?> l ? l.stream().filter(x -> !(x instanceof Map<?, ?>)).map(String::valueOf).toList() : v);
                }
            }
        }
    }

    /** Fichiers .yml d'un dossier (sous-dossiers compris). */
    static List<File> ymls(File dir) {
        List<File> out = new ArrayList<>();
        if (dir == null || !dir.isDirectory()) {
            return out;
        }
        try (var st = Files.walk(dir.toPath(), 8)) {
            st.filter(p -> p.toString().endsWith(".yml")).limit(5000).forEach(p -> out.add(p.toFile()));
        } catch (IOException ignored) {
            // dossier illisible : rien
        }
        out.sort(Comparator.comparing(File::getPath));
        return out;
    }

    /** Images de police à la façon d'Oraxen et Nexo : {@code <id>: {texture, char, chat.placeholders}}. */
    static List<Map<String, Object>> glyphYaml(File root, File dir, String space, String tag) {
        List<Map<String, Object>> out = new ArrayList<>();
        Set<String> seen = new java.util.HashSet<>();
        for (File f : ymls(dir)) {
            YamlConfiguration y = YamlConfiguration.loadConfiguration(f);
            for (String id : y.getKeys(false)) {
                ConfigurationSection g = y.getConfigurationSection(id);
                if (g == null || !g.isString("texture") || !seen.add(id)) {
                    continue;
                }
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", id);
                m.put("texture", key(g.getString("texture"), space));
                String ch = g.getString("char");
                m.put("char", ch);
                List<String> codes = new ArrayList<>();
                codes.add(tag.replace("{id}", id));
                ConfigurationSection chat = child(g, "chat");
                if (chat != null) {
                    codes.addAll(chat.getStringList("placeholders"));
                    m.put("permission", chat.getString("permission"));
                }
                m.put("codes", codes);
                m.put("height", g.getInt("height", 0));
                m.put("file", rel(root, f));
                out.add(m);
            }
        }
        return out;
    }

    /** Tâche sur le fil principal depuis le fil du serveur web (5 s au plus). */
    static <T> T sync(Callable<T> task) throws Exception {
        if (Bukkit.isPrimaryThread()) {
            return task.call();
        }
        Plugin me = Bukkit.getPluginManager().getPlugin("NyxCore");
        try {
            return Bukkit.getScheduler().callSyncMethod(me, task).get(5, TimeUnit.SECONDS);
        } catch (ExecutionException e) {
            if (e.getCause() instanceof Page.Fail f) {
                throw f;
            }
            throw e;
        } catch (TimeoutException e) {
            throw new Page.Fail(503, "timeout");
        }
    }

    /** Une valeur de réglage d'un fichier YAML du plugin (lecture seule), ou def. */
    static String setting(File f, String path, String def) {
        if (f == null || !f.isFile()) {
            return def;
        }
        return YamlConfiguration.loadConfiguration(f).getString(path, def);
    }
}
