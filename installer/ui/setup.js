"use strict";
var token = location.hash.slice(1), data, pick, tv = null, step = 0, group = "world", feedState = {}, places = [], scan = null, note = null, timer = 0, bridgeFolder = "";
try { if (token) sessionStorage.setItem("t", token); else token = sessionStorage.getItem("t") || ""; } catch (e) {}
if(!token)token="desktop";

var page = document.getElementById("page"), back = document.getElementById("back"), next = document.getElementById("next"), hint = document.getElementById("hint");
function $(q) { return page.querySelector(q); }
function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
async function api(name, body) {
  var r, j;
  try {
    r = await fetch("/api/" + name, { method: body ? "POST" : "GET", headers: { "X-Setup": token, "Content-Type": "application/json" }, body: body instanceof Blob ? body : body ? JSON.stringify(body) : undefined });
    j = await r.json();
  } catch (e) { throw Error("The setup program has stopped. Start it again."); }
  if (!r.ok) throw Error(j.error || "That did not work.");
  return j;
}
var saving = 0;
function save() { clearTimeout(saving); saving = setTimeout(function () { api("save", { pick: pick }).catch(function () {}); }, 250); }
function saveNow() { clearTimeout(saving); return api("save", { pick: pick }); }
function tell(text, good) { note = text ? { text: text, good: good } : null; var box = $("#note"); if (box) box.innerHTML = note ? '<div class="message' + (good ? " good" : "") + '" role="alert">' + esc(text) + "</div>" : ""; }
function noteBox() { return '<div id="note">' + (note ? '<div class="message' + (note.good ? " good" : "") + '">' + esc(note.text) + "</div>" : "") + "</div>"; }
function link(url, text) { return '<a href="' + url + '" data-link>' + (text || url.replace("https://", "")) + "</a>"; }
function regionName(code) { try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code); } catch (e) { return code; } }
var topics = { world: "World", business: "Business", tech: "Technology", science: "Science", health: "Health", culture: "Culture", sport: "Sports", custom: "My feeds" };
function groupName(g) { return topics[g] || regionName(g); }
function options(list, value) { return list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === value ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join(""); }
function iconURL() { return pick.icon === "own" ? pick.iconData : "icons/" + pick.icon + ".png"; }
async function busy(button, text, work) {
  var old = button.textContent; button.disabled = true; button.textContent = text; tell("");
  try { await work(); } catch (e) { tell(e.message); }
  if (button.isConnected) { button.disabled = false; button.textContent = old; }
}
// Polls the running job until it ends.
async function follow(show) {
  for (;;) {
    await new Promise(function (r) { timer = setTimeout(r, 450); });
    var job = await api("job");
    show(job);
    if (!job.running && !/-wait$/.test(job.kind)) return job;
  }
}

