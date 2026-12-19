package fr.nyxstudio.nyxcore.integrations.pages;

import com.google.gson.JsonArray;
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
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import net.citizensnpcs.api.CitizensAPI;
import net.citizensnpcs.api.event.DespawnReason;
import net.citizensnpcs.api.event.SpawnReason;
import net.citizensnpcs.api.npc.NPC;
import net.citizensnpcs.api.npc.NPCRegistry;
import net.citizensnpcs.api.persistence.PersistenceLoader;
import net.citizensnpcs.api.trait.Trait;
import net.citizensnpcs.api.trait.trait.MobType;
import net.citizensnpcs.api.trait.trait.Owner;
import net.citizensnpcs.api.trait.trait.Spawned;
import net.citizensnpcs.api.util.DataKey;
import net.citizensnpcs.api.util.MemoryDataKey;
import net.citizensnpcs.trait.CommandTrait;
import net.citizensnpcs.trait.LookClose;
import net.citizensnpcs.trait.SkinTrait;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.entity.Entity;
import org.bukkit.entity.EntityType;
import org.bukkit.entity.Player;
import org.bukkit.event.player.PlayerTeleportEvent;

/**
 * Page Citizens : les PNJ du serveur, créés, renommés, déplacés, habillés d'un skin et supprimés depuis le panneau.
 * Tout passe par l'API de Citizens (registre par défaut, celui de {@code saves.yml}) ; chaque
 * écriture enregistre aussitôt le registre ({@code saveToStore}).
 * <pre>
 * GET  npcs                                  tous les PNJ (avec leurs traits et leurs commandes)
 * GET  npc/&lt;id&gt;                              un PNJ
 * GET  meta                                  mondes chargés et types d'entité possibles (joueur d'abord)
 * GET  terrain/&lt;monde&gt;?x0&amp;z0&amp;x1&amp;z1           vrai terrain pour la carte 3D (asynchrone, Terrain.java)
 * POST create        {name, type, skin, lookClose, here | world + at:[x,y,z]}
 * POST rename/&lt;id&gt;   {name}                  couleurs &amp; et MiniMessage acceptées
 * POST type/&lt;id&gt;     {type}
 * POST skin/&lt;id&gt;     {skin}                  pseudo du skin ; vide : skin retiré (PNJ de type joueur seulement)
 * POST move/&lt;id&gt;     {here | world + at}     le PNJ apparaît là s'il était caché
 * POST teleport/&lt;id&gt;                         le joueur de la session, jusqu'au PNJ
 * POST spawn/&lt;id&gt;, despawn/&lt;id&gt;
 * POST lookclose/&lt;id&gt; {on}   protect/&lt;id&gt; {on}
 * POST clone/&lt;id&gt;    {name, here}
 * POST command/&lt;id&gt;  {command, hand, player, op}    administrateurs du panneau seulement (commande lancée au clic)
 * POST uncommand/&lt;id&gt;/&lt;n&gt;                      administrateurs du panneau seulement
 * POST delete/&lt;id&gt;
 * </pre>
 */
public final class CitizensPage implements Page {

    private static final Pattern SKIN_URL = Pattern.compile("\"url\"\\s*:\\s*\"https?://textures\\.minecraft\\.net/texture/([0-9a-fA-F]{20,80})\"");

    private static NPCRegistry reg() {
        return CitizensAPI.getNPCRegistry();
    }

    private static NPC npc(String id) {
        int n = (int) Page.num(id, 0, Integer.MAX_VALUE);
        NPC npc = reg().getById(n);
        if (npc == null) {
            throw new Fail("missing");
        }
        return npc;
    }

