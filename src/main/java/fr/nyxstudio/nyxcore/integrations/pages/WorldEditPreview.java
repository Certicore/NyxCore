package fr.nyxstudio.nyxcore.integrations.pages;

import com.sk89q.worldedit.bukkit.BukkitAdapter;
import com.sk89q.worldedit.extent.clipboard.Clipboard;
import com.sk89q.worldedit.extent.clipboard.io.ClipboardFormat;
import com.sk89q.worldedit.extent.clipboard.io.ClipboardFormats;
import com.sk89q.worldedit.extent.clipboard.io.ClipboardReader;
import com.sk89q.worldedit.math.BlockVector3;
import com.sk89q.worldedit.world.block.BlockState;
import fr.nyxstudio.nyxcore.integrations.Page.Fail;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import javax.imageio.ImageIO;

/**
 * Lecture des schémas WorldEdit pour la page du panneau : dimensions, décalage de l'origine, blocs les plus présents et
 * un aperçu vu du dessus.
 * L'aperçu suit les cartes du jeu : pour chaque colonne, le plus haut bloc qui a une couleur de carte (Paper
 * {@code BlockData.getMapColor()}), éclairci ou assombri selon qu'il est plus haut ou plus bas que son voisin du nord.
 * Petite image PNG (160 pixels de côté au plus), envoyée en base64 et agrandie sans lissage par le navigateur.
 * <p>
 * Tout se fait hors du fil principal : un schéma n'est qu'un fichier, et les couleurs de carte ne dépendent que du bloc.
 */
final class WorldEditPreview {

    /** Fichiers plus gros : ni dimensions dans la liste, ni aperçu (un schéma de 64 Mo dépasse ce qu'on montre ici). */
    static final long MAX_FILE = 64L << 20, MAX_LIST_FILE = 16L << 20;
    /** Volume au-delà duquel on ne compte plus les blocs un par un (aperçu seulement), puis plus d'aperçu du tout. */
    private static final long MAX_COUNT = 4_000_000, MAX_SCAN = 48_000_000;
    private static final int SIDE = 160;

    private static final Map<String, Integer> COLORS = new ConcurrentHashMap<>();

    private WorldEditPreview() {
    }

    /** Le format d'un fichier de schéma, ou Fail("format"). */
    static ClipboardFormat format(Path p) {
        ClipboardFormat f = ClipboardFormats.findByFile(p.toFile());
        if (f == null) {
            throw new Fail("format");
        }
        return f;
    }

    /** Le schéma entier (à fermer après usage sous FAWE, voir {@link #close}). */
    static Clipboard read(Path p) {
        ClipboardFormat f = format(p);
        try (InputStream in = Files.newInputStream(p); ClipboardReader r = f.getReader(in)) {
            return r.read();
        } catch (IOException | RuntimeException e) {
            if (e instanceof Fail fail) {
                throw fail;
            }
            throw new Fail("read");
        }
    }

    /** FastAsyncWorldEdit garde certains schémas sur disque : on les ferme. WorldEdit n'a rien à fermer. */
    static void close(Clipboard cb) {
        if (cb instanceof AutoCloseable a) {
            try {
                a.close();
            } catch (Exception ignored) {
                // rien à faire de plus
            }
        }
    }

    static List<Integer> dims(Clipboard cb) {
        BlockVector3 d = cb.getDimensions();
        return List.of(d.x(), d.y(), d.z());
    }

    /** Le bloc le plus présent (hors air), d'après 150 000 positions au plus : l'icône du schéma dans la liste. */
    static String main(Clipboard cb) {
        BlockVector3 min = cb.getMinimumPoint(), max = cb.getMaximumPoint();
        long volume = box(min, max);
        int stride = (int) Math.max(1, Math.ceil(Math.cbrt(volume / 150_000.0)));
        Map<String, Integer> count = new HashMap<>();
        for (int y = min.y(); y <= max.y(); y += stride) {
            for (int z = min.z(); z <= max.z(); z += stride) {
                for (int x = min.x(); x <= max.x(); x += stride) {
                    BlockState s = cb.getBlock(BlockVector3.at(x, y, z));
                    if (!air(s)) {
                        count.merge(id(s), 1, Integer::sum);
                    }
                }
            }
        }
        return count.entrySet().stream().max(Map.Entry.comparingByValue()).map(Map.Entry::getKey).orElse(null);
    }

    private static long box(BlockVector3 a, BlockVector3 b) {
        return (long) (b.x() - a.x() + 1) * (b.y() - a.y() + 1) * (b.z() - a.z() + 1);
    }

