plugins {
    java
}

group = "fr.nyxstudio"
version = "1.4.0"

// Built against the oldest supported version (Paper 1.21.11, Java 21) and tested up to 26.3.
val paperApi = providers.gradleProperty("paperApi").getOrElse("1.21.11-R0.1-SNAPSHOT")

java {
    toolchain.languageVersion.set(JavaLanguageVersion.of(21))
}

repositories {
    mavenCentral()
    maven("https://repo.papermc.io/repository/maven-public/")

    // APIs of the plugins NyxCore integrates with. None of them ends up in the jar.
    maven("https://jitpack.io") { content { includeGroupByRegex("com[.]github[.].*") } }
    maven("https://repo.essentialsx.net/releases/") { content { includeGroup("net.essentialsx") } }
    maven("https://maven.enginehub.org/repo/") { content { includeGroupByRegex("com[.]sk89q.*") } }
    maven("https://mvn.lumine.io/repository/maven-public/") {
        content {
            includeModule("io.lumine", "Mythic-Dist")
            includeGroup("com.ticxo.modelengine")
        }
    }
    maven("https://repo.oraxen.com/releases") { content { includeGroup("io.th0rgal") } }
    maven("https://repo.nexomc.com/releases") { content { includeGroup("com.nexomc") } }
    maven("https://maven.citizensnpcs.co/repo") { content { includeGroup("net.citizensnpcs") } }
    maven("https://maven.playpro.com") { content { includeGroup("net.coreprotect") } }
    maven("https://repo.onarandombox.com/content/groups/public/") { content { includeGroupByRegex("org[.]mvplugins.*") } }
    maven("https://repo.extendedclip.com/releases/") { content { includeGroup("me.clip") } }
    maven("https://raw.githubusercontent.com/Shopkeepers/Repository/main/releases/") { content { includeGroup("com.nisovin.shopkeepers") } }
    maven("https://nexus.phoenixdevt.fr/repository/maven-public/") {
        content {
            includeGroup("net.Indyuce")
            includeModule("io.lumine", "MythicLib-dist")
        }
    }
}

dependencies {
    compileOnly("io.papermc.paper:paper-api:$paperApi")
    // Provided by the server, used to mirror the console log.
    compileOnly("org.apache.logging.log4j:log4j-core:2.24.1")

    // Optional integrations (softdepend): compile-time only.
    listOf(
        "com.github.MilkBowl:VaultAPI:1.7.1",
        "net.essentialsx:EssentialsX:2.21.2",
        "net.luckperms:api:5.4",
        "com.sk89q.worldedit:worldedit-core:7.3.10",
        "com.sk89q.worldedit:worldedit-bukkit:7.3.10",
        "com.sk89q.worldguard:worldguard-core:7.0.13",
        "com.sk89q.worldguard:worldguard-bukkit:7.0.13",
        "io.lumine:Mythic-Dist:5.14.0",
        "com.ticxo.modelengine:ModelEngine:R4.1.1",
        "io.th0rgal:oraxen:1.220.1",
        "com.nexomc:nexo:1.29.1",
        "beer.devs:itemsadder-api:4.0.17",
        "net.citizensnpcs:citizens-main:2.0.43-SNAPSHOT",
        "net.citizensnpcs:citizensapi:2.0.43-SNAPSHOT",
        "net.coreprotect:coreprotect:24.1",
        "org.mvplugins.multiverse.core:multiverse-core:5.8.2",
        "me.clip:placeholderapi:2.12.3",
        "com.github.decentsoftware-eu:decentholograms:2.10.2",
        "com.nisovin.shopkeepers:ShopkeepersAPI:2.28.1",
        "net.Indyuce:MMOItems-API:6.10.1-SNAPSHOT",
        "io.lumine:MythicLib-dist:1.7.1-SNAPSHOT",
    ).forEach { compileOnly(it) { isTransitive = false } }
}

tasks {
    compileJava {
        options.encoding = "UTF-8"
        options.release.set(21)
        options.compilerArgs.add("-Xlint:deprecation")
    }
    processResources {
        filteringCharset = "UTF-8"
        inputs.property("version", project.version)
        filesMatching("plugin.yml") {
            expand("version" to project.version)
        }
        // The web panel is plain HTML, CSS and JavaScript: it ships in the jar as is.
        from("panel") { into("web") }
        // Licensed pixel art, not part of this repository (see NOTICE.md). Optional at build time.
        from("art") { into("web") }
    }
}
