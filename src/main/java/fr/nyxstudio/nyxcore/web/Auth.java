package fr.nyxstudio.nyxcore.web;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.reflect.TypeToken;
import fr.nyxstudio.nyxcore.NyxCore;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.logging.Level;
import org.bukkit.Bukkit;
import org.bukkit.OfflinePlayer;
import org.bukkit.command.CommandSender;
import org.bukkit.command.ConsoleCommandSender;
import org.bukkit.command.RemoteConsoleCommandSender;
import org.bukkit.entity.Player;

/**
 * Liens à usage unique et sessions du panneau. {@code /nyx panel} donne un jeton court ; ouvrir le lien le remplace par un
 * cookie de session. Depuis 1.4, un administrateur peut aussi régler des mots de passe (voir {@link Access}) : on entre alors
 * avec son pseudo et son mot de passe, sans passer par le jeu. Les droits du panneau sont ceux du joueur à l'entrée
 * (permissions {@code nyxcore.panel.*}), moins ce qui lui est coupé dans la page Accès ; la console a tous les droits.
 * <p>
 * Sécurité (revue du 2026-11-02) :
 * <ul>
 *   <li>seuls un joueur, la console et RCON reçoivent un lien (pas un bloc de commande ni un plugin qui lance la
 *       commande « en console ») ; la console s'appelle {@code [Console]}, qu'aucun pseudo ne peut porter ;</li>
 *   <li>un seul lien en attente par personne : un nouveau lien remplace le précédent ;</li>
 *   <li>les droits d'une session de joueur sont revérifiés toutes les 30 s : retirés s'il a perdu la permission
 *       (s'il est en ligne), session fermée s'il est banni ;</li>
 *   <li>option {@code panel.lock-session-ip} : la session ne marche que depuis l'adresse qui l'a ouverte ;</li>
 *   <li>les sessions survivent à un redémarrage dans {@code sessions.json}, qui ne contient que l'empreinte SHA-256
 *       des cookies (droits 600 sous Linux).</li>
 * </ul>
 */
public final class Auth {

    /** Pages et actions du panneau, chacune derrière sa permission. */
    public static final List<String> RIGHTS = List.of("players", "players.manage", "players.give", "players.gamemode",
            "players.money", "players.groups", "regions", "mobs", "console", "console.execute", "settings", "audit", "modules",
            // pages de gestion des intégrations (1.3) : une permission par plugin
            "integ.mythicmobs", "integ.oraxen", "integ.worldguard", "integ.essentials", "integ.vault", "integ.luckperms",
            "integ.modelengine", "integ.citizens", "integ.nexo", "integ.itemsadder", "integ.worldedit", "integ.coreprotect",
            "integ.multiverse", "integ.placeholderapi", "integ.decentholograms", "integ.shopkeepers", "integ.mmoitems",
            // l'Atelier, assistant de création rapide des pages Oraxen, Nexo et ItemsAdder (1.3) : en plus du droit de la page
            "items.create",
            // performance (1.3) : voir et analyser ; appliquer des optimisations
            "perf", "perf.fix");
    public static final String CONSOLE = "[Console]";
    public static final String RCON = "[RCON]";
    private static final long RECHECK = 30_000L;

    /** Comment la session s'est ouverte : lien de {@code /nyx panel}, mot de passe personnel, mot de passe commun des opérateurs. */
    public static final String LINK = "link", PASSWORD = "password", SHARED = "shared";

    /**
     * Une session ouverte ; {@code key} est l'empreinte du cookie, jamais le cookie lui-même. Gardée avec les droits d'entrée ;
     * ce que voit l'API ({@link #recheck}, {@link #list}) a déjà les coupures de la page Accès retirées.
     */
    public record Session(String key, String name, UUID uuid, Set<String> rights, long created, long expires, String ip, String via) {
        public boolean can(String right) {
            return rights.contains(right);
        }

