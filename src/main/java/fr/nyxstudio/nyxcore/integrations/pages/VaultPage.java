package fr.nyxstudio.nyxcore.integrations.pages;

import fr.nyxstudio.nyxcore.integrations.Page;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import net.milkbowl.vault.chat.Chat;
import net.milkbowl.vault.economy.Economy;
import net.milkbowl.vault.economy.EconomyResponse;
import net.milkbowl.vault.permission.Permission;
import org.bukkit.Bukkit;
import org.bukkit.OfflinePlayer;
import org.bukkit.entity.Player;
import org.bukkit.plugin.Plugin;
import org.bukkit.plugin.RegisteredServiceProvider;

/**
 * Page Vault : l'économie du serveur (fournisseur, monnaie, argent en circulation, classement des plus riches) et les
 * soldes donnés, retirés ou fixés depuis le panneau, même pour un joueur hors ligne ; plus ce qui est branché sur Vault
 * (économie, permissions, chat) et les groupes et préfixes tels que Vault les voit. Le fournisseur est relu à chaque
 * appel : il peut s'inscrire après NyxCore, ou changer (EssentialsX, CMI…).
 * <p>
 * Le classement lit le solde de chaque joueur déjà venu : c'est une lecture sur disque pour beaucoup de fournisseurs
 * (EssentialsX charge le fichier du joueur). Il est donc plafonné ({@link #CAP} joueurs : ceux en ligne, puis les autres)
 * et mis en cache 60 s ; une écriture faite ici le remet à jour.
 * <pre>
 * GET  overview                  fournisseurs actifs, monnaie (noms, décimales, exemple), version de Vault
 * GET  rich?fresh=1              classement (50 premiers), total en circulation, nombre de comptes lus
 * GET  balance/&lt;pseudo&gt;           solde d'un joueur (en ligne ou déjà venu)
 * GET  providers                 tout ce qui est inscrit sur Vault, groupes et préfixes
 * POST give/&lt;pseudo&gt; {amount} | take/&lt;pseudo&gt; {amount} | set/&lt;pseudo&gt; {amount}
 * </pre>
 */
public final class VaultPage implements Page {

    private static final int CAP = 400, TOP = 50;
    private static final long TTL = 60_000;
    private static final double MAX = 1_000_000_000;

    /** Classement en cache : {heure, réponse}. */
    private Object[] cache;

    @Override
    public Object handle(Call c) {
        if (!c.post()) {
            if (c.is("overview")) {
                return overview();
            }
            if (c.is("rich")) {
                return rich(c.q("fresh", "").equals("1"));
            }
            if (c.is("balance", "*")) {
                return balance(eco(), player(c.at(1)));
            }
            if (c.is("providers")) {
                return providers();
            }
            throw new Fail(404, "route");
        }
        if (c.path().size() != 2) {
            throw new Fail(404, "route");
        }
        Economy e = eco();
        OfflinePlayer op = player(c.at(1));
        String name = op.getName() != null ? op.getName() : c.at(1);
        String verb = c.at(0);
        double amount = Page.num(c.str("amount"), 0, verb.equals("set") ? MAX * 1000 : MAX);
        if (!verb.equals("set") && !(amount > 0)) {
            throw new Fail("amount");
        }
        if (!e.hasAccount(op)) {
            e.createPlayerAccount(op);
        }
        switch (verb) {
            case "give" -> {
                ok(e.depositPlayer(op, amount));
                c.audit("gave " + e.format(amount) + " to", name); // mêmes mots que la fiche joueur : le journal les traduit
            }
            case "take" -> {
                if (!e.has(op, amount)) {
                    throw new Fail("funds");
                }
                ok(e.withdrawPlayer(op, amount));
                c.audit("took " + e.format(amount) + " from", name);
            }
            case "set" -> {
                double now = e.getBalance(op), diff = amount - now;
                if (diff > 0) {
                    ok(e.depositPlayer(op, diff));
                } else if (diff < 0) {
                    ok(e.withdrawPlayer(op, -diff));
                }
                c.audit("set the balance to " + e.format(amount) + " of", name);
            }
            default -> throw new Fail(404, "route");
        }
        cache = null;
        return balance(e, op);
    }

    /* ---------- lecture ---------- */

    private static RegisteredServiceProvider<Economy> ecoReg() {
        return Bukkit.getServicesManager().getRegistration(Economy.class);
    }

    private static Economy eco() {
        RegisteredServiceProvider<Economy> r = ecoReg();
        if (r == null || r.getProvider() == null) {
            throw new Fail("noeco");
        }
        return r.getProvider();
    }

