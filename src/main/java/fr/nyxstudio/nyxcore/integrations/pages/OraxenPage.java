package fr.nyxstudio.nyxcore.integrations.pages;

import io.th0rgal.oraxen.OraxenPlugin;
import io.th0rgal.oraxen.api.OraxenBlocks;
import io.th0rgal.oraxen.api.OraxenFurniture;
import io.th0rgal.oraxen.api.OraxenItems;
import io.th0rgal.oraxen.api.OraxenPack;
import io.th0rgal.oraxen.items.ItemBuilder;
import io.th0rgal.oraxen.items.OraxenMeta;
import io.th0rgal.oraxen.pack.upload.UploadManager;
import java.io.File;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.bukkit.Material;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.configuration.file.YamlConfiguration;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;

/**
 * Page Oraxen (1.3) : les objets, blocs et meubles avec la vraie texture du pack, leur fiche (nom en couleurs, lore,
 * modèle, mécaniques, fichier), donner, renommer, créer, supprimer ; le pack de ressources (régénérer, recharger,
 * renvoyer) et les glyphes. Routes et règles : {@link ItemsPackSupport}.
 * <p>
 * API d'Oraxen : {@code OraxenItems.getMap()} (fichier → objets), {@code OraxenMeta} (calques, modèle, CustomModelData),
 * {@code OraxenBlocks} / {@code OraxenFurniture} (sorte), {@code OraxenPack.getPack()} (le zip),
 * {@code UploadManager.getSender().sendPack} (renvoi). Rechargements : {@code oraxen reload items|pack|all}.
 */
public final class OraxenPage extends ItemsPackSupport.Base {

    @Override
    protected String plugin() {
        return "Oraxen";
    }

    @Override
    protected List<ItemsPackSupport.Raw> raw() {
        List<ItemsPackSupport.Raw> out = new ArrayList<>();
        for (Map.Entry<File, Map<String, ItemBuilder>> e : OraxenItems.getMap().entrySet()) {
            for (Map.Entry<String, ItemBuilder> it : e.getValue().entrySet()) {
                String id = it.getKey();
                ItemBuilder b = it.getValue();
                OraxenMeta m = b.hasOraxenMeta() ? b.getOraxenMeta() : null;
                List<String> tex = new ArrayList<>();
                String model = null;
                Integer cmd = null;
                if (m != null) {
                    cmd = m.getCustomModelData();
                    if (m.hasLayers()) {
                        m.getLayers().forEach(l -> tex.add(ItemsPackSupport.key(l, "minecraft")));
                    }
                    String mn = m.hasGuiModel() ? m.getGuiModel() : m.getModelName();
                    model = ItemsPackSupport.key(mn, "minecraft");
                }
                String kind = OraxenFurniture.isFurniture(id) ? "furniture" : OraxenBlocks.isOraxenBlock(id) ? "block" : "item";
                String name = b.hasItemName() ? b.getItemName() : b.getDisplayName();
                out.add(new ItemsPackSupport.Raw(id, id, e.getKey(), b.getType() == null ? "paper" : b.getType().getKey().getKey(), cmd, model, tex,
                        b.hasItemModel() ? b.getItemModel().toString() : null, kind, name, b.hasLores() ? b.getLore() : List.of()));
            }
        }
        return out;
    }

    @Override
    protected ItemStack stack(String id) {
        return OraxenItems.exists(id) ? OraxenItems.getItemById(id).build() : null;
    }

    @Override
    protected boolean exists(String id) {
        return OraxenItems.exists(id);
    }

    @Override
    protected void sources(ItemsPackSupport.Index idx) {
        File pack = new File(folder(), "pack");
        idx.flat(pack, "minecraft"); // pack/textures et pack/models : espace minecraft dans le pack final
        idx.assets(new File(pack, "assets"));
        idx.zip(packZip()); // le pack généré : ce qu'Oraxen y ajoute lui-même (modèles générés, défauts)
    }

    @Override
    protected File packZip() {
        File f = OraxenPack.getPack();
        return f != null ? f : new File(folder(), "pack/pack.zip");
    }

    @Override
    protected Map<String, Object> host() {
        File settings = new File(folder(), "settings.yml");
        Map<String, Object> m = new LinkedHashMap<>();
        boolean on = "true".equalsIgnoreCase(ItemsPackSupport.setting(settings, "Pack.upload.enabled", "false"));
        m.put("enabled", on);
        m.put("type", on ? ItemsPackSupport.setting(settings, "Pack.upload.type", "polymath") : "none");
        String url = null;
        try {
            url = OraxenPlugin.get().getPackURL();
        } catch (RuntimeException ignored) {
            // pas encore envoyé
        }
        m.put("url", url);
        return m;
    }

    @Override
    protected boolean canSend() {
        UploadManager u = OraxenPlugin.get().getUploadManager();
        return u != null && u.getSender() != null;
    }

    @Override
    protected void send(Player p) {
        OraxenPlugin.get().getUploadManager().getSender().sendPack(p);
    }

    @Override
    protected String cmdRegen() {
        return "oraxen reload pack";
    }

    @Override
    protected String cmdReloadAll() {
        return "oraxen reload all";
    }

    @Override
    protected String cmdReloadItems() {
        return "oraxen reload items";
    }

    @Override
    protected String nameKey(ConfigurationSection s) {
        return ItemsPackSupport.keyOf(s, "itemname", "displayname");
    }

    @Override
    protected ConfigurationSection mechanics(ConfigurationSection s) {
        return ItemsPackSupport.child(s, "mechanics");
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
            ConfigurationSection p = s.createSection("pack"); // clés en minuscules depuis la migration des configs d'Oraxen (1.2xx)
            p.set("generate_model", true);
            p.set("parent_model", "item/generated");
            // pack/textures/<chemin> : « chemin » ; autre espace : « espace:chemin »
            p.set("textures", List.of(textureKey.startsWith("minecraft:") ? textureKey.substring(10) : textureKey));
        }
    }

    /** L'Atelier (assistant de création rapide) : le format de ce plugin, {@link ItemsWizard.OraxenFormat}. */
    @Override
    protected ItemsWizard.Format wizard() {
        return new ItemsWizard.OraxenFormat(this);
    }

    @Override
    protected List<Map<String, Object>> glyphsRaw() {
        return ItemsPackSupport.glyphYaml(folder(), new File(folder(), "glyphs"), "minecraft", "<glyph:{id}>");
    }
}
