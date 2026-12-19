package fr.nyxstudio.nyxcore.integrations.pages;

import com.nexomc.nexo.NexoPlugin;
import com.nexomc.nexo.api.NexoBlocks;
import com.nexomc.nexo.api.NexoFurniture;
import com.nexomc.nexo.api.NexoItems;
import com.nexomc.nexo.items.ItemBuilder;
import com.nexomc.nexo.items.NexoMeta;
import com.nexomc.nexo.pack.server.NexoPackServer;
import java.io.File;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import net.kyori.adventure.key.Key;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.minimessage.MiniMessage;
import org.bukkit.Material;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.configuration.file.YamlConfiguration;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;

/**
 * Page Nexo (1.3) : comme Oraxen (même socle, {@link ItemsPackSupport}) avec l'API de Nexo : {@code NexoItems.itemMap()},
 * {@code NexoMeta} (modèle, calques, CustomModelData), {@code NexoBlocks} / {@code NexoFurniture}, le serveur de pack
 * ({@code NexoPlugin.packServer()} : adresse, renvoi). Textures : {@code pack/assets} et les packs externes
 * ({@code pack/external_packs}, dont le pack par défaut de Nexo). Rechargements : {@code nexo reload items|pack|all}
 * (un type inconnu, comme « all », recharge tout : vérifié dans ReloadCommandKt).
 */
public final class NexoPage extends ItemsPackSupport.Base {

    @Override
    protected String plugin() {
        return "Nexo";
    }

    private static String mini(Component c) {
        return c == null ? null : MiniMessage.miniMessage().serialize(c);
    }

    private static String k(Key k) {
        return k == null ? null : k.asString();
    }

    /**
     * Les calques de textures d'un objet ({@code NexoMeta.getTextureLayers()}). Leurs éléments sont des
     * {@code team.unnamed.creative.model.ModelTexture} : cette bibliothèque peut être chargée deux fois sur le serveur
     * (Nexo, et un autre plugin qui l'a en bibliothèque), NyxCore résoudrait alors la mauvaise copie
     * (ClassCastException vue sur le serveur de test le 2026-11-06). Aucun type de {@code creative} n'est donc nommé
     * ici : la liste est lue en {@code Object} et la clé de chaque calque par réflexion.
     */
    private static List<String> layers(NexoMeta m) {
        List<String> out = new ArrayList<>();
        try {
            Object list = NexoMeta.class.getMethod("getTextureLayers").invoke(m);
            if (list instanceof Iterable<?> it) {
                for (Object t : it) {
                    Object key = t == null ? null : t.getClass().getMethod("key").invoke(t);
                    if (key instanceof Key k) {
                        out.add(k.asString());
                    } else if (key != null) {
                        out.add(String.valueOf(key));
                    }
                }
            }
        } catch (ReflectiveOperationException | RuntimeException ignored) {
            // autre version de Nexo : l'icône viendra du modèle
        }
        return out;
    }

    @Override
    protected List<ItemsPackSupport.Raw> raw() {
        List<ItemsPackSupport.Raw> out = new ArrayList<>();
        for (Map.Entry<File, Map<String, ItemBuilder>> e : NexoItems.itemMap().entrySet()) {
            for (Map.Entry<String, ItemBuilder> it : e.getValue().entrySet()) {
                String id = it.getKey();
                ItemBuilder b = it.getValue();
                NexoMeta m = b.hasNexoMeta() ? b.getNexoMeta() : null;
                List<String> tex = new ArrayList<>();
                String model = null;
                Integer cmd = null;
                if (m != null) {
                    cmd = m.getCustomModelData();
                    model = k(m.getModel());
                    tex.addAll(layers(m));
                }
                String kind = NexoFurniture.isFurniture(id) ? "furniture" : NexoBlocks.isCustomBlock(id) ? "block" : "item";
                Component nm = b.getItemName() != null ? b.getItemName() : b.getCustomName();
                List<String> lore = new ArrayList<>();
                if (b.getLore() != null) {
                    b.getLore().forEach(l -> lore.add(mini(l)));
                }
                out.add(new ItemsPackSupport.Raw(id, id, e.getKey(), b.getType() == null ? "paper" : b.getType().getKey().getKey(), cmd, model, tex,
                        k(b.getItemModel()), kind, mini(nm), lore));
            }
        }
        return out;
    }

