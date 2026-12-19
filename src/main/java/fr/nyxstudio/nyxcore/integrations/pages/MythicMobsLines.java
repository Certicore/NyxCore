package fr.nyxstudio.nyxcore.integrations.pages;

import com.google.gson.JsonElement;
import fr.nyxstudio.nyxcore.integrations.Page;
import fr.nyxstudio.nyxcore.integrations.Page.Call;
import fr.nyxstudio.nyxcore.integrations.Page.Fail;
import io.lumine.mythic.api.config.MythicConfig;
import io.lumine.mythic.api.mobs.MythicMob;
import io.lumine.mythic.api.skills.Skill;
import io.lumine.mythic.api.skills.SkillTrigger;
import io.lumine.mythic.bukkit.MythicBukkit;
import io.lumine.mythic.core.drops.DropTable;
import io.lumine.mythic.core.skills.MetaSkill;
import io.lumine.mythic.core.skills.SkillExecutor;
import io.lumine.mythic.core.skills.SkillMechanic;
import io.lumine.mythic.core.skills.mechanics.CustomMechanic;
import io.lumine.mythic.core.skills.targeters.CustomTargeter;
import io.lumine.mythic.core.utils.annotations.MythicCondition;
import io.lumine.mythic.core.utils.annotations.MythicMechanic;
import io.lumine.mythic.core.utils.annotations.MythicTargeter;
import java.io.File;
import java.lang.annotation.Annotation;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.bukkit.Material;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.configuration.file.YamlConfiguration;
import org.bukkit.entity.Player;

/**
 * Les lignes de MythicMobs écrites depuis le panneau
 *  : compétences (métacompétences : Cooldown, Skills, Conditions, TargetConditions, TriggerConditions), lignes
 * Skills et Drops d'un mob, tables de butins ; le catalogue du registre de MythicMobs pour l'aide à la saisie ; la garde
 * « admin » ; les lignes que MythicMobs n'a pas su lire après le rechargement.
 * <p>
 * Garde : une ligne qui lance une commande ou du code (mécanique {@code command}/{@code cmd}, toute mécanique du registre
 * dont la classe parle de commande, de script ou d'exécution, les noms connus des extensions, butin COMMAND), ou qui cite
 * une compétence ou une table de butins qui en contient (même de loin), ne s'écrit qu'avec tous les droits du panneau.
 * Une liste qui contient déjà une telle ligne ne se réécrit pas sans eux. Prudente exprès : un mot qui ressemble suffit.
 */
final class MythicMobsLines {

