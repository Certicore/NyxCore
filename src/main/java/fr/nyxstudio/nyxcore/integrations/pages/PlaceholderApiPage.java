package fr.nyxstudio.nyxcore.integrations.pages;

import fr.nyxstudio.nyxcore.integrations.Page;
import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import me.clip.placeholderapi.PlaceholderAPI;
import me.clip.placeholderapi.PlaceholderAPIPlugin;
import me.clip.placeholderapi.expansion.PlaceholderExpansion;
import me.clip.placeholderapi.expansion.cloud.CloudExpansion;
import me.clip.placeholderapi.expansion.manager.CloudExpansionManager;
import org.bukkit.Bukkit;
import org.bukkit.OfflinePlayer;
import org.bukkit.entity.Player;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * Page PlaceholderAPI : un testeur de placeholders rendu avec les vraies couleurs du jeu, les extensions installées (et
 * leurs placeholders, qui remplissent le testeur), le rechargement, et le catalogue de l'eCloud (télécharger une
 * extension : full seulement, c'est du code tiers qui tournera sur le serveur).
 * <p>
 * Tout se lit sur le fil principal (les extensions touchent au monde, aux joueurs, à Vault…), sauf le téléchargement
 * (réseau) : il attend sur le fil du serveur web et ne repasse par le fil principal que pour rechercher l'extension et
 * recharger PlaceholderAPI.
 * <pre>
 * GET  overview                       version, extensions installées, état de l'eCloud
 * POST parse     {lines, player, brackets}  texte remplacé, ligne par ligne, et chaque placeholder seul (rien n'est écrit)
 * POST reload                          /papi reload (avec ses vérifications des extensions)
 * GET  cloud                           catalogue de l'eCloud (vide s'il est coupé dans la config de PlaceholderAPI)
 * POST cloud/refresh                   relire le catalogue (PlaceholderAPI le télécharge en tâche de fond)
 * POST cloud/enable                    full : cloud_enabled: true dans la config de PlaceholderAPI
 * POST cloud/download/&lt;nom&gt; {version}  full : télécharge une version vérifiée, puis /papi reload
 * </pre>
 */
public final class PlaceholderApiPage implements Page {

    /** Un placeholder : %identifiant_paramètres% (ou {identifiant_paramètres} avec les accolades). */
    private static final Pattern TOKEN = Pattern.compile("%([a-zA-Z0-9]+)_([^%\\s]+)%");
    private static final Pattern BRACKET = Pattern.compile("\\{([a-zA-Z0-9]+)_([^{}\\s]+)}");
    private static final Pattern NAME = Pattern.compile("[A-Za-z0-9_.\\- ]{1,64}");
    private static final Pattern VERSION = Pattern.compile("[A-Za-z0-9_.\\-+]{1,32}");

    private static PlaceholderAPIPlugin papi() {
        return PlaceholderAPIPlugin.getInstance();
    }

    @Override
    public boolean async(Call c) {
        return c.is("cloud", "download", "*"); // réseau : jusqu'à 30 s
    }

    @Override
    public Object handle(Call c) {
        if (!c.post()) {
            if (c.is("overview")) {
                return overview();
            }
            if (c.is("cloud")) {
                return cloud();
            }
            throw new Fail(404, "route");
        }
        if (c.is("parse")) {
            return parse(c);
        }
        if (c.is("reload")) {
            reload();
            c.audit("reloaded", "PlaceholderAPI");
            return null;
        }
        if (c.is("cloud", "refresh")) {
            if (!papi().getPlaceholderAPIConfig().isCloudEnabled()) {
                throw new Fail("cloudOff");
            }
            papi().getCloudExpansionManager().load(); // vide le cache et relit l'eCloud en tâche de fond
            return null;
        }
        if (c.is("cloud", "enable")) {
            admin(c);
            papi().getPlaceholderAPIConfig().setCloudEnabled(true);
            papi().getCloudExpansionManager().load();
            c.audit("enabled the eCloud of", "PlaceholderAPI");
            return null;
        }
        if (c.is("cloud", "download", "*")) {
            return download(c);
        }
        throw new Fail(404, "route");
    }

    /* ---------- lecture ---------- */

