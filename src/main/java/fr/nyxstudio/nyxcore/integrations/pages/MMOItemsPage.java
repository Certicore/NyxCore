package fr.nyxstudio.nyxcore.integrations.pages;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import fr.nyxstudio.nyxcore.integrations.ItemRefs;
import fr.nyxstudio.nyxcore.integrations.MMOItemsBridge;
import fr.nyxstudio.nyxcore.integrations.Page;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import net.Indyuce.mmoitems.MMOItems;
import net.Indyuce.mmoitems.api.ConfigFile;
import net.Indyuce.mmoitems.api.ItemTier;
import net.Indyuce.mmoitems.api.Type;
import net.Indyuce.mmoitems.stat.type.BooleanStat;
import net.Indyuce.mmoitems.stat.type.DoubleStat;
import net.Indyuce.mmoitems.stat.type.ItemStat;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.serializer.legacy.LegacyComponentSerializer;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;

/**
 * Page MMOItems (1.4, demandée par un acheteur) : les objets du plugin, rangés par type, à donner, créer, copier, modifier et
 * supprimer depuis le panneau. On écrit dans ses fichiers {@code item/<type>.yml} comme le fait son éditeur en jeu, puis on lui
 * demande de relire l'objet. Ce que le panneau ne montre pas (capacités, pierres, effets…) n'est jamais touché.
 * <pre>
 * GET  items                       tous les objets, les types et les raretés
 * GET  item/&lt;type&gt;/&lt;id&gt;            un objet : ses réglages, ses statistiques et l'aperçu de son infobulle
 * POST save/&lt;type&gt;/&lt;id&gt;            {name, material, tier, lore, stats: {chemin: nombre | vrai/faux | null}}
 * POST create                      {type, id, name, material}     droit items.create en plus
 * POST clone/&lt;type&gt;/&lt;id&gt;           {id}
 * POST give/&lt;type&gt;/&lt;id&gt;            {player, amount}
 * POST delete/&lt;type&gt;/&lt;id&gt;
 * </pre>
 */
public final class MMOItemsPage implements Page {

    /** Réglés à part dans la page (ou par MMOItems lui-même), pas comme des statistiques. */
    private static final List<String> NOT_STATS = List.of("revision-id", "name", "material", "tier", "lore");

    private static final LegacyComponentSerializer LEGACY = LegacyComponentSerializer.builder().character('&').hexColors().build();

    private final ItemRefs refs;
    private final MMOItemsBridge bridge;

    public MMOItemsPage(ItemRefs refs, MMOItemsBridge bridge) {
        this.refs = refs;
        this.bridge = bridge;
        MMOItems.plugin.getTypes().getAll(); // une version trop différente échoue ici, pas au premier clic
    }

