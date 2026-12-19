/* NyxCore — l'accès au panneau (1.4) : l'écran de connexion (pseudo + mot de passe), les mots de passe (un commun aux
   opérateurs, un par personne) et les onglets ouverts à chacun. Demandes d'acheteurs, 2026-12.
   Côté plugin : Access.java (access.json), POST /login, GET /signin, /api/access. Textes : x/access.i18n.js ; styles :
   x/access.css. Commun aux deux designs : le nouveau pose ces morceaux dans v2/pages/acces.js et v2/pages/connexion.js,
   l'ancien dans V.acces et V.connexion (app.js appelle ACC.classic()).

   Un onglet fermé = des droits coupés ("console.*" coupe console et console.execute). Couper ne fait que retirer : on
   n'a jamais plus que ses permissions nyxcore.panel.* en jeu. */
"use strict";

const ACC = {
  data: null,        // GET /api/access
  sel: "shared",     // personne choisie : uuid, ou "shared" (le mot de passe commun)
  more: null,        // onglet dont le détail est ouvert
  signin: null,      // GET /signin : { password, language }
  seq: 0,
  mode: "team",      // nouveau design : « team » ou « mine »

  /** Les onglets qu'on peut fermer : page, icône (celle de la barre), droits coupés, droits couverts. */
  TABS: [
    { id: "players", label: "page.joueurs", icon: "totem_of_undying", off: ["players.*", "mobs"], has: (r) => r === "players" || r.startsWith("players.") || r === "mobs", base: "players" },
    { id: "console", label: "page.console", icon: "writable_book", off: ["console.*"], has: (r) => r === "console" || r.startsWith("console."), base: "console" },
    { id: "perf", label: "page.perf", icon: "spyglass", off: ["perf.*"], has: (r) => r === "perf" || r.startsWith("perf."), base: "perf" },
    { id: "settings", label: "tab.reglages", icon: "comparator", off: ["settings"], has: (r) => r === "settings" },
    { id: "modules", label: "page.modules", icon: "chest_minecart", off: ["modules"], has: (r) => r === "modules" },
    { id: "integrations", label: "page.integrations", icon: "nether_star", off: ["integ.*", "items.*", "regions"], has: (r) => r.startsWith("integ.") || r.startsWith("items.") || r === "regions" },
    { id: "audit", label: "page.journal", icon: "book", off: ["audit"], has: (r) => r === "audit" },
  ],
  /** Page du panneau → est-elle ouverte à cette session ? (les pages inconnues, l'accueil et le tableau le sont toujours) */
  pageOpen(page) {
    if (api.mode !== "live") return true;
    const need = { joueurs: "players", joueur: "players", console: "console", perf: "perf", reglages: "settings", modules: "modules", module: "modules", journal: "audit" }[page];
    if (need) return api.can(need);
    return page !== "integrations" || api.me.rights.some((r) => r.startsWith("integ.") || r === "regions" || r === "items.create");
  },
  /** Peut-on régler l'accès des autres ? (tous les droits, et pas entré par le mot de passe commun) */
  full: () => api.mode === "demo" || (api.mode === "live" && !!api.me.full),
  rights() { return (this.data && this.data.rights) || RIGHTS; },

  /* ---------- calculs ---------- */
  cut(off, r) { return off.some((o) => o === r || (o.endsWith(".*") && (r === o.slice(0, -2) || r.startsWith(o.slice(0, -1))))); },
  person() { return this.sel === "shared" ? null : (this.data?.people || []).find((p) => p.uuid === this.sel) || null; },
  off() { const p = this.person(); return p ? p.off : this.data?.sharedOff || []; },
  /** Les droits d'un onglet que cette personne a par ses permissions en jeu (tous quand on ne sait pas). */
  given(tab, p) { const all = this.rights().filter(tab.has); return p && p.rights ? all.filter((r) => p.rights.includes(r)) : all; },
  /** État d'un onglet : on, part, off, ou lock (pas dans ses permissions en jeu). */
  state(tab, off, p) {
    const mine = this.given(tab, p), shown = mine.filter((r) => this.listed(tab, r, off));
    if (!mine.length || (tab.base && !mine.includes(tab.base))) return { st: "lock" };
    const open = mine.filter((r) => !this.cut(off, r));
    if (!open.length || (tab.base && this.cut(off, tab.base))) return { st: "off" };
    const n = shown.filter((r) => !this.cut(off, r)).length;
    return open.length < mine.length ? { st: "part", n, m: shown.length } : { st: "on" };
  },
  /** Droits montrés dans le détail d'un onglet : pour les intégrations, seulement les plugins branchés (ou déjà coupés). */
  listed(tab, r, off) {
    if (tab.id !== "integrations" || api.mode !== "live" || !r.startsWith("integ.")) return true;
    return (api.integ.pages || []).includes(r.slice(6)) || off.includes(r);
  },
  closedCount(off, p) {
    let closed = 0, part = 0;
    for (const tab of this.TABS) { const s = this.state(tab, off, p).st; if (s === "off") closed++; else if (s === "part") part++; }
    return { closed, part };
  },
  /** Ferme ou rouvre un onglet entier. */
  toggleTab(off, tab, open) {
    const rest = off.filter((o) => !(tab.off.includes(o) || tab.has(o.replace(/\.\*$/, ""))));
    return open ? rest : [...rest, ...tab.off];
  },
  /** Coupe ou rend un seul droit ; un droit rendu défait d'abord la coupure de famille qui le couvrait. */
  toggleRight(off, r) {
    if (!this.cut(off, r)) return [...off, r];
    const out = off.filter((o) => o !== r), fam = out.filter((o) => o.endsWith(".*") && this.cut([o], r));
    const others = this.rights().filter((x) => x !== r && this.cut(fam, x));
    return [...out.filter((o) => !fam.includes(o)), ...others];
  },
  /** Un mot de passe y passerait en clair : http ailleurs que sur ce PC ou un réseau privé. */
  clear: () => location.protocol === "http:" && !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$|.*\.(local|localhost|test)$)/.test(location.hostname),
  error(er, vars) { const code = String(er && er.message || er), k = `acc.err.${code}`; return tHas(k) ? t(k, { n: this.data?.minLength || 8, ...vars }) : er instanceof TypeError ? t("acc.err.net") : t("common.denied", { msg: code }); },

  /* ---------- données ---------- */
  async load() {
    if (!this.full()) return;
    try { this.data = api.mode === "live" ? await api.get("/api/access") : this.demo(); } catch { return; }
    for (const p of this.data.people) if (p.base) BASES.set(p.name, p.base);
    if (this.sel !== "shared" && !this.person()) this.sel = "shared";
    this.paint();
  },
  async post(path, body) {
    const my = ++this.seq;
    if (api.mode === "live") {
      const d = await api.post(`/api/access/${path}`, body);
      if (my !== this.seq) return; // un réglage plus récent est déjà parti : sa réponse fera foi
      this.data = d;
    } else this.demoPost(path, body);
    this.paint();
    api.refreshAudit().catch(() => {});
  },

  /* ---------- morceaux ---------- */
  btn(label, act, cls = "") {
    const v2 = document.documentElement.dataset.design === "v2";
    return `<button type="button" class="${v2 ? `nbtn sm ${cls === "danger" ? "bad" : cls === "primary" ? "go" : ""}` : `btn ${cls}`}" data-acc-do="${act}">${label}</button>`;
  },
  sw: (on, attrs) => `<span class="acc-sw ${on ? "on" : ""}" ${attrs || ""}><i></i></span>`,
  pw: (icon = "trial_key") => itemIcon(icon),
  /** La liste : le mot de passe commun, puis chaque personne. */
  list() {
    const d = this.data;
    if (!d) return `<p class="acc-none">…</p>`;
    const row = (p) => {
      const { closed, part } = this.closedCount(p.off, p);
      const sub = closed === this.TABS.length ? t("acc.noTabs") : closed ? t("acc.someTabs", { n: closed }) : part ? t("acc.partly") : t("acc.allTabs");
      return `<button type="button" class="acc-row ${p.uuid === this.sel ? "on" : ""}" data-acc-pick="${esc(p.uuid)}">${head(p.name, "acc-hd")}
        <span><b>${esc(p.name)}</b><small>${t(p.op ? "acc.op" : "acc.staff")} · <em class="${closed || part ? "cut" : ""}">${sub}</em></small></span>
        ${p.password ? `<i class="acc-key" title="${esc(t("acc.hasPw"))}">${itemIcon("trial_key")}</i>` : ""}${p.online ? `<i class="acc-dot" title="${esc(t("acc.online"))}"></i>` : ""}</button>`;
    };
    return `<button type="button" class="acc-row acc-common ${this.sel === "shared" ? "on" : ""}" data-acc-pick="shared"><span class="acc-hd acc-ic">${itemIcon("ominous_trial_key")}</span>
        <span><b>${t("acc.shared")}</b><small><em class="${d.shared ? "ok" : ""}">${t(d.shared ? "acc.shared.on" : "acc.shared.off")}</em></small></span></button>
      ${d.people.map(row).join("")}`;
  },
  /** La fiche de la personne choisie (ou du mot de passe commun). */
  sheet() {
    const d = this.data;
    if (!d) return "";
    const p = this.person(), shared = !p, off = this.off(), name = shared ? t("acc.shared") : p.name;
    const tags = shared ? [`<span class="acc-tag ${d.shared ? "ok" : ""}">${t(d.shared ? "acc.shared.on" : "acc.shared.off")}</span>`]
      : [`<span class="acc-tag ${p.op ? "gold" : ""}">${t(p.op ? "acc.op" : "acc.staff")}</span>`, p.me ? `<span class="acc-tag ether">${t("acc.you")}</span>` : "",
        p.online ? `<span class="acc-tag ok">${t("acc.online")}</span>` : "", p.banned ? `<span class="acc-tag bad">${t("acc.banned")}</span>` : ""];
    const locked = d.broken || (p && p.me);
    const open = this.TABS.find((x) => x.id === this.more);
    const det = open && !locked && !["off", "lock"].includes(this.state(open, off, p).st) ? this.given(open, p).filter((r) => r !== open.base && this.listed(open, r, off)) : [];
    const detail = det.length > 1 ? `<div class="acc-detail"><h5>${t(open.label)}</h5><div>${det.map((r) => `<button type="button" class="acc-chip ${this.cut(off, r) ? "" : "on"}" data-acc-right="${esc(r)}" title="nyxcore.panel.${esc(r)}">${t(`right.${r}`)}</button>`).join("")}</div></div>` : "";
    const tabs = this.TABS.map((tab) => {
      const s = this.state(tab, off, p), can = !locked && s.st !== "lock";
      const det = this.given(tab, p).filter((r) => r !== tab.base && this.listed(tab, r, off));
      return `<div class="acc-tab ${s.st} ${can ? "" : "still"} ${this.more === tab.id ? "open" : ""}"><button type="button" class="acc-tab-b" data-acc-tab="${tab.id}" ${can ? "" : "disabled"} aria-pressed="${s.st === "on" || s.st === "part"}">
          <span class="acc-tab-ic">${itemIcon(tab.icon)}</span><span class="acc-tab-n"><b>${t(tab.label)}</b><small>${t(`acc.st.${s.st}`, { n: s.n, m: s.m })}</small></span>${this.sw(s.st === "on" || s.st === "part")}</button>
        ${can && det.length > 1 && s.st !== "off" ? `<button type="button" class="acc-more" data-acc-more="${tab.id}" aria-expanded="${this.more === tab.id}">${t("acc.details")}</button>` : ""}</div>${this.more === tab.id ? detail : ""}`;
    }).join("");
    const warns = [];
    if (!shared && off.length && !this.cut(off, "console") && !this.cut(off, "console.execute") && (!p.rights || p.rights.includes("console.execute"))) warns.push(t("acc.warn.cmd", { right: t("right.console.execute") }));
    if (!shared && off.length && d.shared) warns.push(t("acc.warn.shared"));
    const hasPw = shared ? d.shared : p.password;
    if (hasPw && this.clear()) warns.push(t("acc.warn.http"));
    const pwText = shared ? (d.shared ? t("acc.shared.set", { ago: ago(d.sharedChanged) }) : t("acc.shared.not"))
      : p.password ? t("acc.pw.own", { ago: ago(p.changed) }) : t(d.shared && p.op ? "acc.pw.shared" : "acc.pw.none");
    return `<div class="acc-head">${shared ? `<span class="acc-big acc-ic">${itemIcon("ominous_trial_key")}</span>` : head(p.name, "acc-big")}
        <div><h2>${esc(name)}</h2><div class="acc-tags">${tags.join("")}</div></div>
        ${!shared && p.listed && !p.me && !d.broken ? this.btn(t("acc.reset"), "reset") : ""}</div>
      ${d.broken ? `<p class="acc-warn bad">${itemIcon("barrier")}<span>${t("acc.broken")}</span></p>` : ""}
      ${shared ? `<p class="acc-text">${t("acc.shared.hint")}</p>` : ""}
      <section class="acc-sec acc-pw"><h4>${t("acc.pw")}</h4><div class="acc-pwr">${this.pw(hasPw ? "trial_key" : "iron_door")}<p>${pwText}</p>
        <span class="acc-btns">${d.broken ? "" : this.btn(t(hasPw ? "acc.pw.change" : "acc.pw.set"), "password", hasPw ? "" : "primary")}${hasPw && !d.broken ? this.btn(t("acc.pw.remove"), "remove", "danger") : ""}</span></div>
        ${shared ? `<button type="button" class="acc-opt" data-acc-do="ask" ${d.broken ? "disabled" : ""}><span><b>${t("acc.ask")}</b><small>${t("acc.askHint")}</small></span>${this.sw(d.askOnLink)}</button>` : ""}</section>
      <section class="acc-sec"><h4>${t(shared ? "acc.tabsShared" : "acc.tabs")}</h4><div class="acc-tabs">${tabs}</div>
        <p class="acc-hint">${t(p && p.me ? "acc.tabsSelf" : "acc.tabsHint")}</p></section>
      ${shared && d.shared ? `<p class="acc-warn">${itemIcon("ominous_bottle")}<span>${t("acc.shared.warn")}</span></p>` : ""}
      ${warns.map((w) => `<p class="acc-warn">${itemIcon("ominous_bottle")}<span>${w}</span></p>`).join("")}`;
  },
  /** Redessine la liste et la fiche là où elles sont posées. */
  paint() {
    for (const [sel, html] of [["[data-acc-list]", () => this.list()], ["[data-acc-sheet]", () => this.sheet()]]) {
      const box = document.querySelector(sel); if (!box) continue;
      const top = box.scrollTop; box.innerHTML = html(); box.scrollTop = top; paintHeads(box);
    }
    const n = document.querySelector("[data-acc-count]"); if (n && this.data) n.textContent = String(this.data.people.length);
    document.dispatchEvent(new CustomEvent("nyxcore:access"));
  },
  /** L'ancien design : la même chose, en deux cartes dans la page Accès. */
  classic() {
    const mine = api.mode === "live" && api.me.password && api.me.via !== "shared" ? `<p style="margin-top:12px">${this.btn(t("acc.pw.mine"), "mine")}</p>` : "";
    if (!this.full()) return mine ? `<section class="card"><h2>${t("acc.pw")}</h2>${mine}</section>` : "";
    return `<section class="card acc-classic"><h2>${t("acc.team")}</h2><p class="dim">${t("acc.lead")}</p>
      <div class="acc-two"><div><div class="acc-list" data-acc-list>${this.list()}</div>${this.btn(`+ ${t("acc.add")}`, "add")}</div><div class="acc-sheet" data-acc-sheet>${this.sheet()}</div></div>${mine}</section>`;
  },

  /* ---------- actions ---------- */
  path() { return this.sel === "shared" ? "shared" : `person/${this.sel}`; },
  who() { const p = this.person(); return p ? p.name : t("acc.shared"); },
  async setOff(off, msg) {
    const box = this.person() || this.data, key = this.person() ? "off" : "sharedOff", before = box[key];
    box[key] = off; this.paint(); // tout de suite à l'écran ; rendu si le plugin refuse
    try { await this.post(this.path(), { off }); toast(msg); } catch (er) { box[key] = before; this.paint(); toast(this.error(er), true); }
  },
  /** Mot de passe facile à dicter : quatre groupes sans lettres qui se ressemblent (0/o, 1/l/i…). */
  generate() {
    const set = "abcdefghjkmnpqrstuvwxyz23456789", max = 256 - (256 % set.length), out = [];
    while (out.length < 16) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < max && out.length < 16) out.push(set[b % set.length]);
    return out.join("").replace(/(.{4})(?=.)/g, "$1-");
  },
  async askPassword() {
    const shared = this.sel === "shared", name = this.who(), min = this.data.minLength;
    const p = X.dialog({
      title: shared ? t("acc.pw.titleShared") : t("acc.pw.title", { name: esc(name) }), icon: shared ? "ominous_trial_key" : "trial_key", lead: t("acc.pw.lead", { n: min }),
      body: `<div class="x-field wide"><span>${t("acc.pw.field")}</span><div class="acc-new"><input class="input mono" name="password" maxlength="128" autocomplete="new-password" spellcheck="false" autocapitalize="off" aria-label="${esc(t("acc.pw.field"))}">
        <button type="button" class="btn" id="acc-gen">${itemIcon("experience_bottle", "x-bi")}${t("acc.pw.gen")}</button><button type="button" class="btn ghost" id="acc-copy">${t("acc.pw.copy")}</button></div></div>
        ${this.clear() ? `<p class="acc-warn">${itemIcon("ominous_bottle")}<span>${t("acc.warn.http")}</span></p>` : ""}`,
      check: (v) => ([...v.password].length < min ? t("acc.err.short", { n: min }) : null),
    });
    const inp = document.querySelector("#x-dialog [name=password]");
    document.getElementById("acc-gen").addEventListener("click", () => { inp.value = this.generate(); inp.focus(); inp.select(); });
    document.getElementById("acc-copy").addEventListener("click", async () => {
      if (!inp.value) return;
      try { await navigator.clipboard.writeText(inp.value); } catch { inp.select(); document.execCommand("copy"); }
      toast(t("n2.copied") === "n2.copied" ? t("acc.pw.copy") : t("n2.copied"));
    });
    const v = await p; if (!v) return;
    await this.post(this.path(), { password: v.password });
    toast(t("acc.pw.saved", { name }));
  },
  async removePassword() {
    const shared = this.sel === "shared", name = this.who();
    if (!await X.confirm({ title: shared ? t("acc.pw.removeSharedTitle") : t("acc.pw.removeTitle", { name: esc(name) }), text: t(shared ? "acc.pw.removeSharedText" : "acc.pw.removeText"), icon: "trial_key" })) return;
    await this.post(this.path(), { password: null });
    toast(t("acc.pw.removed", { name }));
  },
  async reset() {
    const name = this.who();
    if (!await X.confirm({ title: t("acc.resetTitle", { name: esc(name) }), text: t("acc.resetText"), icon: "barrier" })) return;
    await this.post(this.path(), { forget: true });
    toast(t("acc.resetDone", { name }));
  },
  async add() {
    const v = await X.dialog({ title: t("acc.addTitle"), lead: t("acc.addLead"), icon: "name_tag", ok: t("x.add"), body: X.f.player("name", t("acc.addField")),
      check: (v) => (/^[.*]?[A-Za-z0-9_]{1,16}$/.test(v.name) ? null : t("acc.err.name")) });
    if (!v) return;
    const known = new Set(this.data.people.map((p) => p.uuid));
    await this.post("add", { name: v.name });
    const p = this.data.people.find((x) => !known.has(x.uuid)) || this.data.people.find((x) => x.name.toLowerCase() === v.name.toLowerCase());
    if (p) { this.sel = p.uuid; this.paint(); }
    toast(t("acc.added", { name: p ? p.name : v.name }));
  },
  /** Changer son propre mot de passe (ouvert à qui en a un). */
  async mine() {
    const v = await X.dialog({ title: t("acc.pw.mine"), lead: t("acc.pw.mineLead"), icon: "trial_key",
      body: `<label class="x-field wide"><span>${t("acc.pw.current")}</span><input class="input" type="password" name="current" autocomplete="current-password" maxlength="128"></label>
        <label class="x-field wide"><span>${t("acc.pw.field")}</span><input class="input" type="password" name="password" autocomplete="new-password" maxlength="128"></label>`,
      check: (v) => ([...v.password].length < 8 ? t("acc.err.short", { n: 8 }) : null) });
    if (!v) return;
    if (api.mode === "live") await api.post("/api/access/me", v);
    toast(t("acc.pw.mineSaved"));
  },

  /* ---------- connexion ---------- */
  /** Le serveur accepte-t-il les mots de passe ? (public, sans session) */
  async loadSignin() {
    if (this.signin) return;
    try { const r = await fetch("/signin", { credentials: "same-origin" }); this.signin = r.ok ? await r.json() : { password: false }; } catch { this.signin = null; }
  },
  login(arg) {
    const bad = { expire: "login.expired", session: "login.sessionEnded", limite: "login.limited" }[arg], pw = api.mode === "demo" || this.signin?.password;
    const cmd = `<code>/nyx panel</code>`;
    if (!this.signin && api.mode === "login") this.loadSignin().then(() => { if (this.signin?.password && location.hash.startsWith("#/connexion")) route(); });
    return `<div class="login acc-login"><div class="card fr"><img class="logo" src="assets/logo.png" alt=""><h1>NyxCore</h1>
      ${bad ? `<p class="acc-in-bad">${t(bad)}</p>` : ""}
      ${pw ? `<form id="acc-signin" novalidate>
          <label><span>${t("acc.in.name")}</span><input class="input" name="name" autocomplete="username" maxlength="17" spellcheck="false" autocapitalize="off"></label>
          <label><span>${t("acc.in.password")}</span><input class="input" type="password" name="password" autocomplete="current-password" maxlength="128"></label>
          <p class="acc-in-err" role="alert" hidden></p><button class="btn primary nbtn go">${t("acc.in.go")}</button></form>
        <div class="acc-in-or"><span>${t("acc.in.or")}</span></div><p class="acc-in-how">${t("acc.in.how", { cmd })}</p>`
      : `<p>${t("login.how", { cmd })}</p><small class="dim">${t("login.nopass")}</small>`}</div></div>`;
  },
  async signIn(form) {
    const name = form.elements.name.value.trim(), password = form.elements.password.value, box = form.querySelector(".acc-in-err"), go = form.querySelector("button");
    const say = (m) => { box.textContent = m; box.hidden = !m; };
    if (!name || !password) { (name ? form.elements.password : form.elements.name).focus(); return; }
    if (api.mode === "demo") { location.hash = "#/accueil"; return; }
    go.disabled = true; say("");
    try {
      const r = await fetch("/login", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-NyxCore": "1" }, body: JSON.stringify({ name, password, go: "accueil" }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok) { history.replaceState(null, "", `#/${d.go || "accueil"}`); location.reload(); return; }
      form.elements.password.value = ""; form.elements.password.focus();
      say(this.error(new Error(d.error || r.status)));
    } catch (er) { say(this.error(er)); }
    go.disabled = false;
  },

  /* ---------- maquette (sans plugin) ---------- */
  demoData: null,
  demo() {
    const id = (n) => `00000000-0000-0000-0000-00000000000${n}`, P = (n, name, o = {}) => ({ uuid: id(n), name, me: false, op: true, online: false, banned: false, listed: false, password: false, changed: 0, off: [], rights: null, ...o });
    this.demoData ??= { shared: true, sharedChanged: Date.now() - 3 * 86400000, sharedOff: ["console.*", "settings"], askOnLink: false, broken: false, minLength: 8, rights: RIGHTS, people: [
      P(1, api.me.name, { me: true, online: true, listed: true, password: true, changed: Date.now() - 8 * 86400000 }),
      P(2, "Kryos", { listed: true, online: true, password: true, changed: Date.now() - 2 * 86400000, off: ["console.*", "settings", "modules"] }),
      P(3, "Lunaria", { online: true }),
      P(4, "Mira_", { op: false, online: true, listed: true, off: ["players.give"], rights: ["players", "players.manage", "players.give", "audit", "perf"] }),
      P(5, "Orion_", { op: false, listed: true, off: [], rights: ["integ.shopkeepers", "integ.mmoitems"] })] };
    return this.demoData;
  },
  demoPost(path, body) {
    const d = this.demo(), [kind, id] = path.split("/"), p = d.people.find((x) => x.uuid === id);
    if (kind === "options") Object.assign(d, body);
    if (kind === "add") d.people.push({ uuid: `demo-${d.people.length}`, name: body.name, me: false, op: false, online: false, banned: false, listed: true, password: false, changed: 0, off: [], rights: null });
    if (kind === "shared") { if (body.off) d.sharedOff = body.off; if ("password" in body) { d.shared = !!body.password; d.sharedChanged = Date.now(); } }
    if (p) { p.listed = true; if (body.off) p.off = body.off; if ("password" in body) { p.password = !!body.password; p.changed = Date.now(); } if (body.forget) Object.assign(p, { listed: false, off: [], password: false }); }
    this.data = d;
  },
};