    private static void save() {
        try {
            reg().saveToStore();
        } catch (RuntimeException e) {
            throw new Fail("storage");
        }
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
            if (c.is("npcs")) {
                List<Map<String, Object>> out = new ArrayList<>();
                for (NPC npc : reg().sorted()) {
                    out.add(json(npc));
                }
                return out;
            }
            if (c.is("npc", "*")) {
                return json(npc(c.at(1)));
            }
            if (c.is("meta")) {
                return meta();
            }
            throw new Fail(404, "route");
        }
        if (c.is("create")) {
            return create(c);
        }
        if (c.is("uncommand", "*", "*")) {
            NPC npc = npc(c.at(1));
            admin(c);
            CommandTrait ct = npc.getTraitNullable(CommandTrait.class);
            int n = (int) Page.num(c.at(2), 0, Integer.MAX_VALUE);
            if (ct == null || !ct.hasCommandId(n)) {
                throw new Fail("missing");
            }
            ct.removeCommandById(n);
            save();
            c.audit("removed a command from NPC", label(npc));
            return json(npc);
        }
        if (c.path().size() != 2) {
            throw new Fail(404, "route");
        }
        NPC npc = npc(c.at(1));
        switch (c.at(0)) {
            case "rename" -> {
                String old = label(npc);
                npc.setName(name(c.str("name")));
                save();
                c.audit("renamed NPC", old + " to " + plain(npc.getRawName()));
            }
            case "type" -> {
                EntityType t = type(c.str("type"));
                try {
                    npc.setBukkitEntityType(t); // respawne le PNJ sous sa nouvelle forme s'il était là
                } catch (IllegalArgumentException e) {
                    throw new Fail("type");
                }
                npc.getOrAddTrait(MobType.class).setType(t); // gardé même s'il n'est pas apparu
                save();
                c.audit("changed the type of NPC", label(npc) + " to " + t.name().toLowerCase(Locale.ROOT));
            }
            case "skin" -> {
                String skin = c.str("skin", "").strip();
                if (type(npc) != EntityType.PLAYER) {
                    throw new Fail("skinType");
                }
                SkinTrait st = npc.getOrAddTrait(SkinTrait.class);
                if (skin.isEmpty()) {
                    st.clearTexture(); // retour au skin de son propre nom, visible quand il réapparaît
                    if (npc.isSpawned()) {
                        Location l = npc.getEntity().getLocation();
                        npc.despawn(DespawnReason.PENDING_RESPAWN);
                        npc.spawn(l, SpawnReason.RESPAWN);
                    }
                    c.audit("removed the skin of NPC", label(npc));
                } else {
                    st.setSkinName(Page.playerName(skin), true); // Citizens va chercher le skin chez Mojang, sans bloquer
                    c.audit("set skin " + skin + " on NPC", label(npc));
                }
                save();
            }
            case "move" -> {
                Location to = where(c);
                if (npc.isSpawned()) {
                    npc.teleport(to, PlayerTeleportEvent.TeleportCause.PLUGIN);
                } else {
                    npc.getOrAddTrait(Spawned.class).setSpawned(true);
                    npc.spawn(to, SpawnReason.COMMAND);
                }
                save();
                c.audit("moved NPC", label(npc) + " to " + at(to));
                return placed(npc, to);
            }
            case "teleport" -> {
                Player p = c.player();
                if (p == null) {
                    throw new Fail("ingame");
                }
                Location l = place(npc);
                if (l == null) {
                    throw new Fail("nowhere");
                }
                p.teleport(l);
                c.audit("teleported to NPC", label(npc));
                return null;
            }
            case "spawn" -> {
                Location l = npc.getStoredLocation();
                if (l == null || l.getWorld() == null) {
                    throw new Fail("nowhere");
                }
                npc.getOrAddTrait(Spawned.class).setSpawned(true);
                if (!npc.isSpawned()) {
                    npc.spawn(l, SpawnReason.COMMAND);
                }
                save();
                c.audit("spawned NPC", label(npc));
            }
            case "despawn" -> {
                npc.getOrAddTrait(Spawned.class).setSpawned(false);
                if (npc.isSpawned()) {
                    npc.despawn(DespawnReason.PLUGIN);
                }
                save();
                c.audit("despawned NPC", label(npc));
            }
            case "lookclose" -> {
                boolean on = c.bool("on");
                npc.getOrAddTrait(LookClose.class).lookClose(on);
                save();
                c.audit((on ? "turned on" : "turned off") + " look-close for NPC", label(npc));
            }
            case "protect" -> {
                boolean on = c.bool("on");
                npc.setProtected(on);
                save();
                c.audit((on ? "protected" : "unprotected") + " NPC", label(npc));
            }
            case "clone" -> {
                NPC copy = npc.copy();
                String n = c.str("name", "").strip();
                if (!n.isEmpty()) {
                    copy.setName(name(n));
                }
                Location to = c.bool("here") ? where(c) : place(npc);
                if (to != null) {
                    if (!c.bool("here")) {
                        to = to.clone().add(1, 0, 0); // à côté de l'original, pas dedans
                    }
                    if (copy.isSpawned()) {
                        copy.teleport(to, PlayerTeleportEvent.TeleportCause.PLUGIN);
                    } else if (npc.isSpawned() || c.bool("here")) {
                        copy.spawn(to, SpawnReason.COMMAND);
                    }
                }
                save();
                c.audit("cloned NPC", label(npc) + " as " + label(copy));
                return to == null ? json(copy) : placed(copy, to);
            }
            case "command" -> {
                admin(c);
                String cmd = Page.text(c.str("command", "").strip(), 256);
                if (cmd.startsWith("/")) {
                    cmd = cmd.substring(1);
                }
                if (cmd.isBlank()) {
                    throw new Fail("text");
                }
                CommandTrait.Hand hand = hand(c.str("hand", "BOTH"));
                npc.getOrAddTrait(CommandTrait.class).addCommand(new CommandTrait.NPCCommandBuilder(cmd, hand)
                        .player(c.bool("player")).op(c.bool("player") && c.bool("op")));
                save();
                c.audit("added command /" + clip(cmd) + " to NPC", label(npc));
            }
            case "delete" -> {
                String l = label(npc);
                npc.destroy();
                save();
                c.audit("deleted NPC", l);
                return null;
            }
            default -> throw new Fail(404, "route");
        }
        return json(npc);
    }

    /* ---------- lecture ---------- */

    static Map<String, Object> json(NPC npc) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", npc.getId());
        m.put("name", npc.getRawName());
        m.put("plain", plain(npc.getRawName()));
        m.put("type", type(npc).name().toLowerCase(Locale.ROOT));
        Location l = place(npc);
        if (l != null && l.getWorld() != null) {
            m.put("world", l.getWorld().getName());
            m.put("at", List.of(round(l.getX()), round(l.getY()), round(l.getZ())));
            m.put("yaw", Math.round(l.getYaw()));
        }
        m.put("spawned", npc.isSpawned());
        Spawned sp = npc.getTraitNullable(Spawned.class);
        m.put("shouldSpawn", sp == null || sp.shouldSpawn());
        Owner o = npc.getTraitNullable(Owner.class);
        String owner = null; // null : le serveur (PNJ créé par la console ou un plugin)
        if (o != null && o.getOwnerId() != null) {
            owner = Bukkit.getOfflinePlayer(o.getOwnerId()).getName();
            if (owner == null) {
                owner = o.getOwnerId().toString().substring(0, 8);
            }
        }
        m.put("owner", owner);
        m.put("protected", npc.isProtected());
        LookClose lc = npc.getTraitNullable(LookClose.class);
        m.put("lookClose", lc != null && lc.isEnabled());
        SkinTrait st = npc.getTraitNullable(SkinTrait.class);
        m.put("skin", st == null ? null : st.getSkinName());
        m.put("skinUrl", st == null ? null : skinUrl(st.getTexture()));
        List<String> traits = new ArrayList<>();
        for (Trait t : npc.getTraits()) {
            traits.add(t.getName());
        }
        traits.sort(Comparator.naturalOrder());
        m.put("traits", traits);
        CommandTrait ct = npc.getTraitNullable(CommandTrait.class);
        m.put("commands", ct == null ? List.of() : commands(ct));
        return m;
    }

    /** Le PNJ avec sa nouvelle place : Citizens le téléporte au tick suivant, l'entité est encore à l'ancienne. */
    private static Map<String, Object> placed(NPC npc, Location to) {
        Map<String, Object> m = json(npc);
        m.put("world", to.getWorld().getName());
        m.put("at", List.of(round(to.getX()), round(to.getY()), round(to.getZ())));
        return m;
    }

    /** Les commandes attachées : Citizens ne les montre pas dans son API, on lit ce qu'il enregistrerait. */
    private static List<Map<String, Object>> commands(CommandTrait ct) {
        List<Map<String, Object>> out = new ArrayList<>();
        try {
            MemoryDataKey k = new MemoryDataKey();
            PersistenceLoader.save(ct, k);
            for (DataKey e : k.getRelative("commands").getIntegerSubKeys()) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", Integer.parseInt(e.name()));
                m.put("command", e.getString("command"));
                m.put("hand", e.getString("hand", "BOTH"));
                m.put("player", e.getBoolean("player", false));
                m.put("op", e.getBoolean("op", false));
                m.put("cooldown", e.getInt("cooldown", 0));
                out.add(m);
            }
        } catch (RuntimeException | LinkageError e) {
            // forme d'enregistrement changée dans une autre version de Citizens : on n'affiche pas les commandes
        }
        return out;
    }

    private static Map<String, Object> meta() {
        List<Map<String, Object>> worlds = new ArrayList<>();
        for (World w : Bukkit.getWorlds()) {
            worlds.add(Map.of("name", w.getName(), "env", w.getEnvironment().name().toLowerCase(Locale.ROOT)));
        }
        List<String> types = new ArrayList<>();
        types.add("player");
        for (EntityType t : EntityType.values()) {
            if (t != EntityType.UNKNOWN && t != EntityType.PLAYER && t.isAlive() && t.isSpawnable()) {
                types.add(t.name().toLowerCase(Locale.ROOT));
            }
        }
        types.subList(1, types.size()).sort(Comparator.naturalOrder());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("worlds", worlds);
        out.put("types", types);
        return out;
    }

    private static EntityType type(NPC npc) {
        Entity e = npc.isSpawned() ? npc.getEntity() : null;
        if (e != null) {
            return e.getType();
        }
        MobType mt = npc.getTraitNullable(MobType.class);
        return mt == null || mt.getType() == null ? EntityType.PLAYER : mt.getType();
    }

    private static Location place(NPC npc) {
        Entity e = npc.isSpawned() ? npc.getEntity() : null;
        return e != null ? e.getLocation() : npc.getStoredLocation();
    }

    /** Adresse du skin chez Mojang (seulement textures.minecraft.net), lue dans la texture gardée par Citizens. */
    private static String skinUrl(String texture) {
        if (texture == null || texture.isBlank()) {
            return null;
        }
        try {
            Matcher m = SKIN_URL.matcher(new String(Base64.getDecoder().decode(texture.strip()), StandardCharsets.UTF_8));
            return m.find() ? "https://textures.minecraft.net/texture/" + m.group(1).toLowerCase(Locale.ROOT) : null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    /* ---------- écriture ---------- */

    private static Object create(Call c) {
        String name = name(c.str("name"));
        EntityType t = type(c.str("type", "player"));
        String skin = c.str("skin", "").strip();
        if (!skin.isEmpty()) {
            Page.playerName(skin);
        }
        Location to = where(c);
        NPC npc;
        try {
            npc = reg().createNPC(t, name);
        } catch (IllegalArgumentException e) {
            throw new Fail("type");
        }
        if (c.uuid() != null) {
            npc.getOrAddTrait(Owner.class).setOwner(c.uuid());
        }
        if (t == EntityType.PLAYER && !skin.isEmpty()) {
            npc.getOrAddTrait(SkinTrait.class).setSkinName(skin, true);
        }
        npc.getOrAddTrait(LookClose.class).lookClose(c.bool("lookClose"));
        npc.spawn(to, SpawnReason.CREATE);
        save();
        c.audit("created NPC", label(npc) + " at " + at(to));
        return json(npc);
    }

    private static void admin(Call c) {
        if (!c.full()) {
            throw new Fail(403, "admin"); // une commande lancée au clic agit avec les droits du serveur ou du joueur
        }
    }

    private static String name(String s) {
        String n = Page.text(s == null ? null : s.strip(), 64);
        if (n.isBlank() || plain(n).isBlank()) {
            throw new Fail("text");
        }
        return n;
    }

    private static EntityType type(String s) {
        if (s == null || !s.matches("[a-z_]{2,40}")) {
            throw new Fail("type");
        }
        try {
            EntityType t = EntityType.valueOf(s.toUpperCase(Locale.ROOT));
            if (t == EntityType.PLAYER || t != EntityType.UNKNOWN && t.isAlive() && t.isSpawnable()) {
                return t;
            }
        } catch (IllegalArgumentException ignored) {
            // type inconnu de cette version
        }
        throw new Fail("type");
    }

    private static CommandTrait.Hand hand(String s) {
        try {
            return CommandTrait.Hand.valueOf(s.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException | NullPointerException e) {
            throw new Fail("hand");
        }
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
        if (x == Math.floor(x) && z == Math.floor(z)) { // coordonnées de bloc : au milieu du bloc
            x += .5;
            z += .5;
        }
        float yaw = (float) Page.num(c.str("yaw", "0"), -360, 360);
        return new Location(w, x, y, z, yaw, 0);
    }

    private static String label(NPC npc) {
        return "#" + npc.getId() + " " + plain(npc.getRawName());
    }

    private static String at(Location l) {
        return l.getWorld().getName() + " " + l.getBlockX() + " " + l.getBlockY() + " " + l.getBlockZ();
    }

    private static double round(double v) {
        return Math.round(v * 10) / 10.0;
    }

    private static String clip(String s) {
        return s.length() > 60 ? s.substring(0, 57) + "..." : s;
    }

    /** Couleurs et balises retirées (codes &amp; et §, &amp;#rrggbb, MiniMessage). */
    static String plain(String s) {
        return Page.plain(s);
    }
}
