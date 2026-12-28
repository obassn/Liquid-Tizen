  var portFocus=1;
  var consoles=[
    ["PlayStation 5","PS5","playstation","sony"],
    ["Xbox Series X","Xbox","xbox-pad","xbox"],
    ["Xbox Series S","Xbox","xbox-pad","xbox"],
    ["Nintendo Switch","Switch","switch-pad","switch"],
    ["Nintendo Switch 2","Switch 2","switch-pad","switch"],
    ["PlayStation 4","PS4","playstation","sony"],
    ["Xbox One","Xbox","xbox-pad","xbox"],
    ["Gaming PC","PC","laptop","pc"]
  ];
  var pinned={on:true};
  function configureConsole(){
    var model=consoles[prefs.consoleModel];
    if(!Array.isArray(model)){prefs.consoleModel=0;model=consoles[0];}
    if(![1,2,3,4].includes(prefs.consolePort))prefs.consolePort=1;
    Object.assign(pinned,{n:prefs.consolePort,name:model[0],short:model[1],icon:model[2],brand:model[3]});
    portFocus=pinned.n;
  }
  function consoleArt(){
    var flat=pinned.icon==="playstation";
    return '<img src="icons/'+pinned.icon+(flat?'.png':'.svg')+'" alt="'+pinned.name+'">'+(flat?"":'<span>'+pinned.short+'</span>');
  }
  var ports=[1,2,3,4].map(n=>({n,name:"HDMI "+n,on:false}));
  function connectedInputs(){return [pinned].concat(ports.filter(function(p){return p.on&&p.n!==pinned.n;}));}
  function focusPort(){
    return connectedInputs().find(p=>p.n===portFocus)||pinned;
  }
  function applyConnections(){
    var active=connectedInputs();portFocus=focusPort().n;

    var strip=document.querySelector("#tray .console");
    strip.innerHTML=active.map(function(p){
      if(p===pinned)return '<div class="tile port gameTile '+p.brand+'" data-port="'+p.n+'" aria-label="'+p.name+' · HDMI '+p.n+'">'+consoleArt()+'</div>';
      return '<div class="tile port" data-port="'+p.n+'" id="'+('input'+p.n)+'"><img alt="" src="icons/'+'hdmi'+'.svg"><span>'+(p.short||'HDMI '+p.n)+'</span></div>';
    }).join("");
    document.getElementById("tray").style.setProperty("--count",active.length);
    fitTray();
    if(state.view==="home"&&state.apps.length)paintFocus();
    if(state.controlsOpen)renderControls();
    paintSim();
  }
  function fitTray(){
    var tray=document.getElementById("tray");
    var total=connectedInputs().length+state.dock.length;
    // Each group has one more space than tiles, including both ends.
    var groups=state.dock.length?2:1,spacing=24;
    var frame=2*groups+26*(groups-1)+spacing*(total+groups);
    var size=Math.min(160,Math.floor((1780-frame)/Math.max(total,1)));
    tray.style.setProperty("--slot",size+"px");
    el.eyebrowStack.parentNode.style.setProperty("--dock-icon",size+"px");
  }
