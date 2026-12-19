package fr.nyxstudio.nyxcore.integrations;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import fr.nyxstudio.nyxcore.integrations.pages.CitizensPage;
import fr.nyxstudio.nyxcore.integrations.pages.CoreProtectPage;
import fr.nyxstudio.nyxcore.integrations.pages.DecentHologramsPage;
import fr.nyxstudio.nyxcore.integrations.pages.EssentialsPage;
import fr.nyxstudio.nyxcore.integrations.pages.ItemsAdderPage;
import fr.nyxstudio.nyxcore.integrations.pages.LuckPermsPage;
import fr.nyxstudio.nyxcore.integrations.pages.ModelEnginePage;
import fr.nyxstudio.nyxcore.integrations.pages.MultiversePage;
import fr.nyxstudio.nyxcore.integrations.pages.MythicMobsPage;
import fr.nyxstudio.nyxcore.integrations.pages.NexoPage;
import fr.nyxstudio.nyxcore.integrations.pages.MMOItemsPage;
import fr.nyxstudio.nyxcore.integrations.pages.OraxenPage;
import fr.nyxstudio.nyxcore.integrations.pages.PlaceholderApiPage;
import fr.nyxstudio.nyxcore.integrations.pages.ShopkeepersPage;
import fr.nyxstudio.nyxcore.integrations.pages.VaultPage;
import fr.nyxstudio.nyxcore.integrations.pages.WorldEditPage;
import fr.nyxstudio.nyxcore.integrations.pages.WorldGuardPage;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.OfflinePlayer;
import org.bukkit.World;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;

/**
 * Intégrations (1.1) : ce que NyxCore fait avec des plugins déjà installés (économie Vault, Essentials, LuckPerms,
 * WorldGuard, MythicMobs, Oraxen). Aucun n'est obligatoire ({@code softdepend}) : chaque pont vit dans sa propre classe et
 * n'est créé que si son plugin est actif, donc un serveur sans ce plugin ne charge jamais ses classes. Tout se lit et
 * s'écrit sur le fil principal (l'API passe par {@code NyxCore.sync}).
 */
public final class Integrations {

    /** Économie Vault (EssentialsX, CMI, …). Les erreurs sont des codes courts, traduits par le panneau. */
    public interface Money {
        String provider();
        double balance(OfflinePlayer p);
        String format(double amount);
        String deposit(OfflinePlayer p, double amount);
        String withdraw(OfflinePlayer p, double amount);
    }

    /** Essentials : warps, homes et surnom. */
    public interface Ess {
        List<Map<String, Object>> warps();
        String warp(Player p, String name);
        Map<String, Object> player(Player p);
    }

    /** LuckPerms : groupes (poids : on ne touche qu'aux groupes plus faibles que les siens). */
    public interface Groups {
        List<Map<String, Object>> groups();
        Map<String, Object> player(Player p);
        /** Poids du plus fort groupe de ce joueur (Integer.MAX_VALUE pour la console). */
        int weight(UUID who);
        int groupWeight(String group);
        String add(Player p, String group, long seconds);
        String remove(Player p, String group);
        /** Ce que LuckPerms dit de ces permissions, joueur en ligne ou non ({@code op} : il est opérateur ; absentes : il ne dit rien). Hors du fil principal. */
        Map<String, Boolean> permissions(UUID who, boolean op, List<String> nodes);
    }

    /** WorldGuard : régions par monde, quelques réglages. */
    public interface Regions {
        List<Map<String, Object>> worlds();
        List<Map<String, Object>> regions(World w);
        String flag(World w, String id, String flag, String value);
    }

    /** Objets custom donnés depuis la fenêtre « Give » ou vendus par un marchand ({@code mythic:<id>}, {@code oraxen:<id>}, {@code mmoitems:<TYPE.ID>}). */
    public interface Items {
        String id();
        List<Map<String, Object>> list();
        ItemStack create(String item, int amount);
        /** L'identifiant de cet objet s'il vient de ce plugin, sinon null. */
        default String identify(ItemStack it) {
            return null;
        }
    }