    private static Map<String, Object> overview() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("version", papi().getPluginMeta().getVersion());
        boolean cloudOn = papi().getPlaceholderAPIConfig().isCloudEnabled();
        CloudExpansionManager cm = papi().getCloudExpansionManager();
        Map<String, CloudExpansion> cloud = cloudOn ? cm.getCloudExpansions() : Map.of();
        List<Map<String, Object>> list = new ArrayList<>();
        for (PlaceholderExpansion e : papi().getLocalExpansionManager().getExpansions()) {
            list.add(expansion(e, cloud));
        }
        list.sort(Comparator.comparing(m -> String.valueOf(m.get("id"))));
        out.put("expansions", list);
        Map<String, Object> cl = new LinkedHashMap<>();
        cl.put("enabled", cloudOn);
        cl.put("count", cloud.size());
        cl.put("updates", cloudOn ? cm.getCloudUpdateCount() : 0);
        out.put("cloud", cl);
        return out;
    }

    private static Map<String, Object> expansion(PlaceholderExpansion e, Map<String, CloudExpansion> cloud) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", e.getIdentifier());
        m.put("name", e.getName());
        m.put("author", e.getAuthor());
        m.put("version", e.getVersion());
        m.put("plugin", e.getRequiredPlugin());
        m.put("type", e.getExpansionType() == null ? null : e.getExpansionType().name().toLowerCase(Locale.ROOT));
        m.put("description", clip(e.getDescription(), 300));
        List<String> ph = e.getPlaceholders();
        m.put("placeholders", ph == null ? List.of() : ph.stream().filter(s -> s != null && !s.isBlank()).limit(80).toList());
        CloudExpansion ce = cloud.get(e.getName().toLowerCase(Locale.ROOT).replace(' ', '_')); // clé de l'eCloud (toIndexName)
        m.put("cloud", ce != null);
        m.put("latest", ce == null ? null : ce.getLatestVersion());
        m.put("update", ce != null && ce.shouldUpdate());
        return m;
    }

    private static Map<String, Object> cloud() {
        Map<String, Object> out = new LinkedHashMap<>();
        boolean on = papi().getPlaceholderAPIConfig().isCloudEnabled();
        out.put("enabled", on);
        List<Map<String, Object>> list = new ArrayList<>();
        if (on) {
            for (CloudExpansion e : papi().getCloudExpansionManager().getCloudExpansions().values()) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("name", e.getName());
                m.put("author", e.getAuthor());
                m.put("latest", e.getLatestVersion());
                CloudExpansion.Version v = e.getVersion();
                m.put("verified", v != null && v.isVerified());
                m.put("notes", v == null ? null : clip(v.getReleaseNotes(), 200));
                m.put("description", clip(e.getDescription(), 260));
                m.put("installed", e.hasExpansion());
                m.put("update", e.shouldUpdate());
                m.put("rating", Math.round(e.getAverage_rating() * 10) / 10.0);
                m.put("ratings", e.getRatingsCount());
                m.put("updated", e.getLastUpdate());
                m.put("source", e.getSourceUrl());
                List<String> ph = e.getPlaceholders();
                m.put("placeholders", ph == null ? List.of() : ph.stream().filter(s -> s != null && !s.isBlank()).limit(16).toList());
                List<String> versions = e.getAvailableVersions();
                m.put("versions", versions == null ? List.of() : versions.stream().limit(12).toList());
                list.add(m);
            }
        }
        list.sort(Comparator.comparing(m -> String.valueOf(m.get("name")).toLowerCase(Locale.ROOT)));
        out.put("list", list);
        return out;
    }

    /** Remplace les placeholders, ligne par ligne, pour un joueur en ligne, déjà venu, ou aucun. Ne change rien au serveur. */
    private static Map<String, Object> parse(Call c) {
        List<String> lines = c.list("lines");
        if (lines.isEmpty() || lines.size() > 12) {
            throw new Fail("text");
        }
        for (String l : lines) {
            Page.text(l, 512);
        }
        String who = c.str("player", "").strip();
        OfflinePlayer p = null;
        boolean online = false;
        if (!who.isEmpty()) {
            Page.playerName(who);
            Player on = Bukkit.getPlayerExact(who);
            if (on != null) {
                p = on;
                online = true;
            } else {
                OfflinePlayer op = Bukkit.getOfflinePlayerIfCached(who); // jamais de recherche chez Mojang depuis le fil principal
                if (op == null || !op.hasPlayedBefore()) {
                    throw new Fail("player");
                }
                p = op;
            }
        }
        boolean brackets = c.bool("brackets");
        long t0 = System.nanoTime();
        List<String> out = new ArrayList<>();
        for (String l : lines) {
            out.add(apply(p, l, brackets));
        }
        // chaque placeholder seul : sa valeur, et si son extension est installée
        Set<String> tokens = new LinkedHashSet<>();
        for (String l : lines) {
            collect(TOKEN.matcher(l), tokens);
            if (brackets) {
                collect(BRACKET.matcher(l), tokens);
            }
        }
        List<Map<String, Object>> each = new ArrayList<>();
        for (String tok : tokens.stream().limit(40).toList()) {
            Matcher m = (tok.startsWith("%") ? TOKEN : BRACKET).matcher(tok);
            String id = m.matches() ? m.group(1) : "";
            Map<String, Object> x = new LinkedHashMap<>();
            x.put("token", tok);
            x.put("id", id);
            x.put("known", PlaceholderAPI.isRegistered(id));
            x.put("value", apply(p, tok, brackets));
            each.add(x);
        }
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("player", p == null ? null : Map.of("name", p.getName() == null ? who : p.getName(), "online", online));
        res.put("lines", out);
        res.put("tokens", each);
        res.put("micros", (System.nanoTime() - t0) / 1000);
        return res;
    }

    private static String apply(OfflinePlayer p, String text, boolean brackets) {
        try {
            String s = PlaceholderAPI.setPlaceholders(p, text);
            return brackets ? PlaceholderAPI.setBracketPlaceholders(p, s) : s;
        } catch (RuntimeException | LinkageError e) { // une extension qui plante ne fait pas tomber la page
            return "§c⚠ " + e.getClass().getSimpleName();
        }
    }

    private static void collect(Matcher m, Set<String> into) {
        while (m.find()) {
            into.add(m.group());
        }
    }

    /* ---------- écriture ---------- */

    /** {@code /papi reload} : la commande de PlaceholderAPI vérifie les extensions avant de recharger (pas l'API). */
    private static void reload() {
        if (!Page.console("papi reload")) {
            throw new Fail("reload");
        }
    }

    /** Télécharge une version vérifiée de l'eCloud (comme {@code /papi ecloud download}), puis recharge PlaceholderAPI. */
    private static Object download(Call c) {
        admin(c);
        String name = c.at(2).strip();
        if (!NAME.matcher(name).matches()) {
            throw new Fail("name");
        }
        String ver = c.str("version", "").strip();
        if (!ver.isEmpty() && !VERSION.matcher(ver).matches()) {
            throw new Fail("version");
        }
        // même liste noire que la commande de PlaceholderAPI (variable d'environnement de l'hébergeur)
        String blocked = System.getenv("PAPI_BLOCKED_EXPANSIONS");
        if (blocked != null && Arrays.stream(blocked.split(",")).anyMatch(b -> b.strip().equalsIgnoreCase(name))) {
            throw new Fail("blocked");
        }
        String[] chosen = new String[1];
        CompletableFuture<File> job = sync(() -> {
            if (!papi().getPlaceholderAPIConfig().isCloudEnabled()) {
                throw new Fail("cloudOff");
            }
            CloudExpansionManager cm = papi().getCloudExpansionManager();
            CloudExpansion e = cm.findCloudExpansionByName(name).orElseThrow(() -> new Fail("missing"));
            CloudExpansion.Version v = ver.isEmpty() ? e.getVersion(e.getLatestVersion()) : e.getVersion(ver);
            if (v == null) {
                throw new Fail("version");
            }
            if (!v.isVerified()) {
                throw new Fail("unverified"); // seulement à la main depuis le site de l'eCloud
            }
            if (cm.isDownloading(e)) {
                throw new Fail("busy");
            }
            chosen[0] = e.getName() + " " + v.getVersion();
            return cm.downloadExpansion(e, v);
        });
        try {
            job.get(30, TimeUnit.SECONDS);
        } catch (TimeoutException e) {
            throw new Fail(504, "timeout");
        } catch (ExecutionException e) {
            throw new Fail("download");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Fail(504, "timeout");
        }
        sync(() -> {
            reload();
            return null;
        });
        c.audit("downloaded expansion " + chosen[0] + " from the eCloud of", "PlaceholderAPI");
        return Map.of("downloaded", chosen[0]);
    }

    /* ---------- outils ---------- */

    private static void admin(Call c) {
        if (!c.full()) {
            throw new Fail(403, "admin");
        }
    }

    private static String clip(String s, int max) {
        if (s == null) {
            return null;
        }
        s = s.strip();
        return s.length() > max ? s.substring(0, max - 1) + "…" : s;
    }

    private static <T> T sync(Callable<T> task) {
        try {
            return Bukkit.getScheduler().callSyncMethod(JavaPlugin.getProvidingPlugin(PlaceholderApiPage.class), task).get(5, TimeUnit.SECONDS);
        } catch (ExecutionException e) {
            if (e.getCause() instanceof Fail fail) {
                throw fail;
            }
            throw new IllegalStateException(e.getCause());
        } catch (TimeoutException e) {
            throw new Fail(504, "timeout");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Fail(504, "timeout");
        }
    }
}
