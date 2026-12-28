  // Edit home: rooms, the look of the house, and which appliance stands where.
  if(!Array.isArray(prefs.homeItems))prefs.homeItems=[];
  if(!Array.isArray(prefs.homeOut))prefs.homeOut=[];
  if(!prefs.stPlace||typeof prefs.stPlace!=="object")prefs.stPlace={};
  if(prefs.home&&(!Array.isArray(prefs.home.rooms)||prefs.home.rooms.some(function(r){return !roomKinds[r.kind];})))prefs.home=null;
  var sorts={room:"Room",type:"Type",name:"Name",on:"On first",mine:"My order"},homeUndo=null;
  function sortMode(){return sorts[prefs.stSort]?prefs.stSort:prefs.stOrder.length?"mine":"room";}
  function pageDevices(){
    var list=sortedDevices(),mode=sortMode(),rooms=homeRooms().map(function(r){return r.id;}).concat("garden");
    if(mode==="mine")return list;
    function key(d){
      var n=d.name.toLowerCase(),p=housePlanned[d.id];
      if(mode==="room"){var i=p?rooms.indexOf(p.room):-1;return String(i<0?99:i).padStart(2,"0")+n;}
      return mode==="type"?arts[lookOf(d)][0]+n:mode==="on"?(isOn(d)?"0":"1")+n:n;
    }
    return list.map(function(d){return [key(d),d];}).sort(function(a,b){return a[0].localeCompare(b[0]);}).map(function(e){return e[1];});
  }
  // The first change keeps the rooms as they are now; from then on they are yours.
  function homeEdit(){
    if(!prefs.home)prefs.home={rooms:homeRooms().map(function(r){return Object.assign({},r);}),style:"house",facade:0};
    if(!prefs.home.rooms||!prefs.home.rooms.length)prefs.home.rooms=homeRooms();
    return prefs.home;
  }
  function newId(k){return k+Date.now().toString(36)+Math.floor(Math.random()*1296).toString(36);}
  function thingsIn(room){return homeThings().filter(function(t){return housePlanned[t.id]&&housePlanned[t.id].room===room;});}
  function openBuilder(){Object.assign(stView,{build:"rooms",room:"",sheet:null,menu:"",detail:"",look:"",edit:false,shift:"",place:"",focus:"b:open:"+homeRooms()[0].id});stMessage="";paintThings();}
  function closeBuilder(){Object.assign(stView,{build:"",room:"",sheet:null,menu:"",shift:"",place:"",focus:"build"});stMessage="";paintThings();}

  function homeTile(name,picture,title,text,extra){return '<button class="hTile '+(extra||"")+'" data-f="b:'+name+'"><i>'+picture+'</i><strong>'+safeText(title)+'</strong><small>'+safeText(text)+'</small></button>';}
  function thumb(room){var b=roomKinds[room.kind].box;return '<svg class="hThumb" viewBox="0 0 '+b[2]+' '+ROOM_H+'" preserveAspectRatio="xMidYMax slice">'+roomPicture(room,0,0,b[2])+'</svg>';}
  function plural(n,word){return n+" "+word+(n===1?"":"s");}
  function buildPage(){
    var out='<header><div><h1>'+(stView.build==="room"?safeText((roomById(stView.room)||{name:"Outside"}).name):"Edit home")+'</h1><p>'+(stView.build==="room"?"Add, move or connect appliances":prefs.home?"Your own rooms":devices.some(function(d){return d.room;})?"Rooms from SmartThings":"Example rooms")+'</p></div><nav>'+
      (stView.build==="rooms"&&(prefs.home||Object.keys(prefs.stPlace).length||prefs.homeItems.length||prefs.homeOut.length)?'<button data-f="b:auto">'+(stView.sure?"OK again to reset":"Use SmartThings rooms")+'</button>':"")+'<button data-f="b:done">Done</button></nav></header><div class="hRow">';
    if(stView.build==="rooms"){
      out+=homeRooms().map(function(r){return homeTile("open:"+r.id,thumb(r),r.name,plural(thingsIn(r.id).length,"appliance"),"hRoomTile"+(stView.shift===r.id?" moving":""));}).join("")+
        (thingsIn("garden").length?homeTile("open:garden",glyph("M12 21v-6M12 15c-5 0-7-3-7-6s3-6 7-6 7 3 7 6-2 6-7 6Z"),"Outside",plural(thingsIn("garden").length,"appliance")):"")+
        homeTile("addroom",glyph("M12 5v14M5 12h14"),"Add room","","hAdd")+homeTile("facade",glyph("M3 11l9-8 9 8M5 10v11h14V10M10 21v-6h4v6"),"Building",homeStyles[homeStyle()],"hAdd");
    }else{
      out+=thingsIn(stView.room).map(function(t){return homeTile("open:"+t.id,art(typeOf(t),!t.extra&&shownOn(t),t.extra?"":lampTint(t)),t.name,t.extra?"Not connected":arts[typeOf(t)][0],(stView.place===t.id?" moving":""));}).join("")+
        homeTile("additem",glyph("M12 5v14M5 12h14"),"Add appliance","","hAdd");
    }
    return out+'</div><footer><span>'+safeText(stMessage)+'</span><span>'+(stView.shift?"← →　Move　　 ↑ ↓　Other floor　　 OK　Done":stView.place?"← → ↑ ↓　Move　　 OK　Drop here　　 Back　Cancel":"OK　Options　　 Back　"+(stView.build==="room"?"Rooms":"Done"))+'</span></footer>';
  }
  function buildMenu(){
    var id=stView.menu,r=roomById(id),t=!r&&thing(id),row=function(a,l){return '<button data-f="b:'+a+'">'+l+'</button>';};
    if(r)return '<aside class="hMenu"><h2>'+safeText(r.name)+'</h2>'+row("items","Appliances")+row("rename","Name")+row("kind","Type of room")+row("color","Wall colour")+(homeRooms().length>1?row("shift","Move"):"")+(homeRooms().length>1?row("dropRoom",stView.sure?"OK again to remove":"Remove room"):"")+'</aside>';
    if(!t)return "";
    return '<aside class="hMenu"><h2>'+safeText(t.name)+'</h2>'+row("place","Move")+row("look","Change appliance")+row("connect",t.extra?"Connect to a device":"Connected to "+safeText(t.name))+row("dropItem","Remove from house")+'</aside>';
  }
  var homeLetters="ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜß0123456789".split("");
  function buildSheet(){
    var s=stView.sheet,r=roomById(s.id),out="",head=function(a,b){return '<div class="hDetailHead"><div><h2>'+safeText(a)+'</h2><small>'+safeText(b||"")+'</small></div></div>';};
    if(s.kind==="kind")out=head(r?"Type of room":"Add a room","")+'<div class="hLooks two">'+Object.keys(roomKinds).map(function(k){return '<button data-f="b:kind:'+k+'" class="'+(r&&r.kind===k?"chosen":"")+'">'+thumb({kind:k,color:roomKinds[k].wall})+'<span>'+roomKinds[k].name+'</span></button>';}).join("")+'</div>';
    if(s.kind==="name"){
      var names=[];devices.forEach(function(d){if(d.room&&!names.includes(d.room))names.push(d.room);});
      Object.keys(roomKinds).forEach(function(k){if(k!=="other")names.push(roomKinds[k].name);});
      ["Guest room","Toilet","Laundry","Storage","Studio"].forEach(function(n){names.push(n);});
      out=head("Name",r.name)+'<div class="hGroup"><div class="hChips"><button data-f="b:type">Type a name…</button>'+names.filter(function(n,i){return names.indexOf(n)===i;}).map(function(n,i){return '<button data-f="b:name:'+i+'" data-name="'+safeText(n).replace(/"/g,"&quot;")+'" class="'+(r.name===n?"chosen":"")+'">'+safeText(n)+'</button>';}).join("")+'</div></div>';
    }
    if(s.kind==="keys")out=head("Name of the room")+'<div class="hTyped">'+safeText(s.text)+'<i></i></div><div class="hKeys">'+homeLetters.map(function(c){return '<button data-f="b:key:'+c+'">'+(s.text&&!/ $/.test(s.text)?c.toLowerCase():c)+'</button>';}).join("")+'<button class="wide" data-f="b:key:space">Space</button><button class="wide" data-f="b:key:back">Delete</button><button class="wide" data-f="b:key:ok">Save</button></div>';
    if(s.kind==="color")out=head("Wall colour",r.name)+'<div class="hSwatches wrap">'+wallColors.map(function(c,i){return '<button data-f="b:color:'+i+'" class="'+((r.color||roomKinds[r.kind].wall)===c?"chosen":"")+'" style="background:'+c+'"></button>';}).join("")+'</div>';
    if(s.kind==="facade")out=head("Building","")+'<div class="hGroup"><h3>Style</h3><div class="hChips">'+Object.keys(homeStyles).map(function(k){return '<button data-f="b:style:'+k+'" class="'+(homeStyle()===k?"chosen":"")+'">'+homeStyles[k]+'</button>';}).join("")+'</div></div><div class="hGroup"><h3>Colour</h3><div class="hSwatches wrap">'+facades.map(function(c,i){return '<button data-f="b:front:'+i+'" class="'+((prefs.home&&prefs.home.facade||0)===i?"chosen":"")+'" style="background:'+c+'"></button>';}).join("")+'</div></div>';
    if(s.kind==="look")out=head(s.id?"Change appliance":"Add an appliance",s.id?thing(s.id).name:(roomById(stView.room)||{name:"Outside"}).name)+artGroups.map(function(g){return '<h3 class="hLabel">'+g[0]+'</h3><div class="hLooks">'+g[1].map(function(t){return '<button data-f="b:look:'+t+'">'+art(t,true)+'<span>'+arts[t][0]+'</span></button>';}).join("")+'</div>';}).join("");
    if(s.kind==="connect"){
      var t=thing(s.id);
      out=head("Connect to a device",arts[typeOf(t)][0])+'<div class="hList"><button data-f="b:link:" class="'+(t.extra?"chosen":"")+'"><strong>Not connected</strong></button>'+devices.slice().sort(function(a,b){return a.name.localeCompare(b.name);}).map(function(d){return '<button data-f="b:link:'+safeText(d.id)+'" class="'+(d.id===s.id?"chosen":"")+'"><strong>'+safeText(d.name)+'</strong><small>'+safeText([d.room,statusOf(d)].filter(Boolean).join(" · "))+'</small></button>';}).join("")+'</div>';
    }
    return '<aside class="hSheet hScroll"><div class="hDetail">'+out+'</div></aside>';
  }

  function sheet(kind,id,focus){stView.sheet={kind:kind,id:id,from:stView.focus,menu:stView.menu,text:""};stView.menu="";stView.focus=focus||"";}
  function endSheet(focus){var s=stView.sheet;stView.sheet=null;stView.focus=focus||(s&&s.id?"b:open:"+s.id:"b:additem");}
  // Keep a thing where it is now, in a form that survives rooms being moved.
  function pin(id,x,y){
    var L=houseMap,p=housePlanned[id],a=arts[p.type],cy=centerY(a,y),room="garden",at;
    Object.keys(L.boxes).forEach(function(k){var b=L.boxes[k];if(x>=b.x-7&&x<=b.x+b.w+7&&cy>=b.y-9&&cy<=b.y+b.h+9)room=k;});
    if(room==="garden")at={room:room,x:x>960?Math.max(20,x-L.right):Math.min(-20,x-L.left),y:Math.min(0,y-770)};
    else{var b=L.boxes[room],base=b.y+b.h;at={room:room,x:x-b.x-b.w/2,y:Math.min(a[3]==="b"?-10:-20,y-base)};}
    var item=prefs.homeItems.find(function(i){return i.id===id;});
    if(item)Object.assign(item,at);else prefs.stPlace[id]=at;
  }
  function buildAct(name){
    var part=name.split(":")[0],rest=name.slice(part.length+1),id=stView.sheet?stView.sheet.id:stView.menu,h,r,sure=stView.sure;
    stView.sure=false;stMessage="";
    if(name==="done"){if(stView.build==="room"){stView.build="rooms";stView.focus="b:open:"+stView.room;paintThings();}else closeBuilder();return;}
    if(name==="auto"){
      if(!sure)stView.sure=true;
      else{prefs.home=null;prefs.stPlace={};prefs.homeItems=[];prefs.homeOut=[];stView.focus="b:done";stMessage="Rooms and places follow SmartThings again.";}
    }
    if(part==="open")stView.menu=rest==="garden"?"":rest,stView.focus="b:"+(roomById(rest)?"items":"place");
    if(part==="open"&&rest==="garden"){stView.build="room";stView.room="garden";stView.focus="b:additem";}
    if(name==="addroom")sheet("kind","","b:kind:bedroom");
    if(name==="facade")sheet("facade","","b:style:"+homeStyle());
    if(name==="additem"||name==="place")homeEdit();
    if(name==="additem")sheet("look","","b:look:floor");
    if(name==="items"){stView.build="room";stView.room=id;stView.menu="";var first=thingsIn(id)[0];stView.focus=first?"b:open:"+first.id:"b:additem";}
    if(name==="rename")sheet("name",id);
    if(name==="color")sheet("color",id,"b:color:"+Math.max(0,wallColors.indexOf(roomById(id).color)));
    if(part==="kind"&&!rest)sheet("kind",id,"b:kind:"+roomById(id).kind);
    if(name==="look"&&!stView.sheet)sheet("look",id,"b:look:"+typeOf(thing(id)));
    if(name==="connect")sheet("connect",id,"b:link:"+(thing(id).extra?"":id));
    if(name==="type"){stView.sheet.kind="keys";stView.focus="b:key:A";}
    if(name==="shift"){homeEdit();stView.shift=id;stView.menu="";stView.focus="b:open:"+id;}
    if(name==="place"){homeUndo=JSON.stringify([prefs.stPlace,prefs.homeItems]);stView.place=id;stView.menu="";stView.focus="b:open:"+id;}
    if(name==="dropRoom"){
      if(!sure)stView.sure=true;
      else{
        h=homeEdit();h.rooms=h.rooms.filter(function(x){return x.id!==id;});
        prefs.homeItems=prefs.homeItems.filter(function(x){return x.room!==id;});
        Object.keys(prefs.stPlace).forEach(function(k){if(prefs.stPlace[k].room===id)delete prefs.stPlace[k];});
        stView.menu="";stView.focus="b:open:"+h.rooms[0].id;
      }
    }
    if(name==="dropItem"){
      if(prefs.homeItems.some(function(x){return x.id===id;}))prefs.homeItems=prefs.homeItems.filter(function(x){return x.id!==id;});
      else{prefs.homeOut=prefs.homeOut.concat(id);delete prefs.stPlace[id];stMessage="Still in your device list. Add an appliance and connect it to bring it back.";}
      stView.menu="";stView.focus="b:additem";
    }
    if(part==="kind"&&rest){
      h=homeEdit();r=h.rooms.find(function(x){return x.id===id;});
      if(r){if(r.name===roomKinds[r.kind].name)r.name=roomKinds[rest].name;r.kind=rest;r.color=roomKinds[rest].wall;endSheet();}
      else if(h.rooms.length>=10){stMessage="Ten rooms is the most the house can show.";endSheet("b:addroom");}
      else{
        var count=[0,1].map(function(f){return h.rooms.filter(function(x){return (x.floor?1:0)===f;}).length;}),same=h.rooms.filter(function(x){return x.kind===rest;}).length;
        r={id:newId("r"),name:roomKinds[rest].name+(same?" "+(same+1):""),kind:rest,color:same?wallColors[(wallColors.indexOf(roomKinds[rest].wall)+same*3)%wallColors.length]:roomKinds[rest].wall,floor:count[0]>=3&&count[1]<=count[0]?1:0};
        h.rooms.push(r);endSheet("b:open:"+r.id);
      }
    }
    if(part==="name"&&stView.sheet){var chip=things.querySelector('[data-f="b:'+name+'"]');homeEdit().rooms.find(function(x){return x.id===id;}).name=chip.dataset.name;endSheet();}
    if(part==="key"){
      var s=stView.sheet;
      if(rest==="back")s.text=s.text.slice(0,-1);
      else if(rest==="space"){if(s.text&&!/ $/.test(s.text))s.text+=" ";}
      else if(rest==="ok"){if(s.text.trim()){homeEdit().rooms.find(function(x){return x.id===id;}).name=s.text.trim();endSheet();}}
      else if(s.text.length<22)s.text+=s.text&&!/ $/.test(s.text)?rest.toLowerCase():rest;
    }
    if(part==="color"&&rest){homeEdit().rooms.find(function(x){return x.id===id;}).color=wallColors[+rest];}
    if(part==="style")homeEdit().style=rest;
    if(part==="front")homeEdit().facade=+rest;
    if(part==="look"&&rest){
      if(!id){
        var item={id:newId("x"),type:rest,room:stView.room,x:null,y:null};
        prefs.homeItems.push(item);stView.sheet=null;stView.menu=item.id;stView.focus="b:connect";
      }else{
        var own=prefs.homeItems.find(function(x){return x.id===id;});
        if(own)own.type=rest;else prefs.stLook[id]=rest;
        endSheet();
      }
    }
    if(part==="link")connectItem(id,rest);
    savePrefs();paintThings();
  }
  // Connecting puts a device in the place, and gives it the look, of the appliance.
  function connectItem(id,dev){
    var item=prefs.homeItems.find(function(x){return x.id===id;}),p=housePlanned[id];
    if(dev===id||!dev&&item){endSheet();return;}
    pin(id,p.x,p.y);
    var at=Object.assign({},item?{room:item.room,x:item.x,y:item.y}:prefs.stPlace[id]);
    if(item)prefs.homeItems=prefs.homeItems.filter(function(x){return x.id!==id;});
    else{prefs.homeOut=prefs.homeOut.concat(id);delete prefs.stPlace[id];}
    if(dev){
      prefs.stLook[dev]=p.type;prefs.stPlace[dev]=at;
      prefs.homeOut=prefs.homeOut.filter(function(x){return x!==dev;});prefs.stHidden=prefs.stHidden.filter(function(x){return x!==dev;});
      endSheet("b:open:"+dev);
    }else{
      var free=Object.assign({id:newId("x"),type:p.type},at);
      prefs.homeItems.push(free);endSheet("b:open:"+free.id);
    }
  }
  var placeRun=0;
  function buildKey(k){
    var arrow={37:[-1,0],38:[0,-1],39:[1,0],40:[0,1]}[k];
    if(stView.place){
      var id=stView.place,p=housePlanned[id];
      if(arrow&&p){
        // Small steps for a tap, larger ones while the key is held.
        placeRun=Date.now()-(stView.stepAt||0)<220?Math.min(placeRun+1,8):0;stView.stepAt=Date.now();
        var step=8+placeRun*4;
        pin(id,Math.max(-300,Math.min(2220,p.x+arrow[0]*step)),Math.max(houseMap.top-120,Math.min(770,p.y+arrow[1]*step)));
        houseLook();return true;
      }
      if(k===10009){var old=JSON.parse(homeUndo);prefs.stPlace=old[0];prefs.homeItems=old[1];}
      else if(k!==13)return true;
      else if(p)pin(id,p.x,p.y);
      if(k===13&&p)stView.room=housePlan()[id].room;
      stView.place="";savePrefs();paintThings();return true;
    }
    if(stView.shift){
      var rooms=homeEdit().rooms,r=roomById(stView.shift);
      if(arrow&&arrow[1]){
        var target=arrow[1]<0?1:0,left=rooms.filter(function(x){return (x.floor?1:0)!==target;}).length;
        if((r.floor?1:0)!==target){r.floor=target;if(left===1)stMessage="All rooms are on one floor now.";}
      }else if(arrow){
        var row=rooms.filter(function(x){return !x.floor===!r.floor;}),other=row[row.indexOf(r)+arrow[0]];
        if(other){var a=rooms.indexOf(r),b=rooms.indexOf(other);rooms[a]=other;rooms[b]=r;}
      }else stView.shift="";
      savePrefs();paintThings();return true;
    }
    if(k===10009){
      stView.sure=false;
      if(stView.sheet){if(stView.sheet.kind==="keys"){stView.sheet.kind="name";stView.focus="b:type";}else{var s=stView.sheet;stView.sheet=null;stView.menu=s.menu;stView.focus=s.from;}}
      else if(stView.menu){stView.focus="b:open:"+stView.menu;stView.menu="";}
      else{buildAct("done");return true;}
      paintThings();return true;
    }
    if(k===13){buildAct(stView.focus.slice(2));return true;}
    if(stView.sheet&&stView.sheet.kind==="keys"&&(k>=65&&k<=90||k>=48&&k<=57)){buildAct("key:"+String.fromCharCode(k));return true;}
    if(stView.sure){stView.sure=false;moveFocus(things,stView,k);paintThings();return true;}
    return moveFocus(things,stView,k);
  }