    static final int MAX_LINE = 512, MAX_LINES = 200;
    /** Mécaniques qui lancent une commande ou du code (MythicMobs et extensions connues) ; le registre en ajoute à l'exécution. */
    private static final List<String> DANGER_NAMES = List.of("command", "cmd", "consolecommand", "consolecmd", "ccmd", "opcommand", "opcmd", "sudo",
            "sudocommand", "playercommand", "pcmd", "servercommand", "bungeecommand", "bungeecmd", "javascript", "jsmechanic", "js", "script",
            "eval", "exec", "runcode");
    private static final Pattern DANGER_CLASS = Pattern.compile("(?i).*(command|cmd|javascript|script|eval|exec).*");
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9_\\-]+");
    /** Butins sans objet : expérience, argent… */
    private static final Set<String> SPECIAL_DROPS = Set.of("exp", "experience", "xp", "money", "vault", "currency", "mcmmo-exp", "mcmmoexp",
            "heroes-exp", "heroesexp", "skillapi-exp", "skillapiexp", "nothing", "none");
    /** Une ligne de butin écrite par le panneau : objet, quantité (3, 1-3, 1to3), chance (0 à 1). */
    private static final Pattern DROP = Pattern.compile("([A-Za-z0-9_:\\-]{1,64})(?:\\s+(\\d{1,6}(?:\\.\\d+)?(?:(?:-|to)\\d{1,6}(?:\\.\\d+)?)?))?(?:\\s+(\\d*\\.?\\d+))?");
    /** Listes d'une compétence : clé du corps, clé du fichier. */
    private static final String[][] SKILL_LISTS = {{"skills", "Skills"}, {"conditions", "Conditions"}, {"targetConditions", "TargetConditions"},
            {"triggerConditions", "TriggerConditions"}};

    private MythicMobsLines() {
    }

    /* =====================================================================================================================
       garde « admin »
       ===================================================================================================================== */

    /** Mécaniques dangereuses, leur motif, et les compétences ou tables de butins qui en contiennent (noms en minuscules). */
    record Danger(Set<String> mechs, Pattern pattern, Set<String> refs) {
        boolean in(String line) {
            if (pattern.matcher(line).find()) {
                return true;
            }
            Matcher m = TOKEN.matcher(line);
            while (m.find()) {
                if (refs.contains(m.group().toLowerCase(Locale.ROOT))) {
                    return true;
                }
            }
            return false;
        }
    }

    static Danger danger() {
        Set<String> mechs = new TreeSet<>(DANGER_NAMES);
        try {
            MythicBukkit.inst().getSkillManager().getMechanics().forEach((name, cls) -> {
                if (DANGER_CLASS.matcher(cls.getSimpleName()).matches()) {
                    mechs.add(name.toLowerCase(Locale.ROOT));
                    MythicMechanic a = cls.getAnnotation(MythicMechanic.class);
                    if (a != null) {
                        mechs.add(a.name().toLowerCase(Locale.ROOT));
                        for (String al : a.aliases()) {
                            mechs.add(al.toLowerCase(Locale.ROOT));
                        }
                    }
                }
            });
        } catch (RuntimeException | LinkageError ignored) {
            // registre d'une autre version : la liste fixe suffit
        }
        String alt = mechs.stream().filter(n -> !n.isBlank()).map(Pattern::quote).collect(Collectors.joining("|"));
        Pattern p = Pattern.compile("(?i)(?<![A-Za-z0-9_])(?:" + alt + ")\\s*[{:]|^\\s*(?:" + alt + ")(?:\\s|$)");
        // tout le texte de chaque compétence et de chaque table de butins, puis point fixe : qui en contient, ou en cite une
        Map<String, StringBuilder> text = new HashMap<>();
        for (Skill sk : MythicBukkit.inst().getSkillManager().getSkills()) {
            if (sk instanceof MetaSkill ms && ms.getConfig() != null) {
                StringBuilder b = text.computeIfAbsent(ms.getInternalName().toLowerCase(Locale.ROOT), k -> new StringBuilder());
                for (String[] k : SKILL_LISTS) {
                    ms.getConfig().getStringList(k[1]).forEach(l -> b.append(l).append('\n'));
                }
                for (String k : List.of("OnCooldownSkill", "FailedConditionsSkill")) {
                    String v = ms.getConfig().getString(k);
                    if (v != null) {
                        b.append(v).append('\n');
                    }
                }
            }
        }
        for (DropTable dt : MythicBukkit.inst().getDropManager().getDropTables()) {
            if (dt.getConfig() != null) {
                StringBuilder b = text.computeIfAbsent(dt.getInternalName().toLowerCase(Locale.ROOT), k -> new StringBuilder());
                for (String k : List.of("Drops", "Conditions", "TriggerConditions")) {
                    dt.getConfig().getStringList(k).forEach(l -> b.append(l).append('\n'));
                }
            }
        }
        Set<String> refs = new HashSet<>();
        Danger d = new Danger(mechs, p, refs);
        boolean grew = true;
        while (grew) {
            grew = false;
            for (Map.Entry<String, StringBuilder> e : text.entrySet()) {
                if (!refs.contains(e.getKey()) && d.in(e.getValue().toString())) {
                    refs.add(e.getKey());
                    grew = true;
                }
            }
        }
        return d;
    }

    /** Sans tous les droits du panneau : ni nouvelle ligne dangereuse, ni réécriture d'une liste qui en contient déjà. */
    private static void guard(Call c, Danger d, List<String> old, List<String> neu) {
        if (c.full()) {
            return;
        }
        if (old.stream().anyMatch(d::in) || neu.stream().anyMatch(d::in)) {
            throw new Fail(403, "admin");
        }
    }

    /** Les lignes d'une liste du corps, vérifiées (texte d'une ligne, 512 caractères, 200 lignes) ; null : pas dans le corps. */
    private static List<String> body(Call c, String key) {
        if (!c.body().has(key)) {
            return null;
        }
        JsonElement e = c.body().get(key);
        if (!e.isJsonArray()) {
            throw new Fail("text");
        }
        List<String> out = new ArrayList<>();
        for (JsonElement x : e.getAsJsonArray()) {
            if (!x.isJsonPrimitive()) {
                throw new Fail("text");
            }
            String s = Page.text(x.getAsString().strip(), MAX_LINE);
            if (!s.isEmpty()) {
                out.add(s);
            }
        }
        if (out.size() > MAX_LINES) {
            throw new Fail("text");
        }
        return out;
    }

    /** Une liste telle qu'elle est dans le fichier : des lignes de texte seulement, sinon on n'y touche pas. */
    private static List<String> existing(ConfigurationSection sec, String key) {
        String k = MythicMobsPage.keyOf(sec, key);
        List<?> raw = sec.getList(k, List.of());
        if (raw.stream().anyMatch(o -> !(o instanceof String))) {
            throw new Fail("yaml");
        }
        return sec.getStringList(k);
    }

    private static void writeList(Call c, Danger d, ConfigurationSection sec, String bodyKey, String yamlKey, boolean drops) {
        List<String> neu = body(c, bodyKey);
        if (neu == null) {
            return;
        }
        List<String> old = existing(sec, yamlKey);
        guard(c, d, old, neu);
        if (drops) {
            checkDrops(c, old, neu);
        }
        MythicMobsPage.put(sec, yamlKey, neu.isEmpty() ? null : neu);
    }

    /**
     * Butins : une ligne déjà dans le fichier reste telle quelle ; une nouvelle ligne suit « objet [quantité] [chance] »
     * avec un objet connu (du jeu, Mythic, table de butins, expérience, argent…). Une autre écriture (options entre
     * accolades, butins spéciaux) : seulement avec tous les droits.
     */
    private static void checkDrops(Call c, List<String> old, List<String> neu) {
        Set<String> keep = new HashSet<>(old);
        for (String line : neu) {
            if (keep.contains(line)) {
                continue;
            }
            Matcher m = DROP.matcher(line);
            if (!m.matches()) {
                if (c.full()) {
                    continue;
                }
                throw new Fail("drop");
            }
            if (!knownDrop(m.group(1)) || m.group(3) != null && Double.parseDouble(m.group(3)) > 1) {
                throw new Fail("drop");
            }
        }
    }

    private static boolean knownDrop(String item) {
        if (SPECIAL_DROPS.contains(item.toLowerCase(Locale.ROOT)) || MythicBukkit.inst().getItemManager().getItem(item).isPresent()
                || MythicBukkit.inst().getDropManager().getDropTable(item).isPresent()) {
            return true;
        }
        Material m = Material.matchMaterial(item);
        return m != null && m.isItem() && !m.isAir();
    }

    /* =====================================================================================================================
       lignes non lues par MythicMobs
       ===================================================================================================================== */

    /**
     * Lignes du fichier comparées aux mécaniques chargées. MythicMobs garde une mécanique inconnue sous la forme d'une
     * « mécanique d'extension » vide ({@link CustomMechanic} sans mécanique), et pareil pour un ciblage inconnu : ces
     * lignes-là sont signalées, retrouvées par le début de la ligne ({@code getConfigLine()} ne garde que la mécanique).
     * Une ligne qu'il a carrément sautée compte dans {@code missing} (et est désignée quand le compte tombe juste).
     */
    static Map<String, Object> loaded(List<String> lines, Collection<SkillMechanic> mechs) {
        List<String> norms = lines.stream().map(MythicMobsLines::norm).toList();
        boolean[] seen = new boolean[lines.size()];
        Set<Integer> bad = new TreeSet<>();
        int lost = 0; // mécaniques en échec qu'on n'a pas su rattacher à une ligne
        for (SkillMechanic m : mechs) {
            String cl = m.getConfigLine() == null ? null : norm(m.getConfigLine());
            int at = -1;
            for (int i = 0; cl != null && !cl.isEmpty() && i < norms.size(); i++) {
                if (!seen[i] && norms.get(i).startsWith(cl)) {
                    at = i;
                    break;
                }
            }
            if (at >= 0) {
                seen[at] = true;
            }
            if (failed(m)) {
                if (at >= 0) {
                    bad.add(at);
                } else {
                    lost++;
                }
            }
        }
        int skipped = Math.max(0, lines.size() - mechs.size());
        if (skipped > 0) {
            List<Integer> unseen = new ArrayList<>();
            for (int i = 0; i < seen.length; i++) {
                if (!seen[i]) {
                    unseen.add(i);
                }
            }
            if (unseen.size() == skipped) {
                bad.addAll(unseen);
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("bad", List.copyOf(bad));
        out.put("missing", Math.max(bad.size(), skipped + lost));
        return out;
    }

    /** Une mécanique ou un ciblage que MythicMobs n'a pas trouvés (nom inconnu, extension absente). */
    private static boolean failed(SkillMechanic m) {
        try {
            if (m instanceof CustomMechanic cm && cm.getMechanic().isEmpty()) {
                return true;
            }
            return m.getTargeter().isPresent() && m.getTargeter().get() instanceof CustomTargeter ct && ct.getTargeter().isEmpty();
        } catch (RuntimeException e) {
            return false;
        }
    }

    private static String norm(String s) {
        return s.strip().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }

    /** Lignes Skills et Drops d'un mob, et ce que MythicMobs en a chargé (ajouté à la fiche du mob). */
    @SuppressWarnings({"rawtypes", "unchecked"})
    static void mobLines(MythicMob mm, Map<String, Object> m) {
        MythicConfig cfg = mm.getConfig();
        List<String> skills = cfg == null ? List.of() : cfg.getStringList("Skills");
        List<String> drops = cfg == null ? List.of() : cfg.getStringList("Drops");
        m.put("skillLines", skills);
        Set<SkillMechanic> all = Collections.newSetFromMap(new IdentityHashMap<>());
        try {
            for (SkillTrigger tr : (Collection<SkillTrigger>) SkillTrigger.values()) {
                Collection q = mm.getSkills(tr);
                if (q != null) {
                    all.addAll(q);
                }
            }
            if (mm.getTimerSkills() != null) {
                all.addAll(mm.getTimerSkills());
            }
            m.put("skillLoad", loaded(skills, all));
        } catch (RuntimeException e) {
            m.put("skillLoad", Map.of("bad", List.of(), "missing", 0));
        }
        int got = mm.getDropTable() == null || mm.getDropTable().getDrops() == null ? drops.size() : mm.getDropTable().getDrops().size();
        m.put("dropMissing", Math.max(0, drops.size() - got));
    }

    /* =====================================================================================================================
       catalogue (registre de MythicMobs)
       ===================================================================================================================== */

    static Map<String, Object> catalog(boolean admin) {
        SkillExecutor sx = MythicBukkit.inst().getSkillManager();
        Danger d = danger();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("mechanics", entries(sx.getMechanics(), MythicMechanic.class));
        out.put("targeters", entries(sx.getTargeters(), MythicTargeter.class));
        out.put("conditions", entries(sx.getConditions(), MythicCondition.class));
        Map<String, Map<String, Object>> triggers = new java.util.TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        for (Object o : SkillTrigger.values()) { // values() rend un déclencheur par alias : un seul par nom
            SkillTrigger<?> tr = (SkillTrigger<?>) o;
            String name = "on" + camel(tr.name());
            Map<String, Object> m = triggers.computeIfAbsent(name, k -> {
                Map<String, Object> x = new LinkedHashMap<>();
                x.put("name", k);
                x.put("aliases", new ArrayList<String>());
                x.put("desc", "");
                return x;
            });
            @SuppressWarnings("unchecked") List<String> al = (List<String>) m.get("aliases");
            for (String a : tr.aliases()) {
                String n = "on" + camel(a);
                if (!n.equalsIgnoreCase(name) && al.stream().noneMatch(n::equalsIgnoreCase)) {
                    al.add(n);
                }
            }
        }
        out.put("triggers", List.copyOf(triggers.values()));
        out.put("danger", List.copyOf(d.mechs()));
        out.put("dangerRefs", List.copyOf(d.refs()));
        out.put("admin", admin);
        return out;
    }

    /** Une entrée par classe du registre : nom, alias, description (annotation de MythicMobs). */
    private static List<Map<String, Object>> entries(Map<String, ? extends Class<?>> reg, Class<? extends Annotation> ann) {
        Map<Class<?>, Map<String, Object>> byClass = new LinkedHashMap<>();
        for (Map.Entry<String, ? extends Class<?>> e : reg.entrySet()) {
            Map<String, Object> m = byClass.computeIfAbsent(e.getValue(), cls -> {
                Map<String, Object> x = new LinkedHashMap<>();
                String name = null, desc = "";
                List<String> aliases = new ArrayList<>();
                Annotation a = cls.getAnnotation(ann);
                if (a instanceof MythicMechanic mm) {
                    name = mm.name();
                    desc = mm.description();
                    aliases.addAll(List.of(mm.aliases()));
                } else if (a instanceof MythicTargeter mt) {
                    name = mt.name();
                    desc = mt.description();
                    aliases.addAll(List.of(mt.aliases()));
                } else if (a instanceof MythicCondition mc) {
                    name = mc.name();
                    desc = mc.description();
                    aliases.addAll(List.of(mc.aliases()));
                }
                x.put("name", name == null || name.isBlank() ? e.getKey() : name);
                x.put("aliases", aliases);
                x.put("desc", desc == null ? "" : desc);
                return x;
            });
            @SuppressWarnings("unchecked") List<String> al = (List<String>) m.get("aliases");
            String k = e.getKey();
            if (!k.equalsIgnoreCase(String.valueOf(m.get("name"))) && al.stream().noneMatch(k::equalsIgnoreCase) && !k.contains(":")) {
                al.add(k);
            }
        }
        List<Map<String, Object>> out = new ArrayList<>(byClass.values());
        out.sort(Comparator.comparing(m -> String.valueOf(m.get("name")).toLowerCase(Locale.ROOT)));
        return out;
    }

    /** ATTACK → Attack, BOW_HIT → BowHit. */
    private static String camel(String s) {
        StringBuilder b = new StringBuilder();
        for (String part : s.toLowerCase(Locale.ROOT).split("[_\\s]+")) {
            if (!part.isEmpty()) {
                b.append(Character.toUpperCase(part.charAt(0))).append(part.substring(1));
            }
        }
        return b.toString();
    }

    /* =====================================================================================================================
       compétences (métacompétences)
       ===================================================================================================================== */

    private static MetaSkill skill(String name) {
        Skill sk = MythicBukkit.inst().getSkillManager().getSkill(name).orElse(null);
        if (!(sk instanceof MetaSkill ms) || ms.getFile() == null) {
            throw new Fail("missing");
        }
        return ms;
    }

    static List<Map<String, Object>> skills() {
        Danger d = danger();
        List<Map<String, Object>> out = new ArrayList<>();
        for (String name : MythicBukkit.inst().getSkillManager().getSkillNames()) {
            Skill sk = MythicBukkit.inst().getSkillManager().getSkill(name).orElse(null);
            if (!(sk instanceof MetaSkill ms) || ms.getFile() == null) {
                continue; // compétences écrites dans un mob, ou internes
            }
            MythicConfig cfg = ms.getConfig();
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", ms.getInternalName());
            m.put("file", MythicMobsPage.rel(ms.getFile()));
            m.put("cooldown", MythicMobsPage.raw(cfg, "Cooldown"));
            Map<String, Object> lists = new LinkedHashMap<>();
            for (String[] k : SKILL_LISTS) {
                lists.put(k[1], cfg == null ? List.of() : cfg.getStringList(k[1]));
            }
            m.put("lists", lists);
            @SuppressWarnings("unchecked") List<String> lines = (List<String>) lists.get("Skills");
            m.put("lines", lines.size());
            m.put("conditions", ((List<?>) lists.get("Conditions")).size() + ((List<?>) lists.get("TargetConditions")).size());
            List<SkillMechanic> mechs = new ArrayList<>();
            try {
                if (ms.getBaseSkill() != null && ms.getBaseSkill().getMechanics() != null) {
                    ms.getBaseSkill().getMechanics().forEach(mechs::add);
                }
                m.put("load", loaded(lines, mechs));
            } catch (RuntimeException e) {
                m.put("load", Map.of("bad", List.of(), "missing", 0));
            }
            m.put("danger", d.refs().contains(ms.getInternalName().toLowerCase(Locale.ROOT)));
            out.add(m);
        }
        out.sort(Comparator.comparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    static Object createSkill(Call c) {
        String name = MythicMobsPage.key(c.str("name"));
        if (MythicBukkit.inst().getSkillManager().getSkillNames().stream().anyMatch(n -> n.equalsIgnoreCase(name))) {
            throw new Fail("exists");
        }
        File f = new File(MythicMobsPage.folder("skills"), "nyxcore.yml");
        YamlConfiguration y = MythicMobsPage.read(f);
        if (MythicMobsPage.section(y, name) != null) {
            throw new Fail("exists");
        }
        if (!f.exists()) {
            y.options().setHeader(List.of("Skills created from the NyxCore web panel. Edit them here or in the panel."));
        }
        applySkill(c, y.createSection(name));
        MythicMobsPage.write(y, f);
        MythicMobsPage.reloadSoon();
        c.audit("created mythic skill", name);
        return Map.of("ok", true, "name", name, "reload", true);
    }

    static Object editSkill(Call c, String name) {
        MetaSkill ms = skill(name);
        File f = MythicMobsPage.checked(ms.getFile());
        YamlConfiguration y = MythicMobsPage.read(f);
        ConfigurationSection sec = MythicMobsPage.section(y, ms.getInternalName());
        if (sec == null) {
            throw new Fail("missing");
        }
        applySkill(c, sec);
        MythicMobsPage.write(y, f);
        MythicMobsPage.reloadSoon();
        c.audit("edited mythic skill", ms.getInternalName());
        return Map.of("ok", true, "name", ms.getInternalName(), "reload", true);
    }

    private static void applySkill(Call c, ConfigurationSection sec) {
        Danger d = danger();
        if (c.body().has("cooldown")) {
            String v = c.str("cooldown", "").trim();
            MythicMobsPage.put(sec, "Cooldown", v.isEmpty() ? null : MythicMobsPage.clean(Page.num(v, 0, 86_400)));
        }
        for (String[] k : SKILL_LISTS) {
            writeList(c, d, sec, k[0], k[1], false);
        }
    }

    static Object deleteSkill(Call c, String name) {
        MetaSkill ms = skill(name);
        File f = MythicMobsPage.checked(ms.getFile());
        YamlConfiguration y = MythicMobsPage.read(f);
        ConfigurationSection sec = MythicMobsPage.section(y, ms.getInternalName());
        if (sec == null) {
            throw new Fail("missing");
        }
        y.set(sec.getName(), null);
        MythicMobsPage.write(y, f);
        MythicMobsPage.reloadSoon();
        c.audit("deleted mythic skill", ms.getInternalName());
        return null;
    }

    /** « Lancer sur moi » : le joueur en jeu de la session lance la compétence (API de MythicMobs). */
    static Object castSkill(Call c, String name) {
        MetaSkill ms = skill(name);
        Player p = c.player();
        if (p == null) {
            throw new Fail("ingame");
        }
        if (!c.full() && danger().refs().contains(ms.getInternalName().toLowerCase(Locale.ROOT))) {
            throw new Fail(403, "admin");
        }
        if (!MythicBukkit.inst().getAPIHelper().castSkill(p, ms.getInternalName())) {
            throw new Fail("cast");
        }
        c.audit("cast mythic skill " + ms.getInternalName() + " as", p.getName());
        return null;
    }

    /* =====================================================================================================================
       lignes d'un mob
       ===================================================================================================================== */

    private static ConfigurationSection mobSection(MythicMob mm, YamlConfiguration y) {
        ConfigurationSection sec = MythicMobsPage.section(y, mm.getInternalName());
        if (sec == null) {
            throw new Fail("missing");
        }
        return sec;
    }

    static Object mobSkills(Call c, String id) {
        MythicMob mm = MythicMobsPage.mob(id);
        File f = MythicMobsPage.checked(mm.getFile());
        YamlConfiguration y = MythicMobsPage.read(f);
        if (!c.body().has("skills")) {
            throw new Fail("text");
        }
        writeList(c, danger(), mobSection(mm, y), "skills", "Skills", false);
        MythicMobsPage.write(y, f);
        MythicMobsPage.reloadSoon();
        c.audit("edited the skills of mythic mob", mm.getInternalName());
        return Map.of("ok", true, "reload", true);
    }

    static Object mobDrops(Call c, String id) {
        MythicMob mm = MythicMobsPage.mob(id);
        File f = MythicMobsPage.checked(mm.getFile());
        YamlConfiguration y = MythicMobsPage.read(f);
        if (!c.body().has("drops")) {
            throw new Fail("text");
        }
        writeList(c, danger(), mobSection(mm, y), "drops", "Drops", true);
        MythicMobsPage.write(y, f);
        MythicMobsPage.reloadSoon();
        c.audit("edited the drops of mythic mob", mm.getInternalName());
        return Map.of("ok", true, "reload", true);
    }

    /* =====================================================================================================================
       tables de butins
       ===================================================================================================================== */

    private static DropTable table(String name) {
        DropTable dt = MythicBukkit.inst().getDropManager().getDropTable(name).orElse(null);
        if (dt == null || dt.getConfig() == null || tableFile(dt, tableFiles()) == null) {
            throw new Fail("missing");
        }
        return dt;
    }

    /** Fichiers des tables de butins : dossier droptables de MythicMobs et ceux des packs, par nom de fichier. */
    private static Map<String, List<File>> tableFiles() {
        Map<String, List<File>> out = new HashMap<>();
        java.nio.file.Path root = MythicMobsPage.root().toPath();
        try (java.util.stream.Stream<java.nio.file.Path> walk = java.nio.file.Files.walk(root, 6)) {
            walk.filter(java.nio.file.Files::isRegularFile).forEach(p -> {
                String rel = root.relativize(p).toString().replace(java.io.File.separatorChar, '/').toLowerCase(Locale.ROOT);
                if (rel.matches("(packs/[^/]+/)?droptables/.*[.]ya?ml")) {
                    out.computeIfAbsent(p.getFileName().toString().toLowerCase(Locale.ROOT), k -> new ArrayList<>()).add(p.toFile());
                }
            });
        } catch (java.io.IOException | java.io.UncheckedIOException ignored) {
            // dossier illisible : pas de table modifiable
        }
        return out;
    }

    /**
     * Le fichier d'une table de butins : MythicMobs ne garde que son nom ; on prend celui des fichiers de ce nom qui a une
     * section à son nom (les tables qu'un mob se fait tout seul n'en ont pas : elles ne sont pas listées).
     */
    private static File tableFile(DropTable dt, Map<String, List<File>> files) {
        if (dt.getFileName() == null) {
            return null;
        }
        for (File f : files.getOrDefault(dt.getFileName().toLowerCase(Locale.ROOT), List.of())) {
            if (MythicMobsPage.section(MythicMobsPage.read(f), dt.getInternalName()) != null) {
                return f;
            }
        }
        return null;
    }

    static List<Map<String, Object>> dropTables() {
        Danger d = danger();
        List<Map<String, Object>> out = new ArrayList<>();
        Map<String, List<File>> files = tableFiles();
        for (DropTable dt : MythicBukkit.inst().getDropManager().getDropTables()) {
            MythicConfig cfg = dt.getConfig();
            File file = cfg == null ? null : tableFile(dt, files);
            if (file == null) {
                continue;
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", dt.getInternalName());
            m.put("file", MythicMobsPage.rel(file));
            m.put("min", MythicMobsPage.number(MythicMobsPage.raw(cfg, "MinItems")));
            m.put("max", MythicMobsPage.number(MythicMobsPage.raw(cfg, "MaxItems")));
            m.put("total", MythicMobsPage.number(MythicMobsPage.raw(cfg, "TotalItems")));
            List<String> drops = cfg.getStringList("Drops");
            m.put("dropLines", drops);
            m.put("drops", MythicMobsPage.drops(drops));
            m.put("conditions", cfg.getStringList("Conditions"));
            m.put("dropMissing", Math.max(0, drops.size() - (dt.getDrops() == null ? drops.size() : dt.getDrops().size())));
            m.put("danger", d.refs().contains(dt.getInternalName().toLowerCase(Locale.ROOT)));
            out.add(m);
        }
        out.sort(Comparator.comparing(m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    static Object createTable(Call c) {
        String name = MythicMobsPage.key(c.str("name"));
        if (MythicBukkit.inst().getDropManager().getDropTable(name).isPresent()
                || MythicBukkit.inst().getDropManager().getDropTables().stream().anyMatch(t -> t.getInternalName().equalsIgnoreCase(name))) {
            throw new Fail("exists");
        }
        File f = new File(MythicMobsPage.folder("droptables"), "nyxcore.yml");
        YamlConfiguration y = MythicMobsPage.read(f);
        if (MythicMobsPage.section(y, name) != null) {
            throw new Fail("exists");
        }
        if (!f.exists()) {
            y.options().setHeader(List.of("Drop tables created from the NyxCore web panel. Edit them here or in the panel."));
        }
        applyTable(c, y.createSection(name));
        MythicMobsPage.write(y, f);
        MythicMobsPage.reloadSoon();
        c.audit("created mythic drop table", name);
        return Map.of("ok", true, "name", name, "reload", true);
    }

    static Object editTable(Call c, String name) {
        DropTable dt = table(name);
        File f = MythicMobsPage.checked(tableFile(dt, tableFiles()));
        YamlConfiguration y = MythicMobsPage.read(f);
        ConfigurationSection sec = MythicMobsPage.section(y, dt.getInternalName());
        if (sec == null) {
            throw new Fail("missing");
        }
        applyTable(c, sec);
        MythicMobsPage.write(y, f);
        MythicMobsPage.reloadSoon();
        c.audit("edited mythic drop table", dt.getInternalName());
        return Map.of("ok", true, "name", dt.getInternalName(), "reload", true);
    }

    private static void applyTable(Call c, ConfigurationSection sec) {
        Danger d = danger();
        for (String[] k : new String[][] {{"min", "MinItems"}, {"max", "MaxItems"}, {"total", "TotalItems"}}) {
            if (c.body().has(k[0])) {
                String v = c.str(k[0], "").trim();
                MythicMobsPage.put(sec, k[1], v.isEmpty() ? null : MythicMobsPage.clean(Page.num(v, 0, 1000)));
            }
        }
        writeList(c, d, sec, "drops", "Drops", true);
        writeList(c, d, sec, "conditions", "Conditions", false);
    }

    static Object deleteTable(Call c, String name) {
        DropTable dt = table(name);
        File f = MythicMobsPage.checked(tableFile(dt, tableFiles()));
        YamlConfiguration y = MythicMobsPage.read(f);
        ConfigurationSection sec = MythicMobsPage.section(y, dt.getInternalName());
        if (sec == null) {
            throw new Fail("missing");
        }
        y.set(sec.getName(), null);
        MythicMobsPage.write(y, f);
        MythicMobsPage.reloadSoon();
        c.audit("deleted mythic drop table", dt.getInternalName());
        return null;
    }
}
