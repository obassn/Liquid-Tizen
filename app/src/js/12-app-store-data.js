  function controlsActivate() {
    var item = CONTROLS[state.controlsIndex];
    if (!item) return;
    closeControls();
    if (item.key === "tv") { launch({ id: LIVETV_APP, name: "TV" }); return; }
    if (item.key.indexOf("hdmi") === 0) { switchSource("HDMI" + item.key.slice(4)); return; }
    if (item.key === "ambient") { launch({ id: "org.tizen.ambientapp", name: "Ambient" }); return; }
    if (item.key === "wifi") { launch({ id: NETWORK_SETTINGS, name: "Wi-Fi" }); return; }
    if (item.key === "settings") { launch({ id: SETTINGS_APP, name: "TV settings" }); return; }
    if (item.key === "theme") { cycleTheme(); return; }
    if (item.key === "diag") { sdkDiag(); return; }
    if (item.key === "home") { launch({ id: SAMSUNG_HOME, name: "Samsung Home" }); return; }
  }

  var store = loadStore();

  // ---------------------------------------------------------------- storage
  function loadStore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) {
        return { dock: [], seeded: false, theme: "obsidian", showAll: false,
                 dockOrder: false, allReset: false, liveTvInDock: false };
      }
      var parsed = JSON.parse(raw);
      return {
        dock: Array.isArray(parsed.dock) ? parsed.dock : [],
        seeded: !!parsed.seeded || (Array.isArray(parsed.dock) && parsed.dock.length > 0),
        theme: typeof parsed.theme === "string" ? parsed.theme : "obsidian",
        showAll: !!parsed.showAll,
        dockOrder: !!parsed.dockOrder,
        allReset: !!parsed.allReset,
        liveTvInDock: !!parsed.liveTvInDock
      };
    } catch (e) {
      return { dock: [], seeded: false, theme: "obsidian", showAll: false,
               dockOrder: false, allReset: false, liveTvInDock: false };
    }
  }

  function saveStore() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(store));
    } catch (e) { /* storage may be unavailable; the launcher still works */ }
  }

  // ---------------------------------------------------------------- helpers
  function hasTizen() {
    return !!(window.tizen&&window.tizen.application);
  }

  function two(n) { return n < 10 ? "0" + n : String(n); }

  function toast(message) {
    el.toast.textContent = message;
    el.toast.className = "toast show";
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { el.toast.className = "toast"; }, 2200);
  }

  function labelFor(app) {
    if(app && /^smart iptv pro/i.test(app.name))return "Smart IPTV Pro";
    if(app && /^spotify/i.test(app.name))return "Spotify";
    if(app && /^magentasport/i.test(app.name))return "MagentaSport";
    if (app && app.id === LIVETV_APP) return "TV";
    return (app && app.name) || "";
  }

  function initial(name) {
    var cleaned = String(name || "?").replace(/^samsung\s+/i, "").trim();
    return cleaned.charAt(0).toUpperCase() || "?";
  }

  function brandFor(name) {
    var value = String(name || "").toLowerCase();
    for (var i = 0; i < BRANDS.length; i++) {
      if (value.indexOf(BRANDS[i].match) >= 0) return BRANDS[i];
    }
    return null;
  }

  function themeFor(id) {
    for (var i = 0; i < THEMES.length; i++) {
      if (THEMES[i].id === id) return THEMES[i];
    }
    return THEMES[0];
  }

  function hexToRgba(hex, alpha) {
    var value = String(hex || "#5A7CFF").replace("#", "");
    if (value.length === 3) value = value[0] + value[0] + value[1] + value[1] + value[2] + value[2];
    var n = parseInt(value, 16);
    if (isNaN(n)) return "rgba(90,124,255," + alpha + ")";
    return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + alpha + ")";
  }

  function brandColor(name) {
    var brand = brandFor(name);
    if (brand && brand.color) return brand.color;
    return "#5A7CFF";
  }

  function setGlow(app) {
    // Static glow only: tinting it per app repaints a 900x340 layer on every
    // keypress, which cost ~15 fps on this set.
    if (true) return;
    if (!el.glow) return;
    var color = app ? brandColor(app.name) : "#5A7CFF";
    el.glow.style.background = "radial-gradient(ellipse at 50% 100%, " +
      hexToRgba(color, app ? 0.20 : 0.10) + ", transparent 66%)";
  }

  function applyTheme() {
    var theme = themeFor(store.theme);
    state.columns = theme.columns;
    el.stage.dataset.theme=theme.id;
    el.stage.classList.toggle("aurora",!!theme.aurora);
    el.grid.style.gridTemplateColumns = "repeat(" + theme.columns + ", minmax(0,1fr))";
    saveStore();
  }

  function cycleTheme() {
    var index = 0;
    for (var i = 0; i < THEMES.length; i++) {
      if (THEMES[i].id === store.theme) index = i;
    }
    store.theme = THEMES[(index + 1) % THEMES.length].id;
    applyTheme();
    paintFocus();
    toast("Theme: " + themeFor(store.theme).name);
  }

  function greetingFor(hour) {
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  }

  // ---------------------------------------------------------------- data
  /* Names that must survive whatever their package id looks like. Samsung mixes
   * 10-character ids (9Ur5IzDKqV.TizenYouTube) with dotted ones
   * (org.tizen.netflix-app), so an id-shape rule alone silently drops Netflix. */
  var KNOWN_NAMES = [
    "netflix", "youtube", "prime video", "spotify", "disney", "apple tv",
    "plex", "hulu", "max", "twitch", "paramount", "britbox", "hayu",
    "showmax", "viu", "hotstar", "now", "sky"
  ];

  function isKnownBrand(name) {
    var value = String(name || "").toLowerCase();
    for (var i = 0; i < KNOWN_NAMES.length; i++) {
      if (value.indexOf(KNOWN_NAMES[i]) >= 0) return true;
    }
    return false;
  }

  function isConsumer(app) {
    if (!app || !app.id || !app.name) return false;
    if (app.id === SELF) return false;
    if (INTERNAL_IDS.indexOf(app.id) >= 0) return false;
    if (/-dummy$/.test(app.id)) return false;

    // The TV's own "show in the app list" flag is the best first filter.
    if (app.show === false || app.show === "false") return false;

    // Known brands always pass, whatever shape their id has.
    if (isKnownBrand(app.name)) return true;

    // Everything else needs a dotted id. Any segment length: org.tizen.foo and
    // com.samsung.tv.foo are real consumer apps too.
    if (!/^[A-Za-z0-9_]+(\.[A-Za-z0-9_-]+)+$/.test(app.id)) return false;
    if (/(?:service|worker|plugin|preview|promotion|launcher|test|sdk|daemon|factory|sample)/i
        .test(app.name)) return false;
    return true;
  }

  function findByExactName(apps, name) {
    var wanted = name.toLowerCase();
    for (var i = 0; i < apps.length; i++) {
      if (apps[i].name.toLowerCase() === wanted) return apps[i];
    }
    for (var j = 0; j < apps.length; j++) {
      if (apps[j].name.toLowerCase().indexOf(wanted) === 0) return apps[j];
    }
    return null;
  }

  /* Never on the dock, whatever the saved config says. e-Manual is the one that
   * keeps surfacing on this TV; add to this list rather than editing the dock. */
  var HOME_BLOCKLIST = ["emanual", "e-manual", "e manual"];

  function blockedOnHome(app) {
    var value = (String(app.name || "") + " " + String(app.id || "")).toLowerCase();
    for (var i = 0; i < HOME_BLOCKLIST.length; i++) {
      if (value.indexOf(HOME_BLOCKLIST[i]) >= 0) return true;
    }
    return false;
  }

  function resolveDock(apps, ids) {
    var byId = {};
    apps.forEach(function (a) { byId[a.id] = a; });
    var picked = [];
    (ids || []).forEach(function (id) {
      if (byId[id] && picked.indexOf(byId[id]) < 0 && !blockedOnHome(byId[id])) picked.push(byId[id]);
    });
    return picked.slice(0, MAX_DOCK);
  }

  function findById(apps, id) {
    for (var i = 0; i < apps.length; i++) {
      if (apps[i].id === id) return apps[i];
    }
    return null;
  }

  function defaultDock(apps) {
    var chosen = [];
    DEFAULT_IDS.forEach(function (id, index) {
      var hit = findById(apps, id) || findByExactName(apps, DEFAULT_NAMES[index]);
      if (hit && chosen.indexOf(hit) < 0) chosen.push(hit);
    });

    // Fill any gap, then pin Settings as the last tile (the gear).
    apps.forEach(function (app) {
      if (chosen.length < MAX_DOCK - 1 && chosen.indexOf(app) < 0 &&
          !blockedOnHome(app) && isCurated(app)) chosen.push(app);
    });
    return chosen.slice(0, MAX_DOCK);
  }
