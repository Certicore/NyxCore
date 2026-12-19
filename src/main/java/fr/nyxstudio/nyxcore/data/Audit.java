package fr.nyxstudio.nyxcore.data;

import com.google.gson.Gson;
import fr.nyxstudio.nyxcore.NyxCore;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.stream.Stream;
import java.util.ArrayDeque;
import java.util.List;
import java.util.logging.Level;

/**
 * Journal de chaque action faite depuis le panneau : qui, quoi, sur qui, d'où, quand, et par quel chemin ({@code via} :
 * « Nyxie » quand l'assistant l'a lancée après confirmation, sinon absent). Ajouté ligne par ligne (JSON) dans
 * {@code plugins/NyxCore/audit.log}, que le panneau ne sait pas effacer ; les 200 dernières en mémoire.
 */
public final class Audit {

    public record Entry(long time, String who, String action, String target, String ip, String via) { }

    private static final Gson GSON = new Gson();
    private static final int KEEP = 200;
    /** Au-delà de 5 Mo, audit.log est rangé en audit-<date>.log ; on garde les 10 derniers. */
    private static final long MAX_BYTES = 5L * 1024 * 1024;
    private static final int ARCHIVES = 10;

    private final NyxCore plugin;
    private final Path file;
    private final ArrayDeque<Entry> recent = new ArrayDeque<>();

    public Audit(NyxCore plugin) {
        this.plugin = plugin;
        this.file = plugin.getDataFolder().toPath().resolve("audit.log");
        load();
    }

    private void load() {
        if (!Files.exists(file)) {
            return;
        }
        try {
            List<String> all = Files.readAllLines(file, StandardCharsets.UTF_8);
            for (String line : all.subList(Math.max(0, all.size() - KEEP), all.size())) {
                try {
                    recent.addLast(GSON.fromJson(line, Entry.class));
                } catch (RuntimeException ignored) {
                    // ligne abîmée : on la saute, le fichier reste tel quel
                }
            }
        } catch (IOException e) {
            plugin.getLogger().log(Level.WARNING, "Cannot read audit.log", e);
        }
    }

    public void log(String who, String action, String target, String ip) {
        log(who, action, target, ip, null);
    }

    /** {@code via} : par où l'action est passée (« Nyxie »), ou null pour un bouton du panneau. */
    public void log(String who, String action, String target, String ip, String via) {
        Entry e = new Entry(System.currentTimeMillis(), who, action, target == null ? "" : target, ip, via);
        synchronized (recent) {
            recent.addLast(e);
            while (recent.size() > KEEP) {
                recent.removeFirst();
            }
        }
        try {
            synchronized (this) {
                Files.createDirectories(file.getParent());
                rotate();
                boolean created = !Files.exists(file);
                Files.writeString(file, GSON.toJson(e) + "\n", StandardCharsets.UTF_8, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
                if (created) {
                    try {
                        Files.setPosixFilePermissions(file, java.nio.file.attribute.PosixFilePermissions.fromString("rw-------"));
                    } catch (UnsupportedOperationException ignored) {
                        // Windows : pas de droits POSIX
                    }
                }
            }
        } catch (IOException ex) {
            plugin.getLogger().log(Level.WARNING, "Cannot write audit.log", ex);
        }
        // une seule ligne dans la console, même si la commande tapée contenait des retours à la ligne
        // « gave 16 emerald to Mira_ », « healed Ashveil », « added to the whitelist: Zed » (ASCII : consoles Windows)
        String sep = action.matches(".*(\\b(to|of|on|from|with)|ed)$") ? " " : ": ";
        plugin.getLogger().info(oneLine("[panel] " + who + " " + action + (target == null || target.isEmpty() ? "" : sep + target)
                + (via == null ? "" : " (via " + via + ")")));
    }

    private void rotate() throws IOException {
        if (!Files.exists(file) || Files.size(file) < MAX_BYTES) {
            return;
        }
        String stamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd_HH-mm-ss"));
        Files.move(file, file.resolveSibling("audit-" + stamp + ".log"), StandardCopyOption.REPLACE_EXISTING);
        try (Stream<Path> s = Files.list(file.getParent())) {
            List<Path> old = s.filter(p -> p.getFileName().toString().matches("audit-.+\\.log")).sorted().toList();
            for (int i = 0; i < old.size() - ARCHIVES; i++) {
                Files.deleteIfExists(old.get(i));
            }
        }
    }

    private static String oneLine(String s) {
        return s.replaceAll("[\\p{Cntrl}&&[^\\t]]", " ");
    }

    /** Les plus récentes d'abord. */
    public List<Entry> recent() {
        synchronized (recent) {
            return List.copyOf(recent).reversed();
        }
    }
}
