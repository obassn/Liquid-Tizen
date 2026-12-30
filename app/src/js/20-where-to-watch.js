  var movieTerm="",movieRows=[],movieCursor=0,offerCursor=0,filmKey=0,filmZone="keys",filmTimer=0,filmSeq=0,filmWait=false,filmError=false,filmJump=false,filmLinks=[],filmRequest;
  var filmLetters="ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ÄÖÜÉ".split("").concat(["Space","⌫","Delete","Results"]);
  var filmTypes=["Subscription","Free","With ads","Rent","Buy"];
  function filmApp(name){
    var rules=[
      [/amazon channel|prime video|amazon video/i,/^prime video|^amazon prime video/i],
      [/netflix/i,/^netflix/i],[/hbo max|^max$/i,/^(hbo max|max)$/i],
      [/disney/i,/^disney\+/i],[/paramount/i,/^paramount\+/i],
      [/apple tv/i,/^apple tv/i],[/joyn/i,/^joyn/i],[/^wow/i,/^wow$/i],
      [/^rtl\+/i,/^rtl\+/i],[/^youtube/i,/^youtube$/i],[/^ard/i,/^ard/i],[/^zdf/i,/^zdf/i],
      [/^magenta/i,/^magentatv/i],[/^mubi/i,/^mubi/i],[/^crunchyroll/i,/^crunchyroll/i]
    ];
    var rule=rules.find(r=>r[0].test(name));
    return rule&&state.apps.find(a=>!/-dummy$/i.test(a.id)&&rule[1].test(a.name.trim()));
  }
  function titlePayload(o){
    if(!o.app)return "";
    var link=o.tizen,raw=link&&link.id===o.app.id?link.data:"";
    if(typeof raw!=="string"||raw.length>1500)raw="";
    if(o.app.id==="org.tizen.primevideo"){
      var gti=raw||new URL(o.url).searchParams.get("gti")||"";
      return /^amzn1\.dv\.gti\.[a-z0-9-]+$/i.test(gti)?gti:"";
    }
    return raw.trim();
  }
  function launchOffer(item){
    if(!item||!item.url.startsWith("https://"))return;
    if(!hasTizen()){
      if(!item.app)window.open(item.url,"_blank","noopener,noreferrer");
      else toast(item.name+" · "+movieRows[movieCursor].title);
      return;
    }
    function failed(){filmNotice("Could not open this title. Choose another provider.");}
    function openWeb(){
      try{
        var view=new tizen.ApplicationControl("http://tizen.org/appcontrol/operation/view",item.url,null,null,[]);
        tizen.application.launchAppControl(view,"org.tizen.browser",function(){},failed);
      }catch(e){failed();}
    }
    if(!item.app)return openWeb();
    if(isNetflix(item)){launchNetflix(item);return;}
    function openApp(){try{tizen.application.launch(item.app.id,function(){},failed);}catch(e){failed();}}
    var value=item.payload||item.url;
    try{
      var data=new tizen.ApplicationControlData("PAYLOAD",[JSON.stringify({values:value})]);
      var ctl=new tizen.ApplicationControl("http://tizen.org/appcontrol/operation/default",null,null,null,[data]);
      tizen.application.launchAppControl(ctl,item.app.id,function(){},openApp);
    }catch(e){openApp();}
  }
  function filmNotice(text){var area=widgetPage.querySelector("footer");if(area)area.textContent=text;}
  function filmHeader(){
    return '<header><button data-close aria-label="Back">←</button><h1>Where to watch</h1><div class="filmCountry">'+safeText(countryName(prefs.country))+' <span>JustWatch</span></div></header>';
  }
  function filmPoster(row){
    var art=row.poster?.startsWith("https://images.justwatch.com/poster/");
    return '<div class="filmPoster'+(art?' wait':'')+'"><span>'+safeText(row.title)+'</span>'+(art?'<img decoding="async" referrerpolicy="no-referrer" alt="">':'')+'</div>';
  }
  // The focused title's artwork fills the left half of the page and fades out to the right.
  var filmArt=document.createElement("div"),filmArtTimer=0,filmArtURL="";
  filmArt.className="filmArt";
  function largePoster(row){return (row?.poster||"").replace(/\/s\d{2,4}(?=\/|$)/,"/s718");}
  // Picture and fades are drawn once into a single bitmap, so the TV has one plain layer to show.
  function bakeFilmArt(img){
    var size=720,c=document.createElement("canvas"),g=c.getContext("2d",{alpha:false});
    c.width=c.height=size;
    var page=getComputedStyle(widgetPage).backgroundColor,clear=page.replace("rgb(","rgba(").replace(")",",0)");
    var scale=size/Math.min(img.naturalWidth,img.naturalHeight),w=img.naturalWidth*scale,h=img.naturalHeight*scale;
    g.drawImage(img,(size-w)/2,(size-h)*.18,w,h);
    function fade(x0,y0,x1,y1,from,to){
      var q=g.createLinearGradient(x0*size,y0*size,x1*size,y1*size);
      q.addColorStop(0,from);q.addColorStop(1,to);g.fillStyle=q;g.fillRect(0,0,size,size);
    }
    fade(0,0,0,.2,"rgba(0,0,0,.6)","rgba(0,0,0,0)");
    fade(0,.93,0,.38,page,clear);
    fade(.34,0,.98,0,clear,page);
    return c;
  }
  function showFilmArt(){
    if(filmArt.parentNode!==widgetPage)widgetPage.prepend(filmArt);
    var row=filmWait?null:movieRows[movieCursor],small=row?.poster?.startsWith("https://images.justwatch.com/poster/")?row.poster:"";
    if(small===filmArtURL)return;
    filmArtURL=small;clearTimeout(filmArtTimer);
    filmArtTimer=setTimeout(async function(){
      var img=null;
      for(var url of small?[largePoster(row),small]:[]){
        img=new Image();img.referrerPolicy="no-referrer";img.alt="";img.src=url;
        try{await img.decode();break;}catch(e){img=null;}
      }
      if(small!==filmArtURL)return;
      var old=Array.from(filmArt.children);
      if(img){
        var picture=bakeFilmArt(img);
        filmArt.appendChild(picture);
        picture.animate([{opacity:0},{opacity:1}],{duration:160,easing:"ease-out"});
      }
      setTimeout(function(){old.forEach(function(n){n.remove();});},img?170:0);
      preload([movieRows[movieCursor+1],movieRows[movieCursor+4]].filter(Boolean).map(largePoster));
    },filmArt.firstChild?240:0);
  }
  function clearFilmArt(){clearTimeout(filmArtTimer);filmArtURL="";filmArt.replaceChildren();filmArt.remove();}
  function filmInfo(row){
    return '<small>'+row.kind+(row.year?'　·　'+row.year:'')+'</small><h2>'+safeText(row.title)+'</h2>'+
      (row.original&&row.original!==row.title?'<h3>'+safeText(row.original)+'</h3>':'')+
      '<p>'+safeText(row.description||"No description available.")+'</p>';
  }
  function filmServices(row){
    var names=[];
    row.offers.forEach(function(o){if(!names.includes(o.name))names.push(o.name);});
    return names.length?'<div class="filmOn">'+names.slice(0,6).map(serviceMark).join("")+(names.length>6?'<b>+'+(names.length-6)+'</b>':'')+'</div>':'<div class="filmOn"><b>No current offers</b></div>';
  }
  function renderSearch(){
    widgetPage.classList.add("watchPage");
    widgetPage.innerHTML=filmHeader()+
      '<div class="cinema"><section class="filmInput"><div class="filmQuery" data-filmquery><img src="icons/stream.svg"><span></span></div><div class="filmKeys">'+filmLetters.map((l,i)=>'<button data-filmkey="'+i+'">'+(l==="Results"?"Results →":l)+'</button>').join("")+'</div><div class="filmInfo"></div></section>'+
      '<section class="filmResults"><div class="filmHeading"><h2></h2><small></small></div><div class="filmGrid"></div></section></div><footer></footer>';
    paintResults();
  }
  function paintResults(){
    var grid=widgetPage.querySelector(".filmGrid");
    if(!grid)return;
    var field=widgetPage.querySelector(".filmQuery span");
    field.textContent=movieTerm||"Find a movie or series";
    field.classList.toggle("placeholder",!movieTerm);
    if(movieTerm)field.scrollLeft=field.scrollWidth;
    widgetPage.querySelector(".filmResults h2").textContent=filmWait?"Searching…":filmError?"Catalogue unavailable":movieTerm.trim()?"Search results":"Popular";
    if(filmWait){
      if(!grid.querySelector(".posterBlank"))grid.innerHTML='<div><div class="posterBlank skel"></div></div>'.repeat(8);
      grid.classList.add("loading");
    }else{
      grid.classList.remove("loading");
      grid.innerHTML=!movieRows.length?'<p>'+(filmError?'Enter a title and select Results to search JustWatch in the TV browser.':'No matches. Try a shorter title.')+'</p>':movieRows.map((r,i)=>
        '<button data-film="'+i+'">'+filmPoster(r)+'<strong>'+safeText(r.title)+'</strong><small>'+r.kind+(r.year?' · '+r.year:'')+'</small></button>').join("");
      grid.scrollTop=0;
      grid.querySelectorAll("img").forEach(img=>{img.onerror=()=>img.remove();img.src=movieRows[+img.closest("button").dataset.film].poster;});
    }
    filmFocus();
  }
  function filmFocus(){
    var view=widgetPage.querySelector(".cinema"),row=movieRows[movieCursor];
    if(view){
      view.classList.toggle("browsing",filmZone==="grid");
      if(filmZone==="grid"&&row){
        var info=view.querySelector(".filmInfo");
        if(info._row!==row){info._row=row;info.innerHTML=filmInfo(row)+filmServices(row);}
      }
    }
    widgetPage.classList.toggle("artFront",filmZone!=="keys");
    showFilmArt();
    var sel=filmZone==="keys"?'[data-filmkey="'+filmKey+'"]':filmZone==="grid"?'[data-film="'+movieCursor+'"]':'[data-offer="'+offerCursor+'"]';
    var active=widgetPage.querySelector(sel);
    widgetPage.querySelector(".active")?.classList.remove("active");
    if(active){
      active.classList.add("active");
      if(filmZone!=="keys"){
        var list=active.parentNode,top=active.offsetTop-9,end=top+active.offsetHeight+18;
        if(top<list.scrollTop)list.scrollTop=top;
        else if(end>list.scrollTop+list.clientHeight)list.scrollTop=end-list.clientHeight;
      }
    }
    var n=widgetPage.querySelector(".filmHeading small");
    if(filmZone==="links"){
      var offer=filmLinks[offerCursor];
      n.textContent=offer?(offerCursor+1)+" / "+filmLinks.length:"";
      widgetPage.querySelector(".filmNote").textContent=!offer?"":isNetflix(offer)?netflixNote():!offer.app?"No matching app found. Opens in the TV browser.":offer.payload?"Opens this title in the streaming app.":"This app may open its home screen.";
    }else{
      n.textContent=filmWait||!movieRows.length?"":filmZone==="grid"?(movieCursor+1)+" / "+movieRows.length:String(movieRows.length);
      if(!filmWait&&!filmError)widgetPage.querySelector(".filmHeading h2").textContent=filmZone==="grid"&&movieRows[movieCursor]?movieRows[movieCursor].title:movieTerm.trim()?"Search results":"Popular";
    }
    filmNotice(filmZone==="keys"?"↑   Results　　 OK   Select　　 Back   Close":
      filmZone==="grid"?"←   Browse　　 OK   Where to watch　　 Back   Keyboard":
      filmLinks.length?"↑ ↓   Provider　　 OK   Open　　 Back   Results":"Back   Results");
  }
  function serviceMark(name){
    var rules=[[/amazon channel|prime video|amazon video/i,"primevideo-card.svg","#00a5df"],[/netflix/i,"apps/netflix.png","#fff"],[/disney/i,"","#073050","D+"],[/apple tv/i,"appletv.svg","#101114"],[/youtube/i,"youtube-card.svg","#fff"],[/hbo max|^max$/i,"","#392994","HBO"],[/paramount/i,"","#155ad7","P+"],[/joyn/i,"","#091833","joyn"],[/rtl/i,"","#155a54","RTL+"],[/wow/i,"","#8234a7","WOW"]];
    var match=rules.find(row=>row[0].test(name))||[null,"","#354e68"];
    return '<i class="serviceMark" style="background:'+match[2]+'">'+(match[1]?'<img alt="" src="icons/'+match[1]+'">':safeText(match[3]||name.slice(0,2).toUpperCase()))+'</i>';
  }

  function movieSearch(text){
    movieTerm=text.slice(0,65);movieRows=[];movieCursor=0;filmZone="keys";filmJump=false;
    filmError=false;filmWait=true;clearTimeout(filmTimer);filmRequest?.abort();
    var seq=++filmSeq;
    paintResults();
    filmTimer=setTimeout(async function(){
      var controller=filmRequest=new AbortController(),timeout=setTimeout(()=>controller.abort(),12500);
      try{
        var rows=await findFilms(movieTerm,controller.signal);
        if(seq!==filmSeq||mode!=="cinema")return;
        movieRows=rows;
      }catch(e){if(seq!==filmSeq||mode!=="cinema")return;filmError=true;}
      finally{clearTimeout(timeout);}
      filmWait=false;
      if(filmJump&&movieRows.length)filmZone="grid";
      filmJump=false;paintResults();
    },movieTerm?380:0);
  }
  function openCinema(){
    mode="cinema";widgetPage.hidden=false;filmZone="keys";filmKey=0;
    renderSearch();movieSearch(movieTerm);
  }
  function cancelCinema(){netflixTry=null;netflixAsk=false;widgetPage.classList.remove("watchPage","artFront");clearFilmArt();++filmSeq;clearTimeout(filmTimer);filmRequest?.abort();filmRequest=null;}
  function showOffers(){
    var movie=movieRows[movieCursor];if(!movie)return;
    filmZone="links";offerCursor=0;
    filmLinks=movie.offers.map(function(o){var item={...o,app:filmApp(o.name)};item.payload=titlePayload(item);return item;}).sort((a,b)=>{
      var rank=o=>(filmTypes.indexOf(o.type)>=3?30:0)+(o.app?0:10)+(/channel/i.test(o.name)?6:/with ads/i.test(o.name)?4:0)+filmTypes.indexOf(o.type);
      return rank(a)-rank(b);
    });
    widgetPage.innerHTML=filmHeader()+
      '<div class="offerView"><section class="movieHero"><div class="filmInfo">'+filmInfo(movie)+'</div></section>'+
      '<section><div class="filmHeading"><h2>Streaming options</h2><small></small></div><div class="offers">'+(filmLinks.length?filmLinks.map((o,i)=>
      '<button data-offer="'+i+'">'+serviceMark(o.name)+'<div><strong>'+safeText(o.name)+'</strong><small>'+(/channel/i.test(o.name)&&o.type==='Subscription'?'Channel add-on':o.type)+(movie.kind==="Series"&&o.seasons?' · Seasons: '+o.seasons:'')+'</small></div>'+
      '<span class="appChoice">Open</span></button>').join(""):'<p>No current offers</p>')+'</div><p class="filmNote"></p></section></div><footer></footer>';
    filmFocus();
  }
  function toResults(){
    if(filmError){movieSearch(movieTerm);filmJump=true;return;}
    if(filmWait){filmJump=true;return;}
    if(movieRows.length){filmZone="grid";filmFocus();}
  }
  function filmType(){
    var l=filmLetters[filmKey];
    if(l==="Results"){
      if(filmError&&movieTerm.trim())launchOffer({url:watchURL(movieTerm,String(prefs.country||"GB").toUpperCase())});
      else toResults();
      return;
    }
    movieSearch(l==="Delete"?"":l==="⌫"?movieTerm.slice(0,-1):movieTerm+(l==="Space"?" ":l));
  }
  function cinemaKey(k){
    if(netflixAsk){netflixAskKey(k);return;}
    if(k===10009){
      if(filmZone==="links"){netflixTry=null;filmZone="grid";renderSearch();}
      else if(filmZone==="grid"){filmZone="keys";filmFocus();}
      else closeWidget();
      return;
    }
    if(filmZone==="links"){
      if(!filmLinks.length)return;
      if(k===13){launchOffer(filmLinks[offerCursor]);return;}
      if(k===39&&hasTizen()&&isNetflix(filmLinks[offerCursor])&&prefs.netflixRoute){prefs.netflixNo=[];netflixLog={};launchNetflix(filmLinks[offerCursor],0);return;}
      if(k===38||k===40){offerCursor=Math.max(0,Math.min(filmLinks.length-1,offerCursor+(k===40?1:-1)));}
    }else if(filmZone==="grid"){
      if(k===13){showOffers();return;}
      if(k===37&&movieCursor%4===0)filmZone="keys";
      else if(k===38&&movieCursor>=4)movieCursor-=4;
      else if(k===40&&Math.floor(movieCursor/4)<Math.floor((movieRows.length-1)/4))movieCursor=Math.min(movieCursor+4,movieRows.length-1);
      else if(k===37)movieCursor--;
      else if(k===39&&movieCursor+1<movieRows.length)movieCursor++;
    }else{
      filmJump=false;
      if(k===13){filmType();return;}
      var bottom=filmKey>=40;
      if((k===39&&(bottom?filmKey===43:filmKey%8===7))||(k===37&&filmKey%(bottom?4:8)===0)||(k===38&&filmKey<8)){toResults();return;}
      if(k===37&&filmKey%(bottom?4:8)>0)filmKey--;
      if(k===39)filmKey++;
      if(k===38&&filmKey>=8)filmKey=bottom?32+(filmKey-40)*2:filmKey-8;
      if(k===40&&!bottom)filmKey=filmKey>=32?40+Math.floor((filmKey-32)/2):filmKey+8;
    }
    filmFocus();
  }
  function cinemaClick(b,e){
    if(b.hasAttribute("data-close")){cinemaKey(10009);return;}
    if(b.dataset.netflix){answerNetflix(b.dataset.netflix==="yes");return;}
    if(netflixAsk)return;
    if(b.hasAttribute("data-filmquery")){filmZone="keys";filmFocus();return;}
    if(b.dataset.filmkey!=null){filmKey=+b.dataset.filmkey;filmType();return;}
    if(b.dataset.film!=null&&!filmWait){movieCursor=+b.dataset.film;showOffers();return;}
    if(b.dataset.offer!=null){
      offerCursor=+b.dataset.offer;var item=filmLinks[offerCursor];
      launchOffer(item);
    }
  }
