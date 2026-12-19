# NyxCore guide

NyxCore is a free web panel for your Minecraft server: live dashboard, players, console, server settings, audit log. It runs inside the plugin: no website to host, no account to create. It plugs into 17 popular plugins you may already have, from LuckPerms, WorldGuard and EssentialsX to MythicMobs, Shopkeepers and CoreProtect, each with its own management page, and Nyx Suite plugins add their own tabs to it.

Other guides:
- [Put the panel behind HTTPS](https-reverse-proxy.md) (domain, Caddy, nginx)
- [Hosted servers: Pterodactyl and similar panels](pterodactyl.md) (extra port)

## Requirements

- **Server:** Paper or Purpur 1.21.11, or Paper 26.2 / 26.3. Folia is not supported yet.
- **Java:** the version your server needs (Java 21 for 1.21.11, Java 25 for 26.x).
- **One free port** for the web panel (8199 by default). On a hosted server, ask for an extra port: see the Pterodactyl guide.
- **Internet, once (optional):** to download the official Minecraft item icons from Mojang. Without it, the panel shows plain icons.

## Install

1. Drop `NyxCore-1.4.0.jar` into `plugins/` (updating: replace the old jar, your settings stay).
2. Restart the server. The console shows `NyxCore 1.4.0 enabled - panel on http://...` and, if it found some, an `Integrations:` line and an `Integration pages:` line with the plugins it plugged into.
3. In game, type `/nyx panel` and click **[Open the panel]**. From the console, `/nyx panel` prints the link.

The link uses the address you joined the server with (for example `play.example.com` or an IP) and the panel port. On your own machine, that's it. To open the panel from another computer or a phone:
- open the panel port in your firewall, or add it as an allocation on your host;
- if the link still doesn't open (hosted server, reverse proxy, BungeeCord or Velocity), set `panel.public-url` to the address people will use (for example `http://123.45.67.89:8199`) and run `/nyx reload`.

For access over the Internet, use HTTPS (see the guide).

## How signing in works

- `/nyx panel` gives you a **single-use link**, valid for 2 minutes. Don't share it.
- Opening it starts a **panel session** for 12 hours. Sessions survive server restarts.
- Your rights in the panel are your in-game permissions, checked again every 30 seconds:
  - lose a permission in game, and the matching part of the panel closes within 30 seconds;
  - if you get banned, your sessions end.
- The console and RCON can also get a link. Their sessions have every right.
- Log out from the profile menu (top right). Admins can see and close sessions on the **Access** page, or with `/nyx sessions`.

### Passwords and tabs (optional)

By default there is no password: the link is enough. On the **Access** page, someone with every panel right can add:

- **A shared password.** Every operator can then open the panel address, type their name and this password, and get in without joining the game.
- **A personal password** for one person, operator or not. It replaces the shared one for that person. They can change it themselves from the Access page.
- **Closed tabs**, for one person or for everyone who comes in with the shared password: Players, Console, Performance, Settings, Modules, Integrations, Audit log. The tab disappears from their panel at once, and the server refuses its actions. **Details** goes further, for example seeing players without giving items, or opening Shopkeepers but not LuckPerms.
- **Ask for the password after `/nyx panel` too.** The link alone is then not enough. A link typed in the console never asks: that's your way back in.

Good to know:
- Closing a tab only takes rights away. Nobody ever gets more than their in-game permissions.
- The shared password proves that someone is an operator, not which one: whoever knows it can type another operator's name. Sessions opened with it can't change the Access page. Give personal passwords to know who did what.
- Someone who can run console commands can do anything on your server. Close **Console** for people you don't fully trust.
- Over plain HTTP, passwords travel unencrypted. Use HTTPS outside your own network.
- Offline rights are read from LuckPerms if you have it; without it, only operators can sign in while they're not in game.
- Locked out? Type `/nyx panel` in the console, or delete `plugins/NyxCore/access.json` and run `/nyx reload`.

## What's in the panel

