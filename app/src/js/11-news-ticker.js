  var newsBox=document.getElementById("headlines"),tickerMotion,tickerStart,newsGen=0,newsAt=0;
  function showNews(){
    var items=[],now=Date.now();
    for(var i=0;i<8;i++)for(var k of prefs.sections){
      var a=feeds[k]?.[i];if(!a)continue;
      if(now-a.time>=3600000)a.urgent=false;
      if(now-a.time<86400000&&!items.some(b=>b.title===a.title))items.push(a);
    }
    items.sort(function(a,b){return Number(b.urgent)-Number(a.urgent);});
    var signature=JSON.stringify([!items.length&&pendingNews,items.map(a=>[a.title,a.area,a.urgent]),prefs.pace,prefs.news]);
    if(signature===tickerSignature)return;
    tickerSignature=signature;
    newsBox.hidden=prefs.news===3||!items.length&&!pendingNews;
    if(tickerMotion)tickerMotion.cancel();
    tickerMotion=null;tickerStart=null;
    newsBox.replaceChildren();
    if(newsBox.hidden)return;
    if(!items.length){newsBox.innerHTML='<div class="newsWait">'+skeleton("skelNews",3)+'</div>';return;}
    var track=document.createElement("div"),cursor=0;
    track.className="newsTrack";
    newsBox.appendChild(track);
    var speed=prefs.pace===8?122:prefs.pace===20?54:84;
    function append(){
      var item=items[cursor++%items.length],line=document.createElement("div");
      line.className="story"+(item.urgent?" urgent":"");
      var label=document.createElement("b"),title=document.createElement("span");
      label.textContent=item.urgent?"BREAKING":item.area;
      title.textContent=item.title;
      line.append(label,title);track.append(line);
    }
    // Headlines enter on the right and leave on the left. Three at a time move as one compositor
    // animation; then those three are dropped and the strip starts again from the same picture.
    var batch=3,from=null,passed=false;
    tickerStart=function advance(){
      if(!track.isConnected)return;
      if(passed){
        for(var i=0;i<batch;i++)track.firstChild.remove();
        passed=false;from=0;
      }
      if(tickerMotion)tickerMotion.cancel();
      tickerMotion=null;
      if(homeCovered()||!newsBox.clientWidth)return;
      if(from===null)from=newsBox.clientWidth;
      track.style.transform="translate3d("+from+"px,0,0)";
      var room=newsBox.clientWidth+60;
      // Append before measuring, and bound work even when a hidden ancestor
      // reports a zero-width track during a transition.
      while(track.children.length<=batch)append();
      for(var n=0;n<12&&track.offsetWidth-track.children[batch].offsetLeft<room;n++)append();
      var distance=track.children[batch].offsetLeft;
      if(!(distance>0))return;
      tickerMotion=track.animate([{transform:"translate3d("+from+"px,0,0)"},{transform:"translate3d(-"+distance+"px,0,0)"}],
        {duration:1000*(from+distance)/speed,fill:"forwards",easing:"linear"});
      tickerMotion.onfinish=function(){passed=true;advance();};
    };
    tickerStart();
  }
  function homeCovered(){
    return videoWindowOpen||document.hidden||restDeep||mode||paperOpen||simOpen||state.view!=="home"||state.controlsOpen||state.wallOpen||thingsOpen||weatherOpen;
  }
  // The headlines wait while the remote is in use.
  var tickerRest=0;
  function restTicker(){
    if(!tickerMotion)return;
    clearTimeout(tickerRest);
    if(tickerMotion&&tickerMotion.playState==="running")tickerMotion.pause();
    tickerRest=setTimeout(function(){if(tickerMotion&&!homeCovered()&&tickerMotion.playState==="paused")tickerMotion.play();},700);
  }
  function syncMotion(){
    scheduleRotation();
    var covered=!!homeCovered();
    if(!covered)showHomeUpdate();
    else document.querySelector(".homeUpdate")?.remove();
    newsBox.style.display=fx.style.display=covered?"none":"";
    // A full page hides Home completely, so nothing underneath takes part in drawing.
    var page=paperOpen||weatherOpen||thingsOpen||mode;
    ["tray","widgets","utils","lenses"].forEach(function(id){document.getElementById(id).style.visibility=page?"hidden":"";});
    if(tickerMotion){
      if(covered&&tickerMotion.playState==="running")tickerMotion.pause();
      else if(!covered&&tickerMotion.playState==="paused")tickerMotion.play();
    }else if(!covered&&tickerStart)tickerStart();
    var sleeping=covered;
    fx.classList.toggle("sleeping",sleeping);
    if(sleeping){cancelAnimationFrame(artFrame);clearTimeout(artDelay);artFrame=0;}
    else if(activeArt&&!artFrame)displayArt({live:true,id:activeArt});
  }
  onReady(function(){
    var observer=new MutationObserver(syncMotion);
    observer.observe(el.stage,{attributes:true,attributeFilter:["class"]});
    document.querySelectorAll("#controls,#paper,#peripherals,#things,#forecast,#widgetPage,#wallpicker").forEach(function(panel){
      observer.observe(panel,{attributes:true,attributeFilter:["hidden"]});
    });
    document.addEventListener("visibilitychange",syncMotion);
    syncMotion();
  });
  var tickerSignature="";
  function rotateNews(){showNews();}
  // Bound simultaneous feed downloads and parsing, including overlapping refreshes.
  var newsActive=0,newsWaiters=[];
  async function loadPublisher(source,gen){
    if(newsActive>=5)await new Promise(resolve=>newsWaiters.push(resolve));
    else newsActive++;
    try{
      if(gen!==newsGen||document.hidden)throw Error("Refresh cancelled");
      var items=await readFeed(source.url),now=Date.now();
      if(gen!==newsGen)throw Error("Refresh cancelled");
      return items.filter(it=>now-it.time<86400000).map(it=>articleData(it,source));
    }finally{
      if(newsWaiters.length)newsWaiters.shift()();
      else newsActive--;
    }
  }
  async function updateNews(forPaper){
    if(document.hidden)return;
    var gen=++newsGen,keys=prefs.sections.slice();
    rotateNews();
    if(prefs.news===3&&!forPaper&&!paperOpen){pendingNews=false;return;}
    newsAt=Date.now();
    pendingNews=true;if(!newsBox.firstChild)rotateNews();if(paperOpen&&!editNews&&!stories.length)drawPaper();
    // Show an initial batch while slower publishers are still responding.
    var firstBatch=setTimeout(function(){
      firstBatch=null;
      if(gen!==newsGen)return;
      if(!newsBox.querySelector(".newsTrack"))rotateNews();
      if(paperOpen&&!paperDetail&&!editNews&&!stories.length){pickNews();drawPaper();}
    },450);
    var misses=[];
    await Promise.all(keys.map(async function(k){
      try{
        var lists=await Promise.allSettled(sources[k].list.map(source=>loadPublisher(source,gen)));
        if(gen!==newsGen)return;
        lists=lists.filter(function(r){return r.status==="fulfilled";}).map(function(r){return r.value;});
        if(!lists.length)throw Error();
        // One story from each source in turn, so a busy publisher does not fill the section.
        var rows=[],taken=new Set();
        for(var i=0;i<30&&rows.length<30;i++)lists.forEach(function(list){
          var a=list[i];if(a&&!taken.has(a.url)&&rows.length<30){taken.add(a.url);rows.push(a);}
        });
        if(gen===newsGen){
          feeds[k]=rows.slice(0,30);
          if(!firstBatch&&rows.length){
            if(!newsBox.querySelector(".newsTrack"))rotateNews();
            if(paperOpen&&!paperDetail&&!editNews&&!stories.length){pickNews();drawPaper();}
          }
        }
      }catch(e){misses.push(k);}
    }));
    clearTimeout(firstBatch);
    if(gen!==newsGen)return;
    pendingNews=false;failedFeeds=misses;rotateNews();
    if(paperOpen&&!paperDetail&&!editNews){var keep=stories[paperIndex];pickNews();if(keep)paperIndex=Math.max(0,stories.findIndex(function(a){return a.url===keep.url;}));drawPaper();}
    if(state.controlsOpen&&group===1){notice=misses.length?"Unavailable · "+misses.map(function(k){return sources[k].label;}).join(", "):"Headlines updated";renderControls();}
  }

  var newsTimer;
  function scheduleNews(){
    clearTimeout(newsTimer);
    if(document.hidden){
      if(pendingNews){++newsGen;pendingNews=false;newsAt=0;}
      return;
    }
    var delay=300000-(Date.now()-newsAt);
    if(delay<=0&&!resting&&!pendingNews){updateNews();delay=300000;}
    newsTimer=setTimeout(scheduleNews,delay<=0?30000:Math.min(delay,300000));
  }
  onLater(scheduleNews);
  document.addEventListener("visibilitychange",scheduleNews);
