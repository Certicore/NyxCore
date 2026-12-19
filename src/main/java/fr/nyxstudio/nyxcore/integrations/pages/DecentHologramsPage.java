package fr.nyxstudio.nyxcore.integrations.pages;

import com.google.gson.JsonArray;
import eu.decentsoftware.holograms.api.DHAPI;
import eu.decentsoftware.holograms.api.DecentHologramsAPI;
import eu.decentsoftware.holograms.api.actions.Action;
import eu.decentsoftware.holograms.api.actions.ActionType;
import eu.decentsoftware.holograms.api.actions.ClickType;
import eu.decentsoftware.holograms.api.holograms.DisableCause;
import eu.decentsoftware.holograms.api.holograms.Hologram;
import eu.decentsoftware.holograms.api.holograms.HologramLine;
import eu.decentsoftware.holograms.api.holograms.HologramManager;
import eu.decentsoftware.holograms.api.holograms.HologramPage;
import eu.decentsoftware.holograms.api.holograms.enums.HologramLineType;
import eu.decentsoftware.holograms.api.utils.entity.DecentEntityType;
import eu.decentsoftware.holograms.api.utils.items.HologramItem;
import fr.nyxstudio.nyxcore.integrations.Page;
import fr.nyxstudio.nyxcore.integrations.Terrain;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.entity.EntityType;
import org.bukkit.entity.Player;

/**
 * Page DecentHolograms : les hologrammes du serveur, créés, déplacés, réglés et supprimés depuis le panneau, avec leurs
 * lignes éditées une à une (texte coloré, {@code #ICON:}, {@code #HEAD:}, {@code #SMALLHEAD:}, {@code #ENTITY:}), leurs
 * pages et les actions au clic. Tout passe par l'API de DecentHolograms ({@link DHAPI} et les objets {@link Hologram}) ;
 * chaque écriture enregistre le fichier de l'hologramme ({@code Hologram.save()}, que DHAPI appelle déjà).
 * <pre>
 * GET  holograms                                      tous les hologrammes, pages et lignes comprises
 * GET  hologram/&lt;nom&gt;
 * GET  worlds                                         mondes chargés
 * GET  terrain/&lt;monde&gt;?x0&amp;z0&amp;x1&amp;z1                    vrai terrain pour la carte 3D (asynchrone, Terrain.java)
 * POST create          {name, lines, here | world + at:[x,y,z]}
 * POST line/&lt;nom&gt;/&lt;page&gt;/&lt;n&gt;       {content}              remplace la ligne n
 * POST line-add/&lt;nom&gt;/&lt;page&gt;      {content, index}       index absent : à la fin
 * POST line-del/&lt;nom&gt;/&lt;page&gt;/&lt;n&gt;
 * POST line-move/&lt;nom&gt;/&lt;page&gt;/&lt;n&gt;  {to}                   échange avec la ligne voisine (to = n ± 1)
 * POST page-add/&lt;nom&gt;          {lines}
 * POST page-del/&lt;nom&gt;/&lt;page&gt;
 * POST action/&lt;nom&gt;/&lt;page&gt;     {click, type, data}    COMMAND et CONSOLE : administrateurs du panneau seulement
 * POST action-del/&lt;nom&gt;/&lt;page&gt; {click, index}
 * POST move/&lt;nom&gt;              {here | world + at}
 * POST teleport/&lt;nom&gt;                                le joueur de la session, jusqu'à l'hologramme
 * POST enable/&lt;nom&gt;            {on}
 * POST settings/&lt;nom&gt;          {displayRange, updateRange, updateInterval, facing, downOrigin, permission}
 * POST delete/&lt;nom&gt;
 * </pre>
 */
public final class DecentHologramsPage implements Page {

    private static final Pattern NAME = Pattern.compile("[A-Za-z0-9_-]{1,64}");
    private static final Pattern SKIN_URL = Pattern.compile("\"url\"\\s*:\\s*\"https?://textures\\.minecraft\\.net/texture/([0-9a-fA-F]{20,80})\"");
    private static final int MAX_LINES = 64, MAX_PAGES = 32, MAX_ACTIONS = 16;
    /** Actions au clic sans risque : n'importe quel membre de l'équipe peut les poser. Les autres agissent avec des droits. */
    private static final Set<String> SAFE_ACTIONS = Set.of("MESSAGE", "SOUND", "NEXT_PAGE", "PREV_PAGE", "PAGE", "TELEPORT", "CONNECT", "PERMISSION");

