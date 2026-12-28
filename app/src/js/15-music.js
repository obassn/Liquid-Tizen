  // Spotify. The TV talks to Spotify itself; nothing has to run on a PC.
  // Connect-Spotify on the PC signs in once and puts the login into config.js. From then on the TV renews
  // it and keeps the newest key in its own storage.
  var spotifyLogin=null,spotifyAccess=null,spotifyRenewal=null,spotifyLost=false,spotifyWait=0,spotifyOffline=false;
  var np=null,npTimer=0,npAt=0,npLook="",musicDevices=[],musicNote="",musicView={focus:"m:toggle"},musicSend={},musicTick=0;
  (function(){
    var seed=CONFIG;
    try{spotifyLogin=JSON.parse(localStorage.getItem("spotify-login")||"null");}catch(e){}
    // A new login from the PC replaces the one the TV has.
    if(seed.spotifyClientId&&seed.spotifyRefreshToken&&(!spotifyLogin||spotifyLogin.seed!==seed.spotifyRefreshToken)){
      spotifyLogin={client:seed.spotifyClientId,seed:seed.spotifyRefreshToken,token:seed.spotifyRefreshToken};
      saveSpotify();
    }
    if(spotifyLogin)utils.splice(utils.findIndex(function(u){return u.key==="audio";}),0,{key:"music",label:"Music"});
  })();
  function saveSpotify(){try{localStorage.setItem("spotify-login",JSON.stringify(spotifyLogin));}catch(e){}}
  function spotifyToken(){
    if(!spotifyLogin||spotifyLost)return Promise.reject(Error("signed out"));
    if(spotifyAccess&&Date.now()<spotifyAccess.until-60000)return Promise.resolve(spotifyAccess.token);
    // Every key works once, so two requests must never renew at the same time.
    return spotifyRenewal=spotifyRenewal||fetch("https://accounts.spotify.com/api/token",{
      method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
      body:new URLSearchParams({grant_type:"refresh_token",refresh_token:spotifyLogin.token,client_id:spotifyLogin.client}).toString(),
      signal:AbortSignal.timeout(12000)
    }).then(function(r){return r.json().then(function(j){
      if(!j.access_token){if(j.error==="invalid_grant"||j.error==="invalid_client")spotifyLost=true;throw Error(j.error||"refused");}
      if(j.refresh_token){spotifyLogin.token=j.refresh_token;saveSpotify();}
      if(j.scope!=null)playerAllowed=/\bstreaming\b/.test(j.scope);
      spotifyAccess={token:j.access_token,until:Date.now()+(j.expires_in||3600)*1000};
      return j.access_token;
    });}).finally(function(){spotifyRenewal=null;});
  }
  function spotify(path,method,body){
    return spotifyToken().then(function(token){
      return fetch("https://api.spotify.com/v1/me/player"+path,{method:method||"GET",cache:"no-store",signal:AbortSignal.timeout(12000),
        headers:body?{"Authorization":"Bearer "+token,"Content-Type":"application/json"}:{"Authorization":"Bearer "+token},body:body?JSON.stringify(body):undefined});
    }).then(function(r){
      if(r.status===401)spotifyAccess=null;
      if(r.status===429)spotifyWait=Date.now()+(Number(r.headers.get("Retry-After"))||30)*1000;
      if(r.status===204||r.status===202)return null;
      return r.text().then(function(text){
        var data=null;try{data=JSON.parse(text);}catch(e){}
        if(r.ok)return data;
        var reason=data&&data.error&&(data.error.reason||data.error.message)||"";
        throw {status:r.status,reason:reason};
      });
    });
  }

  // ---- what is playing
  function pollSpotify(){
    clearTimeout(npTimer);
    if(!spotifyLogin||spotifyLost){np=null;renderNowPlaying();return;}
    function again(ms){clearTimeout(npTimer);npTimer=setTimeout(pollSpotify,ms);}
    if(document.hidden)return;
    if(Date.now()<spotifyWait){again(spotifyWait-Date.now()+500);return;}
    spotify("?additional_types=track,episode").then(function(data){
      spotifyOffline=false;readPlayer(data);
      again(quick==="music"?3000:np&&np.playing?resting?20000:8000:20000);
    }).catch(function(e){
      if(spotifyLost)np=null;else spotifyOffline=!e||!e.status;
      renderNowPlaying();paintMusic();again(20000);
    });
  }
  function readPlayer(data){
    var item=data&&data.item,pictures=item&&(item.album&&item.album.images||item.images)||[];
    npAt=Date.now();
    np=item?{id:item.uri||item.name,playing:!!data.is_playing,title:item.name||"",artist:(item.artists||[]).map(function(a){return a.name;}).join(", ")||item.show&&item.show.name||"",
      art:(pictures.find(function(p){return p.width&&p.width<=320&&p.width>=160;})||pictures[0]||{}).url||"",
      progress:data.progress_ms||0,length:item.duration_ms||0,shuffle:!!data.shuffle_state,device:data.device||null}:null;
    // Keep what was just set until Spotify reports it.
    if(np&&musicSend.seek)np.progress=musicSend.seek.value;
    if(np&&musicSend.volume&&np.device)np.device.volume_percent=musicSend.volume.value;
    renderNowPlaying();paintMusic();
    if(np)startPlayer();
  }
  // Music that Clean Home itself plays. The TV's Spotify app is silent while Clean Home is open.
  function musicHere(){return !!(np&&np.playing&&np.device&&playerId&&np.device.id===playerId);}
  function deviceName(d){return d.id===playerId?"Homescreen":d.name;}
  function musicTime(){return np?Math.min(np.length,np.progress+(np.playing?Date.now()-npAt:0)):0;}
  function fmtTime(ms){var s=Math.round((ms||0)/1000);return Math.floor(s/60)+":"+two(s%60);}
  // The card on Home. It is only drawn again when something on it has changed.
  function renderNowPlaying(){
    if(!np){
      paintRestMusic();
      if(!el.npCard.hidden){el.npCard.hidden=true;npLook="";if(state.zone==="card"){state.zone="dock";paintFocus();}}
      return;
    }
    el.npFill.style.transform="scaleX("+(np.length?musicTime()/np.length:0)+")";
    paintRestMusic();
    var look=[np.id,np.playing,np.art].join();
    if(look===npLook)return;
    npLook=look;el.npCard.hidden=false;
    setText(el.npTitle,np.title);
    setText(el.npArtist,np.artist+(np.playing||!np.device?"":" · Paused"));
    el.npArt.classList.toggle("on",!!np.art);el.npNote.style.display=np.art?"none":"flex";
    if(np.art&&el.npArt.getAttribute("src")!==np.art)el.npArt.src=np.art;
    el.npState.innerHTML=np.playing?PAUSE_ICON:PLAY_ICON;
    if(state.zone==="card")paintFocus();
  }

  // ---- controls
  function musicFailed(e){
    var r=e&&e.reason||"";
    musicNote=spotifyLost?"":e&&e.status===403&&/PREMIUM/i.test(r)?"Spotify allows this only with Premium.":e&&e.status===403?"Spotify does not allow this right now.":e&&e.status===404?"No player is active. Choose where to play.":e&&e.status===429?"Too many requests. Try again in a moment.":"Spotify is not reachable.";
    if(quick==="music")paintMusic();else toast(musicNote||"Spotify needs a new sign-in");
  }
  function sendMusic(path,method,body){
    musicNote="";
    return spotify(path,method,body).then(function(){clearTimeout(npTimer);npTimer=setTimeout(pollSpotify,900);},musicFailed);
  }
  function spotifyControl(action){
    if(!spotifyLogin){toast("Spotify is not connected yet");return;}
    if(action==="toggle")action=np&&np.playing?"pause":"play";
    // The TV's Spotify app is silent while Clean Home is open, so play here instead.
    if(action==="play"&&(!(np&&np.device)||playerId&&np.device.type==="TV")){playOnTV();return;}
    if(player&&np&&np.device&&np.device.id===playerId)wakePlayer();
    if(np&&(action==="play"||action==="pause")){np.progress=musicTime();npAt=Date.now();np.playing=action==="play";renderNowPlaying();paintMusic();}
    sendMusic("/"+action,action==="play"||action==="pause"?"PUT":"POST");
  }
  function loadMusicDevices(){
    return spotify("/devices").then(function(d){musicDevices=(d&&d.devices||[]).filter(function(x){return x.id&&!x.is_restricted;});paintMusic();return musicDevices;});
  }
  function playHere(id){sendMusic("","PUT",{device_ids:[id],play:true}).then(function(){setTimeout(function(){loadMusicDevices().catch(function(){});},1500);});}
  // Play on this TV. Its Spotify app has to be running, so open it when Spotify does not see the TV.
  function playOnTV(){
    if(playerId){wakePlayer();playHere(playerId);return;}
    if(!playerFault&&playerAllowed){playWhenReady=true;startPlayer();return;}
    loadMusicDevices().then(function(list){
      var tv=list.find(function(d){return d.type==="TV";});
      if(tv){playHere(tv.id);return;}
      openSpotifyApp();
    }).catch(musicFailed);
  }
  function openSpotifyApp(){
    var app=state.apps.find(function(a){return /spotify/i.test(a.name);});
    if(!app){musicNote="Spotify is not installed on this TV.";if(quick==="music")paintMusic();else toast(musicNote);return;}
    if(simOpen)openSim(false);
    launch(app);
  }
  // Sliders show the new value at once and send the last one.
  function slideMusic(type,value){
    if(!np)return;
    if(type==="seek"){np.progress=value=Math.max(0,Math.min(np.length-1000,value));npAt=Date.now();}
    else if(np.device)np.device.volume_percent=value=Math.max(0,Math.min(100,Math.round(value)));
    clearTimeout(musicSend[type]&&musicSend[type].timer);
    var sent=musicSend[type]={value:value};
    sent.timer=setTimeout(function(){
      sendMusic(type==="seek"?"/seek?position_ms="+Math.round(value):"/volume?volume_percent="+value,"PUT").finally(function(){setTimeout(function(){if(musicSend[type]===sent)delete musicSend[type];},1500);});
    },380);
    paintMusic();
  }

  // ---- the window under the control bar
  function openMusic(){openSim(true,"music");}
  function musicOpened(){
    musicView.focus="m:toggle";musicNote="";musicDevices=[];
    startPlayer();pollSpotify();loadMusicDevices().catch(function(){});
    clearInterval(musicTick);
    musicTick=setInterval(function(){
      if(quick!=="music"){clearInterval(musicTick);return;}
      var bar=simPanel.querySelector('[data-f="m:seek"]');
      if(!bar||!np||!np.playing)return;
      bar.querySelector(".hBar i").style.transform="scaleX("+musicTime()/Math.max(1,np.length)+")";
      bar.querySelector("span").textContent=fmtTime(musicTime());
    },1000);
  }
  function paintMusic(){if(quick==="music")paintQuick();}
  var musicShapes={prev:'M7 5v14M19 5L9 12l10 7Z',next:'M17 5v14M5 5l10 7-10 7Z',play:'M7 4l13 8-13 8Z',pause:'M8 5v14M16 5v14',shuffle:'M3 7h4l10 10h4m0 0l-3-3m3 3l-3 3M3 17h4l3-3M14 10l3-3h4m0 0l-3-3m3 3l-3 3'};
  function musicButton(name,shape,label,extra){return '<button data-f="m:'+name+'" class="'+(extra||"")+'" aria-label="'+label+'">'+glyph(musicShapes[shape])+'</button>';}
  function quickMusic(){
    if(spotifyLost)return '<div class="quickHead"><h2>Music</h2></div><p class="hNone">Spotify needs a new sign-in. Connect Spotify again in the setup program.</p>';
    var d=np&&np.device,out='<div class="quickHead"><h2>Music</h2><small>'+safeText(musicNote||(spotifyOffline?"Spotify is not reachable":d?(np.playing?"Playing on ":"Paused on ")+deviceName(d):"Spotify"))+'</small></div>';
    if(np){
      out+='<div class="mTop"><figure class="wait">'+(np.art?'<img src="'+safeText(np.art)+'" alt="">':"")+'</figure><div><h3>'+safeText(np.title)+'</h3><p>'+safeText(np.artist)+'</p><div class="mKeys">'+
        musicButton("previous","prev","Previous")+musicButton("toggle",np.playing?"pause":"play",np.playing?"Pause":"Play","big")+musicButton("next","next","Next")+musicButton("shuffle","shuffle","Shuffle",np.shuffle?"chosen":"")+'</div></div></div>'+
        '<div class="hSlide" data-f="m:seek"><span>'+fmtTime(musicTime())+'</span><div class="hBar"><i style="transform:scaleX('+musicTime()/Math.max(1,np.length)+')"></i></div><b>'+fmtTime(np.length)+'</b></div>';
      if(d&&d.supports_volume!==false&&d.volume_percent!=null)out+='<div class="hSlide" data-f="m:volume"><span>Volume</span><div class="hBar"><i style="transform:scaleX('+d.volume_percent/100+')"></i></div><b>'+d.volume_percent+'</b></div>';
    }else out+='<p class="hNone">Nothing is playing. Start music here, or on your phone.</p>';
    out+='<h3 class="hLabel">Play on</h3><div class="hChips">'+musicDevices.map(function(x,i){return '<button data-f="m:dev:'+i+'" class="'+(x.is_active?"chosen":"")+'">'+safeText(deviceName(x))+'</button>';}).join("")+'</div>'+
      (playerId?"":'<p class="mPlayer">'+safeText(playerText())+'</p>')+
      '<div class="quickFoot"><button data-f="m:app">Open Spotify</button></div>';
    return out;
  }
  function musicAct(name){
    var what=name.slice(2);
    if(what==="toggle"||what==="next"||what==="previous")spotifyControl(what);
    if(what==="shuffle"&&np){np.shuffle=!np.shuffle;paintMusic();sendMusic("/shuffle?state="+np.shuffle,"PUT");}
    if(what==="app")openSpotifyApp();
    if(what.indexOf("dev:")===0)playHere(musicDevices[+what.slice(4)].id);
  }
  function musicKey(k){
    var name=musicView.focus,way=k===39?1:-1;
    if(k===10009){openSim(false);return;}
    if(k===13){musicAct(name);return;}
    if((k===37||k===39)&&name==="m:seek"&&np){slideMusic("seek",musicTime()+way*10000);return;}
    if((k===37||k===39)&&name==="m:volume"&&np&&np.device){slideMusic("volume",np.device.volume_percent+way*4);return;}
    if(!moveFocus(quickBox(),musicView,k)&&k===38)openSim(false);
  }
  document.getElementById("np-card").addEventListener("click",openMusic);
  onLater(function(){if(spotifyLogin)pollSpotify();else el.npCard.hidden=true;});

  // ---- Clean Home as a Spotify player
  // The TV's Spotify app goes silent when you leave it. Spotify's own web player lets Clean Home play the
  // sound itself, so music goes on while Home is open. It pauses when another app comes to the front.
  var playerAsked=false,playWhenReady=false,player=null,playerId="",playerAllowed=false,playerFault="",playerTimer=0,playerHeld=false;
  function playerText(){
    if(playerFault)return "Music cannot play on Home: "+playerFault;
    if(!playerAllowed)return "To hear music on Home, start Connect-Spotify on your PC once more.";
    return "Getting the player ready…";
  }
  function playerFailed(why){playerFault=why;playerId="";paintMusic();}
  function startPlayer(){
    if(playerAsked||!spotifyLogin||spotifyLost)return;
    playerAsked=true;
    spotifyToken().then(function(){
      if(!playerAllowed){paintMusic();return;}
      if(!navigator.requestMediaKeySystemAccess){playerFailed("this TV offers no copy protection to apps (EME).");return;}
      return navigator.requestMediaKeySystemAccess("com.widevine.alpha",[{initDataTypes:["cenc"],audioCapabilities:[{contentType:'audio/mp4; codecs="mp4a.40.2"'}]}]).then(function(){
        window.onSpotifyWebPlaybackSDKReady=connectPlayer;
        var s=document.createElement("script");
        s.src="https://sdk.scdn.co/spotify-player.js";s.onerror=function(){playerFailed("the player could not be loaded.");};
        document.head.appendChild(s);
        playerTimer=setTimeout(function(){if(!playerId&&!playerFault)playerFailed("the player gave no answer.");},30000);
      },function(){playerFailed("Widevine is not available to apps on this TV.");});
    }).catch(function(){playerAsked=false;setTimeout(startPlayer,60000);});
  }
  function connectPlayer(){
    if(player)return;
    player=new Spotify.Player({name:APP_NAME,volume:.6,getOAuthToken:function(give){spotifyToken().then(give,function(){give("");});}});
    player.addListener("ready",function(d){clearTimeout(playerTimer);playerId=d.device_id;playerFault="";paintMusic();if(playWhenReady){playWhenReady=false;wakePlayer();playHere(playerId);}else takeOver();});
    player.addListener("not_ready",function(){playerId="";paintMusic();});
    [["initialization_error","setup"],["authentication_error","sign-in"],["account_error","account"],["playback_error","playback"]].forEach(function(x){
      player.addListener(x[0],function(e){
        var why=x[1]+" – "+(e&&e.message||"no details");
        // A single song that cannot be played is no reason to give up the player.
        if(x[0]==="playback_error"){musicNote=why;paintMusic();}else playerFailed(why);
      });
    });
    player.addListener("player_state_changed",function(s){if(document.hidden&&s&&!s.paused){playerHeld=true;player.pause().catch(function(){});}clearTimeout(npTimer);npTimer=setTimeout(pollSpotify,500);});
    player.connect().then(function(ok){if(!ok&&!playerFault)playerFailed("Spotify refused the connection.");},function(e){playerFailed("connection – "+(e&&e.message||""));});
  }
  // Browsers start sound only after a key press.
  function wakePlayer(){if(player&&player.activateElement)try{var p=player.activateElement();if(p&&p.catch)p.catch(function(){});}catch(e){}}
  // Coming back from the TV's Spotify app with a song still running: go on with it here.
  function takeOver(held){
    if(!playerId||document.hidden)return;
    spotify("?additional_types=track,episode").then(function(data){
      readPlayer(data);
      if(held===true&&(!data||!data.device||data.device.id===playerId)){player.resume().catch(function(){});return;}
      if(!document.hidden&&data&&data.is_playing&&data.device&&data.device.type==="TV"&&data.device.id!==playerId)playHere(playerId);
    }).catch(function(){});
  }
  document.addEventListener("keydown",function(){if(player&&!player.woken){player.woken=true;wakePlayer();}});
  document.addEventListener("visibilitychange",function(){
    if(!player||!playerId)return;
    if(document.hidden){
      playerHeld=!!(np&&np.playing&&np.device&&np.device.id===playerId);
      if(playerHeld)player.pause().catch(function(){});
    }else if(playerHeld){playerHeld=false;takeOver(true);}
    else setTimeout(takeOver,1200);
  });