var steps = [
  { name: "Before you start", ok: function () { return pick.accepted; }, why: "Please read this page and tick the box.",
    html: function () {
      return '<div class="welcome"><div><small>GET STARTED</small><h1>Your TV, your way.</h1><p>Build a personal home screen for your Samsung TV in about ten minutes.</p></div><div class="miniTV" aria-hidden="true"><b>09:41</b><i></i><em></em></div></div>'+
        '<div class="needs"><div><b>Same network</b><p>Connect your TV and computer.</p></div><div><b>Samsung account</b><p>Sign in to create a TV certificate.</p></div></div>'+
        "<h2>Before you begin</h2><ul class='notes'>" +
        "<li>Use at your own risk. Back up your settings first. Changes can affect TV features, stored data and warranty coverage.</li>" +
        "<li>Clean Home is independent of Samsung and the streaming services.</li>" +
        "<li>Samsung can change or block Developer Mode, certificates and installed apps with any update.</li>" +
        "<li>Home and startup controls require compatible TV software and are optional.</li>" +
        "<li>Your certificates and preferences are saved locally.</li></ul>" +
        '<label class="check"><input type="checkbox" id="accept"' + (pick.accepted ? " checked" : "") + "><span>I have read this and accept that I use this program at my own risk.</span></label>";
    },
    bind: function () { $("#accept").onchange = function () { pick.accepted = this.checked; save(); frame(); }; } },

  { name: "Your TV", ok: function () { return tv && tv.ready; }, why: "Connect to the TV to continue.",
    html: function () {
      return "<h1>Connect to your TV</h1><p>The TV and this computer must be in the same network.</p>" +
        "<ol class='guide'><li><b>Turn on Developer Mode</b><p>On the TV open Apps, then App settings. Type <code>12345</code> on the remote or the on-screen number pad.</p></li>" +
        "<li><b>Enter this computer’s address</b><p>Switch Developer Mode on and enter " + (data.computer.length ? data.computer.map(function (a) { return "<code>" + a + "</code>"; }).join(" or ") : "the IP address of this computer") + " as Host PC IP.</p></li>" +
        "<li><b>Restart the TV</b><p>Hold the power button on the remote until the TV starts again.</p></li></ol><p style='margin-top:12px;font-size:14px'>Vetro is already on this TV? Then keep 127.0.0.1 as Host PC IP and turn on “Allow SDB from the local network” in its dashboard.</p>" +
        '<div class="row" style="margin-top:24px"><button id="scan">Find my TV</button><label class="field grow">or enter its IP address<input id="ip" inputmode="decimal" placeholder="192.168.1.50" value="' + esc(pick.ip) + '"></label><button id="connect" class="main">Connect</button></div>' +
        '<div class="list" id="found">' + foundHTML() + "</div>" + (tv && tv.ready ? '<div class="message good">Connected to ' + esc(tv.name || tv.model) + ", " + esc(tv.model) + (tv.tizen ? ", Tizen " + esc(tv.tizen) : "") + ".</div>" : "") + noteBox();
    },
    bind: function () {
      $("#scan").onclick = function () { busy(this, "Searching…", async function () { scan = await api("scan", {}); $("#found").innerHTML = foundHTML(); if (!scan.length) tell("No Samsung TV found. Enter its IP address. You find it on the TV under Settings, Connection, Network."); }); };
      $("#ip").oninput = function () { pick.ip = this.value.trim(); save(); };
      $("#ip").onkeydown = function (e) { if (e.key === "Enter") $("#connect").click(); };
      $("#connect").onclick = function () { busy(this, "Connecting…", async function () { tv = null; frame(); tv = await api("connect", { ip: pick.ip }); note = null; draw(); }); };
      $("#found").onclick = function (e) { var b = e.target.closest("[data-ip]"); if (b) { pick.ip = $("#ip").value = b.dataset.ip; save(); $("#connect").click(); } };
    } },

  { name: "Name and look", ok: function () { return pick.name.trim() && pick.icon; }, why: "Give the app a name.",
    html: function () {
      return '<h1>Name and look</h1><p>This is how the launcher appears in the TV’s app list.</p><div class="look"><div>' +
        '<label class="field" style="margin-top:20px">App name<input id="name" maxlength="30" value="' + esc(pick.name) + '"></label>' +
        '<h2>App icon</h2><div class="icons">' + data.icons.map(function (n) { return '<button data-icon="' + n + '" aria-label="' + n + '" class="' + (pick.icon === n ? "on" : "") + '"><img src="icons/' + n + '.png" alt=""></button>'; }).join("") +
        '<button data-icon="own" class="' + (pick.icon === "own" ? "on" : "") + '">' + (pick.iconData ? '<img src="' + pick.iconData + '" alt="Your picture">' : "Own picture") + '</button></div><input type="file" id="file" accept="image/*" hidden>' +
        '<label class="field" style="margin-top:22px">Language<select id="lang">' + options([["", "Same as the TV"]].concat(data.options.languages), pick.language) + "</select></label></div>" +
        '<div class="tv" aria-hidden="true"><div><time>' + new Date().toTimeString().slice(0, 5) + '</time><small id="tvname"></small><div class="dock"><img id="tvicon" alt=""><i></i><i></i><i></i><i></i></div></div></div></div>' + noteBox();
    },
    bind: function () {
      function preview() { $("#tvname").textContent = pick.name; $("#tvicon").src = iconURL(); }
      preview();
      $("#name").oninput = function () { pick.name = this.value; save(); preview(); frame(); };
      $("#lang").onchange = function () { pick.language = this.value; save(); };
      $(".icons").onclick = function (e) {
        var b = e.target.closest("[data-icon]"); if (!b) return;
        if (b.dataset.icon === "own") { $("#file").click(); return; }
        pick.icon = b.dataset.icon; save(); draw();
      };
      $("#file").onchange = async function () {
        try {
          var bitmap = await createImageBitmap(this.files[0]), c = document.createElement("canvas"), side = Math.min(bitmap.width, bitmap.height);
          c.width = c.height = 512;
          c.getContext("2d").drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 512, 512);
          pick.iconData = c.toDataURL("image/png"); pick.icon = "own"; save(); note = null; draw();
        } catch (e) { tell("This picture could not be opened. Use a PNG or JPG file."); }
      };
    } },

  { name: "Place and weather", ok: function () { return pick.lat != null; }, why: "Choose your place for the weather.",
    html: function () {
      return "<h1>Place and weather</h1><p>The weather and the sunrise theme use this place. You can change everything later on the TV.</p>" +
        '<div class="row" style="margin-top:20px"><label class="field grow">Town or postcode<input id="q" placeholder="Search" autocomplete="off"></label><button id="go">Search</button></div><div class="list" id="places">' + placeHTML() + "</div>" +
        '<div class="grid2"><label class="field">Weather service<select id="model">' + options(data.options.weather, pick.weatherModel) + '</select></label><label class="field">Temperature<select id="unit">' + options([["c", "Celsius"], ["f", "Fahrenheit"]], pick.f ? "f" : "c") + '</select></label>' +
        '<label class="field">Country for “Where to watch”<select id="country">' + options(countryList(), pick.country) + "</select></label></div>" +
        "<p style='margin-top:18px;font-size:14px'>Forecasts come from " + link("https://open-meteo.com") + ". Automatic picks the best national service for your place. Streaming offers come from " + link("https://www.justwatch.com", "JustWatch") + ".</p>" + noteBox();
    },
    bind: function () {
      function search() { busy($("#go"), "Searching…", async function () { places = await api("places", { q: $("#q").value, lang: pick.language }) || []; $("#places").innerHTML = placeHTML(); if (!places.length) tell("Nothing found. Try the name of the nearest town."); }); }
      $("#go").onclick = search;
      $("#q").onkeydown = function (e) { if (e.key === "Enter") search(); };
      $("#places").onclick = function (e) {
        var b = e.target.closest("[data-place]"); if (!b || b.dataset.place === "now") return;
        var p = places[+b.dataset.place];
        pick.city = p.name; pick.region = [p.admin1, p.country].filter(Boolean).join(", "); pick.lat = p.latitude; pick.lon = p.longitude;
        if (data.options.countries.includes(p.country_code)) pick.country = p.country_code;
        pick.f = p.country_code === "US"; places = []; save(); draw();
      };
      $("#model").onchange = function () { pick.weatherModel = this.value; save(); };
      $("#unit").onchange = function () { pick.f = this.value === "f"; save(); };
      $("#country").onchange = function () { pick.country = this.value; save(); };
    } },

  { name: "News", ok: function () { return pick.newsIds.length; }, why: "Choose at least one source.",
    html: function () {
      var groups = Array.from(new Set(data.sources.map(function (s) { return s.group; }))), named = groups.filter(function (g) { return topics[g]; });
      groups = named.concat(["custom"], groups.filter(function (g) { return !topics[g]; }).sort(function (a, b) { return (b === pick.country) - (a === pick.country) || groupName(a).localeCompare(groupName(b)); }));
      var list = allSources().filter(function (s) { return s.group === group; });
      return "<h1>News</h1><p>World news is chosen for you. Add the topics and countries you want to follow. Stories stay in their original language.</p>" +
        '<div class="news"><div class="groups">' + groups.map(function (g) {
          var n = allSources().filter(function (s) { return s.group === g && pick.newsIds.includes(s.id); }).length;
          return '<button data-group="' + g + '" class="' + (g === group ? "on" : "") + '">' + esc(groupName(g)) + "<em>" + (n || "") + "</em></button>";
        }).join("") + "</div><div><h2 style='margin:0 0 6px'>" + esc(groupName(group)) + "</h2>" + list.map(function (s) {
          var st = feedState[s.id];
          return '<label class="tick"><input type="checkbox" data-id="' + esc(s.id) + '"' + (pick.newsIds.includes(s.id) ? " checked" : "") + "><span>" + esc(s.name) + '</span><small class="state-' + (st || "") + '">' + (st ? { ok: "Working", old: "No news in two days", bad: "Not reachable" }[st] : "") + "</small>" + (s.group === "custom" ? '<button class="plain" data-drop="' + esc(s.id) + '">Remove</button>' : "") + "</label>";
        }).join("") +
        (group === "custom" ? '<div class="grid2"><label class="field">Name<input id="fname" maxlength="40" placeholder="My newspaper"></label><label class="field">RSS or Atom address<input id="furl" placeholder="https://…"></label></div><button id="fadd" style="margin-top:14px">Add feed</button>' : "") +
        '<div class="row" style="margin-top:18px"><button id="check">Test chosen sources</button><small id="count" style="color:var(--soft)">Chosen: ' + pick.newsIds.length + "</small></div>" + noteBox() + "</div></div>";
    },
    bind: function () {
      $(".groups").onclick = function (e) { var b = e.target.closest("[data-group]"); if (b) { group = b.dataset.group; note = null; var at = this.scrollTop; draw(); $(".groups").scrollTop = at; } };
      page.querySelectorAll("[data-id]").forEach(function (box) {
        box.onchange = function () { var id = this.dataset.id; pick.newsIds = this.checked ? pick.newsIds.concat(id) : pick.newsIds.filter(function (x) { return x !== id; }); save(); var at = $(".groups").scrollTop; draw(); $(".groups").scrollTop = at; };
      });
      page.querySelectorAll("[data-drop]").forEach(function (b) { b.onclick = function (e) { e.preventDefault(); var id = b.dataset.drop; pick.newsCustom = pick.newsCustom.filter(function (f) { return f.id !== id; }); pick.newsIds = pick.newsIds.filter(function (x) { return x !== id; }); save(); draw(); }; });
      $("#check").onclick = function () { busy(this, "Testing…", async function () { feedState = await api("feeds", { feeds: allSources().filter(function (s) { return pick.newsIds.includes(s.id); }) }); var bad = Object.keys(feedState).filter(function (k) { return feedState[k] === "bad"; }).map(function (k) { return allSources().find(function (s) { return s.id === k; }).name; }); draw(); tell(bad.length ? "Not reachable: " + bad.join(", ") + "." : "All chosen sources answer.", !bad.length); }); };
      if ($("#fadd")) $("#fadd").onclick = function () { busy(this, "Testing…", async function () {
        var f = { id: "own-" + Date.now().toString(36), name: $("#fname").value.trim(), group: "custom", lang: "", url: $("#furl").value.trim() };
        if (!f.name || !/^https:\/\//.test(f.url)) throw Error("Enter a name and an address that starts with https://.");
        if ((await api("feeds", { feeds: [f] }))[f.id] === "bad") throw Error("There is no RSS or Atom feed at this address.");
        pick.newsCustom = (pick.newsCustom || []).concat(f); pick.newsIds = pick.newsIds.concat(f.id); save(); draw();
      }); };
    } },

  { name: "Extras", ok: function () { return true; },
    html: function () {
      return "<h1>Extras</h1><p>Both are optional. You can start the setup again later to add them.</p>" +
        "<h2>Spotify on the home screen</h2><p>Shows what is playing and lets you control it. Needs Spotify Premium and your own free Spotify app, because Spotify does not allow a shared one.</p>" +
        "<ol class='guide'><li><b>Create the app</b><p>Open " + link("https://developer.spotify.com/dashboard") + ", choose Create app and tick Web API and Web Playback SDK.</p></li>" +
        "<li><b>Add the redirect address</b><p><code>http://127.0.0.1:8795/callback</code></p></li>" +
        '<li><b>Paste the Client ID</b><div class="row" style="margin-top:6px"><input class="grow" id="client" style="flex:1" placeholder="32 characters" value="' + esc(pick.spotifyId) + '"><button id="spotify">' + (data.spotify ? "Connect again" : "Connect Spotify") + "</button></div>" + (data.spotify ? "<p class='state-ok'>Connected</p>" : "") + "</li></ol>" +
        "<h2>SmartThings devices</h2><p>Control lamps, plugs and other devices from the home screen.</p>" +
        "<p><b>Easiest, no computer needed:</b> paste a SmartThings Personal Access Token. Create one at " + link("https://account.smartthings.com/tokens", "account.smartthings.com/tokens") + " and tick Devices (list, read, execute), Scenes (read, execute) and Locations (read).</p>" +
        '<div class="row" style="margin-top:8px"><input class="grow" id="sttoken" style="flex:1" placeholder="Personal Access Token" value="' + esc(pick.smartToken || "") + '"></div>' +
        (pick.smartToken ? "<p class='state-ok'>Token saved. No computer bridge needed.</p>" : "") +
        "<p style='margin-top:14px;font-size:14px;opacity:.75'>Or run a computer bridge instead (a small program on a computer that stays on, with " + link("https://nodejs.org", "Node.js") + " 24 or newer):</p>" +
        '<label class="check"><input type="checkbox" id="bridge"' + (pick.bridge ? " checked" : "") + "><span>Use the computer bridge</span></label>" +
        (pick.bridge && bridgeFolder ? "<p style='margin-top:12px'>Open a terminal in this folder and run the three commands. The second one opens Samsung’s sign-in.</p><pre>cd \"" + esc(bridgeFolder) + "\"\nnpm install\nnpm run login\nnpm start</pre>" : "") + noteBox();
    },
    bind: function () {
      $("#client").oninput = function () { pick.spotifyId = this.value.trim(); save(); };
      $("#spotify").onclick = function () { busy(this, "Waiting for Spotify…", async function () { await saveNow(); await api("spotify", { client: pick.spotifyId }); var job = await follow(function () {}); if (job.error) throw Error(job.error); data.spotify = true; draw(); }); };
      $("#sttoken").oninput = function () { pick.smartToken = this.value.trim(); save(); };
      $("#bridge").onchange = async function () { pick.bridge = this.checked; save(); try { bridgeFolder = pick.bridge ? (await api("bridge", {})).folder : ""; note = null; draw(); } catch (e) { pick.bridge = false; save(); draw(); tell(e.message); } };
    } },

  { name: "Certificate", ok: function () { return tv && tv.expires; }, why: "The TV only accepts apps with a certificate made for it.",
    html: function () {
      return "<h1>Certificate for your TV</h1><p>Samsung TVs only install apps that are signed for that exact TV. Samsung issues the certificate for free. You need a Samsung account.</p>" +
        "<ol class='guide'><li><b>Sign in on Samsung’s page</b><p>Your browser opens account.samsung.com. This program never sees your password.</p></li><li><b>Come back here</b><p>The certificate is made and stored on this computer.</p></li></ol>" +
        (tv && tv.expires ? '<div class="message good">The certificate for this TV is valid until ' + esc(tv.expires) + ".</div>" : "") +
        '<div class="row" style="margin-top:22px"><button id="sign" class="' + (tv && tv.expires ? "" : "main") + '">' + (tv && tv.expires ? "Make a new one" : "Sign in to Samsung") + '</button><span id="stage"></span></div>' + noteBox() +
        "<details><summary>Good to know</summary><p style='margin-top:8px'>The certificate lasts one year. The launcher keeps working after that. You only need a new one to install or update. Keep the folder with the certificates: an update must be signed by the same author.</p></details>";
    },
    bind: function () {
      $("#sign").onclick = function () { busy(this, "Waiting for Samsung…", async function () {
        await certify(); draw();
      }); };
    } },

  { name: "Install", ok: function () { return data.installed; }, why: "Install the launcher to continue.",
    html: function () {
      var news = pick.newsIds.length;
      return "<h1>Install on the TV</h1><p>Keep the TV switched on.</p>" +
        '<div class="card" style="margin-top:20px;display:flex;gap:18px;align-items:center"><img src="' + iconURL() + '" width="72" height="72" style="border-radius:18px" alt=""><div><b style="font-weight:500;font-size:19px">' + esc(pick.name) + "</b><p>" + esc(tv ? tv.name || tv.model : "") + "<br>" + esc(pick.city) + ", news sources: " + news + "</p></div></div>" +
        '<div id="run"></div><button id="install" class="main" style="margin-top:20px">' + (data.installed ? "Install again" : "Install now") + "</button>" + (data.installed ? '<div class="message good">' + esc(data.installed) + "</div>" : "") + noteBox();
    },
    bind: function () {
      $("#install").onclick = function () { busy(this, "Installing…", async function () {
        await saveNow(); await api("install", {});
        $("#run").innerHTML = '<div class="bar"><i></i></div><p id="text"></p>';
        var job = await follow(function (j) { var i = $(".bar i"); if (i) { i.style.width = j.percent + "%"; $("#text").textContent = j.text; } });
        if (job.error) { tell(job.error); if (job.log) $("#note").insertAdjacentHTML("beforeend", "<pre>" + esc(job.log) + "</pre>"); return; }
        data.installed = job.log; note = null; await reload().catch(function () {}); draw();
      }); };
    } },

  { name: "Home & startup", ok: function () { return true; },
    html: function () {
      var mine = data.tvs.find(function (t) { return tv && t.ip === tv.ip; });
      return guideHTML(mine || { ip: tv ? tv.ip : "TV-ADDRESS", pick: pick, tizen:tv&&tv.tizen }, null);
    }, bind: function () { if(tv)showPanel(data.tvs.find(t=>t.ip===tv.ip)); } }
];
// Signs in to Samsung and makes the certificate for the connected TV.
async function certify() {
  await api("samsung", {});
  var job = await follow(function (j) { var s = $("#stage"); if (s) s.textContent = j.text; });
  if (job.error) throw Error(job.error);
  tv = await api("connect", { ip: pick.ip }); note = null;
}
// The steps for the Home button. state is what the setup saw on this TV, or null.
function foundHTML() { return (scan || []).map(function (t) { return '<button class="pick' + (tv && tv.ip === t.ip ? " on" : "") + '" data-ip="' + esc(t.ip) + '"><div><b>' + esc(t.name) + "</b><span>" + esc(t.model) + ", " + esc(t.ip) + (t.devMode ? "" : ", Developer Mode is off") + "</span></div></button>"; }).join(""); }
function placeHTML() {
  if (places.length) return places.map(function (p, i) { return '<button class="pick" data-place="' + i + '"><div><b>' + esc(p.name) + "</b><span>" + esc([p.admin1, p.country].filter(Boolean).join(", ")) + "</span></div></button>"; }).join("");
  return pick.city ? '<button class="pick on" data-place="now"><div><b>' + esc(pick.city) + "</b><span>" + esc(pick.region) + "</span></div></button>" : "";
}
function countryList() { return data.options.countries.map(function (c) { return [c, regionName(c)]; }).sort(function (a, b) { return a[1].localeCompare(b[1]); }); }
function allSources() { return data.sources.concat(pick.newsCustom || []); }

