package fr.nyxstudio.nyxcore.integrations;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.bukkit.Bukkit;
import org.bukkit.World;
import org.bukkit.entity.Player;

/**
 * La page de gestion d'un plugin dans le panneau. Une page par intégration : {@code GET|POST /api/x/<id>/<chemin…>}
 * arrive dans {@link #handle}, derrière le droit {@code integ.<id>} (permission {@code nyxcore.panel.integ.<id>}).
 * <p>
 * Règles communes :
 * <ul>
 *   <li>{@link #handle} tourne sur le fil principal (sauf si {@link #async} dit oui pour cet appel : requêtes lentes
 *       comme les recherches CoreProtect, qui ne touchent pas au monde) ;</li>
 *   <li>une lecture (GET) ne change rien ; une écriture (POST) note dans le journal ce qu'elle a fait
 *       ({@link Call#audit}) ;</li>
 *   <li>une erreur attendue lève {@link Fail} avec un code court (« name », « exists », « missing »…), traduit par le
 *       panneau ({@code x.<id>.err.<code>}, sinon {@code x.err.<code>}) ;</li>
 *   <li>tout ce qui vient du navigateur est vérifié ici ({@link #id}, {@link #text}, {@link #num}…) : le panneau peut
 *       être ouvert par un membre de l'équipe qui n'a pas tous les droits.</li>
 * </ul>
 */
public interface Page {

    /** Répond à un appel ; le résultat part en JSON (Map, List, record de valeurs simples, ou null pour {@code {ok:true}}). */
    Object handle(Call c) throws Exception;

    /** Vrai : {@link #handle} tourne sur le fil du serveur web (5 s max sur le fil principal sinon). Faux par défaut. */
    default boolean async(Call c) {
        return false;
    }

    /**
     * Un appel du panneau. {@code path} : la suite de l'adresse après {@code /api/x/<id>/}, déjà décodée ;
     * {@code full} : la session a tous les droits du panneau (console, administrateur) ; {@code body} : vide en GET.
     */
    record Call(String method, List<String> path, Map<String, String> query, JsonObject body, String who, UUID uuid, boolean full,
                List<String[]> audits) {

        public boolean post() {
            return method.equals("POST");
        }

        /** Le morceau {@code i} du chemin, ou "" s'il n'y en a pas. */
        public String at(int i) {
            return i < path.size() ? path.get(i) : "";
        }

        /** Chemin exact, ex. {@code is("regions")} ou {@code is("region", "*")} (« * » : n'importe quel morceau). */
        public boolean is(String... parts) {
            if (parts.length != path.size()) {
                return false;
            }
            for (int i = 0; i < parts.length; i++) {
                if (!parts[i].equals("*") && !parts[i].equals(path.get(i))) {
                    return false;
                }
            }
            return true;
        }

        /** Le joueur derrière la session, s'il est en ligne (null pour la console et RCON). */
        public Player player() {
            return uuid == null ? null : Bukkit.getPlayer(uuid);
        }

        /** Note une action dans le journal du panneau, ex. {@code audit("created region", "spawn (world)")}. */
        public void audit(String action, String target) {
            audits.add(new String[] {action, target == null ? "" : target});
        }

        public String str(String key) {
            JsonElement e = body.get(key);
            return e == null || e.isJsonNull() ? null : e.isJsonPrimitive() ? e.getAsString() : e.toString();
        }

        public String str(String key, String def) {
            String s = str(key);
            return s == null ? def : s;
        }

        public boolean bool(String key) {
            JsonElement e = body.get(key);
            return e != null && e.isJsonPrimitive() && e.getAsJsonPrimitive().isBoolean() ? e.getAsBoolean() : "true".equals(str(key));
        }

        public JsonObject obj(String key) {
            JsonElement e = body.get(key);
            return e != null && e.isJsonObject() ? e.getAsJsonObject() : new JsonObject();
        }

        /** Une liste de textes du corps (les éléments qui ne sont pas des textes sont ignorés). */
        public List<String> list(String key) {
            List<String> out = new ArrayList<>();
            JsonElement e = body.get(key);
            if (e != null && e.isJsonArray()) {
                for (JsonElement x : (JsonArray) e) {
                    if (x.isJsonPrimitive()) {
                        out.add(x.getAsString());
                    }
                }
            }
            return out;
        }

        /** Paramètre d'adresse ({@code ?q=…}), ou {@code def}. */
        public String q(String key, String def) {
            String v = query.get(key);
            return v == null ? def : v;
        }
    }

    /** Erreur attendue : un code court, montré traduit dans le panneau (HTTP 400, ou {@code status}). */
    final class Fail extends RuntimeException {
        public final int status;

        public Fail(String code) {
            this(400, code);
        }

        public Fail(int status, String code) {
            super(code, null, false, false);
            this.status = status;
        }
    }

    /* ---------- vérifications communes (lèvent Fail) ---------- */

    Pattern ID = Pattern.compile("[A-Za-z0-9_.\\-:]{1,64}");
    Pattern NAME = Pattern.compile("[A-Za-z0-9_]{1,16}");

    /** Un identifiant sûr (lettres, chiffres, _ . - :), 64 caractères au plus ; sinon Fail("name"). */
    static String id(String s) {
        if (s == null || !ID.matcher(s).matches()) {
            throw new Fail("name");
        }
        return s;
    }

    /** Un pseudo Minecraft valide ; sinon Fail("player"). */
    static String playerName(String s) {
        if (s == null || !NAME.matcher(s).matches()) {
            throw new Fail("player");
        }
        return s;
    }

    /** Un texte d'au plus {@code max} caractères, sans retour à la ligne ni caractère de contrôle ; sinon Fail("text"). */
    static String text(String s, int max) {
        if (s == null || s.length() > max || s.chars().anyMatch(ch -> ch < 0x20 || ch == 0x7f)) {
            throw new Fail("text");
        }
        return s;
    }

    /** Un nombre entre min et max ; sinon Fail("number"). */
    static double num(String s, double min, double max) {
        try {
            double v = Double.parseDouble(s);
            if (Double.isFinite(v) && v >= min && v <= max) {
                return v;
            }
        } catch (RuntimeException ignored) {
            // texte qui n'est pas un nombre
        }
        throw new Fail("number");
    }

    /** Un monde chargé ; sinon Fail("world"). */
    static World world(String name) {
        World w = name == null ? null : Bukkit.getWorld(name);
        if (w == null) {
            throw new Fail("world");
        }
        return w;
    }

    /** Lance une commande comme la console (pour ce que l'API du plugin n'offre pas). Les morceaux doivent être déjà vérifiés. */
    static boolean console(String command) {
        if (command.indexOf('\n') >= 0 || command.indexOf('\r') >= 0) {
            throw new Fail("text");
        }
        return Bukkit.dispatchCommand(Bukkit.getConsoleSender(), command);
    }

    /** Un texte sans ses couleurs ({@code &a}, {@code <gradient:…>}) ; jamais null. Ici et non dans une page : une page ne se charge pas sans son plugin. */
    static String plain(String s) {
        if (s == null) {
            return "";
        }
        return s.replaceAll("<[^<>]{1,80}>", "").replaceAll("\\{#[0-9a-fA-F]{6}}", "")
                .replaceAll("(?i)[&§]x([&§][0-9a-f]){6}", "").replaceAll("(?i)[&§](#[0-9a-f]{6}|[0-9a-fk-orx])", "").strip();
    }
}
