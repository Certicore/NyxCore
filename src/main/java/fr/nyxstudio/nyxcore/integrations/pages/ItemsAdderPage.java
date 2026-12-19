package fr.nyxstudio.nyxcore.integrations.pages;

import dev.lone.itemsadder.api.CustomStack;
import dev.lone.itemsadder.api.FontImages.FontImageWrapper;
import dev.lone.itemsadder.api.ItemsAdder;
import java.io.File;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.bukkit.Material;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.configuration.file.YamlConfiguration;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;

/**
 * Page ItemsAdder (1.3) : même socle qu'Oraxen et Nexo ({@link ItemsPackSupport}), avec l'API d'ItemsAdder :
 * {@code CustomStack} (registre des objets « espace:id », modèle, textures, fichier), {@code FontImageWrapper} (images de
 * police et leur caractère), {@code ItemsAdder.applyResourcepack} (renvoi du pack). Les objets vivent dans
 * {@code contents/<dossier>/configs/**.yml} ({@code info.namespace}, {@code items.<id>}), les textures dans
 * {@code contents/<dossier>/resourcepack/assets}. Rechargements : {@code iazip} (pack) et {@code iareload}.
 * ItemsAdder charge ses objets après le démarrage : tant qu'il n'a pas fini, la liste est vide ({@code loaded: false}).
 */
public final class ItemsAdderPage extends ItemsPackSupport.Base {

    @Override
    protected String plugin() {
        return "ItemsAdder";
    }

    @Override
    protected boolean loaded() {
        return ItemsAdder.areItemsLoaded();
    }

    /** Le contenu interne d'ItemsAdder (_iainternal : icônes, interfaces) est réécrit par le plugin : en lecture seule. */
    @Override
    protected boolean writable(ItemsPackSupport.Raw r) {
        return !r.id().startsWith("_iainternal:");
    }

    /** Pas les textures internes d'ItemsAdder (_iainternal, qu'il réécrit lui-même) ni celles du jeu. */
    @Override
    protected boolean usable(String textureKey) {
        return !textureKey.startsWith("_iainternal:") && !textureKey.startsWith("minecraft:");
    }

    /** Fichiers de config par espace de noms (lus à chaque appel : quelques fichiers). */
    private Map<String, List<File>> configs() {
        Map<String, List<File>> out = new HashMap<>();
        File[] dirs = new File(folder(), "contents").listFiles(File::isDirectory);
        if (dirs == null) {
            return out;
        }
        for (File d : dirs) {
            for (File f : ItemsPackSupport.ymls(new File(d, "configs"))) {
                YamlConfiguration y = YamlConfiguration.loadConfiguration(f);
                String ns = y.getString("info.namespace");
                if (ns != null) {
                    out.computeIfAbsent(ns, k -> new ArrayList<>()).add(f);
                }
            }
        }
        return out;
    }

    /** Le fichier d'un objet : celui que donne l'API s'il est dans le dossier, sinon celui qui le déclare. */
    private File fileOf(CustomStack cs, java.util.function.Supplier<Map<String, List<File>>> configs) {
        try {
            String p = cs.getConfigPath();
            if (p != null) {
                for (File f : List.of(new File(p), new File(folder(), p))) {
                    if (f.isFile() && ItemsPackSupport.inside(folder(), f)) {
                        return f;
                    }
                }
            }
        } catch (RuntimeException ignored) {
            // version de l'API sans ce chemin
        }
        for (File f : configs.get().getOrDefault(cs.getNamespace(), List.of())) {
            if (YamlConfiguration.loadConfiguration(f).isConfigurationSection("items." + cs.getId())) {
                return f;
            }
        }
        return null;
    }

