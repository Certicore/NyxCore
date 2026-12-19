package fr.nyxstudio.nyxcore.integrations;

import io.lumine.mythic.api.mobs.MythicMob;
import io.lumine.mythic.bukkit.MythicBukkit;
import io.lumine.mythic.core.items.ItemExecutor;
import io.lumine.mythic.core.items.MythicItem;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.bukkit.Location;
import org.bukkit.NamespacedKey;
import org.bukkit.Registry;
import org.bukkit.entity.Enemy;
import org.bukkit.entity.EntityType;
import org.bukkit.inventory.ItemStack;

/** MythicMobs : ses objets dans la fenêtre « Give » ({@code mythic:<nom>}), et ses mobs à faire apparaître près d'un joueur. */
final class MythicBridge implements Integrations.Items, Integrations.Mobs {

    @Override
    public String id() {
        return "mythic";
    }

    @Override
    public List<Map<String, Object>> list() {
        ItemExecutor im = MythicBukkit.inst().getItemManager();
        List<Map<String, Object>> out = new ArrayList<>();
        for (String name : im.getItemNames()) {
            MythicItem mi = im.getItem(name).orElse(null);
            if (mi == null) {
                continue;
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", "mythic:" + name);
            String display = Integrations.plain(mi.getDisplayName());
            m.put("name", display == null || display.isEmpty() ? name : display);
            m.put("material", mi.getMaterial() == null ? "paper" : mi.getMaterial().getKey().getKey());
            out.add(m);
        }
        out.sort(Comparator.comparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    @Override
    public ItemStack create(String item, int amount) {
        if (MythicBukkit.inst().getItemManager().getItem(item).isEmpty()) {
            return null;
        }
        return MythicBukkit.inst().getItemManager().getItemStack(item, amount);
    }

    @Override
    public String identify(ItemStack it) {
        return MythicBukkit.inst().getItemManager().getMythicTypeFromItem(it);
    }

    @Override
    public List<Map<String, Object>> mobs() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (String name : MythicBukkit.inst().getMobManager().getMobNames()) {
            MythicMob mm = MythicBukkit.inst().getMobManager().getMythicMob(name).orElse(null);
            if (mm == null) {
                continue;
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", name);
            String display = mm.getDisplayName() == null ? null : Integrations.plain(mm.getDisplayName().get());
            m.put("name", display == null || display.isEmpty() ? name : display);
            // les mobs qui reprennent une créature du jeu sous son propre nom (CAVE_SPIDER…) n'ont pas de type à eux
            String type = mm.getEntityTypeString();
            m.put("entity", (type == null ? name : type).toLowerCase(Locale.ROOT));
            out.add(m);
        }
        out.sort(Comparator.comparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    @Override
    public String spawn(Location at, String mob, int count) {
        if (MythicBukkit.inst().getMobManager().getMythicMob(mob).isEmpty()) {
            return "mob";
        }
        for (int i = 0; i < count; i++) {
            MythicBukkit.inst().getMobManager().spawnMob(mob, at);
        }
        return null;
    }

    @Override
    public boolean hostile(String mob) {
        MythicMob mm = MythicBukkit.inst().getMobManager().getMythicMob(mob).orElse(null);
        if (mm == null) {
            return true;
        }
        String type = mm.getEntityTypeString();
        try {
            EntityType et = Registry.ENTITY_TYPE.get(NamespacedKey.minecraft((type == null ? mob : type).toLowerCase(Locale.ROOT)));
            return et == null || et.getEntityClass() == null || Enemy.class.isAssignableFrom(et.getEntityClass());
        } catch (IllegalArgumentException e) { // type écrit à la MythicMobs, pas un identifiant du jeu
            return true;
        }
    }
}
