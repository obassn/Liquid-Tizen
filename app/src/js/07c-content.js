  // News, prices, films and the photo of the day, read directly from their sources.
  var contentCache=new Map(),articleCache=new Map();
  function cached(key,ttl,load,store=contentCache,limit=40){
    var entry=store.get(key);
    if(!entry||entry.until<Date.now()){
      var data=Promise.resolve().then(load).catch(function(e){if(store.get(key)===entry)store.delete(key);throw e;});
      store.set(key,entry={until:Date.now()+ttl,data:data});
      if(store.size>limit)store.delete(store.keys().next().value);
    }
    return entry.data;
  }
  async function request(url,opts){
    var fallback=opts?.signal||(typeof AbortSignal.timeout==="function"?AbortSignal.timeout(10000):null);
    var r=await fetch(url,Object.assign({signal:fallback,credentials:"omit",referrerPolicy:"no-referrer"},opts));
    if(!r.ok)throw Error("Unavailable");
    return r;
  }
  function entityText(raw){
    raw=raw.trim();
    if(raw.startsWith("<![CDATA["))raw=raw.slice(9,raw.lastIndexOf("]]>")).trim();
    else raw=raw.replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,"&");
    return raw.replace(/&#(x[0-9a-f]+|[0-9]+);/gi,function(all,n){var v=Number(n.replace(/^x/i,"0x"));return v>=32&&v<=0x10ffff?String.fromCodePoint(v):"";});
  }
  // Reads RSS 2.0, RSS 1.0 and Atom. Newest first, nothing older than one day.
  function parseFeed(text){
    if(!/<(rss|rdf:RDF|feed)\b/i.test(text))throw Error("Not a feed");
    var items=[],now=Date.now();
    for(var m of text.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)){
      var item=m[2],field=function(key){return entityText(item.match(new RegExp("<"+key+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+key+">","i"))?.[1]||"");};
      var url=field("link")||entityText(item.match(/<link\b(?![^>]*rel=["'](?!alternate))[^>]*\bhref=["']([^"']+)/i)?.[1]||"");
      var time=Date.parse(field("pubDate")||field("dc:date")||field("published")||field("updated")),title=field("title").replace(/<[^>]+>/g,"").replace(/&amp;/g,"&").trim();
      if(!title||!Number.isFinite(time)||time>now+300000||now-time>=86400000||!/^https?:\/\//.test(url))continue;
      var summary=field("description")||field("summary");
      var picture=item.match(/<(?:media:thumbnail|media:content|enclosure)\b[^>]*?\burl=["'](https:[^"']+)["']/i)?.[1]||summary.match(/<img[^>]*src=["'](https:[^"']+)/i)?.[1]||"";
      if(!picture)picture=(field("content:encoded")||field("content")).match(/<img[^>]*src=["'](https:[^"']+)/i)?.[1]||"";
      items.push({title:title,time:time,url:url.replace(/^http:/,"https:"),image:/\.(mp3|mp4|m3u8)\b/i.test(picture)?"":picture.replace(/&amp;/g,"&"),rawSummary:summary.slice(0,1250)});
      if(items.length>=40)break;
    }
    items.sort(function(a,b){return b.time-a.time;});
    // V8 slices can keep a multi-megabyte feed alive through a single short title.
    return text.length>131072?JSON.parse(JSON.stringify(items)):items;
  }
  function readFeed(url){return cached("feed "+url,170000,async function(){return parseFeed(await (await request(url)).text());});}
  function readArticle(url){
    return cached("article "+url,600000,async function(){
      var raw=await (await request(url)).text(),start=-1,depth=0,body="";
      var img=raw.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i)?.[1]||raw.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)?.[1];
      for(var tag of raw.matchAll(/<\/?article\b[^>]*>/gi)){
        if(tag[0][1]!=="/"){if(!depth)start=tag.index;depth++;}
        else if(depth&&!--depth){body=raw.slice(start,tag.index+tag[0].length);break;}
      }
      if(!body)body=raw.match(/<main\b[\s\S]*?<\/main>/i)?.[0]||"";
      // Some publishers carry the text only in their structured data.
      var data=(raw.match(/<script[^>]+application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi)||[]).filter(function(s){return s.includes("articleBody");}).slice(0,2).join("");
      // Do not retain the publisher's full page via slices in the thumbnail or reader cache.
      var result={body:body+data,img:img?img.replace(/&amp;/g,"&"):""};
      return raw.length>131072?JSON.parse(JSON.stringify(result)):result;
    },articleCache,5);
  }

  // ---- prices (Yahoo Finance)
  function validSymbol(s){return typeof s==="string"&&/^[A-Z0-9^][A-Z0-9.^=-]{0,21}$/.test(s);}
  function findStocks(query){
    var term=query.trim();if(!term||term.length>55)throw Error();
    return cached("find "+term.toLowerCase(),300000,async function(){
      var r=await request("https://query1.finance.yahoo.com/v1/finance/search?newsCount=0&quotesCount=12&q="+encodeURIComponent(term));
      return ((await r.json()).quotes||[]).filter(function(a){return validSymbol(a.symbol)&&["EQUITY","ETF","INDEX"].includes(a.quoteType);})
        .slice(0,6).map(function(a){return {symbol:a.symbol,name:a.shortname||a.longname||a.symbol,exchange:a.exchDisp||a.exchange||""};});
    });
  }
  // ---- places (Open-Meteo geocoding)
  function findPlaces(query){
    var term=query.trim();if(term.length<2)return Promise.resolve([]);
    return cached("place "+term.toLowerCase(),600000,async function(){
      var r=await request("https://geocoding-api.open-meteo.com/v1/search?count=8&language="+languageCode()+"&name="+encodeURIComponent(term));
      return ((await r.json()).results||[]).map(function(x){return {symbol:x.name,name:x.admin1||"",exchange:x.country||"",lat:x.latitude,lon:x.longitude};});
    });
  }
  function readQuote(symbol,intraday){
    if(!validSymbol(symbol))throw Error();
    return cached((intraday?"day ":"year ")+symbol,intraday?30000:300000,async function(){
      var r=await request("https://query1.finance.yahoo.com/v8/finance/chart/"+encodeURIComponent(symbol)+"?"+(intraday?"interval=1m&range=5d&includePrePost=true":"interval=1d&range=1y"));
      var data=(await r.json()).chart.result[0],q=data.indicators.quote[0],m=data.meta,zone=m.exchangeTimezoneName||"UTC";
      var day=new Intl.DateTimeFormat("sv-SE",{timeZone:zone}),stamps=data.timestamp,latest=stamps.length-1;
      while(latest>=0&&!Number.isFinite(q.close[latest]))latest--;
      if(latest<0)throw Error();
      var date=day.format(stamps[latest]*1000),periods=m.tradingPeriods||{},sessions=[];
      ["pre","regular","post"].forEach(function(name){
        var list=Array.isArray(periods)&&name==="regular"?periods:periods[name]||[];
        list.flat().forEach(function(p){if(p.end>p.start&&day.format(p.start*1000)===date)sessions.push({name:name,start:p.start*1000,end:p.end*1000});});
      });
      var points=[];
      for(var i=latest;i>=0;i--){
        var ts=stamps[i]*1000;
        if(intraday&&day.format(ts)!==date)break;
        if(!Number.isFinite(q.close[i]))continue;
        var session=intraday?sessions.find(function(s){return ts>=s.start&&ts<s.end;}):null;
        points.push([ts,q.close[i],q.open?.[i],q.high?.[i],q.low?.[i],q.volume?.[i],session?.name||(!m.hasPrePostMarketData||!intraday?"regular":"unknown")]);
      }
      return {currency:m.currency||"",exchange:m.fullExchangeName||m.exchangeName||"",zone:zone,points:points.reverse(),sessions:sessions,regularPrice:m.regularMarketPrice,regularTime:m.regularMarketTime*1000,date:date};
    });
  }
  function readStockNews(k){
    if(!validSymbol(k))throw Error();
    return cached("headlines "+k,300000,async function(){
      var q=encodeURIComponent(k),both=await Promise.all([
        request("https://query1.finance.yahoo.com/v1/finance/search?quotesCount=0&newsCount=16&q="+q).then(function(r){return r.json();}).catch(function(){return null;}),
        request("https://feeds.finance.yahoo.com/rss/2.0/headline?s="+q+"&region=US&lang=en-US").then(function(r){return r.text();}).catch(function(){return "";})]);
      if(!both[0]&&!both[1])throw Error();
      return {headlines:(both[0]?.news||[]).filter(function(n){return n.relatedTickers?.includes(k)&&n.title;}).map(function(n){return {title:n.title,time:n.providerPublishTime*1000,url:n.link};}),rss:both[1]};
    });
  }

  // ---- films and series (JustWatch)
  var filmQuery="query Lookup($term:String!,$country:Country!,$lang:Language!){popularTitles(country:$country,first:12,filter:{searchQuery:$term}){edges{node{objectType content(country:$country,language:$lang){title originalTitle originalReleaseYear posterUrl fullPath shortDescription} english:content(country:US,language:en){shortDescription} offers(country:$country,platform:WEB){monetizationType standardWebURL elementCount package{clearName} deeplinkURL(platform:TIZENOS)}}}}}";
  // Some TVs allow a plain catalogue request but reject GraphQL POSTs.
  // Read only the public search data. Never load the site's scripts into the launcher.
  function watchURL(term,country){
    var route=({DE:"de/Suche",AT:"at/Suche",GB:"uk/search",IT:"it/cerca",ES:"es/buscar",FR:"fr/recherche"})[country];
    if(!route)route=(/^[A-Z]{2}$/.test(country)?country.toLowerCase():"us")+"/search";
    return "https://www.justwatch.com/"+route+"?q="+encodeURIComponent(term.trim().slice(0,90));
  }
  async function watchSearch(term,country,signal){
    var page=await (await request(watchURL(term,country),{signal:signal})).text();
    var match=page.length<6000000&&page.match(/<script[^>]+id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if(!match)throw Error("Search unavailable");
    var data=JSON.parse(match[1]);
    if(!Array.isArray(data)||data.length>120000)throw Error("Invalid search");
    var cache=data.find(x=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).some(k=>k.startsWith("Offer:")));
    if(!cache)throw Error("Missing offers");
    function ref(i){
      var v=data[i],key=data[v?.__ref];
      return typeof key==="string"&&Object.prototype.hasOwnProperty.call(cache,key)?data[cache[key]]:v;
    }
    var rows=[];
    for(var key of Object.keys(cache)){
      if(!/^(Movie|Show):/.test(key))continue;
      var item=data[cache[key]],fields=Object.keys(item||{});
      var field=prefix=>fields.find(k=>k.startsWith(prefix+"(")&&k.includes('"country":"'+country+'"'));
      var c=data[item[field("content")]],links=data[item[field("offers")]];
      if(!c||typeof data[c.title]!=="string"||!Array.isArray(links))continue;
      var offers=[];
      links.slice(0,160).forEach(i=>{
        var offer=ref(i),name=data[ref(offer?.package)?.clearName],url=data[offer?.standardWebURL];
        if(typeof name==="string"&&typeof url==="string"&&url.startsWith("https://")){
          offers.push({standardWebURL:url,monetizationType:data[offer.monetizationType],package:{clearName:name}});
        }
      });
      rows.push({node:{objectType:data[item.objectType],content:{title:data[c.title],posterUrl:data[c.posterUrl],originalReleaseYear:data[c.originalReleaseYear]},offers:offers}});
      if(rows.length===12)break;
    }
    if(!rows.length)throw Error("No search data");
    return rows;
  }
  function findFilms(query,signal){
    var term=query.trim().slice(0,90),country=String(prefs.country||"GB").toUpperCase(),lang=languageCode();
    return (async function(){
      async function ask(language,simple){
        var r=await request("https://apis.justwatch.com/graphql",{signal:signal,method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({query:simple?filmQuery.replace("deeplinkURL(platform:TIZENOS)",""):filmQuery,variables:{term:term,country:country,lang:language}})});
        return (await r.json()).data?.popularTitles?.edges||null;
      }
      var edges;
      try{edges=await ask(lang,false);}catch(e){if(signal?.aborted)throw e;}
      if(!Array.isArray(edges)&&edges!==undefined&&!signal?.aborted){
        try{edges=await ask("en",true);}catch(e){if(signal?.aborted)throw e;}
      }
      if(!Array.isArray(edges)&&term&&!signal?.aborted)edges=await watchSearch(term,country,signal);
      if(!Array.isArray(edges))throw Error("Catalogue unavailable");
      return edges.filter(edge=>edge?.node?.content).map(function(edge){
        var node=edge.node,c=node.content,groups=new Map();
        (node.offers||[]).forEach(function(offer){
          var type=({FREE:"Free",ADS:"With ads",FLATRATE:"Subscription",RENT:"Rent",BUY:"Buy"})[offer.monetizationType],name=offer.package?.clearName;
          if(!type||!name||/DVD|Blu[ -]?ray|^JPC$|physical/i.test(name)||!offer.standardWebURL?.startsWith("https://"))return;
          var tizenLink=null;
          if(typeof offer.deeplinkURL==="string"&&offer.deeplinkURL.length<2048)try{
            var d=JSON.parse(offer.deeplinkURL);
            if(/^[A-Za-z0-9][A-Za-z0-9._-]{2,80}$/.test(d.id)&&typeof d.action_data==="string"&&d.action_data.length<1500)tizenLink={id:d.id,data:d.action_data};
          }catch(e){}
          var key=name+"|"+type,old=groups.get(key);
          if(!old||offer.elementCount>old.seasons)groups.set(key,{name:name,type:type,url:offer.standardWebURL,seasons:offer.elementCount||0,tizen:tizenLink});
        });
        return {title:c.title,original:c.originalTitle,year:c.originalReleaseYear,description:(node.english?.shortDescription||c.shortDescription||"").trim().slice(0,800),
          poster:c.posterUrl?.startsWith("/poster/")?"https://images.justwatch.com"+c.posterUrl.replace("{profile}","s276").replace("{format}","webp"):"",
          kind:node.objectType==="SHOW"?"Series":"Movie",offers:Array.from(groups.values())};
      }).filter(function(x){return x.title;});
    })();
  }

  // ---- photo of the day (Bing)
  function readDaily(){
    return cached("daily",3600000,async function(){
      var r=await request("https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt="+encodeURIComponent(prefs.market||"en-US")),x=(await r.json()).images[0];
      if(!x.url.startsWith("/th?id=OHR."))throw Error();
      return {src:"https://www.bing.com"+x.url};
    });
  }
