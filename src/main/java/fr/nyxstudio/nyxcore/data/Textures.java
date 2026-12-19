package fr.nyxstudio.nyxcore.data;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import fr.nyxstudio.nyxcore.NyxCore;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import javax.imageio.ImageIO;
import org.bukkit.Bukkit;

/**
 * Les textures de Minecraft du panneau (objets, blocs, cœurs et faim, skins par défaut, glyphes d'enchantement), sans
 * les redistribuer dans le jar : au premier démarrage, le plugin télécharge chez Mojang le jar client officiel de la
 * version du serveur (comme BlueMap), vérifie son empreinte, n'en garde que les images utiles dans
 * {@code plugins/NyxCore/textures/<version>/} puis le supprime. Sans Internet, ou avec {@code textures.download: false},
 * le panneau affiche des icônes de repli. Le serveur web les sert sous {@code /assets/mc/}.
 */
public final class Textures {

    private static final String MANIFEST = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
    private static final String ROOT = "assets/minecraft/textures/";
    /** Images isolées, rangées comme le panneau les attend. */
    private static final Map<String, String> SINGLE = Map.ofEntries(
            Map.entry("gui/sprites/hud/heart/full.png", "hud/heart_full.png"),
            Map.entry("gui/sprites/hud/heart/half.png", "hud/heart_half.png"),
            Map.entry("gui/sprites/hud/heart/container.png", "hud/heart_container.png"),
            Map.entry("gui/sprites/hud/food_full.png", "hud/food_full.png"),
            Map.entry("gui/sprites/hud/food_half.png", "hud/food_half.png"),
            Map.entry("gui/sprites/hud/food_empty.png", "hud/food_empty.png"),
            Map.entry("gui/sprites/hud/experience_bar_background.png", "hud/experience_bar_background.png"),
            Map.entry("gui/sprites/hud/experience_bar_progress.png", "hud/experience_bar_progress.png"),
            Map.entry("entity/player/wide/steve.png", "skin/steve.png"),
            Map.entry("entity/player/slim/alex.png", "skin/alex.png"));
    /** Objets dessinés par un modèle ou animés : ils prennent l'image d'un autre. */
    private static final Map<String, String> ALIASES = Map.of("compass", "compass_16", "recovery_compass", "recovery_compass_16", "clock", "clock_00");
    /** À augmenter quand l'extraction change (nouvelles images, nouveau chemin) : les dossiers plus anciens sont refaits. */
    private static final int FORMAT = 3;

    private final NyxCore plugin;
    private final Path dir;
    private volatile boolean ready;

    public Textures(NyxCore plugin) {
        this.plugin = plugin;
        this.dir = plugin.getDataFolder().toPath().resolve("textures").resolve(Bukkit.getMinecraftVersion());
        this.ready = current();
    }

    /** Un index déjà là, et du format actuel. */
    private boolean current() {
        try {
            Path f = dir.resolve("textures.json");
            JsonObject o = Files.isRegularFile(f) ? JsonParser.parseString(Files.readString(f)).getAsJsonObject() : null;
            return o != null && o.has("format") && o.get("format").getAsInt() >= FORMAT;
        } catch (Exception e) {
            return false;
        }
    }

    /** Lance le téléchargement en arrière-plan s'il le faut (le serveur démarre sans l'attendre). */
    public void start() {
        if (ready || !plugin.getConfig().getBoolean("textures.download", true)) {
            return;
        }
        Thread t = new Thread(this::download, "NyxCore textures");
        t.setDaemon(true);
        t.start();
    }

    /** L'index lu par le panneau ({@code {"item": [...], "block": [...]}}), vide tant que rien n'est prêt. */
    public byte[] index() throws IOException {
        Path f = dir.resolve("textures.json");
        return ready && Files.isRegularFile(f) ? Files.readAllBytes(f) : "{\"item\":[],\"block\":[]}".getBytes(StandardCharsets.UTF_8);
    }

