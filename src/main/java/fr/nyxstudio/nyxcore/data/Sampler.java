package fr.nyxstudio.nyxcore.data;

import fr.nyxstudio.nyxcore.NyxCore;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Statistic;
import org.bukkit.World;
import org.bukkit.entity.Player;
import org.bukkit.profile.PlayerTextures;

/**
 * Mesures du serveur, prises sur le fil principal une fois par seconde, lues par le serveur web sans toucher à
 * Bukkit : chaque mesure est une copie figée ({@link Stats}, liste de {@link PlayerRow}). Historique de 30 minutes,
 * un point toutes les 10 secondes.
 */
public final class Sampler {

    public record Stats(long time, double tps, double mspt, long memUsed, long memMax, int online, int maxPlayers,
                        int chunks, int entities, List<WorldRow> worlds) { }

    /** Un monde et ce qu'il garde chargé ({@code env} : NORMAL, NETHER, THE_END ou CUSTOM), pour le Tableau. */
    public record WorldRow(String name, String env, int chunks, int entities) { }

    public record Point(long time, double tps, double mspt, int online) { }

    /** {@code skin} : adresse https de la texture chez Mojang ({@code null} sur un serveur hors ligne) ; {@code base} : le
     *  skin par défaut que le jeu donne à ce joueur (« slim/ari »…), montré quand il n'a pas de skin à lui. */
    public record PlayerRow(String name, UUID uuid, String world, int ping, String mode, double health, int food,
                            int x, int y, int z, long playMinutes, String skin, boolean slim, String base) { }

    private static final int HISTORY = 180;

    private final NyxCore plugin;
    private final ArrayDeque<Point> history = new ArrayDeque<>();
    private volatile Stats stats = new Stats(0, 20, 0, 0, 0, 0, 0, 0, 0, List.of());
    private volatile List<PlayerRow> players = List.of();
    private int ticks;
    /** Skins des joueurs en ligne (adresse, modèle fin), relus toutes les minutes. */
    private final Map<UUID, Object[]> skins = new HashMap<>();
    private int chunks;
    private int entities;
    private List<WorldRow> worlds = List.of();

    public Sampler(NyxCore plugin) {
        this.plugin = plugin;
    }

    public void start() {
        Bukkit.getScheduler().runTaskTimer(plugin, this::sample, 20L, 20L);
    }

    private void sample() {
        ticks++;
        if (ticks % 5 == 1) {
            // compter les chunks et les entités coûte un peu plus : toutes les 5 s
            int c = 0;
            int e = 0;
            List<WorldRow> perWorld = new ArrayList<>();
            for (World w : Bukkit.getWorlds()) {
                int wc = w.getChunkCount();
                int we = w.getEntityCount();
                c += wc;
                e += we;
                perWorld.add(new WorldRow(w.getName(), w.getEnvironment().name(), wc, we));
            }
            worlds = List.copyOf(perWorld);
            chunks = c;
            entities = e;
        }
        Runtime rt = Runtime.getRuntime();
        List<PlayerRow> rows = new ArrayList<>();
        if (ticks % 60 == 0) {
            skins.clear();
        }
        Set<UUID> online = new HashSet<>();
        for (Player p : Bukkit.getOnlinePlayers()) {
            Location l = p.getLocation();
            online.add(p.getUniqueId());
            Object[] skin = skins.computeIfAbsent(p.getUniqueId(), u -> new Object[] {skinUrl(p), slim(p)});
            rows.add(new PlayerRow(p.getName(), p.getUniqueId(), l.getWorld().getName(), p.getPing(), p.getGameMode().name(),
                    Math.round(p.getHealth() * 10) / 10.0, p.getFoodLevel(), l.getBlockX(), l.getBlockY(), l.getBlockZ(),
                    p.getStatistic(Statistic.PLAY_ONE_MINUTE) / 20L / 60L, (String) skin[0], (Boolean) skin[1], defaultSkin(p.getUniqueId())));
        }
        skins.keySet().retainAll(online);
        players = List.copyOf(rows);
        double tps = Math.min(20.0, Bukkit.getTPS()[0]);
        Stats s = new Stats(System.currentTimeMillis(), tps, Bukkit.getAverageTickTime(), rt.totalMemory() - rt.freeMemory(),
                rt.maxMemory(), rows.size(), Bukkit.getMaxPlayers(), chunks, entities, worlds);
        stats = s;
        if (ticks % 10 == 1) {
            synchronized (history) {
                history.addLast(new Point(s.time(), s.tps(), s.mspt(), s.online()));
                while (history.size() > HISTORY) {
                    history.removeFirst();
                }
            }
        }
    }

    /** Adresse https du skin du joueur chez Mojang, ou {@code null} (serveur hors ligne : Steve ou Alex). */
    public static String skinUrl(Player p) {
        PlayerTextures tex = p.getPlayerProfile().getTextures();
        if (tex.getSkin() == null) {
            return null;
        }
        // un serveur mal configuré (bungeecord: true joignable en direct) laisse passer une adresse forgée : on ne garde
        // qu'une vraie texture de Mojang, sinon elle finirait dans un style= du panneau
        String url = tex.getSkin().toString().replaceFirst("^http://", "https://");
        return url.matches("https://textures\\.minecraft\\.net/texture/[0-9a-fA-F]{16,128}") ? url : null;
    }

    /** Modèle fin : celui du skin du joueur, ou de son skin par défaut s'il n'en a pas. */
    public static boolean slim(Player p) {
        PlayerTextures tex = p.getPlayerProfile().getTextures();
        return tex.getSkin() == null ? defaultSkin(p.getUniqueId()).startsWith("slim/") : tex.getSkinModel() == PlayerTextures.SkinModel.SLIM;
    }

    private static final String[] DEFAULT_SKINS = {"alex", "ari", "efe", "kai", "makena", "noor", "steve", "sunny", "zuri"};

    /**
     * Le skin par défaut que le jeu donne à un joueur sans skin (serveur hors ligne), le même que le client choisit :
     * 18 skins, les 9 fins puis les 9 larges, au rang {@code floorMod(uuid.hashCode(), 18)} (lu dans le client 1.21.11).
     * Rend « slim/ari », « wide/steve »… : le chemin de son image sous {@code assets/mc/skin/}.
     */
    public static String defaultSkin(UUID id) {
        int i = Math.floorMod(id.hashCode(), DEFAULT_SKINS.length * 2);
        return (i < DEFAULT_SKINS.length ? "slim/" : "wide/") + DEFAULT_SKINS[i % DEFAULT_SKINS.length];
    }

    public Stats stats() {
        return stats;
    }

    public List<PlayerRow> players() {
        return players;
    }

    public List<Point> history() {
        synchronized (history) {
            return List.copyOf(history);
        }
    }
}
