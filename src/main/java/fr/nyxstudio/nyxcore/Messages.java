package fr.nyxstudio.nyxcore;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Properties;

/**
 * Messages du plugin en jeu et dans la console, dans la langue de {@code panel.language} (en, fr, es, de).
 * Les textes sont dans le jar, {@code lang/<langue>.properties} (UTF-8) ; une clé absente retombe sur l'anglais, puis
 * sur la clé elle-même. {@code {nom}} est remplacé par la valeur donnée : {@code get("sessions.closed", "n", 3)}.
 * Pas de MessageFormat : ses apostrophes spéciales casseraient le français (« l'adresse »).
 */
final class Messages {

    /** Langues livrées ; l'ordre ne compte pas. */
    static final List<String> LANGUAGES = List.of("en", "fr", "es", "de");

    private final Properties lang;
    private final Properties en;

    Messages(String language) {
        en = load("en");
        lang = language.equals("en") ? en : load(language);
    }

    /** La langue reconnue dans {@code panel.language} (« fr », « fr_FR », « Deutsch »…), sinon l'anglais. */
    static String language(String configured) {
        String l = configured == null ? "" : configured.toLowerCase(Locale.ROOT);
        for (String code : LANGUAGES) {
            if (l.startsWith(code)) {
                return code;
            }
        }
        return l.startsWith("deu") ? "de" : l.startsWith("esp") ? "es" : "en";
    }

    String get(String key, Object... vars) {
        String s = lang.getProperty(key, en.getProperty(key, key));
        for (int i = 0; i + 1 < vars.length; i += 2) {
            s = s.replace("{" + vars[i] + "}", String.valueOf(vars[i + 1]));
        }
        return s;
    }

    private static Properties load(String code) {
        Properties p = new Properties();
        try (InputStream in = Messages.class.getResourceAsStream("/lang/" + code + ".properties")) {
            if (in != null) {
                p.load(new InputStreamReader(in, StandardCharsets.UTF_8));
            }
        } catch (IOException e) {
            // fichier illisible dans le jar : les clés anglaises (ou la clé) s'affichent
        }
        return p;
    }
}
