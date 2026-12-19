package fr.nyxstudio.nyxcore.web;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import fr.nyxstudio.nyxcore.NyxCore;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.logging.Level;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

/**
 * Qui entre dans le panneau autrement que par {@code /nyx panel}, et avec quels onglets (1.4) : un mot de passe commun aux
 * opérateurs, un mot de passe par personne, et les droits coupés à chacun. Tout est dans {@code access.json} ; rien n'est
 * activé tant qu'un administrateur n'a pas réglé un mot de passe dans le panneau (page Accès).
 * <ul>
 *   <li>les mots de passe ne sont jamais gardés : seulement leur empreinte PBKDF2 (sel propre à chacun) ;</li>
 *   <li>un mot de passe personnel remplace le mot de passe commun pour cette personne ;</li>
 *   <li>une coupure ne fait que retirer : on n'a jamais plus que ses permissions {@code nyxcore.panel.*} en jeu. Elle
 *       s'applique à chaque requête, donc tout de suite, et se rend de même.</li>
 * </ul>
 */
public final class Access {

    public static final int MIN = 8, MAX = 128;
    /** Recommandation OWASP pour PBKDF2-HMAC-SHA512. */
    private static final int ITERATIONS = 210_000;
    private static final int BITS = 256;
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create();

    /** Une personne réglée dans la page Accès : son mot de passe (empreinte, ou null) et ce qui lui est coupé. */
    public record Person(UUID uuid, String name, String hash, Set<String> off, long changed) {
        public boolean password() {
            return hash != null;
        }
    }

    private static final class Saved {
        int format = 1;
        String sharedHash;
        long sharedChanged;
        Set<String> sharedOff = new LinkedHashSet<>();
        boolean askOnLink;
        List<Person> people = new ArrayList<>();
    }

    private final NyxCore plugin;
    private final Path file;
    private final SecureRandom random = new SecureRandom();
    private final Map<UUID, Person> people = new ConcurrentHashMap<>();
    /** Calculs d'empreinte en même temps : au-delà, les autres attendent (essayer en masse ne fige pas le serveur). */
    private final Semaphore hashing = new Semaphore(2);
    /** Empreinte de rien : calculée aussi pour un pseudo inconnu, pour que la durée de la réponse ne dise pas s'il existe. */
    private final String dummy;
    private volatile String sharedHash;
    private volatile long sharedChanged;
    private volatile Set<String> sharedOff = Set.of();
    private volatile boolean askOnLink;
    /** access.json illisible : on refuse les mots de passe et on garde le fichier, plutôt que d'ouvrir sans les coupures. */
    private volatile boolean broken;

    public Access(NyxCore plugin) {
        this.plugin = plugin;
        this.file = plugin.getDataFolder().toPath().resolve("access.json");
        byte[] b = new byte[16];
        random.nextBytes(b);
        this.dummy = "pbkdf2-sha512$" + ITERATIONS + "$" + Base64.getEncoder().encodeToString(b) + "$" + Base64.getEncoder().encodeToString(new byte[BITS / 8]);
        load();
    }

    /* ------------------------------------------------------------------ lecture -- */

    /** Au moins un mot de passe existe : la page de connexion montre le formulaire. */
    public boolean passwords() {
        return !broken && (sharedHash != null || people.values().stream().anyMatch(Person::password));
    }

    public boolean shared() {
        return sharedHash != null;
    }

    public long sharedChanged() {
        return sharedChanged;
    }

    public Set<String> sharedOff() {
        return sharedOff;
    }

    public boolean askOnLink() {
        return askOnLink;
    }

    public boolean broken() {
        return broken;
    }

    public Person person(UUID uuid) {
        return uuid == null ? null : people.get(uuid);
    }

    public Collection<Person> people() {
        return people.values();
    }

    /** Ce droit est-il dans la liste des coupures ? ({@code console}, ou {@code console.*} qui coupe console et console.execute) */
    public static boolean cut(Set<String> off, String right) {
        if (off.isEmpty()) {
            return false;
        }
        if (off.contains(right)) {
            return true;
        }
        for (String o : off) {
            if (o.endsWith(".*") && (right.equals(o.substring(0, o.length() - 2)) || right.startsWith(o.substring(0, o.length() - 1)))) {
                return true;
            }
        }
        return false;
    }

