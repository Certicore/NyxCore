package fr.nyxstudio.nyxcore;

import fr.nyxstudio.nyxcore.data.Announcer;
import fr.nyxstudio.nyxcore.data.Audit;
import fr.nyxstudio.nyxcore.data.ConsoleBuffer;
import fr.nyxstudio.nyxcore.data.Sampler;
import fr.nyxstudio.nyxcore.data.Textures;
import fr.nyxstudio.nyxcore.integrations.Integrations;
import fr.nyxstudio.nyxcore.web.Access;
import fr.nyxstudio.nyxcore.web.Auth;
import fr.nyxstudio.nyxcore.web.WebServer;
import java.io.File;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.UnknownHostException;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.logging.Level;
import net.kyori.adventure.text.minimessage.MiniMessage;
import org.bukkit.Bukkit;
import org.bukkit.command.CommandSender;
import org.bukkit.command.PluginCommand;
import org.bukkit.configuration.file.YamlConfiguration;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * NyxCore : le panneau web gratuit de la Nyx Suite. Le plugin sert lui-même l'interface ({@code web/} dans le jar,
 * copiée de {@code ../panel}) et son API JSON sur un petit serveur web intégré ; on s'y connecte par un lien à usage
 * unique donné par {@code /nyx panel}.
 */
public final class NyxCore extends JavaPlugin implements Listener {

    /**
     * Réglages lus par les fils du serveur web : copiés ici à l'activation et à chaque {@code /nyx reload}, parce que la
     * config de Bukkit n'est pas sûre entre fils (le fil principal l'écrit pour les annonces et le MOTD).
     */
    public record WebSettings(int port, String bind, String publicUrl, int linkSeconds, int sessionHours, boolean secureCookie,
                              boolean lockIp, boolean trustProxy, Set<String> trustedProxies, String language, String design, boolean mojang) {
        /** Un cookie par port (deux services sur la même machine ne se le volent pas) ; {@code __Host-} derrière HTTPS. */
        public String cookieName() {
            return (secureCookie ? "__Host-" : "") + "nyxcore_" + port;
        }
    }

    private volatile WebSettings settings;
    /** {@code panel.public-url} réglée par l'admin ; serveur derrière BungeeCord ou Velocity (lus à chaque reload). */
    private volatile boolean publicUrlSet, behindProxy;
    /** Les noms par lesquels les joueurs rejoignent se résolvent-ils ? (une recherche DNS par nom, faite à l'arrivée) */
    private final Map<String, Boolean> resolvable = new ConcurrentHashMap<>();

    private final ConsoleBuffer console = new ConsoleBuffer();
    private Sampler sampler;
    private Audit audit;
    private Access access;
    private Auth auth;
    private Textures textures;
    private Announcer announcer;
    private Integrations integrations;
    private Messages messages;
    private WebServer web;
    private fr.nyxstudio.nyxcore.perf.Perf perf;

    @Override
    public void onLoad() {
        // serveur web du JDK : délai pour lire une requête et pour répondre, plafond de connexions (lus une seule fois
        // par JVM, quand le premier HttpServer est créé : on les pose le plus tôt possible)
        System.getProperties().putIfAbsent("sun.net.httpserver.maxReqTime", "10");
        System.getProperties().putIfAbsent("sun.net.httpserver.maxRspTime", "60");
        System.getProperties().putIfAbsent("jdk.httpserver.maxConnections", "256");
    }

    @Override
    public void onEnable() {
        saveDefaultConfig();
        snapshot();
        console.attach();
        audit = new Audit(this);
        access = new Access(this);
        auth = new Auth(this, access);
        sampler = new Sampler(this);
        sampler.start();
        applySavedMotd();
        textures = new Textures(this);
        textures.start();
        announcer = new Announcer(this);
        announcer.reload();
        integrations = new Integrations(getLogger());
        integrations.init();
        perf = new fr.nyxstudio.nyxcore.perf.Perf(this);
        boolean up = startWeb();
        getServer().getPluginManager().registerEvents(this, this);
        PluginCommand cmd = getCommand("nyx");
        if (cmd != null) {
            PanelCommand handler = new PanelCommand(this);
            cmd.setExecutor(handler);
            cmd.setTabCompleter(handler);
        }
        // texte ASCII : la console Windows d'un hébergeur n'affiche pas toujours « · »
        getLogger().info("NyxCore " + getPluginMeta().getVersion() + " enabled - " + (up ? "panel on " + publicUrl() : "panel OFF (see the error above)"));
        if (publicUrl().startsWith("http://") && !publicUrl().matches("http://(localhost|127\\.0\\.0\\.1)(:\\d+)?")) {
            getLogger().warning("The panel is reached over plain HTTP. For access from the Internet, put it behind HTTPS "
                    + "(reverse proxy: see the NyxCore guide) and set panel.public-url to the https:// address.");
        }
    }

