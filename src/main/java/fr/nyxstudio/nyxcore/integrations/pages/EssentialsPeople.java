package fr.nyxstudio.nyxcore.integrations.pages;

import com.destroystokyo.paper.profile.PlayerProfile;
import com.earth2me.essentials.User;
import com.earth2me.essentials.utils.NumberUtil;
import fr.nyxstudio.nyxcore.integrations.Page;
import fr.nyxstudio.nyxcore.integrations.Page.Call;
import fr.nyxstudio.nyxcore.integrations.Page.Fail;
import io.papermc.paper.ban.BanListType;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import net.ess3.api.IEssentials;
import net.ess3.api.events.GodStatusChangeEvent;
import net.ess3.api.events.JailStatusChangeEvent;
import net.ess3.api.events.MuteStatusChangeEvent;
import net.ess3.api.events.NickChangeEvent;
import org.bukkit.BanEntry;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.OfflinePlayer;
import org.bukkit.Statistic;
import org.bukkit.attribute.Attribute;
import org.bukkit.attribute.AttributeInstance;
import org.bukkit.ban.ProfileBanList;
import org.bukkit.entity.Player;
import org.bukkit.event.Cancellable;
import org.bukkit.event.Event;
import org.bukkit.event.player.PlayerTeleportEvent;

/**
 * Page EssentialsX, côté joueurs : recherche, fiche (surnom, homes, argent, muet, prison, god, vol, AFK, dernière
 * connexion), actions de modération, et la liste de bannissement du serveur (API Paper, celle qu'utilise aussi /ban
 * d'Essentials). Voir {@link EssentialsPage} pour les routes.
 * <p>
 * Garde-fou : un joueur protégé ({@code essentials.<action>.exempt}, ou opérateur) ne peut être rendu muet, emprisonné
 * ou banni que par une session qui a tous les droits du panneau ({@link Call#full()}) : un membre de l'équipe ne
 * sanctionne pas un administrateur depuis le panneau.
 */
final class EssentialsPeople {

    /** Dix ans au plus pour une durée (muet, prison, bannissement) ; 0 = pour toujours. */
    private static final long MAX_SECS = 315_360_000L;

    private final IEssentials ess;

    EssentialsPeople(IEssentials ess) {
        this.ess = ess;
    }

    /** Le joueur visé : en ligne ({@code online}) ou non, et ses données Essentials. */
    private record Target(String name, OfflinePlayer off, Player online, User user) { }

    private Target target(String name) {
        Page.playerName(name);
        Player p = Bukkit.getPlayerExact(name);
        if (p != null) {
            User u = ess.getUser(p);
            if (u == null) {
                throw new Fail("nouser");
            }
            return new Target(p.getName(), p, p, u);
        }
        OfflinePlayer op = Bukkit.getOfflinePlayerIfCached(name); // jamais de recherche chez Mojang sur le fil principal
        UUID id = op != null ? op.getUniqueId() : cached(name);
        User u = id == null ? null : ess.getUsers().getUser(id);
        if (u == null) {
            throw new Fail("nouser"); // jamais venu (ou pas de données Essentials)
        }
        if (op == null) {
            op = Bukkit.getOfflinePlayer(id);
        }
        String real = op.getName() != null ? op.getName() : u.getName() != null ? u.getName() : name;
        return new Target(real, op, null, u);
    }

    /** UUID d'un pseudo d'après le cache de noms d'Essentials (insensible à la casse). */
    private UUID cached(String name) {
        for (Map.Entry<String, UUID> e : ess.getUsers().getNameCache().entrySet()) {
            if (e.getKey().equalsIgnoreCase(name)) {
                return e.getValue();
            }
        }
        return null;
    }

    /* ---------- lecture ---------- */