    /** Ce que montre la fiche d'un schéma : dimensions, origine, aperçu (data:image/png), blocs les plus présents. */
    static Map<String, Object> detail(Clipboard cb) {
        BlockVector3 min = cb.getMinimumPoint(), max = cb.getMaximumPoint(), o = cb.getOrigin();
        int w = max.x() - min.x() + 1, h = max.y() - min.y() + 1, l = max.z() - min.z() + 1;
        long volume = (long) w * h * l;
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("dims", List.of(w, h, l));
        m.put("volume", volume);
        // où arrive le coin bas du schéma par rapport au point de collage (copié autour du joueur : souvent négatif)
        m.put("offset", List.of(min.x() - o.x(), min.y() - o.y(), min.z() - o.z()));
        if (volume <= MAX_SCAN) {
            m.put("preview", topView(cb, min, max));
        }
        if (volume <= MAX_COUNT) {
            Map<String, Integer> count = new HashMap<>();
            long solid = 0;
            for (int y = min.y(); y <= max.y(); y++) {
                for (int z = min.z(); z <= max.z(); z++) {
                    for (int x = min.x(); x <= max.x(); x++) {
                        BlockState s = cb.getBlock(BlockVector3.at(x, y, z));
                        if (air(s)) {
                            continue;
                        }
                        solid++;
                        count.merge(id(s), 1, Integer::sum);
                    }
                }
            }
            List<Map.Entry<String, Integer>> top = new ArrayList<>(count.entrySet());
            top.sort((a, b) -> b.getValue() - a.getValue());
            m.put("solid", solid);
            m.put("kinds", count.size());
            m.put("blocks", top.stream().limit(12).map(e -> List.of(e.getKey(), e.getValue())).toList());
            if (!top.isEmpty()) {
                m.put("main", top.get(0).getKey());
            }
        }
        return m;
    }

    /** Nom du bloc sans espace de noms ni propriétés : « minecraft:oak_log[axis=y] » donne « oak_log ». */
    static String id(BlockState s) {
        String a = s.getAsString();
        int i = a.indexOf('[');
        String n = i < 0 ? a : a.substring(0, i);
        return n.startsWith("minecraft:") ? n.substring(10) : n;
    }

    static boolean air(BlockState s) {
        return s.getBlockType().getMaterial().isAir() || s.getAsString().startsWith("minecraft:structure_void");
    }

    /** Couleur de carte du bloc (RGB), ou 0 s'il n'en a pas (verre, torche… : la carte montre ce qu'il y a dessous). */
    private static int color(BlockState s) {
        return COLORS.computeIfAbsent(s.getAsString(), k -> {
            try {
                return BukkitAdapter.adapt(s).getMapColor().asRGB();
            } catch (RuntimeException e) { // bloc d'un mod ou d'une version inconnue de ce serveur
                return 0x7f7f7f;
            }
        });
    }

    private static String topView(Clipboard cb, BlockVector3 min, BlockVector3 max) {
        int w = max.x() - min.x() + 1, l = max.z() - min.z() + 1;
        int step = Math.max(1, (int) Math.ceil(Math.max(w, l) / (double) SIDE));
        int cols = (w + step - 1) / step, rows = (l + step - 1) / step;
        int[] rgb = new int[cols * rows], top = new int[cols * rows];
        for (int j = 0; j < rows; j++) {
            for (int i = 0; i < cols; i++) {
                int x = min.x() + i * step, z = min.z() + j * step, k = j * cols + i;
                top[k] = Integer.MIN_VALUE;
                for (int y = max.y(); y >= min.y(); y--) {
                    BlockState s = cb.getBlock(BlockVector3.at(x, y, z));
                    if (air(s)) {
                        continue;
                    }
                    int c = color(s);
                    if (c == 0) {
                        continue;
                    }
                    rgb[k] = c;
                    top[k] = y;
                    break;
                }
            }
        }
        BufferedImage img = new BufferedImage(cols, rows, BufferedImage.TYPE_INT_ARGB);
        for (int j = 0; j < rows; j++) {
            for (int i = 0; i < cols; i++) {
                int k = j * cols + i;
                if (top[k] == Integer.MIN_VALUE) {
                    continue; // colonne vide : transparente
                }
                int north = j > 0 && top[k - cols] != Integer.MIN_VALUE ? top[k - cols] : top[k];
                double f = top[k] > north ? 1.0 : top[k] == north ? .86 : .71; // les trois ombres des cartes du jeu
                int c = rgb[k];
                int r = (int) (((c >> 16) & 255) * f), g = (int) (((c >> 8) & 255) * f), b = (int) ((c & 255) * f);
                img.setRGB(i, j, 0xff000000 | (r << 16) | (g << 8) | b);
            }
        }
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            ImageIO.write(img, "png", out);
            return "data:image/png;base64," + Base64.getEncoder().encodeToString(out.toByteArray());
        } catch (IOException e) {
            return null;
        }
    }
}
