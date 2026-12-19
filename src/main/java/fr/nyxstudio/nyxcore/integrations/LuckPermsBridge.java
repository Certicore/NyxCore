package fr.nyxstudio.nyxcore.integrations;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import net.luckperms.api.LuckPerms;
import net.luckperms.api.LuckPermsProvider;
import net.luckperms.api.cacheddata.CachedPermissionData;
import net.luckperms.api.model.group.Group;
import net.luckperms.api.model.user.User;
import net.luckperms.api.node.NodeType;
import net.luckperms.api.node.types.InheritanceNode;
import net.luckperms.api.query.OptionKey;
import net.luckperms.api.util.Tristate;
import org.bukkit.entity.Player;

/**
 * LuckPerms : groupes et préfixe d'un joueur, ajouter ou retirer un groupe (pour une durée ou non). Le panneau ne laisse
 * toucher qu'aux groupes de poids inférieur au plus fort groupe de la personne connectée (voir {@code Api}).
 */
final class LuckPermsBridge implements Integrations.Groups {

    private final LuckPerms lp = LuckPermsProvider.get();

    @Override
    public List<Map<String, Object>> groups() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Group g : lp.getGroupManager().getLoadedGroups()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", g.getName());
            m.put("display", Integrations.plain(g.getDisplayName() == null ? g.getName() : g.getDisplayName()));
            m.put("weight", g.getWeight().orElse(0));
            out.add(m);
        }
        out.sort(Comparator.comparingInt((Map<String, Object> m) -> (int) m.get("weight")).reversed()
                .thenComparing(m -> String.valueOf(m.get("name"))));
        return out;
    }

    @Override
    public Map<String, Object> player(Player p) {
        User u = lp.getUserManager().getUser(p.getUniqueId());
        if (u == null) {
            return null;
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("primary", u.getPrimaryGroup());
        out.put("prefix", Integrations.plain(u.getCachedData().getMetaData().getPrefix()));
        List<Map<String, Object>> list = new ArrayList<>();
        for (InheritanceNode n : u.getNodes(NodeType.INHERITANCE)) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", n.getGroupName());
            m.put("expires", n.hasExpiry() && n.getExpiry() != null ? n.getExpiry().toEpochMilli() : 0L);
            m.put("weight", groupWeight(n.getGroupName()));
            list.add(m);
        }
        out.put("list", list);
        return out;
    }

    @Override
    public int weight(UUID who) {
        if (who == null) {
            return Integer.MAX_VALUE; // console, RCON
        }
        User u = lp.getUserManager().getUser(who);
        if (u == null) { // panneau ouvert depuis un navigateur, joueur pas en jeu : ses données sont chargées (3 s au plus)
            try {
                u = lp.getUserManager().loadUser(who).get(3, java.util.concurrent.TimeUnit.SECONDS);
            } catch (Exception e) {
                return 0;
            }
        }
        return u.getInheritedGroups(u.getQueryOptions()).stream().mapToInt(g -> g.getWeight().orElse(0)).max().orElse(0);
    }

    @Override
    public Map<String, Boolean> permissions(UUID who, boolean op, List<String> nodes) {
        User u = lp.getUserManager().getUser(who);
        if (u == null) {
            try {
                u = lp.getUserManager().loadUser(who).get(3, java.util.concurrent.TimeUnit.SECONDS);
            } catch (Exception e) {
                throw new IllegalStateException("luckperms", e); // on ne sait pas : personne n'entre sur un doute
            }
        }
        // « op » : l'option que LuckPerms ajoute lui-même pour un opérateur en jeu. Sans elle, il répond « non » à toutes les
        // permissions « default: op » d'un opérateur absent (constaté le 2026-12-07), qui ne pourrait jamais entrer par mot de passe
        CachedPermissionData data = u.getCachedData().getPermissionData(lp.getContextManager().getStaticQueryOptions().toBuilder()
                .option(OptionKey.of("op", Boolean.class), op).build());
        Map<String, Boolean> out = new LinkedHashMap<>();
        for (String n : nodes) {
            Tristate t = data.checkPermission(n);
            if (t != Tristate.UNDEFINED) {
                out.put(n, t.asBoolean());
            }
        }
        return out;
    }

    @Override
    public int groupWeight(String group) {
        Group g = lp.getGroupManager().getGroup(group);
        return g == null ? -1 : g.getWeight().orElse(0);
    }

    @Override
    public String add(Player p, String group, long seconds) {
        Group g = lp.getGroupManager().getGroup(group);
        User u = lp.getUserManager().getUser(p.getUniqueId());
        if (g == null || u == null) {
            return "group";
        }
        InheritanceNode.Builder b = InheritanceNode.builder(g);
        if (seconds > 0) {
            b.expiry(Duration.ofSeconds(seconds));
        }
        boolean ok = u.data().add(b.build()).wasSuccessful();
        lp.getUserManager().saveUser(u);
        return ok ? null : "already";
    }

    @Override
    public String remove(Player p, String group) {
        User u = lp.getUserManager().getUser(p.getUniqueId());
        if (u == null || u.getNodes(NodeType.INHERITANCE).stream().noneMatch(n -> n.getGroupName().equalsIgnoreCase(group))) {
            return "group";
        }
        u.data().clear(NodeType.INHERITANCE.predicate(n -> n.getGroupName().equalsIgnoreCase(group)));
        lp.getUserManager().saveUser(u);
        return null;
    }
}