| Page | What you can do |
| --- | --- |
| Home | One live tile per page, each with its own scene built from game blocks: TPS in large digits with a verdict, tick time, players, memory, the latest console line, loaded chunks and entities, the server list message, modules and detected plugins |
| Dashboard | TPS, MSPT and player history (30 min), loaded chunks and entities |
| Players | Everyone online with their real skin. Open a player for health, hunger, position, inventory and stats. From there: teleport to them, heal, message, give items, change game mode, kick. With the integrations: balance, groups, homes, warps, custom items and mobs (see below) |
| Console | Live server log with filters. Run commands. Select lines and ask **Nyxie**, the built-in help, to explain them |
| Settings | MOTD with live preview, max players, whitelist (on/off, add and remove players), 5 game rules on every world, automatic announcements |
| Audit log | Who did what from the panel, and when (also in `plugins/NyxCore/audit.log`) |
| Access | Who can open the panel, their passwords and tabs (full rights only), your own rights, and every open panel session |
| Performance | Server health at a glance, a real scan of every loaded chunk, the list of the worst chunks, a page for each chunk with its surroundings in 3D, what makes it lag in plain words, and safe fixes you can undo |
| Modules | The Nyx Suite plugins: a full management page for each one you have installed (NyxPack, NyxModels, NyxMobs), and what it does if you don't have it yet. Needs `nyxcore.panel.modules` |
| Integrations | The supported plugins found on your server, each with a button that opens its management page (see below); the others, with what their page would do once installed |

The panel is in **English, French, Spanish and German**. Each person can switch language from the profile menu.

The main pages each show a small scene built from game blocks, rendered in your browser. Without WebGL, or with `textures.download: false`, the pages work the same without the scenes. Prefer the previous interface? Set `panel.design: classic` in `config.yml`, run `/nyx reload` and reload the page.

## Integrations

NyxCore needs no other plugin. When one of these is installed and enabled, its management page opens from the **Integrations** tab; when it's not, nothing changes. Each page has its own permission, `nyxcore.panel.integ.<name>`, goes through the same checks as the rest of the panel and writes to the audit log. "Full rights" means a panel session that holds every panel permission.

| Plugin | What its page does | Kept for full rights |
| --- | --- | --- |
| **MythicMobs** | Create, edit and delete mobs, items, spawners, skills and drop tables; spawn or kill mobs, give items, control or visit spawners, cast skills, reload | Writing or casting lines that run commands or code |
| **ModelEngine** | View loaded models and animations in 3D, add or remove them on MythicMobs mobs, reload; find the entities wearing a model, teleport to them, remove the model or kill them | |
| **Citizens** | Create, rename, clone, move, spawn, despawn and delete NPCs; change their type or player skin, look-close and protection; teleport to them | Click commands |
| **Shopkeepers** | Every merchant of the server and what it sells. Create merchants, change their trades (game items, MMOItems, MythicMobs and Oraxen items, or the item in your hand), reorder and copy trades; rename, move, copy, open, close or delete a merchant, change its look, keep it for a permission; see them on a 3D map. Player-owned shops can be moved or closed, but their prices stay their owner's | |
| **MMOItems** | Browse items by type and tier; create, copy and delete them; change their name, look, tier, lore and number or on/off stats; give them. Abilities, elements and other settings the page doesn't show are never touched | |
| **Nexo**, **Oraxen**, **ItemsAdder** | Browse items, blocks and furniture; give, rename, edit the lore, delete or recolor them; create new ones with the **Atelier**; rebuild, reload or send the resource pack; copy glyph or emoji codes | |
| **WorldGuard** (with WorldEdit or FAWE) | Create regions from two corners or your WorldEdit selection, reshape or delete them; priority, parent, owners, members and every flag, world-wide flags included; teleport there | |
| **WorldEdit** | Preview, paste with rotation, rename and delete schematics; load or save your clipboard, set your selection; fill, replace or clear areas, and undo what was done from the panel (last 20 operations) | |
| **CoreProtect** | Search by player or area with time, action and block filters; see the changes on a 3D map; preview, roll back or restore; search container transactions | Purging old history |
| **Multiverse-Core** 5 | Create, import, load and unload worlds; PvP, difficulty, game mode, mob spawning and more; set the spawn point and teleport there | Deleting or regenerating a world |
| **EssentialsX** | Warps, kits and jails; send players to warps, give kits; players' homes, nickname and god mode; mute, jail, ban and unban | Muting, jailing or banning an operator or an exempt player |
| **Vault** (or VaultUnlocked) with an economy plugin | Money in circulation and the richest players; give, take or set a balance, even for offline players; Vault's providers, groups and prefixes (read only) | |
| **LuckPerms** | Group weights, prefixes, suffixes, display names and parents; permanent or temporary player groups; promote and demote on tracks; check permissions | Group and player permissions, meta, creating and deleting groups, the web editor |
| **PlaceholderAPI** | Test placeholders live, for a player if you like; installed expansions, reload, browse the eCloud | Enabling the eCloud, downloading and updating expansions |
| **DecentHolograms** | Create, move, enable, disable and delete holograms; edit lines, pages, click actions and display settings; teleport to them | Click actions that run commands |

