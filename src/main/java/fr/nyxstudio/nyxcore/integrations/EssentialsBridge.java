package fr.nyxstudio.nyxcore.integrations;

import com.earth2me.essentials.IEssentials;
import com.earth2me.essentials.User;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.entity.Player;

/** EssentialsX : warps (liste, y envoyer un joueur), homes et surnom d'un joueur. */
final class EssentialsBridge implements Integrations.Ess {

    private final IEssentials ess = (IEssentials) Bukkit.getPluginManager().getPlugin("Essentials");

    @Override
    public List<Map<String, Object>> warps() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (String name : ess.getWarps().getList()) {
            Map<String, Object> w = new LinkedHashMap<>();
            w.put("name", name);
            try {
                put(w, ess.getWarps().getWarp(name));
            } catch (Exception e) { // monde absent : le warp reste listé, sans position
                w.put("world", null);
            }
            out.add(w);
        }
        out.sort(Comparator.comparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    @Override
    public String warp(Player p, String name) {
        try {
            Location l = ess.getWarps().getWarp(name);
            if (l == null || l.getWorld() == null) {
                return "warp";
            }
            p.teleport(l);
            return null;
        } catch (Exception e) {
            return "warp";
        }
    }

    @Override
    public Map<String, Object> player(Player p) {
        User u = ess.getUser(p);
        Map<String, Object> out = new LinkedHashMap<>();
        if (u == null) {
            return out;
        }
        out.put("nick", Integrations.plain(u.getNickname()));
        List<Map<String, Object>> homes = new ArrayList<>();
        for (String h : u.getHomes()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", h);
            put(m, u.getHome(h));
            homes.add(m);
        }
        out.put("homes", homes);
        return out;
    }

    private static void put(Map<String, Object> m, Location l) {
        if (l == null || l.getWorld() == null) {
            m.put("world", null);
            return;
        }
        m.put("world", l.getWorld().getName());
        m.put("x", l.getBlockX());
        m.put("y", l.getBlockY());
        m.put("z", l.getBlockZ());
    }
}
