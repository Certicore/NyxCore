package fr.nyxstudio.nyxcore.integrations.pages;

import com.earth2me.essentials.Kit;
import com.earth2me.essentials.Kits;
import com.earth2me.essentials.User;
import com.earth2me.essentials.api.IJails;
import com.earth2me.essentials.api.IWarps;
import com.earth2me.essentials.utils.NumberUtil;
import fr.nyxstudio.nyxcore.integrations.Page;
import fr.nyxstudio.nyxcore.integrations.Terrain;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import net.ess3.api.IEssentials;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.enchantments.Enchantment;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;

/**
 * Page EssentialsX : warps, kits, prisons, joueurs et sanctions, gérés depuis le panneau plutôt que par /setwarp,
 * /createkit, /jail, /mute….
 * Tout passe par l'API publique d'EssentialsX (IWarps, IJails, Kits, User) et par la liste de bannissement du
 * serveur (API Paper) ; les événements d'Essentials sont lancés comme le font ses commandes (mute, prison, surnom, god),
 * pour que les autres plugins (Discord, journaux) les voient. La partie joueurs et sanctions est dans
 * {@link EssentialsPeople}.
 * <pre>
 * GET  overview                          chiffres de l'en-tête, mondes, devise
 * GET  warps                             warps : monde, position, orientation, dernier auteur
 * GET  kits                              kits : objets (icône, nombre, nom, enchantements), commandes, argent, délai, coût
 * GET  jails                             prisons, avec leurs prisonniers en ligne
 * GET  players?q=                        joueurs en ligne, ou recherche parmi ceux qu'Essentials connaît
 * GET  player/&lt;pseudo&gt;                    fiche Essentials d'un joueur (en ligne ou déjà venu)
 * GET  sanctions                         bannis (liste du serveur), muets et prisonniers en ligne
 * GET  terrain/&lt;monde&gt;?x0&amp;z0&amp;x1&amp;z1        terrain de la carte 3D (asynchrone)
 * POST warps/create {name, here, world, at}       à la position du joueur de la session, ou à des coordonnées
 * POST warps/&lt;nom&gt;/rename {to} | move | delete | send {player} | tp
 * POST kits/create {name, delay}                  depuis l'inventaire du joueur de la session
 * POST kits/&lt;nom&gt;/delay {delay} | give {player} | delete
 * POST jails/create {name, here, world, at} | jails/&lt;nom&gt;/move | delete | tp
 * POST player/&lt;pseudo&gt;/mute {secs, reason} | unmute | jail {jail, secs} | unjail | nick {nick} | god {on}
 * POST player/&lt;pseudo&gt;/home/&lt;home&gt;/tp | delete
 * POST bans/add {player, reason, secs} | bans/&lt;pseudo&gt;/pardon
 * </pre>
 */
public final class EssentialsPage implements Page {

    /** Nom d'un warp, d'une prison ou d'un kit créé depuis le panneau (comme /setwarp : pas de nombre seul). */
    private static final Pattern NAME = Pattern.compile("[A-Za-z0-9_\\-]{1,32}");
    /** Délai d'un kit : un an au plus ; -1 = une seule fois. */
    private static final long MAX_DELAY = 31_536_000L;

    private final IEssentials ess = (IEssentials) Bukkit.getPluginManager().getPlugin("Essentials");
    private final EssentialsPeople people = new EssentialsPeople(ess);

    @Override
    public boolean async(Call c) {
        return !c.post() && c.is("terrain", "*");
    }

    @Override
    public Object handle(Call c) throws Exception {
        if (!c.post()) {
            if (c.is("terrain", "*")) {
                return Terrain.sample(Page.world(c.at(1)), c.query());
            }
            if (c.is("overview")) {
                return overview();
            }
            if (c.is("warps")) {
                return warps();
            }
            if (c.is("kits")) {
                return kits();
            }
            if (c.is("jails")) {
                return jails();
            }
            if (c.is("players")) {
                return people.search(c.q("q", ""));
            }
            if (c.is("player", "*")) {
                return people.player(c, Page.playerName(c.at(1)));
            }
            if (c.is("sanctions")) {
                return people.sanctions();
            }
            throw new Fail(404, "route");
        }
        return switch (c.at(0)) {
            case "warps" -> warpPost(c);
            case "kits" -> kitPost(c);
            case "jails" -> jailPost(c);
            case "player", "bans" -> people.post(c);
            default -> throw new Fail(404, "route");
        };
    }