    @Override
    @SuppressWarnings("unchecked")
    protected List<ItemsPackSupport.Raw> raw() {
        List<ItemsPackSupport.Raw> out = new ArrayList<>();
        Map<String, List<File>>[] once = new Map[1]; // fichiers lus seulement si l'API ne donne pas le chemin
        java.util.function.Supplier<Map<String, List<File>>> configs = () -> once[0] != null ? once[0] : (once[0] = configs());
        for (Object o : CustomStack.getNamespacedIdsInRegistry()) {
            String id = String.valueOf(o);
            CustomStack cs = CustomStack.getInstance(id);
            if (cs == null) {
                continue;
            }
            ItemStack st = cs.getItemStack();
            ItemMeta meta = st == null ? null : st.getItemMeta();
            String ns = cs.getNamespace();
            List<String> tex = new ArrayList<>();
            List<?> raw = null;
            try {
                raw = cs.getTextures();
            } catch (RuntimeException ignored) {
                // objet à modèle à lui (meuble, modèle Blockbench) : ItemsAdder refuse getTextures(), l'icône vient du modèle
                // (sans ce garde-fou, un seul meuble faisait tomber toute la liste : vu le 2026-11-07 avec l'Atelier)
            }
            if (raw != null) {
                raw.forEach(t -> tex.add(ItemsPackSupport.key(String.valueOf(t), ns)));
            }
            Integer cmd = null;
            try {
                cmd = meta != null && meta.hasCustomModelData() ? meta.getCustomModelData() : null;
            } catch (RuntimeException ignored) {
                // CustomModelData en composant (1.21.4+) sans valeur simple
            }
            String kind = cs.isBlock() ? "block" : st != null && CustomStack.isFurniture(st) ? "furniture" : "item";
            List<String> lore = new ArrayList<>();
            if (meta != null && meta.hasLore() && meta.getLore() != null) {
                lore.addAll(meta.getLore());
            }
            out.add(new ItemsPackSupport.Raw(id, "items." + cs.getId(), fileOf(cs, configs), st == null ? "paper" : st.getType().getKey().getKey(), cmd,
                    ItemsPackSupport.key(cs.getModelPath(), ns), tex, null, kind, cs.getDisplayName(), lore));
        }
        return out;
    }

    @Override
    protected ItemStack stack(String id) {
        CustomStack cs = CustomStack.getInstance(id);
        return cs == null ? null : cs.getItemStack().clone();
    }

    @Override
    protected boolean exists(String id) {
        return CustomStack.isInRegistry(id);
    }

    @Override
    protected void sources(ItemsPackSupport.Index idx) {
        File[] dirs = new File(folder(), "contents").listFiles(File::isDirectory);
        if (dirs != null) {
            java.util.Arrays.sort(dirs);
            for (File d : dirs) {
                idx.assets(new File(d, "resourcepack/assets"));
            }
        }
        idx.zip(packZip());
    }

    @Override
    protected File packZip() {
        for (String p : List.of("output/generated.zip", "output/pack.zip", "storage/output/generated.zip")) {
            File f = new File(folder(), p);
            if (f.isFile()) {
                return f;
            }
        }
        return new File(folder(), "output/generated.zip");
    }

    @Override
    protected Map<String, Object> host() {
        File cfg = new File(folder(), "config.yml");
        Map<String, Object> m = new LinkedHashMap<>();
        String type = "none";
        YamlConfiguration y = YamlConfiguration.loadConfiguration(cfg);
        ConfigurationSection h = y.getConfigurationSection("resource-pack.hosting");
        if (h != null) {
            for (String k : h.getKeys(false)) {
                if (h.getBoolean(k + ".enabled")) {
                    type = k;
                    break;
                }
            }
        }
        m.put("type", type);
        m.put("enabled", !type.equals("none") && !type.equals("no-host"));
        String url = null;
        try {
            url = ItemsAdder.getPackUrl(false);
        } catch (RuntimeException ignored) {
            // pas encore hébergé
        }
        m.put("url", url == null || url.isBlank() ? null : url);
        return m;
    }

    @Override
    protected boolean canSend() {
        // sans hébergement (no-host, ou rien de coché), ItemsAdder n'a pas de lien à envoyer
        Object enabled = host().get("enabled");
        return Boolean.TRUE.equals(enabled);
    }

    @Override
    protected void send(Player p) {
        ItemsAdder.applyResourcepack(p);
    }

    @Override
    protected String cmdRegen() {
        return "iazip";
    }

    @Override
    protected String cmdReloadAll() {
        return "iareload";
    }

    @Override
    protected String cmdReloadItems() {
        return "iareload";
    }

    @Override
    protected String nameKey(ConfigurationSection s) {
        return ItemsPackSupport.keyOf(s, "display_name", "name");
    }

