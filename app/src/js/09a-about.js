  var homeRelease={checking:false,last:0,version:"",error:false,announced:""};
  var aboutIP="",ipReadAt=0;

  function installedHomeVersion(){
    try{return tizen.application.getCurrentApplication().appInfo.version||bundledTVVersion;}
    catch(e){return bundledTVVersion;}
  }
  function newerHomeVersion(candidate,current){
    if(!/^\d+\.\d+\.\d+$/.test(candidate)||!/^\d+\.\d+\.\d+$/.test(current))return false;
    var a=candidate.split("."),b=current.split(".");
    for(var i=0;i<3;i++)if(+a[i]!==+b[i])return +a[i]>+b[i];
    return false;
  }
  function refreshAbout(){
    if(state.controlsOpen&&group===9)renderControls();
  }
  function readAboutNetwork(){
    var now=Date.now();
    if(now-ipReadAt<15000)return;
    ipReadAt=now;aboutIP="";
    function valid(ip){return ip&&ip!=="0.0.0.0"&&ip!=="::"&&ip!=="127.0.0.1";}
    try{
      var ip=window.webapis.network.getIp();
      if(valid(ip)){aboutIP=ip;return;}
    }catch(e){}
    function query(name,done){
      try{tizen.systeminfo.getPropertyValue(name,done,()=>done(null));}
      catch(e){done(null);}
    }
    query("NETWORK",function(network){
      var types=["WIFI_NETWORK","ETHERNET_NETWORK"];
      if(/ethernet/i.test(network?.networkType))types.reverse();
      function readNext(){
        if(!types.length||ipReadAt!==now)return;
        query(types.shift(),function(info){
          if(ipReadAt!==now)return;
          if(!valid(info?.ipAddress)){readNext();return;}
          aboutIP=info.ipAddress;refreshAbout();
        });
      }
      readNext();
    });
  }
  function aboutContent(){
    var r=homeRelease,current=installedHomeVersion(),available=newerHomeVersion(r.version,current);
    var message=r.checking?"Checking GitHub…":r.error?"Couldn’t reach GitHub. Try again.":!r.version?"Ready to check GitHub":
      available?"Clean Home "+r.version+" is available":"You’re up to date";
    return '<div class="aboutHome"><img src="icon.png" alt=""><div><strong>Clean Home</strong><span>Your apps, inputs and smart devices in one place.</span></div></div>'+
      '<div class="aboutFacts"><div>App version<b>'+safeText(current)+'</b></div><div>TV IP address<b>'+safeText(aboutIP||"Unavailable")+'</b></div></div>'+
      '<div class="aboutStatus'+(available&&!r.error&&!r.checking?' available':'')+'" role="status">'+safeText(message)+'</div>';
  }
  function showHomeUpdate(){
    var r=homeRelease;
    if(!r||!r.version||r.error||r.checking||r.announced===r.version||homeCovered())return;
    if(!newerHomeVersion(r.version,installedHomeVersion()))return;
    r.announced=r.version;
    var banner=document.createElement("div");
    banner.className="homeUpdate";
    banner.setAttribute("role","status");
    banner.textContent="Clean Home "+r.version+" available   ·   Settings → About";
    document.querySelector(".clock").appendChild(banner);
    setTimeout(()=>banner.remove(),6500);
  }
  // Release tags identify Setup. Read the TV version from the same tagged source.
  async function latestHomeVersion(signal){
    var opts={credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:signal};
    var res=await fetch("https://api.github.com/repos/obassn/Liquid-Tizen/releases/latest",opts);
    if(!res.ok)throw Error("Release unavailable");
    var release=await res.json(),tag=release.tag_name;
    if(release.draft||release.prerelease||!/^v?\d+\.\d+\.\d+$/.test(tag)||
      !["app-old.zip","app-new.zip"].every(name=>release.assets?.some(a=>a.name===name)))throw Error("Incomplete release");
    res=await fetch("https://raw.githubusercontent.com/obassn/Liquid-Tizen/"+tag+"/app/static/config.xml",opts);
    if(!res.ok)throw Error("Manifest unavailable");
    var xml=await res.text(),match=xml.match(/<widget\b[^>]*\bversion="(\d+\.\d+\.\d+)"/);
    if(!match||!/<tizen:application\b[^>]*\bid="ClnHome001\.Launcher"/.test(xml))throw Error("Invalid TV manifest");
    return match[1];
  }
  async function checkHomeUpdate(manual){
    var r=homeRelease,now=Date.now();
    if(r.checking||(!manual&&(document.hidden||now-r.last<(r.error?900000:14400000))))return;
    r.checking=true;r.last=now;refreshAbout();
    var controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
    try{r.version=await latestHomeVersion(controller.signal);r.error=false;}
    catch(e){r.error=true;}
    finally{clearTimeout(timeout);r.checking=false;refreshAbout();showHomeUpdate();}
  }
  onReady(function(){
    setTimeout(()=>checkHomeUpdate(false),3500);
    document.addEventListener("visibilitychange",function(){
      if(!document.hidden){ipReadAt=0;refreshAbout();checkHomeUpdate(false);}
    });
  });
