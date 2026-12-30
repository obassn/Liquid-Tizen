  // The screensaver: Home steps aside for a large clock, the date and the weather.
  var saverTimes=[0,60,120,180,300,600,900,1800],saverDims=[["Slightly dimmed",.38],["Dimmed",.6],["Very dark",.82]];
  var resting=false,restDeep=false,restTimer=0,restDrift=0,wokeAt=0;
  if(!saverTimes.includes(prefs.saver))prefs.saver=120;
  if(!saverDims[prefs.saverDim])prefs.saverDim=1;
  function saverLabel(){return prefs.saver/60+" min";}
  var restCover=document.createElement("div"),restClock=document.querySelector(".clock");
  restCover.id="restCover";el.stage.insertBefore(restCover,restClock);
  // The clock stands still. Every five minutes it fades out and returns on the other side,
  // a few pixels higher or lower, so nothing burns into the OLED panel.
  var restSide=0,restFade=0,CLOCK_SCALE=1.6;
  // The song stands on the side the clock is not on, and changes sides together with it.
  var restMusic=document.createElement("div"),restMusicLook="",restMusicTimer=0;
  restMusic.id="restMusic";restMusic.hidden=true;el.stage.insertBefore(restMusic,restClock);
  function paintRestMusic(){
    if(!resting){return;}
    if(!np){restMusic.hidden=true;restMusicLook="";return;}
    var look=[np.id,np.playing,np.art].join();
    if(look!==restMusicLook){
      restMusicLook=look;restMusic.hidden=false;
      restMusic.innerHTML='<figure>'+(np.art?'<img src="'+safeText(np.art)+'" alt="">':"")+'</figure><div><strong>'+safeText(np.title)+'</strong><p>'+safeText(np.artist)+'</p><div class="hBar"><i></i></div><nav>'+
        glyph(musicShapes.prev)+glyph(np.playing?musicShapes.pause:musicShapes.play)+glyph(musicShapes.next)+'</nav></div>';
    }
    restMusic.querySelector(".hBar i").style.transform="scaleX("+(np.length?musicTime()/np.length:0)+")";
  }
  function placeClock(){
    restClock.style.opacity=restMusic.style.opacity=0;
    clearTimeout(restFade);
    restFade=setTimeout(function(){
      if(!resting)return;
      var right=restSide%2===1,lift=restSide%3*14;
      restClock.classList.toggle("right",right);
      var x=right?1824-restClock.offsetWidth*CLOCK_SCALE:96,y=984-restClock.offsetHeight*CLOCK_SCALE-lift;
      restClock.style.transform="translate3d("+Math.round(x-96)+"px,"+Math.round(y-65)+"px,0) scale("+CLOCK_SCALE+")";
      restMusic.style.transform="translate3d("+(right?96:1204)+"px,"+(764-lift)+"px,0)";
      restClock.style.opacity=.85;restMusic.style.opacity=.85;
      restSide++;
    },550);
  }
  // Left, right and OK control the music without ending the screensaver. Every other key ends it.
  function restKey(event){
    if(!resting)return false;
    var key=event.keyCode,action=!np?"":key===37||key===10232||key===412?"previous":key===39||key===10233||key===417?"next":key===13||key===10252||key===415||key===19?"toggle":"";
    event.preventDefault();lastInputAt=Date.now();
    if(key===13)state.suppressActivate=true;
    if(!action){if(!event.repeat)endRest();return true;}
    if(!event.repeat)spotifyControl(action);
    return true;
  }
  function startRest(){
    if(resting||document.hidden)return;
    if(homeCovered())remoteHome();
    if(state.reordering)cancelReorder();
    resting=true;
    el.stage.classList.remove("waking");el.stage.classList.add("resting");
    restCover.style.opacity=saverDims[prefs.saverDim][1];
    paintRestMusic();placeClock();
    // A small step every five seconds is enough for the progress line.
    clearInterval(restMusicTimer);restMusicTimer=setInterval(function(){if(np&&np.playing)paintRestMusic();},5000);
    clearTimeout(restTimer);
    restTimer=setTimeout(function(){restDeep=true;syncMotion();},900);
    clearInterval(restDrift);restDrift=setInterval(placeClock,300000);
  }
  function endRest(){
    if(!resting)return false;
    resting=restDeep=false;wokeAt=Date.now();
    clearTimeout(restTimer);clearInterval(restDrift);clearInterval(restMusicTimer);
    restMusic.hidden=true;restMusic.replaceChildren();restMusicLook="";
    clearTimeout(restFade);restCover.style.opacity=0;
    // Back to its corner at once, then fade in with the bars.
    restClock.style.transition="none";restClock.style.opacity=0;restClock.style.transform="";restClock.classList.remove("right");
    restClock.getBoundingClientRect();restClock.style.transition="";restClock.style.opacity="";
    el.stage.classList.add("waking");el.stage.classList.remove("resting");
    restTimer=setTimeout(function(){el.stage.classList.remove("waking");},700);
    window.dropGlass();
    syncMotion();
    // After the key press has been handled, so waking stays instant.
    setTimeout(function(){keepAway();if(resting||document.hidden)return;paintWidget();if(Date.now()-newsAt>=300000)updateNews();},900);
    return true;
  }
  // The key that ends the screensaver does nothing else.
  function wakeHome(){return endRest();}
  function justWoke(){return Date.now()-wokeAt<120;}
  function saverDue(){
    if(videoWindowOpen||!prefs.saver||resting||document.hidden)return;
    var still=Date.now()-lastInputAt;
    if(still<prefs.saver*1000)return;
    // Other pages may be left open for reading, but not for longer than ten minutes.
    if(!homeCovered()||still>Math.max(600,prefs.saver)*1000)startRest();
  }
  document.addEventListener("visibilitychange",function(){if(!document.hidden){lastInputAt=Date.now();endRest();samsungSaver();}});

  // Samsung's screensaver would cover ours. Two things keep it away while Clean Home is on screen:
  // the TV's own switch, and on OLED sets, which ignore that switch, a small black clip that plays
  // unseen behind the wallpaper. After two hours without input the panel protection may take over again.
  var KEEP_AWAY=7200000,awake=null,switchState="waiting",clipState="not used yet";
  function saverNote(){return "TV switch: "+switchState+" · Clip: "+clipState;}
  function idleFor(){return Date.now()-lastInputAt;}
  function samsungSaver(){
    if(!hasTizen())return;
    var off=!!prefs.saver&&(idleFor()<KEEP_AWAY||musicHere());
    try{
      if(!window.webapis||!webapis.appcommon){switchState="not available";return;}
      webapis.appcommon.setScreenSaver(off?0:1,function(){switchState=off?"off":"on";},function(e){switchState="refused "+(e&&(e.name||e.code)||"");});
    }catch(e){switchState="refused "+(e&&e.name||"");}
  }
  function keepAway(){
    var wanted=hasTizen()&&prefs.saver&&!document.hidden&&(resting||idleFor()>40000)&&(idleFor()<KEEP_AWAY||musicHere())&&!el.wallpaper.classList.contains("on")
      &&!(clipHurts&&musicHere());
    if(!wanted){
      if(awake){awake.pause();awake.removeAttribute("src");awake.load();awake.remove();awake=null;if(clipState==="playing")clipState="worked last time";}
      return;
    }
    if(awake){if(awake.paused)awake.play().catch(function(){});return;}
    var clip=awake=document.createElement("video");
    clip.id="awake";clip.muted=clip.defaultMuted=clip.loop=true;clip.playsInline=true;clip.preload="auto";clip.src="media/awake.mp4";
    clip.onplaying=function(){clipState="playing";};
    clip.onerror=function(){if(awake===clip)clipState="failed "+(clip.error&&clip.error.code||"");};
    el.stage.prepend(clip);
    clip.play().catch(function(e){if(awake===clip)clipState="failed "+(e&&e.name||"");});
  }
  // Some TVs have only one player and would stop the music for the clip. While both run, check that the
  // song moves on; if it stands still twice, take the clip away, resume the music and remember it.
  var clipHurts=false,songAt=-1,songStill=0,songMoved=0,songFine=null;
  try{localStorage.removeItem("clip-stops-music");}catch(e){}
  function guardMusic(){
    if(!awake||!musicHere()){songStill=songMoved=0;songAt=-1;return;}
    player.getCurrentState().then(function(s){
      if(!awake||!musicHere())return;
      songStill=s&&!spotifyOffline&&(s.paused||s.position===songAt)?songStill+1:0;songAt=s?s.position:-1;
      // Once both have run together, a later pause has another reason, such as a slow connection.
      if(s&&!songStill&&++songMoved>2)songFine=awake;
      if(songStill<2||songFine===awake)return;
      songStill=0;clipHurts=true;
      keepAway();clipState="stopped the music";
      player.resume().catch(function(){});
    },function(){});
  }
  var beat=0;
  function runBeat(){clearInterval(beat);beat=document.hidden?0:setInterval(function(){saverDue();keepAway();guardMusic();},4000);}
  runBeat();document.addEventListener("visibilitychange",runBeat);
  setInterval(function(){if(!document.hidden)samsungSaver();},60000);
  document.addEventListener("visibilitychange",keepAway);
  onReady(function(){lastInputAt=Date.now();});
  onLater(samsungSaver);
