package fr.nyxstudio.nyxcore.integrations.pages;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import net.coreprotect.CoreProtectAPI;
import net.coreprotect.api.LookupOptions;
import net.coreprotect.api.result.ContainerResult;
import org.bukkit.Location;

/**
 * Recherche dans les coffres (ce qui a été pris ou posé) : seulement par l'API 11+ de CoreProtect ({@code LookupOptions},
 * CoreProtect CE 23+). Classe à part : elle ne se charge qu'à la première recherche de ce genre, donc une version plus
 * ancienne de CoreProtect garde le reste de la page (la recherche répond alors {@code containers}).
 */
final class CoreProtectContainers {

    private CoreProtectContainers() {
    }

    static boolean available() {
        try {
            Class.forName("net.coreprotect.api.LookupOptions");
            return true;
        } catch (ClassNotFoundException e) {
            return false;
        }
    }

    /** Une page de résultats ({@code count} lignes à partir de {@code offset}), les plus récents d'abord. */
    static List<Map<String, Object>> lookup(CoreProtectAPI api, String user, int time, Location center, int radius, int offset, int count) {
        LookupOptions.Builder b = LookupOptions.builder().time(time).limit(offset, count);
        if (user != null) {
            b.user(user);
        }
        if (center != null) {
            if (radius > 0) {
                b.radius(center, radius);
            } else {
                b.location(center);
            }
        }
        List<ContainerResult> list = api.containerLookup(b.build());
        List<Map<String, Object>> out = new ArrayList<>();
        if (list == null) {
            return out;
        }
        for (ContainerResult r : list) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("t", r.getTimestamp());
            m.put("user", r.getPlayer());
            m.put("action", r.getActionId() == 0 ? "removed" : "added");
            m.put("block", r.getType() == null ? null : r.getType().getKey().getKey().toLowerCase(Locale.ROOT));
            m.put("amount", r.getAmount());
            m.put("x", r.getX());
            m.put("y", r.getY());
            m.put("z", r.getZ());
            m.put("world", r.worldName());
            m.put("rolled", r.isRolledBack());
            out.add(m);
        }
        return out;
    }
}
