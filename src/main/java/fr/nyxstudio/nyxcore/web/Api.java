package fr.nyxstudio.nyxcore.web;

import com.google.gson.JsonObject;
import com.sun.net.httpserver.HttpExchange;
import fr.nyxstudio.nyxcore.NyxCore;
import fr.nyxstudio.nyxcore.data.Announcer;
import fr.nyxstudio.nyxcore.data.SafeText;
import fr.nyxstudio.nyxcore.data.Sampler;
import fr.nyxstudio.nyxcore.integrations.Integrations;
import fr.nyxstudio.nyxcore.integrations.ItemRefs;
import fr.nyxstudio.nyxcore.integrations.Page;
import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.BiFunction;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.minimessage.MiniMessage;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.bukkit.Bukkit;
import org.bukkit.GameMode;
import org.bukkit.GameRule;
import org.bukkit.GameRules;
import org.bukkit.Location;
import org.bukkit.OfflinePlayer;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.attribute.Attribute;
import org.bukkit.attribute.AttributeInstance;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;
import org.bukkit.plugin.Plugin;

/**
 * L'API JSON du panneau. Lecture : les mesures figées du {@link Sampler} ; tout ce qui touche au monde passe par le fil
 * principal ({@link NyxCore#sync}). Écriture : en-tête {@code X-NyxCore: 1} exigé (une page d'un autre site ne peut
 * pas l'envoyer), droit de la session vérifié, action écrite dans le journal.
 */
final class Api {

    /** Règles du jeu proposées dans Réglages, sous leurs noms de 1.21.11 (les anciennes constantes de GameRule partent). */
    private static final Map<String, GameRule<Boolean>> RULES = new LinkedHashMap<>();

    static {
        RULES.put("keep_inventory", GameRules.KEEP_INVENTORY);
        RULES.put("mob_griefing", GameRules.MOB_GRIEFING);
        RULES.put("advance_time", GameRules.ADVANCE_TIME);
        RULES.put("pvp", GameRules.PVP);
        RULES.put("show_advancement_messages", GameRules.SHOW_ADVANCEMENT_MESSAGES);
    }

    private static final MiniMessage MM = MiniMessage.miniMessage();
    private static final PlainTextComponentSerializer PLAIN = PlainTextComponentSerializer.plainText();

    private final NyxCore plugin;
    private final Skins skins = new Skins();
    private final Limiter limiter;

    Api(NyxCore plugin, Limiter limiter) {
        this.plugin = plugin;
        this.limiter = limiter;
    }

    void handle(HttpExchange ex, String route) throws Exception {
        String cookie = Http.cookie(ex, plugin.settings().cookieName());
        Auth.Session s = plugin.auth().recheck(plugin.auth().session(cookie, Http.ip(ex)));
        if (s == null) {
            Http.error(ex, 401, "login");
            return;
        }
        boolean post = ex.getRequestMethod().equals("POST");
        if (post && !"1".equals(ex.getRequestHeaders().getFirst("X-NyxCore"))) {
            Http.error(ex, 403, "header");
            return;
        }
        String[] p = route.split("/");
        switch (p[0]) {
            case "me" -> me(ex, s);
            case "server" -> Http.json(ex, 200, server(s));
            case "stats" -> Http.json(ex, 200, plugin.sampler().stats());
            case "history" -> Http.json(ex, 200, plugin.sampler().history());
            case "skin" -> {
                if (need(ex, s, "players")) {
                    skin(ex, p.length > 1 ? p[1] : "");
                }
            }
            case "players" -> {
                if (!need(ex, s, "players")) {
                    return;
                }
                if (p.length == 1) {
                    Http.json(ex, 200, plugin.sampler().players());
                } else if (p.length == 2) {
                    player(ex, p[1]);
                } else if (post) {
                    // voir les joueurs ne suffit pas pour agir : un droit par sorte d'action
                    String right = switch (p[2]) {
                        case "give" -> "players.give";
                        case "gamemode" -> "players.gamemode";
                        case "money" -> "players.money";
                        case "group" -> "players.groups";
                        case "spawn" -> "mobs";
                        default -> "players.manage"; // kick, message, heal, goto, warp
                    };
                    if (need(ex, s, right)) {
                        action(ex, s, p[1], p[2]);
                    }
                } else {
                    Http.error(ex, 405, "method");
                }
            }
            case "console" -> {
                if (!need(ex, s, "console")) {
                    return;
                }
                if (post) {
                    command(ex, s);
                } else {
                    long since = parseLong(Http.query(ex).get("since"));
                    Http.json(ex, 200, plugin.console().since(since));
                }
            }
            case "audit" -> {
                if (need(ex, s, "audit")) {
                    // adresses abrégées pour qui n'a pas tous les droits
                    Http.json(ex, 200, s.full() ? plugin.audit().recent() : plugin.audit().recent().stream()
                            .map(e -> new fr.nyxstudio.nyxcore.data.Audit.Entry(e.time(), e.who(), e.action(), e.target(), Http.maskIp(e.ip()), e.via())).toList());
                }
            }
            case "settings" -> {
                if (!need(ex, s, "settings")) {
                    return;
                }
                if (post) {
                    saveSettings(ex, s);
                } else {
                    Http.json(ex, 200, plugin.sync(this::settings));
                }
            }
            case "perf" -> {
                if (need(ex, s, "perf") && (!post || need(ex, s, "perf.fix"))) {
                    perf(ex, s, p, post);
                }
            }
            case "module" -> {
                if (need(ex, s, "modules")) {
                    module(ex, s, p, post);
                }
            }
            case "announcements" -> {
                if (need(ex, s, "settings")) {
                    announcements(ex, s, p, post);
                }
            }
            case "whitelist" -> {
                if (!need(ex, s, "settings")) {
                    return;
                }
                if (post && p.length == 2) {
                    whitelist(ex, s, p[1]);
                } else {
                    Http.error(ex, 405, "method");
                }
            }
            case "sessions" -> {
                if (need(ex, s, "settings")) {
                    sessions(ex, s, p, post);
                }
            }
            case "access" -> access(ex, s, p, post);
            case "logout" -> {
                if (!post) {
                    Http.error(ex, 405, "method"); // une balise <img> d'une autre page ne déconnecte personne
                    return;
                }
                plugin.auth().close(cookie);
                ex.getResponseHeaders().add("Set-Cookie", plugin.settings().cookieName() + "=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0"
                        + (plugin.secureCookie() ? "; Secure" : ""));
                Http.json(ex, 200, Map.of("ok", true));
            }
            // intégrations (1.1) : chaque liste demande le droit de l'action qu'elle sert
            case "integrations" -> Http.json(ex, 200, plugin.sync(() -> plugin.integrations().status()));
            case "items" -> {
                if (need(ex, s, "players.give")) {
                    Http.json(ex, 200, plugin.sync(() -> plugin.integrations().refs().custom()));
                }
            }
            case "mobs" -> {
                if (need(ex, s, "mobs")) {
                    Integrations.Mobs m = plugin.integrations().mobs();
                    Http.json(ex, 200, m == null ? List.of() : plugin.sync(m::mobs));
                }
            }
            case "groups" -> {
                if (need(ex, s, "players.groups")) {
                    Http.json(ex, 200, plugin.sync(() -> groups(s)));
                }
            }
            case "warps" -> {
                if (need(ex, s, "players")) {
                    Integrations.Ess e = plugin.integrations().essentials();
                    Http.json(ex, 200, e == null ? List.of() : plugin.sync(e::warps));
                }
            }
            case "regions" -> {
                if (need(ex, s, "regions")) {
                    regions(ex, s, p, post);
                }
            }
            // pages de gestion des intégrations (1.3) : /api/x/<id>/<chemin…>
            case "x" -> {
                if (p.length < 2 || !Auth.RIGHTS.contains("integ." + p[1])) {
                    Http.error(ex, 404, "unknown");
                } else if (need(ex, s, "integ." + p[1])) {
                    page(ex, s, p, post);
                }
            }
            default -> Http.error(ex, 404, "unknown");
        }
    }