// ---- the page for people who already have the app
var overview = false, news = null, seen = {}, looking = false;
function older(a, b) { var x = a.split(".").map(Number), y = b.split(".").map(Number); for (var i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; }
function home() {
  overview = "list"; note = null; clearTimeout(timer);
  document.getElementById("steps").innerHTML = ""; document.getElementById("tvs").hidden = true; document.getElementById("apps").hidden = false;
  document.querySelector("section footer").hidden = true;
  paintHome(); page.scrollTop = 0; page.focus();
}
function paintHome() {
  var latest = news && news.version;
  page.innerHTML = "<h1>Your TVs</h1><p>" + (!news ? "Checking for updates…" : news.offline ? "Automatic checks are off." : news.problem ? esc(news.problem) + " This setup contains version " + esc(latest) + "." : "Newest version: " + esc(latest) + ".") + "</p><div class='list' style='margin-top:22px'>" + data.tvs.map(function (t) {
    var due = data.appVersion && (!t.version || older(t.version, data.appVersion));
    return '<div class="card tvcard" data-tv="' + t.id + '"><img src="' + (t.pick.icon === "own" ? t.pick.iconData : "icons/" + esc(t.pick.icon) + ".png") + '" alt="" width="64" height="64"><div class="grow"><b>' + esc(t.name || t.model) + "</b><p>" + esc(t.pick.name) + ", " + (t.version ? "version " + esc(t.version) : "version not known") + (data.appVersion && !due ? ". Up to date." : due ? ". <span class='state-ok'>Update to " + esc(data.appVersion) + "</span>" : "") + "</p>" + stateHTML(t) + '<div class="run"></div></div><div class="acts">' +
      '<button data-do="update" class="' + (due ? "main" : "") + '"' + (latest ? "" : " disabled") + ">" + (due || !latest ? "Update" : "Install again") + '</button><button data-do="edit">Change settings</button><button data-do="guide">Home &amp; startup</button><button data-do="debloat">Debloat</button><button data-do="forget" class="plain" title="Only removes it from this list">Remove</button></div></div>';
  }).join("") + "</div>" + noteBox() + '<div class="row" style="margin-top:20px"><button id="add">Set up another TV</button><button id="again">Check again</button></div>' +
    (news && news.setup ? '<div class="card" style="margin-top:22px"><b style="font-weight:500">New in ' + esc(latest) + '</b><p style="white-space:pre-line">' + esc((news.notes || "").replace(/[#*`]/g, "").trim().slice(0, 1200)) + "</p><p>There is also a newer setup program: " + link(news.page, "download page") + ".</p></div>" : "") +
    "<p style='margin-top:18px;font-size:14px'>An update keeps the settings you changed on the TV.</p>";
  $("#add").onclick = function () { tv = null; scan = null; data.installed = ""; pick.ip = ""; leaveHome(1); };
  $("#again").onclick = check; if(news)updateLabel(news);
  page.querySelectorAll("[data-do]").forEach(function (b) { b.onclick = function () { act(b, data.tvs.find(function (t) { return t.id === b.closest("[data-tv]").dataset.tv; })); }; });
}
function stateHTML(t) {
  var s = seen[t.id];
  if (!s) return looking ? "<p style='font-size:14px'>Looking for the TV…</p>" : "";
  return "<p style='font-size:14px'>" + (s.port ? "<span class='state-ok'>Connected" + (s.dashboard ? " · Vetro detected" : "") + "</span>" : s.on ? "<span class='state-old'>" + esc(s.help) + "</span>" : "The TV is off or has a new address. Update looks for it.") + "</p>";
}
async function look() { looking = true; try { seen = await api("probe", {}); await reload(); } catch (e) {} looking = false; if (overview === "list" && !page.querySelector(".bar")) paintHome(); }
function guideHTML(t,state,cleanup){
 var v=state?.tizen||t.tizen||'',ver=parseFloat(v)||0,early=ver>0&&ver<6;
 return '<small class="eyebrow">'+esc(t.name||t.model||t.ip)+(v?'　/　Tizen '+esc(v):'')+'</small><h1>Home &amp; startup</h1>'+
 '<h2>Open Clean Home now</h2><p>This opens the launcher on the TV. It works on any model without root, and is the reliable way to jump to Clean Home.</p>'+
 '<div class="row" style="margin-top:12px"><button id="launchnow" class="main">Open on the TV</button><span id="launchrun" style="margin-left:12px"></span></div>'+
 (early?
  '<h2>Remapping the Home button on Tizen 5.5</h2><div class="message">On Tizen 5.5 the physical Home button cannot be rebound without root. It is routed by a protected system database that only root can write — there is no supported non-root way, and the command tricks older guides use are blocked on current firmware. Everything below is optional and carries real risk.</div>'+
  '<h2>Without root: the watcher</h2><p>The only non-root approach is to reopen Clean Home whenever the TV returns to Samsung Home — using the button above, a remote shortcut, or a SmartThings routine that launches the app. Samsung Home still flashes first; it is a bounce, not a true remap.</p>'+
  '<h2>With root (advanced, at your own risk)</h2><p>Rooting the TV lets you truly remap Home and set a boot app. '+link("https://github.com/sebastianspicker/tiz0wn","tiz0wn")+' documents a reversible method for 2020 Tizen 5.5 sets (it keeps a byte-exact backup and can roll back). It is a real exploit on your own hardware: it can brick the TV, voids the warranty, and the steps are specific to your exact model and firmware. Read its instructions fully and back up first. Setup does not root the TV for you.</p>'
  :
  '<div id="panel" role="status">Checking TV capabilities…</div>'+
  '<h2>Startup options</h2><p>On the TV, open Settings → '+(ver>=6.5?'General &amp; Privacy → Start Screen Options':'General → Smart Features')+'. Turn off automatic Smart Hub startup and try Autorun Last App if available. Support varies by model.</p>'+
  '<h2>Advanced controls</h2><p>True Home-button and boot control on this version use an existing compatible '+link("https://github.com/andrearicci93/vetro","Vetro")+' installation on the TV. No PC is needed after a supported change. Setup does not install root.</p>');
}
async function showPanel(t,cleanup){
 const box=$("#panel");if(!box)return;
 if(!t){box.textContent="Open Your TVs after installing to manage this TV.";return}
 if(parseFloat(seen[t.id]?.tizen||t.tizen)<6)return;
 let info;
 try{info=await api("panel",{id:t.id})}catch(e){box.textContent=e.message;return}
 if(!box.isConnected)return;
 box.innerHTML='<div class="stack"></div><p class="feedback" role="status"></p>';
 const list=box.firstChild,feedback=box.lastChild;
 function action(title,text,kind,label,id){
  let row=document.createElement("div");row.className="tool";
  row.innerHTML="<div><b>"+esc(title)+"</b><p>"+esc(text)+"</p></div>";list.append(row);
  if(!kind)return;
  let btn=document.createElement("button");btn.textContent=label;row.append(btn);
  btn.onclick=async()=>{
   if(changing||!await approved(label+" · "+title,text+" Target TV — "+(t.name||t.ip)))return;
   changing=true;list.querySelectorAll('button').forEach(b=>b.disabled=true);
   try{
    await api("panel-action",{id:t.id,q:kind,client:id||""});let job;
    do{await new Promise(r=>setTimeout(r,450));job=await api("job");feedback.textContent=job.text}while(job.running);
    if(job.error)throw Error(job.error);
    flash(job.log);if(box.isConnected)await showPanel(t,cleanup);
   }catch(e){feedback.textContent=e.message}finally{changing=false;list.querySelectorAll('button').forEach(b=>b.disabled=false)}
  }
 }
 if(!cleanup){
  let active=info.mode==="custom"&&info.customApp==="ClnHome001.Launcher";
  if(active)action("Home button","Clean Home is selected. Restore Samsung Home to undo this change.","restore","Restore");
  else if(info.mode==="off"&&info.installed&&info.found&&!info.customApi&&!info.customApiActive)action("Home button","Use Clean Home as the TV launcher. Samsung Home remains installed.","home","Use Clean Home");
  else action("Home button","Unavailable. Check the installed launcher, Vetro mode and custom API permissions on the TV.");
  action("Start at boot",info.boot==null?"This TV does not report a startup setting.":(info.boot?"Enabled. ":"Disabled. ")+"Changes the Clean Home boot flag. Standby and cold starts can behave differently.",info.boot==null?null:info.boot?"unboot":"boot",info.boot?"Turn off":"Turn on");
 }else{
  action("Viewing data (ACR)","Recognition status reported by TV — "+(info.acrStatus??"Unknown")+". Change consent on the TV.");
  for(let [key,title,desc] of [["tracking","Advertising & tracking","Affects viewing data, ad players, analytics, personalization and some privacy screens. Smart Hub ads may remain."],["plus","Samsung TV Plus","Affects the TV Plus app, streaming player, helpers and power-on setting."]]){
   action(title,desc,key+"-off","Disable");action("Restore "+title,"Re-enable this group of services.",key+"-on","Enable")
  }
  action("Remove apps",info.appsKnown?"Only apps offered for removal by Vetro are listed.":"No compatible removal list was reported.");
  for(let item of info.items||[])action(item.label,"Deletes the app and its local data. Reinstallation may be unavailable. "+(item.packages||[]).map(p=>p.packageId).join(", "),"remove","Uninstall",item.id)
 }
}
async function guide(t,cleanup){
 overview="guide";note=null;page.scrollTop=0;
 page.innerHTML=guideHTML(t,seen[t.id],cleanup)+'<div class="row end"><button id="all">Your TVs</button><button id="look">Refresh</button></div>';
 $("#all").onclick=home;$("#look").onclick=()=>guide(t,cleanup);
 wireHome(t);
 if(parseFloat(seen[t.id]?.tizen||t.tizen)>=6)await showPanel(t,cleanup);
}
// Wires the non-root actions on the Home & startup page (launch now; the watcher idea).
function wireHome(t){
 var addr=t.port?t.ip+":"+t.port:t.ip;
 var lb=$("#launchnow"); if(lb)lb.onclick=async function(){
  lb.disabled=true;var r=$("#launchrun");r.textContent="Opening…";
  try{var m=await api("launch",{ip:addr});r.innerHTML='<span class="state-ok">'+esc(m)+'</span>';}
  catch(e){r.innerHTML='<span class="state-old">'+esc(e.message)+'</span>';}
  lb.disabled=false;
 };
}
// ---- Debloat: remove preinstalled apps over SDB, no root and no Vetro.
async function debloatPage(t){
 overview="debloat";note=null;page.scrollTop=0;
 var addr=t.port?t.ip+":"+t.port:t.ip, removed=t.removed||[];
 var v=seen[t.id]?.tizen||t.tizen||"";
 page.innerHTML='<small class="eyebrow">'+esc(t.name||t.model||t.ip)+(v?'　/　Tizen '+esc(v):'')+'</small><h1>Debloat</h1><p>Loading the app list from the TV…</p>'+
  '<div class="row end"><button id="all">Your TVs</button></div>';
 $("#all").onclick=home;
 var list;
 try{list=await api("applist",{ip:addr});}
 catch(e){page.querySelector("p").innerHTML='<div class="message">'+esc(e.message)+'</div>';return;}
 var safe=(list||[]).filter(function(a){return a.safe;}),locked=(list||[]).filter(function(a){return !a.safe;});
 var rows=safe.length?safe.map(function(a){
  return '<label class="pick" style="cursor:pointer"><input type="checkbox" class="rm" value="'+esc(a.id)+'"><div><b>'+esc(a.name)+"</b><span>"+esc(a.id)+"</span></div></label>";
 }).join(""):'<p style="opacity:.7">No removable store apps were found on this TV.</p>';
 page.innerHTML='<small class="eyebrow">'+esc(t.name||t.model||t.ip)+(v?'　/　Tizen '+esc(v):'')+'</small><h1>Debloat</h1>'+
  '<div class="message">Only apps you installed or that came from the Samsung store are listed. System apps are hidden and never touched — removing those can stop the TV starting. This works without root or Vetro. Removals stay after a reboot; store apps can be reinstalled from the Samsung Apps store, and a factory reset brings every preinstalled app back.</div>'+
  (removed.length?'<p style="margin-top:14px;font-size:14px">Already removed from this TV: '+esc(removed.join(", "))+"</p>":"")+
  '<h2>Remove apps</h2><div class="list">'+rows+"</div>"+
  (safe.length?'<div class="row" style="margin-top:14px"><button id="rmgo" class="main">Remove selected</button><span id="rmcount" style="opacity:.7"></span></div>':"")+
  '<div id="rmrun"></div>'+
  '<h2>Privacy on the TV</h2><p>These are manual steps on the TV, because they are not reachable over SDB. Open Settings → General'+(parseFloat(v)>=6.5?' &amp; Privacy':'')+' → Terms &amp; Privacy and withdraw consent for Viewing Information Services (ACR) and Interest-Based Advertising. Menu names vary by region.</p>'+
  '<p style="margin-top:18px;font-size:13px;opacity:.6">'+esc(String(locked.length))+' system apps are protected and not shown.</p>'+
  '<div class="row end" style="margin-top:20px"><button id="all">Your TVs</button></div>';
 $("#all").onclick=home;
 function picked(){return [].slice.call(page.querySelectorAll(".rm:checked")).map(function(c){return c.value;});}
 function count(){var n=picked().length;var c=$("#rmcount");if(c)c.textContent=n?n+" selected":"";}
 page.querySelectorAll(".rm").forEach(function(c){c.onchange=count;});
 var go=$("#rmgo");if(go)go.onclick=async function(){
  var apps=picked();if(!apps.length)return;
  go.disabled=true;var run=$("#rmrun");run.innerHTML='<div class="bar" style="margin-top:14px"><i></i></div><p></p>';
  try{
   await api("debloat",{ip:addr,apps:apps});
   var job=await follow(function(j){var i=run.querySelector("i"),p=run.querySelector("p");if(i)i.style.width=j.percent+"%";if(p)p.textContent=j.text;});
   var pre=job.log?'<pre style="white-space:pre-wrap;font-size:12px;opacity:.7;margin-top:8px">'+esc(job.log)+'</pre>':"";
   run.innerHTML=(job.error?'<div class="message">'+esc(job.error)+'</div>':'<div class="message good">Done. Removed '+apps.length+' app'+(apps.length>1?"s":"")+'. Check the TV’s app list to confirm.</div>')+pre;
   await reload().catch(function(){});
  }catch(e){run.innerHTML='<div class="message">'+esc(e.message)+'</div>';}
  go.disabled=false;
 };
}

// ---- any other .wgt app
var wgt = null, wgtDone = false;
function apps() {
  overview = "apps"; note = null; wgtDone = false; clearTimeout(timer);
  document.getElementById("steps").innerHTML = ""; document.getElementById("apps").hidden = true; document.getElementById("tvs").hidden = !data.tvs.length;
  document.querySelector("section footer").hidden = true;
  paintApps(); page.scrollTop = 0; page.focus();
}
function paintApps() {
  if (overview !== "apps") return;
  var on = tv && tv.ready;
  page.innerHTML = "<h1>Install another app</h1><p>Choose a .wgt file. It is signed with the certificate for your TV and installed. Only install apps from people you trust.</p>" +
    "<h2>App</h2><label class='drop' id='drop'><input type='file' id='wgt' accept='.wgt'>" +
    (wgt ? (wgt.icon ? "<img src='" + esc(wgt.icon) + "' alt='' width='56' height='56'>" : "") + "<span><b>" + esc(wgt.name) + "</b>" + (wgt.version ? "Version " + esc(wgt.version) : "") + (wgt.requires ? (wgt.version ? ", for" : "For") + " Tizen " + esc(wgt.requires) + " and later" : "") + "</span><em>Choose another file</em>" : "<span><b>Choose a .wgt file</b>or drop it here</span>") + "</label>" +
    "<h2>TV</h2><div class='list' id='known'>" + data.tvs.map(function (t) { return '<button class="pick' + (on && tv.ip === t.ip ? " on" : "") + '" data-to="' + esc(t.port ? t.ip + ":" + t.port : t.ip) + '"><div><b>' + esc(t.name || t.model) + "</b><span>" + esc(t.model) + ", " + esc(t.ip) + "</span></div></button>"; }).join("") + "</div>" +
    '<div class="row" style="margin-top:12px"><label class="field grow">' + (data.tvs.length ? "Another TV, by its IP address" : "IP address of the TV") + '<input id="to" inputmode="decimal" placeholder="192.168.1.50" value="' + esc(pick.ip) + '"></label><button id="link">Connect</button></div>' +
    (on ? '<div class="message good">Connected to ' + esc(tv.name || tv.model) + (tv.tizen ? ", Tizen " + esc(tv.tizen) : "") + ". " + (tv.expires ? "Its certificate is valid until " + esc(tv.expires) + "." : "") + "</div>" : "") +
    (on && !tv.expires ? '<h2>Certificate</h2><p>There is no certificate for this TV yet. Samsung issues it for free. Sign in on Samsung’s page, then come back here.</p><div class="row" style="margin-top:14px"><button id="sign" class="main">Sign in to Samsung</button><span id="stage"></span></div>' : "") +
    '<div id="run"></div><div class="row" style="margin-top:22px"><button id="put" class="main"' + (wgt && on && tv.expires ? "" : " disabled") + ">" + (wgtDone ? "Install again" : "Install on the TV") + '</button><button id="leave">Back</button></div>' + noteBox();
  $("#leave").onclick = function () { if (data.tvs.length) home(); else leaveHome(0); };
  async function take(file) {
    if (!file) return;
    $("#drop").classList.add("wait"); tell(""); wgtDone = false; var bad = "";
    try { wgt = null; wgt = await api("package", file); } catch (e) { bad = e.message; }
    note = bad ? { text: bad } : null; paintApps();
  }
  $("#wgt").onchange = function () { take(this.files[0]); };
  $("#drop").ondragover = function () { this.classList.add("over"); };
  $("#drop").ondragleave = function () { this.classList.remove("over"); };
  $("#drop").ondrop = function (e) { take(e.dataTransfer.files[0]); };
  function reachTV(button, address) { busy(button, "Connecting…", async function () { tv = null; wgtDone = false; pick.ip = address; await saveNow(); var bad = null; try { tv = await api("connect", { ip: address }); await reload(); } catch (e) { bad = { text: e.message }; } note = bad; paintApps(); }); }
  $("#link").onclick = function () { reachTV(this, $("#to").value.trim()); };
  $("#to").onkeydown = function (e) { if (e.key === "Enter") $("#link").click(); };
  $("#known").onclick = function (e) { var b = e.target.closest("[data-to]"); if (b) { $("#to").value = b.dataset.to; reachTV($("#link"), b.dataset.to); } };
  if ($("#sign")) $("#sign").onclick = function () { busy(this, "Waiting for Samsung…", async function () { await certify(); paintApps(); }); };
  $("#put").onclick = async function () {
    page.querySelectorAll("button,input").forEach(function (b) { b.disabled = true; }); tell("");
    $("#run").innerHTML = '<div class="bar"><i></i></div><p id="text"></p>';
    var log = "";
    try {
      await api("install-app", {});
      var job = await follow(function (j) { var i = $(".bar i"); if (i) { i.style.width = j.percent + "%"; $("#text").textContent = j.text; } });
      if (job.error) { log = job.log; throw Error(job.error); }
      wgtDone = true; note = { text: job.log, good: true };
    } catch (e) { note = { text: e.message }; }
    if (overview !== "apps") return;
    paintApps();
    if (log) $("#note").insertAdjacentHTML("beforeend", "<pre>" + esc(log) + "</pre>");
    $("#note").scrollIntoView({ block: "nearest" });
  };
}
document.getElementById("apps").onclick = apps;
// A file dropped beside the field must not replace this page.
["dragover", "drop"].forEach(function (n) { document.addEventListener(n, function (e) { e.preventDefault(); }); });

async function check() { news = null; paintHome(); look(); try { news = await api("updates", {}); } catch (e) { news = { version: data.version, problem: e.message }; } if (overview === "list") paintHome(); }
async function reload() { var fresh = await api("state"); data.tvs = fresh.tvs || []; }
async function act(button, t) {
  if (button.dataset.do === "debloat") { debloatPage(t); return; }
  if (button.dataset.do === "guide") { guide(t); return; }
  if (button.dataset.do === "forget") { await api("forget", { id: t.id }); await reload(); if (data.tvs.length) paintHome(); else leaveHome(0); return; }
  if (button.dataset.do === "edit") {
    pick = JSON.parse(JSON.stringify(t.pick)); pick.accepted = true; pick.newsIds = pick.newsIds || []; pick.newsCustom = pick.newsCustom || [];
    tv = null; data.installed = ""; button.disabled = true; button.textContent = "Connecting…";
    await saveNow().catch(function () {});
    try { tv = await api("connect", { ip: t.port ? t.ip + ":" + t.port : t.ip }); leaveHome(2); } catch (e) { leaveHome(1); tell(e.message); }
    return;
  }
  page.querySelectorAll("button").forEach(function (b) { b.disabled = true; });
  var run = button.closest(".card").querySelector(".run"); tell("");
  run.innerHTML = '<div class="bar"><i></i></div><p></p>';
  try {
    await api("update", { id: t.id });
    var job = await follow(function (j) { run.querySelector("i").style.width = j.percent + "%"; run.querySelector("p").textContent = j.text; });
    if (job.error) throw Error(job.error);
    await reload(); note = { text: job.log, good: true };
  } catch (e) { note = { text: e.message }; }
  paintHome();
}
function leaveHome(to) { overview = false; document.querySelector("section footer").hidden = false; document.getElementById("tvs").hidden = !data.tvs.length; go(to); }
document.getElementById("tvs").onclick = async function () { await reload().catch(function () {}); home(); if (!news && autoCheck()) check(); else if(!news){news={version:data.version,offline:true};paintHome();look()} };

function reach() { var i = 0; while (i < steps.length - 1 && steps[i].ok()) i++; return i; }
function frame() {
  document.getElementById("tvs").hidden=!data.tvs.length;
  if (overview) return;
  var far = reach();
  document.getElementById("apps").hidden = !pick.accepted;
  document.getElementById("steps").innerHTML = steps.map(function (s, i) { return '<li><button data-step="' + i + '" class="' + (i === step ? "now" : i < far ? "done" : "") + '"' + (i > far ? " disabled" : "") + (i === step ? ' aria-current="step"' : "") + "><i>" + (i < far && i !== step ? "✓" : i + 1) + "</i><span>" + s.name + "</span></button></li>"; }).join("");
  back.style.visibility = step ? "" : "hidden";
  var ok = steps[step].ok();
  next.disabled = !ok; next.textContent = step === steps.length - 1 ? "Finish" : "Continue";
  hint.textContent = ok ? "" : steps[step].why;
}
function draw() { clearTimeout(timer); page.innerHTML = steps[step].html(); steps[step].bind(); frame(); }
function go(i) { step = i; note = null; draw(); page.scrollTop = 0; page.focus(); }
back.onclick = function () { go(step - 1); };
next.onclick = function () { if (step === steps.length - 1) quit(); else go(step + 1); };
document.getElementById("steps").onclick = function (e) { var b = e.target.closest("[data-step]"); if (b && !b.disabled) go(+b.dataset.step); };
document.addEventListener("click", function (e) { var a = e.target.closest("[data-link]"); if (a) { e.preventDefault(); api("link", { q: a.href }).catch(function () {}); } });
async function quit() { if(blockClose())return; if(pick)await saveNow().catch(function () {}); if(window.runtime){window.runtime.Quit();return;}  api("quit", {}).catch(function () {}); document.body.innerHTML = '<div class="sky"></div><main style="place-items:center;display:grid"><div class="glass" style="padding:40px 50px"><h1>All done</h1><p>You can close this window.</p></div></main>'; }
document.getElementById("quit").onclick = quit;
(async function () {
  try { data = await api("state"); } catch (e) { page.innerHTML = '<div class="message">' + esc(e.message) + "</div>"; next.disabled = true; back.style.visibility = "hidden"; return; }
  pick = data.pick; pick.newsIds = pick.newsIds || []; pick.newsCustom = pick.newsCustom || [];
  document.getElementById("version").textContent = "Setup " + data.version;
  data.tvs = data.tvs || [];
  setInterval(function () { api("job").catch(function () {}); }, 60000);
  if (data.tvs.length) { home(); if(autoCheck())check();else{news={version:data.version,offline:true};paintHome();look()} return; }
  if(autoCheck())checkDesktop();
  draw();
  if (pick.accepted && pick.ip) { try { tv = await api("connect", { ip: pick.ip }); if (step === 1) draw(); else frame(); } catch (e) {} }
  if (pick.bridge && tv) try { bridgeFolder = (await api("bridge", {})).folder; } catch (e) {}
})();
