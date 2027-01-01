  // ---------------------------------------------------------------- boot
  function fit() {
    var scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    el.stage.style.transform = "scale(" + scale + ")";
    el.stage.style.left = ((window.innerWidth - 1920 * scale) / 2) + "px";
    el.stage.style.top = ((window.innerHeight - 1080 * scale) / 2) + "px";
  }

  /* When a brand appears twice (Prime Video + its dummy, YouTube + the Cobalt
   * shell), keep the Tizen app id and drop the wrapper. */
  var PREFERRED_IDS = {
    "netflix": "org.tizen.netflix-app",
    "youtube": "9Ur5IzDKqV.TizenYouTube",
    "prime video": "org.tizen.primevideo",
    "spotify": "rJeHak5zRg.Spotify",
    "plex": "kIciSQlYEM.plex",
    "globoplay": "org.tizen.globoplayapp"
  };

  /* Only streaming brands get a name-based pass. Samsung's own apps are matched
   * by exact id, because names like "Apps" and "Ambient" also belong to a dozen
   * internal components. */
  /* Brands the viewer actually uses. Other store apps still pass the
   * non-Samsung rule below, so a future Disney+ install shows up anyway. */
  var BRAND_PREFIXES = [
    "netflix", "youtube", "prime video", "spotify", "plex", "dstv"
  ];

  /* Samsung apps worth keeping in All apps. Everything else Samsung ships is
   * hidden behind the "Show all apps" tile. */
  var SAMSUNG_KEEP = ["org.tizen.browser", "com.samsung.tv.aria-video",
    "com.samsung.tv.gallery",
    "org.tizen.ambientapp",
    "com.samsung.tv.coba.livetv"
  ];

  /* Samsung components that use store-style package ids and must not be
   * mistaken for apps the viewer installed. */
  var HIDE_IDS = [
    "adplatform.ADPlayer",
    "aQjWjLsPaO.MultiScreenWebLauncher",
    "NRi6kdBYJ0.AirPlayWebApp",
    "XPkceUl3N4.UsbCamApp",
    "WykOS4t4F0.cmsWebApp",
    "jPPp4KCHp4.emanual",
    "Oxv5Tb6i2d.SmartTV",
    "tv6pbVMQFF.PrivacyChoices",
    "yL49PNFmjW.service",
    "yL49PNFmjW.PromotionApp",
    "J9fZJDMi1v.SecurityCenter",
    "ZODRT12q2l.WebAccountExtension",
    "org.volt.apps"
  ];

  function isCurated(app) {
    if (!app || !app.id) return false;
    if (/Privacy Settings|TestSuite|RecommendationsService/i.test(app.name)) return false;
    if (app.id === SELF) return false;
    if (/-dummy$/.test(app.id)) return false;
    if (HIDE_IDS.indexOf(app.id) >= 0) return false;
    if (SAMSUNG_KEEP.indexOf(app.id) >= 0 || app.id==="aWeVeLBOK7.TelekomSport") return true;

    var name = String(app.name || "").toLowerCase();
    if (/(test|suite|sample|demo)/i.test(name)) return false;

    // Samsung components that do not use a com.samsung/org.tizen id.
    if (/(daemon|framework|protocol|manager|support|hotel|preview|continuewatching|ep-|ewbs|p2p-|csapi|ug-|tvs-lite|agent|provider|panel|service)/i
        .test(app.id + " " + name)) return false;

    for (var i = 0; i < BRAND_PREFIXES.length; i++) {
      if (name.indexOf(BRAND_PREFIXES[i]) === 0) return true;
    }

    // Everything not shipped by Samsung is an app the viewer installed.
    if (app.id.indexOf("com.samsung.") === 0) return false;
    if (app.id.indexOf("org.tizen.") === 0) return false;
    return true;
  }

  function brandKey(name) {
    var value = String(name || "").toLowerCase();
    if(value==="youtubekids" || value==="youtubetv")return value;
    for (var i = 0; i < BRAND_PREFIXES.length; i++) {
      if (value.indexOf(BRAND_PREFIXES[i]) === 0) return BRAND_PREFIXES[i];
    }
    return null;
  }

  function dedupeBrands(list) {
    var available = {};
    list.forEach(function (app) { available[app.id] = true; });
    var chosen = {};
    var out = [];
    list.forEach(function (app) {
      var key = brandKey(app.name);
      if (!key) { out.push(app); return; }
      var preferred = PREFERRED_IDS[key];
      if (preferred && available[preferred]) {
        if (app.id === preferred) out.push(app);
        return;
      }
      if (chosen[key]) return;
      chosen[key] = true;
      out.push(app);
    });
    return out;
  }

  function visibleApps() {
    // Only curated, viewer-facing apps. Samsung's internals are never listed;
    // there is no "show all" escape hatch in the UI.
    return dedupeBrands(state.apps.filter(isCurated));
  }

  var APPS_CACHE = "cleanhome.apps.v2";
  // Reading the app list freezes the TV for seconds. Installs and removals are reported separately,
  // so a full scan is only a safety net.
  var CACHE_MAX_AGE = 3 * 24 * 60 * 60 * 1000;

  function readAppsCache() {
    try {
      var raw = localStorage.getItem(APPS_CACHE);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.apps) || !parsed.apps.length) return null;
      return parsed;
    } catch (e) { return null; }
  }

  function writeAppsCache(apps) {
    try { localStorage.setItem(APPS_CACHE, JSON.stringify({ t: Date.now(), apps: apps })); }
    catch (e) { /* quota; the launcher still works */ }
  }

  function prepareApps(raw) {
    var apps = [];
    (raw || []).forEach(function (app) {
      if (isConsumer(app)) apps.push({ id: app.id, name: app.name, iconPath: app.iconPath });
    });
    apps.sort(function (a, b) {
      return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1;
    });
    return apps;
  }

  function adopt(apps) {
    if (!store.allReset) {
      store.showAll = false;
      store.allReset = true;
      saveStore();
    }
    state.apps = apps;
    state.grid = visibleApps();

    if (store.seeded && store.dockOrder) {
      state.dock = resolveDock(apps, store.dock);
      if (!store.liveTvInDock) {
        var live = findById(apps, "com.samsung.tv.coba.livetv");
        var gear = findById(apps, SETTINGS_APP);
        if (live && state.dock.indexOf(live) < 0 && state.dock.length < MAX_DOCK) {
          var at = state.dock.indexOf(gear);
          if (at >= 0) state.dock.splice(at, 0, live); else state.dock.push(live);
          store.dock = state.dock.map(function (a) { return a.id; });
        }
        store.liveTvInDock = true;
        saveStore();
      }
    } else {
      state.dock = defaultDock(apps);
      store.dock = state.dock.map(function (a) { return a.id; });
      store.seeded = true;
      store.dockOrder = true;
      saveStore();
    }

    state.dock = state.dock.filter(function (a) { return a.id !== SETTINGS_APP; });
    store.dock = state.dock.map(function (a) { return a.id; });

    state.gridIndex=Math.max(0,Math.min(state.gridIndex,state.grid.length-1));
    state.dockIndex=Math.max(0,Math.min(state.dockIndex,state.dock.length-1));
    el.empty.hidden = apps.length > 0;
    if (!apps.length) el.emptyText.textContent = "The TV returned an empty app list.";

    renderUtils();
    renderDock();
    renderGrid();
    paintFocus();
  }

  // Coalesce TV app-change notifications. Defer background scans during input.
  var lastInputAt=0,appScanTimer=0,scanningApps=false,appListAt=0;
  function scheduleAppScan(ms){
    clearTimeout(appScanTimer);
    appScanTimer=setTimeout(function check(){
      appScanTimer=0;
      if(document.hidden)return;
      if(homeCovered()||state.reordering||Date.now()-lastInputAt<12000||scanningApps){
        appScanTimer=setTimeout(check,2000);return;
      }
      fetchApps();
    },ms);
  }
  function fetchApps() {
    if(scanningApps)return;
    clearTimeout(appScanTimer);appScanTimer=0;scanningApps=true;
    window.tizen.application.getAppsInfo(function (list) {
      scanningApps=false;appListAt=Date.now();
      var apps = prepareApps(list || []);
      writeAppsCache(apps);
      if(!apps.length||JSON.stringify(apps)!==JSON.stringify(state.apps))adopt(apps);
    }, function (err) {
      scanningApps=false;
      if(state.apps.length)return;
      el.empty.hidden = false;
      el.emptyText.textContent = "Could not read the app list: " +
        (err && err.message ? err.message : "unknown error");
    });
  }

  function refreshApps() {
    if (!hasTizen()) { toast("Preview: refresh apps"); return; }
    toast("Refreshing apps…");
    setTimeout(fetchApps, 150);
  }

  function loadApps() {
    if (!hasTizen()) {
      adopt(DEMO_APPS.slice());
      return;
    }

    // Render from cache first: getAppsInfo blocks the main thread for ~4 s on
    // this set, so the UI must never wait for it.
    var cache = readAppsCache();
    if (cache) {
      appListAt=cache.t;
      adopt(cache.apps);
      if (Date.now() - cache.t < CACHE_MAX_AGE) return;
      scheduleAppScan(4000);
      return;
    }

    // Keep the launcher interactive immediately on a cold install. The TV's
    // app enumeration is slow and can monopolize the UI thread for seconds.
    renderUtils();
    setTimeout(fetchApps, 550);
  }

  onReady( function () {
    applyTheme();
    fit();
    tick();
    function clockMinute(){
      if(!document.hidden){tick();scenery();widgetMinute();}
      setTimeout(clockMinute,60005-Date.now()%60000);
    }
    setTimeout(clockMinute,60005-Date.now()%60000);
    onLater(scheduleWeather);
    if (window.tizen && window.tizen.tvinputdevice) {
      ["MediaPlayPause", "MediaPlay", "MediaPause", "MediaStop",
       "MediaTrackPrevious", "MediaTrackNext", "MediaFastForward", "MediaRewind",
       "ColorF0Red", "ColorF1Green", "ColorF2Yellow", "ColorF3Blue", "Info"
      ].forEach(function (name) {
        try { window.tizen.tvinputdevice.registerKey(name); } catch (e) {}
      });
    }
    loadApps();

    if(hasTizen()){
      setTimeout(readNetwork,250);
      setInterval(function(){if(!document.hidden&&!resting)readVideoSources();},15000);
      document.addEventListener("visibilitychange",function(){if(!document.hidden)readNetwork();});
    }
    try {
      if (window.tizen && tizen.application && tizen.application.addAppInfoEventListener) {
        tizen.application.addAppInfoEventListener(function (info) {
          var t = info && info.eventType;
          if (t === "appinstalled" || t === "appupdated" || t === "appuninstalled" ||
              t === "appenabled" || t === "appdisabled") {
            appListAt=0;scheduleAppScan(1500);
          }
        });
      }
    } catch (e) { /* not available on this profile */ }
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState !== "visible") return;
      if(hasTizen()&&Date.now()-appListAt>CACHE_MAX_AGE)scheduleAppScan(2500);
      pollSpotify();
      if (el.wallpaper && el.wallpaper.classList.contains("on")) {
        el.wallpaper.play().catch(function () {});
      }
    });
  });

  restoreAlbum();
  loadWallpaperCatalog();
  var fitFrame=0;
  function scheduleFit(){
    if(fitFrame)return;
    fitFrame=requestAnimationFrame(function(){
      fitFrame=0;
      fit();
    });
  }
  window.addEventListener("resize", scheduleFit);
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("keydown", function (e) {
    if(videoWindowOpen||sourceBusy||resting||justWoke()||mode||paperOpen||simOpen||thingsOpen||state.controlsOpen||state.suppressActivate||weatherOpen)return;
    if (e.keyCode === 403) { cycleWallpaper(1); e.preventDefault(); }
    else if (e.keyCode === 404) { cycleWallpaper(-1); e.preventDefault(); }
    
  });
  document.addEventListener("keyup", onKeyUp);
  if(localAccountEnabled())restoreLocalAccount().then(start,start);else start();
})();
