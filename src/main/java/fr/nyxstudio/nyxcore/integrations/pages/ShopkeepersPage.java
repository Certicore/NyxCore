package fr.nyxstudio.nyxcore.integrations.pages;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.nisovin.shopkeepers.api.ShopkeepersAPI;
import com.nisovin.shopkeepers.api.shopkeeper.DefaultShopTypes;
import com.nisovin.shopkeepers.api.shopkeeper.Shopkeeper;
import com.nisovin.shopkeepers.api.shopkeeper.ShopkeeperCreateException;
import com.nisovin.shopkeepers.api.shopkeeper.TradingRecipe;
import com.nisovin.shopkeepers.api.shopkeeper.admin.AdminShopCreationData;
import com.nisovin.shopkeepers.api.shopkeeper.admin.AdminShopkeeper;
import com.nisovin.shopkeepers.api.shopkeeper.admin.regular.RegularAdminShopkeeper;
import com.nisovin.shopkeepers.api.shopkeeper.offers.TradeOffer;
import com.nisovin.shopkeepers.api.shopkeeper.player.PlayerShopkeeper;
import com.nisovin.shopkeepers.api.shopobjects.DefaultShopObjectTypes;
import com.nisovin.shopkeepers.api.shopobjects.ShopObjectType;
import com.nisovin.shopkeepers.api.shopobjects.living.LivingShopObjectType;
import com.nisovin.shopkeepers.api.util.UnmodifiableItemStack;
import fr.nyxstudio.nyxcore.integrations.ItemRefs;
import fr.nyxstudio.nyxcore.integrations.Page;
import fr.nyxstudio.nyxcore.integrations.Terrain;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import org.bukkit.Bukkit;
import org.bukkit.Difficulty;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.block.BlockFace;
import org.bukkit.entity.Enemy;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;

/**
 * Page Shopkeepers (1.4, demandée par un acheteur) : les marchands du serveur et leurs échanges, réglés depuis le panneau
 * sans se connecter au jeu. Un échange se compose avec les objets du jeu et ceux des plugins branchés (MMOItems, MythicMobs,
 * Oraxen). Les marchands des joueurs se voient et se déplacent, mais leurs prix restent à leur propriétaire.
 * <pre>
 * GET  shops                                 tous les marchands
 * GET  shop/&lt;id&gt;                             un marchand et ses échanges
 * GET  meta                                  mondes, créatures possibles, sources d'objets
 * GET  items                                 objets des plugins branchés
 * GET  terrain/&lt;monde&gt;?x0&amp;z0&amp;x1&amp;z1           vrai terrain pour la carte 3D (asynchrone, Terrain.java)
 * POST create          {name, type, here | world + at + yaw}
 * POST trades/&lt;id&gt;     {rev, offers: [{a, b?, r}]}   chaque case : {keep: "0a", amount} | {id, amount} | {hand: true, amount}
 * POST rename/&lt;id&gt;     {name}   type/&lt;id&gt; {type}   open/&lt;id&gt; {on}   permission/&lt;id&gt; {permission}
 * POST move/&lt;id&gt;       {here | world + at + yaw}
 * POST clone/&lt;id&gt;      {name}   teleport/&lt;id&gt;   editor/&lt;id&gt;   delete/&lt;id&gt;
 * </pre>
 * {@code rev} : l'état des échanges que le panneau a montré. S'il a changé entre-temps (quelqu'un les modifie en jeu), rien
 * n'est enregistré ({@code changed}).
 */
public final class ShopkeepersPage implements Page {

    /** Une fenêtre de marchand du jeu montre au plus quelques dizaines d'échanges ; borne large contre un envoi absurde. */
    private static final int MAX_OFFERS = 180;

    private final ItemRefs items;

    public ShopkeepersPage(ItemRefs items) {
        this.items = items;
        ShopkeepersAPI.getShopkeeperRegistry().getAllShopkeepers(); // une version trop ancienne échoue ici, pas au premier clic
    }