    private static Map<String, Object> overview() {
        Map<String, Object> m = new LinkedHashMap<>();
        Plugin vault = Bukkit.getPluginManager().getPlugin("Vault");
        m.put("vault", vault == null ? null : vault.getDescription().getVersion());
        m.put("unlocked", vault != null && unlocked(vault)); // VaultUnlocked garde le nom « Vault » et ajoute l'API vault2
        RegisteredServiceProvider<Economy> r = ecoReg();
        if (r != null && r.getProvider() != null) {
            Economy e = r.getProvider();
            Map<String, Object> eco = reg(r, e.getName());
            eco.put("singular", e.currencyNameSingular());
            eco.put("plural", e.currencyNamePlural());
            eco.put("digits", e.fractionalDigits());
            eco.put("banks", e.hasBankSupport());
            eco.put("sample", e.format(1234.5));
            m.put("economy", eco);
        } else {
            m.put("economy", null);
        }
        RegisteredServiceProvider<Permission> p = Bukkit.getServicesManager().getRegistration(Permission.class);
        m.put("permission", p == null || p.getProvider() == null ? null : reg(p, p.getProvider().getName()));
        RegisteredServiceProvider<Chat> ch = Bukkit.getServicesManager().getRegistration(Chat.class);
        m.put("chat", ch == null || ch.getProvider() == null ? null : reg(ch, ch.getProvider().getName()));
        return m;
    }