    /** Chiffres pour l'en-tête : bannis, et muets / prisonniers parmi les joueurs en ligne. */
    Map<String, Object> counts() {
        int muted = 0, jailed = 0, online = 0;
        for (User u : ess.getOnlineUsers()) {
            online++;
            if (mutedNow(u)) {
                muted++;
            }
            if (u.isJailed()) {
                jailed++;
            }
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("online", online);
        m.put("muted", muted);
        m.put("jailed", jailed);
        m.put("bans", bans().size());
        return m;
    }

    /** Prisonniers en ligne, par prison (nom en minuscules). */
    Map<String, List<String>> prisoners() {
        Map<String, List<String>> out = new HashMap<>();
        for (User u : ess.getOnlineUsers()) {
            if (u.isJailed() && u.getJail() != null) {
                out.computeIfAbsent(u.getJail().toLowerCase(Locale.ROOT), k -> new ArrayList<>()).add(u.getName());
            }
        }
        return out;
    }

    List<Map<String, Object>> search(String q) {
        q = q == null ? "" : q.strip().toLowerCase(Locale.ROOT);
        if (q.length() > 16 || !q.matches("[a-z0-9_]*")) {
            throw new Fail("player");
        }
        Map<UUID, Map<String, Object>> out = new LinkedHashMap<>();
        for (Player p : Bukkit.getOnlinePlayers()) {
            if (q.isEmpty() || p.getName().toLowerCase(Locale.ROOT).contains(q)) {
                User u = ess.getUser(p);
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("name", p.getName());
                m.put("online", true);
                if (u != null) {
                    m.put("nick", EssentialsPage.plain(u.getNickname()));
                    m.put("muted", mutedNow(u));
                    m.put("jailed", u.isJailed());
                    m.put("god", u.isGodModeEnabled());
                    m.put("afk", u.isAfk());
                }
                out.put(p.getUniqueId(), m);
            }
        }
        if (!q.isEmpty()) { // joueurs déjà venus : seulement leur nom (leurs données se lisent sur disque, à l'ouverture de la fiche)
            for (Map.Entry<String, UUID> e : ess.getUsers().getNameCache().entrySet()) {
                if (out.size() >= 40) {
                    break;
                }
                if (out.containsKey(e.getValue()) || !e.getKey().toLowerCase(Locale.ROOT).contains(q)) {
                    continue;
                }
                String n = Bukkit.getOfflinePlayer(e.getValue()).getName();
                n = n != null ? n : e.getKey();
                if (!Page.NAME.matcher(n).matches()) {
                    continue; // comptes d'Essentials qui ne sont pas des joueurs (PNJ de banque…)
                }
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("name", n);
                m.put("online", false);
                out.put(e.getValue(), m);
            }
        }
        List<Map<String, Object>> list = new ArrayList<>(out.values());
        list.sort(Comparator.comparing((Map<String, Object> m) -> !(Boolean) m.get("online"))
                .thenComparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        return list;
    }

    Map<String, Object> player(Call c, String name) {
        Target t = target(name);
        User u = t.user();
        long now = System.currentTimeMillis();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", t.name());
        m.put("uuid", t.off().getUniqueId().toString());
        m.put("online", t.online() != null);
        m.put("op", t.off().isOp());
        m.put("nick", EssentialsPage.plain(u.getNickname()));
        m.put("nickRaw", u.getNickname() == null ? null : u.getNickname().replace('§', '&'));
        BigDecimal money = u.getMoney();
        m.put("money", money == null ? 0 : money.doubleValue());
        m.put("moneyText", money == null ? null : NumberUtil.displayCurrency(money, ess));
        List<Map<String, Object>> homes = new ArrayList<>();
        for (String h : u.getHomes()) {
            Map<String, Object> hm = new LinkedHashMap<>();
            hm.put("name", h);
            try {
                EssentialsPage.put(hm, u.getHome(h));
            } catch (Exception e) {
                hm.put("world", null);
            }
            homes.add(hm);
        }
        m.put("homes", homes);
        boolean muted = mutedNow(u);
        m.put("muted", muted);
        m.put("muteUntil", muted && u.getMuteTimeout() > 0 ? u.getMuteTimeout() : null);
        m.put("muteReason", muted && u.hasMuteReason() ? u.getMuteReason() : null);
        m.put("jailed", u.isJailed());
        m.put("jail", u.isJailed() ? u.getJail() : null);
        m.put("jailUntil", u.isJailed() && u.getJailTimeout() > now ? u.getJailTimeout() : null);
        m.put("god", u.isGodModeEnabled());
        m.put("banned", t.off().isBanned());
        if (t.online() != null) {
            Player p = t.online();
            m.put("fly", p.getAllowFlight());
            m.put("flying", p.isFlying());
            m.put("afk", u.isAfk());
            m.put("afkSince", u.isAfk() ? u.getAfkSince() : null);
            m.put("vanished", u.isVanished());
            m.put("world", p.getWorld().getName());
            m.put("at", List.of(p.getLocation().getBlockX(), p.getLocation().getBlockY(), p.getLocation().getBlockZ()));
        }
        m.put("lastLogin", u.getLastLogin() > 0 ? u.getLastLogin() : null);
        m.put("lastLogout", u.getLastLogout() > 0 ? u.getLastLogout() : null);
        m.put("firstPlayed", t.off().getFirstPlayed() > 0 ? t.off().getFirstPlayed() : null);
        String ip = u.getLastLoginAddress();
        m.put("ip", ip == null || ip.isBlank() ? null : c.full() ? ip : mask(ip));
        return m;
    }

    Map<String, Object> sanctions() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("bans", bans());
        List<Map<String, Object>> muted = new ArrayList<>(), jailed = new ArrayList<>();
        for (User u : ess.getOnlineUsers()) {
            if (mutedNow(u)) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("name", u.getName());
                m.put("until", u.getMuteTimeout() > 0 ? u.getMuteTimeout() : null);
                m.put("reason", u.hasMuteReason() ? u.getMuteReason() : null);
                muted.add(m);
            }
            if (u.isJailed()) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("name", u.getName());
                m.put("jail", u.getJail());
                m.put("until", u.getJailTimeout() > System.currentTimeMillis() ? u.getJailTimeout() : null);
                jailed.add(m);
            }
        }
        out.put("muted", muted);
        out.put("jailed", jailed);
        return out;
    }

    private static ProfileBanList banList() {
        return Bukkit.getBanList(BanListType.PROFILE);
    }

    /** Bannis en cours (les bannissements temporaires échus sont sautés), les plus récents d'abord. */
    private static List<Map<String, Object>> bans() {
        long now = System.currentTimeMillis();
        List<Map<String, Object>> out = new ArrayList<>();
        Set<BanEntry<PlayerProfile>> entries = banList().getEntries();
        for (BanEntry<PlayerProfile> e : entries) {
            Date exp = e.getExpiration();
            if (exp != null && exp.getTime() <= now) {
                continue;
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", nameOf(e.getBanTarget()));
            m.put("reason", e.getReason());
            m.put("source", e.getSource());
            m.put("created", e.getCreated() == null ? null : e.getCreated().getTime());
            m.put("expires", exp == null ? null : exp.getTime());
            out.add(m);
        }
        out.sort(Comparator.comparing((Map<String, Object> m) -> m.get("created") == null ? 0L : -(Long) m.get("created")));
        return out.size() > 500 ? out.subList(0, 500) : out;
    }

    private static String nameOf(PlayerProfile p) {
        if (p == null) {
            return "?";
        }
        if (p.getName() != null) {
            return p.getName();
        }
        String n = p.getId() == null ? null : Bukkit.getOfflinePlayer(p.getId()).getName();
        return n != null ? n : p.getId() == null ? "?" : p.getId().toString().substring(0, 8);
    }

    /* ---------- écriture ---------- */

    Object post(Call c) throws Exception {
        if (c.is("bans", "add")) {
            return ban(c);
        }
        if (c.is("bans", "*", "pardon")) {
            String name = Page.playerName(c.at(1));
            BanEntry<PlayerProfile> hit = null;
            Set<BanEntry<PlayerProfile>> entries = banList().getEntries();
            for (BanEntry<PlayerProfile> e : entries) {
                if (nameOf(e.getBanTarget()).equalsIgnoreCase(name)) {
                    hit = e;
                    break;
                }
            }
            if (hit == null) {
                throw new Fail("notbanned");
            }
            banList().pardon(hit.getBanTarget());
            c.audit("unbanned", name);
            return null;
        }
        if (!c.at(0).equals("player") || c.path().size() < 3) {
            throw new Fail(404, "route");
        }
        Target t = target(c.at(1));
        User u = t.user();
        if (c.path().size() == 5 && c.at(2).equals("home")) {
            return home(c, t, Page.id(c.at(3)), c.at(4));
        }
        if (c.path().size() != 3) {
            throw new Fail(404, "route");
        }
        long now = System.currentTimeMillis();
        switch (c.at(2)) {
            case "mute" -> {
                exempt(c, t, "essentials.mute.exempt");
                long secs = secs(c);
                String reason = reason(c, 160);
                long until = secs > 0 ? now + secs * 1000 : 0;
                fire(new MuteStatusChangeEvent(u, null, true, until > 0 ? until : null, reason));
                u.setMuteTimeout(until);
                u.setMuteReason(reason);
                u.setMuted(true);
                c.audit(secs > 0 ? "muted for " + span(secs) : "muted", t.name());
            }
            case "unmute" -> {
                if (!mutedNow(u)) {
                    throw new Fail("notmuted");
                }
                fire(new MuteStatusChangeEvent(u, null, false, null, null));
                u.setMuted(false);
                u.setMuteTimeout(0);
                u.setMuteReason(null);
                c.audit("unmuted", t.name());
            }
            case "jail" -> jail(c, t, now);
            case "unjail" -> {
                if (!u.isJailed()) {
                    throw new Fail("notjailed");
                }
                fire(new JailStatusChangeEvent(u, null, false));
                u.setJailed(false);
                u.setJailTimeout(0);
                u.setJail(null);
                if (t.online() != null) { // comme /unjail : retour à l'endroit d'avant, ou au point de réapparition, selon la config
                    String policy = String.valueOf(ess.getSettings().getTeleportWhenFreePolicy());
                    if (policy.equals("BACK")) {
                        CompletableFuture<Boolean> f = new CompletableFuture<>();
                        f.exceptionally(er -> {
                            u.getAsyncTeleport().respawn(null, PlayerTeleportEvent.TeleportCause.PLUGIN, new CompletableFuture<>());
                            return false;
                        });
                        u.getAsyncTeleport().back(f);
                    } else if (policy.equals("SPAWN")) {
                        u.getAsyncTeleport().respawn(null, PlayerTeleportEvent.TeleportCause.PLUGIN, new CompletableFuture<>());
                    }
                }
                c.audit("released from jail", t.name());
            }
            case "nick" -> {
                String nick = nick(c.str("nick", ""));
                fire(new NickChangeEvent(null, u, nick));
                u.setNickname(nick);
                if (t.online() != null) {
                    u.setDisplayNick();
                }
                c.audit(nick == null ? "removed the nickname of" : "set the nickname " + EssentialsPage.plain(nick) + " on", t.name());
            }
            case "god" -> {
                boolean on = c.bool("on");
                fire(new GodStatusChangeEvent(u, null, on));
                u.setGodModeEnabled(on);
                if (on && t.online() != null) { // comme /god : soigné et rassasié
                    Player p = t.online();
                    AttributeInstance max = p.getAttribute(Attribute.MAX_HEALTH);
                    p.setHealth(max == null ? 20 : max.getValue());
                    p.setFoodLevel(20);
                }
                c.audit(on ? "enabled god mode of" : "disabled god mode of", t.name());
            }
            default -> throw new Fail(404, "route");
        }
        return player(c, t.name());
    }

    private void jail(Call c, Target t, long now) throws Exception {
        User u = t.user();
        exempt(c, t, "essentials.jail.exempt");
        String asked = Page.id(c.str("jail"));
        String jail = null;
        for (String j : ess.getJails().getList()) {
            if (j.equalsIgnoreCase(asked)) {
                jail = j;
            }
        }
        if (jail == null) {
            throw new Fail("jail");
        }
        if (u.isJailed()) {
            throw new Fail("jailed");
        }
        long secs = secs(c);
        long until = secs > 0 ? now + secs * 1000 : 0;
        fire(new JailStatusChangeEvent(u, null, true));
        String name = jail;
        Player p = t.online();
        Runnable done = () -> { // comme /jail : la prison n'est notée qu'une fois le joueur arrivé
            u.setJailed(true);
            u.setJail(null);
            u.setJail(name);
            if (until > 0) {
                u.setJailTimeout(until);
                if (ess.getSettings().isJailOnlineTime() && p != null) {
                    u.setOnlineJailedTime(p.getStatistic(Statistic.PLAY_ONE_MINUTE) * 50L + secs * 1000);
                }
            }
        };
        if (p != null) {
            CompletableFuture<Boolean> f = new CompletableFuture<>();
            f.thenAccept(ok -> {
                if (Boolean.TRUE.equals(ok)) {
                    done.run();
                }
            });
            ess.getJails().sendToJail(u, jail, f);
        } else {
            done.run(); // hors ligne : envoyé en prison à sa prochaine connexion
        }
        c.audit((secs > 0 ? "jailed for " + span(secs) + " in " : "jailed in ") + jail, t.name());
    }

    private Object home(Call c, Target t, String home, String what) throws Exception {
        User u = t.user();
        Location l = u.getHomes().stream().anyMatch(h -> h.equalsIgnoreCase(home)) ? homeAt(u, home) : null;
        if (l == null && !what.equals("delete")) {
            throw new Fail("home");
        }
        switch (what) {
            case "tp" -> {
                Player me = EssentialsPage.ingame(c);
                User mu = ess.getUser(me);
                if (mu != null) {
                    mu.setLastLocation();
                }
                me.teleportAsync(l);
                c.audit("teleported to", "home " + home + " of " + t.name());
            }
            case "delete" -> {
                try {
                    u.delHome(home);
                } catch (Exception e) {
                    throw new Fail("home");
                }
                c.audit("deleted home " + home + " of", t.name());
            }
            default -> throw new Fail(404, "route");
        }
        return player(c, t.name());
    }

    private static Location homeAt(User u, String home) {
        try {
            Location l = u.getHome(home);
            if (l == null || l.getWorld() == null) {
                throw new Fail("world");
            }
            return l;
        } catch (Fail f) {
            throw f;
        } catch (Exception e) {
            throw new Fail("world");
        }
    }

    private Object ban(Call c) {
        String name = Page.playerName(c.str("player"));
        Player p = Bukkit.getPlayerExact(name);
        OfflinePlayer op = p != null ? p : Bukkit.getOfflinePlayerIfCached(name);
        if (op == null) {
            throw new Fail("nouser");
        }
        if (op.isBanned()) {
            throw new Fail("banned");
        }
        if (!c.full() && (op.isOp() || (p != null && p.hasPermission("essentials.ban.exempt")))) {
            throw new Fail(403, "exempt");
        }
        long secs = secs(c);
        String reason = reason(c, 200);
        Date until = secs > 0 ? new Date(System.currentTimeMillis() + secs * 1000) : null;
        String source = c.who() == null || c.who().isBlank() ? "NyxCore" : c.who();
        if (p != null) {
            p.ban(reason, until, source, true); // banni et déconnecté avec le message du serveur
        } else {
            op.ban(reason, until, source);
        }
        String n = op.getName() != null ? op.getName() : name;
        c.audit(secs > 0 ? "banned for " + span(secs) : "banned", n);
        return null;
    }

    /* ---------- outils ---------- */

    private static boolean mutedNow(User u) {
        return u.isMuted() && (u.getMuteTimeout() <= 0 || u.getMuteTimeout() > System.currentTimeMillis());
    }

    /** Joueur protégé (permission d'exemption, ou opérateur) : seulement pour une session qui a tous les droits. */
    private static void exempt(Call c, Target t, String perm) {
        if (c.full()) {
            return;
        }
        if (t.off().isOp() || (t.online() != null && t.online().hasPermission(perm))) {
            throw new Fail(403, "exempt");
        }
    }

    private static long secs(Call c) {
        return (long) Page.num(c.str("secs", "0"), 0, MAX_SECS);
    }

    private static String reason(Call c, int max) {
        String r = c.str("reason", "").strip();
        Page.text(r, max);
        return r.isEmpty() ? null : r;
    }

    /** Surnom : codes &amp; acceptés, vérifié comme /nick (longueur sans les codes, motif et liste noire d'Essentials) ; vide = retiré. */
    private String nick(String raw) {
        raw = raw == null ? "" : raw.strip();
        if (raw.isEmpty() || raw.equalsIgnoreCase("off")) {
            return null;
        }
        Page.text(raw, 64);
        String col = raw.replaceAll("&([0-9a-fk-orA-FK-OR])", "§$1");
        String bare = col.replaceAll("§[0-9a-fk-orA-FK-OR]", "");
        int max = ess.getSettings().getMaxNickLength();
        if (bare.isEmpty() || (max > 0 && bare.length() > max) || bare.indexOf('&') >= 0 || bare.indexOf('§') >= 0) {
            throw new Fail("nick");
        }
        String rx = ess.getSettings().getNickRegex();
        if (rx != null && !rx.isBlank() && !col.matches(rx)) {
            throw new Fail("nick");
        }
        if (ess.getSettings().getNickBlacklist().stream().anyMatch(b -> b.test(bare))) {
            throw new Fail("nick");
        }
        return col;
    }

    /** Lance l'événement d'Essentials ; un autre plugin peut l'annuler. */
    private static void fire(Event e) {
        Bukkit.getPluginManager().callEvent(e);
        if (e instanceof Cancellable x && x.isCancelled()) {
            throw new Fail("cancelled");
        }
    }

    /** Durée courte pour le journal : « 30 min », « 6 h », « 7 d ». */
    static String span(long secs) {
        if (secs % 86_400 == 0) {
            return secs / 86_400 + " d";
        }
        if (secs % 3_600 == 0) {
            return secs / 3_600 + " h";
        }
        if (secs % 60 == 0) {
            return secs / 60 + " min";
        }
        return secs + " s";
    }

    /** Adresse abrégée pour qui n'a pas tous les droits : 192.168.•.• */
    private static String mask(String ip) {
        if (ip.indexOf(':') >= 0) {
            String[] p = ip.split(":");
            return String.join(":", java.util.Arrays.copyOf(p, Math.min(3, p.length))) + ":…";
        }
        String[] p = ip.split("\\.");
        return p.length == 4 ? p[0] + "." + p[1] + ".•.•" : "•";
    }
}
