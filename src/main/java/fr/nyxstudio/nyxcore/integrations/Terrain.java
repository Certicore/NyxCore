package fr.nyxstudio.nyxcore.integrations;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.bukkit.ChunkSnapshot;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.block.Biome;

/**
 * Le vrai terrain d'une zone, pour la carte 3D des pages d'intégration (panel/x/voxel.js). Le navigateur dessine chaque bloc avec la
 * vraie texture du jeu ; on ne lui envoie que les blocs visibles : le dessus de chaque colonne et ses flancs (jusqu'au
 * plus bas des voisins), et toute la hauteur sur les bords de la zone, pour l'effet d'île découpée.
 * <p>
 * Appelé hors du fil principal ({@code Page.async}) : les tronçons sont lus en instantanés ({@link ChunkSnapshot}),
 * pris sur le fil principal par {@code getChunkAtAsync}. Seuls les tronçons déjà générés sont lus (jamais de génération).
 * Zone de 1024 blocs de côté au plus, ramenée à 176 colonnes de côté au plus (un voxel = un carré de {@code step} blocs).
 * <p>
 * Réponse : {@code x0, z0, cols, rows, step, palette (noms des blocs), biomes, data} où {@code data} est en base64 :
 * pour chaque colonne (ligne par ligne, x d'abord) : hauteur du dessus (int16, -32768 = rien), nombre de blocs (uint8),
 * puis par bloc : profondeur sous le dessus (uint8), bloc (uint16, index dans palette) ; puis à part {@code bio} en base64
 * (un octet par colonne, index dans biomes).
 */
public final class Terrain {

    private static final int MAX_SIDE = 1024, MAX_COLS = 176, MAX_DEPTH = 40;
    private static final Map<String, Object[]> CACHE = new LinkedHashMap<>(16, .75f, true);

    private Terrain() {
    }

    /** {@code x0, z0, x1, z1} dans la requête (blocs). */
    public static Map<String, Object> sample(World w, Map<String, String> q) throws Exception {
        int x0 = (int) Page.num(q.get("x0"), -30_000_000, 30_000_000), z0 = (int) Page.num(q.get("z0"), -30_000_000, 30_000_000);
        int x1 = (int) Page.num(q.get("x1"), -30_000_000, 30_000_000), z1 = (int) Page.num(q.get("z1"), -30_000_000, 30_000_000);
        if (x1 < x0) { int t = x0; x0 = x1; x1 = t; }
        if (z1 < z0) { int t = z0; z0 = z1; z1 = t; }
        if (x1 - x0 > MAX_SIDE) { int c = (x0 + x1) / 2; x0 = c - MAX_SIDE / 2; x1 = c + MAX_SIDE / 2; }
        if (z1 - z0 > MAX_SIDE) { int c = (z0 + z1) / 2; z0 = c - MAX_SIDE / 2; z1 = c + MAX_SIDE / 2; }
        int step = Math.max(1, (int) Math.ceil(Math.max(x1 - x0 + 1, z1 - z0 + 1) / (double) MAX_COLS));
        int cols = (x1 - x0) / step + 1, rows = (z1 - z0) / step + 1;
        String key = w.getName() + ":" + x0 + ":" + z0 + ":" + cols + ":" + rows + ":" + step;
        synchronized (CACHE) {
            Object[] hit = CACHE.get(key);
            if (hit != null && System.currentTimeMillis() - (long) hit[0] < 90_000) {
                @SuppressWarnings("unchecked") Map<String, Object> out = (Map<String, Object>) hit[1];
                return out;
            }
        }
        Map<Long, ChunkSnapshot> chunks = snapshots(w, x0, z0, x0 + (cols - 1) * step, z0 + (rows - 1) * step);
        Map<String, Object> out = build(w, chunks, x0, z0, cols, rows, step);
        synchronized (CACHE) {
            CACHE.put(key, new Object[] {System.currentTimeMillis(), out});
            while (CACHE.size() > 8) {
                CACHE.remove(CACHE.keySet().iterator().next());
            }
        }
        return out;
    }

    /** Instantanés des tronçons déjà générés de la zone (attente 12 s au plus). */
    private static Map<Long, ChunkSnapshot> snapshots(World w, int x0, int z0, int x1, int z1) throws Exception {
        List<CompletableFuture<ChunkSnapshot>> wait = new ArrayList<>();
        for (int cx = x0 >> 4; cx <= x1 >> 4; cx++) {
            for (int cz = z0 >> 4; cz <= z1 >> 4; cz++) {
                // getChunkAtAsync se termine sur le fil principal : l'instantané y est pris
                wait.add(w.getChunkAtAsync(cx, cz, false).thenApply(ch -> ch == null ? null : ch.getChunkSnapshot(true, true, false)));
            }
        }
        CompletableFuture.allOf(wait.toArray(CompletableFuture[]::new)).get(12, TimeUnit.SECONDS);
        Map<Long, ChunkSnapshot> out = new HashMap<>();
        for (CompletableFuture<ChunkSnapshot> f : wait) {
            ChunkSnapshot s = f.getNow(null);
            if (s != null) {
                out.put(((long) s.getX() << 32) ^ (s.getZ() & 0xffffffffL), s);
            }
        }
        return out;
    }

