package fr.nyxstudio.nyxcore.data;

import net.kyori.adventure.text.minimessage.MiniMessage;
import net.kyori.adventure.text.minimessage.tag.resolver.TagResolver;
import net.kyori.adventure.text.minimessage.tag.standard.StandardTags;

/**
 * MiniMessage pour tout texte écrit depuis le panneau (MOTD, annonces) : couleurs, styles, dégradés, retours à la ligne
 * seulement. Sans {@code <click>}, {@code <insertion>}, sélecteurs, scores ni NBT : un utilisateur qui n'a que le droit
 * Réglages ne peut pas faire exécuter une commande à un op qui clique sur une annonce.
 */
public final class SafeText {

    public static final MiniMessage SAFE = MiniMessage.builder().tags(TagResolver.builder().resolvers(
            StandardTags.color(), StandardTags.decorations(), StandardTags.gradient(), StandardTags.rainbow(),
            StandardTags.transition(), StandardTags.reset(), StandardTags.newline(), StandardTags.font()).build()).build();

    private SafeText() {
    }
}