        /**
         * Tous les droits du panneau (la console, un admin) : voit les IP en clair et règle la page Accès. Jamais avec le mot
         * de passe commun : on sait que c'est un opérateur, pas lequel.
         */
        public boolean full() {
            return !shared() && rights.containsAll(RIGHTS);
        }

        public boolean shared() {
            return SHARED.equals(via);
        }

        Session with(Set<String> other) {
            return other.equals(rights) ? this : new Session(key, name, uuid, Set.copyOf(other), created, expires, ip, via);
        }

        /** Identifiant court montré dans le panneau (début de l'empreinte). */
        public String shortId() {
            return key.substring(0, 12);
        }
    }

    /** Ce que reçoit le navigateur à l'ouverture du lien : le cookie, et la session qu'il ouvre. */
    public record Login(String cookie, Session session) { }

    /** Entrée par mot de passe : la session ouverte, ou pourquoi non ({@code credentials}, {@code no_access}). */
    public record SignIn(Login login, String error) { }

    private record Pending(String owner, String name, UUID uuid, Set<String> rights, long expires, boolean asked) { }

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();

    private final NyxCore plugin;
    private final Path file;
    private final SecureRandom random = new SecureRandom();
    private final Map<String, Pending> links = new ConcurrentHashMap<>();
    private final Map<String, Session> sessions = new ConcurrentHashMap<>();
    private final Map<String, Long> checked = new ConcurrentHashMap<>();
    private final Access access;

    public Auth(NyxCore plugin, Access access) {
        this.plugin = plugin;
        this.access = access;
        this.file = plugin.getDataFolder().toPath().resolve("sessions.json");
        load();
    }

    /** Nouveau lien pour {@code sender} ; renvoie le jeton à mettre dans l'adresse, ou {@code null} s'il n'y a pas droit. */
    public String issue(CommandSender sender) {
        String name;
        UUID uuid = null;
        if (sender instanceof Player p) {
            name = p.getName();
            uuid = p.getUniqueId();
        } else if (sender instanceof ConsoleCommandSender) {
            name = CONSOLE;
        } else if (sender instanceof RemoteConsoleCommandSender) {
            name = RCON;
        } else {
            return null;
        }
        Set<String> rights = new LinkedHashSet<>();
        for (String r : RIGHTS) {
            if (sender.hasPermission("nyxcore.panel." + r)) {
                rights.add(r);
            }
        }
        String owner = uuid != null ? uuid.toString() : name;
        long now = System.currentTimeMillis();
        links.values().removeIf(l -> l.expires < now || l.owner.equals(owner));
        String token = token();
        links.put(token, new Pending(owner, name, uuid, Set.copyOf(rights), now + plugin.settings().linkSeconds() * 1000L, false));
        return token;
    }

    /** Échange un jeton contre une session (une seule fois). {@code null} si le jeton est faux ou expiré. */
    public Login consume(String token, String ip) {
        Pending p = token == null ? null : links.remove(token);
        long now = System.currentTimeMillis();
        links.values().removeIf(l -> l.expires < now);
        if (p == null || p.expires < now) {
            return null;
        }
        return open(p.name, p.uuid, p.rights, ip, LINK);
    }

    private Login open(String name, UUID uuid, Set<String> rights, String ip, String via) {
        String cookie = token();
        long now = System.currentTimeMillis();
        Session s = new Session(hash(cookie), name, uuid, Set.copyOf(rights), now, now + plugin.settings().sessionHours() * 3_600_000L, ip, via);
        sessions.put(s.key, s);
        checked.put(s.key, now);
        save();
        return new Login(cookie, s);
    }

    /* ------------------------------------------------------------------ mots de passe (1.4) -- */

    /** Ce que le lien demande en plus, avec {@code access.askOnLink} : le mot de passe personnel, le commun, ou rien. */
    public record Extra(String name, UUID uuid, String kind) { }

