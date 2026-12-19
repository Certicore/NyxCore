# Changelog

## 1.4.0 (unreleased)

**Added**
- Optional passwords: one shared by operators, or one per person. Off by default, `/nyx panel` keeps working as before
- Close tabs for one person, or for everyone who signs in with the shared password
- Shopkeepers page: every merchant, its trades and a 3D map
- MMOItems page: browse, create, edit and give items

**Fixed**
- With LuckPerms, an operator who was not in game could be refused
- A class loading error in an integration was reported as a success

## 1.3.1 (2026-12-07)

**Fixed**
- Home page: the Players tile shows player faces again, not pieces of their skin texture

## 1.3.0 (2026-12-04)

**Added**
- Redesigned panel: each page has its own scene built from game blocks (`panel.design: classic` brings the old one back)
- Performance page: health check, scan of every loaded chunk, 3D view of the heaviest ones, fixes you can undo
- A management page for 15 plugins, with one permission each
- Atelier: create custom items for Nexo, Oraxen and ItemsAdder without touching a file

## 1.2.1 (2026-11-21)

First public release: dashboard, players, console, settings, audit log, Nyxie, and the first integrations.
