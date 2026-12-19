package fr.nyxstudio.nyxcore.integrations.pages;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import fr.nyxstudio.nyxcore.integrations.Page;
import fr.nyxstudio.nyxcore.integrations.Page.Call;
import fr.nyxstudio.nyxcore.integrations.Page.Fail;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import javax.imageio.ImageIO;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.configuration.file.YamlConfiguration;
import org.bukkit.plugin.Plugin;

/**
 * L'Atelier (1.3) : l'assistant de création rapide des pages Oraxen, Nexo et ItemsAdder.
 * Mêmes étapes que l'assistant en jeu de NyxPack : modèle, texture, aperçu, type, réglages.
 * <pre>
 * GET  wizard            ce que sait le plugin (types, génération des minerais…), où vont les fichiers
 * GET  models            modèles 3D du pack (icône dessinée par {@link ItemsPackSupport.Iso})
 * GET  model?key=        un modèle du pack (éléments, textures en data:) pour l'aperçu du panneau
 * POST wizard/create     {id, name, lore, model, cube, modelKey|modelJson, tex, type, set, worn, dry}
 * </pre>
 * Formats : seulement ceux de la documentation publique de chaque plugin et de ses fichiers d'exemple (relevés le
 * 2026-11-07, fiches dans le README de NyxCore) ; aucune classe de ces plugins n'est nommée ici. Tout ce qui vient du
 * navigateur est vérifié : identifiant simple, PNG décodé puis réencodé (aucune métadonnée gardée), modèle JSON reconstruit
 * clé par clé ; les fichiers ne vont que dans le dossier « nyxcore » du pack du plugin, à des chemins tirés de l'identifiant.
 * {@code dry} : rien n'est écrit, la réponse donne le YAML et la liste des fichiers (aperçu des réglages).
 */
public final class ItemsWizard {

    private ItemsWizard() {
    }

    static final String NS = "nyxcore";
    static final List<String> MODELS = List.of("flat", "handheld", "cube", "custom");
    static final List<String> TYPES = List.of("item", "block", "ore", "furniture", "tool", "weapon", "armor");
    static final Map<String, List<String>> FOR = Map.of(
            "flat", List.of("item", "armor", "tool", "weapon"),
            "handheld", List.of("tool", "weapon", "item"),
            "cube", List.of("block", "ore", "furniture"),
            "custom", List.of("furniture", "item", "tool", "weapon", "block", "ore")); // bloc : variante recolorée d'un bloc du pack
    static final List<String> TIERS = List.of("wood", "stone", "iron", "gold", "diamond", "netherite");
    static final List<String> ARMOR_TIERS = List.of("leather", "chainmail", "iron", "gold", "diamond", "netherite");
    static final List<String> TOOLS = List.of("pickaxe", "axe", "shovel", "hoe");
    static final List<String> WEAPONS = List.of("sword", "axe", "mace", "bow", "crossbow", "trident");
    static final List<String> SLOTS = List.of("head", "chest", "legs", "feet");
    static final Map<String, String> SOUNDS = Map.of("stone", "block.stone", "wood", "block.wood", "metal", "block.metal", "glass", "block.glass",
            "gravel", "block.gravel", "grass", "block.grass", "wool", "block.wool", "amethyst", "block.amethyst_block");
    static final List<String> DROPS = List.of("diamond", "emerald", "raw_iron", "raw_gold", "raw_copper", "coal", "lapis_lazuli", "redstone", "quartz", "amethyst_shard");
    static final int MAX_PNG = 256 * 1024;
    static final int MAX_SIDE = 512;
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create();

    /* ======================================================================================== la demande vérifiée */

    /** Une texture prête : sa référence dans le YAML du plugin, sa clé dans le pack (modèles JSON), le fichier à écrire si elle est nouvelle. */
    record Tex(String ref, String key, String file, byte[] png, int frames) {
    }

    /** La demande, vérifiée et complétée (matériau, chemins, références). */
    static final class Plan {
        String id;
        String full;
        String name;
        List<String> lore;
        String model;
        String cube;
        String type;
        Material material;
        S set;
        /** variable du modèle (layer0, all, top, side, bottom, ou celles du fichier) → texture. */
        final Map<String, Tex> tex = new LinkedHashMap<>();
        /** Modèle à utiliser (référence du plugin), ou null : généré par le plugin à partir de la texture. */
        String modelRef;
        String armorSet;
        Tex worn;
        /** Fichiers à écrire, relatifs au dossier du plugin (ordre conservé). */
        final Map<String, byte[]> files = new LinkedHashMap<>();
        String yml;
        boolean dry;
        boolean placed() {
            return type.equals("block") || type.equals("ore") || type.equals("furniture");
        }
    }

    /** Réglages du type, lus et bornés à chaque lecture (le corps JSON ne sert qu'ici). */
    static final class S {
        private final JsonObject o;

        S(JsonObject o) {
            this.o = o == null ? new JsonObject() : o;
        }

        double num(String k, double min, double max, double def) {
            JsonElement e = o.get(k);
            if (e == null || e.isJsonNull()) {
                return def;
            }
            return Page.num(e.isJsonPrimitive() ? e.getAsString() : "x", min, max);
        }

        int i(String k, int min, int max, int def) {
            return (int) Math.round(num(k, min, max, def));
        }

        boolean b(String k) {
            JsonElement e = o.get(k);
            return e != null && e.isJsonPrimitive() && (e.getAsJsonPrimitive().isBoolean() ? e.getAsBoolean() : "true".equals(e.getAsString()));
        }

        String pick(String k, List<String> allowed, String def) {
            JsonElement e = o.get(k);
            String v = e == null || !e.isJsonPrimitive() ? def : e.getAsString();
            if (!allowed.contains(v)) {
                throw new Fail("setting");
            }
            return v;
        }

        String str(String k, String def) {
            JsonElement e = o.get(k);
            return e == null || !e.isJsonPrimitive() ? def : e.getAsString();
        }
    }

    /* ======================================================================================== ce que chaque plugin écrit */

    /**
     * Le format d'un plugin : ce qu'il sait faire, où ranger les fichiers, comment écrire le YAML. Les chemins rendus
     * sont relatifs au dossier du plugin ; les références sont celles que le plugin attend dans son YAML.
     */
    abstract static class Format {
        final ItemsPackSupport.Base page;

        Format(ItemsPackSupport.Base page) {
            this.page = page;
        }

        abstract Set<String> types();

        /** Réglages possibles : oreGen, oreXp, vanillaDrops, blockLight, hitboxMax. */
        abstract Map<String, Object> caps();

        abstract String yml();

        abstract String full(String id);

        /** Une nouvelle texture « nom » de sorte item|block|armor : {fichier, référence YAML, clé du pack}. */
        abstract String[] newTex(String name, String kind);

        /** Un nouveau modèle JSON « nom » de sorte item|block : {fichier, référence YAML, clé du pack}. */
        abstract String[] newModel(String name, String kind);

        /** Référence YAML d'une texture déjà dans le pack (clé espace:chemin). */
        abstract String texRef(String key);

        abstract String modelRef(String key);

        /** Une texture du pack telle qu'on l'écrit dans un modèle JSON de ce plugin (espace:chemin par défaut). */
        String jsonRef(String key) {
            return key;
        }

        abstract void write(YamlConfiguration y, Plan p);

        abstract String reload();

        /** Ensembles d'armure déjà connus : nom → couches présentes (1, 2). */
        Map<String, List<Integer>> armorSets() {
            return Map.of();
        }

        File folder() {
            return page.folder();
        }

        String version() {
            Plugin pl = Bukkit.getPluginManager().getPlugin(page.plugin());
            return pl == null ? "" : pl.getPluginMeta().getVersion();
        }
    }

    /* ======================================================================================== routes */