    /**
     * Mot de passe à taper après ce lien (réglage « demander aussi après /nyx panel »), ou null. Le lien de la console ne
     * demande jamais rien : c'est la sortie de secours. La première question laisse trois minutes pour taper.
     */
    public Extra extra(String token) throws Exception {
        Pending p = token == null || !access.askOnLink() ? null : links.get(token);
        long now = System.currentTimeMillis();
        if (p == null || p.uuid == null || p.expires < now) {
            return null;
        }
        Access.Person person = access.person(p.uuid);
        String kind = person != null && person.password() ? PASSWORD
                : access.shared() && plugin.sync(() -> Bukkit.getOfflinePlayer(p.uuid).isOp()) ? SHARED : null;
        if (kind == null) {
            return null;
        }
        if (!p.asked) {
            links.replace(token, p, new Pending(p.owner, p.name, p.uuid, p.rights, Math.max(p.expires, now + 180_000L), true));
        }
        return new Extra(p.name, p.uuid, kind);
    }

    /** Le mot de passe demandé après le lien est-il le bon ? */
    public boolean matches(Extra x, String password) throws InterruptedException {
        return x.kind.equals(PASSWORD) ? access.matchPerson(access.person(x.uuid), password) : access.matchShared(password);
    }

    private record Who(UUID uuid, String name) { }

    /**
     * Entrée avec un pseudo et un mot de passe. Le mot de passe personnel d'abord ; qui n'en a pas peut entrer avec le mot de
     * passe commun, s'il est opérateur. La réponse ne dit jamais si c'est le pseudo ou le mot de passe qui est faux.
     */
    public SignIn signIn(String name, String password, String ip) throws Exception {
        String typed = name == null ? "" : name.strip();
        boolean plausible = typed.matches("[.*]?[A-Za-z0-9_]{1,16}");
        Who[] found = plugin.sync(() -> {
            Who person = null, op = null;
            if (plausible) {
                // le pseudo d'aujourd'hui avant celui qui est noté (quelqu'un d'autre a pu reprendre un ancien pseudo)
                for (Access.Person p : access.people()) {
                    String now = p.password() ? Bukkit.getOfflinePlayer(p.uuid()).getName() : null;
                    if (p.password() && typed.equalsIgnoreCase(now)) {
                        person = new Who(p.uuid(), now);
                    } else if (p.password() && person == null && typed.equalsIgnoreCase(p.name())) {
                        person = new Who(p.uuid(), p.name());
                    }
                }
                for (OfflinePlayer o : Bukkit.getOperators()) {
                    if (typed.equalsIgnoreCase(o.getName())) {
                        op = new Who(o.getUniqueId(), o.getName());
                    }
                }
            }
            return new Who[] {person, op};
        });
        Who who = found[0] != null ? found[0] : found[1];
        // le pseudo d'un opérateur qui a son propre mot de passe n'ouvre jamais avec le commun
        Access.Person account = who == null ? null : access.person(who.uuid);
        boolean personal = account != null && account.password();
        boolean ok = personal ? access.matchPerson(account, password)
                : who != null ? access.matchShared(password) : access.matchPerson(null, password);
        if (!ok) {
            return new SignIn(null, "credentials");
        }
        Set<String> rights = rightsOf(who.uuid);
        if (rights == null) {
            return new SignIn(null, "no_access");
        }
        return new SignIn(open(who.name, who.uuid, rights, ip, personal ? PASSWORD : SHARED), null);
    }

    /**
     * Les droits du panneau d'un joueur, même hors du jeu ; null s'il ne peut pas l'ouvrir (banni, ou sans la permission
     * {@code nyxcore.panel}). En ligne : ses permissions. Sinon LuckPerms s'il est là, et à défaut « est-il opérateur ».
     * À appeler hors du fil principal : LuckPerms peut aller lire sa base.
     */
    public Set<String> rightsOf(UUID uuid) throws Exception {
        boolean[] op = new boolean[2]; // opérateur, banni
        Set<String> online = plugin.sync(() -> {
            OfflinePlayer o = Bukkit.getOfflinePlayer(uuid);
            op[0] = o.isOp();
            op[1] = o.isBanned();
            return o.getPlayer() == null ? null : granted(o.getPlayer());
        });
        if (op[1]) {
            return null;
        }
        if (online != null) {
            return online.remove("") ? online : null;
        }
        fr.nyxstudio.nyxcore.integrations.Integrations.Groups g = plugin.integrations().groups();
        Set<String> out = new LinkedHashSet<>();
        Map<String, Boolean> known = g == null ? Map.of() : g.permissions(uuid, op[0], nodes());
        if (!known.getOrDefault("nyxcore.panel", op[0])) {
            return null;
        }
        for (String r : RIGHTS) {
            if (known.getOrDefault("nyxcore.panel." + r, op[0])) {
                out.add(r);
            }
        }
        return out;
    }