The player pages gain tools too: each player's balance (Vault), warps, homes and nickname (EssentialsX), LuckPerms groups, MythicMobs, Oraxen and MMOItems items in the **Give** window, and **Spawn mob** next to a player.

Good to know:
- **Groups:** without full rights, you can only give or remove groups weaker than your own strongest group (LuckPerms weight), so nobody can promote themselves or a friend above their own rank. Sessions with full rights, the console and RCON can change any group.
- **Money on the player page:** amounts go from 0.01 to 1,000,000,000; taking more than a player has is refused.
- **Spawn mob on the player page:** 10 at most, three blocks in front of the player (the MythicMobs page allows up to 50, also at coordinates). On a peaceful server (or with `spawn-monsters=false`), hostile mobs vanish at once: the panel tells you.
- **Actions that use your position, selection, clipboard or inventory** (teleport to something, "move here", WorldEdit, kits made from your inventory) need your own player to be in game.
- **Monsters as merchants:** Shopkeepers refuses them in a peaceful world. Pick another look or raise the difficulty.
- **MMOItems as a price:** a trade wants the exact same item. Avoid items with random stats on the price side; as the item sold, they're fine.
- Tested on Paper 1.21.11 with Shopkeepers 2.28.1, MythicMobs 5.14.0, ModelEngine 4.1.1, Citizens 2.0.43, Nexo 1.29.1, Oraxen 1.220.1, ItemsAdder 4.0.18, WorldGuard 7.0.17 with WorldEdit 7.4.2, CoreProtect 24.1, Multiverse-Core 5.8.2, EssentialsX 2.22.0, VaultUnlocked 2.20.3, LuckPerms 5.5.71, PlaceholderAPI 2.12.3 and DecentHolograms 2.10.2. FastAsyncWorldEdit is recognized but was not tested.

### Atelier: create custom items without touching files (Oraxen, Nexo, ItemsAdder)

The **Create** tab of the Oraxen, Nexo and ItemsAdder pages walks you through five steps:

