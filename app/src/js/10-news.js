  var sections=function(){return ["Latest"].concat(prefs.sections.map(function(k){return sources[k].label;}));};
  function groupName(k){return newsTopics[k]||countryName(k);}
  // Edit news: first the topics and countries, then the sources of one of them.
  var newsCursor=0,newsDraft=[],newsOpen="",newsGroups=[],newsBack=0;
  function newsKnown(){return newsCatalog.concat(CONFIG.newsCustom||[]);}
  function editSections(){
    editNews=true;newsCursor=0;newsOpen="";newsDraft=prefs.newsIds.slice();
    newsGroups=Array.from(new Set(newsKnown().map(function(n){return n.group;})));
    var topics=newsGroups.filter(function(k){return newsTopics[k];}),rest=newsGroups.filter(function(k){return !newsTopics[k];});
    newsGroups=topics.concat(rest.sort(function(a,b){return (b===prefs.country)-(a===prefs.country)||groupName(a).localeCompare(groupName(b),LANG);}));
    drawSections();
  }
  function newsTiles(){
    if(newsOpen)return newsKnown().filter(function(n){return n.group===newsOpen;}).map(function(n){return {on:newsDraft.includes(n.id),id:n.id,title:n.name,text:LANGUAGES[n.lang]||languageName(n.lang)};});
    return newsGroups.map(function(k){
      var all=newsKnown().filter(function(n){return n.group===k;}),on=all.filter(function(n){return newsDraft.includes(n.id);});
      return {on:on.length>0,group:k,title:groupName(k),text:(on.length?on:all).map(function(n){return n.name;}).join(" · ")};
    });
  }
  function drawSections(){
    var tiles=newsTiles(),page=Math.floor(newsCursor/12),pages=Math.ceil((tiles.length+1)/12);
    tiles.push({save:true,title:newsOpen?"Done":"Save changes",text:String(newsDraft.length)});
    paper.innerHTML='<header><button class="paperBack" data-action="cancel">←</button><h1>'+(newsOpen?safeText(groupName(newsOpen)):"Edit news")+'</h1><div class="paperDate">'+(pages>1?(page+1)+" / "+pages:"")+'</div></header><p>'+(newsOpen?"Choose the sources you want to follow.":"Choose a topic or country. Stories appear in their original language.")+'</p><div class="sectionChoices">'+
      tiles.slice(page*12,page*12+12).map(function(t,j){var i=page*12+j;
        return '<button data-section="'+i+'" class="'+(t.save?"applySections ":"")+(t.on?"checked ":"")+(i===newsCursor?"active":"")+'">'+(t.save?"":'<i>'+(t.on?"✓":newsOpen?"+":"›")+'</i>')+'<strong>'+safeText(t.title)+'</strong><span>'+safeText(t.text)+'</span></button>';
      }).join("")+'</div><footer><div>'+(newsDraft.length?"OK &nbsp; Select":"Choose at least one source")+'</div><div>Back &nbsp; '+(newsOpen?"Return":"Cancel")+'</div></footer>';
  }
  function closeGroup(){newsOpen="";newsCursor=newsBack;drawSections();}
  function sectionKey(k){
    var tiles=newsTiles(),last=tiles.length;
    if(k===10009){if(newsOpen)closeGroup();else{editNews=false;drawPaper();}return;}
    if(k===37||k===39||k===38||k===40)newsCursor=Math.max(0,Math.min(last,newsCursor+({37:-1,39:1,38:-4,40:4})[k]));
    if(k===13){
      var tile=tiles[newsCursor];
      if(tile&&tile.group){newsBack=newsCursor;newsOpen=tile.group;newsCursor=0;}
      else if(tile)newsDraft=newsDraft.includes(tile.id)?newsDraft.filter(function(n){return n!==tile.id;}):newsDraft.concat(tile.id);
      else if(newsOpen){closeGroup();return;}
      else if(newsDraft.length){
        prefs.newsIds=newsDraft;applyNews();savePrefs();
        editNews=false;paperIndex=paperTab=0;tabFocus=false;pickNews();drawPaper();updateNews(true);return;
      }
    }
    drawSections();
  }
  function safePicture(raw){
    try{var u=new URL(raw);return u.protocol==="https:"&&!/tracking|pixel/i.test(u.pathname)?u.href:"";}catch(e){return "";}
  }
  // Delay HTML parsing until the user actually views this story.
  function articleData(it,source){
    return {title:it.title,time:it.time,url:it.url,image:safePicture(it.image),rawSummary:it.rawSummary,rawBody:"",key:source.group,publisher:source.name,lang:source.lang,
      area:sources[source.group].label.toUpperCase(),urgent:/^(eilmeldung|breaking( news)?|urgent|última hora|pilne)\b/i.test(it.title)&&Date.now()-it.time<3600000};
  }
  function prepareStory(a){
    if(!a||a.rawSummary===undefined)return;
    var t=document.createElement("template");
    t.innerHTML=a.rawSummary;
    a.summary=t.content.textContent.trim();
    var src=t.content.querySelector("img");
    if(a.rawBody){t.innerHTML=a.rawBody;src=t.content.querySelector("img")||src;}
    if(!a.image&&src)a.image=safePicture(src.getAttribute("src"));
    a.caption=src?.getAttribute("alt")||"";
    a.rawBody=a.rawSummary=undefined;
  }
  function pickNews(){
    var cutoff=Date.now()-86400000,seen=new Set();
    stories=(paperTab>0?[prefs.sections[paperTab-1]]:prefs.sections).flatMap(function(k){return feeds[k]||[];}).filter(function(a){
      if(!a.url||seen.has(a.url)||a.time<=cutoff)return false;
      seen.add(a.url);return true;
    }).sort(function(a,b){return Number(b.urgent)-Number(a.urgent)||b.time-a.time;});
    paperIndex=Math.min(paperIndex,Math.max(0,stories.length-1));
  }
  function openPaper(){
    paperOpen=true;paper.hidden=false;paperTab=0;paperDetail=false;paperIndex=0;tabFocus=false;editNews=false;
    pickNews();drawPaper();
    if(!pendingNews&&(prefs.sections.some(k=>!feeds[k])||Date.now()-newsAt>300000))updateNews(true);
  }
  function coverImages(){
    paper.querySelectorAll("[data-cover]").forEach(function(n){
      var a=stories[+n.dataset.cover];if(!a)return;
      readArticle(a.url).then(function(data){
        a.image=safePicture(data.img);if(!a.image||!n.isConnected)return;
        var img=new Image();img.referrerPolicy="no-referrer";img.src=a.image;img.onerror=function(){img.remove();};n.replaceWith(img);
      }).catch(function(){}).finally(function(){if(!a.image)n.parentNode?.classList.remove("wait");});
    });
  }

  function exitPaper(){
    if(paperDetail){stopArticle();paperDetail=false;drawPaper();return;}
    paperOpen=false;paper.hidden=true;paper.innerHTML="";
    paintFocus();
  }
  function photo(a,large){
    if(!a.image)return !paperDetail?'<span data-cover="'+stories.indexOf(a)+'"></span>':"";
    var u=new URL(a.image);if(u.hostname==="images.tagesschau.de")u.searchParams.set("width",large?"1280":"512");
    return '<img src="'+safeText(u.href)+'" alt="" referrerpolicy="no-referrer" decoding="async">';
  }
  function photoURL(a){return photo(a,false).match(/src="([^"]+)"/)?.[1].replace(/&amp;/g,"&");}
  function storyMeta(a){
    return '<div class="meta">'+(a.urgent?'BREAKING · ':'')+a.area+'<span>'+(localDate.format(a.time)===localDate.format(Date.now())?"":"Yesterday · ")+localClock.format(a.time)+'</span></div>';
  }
  var readerMemory=new Map(),articleRequest=null;
  function stopArticle(){
    if(articleRequest)articleRequest.abort();
    articleRequest=null;
  }
  function parseArticle(html,entry){
    var template=document.createElement("template");
    template.innerHTML=html;
    var doc=template.content,article=doc.querySelector("article,main"),blocks=[],author="";
    function clean(text){return (text||"").replace(/\s+/g," ").trim();}
    if(article){
      var root=article.querySelector(".article-content,.news__description,#storytext,[data-testid=article-body]");
      if(root){
        root.querySelectorAll("script,style,aside,figure,nav,.caption,.credit,.article-content__inline-block,.embed,.news__rndvod,.news__author").forEach(n=>n.remove());
        root.querySelectorAll("p,h2,h3,li").forEach(n=>{
          if(n.matches("li")&&n.querySelector("p,li"))return;
          var t=clean(n.textContent);if(t&&t!==blocks.at(-1)?.text&&!/^ZOBACZ:/i.test(t))blocks.push({kind:n.matches("h2,h3")?"h3":"p",text:t});
        });
      }
    }
    if(article&&!blocks.length){
      article.querySelectorAll("script,style,noscript,button,svg").forEach(function(n){n.remove();});
      article.querySelectorAll(".article-head__shorttext,.textabsatz,.meldung__subhead,blockquote,ul.textliste li,ol.textliste li").forEach(function(n){
        if(n.parentElement.closest(".textabsatz,blockquote")||n.closest("aside,nav,footer"))return;
        var text=clean(n.textContent);if(!text)return;
        var kind=n.matches(".meldung__subhead")?"h3":n.matches(".article-head__shorttext")?"strong":n.matches("blockquote")?"blockquote":"p";
        blocks.push({kind:kind,text:(n.matches("li")?"• ":"")+text});
      });
    }
    doc.querySelectorAll('script[type="application/ld+json"]').forEach(function(node){
      try{
        var meta=JSON.parse(node.textContent);
        if(!meta.articleBody||typeof meta.articleBody!=="string")return;
        if(meta.author)author=[].concat(meta.author).map(function(x){return typeof x==="string"?x:x.name;}).filter(Boolean).join(", ");
        if(!blocks.some(function(b){return b.kind==="p";})){
          blocks=meta.articleBody.split(/\n+/).map(function(text){return {kind:"p",text:clean(text)};}).filter(function(b){return b.text;});
        }
      }catch(ignore){}
    });
    if(article&&!blocks.length&&entry.key!=="stock"){
      article.querySelectorAll("p").forEach(function(n){
        var t=clean(n.textContent);
        if(t.length>45&&!n.closest("aside,nav,footer,header,figure,form"))blocks.push({kind:"p",text:t});
      });
    }
    if(!blocks.some(function(b){return b.kind==="p";}))throw Error("No readable article");
    return {audioBrief:entry.key==="US"&&article?.querySelector(".resaudio")&&blocks.map(b=>b.text).join(" ").length<650,blocks:blocks,author:author,when:Date.now(),offset:0};
  }
  function renderArticle(a){
    stopArticle();
    var body=paper.querySelector(".readingPane"),bar=paper.querySelector(".progressFill"),number=paper.querySelector(".progressNumber");
    function paint(data){
      if(!body.isConnected)return;
      body.textContent="";
      if(data.author){
        var by=document.createElement("div");by.className="byline";by.textContent=data.author;body.appendChild(by);
      }
      data.blocks.forEach(function(block){
        var n=document.createElement(block.kind);n.textContent=block.text;body.appendChild(n);
      });
      var end=document.createElement("div");end.className="articleEnd";end.textContent=a.publisher+(data.audioBrief?" · Audio story · Short text available":"");body.appendChild(end);
      function sync(){
        var max=body.scrollHeight-body.clientHeight;
        data.offset=body.scrollTop;
        var percent=max<=0||max-data.offset<2?100:Math.floor(data.offset*100/max);
        number.textContent=percent+"%";bar.style.transform="scaleX("+percent/100+")";
      }
      body.onscroll=sync;body.scrollTop=data.offset;sync();
    }
    var saved=readerMemory.get(a.url);
    if(saved&&Date.now()-saved.when<600000){paint(saved);return;}
    var controller=articleRequest=new AbortController(),timer=setTimeout(function(){controller.abort();},12000);
    readArticle(a.url).then(function(html){
      if(!body.isConnected||controller.signal.aborted)return;
      var data=parseArticle(html.body,a);
      if(readerMemory.size>=24)readerMemory.delete(readerMemory.keys().next().value);
      readerMemory.set(a.url,data);paint(data);
    }).catch(function(){
      if(!body.isConnected)return;
      body.innerHTML='<strong></strong><p class="unavailable">Full text unavailable. Showing the feed summary.</p><button data-action="retry">Retry · OK</button>';
      body.firstChild.textContent=a.summary;
      number.textContent="Summary";
    }).finally(function(){clearTimeout(timer);if(articleRequest===controller)articleRequest=null;});
  }
  function scrollArticle(key){
    var pane=paper.querySelector(".readingPane");
    if(!pane)return;
    if(key===13&&pane.querySelector("button")){drawPaper();return;}
    var step=key===38?-150:key===40?150:key===33?-pane.clientHeight*.85:key===34||key===13?pane.clientHeight*.85:0;
    if(key===36)pane.scrollTop=0;
    else if(key===35)pane.scrollTop=pane.scrollHeight;
    else pane.scrollTop+=step;
    if(pane.onscroll)pane.onscroll();
  }

  function waitingCard(kind){return '<div class="storyCard '+kind+'"><figure class="wait"></figure><div>'+skeleton("skelShort")+skeleton("skelLine",2)+'</div></div>';}
  function drawPaper(){
    if(!paperOpen||editNews)return;
    var a=stories[paperIndex],today=new Date().toLocaleDateString(LOCALE,{weekday:"long",day:"numeric",month:"long"});
    if(paperDetail)prepareStory(a);
    var out='<header><button class="paperBack" data-action="back" aria-label="Back">←</button><h1>'+(paperDetail?"News":"Latest news")+'</h1><div class="paperDate">'+today+'</div>';
    if(!paperDetail){
      out+='<nav>'+sections().map(function(label,i){return '<button data-category="'+i+'" class="'+(paperTab===i?(tabFocus?"tabActive":"tabOn"):"")+'">'+label+'</button>';}).join("")+'</nav>';
    }
    if(!paperDetail)out+='<button data-action="edit" class="editNews '+(tabFocus&&paperTab===-1?'tabActive':'')+'"><img src="icons/edit.svg"> Edit news</button>';
    out+='</header>';
    if(!a&&pendingNews){
      out+='<div class="edition" aria-label="Loading news">'+["lead","side","side","side"].map(waitingCard).join("")+'</div>';
    }else if(!a){
      out+='<div class="paperEmpty"><h2>'+(failedFeeds.length?'Could not load news. Check the internet connection.':'No stories in the last 24 hours')+'</h2><button data-action="refresh">Refresh news</button></div>';
    }else if(paperDetail){
      out+='<div class="articleLayout"><aside>'+storyMeta(a)+'<h2>'+safeText(a.title)+'</h2><figure'+(a.image?' class="wait"':'')+'>'+photo(a,true)+'</figure><figcaption>'+safeText(a.caption)+'</figcaption></aside><div class="readingPane" lang="'+a.lang+'" role="article" tabindex="0">'+skeleton("skelText",9)+'</div></div>';
    }else{
      var start=Math.floor(paperIndex/4)*4,subset=stories.slice(start,start+4);
      out+='<div class="edition">';
      subset.forEach(function(item,i){
        prepareStory(item);var index=start+i;
        out+='<button data-article="'+index+'" class="storyCard '+(i===0?"lead":"side")+(index===paperIndex&&!tabFocus?" reading":"")+'"><figure class="wait">'+photo(item,i===0)+'</figure><div>'+storyMeta(item)+'<h2>'+safeText(item.title)+'</h2>'+(i===0?'<p>'+safeText(item.summary)+'</p>':'')+'</div></button>';
      });
      // Publishers that are still answering keep their place on the page.
      if(pendingNews)for(var w=subset.length;w<4;w++)out+=waitingCard("side");
      out+='</div>';
    }
    out+='<footer><div>'+safeText(paperDetail?a.publisher:failedFeeds.length?"Unavailable · "+failedFeeds.map(k=>sources[k].label).join(", "):"↑   Sections")+'</div>';
    if(paperDetail)out+='<div class="readingProgress"><div><div class="progressFill"></div></div><span class="progressNumber">–</span></div>';
    if(!paperDetail&&stories.length)out+='<div class="pageNav"><button data-action="prev" '+(paperIndex<4?'disabled':'')+'>‹</button> '+(Math.floor(paperIndex/4)+1)+' / '+Math.ceil(stories.length/4)+' <button data-action="next" '+(paperIndex+4>=stories.length&&Math.floor(paperIndex/4)===Math.floor((stories.length-1)/4)?'disabled':'')+'>›</button></div>';
    out+='<div>'+(paperDetail?'↑ ↓ &nbsp; Scroll &nbsp; &nbsp; OK &nbsp; Page down &nbsp; &nbsp; ← → &nbsp; Story':tabFocus?'← → &nbsp; Section &nbsp; &nbsp; ↓ &nbsp; Stories':'↑ ↓ &nbsp; Browse &nbsp; &nbsp; OK &nbsp; Read')+' &nbsp; &nbsp; Back &nbsp; Return</div></footer>';
    var previous=paper.querySelector('.readingPane');
    if(previous&&previous.onscroll){previous.onscroll();previous.onscroll=null;}
    paper.innerHTML=out;coverImages();
    if(!paperDetail&&a){
      var following=stories.slice(start+4,start+8);
      following.forEach(prepareStory);
      preload(following.filter(function(item){return item.image;}).map(photoURL));
    }
    if(paperDetail&&a)renderArticle(a);
    paper.querySelectorAll("img").forEach(function(img){img.onerror=function(){img.remove();};});
  }
  function newsSection(i){paperTab=i;paperIndex=0;pickNews();drawPaper();}
  function newsKey(key){
    var oldIndex=paperIndex,wasOnTabs=tabFocus;
    if(editNews){sectionKey(key);return;}
    if(key===69&&!paperDetail){editSections();return;}
    if(key===10009){exitPaper();return;}
    if(paperDetail){
      if(key!==37&&key!==39){scrollArticle(key);return;}
      if((key===37&&paperIndex===0)||(key===39&&paperIndex===stories.length-1))return;
      if(key===37||key===39)paperIndex=Math.max(0,Math.min(stories.length-1,paperIndex+(key===37?-1:1)));
    }else if(tabFocus){
      if(key===37||key===39){var count=sections().length;var next=paperTab+(key===37?-1:1);if(next>=count)next=-1;if(next< -1)next=count-1;if(next===-1){paperTab=-1;drawPaper();}else newsSection(next);return;}
      if(paperTab===-1){if(key===13){paperTab=0;editSections();}else if(key===40){tabFocus=false;newsSection(0);}return;}
      if(key===40||key===13)tabFocus=false;
    }else if(key===13){
      if(!stories.length){updateNews(true);return;}paperDetail=true;
    }else if(key===38&&paperIndex%4===0){tabFocus=true;}
    else if(key===37||key===38)paperIndex=Math.max(0,paperIndex-1);
    else if(key===39||key===40)paperIndex=Math.min(Math.max(0,stories.length-1),paperIndex+1);
    else return;
    // A move within this page changes focus only. Preserve decoded photos and pending covers.
    if(!paperDetail&&!tabFocus&&!wasOnTabs&&Math.floor(oldIndex/4)===Math.floor(paperIndex/4)){
      if(oldIndex!==paperIndex){
        paper.querySelector('[data-article="'+oldIndex+'"]')?.classList.remove("reading");
        paper.querySelector('[data-article="'+paperIndex+'"]')?.classList.add("reading");
      }
      return;
    }
    drawPaper();
  }
  paper.addEventListener("click",function(e){
    var el=e.target.closest("button");if(!el)return;
    var d=el.dataset;
    if(d.action==="edit"){paperTab=Math.max(0,paperTab);editSections();return;}
    if(d.action==="cancel"){sectionKey(10009);return;}
    if(d.section!=null){newsCursor=+d.section;sectionKey(13);return;}
    if(d.action==="retry"){drawPaper();return;}
    if(d.action==="back"){exitPaper();return;}
    if(d.action==="refresh"){updateNews(true);return;}
    tabFocus=false;
    if(d.category!=null){newsSection(+d.category);return;}
    if(d.article!=null){paperIndex=+d.article;paperDetail=true;}
    if(d.action==="prev"||d.action==="next")paperIndex=4*(Math.floor(paperIndex/4)+(d.action==="next"?1:-1));
    drawPaper();
  });
