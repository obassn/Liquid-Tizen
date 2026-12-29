# Clean Home — Handoff

Snapshot of where **Clean Home** stands after the work that followed ChatGPT's
"Clean Home Setup 1.6.0". Written for the next person (or the next session) picking
this up.

- **Repo:** `github.com/obassn/Liquid-Tizen`
- **Working branch:** `v160-additions` (all changes below are committed and pushed here)
- **TV app version:** `1.6.0`  ·  **Setup program version:** `1.0.0` (versioned separately)

---

## 1. What the project is

Two deliverables that ship together:

| Piece | What it is | Where it lives |
|---|---|---|
| **Clean Home** (TV app) | A Samsung Tizen `.wgt` launcher/dashboard (wallpaper, clock, weather, news, smart‑home, music, widgets). | `app/` (source), built to `app/dist/{new,old}` |
| **CleanHomeSetup** (installer) | A Go + Wails desktop app (Win/macOS/Linux) that finds the TV, installs the launcher, and manages Home button, startup, debloat and privacy. | `installer/` |

The TV app is built **twice**: `new` (modern Tizen) and `old` (Tizen 5.5‑era), bundled
into the setup binary.

---

## 2. Starting point

ChatGPT produced **"Clean Home Setup 1.6.0"** (the TV app at 1.6.0, plus an older
Windows‑styled installer). Everything from that point on in this handoff is the work
layered on top of it.

---

## 3. Repo layout

```
app/                 TV app source (JS modules in app/src/js/, built by app/build.mjs)
  static/config.xml  TV app version lives here (1.6.0)
installer/           Go + Wails setup program
  main.go            HTTP-ish route switch the UI calls (state/save/connect/install/panel/...)
  reach.go           TV discovery + Vetro dashboard probing (ports 8099 / 9000)
  panel.go           Vetro "dashboard client": pairing, status, quick groups, uninstall, dock
  updates.go         per-TV install record (Pick, Removed[], VetroToken, app version)
  debloat.go         SDB app list + single/bulk uninstall (no root)
  home.go            launch app on TV via `0 was_execute`
  samsung.go         model-code decoder (year letter, size, tier)
  sdb.go             SDB transport to the TV
  sign.go            certificate / signing (stays on the PC)
  selfupdate.go      in-place setup updater (download .new, verify sha256, swap, relaunch)
  setup.version      SETUP program version (1.0.0) — rises on its own
  ui/                the webview front end
    index.html       loads style.css THEN glass.css  ← order matters (see §8)
    setup.js         all screen logic (wizard, TV panel, Home&startup, Debloat, editors)
    style.css        base design system  (peach --accent, overridden)
    glass.css        glass look + FINAL polish layer  (teal --accent — THIS WINS)
    window.js        titlebar, dialogs, in-place updater UI, approved() helper
build.sh             builds TV app + setup for the host into release/
tools/exe-icon.mjs   embeds the Windows .ico + version info AFTER go build (see §8)
.github/workflows/release.yml   CI: tags by setup version, builds all platforms
```

---

## 4. Versioning (decoupled)

- `installer/setup.version` → `main.Version` → the **setup** program's own version (1.0.0).
- `app/static/config.xml` version → `main.AppVersion` → the **TV app** version (1.6.0).
- Setup self‑update compares `main.Version` to the latest GitHub release tag.
- Per‑TV app update compares the installed app version to the bundled `AppVersion`.

Build injects both:
```
-X main.Version=$SETUP_VERSION -X main.AppVersion=$VERSION -X main.Repo=obassn/Liquid-Tizen
```

---

## 5. Build & release

Normal build (host platform): `./build.sh` → outputs to `release/`.
TV app only: `./build.sh app`.

Manual Windows build used during this work (sandbox-friendly):
```
cd installer
GOTOOLCHAIN=auto GOFLAGS=-mod=mod CGO_ENABLED=0 GOOS=windows GOARCH=amd64 \
  go build -tags "desktop,production" -trimpath \
  -ldflags "-s -w -H windowsgui -X main.Version=1.0.0 -X main.AppVersion=1.6.0 -X main.Repo=obassn/Liquid-Tizen" \
  -o CleanHomeSetup.exe .
# THEN apply the icon (go build does not):
node tools/exe-icon.mjs CleanHomeSetup.exe 1.0.0
```
macOS builds need CGO (webview) and go through CI, not a plain cross‑compile.

---

## 6. What changed after 1.6.0 (grouped)

Commits on `v160-additions`, newest last:

**Foundations**
- Non‑root Debloat + an honest Home & startup guide.
- SmartThings controlled directly with a token (no PC bridge) — `app/src/js/07c-smartthings.js`.
- Setup given its **own version** (1.0.0), decoupled from the TV app.

**Setup redesign (TV‑centric)**
- Full redesign: sidebar TV list, right‑hand TV panel, sub‑page tabs, in‑place self‑updater.
- TV panel polished; **root‑first** tab order; removed the sub‑page breadcrumb.
- In‑screen **Vetro pairing** on the Home‑button tab.
- TV panel = **big TV image + info rows** beside it; **inline Name/icon & Extras editors**
  that apply by reinstalling (no wizard round‑trip); app **defaults to the found TV**
  instead of a "Your TVs" page.

