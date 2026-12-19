package fr.nyxstudio.nyxcore.web;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import fr.nyxstudio.nyxcore.NyxCore;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.net.InetSocketAddress;
import com.google.gson.JsonParseException;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeoutException;
import java.util.logging.Level;

/**
 * Le serveur web intégré : l'interface ({@code web/} du jar), la connexion ({@code /login}, par lien ou par mot de passe) et
 * l'API ({@code /api/...}, voir {@link Api}). Aucun service externe.
 */
public final class WebServer {

    private static final Map<String, String> TYPES = Map.ofEntries(
            Map.entry("html", "text/html; charset=utf-8"), Map.entry("css", "text/css; charset=utf-8"),
            Map.entry("js", "text/javascript; charset=utf-8"), Map.entry("json", "application/json; charset=utf-8"),
            Map.entry("png", "image/png"), Map.entry("jpg", "image/jpeg"), Map.entry("jpeg", "image/jpeg"),
            Map.entry("webp", "image/webp"), Map.entry("svg", "image/svg+xml"), Map.entry("ico", "image/x-icon"),
            Map.entry("woff2", "font/woff2"), Map.entry("woff", "font/woff"));

    /** Liens faux tolérés par adresse IP sur 10 minutes ; au-delà, /login répond « trop de tentatives » (un vrai lien passe toujours). */
    private static final int MAX_FAILURES = 10;
    /** Mots de passe faux tolérés sur 10 minutes pour un même pseudo, d'où qu'ils viennent (le lien de /nyx panel marche toujours). */
    private static final int MAX_NAME = 30;

    private final NyxCore plugin;
    private final Api api;
    private final Limiter limiter;
    private volatile long lastWarning;
    private volatile long lastWrong;
    private HttpServer http;
    private ExecutorService workers;

    public WebServer(NyxCore plugin) {
        this.plugin = plugin;
        this.limiter = new Limiter();
        this.api = new Api(plugin, limiter);
    }

    public void start() throws IOException {
        NyxCore.WebSettings set = plugin.settings();
        refresh();
        String bind = set.bind();
        int port = set.port();
        http = HttpServer.create(bind.isBlank() ? new InetSocketAddress(port) : new InetSocketAddress(bind, port), 0);
        http.createContext("/", this::serve);
        // un fil virtuel par requête : une connexion lente n'en bloque pas d'autres (délais et plafond : NyxCore#onLoad)
        workers = Executors.newVirtualThreadPerTaskExecutor();
        http.setExecutor(workers);
        http.start();
    }

    /** Réglages relus à chaque {@code /nyx reload} sans relancer le serveur (proxy de confiance). */
    public void refresh() {
        Http.trustProxy = plugin.settings().trustProxy();
        Http.trustedProxies = plugin.settings().trustedProxies();
    }

    public boolean running() {
        return http != null;
    }

    public void stop() {
        if (http != null) {
            http.stop(0);
            http = null;
        }
        if (workers != null) {
            workers.shutdownNow();
        }
    }

    private void serve(HttpExchange ex) throws IOException {
        // les catch sont à l'intérieur du try (ex) : sinon l'échange serait déjà fermé quand ils répondent
        try (ex) {
            try {
                String path = ex.getRequestURI().getPath();
                if (path.startsWith("/api/")) {
                    api.handle(ex, path.substring(5));
                } else if (path.equals("/login")) {
                    login(ex);
                } else if (path.equals("/signin")) {
                    // ce que la page de connexion doit savoir avant qu'on soit connecté : y a-t-il un formulaire, quelle langue
                    Http.json(ex, 200, Map.of("password", plugin.access().passwords(), "language", plugin.language()));
                } else {
                    file(ex, path);
                }
            } catch (TimeoutException e) {
                reply(ex, 503, "busy"); // le fil principal du serveur n'a pas répondu à temps (la tâche est annulée)
            } catch (IllegalArgumentException | JsonParseException | IllegalStateException e) { // InvalidPathException en fait partie
                reply(ex, 400, "bad_request"); // requête mal formée : pas de pile d'appels dans la console
            } catch (Exception e) {
                long now = System.currentTimeMillis();
                if (now - lastWarning > 60_000L) { // au plus un avertissement par minute
                    lastWarning = now;
                    plugin.getLogger().log(Level.WARNING, "Panel request failed: " + ex.getRequestURI().getPath(), e);
                }
                reply(ex, 500, "internal");
            }
        }
    }

