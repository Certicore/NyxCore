/* Textes communs des pages des modules, de leur présentation et de la vitrine (x/mod.js). Quatre langues, mêmes clés. */
"use strict";
X.i18n({
  en: {
    "x.mod.close": "Close", "x.mod.buy": "View on BuiltByBit", "x.mod.soonBBB": "Soon on BuiltByBit", "x.mod.notInstalled": "Not on this server", "x.mod.installed": "Installed",
    "x.mod.manageTitle": "Once installed, this page lets you",
    "x.err.module_missing": "This version of the plugin can't talk to the panel yet: update it.",
    "x.err.unknown_route": "This version of the plugin doesn't do this yet: update it.", "x.err.unknown": "This version of the plugin doesn't do this yet: update it.",
    "x.store.tab": "Packs", "x.store.title": "More for your server", "x.store.lead": "Ready-made content for NyxPack: drop the folder in plugins/NyxPack and reload.",
    "x.store.nyxblocks": "210 building blocks in 46 colours: bricks, tiles, pillars, carvings, crates and more.",
    "x.store.nyxminerals": "13 new ores, each with its tools, armour, blocks and recipes, generated in new chunks.",
    "x.store.bundleKicker": "The complete set", "x.store.bundleName": "NyxPack + NyxModels + NyxMobs", "x.store.bundle": "The three plugins together, with NyxBlocks and NyxMinerals included.",
    "x.store.gift": "Included", "x.store.inPack": "{n} in your pack", "x.store.see": "See them", "x.store.haveAll": "You have all three",
    "x.store.ribbon": "More content for your pack", "x.store.ribbonText": "210 blocks and 13 ores, ready to use.", "x.store.ribbonGo": "See the packs",

    "mod.nyxpack.pitch": "Custom items, blocks, ores, furniture and glyphs, with the resource pack built and served by the plugin.",
    "mod.nyxpack.f1": "Everything custom", "mod.nyxpack.f1d": "Items, tools, armour, blocks, ores, furniture and chat glyphs.",
    "mod.nyxpack.f2": "Create without files", "mod.nyxpack.f2d": "A step-by-step wizard, in game and in this panel.",
    "mod.nyxpack.f3": "Real furniture", "mod.nyxpack.f3d": "Place it with a live outline, sit on it, light up the room.",
    "mod.nyxpack.manage": "browse and edit your items, create new ones with the Atelier, give them to players, rebuild the pack and see who has it.",
    "x.nyxpack.lead": "Your custom items, your resource pack and who has it, all in one place.",

    "mod.nyxmodels.pitch": "Animated 3D models from Blockbench on your mobs, with health bars and mounts.",
    "mod.nyxmodels.f1": "From Blockbench to the game", "mod.nyxmodels.f1d": "Drop a .bbmodel and it's in game. Saved changes show up in seconds.",
    "mod.nyxmodels.f2": "Mounts", "mod.nyxmodels.f2d": "Ride your models and control them with your usual keys.",
    "mod.nyxmodels.f3": "A gallery in game", "mod.nyxmodels.f3d": "Every model on a pedestal, with its animations one click away.",
    "mod.nyxmodels.manage": "see every model in 3D, play its animations, spawn it or put it on a mob, and manage what's in the world.",
    "x.nyxmodels.lead": "Your 3D models and their animations, and everything alive in the world.",

    "mod.nyxmobs.pitch": "Custom mobs and bosses with skills, AI, phases and natural spawns.",
    "mod.nyxmobs.f1": "Real bosses", "mod.nyxmobs.f1d": "Phases, boss bars, grand entrances and minions.",
    "mod.nyxmobs.f2": "Skills you can read", "mod.nyxmobs.f2d": "Triggers and steps in plain YAML, no code.",
    "mod.nyxmobs.f3": "Natural spawns", "mod.nyxmobs.f3d": "Spawn points and rules by world, biome and time.",
    "mod.nyxmobs.manage": "browse mobs and skills, adjust their stats, spawn one next to a player, switch spawn points and remove what's alive.",
    "x.nyxmobs.lead": "Your mobs, their skills and their spawn points, live.",


  },
  fr: {
    "x.mod.close": "Fermer", "x.mod.buy": "Voir sur BuiltByBit", "x.mod.soonBBB": "Bientôt sur BuiltByBit", "x.mod.notInstalled": "Pas sur ce serveur", "x.mod.installed": "Installé",
    "x.mod.manageTitle": "Une fois installé, cette page te permet de",
    "x.err.module_missing": "Cette version du plugin ne parle pas encore au panneau : mets-le à jour.",
    "x.err.unknown_route": "Cette version du plugin ne sait pas encore faire ça : mets-le à jour.", "x.err.unknown": "Cette version du plugin ne sait pas encore faire ça : mets-le à jour.",
    "x.store.tab": "Packs", "x.store.title": "Encore plus pour ton serveur", "x.store.lead": "Du contenu prêt à l'emploi pour NyxPack : dépose le dossier dans plugins/NyxPack et recharge.",
    "x.store.nyxblocks": "210 blocs de construction en 46 couleurs : briques, carrelages, piliers, sculptures, caisses et plus encore.",
    "x.store.nyxminerals": "13 nouveaux minerais, chacun avec ses outils, ses armures, ses blocs et ses recettes, générés dans les nouveaux chunks.",
    "x.store.bundleKicker": "L'ensemble complet", "x.store.bundleName": "NyxPack + NyxModels + NyxMobs", "x.store.bundle": "Les trois plugins ensemble, avec NyxBlocks et NyxMinerals offerts.",
    "x.store.gift": "Offert", "x.store.inPack": "{n} dans ton pack", "x.store.see": "Les voir", "x.store.haveAll": "Tu as les trois",
    "x.store.ribbon": "Plus de contenu pour ton pack", "x.store.ribbonText": "210 blocs et 13 minerais, prêts à l'emploi.", "x.store.ribbonGo": "Voir les packs",

    "mod.nyxpack.pitch": "Objets, blocs, minerais, meubles et glyphes custom, avec le pack de ressources fait et servi par le plugin.",
    "mod.nyxpack.f1": "Tout en custom", "mod.nyxpack.f1d": "Objets, outils, armures, blocs, minerais, meubles et glyphes de chat.",
    "mod.nyxpack.f2": "Créer sans fichier", "mod.nyxpack.f2d": "Un assistant pas à pas, en jeu et dans ce panneau.",
    "mod.nyxpack.f3": "De vrais meubles", "mod.nyxpack.f3d": "Pose-les avec un contour en direct, assieds-toi, éclaire la pièce.",
    "mod.nyxpack.manage": "parcourir et modifier tes objets, en créer avec l'Atelier, les donner aux joueurs, refaire le pack et voir qui l'a.",
    "x.nyxpack.lead": "Tes objets custom, ton pack de ressources et qui l'a, au même endroit.",

    "mod.nyxmodels.pitch": "Des modèles 3D animés venus de Blockbench sur tes mobs, avec barres de vie et montures.",
    "mod.nyxmodels.f1": "De Blockbench au jeu", "mod.nyxmodels.f1d": "Dépose un .bbmodel et il est en jeu. Tes modifications arrivent en quelques secondes.",
    "mod.nyxmodels.f2": "Des montures", "mod.nyxmodels.f2d": "Monte sur tes modèles et dirige-les avec tes touches habituelles.",
    "mod.nyxmodels.f3": "Une galerie en jeu", "mod.nyxmodels.f3d": "Chaque modèle sur un socle, ses animations à portée de clic.",
    "mod.nyxmodels.manage": "voir chaque modèle en 3D, jouer ses animations, le faire apparaître ou le mettre sur un mob, et gérer ce qui est dans le monde.",
    "x.nyxmodels.lead": "Tes modèles 3D, leurs animations et tout ce qui vit dans le monde.",

    "mod.nyxmobs.pitch": "Des mobs et des boss custom avec compétences, IA, phases et apparitions naturelles.",
    "mod.nyxmobs.f1": "De vrais boss", "mod.nyxmobs.f1d": "Phases, barres de boss, grandes entrées et sbires.",
    "mod.nyxmobs.f2": "Des compétences lisibles", "mod.nyxmobs.f2d": "Déclencheurs et étapes en YAML simple, sans code.",
    "mod.nyxmobs.f3": "Apparitions naturelles", "mod.nyxmobs.f3d": "Points d'apparition et règles par monde, biome et heure.",
    "mod.nyxmobs.manage": "parcourir les mobs et les compétences, régler leurs stats, en faire apparaître un près d'un joueur, activer les points d'apparition et retirer ce qui vit.",
    "x.nyxmobs.lead": "Tes mobs, leurs compétences et leurs points d'apparition, en direct.",


  },
  es: {
    "x.mod.close": "Cerrar", "x.mod.buy": "Ver en BuiltByBit", "x.mod.soonBBB": "Pronto en BuiltByBit", "x.mod.notInstalled": "No está en este servidor", "x.mod.installed": "Instalado",
    "x.mod.manageTitle": "Una vez instalado, esta página te permite",
    "x.err.module_missing": "Esta versión del plugin aún no habla con el panel: actualízalo.",
    "x.err.unknown_route": "Esta versión del plugin aún no puede hacer esto: actualízalo.", "x.err.unknown": "Esta versión del plugin aún no puede hacer esto: actualízalo.",
    "x.store.tab": "Packs", "x.store.title": "Más para tu servidor", "x.store.lead": "Contenido listo para NyxPack: deja la carpeta en plugins/NyxPack y recarga.",
    "x.store.nyxblocks": "210 bloques de construcción en 46 colores: ladrillos, baldosas, pilares, tallas, cajas y más.",
    "x.store.nyxminerals": "13 minerales nuevos, cada uno con sus herramientas, armaduras, bloques y recetas, generados en chunks nuevos.",
    "x.store.bundleKicker": "El conjunto completo", "x.store.bundleName": "NyxPack + NyxModels + NyxMobs", "x.store.bundle": "Los tres plugins juntos, con NyxBlocks y NyxMinerals incluidos.",
    "x.store.gift": "Incluido", "x.store.inPack": "{n} en tu pack", "x.store.see": "Verlos", "x.store.haveAll": "Tienes los tres",
    "x.store.ribbon": "Más contenido para tu pack", "x.store.ribbonText": "210 bloques y 13 minerales, listos para usar.", "x.store.ribbonGo": "Ver los packs",

    "mod.nyxpack.pitch": "Objetos, bloques, minerales, muebles y glifos personalizados, con el paquete de recursos creado y servido por el plugin.",
    "mod.nyxpack.f1": "Todo personalizado", "mod.nyxpack.f1d": "Objetos, herramientas, armaduras, bloques, minerales, muebles y glifos de chat.",
    "mod.nyxpack.f2": "Crear sin archivos", "mod.nyxpack.f2d": "Un asistente paso a paso, en el juego y en este panel.",
    "mod.nyxpack.f3": "Muebles de verdad", "mod.nyxpack.f3d": "Colócalos con un contorno en directo, siéntate, ilumina la sala.",
    "mod.nyxpack.manage": "explorar y editar tus objetos, crear otros con el Atelier, dárselos a los jugadores, rehacer el paquete y ver quién lo tiene.",
    "x.nyxpack.lead": "Tus objetos, tu paquete de recursos y quién lo tiene, en un solo lugar.",

    "mod.nyxmodels.pitch": "Modelos 3D animados de Blockbench en tus mobs, con barras de vida y monturas.",
    "mod.nyxmodels.f1": "De Blockbench al juego", "mod.nyxmodels.f1d": "Deja un .bbmodel y ya está en el juego. Tus cambios llegan en segundos.",
    "mod.nyxmodels.f2": "Monturas", "mod.nyxmodels.f2d": "Monta tus modelos y contrólalos con tus teclas de siempre.",
    "mod.nyxmodels.f3": "Una galería en el juego", "mod.nyxmodels.f3d": "Cada modelo en un pedestal, con sus animaciones a un clic.",
    "mod.nyxmodels.manage": "ver cada modelo en 3D, reproducir sus animaciones, hacerlo aparecer o ponerlo en un mob, y gestionar lo que hay en el mundo.",
    "x.nyxmodels.lead": "Tus modelos 3D, sus animaciones y todo lo que vive en el mundo.",

    "mod.nyxmobs.pitch": "Mobs y jefes personalizados con habilidades, IA, fases y apariciones naturales.",
    "mod.nyxmobs.f1": "Jefes de verdad", "mod.nyxmobs.f1d": "Fases, barras de jefe, grandes entradas y secuaces.",
    "mod.nyxmobs.f2": "Habilidades legibles", "mod.nyxmobs.f2d": "Activadores y pasos en YAML sencillo, sin código.",
    "mod.nyxmobs.f3": "Apariciones naturales", "mod.nyxmobs.f3d": "Puntos de aparición y reglas por mundo, bioma y hora.",
    "mod.nyxmobs.manage": "explorar mobs y habilidades, ajustar sus estadísticas, hacer aparecer uno junto a un jugador, activar puntos de aparición y retirar lo que vive.",
    "x.nyxmobs.lead": "Tus mobs, sus habilidades y sus puntos de aparición, en directo.",


  },
  de: {
    "x.mod.close": "Schließen", "x.mod.buy": "Auf BuiltByBit ansehen", "x.mod.soonBBB": "Bald auf BuiltByBit", "x.mod.notInstalled": "Nicht auf diesem Server", "x.mod.installed": "Installiert",
    "x.mod.manageTitle": "Nach der Installation kannst du hier",
    "x.err.module_missing": "Diese Plugin-Version spricht noch nicht mit dem Panel: bitte aktualisieren.",
    "x.err.unknown_route": "Diese Plugin-Version kann das noch nicht: bitte aktualisieren.", "x.err.unknown": "Diese Plugin-Version kann das noch nicht: bitte aktualisieren.",
    "x.store.tab": "Packs", "x.store.title": "Mehr für deinen Server", "x.store.lead": "Fertige Inhalte für NyxPack: Ordner in plugins/NyxPack legen und neu laden.",
    "x.store.nyxblocks": "210 Baublöcke in 46 Farben: Ziegel, Fliesen, Säulen, Schnitzereien, Kisten und mehr.",
    "x.store.nyxminerals": "13 neue Erze, jedes mit Werkzeugen, Rüstung, Blöcken und Rezepten, in neuen Chunks generiert.",
    "x.store.bundleKicker": "Das komplette Set", "x.store.bundleName": "NyxPack + NyxModels + NyxMobs", "x.store.bundle": "Alle drei Plugins zusammen, NyxBlocks und NyxMinerals inklusive.",
    "x.store.gift": "Inklusive", "x.store.inPack": "{n} in deinem Pack", "x.store.see": "Ansehen", "x.store.haveAll": "Du hast alle drei",
    "x.store.ribbon": "Mehr Inhalte für dein Pack", "x.store.ribbonText": "210 Blöcke und 13 Erze, sofort einsatzbereit.", "x.store.ribbonGo": "Packs ansehen",

    "mod.nyxpack.pitch": "Eigene Items, Blöcke, Erze, Möbel und Glyphen, das Ressourcenpaket erstellt und liefert das Plugin selbst.",
    "mod.nyxpack.f1": "Alles individuell", "mod.nyxpack.f1d": "Items, Werkzeuge, Rüstungen, Blöcke, Erze, Möbel und Chat-Glyphen.",
    "mod.nyxpack.f2": "Erstellen ohne Dateien", "mod.nyxpack.f2d": "Ein Schritt-für-Schritt-Assistent, im Spiel und in diesem Panel.",
    "mod.nyxpack.f3": "Echte Möbel", "mod.nyxpack.f3d": "Mit Live-Umriss platzieren, hinsetzen, den Raum beleuchten.",
    "mod.nyxpack.manage": "deine Items durchsuchen und bearbeiten, mit dem Atelier neue erstellen, an Spieler geben, das Paket neu bauen und sehen, wer es hat.",
    "x.nyxpack.lead": "Deine Items, dein Ressourcenpaket und wer es hat, an einem Ort.",

    "mod.nyxmodels.pitch": "Animierte 3D-Modelle aus Blockbench auf deinen Mobs, mit Lebensbalken und Reittieren.",
    "mod.nyxmodels.f1": "Von Blockbench ins Spiel", "mod.nyxmodels.f1d": "Eine .bbmodel ablegen, schon ist sie im Spiel. Änderungen kommen in Sekunden an.",
    "mod.nyxmodels.f2": "Reittiere", "mod.nyxmodels.f2d": "Reite deine Modelle und steuere sie mit den gewohnten Tasten.",
    "mod.nyxmodels.f3": "Eine Galerie im Spiel", "mod.nyxmodels.f3d": "Jedes Modell auf einem Sockel, seine Animationen einen Klick entfernt.",
    "mod.nyxmodels.manage": "jedes Modell in 3D ansehen, seine Animationen abspielen, es erscheinen lassen oder auf einen Mob setzen und verwalten, was in der Welt ist.",
    "x.nyxmodels.lead": "Deine 3D-Modelle, ihre Animationen und alles, was in der Welt lebt.",

    "mod.nyxmobs.pitch": "Eigene Mobs und Bosse mit Fähigkeiten, KI, Phasen und natürlichem Spawn.",
    "mod.nyxmobs.f1": "Echte Bosse", "mod.nyxmobs.f1d": "Phasen, Bossleisten, große Auftritte und Gefolge.",
    "mod.nyxmobs.f2": "Lesbare Fähigkeiten", "mod.nyxmobs.f2d": "Auslöser und Schritte in einfachem YAML, ohne Code.",
    "mod.nyxmobs.f3": "Natürlicher Spawn", "mod.nyxmobs.f3d": "Spawnpunkte und Regeln nach Welt, Biom und Uhrzeit.",
    "mod.nyxmobs.manage": "Mobs und Fähigkeiten durchsuchen, Werte anpassen, einen Mob neben einem Spieler erscheinen lassen, Spawnpunkte schalten und Lebendes entfernen.",
    "x.nyxmobs.lead": "Deine Mobs, ihre Fähigkeiten und Spawnpunkte, live.",


  },
});
