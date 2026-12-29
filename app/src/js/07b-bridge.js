  // Encrypted requests to the SmartThings bridge, an optional small program on a computer.
  function b64(b){return btoa(String.fromCharCode.apply(null,new Uint8Array(b)));}
  function bytes(s){
    var raw=atob(s),out=new Uint8Array(raw.length);
    for(var i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
    return out;
  }
  async function talk(payload,signal){
    if(CONFIG.smartthings&&CONFIG.smartthings.token)return stDirect(payload);
    var cfg=CONFIG.bridge;
    if(!cfg||!window.crypto||!crypto.subtle)throw Error();
    var key=await crypto.subtle.importKey("raw",bytes(cfg.key),"AES-GCM",false,["encrypt","decrypt"]);
    var iv=crypto.getRandomValues(new Uint8Array(12));payload.time=Date.now();
    var cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv:iv},key,new TextEncoder().encode(JSON.stringify(payload)));
    var packet=new Uint8Array(cipher.byteLength+12);packet.set(iv);packet.set(new Uint8Array(cipher),12);
    var response=await new Promise(function(resolve,reject){
      var xhr=new XMLHttpRequest();xhr.open("POST",cfg.url);xhr.timeout=payload.op==="content"?14500:32000;
      if(signal){
        if(signal.aborted){reject(Error());return;}
        signal.addEventListener("abort",function(){xhr.abort();reject(Error());},{once:true});
      }
      xhr.onload=function(){if(xhr.status===200)resolve(bytes(xhr.responseText));else reject(Error());};
      xhr.onerror=xhr.ontimeout=reject;xhr.send(b64(packet));
    });
    var raw=await crypto.subtle.decrypt({name:"AES-GCM",iv:response.slice(0,12)},key,response.slice(12));
    var data=JSON.parse(new TextDecoder().decode(raw));
    if(data.reply!==Array.from(iv,function(n){return ("0"+n.toString(16)).slice(-2);}).join(""))throw Error();
    return data;
  }
