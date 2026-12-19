package fr.nyxstudio.nyxcore;

import fr.nyxstudio.nyxcore.web.Auth;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.event.ClickEvent;
import net.kyori.adventure.text.event.HoverEvent;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextDecoration;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabExecutor;
import org.bukkit.entity.Player;

/**
 * {@code /nyx panel} : un lien à usage unique vers le panneau, avec les droits de celui qui le demande.
 * {@code /nyx reload} : relit config.yml (annonces, langue ; serveur web relancé si le port ou l'adresse change).
 * {@code /nyx sessions [close <nom|all>]} : sessions du panneau ouvertes, et les fermer.
 * Messages dans la langue de {@code panel.language} : fichiers {@code lang/<langue>.properties} du jar (voir Messages).
 */
final class PanelCommand implements TabExecutor {

    private static final String ADMIN = "nyxcore.admin";

    private final NyxCore plugin;

    PanelCommand(NyxCore plugin) {
        this.plugin = plugin;
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        String sub = args.length == 0 ? "" : args[0].toLowerCase(Locale.ROOT);
        switch (sub) {
            case "panel" -> link(sender);
            case "reload" -> {
                if (!admin(sender)) {
                    return true;
                }
                plugin.reload();
                say(sender, plugin.msg("reload.done")); // dans la langue qui vient peut-être de changer
            }
            case "sessions" -> {
                if (!admin(sender)) {
                    return true;
                }
                if (args.length >= 3 && args[1].equalsIgnoreCase("close")) {
                    String who = args[2];
                    int n = plugin.auth().closeAll(who.equalsIgnoreCase("all") ? null : who);
                    say(sender, plugin.msg("sessions.closed", "n", n));
                    return true;
                }
                List<Auth.Session> list = plugin.auth().list();
                say(sender, plugin.msg("sessions.open", "n", list.size()));
                long now = System.currentTimeMillis();
                for (Auth.Session s : list) {
                    long h = Math.max(0, (s.expires() - now) / 3_600_000L);
                    sender.sendMessage(Component.text(" · ", NamedTextColor.DARK_GRAY).append(Component.text(s.name(), NamedTextColor.WHITE))
                            .append(Component.text("  " + (s.ip() == null ? "?" : s.ip()) + " · " + plugin.msg("sessions.left", "h", h), NamedTextColor.GRAY)));
                }
                if (!list.isEmpty()) {
                    sender.sendMessage(Component.text(plugin.msg("sessions.closeHint"), NamedTextColor.GRAY));
                }
            }
            default -> {
                usage(sender, "/nyx panel", plugin.msg("usage.panel"));
                if (sender.hasPermission(ADMIN)) {
                    usage(sender, "/nyx reload", plugin.msg("usage.reload"));
                    usage(sender, "/nyx sessions", plugin.msg("usage.sessions"));
                }
            }
        }
        return true;
    }

    private void link(CommandSender sender) {
        if (!plugin.webRunning()) {
            // pas de lien vers une page qui ne répond pas : dire pourquoi
            sender.sendMessage(Component.text(plugin.msg("link.portBusy", "port", plugin.port()), NamedTextColor.RED));
            return;
        }
        String token = plugin.auth().issue(sender);
        if (token == null) {
            sender.sendMessage(Component.text(plugin.msg("link.notAllowed"), NamedTextColor.RED));
            return;
        }
        String url = plugin.linkBase(sender) + "/login?t=" + token;
        int seconds = plugin.settings().linkSeconds();
        if (sender instanceof Player) {
            sender.sendMessage(Component.text("NyxCore ", NamedTextColor.LIGHT_PURPLE, TextDecoration.BOLD)
                    .append(Component.text("» ", NamedTextColor.DARK_GRAY))
                    .append(Component.text(plugin.msg("link.open"), NamedTextColor.WHITE, TextDecoration.UNDERLINED)
                            .clickEvent(ClickEvent.openUrl(url))
                            .hoverEvent(HoverEvent.showText(Component.text(url, NamedTextColor.GRAY))))
                    .append(Component.text(plugin.msg("link.note", "s", seconds), NamedTextColor.GRAY)));
        } else {
            sender.sendMessage(plugin.msg("link.console", "s", seconds, "url", url));
        }
    }

    private boolean admin(CommandSender sender) {
        if (sender.hasPermission(ADMIN)) {
            return true;
        }
        sender.sendMessage(Component.text(plugin.msg("admin.need", "perm", ADMIN), NamedTextColor.RED));
        return false;
    }

    private static void say(CommandSender sender, String text) {
        sender.sendMessage(Component.text("NyxCore ", NamedTextColor.LIGHT_PURPLE, TextDecoration.BOLD)
                .append(Component.text("» ", NamedTextColor.DARK_GRAY)).append(Component.text(text, NamedTextColor.GRAY)));
    }

    private static void usage(CommandSender sender, String cmd, String what) {
        sender.sendMessage(Component.text(cmd, NamedTextColor.LIGHT_PURPLE).append(Component.text(" — " + what, NamedTextColor.GRAY)));
    }

    @Override
    public List<String> onTabComplete(CommandSender sender, Command command, String label, String[] args) {
        List<String> out = new ArrayList<>();
        if (args.length == 1) {
            out.add("panel");
            if (sender.hasPermission(ADMIN)) {
                out.add("reload");
                out.add("sessions");
            }
        } else if (args.length == 2 && args[0].equalsIgnoreCase("sessions") && sender.hasPermission(ADMIN)) {
            out.add("close");
        } else if (args.length == 3 && args[1].equalsIgnoreCase("close") && sender.hasPermission(ADMIN)) {
            out.add("all");
            plugin.auth().list().forEach(s -> {
                if (!out.contains(s.name())) {
                    out.add(s.name());
                }
            });
        }
        String start = args.length == 0 ? "" : args[args.length - 1].toLowerCase(Locale.ROOT);
        out.removeIf(s -> !s.toLowerCase(Locale.ROOT).startsWith(start));
        return out;
    }
}