    @Override
    public Object handle(Call c) throws Exception {
        if (!c.post()) {
            if (c.is("items")) {
                return all();
            }
            if (c.is("item", "*", "*")) {
                return json(entry(c));
            }
            throw new Fail(404, "route");
        }
        if (c.is("create")) {
            Type t = type(c.str("type"));
            String id = newId(t, c.str("id"));
            String name = Page.text(c.str("name", "").strip(), 100);
            Material mat = material(c.str("material"));
            ConfigFile f = t.getConfigFile();
            f.getConfig().set(id + ".base.material", mat.name());
            if (!name.isEmpty()) {
                f.getConfig().set(id + ".base.name", name);
            }
            write(f, t, id);
            c.audit("created MMOItems item", t.getId() + " " + id);
            return json(entry(t.getId(), id));
        }
        if (c.path().size() != 3) {
            throw new Fail(404, "route");
        }
        MMOItemsBridge.Entry e = entry(c);
        switch (c.at(0)) {
            case "save" -> save(c, e);
            case "clone" -> {
                String id = newId(e.type(), c.str("id"));
                ConfigFile f = e.type().getConfigFile();
                ConfigurationSection from = f.getConfig().getConfigurationSection(e.key());
                if (from == null) {
                    throw new Fail("missing");
                }
                copy(from, f.getConfig().createSection(id));
                write(f, e.type(), id);
                c.audit("cloned MMOItems item", label(e) + " as " + id);
                return json(entry(e.type().getId(), id));
            }
            case "give" -> {
                Player p = Bukkit.getPlayerExact(Page.playerName(c.str("player")));
                if (p == null) {
                    throw new Fail("offline");
                }
                int amount = (int) Page.num(c.str("amount", "1"), 1, 64);
                // un exemplaire à la fois : les statistiques au hasard sont tirées pour chacun, comme avec /mi give
                for (int left = amount; left > 0; ) {
                    ItemStack it = bridge.create(e.type().getId() + "." + e.id(), 1);
                    if (it == null) {
                        throw new Fail("item");
                    }
                    int n = it.getMaxStackSize() > 1 ? Math.min(left, it.getMaxStackSize()) : 1;
                    it.setAmount(n);
                    p.getInventory().addItem(it).values().forEach(rest -> p.getWorld().dropItemNaturally(p.getLocation(), rest));
                    left -= n;
                }
                c.audit("gave " + amount + " mmoitems:" + label(e).replace(' ', '.') + " to", p.getName());
                return null;
            }
            case "delete" -> {
                MMOItems.plugin.getTemplates().deleteTemplate(e.type(), e.id());
                // selon la version, MMOItems ne retire l'objet que sous son nom normalisé
                ConfigFile f = e.type().getConfigFile();
                if (f.getConfig().contains(e.key())) {
                    f.getConfig().set(e.key(), null);
                    f.save();
                }
                bridge.refresh();
                c.audit("deleted MMOItems item", label(e));
                return null;
            }
            default -> throw new Fail(404, "route");
        }
        return json(entry(e.type().getId(), e.id()));
    }

    /* ---------- lecture ---------- */