    /** Groupes LuckPerms, avec ceux que cette session peut donner ou retirer (plus faibles que son plus fort groupe). */
    private List<Map<String, Object>> groups(Auth.Session s) {
        Integrations.Groups g = plugin.integrations().groups();
        if (g == null) {
            return List.of();
        }
        int mine = g.weight(s.uuid());
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> it : g.groups()) {
            Map<String, Object> m = new LinkedHashMap<>(it);
            m.put("allowed", (int) it.get("weight") < mine);
            out.add(m);
        }
        return out;
    }

    /** {@code GET regions} : mondes ; {@code GET regions/<monde>} : ses régions ; {@code POST regions/<monde>/<id>} : PvP ou construction. */
    private void regions(HttpExchange ex, Auth.Session s, String[] p, boolean post) throws Exception {
        Integrations.Regions r = plugin.integrations().regions();
        if (r == null) {
            Http.error(ex, 404, "integration");
            return;
        }
        if (!post) {
            if (p.length == 1) {
                Http.json(ex, 200, plugin.sync(r::worlds));
                return;
            }
            List<Map<String, Object>> list = plugin.sync(() -> {
                World w = Bukkit.getWorld(p[1]);
                return w == null ? null : r.regions(w);
            });
            if (list == null) {
                Http.error(ex, 404, "world");
            } else {
                Http.json(ex, 200, list);
            }
            return;
        }
        if (p.length != 3) {
            Http.error(ex, 400, "route");
            return;
        }
        JsonObject body = Http.body(ex);
        String flag = str(body, "flag", ""), value = str(body, "value", "");
        String error = plugin.sync(() -> {
            World w = Bukkit.getWorld(p[1]);
            return w == null ? "world" : r.flag(w, p[2], flag, value);
        });
        if (error != null) {
            Http.error(ex, 400, error);
            return;
        }
        plugin.audit().log(s.name(), "set " + flag + " " + value + " on", "region " + p[2] + " (" + p[1] + ")", Http.ip(ex), via(ex));
        Http.json(ex, 200, Map.of("ok", true));
    }

    /** Une page de gestion d'intégration ({@link Page}) : appel (fil principal sauf exception), journal, réponse. */
    private void page(HttpExchange ex, Auth.Session s, String[] p, boolean post) throws Exception {
        Page page = plugin.integrations().page(p[1]);
        if (page == null) {
            Http.error(ex, 404, "integration");
            return;
        }
        List<String[]> audits = new ArrayList<>();
        // créer un objet (formulaire simple ou Atelier) : droit items.create en plus de celui de la page ; l'Atelier envoie
        // ses textures et son modèle dans le corps (1 Mo au plus pour cette route seulement)
        // (les pages d'objets seulement : poser un marchand ou un PNJ passe aussi par « create »)
        boolean making = post && p.length >= 3 && Set.of("oraxen", "nexo", "itemsadder", "mmoitems").contains(p[1])
                && (p[2].equals("create") || p[2].equals("wizard") || p[2].equals("clone"));
        if (making && !need(ex, s, "items.create")) {
            return;
        }
        JsonObject body;
        try {
            body = post ? Http.body(ex, making ? 1024 * 1024 : 64 * 1024) : new JsonObject();
        } catch (Http.TooBig e) {
            Http.error(ex, 413, "too_big");
            return;
        }
        Page.Call call = new Page.Call(ex.getRequestMethod(), List.of(java.util.Arrays.copyOfRange(p, 2, p.length)), Http.query(ex),
                body, s.name(), s.uuid(), s.full(), audits);
        Object out;
        try {
            out = page.async(call) ? page.handle(call) : plugin.sync(() -> page.handle(call));
        } catch (Page.Fail f) {
            Http.error(ex, f.status, f.getMessage());
            return;
        } catch (java.util.concurrent.ExecutionException e) {
            if (e.getCause() instanceof Page.Fail f) {
                Http.error(ex, f.status, f.getMessage());
                return;
            }
            throw e;
        }
        for (String[] a : audits) {
            plugin.audit().log(s.name(), a[0], a[1], Http.ip(ex), via(ex));
        }
        Http.json(ex, 200, out == null ? Map.of("ok", true) : out);
    }

    private boolean need(HttpExchange ex, Auth.Session s, String right) throws IOException {
        if (s.can(right)) {
            return true;
        }
        Http.error(ex, 403, "right:" + right);
        return false;
    }

    private void me(HttpExchange ex, Auth.Session s) throws Exception {
        boolean inGame = s.uuid() != null && plugin.sync(() -> Bukkit.getPlayer(s.uuid()) != null);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("name", s.name());
        out.put("uuid", s.uuid() == null ? null : s.uuid().toString());
        out.put("rights", s.rights());
        out.put("session", s.shortId());
        out.put("inGame", inGame);
        // page Accès (1.4) : qui règle, comment on est entré, a-t-on son propre mot de passe
        out.put("full", s.full());
        out.put("via", s.via());
        Access.Person own = plugin.access().person(s.uuid());
        out.put("password", own != null && own.password());
        Http.json(ex, 200, out);
    }

    private Map<String, Object> server(Auth.Session s) {
        Map<String, Object> out = new LinkedHashMap<>();
        String motd = MM.serialize(Bukkit.motd());
        String name = plugin.getConfig().getString("panel.server-name", "");
        if (name.isBlank()) {
            name = PLAIN.serialize(Bukkit.motd()).split("\n")[0].strip();
        }
        out.put("name", name.isBlank() ? "Minecraft server" : name);
        out.put("language", plugin.language());
        out.put("motd", motd);
        out.put("software", Bukkit.getName());
        out.put("minecraft", Bukkit.getMinecraftVersion());
        out.put("uptimeMs", ManagementFactory.getRuntimeMXBean().getUptime());
        out.put("address", Bukkit.getIp().isBlank() ? "*:" + Bukkit.getPort() : Bukkit.getIp() + ":" + Bukkit.getPort());
        out.put("maxPlayers", Bukkit.getMaxPlayers());
        out.put("sessions", plugin.auth().open());
        // durées réglées dans config.yml, dites sur la page Accès
        out.put("linkSeconds", plugin.settings().linkSeconds());
        out.put("sessionHours", plugin.settings().sessionHours());
        List<Map<String, Object>> modules = new ArrayList<>();
        for (Plugin pl : Bukkit.getPluginManager().getPlugins()) {
            String n = pl.getName();
            if (n.startsWith("Nyx") && !n.equals("NyxCore")) {
                modules.add(Map.of("name", n, "version", pl.getPluginMeta().getVersion(), "enabled", pl.isEnabled()));
            }
        }
        out.put("modules", modules);
        // tous les plugins (nom, version, actif) : la page Intégrations y reconnaît MythicMobs, Nexo, EssentialsX…
        // (seulement pour une session qui a au moins un droit : la liste des versions aide à chercher une faille)
        List<Map<String, Object>> plugins = new ArrayList<>();
        for (Plugin pl : s.rights().isEmpty() ? new Plugin[0] : Bukkit.getPluginManager().getPlugins()) {
            if (!pl.getName().equals("NyxCore")) {
                plugins.add(Map.of("name", pl.getName(), "version", pl.getPluginMeta().getVersion(), "enabled", pl.isEnabled()));
            }
        }
        plugins.sort(Comparator.comparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        out.put("plugins", plugins);
        return out;
    }

    /** {@code /api/skin/<pseudo>} : le skin d'un joueur en ligne (404 : serveur hors ligne, ou téléchargements coupés). */
    private void skin(HttpExchange ex, String name) throws Exception {
        String url = plugin.sampler().players().stream().filter(r -> r.name().equals(name)).map(r -> r.skin())
                .filter(java.util.Objects::nonNull).findFirst().orElse(null);
        // textures.download: false = le serveur ne contacte pas Mojang, y compris pour les skins
        byte[] png = url == null || !plugin.settings().mojang() ? null : skins.get(url);
        if (png == null) {
            Http.error(ex, 404, "not_found");
            return;
        }
        ex.getResponseHeaders().set("Cache-Control", "private, max-age=300");
        Http.send(ex, 200, "image/png", png);
    }

    private void player(HttpExchange ex, String name) throws Exception {
        Map<String, Object> out = plugin.sync(() -> {
            Player p = Bukkit.getPlayerExact(name);
            if (p == null) {
                return null;
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", p.getName());
            m.put("uuid", p.getUniqueId().toString());
            m.put("selected", p.getInventory().getHeldItemSlot());
            m.put("level", p.getLevel());
            m.put("exp", p.getExp());
            m.put("firstPlayed", p.getFirstPlayed());
            // skin : adresse de la texture chez Mojang (absente sur un serveur hors ligne : le panneau dessine Steve)
            m.put("skin", Sampler.skinUrl(p));
            m.put("slim", Sampler.slim(p));
            m.put("base", Sampler.defaultSkin(p.getUniqueId()));
            List<Map<String, Object>> inv = new ArrayList<>();
            ItemStack[] items = p.getInventory().getStorageContents();
            for (int i = 0; i < items.length; i++) {
                Map<String, Object> slot = item(items[i]);
                if (slot != null) {
                    slot.put("slot", i);
                    inv.add(slot);
                }
            }
            m.put("inventory", inv);
            List<Object> armor = new ArrayList<>();
            for (ItemStack it : p.getInventory().getArmorContents()) {
                armor.add(item(it)); // bottes, jambières, plastron, casque
            }
            m.put("armor", armor);
            m.put("offhand", item(p.getInventory().getItemInOffHand()));
            Map<String, Object> stats = new LinkedHashMap<>();
            stats.put("deaths", p.getStatistic(org.bukkit.Statistic.DEATHS));
            stats.put("mobKills", p.getStatistic(org.bukkit.Statistic.MOB_KILLS));
            stats.put("playerKills", p.getStatistic(org.bukkit.Statistic.PLAYER_KILLS));
            stats.put("walkedKm", (p.getStatistic(org.bukkit.Statistic.WALK_ONE_CM) + p.getStatistic(org.bukkit.Statistic.SPRINT_ONE_CM)) / 100_000.0);
            stats.put("jumps", p.getStatistic(org.bukkit.Statistic.JUMP));
            m.put("stats", stats);
            // intégrations : argent (Vault), groupes (LuckPerms), homes et surnom (Essentials)
            m.put("extras", plugin.integrations().player(p));
            return m;
        });
        if (out == null) {
            Http.error(ex, 404, "offline");
        } else {
            Http.json(ex, 200, out);
        }
    }

    private void action(HttpExchange ex, Auth.Session s, String name, String action) throws Exception {
        JsonObject body = Http.body(ex);
        int[] given = {0}; // quantité vraiment donnée (bornée), pour le journal
        String[] detail = {null}; // texte du journal des actions des intégrations
        String[] warning = {null}; // action faite, mais à expliquer (mob hostile en difficulté paisible)
        String error = plugin.sync(() -> {
            Player p = Bukkit.getPlayerExact(name);
            if (p == null) {
                return "offline";
            }
            switch (action) {
                case "kick" -> p.kick(Component.text(str(body, "reason", "Kicked from the panel")));
                case "message" -> {
                    String text = str(body, "text", "").strip();
                    if (text.isEmpty()) {
                        return "empty";
                    }
                    p.sendMessage(Component.text("[Panel] " + s.name() + ": ", NamedTextColor.LIGHT_PURPLE)
                            .append(Component.text(text, NamedTextColor.WHITE)));
                }
                case "heal" -> {
                    AttributeInstance max = p.getAttribute(Attribute.MAX_HEALTH);
                    p.setHealth(max == null ? 20 : max.getValue());
                    p.setFoodLevel(20);
                    p.setSaturation(20);
                    p.setFireTicks(0);
                }
                case "give" -> {
                    String id = str(body, "item", "");
                    int colon = id.indexOf(':');
                    String source = colon > 0 ? id.substring(0, colon) : "";
                    if (source.equals("mythic") || source.equals("oraxen") || source.equals("mmoitems")) { // objet custom d'une intégration
                        Integrations.Items src = plugin.integrations().items(source);
                        ItemStack proto = src == null ? null : src.create(id.substring(colon + 1), 1);
                        if (proto == null) {
                            return src == null ? "integration" : "item";
                        }
                        int max = Math.max(1, proto.getMaxStackSize());
                        int amount = Math.max(1, Math.min(36 * max, body.has("amount") ? body.get("amount").getAsInt() : 1));
                        given[0] = amount;
                        for (int left = amount; left > 0; left -= max) {
                            ItemStack st = proto.clone();
                            st.setAmount(Math.min(max, left));
                            p.getInventory().addItem(st).values().forEach(rest -> p.getWorld().dropItemNaturally(p.getLocation(), rest));
                        }
                        return null;
                    }
                    Material m = Material.matchMaterial(id);
                    if (m == null || !m.isItem() || m.isAir() || ItemRefs.RESTRICTED.contains(m.name())) {
                        return "item";
                    }
                    int max = m.getMaxStackSize();
                    int amount = Math.max(1, Math.min(36 * max, body.has("amount") ? body.get("amount").getAsInt() : 1));
                    given[0] = amount;
                    // par piles de la taille normale de l'objet (addItem ne coupe pas un objet non empilable)
                    for (int left = amount; left > 0; left -= max) {
                        p.getInventory().addItem(new ItemStack(m, Math.min(max, left))).values()
                                .forEach(rest -> p.getWorld().dropItemNaturally(p.getLocation(), rest));
                    }
                }
                case "gamemode" -> {
                    try {
                        p.setGameMode(GameMode.valueOf(str(body, "mode", "").toUpperCase(Locale.ROOT)));
                    } catch (IllegalArgumentException e) {
                        return "mode";
                    }
                }
                case "goto" -> {
                    Player me = s.uuid() == null ? null : Bukkit.getPlayer(s.uuid());
                    if (me == null) {
                        return "not_in_game";
                    }
                    me.teleport(p);
                }
                case "money" -> {
                    Integrations.Money mo = plugin.integrations().money();
                    if (mo == null) {
                        return "integration";
                    }
                    double amount = body.has("amount") ? body.get("amount").getAsDouble() : 0;
                    if (!(amount > 0) || amount > 1_000_000_000) {
                        return "amount";
                    }
                    boolean give = str(body, "op", "").equals("give");
                    String err = give ? mo.deposit(p, amount) : str(body, "op", "").equals("take") ? mo.withdraw(p, amount) : "op";
                    if (err != null) {
                        return err;
                    }
                    detail[0] = (give ? "gave " : "took ") + mo.format(amount) + (give ? " to" : " from");
                }
                case "group" -> {
                    Integrations.Groups g = plugin.integrations().groups();
                    if (g == null) {
                        return "integration";
                    }
                    String group = str(body, "group", "").strip(), op = str(body, "op", "");
                    int w = g.groupWeight(group);
                    if (w < 0) {
                        return "group";
                    }
                    if (w >= g.weight(s.uuid())) {
                        return "weight"; // jamais un groupe aussi fort que les siens : pas de montée en droits depuis le panneau
                    }
                    long days = body.has("days") ? Math.max(0, Math.min(3650, body.get("days").getAsLong())) : 0;
                    String err = op.equals("add") ? g.add(p, group, days * 86_400) : op.equals("remove") ? g.remove(p, group) : "op";
                    if (err != null) {
                        return err;
                    }
                    detail[0] = op.equals("add") ? "added group " + group + (days > 0 ? " for " + days + " d" : "") + " to" : "removed group " + group + " from";
                }
                case "warp" -> {
                    Integrations.Ess e = plugin.integrations().essentials();
                    if (e == null) {
                        return "integration";
                    }
                    String warp = str(body, "warp", "");
                    String err = e.warp(p, warp);
                    if (err != null) {
                        return err;
                    }
                    detail[0] = "sent to warp " + warp;
                }
                case "spawn" -> {
                    Integrations.Mobs mb = plugin.integrations().mobs();
                    if (mb == null) {
                        return "integration";
                    }
                    String mob = str(body, "mob", "");
                    int count = Math.max(1, Math.min(10, body.has("amount") ? body.get("amount").getAsInt() : 1));
                    // trois blocs devant le joueur, à sa hauteur (s'il regarde droit en haut ou en bas : vers l'est)
                    org.bukkit.util.Vector dir = p.getLocation().getDirection().setY(0);
                    Location at = p.getLocation().add(dir.lengthSquared() < 1e-4 ? new org.bukkit.util.Vector(3, 0, 0) : dir.normalize().multiply(3));
                    String err = mb.spawn(at, mob, count);
                    if (err != null) {
                        return err;
                    }
                    detail[0] = "spawned " + count + " " + mob + " next to";
                    boolean noMonsters = p.getWorld().getDifficulty() == org.bukkit.Difficulty.PEACEFUL || !p.getWorld().getAllowMonsters();
                    if (noMonsters && mb.hostile(mob)) {
                        warning[0] = "peaceful"; // paisible ou spawn-monsters=false : un mob hostile disparaît aussitôt (un mouton reste)
                    }
                }
                default -> {
                    return "unknown";
                }
            }
            return null;
        });
        if (error != null) {
            Http.error(ex, error.equals("offline") ? 404 : 400, error);
            return;
        }
        String text = detail[0] != null ? detail[0] : switch (action) {
            // objets du jeu en minuscules (« diamond ») ; objets custom tels quels (« mythic:KingsCrown »)
            case "give" -> {
                String item = str(body, "item", "");
                yield "gave " + given[0] + " " + (item.matches("(?i)(mythic|oraxen|mmoitems):.+") ? item : item.toLowerCase(Locale.ROOT).replace("minecraft:", "")) + " to";
            }
            case "gamemode" -> "set the game mode " + str(body, "mode", "") + " of";
            case "goto" -> "teleported to";
            case "message" -> "messaged";
            case "heal" -> "healed";
            default -> action + "ed";
        };
        plugin.audit().log(s.name(), text, name, Http.ip(ex), via(ex));
        Http.json(ex, 200, warning[0] == null ? Map.of("ok", true) : Map.of("ok", true, "warning", warning[0]));
    }

    /** En-tête {@code X-NyxCore-Via: nyxie} : l'action vient d'une carte de Nyxie confirmée (rien d'autre n'est accepté). */
    private static String via(HttpExchange ex) {
        return "nyxie".equals(ex.getRequestHeaders().getFirst("X-NyxCore-Via")) ? "Nyxie" : null;
    }

    private void command(HttpExchange ex, Auth.Session s) throws Exception {
        if (!s.can("console.execute")) {
            Http.error(ex, 403, "right:console.execute");
            return;
        }
        String cmd = str(Http.body(ex), "command", "").strip();
        if (cmd.startsWith("/")) {
            cmd = cmd.substring(1);
        }
        if (cmd.isEmpty()) {
            Http.error(ex, 400, "empty");
            return;
        }
        String run = cmd;
        boolean ok = plugin.sync(() -> Bukkit.dispatchCommand(Bukkit.getConsoleSender(), run));
        plugin.audit().log(s.name(), "ran /" + run, "", Http.ip(ex));
        Http.json(ex, 200, Map.of("ok", ok));
    }

    /** {@code /api/perf/<route...>} : l'analyse et les optimisations (voir {@link fr.nyxstudio.nyxcore.perf.Perf}). */
    private void perf(HttpExchange ex, Auth.Session s, String[] p, boolean post) throws Exception {
        String route = String.join("/", java.util.Arrays.copyOfRange(p, 1, p.length));
        if (!post && p.length == 3 && p[1].equals("terrain")) { // la carte voxel d'un chunk : lue hors du fil principal, comme les pages d'intégration
            org.bukkit.World world = Bukkit.getWorld(p[2]);
            if (world == null) {
                Http.error(ex, 404, "world");
            } else {
                Http.json(ex, 200, fr.nyxstudio.nyxcore.integrations.Terrain.sample(world, Http.query(ex)));
            }
            return;
        }
        JsonObject body = post ? Http.body(ex) : new JsonObject();
        if (!post) {
            Http.query(ex).forEach(body::addProperty);
        }
        List<String[]> audits = new ArrayList<>();
        Object out;
        try {
            out = plugin.sync(() -> plugin.perf().handle(route, post, body, s.name(), s.uuid(), audits));
        } catch (fr.nyxstudio.nyxcore.perf.Perf.Fail f) {
            Http.error(ex, 400, f.getMessage());
            return;
        } catch (java.util.concurrent.ExecutionException e) {
            if (e.getCause() instanceof fr.nyxstudio.nyxcore.perf.Perf.Fail f) {
                Http.error(ex, 400, f.getMessage());
                return;
            }
            throw e;
        }
        for (String[] a : audits) {
            plugin.audit().log(s.name(), a[0], a[1], Http.ip(ex), via(ex));
        }
        Http.json(ex, 200, out);
    }

    /** {@code /api/module/<Plugin>/<route...>} : relayé au module (voir {@link Modules}). */
    private void module(HttpExchange ex, Auth.Session s, String[] p, boolean post) throws Exception {
        if (p.length < 3) {
            Http.error(ex, 404, "unknown");
            return;
        }
        BiFunction<String, Map<String, Object>, Object> bridge = Modules.find(p[1]);
        if (bridge == null) {
            Http.error(ex, 404, "module_missing");
            return;
        }
        if (!post && p.length == 4 && p[2].equals("terrain")) { // la carte voxel d'une page de module : lue hors du fil principal
            org.bukkit.World world = Bukkit.getWorld(p[3]);
            if (world == null) {
                Http.error(ex, 404, "world");
            } else {
                Http.json(ex, 200, fr.nyxstudio.nyxcore.integrations.Terrain.sample(world, Http.query(ex)));
            }
            return;
        }
        String route = String.join("/", java.util.Arrays.copyOfRange(p, 2, p.length));
        // création par l'Atelier (images et modèle dans le corps) : son droit à lui, et la limite de 1 Mo des pages d'objets
        boolean making = post && "wizard/create".equals(route);
        boolean uploading = post && "upload".equals(route); // un .bbmodel en base64 : 24 Mo une fois décodé
        if ((making || uploading) && !need(ex, s, "items.create")) {
            return;
        }
        Map<String, Object> params = new LinkedHashMap<String, Object>(Http.query(ex));
        if (post) {
            @SuppressWarnings("unchecked")
            Map<String, Object> body;
            try {
                body = Http.GSON.fromJson(uploading ? Http.body(ex, 33 << 20) : making ? Http.body(ex, 1 << 20) : Http.body(ex), Map.class);
            } catch (Http.TooBig e) {
                Http.error(ex, 413, "too_big");
                return;
            }
            if (body != null) {
                params.putAll(body);
            }
        }
        params.keySet().removeIf(k -> k.startsWith("_")); // _post, _by… ne viennent que de NyxCore
        if (post) {
            params.put("_post", Boolean.TRUE);
        }
        params.put("_by", s.name());
        params.put("_uuid", s.uuid() == null ? null : s.uuid().toString());
        params.put("_rights", List.copyOf(s.rights()));
        Object out = plugin.sync(() -> bridge.apply(route, params));
        if (post) {
            plugin.audit().log(s.name(), "used " + p[1] + " " + route, String.valueOf(params.getOrDefault("chunk", "")), Http.ip(ex));
        }
        Http.json(ex, 200, out == null ? Map.of("ok", true) : out);
    }

    private Map<String, Object> settings() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("motd", MM.serialize(Bukkit.motd()));
        out.put("maxPlayers", Bukkit.getMaxPlayers());
        out.put("whitelist", Bukkit.hasWhitelist());
        out.put("whitelistPlayers", whitelistNames());
        out.put("viewDistance", Bukkit.getViewDistance());
        World main = Bukkit.getWorlds().getFirst();
        Map<String, Object> rules = new LinkedHashMap<>();
        RULES.forEach((k, rule) -> rules.put(k, main.getGameRuleValue(rule)));
        out.put("rules", rules);
        return out;
    }

    private void saveSettings(HttpExchange ex, Auth.Session s) throws Exception {
        JsonObject body = Http.body(ex);
        List<String> changed = plugin.sync(() -> {
            List<String> done = new ArrayList<>();
            if (body.has("motd")) {
                String motd = body.get("motd").getAsString();
                if (motd.length() <= 300) {
                    Bukkit.motd(SafeText.SAFE.deserialize(motd));
                    plugin.getConfig().set("saved.motd", motd);
                    plugin.saveConfig();
                    done.add("MOTD");
                }
            }
            if (body.has("maxPlayers")) {
                Bukkit.setMaxPlayers(Math.max(1, Math.min(10_000, body.get("maxPlayers").getAsInt())));
                done.add("max players " + Bukkit.getMaxPlayers());
            }
            if (body.has("whitelist")) {
                Bukkit.setWhitelist(body.get("whitelist").getAsBoolean());
                done.add("whitelist " + (Bukkit.hasWhitelist() ? "on" : "off"));
            }
            if (body.has("rules") && body.get("rules").isJsonObject()) {
                JsonObject r = body.getAsJsonObject("rules");
                for (Map.Entry<String, GameRule<Boolean>> e : RULES.entrySet()) {
                    if (r.has(e.getKey())) {
                        boolean v = r.get(e.getKey()).getAsBoolean();
                        Bukkit.getWorlds().forEach(w -> w.setGameRule(e.getValue(), v));
                        done.add(e.getKey() + " " + (v ? "on" : "off"));
                    }
                }
            }
            return done;
        });
        if (!changed.isEmpty()) {
            plugin.audit().log(s.name(), "changed " + String.join(", ", changed), "", Http.ip(ex));
        }
        Http.json(ex, 200, Map.of("ok", true, "changed", changed));
    }

    private static List<String> whitelistNames() {
        return Bukkit.getWhitelistedPlayers().stream().map(OfflinePlayer::getName).filter(n -> n != null && !n.isBlank())
                .sorted(String.CASE_INSENSITIVE_ORDER).toList();
    }

    /** {@code GET announcements} ; {@code POST announcements} (réglages) ; {@code POST announcements/send} (envoyer tout de suite). */
    private void announcements(HttpExchange ex, Auth.Session s, String[] p, boolean post) throws Exception {
        Announcer a = plugin.announcer();
        if (!post) {
            Http.json(ex, 200, plugin.sync(() -> Map.of("enabled", a.enabled(), "interval", a.interval(), "messages", a.messages())));
            return;
        }
        JsonObject body = Http.body(ex);
        if (p.length >= 2 && p[1].equals("send")) {
            String text = str(body, "text", "").strip();
            if (text.isEmpty() || text.length() > Announcer.MAX_LENGTH) {
                Http.error(ex, 400, "empty");
                return;
            }
            plugin.sync(() -> {
                a.send(text);
                return null;
            });
            plugin.audit().log(s.name(), "sent an announcement", "", Http.ip(ex));
            Http.json(ex, 200, Map.of("ok", true));
            return;
        }
        Boolean enabled = body.has("enabled") ? body.get("enabled").getAsBoolean() : null;
        Integer interval = body.has("interval") ? body.get("interval").getAsInt() : null;
        List<String> messages = null;
        if (body.has("messages") && body.get("messages").isJsonArray()) {
            messages = new ArrayList<>();
            for (var e : body.getAsJsonArray("messages")) {
                messages.add(e.getAsString());
            }
        }
        List<String> list = messages;
        plugin.sync(() -> {
            a.save(enabled, interval, list);
            return null;
        });
        plugin.audit().log(s.name(), "changed the announcements", "", Http.ip(ex));
        Http.json(ex, 200, plugin.sync(() -> Map.of("ok", true, "enabled", a.enabled(), "interval", a.interval(), "messages", a.messages())));
    }

    /** {@code POST whitelist/add|remove} {@code {name}} : la commande vanilla, avec sa réponse (pseudo inconnu…). */
    private void whitelist(HttpExchange ex, Auth.Session s, String action) throws Exception {
        String name = str(Http.body(ex), "name", "").strip();
        if (!(action.equals("add") || action.equals("remove")) || !name.matches("[.*]?[A-Za-z0-9_]{1,16}")) {
            Http.error(ex, 400, "name");
            return;
        }
        List<String> messages = new ArrayList<>();
        List<String> players = plugin.sync(() -> {
            CommandSender who = Bukkit.createCommandSender(c -> messages.add(PLAIN.serialize(c)));
            Bukkit.dispatchCommand(who, "whitelist " + action + " " + name);
            return whitelistNames();
        });
        plugin.audit().log(s.name(), action.equals("add") ? "added to the whitelist" : "removed from the whitelist", name, Http.ip(ex));
        Http.json(ex, 200, Map.of("ok", true, "messages", messages, "players", players));
    }

    /** {@code GET sessions} ; {@code POST sessions/<id>/close}. Les cookies ne sortent jamais : seulement un identifiant court. */
    private void sessions(HttpExchange ex, Auth.Session s, String[] p, boolean post) throws Exception {
        if (!post) {
            List<Map<String, Object>> out = new ArrayList<>();
            for (Auth.Session o : plugin.auth().list()) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", o.shortId());
                m.put("name", o.name());
                m.put("created", o.created());
                m.put("expires", o.expires());
                m.put("ip", s.full() ? o.ip() : Http.maskIp(o.ip()));
                m.put("via", o.via());
                m.put("current", o.key().equals(s.key()));
                m.put("closable", Auth.canClose(s, o));
                out.add(m);
            }
            out.sort(Comparator.comparing(m -> !(Boolean) m.get("current")));
            Http.json(ex, 200, out);
            return;
        }
        if (p.length < 3 || !p[2].equals("close")) {
            Http.error(ex, 404, "unknown");
            return;
        }
        Auth.Session target = plugin.auth().byShortId(p[1]);
        if (target == null) {
            Http.error(ex, 404, "session");
            return;
        }
        if (!Auth.canClose(s, target)) {
            Http.error(ex, 403, "rights"); // on ne ferme pas la session de quelqu'un qui a plus de droits que soi
            return;
        }
        plugin.auth().close(target);
        plugin.audit().log(s.name(), "closed a panel session of", target.name(), Http.ip(ex));
        Http.json(ex, 200, Map.of("ok", true));
    }

    /* ------------------------------------------------------------------ page Accès (1.4) -- */

    /** Familles de droits qu'on peut couper d'un bloc ({@code console.*}), en plus de chaque droit. */
    private static final Set<String> FAMILIES = Set.of("players.*", "console.*", "perf.*", "integ.*", "items.*");

    /**
     * Mots de passe et onglets de chacun. Seulement une session qui a tous les droits (et pas celle du mot de passe commun) ;
     * {@code POST access/me} (changer son propre mot de passe) est ouvert à tous.
     */
    private void access(HttpExchange ex, Auth.Session s, String[] p, boolean post) throws Exception {
        Access access = plugin.access();
        if (post && p.length == 2 && p[1].equals("me")) {
            ownPassword(ex, s);
            return;
        }
        if (!s.full()) {
            Http.error(ex, 403, "full");
            return;
        }
        if (!post) {
            Http.json(ex, 200, accessState(s));
            return;
        }
        if (access.broken()) {
            Http.error(ex, 409, "broken");
            return;
        }
        JsonObject body = Http.body(ex);
        String ip = Http.ip(ex), action = p.length > 1 ? p[1] : "";
        switch (action) {
            case "options" -> {
                if (body.has("askOnLink")) {
                    boolean on = body.get("askOnLink").getAsBoolean();
                    access.askOnLink(on);
                    plugin.audit().log(s.name(), "turned " + (on ? "on" : "off") + " the password after /nyx panel", "", ip);
                }
            }
            case "shared" -> {
                if (body.has("off")) {
                    Set<String> off = cuts(body);
                    access.sharedOff(off);
                    plugin.audit().log(s.name(), "changed the tabs of", "the shared password", ip);
                }
                if (body.has("password")) {
                    String pw = body.get("password").isJsonNull() ? null : body.get("password").getAsString();
                    String err = pw == null ? null : Access.check(pw, null);
                    if (err != null) {
                        Http.error(ex, 400, err);
                        return;
                    }
                    access.sharedPassword(pw);
                    plugin.auth().closeShared();
                    plugin.audit().log(s.name(), pw == null ? "removed" : "set", "the shared password", ip);
                }
            }
            case "add" -> {
                String name = str(body, "name", "").strip();
                if (!name.matches("[.*]?[A-Za-z0-9_]{1,16}")) {
                    Http.error(ex, 400, "name");
                    return;
                }
                OfflinePlayer found = plugin.sync(() -> known(name));
                if (found == null) {
                    Http.error(ex, 404, "player");
                    return;
                }
                access.add(found.getUniqueId(), found.getName() == null ? name : found.getName());
            }
            case "person" -> {
                java.util.UUID uuid;
                try {
                    uuid = java.util.UUID.fromString(p.length > 2 ? p[2] : "");
                } catch (IllegalArgumentException e) {
                    Http.error(ex, 400, "player");
                    return;
                }
                Access.Person known = access.person(uuid);
                String name = plugin.sync(() -> Bukkit.getOfflinePlayer(uuid).getName());
                if (name == null) {
                    name = known == null ? null : known.name();
                }
                if (name == null) {
                    Http.error(ex, 404, "player");
                    return;
                }
                if (body.has("off")) {
                    if (uuid.equals(s.uuid())) {
                        Http.error(ex, 400, "self"); // personne ne se ferme la porte à soi-même
                        return;
                    }
                    Set<String> off = cuts(body);
                    access.off(uuid, name, off);
                    plugin.audit().log(s.name(), off.isEmpty() ? "gave back every tab to" : "changed the tabs of", name, ip);
                }
                if (body.has("password")) {
                    String pw = body.get("password").isJsonNull() ? null : body.get("password").getAsString();
                    String err = pw == null ? null : Access.check(pw, name);
                    if (err != null) {
                        Http.error(ex, 400, err);
                        return;
                    }
                    access.password(uuid, name, pw);
                    plugin.auth().closePassword(uuid, s);
                    plugin.audit().log(s.name(), pw == null ? "removed the panel password of" : "set a panel password for", name, ip);
                }
                if (body.has("forget") && body.get("forget").getAsBoolean()) {
                    if (access.forget(uuid)) {
                        plugin.auth().closePassword(uuid, s);
                        plugin.audit().log(s.name(), "reset the panel access of", name, ip);
                    }
                }
            }
            default -> {
                Http.error(ex, 404, "unknown");
                return;
            }
        }
        Http.json(ex, 200, accessState(s));
    }

    /** Coupures envoyées par le panneau : seulement des droits qui existent, ou une famille entière. */
    private static Set<String> cuts(JsonObject body) {
        Set<String> out = new java.util.LinkedHashSet<>();
        for (var e : body.getAsJsonArray("off")) {
            String r = e.getAsString();
            if (Auth.RIGHTS.contains(r) || FAMILIES.contains(r)) {
                out.add(r);
            }
        }
        return out;
    }

    /** Quelqu'un que le serveur connaît déjà : en ligne, déjà venu, opérateur ou sur liste blanche (jamais d'appel à Mojang). */
    private static OfflinePlayer known(String name) {
        Player on = Bukkit.getPlayerExact(name);
        if (on != null) {
            return on;
        }
        for (OfflinePlayer o : Bukkit.getOperators()) {
            if (name.equalsIgnoreCase(o.getName())) {
                return o;
            }
        }
        for (OfflinePlayer o : Bukkit.getWhitelistedPlayers()) {
            if (name.equalsIgnoreCase(o.getName())) {
                return o;
            }
        }
        OfflinePlayer cached = Bukkit.getOfflinePlayerIfCached(name);
        return cached != null && (cached.hasPlayedBefore() || cached.isOnline()) ? cached : null;
    }

    private Map<String, Object> accessState(Auth.Session s) throws Exception {
        Access access = plugin.access();
        // d'abord ce qui se lit sur le fil principal, d'un seul coup ; LuckPerms ensuite, hors de lui
        Map<java.util.UUID, Map<String, Object>> rows = plugin.sync(() -> {
            Map<java.util.UUID, String> who = new LinkedHashMap<>();
            for (OfflinePlayer o : Bukkit.getOperators()) {
                who.put(o.getUniqueId(), o.getName());
            }
            for (Player o : Bukkit.getOnlinePlayers()) {
                if (o.hasPermission("nyxcore.panel")) {
                    who.put(o.getUniqueId(), o.getName());
                }
            }
            for (Access.Person o : access.people()) {
                String now = Bukkit.getOfflinePlayer(o.uuid()).getName();
                who.put(o.uuid(), now == null ? o.name() : now);
            }
            for (Auth.Session o : plugin.auth().list()) {
                if (o.uuid() != null) {
                    who.putIfAbsent(o.uuid(), o.name());
                }
            }
            Map<java.util.UUID, Map<String, Object>> out = new LinkedHashMap<>();
            who.forEach((id, name) -> {
                if (name == null) {
                    return;
                }
                OfflinePlayer o = Bukkit.getOfflinePlayer(id);
                Access.Person person = access.person(id);
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("uuid", id.toString());
                m.put("name", name);
                m.put("me", id.equals(s.uuid()));
                m.put("op", o.isOp());
                m.put("online", o.isOnline());
                m.put("banned", o.isBanned());
                m.put("listed", person != null);
                m.put("password", person != null && person.password());
                m.put("changed", person == null ? 0L : person.changed());
                m.put("off", person == null ? List.of() : List.copyOf(person.off()));
                m.put("base", Sampler.defaultSkin(id));
                out.put(id, m);
            });
            return out;
        });
        int asked = 0;
        for (Map.Entry<java.util.UUID, Map<String, Object>> e : rows.entrySet()) {
            Set<String> rights = null;
            try {
                // ses permissions en jeu (ce que la page montre comme « déjà coupé par ses permissions ») ; 40 personnes au plus
                rights = asked++ < 40 ? plugin.auth().rightsOf(e.getKey()) : Boolean.TRUE.equals(e.getValue().get("op")) ? Set.copyOf(Auth.RIGHTS) : Set.of();
            } catch (IllegalStateException ignored) {
                // LuckPerms ne répond pas : on ne sait pas
            }
            e.getValue().put("rights", rights);
        }
        List<Map<String, Object>> people = new ArrayList<>(rows.values());
        people.sort(Comparator.comparing((Map<String, Object> m) -> !(Boolean) m.get("op")).thenComparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("shared", access.shared());
        out.put("sharedChanged", access.sharedChanged());
        out.put("sharedOff", List.copyOf(access.sharedOff()));
        out.put("askOnLink", access.askOnLink());
        out.put("broken", access.broken());
        out.put("minLength", Access.MIN);
        out.put("rights", Auth.RIGHTS);
        out.put("people", people);
        return out;
    }

    /** Changer son propre mot de passe : il faut l'ancien (un onglet laissé ouvert ne suffit pas). */
    private void ownPassword(HttpExchange ex, Auth.Session s) throws Exception {
        Access.Person own = plugin.access().person(s.uuid());
        if (own == null || !own.password() || s.shared()) {
            Http.error(ex, 403, "none");
            return;
        }
        JsonObject body = Http.body(ex);
        String key = "n:" + own.name().toLowerCase(Locale.ROOT);
        if (limiter.hit(key, 30)) {
            Http.error(ex, 429, "limited");
            return;
        }
        if (!plugin.access().matchPerson(own, str(body, "current", ""))) {
            Http.error(ex, 403, "current");
            return;
        }
        limiter.undo(key);
        String pw = str(body, "password", ""), err = Access.check(pw, own.name());
        if (err != null) {
            Http.error(ex, 400, err);
            return;
        }
        plugin.access().password(own.uuid(), own.name(), pw);
        plugin.auth().closePassword(own.uuid(), s);
        plugin.audit().log(s.name(), "changed their panel password", "", Http.ip(ex));
        Http.json(ex, 200, Map.of("ok", true));
    }

    private static Map<String, Object> item(ItemStack it) {
        if (it == null || it.getType().isAir()) {
            return null;
        }
        Map<String, Object> slot = new LinkedHashMap<>();
        slot.put("id", it.getType().getKey().getKey());
        slot.put("amount", it.getAmount());
        if (it.hasItemMeta() && it.getItemMeta().hasDisplayName()) {
            slot.put("name", PLAIN.serialize(it.getItemMeta().displayName()));
        }
        if (it.hasItemMeta() && it.getItemMeta().hasEnchants()) {
            slot.put("enchanted", true);
        }
        return slot;
    }

    private static String str(JsonObject o, String key, String def) {
        return o.has(key) && !o.get(key).isJsonNull() ? o.get(key).getAsString() : def;
    }

    private static long parseLong(String s) {
        try {
            return s == null ? 0 : Long.parseLong(s);
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
