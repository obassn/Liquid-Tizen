  function unit(q){return q.currency==="USD"?"$":q.currency==="EUR"?"€":q.currency+" ";}
  function paintWidget(){
    var k=chosen[wi],q=quotes[k],t=Date.now(),out='';
    if(!k)return;
    if(marketNames[k]){
      quote(k);loadDay(k);out=stockWidget(k,q,dayQuotes[k],t);
    }else if(k==="clock"){
      out='<div class="wTitle">World clocks</div><div class="timeRow">'+[cities[1],cities[2],cities[3]].map(c=>'<div><strong>'+clockLabel(c[1],t)+'</strong><small>'+c[0]+'</small></div>').join("")+'</div>';
    }else if(k==="hours"){
      var h=latest?.hourly,i=h?h.time.findIndex(v=>v>=latest.current.time):-1;
      out='<div class="wTitle">Next hours <small>'+safeText(prefs.city)+'</small></div>';
      out+=i<0?'<div class="wSub">OK for forecast</div>':'<div class="timeRow forecastRow">'+h.time.slice(i,i+5).map((v,n)=>'<div><small>'+v.slice(11,16)+'</small>'+symbol(h.weather_code[i+n],h.is_day[i+n])+'<b>'+Math.round(prefs.f?h.temperature_2m[i+n]*1.8+32:h.temperature_2m[i+n])+'°</b></div>').join("")+'</div>';
    }else out='<div class="wTitle">Timer</div><div class="priceLine"><strong>'+duration()+'</strong></div><div class="wSub">'+(until?"Running":remaining===0?"Time’s up":"OK for controls")+'</div>';
    if(widget._lastBody!==out){widget.querySelector(".wBody").innerHTML=out;widget._lastBody=out;}
    var dotKey=wi+":"+chosen.join(",");
    if(widget._dotKey===dotKey)return;
    widget._dotKey=dotKey;
    var offset=Math.max(0,Math.min(wi-6,chosen.length-14));
    widget.querySelector(".wDots").innerHTML=chosen.map((x,i)=>'<button data-wid="'+i+'" title="'+widgetNames[x]+'" class="'+(wi===i?'on':'')+'"></button>').slice(offset,offset+14).join("");
  }
  document.addEventListener("visibilitychange",function(){
    if(!document.hidden&&marketNames[chosen[wi]])paintWidget();
  });
  function roll(d){wi=(wi+d+chosen.length)%chosen.length;paintWidget();}
  function openWidget(edit){
    if(edit){mode="edit";draft=chosen.slice();selected=0;}
    else{
      var k=chosen[wi];
      if(k==="hours"){forecast(true);if(latest?.hourly)weatherKey(13);return;}
      mode=marketNames[k]?"stock":k;span=1;clockOffset=0;
      if(mode==="stock"){stockFocus=false;storyCursor=0;loadStockNews(k);barIndex=-1;sessionFilter=0;quote(k,quotes[k]?.error);loadDay(k,dayQuotes[k]?.error);}
    }
    widgetPage.hidden=false;paintWidgetPage();
  }
  function closeWidget(){if(mode==="cinema")cancelCinema();editWidgetFocus=false;stopStockStory();mode="";widgetPage.hidden=true;widgetPage.innerHTML="";paintWidget();paintFocus();}
  function paintWidgetPage(){
    if(mode==="search"){searchPage();return;}
    if(mode==="picker"){drawPicker();return;}
    var k=chosen[wi],q=quotes[k],content="",hint="",title=mode==="edit"?"Edit widgets":widgetNames[k];
    if(mode==="edit"){
      content='<button data-find class="findStock '+(selected===-1?'active':'')+'">＋ Find a stock</button><div class="widgetChoices">'+widgetKeys.concat("save").map(function(id,i){
        return '<button data-choice="'+i+'" class="'+(selected===i?'active ':'')+(draft.includes(id)?'added':'')+'">'+(id==="save"?"Save changes":widgetNames[id])+'<small>'+(id==="save"?draft.length:marketNames[id]?id.replace("^",""):"Tools")+'</small></button>';
      }).join("")+'</div>';hint=draft.length?"↑   Find a stock     OK   Toggle     Save changes to apply     Back   Cancel":"Select at least one widget";
    }else if(mode==="stock"){
      title=safeText(marketNames[k])+' <span>'+k+'</span>';

      var chartBody=stockView(k),current=widgetPage.querySelector(".marketMain");
      if(current){
        current.innerHTML=chartBody;
        widgetPage.querySelector("footer").textContent=stockFocus?"↑ ↓   Headlines     OK   Open story     ←   Chart":stockHelp();
        return;
      }
      hint=stockHelp();
      content='<div class="marketSplit"><section class="marketMain">'+chartBody+'</section><aside class="marketNews">'+headlinesRail(k)+'</aside></div>';
    }else if(mode==="clock"){
      var time=Date.now()+clockOffset*3600000;
      content='<p>'+(clockOffset? (clockOffset>0?"+":"")+clockOffset+" h":"Local times now")+'</p><div class="cities">'+cities.map(c=>'<div>'+c[0]+'<strong>'+clockLabel(c[1],time)+'</strong><small>'+new Date(time).toLocaleDateString(LOCALE,{weekday:"long",month:"short",day:"numeric",timeZone:c[1]})+'</small></div>').join("")+'</div>';hint="← →   Compare hours     OK   Now";
    }else if(mode==="timer"){
      content='<strong class="bigTime">'+duration()+'</strong><div class="timerButtons">'+["− 1 min",until?"Pause":remaining&&remaining<minutes*60?"Resume":"Start","+ 1 min","Reset"].map((x,i)=>'<button data-timer="'+i+'" class="'+(timerFocus===i?"active":"")+'">'+x+'</button>').join("")+'</div>';hint="← →   Choose     OK   Confirm";
    }
    widgetPage.innerHTML='<header><button data-close>←</button><h1>'+title+'</h1></header>'+content+'<footer>'+hint+(mode!=="edit"&&mode!=="stock"?"     Back   Home":"")+'</footer>';
    if(mode==="stock"&&stockFocus)focusHeadline(storyCursor);
  }