    private static Map<String, Object> build(World w, Map<Long, ChunkSnapshot> chunks, int x0, int z0, int cols, int rows, int step) {
        int minY = w.getMinHeight();
        int[] top = new int[cols * rows];
        ChunkSnapshot[] snap = new ChunkSnapshot[cols * rows];
        int lowest = Integer.MAX_VALUE;
        for (int r = 0; r < rows; r++) {
            for (int c = 0; c < cols; c++) {
                int x = x0 + c * step + step / 2, z = z0 + r * step + step / 2, i = r * cols + c;
                ChunkSnapshot s = chunks.get(((long) (x >> 4) << 32) ^ ((z >> 4) & 0xffffffffL));
                snap[i] = s;
                if (s == null) {
                    top[i] = Integer.MIN_VALUE;
                    continue;
                }
                int y = s.getHighestBlockYAt(x & 15, z & 15);
                // le dessus « au sens du ciel » : on saute l'herbe haute, les fleurs et la neige fine pour garder le relief
                while (y > minY && !solidish(s.getBlockType(x & 15, y, z & 15))) {
                    y--;
                }
                top[i] = y;
                lowest = Math.min(lowest, y);
            }
        }
        int floor = lowest == Integer.MAX_VALUE ? minY : Math.max(minY, lowest - 4);
        Map<String, Integer> palette = new LinkedHashMap<>(), biomes = new LinkedHashMap<>();
        ByteArrayOutputStream data = new ByteArrayOutputStream(cols * rows * 12);
        byte[] bio = new byte[cols * rows];
        int count = 0;
        for (int r = 0; r < rows; r++) {
            for (int c = 0; c < cols; c++) {
                int i = r * cols + c;
                ChunkSnapshot s = snap[i];
                if (s == null || top[i] == Integer.MIN_VALUE) {
                    data.write(0x80); data.write(0x00); data.write(0); // int16 -32768 : rien
                    continue;
                }
                int x = x0 + c * step + step / 2, z = z0 + r * step + step / 2, lx = x & 15, lz = z & 15, t = top[i];
                // jusqu'où descendre : le plus bas des voisins (flancs visibles) ; tout en bas sur les bords (île découpée)
                boolean edge = r == 0 || c == 0 || r == rows - 1 || c == cols - 1;
                int down = t;
                if (edge) {
                    down = floor;
                } else {
                    for (int n : new int[] {i - 1, i + 1, i - cols, i + cols}) {
                        if (top[n] != Integer.MIN_VALUE) {
                            down = Math.min(down, top[n]);
                        }
                    }
                    down = Math.min(down, t - 1);
                }
                down = Math.max(down, t - MAX_DEPTH);
                // ce qui dépasse au-dessus du dessus « solide » (fleurs, herbe, neige, torches…) : un bloc au plus
                int above = Math.min(s.getHighestBlockYAt(lx, lz), t + 1);
                List<int[]> col = new ArrayList<>();
                for (int y = above; y >= down && y >= minY; y--) {
                    Material m = s.getBlockType(lx, y, lz);
                    if (m.isAir() || (y > t && !decor(m))) {
                        continue;
                    }
                    col.add(new int[] {Math.max(0, Math.min(255, t + 1 - y)), palette.computeIfAbsent(m.getKey().getKey(), k -> palette.size())});
                    if (col.size() >= 255) {
                        break;
                    }
                }
                data.write((t >> 8) & 0xff); data.write(t & 0xff); data.write(col.size());
                for (int[] b : col) {
                    data.write(b[0]); data.write((b[1] >> 8) & 0xff); data.write(b[1] & 0xff);
                }
                count += col.size();
                Biome b = s.getBiome(lx, Math.max(minY, Math.min(w.getMaxHeight() - 1, t)), lz);
                bio[i] = (byte) (int) biomes.computeIfAbsent(b.getKey().getKey(), k -> biomes.size());
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("x0", x0);
        out.put("z0", z0);
        out.put("cols", cols);
        out.put("rows", rows);
        out.put("step", step);
        out.put("blocks", count);
        out.put("palette", List.copyOf(palette.keySet()));
        out.put("biomes", List.copyOf(biomes.keySet()));
        out.put("data", Base64.getEncoder().encodeToString(data.toByteArray()));
        out.put("bio", Base64.getEncoder().encodeToString(bio));
        return out;
    }

    /** Fait le relief (pas l'herbe haute, les fleurs, la neige fine, les torches…). */
    private static boolean solidish(Material m) {
        return !m.isAir() && (m.isSolid() || m == Material.WATER || m == Material.LAVA || m.name().endsWith("_LEAVES"));
    }

    /** Petit décor posé sur le dessus, dessiné quand même (fleurs, herbe, neige…). */
    private static boolean decor(Material m) {
        String n = m.name();
        return m == Material.SHORT_GRASS || m == Material.TALL_GRASS || m == Material.FERN || m == Material.SNOW || n.endsWith("_TULIP")
                || m == Material.DANDELION || m == Material.POPPY || m == Material.CORNFLOWER || m == Material.OXEYE_DAISY || m == Material.AZURE_BLUET
                || m == Material.TORCH || m == Material.LANTERN || n.endsWith("_CARPET") || n.endsWith("_SLAB") || n.endsWith("_STAIRS");
    }
}
