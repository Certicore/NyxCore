package fr.nyxstudio.nyxcore.integrations;

import io.th0rgal.oraxen.api.OraxenItems;
import io.th0rgal.oraxen.items.ItemBuilder;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.bukkit.inventory.ItemStack;

/** Oraxen : ses objets dans la fenêtre « Give » ({@code oraxen:<id>}). L'icône est celle de l'objet du jeu de base. */
final class OraxenBridge implements Integrations.Items {

    @Override
    public String id() {
        return "oraxen";
    }

    @Override
    public List<Map<String, Object>> list() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map.Entry<String, ItemBuilder> e : OraxenItems.getEntries()) {
            ItemBuilder b = e.getValue();
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", "oraxen:" + e.getKey());
            String display = Integrations.plain(b.hasItemName() ? b.getItemName() : b.getDisplayName());
            m.put("name", display == null || display.isEmpty() ? e.getKey() : display);
            m.put("material", b.getType() == null ? "paper" : b.getType().getKey().getKey());
            out.add(m);
        }
        out.sort(Comparator.comparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    @Override
    public ItemStack create(String item, int amount) {
        ItemBuilder b = OraxenItems.exists(item) ? OraxenItems.getItemById(item) : null;
        if (b == null) {
            return null;
        }
        ItemStack s = b.build();
        s.setAmount(Math.min(amount, s.getMaxStackSize()));
        return s;
    }

    @Override
    public String identify(ItemStack it) {
        return OraxenItems.getIdByItem(it);
    }
}
