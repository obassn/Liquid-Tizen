  var selectedDay=0,hourPage=-1;
  function weatherKey(k){
    if(k===10009||k===38){
      if(hourPage>=0){hourPage=-1;weatherPaint(lastStatus);}else forecast(false);
      return;
    }
    if(!latest){if(k===13)loadWeather();return;}
    if(hourPage<0){
      if(k===37||k===39){
        selectedDay=Math.max(0,Math.min(latest.daily.time.length-1,selectedDay+(k===39?1:-1)));
        panel.querySelector(".picked")?.classList.remove("picked");
        panel.querySelector('[data-day="'+selectedDay+'"]')?.classList.add("picked");
        panel.querySelector(".sunTimes").innerHTML=sunTimes(latest.daily);
        return;
      }
      if(k===13||k===40){
        if(!latest.hourly){loadWeather();return;}
        hourPage=selectedDay===0?Math.floor(Number(latest.current.time.slice(11,13))/6):0;
      }
    }else if(k===37||k===39)hourPage=Math.max(0,hourPage+(k===39?1:-1));
    else if(k===13)hourPage=-1;
    weatherPaint(lastStatus);
  }
  function showHours(d,deg){
    var h=latest.hourly,day=d.time[selectedDay],indices=[];
    h.time.forEach(function(value,i){if(value.slice(0,10)===day)indices.push(i);});
    var pages=Math.ceil(indices.length/6);
    hourPage=Math.max(0,Math.min(hourPage,pages-1));
    var date=new Date(day+"T12:00:00").toLocaleDateString(LOCALE,{weekday:"long",month:"long",day:"numeric"});
    var out=weatherHeader(true)+'<h1 class="hourDate">'+date+'</h1><p>High '+deg(d.temperature_2m_max[selectedDay])+'　·　Low '+deg(d.temperature_2m_min[selectedDay])+'　　 Sunrise　'+d.sunrise[selectedDay].slice(11,16)+'　　 Sunset　'+d.sunset[selectedDay].slice(11,16)+'</p><article class="hours">';
    indices.slice(hourPage*6,hourPage*6+6).forEach(function(i){
      var here=h.time[i].slice(0,13)===latest.current.time.slice(0,13);
      out+='<div class="'+(here?"picked":"")+'"><b>'+h.time[i].slice(11,16)+'</b>'+symbol(h.weather_code[i],h.is_day[i])+'<p>'+describe(h.weather_code[i],h.is_day[i])+'</p><strong>'+deg(h.temperature_2m[i])+'</strong><aside>'+(h.precipitation_probability[i]==null?"–":h.precipitation_probability[i]+"%")+' precip.</aside><p>Wind '+Math.round(h.wind_speed_10m[i])+' km/h</p></div>';
    });
    panel.innerHTML=out+'</article><p class="pager"><button data-hour="37">‹</button>'+(hourPage+1)+' / '+pages+'<button data-hour="39">›</button></p><footer><span>Open-Meteo &nbsp; · &nbsp; '+(lastStatus||"Local time")+'</span><span>← → &nbsp; More hours &nbsp; &nbsp; Back &nbsp; Week</span></footer>';
  }

  function forecast(open){
    weatherOpen=open;selectedDay=0;hourPage=-1;if(open)weatherPaint(lastStatus);
    panel.hidden=!open;
    if(open && !busy && Date.now()-weatherTime>900000)loadWeather();
  }
  var skyState="",skyTimer=0;
  function paintSky(code,day){
    var kind=code>=95?"storm":(code>=71&&code<=77)||code===85||code===86?"snow":code>=51?"rain":code>=45?"fog":code===3?"cloudy":code>0?"partly":"clear";
    var key=kind+(day?"Day":"Night");
    if(key===skyState)return;
    skyState=key;panel.dataset.sky=kind;
    var c=document.createElement("canvas"),w=c.width=768,h=c.height=432,g=c.getContext("2d");
    var fair=kind==="clear"||kind==="partly",storm=kind==="storm";
    var palette=!day?["#07132f","#284669","#786781"]:fair?["#0156b7","#41a7ef","#bbecff"]:storm?["#131d35","#465376","#a9b0c5"]:kind==="snow"?["#455f85","#92adc7","#dee9ff"]:["#304c6c","#7996b1","#cad9df"];
    var grad=g.createLinearGradient(0,0,0,h);
    palette.forEach((v,i)=>grad.addColorStop(i/2,v));g.fillStyle=grad;g.fillRect(0,0,w,h);
    var seed=249,rand=function(){seed=seed*16807%2147483647;return seed/2147483647;};
    if(fair){
      if(!day)for(var j=0;j<175;j++){g.fillStyle="rgba(255,255,255,"+rand()+")";g.fillRect(rand()*w,rand()*h*.62,1,1);}
      var x=416,y=71,r=day?30:19;
      var glow=g.createRadialGradient(x,y,0,x,y,day?228:110);
      glow.addColorStop(0,"#fffefa");glow.addColorStop(.15,day?"#fff1c8cc":"#cfedff94");glow.addColorStop(.45,day?"#fff5b74d":"#ceedff22");glow.addColorStop(1,"#fffadc00");
      g.fillStyle=glow;g.fillRect(0,0,w,h);
      g.fillStyle=day?"#fffef1":"#effaff";g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
    }
    if(kind!=="clear"){
      // The clouds are soft, so half resolution looks the same at a quarter of the work.
      var full=[w,h];w/=2;h/=2;
      var mask=new Float32Array(w*h);
      for(var size=64,amp=1;size>=1;size/=2,amp*=.57){
        var stride=Math.ceil((w+h*.32)/size)+2,field=Float32Array.from({length:stride*(Math.ceil(h/size)+2)},rand);
        for(var py=0;py<h;py++){
          var v=py/size,iy=Math.floor(v),b=v-iy;b=b*b*(3-2*b);
          for(var px=0;px<w;px++){
            var u=(px+py*.32)/size,ix=Math.floor(u),a=u-ix;a=a*a*(3-2*a);
            var n=iy*stride+ix;
            mask[py*w+px]+=amp*((field[n]*(1-a)+field[n+1]*a)*(1-b)+(field[n+stride]*(1-a)+field[n+stride+1]*a)*b-.5);
          }
        }
      }
      var cloud=g.createImageData(w,h),p=cloud.data;
      for(var i=0;i<mask.length;i++){
        var t=i/(w*h),m=mask[i],density=fair?(m+.55*t-.22)*4:.72+m;
        var light=(day?1:.45)*(storm?85:fair?240:kind==="fog"?210:155);
        var tone=light+(fair?20:64)*m+(fair?0:60)*t+130*(m-(mask[i-2*w]||m));
        p[i*4]=tone;p[i*4+1]=tone+10;p[i*4+2]=tone+22;p[i*4+3]=255*density;
      }
      var layer=document.createElement("canvas");layer.width=w;layer.height=h;layer.getContext("2d").putImageData(cloud,0,0);g.drawImage(layer,0,0,full[0],full[1]);
    }
    panel.style.setProperty("--sky",'url("'+c.toDataURL('image/jpeg',.92)+'")');
    if(kind==="rain"||storm||kind==="snow"){
      c.width=c.height=320;g.fillStyle="#ffffffaa";g.strokeStyle="#dfedff88";
      for(var f=0;f<105;f++){
        var xx=rand()*320,yy=rand()*320;
        g.beginPath();
        if(kind==="snow"){g.arc(xx,yy,rand()*2.6+.7,0,Math.PI*2);g.fill();}
        else{var len=rand()*23+10;g.lineWidth=.6+rand();g.moveTo(xx,yy);g.lineTo(xx-len*.25,yy+len);g.stroke();}
      }
      panel.style.setProperty("--fall",'url("'+c.toDataURL()+'")');
    }
  }

  function weatherPaint(status){
    if(chosen[wi]==="hours")paintWidget();scenery();lastStatus=status;el.weather.hidden=!prefs.show;
    if(!latest){
      el.weather.textContent=status;
      if(status==="Refreshing…"){
        el.weather.innerHTML='<div class="skelWeather">'+skeleton("skelLine")+skeleton("skelShort")+'</div>';
        panel.innerHTML=weatherHeader(false)+'<section class="wxHero skel"></section><div class="weekTitle"><h2>7-day forecast</h2></div><article>'+skeleton("skelDay",7)+'</article>';
      }else panel.innerHTML="<h1>"+safeText(prefs.city)+"</h1><p>"+status+"</p><footer>OK &nbsp; Refresh &nbsp; · &nbsp; Back &nbsp; Home</footer>";
      return;
    }
    var c=latest.current,d=latest.daily;
    function deg(n){return n==null?"–":Math.round(prefs.f?n*1.8+32:n)+"°";}
    var now=describe(c.weather_code,c.is_day), icon=symbol(c.weather_code,c.is_day);
    el.weather.innerHTML=icon+'<div><b>'+deg(c.temperature_2m)+(prefs.f?'F':'C')+' &nbsp; '+now+'</b><small>'+(safeText(status)||'High '+deg(d.temperature_2m_max[0])+' &nbsp; Low '+deg(d.temperature_2m_min[0]))+'</small></div>';
    if(!weatherOpen){
      clearTimeout(skyTimer);
      skyTimer=setTimeout(function(){if(!document.hidden)paintSky(c.weather_code,c.is_day);},2500);
      return;
    }
    paintSky(c.weather_code,c.is_day);
    if(hourPage>=0&&latest.hourly){showHours(d,deg);return;}
    weekView(c,d,now,icon,deg,status);
  }
  function weatherHeader(hourly){
    return '<header><button data-wxback aria-label="Back">←</button><h1>'+safeText(prefs.city)+'</h1><span>'+ (hourly?"Hourly forecast":"Weather")+'</span><small>'+safeText(prefs.region)+'</small></header>';
  }
  function sunTimes(d){
    var day=new Date(d.time[selectedDay]+"T12:00:00").toLocaleDateString(LOCALE,{weekday:"long",day:"numeric",month:"short"});
    return '<b>'+day+'</b><span>Sunrise　'+d.sunrise[selectedDay].slice(11,16)+'</span><span>Sunset　'+d.sunset[selectedDay].slice(11,16)+'</span>';
  }
  function weekView(c,d,now,icon,deg,status){
    var low=Math.min(...d.temperature_2m_min),high=Math.max(...d.temperature_2m_max);
    var html=weatherHeader(false)+'<section class="wxHero '+(c.is_day?'sunlit':'moonlit')+'">'+
      '<div class="wxNow">'+icon+'<div><strong>'+deg(c.temperature_2m)+(prefs.f?'F':'C')+'</strong><p>'+now+'</p></div></div>'+
      '<div class="wxStats"><span>Feels like<b>'+deg(c.apparent_temperature)+'</b></span><span>Wind<b>'+Math.round(c.wind_speed_10m)+' km/h</b></span><span>Humidity<b>'+Math.round(c.relative_humidity_2m)+'%</b></span></div></section>'+
      '<div class="weekTitle"><h2>7-day forecast</h2><div class="sunTimes">'+sunTimes(d)+'</div></div><article>';
    d.time.forEach(function(day,i){
      var date=new Date(day+"T12:00:00"),a=d.temperature_2m_min[i],b=d.temperature_2m_max[i];
      var start=100*(a-low)/(high-low||1),width=100*(b-a)/(high-low||1);
      html+='<div data-day="'+i+'" class="'+(i===selectedDay?'picked':'')+'"><b>'+(i?date.toLocaleDateString(LOCALE,{weekday:"short",day:"numeric"}):"Today")+'</b>'+symbol(d.weather_code[i],true)+'<p>'+describe(d.weather_code[i],true)+'</p><strong><em>'+deg(a)+'</em><i><u style="left:'+start+'%;width:'+width+'%"></u></i>'+deg(b)+'</strong><aside>'+(d.precipitation_probability_max[i]==null?"–":Math.round(d.precipitation_probability_max[i])+"%")+' precip.</aside></div>';
    });
    panel.innerHTML=html+'</article><footer><span>Open-Meteo　·　'+(status?status+" · ":"")+c.time.slice(11,16)+'</span><span>← →　Day　　 OK　Hourly　　 Back　Home</span></footer>';
  }
  panel.addEventListener("click",function(e){
    if(e.target.closest("[data-wxback]"))return weatherKey(10009);
    var day=e.target.closest("[data-day]");
    if(day){selectedDay=Number(day.dataset.day);weatherKey(13);}
    var arrow=e.target.closest("[data-hour]");
    if(arrow)weatherKey(+arrow.dataset.hour);
  });
  function weatherSlot(){return "wx "+prefs.lat+" "+prefs.lon+" "+prefs.weatherModel;}
  var weatherTimer,weatherAttempt=0;
  function scheduleWeather(){
    clearTimeout(weatherTimer);
    if(document.hidden)return;
    var now=Date.now(),delay=Math.max(weatherTime+900000,weatherAttempt+60000)-now;
    if(delay<=0&&!busy){
      loadWeather(false,true);
      delay=(weatherTime||weatherAttempt)+900000-now;
    }
    weatherTimer=setTimeout(scheduleWeather,Math.min(900000,Math.max(60000,delay)));
  }
  function loadWeather(plain,automatic){
    if(busy)return;
    if(prefs.lat==null){weatherPaint("Choose a location in Settings.");return;}
    var generation=++wxGen;busy=true;weatherAttempt=Date.now();
    if(!latest){
      weatherTime=0;
      try{
        var saved=JSON.parse(localStorage.getItem(weatherSlot()));
        if(saved&&saved.t<=weatherAttempt&&weatherAttempt-saved.t<10800000&&saved.data.current.time.slice(0,10)===new Date().toLocaleDateString("sv-SE")){
          latest=saved.data;weatherTime=saved.t;
        }
      }catch(e){}
      if(automatic&&latest&&weatherAttempt-weatherTime<900000){busy=false;weatherPaint("");return;}
    }
    weatherPaint("Refreshing…");
    var req=new XMLHttpRequest();
    function fail(){if(generation!==wxGen)return;
      busy=false;
      if(latest && (latest.current.time.slice(0,10)!==new Date().toLocaleDateString("sv-SE") || (weatherTime && Date.now()-weatherTime>=10800000)))latest=null;
      weatherPaint(latest?"Offline · saved":"Weather unavailable");
    }
    req.onerror=req.ontimeout=fail;
    req.onload=function(){if(generation!==wxGen)return;
      try{
        var data=JSON.parse(req.responseText);
        if(req.status!==200 || !data.current || data.current.temperature_2m==null || data.daily.time.length!==7||data.daily.temperature_2m_max.some(function(n){return n==null;}))throw Error();
        latest=data; weatherPaint(""); busy=false; weatherTime=Date.now();
        try{localStorage.setItem(weatherSlot(),JSON.stringify({data:data,t:weatherTime}));}catch(e){}
      }catch(e){
        // Not every service covers every place. The automatic choice does.
        if(prefs.weatherModel&&plain!==true){busy=false;loadWeather(true);return;}
        fail();
      }
    };
    try{req.onloadend=function(){if(state.controlsOpen)renderControls();};req.open("GET",urlWeather.replace("{lat}",prefs.lat).replace("{lon}",prefs.lon)+(prefs.weatherModel&&plain!==true?"&models="+prefs.weatherModel:""));req.timeout=12000;req.send();}catch(e){fail();}
  }
  document.addEventListener("visibilitychange",scheduleWeather);