    private static HologramManager manager() {
        return DecentHologramsAPI.get().getHologramManager();
    }

    private static Hologram holo(String name) {
        if (name == null || !NAME.matcher(name).matches()) {
            throw new Fail("name");
        }
        Hologram h = manager().getHologram(name);
        if (h == null) {
            h = Hologram.getCachedHologram(name); // créé par l'API (DHAPI) sans passer par le gestionnaire
        }
        if (h == null) {
            throw new Fail("missing");
        }
        return h;
    }

    /**
     * Tous les hologrammes : ceux du gestionnaire (fichiers, /dh create) et ceux créés par l'API d'un plugin et enregistrés
     * dans un fichier (DHAPI ne les inscrit pas au gestionnaire). Les hologrammes temporaires des autres plugins sont laissés.
     */
    private static Map<String, Hologram> all() {
        Map<String, Hologram> out = new LinkedHashMap<>();
        for (Hologram h : manager().getHolograms()) {
            out.put(h.getName(), h);
        }
        for (Hologram h : Hologram.getCachedHolograms()) {
            if (h.isSaveToFile()) {
                out.putIfAbsent(h.getName(), h);
            }
        }
        return out;
    }

    private static HologramPage page(Hologram h, String index) {
        int i = (int) Page.num(index, 0, MAX_PAGES);
        HologramPage p = h.getPage(i);
        if (p == null) {
            throw new Fail("page");
        }
        return p;
    }