    private Map<String, Object> all() {
        List<Map<String, Object>> items = new ArrayList<>();
        Map<String, Integer> count = new LinkedHashMap<>();
        for (MMOItemsBridge.Entry e : bridge.entries()) {
            items.add(brief(e));
            count.merge(e.type().getId(), 1, Integer::sum);
        }
        List<Map<String, Object>> types = new ArrayList<>();
        for (Type t : MMOItems.plugin.getTypes().getAll()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", t.getId());
            m.put("name", Page.plain(t.getName()));
            ItemStack icon = t.getItem();
            m.put("icon", icon == null || icon.getType().isAir() ? "paper" : icon.getType().getKey().getKey());
            m.put("count", count.getOrDefault(t.getId(), 0));
            types.add(m);
        }
        types.sort(Comparator.comparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        List<Map<String, Object>> tiers = new ArrayList<>();
        for (ItemTier t : MMOItems.plugin.getTiers().getAll()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", t.getId());
            m.put("name", Page.plain(t.getName()));
            m.put("raw", t.getName() == null ? "" : t.getName().replace('§', '&')); // le panneau en tire la couleur
            tiers.add(m);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", items);
        out.put("types", types);
        out.put("tiers", tiers);
        return out;
    }

    private static Map<String, Object> brief(MMOItemsBridge.Entry e) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", e.type().getId());
        m.put("id", e.id());
        String plain = Page.plain(e.name());
        m.put("name", plain.isEmpty() ? e.id() : plain);
        m.put("material", e.material().getKey().getKey());
        m.put("tier", e.tier() == null ? null : MMOItemsBridge.norm(e.tier()));
        return m;
    }

    private Map<String, Object> json(MMOItemsBridge.Entry e) {
        ConfigurationSection base = e.type().getConfigFile().getConfig().getConfigurationSection(e.key() + ".base");
        if (base == null) {
            throw new Fail("missing");
        }
        Map<String, Object> m = brief(e);
        m.put("raw", e.name().replace('§', '&'));
        m.put("lore", e.lore().stream().map(l -> l.replace('§', '&')).toList());
        List<Map<String, Object>> stats = new ArrayList<>();
        int hidden = 0;
        List<String> known = new ArrayList<>(NOT_STATS);
        for (ItemStat<?, ?> s : e.type().getAvailableStats()) {
            String kind = kind(s);
            if (kind == null || known.contains(s.getPath())) {
                continue;
            }
            known.add(s.getPath());
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("path", s.getPath());
            row.put("name", s.getName());
            row.put("kind", kind);
            Material icon = s.getDisplayMaterial();
            row.put("icon", icon == null || !icon.isItem() ? "paper" : icon.getKey().getKey());
            Object v = base.get(s.getPath());
            if (v instanceof ConfigurationSection f) { // valeur au hasard : {base, scale, spread, max-spread}
                row.put("value", f.getDouble("base"));
                row.put("random", f.getDouble("spread", 0) != 0 || f.getDouble("scale", 0) != 0);
            } else if (kind.equals("bool")) {
                row.put("value", v == null ? null : base.getBoolean(s.getPath()));
            } else if (v instanceof Number n) {
                row.put("value", n.doubleValue());
            } else if (v != null) {
                try { // « 5 » ou « 5..8 » écrits en texte
                    row.put("value", Double.parseDouble(String.valueOf(v)));
                } catch (NumberFormatException x) {
                    row.put("value", null);
                    row.put("text", String.valueOf(v));
                }
            } else {
                row.put("value", null);
            }
            stats.add(row);
        }
        for (String k : base.getKeys(false)) {
            if (!known.contains(k)) {
                hidden++;
            }
        }
        m.put("stats", stats);
        m.put("hidden", hidden); // réglages de MMOItems que cette page ne montre pas
        try {
            ItemStack made = bridge.create(e.type().getId() + "." + e.id(), 1);
            m.put("preview", refs.describe(made));
            m.put("tip", tip(made));
        } catch (RuntimeException | LinkageError x) {
            m.put("preview", null); // un objet mal écrit dans le fichier : la page le montre quand même
        }
        return m;
    }

    /** L'infobulle telle que la voit un joueur : nom et lignes avec leurs couleurs ({@code &6}, {@code &#ffaa00}). */
    private static Map<String, Object> tip(ItemStack it) {
        if (it == null || !it.hasItemMeta()) {
            return null;
        }
        ItemMeta meta = it.getItemMeta();
        List<String> lore = new ArrayList<>();
        if (meta.lore() != null) {
            for (Component l : meta.lore()) {
                lore.add(LEGACY.serialize(l));
            }
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", meta.displayName() != null ? LEGACY.serialize(meta.displayName()) : meta.hasItemName() ? LEGACY.serialize(meta.itemName()) : "");
        m.put("lore", lore);
        return m;
    }

    private static String kind(ItemStat<?, ?> s) {
        return s instanceof DoubleStat ? "number" : s instanceof BooleanStat ? "bool" : null;
    }

    /* ---------- écriture ---------- */

    private void save(Call c, MMOItemsBridge.Entry e) {
        ConfigFile f = e.type().getConfigFile();
        ConfigurationSection base = f.getConfig().getConfigurationSection(e.key() + ".base");
        if (base == null) {
            throw new Fail("missing");
        }
        JsonObject body = c.body();
        List<String> done = new ArrayList<>();
        if (body.has("name")) {
            String n = Page.text(c.str("name", "").strip(), 100);
            base.set("name", n.isEmpty() ? null : n);
            done.add("name");
        }
        if (body.has("material")) {
            base.set("material", material(c.str("material")).name());
            done.add("material");
        }
        if (body.has("tier")) {
            String t = c.str("tier", "");
            if (!t.isEmpty() && !MMOItems.plugin.getTiers().has(MMOItemsBridge.norm(t))) {
                throw new Fail("tier");
            }
            base.set("tier", t.isEmpty() ? null : MMOItemsBridge.norm(t));
            done.add("tier");
        }
        if (body.has("lore")) {
            List<String> lore = c.list("lore");
            if (lore.size() > 40) {
                throw new Fail("text");
            }
            lore.forEach(l -> Page.text(l, 200));
            base.set("lore", lore.isEmpty() ? null : lore);
            done.add("lore");
        }
        for (Map.Entry<String, JsonElement> st : c.obj("stats").entrySet()) {
            ItemStat<?, ?> stat = null;
            for (ItemStat<?, ?> s : e.type().getAvailableStats()) {
                if (s.getPath().equals(st.getKey()) && kind(s) != null && !NOT_STATS.contains(s.getPath())) {
                    stat = s;
                }
            }
            if (stat == null) {
                throw new Fail("stat");
            }
            String path = stat.getPath();
            JsonElement v = st.getValue();
            if (v.isJsonNull()) {
                base.set(path, null);
            } else if (kind(stat).equals("bool")) {
                base.set(path, v.getAsBoolean() ? Boolean.TRUE : null);
            } else {
                double d = Page.num(v.getAsString(), -1_000_000, 1_000_000);
                // une valeur au hasard garde son écart : seule sa base change
                base.set(base.isConfigurationSection(path) ? path + ".base" : path, d);
            }
            done.add(path);
        }
        if (done.isEmpty()) {
            return;
        }
        write(f, e.type(), e.key());
        c.audit("edited " + String.join(", ", done.size() > 5 ? done.subList(0, 5) : done) + (done.size() > 5 ? "…" : "") + " of MMOItems item", label(e));
    }

    /** {@code key} : le nom exact dans le fichier ({@code my-sword}), celui que MMOItems cherche en relisant l'objet. */
    private void write(ConfigFile f, Type t, String key) {
        f.save();
        try {
            if (MMOItems.plugin.getTemplates().requestTemplateUpdate(t, key) == null) {
                throw new Fail("update"); // écrit, mais MMOItems n'a pas su relire l'objet (il le dit dans la console)
            }
        } catch (RuntimeException x) {
            throw new Fail("update");
        } finally {
            bridge.refresh();
        }
    }

    private static void copy(ConfigurationSection from, ConfigurationSection to) {
        for (String k : from.getKeys(false)) {
            if (from.isConfigurationSection(k)) {
                copy(from.getConfigurationSection(k), to.createSection(k));
            } else {
                to.set(k, from.get(k));
            }
        }
    }

    private static Type type(String s) {
        Type t = s == null ? null : MMOItems.plugin.getTypes().get(s.toUpperCase(Locale.ROOT));
        if (t == null) {
            throw new Fail("type");
        }
        return t;
    }

    /** Un nouveau nom d'objet : lettres, chiffres et tirets bas, encore libre dans ce type. */
    private static String newId(Type t, String s) {
        String id = s == null ? "" : MMOItemsBridge.norm(s.strip());
        if (!id.matches("[A-Z0-9_]{1,48}")) {
            throw new Fail("name");
        }
        for (String k : t.getConfigFile().getConfig().getKeys(false)) {
            if (MMOItemsBridge.norm(k).equals(id)) {
                throw new Fail("exists");
            }
        }
        return id;
    }

    private static Material material(String s) {
        Material m = s == null ? null : Material.matchMaterial(s);
        if (m == null || !m.isItem() || m.isAir() || ItemRefs.RESTRICTED.contains(m.name())) {
            throw new Fail("item");
        }
        return m;
    }

    private MMOItemsBridge.Entry entry(Call c) {
        return entry(c.at(1), c.at(2));
    }

    private MMOItemsBridge.Entry entry(String type, String id) {
        for (MMOItemsBridge.Entry e : bridge.entries()) {
            if (e.type().getId().equalsIgnoreCase(type) && e.id().equalsIgnoreCase(id)) {
                return e;
            }
        }
        throw new Fail("missing");
    }

    private static String label(MMOItemsBridge.Entry e) {
        return e.type().getId() + " " + e.id();
    }
}