    private static void reply(HttpExchange ex, int status, String code) {
        try {
            Http.error(ex, status, code);
        } catch (IOException | RuntimeException ignored) {
            // la réponse était peut-être déjà partie
        }
    }

    /**
     * Le lien de {@code /nyx panel}. En GET : une petite page ({@code enter.html}) qui renvoie le jeton en POST ; un
     * aperçu de lien (Discord, Slack…) ne fait que le GET et ne consomme donc pas le jeton. En POST : jeton contre
     * cookie de session.
     */
    private void login(HttpExchange ex) throws Exception {
        if (!ex.getRequestMethod().equals("POST")) {
            ex.getResponseHeaders().set("Cache-Control", "no-store");
            try (InputStream in = plugin.getResource("web/enter.html")) {
                Http.send(ex, 200, TYPES.get("html"), in == null ? new byte[0] : in.readAllBytes());
            }
            return;
        }
        if (!"1".equals(ex.getRequestHeaders().getFirst("X-NyxCore"))) {
            Http.error(ex, 403, "header");
            return;
        }
        com.google.gson.JsonObject body = Http.body(ex);
        String token = text(body, "t"), password = text(body, "password"), ip = Http.ip(ex);
        Auth.Login login = body.has("t") ? link(ex, token, password, ip) : password(ex, text(body, "name"), password, ip);
        if (login == null) {
            return; // déjà répondu
        }
        long now = System.currentTimeMillis();
        NyxCore.WebSettings set = plugin.settings();
        long maxAge = (login.session().expires() - now) / 1000;
        ex.getResponseHeaders().add("Set-Cookie", set.cookieName() + "=" + login.cookie() + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + maxAge
                + (set.secureCookie() ? "; Secure" : ""));
        plugin.audit().log(login.session().name(), switch (login.session().via()) {
            case Auth.PASSWORD -> "opened the panel with a password";
            case Auth.SHARED -> "opened the panel with the shared password";
            default -> "opened the panel";
        }, "", ip);
        // go : ouvrir directement une page du panneau (seulement un chemin interne : tout finit dans le fragment /#/)
        String go = body.has("go") && !body.get("go").isJsonNull() ? body.get("go").getAsString() : "";
        Http.json(ex, 200, Map.of("ok", true, "go", go.matches("[A-Za-z0-9/_-]{1,40}") ? go : "accueil"));
    }

    /** Connexion par lien. Un vrai lien passe toujours (192 bits, impossible à deviner) : seuls les liens faux sont comptés. */
    private Auth.Login link(HttpExchange ex, String token, String password, String ip) throws Exception {
        Auth.Extra extra = plugin.auth().extra(token);
        if (extra != null) { // réglage « demander aussi le mot de passe après /nyx panel »
            if (password == null || password.isEmpty()) {
                Http.json(ex, 401, Map.of("error", "password", "name", extra.name(), "kind", extra.kind()));
                return null;
            }
            String byIp = "p:" + Limiter.group(ip), byName = "n:" + extra.name().toLowerCase(java.util.Locale.ROOT);
            if (limiter.hit(byIp, MAX_FAILURES) | limiter.hit(byName, MAX_NAME)) {
                Http.error(ex, 429, "limited");
                return null;
            }
            if (!plugin.auth().matches(extra, password)) {
                plugin.audit().log(extra.name(), "typed a wrong panel password", "", ip);
                Http.error(ex, 401, "credentials");
                return null;
            }
            limiter.undo(byIp);
            limiter.undo(byName);
        }
        Auth.Login login = plugin.auth().consume(token, ip);
        if (login == null) {
            Http.error(ex, 401, limiter.hit("l:" + Limiter.group(ip), MAX_FAILURES) ? "limited" : "expired");
        }
        return login;
    }

