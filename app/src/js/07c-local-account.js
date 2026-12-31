  // TV-only connections take precedence until a new Setup profile is applied.
  function localAccountEnabled(){
    try{return localStorage.getItem("home-account")===("tv:"+ (CONFIG.stamp||""));}catch(e){return false;}
  }
  async function restoreLocalAccount(){
    CONFIG.smartthings={};
    try{
      var saved=await cloudStore(null,"tv");
      if(!saved?.key||saved.revoked)return;
      var plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:saved.iv},saved.key,saved.bytes);
      CONFIG.smartthings=JSON.parse(new TextDecoder().decode(plain));
    }catch(e){}
  }
  async function saveLocalAccount(config){
    if(config){
      var key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
      var iv=crypto.getRandomValues(new Uint8Array(12));
      var bytes=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(JSON.stringify(config)));
      await cloudStore({key,iv,bytes},"tv");
      localStorage.setItem("home-account","tv:"+(CONFIG.stamp||""));
    }else{
      await cloudStore({revoked:true},"tv");
      localStorage.removeItem("home-account");
    }
    localStorage.removeItem("tv-st-token");
    cancelSleep();prefs.controlTV="";savePrefs();location.reload();
  }
  function directConfig(provider,address,token){
    if(!["ha","samsung","nest"].includes(provider))throw Error("Choose a provider.");
    if(!/^https:\/\/[^\s/@?#\\]+\/?$/i.test(address))throw Error("Use an HTTPS address without a path.");
    var url=new URL(address);
    if(!url.hostname||url.username||url.password||url.origin==="null")throw Error("Check the service address.");
    if(provider==="ha"?!/^[\w.-]{32,2048}$/.test(token):!/^[-\w]{43}$/.test(token))throw Error("Check the key or token length.");
    return {provider,origin:url.origin,token,direct:true};
  }
  function smartSettings(){
    if(tokenDialog||stPending.size){toast("Finish the current change first.");return;}
    var box=tokenDialog=document.createElement("div");box.id="tokenEditor";
    document.body.appendChild(box);
    function close(){box.remove();tokenDialog=null;}
    function show(title,hint){
      box.innerHTML='<form><h2></h2><p></p><div></div><p role="status"></p><button type="button">Cancel</button></form>';
      box.querySelector("h2").textContent=title;
      box.querySelector("p").textContent=hint;
      box.querySelector("button").onclick=close;
      box.querySelector("form").onsubmit=e=>e.preventDefault();
    }
    function button(label,act){
      var b=document.createElement("button");b.type="button";b.textContent=label;b.style.display="block";b.style.width="93%";
      b.onclick=act;box.querySelector("div").appendChild(b);
    }
    box.onkeydown=function(e){
      if(e.keyCode===10072||e.key==="Home"||e.key==="XF86Home")return;
      e.stopPropagation();
      var k=e.keyCode;
      if(k===27||k===10009){e.preventDefault();close();return;}
      if(k===38||k===40||k===65376){
        var fields=Array.from(box.querySelectorAll("input,button")),i=fields.indexOf(e.target);
        e.preventDefault();fields[Math.max(0,Math.min(fields.length-1,i+(k===38?-1:1)))].focus();
      }
    };
    function connect(provider,name){
      show(name,provider==="ha"?"Enter your Home Assistant HTTPS address and long-lived access token from your profile.":"Enter your private OAuth service address and its 43-character device key. Complete browser consent at /connect first.");
      box.querySelector("div").innerHTML='<input autocomplete="off" placeholder="https://"><input type="password" autocomplete="off">';
      var fields=box.querySelectorAll("input");
      fields[1].placeholder=provider==="ha"?"Long-lived access token":"Device key";
      button("Verify and restart Clean Home",async function(){
        if(this.disabled)return;
        this.disabled=true;
        var note=box.querySelector("[role=status]"),ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),16000);
        try{
          var cfg=directConfig(provider,fields[0].value.trim(),fields[1].value.trim()),ha=provider==="ha";
          note.textContent="Checking access…";
          var res=await fetch(cfg.origin+(ha?"/api/":"/v1/token"),{method:ha?"GET":"POST",signal:ctrl.signal,redirect:"error",cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",headers:{Authorization:"Bearer "+cfg.token,"Content-Type":"application/json"},body:ha?undefined:JSON.stringify({provider})});
          if(!res.ok)throw Error("Access denied. Check the address and credentials.");
          var data=await res.json();
          if(ha?!data.message:data.provider!==provider||!data.access_token)throw Error("Unexpected service response.");
          if(tokenDialog===box)await saveLocalAccount(cfg);
        }catch(e){note.textContent=e.name==="Error"?e.message:"Check the service, HTTPS certificate and secure storage.";this.disabled=false;}
        finally{clearTimeout(timer);}
      });
      fields[0].focus();
    }
    show("Smart home","Choose a connection. Changing accounts restarts Clean Home and cancels its sleep timer.");
    if(CONFIG.smartthings?.token)button("Open "+homeProvider(),()=>{close();openConfiguredHome();});
    button("SmartThings · Private OAuth",()=>connect("samsung","SmartThings"));
    button("Google Nest · Thermostats",()=>connect("nest","Google Nest"));
    button("Home Assistant · Existing hub",()=>connect("ha","Home Assistant"));
    if(!CONFIG.smartthings?.provider)button("SmartThings · Personal token",()=>{close();editTVToken();});
    if(localAccountEnabled())button("Forget TV connection",()=>{
      show("Restore Setup connection?","This removes the local device key. Revoke access separately with the provider.");
      button("Forget and restart",()=>saveLocalAccount(null).catch(()=>{box.querySelector("[role=status]").textContent="Unable to clear local access.";}));
      box.querySelector("button").focus();
    });
    box.querySelector("button").focus();
  }
