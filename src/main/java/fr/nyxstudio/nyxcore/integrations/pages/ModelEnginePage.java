package fr.nyxstudio.nyxcore.integrations.pages;

import com.ticxo.modelengine.api.ModelEngineAPI;
import com.ticxo.modelengine.api.animation.BlueprintAnimation;
import com.ticxo.modelengine.api.entity.Hitbox;
import com.ticxo.modelengine.api.generator.blueprint.BlueprintBone;
import com.ticxo.modelengine.api.generator.blueprint.ModelBlueprint;
import com.ticxo.modelengine.api.model.ActiveModel;
import com.ticxo.modelengine.api.model.ModelRegistry;
import com.ticxo.modelengine.api.model.ModeledEntity;
import fr.nyxstudio.nyxcore.integrations.Page;
import fr.nyxstudio.nyxcore.integrations.Terrain;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.logging.Level;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.entity.Entity;
import org.bukkit.entity.LivingEntity;
import org.bukkit.entity.Player;

/**
 * Page ModelEngine : les modèles chargés (os, animations, boîte de collision), les entités qui en portent un (carte 3D,
 * téléportation, retrait du modèle, mise à mort), et le lien avec MythicMobs : poser ou retirer un modèle sur un mob
 * (la compétence {@code model{mid=…} @self ~onSpawn} dans son fichier, écrite par {@link MythicMobsPage#setModel}).
 *
 * <p>
 * MythicMobs n'est pas obligatoire : ses classes ne sont touchées que s'il est actif (sinon le lien est simplement vide).
 * <pre>
 * GET  models                      modèles : os, animations (durée, boucle), boîte, mobs MythicMobs qui les portent
 * GET  active                      entités qui portent un modèle (500 au plus)
 * GET  mythic                      {enabled, mobs:[{id, name, type, models}]}
 * GET  terrain/&lt;monde&gt;?x0&amp;z0&amp;x1&amp;z1  terrain de la carte 3D (Terrain.sample)
 * GET  bbmodel/&lt;id&gt;                 le fichier Blockbench du modèle (cubes, textures, animations) pour la visionneuse 3D
 *                                  du panneau (x/model3d.js) ; 404 « nofile » pour un modèle sans fichier (intégré au plugin)
 * POST active/&lt;uuid&gt;/teleport        le joueur de la session, auprès de l'entité
 * POST active/&lt;uuid&gt;/remove          {model} (sans : tous ses modèles)
 * POST active/&lt;uuid&gt;/kill            jamais un joueur
 * POST link/&lt;mob&gt;/add | remove       {model}   puis mm reload
 * POST reload                      meg reload
 * </pre>
 */
public final class ModelEnginePage implements Page {

    private static final int MAX_ACTIVE = 500;

    @Override
    public boolean async(Call c) {
        return !c.post() && (c.is("terrain", "*") || c.is("bbmodel", "*"));
    }

    /** Le fichier .bbmodel d'un modèle, cherché dans blueprints/ (sous-dossiers compris) d'après son identifiant. */
    private static Object bbmodel(String id) throws java.io.IOException {
        String want = Page.id(id).toLowerCase(Locale.ROOT);
        org.bukkit.plugin.Plugin me = Bukkit.getPluginManager().getPlugin("ModelEngine");
        java.nio.file.Path root = me == null ? null : me.getDataFolder().toPath().resolve("blueprints");
        if (root == null || !java.nio.file.Files.isDirectory(root)) {
            throw new Fail(404, "nofile");
        }
        try (java.util.stream.Stream<java.nio.file.Path> walk = java.nio.file.Files.walk(root, 8)) {
            java.nio.file.Path f = walk.filter(p -> {
                String n = p.getFileName().toString();
                return n.toLowerCase(Locale.ROOT).endsWith(".bbmodel")
                        && n.substring(0, n.length() - 8).toLowerCase(Locale.ROOT).replace(' ', '_').equals(want);
            }).findFirst().orElse(null);
            if (f == null) {
                throw new Fail(404, "nofile");
            }
            if (java.nio.file.Files.size(f) > 16L * 1024 * 1024) {
                throw new Fail("toobig");
            }
            return com.google.gson.JsonParser.parseString(java.nio.file.Files.readString(f, java.nio.charset.StandardCharsets.UTF_8));
        }
    }