    private static List<String> nodes() {
        List<String> out = new ArrayList<>();
        out.add("nyxcore.panel");
        RIGHTS.forEach(r -> out.add("nyxcore.panel." + r));
        return out;
    }

    /** Droits d'un joueur en ligne, plus "" s'il peut ouvrir le panneau. */
    private static Set<String> granted(Player p) {
        Set<String> out = new LinkedHashSet<>();
        if (p.hasPermission("nyxcore.panel")) {
            out.add("");
        }
        for (String r : RIGHTS) {
            if (p.hasPermission("nyxcore.panel." + r)) {
                out.add(r);
            }
        }
        return out;
    }

    /** Cette session telle que l'API la voit : droits d'entrée moins les coupures de la page Accès. */
    private Session reduced(Session s) {
        return s.uuid == null ? s : s.with(access.reduce(s.uuid, s.shared(), s.rights));
    }

    /** Ferme les sessions ouvertes avec le mot de passe de cette personne (il vient de changer), sauf {@code except}. */
    public void closePassword(UUID uuid, Session except) {
        if (sessions.values().removeIf(s -> PASSWORD.equals(s.via) && uuid.equals(s.uuid) && (except == null || !s.key.equals(except.key)))) {
            save();
        }
    }

    /** Ferme toutes les sessions ouvertes avec le mot de passe commun. */
    public void closeShared() {
        if (sessions.values().removeIf(Session::shared)) {
            save();
        }
    }

    /** La session de ce cookie vue depuis {@code ip}, ou {@code null}. */
    public Session session(String cookie, String ip) {
        if (cookie == null) {
            return null;
        }
        String key = hash(cookie);
        Session s = sessions.get(key);
        if (s == null) {
            return null;
        }
        if (s.expires < System.currentTimeMillis()) {
            sessions.remove(key);
            save();
            return null;
        }
        if (plugin.settings().lockIp() && !Objects.equals(s.ip, ip)) {
            return null;
        }
        return s;
    }

    /**
     * La session telle que l'API doit la voir, ou {@code null} si elle vient d'être fermée. Revérifiée au plus toutes les 30 s
     * pour un joueur : banni = fermée ; on retire les droits dont il n'a plus la permission (jamais on n'en ajoute), en ligne,
     * ou même hors du jeu s'il est entré avec un mot de passe ; plus opérateur = le mot de passe commun ne vaut plus rien.
     */
    public Session recheck(Session s) throws Exception {
        if (s == null || s.uuid == null) {
            return s;
        }
        long now = System.currentTimeMillis();
        Long last = checked.get(s.key);
        if (last != null && now - last < RECHECK) {
            return reduced(s);
        }
        checked.put(s.key, now);
        boolean linked = !PASSWORD.equals(s.via) && !s.shared();
        Set<String> rights;
        if (linked) {
            rights = plugin.sync(() -> {
                OfflinePlayer op = Bukkit.getOfflinePlayer(s.uuid);
                if (op.isBanned()) {
                    return null;
                }
                Player online = op.getPlayer();
                if (online == null) {
                    return s.rights;
                }
                Set<String> keep = new LinkedHashSet<>(s.rights);
                keep.retainAll(granted(online));
                return keep;
            });
        } else {
            try {
                rights = s.shared() && !plugin.sync(() -> Bukkit.getOfflinePlayer(s.uuid).isOp()) ? null : rightsOf(s.uuid);
            } catch (IllegalStateException e) {
                rights = s.rights; // LuckPerms ne répond pas : on revérifiera dans 30 s
            }
            if (rights != null) {
                Set<String> keep = new LinkedHashSet<>(s.rights);
                keep.retainAll(rights);
                rights = keep;
            }
        }
        if (rights == null) {
            sessions.remove(s.key);
            save();
            return null;
        }
        Session kept = s.with(rights);
        if (kept != s && sessions.replace(s.key, s, kept)) {
            save();
        }
        return sessions.containsKey(s.key) ? reduced(kept) : null;
    }