1. **Model**: a flat item (like a gem), an item held in hand (tools, weapons), a full block (one texture, or top, side and bottom), or a 3D model (your Blockbench "Java Block/Item" `.json`, or a model already in the pack).
2. **Texture**: drop a PNG on each slot, or pick a texture that is already in the pack. Animated strips work.
3. **Preview**: the item in 3D, turned with the mouse, in the world (an ore in stone, furniture on a floor with its hitbox), its inventory icon and its in-game tooltip. Problems are listed before anything is written (wrong size, model past the game's limits, rotations the game refuses).
4. **Type**: item, block, ore, furniture, tool, weapon or armor; only what the plugin can do is offered.
5. **Settings**: only the useful ones (hardness, best tool, drops and Fortune for an ore, hitbox, seat, light and placement for furniture, tier and durability for tools and weapons, worn texture for armor). The YAML that will be written is shown live.

**Create** writes the plugin's own YAML (in `items/nyxcore.yml` for Oraxen and Nexo, `contents/nyxcore/configs/nyxcore.yml` for ItemsAdder), saves the textures and the model in the plugin's pack folder, and reloads the plugin (`oraxen reload all`, `nexo reload`, `iazip`). Every creation goes to the audit log. Ore generation in the world is only offered with ItemsAdder: Oraxen and Nexo have none of their own.

It needs the page permission (`nyxcore.panel.integ.oraxen`, `.nexo` or `.itemsadder`) plus `nyxcore.panel.items.create`. Tested on Paper 1.21.11 with Oraxen 1.214.0 and 1.220.1, Nexo 1.29.1 and ItemsAdder 4.0.18.

**Recolor**: every texture slot of the Atelier, and every item of the Oraxen, Nexo and ItemsAdder pages, has a **Recolor** button. It finds on its own what to recolor (the blade and not the wooden handle, the gem and not its outline, the ore spots and not the stone), keeps the shading and the transparency, and shows before and after side by side. If it picks the wrong part, switch to **Manual** and click the colors to include. It runs in your browser: no AI, nothing sent anywhere. Recoloring an item creates a new item (same model, same type, new id); the original is never changed. Recolor an ore that drops a gem of the plugin and the gem follows in the same color: the Atelier creates both, and the new ore drops the new gem. Note: Oraxen, Nexo and ItemsAdder all store custom blocks in note blocks, so running two of them on one server can mix their blocks up; the Atelier warns you when that is the case.

## Performance

The **Performance** tab shows how the server is doing (TPS, tick time, memory, view and simulation distance, entities, loaded chunks) with a plain verdict for each.

**Scan** listens to the server for 30 seconds to 2 minutes (redstone, hoppers, pistons, spawns, drops, explosions), then counts mobs and active blocks chunk by chunk, a few per tick so the scan doesn't cause the lag it looks for. The chunks are ranked in a list, from most to least costly. Click a chunk to open its page: the real terrain of the chunk and its neighbours in 3D with markers, what is inside right now, its busiest spots with their coordinates, what weighs on it and what to do.

**Optimize** is safe and reversible, nothing is deleted:

- Extra mobs of each kind go to rest (6 of each kind stay active). Named, tamed, leashed or ridden mobs and bosses are never touched. A resting mob wakes up as soon as it is hit or talked to.
- Hoppers act once per second and spawners once every 30 seconds in that chunk.
- Redstone is never touched, so a machine can't break: the page shows you where it runs.
- **Merge items** groups identical items on the ground and experience orbs. Nothing is lost.
- If the simulation distance is high, one button lowers it to 6 until the next restart, and another puts it back.

Everything is undone in one click, chunk by chunk or all at once, and optimizations survive a restart (`plugins/NyxCore/performance.yml`).

## Nyxie can act for you

Nyxie, the assistant in the bottom corner, explains pages and console lines. She can also **do things for you**: write what you want, in English, French, Spanish or German.

```text
give 16 diamonds to Lunaria          donne 16 diamants à Lunaria
put Kryos in creative                da 500 $ a Mira_
give $500 to Mira_                   gib Kryos die Gruppe vip für 7 Tage
add group vip to Kryos for 7 days    disable pvp in region spawn
send Kryos to warp spawn             spawn 2 SkeletalKnight next to Lunaria
```

On a player's page you don't need the name: "heal him", "give him 16 diamonds". Nyxie checks first (the player is online, the item exists, the plugin is there, you have the right), then shows the action on a card: **nothing happens until you click Confirm**. The action uses the same rights and checks as the buttons, and the audit log marks it "via Nyxie". Her answers are built into the panel: nothing is sent anywhere.

## Commands

| Command | Permission | What it does |
| --- | --- | --- |
| `/nyx panel` | `nyxcore.panel` | Single-use link to the panel |
| `/nyx reload` | `nyxcore.admin` | Reload `config.yml` (the web server restarts by itself if the port or address changed) |
| `/nyx sessions` | `nyxcore.admin` | List open panel sessions |
| `/nyx sessions close <name\|all>` | `nyxcore.admin` | Close the sessions of a player, or all of them |

## Permissions

Every permission is given to operators by default. To open the panel to your staff without making them operators, give the permissions with your permissions plugin.

| Permission | Gives access to |
| --- | --- |
| `nyxcore.panel` | Open the panel (`/nyx panel`) |
| `nyxcore.panel.players` | See the players, their inventory and stats |
| `nyxcore.panel.players.manage` | Teleport to, heal, message and kick players |
| `nyxcore.panel.players.give` | Give items to players |
| `nyxcore.panel.players.gamemode` | Change the game mode of players |
| `nyxcore.panel.players.money` | Give or take money (Vault) |
| `nyxcore.panel.players.groups` | Add or remove LuckPerms groups, only groups weaker than your own |
| `nyxcore.panel.regions` | See WorldGuard regions and switch their PvP and build flags |
| `nyxcore.panel.mobs` | Spawn MythicMobs mobs next to players |
| `nyxcore.panel.console` | Read the console |
| `nyxcore.panel.console.execute` | Run commands from the panel |
| `nyxcore.panel.settings` | Change the MOTD, game rules, whitelist and announcements; see and close panel sessions |
| `nyxcore.panel.audit` | Read the audit log |
| `nyxcore.panel.modules` | Use the tabs of installed Nyx Suite plugins |
| `nyxcore.panel.integ.<name>` | Open one integration page: `mythicmobs`, `modelengine`, `citizens`, `nexo`, `oraxen`, `itemsadder`, `worldguard`, `worldedit`, `coreprotect`, `multiverse`, `essentials`, `vault`, `luckperms`, `placeholderapi`, `decentholograms`, `shopkeepers`, `mmoitems` |
| `nyxcore.panel.perf` | See the Performance page and scan the server |
| `nyxcore.panel.perf.fix` | Apply and undo optimizations from the Performance page |
| `nyxcore.panel.items.create` | Create custom items, blocks and furniture with the Atelier (Oraxen, Nexo, ItemsAdder pages; also needs the page permission) |
| `nyxcore.admin` | `/nyx reload` and `/nyx sessions` |

Example with LuckPerms, for moderators who can see players, kick them and read the console:

```text
/lp group moderator permission set nyxcore.panel true
/lp group moderator permission set nyxcore.panel.players true
/lp group moderator permission set nyxcore.panel.players.manage true
/lp group moderator permission set nyxcore.panel.console true
```

## Configuration

Everything is in `plugins/NyxCore/config.yml`, with a comment on each line. Run `/nyx reload` after a change.

| Key | Default | Meaning |
| --- | --- | --- |
| `panel.port` | `8199` | Port of the web panel. Two servers on one machine need two ports |
| `panel.bind` | `""` | Address to listen on. Empty = every address; `127.0.0.1` = this machine only (behind a proxy) |
| `panel.public-url` | `""` | Address written in the `/nyx panel` link. Empty = the address the player joined with, plus `panel.port` (from the console, or behind BungeeCord / Velocity: `server-ip`, else `localhost`). Set it for HTTPS, a reverse proxy, a hosted server or a proxy network |
| `panel.secure-cookie` | `auto` | Cookie sent over HTTPS only. `auto` = on when `public-url` starts with `https://` |
| `panel.trust-proxy` | `false` | Read the visitor's IP from `X-Forwarded-For`, from trusted proxies only |
| `panel.trusted-proxies` | `[]` | Proxy addresses besides this machine |
| `panel.lock-session-ip` | `auto` | A session works only from the address that opened it. `auto` = on over plain HTTP |
| `panel.language` | `en` | Default language of the panel and of the plugin messages: `en`, `fr`, `es` or `de` |
| `panel.server-name` | `""` | Name at the top of the panel. Empty = first line of your MOTD |
| `panel.design` | `new` | Look of the panel. `new` = the redesigned panel with its 3D scenes; `classic` = the previous interface. Run `/nyx reload`, then reload the page |
| `panel.link-seconds` | `120` | How long a `/nyx panel` link stays valid |
| `panel.session-hours` | `12` | How long a panel session lasts |
| `announcements.*` | off | Automatic announcements. Easier to set from Settings in the panel |
| `textures.download` | `true` | Download the Minecraft icons from Mojang on first start |

## Security

- Links are single-use and random (192 bits). Sessions are kept as hashes only: `sessions.json` never holds a usable cookie.
- The session cookie is `HttpOnly` and `SameSite=Strict`, and `Secure` behind HTTPS. Every change made from the panel needs a special header that other websites cannot send.
- After 10 wrong links in 10 minutes, an address is refused for a while. A real link always works, even from a shared address.
- Passwords are never stored: only a salted PBKDF2-SHA512 hash, in `access.json`. After 10 wrong passwords in 10 minutes, an address is refused for a while; `/nyx panel` keeps working. The answer never tells whether the name or the password was wrong.
- What you can do follows your permissions, checked every 30 seconds, minus the tabs closed on the Access page (checked on every request).
- You can't give technical items from the panel (command blocks, barriers, spawners, structure blocks…). Item amounts are capped at a full inventory.
- Integration pages have one permission each and write to the audit log. The riskiest actions (anything that runs commands, deleting worlds, purging history, editing LuckPerms permissions) are kept for sessions with every panel permission.
- MOTD and announcements accept colors and styles only. No click events, so no hidden commands.
- The panel page loads nothing from other websites, except player skins from Mojang's skin server (strict Content Security Policy). It can't be shown inside another site.
- Panel links typed in the console are hidden on the Console page.
- Every action is written to the audit log, including those confirmed on a Nyxie card ("via Nyxie"). `audit.log` rotates at 5 MB and keeps 10 archives.
- **No statistics, no update check.** NyxCore's own outside connections all go to Mojang: one download of the game textures on first start, and the skins of online players, fetched by the server for the 3D view (`textures.download: false` turns both off). Browsers also load player heads straight from Mojang. Tools of other plugins keep their own connections (LuckPerms web editor, PlaceholderAPI eCloud).

## Files

| File | Content |
| --- | --- |
| `plugins/NyxCore/config.yml` | Settings (and the MOTD saved from the panel) |
| `plugins/NyxCore/access.json` | Passwords (hashes) and closed tabs. Created when you set the first one |
| `plugins/NyxCore/sessions.json` | Open panel sessions (hashes, names, expiry) |
| `plugins/NyxCore/audit.log` | Audit log, plus `audit-<date>.log` archives |
| `plugins/NyxCore/textures/<version>/` | Minecraft icons downloaded from Mojang. Delete the folder to download them again |

## FAQ and troubleshooting

**The console says "port 8199 is already used".**
Another program, or a second server on the same machine, uses that port. Set another `panel.port` in `config.yml`, then run `/nyx reload`.

**The link works on my PC but not from my phone or another computer.**
The link uses the address you joined with and the panel port: that port must be open (firewall or host allocation). On a hosted server, behind a proxy, or if the console warns that your join address does not resolve, set `panel.public-url` to your server's address and port, then `/nyx reload`.

**"This link has already been used or has expired."**
Links work once, for 2 minutes. Type `/nyx panel` again.

**"Your panel session has ended."**
The session expired after 12 hours, was closed by an admin, or the player was banned. With `lock-session-ip`, it also ends when your address changes. Type `/nyx panel` again.

**Items show letters instead of icons.**
The Minecraft icons are not downloaded yet: no Internet on the server, or `textures.download: false`. The console says `Minecraft textures ready` once they are. Reload the panel page after that.

**I installed EssentialsX (or LuckPerms, WorldGuard…) but its tools don't show.**
NyxCore looks for them when it starts. Check the console line `Integrations:` after a restart: the plugin must be enabled (no error at its own start). For money, Vault needs an economy plugin behind it (EssentialsX has one). The tools also need their permission (see Permissions).

**Players have default skins (Steve, Alex, Ari…).**
Your server is in offline mode: players have no skin of their own, so the panel shows the default skin the game gives each of them, the same one you see in game. On an online-mode server, it shows their real skins.

**Can my staff use the panel without being operators?**
Yes: give them `nyxcore.panel` plus the rights they need (see Permissions). You can also give them a personal password and close some tabs on the Access page.

**Can I edit my server's files from the panel?**
No. NyxCore has no file manager, on purpose: use the one of your host.

**I use BungeeCord or Velocity.**
Install NyxCore on each backend server, each with its own port.

**I'm behind Cloudflare or another proxy.**
Set `trust-proxy: true` and add the proxy addresses to `trusted-proxies`. Otherwise the audit log shows the proxy's address.

**Does it work on Folia?**
Not yet.

## Support

Open an [issue](../../../issues) or a ticket on [Discord](https://discord.gg/95yvtPu4wk), with your server version and the console lines that mention NyxCore.
