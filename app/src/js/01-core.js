/* Clean Home - a Tizen TV launcher.
 *
 * Public APIs only: getAppsInfo to list, tizen.application.launch to open, and
 * the native Settings / Samsung Home apps for hand-off. No vconf, no Home
 * reassignment, no root.
 *
 * The dock is chosen by the viewer (Edit Home in the top-right controls), not
 * guessed from a hard-coded list. Known brands use bundled marks because the
 * iconPath from the TV is not always the icon the TV itself shows.
 */
(function () {
  "use strict";

  // Start-up steps run in order at the end of this file. Steps marked "later" wait for the first frame.
  var readySteps=[],laterSteps=[];
  function onReady(step){readySteps.push(step);}
  function onLater(step){laterSteps.push(step);}
  function start(){
    readySteps.forEach(function(step){step();});
    requestAnimationFrame(function(){setTimeout(function next(){
      var step=laterSteps.shift();
      if(!step)return;
      step();
      setTimeout(next,0);
    },0);});
  }
  // Fetch pictures the viewer is about to reach, one at a time, while the remote is idle.
  var preloaded=new Map(),preloadQueue=[],preloading=false;
  function preload(urls){
    preloadQueue=urls.filter(function(url){return url&&!preloaded.has(url);});
    if(!preloading)preloadNext();
  }
  function preloadNext(){
    var url=preloadQueue.shift();
    preloading=!!url;
    if(!url)return;
    if(document.hidden||Date.now()-lastInputAt<600){
      preloadQueue.unshift(url);
      setTimeout(preloadNext,document.hidden?4000:600);return;
    }
    var img=new Image();
    img.referrerPolicy="no-referrer";img.decoding="async";img.fetchPriority="low";img.src=url;
    // Only the download is kept warm. Decoded pictures would fill the TV's small graphics memory.
    preloaded.set(url,true);
    if(preloaded.size>60)preloaded.delete(preloaded.keys().next().value);
    img.onload=preloadNext;
    img.onerror=function(){preloaded.delete(url);preloadNext();};
  }
  // Any picture inside a .wait box ends its skeleton once it has loaded or failed.
  ["load","error"].forEach(function(type){
    document.addEventListener(type,function(e){
      if(e.target.tagName!=="IMG")return;
      var box=e.target.closest(".wait");
      if(box)box.classList.remove("wait");
    },true);
  });
  function skeleton(kind,count){return ('<div class="skel '+kind+'"></div>').repeat(count||1);}

  var SELF = "ClnHome001.Launcher";
  try{SELF=tizen.application.getCurrentApplication().appInfo.id;}catch(e){}
  var SETTINGS_APP = "com.samsung.tv.coba.setting";
  var SAMSUNG_HOME = "com.samsung.tv.csfs";
  var NETWORK_SETTINGS = "org.tizen.NetworkSetting-Tizen";
  var SOURCE_APP = "com.samsung.tv.coba.source";
  var LIVETV_APP = "com.samsung.tv.coba.livetv";
  var STORE_KEY = "cleanhome.v2";
  var MAX_DOCK = 9;

  var INTERNAL_IDS = [
    "adplatform.ADPlayer", "WykOS4t4F0.cmsWebApp", "25emanual3.emanual",
    "ZODRT12q2l.WebAccountExtension", "ByJlgt0XeD.CastSettingsApp",
    "tv6pbVMQFF.PrivacyChoices", "com.samsung.tv.cobalt-yt"
  ];

  var DEMO_APPS = [
    { id: "3201907018807", name: "Netflix", iconPath: "icons/apps/netflix.png" },
    { id: "3201910019365", name: "Prime Video" },
    { id: "111299001912", name: "YouTube" },
    { id: "3201512006785", name: "Plex", iconPath: "icons/apps/plex.png" },
    { id: "3201606009684", name: "Spotify", iconPath: "icons/apps/spotify.png" },
    { id: "3201703007751", name: "Apple TV" },
    { id: "CXNLCPYe82.dstvnow", name: "DStv Stream", iconPath: "icons/apps/dstv.png" },
    { id: "org.tizen.browser", name: "Internet", iconPath: "icons/apps/internet.png" },
    { id: "com.samsung.tv.coba.livetv", name: "LiveTV" }
  ];

  /* The dock the viewer asked for. Ids first, names as a fallback. */
  var DEFAULT_IDS = [
    "9Ur5IzDKqV.TizenYouTube", "org.tizen.netflix-app", "org.tizen.primevideo",
    "CXNLCPYe82.dstvnow", "rJeHak5zRg.Spotify", "kIciSQlYEM.plex", "org.tizen.browser",
    "com.samsung.tv.coba.livetv"
  ];
  var DEFAULT_NAMES = [
    "YouTube", "Netflix", "Prime Video", "DStv Stream", "Spotify", "Plex", "Internet",
    "LiveTV"
  ];

  var BRANDS = [
    { match: "netflix", icon: "icons/netflix.svg", color: "#E50914" },
    { match: "youtube", icon: "icons/youtube-card.svg", color: "#FF0000", card: true },
    { match: "spotify", icon: "icons/spotify.svg", color: "#1DB954" },
    { match: "plex", icon: "icons/plex.svg", color: "#E5A00D" },
    { match: "apple tv", icon: "icons/appletv.svg", color: "#FFFFFF", dark: true },
    { match: "prime video", icon: "icons/primevideo-card.svg", color: "#00A8E1", card: true },
    { match: "dstv", icon: "icons/apps/dstv.png", color: "#00A8E1" },
    { match: "disney", letter: "D+", color: "#6C8CFF" }
  ];

  /* Theme presets, after cleanyourtv's theme folders. */
  var THEMES = [
    { id: "obsidian", name: "Clear glass", aurora: false, columns: 5 },
    { id: "aurora", name: "Aurora", aurora: true, columns: 5 },
    { id: "six", name: "Sunset · 6 columns", aurora: false, columns: 6 },
    { id: "midnight", name: "Midnight", columns: 5 }
  ];

  var state = {
    view: "home",
    editing: false,
    titleKey: "",
    titleIndex: -1,
    focusedTile: null,
    wallOpen: false,
    wallIndex: 1,
    controlsOpen: false,
    controlsIndex: 0,
    reordering: false,
    reorderOriginal: null,
    holdTimer: null,
    holdFired: false,
    suppressActivate: false,
    columns: 5,
    zone: "dock",
    dockIndex: 0,
    utilIndex: 0,
    network: "",
    wifiSsid: "",
    wifiStatus: "",
    videoSources: null,
    gridIndex: 0,
    apps: [],
    dock: [],
    grid: []
  };

  var el = {
    stage: document.getElementById("stage"),
    wallpaper: document.getElementById("wallpaper"),
    wallpaperDim: document.getElementById("wallpaper-dim"),
    wallpaperStill: document.getElementById("wallpaper-still"),
    wallpaperStillNext: document.getElementById("wallpaper-still-next"),
    time: document.getElementById("time"),
    date: document.getElementById("date"),
    weather: document.getElementById("weather"),
    wxIcon: document.getElementById("wx-icon"),
    wxTemp: document.getElementById("wx-temp"),
    wxHilo: document.getElementById("wx-hilo"),
    controls: document.getElementById("controls"),
    controlsList: document.getElementById("controls-list"),
    utils: document.getElementById("utils"),
    utilPlate: document.getElementById("util-plate"),
    eyebrowStack: document.getElementById("eyebrow-stack"),
    titleStack: document.getElementById("title-stack"),
    subStack: document.getElementById("sub-stack"),
    dock: document.getElementById("dock"),
    dockPlate: document.getElementById("dock-plate"),
    gridPlate: document.getElementById("grid-plate"),
    grid: document.getElementById("grid"),
    empty: document.getElementById("empty"),
    emptyText: document.getElementById("empty-text"),
    toast: document.getElementById("toast"),
    wallpicker: document.getElementById("wallpicker"),
    wallgrid: document.getElementById("wallgrid"),
    glow: document.getElementById("glow"),
    greeting: document.getElementById("greeting"),
    npCard: document.getElementById("np-card"),
    npArt: document.getElementById("np-art"),
    npNote: document.getElementById("np-note"),
    npTitle: document.getElementById("np-title"),
    npArtist: document.getElementById("np-artist"),
    npFill: document.getElementById("np-fill"),
    npState: document.getElementById("np-state")
  };

  var PLAY_ICON = '<svg viewBox="0 0 24 24" width="30" height="30" fill="#f3f5f8"><path d="M8 5l11 7-11 7z"/></svg>';
  var PAUSE_ICON = '<svg viewBox="0 0 24 24" width="30" height="30" fill="#f3f5f8"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