    static Object caps(ItemsPackSupport.Base page, Format f) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("plugin", page.plugin());
        m.put("version", f.version());
        m.put("types", TYPES.stream().filter(f.types()::contains).toList());
        m.put("models", MODELS);
        m.putAll(f.caps());
        m.put("file", f.yml());
        m.put("ns", NS);
        m.put("armorSets", f.armorSets());
        m.put("reload", f.reload());
        // les autres plugins qui posent leurs blocs en note blocks : sur un même serveur, leurs blocs peuvent se mélanger
        // (vu le 2026-11-07 avec Oraxen et Nexo ensemble : un minerai de l'un posé donnait le butin de l'autre)
        List<String> others = new ArrayList<>();
        for (String n : List.of("Oraxen", "Nexo", "ItemsAdder", "NyxPack")) {
            if (!n.equals(page.plugin()) && Bukkit.getPluginManager().isPluginEnabled(n)) {
                others.add(n);
            }
        }
        m.put("noteblockOthers", others);
        return m;
    }

    /** Les modèles 3D du pack (hors modèles du jeu et internes), avec leur icône : 300 au plus. */
    static Object models(ItemsPackSupport.Base page) {
        ItemsPackSupport.Index idx = page.index();
        List<String> keys = new ArrayList<>(idx.models.keySet());
        keys.sort(Comparator.naturalOrder());
        List<Map<String, Object>> out = new ArrayList<>();
        int budget = ItemsPackSupport.BUDGET;
        for (String k : keys) {
            if (out.size() >= 300) {
                break;
            }
            String path = k.substring(k.indexOf(':') + 1);
            if (k.startsWith("minecraft:item/") || k.startsWith("minecraft:block/") || k.startsWith("_iainternal:") || path.startsWith("required/")
                    || path.contains("/gui/") || path.startsWith("gui/")) {
                continue;
            }
            JsonObject m = idx.model(idx.models, k);
            if (m == null || !hasElements(idx, m, 0)) {
                continue; // un modèle « à plat » (item/generated) : pas un modèle 3D
            }
            Map<String, Object> e = new LinkedHashMap<>();
            e.put("key", k);
            ItemsPackSupport.Icon ic = idx.fromModel(k);
            if (ic != null && ic.data().length() <= budget) {
                e.put("img", ic.data());
                budget -= ic.data().length();
            }
            out.add(e);
        }
        return out;
    }

    private static boolean hasElements(ItemsPackSupport.Index idx, JsonObject m, int depth) {
        if (m.has("elements") && m.get("elements").isJsonArray() && !m.getAsJsonArray("elements").isEmpty()) {
            return true;
        }
        if (depth > 5 || !m.has("parent") || !m.get("parent").isJsonPrimitive()) {
            return false;
        }
        JsonObject p = idx.model(idx.models, ItemsPackSupport.key(m.get("parent").getAsString(), "minecraft"));
        return p != null && hasElements(idx, p, depth + 1);
    }

    /** Un modèle du pack pour l'aperçu : JSON fusionné avec ses parents (éléments, textures, affichage), images des variables. */
    static Object model(ItemsPackSupport.Base page, String key) {
        if (key == null || !ItemsPackSupport.KEY.matcher(key).matches()) {
            throw new Fail("name");
        }
        ItemsPackSupport.Index idx = page.index();
        JsonObject m = idx.model(idx.models, key);
        if (m == null) {
            throw new Fail(404, "missing");
        }
        JsonObject merged = new JsonObject();
        JsonObject vars = new JsonObject();
        JsonObject cur = m;
        String vanilla = null; // parent du jeu (absent du pack) où s'arrête la chaîne : block/cube_all…
        for (int depth = 0; depth < 6 && cur != null; depth++) {
            if (!merged.has("elements") && cur.has("elements") && cur.get("elements").isJsonArray()) {
                merged.add("elements", cur.get("elements"));
            }
            if (!merged.has("display") && cur.has("display") && cur.get("display").isJsonObject()) {
                merged.add("display", cur.get("display"));
            }
            if (cur.has("textures") && cur.get("textures").isJsonObject()) {
                for (Map.Entry<String, JsonElement> e : cur.getAsJsonObject("textures").entrySet()) {
                    if (!vars.has(e.getKey()) && e.getValue().isJsonPrimitive()) {
                        vars.add(e.getKey(), e.getValue());
                    }
                }
            }
            if (!cur.has("parent") || !cur.get("parent").isJsonPrimitive()) {
                break;
            }
            String pk = ItemsPackSupport.key(cur.get("parent").getAsString(), "minecraft");
            cur = idx.model(idx.models, pk);
            if (cur == null) {
                vanilla = pk;
            }
        }
        if (!merged.has("elements") && vanilla != null && vanilla.startsWith("minecraft:block/") && !vanilla.contains("cross")) {
            // un bloc du pack fait sur un cube du jeu (cube_all, cube_bottom_top…) : le cube, avec ses textures
            JsonObject tmp = new JsonObject();
            tmp.add("textures", vars.deepCopy());
            JsonArray cube = ItemsPackSupport.Iso.cube(idx.vars(tmp, 9));
            if (cube != null) {
                merged.add("elements", cube);
            }
        }
        if (!merged.has("elements")) {
            throw new Fail("model");
        }
        // clés complètes (espace:chemin), pour que le panneau puisse renvoyer ce modèle avec d'autres textures
        JsonObject full = new JsonObject();
        for (Map.Entry<String, JsonElement> e : vars.entrySet()) {
            String v = e.getValue().getAsString();
            full.addProperty(e.getKey(), v.startsWith("#") ? v : ItemsPackSupport.key(v, "minecraft"));
        }
        merged.add("textures", full);
        Map<String, String> imgs = new LinkedHashMap<>();
        Map<String, String> resolved = idx.vars(merged, 9);
        for (Map.Entry<String, String> e : resolved.entrySet()) {
            String d = idx.png(e.getValue());
            if (d != null) {
                imgs.put(e.getKey(), d);
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("key", key);
        out.put("json", GSON.fromJson(merged, Map.class));
        out.put("vars", GSON.fromJson(full, Map.class));
        out.put("elements", GSON.fromJson(merged.get("elements"), List.class));
        out.put("textures", imgs);
        return out;
    }

    /* ======================================================================================== créer */

    static Object create(ItemsPackSupport.Base page, Format f, Call c) throws IOException {
        Plan p = plan(page, f, c);
        boolean dry = c.bool("dry");
        File root = page.folder();
        File yml = new File(root, p.yml);
        if (!ItemsPackSupport.inside(root, yml)) {
            throw new Fail("source");
        }
        if (!dry && page.exists(p.full)) {
            throw new Fail("exists");
        }
        YamlConfiguration y = yml.isFile() ? YamlConfiguration.loadConfiguration(yml) : new YamlConfiguration();
        String probe = f.full(p.id).contains(":") ? "items." + p.id : p.id;
        if (y.contains(probe)) {
            throw new Fail("exists");
        }
        // aperçu : le même YAML, seul (ce qui sera ajouté au fichier)
        YamlConfiguration alone = new YamlConfiguration();
        f.write(alone, p);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", p.full);
        out.put("file", p.yml);
        out.put("files", new ArrayList<>(p.files.keySet()));
        out.put("material", p.material.getKey().getKey());
        out.put("reload", f.reload());
        if (dry) {
            out.put("yaml", alone.saveToString());
            return out;
        }
        for (Map.Entry<String, byte[]> e : p.files.entrySet()) {
            File dst = new File(root, e.getKey());
            if (!ItemsPackSupport.inside(root, dst)) {
                throw new Fail("source");
            }
            File dir = dst.getParentFile();
            if (!dir.isDirectory() && !dir.mkdirs()) {
                throw new Fail("storage");
            }
            Files.write(dst.toPath(), e.getValue());
        }
        f.write(y, p);
        File dir = yml.getParentFile();
        if (!dir.isDirectory() && !dir.mkdirs()) {
            throw new Fail("storage");
        }
        y.save(yml);
        page.forget();
        reloadSoon(page.plugin(), f.reload());
        RECENT.put(p.full, System.currentTimeMillis());
        c.audit("created " + p.type + " with the quick-create wizard", p.full + " (" + page.plugin() + ")");
        return out;
    }

    private static final Map<String, org.bukkit.scheduler.BukkitTask> RELOADS = new java.util.concurrent.ConcurrentHashMap<>();

    /**
     * Le rechargement du plugin, 1,5 s après la dernière création : plusieurs créations rapprochées n'en lancent qu'un.
     * Trois « oraxen reload all » coup sur coup laissaient un pack sans le dernier objet (vu le 2026-11-07).
     */
    static void reloadSoon(String plugin, String command) {
        Plugin me = Bukkit.getPluginManager().getPlugin("NyxCore");
        org.bukkit.scheduler.BukkitTask old = RELOADS.remove(plugin);
        if (old != null) {
            old.cancel();
        }
        if (me == null) {
            Page.console(command);
            return;
        }
        RELOADS.put(plugin, Bukkit.getScheduler().runTaskLater(me, () -> {
            RELOADS.remove(plugin);
            Page.console(command);
        }, 30L));
    }

    /** Lit et vérifie la demande ; prépare les textures, le modèle et les fichiers. */
    static Plan plan(ItemsPackSupport.Base page, Format f, Call c) {
        Plan p = new Plan();
        p.dry = c.bool("dry");
        p.id = c.str("id", "");
        if (!ItemsPackSupport.NEW_ID.matcher(p.id).matches()) {
            throw new Fail("name");
        }
        p.full = f.full(p.id);
        p.name = Page.text(c.str("name", ""), 256).strip();
        if (p.name.isEmpty()) {
            throw new Fail("text");
        }
        p.lore = new ArrayList<>();
        for (String l : c.list("lore")) {
            p.lore.add(Page.text(l, 256));
        }
        if (p.lore.size() > 30) {
            throw new Fail("text");
        }
        while (!p.lore.isEmpty() && p.lore.get(p.lore.size() - 1).isBlank()) {
            p.lore.remove(p.lore.size() - 1);
        }
        p.model = c.str("model", "");
        p.type = c.str("type", "");
        if (!MODELS.contains(p.model) || !TYPES.contains(p.type) || !FOR.get(p.model).contains(p.type) || !f.types().contains(p.type)) {
            throw new Fail("type");
        }
        p.cube = "tbs".equals(c.str("cube", "all")) ? "tbs" : "all";
        p.set = new S(c.obj("set"));
        p.yml = f.yml();
        p.material = material(p);
        ItemsPackSupport.Index idx = page.index();
        JsonObject tex = c.obj("tex");
        String kind = p.placed() && !p.type.equals("furniture") ? "block" : "item";
        switch (p.model) {
            case "flat", "handheld" -> {
                p.tex.put("layer0", texture(page, f, idx, tex, "layer0", p.id, kind));
                if (f instanceof IaFormat && p.model.equals("handheld")) { // ItemsAdder : modèle écrit ici (parent sûr)
                    JsonObject m = new JsonObject();
                    m.addProperty("parent", "minecraft:item/handheld");
                    JsonObject t = new JsonObject();
                    t.addProperty("layer0", p.tex.get("layer0").key());
                    m.add("textures", t);
                    putModel(p, f, m, p.id, "item");
                }
            }
            case "cube" -> {
                JsonObject m = new JsonObject();
                JsonObject t = new JsonObject();
                if (p.cube.equals("all")) {
                    Tex a = texture(page, f, idx, tex, "all", p.id, kind);
                    p.tex.put("all", a);
                    m.addProperty("parent", "minecraft:block/cube_all");
                    t.addProperty("all", a.key());
                    t.addProperty("particle", a.key());
                } else {
                    for (String s : List.of("top", "side", "bottom")) {
                        p.tex.put(s, texture(page, f, idx, tex, s, p.id + "_" + s, kind));
                    }
                    m.addProperty("parent", "minecraft:block/cube_bottom_top");
                    for (String s : List.of("top", "side", "bottom")) {
                        t.addProperty(s, p.tex.get(s).key());
                    }
                    t.addProperty("particle", p.tex.get("side").key());
                }
                m.add("textures", t);
                putModel(p, f, m, p.id, kind);
            }
            default -> { // modèle 3D : du pack tel quel, ou un fichier (Blockbench, format Java) reconstruit ici
                String key = c.str("modelKey", "");
                if (!key.isEmpty() && !c.body().has("modelJson")) {
                    if (!ItemsPackSupport.KEY.matcher(key).matches() || !idx.models.containsKey(key)) {
                        throw new Fail("model");
                    }
                    p.modelRef = f.modelRef(key);
                } else {
                    JsonElement raw = c.body().get("modelJson");
                    if (raw == null || !raw.isJsonObject()) {
                        throw new Fail("model");
                    }
                    JsonObject in = raw.getAsJsonObject();
                    Map<String, String> keys = new LinkedHashMap<>();
                    JsonObject vars = in.has("textures") && in.get("textures").isJsonObject() ? in.getAsJsonObject("textures") : new JsonObject();
                    if (vars.size() > 32) {
                        throw new Fail("model");
                    }
                    int n = 0;
                    for (Map.Entry<String, JsonElement> e : vars.entrySet()) {
                        String v = e.getKey();
                        if (!v.matches("[A-Za-z0-9_\\-]{1,32}")) {
                            throw new Fail("model");
                        }
                        String val = e.getValue().isJsonPrimitive() ? e.getValue().getAsString() : "";
                        if (val.startsWith("#")) {
                            continue; // renvoi vers une autre variable : gardé tel quel par clean()
                        }
                        if (tex.has(v)) {
                            Tex x = texture(page, f, idx, tex, v, p.id + (n == 0 ? "" : "_" + v.replaceAll("[^a-z0-9_]", "")), "item");
                            for (Tex same : p.tex.values()) { // même image envoyée pour deux variables (« 0 » et « particle ») : un seul fichier
                                if (x.png() != null && same.png() != null && java.util.Arrays.equals(x.png(), same.png())) {
                                    x = same;
                                    break;
                                }
                            }
                            if (x.file() == null || p.tex.values().stream().noneMatch(x::equals)) {
                                n++;
                            }
                            p.tex.put(v, x);
                            keys.put(v, x.key());
                        } else {
                            String k = ItemsPackSupport.key(val, "minecraft");
                            if (k == null || !ItemsPackSupport.KEY.matcher(k).matches() || !(idx.tex.containsKey(k) || vanilla(k))) {
                                throw new Fail("model_tex");
                            }
                            keys.put(v, f.jsonRef(k));
                        }
                    }
                    putModel(p, f, clean(in, keys), p.id, "item");
                }
            }
        }
        if (p.type.equals("armor")) {
            p.armorSet = p.set.str("armorSet", setOf(p.id));
            if (!p.armorSet.matches("[a-z0-9_]{1,40}")) {
                throw new Fail("setting");
            }
            JsonObject w = c.obj("worn");
            if (w.has("png")) {
                int layer = p.set.pick("slot", SLOTS, "chest").equals("legs") ? 2 : 1;
                Png img = png(w.get("png").getAsString());
                if (img.w() != img.h() * 2) {
                    throw new Fail("worn");
                }
                String[] dst = f.newTex(f instanceof OraxenFormat ? p.armorSet + "_armor_layer_" + layer : p.armorSet + "_layer_" + layer, "armor");
                p.worn = new Tex(dst[1], dst[2], dst[0], img.bytes(), 1);
                p.files.put(dst[0], img.bytes());
            }
        }
        return p;
    }

    /** Une texture du jeu (minecraft:block/… ou minecraft:item/…) que le client a : vérifiée dans celles que NyxCore a tirées du jeu. */
    static boolean vanilla(String key) {
        if (!key.matches("minecraft:(block|item)/[a-z0-9_]{1,80}")) {
            return false;
        }
        Plugin me = Bukkit.getPluginManager().getPlugin("NyxCore");
        return me instanceof fr.nyxstudio.nyxcore.NyxCore n && n.textures() != null && n.textures().file(key.substring(10) + ".png") != null;
    }

    /** L'objet du jeu sous l'objet custom : le papier pour les objets et ce qui se pose, l'outil, l'arme ou l'armure du niveau choisi. */
    static Material material(Plan p) {
        S v = p.set;
        String name = switch (p.type) {
            case "tool" -> tier(v.pick("tier", TIERS, "iron")) + "_" + v.pick("kind", TOOLS, "pickaxe");
            case "weapon" -> {
                String k = v.pick("kind", WEAPONS, "sword");
                yield k.equals("sword") || k.equals("axe") ? tier(v.pick("tier", TIERS, "iron")) + "_" + k : k;
            }
            case "armor" -> {
                String t = v.pick("tier", ARMOR_TIERS, "iron");
                String piece = Map.of("head", "helmet", "chest", "chestplate", "legs", "leggings", "feet", "boots").get(v.pick("slot", SLOTS, "chest"));
                yield (t.equals("gold") ? "golden" : t) + "_" + piece;
            }
            default -> "paper";
        };
        Material m = Material.matchMaterial(name);
        if (m == null || !m.isItem()) {
            throw new Fail("material");
        }
        return m;
    }

    static String tier(String t) {
        return switch (t) {
            case "wood" -> "wooden";
            case "gold" -> "golden";
            default -> t;
        };
    }

    /** « ruby_chestplate » → « ruby » (nom de l'ensemble d'armure). */
    static String setOf(String id) {
        return id.replaceAll("_(helmet|chestplate|leggings|boots|hat|cap|crown|pants|shoes)$", "");
    }

    /* ---------------------------------------------------------------- textures et modèles envoyés */

    record Png(byte[] bytes, int w, int h) {
    }

    /** Un PNG en data: : décodé, borné, réencodé (seuls les pixels restent). */
    static Png png(String dataUrl) {
        String pre = "data:image/png;base64,";
        if (dataUrl == null || !dataUrl.startsWith(pre) || dataUrl.length() > MAX_PNG * 4 / 3 + 64) {
            throw new Fail("png");
        }
        byte[] raw;
        try {
            raw = Base64.getDecoder().decode(dataUrl.substring(pre.length()));
        } catch (IllegalArgumentException e) {
            throw new Fail("png");
        }
        int[] wh = ItemsPackSupport.pngSize(raw);
        if (wh == null || wh[0] > MAX_SIDE || wh[1] > MAX_SIDE * 8) {
            throw new Fail("png");
        }
        try {
            BufferedImage im = ImageIO.read(new ByteArrayInputStream(raw));
            if (im == null) {
                throw new Fail("png");
            }
            BufferedImage clean = new BufferedImage(im.getWidth(), im.getHeight(), BufferedImage.TYPE_INT_ARGB);
            clean.getGraphics().drawImage(im, 0, 0, null);
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            ImageIO.write(clean, "png", bo);
            return new Png(bo.toByteArray(), im.getWidth(), im.getHeight());
        } catch (IOException | RuntimeException e) {
            if (e instanceof Fail fl) {
                throw fl;
            }
            throw new Fail("png");
        }
    }

    /**
     * La texture d'une case : {key} (déjà dans le pack) ou {png} (nouvelle, écrite sous le nom donné). Les textures d'objet
     * et de bloc sont carrées ; une bande verticale d'images carrées est animée (fichier .mcmeta écrit à côté).
     */
    static Tex texture(ItemsPackSupport.Base page, Format f, ItemsPackSupport.Index idx, JsonObject tex, String slot, String name, String kind) {
        JsonElement e = tex.get(slot);
        if (e == null || !e.isJsonObject()) {
            throw new Fail("texture");
        }
        JsonObject o = e.getAsJsonObject();
        if (o.has("key")) {
            String k = o.get("key").getAsString();
            if (!ItemsPackSupport.KEY.matcher(k).matches() || !idx.tex.containsKey(k) || !page.usable(k)) {
                throw new Fail("texture");
            }
            return new Tex(f.texRef(k), f.jsonRef(k), null, null, 1);
        }
        if (!o.has("png") || !o.get("png").isJsonPrimitive()) {
            throw new Fail("texture");
        }
        Png img = png(o.get("png").getAsString());
        if (img.h() % img.w() != 0 || img.h() / img.w() > 64) {
            throw new Fail("square");
        }
        int frames = img.h() / img.w();
        String[] dst = f.newTex(name, kind);
        return new Tex(dst[1], dst[2], dst[0], img.bytes(), frames);
    }

    /** Range les fichiers des textures nouvelles du plan (et leur .mcmeta), et le modèle JSON s'il y en a un. */
    static void putModel(Plan p, Format f, JsonObject model, String name, String kind) {
        String[] dst = f.newModel(name, kind);
        p.files.put(dst[0], GSON.toJson(model).getBytes(StandardCharsets.UTF_8));
        p.modelRef = dst[1];
    }

    static void putTextures(Plan p) {
        for (Tex t : p.tex.values()) {
            if (t.file() != null) {
                p.files.putIfAbsent(t.file(), t.png());
                if (t.frames() > 1) {
                    p.files.putIfAbsent(t.file() + ".mcmeta", "{\"animation\":{\"frametime\":2}}".getBytes(StandardCharsets.UTF_8));
                }
            }
        }
    }

    private static final Set<String> FACES = Set.of("north", "south", "east", "west", "up", "down");
    private static final Set<String> VIEWS = Set.of("thirdperson_righthand", "thirdperson_lefthand", "firstperson_righthand", "firstperson_lefthand",
            "gui", "head", "ground", "fixed", "on_shelf");

    /**
     * Un modèle Java (Blockbench « Java Block/Item ») reconstruit clé par clé : éléments (bornes de 1.21 : -16 à 32 ;
     * rotations de -45 à 45 par pas de 22,5), faces, textures (variables → clés du pack), affichage. Rien d'autre n'est gardé.
     */
    static JsonObject clean(JsonObject in, Map<String, String> keys) {
        JsonObject out = new JsonObject();
        JsonObject t = new JsonObject();
        JsonObject vin = in.has("textures") && in.get("textures").isJsonObject() ? in.getAsJsonObject("textures") : new JsonObject();
        for (Map.Entry<String, JsonElement> e : vin.entrySet()) {
            String v = e.getKey(), val = e.getValue().isJsonPrimitive() ? e.getValue().getAsString() : "";
            if (keys.containsKey(v)) {
                t.addProperty(v, keys.get(v));
            } else if (val.startsWith("#") && vin.has(val.substring(1))) {
                t.addProperty(v, "#" + val.substring(1).replaceAll("[^A-Za-z0-9_\\-]", ""));
            }
        }
        if (!t.has("particle") && !keys.isEmpty()) {
            t.addProperty("particle", keys.values().iterator().next());
        }
        out.add("textures", t);
        JsonElement els = in.get("elements");
        if (els == null || !els.isJsonArray() || els.getAsJsonArray().isEmpty() || els.getAsJsonArray().size() > 2000) {
            throw new Fail("model");
        }
        JsonArray outEls = new JsonArray();
        for (JsonElement el : els.getAsJsonArray()) {
            if (!el.isJsonObject()) {
                throw new Fail("model");
            }
            JsonObject e = el.getAsJsonObject(), o = new JsonObject();
            o.add("from", vec(e.get("from"), 3, -16, 32));
            o.add("to", vec(e.get("to"), 3, -16, 32));
            if (e.has("rotation") && e.get("rotation").isJsonObject()) {
                JsonObject r = e.getAsJsonObject("rotation"), ro = new JsonObject();
                double a = r.has("angle") ? r.get("angle").getAsDouble() : 0;
                if (!List.of(-45d, -22.5d, 0d, 22.5d, 45d).contains(a)) {
                    throw new Fail("model_angle");
                }
                String axis = r.has("axis") ? r.get("axis").getAsString() : "y";
                if (!List.of("x", "y", "z").contains(axis)) {
                    throw new Fail("model");
                }
                ro.addProperty("angle", a);
                ro.addProperty("axis", axis);
                ro.add("origin", vec(r.get("origin"), 3, -64, 64));
                if (r.has("rescale") && r.get("rescale").isJsonPrimitive() && r.get("rescale").getAsBoolean()) {
                    ro.addProperty("rescale", true);
                }
                o.add("rotation", ro);
            }
            if (e.has("shade") && e.get("shade").isJsonPrimitive() && !e.get("shade").getAsBoolean()) {
                o.addProperty("shade", false);
            }
            if (e.has("light_emission") && e.get("light_emission").isJsonPrimitive()) {
                o.addProperty("light_emission", Math.max(0, Math.min(15, e.get("light_emission").getAsInt())));
            }
            JsonObject faces = new JsonObject();
            JsonObject fin = e.has("faces") && e.get("faces").isJsonObject() ? e.getAsJsonObject("faces") : new JsonObject();
            for (Map.Entry<String, JsonElement> fe : fin.entrySet()) {
                if (!FACES.contains(fe.getKey()) || !fe.getValue().isJsonObject()) {
                    continue;
                }
                JsonObject fi = fe.getValue().getAsJsonObject(), fo = new JsonObject();
                String ref = fi.has("texture") && fi.get("texture").isJsonPrimitive() ? fi.get("texture").getAsString() : "";
                String var = ref.startsWith("#") ? ref.substring(1) : ref;
                if (!t.has(var)) {
                    throw new Fail("model_tex");
                }
                fo.addProperty("texture", "#" + var);
                if (fi.has("uv")) {
                    fo.add("uv", vec(fi.get("uv"), 4, -16, 32));
                }
                if (fi.has("rotation") && fi.get("rotation").isJsonPrimitive()) {
                    int rr = fi.get("rotation").getAsInt();
                    if (rr % 90 != 0) {
                        throw new Fail("model");
                    }
                    fo.addProperty("rotation", ((rr % 360) + 360) % 360);
                }
                if (fi.has("tintindex") && fi.get("tintindex").isJsonPrimitive()) {
                    fo.addProperty("tintindex", fi.get("tintindex").getAsInt());
                }
                if (fi.has("cullface") && fi.get("cullface").isJsonPrimitive() && FACES.contains(fi.get("cullface").getAsString())) {
                    fo.addProperty("cullface", fi.get("cullface").getAsString());
                }
                faces.add(fe.getKey(), fo);
            }
            o.add("faces", faces);
            outEls.add(o);
        }
        out.add("elements", outEls);
        if (in.has("display") && in.get("display").isJsonObject()) {
            JsonObject d = new JsonObject();
            for (Map.Entry<String, JsonElement> e : in.getAsJsonObject("display").entrySet()) {
                if (!VIEWS.contains(e.getKey()) || !e.getValue().isJsonObject()) {
                    continue;
                }
                JsonObject vi = e.getValue().getAsJsonObject(), vo = new JsonObject();
                if (vi.has("rotation")) {
                    vo.add("rotation", vec(vi.get("rotation"), 3, -360, 360));
                }
                if (vi.has("translation")) {
                    vo.add("translation", vec(vi.get("translation"), 3, -80, 80));
                }
                if (vi.has("scale")) {
                    vo.add("scale", vec(vi.get("scale"), 3, -4, 4));
                }
                d.add(e.getKey(), vo);
            }
            out.add("display", d);
        }
        if (in.has("gui_light") && in.get("gui_light").isJsonPrimitive() && List.of("front", "side").contains(in.get("gui_light").getAsString())) {
            out.addProperty("gui_light", in.get("gui_light").getAsString());
        }
        if (in.has("ambientocclusion") && in.get("ambientocclusion").isJsonPrimitive() && !in.get("ambientocclusion").getAsBoolean()) {
            out.addProperty("ambientocclusion", false);
        }
        if (in.has("texture_size")) {
            out.add("texture_size", vec(in.get("texture_size"), 2, 1, 4096));
        }
        return out;
    }

    private static JsonArray vec(JsonElement e, int n, double min, double max) {
        if (e == null || !e.isJsonArray() || e.getAsJsonArray().size() != n) {
            throw new Fail("model");
        }
        JsonArray out = new JsonArray();
        for (JsonElement x : e.getAsJsonArray()) {
            double v;
            try {
                v = x.getAsDouble();
            } catch (RuntimeException ex) {
                throw new Fail("model");
            }
            if (!Double.isFinite(v)) {
                throw new Fail("model");
            }
            if (v < min || v > max) {
                throw new Fail("model_bounds");
            }
            out.add(new JsonPrimitive(v == Math.rint(v) && Math.abs(v) < 1e9 ? (Number) (long) v : (Number) v));
        }
        return out;
    }

    /* ---------------------------------------------------------------- petits outils communs aux formats */

    static String sound(S v) {
        return SOUNDS.get(v.pick("sound", new ArrayList<>(SOUNDS.keySet()), "stone"));
    }

    /** Niveau d'outil au format WOODEN, STONE, IRON… (Oraxen, Nexo) ; null : aucun. */
    static String minTier(S v) {
        String t = v.pick("tier", List.of("none", "wood", "stone", "iron", "diamond", "netherite"), "none");
        return t.equals("none") ? null : tier(t).toUpperCase(Locale.ROOT);
    }

    /** L'objet donné par un minerai : « self », un objet de ce plugin (id complet), ou minecraft:xxx (liste courte). */
    static String drop(ItemsPackSupport.Base page, Plan p) {
        String d = p.set.str("drop", "self");
        if (d.equals("self")) {
            return d;
        }
        if (d.startsWith("minecraft:")) {
            if (!DROPS.contains(d.substring(10))) {
                throw new Fail("setting");
            }
            return d;
        }
        if (!Page.ID.matcher(d).matches() || (!p.dry && !page.exists(d) && !recent(d))) {
            throw new Fail("drop");
        }
        return d;
    }

    /** Objets créés par l'Atelier ces 10 dernières minutes : la gemme d'une famille de minerai, pas encore rechargée par le plugin. */
    private static final Map<String, Long> RECENT = new java.util.concurrent.ConcurrentHashMap<>();

    static boolean recent(String id) {
        Long at = RECENT.get(id);
        return at != null && System.currentTimeMillis() - at < 600_000L;
    }

    static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i + 1 < kv.length; i += 2) {
            if (kv[i + 1] != null) {
                m.put((String) kv[i], kv[i + 1]);
            }
        }
        return m;
    }

    /** Nombre propre pour le YAML (3 au lieu de 3.0). */
    static Object n(double v) {
        return v == Math.rint(v) && Math.abs(v) < 1e9 ? (Object) (int) v : (Object) (Math.round(v * 1000) / 1000.0);
    }

    /** Cases d'une boîte de collision w×h×d (en blocs), centrée sur le meuble : « x,y,z ». */
    static List<String> cells(int w, int h, int d) {
        List<String> out = new ArrayList<>();
        for (int y = 0; y < Math.max(1, h); y++) {
            for (int x = -(w - 1) / 2; x <= w / 2; x++) {
                for (int z = -(d - 1) / 2; z <= d / 2; z++) {
                    out.add(x + "," + y + "," + z);
                }
            }
        }
        return out;
    }

    /** Dégâts et vitesse d'attaque en modificateurs (ajoutés à la base du joueur : dégâts 1, vitesse 4), ou null. */
    static double[] attack(Plan p) {
        if (!p.type.equals("weapon") || !p.set.b("stats") || List.of("bow", "crossbow").contains(p.set.str("kind", "sword"))) {
            return null;
        }
        return new double[] {p.set.num("damage", 0, 2048, 6), p.set.num("speed", .1, 20, 1.6)};
    }

    static int durability(Plan p) {
        return List.of("tool", "weapon", "armor").contains(p.type) ? p.set.i("durability", 1, 100000, 250) : 0;
    }

    /* ======================================================================================== Oraxen */

    /**
     * Oraxen (docs.oraxen.com, fichiers d'exemple d'items/) : {@code pack.generate_model/parent_model/textures} ou
     * {@code pack.model} (relatifs à pack/textures et pack/models, sans espace), blocs en {@code mechanics.noteblock}
     * jusqu'à 1.214, {@code mechanics.block} type FULL ensuite (mêmes clés que les fichiers d'exemple de la 1.220 :
     * custom_variation, model, hardness, drop), meubles DISPLAY_ENTITY (display_entity_properties en 1.214, properties
     * ensuite), armure par composant (textures &lt;ensemble&gt;_armor_layer_1|2, {@code equippable.model: oraxen:<ensemble>}).
     * Pas de génération des minerais ni d'expérience (Oraxen n'en a pas). Rechargement : {@code oraxen reload all}.
     */
    static final class OraxenFormat extends Format {
        OraxenFormat(ItemsPackSupport.Base page) {
            super(page);
        }

        /** 1.215 et après : {@code mechanics.block} unifié ; avant : {@code mechanics.noteblock}. */
        boolean unified() {
            String[] v = version().split("[.\\-]");
            try {
                return v.length > 1 && (Integer.parseInt(v[0]) > 1 || Integer.parseInt(v[1]) >= 215);
            } catch (NumberFormatException e) {
                return true;
            }
        }

        @Override
        Set<String> types() {
            return Set.copyOf(TYPES);
        }

        @Override
        Map<String, Object> caps() {
            // reflet enchanté : composant enchantment_glint_override, absent d'Oraxen 1.214 (vérifié en jeu le 2026-11-07)
            return map("oreGen", false, "oreXp", false, "vanillaDrops", true, "dropMin", false, "blockLight", true, "hitboxMax", 4, "glint", unified());
        }

        @Override
        String yml() {
            return "items/nyxcore.yml";
        }

        @Override
        String full(String id) {
            return id;
        }

        @Override
        String[] newTex(String name, String kind) {
            String rel = NS + "/" + (kind.equals("armor") ? "armor/" : "") + name;
            return new String[] {"pack/textures/" + rel + ".png", rel, rel};
        }

        /**
         * Dans un modèle JSON, Oraxen veut le chemin sans espace (« nyxcore/table ») : avec « minecraft: » devant, il juge la
         * texture invalide et laisse le modèle hors du pack (vu sur Oraxen 1.214 le 2026-11-07 : meuble sans modèle en jeu).
         */
        @Override
        String jsonRef(String key) {
            return key.startsWith("minecraft:") ? key.substring(10) : key;
        }

        @Override
        String[] newModel(String name, String kind) {
            String rel = NS + "/" + name;
            return new String[] {"pack/models/" + rel + ".json", rel, "minecraft:" + rel};
        }

        @Override
        String texRef(String key) {
            return key.startsWith("minecraft:") ? key.substring(10) : key;
        }

        @Override
        String modelRef(String key) {
            return key.startsWith("minecraft:") ? key.substring(10) : key;
        }

        @Override
        String reload() {
            return "oraxen reload all";
        }

        @Override
        Map<String, List<Integer>> armorSets() {
            Map<String, List<Integer>> out = new LinkedHashMap<>();
            for (String k : page.index().tex.keySet()) {
                java.util.regex.Matcher m = java.util.regex.Pattern.compile("/([a-z0-9_]+)_armor_layer_([12])$").matcher(k);
                if (m.find()) {
                    out.computeIfAbsent(m.group(1), x -> new ArrayList<>()).add(Integer.parseInt(m.group(2)));
                }
            }
            return out;
        }

        /** Plus petite variation libre (1 à 775) parmi les blocs FULL / noteblock des fichiers d'Oraxen. */
        int variation() {
            Set<Integer> used = new HashSet<>();
            for (File f : ItemsPackSupport.ymls(new File(folder(), "items"))) {
                YamlConfiguration y = YamlConfiguration.loadConfiguration(f);
                for (String id : y.getKeys(false)) {
                    ConfigurationSection mech = ItemsPackSupport.child(y.getConfigurationSection(id), "mechanics");
                    ConfigurationSection b = mech == null ? null : ItemsPackSupport.child(mech, "noteblock", "block");
                    if (b == null || (b.getName().equalsIgnoreCase("block") && !"FULL".equalsIgnoreCase(b.getString("type", "FULL")))) {
                        continue;
                    }
                    for (String k : List.of("custom_variation", "custom-variation")) {
                        if (b.isInt(k)) {
                            used.add(b.getInt(k));
                        }
                    }
                }
            }
            for (int i = 1; i <= 775; i++) {
                if (!used.contains(i)) {
                    return i;
                }
            }
            throw new Fail("full");
        }

        @Override
        void write(YamlConfiguration y, Plan p) {
            putTextures(p);
            S v = p.set;
            ConfigurationSection s = y.createSection(p.id);
            s.set("itemname", p.name);
            s.set("material", p.material.name());
            if (!p.lore.isEmpty()) {
                s.set("lore", p.lore);
            }
            ConfigurationSection pack = s.createSection("pack");
            if (p.modelRef == null) {
                pack.set("generate_model", true);
                pack.set("parent_model", p.model.equals("handheld") ? "item/handheld" : "item/generated");
                pack.set("textures", List.of(p.tex.get("layer0").ref()));
            } else {
                pack.set("generate_model", false);
                pack.set("model", p.modelRef);
            }
            Map<String, Object> comp = new LinkedHashMap<>();
            if (p.type.equals("item")) {
                int stack = v.i("stack", 1, 99, 64);
                if (stack != 64) {
                    comp.put("max_stack_size", stack);
                }
                if (v.b("glint") && unified()) {
                    comp.put("enchantment_glint_override", true);
                }
            }
            int dura = durability(p);
            if (dura > 0) {
                comp.put("durability", map("value", dura, "damage_block_break", !p.type.equals("armor"), "damage_entity_hit", true));
            }
            if (p.type.equals("armor")) {
                comp.put("equippable", map("slot", v.pick("slot", SLOTS, "chest").toUpperCase(Locale.ROOT), "model", "oraxen:" + p.armorSet));
            }
            if (!comp.isEmpty()) {
                s.createSection("components", comp);
            }
            double[] atk = attack(p);
            if (atk != null) {
                ConfigurationSection am = s.createSection("AttributeModifiers");
                am.createSection("damage", map("attribute", "ATTACK_DAMAGE", "amount", n(atk[0] - 1), "operation", "ADD_NUMBER", "slot", "MAINHAND"));
                am.createSection("speed", map("attribute", "ATTACK_SPEED", "amount", n(atk[1] - 4), "operation", "ADD_NUMBER", "slot", "MAINHAND"));
            }
            if (p.type.equals("block") || p.type.equals("ore")) {
                boolean ore = p.type.equals("ore");
                ConfigurationSection b = s.createSection("mechanics").createSection(unified() ? "block" : "noteblock");
                if (unified()) {
                    b.set("type", "FULL");
                }
                b.set("custom_variation", variation());
                b.set("model", p.modelRef); // le modèle du cube, comme le bloc d'exemple « caveblock » d'Oraxen
                b.set("hardness", n(v.num("hardness", 0, 50, 3)));
                int light = v.i("light", 0, 15, 0);
                if (light > 0) {
                    b.set("light", light);
                }
                String snd = sound(v);
                b.createSection("block_sounds", map("break_sound", snd + ".break", "place_sound", snd + ".place", "hit_sound", snd + ".hit",
                        "step_sound", snd + ".step", "fall_sound", snd + ".fall"));
                ConfigurationSection d = b.createSection("drop");
                d.set("silktouch", ore);
                if (ore) {
                    d.set("fortune", v.b("fortune"));
                }
                String min = minTier(v);
                if (min != null) {
                    d.set("minimal_type", min);
                }
                String tool = v.pick("tool", List.of("pickaxe", "axe", "shovel", "hoe", "any"), "pickaxe");
                if (!tool.equals("any")) {
                    d.set("best_tools", List.of(tool.toUpperCase(Locale.ROOT)));
                }
                String what = ore ? drop(page, p) : "self";
                int max = ore ? v.i("max", 1, 64, 1) : 1;
                Map<String, Object> loot = what.equals("self") ? map("oraxen_item", p.id) : what.startsWith("minecraft:")
                        ? map("minecraft_type", what.substring(10).toUpperCase(Locale.ROOT)) : map("oraxen_item", what);
                loot.put("probability", 1.0);
                if (max > 1) {
                    loot.put("max_amount", max);
                }
                d.set("loots", List.of(loot));
            }
            if (p.type.equals("furniture")) {
                ConfigurationSection fu = s.createSection("mechanics").createSection("furniture");
                fu.set("type", "DISPLAY_ENTITY");
                int w = v.i("w", 0, 4, 1), h = v.i("h", 0, 4, 1), d = v.i("d", 0, 4, 1);
                if (v.b("solid") && w > 0 && h > 0 && d > 0) {
                    List<Map<String, Object>> bar = new ArrayList<>();
                    for (String cell : cells(w, h, d)) {
                        String[] xyz = cell.split(",");
                        bar.add(map("x", Integer.parseInt(xyz[0]), "y", Integer.parseInt(xyz[1]), "z", Integer.parseInt(xyz[2])));
                    }
                    fu.set("barriers", bar);
                } else {
                    fu.set("hitboxes", List.of("0,0,0 " + n(Math.max(1, Math.max(w, d))) + "," + n(Math.max(1, h))));
                }
                if (v.b("seat")) {
                    fu.set("seats", List.of("0,-1.2,0")); // valeur des chaises d'exemple d'Oraxen (DISPLAY_ENTITY)
                }
                int light = v.i("light", 0, 15, 0);
                if (light > 0) {
                    fu.set("lights", List.of("0,0,0 " + light));
                }
                fu.set("rotatable", v.b("rotate"));
                fu.createSection("limited_placing", map("floor", v.b("floor"), "wall", v.b("wall"), "roof", v.b("ceiling")));
                double sc = v.num("scale", .1, 4, 1);
                Map<String, Object> props = map("display_transform", "NONE");
                if (sc != 1) {
                    props.put("scale", map("x", n(sc), "y", n(sc), "z", n(sc)));
                }
                fu.createSection(unified() ? "properties" : "display_entity_properties", props);
                fu.createSection("drop", map("silktouch", false, "loots", List.of(map("oraxen_item", p.id, "probability", 1.0))));
            }
        }
    }

    /* ======================================================================================== Nexo */

    /**
     * Nexo (docs.nexomc.com, fichiers d'exemple nexo_defaults/) : clés de section avec majuscule ({@code Pack},
     * {@code Mechanics}, {@code Components}, {@code CustomArmor}), fichiers sous pack/assets/&lt;espace&gt;/, références
     * {@code espace:chemin}. Blocs en {@code Mechanics.custom_block} type NOTEBLOCK (variation attribuée par Nexo),
     * meubles {@code Mechanics.furniture} (hitbox.barriers, seats, lights, limited_placing, properties), armure par
     * {@code CustomArmor} {id, layer1|layer2}. Pas d'expérience ni de génération des minerais dans Nexo seul.
     * Rechargement : {@code nexo reload} (sans argument : objets, recettes et pack).
     */
    static final class NexoFormat extends Format {
        NexoFormat(ItemsPackSupport.Base page) {
            super(page);
        }

        @Override
        Set<String> types() {
            return Set.copyOf(TYPES);
        }

        @Override
        Map<String, Object> caps() {
            return map("oreGen", false, "oreXp", false, "vanillaDrops", true, "dropMin", true, "blockLight", false, "hitboxMax", 4, "glint", true);
        }

        @Override
        String yml() {
            return "items/nyxcore.yml";
        }

        @Override
        String full(String id) {
            return id;
        }

        @Override
        String[] newTex(String name, String kind) {
            String rel = (kind.equals("block") ? "block/" : kind.equals("armor") ? "armor/" : "item/") + name;
            return new String[] {"pack/assets/" + NS + "/textures/" + rel + ".png", NS + ":" + rel, NS + ":" + rel};
        }

        @Override
        String[] newModel(String name, String kind) {
            String rel = (kind.equals("block") ? "block/" : "item/") + name;
            return new String[] {"pack/assets/" + NS + "/models/" + rel + ".json", NS + ":" + rel, NS + ":" + rel};
        }

        @Override
        String texRef(String key) {
            return key;
        }

        @Override
        String modelRef(String key) {
            return key;
        }

        @Override
        String reload() {
            return "nexo reload";
        }

        @Override
        Map<String, List<Integer>> armorSets() {
            Map<String, List<Integer>> out = new LinkedHashMap<>();
            for (File f : ItemsPackSupport.ymls(new File(folder(), "items"))) {
                YamlConfiguration y = YamlConfiguration.loadConfiguration(f);
                for (String id : y.getKeys(false)) {
                    ConfigurationSection a = ItemsPackSupport.child(y.getConfigurationSection(id), "CustomArmor");
                    if (a != null && a.isString("id")) {
                        List<Integer> l = out.computeIfAbsent(a.getString("id"), x -> new ArrayList<>());
                        if (a.isString("layer1")) {
                            l.add(1);
                        }
                        if (a.isString("layer2")) {
                            l.add(2);
                        }
                    }
                }
            }
            return out;
        }

        @Override
        void write(YamlConfiguration y, Plan p) {
            putTextures(p);
            S v = p.set;
            ConfigurationSection s = y.createSection(p.id);
            s.set("itemname", p.name);
            s.set("material", p.material.name());
            if (!p.lore.isEmpty()) {
                s.set("lore", p.lore);
            }
            ConfigurationSection pack = s.createSection("Pack");
            if (p.modelRef == null) {
                pack.set("parent_model", p.model.equals("handheld") ? "item/handheld" : "item/generated");
                pack.set("texture", p.tex.get("layer0").ref());
            } else {
                pack.set("model", p.modelRef);
            }
            Map<String, Object> comp = new LinkedHashMap<>();
            if (p.type.equals("item")) {
                int stack = v.i("stack", 1, 99, 64);
                if (stack != 64) {
                    comp.put("max_stack_size", stack);
                }
                if (v.b("glint")) {
                    comp.put("enchantment_glint_override", true);
                }
            }
            int dura = durability(p);
            if (dura > 0) {
                comp.put("max_damage", dura);
            }
            if (p.type.equals("armor")) {
                comp.put("equippable", map("slot", v.pick("slot", SLOTS, "chest").toUpperCase(Locale.ROOT)));
                Map<String, Object> ca = map("id", p.armorSet);
                if (p.worn != null) {
                    ca.put(p.worn.file().endsWith("_layer_2.png") ? "layer2" : "layer1", p.worn.ref());
                }
                s.createSection("CustomArmor", ca);
            }
            if (!comp.isEmpty()) {
                s.createSection("Components", comp);
            }
            double[] atk = attack(p);
            if (atk != null) {
                s.set("AttributeModifiers", List.of(
                        map("attribute", "ATTACK_DAMAGE", "amount", n(atk[0] - 1), "operation", "ADD_NUMBER", "slot", "MAINHAND"),
                        map("attribute", "ATTACK_SPEED", "amount", n(atk[1] - 4), "operation", "ADD_NUMBER", "slot", "MAINHAND")));
            }
            String snd = sound(v);
            if (p.type.equals("block") || p.type.equals("ore")) {
                boolean ore = p.type.equals("ore");
                ConfigurationSection b = s.createSection("Mechanics").createSection("custom_block");
                b.set("type", "NOTEBLOCK");
                b.set("model", p.id);
                b.set("hardness", n(v.num("hardness", 0, 50, 3)));
                b.createSection("block_sounds", map("place_sound", snd + ".place", "break_sound", snd + ".break", "hit_sound", snd + ".hit",
                        "step_sound", snd + ".step", "fall_sound", snd + ".fall"));
                ConfigurationSection d = b.createSection("drop");
                d.set("silktouch", ore);
                if (ore) {
                    d.set("fortune", v.b("fortune"));
                }
                String min = minTier(v);
                if (min != null) {
                    d.set("minimal_type", min);
                }
                String tool = v.pick("tool", List.of("pickaxe", "axe", "shovel", "hoe", "any"), "pickaxe");
                if (!tool.equals("any")) {
                    d.set("best_tool", tool.toUpperCase(Locale.ROOT));
                }
                if (ore) {
                    String what = drop(page, p);
                    int lo = v.i("min", 1, 64, 1), hi = Math.max(lo, v.i("max", 1, 64, 1));
                    Map<String, Object> loot = what.equals("self") ? map("nexo_item", p.id) : what.startsWith("minecraft:")
                            ? map("minecraft_type", what.substring(10).toUpperCase(Locale.ROOT)) : map("nexo_item", what);
                    loot.put("amount", lo == hi ? (Object) lo : lo + ".." + hi);
                    loot.put("probability", 1.0);
                    d.set("loots", List.of(loot));
                }
            }
            if (p.type.equals("furniture")) {
                ConfigurationSection fu = s.createSection("Mechanics").createSection("furniture");
                fu.createSection("limited_placing", map("roof", v.b("ceiling"), "floor", v.b("floor"), "wall", v.b("wall")));
                fu.set("rotatable", v.b("rotate"));
                fu.createSection("block_sounds", map("place_sound", snd + ".place", "break_sound", snd + ".break"));
                int w = v.i("w", 0, 4, 1), h = v.i("h", 0, 4, 1), d = v.i("d", 0, 4, 1);
                if (v.b("solid") && w > 0 && h > 0 && d > 0) {
                    fu.createSection("hitbox").set("barriers", cells(w, h, d));
                } else {
                    fu.createSection("hitbox").set("interactions", List.of("0,0,0 " + n(Math.max(1, Math.max(w, d))) + "," + n(Math.max(1, h))));
                }
                if (v.b("seat")) {
                    fu.set("seats", List.of("0,0,0")); // comme les chaises d'exemple de Nexo
                }
                int light = v.i("light", 0, 15, 0);
                if (light > 0) {
                    fu.createSection("lights").set("light", "0,0,0 " + light);
                }
                double sc = v.num("scale", .1, 4, 1);
                if (sc != 1) {
                    fu.createSection("properties").set("scale", n(sc) + "," + n(sc) + "," + n(sc));
                }
            }
        }
    }

    /* ======================================================================================== ItemsAdder */

    /**
     * ItemsAdder 4.x (wiki.itemsadder.com, schéma de l'extension VS Code officielle) : contents/nyxcore/configs/nyxcore.yml
     * ({@code info.namespace: nyxcore}), textures et modèles sous contents/nyxcore/resourcepack/assets/nyxcore/,
     * {@code graphics} (1.21.4+), {@code behaviours.block} (REAL_NOTE) et {@code loots.blocks} pour les minerais,
     * {@code worlds_populators} pour leur génération, {@code behaviours.furniture} (item_display) et {@code furniture_sit},
     * armure par {@code equipments} + {@code equipment.id}. Rechargement : {@code iazip} (relit les configs et refait le pack).
     */
    static final class IaFormat extends Format {
        IaFormat(ItemsPackSupport.Base page) {
            super(page);
        }

        @Override
        Set<String> types() {
            return Set.copyOf(TYPES);
        }

        @Override
        Map<String, Object> caps() {
            return map("oreGen", true, "oreXp", true, "vanillaDrops", true, "dropMin", true, "blockLight", true, "hitboxMax", 3, "glint", true);
        }

        @Override
        String yml() {
            return "contents/" + NS + "/configs/nyxcore.yml";
        }

        @Override
        String full(String id) {
            return NS + ":" + id;
        }

        private static final String ASSETS = "contents/" + NS + "/resourcepack/assets/" + NS + "/";

        @Override
        String[] newTex(String name, String kind) {
            String rel = (kind.equals("block") ? "block/" : kind.equals("armor") ? "armor/" : "item/") + name;
            return new String[] {ASSETS + "textures/" + rel + ".png", rel, NS + ":" + rel};
        }

        @Override
        String[] newModel(String name, String kind) {
            String rel = (kind.equals("block") ? "block/" : "item/") + name;
            return new String[] {ASSETS + "models/" + rel + ".json", rel, NS + ":" + rel};
        }

        @Override
        String texRef(String key) {
            return key.startsWith(NS + ":") ? key.substring(NS.length() + 1) : key;
        }

        @Override
        String modelRef(String key) {
            return key.startsWith(NS + ":") ? key.substring(NS.length() + 1) : key;
        }

        @Override
        String reload() {
            return "iazip";
        }

        @Override
        Map<String, List<Integer>> armorSets() {
            Map<String, List<Integer>> out = new LinkedHashMap<>();
            File[] dirs = new File(folder(), "contents").listFiles(File::isDirectory);
            for (File dir : dirs == null ? new File[0] : dirs) {
                for (File f : ItemsPackSupport.ymls(new File(dir, "configs"))) {
                    YamlConfiguration y = YamlConfiguration.loadConfiguration(f);
                    ConfigurationSection eq = y.getConfigurationSection("equipments");
                    String ns = y.getString("info.namespace", "");
                    if (eq == null || !ns.equals(NS)) {
                        continue;
                    }
                    for (String id : eq.getKeys(false)) {
                        List<Integer> l = out.computeIfAbsent(id, x -> new ArrayList<>());
                        if (eq.isString(id + ".layer_1")) {
                            l.add(1);
                        }
                        if (eq.isString(id + ".layer_2")) {
                            l.add(2);
                        }
                    }
                }
            }
            return out;
        }

        /** Outils trop faibles pour un niveau (liste noire d'ItemsAdder : sous-chaînes du matériau). */
        static List<String> weaker(String tool, String tierName) {
            List<String> order = List.of("wood", "stone", "iron", "diamond", "netherite");
            int need = order.indexOf(tierName);
            List<String> out = new ArrayList<>();
            for (String t : List.of("wood", "gold", "stone", "iron", "diamond", "netherite")) {
                int lvl = t.equals("gold") ? 0 : order.indexOf(t);
                if (lvl < need) {
                    out.add((tier(t) + "_" + tool).toUpperCase(Locale.ROOT));
                }
            }
            return out;
        }

        @Override
        void write(YamlConfiguration y, Plan p) {
            putTextures(p);
            S v = p.set;
            if (!y.isString("info.namespace")) {
                y.set("info.namespace", NS);
            }
            ConfigurationSection s = y.createSection("items." + p.id);
            s.set("name", p.name);
            if (!p.lore.isEmpty()) {
                s.set("lore", p.lore);
            }
            if (!p.placed()) {
                s.set("material", p.material.name());
            }
            ConfigurationSection g = s.createSection("graphics");
            if (p.modelRef == null) {
                g.set("texture", p.tex.get("layer0").ref());
            } else {
                g.set("model", p.modelRef);
            }
            if (p.type.equals("item")) {
                int stack = v.i("stack", 1, 99, 64);
                if (stack != 64) {
                    s.set("max_stack_size", stack);
                }
                if (v.b("glint")) {
                    s.set("glint", true);
                }
            }
            int dura = durability(p);
            if (dura > 0) {
                s.createSection("durability").set("max_durability", dura);
            }
            double[] atk = attack(p);
            if (atk != null) { // ItemsAdder : valeurs affichées (comme ses objets d'exemple), pas des écarts à la base du joueur
                s.createSection("attribute_modifiers").createSection("mainhand", map("attack_damage", n(atk[0]), "attack_speed", n(atk[1])));
            }
            if (p.type.equals("armor")) {
                s.createSection("equipment").set("id", NS + ":" + p.armorSet);
                ConfigurationSection eq = y.getConfigurationSection("equipments." + p.armorSet);
                if (eq == null) {
                    eq = y.createSection("equipments." + p.armorSet);
                    eq.set("type", "armor");
                }
                if (p.worn != null) {
                    eq.set(p.worn.file().endsWith("_layer_2.png") ? "layer_2" : "layer_1", p.worn.ref());
                }
            }
            String snd = sound(v);
            if (p.type.equals("block") || p.type.equals("ore")) {
                boolean ore = p.type.equals("ore");
                ConfigurationSection b = s.createSection("behaviours.block");
                b.createSection("placed_model").set("type", "REAL_NOTE");
                b.set("hardness", n(v.num("hardness", 0, 50, 3)));
                int light = v.i("light", 0, 15, 0);
                if (light > 0) {
                    b.set("light_level", light);
                }
                b.set("drop_when_mined", !ore);
                if (ore) {
                    b.set("drop_on_silk_touch", true);
                }
                String tool = v.pick("tool", List.of("pickaxe", "axe", "shovel", "hoe", "any"), "pickaxe");
                if (!tool.equals("any")) {
                    b.set("break_tools_whitelist", List.of(tool.toUpperCase(Locale.ROOT)));
                    String t = v.pick("tier", List.of("none", "wood", "stone", "iron", "diamond", "netherite"), "none");
                    if (!t.equals("none") && !t.equals("wood")) {
                        b.set("break_tools_blacklist", weaker(tool, t));
                    }
                }
                ConfigurationSection so = b.createSection("sound");
                for (String k : List.of("break", "place", "hit", "step", "fall")) {
                    so.createSection(k).set("name", "minecraft:" + snd + "." + k);
                }
                if (ore) {
                    String what = drop(page, p);
                    String item = what.equals("self") ? p.full : what.startsWith("minecraft:") ? what.substring(10).toUpperCase(Locale.ROOT) : what;
                    int lo = v.i("min", 1, 64, 1), hi = Math.max(lo, v.i("max", 1, 64, 1));
                    ConfigurationSection l = y.createSection("loots.blocks." + p.id);
                    l.set("type", p.full);
                    l.createSection("items.drop", map("item", item, "min_amount", lo, "max_amount", hi, "chance", 100, "ignore_fortune", !v.b("fortune")));
                    int xlo = v.i("xpMin", 0, 100, 0), xhi = Math.max(xlo, v.i("xpMax", 0, 100, 0));
                    if (xhi > 0) {
                        l.createSection("exp.xp", map("min_amount", xlo, "max_amount", xhi, "chance", 100));
                    }
                    if (v.b("gen")) {
                        List<String> worlds = new ArrayList<>();
                        for (String w : v.str("worlds", "world").split("[,\\s]+")) {
                            if (!w.isBlank()) {
                                worlds.add(Page.id(w));
                            }
                        }
                        if (worlds.isEmpty() || worlds.size() > 16) {
                            throw new Fail("setting");
                        }
                        int ylo = v.i("minY", -64, 319, -48), yhi = Math.max(ylo + 1, v.i("maxY", -64, 320, 32));
                        y.createSection("worlds_populators." + p.id, map("block", p.full, "worlds", worlds,
                                "replaceable_blocks", List.of("STONE", "DEEPSLATE", "ANDESITE", "GRANITE", "DIORITE", "TUFF"),
                                "chunk_chance", 100, "min_height", ylo, "max_height", yhi, "vein_blocks", v.i("size", 1, 32, 5), "chunk_veins", v.i("veins", 1, 64, 6)));
                    }
                }
            }
            if (p.type.equals("furniture")) {
                ConfigurationSection fu = s.createSection("behaviours.furniture");
                fu.set("entity", "item_display");
                int w = v.i("w", 0, 3, 1), h = v.i("h", 0, 3, 1), d = v.i("d", 0, 3, 1);
                fu.set("solid", v.b("solid") && w > 0 && h > 0 && d > 0);
                fu.createSection("hitbox", map("length", Math.max(1, d), "width", Math.max(1, w), "height", Math.max(1, h)));
                fu.set("fixed_rotation", !v.b("rotate"));
                int light = v.i("light", 0, 15, 0);
                if (light > 0) {
                    fu.set("light_level", light);
                }
                fu.createSection("placeable_on", map("floor", v.b("floor"), "walls", v.b("wall"), "ceiling", v.b("ceiling")));
                Map<String, Object> dt = map("transform", "NONE");
                double sc = v.num("scale", .1, 4, 1);
                if (sc != 1) {
                    dt.put("scale", map("x", n(sc), "y", n(sc), "z", n(sc)));
                }
                fu.createSection("display_transformation", dt);
                fu.createSection("sound", map("place", map("name", "minecraft:" + snd + ".place"), "break", map("name", "minecraft:" + snd + ".break")));
                if (v.b("seat")) {
                    s.createSection("behaviours.furniture_sit").set("sit_height", 0.5);
                }
            }
        }
    }
}
