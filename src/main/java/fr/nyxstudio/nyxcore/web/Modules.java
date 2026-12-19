package fr.nyxstudio.nyxcore.web;

import java.lang.reflect.Method;
import java.util.Map;
import java.util.function.BiFunction;
import org.bukkit.Bukkit;
import org.bukkit.plugin.Plugin;

/**
 * Contrat des modules de la Nyx Suite, sans dépendance de compilation dans un sens ni dans l'autre : le plugin principal
 * d'un module expose {@code public BiFunction<String, Map<String, Object>, Object> panel()}. NyxCore l'appelle sur le
 * fil principal avec la route (« report », « scan »...) et les paramètres (requête et corps JSON réunis, plus
 * {@code _post} = true pour une écriture) ; la réponse (Map, List, nombres, textes) part telle quelle en JSON.
 */
final class Modules {

    private Modules() {
    }

    @SuppressWarnings("unchecked")
    static BiFunction<String, Map<String, Object>, Object> find(String pluginName) {
        Plugin p = Bukkit.getPluginManager().getPlugin(pluginName);
        if (p == null || !p.isEnabled() || !pluginName.startsWith("Nyx")) {
            return null;
        }
        try {
            Method m = p.getClass().getMethod("panel");
            Object bridge = m.invoke(p);
            return bridge instanceof BiFunction<?, ?, ?> f ? (BiFunction<String, Map<String, Object>, Object>) f : null;
        } catch (ReflectiveOperationException e) {
            return null;
        }
    }
}
