  // ---------------------------------------------------------------- render
  function tile(app, index) {
    var node = document.createElement("div");
    node.className = "tile";
    node.setAttribute("data-index", index);

    var brand = brandFor(app.name);
    var title = labelFor(app);
    var artwork = {"Netflix":"netflix.png","Spotify":"spotify.png","Plex":"plex.png","Internet":"internet.png","Apple TV":"../appletv.svg","YouTube":"../youtube-card.svg","Prime Video":"../primevideo-card.svg"};
    var colors = {"Amazon Luna":"#5822bf","HBO Max":"#251f58","Xbox":"#087d32","GeForce NOW":"#437a09","Player.pl":"#00487e","Stremio":"#4833b8","Smart IPTV":"#65327d","Smart IPTV Pro":"#3338a2","User Guide":"#b34616","Net ipTV":"#14151e","Disney+":"#063d58","Joyn":"#0e1221","Paramount+":"#0054eb","MagentaSport":"#be0062","Samsung TV Plus":"#312080","Apple TV":"#050609"};
    var art=document.createElement("div");
    art.className="art";
    art.style.background=colors[title] || "linear-gradient(145deg,#344761,#19253c)";
    node.appendChild(art);
    var fallback=document.createElement("span");
    fallback.className="wordmark";
    fallback.textContent=title.length<=16 ? title : title.split(/\s+/).slice(0,2).map(initial).join("");
    if(fallback.textContent.length>=8)fallback.style.fontSize=fallback.textContent.length>10?"18px":"22px";
    art.appendChild(fallback);
    var src=artwork[title] ? "icons/apps/"+artwork[title] : app.id===LIVETV_APP ? "icons/tv.svg" : app.id===SETTINGS_APP ? "icons/gear.svg" : app.iconPath || (brand && brand.icon);
    if(src){
      var img=new Image();
      img.alt="";
      img.className=/tv.svg|gear.svg/.test(src)?"symbol":"appicon";
      img.decoding="async";
      art.classList.add("wait");
      img.onload=function(){
        if(img.naturalWidth<16)return;
        fallback.hidden=true;
        img.style.visibility="visible";
        if(img.naturalWidth>img.naturalHeight*1.35) img.classList.add("wide");
      };
      img.style.visibility="hidden";
      art.appendChild(img);
      img.src=src;
    }
    var label = document.createElement("div");
    label.className = "name";
    label.textContent = app.id === "__toggle" && app.count
      ? app.name + " (" + app.count + ")"
      : labelFor(app);
    node.appendChild(label);

    if (store.dock.indexOf(app.id) >= 0) node.className += " on-home";
    return node;
  }

  function renderUtils() {
    el.utils._chipIndex=-1; el.utils.innerHTML = "";
    utils.forEach(function (util, index) {
      var node = document.createElement("div");
      node.className = "util";
      node.setAttribute("data-index", index);
      var chip = document.createElement("span");
      chip.className = "chip";
      node.appendChild(chip);
      node.classList.add("nav-"+util.key);
      node.setAttribute("aria-label",util.label);
      node.setAttribute("role","button");
      var icon=document.createElement("img");
      icon.src="icons/"+(util.key==="controls"?"gear":util.key)+".svg";
      icon.alt="";icon.className="util-gear";node.appendChild(icon);
      var lbl=document.createElement("span");lbl.className="navLabel";lbl.textContent=util.label;node.appendChild(lbl);
      el.utils.appendChild(node);
    });
    newsBox.style.width="870px";
    newsBox.style.right="96px";
  }
  function readNetwork() {
    if (!(window.tizen && window.tizen.systeminfo)) return;
    try {
      window.tizen.systeminfo.getPropertyValue("NETWORK", function (net) {
        state.network = (net && net.networkType) || "";
      }, function () { /* read-only probe; ignore */ });
      window.tizen.systeminfo.getPropertyValue("WIFI_NETWORK", function (wifi) {
        state.wifiStatus = (wifi && wifi.status) || "";
        state.wifiSsid = (wifi && (wifi.ssid || wifi.networkName || wifi.name)) || "";
        if (state.controlsOpen) renderControls();
      }, function () { /* no ssid */ });
      readVideoSources();
    } catch (e) { /* older firmware */ }
  }

  function readVideoSources() {
    if (!(window.tizen && window.tizen.systeminfo)) return;
    try {
      window.tizen.systeminfo.getPropertyValue("VIDEOSOURCE", function (info) {
        state.videoSources = (info && info.connected) || [];
        var changed=false;
        ports.forEach(function(p){var on=hdmiConnected(p.n);if(on!==p.on){p.on=on;changed=true;}});
        if(changed)applyConnections();
        if (state.controlsOpen&&group===3) renderControls();
      }, function () { state.videoSources = null; });
    } catch (e) { state.videoSources = null; }
  }

  var dockLabels=[],navLabels=null;
  function renderDock() {
    dockLabels=state.dock.map(labelFor);
    if(state.titleKey==="dock")state.titleKey="";
    fitTray();el.dock.classList.toggle("full",state.dock.length===9);
    el.dock.innerHTML = "";
    el.dock.hidden = state.view === "grid" || !state.dock.length;
    state.dock.forEach(function (app, index) {
      el.dock.appendChild(tile(app, index));
    });
    el.dockPlate = document.createElement("div");
    el.dockPlate.className = "plate";
    el.dock.appendChild(el.dockPlate);
  }

  var appGridKey="",gridTop=0,gridOrigin="",gridOpening=false;
  var libraryTitle=document.getElementById("libraryTitle"),libraryCount=document.getElementById("libraryCount");
  var libraryAction=document.getElementById("libraryAction"),libraryPage=document.getElementById("libraryPage");
  var storeButton=document.getElementById("storeButton");
  function renderGrid(){
    if(state.view!=="grid")return;
    var signature=JSON.stringify(state.grid.map(function(a){return [a.id,a.name,a.iconPath];}));
    if(appGridKey!==signature){
      var batch=document.createDocumentFragment();
      state.grid.forEach(function(a,i){batch.appendChild(tile(a,i));});
      el.grid.replaceChildren(batch);appGridKey=signature;el.gridPlate=null;
    }else{
      state.grid.forEach(function(a,i){el.grid.children[i].classList.toggle("on-home",store.dock.includes(a.id));});
    }
    storeButton.hidden=!state.editing;
    libraryTitle.textContent=state.editing?"Edit Home":"All apps";
    document.getElementById("libraryBack").textContent=state.editing?"Back　Done":"Back　Home";
    document.getElementById("libraryKicker").textContent=state.editing?"CUSTOMIZE":"YOUR LIBRARY";
    var rows=Math.ceil(state.grid.length/state.columns);
    libraryPage.replaceChildren();
    if(rows>3)for(var j=0;j<rows;j++)libraryPage.appendChild(document.createElement("i"));
  }
  function focusLibrary(){
    var i=state.gridIndex,active=state.grid[i];
    storeButton.classList.toggle("picked",storeFocus);
    var count=state.editing?state.dock.length+" / "+MAX_DOCK:String(state.grid.length);
    if(libraryCount.textContent!==count)libraryCount.textContent=count;
    var action=storeFocus?"Open App Store":!active?"No apps":state.editing?(store.dock.includes(active.id)?"Remove from Home":"Add to Home"):"Open";
    libraryAction.textContent=active||storeFocus?"OK　"+action:action;
    setFocusedTile(storeFocus?null:el.grid.children[i]);
    if(!storeFocus)scrollGrid();
  }
  storeButton.addEventListener("click",function(){if(state.view==="grid"&&state.editing)launchStore();});
  function setText(node, value) {
    if (node && node.textContent !== value) node.textContent = value;
  }

  function showTitle(key, labels, index) {
    if (!el.titleStack) return;
    if(key!=="dock"&&key!=="utils")key+=labels.join("|");
    if (state.titleKey !== key) {
      state.titleKey = key;
      state.titleIndex = -1;
      el.titleStack.innerHTML = "";
      labels.forEach(function (label) {
        var node = document.createElement("div");
        node.className = "title-item";
        node.textContent = label;
        el.titleStack.appendChild(node);
      });
    }
    if (state.titleIndex === index) return;
    var items = el.titleStack.children;
    if (items[state.titleIndex]) items[state.titleIndex].style.opacity = "0";
    if (items[index]) items[index].style.opacity = "1";
    state.titleIndex = index;
  }

  function setStack(stack, key) {
    if (!stack) return;
    if(stack._key===key&&key!=="quick")return;
    stack._key = key;
    if(stack===el.subStack)stack.parentNode.classList.toggle("withHint",key==="widgets"||key==="editWidget"||key==="reorder"||key==="music");
    var items = stack.children;
    for (var i = 0; i < items.length; i++) {
      items[i].style.opacity = items[i].getAttribute("data-k") === key ? "1" : "0";
    }
  }

  function setFocusedTile(node) {
    if (state.focusedTile === node) return;
    if (state.focusedTile) {
      state.focusedTile.className = state.focusedTile.className.replace(/\s*focus/g, "");
    }
    if (node) node.className += " focus";
    state.focusedTile = node;
  }

  function setChips(container, index) {
    if (!container || container._chipIndex === index) return;
    var previous = container._chipIndex;
    container._chipIndex = index;
    var nodes = container.children;
    if (nodes[previous]) {
      var old = nodes[previous].querySelector(".chip");
      if(old){old.style.opacity="0"; nodes[previous].classList.remove("selected");}
    }
    if (nodes[index]) {
      var next = nodes[index].querySelector(".chip");
      if(next){next.style.opacity="1"; nodes[index].classList.add("selected");}
    }
  }

  var storeFocus=false,editWidgetFocus=false;
  var fromConsole=false;
  function paintFocus() {

    scheduleRotation();
    var onWidget=state.zone==="widget"&&state.view==="home";
    if(state.zone==="dock"&&state.view==="home"&&state.titleKey==="dock"&&state.dock.length){
      setFocusedTile(el.dock.children[state.dockIndex]);
      setStack(el.eyebrowStack,state.reordering?"reorder":"apps");
      showTitle("dock",dockLabels,state.dockIndex);
      setStack(el.subStack,state.reordering?"reorder":"apps");
      return;
    }
    if(!onWidget)editWidgetFocus=false;
    widget.classList.toggle("widgetFocus",onWidget);
    widget.classList.toggle("editFocus",editWidgetFocus);
    if(state.zone==="widget"&&state.view==="home"){
      setChips(el.utils,-1);setFocusedTile(null);setStack(el.eyebrowStack,"quick");showTitle("widget",[editWidgetFocus?"Edit widgets":"Widgets"],0);setStack(el.subStack,editWidgetFocus?"editWidget":"widgets");return;
    }
    if(state.view==="home"&&state.zone==="dock"&&!state.dock.length)state.zone="console";
    setGlow(null);
    if (el.npCard) el.npCard.classList.remove("focus");

    if (state.view === "grid") {
      focusLibrary();
      return;
    }

    if (state.zone === "card") {
      setFocusedTile(null);
      setChips(el.utils, -1);
      el.npCard.classList.add("focus");
      setStack(el.eyebrowStack, "music");
      showTitle("music", [np ? np.title : "Now playing"], 0);
      setStack(el.subStack, "music");
      return;
    }

    if (state.zone === "utils") {
      setFocusedTile(null);
      setChips(el.utils, state.utilIndex);
      setStack(el.eyebrowStack, "controls");
      showTitle("utils", navLabels||(navLabels=utils.map(u=>u.label)),state.utilIndex);
      setStack(el.subStack, "control");
      return;
    }

    if(state.zone==="console"){
      var port=focusPort();setFocusedTile(document.querySelector('[data-port="'+port.n+'"]'));
      setChips(el.utils,-1);
      setStack(el.eyebrowStack,"quick");showTitle("console"+port.n+port.name,[port.name==="HDMI "+port.n?port.name:port.name+" · HDMI "+port.n],0);
      setStack(el.subStack,"control");return;
    }
    var dockNodes = el.dock.children;
    setFocusedTile(dockNodes[state.dockIndex]);
    setChips(el.utils, -1);
    var current = state.dock[state.dockIndex];
    setGlow(current);
    setStack(el.eyebrowStack, state.reordering ? "reorder" : "apps");
    showTitle("dock", state.dock.length
      ? dockLabels
      : ["No apps on Home"], state.dock.length ? state.dockIndex : 0);
    setStack(el.subStack, state.reordering ? "reorder" : "apps");
  }

  function scrollGrid(){
    var row=Math.floor(state.gridIndex/state.columns);
    var top=Math.max(0,Math.min(row,Math.max(gridTop,row-2)));
    if(top!==gridTop){
      gridTop=top;
      el.grid.style.transform="translate3d(0,"+(-256*top)+"px,0)";
    }
    var dots=libraryPage.children;
    if(dots.length&&dots[row]&&!dots[row].classList.contains("current")){
      libraryPage.querySelector(".current")?.classList.remove("current");
      dots[row].classList.add("current");
    }
  }
