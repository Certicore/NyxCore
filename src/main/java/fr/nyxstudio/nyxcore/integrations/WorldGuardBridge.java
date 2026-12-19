package fr.nyxstudio.nyxcore.integrations;

import com.sk89q.worldedit.bukkit.BukkitAdapter;
import com.sk89q.worldedit.math.BlockVector3;
import com.sk89q.worldguard.WorldGuard;
import com.sk89q.worldguard.domains.DefaultDomain;
import com.sk89q.worldguard.protection.flags.Flags;
import com.sk89q.worldguard.protection.flags.StateFlag;
import com.sk89q.worldguard.protection.managers.RegionManager;
import com.sk89q.worldguard.protection.managers.storage.StorageException;
import com.sk89q.worldguard.protection.regions.ProtectedRegion;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.bukkit.Bukkit;
import org.bukkit.World;

/** WorldGuard : régions par monde (taille, propriétaires, membres), et deux réglages à basculer (PvP, construction). */
final class WorldGuardBridge implements Integrations.Regions {

    private static RegionManager manager(World w) {
        return WorldGuard.getInstance().getPlatform().getRegionContainer().get(BukkitAdapter.adapt(w));
    }

    @Override
    public List<Map<String, Object>> worlds() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (World w : Bukkit.getWorlds()) {
            RegionManager rm = manager(w);
            out.add(Map.of("name", w.getName(), "regions", rm == null ? 0 : rm.size()));
        }
        return out;
    }

    @Override
    public List<Map<String, Object>> regions(World w) {
        RegionManager rm = manager(w);
        List<Map<String, Object>> out = new ArrayList<>();
        if (rm == null) {
            return out;
        }
        for (ProtectedRegion r : rm.getRegions().values()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", r.getId());
            m.put("type", r.getType().getName());
            m.put("priority", r.getPriority());
            BlockVector3 a = r.getMinimumPoint(), b = r.getMaximumPoint();
            m.put("min", List.of(a.x(), a.y(), a.z()));
            m.put("max", List.of(b.x(), b.y(), b.z()));
            m.put("owners", names(r.getOwners()));
            m.put("members", names(r.getMembers()));
            m.put("pvp", state(r.getFlag(Flags.PVP)));
            m.put("build", state(r.getFlag(Flags.BUILD)));
            out.add(m);
        }
        out.sort(Comparator.comparing((Map<String, Object> m) -> -(int) m.get("priority")).thenComparing(m -> String.valueOf(m.get("id"))));
        return out;
    }

    @Override
    public String flag(World w, String id, String flag, String value) {
        RegionManager rm = manager(w);
        ProtectedRegion r = rm == null ? null : rm.getRegion(id);
        if (r == null) {
            return "region";
        }
        StateFlag f = switch (flag) {
            case "pvp" -> Flags.PVP;
            case "build" -> Flags.BUILD;
            default -> null;
        };
        if (f == null) {
            return "flag";
        }
        switch (value) {
            case "allow" -> r.setFlag(f, StateFlag.State.ALLOW);
            case "deny" -> r.setFlag(f, StateFlag.State.DENY);
            case "none" -> r.setFlag(f, null);
            default -> {
                return "flag";
            }
        }
        try {
            rm.saveChanges();
        } catch (StorageException e) {
            return "storage";
        }
        return null;
    }

    private static String state(StateFlag.State s) {
        return s == null ? "none" : s == StateFlag.State.ALLOW ? "allow" : "deny";
    }

    private static List<String> names(DefaultDomain d) {
        List<String> out = new ArrayList<>();
        // WorldGuard garde en minuscules les membres ajoutés par leur nom (rg addmember -n) : le vrai pseudo s'il est connu
        for (String n : d.getPlayers()) {
            org.bukkit.OfflinePlayer op = Bukkit.getOfflinePlayerIfCached(n);
            out.add(op != null && op.getName() != null ? op.getName() : n);
        }
        for (UUID u : d.getUniqueIds()) {
            String n = Bukkit.getOfflinePlayer(u).getName();
            out.add(n == null ? u.toString().substring(0, 8) : n);
        }
        d.getGroups().forEach(g -> out.add("g:" + g));
        return out;
    }
}