    @Override
    public void onDisable() {
        if (perf != null) {
            perf.stop();
        }
        if (announcer != null) {
            announcer.stop();
        }
        if (web != null) {
            web.stop();
        }
        console.detach();
    }

    private boolean startWeb() {
        web = new WebServer(this);
        try {
            web.start();
            return true;
        } catch (java.net.BindException e) {
            // cas le plus courant (deuxième serveur sur la machine, autre programme) : un message clair, sans pile d'appels
            getLogger().severe("Cannot start the panel web server: port " + port() + " is already used by another program or server. "
                    + "Set another panel.port in plugins/NyxCore/config.yml, then run /nyx reload.");
        } catch (IOException e) {
            getLogger().log(Level.SEVERE, "Cannot start the panel web server on port " + port() + ": " + e.getMessage()
                    + ". Check panel.port and panel.bind in config.yml, then run /nyx reload.", e);
        }
        return false;
    }

    /**
     * {@code /nyx reload} : relit config.yml ; relance le serveur web si son port ou son adresse change, ou s'il n'avait
     * pas pu démarrer (port libéré entre-temps).
     */
    public void reload() {
        String before = settings.port() + "|" + settings.bind();
        reloadConfig();
        snapshot();
        access.load();
        announcer.reload();
        if (!before.equals(settings.port() + "|" + settings.bind()) || !web.running()) {
            web.stop();
            if (startWeb()) {
                getLogger().info("Panel web server started on " + publicUrl());
            }
        } else {
            web.refresh();
        }
    }

    /** Le serveur web du panneau tourne (false si son port était pris). */
    public boolean webRunning() {
        return web != null && web.running();
    }

    /** Le MOTD changé depuis le panneau est gardé dans config.yml et remis à chaque démarrage. */
    private void applySavedMotd() {
        String motd = getConfig().getString("saved.motd", "");
        if (!motd.isBlank()) {
            Bukkit.motd(fr.nyxstudio.nyxcore.data.SafeText.SAFE.deserialize(motd));
        }
    }

    private void snapshot() {
        String url = computePublicUrl();
        publicUrlSet = !getConfig().getString("panel.public-url", "").isBlank();
        behindProxy = detectProxy();
        String sc = getConfig().getString("panel.secure-cookie", "auto").toLowerCase();
        String lock = getConfig().getString("panel.lock-session-ip", "auto").toLowerCase();
        Set<String> proxies = new LinkedHashSet<>(List.of("127.0.0.1", "0:0:0:0:0:0:0:1", "::1"));
        proxies.addAll(getConfig().getStringList("panel.trusted-proxies"));
        settings = new WebSettings(getConfig().getInt("panel.port", 8199), getConfig().getString("panel.bind", ""), url,
                Math.max(10, getConfig().getInt("panel.link-seconds", 120)), Math.max(1, getConfig().getInt("panel.session-hours", 12)),
                sc.equals("true") || (sc.equals("auto") && url.startsWith("https://")),
                lock.equals("true") || (lock.equals("auto") && url.startsWith("http://")),
                getConfig().getBoolean("panel.trust-proxy", false), Set.copyOf(proxies),
                Messages.language(getConfig().getString("panel.language", "en")),
                design(getConfig().getString("panel.design", "new")), getConfig().getBoolean("textures.download", true));
        messages = new Messages(settings.language());
    }

    /** {@code panel.design} : {@code classic} rend l'ancienne interface ; toute autre valeur (ou une clé absente, config d'avant) la nouvelle. */
    private static String design(String value) {
        return value != null && value.trim().equalsIgnoreCase("classic") ? "classic" : "new";
    }

    public WebSettings settings() {
        return settings;
    }

    /** Plugins reconnus et branchés (Vault, Essentials, LuckPerms, WorldGuard, MythicMobs, Oraxen). */
    public Integrations integrations() {
        return integrations;
    }

    /** Langue par défaut du panneau et des messages : {@code en}, {@code fr}, {@code es} ou {@code de} ({@code panel.language}). */
    public String language() {
        return settings.language();
    }

    /** Un message du plugin dans cette langue ({@code lang/<langue>.properties}), {@code {nom}} remplacés. */
    String msg(String key, Object... vars) {
        return messages.get(key, vars);
    }

    /** Cookie {@code Secure} : {@code panel.secure-cookie} true / false, ou auto (si public-url commence par https://). */
    public boolean secureCookie() {
        return settings.secureCookie();
    }

    public int port() {
        return settings.port();
    }

    public String publicUrl() {
        return settings.publicUrl();
    }

