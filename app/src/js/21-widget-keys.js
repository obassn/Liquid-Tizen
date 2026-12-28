  function widgetKey(key){
    if(mode==="cinema"){cinemaKey(key);return;}
    if(mode==="search"){searchKey(key);return;}
    if(mode==="picker"){pickerKey(key);return;}
    if(mode==="stockNews"){stockNewsKey(key);return;}
    if(mode==="stock"&&stockFocus){
      if(key===37||key===10009)focusHeadline(-1);
      else if(key===38||key===40)focusHeadline(Math.max(0,storyCursor+(key===40?1:-1)));
      else if(key===13||key===39)openStockNews(storyCursor);
      return;
    }
    if(mode==="stock"&&(key===78||key===38&&barIndex<0)){focusHeadline(storyCursor);return;}
    if(mode==="stock"&&key===69){openWidget(true);return;}
    if(key===10009){closeWidget();return;}
    var step=key===37?-1:key===39?1:0;
    if(mode==="edit"){
      if(selected<0){
        if(key===13){mode="search";keyPos=0;typedSearch=false;findStock("");return;}
        if(key===40)selected=0;
      }else if(key===38&&selected<3)selected=-1;
      else selected=Math.max(0,Math.min(widgetKeys.length,selected+step+(key===38?-3:key===40?3:0)));
      if(key===13){
        var id=widgetKeys[selected];
        if(id)draft=draft.includes(id)?draft.filter(x=>x!==id):draft.concat(id);
        else if(draft.length){prefs.following=Object.fromEntries(draft.filter(id=>!widgetKeys.includes(id)).map(id=>[id,marketNames[id]]));prefs.widgets=chosen=draft.slice();wi=0;savePrefs();closeWidget();return;}
      }
    }else if(mode==="stock"){
      var count=Number(widgetPage.querySelector("[data-bars]")?.dataset.bars||0);
      if(step&&barIndex<0){rangeChange(span+step);return;}
      if(step)barIndex=Math.max(0,Math.min(count-1,barIndex+step));
      if(key===38||key===40){sessionChange(sessionFilter+(key===38?-1:1));return;}
      if(key===13){
        if(!count){loadDay(chosen[wi],true);quote(chosen[wi],true);}
        else barIndex=barIndex<0?count-1:-1;
      }
    }
    else if(mode==="clock"){clockOffset=key===13?0:Math.min(24,Math.max(-24,clockOffset+step));}
    else if(mode==="timer"){
      timerFocus=Math.max(0,Math.min(3,timerFocus+step));
      if(key===13){
        if(timerFocus===1){if(!remaining)remaining=minutes*60;until=until?0:Date.now()+remaining*1000;}
        else{minutes=Math.max(1,Math.min(99,minutes+(timerFocus===0?-1:timerFocus===2?1:0)));until=0;remaining=minutes*60;}
        runTimer();
      }
    }
    paintWidgetPage();
  }
  widgetPage.addEventListener("click",function(e){
    if(mode==="cinema"){var button=e.target.closest("button");if(button)cinemaClick(button,e);return;}
    var item=e.target.closest("[data-read-stock]");
    if(item){openStockNews(+item.dataset.readStock);return;}
    if(mode==="stockNews"){
      if(e.target.closest("[data-close]"))stockNewsKey(10009);
      return;
    }
    if(mode==="stock"&&stockFocus&&e.target.closest(".marketMain"))focusHeadline(-1);
    var graph=e.target.closest("[data-bars]");
    if(graph){var rect=graph.getBoundingClientRect();barIndex=Math.round((e.clientX-rect.left)/rect.width*(+graph.dataset.bars-1));paintWidgetPage();return;}
    var b=e.target.closest("button");if(!b)return;
    if(b.dataset.pick!=null){pickerAt=+b.dataset.pick;pickerKey(13);return;}
    if(b.hasAttribute("data-close")){if(mode==="search")leaveSearch();else if(mode==="picker")leavePicker();else closeWidget();return;}
    if(b.hasAttribute("data-done")){leaveSearch();return;}
    if(b.hasAttribute("data-find")){selected=-1;widgetKey(13);return;}
    if(b.dataset.letter!=null){doneFocused=false;typedSearch=false;keyPos=+b.dataset.letter;matchPos=-1;searchKey(13);return;}
    if(b.dataset.match!=null){doneFocused=false;matchPos=+b.dataset.match;searchKey(13);return;}
    if(b.dataset.session!=null){sessionChange(+b.dataset.session);return;}
    if(b.dataset.range!=null){rangeChange(+b.dataset.range);}
    if(b.dataset.choice!=null){selected=+b.dataset.choice;widgetKey(13);}
    if(b.dataset.timer!=null){timerFocus=+b.dataset.timer;widgetKey(13);}
  });
  function hoverWidgets(){if(!widgetHover){widgetHover=true;scheduleRotation();}}
  widget.addEventListener("pointerenter",hoverWidgets);
  widget.addEventListener("pointermove",hoverWidgets);
  widget.addEventListener("pointerleave",function(){widgetHover=false;scheduleRotation();});
  widget.addEventListener("click",function(e){
    var b=e.target.closest("button");editWidgetFocus=!!b?.hasAttribute("data-edit");state.zone="widget";paintFocus();
    if(b?.dataset.wid!=null){wi=+b.dataset.wid;paintWidget();return;}
    if(b?.dataset.roll){roll(+b.dataset.roll);return;}
    openWidget(!!b?.hasAttribute("data-edit"));
  });
  var second=0;
  function runTimer(){clearInterval(second);second=until?setInterval(countDown,1000):0;}
  function countDown(){
    if(until){remaining=Math.max(0,Math.ceil((until-Date.now())/1000));if(!remaining){until=0;runTimer();toast("Time’s up");}if(mode==="timer")paintWidgetPage();if(chosen[wi]==="timer")paintWidget();}
  }
  function widgetMinute(){if(mode?mode==="stock"&&barIndex<0:!homeCovered())paintWidget();if(mode==="clock")paintWidgetPage();}
  onLater(function(){paintWidget();scheduleRotation();});