    private static Shopkeeper shop(String id) {
        Shopkeeper s = ShopkeepersAPI.getShopkeeperRegistry().getShopkeeperById((int) Page.num(id, 0, Integer.MAX_VALUE));
        if (s == null) {
            throw new Fail("missing");
        }
        return s;
    }

    private static void save(Shopkeeper s) {
        s.save();
        s.abortUISessionsDelayed(); // une fenêtre ouverte en jeu montrerait encore les anciens échanges
    }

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
            if (c.is("shops")) {
                List<Map<String, Object>> out = new ArrayList<>();
                for (Shopkeeper s : ShopkeepersAPI.getShopkeeperRegistry().getAllShopkeepers()) {
                    out.add(json(s, false));
                }
                out.sort(Comparator.comparing(m -> (Integer) m.get("id")));
                return out;
            }
            if (c.is("shop", "*")) {
                return json(shop(c.at(1)), true);
            }
            if (c.is("items")) {
                return items.custom();
            }
            if (c.is("meta")) {
                return meta();
            }
            throw new Fail(404, "route");
        }
        if (c.is("create")) {
            return create(c);
        }
        if (c.path().size() != 2) {
            throw new Fail(404, "route");
        }
        Shopkeeper s = shop(c.at(1));
        switch (c.at(0)) {
            case "trades" -> {
                trades(c, s);
            }
            case "rename" -> {
                String old = label(s);
                s.setName(name(c.str("name")));
                save(s);
                c.audit("renamed shop", old + " to " + Page.plain(s.getName()));
            }
            case "open" -> {
                boolean on = c.bool("on");
                s.setOpen(on);
                save(s);
                c.audit(on ? "opened shop" : "closed shop", label(s));
            }
            case "permission" -> {
                if (!(s instanceof AdminShopkeeper a)) {
                    throw new Fail("player");
                }
                String perm = c.str("permission", "").strip();
                if (!perm.isEmpty()) {
                    Page.id(perm);
                }
                a.setTradePermission(perm.isEmpty() ? null : perm);
                save(s);
                c.audit(perm.isEmpty() ? "opened to everyone shop" : "set permission " + perm + " on shop", label(s));
            }
            case "type" -> {
                if (!(s instanceof RegularAdminShopkeeper a)) {
                    throw new Fail("player");
                }
                ShopObjectType<?> t = type(c.str("type"));
                if (t.equals(s.getShopObject().getType())) {
                    return json(s, true);
                }
                // l'API ne change pas la créature d'un marchand : un nouveau prend sa place, ses échanges et son nom
                Location at = place(s);
                Shopkeeper made = copy(a, t, at, s.getName());
                String l = label(s);
                s.delete(c.player());
                store();
                c.audit("changed the look of shop", l + " to " + t.getIdentifier());
                return json(made, true);
            }
            case "clone" -> {
                if (!(s instanceof RegularAdminShopkeeper a)) {
                    throw new Fail("player");
                }
                String n = c.str("name", "").strip();
                Location at = c.bool("here") ? where(c) : beside(s);
                Shopkeeper made = copy(a, s.getShopObject().getType(), at, n.isEmpty() ? s.getName() : name(n));
                c.audit("cloned shop", label(s) + " as " + label(made));
                return json(made, true);
            }
            case "move" -> {
                if (onBlock(s.getShopObject().getType())) {
                    throw new Fail("sign"); // une pancarte tient à son bloc
                }
                Location to = where(c);
                s.teleport(to, BlockFace.UP);
                save(s);
                c.audit("moved shop", label(s) + " to " + at(to));
            }
            case "teleport" -> {
                Player p = c.player();
                if (p == null) {
                    throw new Fail("ingame");
                }
                Location l = place(s);
                p.teleport(l);
                c.audit("teleported to shop", label(s));
                return null;
            }
            case "editor" -> { // ce que le panneau ne fait pas (métier du villageois, équipement…) : l'éditeur du jeu, à l'écran du joueur
                Player p = c.player();
                if (p == null) {
                    throw new Fail("ingame");
                }
                if (!s.openEditorWindow(p)) {
                    throw new Fail("editor");
                }
                return null;
            }
            case "delete" -> {
                String l = label(s);
                s.delete(c.player());
                store();
                c.audit("deleted shop", l);
                return null;
            }
            default -> throw new Fail(404, "route");
        }
        return json(s, true);
    }

    /* ---------- lecture ---------- */

    private Map<String, Object> json(Shopkeeper s, boolean all) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", s.getId());
        m.put("name", s.getName() == null ? "" : s.getName().replace('§', '&'));
        m.put("plain", Page.plain(s.getName()));
        m.put("shop", s.getType().getIdentifier());
        m.put("admin", s instanceof AdminShopkeeper);
        m.put("editable", s instanceof RegularAdminShopkeeper);
        ShopObjectType<?> t = s.getShopObject().getType();
        m.put("type", t.getIdentifier().replace('-', '_'));
        m.put("movable", !onBlock(t));
        if (s.getWorldName() != null) {
            m.put("world", s.getWorldName());
            m.put("at", List.of(s.getX() + .5, s.getY(), s.getZ() + .5));
            m.put("yaw", Math.round(s.getYaw()));
            m.put("loaded", Bukkit.getWorld(s.getWorldName()) != null);
        }
        m.put("open", s.isOpen());
        m.put("spawned", s.getShopObject().isActive());
        if (s instanceof PlayerShopkeeper p) {
            m.put("owner", p.getOwnerName());
            m.put("ownerUuid", p.getOwnerUUID().toString());
        }
        if (s instanceof AdminShopkeeper a) {
            m.put("permission", a.getTradePermission());
        }
        List<UnmodifiableItemStack[]> offers = offers(s);
        m.put("trades", offers.size());
        if (!all) { // la grille : de quoi montrer ce qu'il vend
            List<Map<String, Object>> icons = new ArrayList<>();
            for (UnmodifiableItemStack[] o : offers.subList(0, Math.min(4, offers.size()))) {
                icons.add(items.describe(copy(o[2])));
            }
            m.put("sells", icons);
            return m;
        }
        List<Map<String, Object>> list = new ArrayList<>();
        for (UnmodifiableItemStack[] o : offers) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("a", items.describe(copy(o[0])));
            row.put("b", items.describe(copy(o[1])));
            row.put("r", items.describe(copy(o[2])));
            list.add(row);
        }
        m.put("offers", list);
        m.put("rev", rev(offers));
        return m;
    }

    /** Les échanges d'un marchand : {premier prix, second prix ou null, ce qu'on reçoit}. */
    private static List<UnmodifiableItemStack[]> offers(Shopkeeper s) {
        List<UnmodifiableItemStack[]> out = new ArrayList<>();
        if (s instanceof RegularAdminShopkeeper a) {
            for (TradeOffer o : a.getOffers()) {
                out.add(new UnmodifiableItemStack[] {o.getItem1(), o.getItem2(), o.getResultItem()});
            }
        } else {
            for (TradingRecipe o : s.getTradingRecipes(null)) {
                out.add(new UnmodifiableItemStack[] {o.getItem1(), o.getItem2(), o.getResultItem()});
            }
        }
        return out;
    }

    private static ItemStack copy(UnmodifiableItemStack it) {
        return it == null ? null : it.copy();
    }

    private static String rev(List<UnmodifiableItemStack[]> offers) {
        long h = 17;
        for (UnmodifiableItemStack[] o : offers) {
            for (UnmodifiableItemStack it : o) {
                ItemStack c = copy(it);
                h = h * 1_000_003 + Objects.hashCode(c);
            }
        }
        return Long.toHexString(h);
    }

    private Map<String, Object> meta() {
        List<Map<String, Object>> worlds = new ArrayList<>();
        for (World w : Bukkit.getWorlds()) {
            worlds.add(Map.of("name", w.getName(), "env", w.getEnvironment().name().toLowerCase(Locale.ROOT)));
        }
        List<String> types = new ArrayList<>();
        for (LivingShopObjectType<?> t : DefaultShopObjectTypes.LIVING().getAll()) {
            if (t.isEnabled()) { // « enabled-living-shops » dans la config de Shopkeepers
                types.add(t.getIdentifier().replace('-', '_'));
            }
        }
        types.sort(Comparator.naturalOrder());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("worlds", worlds);
        out.put("types", types);
        out.put("plugin", Bukkit.getPluginManager().getPlugin("Shopkeepers").getPluginMeta().getVersion());
        return out;
    }

    /* ---------- écriture ---------- */

    private void trades(Call c, Shopkeeper s) {
        if (!(s instanceof RegularAdminShopkeeper a)) {
            throw new Fail("player"); // les prix d'un joueur sont les siens
        }
        List<UnmodifiableItemStack[]> before = offers(s);
        if (!rev(before).equals(c.str("rev"))) {
            throw new Fail(409, "changed");
        }
        JsonElement raw = c.body().get("offers");
        if (raw == null || !raw.isJsonArray() || raw.getAsJsonArray().size() > MAX_OFFERS) {
            throw new Fail("offers");
        }
        List<TradeOffer> out = new ArrayList<>();
        for (JsonElement e : (JsonArray) raw) {
            if (!e.isJsonObject()) {
                throw new Fail("offers");
            }
            JsonObject o = e.getAsJsonObject();
            ItemStack p1 = slot(c, o.get("a"), before), p2 = slot(c, o.get("b"), before), r = slot(c, o.get("r"), before);
            if (p1 == null) { // le second prix seul passe en premier
                p1 = p2;
                p2 = null;
            }
            if (p1 == null || r == null) {
                throw new Fail("empty");
            }
            out.add(TradeOffer.create(r, p1, p2));
        }
        a.setOffers(out);
        save(s);
        c.audit("set " + out.size() + (out.size() == 1 ? " trade on shop" : " trades on shop"), label(s));
    }

    /** Une case d'échange : un objet déjà là qu'on garde tel quel, un objet choisi, ou celui que le joueur tient en main. */
    private ItemStack slot(Call c, JsonElement e, List<UnmodifiableItemStack[]> before) {
        if (e == null || e.isJsonNull()) {
            return null;
        }
        if (!e.isJsonObject()) {
            throw new Fail("offers");
        }
        JsonObject o = e.getAsJsonObject();
        ItemStack it;
        if (o.has("keep")) {
            String k = o.get("keep").getAsString();
            if (!k.matches("\\d{1,3}[abr]")) {
                throw new Fail("offers");
            }
            int row = Integer.parseInt(k.substring(0, k.length() - 1));
            it = row < before.size() ? copy(before.get(row)["abr".indexOf(k.charAt(k.length() - 1))]) : null;
            if (it == null) {
                throw new Fail(409, "changed");
            }
        } else if (o.has("hand") && o.get("hand").getAsBoolean()) {
            Player p = c.player();
            if (p == null) {
                throw new Fail("ingame");
            }
            it = p.getInventory().getItemInMainHand().clone();
            if (it.getType().isAir()) {
                throw new Fail("hand");
            }
        } else {
            return items.of(o);
        }
        it.setAmount(ItemRefs.amount(o, it, Math.min(it.getAmount(), Math.max(1, it.getMaxStackSize()))));
        return it;
    }

    private Object create(Call c) {
        String n = c.str("name", "").strip();
        String name = n.isEmpty() ? null : name(n);
        ShopObjectType<?> t = type(c.str("type", "villager"));
        Location at = where(c);
        Shopkeeper s = make(c.player(), t, at);
        if (name != null) {
            s.setName(name);
        }
        s.save();
        c.audit("created shop", label(s) + " at " + at(at));
        return json(s, true);
    }

    private static Shopkeeper make(Player creator, ShopObjectType<?> t, Location at) {
        World w = at.getWorld();
        Class<?> kind = t instanceof LivingShopObjectType<?> l ? l.getEntityType().getEntityClass() : null;
        if (w != null && w.getDifficulty() == Difficulty.PEACEFUL && kind != null && Enemy.class.isAssignableFrom(kind)) {
            throw new Fail("peaceful"); // Shopkeepers refuse un monstre dans un monde paisible
        }
        if (!t.isValidSpawnLocation(at, BlockFace.UP)) {
            throw new Fail("spot");
        }
        try {
            return ShopkeepersAPI.getShopkeeperRegistry().createShopkeeper(
                    AdminShopCreationData.create(creator, DefaultShopTypes.ADMIN_REGULAR(), t, at, BlockFace.UP));
        } catch (ShopkeeperCreateException | RuntimeException e) {
            throw new Fail("spot");
        }
    }

    private static Shopkeeper copy(RegularAdminShopkeeper from, ShopObjectType<?> t, Location at, String name) {
        Shopkeeper s = make(null, t, at);
        if (s instanceof RegularAdminShopkeeper a) {
            a.setOffers(from.getOffers());
            a.setTradePermission(from.getTradePermission());
        }
        if (name != null && !name.isEmpty()) {
            s.setName(name);
        }
        s.setOpen(from.isOpen());
        s.save();
        return s;
    }

    private static void store() {
        ShopkeepersAPI.getShopkeeperStorage().save();
    }

    private static ShopObjectType<?> type(String s) {
        if (s != null && s.matches("[a-z_-]{2,40}")) {
            for (LivingShopObjectType<?> t : DefaultShopObjectTypes.LIVING().getAll()) {
                if (t.isEnabled() && t.getIdentifier().replace('-', '_').equals(s.replace('-', '_'))) {
                    return t;
                }
            }
        }
        throw new Fail("type");
    }

    /** Pancartes : posées contre un bloc, elles ne se déplacent pas. */
    private static boolean onBlock(ShopObjectType<?> t) {
        return t.getIdentifier().contains("sign");
    }

    private static Location place(Shopkeeper s) {
        Location l = s.getLocation();
        if (l == null || l.getWorld() == null) {
            throw new Fail("nowhere");
        }
        l = l.clone().add(.5, 0, .5);
        l.setYaw(s.getYaw());
        return l;
    }

    /** Une place libre à côté de ce marchand (sinon la sienne : deux marchands au même endroit valent mieux qu'un refus). */
    private static Location beside(Shopkeeper s) {
        Location l = place(s);
        for (int[] d : new int[][] {{1, 0}, {-1, 0}, {0, 1}, {0, -1}, {2, 0}, {-2, 0}, {0, 2}, {0, -2}}) {
            Location near = l.clone().add(d[0], 0, d[1]);
            if (s.getShopObject().getType().isValidSpawnLocation(near, BlockFace.UP)
                    && ShopkeepersAPI.getShopkeeperRegistry().getShopkeepersAtLocation(near).isEmpty()) {
                return near;
            }
        }
        return l;
    }

    private static String name(String s) {
        String n = Page.text(s == null ? null : s.strip(), 100);
        if (!n.isEmpty() && Page.plain(n).isBlank()) {
            throw new Fail("text");
        }
        return n;
    }

    /** Où poser : le joueur de la session ({@code here}), ou un monde et trois coordonnées. */
    private static Location where(Call c) {
        if (c.bool("here")) {
            Player p = c.player();
            if (p == null) {
                throw new Fail("ingame");
            }
            return p.getLocation();
        }
        World w = Page.world(c.str("world"));
        if (!c.body().has("at") || !c.body().get("at").isJsonArray() || c.body().getAsJsonArray("at").size() != 3) {
            throw new Fail("number");
        }
        JsonArray a = c.body().getAsJsonArray("at");
        double x = Page.num(a.get(0).getAsString(), -30_000_000, 30_000_000);
        double y = Page.num(a.get(1).getAsString(), w.getMinHeight(), w.getMaxHeight());
        double z = Page.num(a.get(2).getAsString(), -30_000_000, 30_000_000);
        return new Location(w, Math.floor(x) + .5, Math.floor(y), Math.floor(z) + .5, (float) Page.num(c.str("yaw", "0"), -360, 360), 0);
    }

    private static String label(Shopkeeper s) {
        String n = Page.plain(s.getName());
        return "#" + s.getId() + (n.isEmpty() ? "" : " " + n);
    }

    private static String at(Location l) {
        return l.getWorld().getName() + " " + l.getBlockX() + " " + l.getBlockY() + " " + l.getBlockZ();
    }
}