    /** Mobs MythicMobs. */
    public interface Mobs {
        List<Map<String, Object>> mobs();
        String spawn(Location at, String mob, int count);
        /** Un monstre (disparaît aussitôt en paisible ou avec spawn-monsters=false) ; dans le doute, oui. */
        boolean hostile(String mob);
    }

    private final Logger log;
    private boolean vault;
    private Ess ess;
    private Groups groups;
    private Regions regions;
    private Mobs mobs;
    private final List<Items> items = new ArrayList<>();
    private final ItemRefs refs = new ItemRefs(this);
    /** Pages de gestion (1.3), par identifiant du panneau ({@code worldguard}, {@code luckperms}…), dans l'ordre de la page Intégrations. */
    private final Map<String, Page> pages = new LinkedHashMap<>();

    public Integrations(Logger log) {
        this.log = log;
    }

    /** À l'activation (les plugins en softdepend sont déjà actifs) : un pont par plugin trouvé. */
    public void init() {
        vault = enabled("Vault");
        if (enabled("Essentials")) {
            ess = make("Essentials", EssentialsBridge::new);
        }
        if (enabled("LuckPerms")) {
            groups = make("LuckPerms", LuckPermsBridge::new);
        }
        if (enabled("WorldGuard") && enabled("WorldEdit")) {
            regions = make("WorldGuard", WorldGuardBridge::new);
        }
        if (enabled("MythicMobs")) {
            MythicBridge m = make("MythicMobs", MythicBridge::new);
            if (m != null) {
                mobs = m;
                items.add(m);
            }
        }
        if (enabled("Oraxen")) {
            Items o = make("Oraxen", OraxenBridge::new);
            if (o != null) {
                items.add(o);
            }
        }
        MMOItemsBridge mmo = enabled("MMOItems") ? make("MMOItems", () -> new MMOItemsBridge()) : null;
        if (mmo != null) {
            items.add(mmo);
        }
        // pages de gestion (1.3) : une par plugin installé ; chaque classe ne se charge que si son plugin est là. Des lambdas,
        // pas des références « XPage::new » : une référence charge la classe dès son évaluation, plugin absent compris
        // (NoClassDefFoundError IUser sur un serveur sans EssentialsX, vu le 2026-11-07)
        page("mythicmobs", "MythicMobs", () -> new MythicMobsPage());
        page("oraxen", "Oraxen", () -> new OraxenPage());
        if (enabled("WorldEdit") || enabled("FastAsyncWorldEdit")) {
            page("worldguard", "WorldGuard", () -> new WorldGuardPage());
        }
        page("essentials", "Essentials", () -> new EssentialsPage());
        page("vault", "Vault", () -> new VaultPage());
        page("luckperms", "LuckPerms", () -> new LuckPermsPage());
        page("modelengine", "ModelEngine", () -> new ModelEnginePage());
        page("citizens", "Citizens", () -> new CitizensPage());
        page("nexo", "Nexo", () -> new NexoPage());
        page("itemsadder", "ItemsAdder", () -> new ItemsAdderPage());
        page("worldedit", enabled("FastAsyncWorldEdit") ? "FastAsyncWorldEdit" : "WorldEdit", () -> new WorldEditPage());
        page("coreprotect", "CoreProtect", () -> new CoreProtectPage());
        page("multiverse", "Multiverse-Core", () -> new MultiversePage());
        page("placeholderapi", "PlaceholderAPI", () -> new PlaceholderApiPage());
        page("decentholograms", "DecentHolograms", () -> new DecentHologramsPage());
        page("shopkeepers", "Shopkeepers", () -> new ShopkeepersPage(refs));
        if (mmo != null) {
            page("mmoitems", "MMOItems", () -> new MMOItemsPage(refs, mmo));
        }
        List<String> found = new ArrayList<>();
        if (vault) found.add("Vault");
        if (ess != null) found.add("Essentials");
        if (groups != null) found.add("LuckPerms");
        if (regions != null) found.add("WorldGuard");
        items.forEach(i -> found.add(switch (i.id()) {
            case "mythic" -> "MythicMobs";
            case "mmoitems" -> "MMOItems";
            default -> "Oraxen";
        }));
        if (!found.isEmpty()) {
            log.info("Integrations: " + String.join(", ", found));
        }
        if (!pages.isEmpty()) {
            log.info("Integration pages: " + String.join(", ", pages.keySet()));
        }
    }