    /** Les droits qui restent à cette personne une fois ses coupures (et celles du mot de passe commun) retirées. */
    public Set<String> reduce(UUID uuid, boolean viaShared, Set<String> rights) {
        Person p = person(uuid);
        Set<String> mine = p == null ? Set.of() : p.off, common = viaShared ? sharedOff : Set.of();
        if (uuid != null && broken) {
            return Set.of();
        }
        if (mine.isEmpty() && common.isEmpty()) {
            return rights;
        }
        Set<String> out = new LinkedHashSet<>();
        for (String r : rights) {
            if (!cut(mine, r) && !cut(common, r)) {
                out.add(r);
            }
        }
        // un droit « de plus » ne sert à rien sans celui de sa page : couper « players » coupe players.give
        out.removeIf(r -> r.startsWith("players.") && !out.contains("players") || r.equals("console.execute") && !out.contains("console")
                || r.equals("perf.fix") && !out.contains("perf"));
        return out;
    }

    /* ------------------------------------------------------------------ mots de passe -- */

    /** Code d'erreur d'un mot de passe refusé ({@code short}, {@code long}, {@code weak}), ou null s'il convient. */
    public static String check(String password, String name) {
        if (password == null || password.codePointCount(0, password.length()) < MIN) {
            return "short";
        }
        if (password.length() > MAX) {
            return "long";
        }
        String low = password.toLowerCase();
        if (low.chars().distinct().count() < 4 || (name != null && !name.isBlank() && low.contains(name.toLowerCase()) && password.length() < name.length() + 4)
                || Set.of("password", "motdepasse", "minecraft", "12345678", "123456789", "1234567890", "azertyuiop", "qwertyuiop", "password1", "passwort").contains(low)) {
            return "weak";
        }
        return null;
    }

    /** Vérifie contre l'empreinte de cette personne ({@code null} : calcule quand même, et répond non). */
    public boolean matchPerson(Person p, String password) throws InterruptedException {
        return match(p == null ? null : p.hash, password);
    }

    public boolean matchShared(String password) throws InterruptedException {
        return match(sharedHash, password);
    }

    private boolean match(String stored, String password) throws InterruptedException {
        if (password == null || password.length() > MAX || broken) {
            return false;
        }
        if (!hashing.tryAcquire(4, TimeUnit.SECONDS)) {
            throw new IllegalStateException("busy");
        }
        try {
            String[] h = (stored == null ? dummy : stored).split("\\$");
            byte[] want = Base64.getDecoder().decode(h[3]);
            byte[] got = derive(password, Base64.getDecoder().decode(h[2]), Integer.parseInt(h[1]));
            return MessageDigest.isEqual(want, got) && stored != null;
        } catch (RuntimeException e) {
            return false; // empreinte abîmée à la main dans le fichier
        } finally {
            hashing.release();
        }
    }

    private String hash(String password) {
        byte[] salt = new byte[16];
        random.nextBytes(salt);
        return "pbkdf2-sha512$" + ITERATIONS + "$" + Base64.getEncoder().encodeToString(salt) + "$" + Base64.getEncoder().encodeToString(derive(password, salt, ITERATIONS));
    }

    private static byte[] derive(String password, byte[] salt, int iterations) {
        // même mot de passe quel que soit le clavier (é tapé d'un coup ou en deux signes)
        PBEKeySpec spec = new PBEKeySpec(Normalizer.normalize(password, Normalizer.Form.NFKC).toCharArray(), salt, iterations, BITS);
        try {
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA512").generateSecret(spec).getEncoded();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        } finally {
            spec.clearPassword();
        }
    }

    /* ------------------------------------------------------------------ réglages -- */