    @Override
    protected ConfigurationSection mechanics(ConfigurationSection s) {
        ConfigurationSection b = ItemsPackSupport.child(s, "behaviours");
        if (b != null) {
            return b;
        }
        return ItemsPackSupport.child(s, "specific_properties");
    }

    @Override
    protected String[] createTarget(String id, String textureKey) {
        // l'objet va dans l'espace de noms de sa texture (ItemsAdder lit ses textures dans son propre espace)
        String ns = textureKey == null ? "nyxcore" : textureKey.substring(0, textureKey.indexOf(':'));
        if (!ns.matches("[a-z0-9_\\-]{1,64}") || !usable(ns + ":")) {
            throw new Fail("texture");
        }
        String dir = ns;
        File[] dirs = new File(folder(), "contents").listFiles(File::isDirectory);
        if (dirs != null) {
            for (File d : dirs) {
                if (new File(d, "resourcepack/assets/" + ns).isDirectory()) {
                    dir = d.getName();
                    break;
                }
            }
        }
        return new String[] {"contents/" + dir + "/configs/nyxcore.yml", "items." + id, ns + ":" + id};
    }

    @Override
    protected void write(YamlConfiguration y, String section, Material mat, String name, List<String> lore, String textureKey) {
        String ns = textureKey == null ? "nyxcore" : textureKey.substring(0, textureKey.indexOf(':'));
        if (!y.isString("info.namespace")) {
            y.set("info.namespace", ns);
        }
        ConfigurationSection s = y.createSection(section);
        s.set("display_name", name);
        if (!lore.isEmpty()) {
            s.set("lore", lore);
        }
        ConfigurationSection r = s.createSection("resource");
        r.set("material", mat.name());
        if (textureKey != null) { // sans texture : l'apparence de l'objet de base
            r.set("generate", true);
            r.set("textures", List.of(textureKey.substring(textureKey.indexOf(':') + 1) + ".png"));
        }
    }

    /** L'Atelier (assistant de création rapide) : le format de ce plugin, {@link ItemsWizard.IaFormat}. */
    @Override
    protected ItemsWizard.Format wizard() {
        return new ItemsWizard.IaFormat(this);
    }

    @Override
    @SuppressWarnings("unchecked")
    protected List<Map<String, Object>> glyphsRaw() throws Exception {
        // le registre d'ItemsAdder (id → caractère) sur le fil principal, puis les fichiers pour l'image et la hauteur
        Map<String, String> reg = ItemsPackSupport.sync(() -> {
            Map<String, String> m = new HashMap<>();
            Set<?> ids = FontImageWrapper.getNamespacedIdsInRegistry();
            if (ids != null) {
                for (Object k : ids) {
                    String id = String.valueOf(k);
                    try {
                        m.put(id, new FontImageWrapper(id).getString());
                    } catch (RuntimeException e) {
                        m.put(id, null); // image sans caractère (pas encore attribué)
                    }
                }
            }
            return m;
        });
        Map<String, Object[]> files = new HashMap<>();
        for (Map.Entry<String, List<File>> e : configs().entrySet()) {
            for (File f : e.getValue()) {
                ConfigurationSection fi = YamlConfiguration.loadConfiguration(f).getConfigurationSection("font_images");
                if (fi == null) {
                    continue;
                }
                for (String id : fi.getKeys(false)) {
                    ConfigurationSection g = fi.getConfigurationSection(id);
                    if (g != null && g.isString("path")) {
                        files.put(e.getKey() + ":" + id, new Object[] {g, f});
                    }
                }
            }
        }
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map.Entry<String, String> e : reg.entrySet()) {
            String id = e.getKey(), shortId = id.substring(id.indexOf(':') + 1);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id);
            m.put("char", e.getValue());
            Object[] src = files.get(id);
            if (src != null) {
                ConfigurationSection g = (ConfigurationSection) src[0];
                m.put("texture", ItemsPackSupport.key(g.getString("path"), id.substring(0, Math.max(0, id.indexOf(':')))));
                m.put("height", g.getInt("scale_ratio", g.getInt("height", 0)));
                m.put("permission", g.getString("permission"));
                m.put("file", ItemsPackSupport.rel(folder(), (File) src[1]));
            }
            m.put("codes", List.of(":" + shortId + ":", "%img_" + shortId + "%"));
            out.add(m);
        }
        return out;
    }
}
