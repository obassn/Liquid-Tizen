  // Language and country lists, opened from Settings.
  var pickerKind="",pickerAt=0,pickerRows=[];
  function openPicker(kind){
    widgetPage.hidden=false;
    if(kind==="place"){findKind="place";mode="search";keyPos=0;typedSearch=false;findStock("");return;}
    mode="picker";pickerKind=kind;
    pickerRows=kind==="language"?[["","Same as TV"]].concat(Object.entries(LANGUAGES)):watchCountries.map(function(c){return [c,countryName(c)];}).sort(function(a,b){return a[1].localeCompare(b[1],LANG);});
    var now=kind==="language"?prefs.lang||"":prefs.country;
    pickerAt=Math.max(0,pickerRows.findIndex(function(r){return r[0]===now;}));
    drawPicker();
  }
  function drawPicker(){
    var now=pickerKind==="language"?prefs.lang||"":prefs.country,page=Math.floor(pickerAt/20),pages=Math.ceil(pickerRows.length/20);
    widgetPage.innerHTML='<header><button data-close>←</button><h1>'+(pickerKind==="language"?"Language":"Country")+' <span>'+(pages>1?(page+1)+" / "+pages:"")+'</span></h1></header><div class="widgetChoices pickerList">'+
      pickerRows.slice(page*20,page*20+20).map(function(r,j){var i=page*20+j;return '<button data-pick="'+i+'" class="'+(i===pickerAt?"active ":"")+(r[0]===now?"added":"")+'">'+safeText(r[1])+'</button>';}).join("")+'</div><footer>OK &nbsp; Select &nbsp; &nbsp; Back &nbsp; Return</footer>';
  }
  function pickerKey(key){
    if(key===10009){leavePicker();return;}
    if(key===13){
      var id=pickerRows[pickerAt][0];
      if(pickerKind==="language"){
        prefs.lang=id;savePrefs();
        try{id?localStorage.setItem("home-lang",id):localStorage.removeItem("home-lang");}catch(e){}
        window.location.reload();return;
      }
      prefs.country=id;savePrefs();movieRows=[];leavePicker();return;
    }
    pickerAt=Math.max(0,Math.min(pickerRows.length-1,pickerAt+({37:-1,38:-4,39:1,40:4}[key]||0)));
    drawPicker();
  }
  function leavePicker(){
    var from=mode==="picker"?8:0;
    closeWidget();group=from;row=0;notice="";state.controlsOpen=true;el.controls.hidden=false;renderControls();
  }