    @Override
    public Object handle(Call c) throws Exception {
        if (!c.post()) {
            if (c.is("terrain", "*")) {
                return Terrain.sample(Page.world(c.at(1)), c.query());
            }
            if (c.is("bbmodel", "*")) {
                return bbmodel(c.at(1));
            }
            if (c.is("models")) {
                return models();
            }
            if (c.is("active")) {
                return active();
            }
            if (c.is("mythic")) {
                return mythic();
            }
            throw new Fail(404, "route");
        }
        if (c.is("reload")) {
            Page.console("meg reload");
            c.audit("reloaded", "ModelEngine");
            return Map.of("ok", true, "reload", true);
        }
        if (c.path().size() != 3) {
            throw new Fail(404, "route");
        }
        if (c.at(0).equals("active")) {
            return activeAction(c);
        }
        if (c.at(0).equals("link")) {
            return link(c);
        }
        throw new Fail(404, "route");
    }

    /* ---------- modèles ---------- */

    private static ModelRegistry registry() {
        return ModelEngineAPI.getAPI().getModelRegistry();
    }

    private static List<Map<String, Object>> models() {
        Map<String, List<String>> usage = new HashMap<>();
        if (mythicOn()) {
            try {
                for (Map<String, Object> m : MythicMobsPage.linkList()) {
                    for (Object model : (List<?>) m.get("models")) {
                        usage.computeIfAbsent(String.valueOf(model).toLowerCase(Locale.ROOT), k -> new ArrayList<>()).add(String.valueOf(m.get("id")));
                    }
                }
            } catch (RuntimeException | LinkageError e) { // MythicMobs d'une version que la page MythicMobs ne connaît pas
                Bukkit.getLogger().log(Level.FINE, "ModelEngine page: MythicMobs link unavailable", e);
            }
        }
        List<Map<String, Object>> out = new ArrayList<>();
        ModelRegistry reg = registry();
        for (String id : reg.getOrderedId()) {
            ModelBlueprint bp = reg.get(id);
            if (bp == null) {
                continue;
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id);
            m.put("bones", bones(bp));
            List<Map<String, Object>> anims = new ArrayList<>();
            for (Map.Entry<String, BlueprintAnimation> e : bp.getAnimations().entrySet()) {
                BlueprintAnimation a = e.getValue();
                Map<String, Object> am = new LinkedHashMap<>();
                am.put("name", e.getKey());
                am.put("length", Math.round(a.getLength() * 100) / 100d);
                am.put("loop", a.getLoopMode() == null ? "once" : a.getLoopMode().name().toLowerCase(Locale.ROOT));
                anims.add(am);
            }
            m.put("animations", anims);
            Hitbox h = bp.getMainHitbox();
            if (h != null) {
                m.put("hitbox", List.of(round(h.getWidth()), round(h.getHeight()), round(h.getDepth())));
                m.put("eye", round(h.getEyeHeight()));
            }
            m.put("shadow", round(bp.getShadowRadius()));
            m.put("internal", id.startsWith("internal_"));
            m.put("mobs", usage.getOrDefault(id.toLowerCase(Locale.ROOT), List.of()));
            out.add(m);
        }
        out.sort(Comparator.comparing(m -> String.valueOf(m.get("id"))));
        return out;
    }

    private static int bones(ModelBlueprint bp) {
        if (bp.isFlatViewConstructed() && bp.getFlatMap() != null && !bp.getFlatMap().isEmpty()) {
            return bp.getFlatMap().size();
        }
        int n = 0;
        List<BlueprintBone> todo = new ArrayList<>(bp.getBones().values());
        while (!todo.isEmpty() && n < 10_000) {
            BlueprintBone b = todo.remove(todo.size() - 1);
            n++;
            todo.addAll(b.getChildren().values());
        }
        return n;
    }

    private static double round(double v) {
        return Math.round(v * 100) / 100d;
    }

    /* ---------- entités qui portent un modèle ---------- */

    private static List<Map<String, Object>> active() {
        boolean mythic = mythicOn();
        List<Map<String, Object>> out = new ArrayList<>();
        for (World w : Bukkit.getWorlds()) {
            for (Entity e : w.getEntities()) {
                if (out.size() >= MAX_ACTIVE) {
                    return out;
                }
                if (!ModelEngineAPI.isModeledEntity(e.getUniqueId())) {
                    continue;
                }
                ModeledEntity me = ModelEngineAPI.getModeledEntity(e);
                if (me == null || me.getModels().isEmpty()) {
                    continue;
                }
                out.add(json(e, me, mythic));
            }
        }
        return out;
    }

