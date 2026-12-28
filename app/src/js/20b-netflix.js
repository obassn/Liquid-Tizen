  // Netflix publishes no way to open a title on a TV, and Samsung changed the working one between model years.
  // So the app tries each known route, asks on return whether the right title opened, and keeps the answer.
  var NETFLIX="org.tizen.netflix-app",DIAL="http://127.0.0.1:8080/ws/apps/Netflix";
  var netflixTry=null,netflixAsk=false,netflixYes=true,netflixLog={};
  function netflixId(o){return (/netflix\.com\/(?:[a-z-]{2,8}\/)?(?:title|watch)\/(\d{5,12})/i.exec(o.url||"")||[])[1]||"";}
  function isNetflix(o){return !!o&&!!o.app&&o.app.id===NETFLIX&&!!netflixId(o);}
  function wait(ms){return new Promise(function(done){setTimeout(done,ms);});}
  function within(ms,work){return Promise.race([work,wait(ms).then(function(){throw Error("timeout");})]);}
  function netflixControl(operation,uri,value){
    return new Promise(function(done,fail){
      var data=value==null?[]:[new tizen.ApplicationControlData("PAYLOAD",[JSON.stringify({values:value})])];
      var ctl=new tizen.ApplicationControl("http://"+operation,uri||null,null,null,data);
      tizen.application.launchAppControl(ctl,NETFLIX,done,fail);
    });
  }
  // A running Netflix ignores new titles, so it is closed first where the TV allows that.
  function closeNetflix(){
    return within(1500,fetch(DIAL+"/run",{method:"DELETE"})).then(function(r){if(r.ok)return wait(900);}).catch(function(){});
  }
  function dial(body){
    return within(6000,fetch(DIAL,{method:"POST",headers:{"Content-Type":"text/plain; charset=utf-8"},body:body})).then(function(r){if(!r.ok)throw Error(r.status);});
  }
  // The TV's remote-control channel. The TV may ask once whether Clean Home is allowed to use it.
  function remoteLaunch(appId,link,secure){
    return new Promise(function(done,fail){
      var token="";try{token=localStorage.getItem("tv-remote-token")||"";}catch(e){}
      var ws=new WebSocket((secure?"wss://127.0.0.1:8002":"ws://127.0.0.1:8001")+"/api/v2/channels/samsung.remote.control?name="+encodeURIComponent(btoa("Clean Home"))+(token?"&token="+encodeURIComponent(token):""));
      var opened=false,timer=setTimeout(function(){stop(Error("timeout"));},25000);
      function stop(error){clearTimeout(timer);if(error)fail(error);else done();setTimeout(function(){try{ws.close();}catch(e){}},1500);}
      ws.onmessage=function(event){
        var m;try{m=JSON.parse(event.data);}catch(e){return;}
        if(m.event==="ms.channel.unauthorized"||m.event==="ms.channel.timeOut")return stop(Error("denied"));
        if(m.event!=="ms.channel.connect"||opened)return;
        opened=true;
        if(m.data&&m.data.token)try{localStorage.setItem("tv-remote-token",String(m.data.token));}catch(e){}
        ws.send(JSON.stringify({method:"ms.channel.emit",params:{event:"ed.apps.launch",to:"host",data:{appId:appId,action_type:"DEEP_LINK",metaTag:link}}}));
        setTimeout(stop,500);
      };
      ws.onerror=ws.onclose=function(){if(!opened)stop(Error("closed"));};
    });
  }
  function viaRemote(appId,link){return remoteLaunch(appId,link,true).catch(function(e){if(e.message==="denied")throw e;return remoteLaunch(appId,link,false);});}
  var EDEN="samsung.com/appcontrol/operation/eden_resume",DEFAULT="tizen.org/appcontrol/operation/default",VIEW="tizen.org/appcontrol/operation/view";
  // Order: quick and silent ones first, the one that may show a permission prompt later. Names are stored, so keep them.
  var netflixRoutes=[
    ["api-resume",function(id){return netflixControl(EDEN,null,netflixApi(id));}],
    ["api-dial",function(id){return dial(netflixApi(id));}],
    ["api-remote",function(id){return viaRemote("3201907018807",netflixApi(id));}],
    ["rest",function(id,link){
      return within(6000,fetch("http://127.0.0.1:8001/api/v2/applications/3201907018807",{method:"POST",headers:{"Content-Type":"text/plain"},body:link})).then(function(r){if(!r.ok)throw Error(r.status);});
    }],
    ["resume",function(id,link){return netflixControl(EDEN,null,link);}],
    ["listing",function(id,link,o){
      var raw=o.tizen&&typeof o.tizen.data==="string"?o.tizen.data.trim():"";
      if(!raw||raw.length>1500||raw===link)throw Error("none");
      return netflixControl(EDEN,null,raw);
    }],
    ["default",function(id,link){return netflixControl(DEFAULT,null,link);}],
    ["dial",function(id,link){return dial(link);}],
    ["remote-new",function(id,link){return viaRemote("3201907018807",link);}],
    ["remote-old",function(id,link){return viaRemote("11101200001",link);}],
    ["dial-watch",function(id){return dial("m="+encodeURIComponent("https://www.netflix.com/watch/"+id)+"&source_type=4");}],
    ["address",function(id){return netflixControl(VIEW,"https://www.netflix.com/title/"+id,null);}]
  ];
  // The form LG's Netflix accepts.
  function netflixApi(id){return "m=http://api.netflix.com/catalog/titles/movies/"+id+"&source_type=4";}
  function netflixMissed(){return Array.isArray(prefs.netflixNo)?prefs.netflixNo:[];}
  function nextNetflixStep(step){while(step<netflixRoutes.length&&netflixMissed().includes(netflixRoutes[step][0]))step++;return step;}
  // "None" from version 0.17 covers the eight ways it knew; only the new ones are left to try.
  onReady(function(){
    if(prefs.netflixRoute==="none"&&!prefs.netflixNo){
      prefs.netflixNo=netflixRoutes.slice(4).map(function(r){return r[0];});prefs.netflixRoute="";savePrefs();
    }
  });
  function netflixRoute(){return netflixRoutes.findIndex(function(r){return r[0]===prefs.netflixRoute;});}
  function netflixNote(){
    return prefs.netflixRoute==="none"?"Netflix ignores title links on this TV. OK shows other ways.     →   Test again":
      netflixRoute()>=0?"Opens this title in Netflix.     →   Test again":"First time: the launcher finds out how your TV opens Netflix titles.";
  }
  async function launchNetflix(o,from){
    var known=netflixRoute(),id=netflixId(o),link="m=https://www.netflix.com/title/"+id+"&source_type=4";
    if(netflixTry&&netflixTry.busy)return;
    if(from==null&&prefs.netflixRoute==="none"){showNetflixPhone(id);return;}
    var testing=from!=null||known<0,step=from!=null?from:known<0?nextNetflixStep(0):known;
    var run=netflixTry={offer:o,step:step,busy:true,testing:testing,left:0};
    netflixAsk=false;paintNetflixAsk();
    for(;step<netflixRoutes.length;step=testing?nextNetflixStep(step+1):step+1){
      run.step=step;
      filmNotice(testing?"Press Back or Home to return here.  "+(step+1)+" / "+netflixRoutes.length:"Opening Netflix…");
      try{
        await closeNetflix();
        await netflixRoutes[step][1](id,link,o);
        run.busy=false;netflixLog[step+1]="sent";
        // Nothing visible happened: count it as a miss and go on.
        await wait(9000);
        if(netflixTry!==run||run.left)return;
        netflixLog[step+1]="nothing";
      }catch(e){netflixLog[step+1]=String(e&&(e.message||e.name)||"error").slice(0,18);}
      if(netflixTry!==run)return;
      if(!testing){testing=run.testing=true;step=-1;}
      run.busy=true;
    }
    endNetflixTest(o);
  }
  function tvVersion(){
    try{return "Tizen "+tizen.systeminfo.getCapability("http://tizen.org/feature/platform.version")+" · "+tizen.systeminfo.getCapability("http://tizen.org/system/model_name");}catch(e){return "";}
  }
  function endNetflixTest(o){
    prefs.netflixRoute="none";savePrefs();netflixTry=null;
    if(mode==="cinema"&&filmZone==="links"){filmFocus();showNetflixPhone(netflixId(o));}
  }
  // Last resort: the phone opens the title, and My List carries it over to the TV.
  function showNetflixPhone(id){
    netflixAsk="phone";netflixYes=true;netflixPhoneId=id;paintNetflixAsk();
  }
  var netflixPhoneId="";
  function paintNetflixPhone(box){
    var tried=Object.keys(netflixLog).map(function(k){return k+" "+netflixLog[k];}).join("  ");
    box.innerHTML='<section role="dialog" aria-label="Netflix on your phone" class="phone"><div class="phoneText"><small>NETFLIX</small><h2>This TV’s Netflix ignores title links</h2>'+
      '<p><b>'+safeText(movieRows[movieCursor]?.title||"")+'</b><br>Scan the code with your phone and add the title to My List. It then appears in Netflix on the TV.</p>'+
      '<div class="phoneButtons"><button data-netflix="yes" class="'+(netflixYes?"active":"")+'">Open Netflix</button><button data-netflix="no" class="'+(netflixYes?"":"active")+'">Close</button></div>'+
      '<p class="phoneLog">'+safeText(tvVersion()+(tried?"  ·  "+tried:""))+'</p></div></section>';
    box.firstChild.appendChild(qrCode("https://www.netflix.com/title/"+netflixPhoneId));
  }
  function paintNetflixAsk(){
    var box=widgetPage.querySelector(".netflixAsk");
    if(!netflixAsk){if(box)box.remove();return;}
    if(!box){box=document.createElement("div");box.className="netflixAsk";widgetPage.appendChild(box);}
    if(netflixAsk==="phone"){paintNetflixPhone(box);return;}
    box.innerHTML='<section role="dialog" aria-label="Netflix test"><small>NETFLIX · '+(netflixTry.step+1)+' / '+netflixRoutes.length+'</small><h2>Did Netflix open this title? · '+safeText(movieRows[movieCursor]?.title||"")+'</h2>'+
      '<p>A page for the title counts, and so does playback. Choosing a profile first is fine.</p><div><button data-netflix="yes" class="'+(netflixYes?"active":"")+'">Yes, keep this</button><button data-netflix="no" class="'+(netflixYes?"":"active")+'">No, try the next way</button></div></section>';
  }
  function answerNetflix(yes){
    var run=netflixTry,phone=netflixAsk==="phone";netflixAsk=false;paintNetflixAsk();
    if(phone){if(yes)try{tizen.application.launch(NETFLIX);}catch(e){}return;}
    if(!run)return;
    if(yes){
      prefs.netflixRoute=netflixRoutes[run.step][0];savePrefs();netflixTry=null;filmFocus();
      filmNotice("Saved. Netflix titles now open directly.");
    }else{
      prefs.netflixNo=netflixMissed().concat(netflixRoutes[run.step][0]);savePrefs();netflixTry=null;
      var next=nextNetflixStep(run.step+1);
      if(next<netflixRoutes.length)launchNetflix(run.offer,next);else endNetflixTest(run.offer);
    }
  }
  function netflixAskKey(k){
    if(k===37||k===39){netflixYes=k===37;paintNetflixAsk();}
    if(k===13)answerNetflix(netflixYes);
    if(k===10009){netflixAsk=false;netflixTry=null;paintNetflixAsk();}
  }
  // During the test, returning to Clean Home leads to the question instead of Home (for ten minutes).
  function netflixWaiting(){
    return !!netflixTry&&netflixTry.testing&&netflixTry.left>0&&Date.now()-netflixTry.left<600000&&mode==="cinema"&&filmZone==="links";
  }
  document.addEventListener("visibilitychange",function(){
    var run=netflixTry;
    if(!run)return;
    if(document.hidden){run.left=Date.now();return;}
    if(!run.left)return;
    run.busy=false;
    if(!netflixWaiting()){netflixTry=null;return;}
    netflixAsk=true;netflixYes=true;paintNetflixAsk();
  });