    private void page(String id, String plugin, java.util.function.Supplier<Page> s) {
        if (enabled(plugin)) {
            Page p = make(plugin, s);
            if (p != null) {
                pages.put(id, p);
            }
        }
    }

    /** La page de gestion d'une intégration ({@code worldguard}…), ou null si son plugin n'est pas là. */
    public Page page(String id) {
        return pages.get(id);
    }

    private static boolean enabled(String name) {
        return Bukkit.getPluginManager().isPluginEnabled(name);
    }

    private <T> T make(String name, java.util.function.Supplier<T> s) {
        try {
            return s.get();
        } catch (Throwable t) { // version du plugin trop ancienne ou trop récente : NyxCore marche sans cette intégration
            log.log(Level.WARNING, "Integration with " + name + " is off (unsupported version): " + t, t instanceof LinkageError ? null : t);
            return null;
        }
    }

    /** Économie Vault, ou null (Vault absent, ou aucun plugin d'économie inscrit). */
    public Money money() {
        return vault && VaultMoney.ready() ? VaultMoney.INSTANCE : null;
    }

    public Ess essentials() {
        return ess;
    }

    public Groups groups() {
        return groups;
    }

    public Regions regions() {
        return regions;
    }

    public Mobs mobs() {
        return mobs;
    }

    /** Fournisseur d'objets custom pour {@code mythic:…} ou {@code oraxen:…}, ou null. */
    public Items items(String prefix) {
        return items.stream().filter(i -> i.id().equals(prefix)).findFirst().orElse(null);
    }

    public List<Items> itemSources() {
        return items;
    }

    /** Objets du jeu et des plugins branchés, dans un sens et dans l'autre (voir {@link ItemRefs}). */
    public ItemRefs refs() {
        return refs;
    }

    /** Ce que le panneau peut afficher (page Intégrations, fiche joueur, fenêtre « Give »). */
    public Map<String, Object> status() {
        Map<String, Object> out = new LinkedHashMap<>();
        Money m = money();
        out.put("money", m == null ? null : m.provider());
        out.put("essentials", ess != null);
        out.put("groups", groups != null);
        out.put("regions", regions != null);
        out.put("mobs", mobs != null);
        out.put("items", items.stream().map(Items::id).toList());
        out.put("pages", List.copyOf(pages.keySet()));
        return out;
    }

    /** Ce que les intégrations savent d'un joueur en ligne (argent, groupes, homes, surnom). */
    public Map<String, Object> player(Player p) {
        Map<String, Object> out = new LinkedHashMap<>();
        Money m = money();
        if (m != null) {
            safe("Vault", () -> {
                double b = m.balance(p);
                out.put("money", Map.of("balance", b, "text", m.format(b)));
            });
        }
        if (groups != null) {
            safe("LuckPerms", () -> out.put("groups", groups.player(p)));
        }
        if (ess != null) {
            safe("Essentials", () -> out.put("essentials", ess.player(p)));
        }
        return out;
    }

    private void safe(String name, Runnable r) {
        try {
            r.run();
        } catch (RuntimeException | LinkageError e) {
            log.log(Level.FINE, name + " integration failed", e);
        }
    }

    /** Couleurs et balises retirées d'un nom venant d'un plugin (codes &amp; et §, MiniMessage). */
    static String plain(String s) {
        if (s == null) {
            return null;
        }
        return s.replaceAll("<[^<>]{1,80}>", "").replaceAll("(?i)[&§](#[0-9a-f]{6}|[0-9a-fk-orx])", "").strip();
    }
}