    /* ---------- en-tête ---------- */

    private Map<String, Object> overview() throws Exception {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("version", ess.getDescription().getVersion());
        Map<String, Object> n = new LinkedHashMap<>();
        n.put("warps", ess.getWarps().getCount());
        n.put("kits", ess.getKits().getKitKeys().size());
        n.put("jails", ess.getJails().getCount());
        n.put("users", ess.getUsers().getUserCount());
        n.putAll(people.counts());
        m.put("counts", n);
        List<Map<String, Object>> worlds = new ArrayList<>();
        for (World w : Bukkit.getWorlds()) {
            worlds.add(Map.of("name", w.getName(), "env", w.getEnvironment().name().toLowerCase(Locale.ROOT)));
        }
        m.put("worlds", worlds);
        m.put("currency", ess.getSettings().getCurrencySymbol());
        m.put("betterKits", ess.getSettings().isUseBetterKits());
        m.put("maxNick", ess.getSettings().getMaxNickLength());
        return m;
    }

    /* ---------- warps ---------- */

    private List<Map<String, Object>> warps() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (String name : ess.getWarps().getList()) {
            out.add(warp(name));
        }
        out.sort(Comparator.comparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    private Map<String, Object> warp(String name) {
        IWarps w = ess.getWarps();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", name);
        try {
            put(m, w.getWarp(name));
        } catch (Exception e) { // monde du warp absent : listé quand même, sans position
            m.put("world", null);
        }
        try {
            UUID u = w.getLastOwner(name);
            m.put("owner", u == null ? null : Bukkit.getOfflinePlayer(u).getName());
        } catch (Exception e) {
            m.put("owner", null);
        }
        return m;
    }

    private Object warpPost(Call c) throws Exception {
        IWarps w = ess.getWarps();
        if (c.is("warps", "create")) {
            String name = name(c.str("name"));
            if (w.isWarp(name)) {
                throw new Fail("exists");
            }
            Location at = place(c);
            Player p = c.player();
            if (p != null) {
                w.setWarp(ess.getUser(p), name, at); // garde l'auteur (dernier propriétaire du warp)
            } else {
                w.setWarp(name, at);
            }
            c.audit("created warp", name + " (" + at.getWorld().getName() + ")");
            return warp(name);
        }
        if (c.path().size() != 3) {
            throw new Fail(404, "route");
        }
        String name = Page.id(c.at(1));
        if (!w.isWarp(name)) {
            throw new Fail("missing");
        }
        switch (c.at(2)) {
            case "rename" -> {
                String to = name(c.str("to"));
                if (to.equals(name)) {
                    return warp(name);
                }
                if (!to.equalsIgnoreCase(name) && w.isWarp(to)) {
                    throw new Fail("exists");
                }
                Location l = warpAt(name);
                UUID owner = null;
                try {
                    owner = w.getLastOwner(name);
                } catch (Exception ignored) {
                    // pas d'auteur connu
                }
                User u = owner == null ? null : ess.getUsers().getUser(owner);
                boolean caseOnly = to.equalsIgnoreCase(name); // même fichier : on retire d'abord
                if (caseOnly) {
                    w.removeWarp(name);
                }
                if (u != null) {
                    w.setWarp(u, to, l);
                } else {
                    w.setWarp(to, l);
                }
                if (!caseOnly) {
                    w.removeWarp(name); // après la copie : rien n'est perdu si l'écriture échoue
                }
                c.audit("renamed warp " + name + " to", to);
                return warp(to);
            }
            case "move" -> {
                Player p = ingame(c);
                w.setWarp(ess.getUser(p), name, p.getLocation());
                c.audit("moved warp", name + " (" + p.getWorld().getName() + ")");
                return warp(name);
            }
            case "delete" -> {
                w.removeWarp(name);
                c.audit("deleted warp", name);
                return null;
            }
            case "send" -> {
                Player t = online(c.str("player"));
                teleport(t, warpAt(name));
                c.audit("sent to warp " + name, t.getName());
                return null;
            }
            case "tp" -> {
                teleport(ingame(c), warpAt(name));
                c.audit("teleported to", "warp " + name);
                return null;
            }
            default -> throw new Fail(404, "route");
        }
    }

    private Location warpAt(String name) {
        try {
            Location l = ess.getWarps().getWarp(name);
            if (l == null || l.getWorld() == null) {
                throw new Fail("world");
            }
            return l;
        } catch (Fail f) {
            throw f;
        } catch (Exception e) {
            throw new Fail("world"); // monde du warp non chargé
        }
    }

    /* ---------- prisons ---------- */

    private List<Map<String, Object>> jails() throws Exception {
        Map<String, List<String>> inside = people.prisoners();
        List<Map<String, Object>> out = new ArrayList<>();
        for (String name : ess.getJails().getList()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", name);
            try {
                put(m, ess.getJails().getJail(name));
            } catch (Exception e) {
                m.put("world", null);
            }
            m.put("prisoners", inside.getOrDefault(name.toLowerCase(Locale.ROOT), List.of()));
            out.add(m);
        }
        out.sort(Comparator.comparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    private boolean isJail(String name) throws Exception {
        return ess.getJails().getList().stream().anyMatch(j -> j.equalsIgnoreCase(name));
    }

    private Object jailPost(Call c) throws Exception {
        IJails j = ess.getJails();
        if (c.is("jails", "create")) {
            String name = name(c.str("name")).toLowerCase(Locale.ROOT);
            if (isJail(name)) {
                throw new Fail("exists");
            }
            Location at = place(c);
            j.setJail(name, at);
            c.audit("created jail", name + " (" + at.getWorld().getName() + ")");
            return null;
        }
        if (c.path().size() != 3) {
            throw new Fail(404, "route");
        }
        String name = Page.id(c.at(1)).toLowerCase(Locale.ROOT);
        if (!isJail(name)) {
            throw new Fail("missing");
        }
        switch (c.at(2)) {
            case "move" -> {
                Player p = ingame(c);
                j.setJail(name, p.getLocation());
                c.audit("moved jail", name + " (" + p.getWorld().getName() + ")");
                return null;
            }
            case "delete" -> {
                j.removeJail(name);
                c.audit("deleted jail", name);
                return null;
            }
            case "tp" -> {
                Location l;
                try {
                    l = j.getJail(name);
                } catch (Exception e) {
                    throw new Fail("world");
                }
                if (l == null || l.getWorld() == null) {
                    throw new Fail("world");
                }
                teleport(ingame(c), l);
                c.audit("teleported to", "jail " + name);
                return null;
            }
            default -> throw new Fail(404, "route");
        }
    }

    /* ---------- kits ---------- */

    private List<Map<String, Object>> kits() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (String key : ess.getKits().getKitKeys()) {
            Map<String, Object> k = kit(key);
            if (k != null) {
                out.add(k);
            }
        }
        out.sort(Comparator.comparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    /** Ce qu'il y a dans kits.yml pour ce kit (délai, lignes brutes), ou null. */
    private record Raw(long delay, List<String> lines) { }

    private Raw raw(String key) {
        Map<String, Object> kit = ess.getKits().getKit(key);
        if (kit == null) {
            return null;
        }
        long delay = 0;
        Object d = kit.get("delay");
        if (d instanceof Number n) {
            delay = n.longValue();
        } else if (d != null) {
            try {
                delay = (long) Double.parseDouble(String.valueOf(d));
            } catch (NumberFormatException ignored) {
                // délai illisible : sans délai
            }
        }
        List<String> lines = new ArrayList<>();
        if (kit.get("items") instanceof List<?> l) {
            l.forEach(o -> lines.add(String.valueOf(o)));
        }
        return new Raw(delay, lines);
    }

    private Map<String, Object> kit(String key) {
        Raw raw = raw(key);
        if (raw == null) {
            return null;
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", key);
        m.put("delay", raw.delay());
        List<Map<String, Object>> items = new ArrayList<>();
        List<String> commands = new ArrayList<>(), money = new ArrayList<>();
        for (String line : raw.lines()) {
            String s = line.strip();
            if (s.startsWith("slot:")) { // 2.22 : « slot:<n> <objet> » (place fixe dans l'inventaire)
                int sp = s.indexOf(' ');
                s = sp < 0 ? "" : s.substring(sp + 1).strip();
            }
            if (s.isEmpty()) {
                continue;
            }
            if (s.startsWith("/")) {
                commands.add(clip(s, 160));
            } else if (s.startsWith("$")) {
                money.add(clip(s, 40));
            } else if (items.size() < 54) {
                items.add(item(s));
            }
        }
        m.put("items", items);
        m.put("commands", commands);
        m.put("money", money);
        BigDecimal cost = ess.getSettings().getCommandCost("kit-" + key);
        boolean paid = cost != null && cost.signum() > 0;
        m.put("cost", paid ? cost.doubleValue() : 0);
        m.put("costText", paid ? NumberUtil.displayCurrency(cost, ess) : null);
        m.put("perm", "essentials.kits." + key);
        return m;
    }

    /** Une ligne d'objet d'un kit : format d'Essentials (« dpickaxe 1 efficiency:1 name:… ») ou objet sérialisé (« @… »). */
    private Map<String, Object> item(String s) {
        Map<String, Object> m = new LinkedHashMap<>();
        try {
            ItemStack is;
            List<String> meta = new ArrayList<>();
            String name = null;
            if (s.startsWith("@")) {
                is = ItemStack.deserializeBytes(Base64.getMimeDecoder().decode(s.substring(1)));
                ItemMeta im = is.getItemMeta();
                if (im != null && im.hasDisplayName() && im.displayName() != null) {
                    name = PlainTextComponentSerializer.plainText().serialize(im.displayName());
                }
                for (Map.Entry<Enchantment, Integer> e : is.getEnchantments().entrySet()) {
                    meta.add(e.getKey().getKey().getKey() + " " + e.getValue());
                }
            } else {
                String[] parts = s.split(" +");
                is = ess.getItemDb().get(parts[0]);
                int from = 1;
                if (parts.length > 1 && parts[1].matches("\\d{1,5}")) {
                    is.setAmount(Math.max(1, Math.min(6400, Integer.parseInt(parts[1]))));
                    from = 2;
                }
                for (int i = from; i < parts.length && meta.size() < 8; i++) {
                    String p = parts[i];
                    if (p.toLowerCase(Locale.ROOT).startsWith("name:")) {
                        name = plain(p.substring(5).replace('_', ' '));
                    } else if (!p.toLowerCase(Locale.ROOT).startsWith("lore:")) {
                        meta.add(clip(plain(p.replace('_', ' ')), 48));
                    }
                }
            }
            m.put("icon", is.getType().getKey().getKey());
            m.put("n", is.getAmount());
            m.put("name", name == null ? null : clip(name, 60));
            m.put("meta", meta);
        } catch (Exception e) { // objet inconnu de cette version : montré tel quel
            m.put("icon", null);
            m.put("n", 1);
            m.put("name", clip(s, 60));
            m.put("meta", List.of());
            m.put("unknown", true);
        }
        return m;
    }

    private Object kitPost(Call c) throws Exception {
        Kits kits = ess.getKits();
        if (c.is("kits", "create")) {
            Player p = ingame(c);
            String name = name(c.str("name")).toLowerCase(Locale.ROOT);
            if (kits.getKitKeys().stream().anyMatch(k -> k.equalsIgnoreCase(name))) {
                throw new Fail("exists");
            }
            long delay = delay(c);
            boolean better = ess.getSettings().isUseBetterKits();
            List<String> lines = new ArrayList<>();
            for (ItemStack is : p.getInventory().getContents()) { // armure et seconde main comprises, comme /createkit
                if (is != null && !is.getType().isAir()) {
                    lines.add(better ? "@" + Base64.getEncoder().encodeToString(is.serializeAsBytes()) : ess.getItemDb().serialize(is));
                }
            }
            if (lines.isEmpty()) {
                throw new Fail("inventory");
            }
            kits.addKit(name, lines, delay);
            c.audit("created kit", name + " (" + lines.size() + " items)");
            return kit(name);
        }
        if (c.path().size() != 3) {
            throw new Fail(404, "route");
        }
        String asked = Page.id(c.at(1));
        String name = kits.getKitKeys().stream().filter(k -> k.equalsIgnoreCase(asked)).findFirst().orElseThrow(() -> new Fail("missing"));
        Raw raw = raw(name);
        if (raw == null) {
            throw new Fail("missing");
        }
        switch (c.at(2)) {
            case "delay" -> {
                long delay = delay(c);
                kits.addKit(name, raw.lines(), delay); // mêmes objets, nouveau délai
                c.audit("changed the delay of kit " + name + " to", delay < 0 ? "once" : delay + " s");
                return kit(name);
            }
            case "give" -> {
                Player t = online(c.str("player"));
                try {
                    new Kit(name, ess).expandItems(ess.getUser(t)); // comme /kit <kit> <joueur> depuis la console : ni délai ni coût
                } catch (Exception e) {
                    throw new Fail("kit");
                }
                c.audit("gave kit " + name + " to", t.getName());
                return null;
            }
            case "delete" -> {
                kits.removeKit(name);
                c.audit("deleted kit", name);
                return null;
            }
            default -> throw new Fail(404, "route");
        }
    }

    private static long delay(Call c) {
        long d = (long) Page.num(c.str("delay", "0"), -1, MAX_DELAY);
        return d < 0 ? -1 : d;
    }

    /* ---------- outils ---------- */

    /** Où créer : la position du joueur de la session ({@code here}), ou un monde et trois coordonnées ({@code world}, {@code at}). */
    private static Location place(Call c) {
        if (c.bool("here")) {
            return ingame(c).getLocation();
        }
        World w = Page.world(c.str("world"));
        if (!c.body().has("at") || !c.body().get("at").isJsonArray() || c.body().getAsJsonArray("at").size() != 3) {
            throw new Fail("number");
        }
        var a = c.body().getAsJsonArray("at");
        double x = Page.num(a.get(0).getAsString(), -30_000_000, 30_000_000);
        double y = Page.num(a.get(1).getAsString(), w.getMinHeight(), w.getMaxHeight());
        double z = Page.num(a.get(2).getAsString(), -30_000_000, 30_000_000);
        float yaw = (float) Page.num(c.str("yaw", "0"), -360, 360);
        return new Location(w, Math.floor(x) + .5, Math.floor(y), Math.floor(z) + .5, yaw, 0);
    }

    static Player ingame(Call c) {
        Player p = c.player();
        if (p == null) {
            throw new Fail("ingame");
        }
        return p;
    }

    static Player online(String name) {
        Player p = Bukkit.getPlayerExact(Page.playerName(name));
        if (p == null) {
            throw new Fail("offline");
        }
        return p;
    }

    /** Téléporte en gardant l'endroit quitté pour /back, comme les téléportations d'Essentials. */
    void teleport(Player p, Location l) {
        User u = ess.getUser(p);
        if (u != null) {
            u.setLastLocation();
        }
        p.teleportAsync(l);
    }

    static void put(Map<String, Object> m, Location l) {
        if (l == null || l.getWorld() == null) {
            m.put("world", null);
            return;
        }
        m.put("world", l.getWorld().getName());
        m.put("x", l.getBlockX());
        m.put("y", l.getBlockY());
        m.put("z", l.getBlockZ());
        m.put("yaw", Math.round(l.getYaw()));
    }

    private static String name(String s) {
        if (s == null || !NAME.matcher(s).matches() || s.chars().allMatch(Character::isDigit)) {
            throw new Fail("name");
        }
        return s;
    }

    static String clip(String s, int max) {
        return s == null ? null : s.length() > max ? s.substring(0, max - 1) + "…" : s;
    }

    /** Codes de couleur retirés (&amp;a, §l, &amp;#rrggbb). */
    static String plain(String s) {
        return s == null ? null : s.replaceAll("(?i)[&§](#[0-9a-f]{6}|[0-9a-fk-orx])", "").strip();
    }
}