V.connexion = (arg) => ACC.login(arg);

document.addEventListener("click", async (e) => {
  const c = (s) => e.target.closest(s);
  const pick = c("[data-acc-pick]");
  if (pick) { ACC.sel = pick.dataset.accPick; ACC.more = null; ACC.paint(); document.querySelector("[data-acc-sheet]")?.scrollTo?.(0, 0); return; }
  const more = c("[data-acc-more]");
  if (more) { ACC.more = ACC.more === more.dataset.accMore ? null : more.dataset.accMore; ACC.paint(); return; }
  const tb = c("[data-acc-tab]");
  if (tb && !tb.disabled) {
    const tab = ACC.TABS.find((x) => x.id === tb.dataset.accTab), p = ACC.person(), st = ACC.state(tab, ACC.off(), p).st, open = st === "off";
    ACC.setOff(ACC.toggleTab(ACC.off(), tab, open), t(open ? "acc.tabOpened" : "acc.tabClosed", { tab: t(tab.label), name: ACC.who() }));
    return;
  }
  const rt = c("[data-acc-right]");
  if (rt) { ACC.setOff(ACC.toggleRight(ACC.off(), rt.dataset.accRight), t("acc.saved", { name: ACC.who() })); return; }
  const go = c("[data-acc-do]");
  if (!go || go.disabled) return;
  try {
    const act = go.dataset.accDo;
    if (act === "password") await ACC.askPassword();
    else if (act === "remove") await ACC.removePassword();
    else if (act === "reset") await ACC.reset();
    else if (act === "add") await ACC.add();
    else if (act === "mine") await ACC.mine();
    else if (act === "ask") { const on = !ACC.data.askOnLink; await ACC.post("options", { askOnLink: on }); toast(t(on ? "acc.askOn" : "acc.askOff")); }
  } catch (er) { toast(ACC.error(er), true); }
});
document.addEventListener("submit", (e) => { if (e.target.id === "acc-signin") { e.preventDefault(); ACC.signIn(e.target); } });