    /** Connexion par pseudo et mot de passe (1.4) : comptée avant d'être vérifiée, pour que des essais en même temps comptent tous. */
    private Auth.Login password(HttpExchange ex, String name, String password, String ip) throws Exception {
        if (!plugin.access().passwords() || name == null || password == null || password.isEmpty() || name.length() > 64) {
            Http.error(ex, 401, plugin.access().passwords() ? "credentials" : "off");
            return null;
        }
        String byIp = "p:" + Limiter.group(ip), byName = "n:" + name.strip().toLowerCase(java.util.Locale.ROOT);
        if (limiter.hit(byIp, MAX_FAILURES) || limiter.hit(byName, MAX_NAME)) {
            Http.error(ex, 429, "limited");
            return null;
        }
        Auth.SignIn in = plugin.auth().signIn(name, password, ip);
        if (in.login() == null) {
            // dans le journal, sans le pseudo tapé (on tape parfois son mot de passe dans la mauvaise case), une fois toutes les 5 s au plus
            long now = System.currentTimeMillis();
            if (now - lastWrong > 5_000L) {
                lastWrong = now;
                boolean known = in.error().equals("no_access");
                plugin.audit().log(known ? name.strip() : "?", known ? "was refused: no panel permission" : "typed a wrong panel password", "", ip);
            }
            Http.error(ex, in.error().equals("no_access") ? 403 : 401, in.error());
            return null;
        }
        limiter.undo(byIp);
        limiter.undo(byName);
        return in.login();
    }

    private static String text(com.google.gson.JsonObject o, String key) {
        return o.has(key) && o.get(key).isJsonPrimitive() ? o.get(key).getAsString() : null;
    }

    private void file(HttpExchange ex, String path) throws IOException {
        if (path.equals("/") || path.isEmpty()) {
            path = "/index.html";
        }
        // panel.design : classic sert l'ancienne page d'entrée (classic.html) ; relu à chaque requête, donc dès /nyx reload
        if (path.equals("/index.html") && plugin.settings().design().equals("classic")) {
            path = "/classic.html";
        }
        if (path.contains("..")) {
            Http.error(ex, 400, "bad_path");
            return;
        }
        // textures de Minecraft : pas dans le jar, téléchargées chez Mojang par le plugin (voir Textures)
        if (path.startsWith("/assets/mc/")) {
            String rel = path.substring("/assets/mc/".length());
            if (rel.equals("textures.json")) {
                ex.getResponseHeaders().set("Cache-Control", "no-cache");
                Http.send(ex, 200, TYPES.get("json"), plugin.textures().index());
                return;
            }
            Path f = plugin.textures().file(rel);
            if (f == null) {
                Http.error(ex, 404, "not_found");
                return;
            }
            ex.getResponseHeaders().set("Cache-Control", "max-age=604800");
            Http.send(ex, 200, TYPES.getOrDefault(rel.substring(rel.lastIndexOf('.') + 1), "application/octet-stream"), Files.readAllBytes(f));
            return;
        }
        // développement seulement : NYXCORE_WEB_DIR = le dossier panel/ du dépôt, servi à la place du jar (retouches sans
        // recompiler). Jamais posée chez un acheteur ; le chemin reste enfermé dans ce dossier.
        String dev = System.getenv("NYXCORE_WEB_DIR");
        if (dev != null && !dev.isBlank()) {
            Path root = Path.of(dev).toAbsolutePath().normalize(), f = root.resolve(path.substring(1)).normalize();
            if (f.startsWith(root) && Files.isRegularFile(f)) {
                String ext = path.substring(path.lastIndexOf('.') + 1).toLowerCase();
                ex.getResponseHeaders().set("Cache-Control", "no-cache");
                Http.send(ex, 200, TYPES.getOrDefault(ext, "application/octet-stream"), Files.readAllBytes(f));
                return;
            }
        }
        try (InputStream in = plugin.getResource("web" + path)) {
            if (in == null) {
                Http.error(ex, 404, "not_found");
                return;
            }
            String ext = path.substring(path.lastIndexOf('.') + 1).toLowerCase();
            boolean code = ext.equals("html") || ext.equals("js") || ext.equals("css");
            ex.getResponseHeaders().set("Cache-Control", code ? "no-cache" : "max-age=86400");
            Http.send(ex, 200, TYPES.getOrDefault(ext, "application/octet-stream"), in.readAllBytes());
        }
    }
}