    /**
     * Début du lien {@code /nyx panel} pour cet envoyeur. {@code panel.public-url} réglée : toujours elle. Sinon, pour un
     * joueur, l'adresse par laquelle il a rejoint (hôte virtuel) et le port du panneau : le lien marche alors sans réglage
     * sur une machine dont le port est ouvert. Repli sur {@link #publicUrl()} (server-ip, sinon localhost) derrière un proxy
     * (l'hôte serait celui du proxy) ou quand ce nom ne se résout pas : un joueur qui tape une IP envoie le nom inverse de
     * cette IP, qui peut ne mener nulle part (fiche Doc_projets « hôte virtuel »).
     */
    public String linkBase(CommandSender sender) {
        if (publicUrlSet || behindProxy || !(sender instanceof Player p)) {
            return publicUrl();
        }
        String host = joinHost(p.getVirtualHost());
        if (host == null || !resolvable.computeIfAbsent(host, this::resolves)) {
            return publicUrl();
        }
        return "http://" + (host.contains(":") ? "[" + host + "]" : host) + ":" + port();
    }

    /** Recherche DNS du nom d'arrivée hors du fil principal : {@code /nyx panel} n'attend jamais le réseau. */
    @EventHandler(priority = EventPriority.MONITOR)
    public void onJoin(PlayerJoinEvent e) {
        String host = joinHost(e.getPlayer().getVirtualHost());
        if (host != null && !publicUrlSet && !behindProxy && !resolvable.containsKey(host)) {
            Bukkit.getScheduler().runTaskAsynchronously(this, () -> resolvable.computeIfAbsent(host, this::resolves));
        }
    }

    /** Nom (ou IP) que le client a envoyé en rejoignant, nettoyé ; null s'il est vide ou contient autre chose qu'une adresse. */
    private static String joinHost(InetSocketAddress virtualHost) {
        if (virtualHost == null) {
            return null;
        }
        String h = virtualHost.getHostString();
        int nul = h.indexOf('\0'); // clients moddés : des données après l'adresse
        if (nul >= 0) {
            h = h.substring(0, nul);
        }
        if (h.startsWith("[") && h.endsWith("]")) {
            h = h.substring(1, h.length() - 1);
        }
        if (h.endsWith(".")) {
            h = h.substring(0, h.length() - 1);
        }
        return h.matches("[A-Za-z0-9.:-]{1,253}") ? h : null;
    }

    private boolean resolves(String host) {
        try {
            InetAddress.getByName(host);
            return true;
        } catch (UnknownHostException e) {
            getLogger().warning("Players join through '" + host + "', which does not resolve: /nyx panel links use " + publicUrl()
                    + " instead. Set panel.public-url if the link does not open.");
            return false;
        }
    }

    /** BungeeCord (spigot.yml) ou Velocity (paper-global.yml) : les joueurs passent par un proxy, pas par cette machine. */
    private boolean detectProxy() {
        try {
            if (Bukkit.spigot().getConfig().getBoolean("settings.bungeecord", false)) {
                return true;
            }
            File paper = new File("config", "paper-global.yml");
            return paper.isFile() && YamlConfiguration.loadConfiguration(paper).getBoolean("proxies.velocity.enabled", false);
        } catch (RuntimeException e) {
            return false;
        }
    }

    private String computePublicUrl() {
        String url = getConfig().getString("panel.public-url", "");
        if (!url.isBlank()) {
            return url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
        }
        String ip = Bukkit.getIp();
        return "http://" + (ip == null || ip.isBlank() ? "localhost" : ip) + ":" + getConfig().getInt("panel.port", 8199);
    }

    /** Exécute sur le fil principal du serveur et attend le résultat (5 s au plus). */
    public <T> T sync(Callable<T> task) throws Exception {
        if (Bukkit.isPrimaryThread()) {
            return task.call();
        }
        Future<T> f = Bukkit.getScheduler().callSyncMethod(this, () -> {
            try {
                return task.call();
            } catch (Error e) {
                throw new RuntimeException(e); // Bukkit ne retient que les Exception : sinon un plugin trop différent passerait pour un « ok »
            }
        });
        try {
            return f.get(5, TimeUnit.SECONDS);
        } catch (TimeoutException e) {
            f.cancel(false); // sinon la tâche partirait plus tard, et deux fois si l'utilisateur réessaie
            throw e;
        }
    }

    public ConsoleBuffer console() {
        return console;
    }

    public Sampler sampler() {
        return sampler;
    }

    public fr.nyxstudio.nyxcore.perf.Perf perf() {
        return perf;
    }

    public Audit audit() {
        return audit;
    }

    public Auth auth() {
        return auth;
    }

    /** Mots de passe du panneau et onglets coupés (page Accès). */
    public Access access() {
        return access;
    }

    public Textures textures() {
        return textures;
    }

    public Announcer announcer() {
        return announcer;
    }
}
