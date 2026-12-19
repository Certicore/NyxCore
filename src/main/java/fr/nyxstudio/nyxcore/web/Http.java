package fr.nyxstudio.nyxcore.web;

import com.google.gson.Gson;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Petits outils HTTP pour le serveur intégré du JDK. */
final class Http {

    static final Gson GSON = new Gson();
    /**
     * Tout est servi par le plugin : scripts, polices, styles et images viennent du panneau ; seuls les skins viennent de
     * Mojang. Les styles gardent 'unsafe-inline' (attributs style= des vues) ; aucun script écrit dans la page.
     */
    static final String CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://textures.minecraft.net; "
            + "font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
    /** {@code panel.trust-proxy} : l'IP du visiteur est la dernière de X-Forwarded-For (seulement derrière un proxy de confiance). */
    static volatile boolean trustProxy;
    /** Adresses des proxys de confiance : X-Forwarded-For n'est lu que pour les requêtes qui en viennent. */
    static volatile Set<String> trustedProxies = Set.of("127.0.0.1", "0:0:0:0:0:0:0:1", "::1");

    private Http() {
    }

    static void json(HttpExchange ex, int status, Object body) throws IOException {
        if (!ex.getResponseHeaders().containsKey("Cache-Control")) {
            ex.getResponseHeaders().set("Cache-Control", "no-store"); // réponses de l'API : jamais en cache
        }
        send(ex, status, "application/json; charset=utf-8", GSON.toJson(body).getBytes(StandardCharsets.UTF_8));
    }

    static void error(HttpExchange ex, int status, String code) throws IOException {
        JsonObject o = new JsonObject();
        o.addProperty("error", code);
        json(ex, status, o);
    }

    static void send(HttpExchange ex, int status, String type, byte[] body) throws IOException {
        ex.getResponseHeaders().set("Content-Type", type);
        ex.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
        ex.getResponseHeaders().set("Referrer-Policy", "no-referrer");
        ex.getResponseHeaders().set("X-Frame-Options", "DENY");
        ex.getResponseHeaders().set("Content-Security-Policy", CSP);
        ex.getResponseHeaders().set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
        ex.getResponseHeaders().set("Cross-Origin-Opener-Policy", "same-origin");
        ex.getResponseHeaders().set("Cross-Origin-Resource-Policy", "same-origin");
        ex.sendResponseHeaders(status, body.length == 0 ? -1 : body.length);
        if (body.length > 0) {
            try (OutputStream out = ex.getResponseBody()) {
                out.write(body);
            }
        }
    }

    static void redirect(HttpExchange ex, String location) throws IOException {
        ex.getResponseHeaders().set("Location", location);
        ex.sendResponseHeaders(302, -1);
    }

    static JsonObject body(HttpExchange ex) throws IOException {
        return body(ex, 64 * 1024);
    }

    /** Corps JSON d'au plus {@code max} octets ; au-delà, {@link TooBig} (413) plutôt qu'un JSON coupé. */
    static JsonObject body(HttpExchange ex, int max) throws IOException {
        try (InputStream in = ex.getRequestBody()) {
            byte[] b = in.readNBytes(max + 1);
            if (b.length > max) {
                throw new TooBig();
            }
            if (b.length == 0) {
                return new JsonObject();
            }
            return JsonParser.parseString(new String(b, StandardCharsets.UTF_8)).getAsJsonObject();
        } catch (TooBig e) {
            throw e; // 413 pour la route qui l'attend (Api#page)
        } catch (RuntimeException e) {
            throw new IllegalArgumentException("bad json", e); // 400 (WebServer#serve) : un corps cassé ne vaut pas « rien changer »
        }
    }

    /** Corps trop gros pour cette route (une IllegalArgumentException : 400 ailleurs, comme un JSON coupé avant). */
    static final class TooBig extends IllegalArgumentException {
        TooBig() {
            super("too_big");
        }
    }

    static Map<String, String> query(HttpExchange ex) {
        Map<String, String> out = new HashMap<>();
        String q = ex.getRequestURI().getRawQuery();
        if (q == null) {
            return out;
        }
        for (String part : q.split("&")) {
            int i = part.indexOf('=');
            if (i > 0) {
                out.put(decode(part.substring(0, i)), decode(part.substring(i + 1)));
            }
        }
        return out;
    }

    static String cookie(HttpExchange ex, String name) {
        for (String header : ex.getRequestHeaders().getOrDefault("Cookie", java.util.List.of())) {
            for (String c : header.split(";")) {
                String[] kv = c.trim().split("=", 2);
                if (kv.length == 2 && kv[0].equals(name)) {
                    return kv[1];
                }
            }
        }
        return null;
    }

    /** Décode un paramètre ; un « % » mal formé donne une chaîne vide (pas d'exception ni de pile dans la console). */
    static String decode(String s) {
        try {
            return URLDecoder.decode(s, StandardCharsets.UTF_8);
        } catch (IllegalArgumentException e) {
            return "";
        }
    }

    static String ip(HttpExchange ex) {
        String remote = ex.getRemoteAddress() == null ? "?" : ex.getRemoteAddress().getAddress().getHostAddress();
        if (trustProxy && trustedProxies.contains(remote)) {
            List<String> all = ex.getRequestHeaders().get("X-Forwarded-For");
            if (all != null && !all.isEmpty()) {
                // la dernière adresse du dernier en-tête est celle ajoutée par le proxy ; les autres viennent peut-être du visiteur
                String[] parts = all.getLast().split(",");
                String last = parts[parts.length - 1].strip();
                if (last.matches("[0-9A-Fa-f:.]{2,45}")) {
                    return last;
                }
            }
        }
        return remote;
    }

    /** Adresse abrégée (192.168.1.x, 2001:db8:1:2:…) pour ceux qui n'ont pas tous les droits. */
    static String maskIp(String ip) {
        if (ip == null) {
            return null;
        }
        if (ip.indexOf(':') >= 0) {
            String[] p = ip.split(":");
            return String.join(":", java.util.Arrays.copyOf(p, Math.min(4, p.length))) + ":…";
        }
        int i = ip.lastIndexOf('.');
        return i > 0 ? ip.substring(0, i) + ".x" : ip;
    }
}