    private static int line(HologramPage p, String index) {
        int i = (int) Page.num(index, 0, MAX_LINES);
        if (i >= p.size()) {
            throw new Fail("line");
        }
        return i;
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
            if (c.is("holograms")) {
                List<Map<String, Object>> out = new ArrayList<>();
                for (Hologram h : all().values()) {
                    out.add(json(h));
                }
                out.sort(Comparator.comparing(m -> String.valueOf(m.get("name")).toLowerCase(Locale.ROOT)));
                return out;
            }
            if (c.is("hologram", "*")) {
                return json(holo(c.at(1)));
            }
            if (c.is("worlds")) {
                List<Map<String, Object>> out = new ArrayList<>();
                for (World w : Bukkit.getWorlds()) {
                    out.add(Map.of("name", w.getName(), "env", w.getEnvironment().name().toLowerCase(Locale.ROOT)));
                }
                return out;
            }
            throw new Fail(404, "route");
        }
        if (c.is("create")) {
            return create(c);
        }
        if (c.path().size() < 2) {
            throw new Fail(404, "route");
        }
        Hologram h = holo(c.at(1));
        String name = h.getName();
        switch (c.at(0) + "/" + (c.path().size() - 2)) {
            case "line/2" -> {
                HologramPage p = page(h, c.at(2));
                int i = line(p, c.at(3));
                DHAPI.setHologramLine(p, i, content(c.str("content")));
                c.audit("edited line " + (i + 1) + " of hologram", where(name, p));
            }
            case "line-add/1" -> {
                HologramPage p = page(h, c.at(2));
                if (p.size() >= MAX_LINES) {
                    throw new Fail("full");
                }
                String text = content(c.str("content"));
                if (c.body().has("index") && !c.body().get("index").isJsonNull()) {
                    int i = (int) Page.num(c.str("index"), 0, MAX_LINES);
                    if (i < p.size()) {
                        DHAPI.insertHologramLine(p, i, text);
                    } else {
                        DHAPI.addHologramLine(p, text);
                    }
                } else {
                    DHAPI.addHologramLine(p, text);
                }
                c.audit("added a line to hologram", where(name, p));
            }
            case "line-del/2" -> {
                HologramPage p = page(h, c.at(2));
                int i = line(p, c.at(3));
                DHAPI.removeHologramLine(p, i);
                c.audit("removed line " + (i + 1) + " from hologram", where(name, p));
            }
            case "line-move/2" -> {
                HologramPage p = page(h, c.at(2));
                int i = line(p, c.at(3)), to = (int) Page.num(c.str("to"), 0, MAX_LINES);
                if (Math.abs(to - i) != 1 || to >= p.size()) {
                    throw new Fail("line");
                }
                p.swapLines(i, to);
                h.save();
                c.audit("moved line " + (i + 1) + " of hologram", where(name, p));
            }
            case "page-add/0" -> {
                if (h.size() >= MAX_PAGES) {
                    throw new Fail("full");
                }
                List<String> lines = lines(c.list("lines"));
                DHAPI.addHologramPage(h, lines.isEmpty() ? List.of("&fPage " + (h.size() + 1)) : lines);
                c.audit("added page " + h.size() + " to hologram", name);
            }
            case "page-del/1" -> {
                int i = (int) Page.num(c.at(2), 0, MAX_PAGES);
                if (h.size() <= 1) {
                    throw new Fail("lastPage");
                }
                if (i >= h.size()) {
                    throw new Fail("page");
                }
                DHAPI.removeHologramPage(h, i);
                c.audit("removed page " + (i + 1) + " from hologram", name);
            }
            case "action/1" -> {
                HologramPage p = page(h, c.at(2));
                ClickType click = click(c.str("click"));
                if (p.getActions(click).size() >= MAX_ACTIONS) {
                    throw new Fail("full");
                }
                String type = c.str("type", "").toUpperCase(Locale.ROOT);
                if (!type.matches("[A-Z_]{2,20}")) {
                    throw new Fail("action");
                }
                if (!SAFE_ACTIONS.contains(type) && !c.full()) {
                    throw new Fail(403, "admin"); // COMMAND, CONSOLE… : agissent avec les droits du joueur ou du serveur
                }
                ActionType at = ActionType.getByName(type);
                if (at == null) {
                    throw new Fail("action");
                }
                String data = Page.text(c.str("data", "").strip(), 256);
                // tourner les pages : DecentHolograms attend le nom de l'hologramme visé (et le numéro pour PAGE)
                if ((type.equals("NEXT_PAGE") || type.equals("PREV_PAGE")) && data.isEmpty()) {
                    data = name;
                } else if (type.equals("PAGE") && data.matches("\\d{1,2}")) {
                    data = name + ":" + data;
                }
                if (data.isEmpty()) {
                    throw new Fail("data");
                }
                p.addAction(click, new Action(at, data));
                h.save();
                c.audit("added " + type + " on " + click.name() + " click to hologram", where(name, p));
            }
            case "action-del/1" -> {
                HologramPage p = page(h, c.at(2));
                ClickType click = click(c.str("click"));
                int i = (int) Page.num(c.str("index"), 0, MAX_ACTIONS * 4);
                if (i >= p.getActions(click).size()) {
                    throw new Fail("missing");
                }
                p.removeAction(click, i);
                h.save();
                c.audit("removed a " + click.name() + " click action from hologram", where(name, p));
            }
            case "move/0" -> {
                Location to = where(c);
                DHAPI.moveHologram(h, to);
                c.audit("moved hologram", name + " to " + at(to));
            }
            case "teleport/0" -> {
                Player p = c.player();
                if (p == null) {
                    throw new Fail("ingame");
                }
                Location l = h.getLocation().clone();
                l.setYaw(p.getLocation().getYaw());
                l.setPitch(p.getLocation().getPitch());
                p.teleport(l.subtract(0, 1.2, 0)); // les lignes partent du haut : le joueur arrive dessous, à hauteur des yeux
                c.audit("teleported to hologram", name);
                return null;
            }
            case "enable/0" -> {
                boolean on = c.bool("on");
                if (on && !h.isEnabled()) {
                    h.enable();
                } else if (!on && h.isEnabled()) {
                    h.disable(DisableCause.COMMAND);
                }
                h.save();
                c.audit((on ? "enabled" : "disabled") + " hologram", name);
            }
            case "settings/0" -> {
                settings(c, h);
                h.save();
                c.audit("changed the settings of hologram", name);
            }
            case "delete/0" -> {
                h.delete();
                manager().removeHologram(name);
                c.audit("deleted hologram", name);
                return null;
            }
            default -> throw new Fail(404, "route");
        }
        return json(h);
    }

    /* ---------- lecture ---------- */

    static Map<String, Object> json(Hologram h) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", h.getName());
        Location l = h.getLocation();
        m.put("world", l.getWorld() == null ? null : l.getWorld().getName());
        m.put("at", List.of(round(l.getX()), round(l.getY()), round(l.getZ())));
        m.put("enabled", h.isEnabled());
        m.put("displayRange", h.getDisplayRange());
        m.put("updateRange", h.getUpdateRange());
        m.put("updateInterval", h.getUpdateInterval());
        m.put("facing", Math.round(h.getFacing()));
        m.put("downOrigin", h.isDownOrigin());
        m.put("permission", h.getPermission());
        m.put("saved", h.isSaveToFile());
        m.put("flags", h.getFlags().stream().map(Enum::name).sorted().toList());
        List<Map<String, Object>> pages = new ArrayList<>();
        for (HologramPage p : h.getPages()) {
            Map<String, Object> pm = new LinkedHashMap<>();
            List<Map<String, Object>> lines = new ArrayList<>();
            for (HologramLine ln : p.getLines()) {
                lines.add(line(ln));
            }
            pm.put("lines", lines);
            Map<String, Object> actions = new LinkedHashMap<>();
            for (ClickType ct : ClickType.values()) {
                List<Map<String, Object>> list = new ArrayList<>();
                for (Action a : p.getActions(ct)) {
                    Map<String, Object> am = new LinkedHashMap<>();
                    am.put("type", a.getType() == null ? "?" : a.getType().getName());
                    am.put("data", a.getData());
                    list.add(am);
                }
                if (!list.isEmpty()) {
                    actions.put(ct.name(), list);
                }
            }
            pm.put("actions", actions);
            pages.add(pm);
        }
        m.put("pages", pages);
        return m;
    }

    private static Map<String, Object> line(HologramLine ln) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("content", ln.getContent());
        HologramLineType t = ln.getType();
        m.put("type", t == null ? "TEXT" : t.name());
        m.put("height", Math.round(ln.getHeight() * 100) / 100.0);
        if (ln.getPermission() != null && !ln.getPermission().isBlank()) {
            m.put("permission", ln.getPermission());
        }
        HologramItem it = ln.getItem();
        if (it != null && (t == HologramLineType.ICON || t == HologramLineType.HEAD || t == HologramLineType.SMALLHEAD)) {
            Material mat = it.getMaterial();
            m.put("item", mat == null ? null : mat.getKey().getKey());
            m.put("enchanted", it.isEnchanted());
            String extras = it.getExtras();
            if (extras != null && !extras.isBlank()) {
                String url = skinUrl(extras);
                if (url != null) {
                    m.put("skinUrl", url);
                } else if (extras.length() <= 64) {
                    m.put("owner", extras);
                }
            }
        }
        if (t == HologramLineType.ENTITY && ln.getEntity() != null && ln.getEntity().getType() != null) {
            m.put("entity", ln.getEntity().getType().name().toLowerCase(Locale.ROOT));
        }
        return m;
    }

    /** Une tête donnée par sa texture (base64) : l'adresse du skin chez Mojang (seulement textures.minecraft.net). */
    private static String skinUrl(String extras) {
        if (extras.length() < 60) {
            return null;
        }
        try {
            Matcher m = SKIN_URL.matcher(new String(Base64.getDecoder().decode(extras.strip()), StandardCharsets.UTF_8));
            return m.find() ? "https://textures.minecraft.net/texture/" + m.group(1).toLowerCase(Locale.ROOT) : null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    /* ---------- écriture ---------- */

    private static Object create(Call c) {
        String name = c.str("name");
        if (name == null || !NAME.matcher(name).matches()) {
            throw new Fail("name");
        }
        if (manager().containsHologram(name) || Hologram.getCachedHologramNames().contains(name)) {
            throw new Fail("exists");
        }
        List<String> lines = lines(c.list("lines"));
        Location to = where(c);
        Hologram h;
        try {
            h = DHAPI.createHologram(name, to, true, lines.isEmpty() ? List.of("&f" + name) : lines);
        } catch (IllegalArgumentException e) {
            throw new Fail("exists");
        }
        manager().registerHologram(h); // comme /dh create : DecentHolograms et ses commandes le voient aussitôt
        c.audit("created hologram", name + " at " + at(to));
        return json(h);
    }

    private static List<String> lines(List<String> in) {
        if (in.size() > MAX_LINES) {
            throw new Fail("full");
        }
        List<String> out = new ArrayList<>();
        for (String s : in) {
            out.add(content(s));
        }
        return out;
    }

    /** Le contenu d'une ligne : texte (couleurs, espaces réservés) ou objet ; les objets et entités doivent exister. */
    private static String content(String s) {
        String v = Page.text(s == null ? "" : s, 512);
        String u = v.toUpperCase(Locale.ROOT);
        for (String prefix : List.of("#ICON:", "#HEAD:", "#SMALLHEAD:")) {
            if (u.startsWith(prefix)) {
                String rest = v.substring(prefix.length()).strip();
                String mat = rest.split("[\\s({!]", 2)[0];
                Material m = Material.matchMaterial(mat);
                if (m == null || !m.isItem() || m.isAir()) {
                    throw new Fail("item");
                }
                return v;
            }
        }
        if (u.startsWith("#ENTITY:")) {
            EntityType e = DecentEntityType.parseEntityType(v.substring(8).strip());
            if (e == null) {
                throw new Fail("entity");
            }
        }
        return v;
    }

    private static void settings(Call c, Hologram h) {
        if (c.body().has("displayRange")) {
            h.setDisplayRange((int) Page.num(c.str("displayRange"), 1, 256));
        }
        if (c.body().has("updateRange")) {
            h.setUpdateRange((int) Page.num(c.str("updateRange"), 1, 256));
        }
        if (c.body().has("updateInterval")) {
            h.setUpdateInterval((int) Page.num(c.str("updateInterval"), 1, 1200));
        }
        if (c.body().has("facing")) {
            h.setFacing((float) Page.num(c.str("facing"), -180, 360));
        }
        if (c.body().has("downOrigin")) {
            h.setDownOrigin(c.bool("downOrigin"));
        }
        if (c.body().has("permission")) {
            String perm = c.str("permission", "").strip();
            if (!perm.isEmpty() && !perm.matches("[A-Za-z0-9_.\\-*]{1,128}")) {
                throw new Fail("permission");
            }
            h.setPermission(perm.isEmpty() ? null : perm);
        }
        h.realignLines();
        h.updateAll();
    }

    private static ClickType click(String s) {
        try {
            return ClickType.valueOf(s == null ? "" : s.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new Fail("click");
        }
    }

    /** Où poser : à hauteur des yeux du joueur de la session ({@code here}), ou un monde et trois coordonnées. */
    private static Location where(Call c) {
        if (c.bool("here")) {
            Player p = c.player();
            if (p == null) {
                throw new Fail("ingame");
            }
            Location l = p.getEyeLocation().clone();
            l.setYaw(0);
            l.setPitch(0);
            return l.add(0, .6, 0);
        }
        World w = Page.world(c.str("world"));
        if (!c.body().has("at") || !c.body().get("at").isJsonArray() || c.body().getAsJsonArray("at").size() != 3) {
            throw new Fail("number");
        }
        JsonArray a = c.body().getAsJsonArray("at");
        double x = Page.num(a.get(0).getAsString(), -30_000_000, 30_000_000);
        double y = Page.num(a.get(1).getAsString(), w.getMinHeight(), w.getMaxHeight() + 64);
        double z = Page.num(a.get(2).getAsString(), -30_000_000, 30_000_000);
        if (x == Math.floor(x) && z == Math.floor(z)) { // coordonnées de bloc : au milieu du bloc
            x += .5;
            z += .5;
        }
        return new Location(w, x, y, z);
    }

    private static String where(String name, HologramPage p) {
        return name + (p.getParent().size() > 1 ? " (page " + (p.getIndex() + 1) + ")" : "");
    }

    private static String at(Location l) {
        return (l.getWorld() == null ? "?" : l.getWorld().getName()) + " " + l.getBlockX() + " " + l.getBlockY() + " " + l.getBlockZ();
    }

    private static double round(double v) {
        return Math.round(v * 100) / 100.0;
    }
}
