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
  { name: "Before we start", ok: function () { return pick.accepted; }, why: "Please read this page and tick the box.",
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
  note = null; clearTimeout(timer);
  document.getElementById("steps").innerHTML = ""; document.getElementById("tvs").hidden = true; document.getElementById("apps").hidden = !data.tvs.length;
  document.querySelector("section footer").hidden = true;
  if (data.tvs.length) { tvInfo((selectedTV && data.tvs.find(function (x) { return x.id === selectedTV; })) || data.tvs[0]); return; }
  overview = "list"; selectedTV = null;
  paintSide(); paintWelcome(); page.scrollTop = 0; page.focus();
}
function addTV() { tv = null; scan = null; data.installed = ""; pick.ip = ""; leaveHome(0); }
function paintWelcome() {
  page.innerHTML = '<div class="welcome">' + TV_SVG + "<h1>Welcome to Clean Home</h1><p>A clean, fast home screen for Samsung Tizen TVs. Set it up on your TV in a few steps — you choose the name, icon, place and what it shows. Afterwards you can remap the Home button, debloat the TV and more, all from here.</p>" +
    '<div class="row" style="margin-top:24px;justify-content:center"><button id="start" class="main">Set up my TV</button></div></div>';
  $("#start").onclick = function () { tv = null; scan = null; data.installed = ""; pick.ip = ""; leaveHome(0); };
  if (news) updateLabel(news);
}
function paintHome() {
  if (!data.tvs.length) { paintWelcome(); return; }
  var latest = news && news.version;
  page.innerHTML = "<h1>Your TVs</h1><p>" + (!news ? "Checking the TV…" : news.offline ? "" : news.problem ? esc(news.problem) : "Select a TV to see its details, or set up another.") + "</p><div class='list' style='margin-top:22px'>" + data.tvs.map(function (t) {
    var due = data.appVersion && (!t.version || older(t.version, data.appVersion));
    return '<div class="card tvcard" data-tv="' + t.id + '"><img src="' + (t.pick.icon === "own" ? t.pick.iconData : "icons/" + esc(t.pick.icon) + ".png") + '" alt="" width="64" height="64"><div class="grow"><b>' + esc(t.name || t.model) + "</b><p>" + esc(t.pick.name) + ", " + (t.version ? "version " + esc(t.version) : "version not known") + (data.appVersion && !due ? ". Up to date." : due ? ". <span class='state-ok'>Update to " + esc(data.appVersion) + "</span>" : "") + "</p>" + stateHTML(t) + '<div class="run"></div></div><div class="acts">' +
      '<button data-do="update" class="' + (due ? "main" : "") + '"' + (latest ? "" : " disabled") + ">" + (due || !latest ? "Update" : "Install again") + '</button><button data-do="edit">Change settings</button><button data-do="guide">Home &amp; startup</button><button data-do="debloat">Debloat</button><button data-do="forget" class="plain" title="Only removes it from this list">Remove</button></div></div>';
  }).join("") + "</div>" + noteBox() + '<div class="row" style="margin-top:20px"><button id="add">Set up another TV</button><button id="again">Check again</button></div>' +
    (news && news.setup ? '<div class="card" style="margin-top:22px"><b style="font-weight:500">New in ' + esc(latest) + '</b><p style="white-space:pre-line">' + esc((news.notes || "").replace(/[#*`]/g, "").trim().slice(0, 1200)) + "</p><p>There is also a newer setup program: " + link(news.page, "download page") + ".</p></div>" : "") +
    "<p style='margin-top:18px;font-size:14px'>An update keeps the settings you changed on the TV.</p>";
  $("#add").onclick = function () { tv = null; scan = null; data.installed = ""; pick.ip = ""; leaveHome(0); };
  $("#again").onclick = check; if(news)updateLabel(news);
  page.querySelectorAll("[data-do]").forEach(function (b) { b.onclick = function () { act(b, data.tvs.find(function (t) { return t.id === b.closest("[data-tv]").dataset.tv; })); }; });
  page.querySelectorAll(".tvcard").forEach(function (c) { c.onclick = function (e) { if (e.target.closest("[data-do]")) return; tvInfo(c.dataset.tv); }; });
}
function stateHTML(t) {
  var s = seen[t.id];
  if (!s) return looking ? "<p style='font-size:14px'>Looking for the TV…</p>" : "";
  return "<p style='font-size:14px'>" + (s.port ? "<span class='state-ok'>Connected" + (s.dashboard ? " · Vetro detected" : "") + "</span>" : s.on ? "<span class='state-old'>" + esc(s.help) + "</span>" : "The TV is off or has a new address. Update looks for it.") + "</p>";
}
async function look() { looking = true; try { seen = await api("probe", {}); await reload(); } catch (e) {} looking = false; if (overview === "list" && !page.querySelector(".bar")) paintHome(); if (overview === "tv" && selectedTV) tvInfo(data.tvs.find(function (t) { return t.id === selectedTV; }) || selectedTV); paintSide(); }

// A flat, theme-aware TV drawing for the TV panel.
var TV_SVG = '<svg viewBox="0 0 240 180" fill="none" role="img" aria-label="TV" class="tvart"><rect x="16" y="16" width="208" height="124" rx="10" fill="currentColor" fill-opacity="0.08" stroke="currentColor" stroke-width="4"/><rect x="28" y="28" width="184" height="100" rx="5" stroke="currentColor" stroke-width="2" stroke-opacity="0.35"/><path d="M120 140v16" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M86 164h68" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>';

// decodeModel reads a Samsung model number into screen size, year, tech and a readable tier. The
// series letter encodes the year (2025 is F; Samsung skipped E). Verified against Samsung's guide.
function decodeModel(model) {
  var result = { size: null, year: null, series: "", tier: "", tech: "" };
  if (!model || typeof model !== "string") return result;
  var s = model.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!s) return result;
  var YEAR = { H: 2014, J: 2015, K: 2016, M: 2017, N: 2018, R: 2019, T: 2020, A: 2021, B: 2022, C: 2023, D: 2024, F: 2025 };
  var prefix = "", size = null, remainder = s;
  var full = s.match(/^(UE|UN|UA|QE|QN|QA|QF|GQ|KQ)(\d{2})(.+)$/);
  if (full) { prefix = full[1]; size = parseInt(full[2], 10); remainder = full[3]; }
  var qCore = /^(QN|Q|LS|S)(\d{2,3})([A-Z])/, lCore = /^([A-Z])(U)(\d{3,4})/, lCoreOld = /^([A-Z])(\d{4})/;
  var startsU = prefix.charAt(0) === "U", startsQ = prefix.charAt(0) === "Q" || prefix.charAt(0) === "G" || prefix.charAt(0) === "K";
  if (full) {
    var ok = startsU ? (lCore.test(remainder) || lCoreOld.test(remainder)) : qCore.test(remainder);
    if (!ok) { prefix = ""; size = null; remainder = s; startsU = false; startsQ = false; }
  }
  var series = "", yearLetter = "", tech = "", numeric = "", group = "", m;
  if (startsU) { m = remainder.match(lCore) || remainder.match(lCoreOld); if (m) { series = m[0]; yearLetter = m[1]; numeric = m[m.length - 1]; tech = "LED"; } }
  else if (startsQ) { m = remainder.match(qCore); if (m) { series = m[0]; group = m[1]; numeric = m[2]; yearLetter = m[3]; } }
  else { m = remainder.match(qCore); if (m) { series = m[0]; group = m[1]; numeric = m[2]; yearLetter = m[3]; } else { m = remainder.match(lCore) || remainder.match(lCoreOld); if (m) { series = m[0]; yearLetter = m[1]; numeric = m[m.length - 1]; tech = "LED"; } } }
  if (tech === "" && group) { tech = group === "QN" ? "Neo QLED" : group === "LS" ? "The Frame" : group === "S" ? "OLED" : group === "Q" ? "QLED" : ""; }
  if (size && size >= 10 && size <= 120) result.size = size;
  result.series = series; result.tech = tech;
  if (yearLetter && YEAR.hasOwnProperty(yearLetter)) result.year = YEAR[yearLetter];
  var firstDigit = numeric ? parseInt(numeric.charAt(0), 10) : 0, is8K = numeric.length === 3;
  if (tech === "LED") { var base = result.year && result.year >= 2020 ? "Crystal UHD" : "LED", qual = firstDigit === 7 ? "Entry " : firstDigit >= 8 ? "Premium " : ""; result.tier = qual + base + " 4K"; }
  else if (tech === "QLED") result.tier = is8K ? "QLED 8K" : "QLED 4K";
  else if (tech === "Neo QLED") result.tier = is8K ? "Neo QLED 8K" : "Neo QLED 4K";
  else if (tech === "OLED") result.tier = "OLED 4K";
  else if (tech === "The Frame") result.tier = "The Frame (QLED)";
  else result.tier = "";
  return result;
}
function rootedTV(s) { return !!(s && (s.rooted || s.dashboard || (s.hostIP && /^127\./.test(s.hostIP)))); }

// The TV panel: the picture, the facts, and the ways into its pages. This is the home of a TV.
var selectedTV = null;
async function tvInfo(t) {
  if (typeof t === "string") t = data.tvs.find(function (x) { return x.id === t; });
  if (!t) { home(); return; }
  overview = "tv"; selectedTV = t.id; note = null; clearTimeout(timer); page.scrollTop = 0;
  document.getElementById("steps").innerHTML = ""; document.querySelector("section footer").hidden = true;
  var s = seen[t.id] || {}, dec = decodeModel(t.model), v = s.tizen || t.tizen || "";
  var due = data.appVersion && t.version && older(t.version, data.appVersion);
  var online = s.on !== false, rooted = rootedTV(s);
  var ic = { up: '<path d="M12 3v11m0 0 4-4m-4 4-4-4M5 20h14"/>', home: '<path d="M4 11 12 4l8 7M6 10v9h5v-6h2v6h5v-9"/>', trash: '<path d="M5 7h14M10 7V5h4v2m-1 0v11H9V7"/>', edit: '<path d="M5 19h4L19 9l-4-4L5 15v4z"/>', ex: '<path d="M4 8h16M4 16h16"/><circle cx="9" cy="8" r="2.2"/><circle cx="15" cy="16" r="2.2"/>' };
  function tile(go, icon, title, sub, main) { return '<button class="tile' + (main ? " main" : "") + '" data-go="' + go + '"><svg viewBox="0 0 24 24" class="ti">' + icon + "</svg><span><b>" + esc(title) + "</b><em>" + esc(sub) + "</em></span></button>"; }
  var rows = [["Model", t.model || "—"], ["Screen", dec.size ? dec.size + '"' : "—"], ["Year", dec.year || "—"], ["Tizen", v || "—"], ["Root", rooted ? "Rooted" : "Not rooted"], ["App", t.version || "Not installed"], ["IP address", t.ip || "—"], ["Status", online ? (s.port ? "Connected" : "Online") : "Offline"]];
  page.innerHTML = '<div class="tvpanel"><div class="tvtop"><div class="tvbig">' + TV_SVG + '</div><div class="tvmeta"><span class="badge ' + (online ? "ok" : "bad") + '">' + (online ? "Online" : "Offline") + "</span><h1>" + esc(t.name || t.model || t.ip) + '</h1><p class="sub">' + esc(dec.tier || "Samsung TV") + (v ? " · Tizen " + esc(v) : "") + '</p><dl class="rows">' +
    rows.map(function (r) { return "<div><dt>" + esc(r[0]) + "</dt><dd>" + esc(String(r[1])) + "</dd></div>"; }).join("") + "</dl></div></div>" +
    (!online ? '<div class="message info" style="margin-top:16px">The TV is off or has a new address. It is found again when it is on.</div>' : "") +
    (t.version && due ? '<div class="message good" style="margin-top:16px">A newer app (' + esc(data.appVersion) + ") is ready to install.</div>" : "") +
    '<div class="run" style="margin-top:14px"></div>' +
    '<div class="tiles" style="margin-top:18px">' +
    tile(t.version ? "update" : "install", ic.up, t.version ? (due ? "Update app" : "Reinstall app") : "Install Clean Home", t.version ? (due ? "To version " + (data.appVersion || "") : "Version " + t.version) : "Set it up on this TV", due || !t.version) +
    tile("guide", ic.home, "Home & startup", "Home button, root, boot app") +
    tile("debloat", ic.trash, "Debloat", "Remove apps, stop tracking") + "</div>" +
    '<h2>Customize</h2><div class="tiles small">' +
    tile("edit", ic.edit, "Name & icon", "Rename, change the icon") +
    tile("extras", ic.ex, "Extras", "SmartThings, Spotify") + '</div><div id="editor"></div>' + noteBox() + "</div>";
  page.focus();
  var addr = t.port ? t.ip + ":" + t.port : t.ip;
  page.querySelectorAll("[data-go]").forEach(function (b) {
    b.onclick = async function () {
      var k = b.dataset.go;
      if (k === "guide") return guide(t);
      if (k === "debloat") return debloatPage(t);
      if (k === "edit") return editName(t, $("#editor"));
      if (k === "extras") return editExtras(t, $("#editor"));
      page.querySelectorAll("button").forEach(function (x) { x.disabled = true; });
      var run = page.querySelector(".run"); tell(""); run.innerHTML = '<div class="bar"><i></i></div><p></p>';
      try {
        await api("update", { id: t.id, ip: addr });
        var job = await follow(function (j) { run.querySelector("i").style.width = j.percent + "%"; run.querySelector("p").textContent = j.text; });
        if (job.error) throw Error(job.error);
        await reload(); note = { text: job.log, good: true };
      } catch (e) { note = { text: e.message }; }
      tvInfo(data.tvs.find(function (x) { return x.id === t.id; }) || t);
    };
  });
  paintSide();
}
function findStep(name) { for (var i = 0; i < steps.length; i++) if (steps[i].name === name) return i; return 0; }
// Reinstall the app on the TV with the edited `pick`, so in-page changes take effect without the wizard.
async function applyConfig(t, run) {
  var addr = t.port ? t.ip + ":" + t.port : t.ip;
  run.innerHTML = '<div class="bar"><i></i></div><p></p>';
  try {
    pick.accepted = true; data.installed = "";
    await saveNow();
    tv = await api("connect", { ip: addr });
    await api("install", {});
    var job = await follow(function (j) { run.querySelector("i").style.width = j.percent + "%"; run.querySelector("p").textContent = j.text; });
    if (job.error) throw Error(job.error);
    await reload(); note = { text: "Applied to the TV.", good: true };
    return true;
  } catch (e) { run.innerHTML = '<div class="message">' + esc(e.message) + "</div>"; return false; }
}
// Inline Name & icon editor on the TV page. Apply reinstalls with the new name/icon.
function editName(t, host) {
  pick = JSON.parse(JSON.stringify(t.pick)); pick.newsIds = pick.newsIds || []; pick.newsCustom = pick.newsCustom || [];
  function render() {
    host.innerHTML = '<div class="card editor"><h3>Name &amp; icon</h3>' +
      '<label class="field">App name<input id="enm" maxlength="30" value="' + esc(pick.name) + '"></label>' +
      '<h4>Icon</h4><div class="icons">' + (data.icons || []).map(function (n) { return '<button data-ic="' + n + '" class="' + (pick.icon === n ? "on" : "") + '"><img src="icons/' + n + '.png" alt=""></button>'; }).join("") +
      '<button data-ic="own" class="' + (pick.icon === "own" ? "on" : "") + '">' + (pick.iconData ? '<img src="' + pick.iconData + '" alt="">' : "Own") + '</button></div><input type="file" id="efile" accept="image/*" hidden>' +
      '<div class="row" style="margin-top:16px"><button id="eapply" class="main">Apply &amp; reinstall</button><button id="ecancel" class="plain">Cancel</button></div><div id="erun" style="margin-top:10px"></div></div>';
    $("#enm").oninput = function () { pick.name = this.value; };
    host.querySelector(".icons").onclick = function (e) { var b = e.target.closest("[data-ic]"); if (!b) return; if (b.dataset.ic === "own") { $("#efile").click(); return; } pick.icon = b.dataset.ic; render(); };
    $("#efile").onchange = function () { var f = this.files[0]; if (!f) return; var img = new Image(); img.onload = function () { var c = document.createElement("canvas"); c.width = c.height = 256; var x = c.getContext("2d"), m = Math.min(img.width, img.height); x.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, 256, 256); pick.iconData = c.toDataURL("image/png"); pick.icon = "own"; render(); }; img.src = URL.createObjectURL(f); };
    $("#ecancel").onclick = function () { host.innerHTML = ""; };
    $("#eapply").onclick = async function () { if (!pick.name.trim()) { $("#enm").focus(); return; } host.querySelectorAll("button,input").forEach(function (b) { b.disabled = true; }); if (await applyConfig(t, $("#erun"))) tvInfo(data.tvs.find(function (x) { return x.id === t.id; }) || t); };
  }
  render(); host.scrollIntoView({ block: "nearest" });
}
// Inline Extras editor: SmartThings token and Spotify, applied by reinstalling.
function editExtras(t, host) {
  pick = JSON.parse(JSON.stringify(t.pick)); pick.newsIds = pick.newsIds || []; pick.newsCustom = pick.newsCustom || [];
  host.innerHTML = '<div class="card editor"><h3>Extras</h3>' +
    '<label class="field">SmartThings token<input id="estk" placeholder="Personal Access Token" value="' + esc(pick.smartToken || "") + '"></label>' +
    '<p style="font-size:13px;opacity:.7;margin-top:6px">Create one at <a href="https://account.smartthings.com/tokens" data-link>account.smartthings.com/tokens</a> (tick Devices, Scenes, Locations). Controls devices from the home screen, no computer needed.</p>' +
    '<label class="field" style="margin-top:14px">Spotify Client ID<input id="espi" placeholder="32 characters" value="' + esc(pick.spotifyId || "") + '"></label>' +
    '<div class="row" style="margin-top:8px"><button id="xspot">' + (data.spotify ? "Reconnect Spotify" : "Connect Spotify") + "</button>" + (data.spotify ? '<span class="state-ok" style="margin-left:10px">Connected</span>' : "") + "</div>" +
    '<div class="row" style="margin-top:16px"><button id="xapply" class="main">Apply &amp; reinstall</button><button id="xcancel" class="plain">Cancel</button></div><div id="xrun" style="margin-top:10px"></div></div>';
  $("#estk").oninput = function () { pick.smartToken = this.value.trim(); };
  $("#espi").oninput = function () { pick.spotifyId = this.value.trim(); };
  $("#xcancel").onclick = function () { host.innerHTML = ""; };
  $("#xspot").onclick = async function () {
    if (!pick.spotifyId) { $("#espi").focus(); return; }
    this.disabled = true; var run = $("#xrun"); run.textContent = "Waiting for Spotify sign-in…";
    try { await saveNow(); await api("spotify", { client: pick.spotifyId }); var job = await follow(function () {}); if (job.error) throw Error(job.error); data.spotify = true; run.innerHTML = '<span class="state-ok">Spotify connected.</span>'; }
    catch (e) { run.innerHTML = '<span class="state-old">' + esc(e.message) + "</span>"; this.disabled = false; }
  };
  $("#xapply").onclick = async function () { host.querySelectorAll("button,input").forEach(function (b) { b.disabled = true; }); if (await applyConfig(t, $("#xrun"))) tvInfo(data.tvs.find(function (x) { return x.id === t.id; }) || t); };
  host.scrollIntoView({ block: "nearest" });
}

// The sidebar list of TVs. Selecting one opens its panel; it is shown in list, tv and page modes.
function paintSide() {
  var cw = document.getElementById("cancelwiz"); if (cw) cw.hidden = true;
  var box = document.getElementById("tvlist"); if (!box) return;
  if (!data.tvs.length || overview === false) { box.innerHTML = ""; box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = data.tvs.map(function (t) {
    var dec = decodeModel(t.model);
    return '<button class="tvrow' + (selectedTV === t.id && overview !== "list" ? " now" : "") + '" data-tv="' + t.id + '"><svg viewBox="0 0 24 18" class="mini"><rect x="2" y="2" width="20" height="12" rx="2"/><path d="M8 16h8"/></svg><span><b>' + esc(t.name || t.model) + "</b><em>" + esc(dec.size ? dec.size + '" · ' : "") + (t.version ? "installed" : "not installed") + "</em></span></button>";
  }).join("") + '<button class="tvrow add" id="addtv"><svg viewBox="0 0 24 18" class="mini"><path d="M12 4v10M7 9h10"/></svg><span><b>Set up another TV</b><em>Find and install</em></span></button>';
  box.querySelectorAll("[data-tv]").forEach(function (b) { b.onclick = function () { tvInfo(b.dataset.tv); }; });
  var at = document.getElementById("addtv"); if (at) at.onclick = addTV;
}
// The TV crumb shown at the top of every sub-page; clicking it returns to the TV panel.
function tvCrumb(t) {
  var dec = decodeModel(t.model), v = (seen[t.id] && seen[t.id].tizen) || t.tizen || "";
  return '<button class="crumb" id="toTV"><svg viewBox="0 0 24 18" class="mini"><rect x="2" y="2" width="20" height="12" rx="2"/><path d="M8 16h8"/></svg><span><b>' + esc(t.name || t.model || t.ip) + "</b><em>" + esc(dec.tier || "Samsung TV") + (v ? " · Tizen " + esc(v) : "") + "</em></span></button>";
}
function tabnav(tabs, active) { return '<div class="tabs">' + tabs.map(function (x) { return '<button data-tab="' + x[0] + '" class="' + (x[0] === active ? "now" : "") + '">' + esc(x[1]) + "</button>"; }).join("") + "</div>"; }
var launchBtn = '<div class="row" style="margin-top:12px"><button id="launchnow" class="main">Open on the TV</button><span id="launchrun" style="margin-left:12px"></span></div>';
function homeTab(t, ver, early, v, rooted) {
  if (early) return '<div class="message info">On Tizen 5.5 the physical Home button is routed by a protected, root-only system database. It cannot be truly reassigned without rooting the TV, and the old command tricks are blocked on current firmware.</div>' +
    "<h2>Without root: the watcher (script)</h2><p>The reliable non-root way is to reopen Clean Home whenever the TV returns to Samsung Home. The button below runs the whitelisted <code>was_execute</code> relaunch now; a remote shortcut or SmartThings routine can trigger the same script. Samsung Home may flash first — it is a bounce, not a true remap.</p>" + launchBtn +
    '<h3>Revert</h3><p>The watcher changes nothing on the TV, so there is nothing to undo. Just stop triggering it. For a real remap and a clean boot-into-app, set up root on tab 1.</p>';
  if (!rooted) return '<div class="message info">To truly remap the Home button on Tizen ' + esc(v) + " you need root and the Vetro service. Set that up on the <b>Root</b> tab (step 1) first — then come back here.</div>" +
    "<h2>Meanwhile: open Clean Home now (script)</h2><p>This runs the whitelisted relaunch script. It opens the launcher without root; it does not capture the physical Home button.</p>" + launchBtn +
    '<h3>Revert</h3><p>Nothing is changed on the TV by this script, so nothing needs undoing.</p>';
  return "<p>On Tizen " + esc(v) + " the Home-button target is set through the Vetro service. <b>Use Clean Home</b> binds the physical Home button so it opens Clean Home; the TV app itself captures the other remote keys. <b>Restore</b> puts Samsung Home back.</p>" +
    '<div id="panel" role="status">Checking the Vetro dashboard…</div><h2>Open Clean Home now</h2><p>Runs the relaunch script, handy for testing before you bind the button.</p>' + launchBtn +
    '<h3>Revert</h3><p>Press <b>Restore</b> in the panel above to return the Home button to Samsung Home. The same control is on the Remove-root step (tab 1).</p>';
}
function rootTab(t, ver, early, v) {
  if (rootedTV(seen[t.id])) {
    return '<div class="message good">This TV is rooted and the Vetro service is answering. Clean Home can set the Home button (tab 2) and the startup app (tab 3).</div>' +
      '<dl class="rows" style="margin-top:14px">' +
      "<div><dt>IP address</dt><dd>" + esc(t.ip || "—") + "</dd></div>" +
      "<div><dt>Tizen</dt><dd>" + esc(v || "—") + "</dd></div>" +
      "<div><dt>Root service</dt><dd>Vetro · connected</dd></div>" +
      "<div><dt>Launcher</dt><dd>" + (t.version ? "Clean Home " + esc(t.version) : "not installed") + "</dd></div></dl>" +
      "<h3>Open the Vetro dashboard</h3><p>The dashboard runs on the TV itself. Open it in a browser for the raw root controls: " + link("http://" + t.ip + ":8099/", t.ip + ":8099") + " or " + link("http://" + t.ip + ":9000/", ":9000") + ".</p>" +
      "<h3>Remove root</h3><p>This restores Samsung Home and stops Clean Home from controlling the Home button and boot app. The Vetro app and the root itself stay on the TV — to fully unroot, run " + link("https://github.com/sebastianspicker/tiz0wn", "tiz0wn") + "\u2019s restore with the byte-exact backup you made before rooting.</p>" +
      '<div class="row" style="margin-top:10px"><button id="unroot" class="main">Restore Samsung Home</button><span id="unrootrun" style="margin-left:12px"></span></div>';
  }
  return "<h2>Root with Vetro</h2><p>" + link("https://github.com/andrearicci93/vetro", "Vetro") + " lets Clean Home control the Home button and the startup app through system settings. It needs root and runs on roughly Tizen 6–9. It is <b>not</b> available on Tizen 5.5.</p>" +
    "<p>On 2020 Tizen 5.5 sets, root is possible with " + link("https://github.com/sebastianspicker/tiz0wn", "tiz0wn") + " — a reversible exploit through the Remote-PC shared-folder password that keeps a byte-exact backup. Make the backup first; the steps are specific to your model and firmware.</p>" +
    "<div class=\"message warn\">Rooting can brick the TV and may void the warranty. The risk is real and model-specific. tiz0wn is reversible and keeps a backup, but there are no guarantees.</div>" +
    '<label class="check" style="margin-top:12px"><input type="checkbox" id="rootAgree"><span>I understand the risk of bricking my device and proceed at my own risk.</span></label>' +
    '<div class="row" style="margin-top:12px"><button id="vetroInstall" class="main" disabled>Install the Vetro app with my certificate</button></div>' +
    '<p style="margin-top:10px;font-size:14px;opacity:.7">This opens the app installer for Vetro’s .wgt, signed for this TV. After root: enable the launcher, then set Clean Home as the Home button on the Home-button tab.</p>';
}
function startupTab(t, ver, early, v) {
  var rooted = rootedTV(seen[t.id]);
  // Settings path for Autorun Last App differs by lineup year.
  var path = ver >= 8.5 ? "Settings → All Settings → Advanced Features → Start Screen Options"
    : ver >= 6.5 ? "Settings → All Settings → General &amp; Privacy → Start Screen Options"
    : "Settings → General → Smart Features";
  var out = "<h2>Start Clean Home on power-on</h2>";
  if (rooted) {
    out += '<div class="message good">Rooted TV: the direct route. On the <b>Home button</b> tab (step 2), use <b>Start at boot → Turn on</b> in the Vetro panel. That sends the boot command to the TV so Clean Home launches directly on power-on — a true boot app, no Samsung Home flash.</div>' +
      "<h3>Revert</h3><p>Return to the Vetro panel and set <b>Start at boot → Turn off</b>. The TV goes back to its normal startup.</p><hr style='border:0;border-top:1px solid var(--line);margin:18px 0'>";
  }
  out += "<h3>Without root: TV settings</h3><ol class='guide'>" +
    "<li><b>Open the startup menu.</b> " + esc(path) + ". Labels vary by region and firmware.</li>" +
    "<li><b>Turn off Autorun Smart Hub</b> if present, and <b>turn on Autorun Last App</b>.</li>" +
    "<li><b>Leave Clean Home as the last opened app</b> before standby. On power-on the TV resumes it.</li></ol>" +
    "<p style='font-size:14px;opacity:.75'>This is last-app resume, not a pinned boot app: opening another app last means that app resumes instead. A full cold boot (mains power lost) may still show Samsung Home first.</p>";
  if (!rooted) out += "<h3>Script fallback</h3><p>On power-on, a paired PC or a SmartThings/Home&nbsp;Assistant routine can run the relaunch to bring Clean Home forward after the TV is awake.</p>" + launchBtn;
  out += "<h3>Revert</h3><p>In the same startup menu, turn <b>Autorun Last App</b> back off (and Autorun Smart Hub back on) to restore the TV\u2019s normal startup. Stop any power-on routine you added.</p>";
  return out;
}
async function showPanel(t,cleanup){
 const box=$("#panel");if(!box)return;
 if(!t){box.textContent="Install Clean Home first to manage this TV.";return}
 if(parseFloat(seen[t.id]?.tizen||t.tizen)<6)return;
 let info;
 try{info=await api("panel",{id:t.id})}catch(e){if(e.message==="PAIR"){showPairing(t,box,cleanup);return}box.textContent=e.message;return}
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
// In-screen Vetro pairing: the TV shows a six-digit code, the user types it here, once.
function showPairing(t, box, cleanup) {
  box.innerHTML = '<div class="message info">This TV\'s Vetro dashboard pairs with a computer once before it can be controlled. A six-digit code will appear on the TV screen.</div>' +
    '<ol class="guide" style="margin-top:10px"><li><b>Press the button below.</b> A code appears on the TV.</li><li><b>Type the six digits here</b> and press Pair.</li></ol>' +
    '<div class="row" style="margin-top:8px"><button id="pairStart" class="main">Show the code on the TV</button><span id="pairNote" style="margin-left:12px"></span></div>' +
    '<div id="pairStep2" hidden style="margin-top:14px"><div class="row"><input id="pairCode" inputmode="numeric" maxlength="6" placeholder="------" style="max-width:150px;letter-spacing:7px;text-align:center;font-size:21px"><button id="pairConfirm" class="main">Pair</button></div></div>';
  var pairId = "";
  $("#pairStart").onclick = async function () {
    this.disabled = true; $("#pairNote").textContent = "Asking the TV…";
    try {
      var r = await api("vetro-pair", { id: t.id }); pairId = r.id;
      $("#pairNote").textContent = "Code shown on the TV (" + (r.expiresIn || 120) + "s).";
      $("#pairStep2").hidden = false; var c = $("#pairCode"); if (c) c.focus();
    } catch (e) { $("#pairNote").innerHTML = '<span class="state-old">' + esc(e.message) + "</span>"; this.disabled = false; }
  };
  $("#pairConfirm").onclick = async function () {
    var code = ($("#pairCode").value || "").replace(/\D/g, "");
    if (code.length < 4) { $("#pairCode").focus(); return; }
    this.disabled = true; $("#pairNote").textContent = "Pairing…";
    try { await api("vetro-confirm", { id: t.id, client: pairId, q: code }); if (box.isConnected) await showPanel(t, cleanup); }
    catch (e) { $("#pairNote").innerHTML = '<span class="state-old">' + esc(e.message) + "</span>"; this.disabled = false; }
  };
}
async function guide(t, tab) {
  overview = "guide"; selectedTV = t.id; note = null; clearTimeout(timer); page.scrollTop = 0;
  document.getElementById("steps").innerHTML = ""; document.querySelector("section footer").hidden = true;
  var rooted = rootedTV(seen[t.id]);
  tab = tab || (rooted ? "home" : "root");
  var v = (seen[t.id] && seen[t.id].tizen) || t.tizen || "", ver = parseFloat(v) || 0, early = ver > 0 && ver < 6, addr = t.port ? t.ip + ":" + t.port : t.ip;
  var body = tab === "root" ? rootTab(t, ver, early, v) : tab === "startup" ? startupTab(t, ver, early, v) : homeTab(t, ver, early, v, rooted);
  page.innerHTML = "<h1>Home &amp; startup</h1>" + tabnav([["root", "1 · Root"], ["home", "2 · Home button"], ["startup", "3 · Startup"]], tab) + '<div class="sub">' + body + "</div>" + noteBox();
  page.querySelectorAll("[data-tab]").forEach(function (b) { b.onclick = function () { guide(t, b.dataset.tab); }; });
  wireLaunch(t, addr);
  if (tab === "home" && !early) await showPanel(t, false);
  if (tab === "root") {
    var ag = $("#rootAgree"), iv = $("#vetroInstall");
    if (ag) ag.onchange = function () { iv.disabled = !this.checked; };
    if (iv) iv.onclick = function () { apps(); };
    var ur = $("#unroot");
    if (ur) ur.onclick = async function () {
      if (!await approved("Restore Samsung Home", "Stops Clean Home controlling the Home button and boot app. Target TV — " + (t.name || t.ip))) return;
      ur.disabled = true; var r = $("#unrootrun"); r.textContent = "Restoring…";
      try { await api("panel-action", { id: t.id, q: "restore" }); var job; do { await new Promise(function (res) { setTimeout(res, 450); }); job = await api("job"); r.textContent = job.text; } while (job.running); if (job.error) throw Error(job.error); r.innerHTML = '<span class="state-ok">Samsung Home restored.</span>'; }
      catch (e) { r.innerHTML = '<span class="state-old">' + esc(e.message) + "</span>"; ur.disabled = false; }
    };
  }
  page.focus(); paintSide();
}
function wireLaunch(t, addr) {
  var lb = $("#launchnow"); if (!lb) return;
  lb.onclick = async function () {
    lb.disabled = true; var r = $("#launchrun"); r.textContent = "Opening…";
    try { var m = await api("launch", { ip: addr }); r.innerHTML = '<span class="state-ok">' + esc(m) + "</span>"; }
    catch (e) { r.innerHTML = '<span class="state-old">' + esc(e.message) + "</span>"; }
    lb.disabled = false;
  };
}
// ---- Debloat: remove preinstalled apps over SDB, no root and no Vetro.
async function debloatPage(t, tab) {
  overview = "debloat"; selectedTV = t.id; note = null; clearTimeout(timer); page.scrollTop = 0;
  document.getElementById("steps").innerHTML = ""; document.querySelector("section footer").hidden = true;
  tab = tab || "remove";
  var addr = t.port ? t.ip + ":" + t.port : t.ip, v = (seen[t.id] && seen[t.id].tizen) || t.tizen || "";
  function shell(body) {
    page.innerHTML = "<h1>Debloat</h1>" + tabnav([["remove", "Remove apps"], ["privacy", "Privacy"], ["tips", "Tips"]], tab) + '<div class="sub">' + body + "</div>" + noteBox();
    page.querySelectorAll("[data-tab]").forEach(function (b) { b.onclick = function () { debloatPage(t, b.dataset.tab); }; });
    paintSide();
  }
  if (tab === "privacy") {
    var prooted = rootedTV(seen[t.id]);
    shell((prooted ? '<p>Rooted TV: Clean Home switches these off directly through Vetro — viewing data (ACR), advertising &amp; tracking and Samsung TV Plus. The rest are manual TV steps below.</p><div id="panel" role="status">Checking the Vetro dashboard…</div><hr>' : "") + privacyTab(v));
    if (prooted) showPanel(t, true);
    return;
  }
  if (tab === "tips") { shell(tipsTab()); return; }
  shell("<p>Loading the app list from the TV…</p>");
  var list;
  try { list = await api("applist", { ip: addr }); }
  catch (e) { var p = page.querySelector(".sub"); if (p) p.innerHTML = '<div class="message">' + esc(e.message) + "</div>"; return; }
  if (overview !== "debloat" || selectedTV !== t.id) return;
  var removed = t.removed || [];
  var rooted = rootedTV(seen[t.id]);
  var safe = (list || []).filter(function (a) { return a.safe; }), locked = (list || []).filter(function (a) { return !a.safe; });
  var rows = safe.length ? safe.map(function (a, i) {
    return '<div class="pick"><input type="checkbox" class="rm" value="' + esc(a.id) + '" id="rm' + i + '"><label for="rm' + i + '" class="grow" style="cursor:pointer;display:block;min-width:0"><b>' + esc(a.name) + "</b><span>" + esc(a.id) + '</span></label><button class="rmone" data-id="' + esc(a.id) + '" data-name="' + esc(a.name) + '">Uninstall</button></div>';
  }).join("") : '<p style="opacity:.7">No removable store apps were found on this TV.</p>';
  var tvplus = rooted ? '<div class="card" style="margin:0 0 16px"><div class="tool" style="border:0;background:none;padding:0;margin:0"><div><b>Samsung TV Plus</b><p style="margin:2px 0 0;font-size:14px;opacity:.75">Disable the TV Plus app, its streaming player and its launch at power-on.</p></div><div class="row"><button id="plusoff">Disable</button><button id="pluson" class="plain">Re-enable</button></div></div><div id="plusrun" style="margin-top:8px"></div></div>' : "";
  shell(tvplus + '<div class="message info">Only apps you installed or that came from the Samsung store are listed. System apps are hidden and never touched — removing those can stop the TV starting. No root or Vetro needed. Removals stay after a reboot; store apps can be reinstalled from the Samsung Apps store, and a factory reset brings every preinstalled app back.</div>' +
    (removed.length ? '<p style="margin-top:14px;font-size:14px">Already removed from this TV: ' + esc(removed.join(", ")) + "</p>" : "") +
    '<div class="list" style="margin-top:14px">' + rows + "</div>" +
    (safe.length ? '<div class="row" style="margin-top:14px"><button id="rmgo" class="main">Remove selected</button><span id="rmcount" style="opacity:.7"></span></div>' : "") +
    '<div id="rmrun"></div>' +
    '<p style="margin-top:18px;font-size:13px;opacity:.6">' + esc(String(locked.length)) + " system apps are protected and not shown." + (rooted ? "" : " Samsung TV Plus needs root to disable — set it up under Home &amp; startup › Root.") + "</p>");
  async function doRemove(sel, run, btn) {
    if (!sel.length) return false;
    if (btn) btn.disabled = true; run.innerHTML = '<div class="bar" style="margin-top:14px"><i></i></div><p></p>';
    try {
      await api("debloat", { ip: addr, apps: sel });
      var job = await follow(function (j) { var i = run.querySelector("i"), p = run.querySelector("p"); if (i) i.style.width = j.percent + "%"; if (p) p.textContent = j.text; });
      var pre = job.log ? '<pre style="white-space:pre-wrap;font-size:12px;opacity:.7;margin-top:8px">' + esc(job.log) + "</pre>" : "";
      run.innerHTML = (job.error ? '<div class="message">' + esc(job.error) + "</div>" : '<div class="message good">Done. Removed ' + sel.length + " app" + (sel.length > 1 ? "s" : "") + ". Check the TV\u2019s app list to confirm.</div>") + pre;
      await reload().catch(function () {});
      return !job.error;
    } catch (e) { run.innerHTML = '<div class="message">' + esc(e.message) + "</div>"; return false; }
    finally { if (btn) btn.disabled = false; }
  }
  function picked() { return [].slice.call(page.querySelectorAll(".rm:checked")).map(function (c) { return c.value; }); }
  function count() { var n = picked().length, c = $("#rmcount"); if (c) c.textContent = n ? n + " selected" : ""; }
  page.querySelectorAll(".rm").forEach(function (c) { c.onchange = count; });
  page.querySelectorAll(".rmone").forEach(function (b) {
    b.onclick = async function () {
      if (!await approved("Uninstall " + b.dataset.name, "Deletes this app and its data from the TV. Target TV — " + (t.name || t.ip))) return;
      if (await doRemove([b.dataset.id], $("#rmrun"), b)) debloatPage(t, "remove");
    };
  });
  var go = $("#rmgo"); if (go) go.onclick = async function () {
    var sel = picked(); if (!sel.length) return;
    await doRemove(sel, $("#rmrun"), go);
  };
  if (rooted) {
    var pr = $("#plusrun");
    function plusAct(q, verb) {
      return async function () {
        if (!await approved(verb + " Samsung TV Plus", "Target TV — " + (t.name || t.ip))) return;
        var btn = this; btn.disabled = true; pr.innerHTML = '<span style="opacity:.7">Working…</span>';
        try { await api("panel-action", { id: t.id, q: q }); var job; do { await new Promise(function (r) { setTimeout(r, 450); }); job = await api("job"); pr.textContent = job.text; } while (job.running); if (job.error) throw Error(job.error); pr.innerHTML = '<span class="state-ok">Done.</span>'; }
        catch (e) { pr.innerHTML = '<span class="state-old">' + esc(e.message) + "</span>"; }
        btn.disabled = false;
      };
    }
    var po = $("#plusoff"); if (po) po.onclick = plusAct("plus-off", "Disable");
    var pe = $("#pluson"); if (pe) pe.onclick = plusAct("plus-on", "Enable");
  }
}
function privacyTab(v) {
  return "<h3>Manual TV steps</h3><p>These are set on the TV itself; menu names vary by region and year. On a rooted TV the Vetro controls above flip most of them for you.</p>" +
    '<ol class="guide"><li><b>Open Settings → General' + (parseFloat(v) >= 6.5 ? " &amp; Privacy" : "") + " → Terms &amp; Privacy.</b></li>" +
    "<li><b>Turn off Viewing Information Services</b><p>This is ACR (automatic content recognition) — it fingerprints what is on screen, including HDMI inputs, to build an ad and viewing profile.</p></li>" +
    "<li><b>Turn off Interest-Based Advertising.</b></li>" +
    "<li><b>Where present, turn off Smart Hub personalization.</b></li>" +
    "<li><b>Voice &amp; microphone.</b><p>Settings → General → Voice (or System Manager → Voice Assistant): set the assistant to Off and turn off Voice Recognition / always-listening. A mic remote also has a physical switch.</p></li>" +
    "<li><b>Bixby and other assistants.</b><p>Turn off Bixby Voice wake-up and any Google or Alexa assistant you do not use.</p></li></ol>";
}
function tipsTab() {
  return "<h2>How removal works</h2><p>Apps are uninstalled over SDB with no root. Only store apps (short package IDs) are listed and safe; platform apps (org.tizen.*, com.samsung.*) are hidden and never touched, because removing one can break the TV launcher. Removals persist across reboots; store apps reinstall from the Samsung Apps store; a factory reset restores everything.</p>" +
    "<h2>Stop the tracking</h2><p>Turn off Viewing Information Services (ACR) and Interest-Based Advertising on the Privacy tab. ACR is essentially always-on viewing surveillance most owners never knowingly enabled.</p>" +
    "<h2>With root you can go further</h2><p>Root lets you disable system and bloat services that cannot be uninstalled, and block telemetry hosts at the network level so the TV cannot phone home. It is powerful but risky — see the Root tab under Home &amp; startup.</p>";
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
document.getElementById("cancelwiz").onclick = function () { note = null; home(); };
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
  if (overview) { document.getElementById("tvs").hidden = !data.tvs.length; return; }
  // Wizard: show only the numbered steps — no TV list, no "Your TVs" / "Install another app".
  var tl = document.getElementById("tvlist"); if (tl) { tl.hidden = true; tl.innerHTML = ""; }
  document.getElementById("tvs").hidden = true;
  document.getElementById("cancelwiz").hidden = false;
  var far = reach();
  document.getElementById("apps").hidden = true;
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