    /** Une texture demandée par le panneau (chemin relatif à {@code assets/mc/}), ou null. */
    public Path file(String rel) {
        if (!ready) {
            return null;
        }
        try {
            Path p = dir.resolve(rel).normalize();
            return p.startsWith(dir) && Files.isRegularFile(p) ? p : null;
        } catch (InvalidPathException e) {
            return null; // %00, « : » sous Windows…
        }
    }

    private void download() {
        String version = Bukkit.getMinecraftVersion();
        Path tmp = null;
        try {
            HttpClient http = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NORMAL).connectTimeout(Duration.ofSeconds(15)).build();
            JsonObject manifest = json(http, MANIFEST);
            String id = version, url = versionUrl(manifest, version);
            if (url == null) {
                // version que Mojang ne liste pas (préversion, build maison) : la dernière version stable
                id = manifest.getAsJsonObject("latest").get("release").getAsString();
                url = versionUrl(manifest, id);
            }
            if (url == null) {
                throw new IOException("version " + version + " unknown to Mojang");
            }
            JsonObject client = json(http, url).getAsJsonObject("downloads").getAsJsonObject("client");
            plugin.getLogger().info("Downloading the official Minecraft " + id + " client from Mojang (once) for the item icons of the panel...");
            tmp = Files.createTempFile("nyxcore-client-", ".jar");
            HttpResponse<Path> r = http.send(HttpRequest.newBuilder(URI.create(client.get("url").getAsString())).timeout(Duration.ofMinutes(5)).build(),
                    HttpResponse.BodyHandlers.ofFile(tmp));
            if (r.statusCode() != 200) {
                throw new IOException("HTTP " + r.statusCode());
            }
            if (Files.size(tmp) > 200L * 1024 * 1024) {
                throw new IOException("client jar too large");
            }
            if (!client.get("sha1").getAsString().equalsIgnoreCase(sha1(tmp))) {
                throw new IOException("checksum mismatch");
            }
            Path work = dir.resolveSibling(dir.getFileName() + ".part");
            deleteTree(work);
            Files.createDirectories(work);
            int n = extract(tmp, work);
            deleteTree(dir);
            Files.move(work, dir, StandardCopyOption.REPLACE_EXISTING);
            ready = true;
            plugin.getLogger().info("Minecraft textures ready (" + n + " images). Reload the panel page to see them.");
        } catch (Exception e) {
            plugin.getLogger().warning("Cannot get the Minecraft textures (" + e.getMessage() + "): the panel shows plain icons instead. "
                    + "Set textures.download: false in config.yml to stop trying.");
        } finally {
            if (tmp != null) {
                try {
                    Files.deleteIfExists(tmp);
                } catch (IOException ignored) {
                    // fichier temporaire : le système le nettoiera
                }
            }
        }
    }

    private int extract(Path jar, Path out) throws IOException {
        List<String> items = new ArrayList<>(), blocks = new ArrayList<>();
        try (ZipFile zip = new ZipFile(jar.toFile())) {
            for (ZipEntry e : Collections.list(zip.entries())) {
                String name = e.getName();
                if (!name.startsWith(ROOT) || !name.endsWith(".png")) {
                    continue;
                }
                String rel = name.substring(ROOT.length()), dest = null;
                if (rel.startsWith("item/") && rel.indexOf('/', 5) < 0) {
                    dest = rel;
                    items.add(base(rel));
                } else if (rel.startsWith("block/") && rel.indexOf('/', 6) < 0) {
                    dest = rel;
                    blocks.add(base(rel));
                } else if (rel.startsWith("particle/sga_")) {
                    dest = rel;
                } else if (rel.startsWith("entity/player/slim/") || rel.startsWith("entity/player/wide/")) {
                    // les 18 skins par défaut du jeu (skin/slim/ari.png…) : ceux des joueurs sans skin (Sampler.defaultSkin)
                    dest = "skin/" + rel.substring("entity/player/".length());
                } else if (SINGLE.containsKey(rel)) {
                    dest = SINGLE.get(rel);
                } else if (rel.equals("entity/shield_base_nopattern.png") || rel.equals("entity/shield/shield_base_nopattern.png")) { // 26.x : sous-dossier shield/
                    try (InputStream in = zip.getInputStream(e)) {
                        shieldIcon(in, out.resolve("item/shield.png"));
                    }
                    items.add("shield");
                }
                if (dest != null) {
                    Path f = out.resolve(dest).normalize();
                    if (!f.startsWith(out)) {
                        continue; // nom d'entrée qui sortirait du dossier (zip-slip)
                    }
                    Files.createDirectories(f.getParent());
                    try (InputStream in = zip.getInputStream(e)) {
                        Files.copy(in, f, StandardCopyOption.REPLACE_EXISTING);
                    }
                    String alias = SINGLE.get(rel); // skin/steve.png et skin/alex.png, que les anciennes pages lisent encore
                    if (alias != null && !alias.equals(dest)) {
                        Files.copy(f, out.resolve(alias), StandardCopyOption.REPLACE_EXISTING);
                    }
                }
            }
        }
        for (Map.Entry<String, String> a : ALIASES.entrySet()) {
            Path from = out.resolve("item/" + a.getValue() + ".png");
            if (Files.isRegularFile(from) && !items.contains(a.getKey())) {
                Files.copy(from, out.resolve("item/" + a.getKey() + ".png"), StandardCopyOption.REPLACE_EXISTING);
                items.add(a.getKey());
            }
        }
        Collections.sort(items);
        Collections.sort(blocks);
        JsonObject index = new JsonObject();
        index.add("item", array(items));
        index.add("block", array(blocks));
        index.addProperty("format", FORMAT);
        Files.writeString(out.resolve("textures.json"), index.toString(), StandardCharsets.UTF_8);
        return items.size() + blocks.size();
    }

    /** Le bouclier n'a pas d'image d'objet (un modèle le dessine) : sa face avant, réduite dans une case de 16 px. */
    private static void shieldIcon(InputStream in, Path out) throws IOException {
        BufferedImage src = ImageIO.read(in);
        if (src == null || src.getWidth() < 13 || src.getHeight() < 23) {
            return;
        }
        BufferedImage icon = new BufferedImage(16, 16, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = icon.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_NEAREST_NEIGHBOR);
        g.drawImage(src.getSubimage(1, 1, 12, 22), 4, 0, 9, 16, null);
        g.dispose();
        Files.createDirectories(out.getParent());
        ImageIO.write(icon, "png", out.toFile());
    }

    private static String versionUrl(JsonObject manifest, String id) {
        for (JsonElement v : manifest.getAsJsonArray("versions")) {
            JsonObject o = v.getAsJsonObject();
            if (id.equals(o.get("id").getAsString())) {
                return o.get("url").getAsString();
            }
        }
        return null;
    }

    private static JsonObject json(HttpClient http, String url) throws IOException, InterruptedException {
        HttpResponse<String> r = http.send(HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(30)).build(),
                HttpResponse.BodyHandlers.ofString());
        if (r.statusCode() != 200) {
            throw new IOException("HTTP " + r.statusCode() + " for " + url);
        }
        return JsonParser.parseString(r.body()).getAsJsonObject();
    }

    private static String sha1(Path file) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-1");
        try (InputStream in = Files.newInputStream(file)) {
            byte[] buf = new byte[65536];
            for (int n; (n = in.read(buf)) > 0; ) {
                md.update(buf, 0, n);
            }
        }
        return HexFormat.of().formatHex(md.digest());
    }

    private static JsonArray array(List<String> names) {
        JsonArray a = new JsonArray();
        names.forEach(a::add);
        return a;
    }

    private static String base(String rel) {
        return rel.substring(rel.lastIndexOf('/') + 1, rel.length() - 4);
    }

    private static void deleteTree(Path p) throws IOException {
        if (!Files.exists(p)) {
            return;
        }
        try (Stream<Path> s = Files.walk(p)) {
            for (Path f : s.sorted(Comparator.reverseOrder()).toList()) {
                Files.delete(f);
            }
        }
    }
}
