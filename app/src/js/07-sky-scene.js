  function savePrefs(){try{localStorage.setItem("home-prefs-8",JSON.stringify(prefs));}catch(ignore){}}
  function safeText(t){var e=document.createElement("span");e.textContent=t;return e.innerHTML.replace(/"/g,"&quot;");}
  function sceneLabel(){return sceneName.split(" ").map(T).join(" · ");}
  var sky=document.getElementById("sky"),fx=document.getElementById("particles"),sceneName="",sceneKey="";
  // "Smooth" keeps Home still at rest, so the graphics chip is free for the remote. "Full" adds weather particles.
  function fullEffects(){return prefs.effects==="full";}
  function scenery(){
    var date=new Date(), now=date.getHours()*60+date.getMinutes();
    function minute(s,n){return s?Number(s.slice(11,13))*60+Number(s.slice(14,16)):n;}
    var rise=minute(latest&&latest.daily.sunrise[0],420),set=minute(latest&&latest.daily.sunset[0],1110);
    var phase=Math.abs(now-rise)<45?"Dawn":Math.abs(now-set)<50?"Sunset":now<rise||now>set?"Night":"Day";
    var c=latest?latest.current.weather_code:0;
    var effect=c>=95?"Storm":(c>=71&&c<=77)||(c>=85&&c<=86)?"Snow":c>=51?"Rain":c>=45?"Mist":c>=2?"Clouds":phase==="Night"?"Stars":"Clear";
    var mode=prefs.live===false?"Still":phase+" "+effect;
    var key=mode+fullEffects();
    if(sceneKey===key)return;
    sceneKey=key;sceneName=mode;sky.className=mode;fx.innerHTML="";
    document.getElementById("stage").setAttribute("data-light",prefs.live===false?"Still":phase);
    document.body.classList.toggle("fullEffects",fullEffects());
    if(prefs.live===false||!fullEffects())return;
    var amount={Storm:22,Rain:20,Snow:18,Stars:16,Clouds:3,Mist:4}[effect]||0;
    for(var i=0;i<amount;i++){
      var p=document.createElement("i");
      p.style.left=(Math.random()*110-5)+"%";
      p.style.top=(effect==="Stars"?Math.random()*38:effect==="Clouds"||effect==="Mist"?Math.random()*50:-6)+"%";
      p.style.animationDelay=-Math.random()*28+"s";
      p.style.animationDuration=((effect==="Rain"||effect==="Storm")?0.9+Math.random()*.55:effect==="Snow"?8+Math.random()*8:effect==="Stars"?3+Math.random()*6:32+Math.random()*36)+"s";
      fx.appendChild(p);
    }
  }
  onReady(function(){scenery();});
  document.addEventListener("visibilitychange",function(){if(!document.hidden)scenery();});