    /** Nouveau mot de passe commun des opérateurs ; null : plus de mot de passe commun. */
    public void sharedPassword(String password) {
        String h = password == null ? null : hash(password);
        synchronized (this) {
            sharedHash = h;
            sharedChanged = h == null ? 0 : System.currentTimeMillis();
            save();
        }
    }

    public synchronized void sharedOff(Set<String> off) {
        sharedOff = Set.copyOf(off);
        save();
    }

    public synchronized void askOnLink(boolean on) {
        askOnLink = on;
        save();
    }

    /** Ajoute quelqu'un à la liste (sans mot de passe ni coupure), ou met son pseudo à jour. */
    public synchronized void add(UUID uuid, String name) {
        Person p = people.get(uuid);
        if (p == null || !p.name.equals(name)) {
            people.put(uuid, p == null ? new Person(uuid, name, null, Set.of(), 0) : new Person(uuid, name, p.hash, p.off, p.changed));
            save();
        }
    }

    public void password(UUID uuid, String name, String password) {
        String h = password == null ? null : hash(password);
        synchronized (this) {
            Person p = people.get(uuid);
            people.put(uuid, new Person(uuid, name, h, p == null ? Set.of() : p.off, h == null ? 0 : System.currentTimeMillis()));
            save();
        }
    }

    public synchronized void off(UUID uuid, String name, Set<String> off) {
        Person p = people.get(uuid);
        people.put(uuid, new Person(uuid, name, p == null ? null : p.hash, Set.copyOf(off), p == null ? 0 : p.changed));
        save();
    }

    /** Retire quelqu'un de la liste : plus de mot de passe, plus rien de coupé. */
    public synchronized boolean forget(UUID uuid) {
        if (people.remove(uuid) == null) {
            return false;
        }
        save();
        return true;
    }

    /* ------------------------------------------------------------------ fichier -- */

    /** Relu au démarrage et à {@code /nyx reload}. */
    public synchronized void load() {
        people.clear();
        sharedHash = null;
        sharedChanged = 0;
        sharedOff = Set.of();
        askOnLink = false;
        broken = false;
        if (!Files.isRegularFile(file)) {
            return;
        }
        try {
            Saved s = GSON.fromJson(Files.readString(file, StandardCharsets.UTF_8), Saved.class);
            if (s == null) {
                throw new IOException("empty file");
            }
            sharedHash = s.sharedHash;
            sharedChanged = s.sharedChanged;
            sharedOff = s.sharedOff == null ? Set.of() : Set.copyOf(s.sharedOff);
            askOnLink = s.askOnLink;
            for (Person p : s.people == null ? List.<Person>of() : s.people) {
                if (p != null && p.uuid != null && p.name != null) {
                    people.put(p.uuid, new Person(p.uuid, p.name, p.hash, p.off == null ? Set.of() : Set.copyOf(p.off), p.changed));
                }
            }
        } catch (Exception e) {
            broken = true;
            plugin.getLogger().log(Level.SEVERE, "Cannot read plugins/NyxCore/access.json: panel passwords are off and players get no rights in the panel "
                    + "until it is fixed (the console link still works). Fix or delete the file, then run /nyx reload.", e);
        }
    }

    private void save() {
        if (broken) {
            return; // ne jamais écraser un fichier qu'on n'a pas su lire
        }
        Saved s = new Saved();
        s.sharedHash = sharedHash;
        s.sharedChanged = sharedChanged;
        s.sharedOff = new LinkedHashSet<>(sharedOff);
        s.askOnLink = askOnLink;
        s.people = new ArrayList<>(people.values());
        s.people.sort(java.util.Comparator.comparing(Person::name, String.CASE_INSENSITIVE_ORDER));
        try {
            Files.createDirectories(file.getParent());
            Path tmp = file.resolveSibling("access.json.tmp");
            Files.deleteIfExists(tmp);
            Files.createFile(tmp);
            Auth.ownerOnly(tmp); // avant d'écrire les empreintes
            Files.writeString(tmp, GSON.toJson(s), StandardCharsets.UTF_8);
            Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            plugin.getLogger().log(Level.WARNING, "Cannot save access.json", e);
            throw new IllegalStateException("save");
        }
    }
}