**Root / Home / Startup**
- Rooted **Root screen**: status, IP, open‑dashboard link (`:8099` / `:9000`), remove‑root
  (restore Samsung Home; full unroot still needs tiz0wn's backup on the TV).
- **Home button** tab: Vetro binds the physical Home to Clean Home; non‑root/5.5 get the
  whitelisted relaunch script; **Revert** on every page.
- **Startup** tab: rooted → Vetro *Start at boot*; otherwise per‑Tizen‑version Settings
  path (2020‑21 / 2022‑24 / 2025‑26) for Autorun Last App, plus a script fallback.

**Add‑TV flow**
- Wizard shows **only the numbered steps** (TV list + "Your TVs"/"Install another app" hidden).
- Add‑TV starts at step 1, renamed **"Before we start"**.
- **Cancel** button pinned to the sidebar bottom to exit the wizard.

**Debloat & privacy**
- **Per‑row Uninstall** button on each app (SDB, no root) + bulk "Remove selected".
- **Samsung TV Plus** disable via Vetro `tvplus` group (app, player **and** power‑on).
- **Privacy** tab surfaces the Vetro cleanup panel when rooted (ACR status, Advertising &
  tracking, TV Plus) and adds manual voice/mic/assistant steps.

**UI polish**
- Program **icon** embedded in the exe (was missing because `go build` skips it — see §8).
- Cohesive surface language (cards/rows/tools), calm neutral glass callouts with a
  type‑colored left edge, pill tabs, accent progress bar + guide numerals, better rhythm —
  consolidated in `glass.css` so it wins the cascade.

---

## 7. Setup backend reference

**UI → backend routes** (`main.go` switch): `state, save, scan, connect, places, feeds,
job, samsung, spotify, bridge, install, package, install-app, panel, panel-action,
vetro-pair, vetro-confirm, applist, debloat, launch, get-setup, updates, update, forget,
probe, link, quit, windows, darwin`.

**Vetro dashboard** (`reach.go` + `panel.go`): probed on the TV at `http://<ip>:8099/`
(fallback `:9000`). Pairing: `POST /auth/pair` → TV shows a 6‑digit code → `POST /auth/confirm`
→ bearer token (stored as `installed.VetroToken`). Reads `status`; actions go through
`quick` (groups), `quick/uninstall` (per app) and `dock` (Home/boot).

**`panel-action` verbs** (`panel.go change()`): `home` / `restore` (Home button on/off via
dock), boot on/off, `tracking-off` / `tracking-on` (quick group `tracking-all`),
`plus-off` / `plus-on` (quick group `tvplus`, includes power‑on), `remove` (per‑app
uninstall via Vetro). ACR is read‑only (status shown; consent changed on the TV).

**Model decoder** (`samsung.go`): year letter → year (2025 = **F**; T=2020, A=2021, B=2022,
C=2023, D=2024; Samsung skipped E), plus screen size and tier.

---

## 8. Gotchas (read before editing)

- **Two stylesheets, order matters.** `index.html` loads `style.css` then **`glass.css`**.
  For any shared selector or `:root` token, **glass.css wins**. The final polish layer and
  the active palette (teal `--accent`) live at the **end of glass.css**. Put reliable style
  overrides there, not in style.css.
- **The exe icon is a post‑build step.** `go build` does not embed it. Always run
  `node tools/exe-icon.mjs <exe> <version>` after building, or the program ships icon‑less.
  (`build.sh` does this; a manual `go build` does not.)
- **Always set `GOOS=windows GOARCH=amd64`** for the Windows build. A plain `go build` on
  Linux tries a Linux/webkit build and fails on Wails Linux notifications.
- **Secrets never ship.** Signing keys / `.p8` / `.jks` / keystore passwords stay on the PC;
  signing happens in `sign.go`. Nothing secret goes into the bundle or the repo.
- **Delivering a new exe while one is open:** the running exe is file‑locked, so new builds
  are delivered under a fresh name (`-r2`, `-r3`, …). Close old windows between tests.

---

## 9. Known limits / untested / TODO

- **Vetro calls are untested on real hardware** here (pairing, dock Home/boot, quick groups,
  per‑app uninstall). Verify against the rooted S90CA.
- **Key capture / true per‑key remap** happens *inside the installed TV app*, not the PC
  setup. The setup can only bind the **Home** button through Vetro's dock.
- **Remove root** restores Samsung Home via Vetro; fully reversing the root itself needs
  **tiz0wn**'s byte‑exact backup restore on the TV (the setup can't do that remotely).
- **Microphone / assistant** are not confirmed Vetro quick groups, so they stay as manual
  TV steps rather than fabricated API calls. Confirmed quick groups: `tracking-all`, `tvplus`.
- **Stale `v1.1.0` GitHub release** must be deleted on GitHub (the sandbox proxy blocks
  release deletion); otherwise the self‑updater may offer an old build.
- **Tizen 5.5:** no true Home remap without root; best effort is the watcher relaunch +
  Autorun Last App.