    /** Ferme la session de ce cookie (déconnexion). */
    public void close(String cookie) {
        if (cookie != null && sessions.remove(hash(cookie)) != null) {
            save();
        }
    }

    /** Session par identifiant court, ou {@code null}. */
    public Session byShortId(String shortId) {
        for (Session s : sessions.values()) {
            if (s.shortId().equals(shortId)) {
                return reduced(s);
            }
        }
        return null;
    }

    /** {@code caller} peut fermer {@code target} : seulement si les droits de la cible sont inclus dans les siens. */
    public static boolean canClose(Session caller, Session target) {
        return caller.rights.containsAll(target.rights) && (caller.full() || !target.full());
    }

    public void close(Session s) {
        if (sessions.remove(s.key) != null) {
            save();
        }
    }

    /** Ferme toutes les sessions d'un nom (ou toutes avec {@code null}) ; renvoie combien. */
    public int closeAll(String name) {
        int before = sessions.size();
        sessions.values().removeIf(s -> name == null || s.name.equalsIgnoreCase(name));
        int closed = before - sessions.size();
        if (closed > 0) {
            save();
        }
        return closed;
    }

    /** Sessions ouvertes, la plus récente d'abord. */
    public List<Session> list() {
        purge();
        List<Session> out = new ArrayList<>(sessions.values().stream().map(this::reduced).toList());
        out.sort(Comparator.comparingLong(Session::created).reversed());
        return out;
    }

    public int open() {
        purge();
        return sessions.size();
    }

    private void purge() {
        long now = System.currentTimeMillis();
        if (sessions.values().removeIf(s -> s.expires < now)) {
            save();
        }
    }

    private void load() {
        if (!Files.isRegularFile(file)) {
            return;
        }
        try {
            List<Session> saved = GSON.fromJson(Files.readString(file, StandardCharsets.UTF_8), new TypeToken<List<Session>>() { }.getType());
            long now = System.currentTimeMillis();
            if (saved != null) {
                for (Session s : saved) {
                    if (s != null && s.key != null && s.expires > now) {
                        sessions.put(s.key, new Session(s.key, s.name, s.uuid, s.rights == null ? Set.of() : Set.copyOf(s.rights), s.created, s.expires, s.ip,
                                s.via == null ? LINK : s.via)); // sessions d'avant 1.4 : toutes par lien
                    }
                }
            }
        } catch (Exception e) {
            plugin.getLogger().log(Level.WARNING, "Cannot read sessions.json: panel sessions start empty.", e);
        }
    }

    private synchronized void save() {
        try {
            Files.createDirectories(file.getParent());
            Path tmp = file.resolveSibling("sessions.json.tmp");
            Files.writeString(tmp, GSON.toJson(new ArrayList<>(sessions.values())), StandardCharsets.UTF_8);
            ownerOnly(tmp);
            Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            plugin.getLogger().log(Level.WARNING, "Cannot save sessions.json", e);
        }
    }

    /** Droits 600 sous Linux (le fichier contient des adresses IP) ; sans effet sous Windows. */
    static void ownerOnly(Path p) {
        try {
            Files.setPosixFilePermissions(p, PosixFilePermissions.fromString("rw-------"));
        } catch (UnsupportedOperationException | IOException ignored) {
            // système de fichiers sans droits POSIX
        }
    }

    private String token() {
        byte[] b = new byte[24];
        random.nextBytes(b);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
    }

    private static String hash(String cookie) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(cookie.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
