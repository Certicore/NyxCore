package fr.nyxstudio.nyxcore.integrations.pages;

import fr.nyxstudio.nyxcore.integrations.Page;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.event.ClickEvent;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import net.luckperms.api.LuckPerms;
import net.luckperms.api.LuckPermsProvider;
import net.luckperms.api.cacheddata.Result;
import net.luckperms.api.context.ImmutableContextSet;
import net.luckperms.api.messaging.MessagingService;
import net.luckperms.api.model.PermissionHolder;
import net.luckperms.api.model.data.DataMutateResult;
import net.luckperms.api.model.data.TemporaryNodeMergeStrategy;
import net.luckperms.api.model.group.Group;
import net.luckperms.api.model.user.User;
import net.luckperms.api.node.Node;
import net.luckperms.api.node.NodeType;
import net.luckperms.api.node.matcher.NodeMatcher;
import net.luckperms.api.node.metadata.types.InheritanceOriginMetadata;
import net.luckperms.api.node.types.ChatMetaNode;
import net.luckperms.api.node.types.DisplayNameNode;
import net.luckperms.api.node.types.InheritanceNode;
import net.luckperms.api.node.types.MetaNode;
import net.luckperms.api.node.types.PermissionNode;
import net.luckperms.api.node.types.PrefixNode;
import net.luckperms.api.node.types.SuffixNode;
import net.luckperms.api.node.types.WeightNode;
import net.luckperms.api.query.OptionKey;
import net.luckperms.api.query.QueryOptions;
import net.luckperms.api.track.DemotionResult;
import net.luckperms.api.track.PromotionResult;
import net.luckperms.api.track.Track;
import net.luckperms.api.util.Tristate;
import org.bukkit.Bukkit;
import org.bukkit.World;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * Page LuckPerms : groupes (poids, préfixe, suffixe, nom affiché, parents, permissions, méta, arbre d'héritage), joueurs
 * (groupes pour de bon ou temporaires, permissions propres, vérification d'une permission) et pistes (promouvoir,
 * rétrograder).
 * <p>
 * Sécurité (la règle du pont {@code LuckPermsBridge}, appliquée partout) : une session ne touche qu'aux groupes plus
 * faibles que son plus fort groupe ; la console et les sessions {@code full()} peuvent tout. Poser ou retirer une
 * permission, une méta libre, créer ou supprimer un groupe et l'éditeur web : {@code full()} seulement (sinon un membre de
 * l'équipe se donnerait {@code *} par un groupe dont il fait partie). Ajouter un parent à un groupe : le parent doit lui
 * aussi être plus faible (un groupe faible qui hériterait d'un groupe fort serait une montée en droits).
 * <p>
 * L'API de LuckPerms est sûre hors du fil principal : toutes les routes tournent sur le fil du serveur web
 * ({@link #async}), attendent les {@code CompletableFuture} de LuckPerms (5 s au plus) et ne touchent jamais à Bukkit, sauf
 * par {@link #sync} (liste des mondes, commandes de l'éditeur web).
 * <pre>
 * GET  overview                          groupes (par poids, modifiables ou non), pistes, mondes, nombre de joueurs
 * GET  group/&lt;groupe&gt;                    fiche : nœuds (valeur, contexte, fin), parents, héritiers, membres
 * GET  user/&lt;pseudo&gt;                     fiche d'un joueur (en ligne ou hors ligne) : groupes, permissions, pistes
 * GET  user/&lt;pseudo&gt;/check?perm=&amp;world=   la permission est-elle accordée, et par quoi
 * POST group/create          {name, weight, display, prefix}                 full
 * POST group/&lt;g&gt;/delete                                                     full
 * POST group/&lt;g&gt;/node        {op: add|remove, key, value, server, world, seconds}  full
 * POST group/&lt;g&gt;/metakey     {op: set|unset, key, value}                    full
 * POST group/&lt;g&gt;/parent      {op, group, server, world, seconds}            poids (les deux groupes)
 * POST group/&lt;g&gt;/meta        {weight, prefix, priority, suffix, display}    poids (et nouveau poids &lt; le sien)
 * POST user/&lt;p&gt;/group        {op, group, server, world, seconds}            poids
 * POST user/&lt;p&gt;/node         {op, key, value, server, world, seconds}       full
 * POST track/&lt;t&gt;/promote     {player}  /  track/&lt;t&gt;/demote {player}        poids (groupe quitté et groupe atteint)
 * POST editor                                                              full : lien de l'éditeur web
 * POST editor/apply          {code}                                        full : lp applyedits &lt;code&gt;
 * </pre>
 */
public final class LuckPermsPage implements Page {

    private static final Pattern GROUP = Pattern.compile("[a-z0-9_\\-]{1,36}");
    private static final Pattern META_KEY = Pattern.compile("[A-Za-z0-9_.\\-]{1,64}");
    private static final Pattern CODE = Pattern.compile("[A-Za-z0-9]{4,32}");
    private static final Pattern URL = Pattern.compile("https://[^\\s\"'<>]+");
    private static final long WAIT = 5;
    private static final long MEMBERS_TTL = 60_000;
    /** Option des requêtes de LuckPerms pour un joueur opérateur (BukkitContextManager.OP_OPTION). */
    private static final OptionKey<Boolean> OP = OptionKey.of("op", Boolean.class);

    private final LuckPerms lp = LuckPermsProvider.get();
    /** Membres par groupe (recherche dans tout le stockage de LuckPerms : gardée une minute). */
    private volatile Map<String, Integer> members;
    private volatile int users = -1;
    private volatile long membersAt;

    @Override
    public boolean async(Call c) {
        return true; // LuckPerms : stockage (joueurs hors ligne), CompletableFuture ; Bukkit seulement par sync()
    }

    @Override
    public Object handle(Call c) {
        int mine = mine(c);
        if (!c.post()) {
            if (c.is("overview")) {
                return overview(c, mine);
            }
            if (c.is("group", "*")) {
                return groupDetail(group(c.at(1)), mine, c.full());
            }
            if (c.is("user", "*")) {
                return userDetail(user(c.at(1)), mine, c.full());
            }
            if (c.is("user", "*", "check")) {
                return check(user(c.at(1)), c.q("perm", ""), c.q("world", ""));
            }
            throw new Fail(404, "route");
        }
        if (c.is("group", "create")) {
            return create(c, mine);
        }
        if (c.is("editor")) {
            return editor(c);
        }
        if (c.is("editor", "apply")) {
            admin(c);
            String code = c.str("code", "").strip();
            if (!CODE.matcher(code).matches()) {
                throw new Fail("code");
            }
            sync(() -> Page.console("lp applyedits " + code));
            c.audit("applied LuckPerms web editor changes", code);
            return null;
        }
        if (c.path().size() == 3 && c.at(0).equals("group")) {
            Group g = group(c.at(1));
            return switch (c.at(2)) {
                case "delete" -> delete(c, g);
                case "node" -> groupNode(c, g, mine);
                case "metakey" -> metaKey(c, g, mine);
                case "parent" -> parent(c, g, mine);
                case "meta" -> meta(c, g, mine);
                default -> throw new Fail(404, "route");
            };
        }
        if (c.path().size() == 3 && c.at(0).equals("user")) {
            User u = user(c.at(1));
            return switch (c.at(2)) {
                case "group" -> userGroup(c, u, mine);
                case "node" -> userNode(c, u, mine);
                default -> throw new Fail(404, "route");
            };
        }
        if (c.path().size() == 3 && c.at(0).equals("track")) {
            Track t = lp.getTrackManager().getTrack(Page.id(c.at(1)).toLowerCase(Locale.ROOT));
            if (t == null) {
                throw new Fail("track");
            }
            return switch (c.at(2)) {
                case "promote" -> move(c, t, true, mine);
                case "demote" -> move(c, t, false, mine);
                default -> throw new Fail(404, "route");
            };
        }
        throw new Fail(404, "route");
    }

    /* ---------- droits ---------- */

    /** Poids du plus fort groupe de la session (comme LuckPermsBridge) ; tout pour la console et les sessions full. */
    private int mine(Call c) {
        if (c.full() || c.uuid() == null) {
            return Integer.MAX_VALUE;
        }
        User u = lp.getUserManager().getUser(c.uuid());
        if (u == null) { // panneau ouvert depuis un navigateur, joueur pas en jeu
            try {
                u = lp.getUserManager().loadUser(c.uuid()).get(3, TimeUnit.SECONDS);
            } catch (Exception e) {
                return 0;
            }
        }
        return u.getInheritedGroups(u.getQueryOptions()).stream().mapToInt(LuckPermsPage::weight).max().orElse(0);
    }

    private static int weight(Group g) {
        return g.getWeight().orElse(0);
    }

    private static boolean editable(Group g, int mine) {
        return mine == Integer.MAX_VALUE || weight(g) < mine;
    }

    /** Jamais un groupe aussi fort que les siens : pas de montée en droits depuis le panneau. */
    private static void weaker(int mine, Group... groups) {
        for (Group g : groups) {
            if (g != null && !editable(g, mine)) {
                throw new Fail(403, "weight");
            }
        }
    }

    private static void admin(Call c) {
        if (!c.full()) {
            throw new Fail(403, "admin");
        }
    }

    /* ---------- lecture ---------- */

    private Map<String, Object> overview(Call c, int mine) {
        Map<String, Integer> count = members();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("server", lp.getServerName());
        out.put("full", c.full());
        out.put("mine", mine == Integer.MAX_VALUE ? null : mine);
        out.put("users", users < 0 ? null : users);
        List<Map<String, Object>> groups = new ArrayList<>();
        for (Group g : sortedGroups()) {
            groups.add(summary(g, mine, count));
        }
        out.put("groups", groups);
        List<Map<String, Object>> tracks = new ArrayList<>();
        lp.getTrackManager().getLoadedTracks().stream().sorted(Comparator.comparing(Track::getName)).forEach(t -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", t.getName());
            m.put("groups", t.getGroups());
            tracks.add(m);
        });
        out.put("tracks", tracks);
        out.put("worlds", sync(() -> Bukkit.getWorlds().stream().map(World::getName).toList()));
        return out;
    }

    private List<Group> sortedGroups() {
        List<Group> list = new ArrayList<>(lp.getGroupManager().getLoadedGroups());
        list.sort(Comparator.comparingInt(LuckPermsPage::weight).reversed().thenComparing(Group::getName));
        return list;
    }

    private Map<String, Object> summary(Group g, int mine, Map<String, Integer> count) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", g.getName());
        m.put("display", own(g.getNodes(NodeType.DISPLAY_NAME)).map(DisplayNameNode::getDisplayName).orElse(null));
        m.put("weight", weight(g));
        m.put("prefix", chat(g.getNodes(NodeType.PREFIX)));
        m.put("suffix", chat(g.getNodes(NodeType.SUFFIX)));
        List<Map<String, Object>> parents = new ArrayList<>();
        for (InheritanceNode n : g.getNodes(NodeType.INHERITANCE)) {
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("name", n.getGroupName());
            p.put("ctx", contexts(n.getContexts()));
            p.put("expiry", n.hasExpiry() ? n.getExpiry().toEpochMilli() : 0L);
            parents.add(p);
        }
        m.put("parents", parents);
        m.put("perms", g.getNodes(NodeType.PERMISSION).size() + g.getNodes(NodeType.REGEX_PERMISSION).size());
        m.put("nodes", g.getNodes().size());
        m.put("members", count == null ? null : count.getOrDefault(g.getName(), 0));
        m.put("editable", editable(g, mine));
        return m;
    }

    /** Le préfixe (ou suffixe) propre au groupe, sans contexte, de plus haute priorité. */
    private static String chat(Collection<? extends ChatMetaNode<?, ?>> nodes) {
        return nodes.stream().filter(n -> n.getContexts().isEmpty() && !n.hasExpired())
                .max(Comparator.comparingInt(ChatMetaNode::getPriority)).map(ChatMetaNode::getMetaValue).orElse(null);
    }

    private static <N extends Node> Optional<N> own(Collection<N> nodes) {
        return nodes.stream().filter(n -> n.getContexts().isEmpty() && !n.hasExpired()).findFirst();
    }

    /** Nombre de joueurs par groupe : une seule recherche dans le stockage, gardée une minute ; null si trop lent. */
    private Map<String, Integer> members() {
        if (members != null && System.currentTimeMillis() - membersAt < MEMBERS_TTL) {
            return members;
        }
        try {
            Map<UUID, Collection<InheritanceNode>> all = lp.getUserManager().searchAll(NodeMatcher.type(NodeType.INHERITANCE)).get(4, TimeUnit.SECONDS);
            Map<String, Integer> out = new HashMap<>();
            for (Collection<InheritanceNode> col : all.values()) {
                col.stream().map(InheritanceNode::getGroupName).distinct().forEach(n -> out.merge(n, 1, Integer::sum));
            }
            users = all.size();
            members = out;
            membersAt = System.currentTimeMillis();
            return out;
        } catch (Exception e) {
            return members; // la dernière connue, ou null
        }
    }

    private Map<String, Object> groupDetail(Group g, int mine, boolean full) {
        Map<String, Object> m = summary(g, mine, members());
        List<Map<String, Object>> nodes = new ArrayList<>();
        g.getNodes().stream().sorted(NODE_ORDER).limit(3000).forEach(n -> nodes.add(node(n)));
        m.put("list", nodes);
        m.put("inherits", g.getInheritedGroups(QueryOptions.nonContextual()).stream().filter(x -> x != g && !x.getName().equals(g.getName()))
                .sorted(Comparator.comparingInt(LuckPermsPage::weight).reversed()).map(Group::getName).toList());
        m.put("children", lp.getGroupManager().getLoadedGroups().stream()
                .filter(x -> x.getNodes(NodeType.INHERITANCE).stream().anyMatch(n -> n.getGroupName().equalsIgnoreCase(g.getName())))
                .map(Group::getName).sorted().toList());
        // quelques membres (têtes) : recherche exacte du nœud group.<nom>
        List<String> sample = new ArrayList<>();
        try {
            Map<UUID, Collection<InheritanceNode>> found = lp.getUserManager()
                    .searchAll(NodeMatcher.key(InheritanceNode.builder(g.getName()).build())).get(3, TimeUnit.SECONDS);
            m.put("members", found.size());
            List<CompletableFuture<String>> names = found.keySet().stream().limit(24).map(u -> lp.getUserManager().lookupUsername(u)).toList();
            CompletableFuture.allOf(names.toArray(CompletableFuture[]::new)).get(3, TimeUnit.SECONDS);
            names.forEach(f -> {
                String n = f.getNow(null);
                if (n != null) {
                    sample.add(n);
                }
            });
        } catch (Exception ignored) {
            // stockage lent : la fiche s'affiche sans les têtes
        }
        Collections.sort(sample, String.CASE_INSENSITIVE_ORDER);
        m.put("sample", sample);
        m.put("full", full);
        return m;
    }

    private static final Comparator<Node> NODE_ORDER = Comparator.comparingInt((Node n) -> switch (kind(n)) {
        case "group" -> 0;
        case "weight", "display", "prefix", "suffix" -> 1;
        case "meta" -> 2;
        default -> 3;
    }).thenComparing(Node::getKey);

    private static String kind(Node n) {
        if (n instanceof InheritanceNode) {
            return "group";
        }
        if (n instanceof PrefixNode) {
            return "prefix";
        }
        if (n instanceof SuffixNode) {
            return "suffix";
        }
        if (n instanceof MetaNode) {
            return "meta";
        }
        if (n instanceof WeightNode) {
            return "weight";
        }
        if (n instanceof DisplayNameNode) {
            return "display";
        }
        return n instanceof PermissionNode ? "permission" : "regex";
    }

    private static Map<String, Object> node(Node n) {
        Map<String, Object> m = new LinkedHashMap<>();
        String k = kind(n);
        m.put("type", k);
        m.put("key", n.getKey());
        m.put("value", n.getValue());
        m.put("ctx", contexts(n.getContexts()));
        m.put("expiry", n.hasExpiry() ? n.getExpiry().toEpochMilli() : 0L);
        switch (n) {
            case InheritanceNode i -> m.put("group", i.getGroupName());
            case ChatMetaNode<?, ?> cm -> {
                m.put("priority", cm.getPriority());
                m.put("text", cm.getMetaValue());
            }
            case MetaNode mn -> {
                m.put("mkey", mn.getMetaKey());
                m.put("mvalue", mn.getMetaValue());
            }
            case WeightNode w -> m.put("weight", w.getWeight());
            case DisplayNameNode d -> m.put("text", d.getDisplayName());
            default -> { }
        }
        return m;
    }

    private static List<List<String>> contexts(ImmutableContextSet set) {
        List<List<String>> out = new ArrayList<>();
        set.forEach(ctx -> out.add(List.of(ctx.getKey(), ctx.getValue())));
        return out;
    }

    private User user(String name) {
        Page.playerName(name);
        User u = lp.getUserManager().getUser(name); // joueur chargé (en ligne)
        if (u != null) {
            return u;
        }
        UUID id = join(lp.getUserManager().lookupUniqueId(name));
        if (id == null) {
            throw new Fail("unknown"); // jamais venu (LuckPerms ne le connaît pas)
        }
        return join(lp.getUserManager().loadUser(id));
    }

    private Map<String, Object> userDetail(User u, int mine, boolean full) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("uuid", u.getUniqueId().toString());
        m.put("name", u.getUsername());
        m.put("primary", u.getPrimaryGroup());
        var meta = u.getCachedData().getMetaData();
        m.put("prefix", meta.getPrefix());
        m.put("suffix", meta.getSuffix());
        List<Map<String, Object>> groups = new ArrayList<>();
        for (InheritanceNode n : u.getNodes(NodeType.INHERITANCE)) {
            Group g = lp.getGroupManager().getGroup(n.getGroupName());
            Map<String, Object> x = new LinkedHashMap<>();
            x.put("name", n.getGroupName());
            x.put("ctx", contexts(n.getContexts()));
            x.put("expiry", n.hasExpiry() ? n.getExpiry().toEpochMilli() : 0L);
            x.put("weight", g == null ? null : weight(g));
            x.put("editable", g != null && editable(g, mine));
            groups.add(x);
        }
        groups.sort(Comparator.comparingInt((Map<String, Object> x) -> x.get("weight") == null ? -1 : (int) x.get("weight")).reversed());
        m.put("groups", groups);
        m.put("list", u.getNodes().stream().filter(n -> !(n instanceof InheritanceNode)).sorted(NODE_ORDER).limit(2000).map(LuckPermsPage::node).toList());
        m.put("inherits", u.getInheritedGroups(u.getQueryOptions()).stream().sorted(Comparator.comparingInt(LuckPermsPage::weight).reversed())
                .map(Group::getName).toList());
        List<Map<String, Object>> tracks = new ArrayList<>();
        for (Track t : lp.getTrackManager().getLoadedTracks()) {
            List<String> on = onTrack(u, t);
            Map<String, Object> x = new LinkedHashMap<>();
            x.put("name", t.getName());
            x.put("group", on.size() == 1 ? on.get(0) : null);
            x.put("ambiguous", on.size() > 1);
            tracks.add(x);
        }
        m.put("tracks", tracks);
        m.put("full", full);
        return m;
    }

    /** Groupes de la piste que le joueur a pour de bon, sans contexte (ceux que promote/demote déplacent). */
    private static List<String> onTrack(User u, Track t) {
        return u.getNodes(NodeType.INHERITANCE).stream().filter(n -> n.getContexts().isEmpty() && t.containsGroup(n.getGroupName()))
                .map(InheritanceNode::getGroupName).distinct().toList();
    }

    private Map<String, Object> check(User u, String perm, String world) {
        perm = permission(perm);
        QueryOptions qo = u.getQueryOptions();
        if (!world.isBlank()) { // même joueur (opérateur compris), dans un autre monde
            qo = qo.toBuilder().context(ImmutableContextSet.builder().addAll(lp.getContextManager().getStaticContext())
                    .add("world", Page.id(world).toLowerCase(Locale.ROOT)).build()).build();
        }
        Result<Tristate, Node> r = u.getCachedData().getPermissionData(qo).queryPermission(perm);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("perm", perm);
        m.put("result", r.result().name().toLowerCase(Locale.ROOT));
        // opérateur du serveur : LuckPerms lui accorde tout ce qu'aucun nœud ne refuse (OpProcessor, option « op »)
        m.put("op", qo.option(OP).orElse(false));
        Node n = r.node();
        m.put("node", n == null ? null : n.getKey());
        PermissionHolder.Identifier origin = n == null ? null : n.getMetadata(InheritanceOriginMetadata.KEY).map(InheritanceOriginMetadata::getOrigin).orElse(null);
        m.put("from", origin == null ? null : Map.of("type", origin.getType(), "name", origin.getName()));
        return m;
    }

    /* ---------- groupes ---------- */

    private Object create(Call c, int mine) {
        admin(c);
        String name = c.str("name", "").strip().toLowerCase(Locale.ROOT);
        if (!GROUP.matcher(name).matches()) {
            throw new Fail("name");
        }
        if (lp.getGroupManager().getGroup(name) != null) {
            throw new Fail("exists");
        }
        Group g = join(lp.getGroupManager().createAndLoadGroup(name));
        applyMeta(c, g);
        save(g);
        c.audit("created group", name);
        return summary(g, mine, members);
    }

    private Object delete(Call c, Group g) {
        admin(c);
        if (g.getName().equalsIgnoreCase("default")) {
            throw new Fail("default");
        }
        join(lp.getGroupManager().deleteGroup(g));
        push();
        c.audit("deleted group", g.getName());
        return null;
    }

    private Object groupNode(Call c, Group g, int mine) {
        admin(c);
        String key = permission(c.str("key", ""));
        ImmutableContextSet ctx = contexts(c);
        if (c.str("op", "").equals("remove")) {
            if (!clear(g, n -> n.getKey().equalsIgnoreCase(key) && n.getContexts().equals(ctx))) {
                throw new Fail("lacks");
            }
            save(g);
            c.audit("removed permission " + key + where(ctx) + " from", "group " + g.getName());
        } else {
            boolean value = !"false".equals(c.str("value", "true"));
            long secs = seconds(c);
            add(g, Node.builder(key).value(value).context(ctx), secs);
            save(g);
            c.audit("added permission " + key + (value ? "" : " = false") + where(ctx) + duration(secs) + " to", "group " + g.getName());
        }
        return groupDetail(g, mine, c.full());
    }

    private Object metaKey(Call c, Group g, int mine) {
        admin(c);
        String key = c.str("key", "").strip();
        if (!META_KEY.matcher(key).matches()) {
            throw new Fail("name");
        }
        Predicate<Node> same = n -> n instanceof MetaNode mn && mn.getMetaKey().equalsIgnoreCase(key) && n.getContexts().isEmpty();
        if (c.str("op", "").equals("unset")) {
            if (!clear(g, same)) {
                throw new Fail("lacks");
            }
            c.audit("removed meta " + key + " from", "group " + g.getName());
        } else {
            String value = Page.text(c.str("value", ""), 256);
            clear(g, same);
            g.data().add(MetaNode.builder(key, value).build());
            c.audit("set meta " + key + " = " + clip(value) + " on", "group " + g.getName());
        }
        save(g);
        return groupDetail(g, mine, c.full());
    }

    private Object parent(Call c, Group g, int mine) {
        Group p = group(c.str("group", ""));
        weaker(mine, g, p);
        if (p.getName().equals(g.getName())) {
            throw new Fail("self");
        }
        ImmutableContextSet ctx = contexts(c);
        if (c.str("op", "").equals("remove")) {
            if (!clear(g, n -> n instanceof InheritanceNode i && i.getGroupName().equalsIgnoreCase(p.getName()) && n.getContexts().equals(ctx))) {
                throw new Fail("lacks");
            }
            save(g);
            c.audit("removed parent " + p.getName() + where(ctx) + " from", "group " + g.getName());
        } else {
            // une boucle d'héritage : le futur parent hérite déjà (même de loin) de ce groupe
            if (p.getInheritedGroups(QueryOptions.nonContextual()).stream().anyMatch(x -> x.getName().equals(g.getName()))) {
                throw new Fail("circular");
            }
            long secs = seconds(c);
            add(g, InheritanceNode.builder(p).context(ctx), secs);
            save(g);
            c.audit("added parent " + p.getName() + where(ctx) + duration(secs) + " to", "group " + g.getName());
        }
        return groupDetail(g, mine, c.full());
    }

    private Object meta(Call c, Group g, int mine) {
        weaker(mine, g);
        if (!c.str("weight", "").isBlank() && mine != Integer.MAX_VALUE && Page.num(c.str("weight"), -1_000_000, 1_000_000) >= mine) {
            throw new Fail(403, "weight"); // le groupe deviendrait aussi fort que les siens
        }
        List<String> what = applyMeta(c, g);
        if (what.isEmpty()) {
            throw new Fail("nothing");
        }
        save(g);
        c.audit("changed " + String.join(", ", what) + " of", "group " + g.getName());
        return groupDetail(g, mine, c.full());
    }

    /** Poids, préfixe, suffixe, nom affiché : remplace ceux du groupe sans contexte (vide : retiré). */
    private static List<String> applyMeta(Call c, Group g) {
        List<String> what = new ArrayList<>();
        if (!c.str("weight", "").isBlank()) {
            int w = (int) Page.num(c.str("weight"), -1_000_000, 1_000_000);
            g.data().clear(NodeType.WEIGHT::matches);
            g.data().add(WeightNode.builder(w).build());
            what.add("weight");
        }
        int priority = c.body().has("priority") && !c.str("priority", "").isBlank()
                ? (int) Page.num(c.str("priority"), -1_000_000, 1_000_000) : weight(g);
        if (c.body().has("prefix")) {
            String v = Page.text(c.str("prefix", ""), 128);
            g.data().clear(n -> n instanceof PrefixNode && n.getContexts().isEmpty());
            if (!v.isEmpty()) {
                g.data().add(PrefixNode.builder(v, priority).build());
            }
            what.add("prefix");
        }
        if (c.body().has("suffix")) {
            String v = Page.text(c.str("suffix", ""), 128);
            g.data().clear(n -> n instanceof SuffixNode && n.getContexts().isEmpty());
            if (!v.isEmpty()) {
                g.data().add(SuffixNode.builder(v, priority).build());
            }
            what.add("suffix");
        }
        if (c.body().has("display")) {
            String v = Page.text(c.str("display", "").strip(), 64);
            g.data().clear(n -> n instanceof DisplayNameNode && n.getContexts().isEmpty());
            if (!v.isEmpty() && !v.equals(g.getName())) {
                g.data().add(DisplayNameNode.builder(v).build());
            }
            what.add("display name");
        }
        return what;
    }

    /* ---------- joueurs ---------- */

    private Object userGroup(Call c, User u, int mine) {
        Group g = group(c.str("group", ""));
        weaker(mine, g);
        ImmutableContextSet ctx = contexts(c);
        String who = name(u);
        if (c.str("op", "").equals("remove")) {
            if (!clear(u, n -> n instanceof InheritanceNode i && i.getGroupName().equalsIgnoreCase(g.getName()) && n.getContexts().equals(ctx))) {
                throw new Fail("lacks");
            }
            save(u);
            c.audit("removed group " + g.getName() + where(ctx) + " from", who);
        } else {
            long secs = seconds(c);
            add(u, InheritanceNode.builder(g).context(ctx), secs);
            save(u);
            c.audit("added group " + g.getName() + where(ctx) + duration(secs) + " to", who);
        }
        return userDetail(u, mine, c.full());
    }

    private Object userNode(Call c, User u, int mine) {
        admin(c);
        String key = permission(c.str("key", ""));
        ImmutableContextSet ctx = contexts(c);
        String who = name(u);
        if (c.str("op", "").equals("remove")) {
            if (!clear(u, n -> !(n instanceof InheritanceNode) && n.getKey().equalsIgnoreCase(key) && n.getContexts().equals(ctx))) {
                throw new Fail("lacks");
            }
            save(u);
            c.audit("removed permission " + key + where(ctx) + " from", who);
        } else {
            boolean value = !"false".equals(c.str("value", "true"));
            long secs = seconds(c);
            add(u, Node.builder(key).value(value).context(ctx), secs);
            save(u);
            c.audit("added permission " + key + (value ? "" : " = false") + where(ctx) + duration(secs) + " to", who);
        }
        return userDetail(u, mine, c.full());
    }

    /* ---------- pistes ---------- */

    private Object move(Call c, Track t, boolean up, int mine) {
        User u = user(c.str("player", ""));
        List<String> on = onTrack(u, t);
        if (on.size() > 1) {
            throw new Fail("ambiguous");
        }
        Group from = on.isEmpty() ? null : lp.getGroupManager().getGroup(on.get(0));
        Group to;
        if (up) {
            String next = from == null ? (t.getGroups().isEmpty() ? null : t.getGroups().get(0)) : t.getNext(from);
            if (next == null) {
                throw new Fail("end");
            }
            to = lp.getGroupManager().getGroup(next);
        } else {
            if (from == null) {
                throw new Fail("notOnTrack");
            }
            String prev = t.getPrevious(from);
            to = prev == null ? null : lp.getGroupManager().getGroup(prev);
        }
        weaker(mine, from, to);
        String who = name(u);
        if (up) {
            PromotionResult r = t.promote(u, ImmutableContextSet.empty());
            if (!r.wasSuccessful()) {
                throw new Fail(switch (r.getStatus()) {
                    case END_OF_TRACK -> "end";
                    case AMBIGUOUS_CALL -> "ambiguous";
                    case MALFORMED_TRACK -> "malformed";
                    default -> "track";
                });
            }
            save(u);
            c.audit("promoted on track " + t.getName() + " to " + r.getGroupTo().orElse("?"), who);
            return Map.of("from", r.getGroupFrom().orElse(""), "to", r.getGroupTo().orElse(""), "user", userDetail(u, mine, c.full()));
        }
        DemotionResult r = t.demote(u, ImmutableContextSet.empty());
        if (!r.wasSuccessful()) {
            throw new Fail(switch (r.getStatus()) {
                case NOT_ON_TRACK -> "notOnTrack";
                case AMBIGUOUS_CALL -> "ambiguous";
                case MALFORMED_TRACK -> "malformed";
                default -> "track";
            });
        }
        save(u);
        c.audit("demoted on track " + t.getName() + " to " + r.getGroupTo().orElse("nothing"), who);
        return Map.of("from", r.getGroupFrom().orElse(""), "to", r.getGroupTo().orElse(""), "user", userDetail(u, mine, c.full()));
    }

    /* ---------- éditeur web ---------- */

    /**
     * Lien de l'éditeur web : {@code lp editor} lancé par un expéditeur qui renvoie les messages ici (Paper,
     * {@code Bukkit.createCommandSender}) ; LuckPerms envoie le lien quand la session est prête (téléversement chez
     * bytebin, quelques secondes). Full seulement : ce lien donne tout LuckPerms à qui l'ouvre.
     */
    private Object editor(Call c) {
        admin(c);
        List<Component> got = Collections.synchronizedList(new ArrayList<>());
        sync(() -> Bukkit.dispatchCommand(Bukkit.createCommandSender(got::add), "lp editor"));
        long end = System.currentTimeMillis() + 15_000;
        while (System.currentTimeMillis() < end) {
            String url;
            synchronized (got) {
                url = got.stream().map(LuckPermsPage::url).filter(u -> u != null).findFirst().orElse(null);
            }
            if (url != null) {
                c.audit("opened the LuckPerms web editor", "");
                return Map.of("url", url);
            }
            try {
                Thread.sleep(150);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            }
        }
        throw new Fail(504, "editor");
    }

    /** Adresse d'un message : son lien cliquable, sinon la première adresse https du texte. */
    private static String url(Component comp) {
        ClickEvent ce = comp.clickEvent();
        if (ce != null && ce.action() == ClickEvent.Action.OPEN_URL && ce.value().startsWith("https://")) {
            return ce.value();
        }
        for (Component child : comp.children()) {
            String u = url(child);
            if (u != null) {
                return u;
            }
        }
        Matcher m = URL.matcher(PlainTextComponentSerializer.plainText().serialize(comp));
        return m.find() ? m.group() : null;
    }

    /* ---------- outils ---------- */

    private Group group(String name) {
        Group g = name == null || name.isBlank() ? null : lp.getGroupManager().getGroup(Page.id(name.strip()).toLowerCase(Locale.ROOT));
        if (g == null) {
            throw new Fail("group");
        }
        return g;
    }

    /** Une permission : pas d'espace, 200 caractères au plus. */
    private static String permission(String key) {
        key = key == null ? "" : key.strip();
        if (key.isEmpty() || key.length() > 200 || key.chars().anyMatch(ch -> ch <= 0x20 || ch == 0x7f)) {
            throw new Fail("perm");
        }
        return key;
    }

    /** Contexte serveur et monde (vides ou « global » : partout). */
    private static ImmutableContextSet contexts(Call c) {
        ImmutableContextSet.Builder b = ImmutableContextSet.builder();
        String server = c.str("server", "").strip(), world = c.str("world", "").strip();
        if (!server.isEmpty() && !server.equalsIgnoreCase("global")) {
            b.add("server", Page.id(server).toLowerCase(Locale.ROOT));
        }
        if (!world.isEmpty()) {
            b.add("world", Page.id(world).toLowerCase(Locale.ROOT));
        }
        return b.build();
    }

    /** Durée en secondes (0 : pour de bon), dix ans au plus. */
    private static long seconds(Call c) {
        return (long) Page.num(c.str("seconds", "0"), 0, 315_360_000);
    }

    private static void add(PermissionHolder h, net.luckperms.api.node.NodeBuilder<?, ?> b, long secs) {
        DataMutateResult r;
        if (secs > 0) {
            r = h.data().add(b.expiry(Duration.ofSeconds(secs)).build(), TemporaryNodeMergeStrategy.REPLACE_EXISTING_IF_DURATION_LONGER).getResult();
        } else {
            r = h.data().add(b.build());
        }
        if (!r.wasSuccessful()) {
            throw new Fail("already");
        }
    }

    /** Retire les nœuds qui répondent au test ; faux s'il n'y en avait aucun. */
    private static boolean clear(PermissionHolder h, Predicate<Node> test) {
        if (h.data().toCollection().stream().noneMatch(test)) {
            return false;
        }
        h.data().clear(test::test);
        return true;
    }

    private void save(Group g) {
        join(lp.getGroupManager().saveGroup(g));
        push();
    }

    private void save(User u) {
        join(lp.getUserManager().saveUser(u));
        lp.getMessagingService().ifPresent(m -> m.pushUserUpdate(u));
    }

    /** Réseau (BungeeCord, Velocity…) : les autres serveurs relisent les groupes. */
    private void push() {
        members = null;
        lp.getMessagingService().ifPresent(MessagingService::pushUpdate);
    }

    private static String name(User u) {
        return u.getUsername() == null ? u.getUniqueId().toString() : u.getUsername();
    }

    private static String where(ImmutableContextSet ctx) {
        if (ctx.isEmpty()) {
            return "";
        }
        List<String> parts = new ArrayList<>();
        ctx.forEach(x -> parts.add(x.getKey() + "=" + x.getValue()));
        return " (" + String.join(", ", parts) + ")";
    }

    private static String duration(long secs) {
        if (secs <= 0) {
            return "";
        }
        return secs % 86_400 == 0 ? " for " + secs / 86_400 + " d" : secs % 3_600 == 0 ? " for " + secs / 3_600 + " h" : " for " + secs / 60 + " min";
    }

    private static String clip(String s) {
        return s.length() > 60 ? s.substring(0, 57) + "..." : s;
    }

    private static <T> T join(CompletableFuture<T> f) {
        try {
            return f.get(WAIT, TimeUnit.SECONDS);
        } catch (TimeoutException e) {
            throw new Fail(504, "timeout");
        } catch (ExecutionException e) {
            if (e.getCause() instanceof Fail fail) {
                throw fail;
            }
            throw new Fail("storage");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Fail(504, "timeout");
        }
    }

    /** Sur le fil principal (Bukkit), depuis le fil du serveur web. */
    private static <T> T sync(Callable<T> task) {
        try {
            return Bukkit.getScheduler().callSyncMethod(JavaPlugin.getProvidingPlugin(LuckPermsPage.class), task).get(WAIT, TimeUnit.SECONDS);
        } catch (ExecutionException e) {
            if (e.getCause() instanceof Fail fail) {
                throw fail;
            }
            throw new IllegalStateException(e.getCause());
        } catch (TimeoutException e) {
            throw new Fail(504, "timeout");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Fail(504, "timeout");
        }
    }
}