    private static Map<String, Object> json(Entity e, ModeledEntity me, boolean mythic) {
        Map<String, Object> m = new LinkedHashMap<>();
        Location l = e.getLocation();
        m.put("uuid", e.getUniqueId().toString());
        m.put("world", l.getWorld().getName());
        m.put("at", List.of(l.getBlockX(), l.getBlockY(), l.getBlockZ()));
        m.put("type", e.getType().getKey().getKey());
        Component name = e.customName();
        m.put("name", e instanceof Player p ? p.getName() : name == null ? null : PlainTextComponentSerializer.plainText().serialize(name));
        m.put("player", e instanceof Player);
        m.put("models", List.copyOf(me.getModels().keySet()));
        String mob = null;
        if (mythic) {
            try {
                mob = MythicMobsPage.mythicType(e);
            } catch (RuntimeException | LinkageError ignored) {
                // MythicMobs d'une version inconnue : pas de lien
            }
        }
        m.put("mythic", mob);
        if (e instanceof LivingEntity le) {
            m.put("health", round(le.getHealth()));
        }
        return m;
    }

    private static Object activeAction(Call c) {
        UUID id;
        try {
            id = UUID.fromString(c.at(1));
        } catch (IllegalArgumentException ex) {
            throw new Fail("name");
        }
        Entity e = Bukkit.getEntity(id);
        if (e == null || !e.isValid()) {
            throw new Fail("missing");
        }
        String label = label(e);
        switch (c.at(2)) {
            case "teleport" -> {
                Player p = c.player();
                if (p == null) {
                    throw new Fail("ingame");
                }
                p.teleport(e.getLocation().clone().add(0, .2, 0));
                c.audit("teleported to", label);
                return null;
            }
            case "remove" -> {
                ModeledEntity me = ModelEngineAPI.getModeledEntity(e);
                if (me == null) {
                    throw new Fail("missing");
                }
                String model = c.str("model", "");
                if (model.isBlank()) {
                    for (String k : new ArrayList<>(me.getModels().keySet())) {
                        me.removeModel(k).ifPresent(ActiveModel::destroy);
                    }
                } else {
                    if (me.removeModel(Page.id(model)).map(am -> { am.destroy(); return true; }).isEmpty()) {
                        throw new Fail("missing");
                    }
                }
                // comme « meg undisguise » : plus aucun modèle, l'entité redevient visible
                if (me.getModels().isEmpty()) {
                    me.setBaseEntityVisible(true);
                    me.markRemoved();
                    ModelEngineAPI.getEntityHandler().setForcedInvisible(e, false);
                }
                c.audit(model.isBlank() ? "removed the models of" : "removed model " + model + " from", label);
                return null;
            }
            case "kill" -> {
                if (e instanceof Player) {
                    throw new Fail("player");
                }
                if (e instanceof LivingEntity le) {
                    le.setHealth(0);
                } else {
                    e.remove();
                }
                c.audit("killed", label);
                return null;
            }
            default -> throw new Fail(404, "route");
        }
    }

    private static String label(Entity e) {
        Location l = e.getLocation();
        return e.getType().getKey().getKey() + " (" + l.getWorld().getName() + " " + l.getBlockX() + " " + l.getBlockY() + " " + l.getBlockZ() + ")";
    }

    /* ---------- lien avec MythicMobs ---------- */

    private static boolean mythicOn() {
        return Bukkit.getPluginManager().isPluginEnabled("MythicMobs");
    }

    private static Map<String, Object> mythic() {
        if (!mythicOn()) {
            return Map.of("enabled", false, "mobs", List.of());
        }
        try {
            return Map.of("enabled", true, "mobs", MythicMobsPage.linkList());
        } catch (LinkageError e) {
            return Map.of("enabled", false, "mobs", List.of());
        }
    }

    private static Object link(Call c) {
        if (!mythicOn()) {
            throw new Fail("mythic");
        }
        String model = Page.id(c.str("model"));
        boolean add = switch (c.at(2)) {
            case "add" -> true;
            case "remove" -> false;
            default -> throw new Fail(404, "route");
        };
        if (add && registry().get(model) == null) {
            throw new Fail("model");
        }
        String mob;
        try {
            mob = MythicMobsPage.setModel(c.at(1), model, add);
        } catch (LinkageError e) {
            throw new Fail("mythic");
        }
        c.audit(add ? "put model " + model + " on mythic mob" : "removed model " + model + " from mythic mob", mob);
        return Map.of("ok", true, "reload", true);
    }
}
