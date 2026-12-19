# Put the NyxCore panel behind HTTPS

NyxCore's built-in web server speaks plain HTTP. That is fine on your own machine or a private network. If you open the panel from the Internet, put it behind a reverse proxy that adds HTTPS. The panel link and session cookie then travel encrypted, and the cookie is marked `Secure`.

You need:

- a domain or subdomain pointing to your machine, for example `panel.example.com`;
- ports 80 and 443 open on the machine running the proxy.

## 1. NyxCore settings

In `plugins/NyxCore/config.yml`:

```yaml
panel:
  port: 8199
  # only the proxy (same machine) can reach the panel directly
  bind: "127.0.0.1"
  # the address written in the /nyx panel link
  public-url: "https://panel.example.com"
  # auto = Secure cookie as soon as public-url starts with https://
  secure-cookie: auto
  # read the visitor IP from the proxy (audit log, sessions)
  trust-proxy: true
```

Then run `/nyx reload`. The web server restarts on its own when the port or the address changes.

If the proxy runs on another machine, keep `bind: ""` and allow port 8199 only from the proxy's address in your firewall. Also add the proxy's address to `trusted-proxies` (for example `trusted-proxies: ["10.0.0.5"]`): NyxCore only reads `X-Forwarded-For` from this machine and the addresses listed there.

## 2a. Caddy (simplest: certificates are automatic)

`Caddyfile`:

```caddyfile
panel.example.com {
    reverse_proxy 127.0.0.1:8199
}
```

Caddy gets and renews the HTTPS certificate by itself. It also sends `X-Forwarded-For`.

## 2b. nginx (with Let's Encrypt / certbot)

```nginx
server {
    listen 443 ssl http2;
    server_name panel.example.com;

    ssl_certificate     /etc/letsencrypt/live/panel.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/panel.example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:8199;
        proxy_set_header Host $host;
        # overwrite (not append): the panel then sees the real visitor address
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
    }
}

server {
    listen 80;
    server_name panel.example.com;
    return 301 https://$host$request_uri;
}
```

Get the certificate with `certbot --nginx -d panel.example.com`.

## 3. Check

1. Type `/nyx panel` in game.
2. The link must start with `https://panel.example.com/login?t=`.
3. Open it: you land on the panel.
4. In **Access & roles → Open sessions**, the IP shown is yours, not the proxy's (`127.0.0.1`).

## Good to know

- Only set `trust-proxy: true` behind a proxy you control. Otherwise anyone could put a fake address in the audit log.
- Links are single-use and expire after 2 minutes; sessions last 12 hours and survive a server restart. Close any of them in **Access & roles**, or with `/nyx sessions close <name|all>`.
- Passwords are optional and off by default. When you set one, only a salted hash is stored, and HTTPS is what keeps it private on the way.
