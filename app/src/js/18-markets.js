  function clockLabel(zone,time){return new Date(time).toLocaleTimeString("en-GB",{timeZone:zone||undefined,hour:"2-digit",minute:"2-digit"});}
  function duration(){return two(Math.floor(remaining/60))+":"+two(remaining%60);}
  var stockFeeds=new Map(),storyCursor=0,storyTimer,storyFetch;
  function stockList(k){return stockFeeds.get(k)?.items||[];}
  function stockLabel(k){
    var feed=stockFeeds.get(k);
    return stockList(k)[0]?.title||(feed?.error?"News unavailable · Select to retry":feed?.loading?"Loading headlines…":"No recent headlines");
  }
  async function loadStockNews(k,force){
    var older=stockFeeds.get(k);
    if(older?.loading||(!force&&older&&Date.now()-older.at<300000))return;
    if(stockFeeds.size>=15&&!older)stockFeeds.delete(stockFeeds.keys().next().value);
    var feed={loading:true,items:older?.items||[],at:Date.now()};
    stockFeeds.set(k,feed);
    try{
      var data=await readStockNews(k),doc=new DOMParser().parseFromString(data.rss,"application/xml");
      var rows=new Map();
      function key(t){return t.toLowerCase().replace(/[^a-z0-9]/g,"");}
      for(var n of data.headlines)rows.set(key(n.title),{...n});
      for(var it of doc.querySelectorAll("item")){
        var title=it.querySelector("title")?.textContent.trim(),time=Date.parse(it.querySelector("pubDate")?.textContent);
        if(!title||!Number.isFinite(time))continue;
        var tmp=document.createElement("template");tmp.innerHTML=it.querySelector("description")?.textContent||"";
        var a=rows.get(key(title))||{title,time,url:it.querySelector("link")?.textContent.trim()};
        a.summary=tmp.content.textContent.trim();rows.set(key(title),a);
      }
      // Prefer direct mentions over a passing reference in a market roundup.
      var terms=[k.replace(/^\^/,"").split(".")[0],marketNames[k].split(/[,.(]/)[0].trim()].map(v=>v.toLowerCase()).filter(v=>v.length>1);
      function relevance(a){
        var title=" "+a.title.toLowerCase().replace(/[^a-z0-9]+/g," ")+" ";
        return Number(terms.some(t=>title.includes(" "+t.replace(/[^a-z0-9]+/g," ")+" ")));
      }
      feed.items=[...rows.values()].filter(a=>a.time&&a.title)
        .sort((a,b)=>relevance(b)-relevance(a)||b.time-a.time).slice(0,20);
    }catch(e){feed.error=true;}
    feed.loading=false;
    if(chosen[wi]!==k)return;
    if(mode==="stockNews"){drawStockNews();}
    else if(mode==="stock"){
      var rail=widgetPage.querySelector(".marketNews");
      if(rail){rail.innerHTML=headlinesRail(k);if(stockFocus)focusHeadline(storyCursor);}
    }
  }
  function stopStockStory(){clearTimeout(storyTimer);storyFetch?.abort();storyFetch=null;}
  function drawStockNews(){
    stopStockStory();
    var k=chosen[wi],items=stockList(k);
    storyCursor=Math.min(storyCursor,Math.max(0,items.length-1));
    var a=items[storyCursor];
    widgetPage.innerHTML='<header><button data-close>←</button><h1>'+safeText(k)+' news</h1><small>'+ (storyCursor+1)+' / '+items.length+'</small></header><section class="stockText stockReader"></section><footer>↑ ↓   Scroll     OK   Page down     ← →   Story     Back   Chart</footer>';
    if(!a)return;
    var box=widgetPage.querySelector(".stockText");
    function paint(){
      if(!box.isConnected)return;
      box.innerHTML='<h2>'+safeText(a.title)+'</h2>'+(a.blocks?a.blocks.map(b=>'<p>'+safeText(b.text)+'</p>').join(""):(a.summary?'<p>'+safeText(a.summary)+'</p>':'')+(a.pending?skeleton("skelText",7):'<small>'+(a.summary?'Summary only':'Article text unavailable')+'</small>'));
    }
    a.pending=!a.blocks&&a.url?.startsWith("https://finance.yahoo.com/");
    paint();
    if(a.pending)storyTimer=setTimeout(async function(){
      var controller=storyFetch=new AbortController();
      try{
        var html=await readArticle(a.url);
        if(!box.isConnected||controller.signal.aborted)return;
        a.blocks=parseArticle(html.body,{key:"stock"}).blocks;
      }catch(e){}
      if(!box.isConnected)return;
      a.pending=false;paint();
    },80);
  }
  var stockFocus=false;
  function headlinesRail(k){
    var rows=stockList(k);
    return '<div class="railHead"><strong>Latest news</strong><span>'+(rows.length||"")+'</span></div><div class="headlinesList">'+
      (rows.length?rows.map((n,i)=>'<button data-read-stock="'+i+'" class="'+(stockFocus&&i===storyCursor?'active':'')+'"><small>'+new Date(n.time).toLocaleString(LOCALE,{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})+' &nbsp; · &nbsp; '+(n.url?.startsWith("https://finance.yahoo.com/")?"Article":"Summary")+'</small><span>'+safeText(n.title)+'</span></button>').join(""):'<button data-read-stock="0">'+safeText(stockLabel(k))+'</button>')+'</div>';
  }
  function focusHeadline(index){
    stockFocus=index>=0;
    storyCursor=Math.max(0,Math.min(index,stockList(chosen[wi]).length-1));
    var active=widgetPage.querySelector(".headlinesList .active");
    if(active)active.classList.remove("active");
    var node=widgetPage.querySelector('[data-read-stock="'+storyCursor+'"]');
    if(stockFocus&&node){node.classList.add("active");node.scrollIntoView({block:"nearest"});}
    widgetPage.querySelector("footer").textContent=stockFocus?"↑ ↓   Headlines     OK   Open story     ←   Chart":stockHelp();
  }
  function stockHelp(){return barIndex<0?"← →   Interval     ↓   Session     ↑   News     OK   Inspect     Prices may be delayed":"← →   Inspect prices     OK   Done     Change from first open";}
  function openStockNews(index){
    var k=chosen[wi];
    if(!stockList(k).length){loadStockNews(k,true);return;}
    storyCursor=index;mode="stockNews";drawStockNews();
  }
  function stockNewsKey(key){
    var box=widgetPage.querySelector(".stockText"),list=stockList(chosen[wi]);
    if(key===10009){stopStockStory();mode="stock";stockFocus=true;paintWidgetPage();return;}
    if(key===37||key===39){
      var next=Math.max(0,Math.min(list.length-1,storyCursor+(key===39?1:-1)));
      if(next!==storyCursor){storyCursor=next;drawStockNews();}return;
    }
    if(box)box.scrollBy({top:key===38?-142:key===40?142:key===13?box.clientHeight-85:0});
  }
  var typedSearch=false,stockQuery="",matches=[],searchSeq=0,searchDelay,searchHint="",keyPos=0,matchPos=-1;
  var letters="ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-^ ".split("").concat(["⌫","Delete"]);
  var doneFocused=false,waitingForResults=false,lastMatch=0;
  // The same page finds stocks and places.
  var findKind="stock";
  function stockRows(){
    if(findKind==="place")return stockQuery.trim()?matches:[];
    return stockQuery.trim()?matches:draft.filter(k=>marketNames[k]).map(k=>({symbol:k,name:marketNames[k],exchange:""}));
  }
  function stockSearchFocus(){
    var target=doneFocused?"[data-done]":matchPos>=0?'[data-match="'+matchPos+'"]':'[data-letter="'+keyPos+'"]';
    var active=widgetPage.querySelector(target);
    widgetPage.querySelectorAll(".active").forEach(n=>n.classList.remove("active"));
    if(active){
      active.classList.add("active");
      if(matchPos>=0&&!doneFocused)active.scrollIntoView({block:"nearest"});
    }
    widgetPage.querySelector("footer").textContent=doneFocused?"OK   Save     ↓   Results     ←   Keyboard":
      matchPos>=0?"↑ ↓   Browse     OK   Add or remove     →   Done     ←   Keyboard":
      waitingForResults?"Searching…     ←   Keyboard     Back   Return":
      "← →   Results     ↑   Done     Back   Return";
  }
  function searchPage(){
    var rows=stockRows(),other=draft.filter(k=>!widgetKeys.includes(k)).length;
    if(waitingForResults&&searchHint!=="Searching…"){
      waitingForResults=false;
      if(rows.length)matchPos=0;
    }
    widgetPage.innerHTML='<header><button data-close>←</button><h1>'+(findKind==="place"?"Find your place":"Find a stock")+'</h1><button data-done>Done'+(findKind==="stock"&&other?" · "+other:"")+'</button></header>'+
      '<div class="finder"><section><div class="query">'+(safeText(stockQuery)||(findKind==="place"?"Town or postcode":"Company or ticker"))+'<i></i></div><div class="letters">'+letters.map((l,i)=>'<button data-letter="'+i+'">'+(l===" "?"Space":l)+'</button>').join("")+'</div></section>'+
      '<section><div class="matchesLabel">'+(stockQuery.trim()?searchHint:findKind==="place"?safeText(prefs.city):"Following · Select to remove")+'</div><div class="matches">'+rows.map((r,i)=>'<button data-match="'+i+'" class="'+(draft.includes(r.symbol)?'added':'')+'"><strong>'+safeText(r.symbol)+'</strong><span>'+safeText(r.name)+'</span><small>'+safeText(r.exchange)+'</small></button>').join("")+'</div></section></div><footer></footer>';
    stockSearchFocus();
  }
  function findStock(text){
    doneFocused=false;waitingForResults=false;lastMatch=0;stockQuery=text.slice(0,45);matchPos=-1;matches=[];clearTimeout(searchDelay);
    var token=++searchSeq;
    searchHint="Searching…";searchPage();if(!stockQuery.trim())return;
    searchDelay=setTimeout(async function(){
      try{
        var found=await (findKind==="place"?findPlaces:findStocks)(stockQuery);
        if(token!==searchSeq||mode!=="search")return;
        matches=found;searchHint=!matches.length?"No matches":findKind==="place"?"Results":"Results · Select to add or remove";
      }catch(e){if(token!==searchSeq||mode!=="search")return;searchHint="Search unavailable · Edit the query to retry";}
      searchPage();
    },320);
  }
  function leaveSearch(){
    ++searchSeq;clearTimeout(searchDelay);
    if(findKind==="place"){findKind="stock";leavePicker();return;}
    mode="edit";selected=widgetKeys.length;paintWidgetPage();
  }
  function searchKey(key){
    if(key===10009){leaveSearch();return;}
    var rows=stockRows();
    waitingForResults=false;
    if(doneFocused){
      if(key===13){leaveSearch();return;}
      if(key===37||key===40){
        doneFocused=false;
        matchPos=key===40&&rows.length?Math.min(lastMatch,rows.length-1):-1;
      }
      stockSearchFocus();return;
    }
    if(typedSearch&&key===13&&matchPos<0){if(!rows.length)return;matchPos=0;}
    typedSearch=false;
    if(matchPos>=0){
      lastMatch=matchPos;
      if(key===37)matchPos=-1;
      else if(key===39||(key===38&&matchPos===0))doneFocused=true;
      else if(key===38||key===40)matchPos=Math.max(0,Math.min(rows.length-1,matchPos+(key===40?1:-1)));
      else if(key===13&&rows[matchPos]){
        var item=rows[matchPos],id=item.symbol;
        if(findKind==="place"){
          Object.assign(prefs,{city:item.symbol,region:[item.name,item.exchange].filter(Boolean).join(", "),lat:item.lat,lon:item.lon});savePrefs();
          cities[0][0]=prefs.city;busy=false;latest=null;loadWeather();leaveSearch();return;
        }
        if(!marketNames[id]){marketNames[id]=item.name;widgetNames[id]=id;}
        if(draft.includes(id))draft=draft.filter(k=>k!==id);
        else draft.unshift(id);
        doneFocused=true;searchPage();return;
      }
    }else if(key===13){
      var l=letters[keyPos];findStock(l==="Delete"?"":l==="⌫"?stockQuery.slice(0,-1):stockQuery+l);return;
    }else if((key===39&&keyPos%7===6)||(key===37&&keyPos%7===0)){
      if(rows.length)matchPos=0;
      else if(stockQuery.trim()&&searchHint==="Searching…")waitingForResults=true;
      else doneFocused=true;
    }else if(key===38&&keyPos<7)doneFocused=true;
    else if(key===40&&keyPos+7>=letters.length){if(rows.length)matchPos=0;else doneFocused=true;}
    else keyPos+=({37:-1,38:-7,39:1,40:7}[key]||0);
    stockSearchFocus();
  }
  var ranges=["1min","5min","15min","30min","1h","4h","1D","1W","1M","3M","1Y"];
  var dayQuotes={},barIndex=-1,sessionFilter=0;
  var sessionsUI=["All hours","Pre-market","Regular","After-hours"],sessionIds=["all","pre","regular","post"];
  // While the exchange is open, before and after hours included, the price is read every minute.
  function trading(day){var now=Date.now();return !!day.error||(day.sessions||[]).some(s=>s.start<=now&&now<s.end);}
  function loadDay(k,force){
    if(requests["day:"+k]||(!force&&dayQuotes[k]&&Date.now()-dayQuotes[k].stamp<(trading(dayQuotes[k])?50000:180000)))return;
    requests["day:"+k]=true;
    Promise.resolve().then(()=>readQuote(k,true)).then(q=>{
      dayQuotes[k]={...q,stamp:Date.now()};
    }).catch(()=>{dayQuotes[k]={error:true,stamp:Date.now()};}).finally(()=>{
      requests["day:"+k]=false;
      if(chosen[wi]===k){paintWidget();if(mode==="stock")paintWidgetPage();}
    });
  }
  var barCache=null;
  function bars(q){
    if(!barCache||barCache.q!==q||barCache.span!==span||barCache.session!==sessionFilter){
      barCache={q:q,span:span,session:sessionFilter,points:aggregateBars(q)};
    }
    return barCache.points;
  }
  function aggregateBars(q){
    if(span>6){
      var last=new Date(q.points.at(-1)[0]),cut=new Date(last);
      if(span===7)cut.setUTCDate(last.getUTCDate()-7);
      else if(span===10)return q.points;
      else {cut.setUTCDate(1);cut.setUTCMonth(last.getUTCMonth()-(span===8?1:3));cut.setUTCDate(Math.min(last.getUTCDate(),new Date(Date.UTC(cut.getUTCFullYear(),cut.getUTCMonth()+1,0)).getUTCDate()));}
      return q.points.filter(p=>p[0]>=+cut);
    }
    var out=[],step=[1,5,15,30,60,240,1][span]*60000,prev="";
    for(var p of q.points){
      if(sessionFilter&&p[6]!==sessionIds[sessionFilter])continue;
      var start=q.sessions.find(s=>s.name===p[6])?.start||q.points[0][0];
      var time=start+Math.floor((p[0]-start)/step)*step,id=p[6]+time;
      if(prev!==id){out.push([time,p[1],p[2]??p[1],p[3]??p[1],p[4]??p[1],p[5],p[6]]);prev=id;}
      else {var b=out.at(-1);b[1]=p[1];b[3]=Math.max(b[3],p[3]??p[1]);b[4]=Math.min(b[4],p[4]??p[1]);if(p[5]!=null)b[5]=(b[5]||0)+p[5];}
    }
    return out;
  }
  function timeAt(q,t){return new Date(t).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:q.zone});}
  function stampAt(q,p){return span<=6?timeAt(q,p[0]):new Date(p[0]).toLocaleDateString(LOCALE,{day:"numeric",month:"short",year:"numeric",timeZone:q.zone});}
  function rangeChange(i){span=(i+ranges.length)%ranges.length;if(span===6)sessionFilter=0;barIndex=-1;paintWidgetPage();}
  function sessionChange(i){sessionFilter=(i+4)%4;barIndex=-1;if(span>6)span=1;paintWidgetPage();}
  function stockView(k){
    var d=dayQuotes[k],q=span<=6?d:quotes[k],prefix=k.startsWith("^")?"":safeText(unit(q||d||{currency:""}));
    var out='<div class="sessionStrip">'+sessionsUI.map((label,i)=>{
      var point=d?.points?.findLast(p=>!i||p[6]===sessionIds[i]);
      var value=point?prefix+num(point[1])+' · '+timeAt(d,point[0]):!d?skeleton("skelValue"):'No data';
      if(i===2&&Number.isFinite(d?.regularPrice)&&new Intl.DateTimeFormat("sv-SE",{timeZone:d.zone}).format(d.regularTime)===d.date)value=prefix+num(d.regularPrice)+' · '+timeAt(d,d.regularTime);
      return '<button data-session="'+i+'" class="'+(span<=6&&sessionFilter===i?'active':'')+'">'+label+'<strong>'+value+'</strong></button>';
    }).join("")+'</div><nav class="ranges">'+ranges.map((n,i)=>'<button class="'+(i===span?"active":"")+'" data-range="'+i+'">'+n+'</button>').join("")+'</nav>';
    if(!q||q.error)return out+(!q||requests[(span<=6?"day:":"")+k]?skeleton("skelPrice")+skeleton("skelChart"):'<p>Data unavailable. Press OK to retry or choose another range.</p>');
    var pts=bars(q);
    if(!pts.length)return out+'<p>'+sessionsUI[sessionFilter]+' · '+q.date+' · No data</p>';
    var first=pts[0],last=pts.at(-1),i=barIndex<0?pts.length-1:Math.min(barIndex,pts.length-1),p=pts[i];
    var prices=pts.map(p=>p[1]),hi=Math.max(...prices),lo=Math.min(...prices);
    var x=4+i*1532/Math.max(1,pts.length-1),y=294-(p[1]-lo)/(hi-lo||1)*288;
    if(!barCache.base)barCache.base=chart(pts,true);
    var svg=barCache.base.replace("<svg ",'<svg preserveAspectRatio="none" ').replace("</svg>",'<path d="M'+x+' 0V300" stroke="#fff9" stroke-dasharray="6 6" stroke-width="2"/><circle cx="'+x+'" cy="'+y+'" r="7" fill="white"/></svg>');
    return out+'<div class="readout"><strong>'+prefix+num(p[1])+'</strong>'+(first[2]?delta(p[1],first[2]):"")+'<span class="changeBase">from open</span><span>'+stampAt(q,p)+(span<=6?' · '+(sessionsUI[sessionIds.indexOf(p[6])]||"Other"):'')+'</span><small>'+safeText(q.exchange)+' · '+(span<=6?q.date+' · '+safeText(q.zone):'Daily prices')+'</small></div>'+
      '<div class="marketGraph" data-bars="'+pts.length+'">'+svg+'</div><div class="chartLegend"><span>'+stampAt(q,first)+'</span><span>Low '+num(Math.min(...pts.map(v=>v[4]??v[1])))+' &nbsp; · &nbsp; High '+num(Math.max(...pts.map(v=>v[3]??v[1])))+'</span><span>'+stampAt(q,last)+'</span></div>'+
      '<div class="ohlc">'+["First","High","Low","Last","Traded"].map((n,j)=>{var v=p[[2,3,4,1,5][j]];return '<span>'+n+' <b>'+(v==null||j===4&&!v?'—':j===4?v.toLocaleString(LOCALE):num(v))+'</b></span>';}).join("")+'</div>';
  }
  function quote(k,force){
    if(!marketNames[k]||requests[k]||(!force&&quotes[k]&&Date.now()-quotes[k].stamp<300000))return;
    requests[k]=true;
    Promise.resolve().then(function(){return readQuote(k,false);}).then(function(q){
      quotes[k]={...q,stamp:Date.now()};
    }).catch(function(){quotes[k]={error:true,stamp:Date.now()};}).finally(function(){
      requests[k]=false;if(chosen[wi]===k){paintWidget();if(mode==="stock")paintWidgetPage();}
    });
  }
  function chart(points,big,session){
    var w=big?1540:226,h=big?300:84,y=points.map(v=>v[1]),lo=Math.min(...y),hi=Math.max(...y);
    var xy=y.map(function(v,i){
      var fraction=session?(points[i][0]-session.start)/(session.end-session.start):i/Math.max(1,y.length-1);
      return [(4+fraction*(w-8)).toFixed(1),(hi===lo&&!big?h/2:h-6-(v-lo)/(hi-lo||1)*(h-12)).toFixed(1)];
    });
    var last=xy[xy.length-1],line=xy.map(p=>p.join(",")).join(" ");
    var area=big?'<defs><linearGradient id="sessionFill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="currentColor" stop-opacity=".33"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs><polygon points="4,300 '+line+' '+last[0]+',300" fill="url(#sessionFill)"/>':"";
    if(session)area='<path d="M4 82H222 M4 78V82 M113 78V82 M222 78V82" stroke="#ffffff55" fill="none" stroke-width="1.5"/>';
    return '<svg class="trend" viewBox="0 0 '+w+' '+h+'" style="color:'+(y[y.length-1]>=y[0]?'#8affd5':'#ffb39e')+'">'+area+'<polyline points="'+line+'" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(big?5:3.5)+'"/><circle cx="'+last[0]+'" cy="'+last[1]+'" r="4" fill="currentColor"/></svg>';
  }
  function num(v){return v.toLocaleString(LOCALE,{minimumFractionDigits:2,maximumFractionDigits:2});}
  function delta(x,y){return '<em class="'+(x>=y?'gain':'loss')+'">'+(x>=y?'+':'')+num((x/y-1)*100)+'%</em>';}
  // Hourly closes anchored to the exchange open, plus the latest partial hour.
  function widgetSession(day,now){
    var session=day?.sessions?.find(s=>s.name==="regular"&&s.start<=now&&now<s.end);
    if(!session||!day.points?.length)return null;
    var points=[],bucket=-1,last;
    for(var p of day.points){
      if(p[6]!=="regular"||p[0]<session.start||p[0]>now||!Number.isFinite(p[1]))continue;
      var hour=Math.floor((p[0]-session.start)/3600000);
      if(!last)points.push([p[0],Number.isFinite(p[2])?p[2]:p[1]]);
      else if(hour!==bucket)points.push([session.start+hour*3600000,last[1]]);
      last=p;bucket=hour;
    }
    if(!last)return null;
    points.push([last[0],last[1]]);
    return {points:points,start:session.start,end:session.end,price:last[1]};
  }
  function stockWidget(k,q,day,now){
    var live=widgetSession(day,now),daily=q?.points||[],last=daily.at(-1);
    var out='<div class="wTitle"><span>'+safeText(marketNames[k])+'</span><small>'+safeText(k.replace("^",""))+' · '+(live?'1h':'1M')+'</small></div>';
    if(!live&&!last)return out+'<div class="wSub">'+(q?'Quote unavailable · OK to retry':skeleton("skelPrice")+skeleton("skelShort"))+'</div>';
    var price=live?live.price:last[1],prefix=k.startsWith("^")?"":safeText(unit(live?day:q));
    var previous=live?daily.findLast(p=>new Date(p[0]).toLocaleDateString("sv-SE",{timeZone:day.zone})<day.date):daily.at(-2);
    var data=live?live.points:daily.slice(-22);
    out+='<div class="priceLine"><strong>'+prefix+num(price)+'</strong>'+chart(data,false,live)+'</div>';
    if(previous&&previous[1])out+='<div class="wSub">'+delta(price,previous[1])+' &nbsp; <em class="'+(price>=previous[1]?'gain':'loss')+'">'+(price>=previous[1]?'+':'−')+num(Math.abs(price-previous[1]))+'</em></div>';
    var ext=day?.points?.at(-1);
    if(!live&&ext&&['pre','post'].includes(ext[6])){
      out+='<div class="extended">'+(ext[6]==='pre'?'Pre-market':'After-hours')+' · '+prefix+num(ext[1])+' · '+timeAt(day,ext[0])+'</div>';
    }
    return out;
  }