    private static Map<String, Object> reg(RegisteredServiceProvider<?> r, String name) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", name);
        m.put("plugin", r.getPlugin() == null ? null : r.getPlugin().getName());
        m.put("version", r.getPlugin() == null ? null : r.getPlugin().getDescription().getVersion());
        m.put("priority", r.getPriority().name().toLowerCase());
        return m;
    }

    private synchronized Map<String, Object> rich(boolean fresh) {
        long now = System.currentTimeMillis();
        if (cache != null && now - (long) cache[0] < (fresh ? 5_000 : TTL)) {
            @SuppressWarnings("unchecked") Map<String, Object> hit = (Map<String, Object>) cache[1];
            return hit;
        }
        Economy e = eco();
        // ceux en ligne d'abord, puis les autres joueurs déjà venus, jusqu'au plafond
        Set<OfflinePlayer> pool = new LinkedHashSet<>(Bukkit.getOnlinePlayers());
        OfflinePlayer[] all = Bukkit.getOfflinePlayers();
        for (OfflinePlayer op : all) {
            if (pool.size() >= CAP) {
                break;
            }
            pool.add(op);
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        double total = 0;
        for (OfflinePlayer op : pool) {
            if (op.getName() == null) {
                continue;
            }
            double b;
            try {
                b = e.getBalance(op);
            } catch (RuntimeException ex) { // compte que ce fournisseur ne sait pas lire
                continue;
            }
            if (!Double.isFinite(b)) {
                continue;
            }
            total += b;
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", op.getName());
            m.put("balance", b);
            m.put("online", op.isOnline());
            rows.add(m);
        }
        rows.sort(Comparator.comparing((Map<String, Object> m) -> -(double) m.get("balance")));
        List<Map<String, Object>> top = new ArrayList<>(rows.subList(0, Math.min(TOP, rows.size())));
        top.forEach(m -> m.put("text", e.format((double) m.get("balance"))));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("list", top);
        out.put("total", total);
        out.put("totalText", e.format(total));
        out.put("counted", rows.size());
        out.put("known", Math.max(all.length, pool.size()));
        out.put("capped", all.length > CAP);
        out.put("average", rows.isEmpty() ? 0 : total / rows.size());
        out.put("averageText", e.format(rows.isEmpty() ? 0 : total / rows.size()));
        double median = rows.isEmpty() ? 0 : (double) rows.get(rows.size() / 2).get("balance");
        out.put("median", median);
        out.put("medianText", e.format(median));
        out.put("at", now);
        cache = new Object[] {now, out};
        return out;
    }

    private static Map<String, Object> balance(Economy e, OfflinePlayer op) {
        double b = e.getBalance(op);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", op.getName());
        m.put("online", op.isOnline());
        m.put("account", e.hasAccount(op));
        m.put("balance", b);
        m.put("text", e.format(b));
        return m;
    }

    private static Map<String, Object> providers() {
        Map<String, Object> out = new LinkedHashMap<>();
        List<Map<String, Object>> list = new ArrayList<>();
        for (Class<?> svc : Bukkit.getServicesManager().getKnownServices()) {
            if (!svc.getName().startsWith("net.milkbowl.vault")) {
                continue;
            }
            RegisteredServiceProvider<?> active = Bukkit.getServicesManager().getRegistration(svc);
            for (RegisteredServiceProvider<?> r : Bukkit.getServicesManager().getRegistrations(svc)) {
                Map<String, Object> m = reg(r, nameOf(r.getProvider()));
                String n = svc.getName();
                m.put("kind", n.contains(".economy.") ? "economy" : n.contains(".permission.") ? "permission" : n.contains(".chat.") ? "chat" : "other");
                m.put("api", n.startsWith("net.milkbowl.vault2.") ? "VaultUnlocked" : "Vault");
                m.put("service", svc.getSimpleName());
                m.put("active", active != null && active.getProvider() == r.getProvider());
                list.add(m);
            }
        }
        list.sort(Comparator.comparing((Map<String, Object> m) -> String.valueOf(m.get("kind"))).thenComparing(m -> !(Boolean) m.get("active")));
        out.put("services", list);
        RegisteredServiceProvider<Permission> pr = Bukkit.getServicesManager().getRegistration(Permission.class);
        RegisteredServiceProvider<Chat> cr = Bukkit.getServicesManager().getRegistration(Chat.class);
        Permission perms = pr == null ? null : pr.getProvider();
        Chat chat = cr == null ? null : cr.getProvider();
        List<Map<String, Object>> groups = new ArrayList<>();
        boolean support = false;
        if (perms != null) {
            try {
                support = perms.hasGroupSupport();
                String[] names = support ? perms.getGroups() : new String[0];
                for (int i = 0; names != null && i < names.length && i < 100; i++) {
                    String group = names[i];
                    Map<String, Object> g = new LinkedHashMap<>();
                    g.put("name", group);
                    g.put("prefix", chat == null ? null : safe(() -> chat.getGroupPrefix((String) null, group)));
                    g.put("suffix", chat == null ? null : safe(() -> chat.getGroupSuffix((String) null, group)));
                    g.put("players", online(perms, group));
                    groups.add(g);
                }
            } catch (RuntimeException ex) {
                // fournisseur de permissions sans groupes (SuperPerms)
            }
        }
        out.put("groupSupport", support);
        out.put("groups", groups);
        out.put("chat", chat != null);
        return out;
    }

    /** Joueurs en ligne dans ce groupe (selon Vault). */
    private static int online(Permission perms, String group) {
        int n = 0;
        for (Player p : Bukkit.getOnlinePlayers()) {
            try {
                if (perms.playerInGroup(p, group)) {
                    n++;
                }
            } catch (RuntimeException ignored) {
                return n;
            }
        }
        return n;
    }

    private interface Text {
        String get();
    }

    private static String safe(Text t) {
        try {
            String s = t.get();
            return s == null || s.isEmpty() ? null : s;
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** Nom d'un fournisseur (getName() des services Vault 1 et 2), sinon le nom de sa classe. */
    private static String nameOf(Object provider) {
        if (provider instanceof Economy e) {
            return e.getName();
        }
        if (provider instanceof Permission p) {
            return p.getName();
        }
        if (provider instanceof Chat ch) {
            return ch.getName();
        }
        try {
            Object n = provider.getClass().getMethod("getName").invoke(provider);
            if (n instanceof String s) {
                return s;
            }
        } catch (ReflectiveOperationException | RuntimeException ignored) {
            // pas de getName()
        }
        return provider.getClass().getSimpleName();
    }

    /* ---------- outils ---------- */

    /** Un joueur en ligne ou déjà venu (jamais de recherche chez Mojang) ; sinon Fail("player"). */
    private static OfflinePlayer player(String name) {
        Page.playerName(name);
        Player p = Bukkit.getPlayerExact(name);
        if (p != null) {
            return p;
        }
        OfflinePlayer op = Bukkit.getOfflinePlayerIfCached(name);
        if (op == null || !op.hasPlayedBefore()) {
            throw new Fail("player");
        }
        return op;
    }

    private static void ok(EconomyResponse r) {
        if (r == null || !r.transactionSuccess()) {
            throw new Fail("economy");
        }
    }

    private static boolean unlocked(Plugin vault) {
        try {
            Class.forName("net.milkbowl.vault2.economy.Economy", false, vault.getClass().getClassLoader());
            return true;
        } catch (ClassNotFoundException | LinkageError e) {
            return false;
        }
    }
}
