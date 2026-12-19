package fr.nyxstudio.nyxcore.integrations;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import net.Indyuce.mmoitems.MMOItems;
import net.Indyuce.mmoitems.api.Type;
import org.bukkit.Material;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.inventory.ItemStack;

/**
 * MMOItems (1.4) : ses objets dans la fenêtre « Give » et dans l'éditeur d'échanges ({@code mmoitems:TYPE.ID}). La liste se lit
 * dans ses fichiers {@code item/<type>.yml}, sans fabriquer les objets un par un (leurs statistiques sont tirées au sort).
 */
public final class MMOItemsBridge implements Integrations.Items {

    /** Un objet de MMOItems tel qu'il est écrit dans son fichier ({@code key} : son nom exact dans le fichier). */
    public record Entry(Type type, String id, String key, String name, Material material, String tier, List<String> lore) { }

    private List<Entry> cache = List.of();
    private long read;

    @Override
    public String id() {
        return "mmoitems";
    }

    /** Tous les objets, relus au plus toutes les 5 s (fil principal seulement). */
    public List<Entry> entries() {
        long now = System.currentTimeMillis();
        if (now - read < 5_000L && read > 0) {
            return cache;
        }
        List<Entry> out = new ArrayList<>();
        for (Type t : MMOItems.plugin.getTypes().getAll()) {
            ConfigurationSection c = t.getConfigFile().getConfig();
            for (String key : c.getKeys(false)) {
                ConfigurationSection base = c.getConfigurationSection(key + ".base");
                String id = norm(key);
                if (base != null && MMOItems.plugin.getTemplates().hasTemplate(t, id)) {
                    out.add(new Entry(t, id, key, base.getString("name", ""), material(base.getString("material"), t), base.getString("tier"),
                            base.getStringList("lore")));
                }
            }
        }
        out.sort(Comparator.comparing((Entry e) -> e.type.getId()).thenComparing(Entry::id));
        cache = out;
        read = now;
        return out;
    }

    /** À appeler après une écriture : la prochaine lecture relit les fichiers. */
    public void refresh() {
        read = 0;
    }

    /** Le nom d'un objet comme MMOItems l'écrit : {@code my-sword 2} devient {@code MY_SWORD_2}. */
    public static String norm(String s) {
        return s.toUpperCase(Locale.ROOT).replace('-', '_').replace(' ', '_');
    }

    private static Material material(String s, Type t) {
        Material m = s == null ? null : Material.matchMaterial(s.replace('-', '_').replace(' ', '_'));
        if (m != null && m.isItem()) {
            return m;
        }
        ItemStack icon = t.getItem();
        return icon == null || icon.getType().isAir() ? Material.PAPER : icon.getType();
    }

    @Override
    public List<Map<String, Object>> list() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Entry e : entries()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", "mmoitems:" + e.type.getId() + "." + e.id);
            String display = Integrations.plain(e.name);
            m.put("name", display == null || display.isEmpty() ? e.id : display);
            m.put("material", e.material.getKey().getKey());
            m.put("group", Integrations.plain(e.type.getName()));
            m.put("tier", e.tier);
            out.add(m);
        }
        out.sort(Comparator.comparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    @Override
    public ItemStack create(String item, int amount) {
        int dot = item.indexOf('.');
        if (dot <= 0) {
            return null;
        }
        Type t = MMOItems.plugin.getTypes().get(item.substring(0, dot));
        String id = item.substring(dot + 1);
        if (t == null || !MMOItems.plugin.getTemplates().hasTemplate(t, id)) {
            return null;
        }
        ItemStack s = MMOItems.plugin.getItem(t, id);
        if (s != null) {
            s.setAmount(Math.max(1, Math.min(amount, s.getMaxStackSize())));
        }
        return s;
    }

    @Override
    public String identify(ItemStack it) {
        String type = MMOItems.getTypeName(it), id = type == null || type.isEmpty() ? null : MMOItems.getID(it);
        return id == null || id.isEmpty() ? null : type + "." + id;
    }
}
