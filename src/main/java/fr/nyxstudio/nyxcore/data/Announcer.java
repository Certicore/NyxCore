package fr.nyxstudio.nyxcore.data;

import fr.nyxstudio.nyxcore.NyxCore;
import java.util.List;
import org.bukkit.Bukkit;
import org.bukkit.scheduler.BukkitTask;

/**
 * Annonces automatiques : les messages (MiniMessage) de {@code announcements.messages} sont envoyés à tout le serveur
 * l'un après l'autre, toutes les {@code interval-minutes}. Réglées depuis le panneau (Réglages) ou dans config.yml
 * puis {@code /nyx reload}.
 */
public final class Announcer {

    public static final int MAX_MESSAGES = 50;
    public static final int MAX_LENGTH = 512;

    private final NyxCore plugin;
    private BukkitTask task;
    private int next;

    public Announcer(NyxCore plugin) {
        this.plugin = plugin;
    }

    /** (Re)programme l'envoi d'après la config ; rien ne tourne si c'est coupé ou vide. */
    public void reload() {
        stop();
        if (!enabled() || messages().isEmpty()) {
            return;
        }
        long period = interval() * 60L * 20L;
        task = Bukkit.getScheduler().runTaskTimer(plugin, this::announce, period, period);
    }

    public void stop() {
        if (task != null) {
            task.cancel();
            task = null;
        }
    }

    public boolean enabled() {
        return plugin.getConfig().getBoolean("announcements.enabled", false);
    }

    public int interval() {
        return Math.max(1, Math.min(1440, plugin.getConfig().getInt("announcements.interval-minutes", 10)));
    }

    public List<String> messages() {
        return plugin.getConfig().getStringList("announcements.messages");
    }

    /** Enregistre (chaque valeur {@code null} est laissée telle quelle) et reprogramme. */
    public void save(Boolean enabled, Integer interval, List<String> messages) {
        if (enabled != null) {
            plugin.getConfig().set("announcements.enabled", enabled);
        }
        if (interval != null) {
            plugin.getConfig().set("announcements.interval-minutes", Math.max(1, Math.min(1440, interval)));
        }
        if (messages != null) {
            plugin.getConfig().set("announcements.messages", messages.stream().map(String::strip).filter(m -> !m.isEmpty())
                    .map(m -> m.length() > MAX_LENGTH ? m.substring(0, MAX_LENGTH) : m).limit(MAX_MESSAGES).toList());
        }
        plugin.saveConfig();
        next = 0;
        reload();
    }

    /** Envoie un message à tout le serveur (joueurs et console). */
    public void send(String miniMessage) {
        Bukkit.broadcast(SafeText.SAFE.deserialize(miniMessage));
    }

    private void announce() {
        List<String> m = messages();
        if (!m.isEmpty()) {
            send(m.get(next++ % m.size()));
        }
    }
}
