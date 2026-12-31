  // Setup installs a different random inbox key on each TV. A fresh request
  // nonce binds the encrypted answer to this poll, even across restarts.
  var inboxTimer,inboxBusy=false,inboxChecks=0,phoneActive=false,phoneSaved=null;
  async function checkPhotoInbox(inbox){
    if(!/^([0-9]{1,3}\.){3}[0-9]{1,3}:48627$/.test(inbox.address)||!/^[a-f0-9]{64}$/.test(inbox.key))return;
    if(!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(inbox.address)||inbox.address.split(":")[0].split(".").some(n=>+n>255||String(+n)!==n))return;
    var path="/v1/ready/"+hexPhoto(crypto.getRandomValues(new Uint8Array(16)));
    var enc=new TextEncoder(),sub=crypto.subtle;
    var auth=await sub.importKey("raw",enc.encode(inbox.key),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
    var tag=hexPhoto(await sub.sign("HMAC",auth,enc.encode("GET "+path)));
    var ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),2400);
    try{
      var res=await fetch("http://"+inbox.address+path,{signal:ctrl.signal,credentials:"omit",redirect:"error",cache:"no-store",headers:{Authorization:"CleanHome "+tag}});
      if(res.status!==200||+res.headers.get("content-length")>4096)return;
      var bytes=new Uint8Array(await res.arrayBuffer());
      if(bytes.length>4096||bytes.length<28)return;
      var key=await sub.importKey("raw",await sub.digest("SHA-256",enc.encode("pictures:"+inbox.key)),"AES-GCM",false,["decrypt"]);
      var ready=JSON.parse(new TextDecoder().decode(await sub.decrypt({name:"AES-GCM",iv:bytes.slice(0,12),additionalData:enc.encode(path)},key,bytes.slice(12))));
      if(/^[A-Z2-7]{26}$/.test(ready.code)&&/^[a-zA-Z0-9_-]{12,128}$/.test(ready.transferId))return ready;
    }finally{clearTimeout(timeout);}
  }
  function wakePhotoInbox(){
    if(!CONFIG.photoInbox||!window.crypto?.subtle||!window.indexedDB)return;
    inboxChecks=3;
    clearTimeout(inboxTimer);inboxTimer=setTimeout(pollPhotoInbox,450);
  }
  async function pollPhotoInbox(){
    if(inboxBusy||document.hidden)return;
    inboxBusy=true;
    try{
      if(!tokenDialog||phoneActive){
        var ready=await checkPhotoInbox(CONFIG.photoInbox);
        if(ready&&(!tokenDialog||phoneActive)&&!document.hidden){
          toast("Receiving backgrounds…");
          try{
            await receiveAlbum(CONFIG.photoInbox.address,ready.code,new AbortController().signal,()=>{},ready.transferId);
            toast("Backgrounds saved on this TV.");if(phoneSaved)phoneSaved();
          }catch(e){toast("Background transfer failed. Retry in Setup.");}
        }
      }
    }catch(e){}finally{
      inboxBusy=false;clearTimeout(inboxTimer);
      if(!document.hidden)inboxTimer=setTimeout(pollPhotoInbox,phoneActive||inboxChecks-- > 0?1800:14000);
    }
  }
  onLater(function(){
    if(!CONFIG.photoInbox)return;
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)wakePhotoInbox();});
    window.addEventListener("appcontrol",wakePhotoInbox);wakePhotoInbox();
  });
  async function phoneCommand(inbox,path){
    var enc=new TextEncoder(),sub=crypto.subtle;
    var auth=await sub.importKey("raw",enc.encode(inbox.key),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
    var tag=hexPhoto(await sub.sign("HMAC",auth,enc.encode("POST "+path)));
    var ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),4500);
    try{
      var res=await fetch("http://"+inbox.address.replace(/48627$/,"48628")+path,{method:"POST",signal:ctrl.signal,credentials:"omit",redirect:"error",cache:"no-store",headers:{Authorization:"CleanHome "+tag}});
      if(!res.ok)throw Error("Setup is not ready.");
    }finally{clearTimeout(timeout);}
  }
  async function phoneUpload(){
    if(tokenDialog)return;
    var box=tokenDialog=document.createElement("div"),inbox=CONFIG.photoInbox,session="",timer,opened=false;
    box.id="tokenEditor";
    box.innerHTML='<form style="width:39vw;text-align:center;padding:2vw 3vw;background:linear-gradient(140deg,#253b53f5,#101e35f5)"><h2 style="margin:0">Upload from phone</h2><p></p><div></div><button type="button">Close</button></form>';
    var msg=box.querySelector("p"),qr=box.querySelector("div"),close=box.querySelector("button");
    function revoke(){if(opened){opened=false;phoneCommand(inbox,"/close/"+session).catch(()=>{});}}
    close.onclick=function(){
      clearTimeout(timer);revoke();box.remove();tokenDialog=null;phoneActive=false;phoneSaved=null;
    };
    box.onkeydown=function(e){
      if(e.keyCode===10072||e.key==="Home"||e.key==="XF86Home")return;
      e.stopPropagation();if([27,10009,13].includes(e.keyCode)){e.preventDefault();close.click();}
    };
    document.body.appendChild(box);close.focus();
    if(!inbox){msg.textContent="Update this TV once with the latest Clean Home Setup to enable uploads.";return;}
    msg.textContent="Connecting to Clean Home Setup…";
    try{
      session=btoa(String.fromCharCode.apply(null,crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=/g,"");
      await phoneCommand(inbox,"/open/"+session);opened=true;
      if(box!==tokenDialog){revoke();return;}
      var canvas=qrCode("http://"+inbox.address.replace(/48627$/,"48628")+"/#"+session);
      canvas.style.cssText="width:20vw;height:20vw;display:block;margin:auto;border-radius:1vw";
      qr.appendChild(canvas);
      msg.textContent="Scan on your home Wi-Fi. Leave Setup open. This code expires in five minutes.";
      phoneActive=true;wakePhotoInbox();
      function finish(text){clearTimeout(timer);qr.textContent="";msg.textContent=text;phoneActive=false;phoneSaved=null;}
      phoneSaved=()=>{opened=false;finish("Your photos are saved on this TV.");};
      timer=setTimeout(()=>{revoke();finish("Code expired. Close and reopen for a new code.");},300000);
    }catch(e){revoke();if(box===tokenDialog)msg.textContent="Open Clean Home Setup on your computer, connect to the same network and try again.";}
  }
