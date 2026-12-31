  // A transfer is staged as immutable blobs. Only the final IndexedDB write
  // replaces the active album. No remote URLs are stored in the catalogue.
  var albumDB,albumReady,albumURLs=new Set();
  function albumTxn(change){
    return new Promise(function(resolve,reject){
      var tx=albumDB.transaction("album",change?"readwrite":"readonly"),store=tx.objectStore("album");
      var req=change?store.put(change,"active"):store.get("active");
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=()=>reject(Error("TV storage is full or unavailable."));
    });
  }
  function albumOpen(){
    return new Promise(function(resolve,reject){
      var req=indexedDB.open("clean-home-photos",1);
      req.onupgradeneeded=()=>req.result.createObjectStore("album");
      req.onerror=req.onblocked=()=>reject(Error("Photo storage unavailable."));
      req.onsuccess=function(){albumDB=req.result;resolve(albumTxn());};
    });
  }
  function installAlbum(album,importing){
    var current=WALLPAPERS[wallpaperIndex],previous=album.selected||current.id,oldURLs=albumURLs;
    var photos=album.pictures.map(function(p){
      return {id:p.id,name:p.name,sha256:p.sha256,file:URL.createObjectURL(p.blob),category:"My photos",still:true,personal:true};
    });
    albumURLs=new Set(photos.map(p=>p.file));
    stopWarm();finishFade();cancelPhoto();
    WALLPAPERS.splice(1,uploadedPhotos.length,...photos);uploadedPhotos=photos;
    for(var list of [wpSources,groupsWP]){
      var pos=list.indexOf("My photos");if(pos>=0)list.splice(pos,1);
      if(photos.length)list.splice(list===groupsWP?1:0,0,"My photos");
    }
    prefs.favoriteIds=prefs.favoriteIds.filter(id=>!id.startsWith("user-")||photos.some(p=>p.id===id));
    if(importing||prefs.albumTransfer!==album.transferId){
      if(photos.length){
        if(!prefs.wallSources.includes("My photos"))prefs.wallSources.push("My photos");
        if(photos.length>1&&(!prefs.albumTransfer||oldURLs.size<2))prefs.rotateWalls=true;
        previous=photos[0].id;
      }else prefs.wallSources=prefs.wallSources.filter(x=>x!=="My photos");
      prefs.albumTransfer=album.transferId;
    }
    prefs.photoSet=photos.map(p=>p.id).join(",");
    savePrefs();
    setWallpaper(Math.max(0,WALLPAPERS.findIndex(p=>p.id===previous)));
    planWP(true);
    oldURLs.forEach(url=>URL.revokeObjectURL(url));
  }
  function restoreAlbum(){
    var saved="";try{saved=localStorage.getItem("tv-wallpaper");}catch(e){}
    albumReady=albumOpen().then(function(album){
      if(album&&album.schema===1){
        if(saved&&saved.startsWith("user-")){var selected=album.pictures.find(p=>p.id===saved);if(selected)album={...album,selected:saved};}
        installAlbum(album,false);
      }
    }).catch(()=>{albumDB=null;});
  }
  function hexPhoto(data){return Array.from(new Uint8Array(data),x=>x.toString(16).padStart(2,"0")).join("");}
  async function checkJPEG(bytes){
    if(bytes[0]!==255||bytes[1]!==216)throw Error("Expected JPEG.");
    var blob=new Blob([bytes],{type:"image/jpeg"}),url=URL.createObjectURL(blob);
    try{
      var img=new Image();
      await new Promise((ok,no)=>{img.onload=ok;img.onerror=()=>no(Error("Invalid image."));img.src=url;});
      if(img.naturalWidth!==1920||img.naturalHeight!==1080)throw Error("Expected a 1920 × 1080 photo.");
      return blob;
    }finally{URL.revokeObjectURL(url);}
  }
  async function receiveAlbum(address,code,signal,status,expectedID){
    await albumReady;
    if(!albumDB||!window.crypto?.subtle)throw Error("Secure storage or encryption unavailable on this TV.");
    var parts=address.trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3}):([1-9]\d{0,4})$/);
    if(!parts||parts.slice(1,5).some(n=>+n>255||String(+n)!==n)||+parts[5]>65535||
       !(+parts[1]===10||+parts[1]===192&&+parts[2]===168||+parts[1]===172&&+parts[2]>=16&&+parts[2]<=31))throw Error("Enter the private IP and port from Setup.");
    code=code.toUpperCase().replace(/[\s-]/g,"");
    if(!/^[A-Z2-7]{26}$/.test(code))throw Error("Check the 26-character code.");
    var enc=new TextEncoder(),sub=crypto.subtle;
    var auth=await sub.importKey("raw",enc.encode(code),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
    var key=await sub.importKey("raw",await sub.digest("SHA-256",enc.encode("pictures:"+code)),"AES-GCM",false,["decrypt"]);
    async function request(path,id){
      if(signal.aborted)throw Error("Cancelled.");
      var method=id?"POST":"GET",tag=hexPhoto(await sub.sign("HMAC",auth,enc.encode(method+" "+path+(id?" "+id:""))));
      var ctrl=new AbortController(),abort=()=>ctrl.abort(),timeout=setTimeout(abort,25000);
      signal.addEventListener("abort",abort);
      try{
        var res=await fetch("http://"+address.trim()+path,{method,signal:ctrl.signal,credentials:"omit",redirect:"error",cache:"no-store",
          headers:{Authorization:"CleanHome "+tag},body:id?JSON.stringify({transferId:id}):undefined});
        if(!res.ok)throw Error("Check the code and start a fresh upload in Setup.");
        if(id)return;
        var limit=path==="/v1/manifest"?65536:3145728;
        if(+res.headers.get("content-length")>limit+28)throw Error("File too large.");
        var data=new Uint8Array(await res.arrayBuffer());
        if(data.length>limit+28)throw Error("File too large.");
        return new Uint8Array(await sub.decrypt({name:"AES-GCM",iv:data.slice(0,12),additionalData:enc.encode(path)},key,data.slice(12)));
      }finally{clearTimeout(timeout);signal.removeEventListener("abort",abort);}
    }
    status("Checking the album…");
    var manifest=JSON.parse(new TextDecoder().decode(await request("/v1/manifest")));
    if(expectedID&&manifest.transferId!==expectedID)throw Error("Setup changed the transfer.");
    if(manifest.schema!==1||!Array.isArray(manifest.pictures)||manifest.pictures.length>24||!/^[a-zA-Z0-9_-]{12,128}$/.test(manifest.transferId||""))throw Error("Invalid album manifest.");
    var old=await albumTxn(),seen=new Set(),pictures=[];
    for(var p of manifest.pictures){
      if(!p||typeof p.name!=="string"||p.name.length>256||!Number.isInteger(p.size)||p.size<1||p.size>3145728||!/^[0-9a-f]{64}$/.test(p.sha256)||p.id!=="user-"+p.sha256.slice(0,20)||seen.has(p.id))throw Error("Invalid photo entry.");
      seen.add(p.id);
      status("Checking photo "+seen.size+" of "+manifest.pictures.length);
      var blob=old?.pictures.find(x=>x.sha256===p.sha256)?.blob;
      if(!blob){
        var bytes=await request("/v1/images/"+p.id);
        if(bytes.length!==p.size||hexPhoto(await sub.digest("SHA-256",bytes))!==p.sha256)throw Error("Photo did not pass verification.");
        blob=await checkJPEG(bytes);
      }
      pictures.push({id:p.id,name:p.name,sha256:p.sha256,blob});
    }
    if(signal.aborted)throw Error("Cancelled.");
    var album={schema:1,transferId:manifest.transferId,pictures};
    await albumTxn(album);installAlbum(album,true);
    try{await request("/v1/ack",album.transferId);}
    catch(e){throw Error("Saved on TV. Setup missed the receipt. Retry to synchronize.");}
  }
  function importDialog(){
    if(tokenDialog)return;
    var box=tokenDialog=document.createElement("div"),controller;
    box.id="tokenEditor";
    box.innerHTML='<form><h2>Import backgrounds</h2><p>In Setup, choose Backgrounds → Apply backgrounds. Enter the address and code shown on your computer.</p><input placeholder="PC address and port" autocomplete="off"><input type="password" placeholder="Transfer code" autocomplete="off"><p role="status"></p><button>Import</button><button type="button">Cancel</button></form>';
    document.body.appendChild(box);
    var fields=box.querySelectorAll("input,button"),note=box.querySelector("[role=status]");
    function close(){if(controller)controller.abort();box.remove();tokenDialog=null;}
    fields[3].onclick=close;
    box.onkeydown=function(e){
      if(e.keyCode===10072||e.key==="Home"||e.key==="XF86Home")return;
      e.stopPropagation();
      var i=Array.from(fields).indexOf(e.target),k=e.keyCode;
      if(k===27||k===10009){e.preventDefault();close();return;}
      if(k===38||k===40||k===65376||i>=2&&(k===37||k===39)){
        e.preventDefault();fields[Math.max(0,Math.min(3,i+(k===38||k===37?-1:1)))].focus();
      }
    };
    box.querySelector("form").onsubmit=async function(e){
      e.preventDefault();if(controller)return;
      if(!fields[1].value){fields[1].focus();return;}
      fields[2].disabled=true;controller=new AbortController();
      try{
        await receiveAlbum(fields[0].value,fields[1].value,controller.signal,t=>note.textContent=t);
        close();notice="Backgrounds saved on this TV.";renderControls();
      }catch(err){note.textContent=err.message||"Transfer failed. Try again.";fields[2].disabled=false;controller=null;}
    };
    fields[0].focus();
  }