    @Override
    protected ItemStack stack(String id) {
        ItemBuilder b = NexoItems.itemFromId(id);
        return b == null ? null : b.build();
    }

    @Override
    protected boolean exists(String id) {
        return NexoItems.exists(id);
    }

    @Override
    protected void sources(ItemsPackSupport.Index idx) {
        File pack = new File(folder(), "pack");
        idx.assets(new File(pack, "assets"));
        File[] ext = new File(pack, "external_packs").listFiles();
        if (ext != null) {
            java.util.Arrays.sort(ext);
            for (File f : ext) {
                if (f.isDirectory()) {
                    idx.assets(new File(f, "assets"));
                } else if (f.getName().endsWith(".zip")) {
                    idx.zip(f);
                }
            }
        }
    }

    @Override
    protected File packZip() {
        String out = ItemsPackSupport.setting(new File(folder(), "settings.yml"), "Pack.generation.output_path", "plugins/Nexo/pack/pack.zip");
        String p = out.replace('\\', '/');
        int i = p.indexOf("plugins/Nexo/");
        File f = i >= 0 ? new File(folder(), p.substring(i + 13)) : new File(folder(), "pack/pack.zip");
        return ItemsPackSupport.inside(folder(), f) ? f : new File(folder(), "pack/pack.zip");
    }

    @Override
    protected Map<String, Object> host() {
        File settings = new File(folder(), "settings.yml");
        Map<String, Object> m = new LinkedHashMap<>();
        String type = ItemsPackSupport.setting(settings, "Pack.server.type", "NONE");
        m.put("type", type.toLowerCase());
        m.put("enabled", !type.equalsIgnoreCase("NONE"));
        String url = null;
        try {
            NexoPackServer s = NexoPlugin.instance().packServer();
            url = s == null ? null : s.packUrl();
        } catch (RuntimeException ignored) {
            // serveur de pack pas encore prêt
        }
        m.put("url", url == null || url.isBlank() ? null : url);
        return m;
    }

    @Override
    protected boolean canSend() {
        try {
            return NexoPlugin.instance().packServer() != null
                    && !"NONE".equalsIgnoreCase(ItemsPackSupport.setting(new File(folder(), "settings.yml"), "Pack.server.type", "NONE"));
        } catch (RuntimeException e) {
            return false;
        }
    }

    @Override
    protected void send(Player p) {
        NexoPlugin.instance().packServer().sendPack(p);
    }

    @Override
    protected String cmdRegen() {
        return "nexo reload pack";
    }

    @Override
    protected String cmdReloadAll() {
        return "nexo reload all";
    }

    @Override
    protected String cmdReloadItems() {
        return "nexo reload items";
    }

    @Override
    protected String nameKey(ConfigurationSection s) {
        return ItemsPackSupport.keyOf(s, "itemname", "customname", "displayname");
    }

    @Override
    protected ConfigurationSection mechanics(ConfigurationSection s) {
        return ItemsPackSupport.child(s, "Mechanics");
    }

    @Override
    protected String[] createTarget(String id, String textureKey) {
        return new String[] {"items/nyxcore.yml", id, id};
    }

    @Override
    protected void write(YamlConfiguration y, String section, Material mat, String name, List<String> lore, String textureKey) {
        ConfigurationSection s = y.createSection(section);
        s.set("itemname", name);
        s.set("material", mat.name());
        if (!lore.isEmpty()) {
            s.set("lore", lore);
        }
        if (textureKey != null) {
            ConfigurationSection p = s.createSection("Pack");
            p.set("parent_model", "item/generated");
            p.set("textures", List.of(textureKey));
        }
    }

    /** L'Atelier (assistant de création rapide) : le format de ce plugin, {@link ItemsWizard.NexoFormat}. */
    @Override
    protected ItemsWizard.Format wizard() {
        return new ItemsWizard.NexoFormat(this);
    }

    @Override
    protected List<Map<String, Object>> glyphsRaw() {
        return ItemsPackSupport.glyphYaml(folder(), new File(folder(), "glyphs"), "minecraft", "<glyph:{id}>");
    }
}
