<div align="center">

<img src=".github/media/cover.jpg" alt="NyxCore, your Minecraft server in your browser" width="100%">

<br><br>

[![Build](../../actions/workflows/build.yml/badge.svg)](../../actions/workflows/build.yml)
![Paper](https://img.shields.io/badge/Paper-1.21.11_to_26.3-e48ef0?style=flat-square&labelColor=15111b)
![Java](https://img.shields.io/badge/Java-21-f5c74b?style=flat-square&labelColor=15111b)
![Dependencies](https://img.shields.io/badge/runtime_dependencies-0-55d65c?style=flat-square&labelColor=15111b)
[![License](https://img.shields.io/badge/license-GPL--3.0-9a8fa8?style=flat-square&labelColor=15111b)](LICENSE)
[![Discord](https://img.shields.io/badge/Discord-join-5865f2?style=flat-square&labelColor=15111b)](https://discord.gg/95yvtPu4wk)

**[Features](#features)** · **[Install](#install)** · **[Under the hood](#under-the-hood)** · **[Guide](docs/guide.md)** · **[Build](#build-from-source)** · **[Roadmap](#roadmap)**

</div>

<br>

Type `/nyx panel` in game, click the link, and your whole server opens in a browser tab: performance, players, console, settings, and a management page for 17 popular plugins.

There is no website to host and no account to create. The web server, the interface and its 3D scenes all live inside one jar.

<br>

<div align="center">
<img src=".github/media/home.gif" alt="The home page: one live tile per page, each with its own scene built from Minecraft blocks" width="88%">
</div>

<br>

## Features

### Find the lag, then fix it

NyxCore listens to the server, scans every loaded chunk a few per tick, and ranks them from most to least costly. Open the worst one in 3D: every cause is pinned where it stands. One click puts extra mobs to rest and slows hoppers and spawners down. Nothing is deleted, redstone is never touched, and everything can be undone.

<div align="center">
<img src=".github/media/performance.gif" alt="The Performance page: the heaviest chunk in 3D, with its causes and a button to optimize it" width="88%">
</div>

### Every player, one click away

Their real skin in 3D, health, hunger, inventory and stats. Give items from a searchable list with the game's own icons, heal, teleport, message, change game mode, or kick with a reason.

<div align="center">
<img src=".github/media/players.gif" alt="The Players page: each player in 3D with their inventory" width="88%">
</div>

<br>

<div align="center">
<img src=".github/media/in-game.gif" alt="In-game captures: the panel link in chat, items received, health restored, creative mode, announcements and a kick message" width="88%">
</div>

### A console that explains itself

The live server log, with filters and quick commands. Select a few lines and ask **Nyxie**, the built-in assistant, what they mean.

<div align="center">
<img src=".github/media/console.gif" alt="The Console page: select lines and Nyxie explains them" width="88%">
</div>

Nyxie also acts for you. Write `give 16 diamonds to Lunaria` in English, French, Spanish or German: she checks the player, the item and your rights, then shows a card. Nothing happens until you confirm. Her answers are built into the panel, so nothing leaves your server.

<div align="center">
<img src=".github/media/nyxie.jpg" alt="Nyxie runs a health check, prepares an action to confirm and reads console lines" width="88%">
</div>

### Your plugins, in the panel

NyxCore detects the plugins you already run and gives each one a real management page. Create a WorldGuard region, edit a MythicMobs mob, roll back a grief with CoreProtect, or build a custom Nexo item from a texture, without opening a config file.

<div align="center">
<img src=".github/media/integrations.gif" alt="The Integrations page: detected plugins, each with its own management page" width="88%">
</div>

<details>
<summary><b>All 17 integrations</b></summary>
<br>

| Plugin | What its page does |
| --- | --- |
| **MythicMobs** | Create and edit mobs, items, spawners, skills and drop tables; spawn mobs, give items |
| **ModelEngine** | View models and animations in 3D, assign them to MythicMobs mobs |
| **Citizens** | Create, edit, move and delete NPCs, with their skin and click commands |
| **Shopkeepers** | Every merchant and its trades, on a 3D map |
| **MMOItems** | Browse, create, edit and give items |
| **Nexo**, **Oraxen**, **ItemsAdder** | Browse, give, edit and recolor items; create new ones with the Atelier; rebuild the pack |
| **WorldGuard** | Create and reshape regions; priority, owners, members and every flag |
| **WorldEdit** | Preview and paste schematics; fill, replace or clear areas, and undo |
| **CoreProtect** | Search, see the changes on a 3D map, preview, roll back or restore |
| **Multiverse-Core** | Create, import, load and configure worlds |
| **EssentialsX** | Warps, kits, jails, homes, mutes and bans |
| **Vault** | Balances, payments and the richest players |
| **LuckPerms** | Groups, weights, prefixes, tracks and player groups |
| **PlaceholderAPI** | Test placeholders live, manage expansions |
| **DecentHolograms** | Create, edit, move and delete holograms |

All of them are optional. NyxCore runs fine on its own, and each page has its own permission. The MMOItems page was written against the public MMOItems API and has not been tried with the plugin itself yet.

</details>

### The rest of the server

<table>
<tr>
<td width="50%"><img src=".github/media/dashboard.jpg" alt="The Dashboard: TPS, tick time, players and the last 30 minutes"></td>
<td width="50%"><img src=".github/media/settings.jpg" alt="The Settings page: MOTD preview, announcements and game rules"></td>
</tr>
<tr>
<td><b>Dashboard.</b> TPS, tick time, players and memory, updated every 2 seconds, with a 30-minute history.</td>
<td><b>Settings.</b> MOTD with a live preview, whitelist, game rules and automatic announcements.</td>
</tr>
</table>

<br>

## Install

<div align="center">
<img src=".github/media/install.jpg" alt="Drop the jar, type /nyx panel, click the link" width="88%">
</div>

1. Download the jar from [BuiltByBit](https://builtbybit.com/resources/nyxcore-web-panel-for-your-server.136622/), free, and drop it in `plugins/`.
2. Restart the server.
3. Type `/nyx panel` in game and click the link.

| Requirement | |
| --- | --- |
| **Server** | Paper or Purpur 1.21.11, Paper 26.2 or 26.3. Folia is not supported yet |
| **Java** | 21 for 1.21.11, 25 for 26.x: whatever your server already uses |
| **Network** | One free port for the panel, `8199` by default |

The current download is **1.3.1**. This repository holds **1.4.0**, the next version: optional passwords, and the Shopkeepers and MMOItems pages. See the [changelog](CHANGELOG.md).

On a hosted server or behind a domain, follow the [Pterodactyl](docs/pterodactyl.md) or [HTTPS](docs/https-reverse-proxy.md) guide.

<br>

## Commands and permissions

| Command | Permission | What it does |
| --- | --- | --- |
| `/nyx panel` | `nyxcore.panel` | Gives you a single-use link to the panel |
| `/nyx reload` | `nyxcore.admin` | Reloads `config.yml` |
| `/nyx sessions` | `nyxcore.admin` | Lists open panel sessions |
| `/nyx sessions close <name\|all>` | `nyxcore.admin` | Closes them |

Operators have every permission by default. To open part of the panel to your staff, give them `nyxcore.panel` and only the pages they need:

```text
/lp group moderator permission set nyxcore.panel true
/lp group moderator permission set nyxcore.panel.players true
/lp group moderator permission set nyxcore.panel.players.manage true
/lp group moderator permission set nyxcore.panel.console true
```

The full list is in the [guide](docs/guide.md#permissions).

<br>

## Configuration

Every line of `config.yml` is commented. The part you are most likely to change:

```yaml
panel:
  # Port of the built-in web server. Two servers on one machine need two ports.
  port: 8199
  # Empty = every address. 127.0.0.1 = this machine only, behind a reverse proxy.
  bind: ""
  # Address written in the /nyx panel link. Set it for HTTPS or a hosted server.
  public-url: ""
  # en, fr, es or de. Each person can switch in the panel.
  language: en
  # How long a link can be used, and how long a session lasts.
  link-seconds: 120
  session-hours: 12
```

<br>

## Under the hood

About 19,500 lines of Java and a framework-free front end, with no library shaded into the jar.

```mermaid
flowchart LR
    B["Browser<br>HTML, CSS, JS, three.js"] -- "JSON over HTTP" --> W["web<br>JDK HttpServer<br>virtual threads"]
    W --> A["Auth and Access<br>links, sessions, rights"]
    A --> P["Api and integration pages"]
    P -- "sync()" --> M["Main server thread<br>Paper API"]
    M --> S["data<br>sampler, console, audit log"]
```

| Choice | Why |
| --- | --- |
| **JDK `HttpServer` on virtual threads** | A real web server without shipping one. Nothing to relocate, nothing to clash with other plugins |
| **One door to the main thread** | Requests run off-thread and reach the Paper API only through `NyxCore.sync`, so a slow browser never holds a tick |
| **A scan that doesn't cause lag** | Chunks are counted a few per tick, and the terrain shown in 3D is read from asynchronous chunk snapshots |
| **Optional integrations** | Each bridge loads only when its plugin is there. NyxCore compiles against 17 APIs and needs none of them |
| **Textures from the source** | No Minecraft texture is in this repository. The plugin downloads the ones it draws from Mojang, once, on first start |

**Security.** A panel that can run commands has to be careful:

- Links carry 192 random bits, work once and expire after 2 minutes.
- Sessions are stored as SHA-256 hashes, so `sessions.json` never holds a usable cookie.
- Rights follow in-game permissions and are checked again every 30 seconds. Ban someone and their sessions end.
- Cookies are `HttpOnly` and `SameSite=Strict`. Every write needs a custom header that other websites cannot send.
- Passwords are optional, hashed with PBKDF2-SHA512 (210,000 rounds, one salt each), and repeated failures lock an address out.
- A strict Content Security Policy keeps the page from loading anything from other sites, except player skins from Mojang.
- Every action lands in an audit log. No statistics, no update check.

<details>
<summary><b>Project layout</b></summary>
<br>

```text
src/main/java/fr/nyxstudio/nyxcore/
├── web/            HTTP server, API, sign-in, access control, rate limiting
├── data/           sampler, console buffer, audit log, announcements, textures
├── perf/           chunk scan, causes, reversible optimizations
└── integrations/   bridges to other plugins, and one class per management page
panel/
├── v2/             the current interface: shell, pages, 3D engine
├── x/              integration pages, shared 3D maps and model viewer
├── assistant/      Nyxie
└── i18n/           English, French, Spanish, German
```

</details>

<br>

## Build from source

You need a JDK 21. Every integration API comes from a public Maven repository.

```bash
./gradlew build
```

The jar lands in `build/libs/`. Some pixel-art icons cannot be redistributed as source and are not in this repository, so a jar built from source shows the panel without them. See [NOTICE](NOTICE.md).

<br>

## Roadmap

- [ ] Folia support
- [ ] Validate the MMOItems page against the plugin itself
- [ ] A relay for hosts that cannot open a second port
- [ ] Pages for the next Nyx plugins: ranks, moderation, network and NPCs

Found a bug or missing something? [Open an issue](../../issues).

<br>

## License

The code is under the [GNU GPL v3](LICENSE). Artwork, fonts and logos have their own terms, listed in [NOTICE](NOTICE.md).

NyxCore is not an official Minecraft product. It is not approved by or associated with Mojang or Microsoft.

<br>

<div align="center">

<a href="https://discord.gg/95yvtPu4wk"><img src=".github/media/discord.jpg" alt="Join the NyxStudio Discord" width="88%"></a>

<br><br>

Made by **Hugo Renaud**, [NyxStudio](https://discord.gg/95yvtPu4wk)

</div>
