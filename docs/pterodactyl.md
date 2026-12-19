# NyxCore on a hosted server (Pterodactyl and similar panels)

Most Minecraft hosts run your server in a container with one port: the game port. The NyxCore panel needs a second port, because the game port cannot serve web pages.

## 1. Get a second port (an "allocation")

- **Host with a self-service panel (Pterodactyl, Pelican, Multicraft…):**
  1. Open your server, then **Network** (sometimes **Ports** or **Allocations**).
  2. Click **Create allocation** (or **Add port**).
  3. Note the new port, for example `25607`.
- **No such button:** ask your host's support for "one extra port (allocation) for a web panel plugin". Most hosts add it for free.
- **Your own Pterodactyl:** in the admin area, add a port to the node, then assign it to the server under **Build configuration → Additional allocations**.

## 2. NyxCore settings

In `plugins/NyxCore/config.yml`:

```yaml
panel:
  # the extra port you got
  port: 25607
  # keep empty inside a container: listen on every address
  bind: ""
  # the address players will open: the server's IP (or domain) and the extra port
  public-url: "http://123.45.67.89:25607"
```

Run `/nyx reload`, then `/nyx panel` in game. The link must use the address and port above.

## 3. If it doesn't open

- **Wrong port:** check that the link uses the extra port, not the game port.
- **The page never loads:**
  - check that the allocation is assigned to this server (not just created on the node);
  - restart the server once after adding it, as some panels only open the port at start-up.
- **"Cannot start the panel web server: port … is already used" in the console:** another service already uses that port. Pick another allocation, set it as `panel.port`, then run `/nyx reload`.

## HTTPS on a hosted server

Hosts rarely let you run a proxy next to the server. You have two options:

- point a domain to the host and use the host's own "web proxy / subdomain" feature if it has one;
- run a reverse proxy on another machine you own (see `https-reverse-proxy.md`) and set `public-url` to its `https://` address.

Plain HTTP works, but the link and cookie then travel unencrypted: avoid opening the panel on public Wi-Fi in that case.
