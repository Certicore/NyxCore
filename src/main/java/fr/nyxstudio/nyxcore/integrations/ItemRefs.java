package fr.nyxstudio.nyxcore.integrations;

import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.bukkit.Material;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;

/**
 * Un objet du jeu raconté au panneau, et l'inverse : objet du jeu ({@code diamond}) ou objet d'un plugin branché
 * ({@code mmoitems:SWORD.CUTLASS}, {@code mythic:KingsCrown}, {@code oraxen:ruby}). Sert à la fenêtre « Give » et à l'éditeur
 * d'échanges de la page Shopkeepers.
 */
public final class ItemRefs {

    /** Objets techniques jamais donnés ni vendus depuis le panneau (la console reste là pour ça). */
    public static final Set<String> RESTRICTED = Set.of("COMMAND_BLOCK", "CHAIN_COMMAND_BLOCK", "REPEATING_COMMAND_BLOCK", "COMMAND_BLOCK_MINECART",
            "STRUCTURE_BLOCK", "STRUCTURE_VOID", "JIGSAW", "BARRIER", "LIGHT", "DEBUG_STICK", "SPAWNER", "TRIAL_SPAWNER", "VAULT", "BEDROCK",
            "END_PORTAL_FRAME", "REINFORCED_DEEPSLATE", "TEST_BLOCK", "TEST_INSTANCE_BLOCK");

    private static final PlainTextComponentSerializer PLAIN = PlainTextComponentSerializer.plainText();

    private final Integrations integrations;

    public ItemRefs(Integrations integrations) {
        this.integrations = integrations;
    }

    /** Fiche d'un objet pour le panneau ({@code null} pour une case vide). */
    public Map<String, Object> describe(ItemStack it) {
        if (it == null || it.getType().isAir()) {
            return null;
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", it.getType().getKey().getKey());
        m.put("amount", it.getAmount());
        m.put("max", Math.max(1, it.getMaxStackSize()));
        String custom = identify(it);
        if (custom != null) {
            m.put("custom", custom);
        }
        if (it.hasItemMeta()) {
            ItemMeta meta = it.getItemMeta();
            m.put("special", true);
            String name = meta.hasDisplayName() ? PLAIN.serialize(meta.displayName()) : meta.hasItemName() ? PLAIN.serialize(meta.itemName()) : "";
            if (!name.isBlank()) {
                m.put("name", name.length() > 80 ? name.substring(0, 80) : name);
            }
            if (meta.hasEnchants()) {
                m.put("enchanted", true);
            }
            if (meta.hasLore() && meta.lore() != null) {
                List<String> lore = new ArrayList<>();
                for (Component c : meta.lore()) {
                    String line = PLAIN.serialize(c);
                    lore.add(line.length() > 120 ? line.substring(0, 120) : line);
                    if (lore.size() == 12) {
                        break;
                    }
                }
                m.put("lore", lore);
            }
        }
        return m;
    }

    /** De quel plugin vient cet objet ({@code mmoitems:SWORD.CUTLASS}), ou null s'il est du jeu (ou inconnu). */
    public String identify(ItemStack it) {
        if (it == null || !it.hasItemMeta()) {
            return null;
        }
        for (Integrations.Items src : integrations.itemSources()) {
            try {
                String id = src.identify(it);
                if (id != null && !id.isEmpty()) {
                    return src.id() + ":" + id;
                }
            } catch (RuntimeException | LinkageError ignored) {
                // version d'un plugin sans cette lecture : l'objet s'affiche comme un objet du jeu
            }
        }
        return null;
    }

    /** Un exemplaire de {@code diamond} ou {@code mmoitems:SWORD.CUTLASS} ; lève {@code item} ou {@code integration}. */
    public ItemStack one(String id) {
        int colon = id == null ? -1 : id.indexOf(':');
        String source = colon > 0 ? id.substring(0, colon) : "";
        if (!source.isEmpty() && !source.equals("minecraft")) {
            Integrations.Items src = integrations.items(source);
            if (src == null) {
                throw new Page.Fail("integration");
            }
            ItemStack made;
            try {
                made = src.create(id.substring(colon + 1), 1);
            } catch (RuntimeException | LinkageError e) {
                made = null;
            }
            if (made == null || made.getType().isAir()) {
                throw new Page.Fail("item");
            }
            return made.clone();
        }
        Material m = id == null ? null : Material.matchMaterial(id);
        if (m == null || !m.isItem() || m.isAir() || RESTRICTED.contains(m.name())) {
            throw new Page.Fail("item");
        }
        return new ItemStack(m);
    }

    /** {@link #one} avec la quantité demandée ({@code {id, amount}}), entre 1 et une pile. */
    public ItemStack of(JsonObject o) {
        ItemStack it = one(o.has("id") && o.get("id").isJsonPrimitive() ? o.get("id").getAsString() : null);
        it.setAmount(amount(o, it, 1));
        return it;
    }

    /** La quantité écrite dans {@code o}, bornée à une pile de cet objet ({@code def} s'il n'y en a pas). */
    public static int amount(JsonObject o, ItemStack it, int def) {
        if (!o.has("amount") || !o.get("amount").isJsonPrimitive()) {
            return def;
        }
        return (int) Math.min(Page.num(o.get("amount").getAsString(), 1, 99_999), Math.max(1, it.getMaxStackSize()));
    }

    /** Tous les objets des plugins branchés, avec leur source ({@code source}). */
    public List<Map<String, Object>> custom() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Integrations.Items src : integrations.itemSources()) {
            try {
                for (Map<String, Object> it : src.list()) {
                    Map<String, Object> m = new LinkedHashMap<>(it);
                    m.put("source", src.id());
                    out.add(m);
                }
            } catch (RuntimeException | LinkageError ignored) {
                // un plugin en panne n'empêche pas les autres
            }
        }
        return out;
    }
}
