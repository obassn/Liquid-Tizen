  // The house behind the SmartThings page: a flat drawing with one picture per appliance.
  // Every device stands in its room, shows whether it is on, and the camera moves to the selected one.
  function R(x,y,w,h,fill,r){return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+(r||0)+'" fill="'+fill+'"/>';}
  function C(x,y,r,fill){return '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'"/>';}
  function P(d,fill){return '<path d="'+d+'" fill="'+fill+'"/>';}
  function S(d,stroke,width){return '<path d="'+d+'" fill="none" stroke="'+stroke+'" stroke-width="'+(width||2)+'" stroke-linecap="round" stroke-linejoin="round"/>';}
  function times(n,f){return Array.from({length:n},function(_,i){return f(i);}).join("");}
  var LC="var(--lc)";
  function front(extra){return R(0,0,64,84,"#c9d2e4",6)+R(0,0,64,16,"#aab6ce",6)+C(54,8,3,"#6d7a98")+(extra||"");}
  // [label, width, height, anchor (b = stands, t = hangs, c = centred), picture, picture when on, light [x, y, size]]
  var arts={
    hanging:["Hanging lamp",70,104,"t",S("M35 0V56","#454d6e",2.5)+P("M35 52C15 52 3 68 2 88h66C67 68 55 52 35 52Z","#737ca3")+P("M22 88h26a13 10 0 01-26 0Z","#949dbf"),P("M35 52C15 52 3 68 2 88h66C67 68 55 52 35 52Z",LC)+P("M22 88h26a13 10 0 01-26 0Z","#fff"),[35,96,430]],
    ceiling:["Ceiling light",96,20,"t",R(28,0,40,5,"#454d6e")+P("M4 5h88C88 22 8 22 4 5Z","#8790b3"),P("M4 5h88C88 22 8 22 4 5Z",LC)+P("M22 7h52c-6 7-46 7-52 0Z","#fff"),[48,16,460]],
    floor:["Sofa lamp",70,170,"b",R(33,48,4,116,"#454d6e")+R(16,163,38,7,"#454d6e",3)+P("M18 6h34l15 48H3Z","#7c84a8"),P("M18 6h34l15 48H3Z",LC)+P("M25 14h20l7 34H18Z","#ffffff70"),[35,40,400]],
    bed:["Bed lamp",46,56,"b",R(21,28,4,22,"#59618a")+R(10,49,26,7,"#59618a",3)+P("M3 30a20 26 0 0140 0Z","#7c84a8"),P("M3 30a20 26 0 0140 0Z",LC)+P("M14 28a10 16 0 0118 0Z","#ffffff80"),[23,24,300]],
    table:["Table lamp",54,72,"b",P("M22 34h10c2 9 9 12 9 22s-6 16-14 16-14-6-14-16 7-13 9-22Z","#3f8f94")+P("M15 2h24l13 34H2Z","#7c84a8"),P("M15 2h24l13 34H2Z",LC)+P("M20 8h14l6 23H14Z","#ffffff70"),[27,26,320]],
    desk:["Desk lamp",66,72,"b",R(6,66,32,6,"#454d6e",3)+S("M22 66L10 38 36 18","#59618a",4)+P("M32 6l26 14-13 18-22-16Z","#7c84a8"),P("M32 6l26 14-13 18-22-16Z",LC)+C(47,28,6,"#fff"),[50,32,300]],
    wall:["Wall light",40,56,"c",R(15,14,10,28,"#454d6e",4)+P("M8 12h24l6 32H2Z","#7c84a8"),P("M8 12h24l6 32H2Z",LC)+P("M15 18h10l3 20H12Z","#ffffff80"),[20,28,300]],
    strip:["LED strip",190,12,"c",R(0,3,190,6,"#59618a",3),R(0,2,190,8,LC,4)+R(6,5,178,2,"#fff",1),[95,6,360]],
    string:["String lights",200,44,"t",S("M0 4Q50 40 100 14T200 6","#454d6e",2)+times(8,function(i){return C(14+i*25,[15,23,26,22,20,25,24,14][i],5,"#7c84a8");}),times(8,function(i){return C(14+i*25,[15,23,26,22,20,25,24,14][i],6,["#ffd45e","#ff7b7b","#7be0a0","#7cc4ff"][i%4]);}),[100,22,320]],
    tree:["Christmas tree",104,150,"b",R(44,130,16,20,"#7a5138")+P("M52 8l28 44H24Z","#2f7d5b")+P("M52 34l38 54H14Z","#2a7152")+P("M52 64l48 68H4Z","#256548")+C(40,48,4,"#7c84a8")+C(64,72,4,"#7c84a8")+C(34,84,4,"#7c84a8")+C(72,112,4,"#7c84a8")+C(34,118,4,"#7c84a8")+P("M52 0l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Z","#a99a6b"),P("M52 0l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Z","#ffe07a")+C(40,48,5,"#ff7b7b")+C(64,72,5,"#ffd45e")+C(34,84,5,"#7cc4ff")+C(72,112,5,"#ff9ad5")+C(34,118,5,"#ffd45e"),[52,72,380]],
    garden:["Garden light",34,104,"b",R(15,40,4,64,"#454d6e")+R(5,12,24,30,"#7c84a8",4)+P("M2 12h30L17 0Z","#454d6e"),R(5,12,24,30,LC,4)+R(12,17,10,20,"#fff",4),[17,27,360]],
    tv:["TV",124,79,"b",'<g transform="scale(.838)">'+R(0,0,148,84,"#0f1320",5)+R(4,4,140,76,"#262e47",2)+P("M4 80L70 4h32L26 80Z","#2f3854")+R(52,84,44,4,"#0f1320")+R(38,88,72,5,"#0f1320",2)+"</g>",'<g transform="scale(.838)">'+R(4,4,140,76,"#3f7df0",2)+C(108,28,11,"#ffe08a")+P("M4 62l34-30 26 24 22-16 58 40H4Z","#2d56b8")+P("M4 80V68q36-14 70 0t70-4v16Z","#173a86")+"</g>",[62,35,360,"#6ea2ff"]],
    projector:["Projector",62,30,"b",R(0,4,62,22,"#d4dae8",6)+C(46,15,8,"#59618a")+R(8,26,8,4,"#59618a")+R(46,26,8,4,"#59618a"),C(46,15,6,"#bfe0ff")+C(10,11,2.5,"#51e08a"),[46,15,240,"#bfe0ff"]],
    console:["Game console",30,58,"b",P("M4 2q11 4 11 54H8Q2 30 4 2Z","#eef1f8")+P("M26 2Q15 6 15 56h7q6-26 4-54Z","#dce1ec")+R(12,8,6,48,"#171b2a",2),S("M11 8q4 20 3 44M19 8q-4 20-3 44","#4aa3ff",2),[15,28,180,"#4aa3ff"]],
    stereo:["Stereo",104,46,"b",R(0,0,28,46,"#39415f",4)+R(76,0,28,46,"#39415f",4)+C(14,30,9,"#1d2338")+C(90,30,9,"#1d2338")+C(14,12,5,"#1d2338")+C(90,12,5,"#1d2338")+R(32,10,40,36,"#566088",4)+R(36,15,32,12,"#1d2338",2)+C(44,37,4,"#9aa4c6")+C(60,37,4,"#9aa4c6"),R(36,15,32,12,"#0b2d3a",2)+'<g class="beat">'+times(6,function(i){return R(39+i*4.6,18+i%3*2,3,8-i%3*2,"#5ff0dc");})+'</g>'+C(14,30,5,"#5ff0dc")+C(90,30,5,"#5ff0dc"),[52,24,240,"#5ff0dc"]],
    speaker:["Speaker",36,54,"b",R(0,0,36,54,"#4a5378",12)+C(18,34,11,"#2a3150")+C(18,13,5,"#2a3150"),'<g class="beat">'+C(18,34,8,"#8f7bff")+'</g>'+C(18,34,4,"#fff"),[18,30,190,"#8f7bff"]],
    soundbar:["Soundbar",124,14,"b",R(0,0,124,14,"#39415f",6)+times(14,function(i){return C(14+i*7.4,7,1.6,"#6a7398");}),R(48,5,28,4,"#5ff0dc",2),[62,7,190,"#5ff0dc"]],
    computer:["Computer",104,74,"b",R(4,0,96,58,"#171c2e",5)+R(8,4,88,50,"#2b3350",2)+R(47,58,10,10,"#59618a")+R(32,68,40,5,"#59618a",2),R(8,4,88,50,"#4c6ef5",2)+R(14,10,44,22,"#ffffffd0",3)+R(20,24,58,24,"#cfe0ff",3)+R(26,30,30,3,"#4c6ef5")+R(26,36,42,3,"#8aa6ff"),[52,30,260,"#8aa6ff"]],
    printer:["Printer",66,42,"b",R(12,0,42,14,"#eef1f8")+R(0,12,66,24,"#8d97b8",5)+R(10,28,46,14,"#eef1f8",2),C(56,19,3,"#51e08a"),0],
    vacuum:["Robot vacuum",66,20,"b",P("M3 12q0-9 14-9h32q14 0 14 9v3H3Z","#4a5378")+R(25,0,16,5,"#2a3150",2)+R(12,14,8,6,"#1d2338",3)+R(46,14,8,6,"#1d2338",3),R(8,8,50,3,"#51e08a",1.5),[33,10,150,"#51e08a"]],
    fan:["Fan",66,132,"b",R(31,60,4,64,"#59618a")+R(14,124,38,8,"#59618a",4)+C(33,33,32,"#59618a")+C(33,33,28,"#aeb8d4")+'<g class="spin">'+times(3,function(i){return '<path transform="rotate('+i*120+' 33 33)" d="M33 33Q22 20 30 8q12 0 10 14Z" fill="#59618a"/>';})+'</g>'+C(33,33,5,"#39415f"),C(33,33,4,"#6fd3ff"),0],
    air:["Air conditioner",116,50,"c",R(0,0,116,32,"#e3e8f3",8)+R(8,23,100,5,"#a7b2cc",2),C(104,9,2.5,"#51e08a")+'<g class="drift">'+S("M24 38q5 5 0 11M48 38q5 5 0 11M72 38q5 5 0 11M96 38q5 5 0 11","#8fdcff",3)+'</g>',[58,40,240,"#8fdcff"]],
    heater:["Heater",88,66,"b",R(0,8,88,50,"#8d97b8",6)+times(6,function(i){return R(6+i*13.4,4,9,58,"#b7c0d8",4);})+R(10,60,6,6,"#59618a")+R(72,60,6,6,"#59618a"),times(6,function(i){return R(6+i*13.4,4,9,58,i%2?"#ff9a62":"#ff7d55",4);}),[44,34,240,"#ff8a5c"]],
    purifier:["Air purifier",46,80,"b",R(0,0,46,80,"#dfe5f1",12)+times(5,function(i){return R(9,32+i*8,28,3,"#a7b2cc",1.5);}),C(23,16,8,"#5fe0b0")+C(23,16,4,"#dffff2"),[23,16,170,"#5fe0b0"]],
    washer:["Washing machine",64,84,"b",front(C(32,50,22,"#8794b3")+C(32,50,17,"#2a3150")),C(32,50,17,"#3aa0f0")+'<g class="spin s2">'+P("M15 50a17 17 0 0034 0q-8-7-17 0t-17 0Z","#bfe4ff")+'</g>'+R(8,6,18,5,"#51e08a",2),[32,50,170,"#6fc3ff"]],
    dryer:["Dryer",64,84,"b",front(C(32,50,22,"#8794b3")+C(32,50,17,"#3a3550")),C(32,50,17,"#ff9b5c")+'<g class="spin s2">'+P("M32 33a17 17 0 010 34q8-9 0-17t0-17Z","#ffe0c2")+'</g>'+R(8,6,18,5,"#51e08a",2),[32,50,170,"#ffb27a"]],
    dishwasher:["Dishwasher",64,84,"b",front(R(10,22,44,5,"#6d7a98",2)+R(8,34,48,42,"#b6c1d8",4)),R(8,6,18,5,"#51e08a",2)+S("M20 46v18M32 42v24M44 46v18","#5bb8ff",3),[32,54,150,"#6fc3ff"]],
    oven:["Oven",66,84,"b",R(0,0,66,84,"#4a5378",5)+C(12,9,4,"#c9d2e4")+C(54,9,4,"#c9d2e4")+R(22,5,22,8,"#1d2338",2)+R(8,24,50,46,"#1d2338",5)+R(10,18,46,3,"#c9d2e4",1),R(8,24,50,46,"#ff9440",5)+R(14,44,38,4,"#ffd9a0")+P("M20 44q13-15 26 0Z","#c0602a")+R(26,7,14,4,"#5ff0dc",1),[33,46,230,"#ffa45c"]],
    fridge:["Fridge",70,184,"b",R(0,0,70,180,"#cfd7e7",7)+R(0,66,70,3,"#93a0bd")+R(58,28,4,28,"#7d8aa8",2)+R(58,80,4,40,"#7d8aa8",2)+R(6,180,10,4,"#454d6e")+R(54,180,10,4,"#454d6e"),R(16,24,24,14,"#123",3)+R(20,29,16,4,"#5ff0dc",2),0],
    microwave:["Microwave",72,42,"b",R(0,0,72,40,"#4a5378",5)+R(6,6,44,28,"#1d2338",3)+R(55,7,11,6,"#1d2338",1)+C(60.5,24,4,"#c9d2e4")+R(6,40,8,2,"#1d2338")+R(58,40,8,2,"#1d2338"),R(6,6,44,28,"#ffca70",3)+P("M16 28q12-14 24 0Z","#b5723a")+R(55,7,11,6,"#5ff0dc",1),[28,20,180,"#ffca70"]],
    coffee:["Coffee machine",48,60,"b",P("M6 8h36v14H22v26h20v12H6Z","#59618a")+R(6,8,36,6,"#39415f",3)+P("M25 34h14v7q0 6-7 6t-7-6Z","#e8ecf6"),C(12,18,3,"#ff6b5e")+P("M26 35h12v3H26Z","#7a4a2c")+'<g class="drift up">'+S("M29 4q4-4 0-8M36 4q4-4 0-8","#ffffffb0",2.5)+'</g>',[32,38,140,"#ffcf9a"]],
    kettle:["Kettle",48,48,"b",P("M10 12h22l5 34H5Z","#c9d2e4")+S("M33 16q12 0 9 20","#59618a",4)+R(14,7,14,5,"#59618a",2)+P("M9 18L1 14v7l7 5Z","#c9d2e4"),R(10,38,22,4,"#4aa3ff",2)+'<g class="drift up">'+S("M8 6q4-4 0-8M16 3q4-4 0-8","#ffffffb0",2.5)+'</g>',[20,38,140,"#7cc4ff"]],
    plug:["Plug",30,30,"c",R(0,0,30,30,"#e3e8f3",7)+C(15,15,10,"#b6c1d8")+C(11,15,2,"#454d6e")+C(19,15,2,"#454d6e"),R(0,0,30,30,"#51e08a55",7)+C(25,5,3,"#51e08a"),[15,15,120,"#51e08a"]],
    blinds:["Blinds",112,122,"t",'<g class="aOff">'+times(11,function(i){return R(2,8+i*10.2,108,8.500,i%2?"#aab4d2":"#97a2c4",1);})+'</g>'+R(0,0,112,9,"#59618a",3),times(3,function(i){return R(2,9+i*5,108,4,"#aab4d2",1);}),0],
    lock:["Door lock",20,38,"c",R(0,0,20,38,"#39415f",7)+C(10,11,5,"#8d97b8")+R(8,21,4,10,"#8d97b8",2),C(10,11,5,"#51e08a"),[10,14,90,"#51e08a"]],
    door:["Door sensor",22,30,"c",R(0,0,12,30,"#e3e8f3",4)+R(15,4,7,22,"#c9d2e4",3),C(6,8,2.5,"#51e08a"),0],
    motion:["Motion sensor",30,30,"c",R(3,0,24,30,"#e3e8f3",9)+C(15,13,8,"#8d97b8"),C(15,13,4,"#ff8f8f"),0],
    camera:["Camera",44,30,"c",R(0,6,30,17,"#e3e8f3",8)+C(9,14.500,6,"#1d2338")+R(28,12,12,5,"#8d97b8")+R(38,4,5,22,"#8d97b8",2),C(9,14.500,3,"#4aa3ff")+C(24,11,2,"#ff6b5e"),0],
    thermostat:["Thermostat",38,38,"c",C(19,19,19,"#e3e8f3")+C(19,19,14,"#39415f"),S("M10 26a11 11 0 1118 0","#ff9a62",3)+R(14,17,10,4,"#fff",2),0],
    hub:["Hub",56,20,"b",R(0,4,56,15,"#e3e8f3",7)+R(10,18,36,2,"#8d97b8"),C(28,11,3,"#51e08a"),0],
    router:["Router",64,46,"b",R(8,0,4,26,"#454d6e",2)+R(52,0,4,26,"#454d6e",2)+R(0,24,64,18,"#59618a",6)+R(8,42,8,4,"#39415f")+R(48,42,8,4,"#39415f"),C(14,33,2.5,"#51e08a")+C(23,33,2.5,"#51e08a")+C(32,33,2.5,"#51e08a"),0]
  };
  var artGroups=[["Lamps",["hanging","ceiling","floor","table","bed","desk","wall","strip","string","tree","garden"]],["Screens and sound",["tv","projector","console","computer","stereo","speaker","soundbar"]],
    ["Household",["vacuum","fridge","oven","microwave","dishwasher","coffee","kettle","washer","dryer","printer"]],["Climate and other",["air","fan","heater","purifier","thermostat","blinds","plug","lock","door","motion","camera","hub","router"]]];
  function art(type,on,color){
    var a=arts[type],pad=8;
    return '<svg class="hArt'+(on?" on":"")+'" style="--lc:'+(color||"#ffd778")+'" viewBox="'+[-pad,-pad,a[1]+pad*2,a[2]+pad*2].join(" ")+'">'+(type==="blinds"?R(4,4,104,114,"#8fcbf2")+R(54,4,4,114,"#e9e4f2"):"")+a[4]+'<g class="aOn">'+a[5]+'</g></svg>';
  }

  // Which picture a device gets until you choose one.
  var lampWords=[[/tree|christbaum|tannenbaum|weihnachtsbaum/i,"tree"],[/string|lichterkette|fairy|weihnacht|christmas/i,"string"],[/strip|streifen|\bled\b|stripe/i,"strip"],[/garden|garten|outdoor|balkon|terras|außen|patio/i,"garden"],
    [/desk|schreibtisch|arbeits/i,"desk"],[/bed ?(side|lamp|light)|bett|nacht/i,"bed"],[/sofa|couch|steh|floor|corner|ecke/i,"floor"],[/table|tisch/i,"table"],[/wall|wand|mirror|spiegel/i,"wall"],[/ceiling|decke|bath|\bbad/i,"ceiling"]];
  var thingWords=[[/robot|vacuum|roomba|saug/i,"vacuum"],[/soundbar/i,"soundbar"],[/projector|beamer/i,"projector"],[/playstation|xbox|console|konsole|\bps ?[45]\b/i,"console"],[/stereo|receiver|hifi|hi-fi|anlage/i,"stereo"],
    [/television|\btv\b|fernseh|display/i,"tv"],[/speaker|lautsprecher|homepod|echo|audio|sonos/i,"speaker"],[/dish|spül|geschirr/i,"dishwasher"],[/dryer|trockner/i,"dryer"],[/washer|wasch|laundry/i,"washer"],
    [/fridge|refriger|kühl/i,"fridge"],[/microwave|mikrowelle/i,"microwave"],[/oven|ofen|cook|range|herd/i,"oven"],[/coffee|kaffee|espresso/i,"coffee"],[/kettle|wasserkocher/i,"kettle"],
    [/air ?con|klima/i,"air"],[/purif|luftreinig/i,"purifier"],[/thermostat/i,"thermostat"],[/heat|heiz|radiator/i,"heater"],[/\bfan\b|ventilator/i,"fan"],[/blind|shade|curtain|rollo|rolll?ad|jalousie|vorhang/i,"blinds"],
    [/lock|schloss/i,"lock"],[/camera|kamera|doorbell|klingel/i,"camera"],[/motion|bewegung|presence/i,"motion"],[/contact|door|tür|window|fenster/i,"door"],[/hub|bridge/i,"hub"],[/router|network|wifi|netz/i,"router"],
    [/computer|\bpc\b|laptop|monitor/i,"computer"],[/printer|drucker/i,"printer"],[/plug|outlet|switch|steckdose/i,"plug"]];
  function guess(list,text){var hit=list.find(function(w){return w[0].test(text);});return hit&&hit[1];}
  function lookOf(d){
    if(stView.sheet&&stView.sheet.kind==="look"&&stView.sheet.id===d.id&&arts[stView.focus.slice(7)])return stView.focus.slice(7);
    if(stView.look===d.id&&stView.focus.indexOf("look:")===0&&arts[stView.focus.slice(5)])return stView.focus.slice(5);
    if(prefs.stLook&&arts[prefs.stLook[d.id]])return prefs.stLook[d.id];
    var kind=d.kind||"",light=/light|bulb|lamp|dimmer/i;
    if(light.test(kind))return guess(lampWords,d.name)||"hanging";
    // A smart plug usually stands for what is plugged in, so its name comes first.
    var named=/plug|outlet|switch|other/i.test(kind)?guess(thingWords,d.name)||((/licht|leuchte/i.test(d.name)||light.test(d.name))&&(guess(lampWords,d.name)||"table")||guess(lampWords.slice(0,2),d.name)):"";
    return named||guess(thingWords,kind.replace(/([a-z])([A-Z])/g,"$1 $2"))||guess(thingWords,d.name)||"plug";
  }
  function shownOn(d){return d.state!=="Offline"&&(isOn(d)||!controlsOf(d).length);}

  // Where things can stand: room, x, y of the anchor.
  var spots={
    hanging:[["living",628,490],["kitchen",1172,490],["bedroom",650,214],["office",1410,214],["hall",1440,490],["bath",900,214]],
    ceiling:[["bath",962,214],["hall",1440,490],["office",1300,214],["kitchen",1172,490],["living",628,490],["bedroom",560,214]],
    floor:[["living",494,756],["office",1166,462],["bedroom",684,462],["hall",1368,756],["living",746,756]],
    bed:[["bedroom",413,408],["bedroom",722,408],["living",781,712]],
    table:[["living",781,712],["bedroom",752,408],["hall",1412,704],["office",1220,398],["kitchen",1066,668]],
    desk:[["office",1222,398],["bedroom",722,408],["hall",1412,704]],
    wall:[["bath",1026,272],["hall",1370,590],["bedroom",413,320],["living",560,580],["kitchen",1136,620],["office",1166,310]],
    strip:[["living",836,706],["bedroom",560,372],["kitchen",1180,614],["office",1285,404]],
    string:[["living",640,520],["bedroom",560,226],["garden",210,560],["office",1300,226]],
    tree:[["living",764,756],["hall",1410,756],["bedroom",690,462]],
    garden:[["garden",1690,770],["garden",230,770],["garden",1800,770]],
    tv:[["living",862,710],["bedroom",733,408],["kitchen",1100,540],["office",1290,398]],
    projector:[["living",862,712],["office",1330,398]],
    console:[["living",778,712],["bedroom",776,408],["office",1348,398]],
    computer:[["office",1288,398],["bedroom",733,408],["living",862,710]],
    stereo:[["living",862,752],["bedroom",733,408],["office",1520,296],["kitchen",1250,668]],
    speaker:[["living",779,712],["kitchen",1236,668],["bedroom",768,408],["office",1348,398],["bath",1052,398],["hall",1412,704]],
    soundbar:[["living",862,712],["bedroom",733,408]],
    printer:[["office",1522,296],["hall",1412,704]],
    vacuum:[["living",660,762],["kitchen",1100,762],["hall",1430,762],["bedroom",560,468]],
    fan:[["bedroom",690,462],["living",746,756],["office",1440,462]],
    air:[["living",850,520],["bedroom",720,258],["office",1500,254],["kitchen",1010,530]],
    heater:[["bath",1078,462],["living",424,756],["hall",1412,756],["office",1430,462],["bedroom",735,462]],
    purifier:[["office",1440,462],["bedroom",690,462],["living",746,756]],
    washer:[["bath",852,462],["kitchen",1262,756]],dryer:[["bath",922,462],["kitchen",1262,756]],
    dishwasher:[["kitchen",1262,756]],oven:[["kitchen",1172,756]],fridge:[["kitchen",984,756]],
    microwave:[["kitchen",1284,668]],coffee:[["kitchen",1062,668],["office",1348,398]],kettle:[["kitchen",1112,668]],
    plug:[["living",770,690],["kitchen",1206,640],["bedroom",676,420],["office",1378,430],["hall",1472,724],["bath",980,420],["living",486,724]],
    blinds:[["living",424,532],["bedroom",560,244],["office",1430,244]],
    lock:[["hall",1514,692]],door:[["hall",1500,612],["living",486,560],["bedroom",622,270],["office",1490,280]],
    motion:[["hall",1366,516],["living",760,512],["bath",824,240],["kitchen",1310,516]],camera:[["garden",1616,548],["hall",1376,520]],
    thermostat:[["hall",1450,620],["living",748,590],["bedroom",640,340],["bath",980,330]],
    hub:[["office",1520,296],["hall",1412,704]],router:[["hall",1412,704],["office",1522,296]]
  };
  // Rooms. Each kind has a drawing with its own size; `surfaces` are places for small things.
  var roomKinds={
    living:{name:"Living room",box:[344,490,586],wall:"#e6ae92",surfaces:[[779,712],[905,712]]},
    kitchen:{name:"Kitchen",box:[944,490,386],wall:"#a9cdb0",surfaces:[[1236,668],[1112,668],[1062,668],[1290,668]]},
    dining:{name:"Dining room",box:[0,490,400],wall:"#e2c08f",surfaces:[[362,700],[225,690]]},
    hall:{name:"Hallway",box:[1344,490,232],wall:"#d9a0a6",surfaces:[[1396,704],[1432,704]]},
    bedroom:{name:"Bedroom",box:[344,194,446],wall:"#a7a3dc",surfaces:[[712,408],[762,408],[413,408]]},
    kids:{name:"Kids’ room",like:"bedroom",box:[344,194,446],wall:"#8fc4e6",surfaces:[[712,408],[762,408],[413,408]]},
    bath:{name:"Bathroom",box:[804,194,316],wall:"#8fcbd0",surfaces:[[1052,398],[925,312]]},
    office:{name:"Office",box:[1134,194,442],wall:"#dfc08c",surfaces:[[1348,398],[1222,398],[1520,296]]},
    other:{name:"Room",box:[0,490,340],wall:"#c3b1d9",surfaces:[[232,690],[282,690]]}
  };
  var wallColors=["#e6ae92","#d9a0a6","#c3b1d9","#a7a3dc","#8fc4e6","#8fcbd0","#a9cdb0","#c9cf95","#e2c08f","#e8dccb","#9aa6c4","#6f7da6"];
  var facades=["#e2d9ea","#f3e3cf","#cfdcd2","#9db3cf","#c58f7a","#7f88a8"];
  var homeStyles={house:"House",modern:"Modern house",apartment:"Apartment"};
  var roomWords=[[/garden|garten|outdoor|balkon|balcony|terras|außen/i,"garden"],[/kids|kinder|child|baby|nursery/i,"kids"],[/living|wohn|lounge|sitting|salon/i,"living"],[/dining|ess ?zimmer/i,"dining"],[/bed|schlaf|guest|gäste/i,"bedroom"],[/kitchen|küche|kueche/i,"kitchen"],[/bath|\bbad|laundry|wasch|toilet|\bwc\b/i,"bath"],
    [/office|büro|buero|arbeit|study/i,"office"],[/hall|flur|diele|entrance|eingang|corridor|garage/i,"hall"]];
  var ROOM_H=280,upstairs=["bedroom","kids","bath","office"];

  // The rooms: yours once you have edited the home, otherwise the ones from SmartThings.
  function homeRooms(){return prefs.home&&prefs.home.rooms&&prefs.home.rooms.length?prefs.home.rooms:autoMemo||(autoMemo=autoRooms());}
  var autoMemo=null;
  function autoRooms(){
    var names=[];
    devices.forEach(function(d){
      var n=(d.room||"").trim();
      if(n&&!names.includes(n)&&guess(roomWords,n)!=="garden"&&!prefs.stHidden.includes(d.id))names.push(n);
    });
    var list;
    if(names.length){
      var seen={};
      list=names.slice(0,9).map(function(n,i){
        var inside=devices.filter(function(d){return (d.room||"").trim()===n;}).map(lookOf);
        var kind=guess(roomWords,n)||(inside.some(function(t){return /oven|fridge|dishwasher|microwave|kettle/.test(t);})?"kitchen":inside.includes("bed")?"bedroom":inside.includes("washer")?"bath":inside.includes("computer")?"office":inside.includes("tv")&&!seen.living?"living":"other");
        var color=roomKinds[kind].wall;
        if(seen[kind])color=wallColors.find(function(c){return !Object.values(seen).includes(c);})||color;
        seen[kind]=color;
        return {id:"a"+i,name:n,kind:kind,st:n,color:color};
      });
      var order=["living","kitchen","dining","hall","other","bedroom","kids","bath","office"];
      list.sort(function(a,b){return order.indexOf(a.kind)-order.indexOf(b.kind);});
    }else list=["living","kitchen","hall","bedroom","bath","office"].map(function(k){return {id:"d-"+k,name:roomKinds[k].name,kind:k,color:roomKinds[k].wall};});
    list.forEach(function(r){r.floor=list.length>3&&upstairs.includes(r.kind)?1:0;});
    if(list.length>3){
      if(!list.some(function(r){return !r.floor;}))list.slice(0,Math.ceil(list.length/2)).forEach(function(r){r.floor=0;});
      if(!list.some(function(r){return r.floor;}))list.slice(Math.ceil(list.length/2)).forEach(function(r){r.floor=1;});
    }
    return list;
  }
  function homeStyle(){return prefs.home&&homeStyles[prefs.home.style]?prefs.home.style:"house";}
  // Where every room stands on the drawing. Rooms on a shorter floor grow to the width of the house.
  function homeLayout(){
    var rooms=homeRooms(),floors=[0,1].map(function(f){return rooms.filter(function(r){return (r.floor?1:0)===f;});}).filter(function(f){return f.length;});
    function width(f){return f.reduce(function(n,r){return n+roomKinds[r.kind].box[2]+14;},14);}
    var total=Math.max.apply(null,floors.map(width).concat(460)),left=Math.round(960-total/2),boxes={};
    floors.forEach(function(f,k){
      var more=(total-width(f))/f.length,x=left+14;
      f.forEach(function(r){
        var w=roomKinds[r.kind].box[2]+more;
        boxes[r.id]={room:r,x:x,y:490-k*(ROOM_H+16),w:w,h:ROOM_H,floor:k};
        x+=w+14;
      });
    });
    return {rooms:rooms,floors:floors,boxes:boxes,left:left,right:left+total,top:490-(floors.length-1)*(ROOM_H+16)-14};
  }
  function drawRoom(kind){
    var night=houseNight(),wood="#8a5f48",draw=roomKinds[kind].like||kind,s="";
    function windowAt(x,y){
      return R(x-6,y-6,112,120,"#e9e4f2",4)+R(x,y,100,108,night?"#22306a":"#8fcbf2")+(night?C(x+72,y+26,11,"#f4edcf")+C(x+20,y+22,1.6,"#fff")+C(x+38,y+48,1.6,"#fff")+C(x+16,y+62,1.3,"#fff"):C(x+72,y+28,13,"#fff2b8")+P("M"+(x+10)+" "+(y+44)+"h44a8 8 0 00-10-10 12 12 0 00-22-2 9 9 0 00-12 12Z","#ffffffd0"))+
        P("M"+x+" "+(y+108)+"v-24q26-20 52-4t48-6v34Z",night?"#1a4a50":"#6db58a")+R(x+48,y,4,108,"#e9e4f2")+R(x-10,y+112,120,8,"#d5cde4",2);
    }
    function plant(x,y,k){return '<g transform="translate('+x+' '+y+') scale('+(k||1)+')">'+P("M-12-24h24L8 0H-8Z","#c97556")+P("M0-24Q-26-40-20-66 0-58 0-24Z","#3f9a72")+P("M0-24Q26-44 18-74-2-62 0-24Z","#51b184")+P("M0-24Q-8-60 2-86 12-58 0-24Z","#46a57a")+'</g>';}
    if(draw==="living")s=windowAt(374,540)+plant(364,756,.62)+P("M470 762h330l24 6H450Z","#c9566e")+R(540,640,196,70,"#4b74b8",18)+R(526,672,224,66,"#5a86cc",16)+R(520,664,34,82,"#4b74b8",14)+R(722,664,34,82,"#4b74b8",14)+R(536,744,10,12,wood)+R(730,744,10,12,wood)+R(566,660,44,38,"#ffd08a",9)+R(664,662,42,36,"#f08d86",9)+
      R(772,712,150,38,"#74503f",4)+R(778,718,138,26,"#5d3f33",2)+R(780,750,8,6,"#5d3f33")+R(906,750,8,6,"#5d3f33");
    if(draw==="kitchen")s=R(1024,528,96,64,"#5f9a86",4)+R(1071,528,2,64,"#4f8674")+R(1224,528,98,64,"#5f9a86",4)+R(1272,528,2,64,"#4f8674")+P("M1140 528h64l14 40h-92Z","#c9d2e4")+times(9,function(i){return R(1026+i*33,622,31,20,"#ffffff38",2)+R(1026+i*33,644,31,20,"#ffffff24",2);})+
      R(1024,680,298,76,"#5f9a86")+R(1020,668,306,12,"#f1ead9",3)+[1096,1140,1204,1230].map(function(x){return R(x-1,680,2,76,"#4f8674");}).join("")+R(1050,692,24,4,"#e9e4f2",2)+R(1290,692,20,4,"#e9e4f2",2)+R(952,752,64,4,"#0002");
    if(draw==="hall")s=R(1504,600,66,156,"#f1ead9",3)+R(1510,606,54,150,"#a5485a",3)+R(1518,618,38,48,"#c0606f",3)+R(1518,700,38,46,"#c0606f",3)+R(1374,704,78,8,wood,2)+R(1380,712,6,44,wood)+R(1440,712,6,44,wood)+R(1388,556,46,62,"#f1ead9",3)+R(1393,561,36,52,"#6fa8c9")+P("M1393 613v-18l14-14 12 12 10-8v28Z","#3f7f8f")+R(1494,762,80,5,"#5b4a7d",2);
    if(draw==="bedroom")s=windowAt(510,252)+R(392,408,44,54,wood,3)+R(398,416,32,18,"#a4745a",2)+R(442,362,14,100,"#5d4a8a",5)+R(452,412,222,40,"#f1ead9",8)+P("M520 404h140q14 0 14 14v34H520Z","#6f62c4")+R(460,396,56,24,"#fff",10)+R(454,450,8,12,wood)+R(662,450,8,12,wood)+R(692,408,92,54,wood,3)+R(698,414,80,20,"#a4745a",2)+R(698,438,80,20,"#a4745a",2)+C(738,424,2.5,"#f1ead9")+C(738,448,2.5,"#f1ead9");
    if(kind==="kids")s=s.replace("#6f62c4","#f0a35e").replace("#5d4a8a","#d9705f")+R(596,300,24,24,"#ffd45e",4)+R(622,300,24,24,"#f08d86",4)+R(609,276,24,24,"#6fc3a0",4)+R(590,324,70,6,wood,2)+C(676,452,9,"#f08d86");
    if(draw==="bath")s=times(6,function(i){return R(604,392+i*12,716,1,"#ffffff30");})+C(1026,326,30,"#f1ead9")+C(1026,326,25,"#cfeef0")+R(984,398,84,8,"#fff",3)+R(990,406,72,56,wood,3)+S("M1026 398v-14h12","#7d8aa8",4)+R(836,312,104,6,wood)+R(846,290,14,22,"#f08d86",3)+R(866,284,12,28,"#fff",3)+R(890,298,34,14,"#6f62c4",3);
    if(draw==="office")s=windowAt(1380,252)+R(1196,398,176,9,wood,2)+R(1204,407,7,55,wood)+R(1358,407,7,55,wood)+R(1262,404,52,12,"#59618a",5)+R(1285,416,6,34,"#454d6e")+R(1266,450,44,6,"#454d6e",3)+R(1486,296,80,166,wood,3)+[304,358,412].map(function(y,k){return R(1492,y,68,46,"#5d3f33")+times(7,function(i){return R(1494+i*9,y+8+(i*k+i)%4*3,7,38-(i*k+i)%4*3,["#f08d86","#ffd08a","#6fa8c9","#a7a3dc","#51b184"][(i+k)%5]);});}).join("")+R(1160,270,30,38,"#f1ead9",2)+R(1164,274,22,30,"#f08d86")+plant(1152,462,.55);
    if(draw==="dining")s=windowAt(40,540)+P("M110 762h230l20 6H90Z","#7d6fb8")+R(130,690,190,11,wood,3)+R(146,701,9,55,wood)+R(295,701,9,55,wood)+[104,322].map(function(x,i){return R(i?x+20:x,664,7,92,"#b5795a",2)+R(x,714,27,8,"#b5795a",2)+R(i?x:x+20,722,7,34,"#b5795a",2);}).join("")+P("M212 690l-7-20h26l-7 20Z","#e9e4f2")+C(212,662,8,"#f08d86")+C(224,658,8,"#ffd08a")+C(218,668,7,"#51b184")+R(336,700,56,50,"#74503f",3)+R(341,706,46,18,"#5d3f33",2)+R(341,728,46,18,"#5d3f33",2)+R(210,560,84,56,"#f1ead9",3)+R(215,565,74,46,"#7fb3c9")+P("M215 611v-14l22-18 18 14 14-8 20 14v12Z","#3f7f8f");
    if(draw==="other")s=windowAt(40,540)+plant(176,756,.8)+R(204,690,112,60,"#74503f",4)+R(211,697,46,46,"#5d3f33",2)+R(263,697,46,46,"#5d3f33",2)+R(212,750,8,6,"#5d3f33")+R(300,750,8,6,"#5d3f33")+R(222,566,76,56,"#f1ead9",3)+R(227,571,66,46,"#f0b78a")+C(260,594,13,"#fff2d0")+P("M60 762h120l14 6H46Z","#7d6fb8");
    return s;
  }
  // One room as a drawing, cut to the size it has in the house.
  function roomPicture(room,x,y,w){
    var k=roomKinds[room.kind],b=k.box,h=ROOM_H,spare=(w-b[2])/2;
    return '<svg x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" viewBox="'+(b[0]-spare)+' '+b[1]+' '+w+' '+h+'">'+R(b[0]-spare,b[1],w,h,room.color||k.wall)+R(b[0]-spare,b[1]+h-14,w,14,"#8a5f48")+R(b[0]-spare,b[1]+h-20,w,6,"#ffffff5c")+drawRoom(room.kind)+'</svg>';
  }
  function houseBase(L){
    var night=houseNight(),dark="#3b3155",style=homeStyle(),l=L.left,rgt=L.right,W=rgt-l,top=L.top,wallColor=facades[prefs.home&&prefs.home.facade||0]||facades[0],s="";
    function trunk(x,y,k){return '<g transform="translate('+x+' '+y+') scale('+k+')">'+R(-7,-90,14,90,"#4b3a4a")+C(0,-140,58,night?"#23514f":"#3f8f70")+C(-34,-104,38,night?"#1f4847":"#378365")+C(36,-108,36,night?"#286059":"#4a9c7b")+'</g>';}
    var sky=night?["#101a40","#2a2f63","#5b4a7d"]:["#2f5f9f","#5f93c9","#a9cbe6"],hill=night?["#262b5c","#1d3a50","#17323f"]:["#6f9fc0","#4d8c80","#3c7a63"];
    s+='<defs><linearGradient id="hSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+sky[0]+'"/><stop offset=".55" stop-color="'+sky[1]+'"/><stop offset="1" stop-color="'+sky[2]+'"/></linearGradient></defs>'+
      R(-500,-400,2920,1300,"url(#hSky)")+
      (night?times(34,function(i){return C((i*337)%2300-180,(i*197)%430-90,i%3?1.5:2.4,"#ffffffb0");})+C(1740,250,34,"#f4edcf"):C(1740,250,40,"#fff1b5")+P("M80 330h170a24 24 0 00-30-26 40 40 0 00-74-6 30 30 0 00-66 32Z","#ffffff90"))+
      P("M-500 640Q-200 470 120 590T760 520t620 60 1040-60v400H-500Z",hill[0]);
    if(style==="apartment"){
      // The city, and the other floors of the building.
      s+=times(22,function(i){var x=-480+i*132,h=150+(i*89)%230;return R(x,770-h,104,h,night?i%2?"#1f2a56":"#26305f":i%2?"#6c8fb3":"#7c9ec0",3)+times(Math.floor(h/46),function(k){return R(x+16,784-h+k*44,18,22,night&&(i+k)%3?"#ffd88a80":"#ffffff30",2)+R(x+60,784-h+k*44,18,22,night&&(i*k)%3===1?"#ffd88a80":"#ffffff30",2);});})+R(-500,770,2920,800,hill[2]);
      s+=R(l-70,-400,W+140,1190,"#00000026")+R(l-50,-400,W+100,1190,wallColor);
      for(var y=top-150;y>-400;y-=190)s+=R(l-50,y+128,W+100,8,"#0000001c")+times(Math.floor(W/150),function(i){var x=l+(W-Math.floor(W/150)*150)/2+i*150+30;return R(x-5,y-5,100,104,"#ffffff66",3)+R(x,y,90,94,night?(i*7+Math.round(y))%3?"#26305f":"#ffd88a":"#9fd0ee",2)+R(x+43,y,4,94,"#ffffff66");});
      s+=R(l-14,top-14,W+28,14,"#0000002e");
    }else{
      s+=P("M-500 720Q-100 600 260 690t760-30 700 20 700-20v300H-500Z",hill[1])+R(-500,770,2920,800,hill[2])+
        trunk(l-220,776,1.15)+trunk(rgt+260,776,1.3)+trunk(l-450,776,1)+trunk(rgt+470,776,1)+
        '<g transform="translate('+(l-330)+' 0)">'+P("M160 770q10-34 40-30 20-26 48-2 34-6 40 32Z",night?"#286059":"#4a9c7b")+'</g>';
      if(style==="modern"){
        s+=R(l-40,top-22,W+80,22,dark,4)+R(l-30,top-30,W+60,10,"#54467a",4)+R(l+W*.62,top-74,86,46,"#54467a",4)+R(l+W*.62+10,top-64,66,26,night?"#22306a":"#8fcbf2",2);
        s+=times(4,function(i){return P("M"+(l+60+i*92)+" "+(top-30)+"l18-34h62l-18 34Z","#2f4f8f");});
      }else{
        var rise=roofRise(L),mid=960;
        s+=R(l+W*.76,top-rise*.86,64,rise*.7,"#6a4a5e")+R(l+W*.76-8,top-rise*.86-6,80,14,"#81596f",3)+P("M"+mid+" "+(top-rise)+"L"+(rgt+60)+" "+(top+14)+"H"+(l-60)+"Z",dark)+P("M"+mid+" "+(top-rise+26)+"L"+(rgt-30)+" "+(top+14)+"H"+(l+30)+"Z","#54467a")+
          (rise>130?C(mid,top-rise*.36,30,"#e9e4f2")+C(mid,top-rise*.36,24,night?"#22306a":"#8fcbf2")+R(mid-2,top-rise*.36-24,4,48,"#e9e4f2")+R(mid-24,top-rise*.36-2,48,4,"#e9e4f2"):"");
      }
    }
    s+=R(l,top,W,784-top,wallColor)+R(l-10,770,W+20,18,"#5a5270",3);
    L.rooms.forEach(function(r){var b=L.boxes[r.id];s+=roomPicture(r,b.x,b.y,b.w);});
    return '<svg class="hsBase" viewBox="-500 -400 2920 1900" width="2920" height="1900">'+s+'</svg>';
  }
  function roofRise(L){return Math.max(110,Math.min(180,(L.right-L.left)*.15));}
  function houseNight(){var t=new Date(),h=t.getHours(),m=t.getMonth();return h<(m>2&&m<9?6:8)||h>=(m>9||m<1?16:m>2&&m<9?21:18);}
  var house=null,houseFresh=false,houseKind="",houseNodes={},houseTimer=0,houseAt="",houseMap=null,housePlanned={};
  // Draws the building again only when rooms, style or the time of day have changed.
  function houseElement(){
    var L=homeLayout(),kind=houseNight()?"night":"day",key=JSON.stringify([kind,homeStyle(),prefs.home&&prefs.home.facade,L.rooms]);
    if(!house||houseKind!==key){
      houseKind=key;houseMap=L;houseNodes={};
      if(!house)house=document.createElement("div");
      house.className="house "+kind;
      house.innerHTML=houseBase(L)+L.rooms.map(function(r){var b=L.boxes[r.id];return '<div class="hsRoom" data-room="'+r.id+'" style="left:'+b.x+'px;top:'+b.y+'px;width:'+b.w+'px;height:'+b.h+'px"><div class="hsDim"></div><b></b></div>';}).join("")+'<div data-room="garden" class="hsRoom out"></div>';
      house.querySelectorAll(".hsRoom>b").forEach(function(n,i){n.textContent=L.rooms[i].name;});
    }
    return house;
  }
  function roomById(id){return homeRooms().find(function(r){return r.id===id;});}
  // The room a device belongs to: your choice, then SmartThings, then what its name suggests.
  function roomOf(d,rooms){
    var place=prefs.stPlace[d.id],name=(d.room||"").trim();
    if(place&&(place.room==="garden"||rooms.some(function(r){return r.id===place.room;})))return place.room;
    var own=name&&(rooms.find(function(r){return r.st===name;})||rooms.find(function(r){return r.name.toLowerCase()===name.toLowerCase();}));
    if(own)return own.id;
    var kind=guess(roomWords,name)||guess(roomWords,d.name);
    if(kind==="garden")return "garden";
    var alike=kind&&rooms.find(function(r){return r.kind===kind;});
    return alike?alike.id:"";
  }
  // A place from the lists above, moved to where that room now stands.
  function placeIn(L,spot,box){
    if(spot[0]==="garden")return [spot[1]>960?L.right+spot[1]-1590:L.left-330+spot[1],spot[2]];
    var k=roomKinds[spot[0]].box,upper=k[1]===194,y=spot[2]-(k[1]+ROOM_H);
    if(upper&&spot[2]<=262)y=spot[2]-214-ROOM_H;
    return [box.x+(box.w-k[2])/2+spot[1]-k[0],box.y+ROOM_H+y];
  }
  function choosePlace(L,type,roomId,used){
    if(roomId!=="garden"&&!L.boxes[roomId])roomId="";
    var a=arts[type],small=a[2]<=74,tries=[];
    function kindOf(b){return roomKinds[b.room.kind].like||b.room.kind;}
    function add(room,xy){tries.push({room:room,x:xy[0],y:xy[1]});}
    function fill(b){
      var id=b.room.id,kind=kindOf(b);
      spots[type].forEach(function(s){if(s[0]===kind)add(id,placeIn(L,s,b));});
    }
    function anywhere(b){
      var id=b.room.id,base=b.y+ROOM_H;
      if(a[3]==="b"&&small)roomKinds[b.room.kind].surfaces.forEach(function(s){add(id,placeIn(L,[kindOf(b),s[0],s[1]],b));});
      [.5,.28,.72,.14,.86].forEach(function(f){add(id,[b.x+b.w*f,a[3]==="b"?base-14:a[3]==="t"?b.y:b.y+110]);});
    }
    if(roomId==="garden"){spots[type].forEach(function(s){if(s[0]==="garden")add("garden",placeIn(L,s));});[150,-150,250,-250].forEach(function(n){add("garden",[n>0?L.right+n:L.left+n,a[3]==="b"?770:560]);});}
    else if(roomId){fill(L.boxes[roomId]);anywhere(L.boxes[roomId]);}
    else{
      spots[type].forEach(function(s){
        if(s[0]==="garden"){add("garden",placeIn(L,s));return;}
        L.rooms.forEach(function(r){if((roomKinds[r.kind].like||r.kind)===s[0])add(r.id,placeIn(L,s,L.boxes[r.id]));});
      });
      L.rooms.forEach(function(r){anywhere(L.boxes[r.id]);});
    }
    function free(t){return !used.some(function(u){return Math.abs(u.x-t.x)<(u.w+a[1])*.36&&Math.abs(u.cy-centerY(a,t.y))<(u.h+a[2])*.36;});}
    return tries.find(free)||tries[used.length%tries.length];
  }
  function centerY(a,y){return a[3]==="b"?y-a[2]/2:a[3]==="t"?y+a[2]/2:y;}
  // Everything that stands in the house: devices, and appliances you added without connecting them.
  function homeThings(){
    return sortedDevices().filter(function(d){return !prefs.homeOut.includes(d.id);}).slice(0,40)
      .concat(prefs.homeItems.map(function(x){return {id:x.id,extra:true,name:arts[x.type]?arts[x.type][0]:"Appliance",look:x.type,state:"off",controls:[],kind:""};}));
  }
  function thing(id){return homeThings().find(function(t){return t.id===id;});}
  function typeOf(t){
    if(!t.extra)return lookOf(t);
    if(stView.sheet&&stView.sheet.kind==="look"&&stView.sheet.id===t.id&&arts[stView.focus.slice(7)])return stView.focus.slice(7);
    return arts[t.look]?t.look:"plug";
  }
  function placeOf(id){var x=prefs.homeItems.find(function(i){return i.id===id;});return x||prefs.stPlace[id];}
  function housePlan(){
    houseFresh=false;
    var L=houseMap||homeLayout(),used=[],plan={},later=[];
    function put(t,type,at){
      var a=arts[type];
      plan[t.id]={type:type,room:at.room,x:at.x,y:at.y,extra:!!t.extra};
      used.push({x:at.x,cy:centerY(a,at.y),w:a[1],h:a[2]});
    }
    homeThings().forEach(function(t){
      var p=placeOf(t.id),type=typeOf(t);
      if(p&&p.x!=null&&(p.room==="garden"||L.boxes[p.room])){
        var b=L.boxes[p.room];
        put(t,type,{room:p.room,x:b?b.x+b.w/2+p.x:p.x>0?L.right+p.x:L.left+p.x,y:b?b.y+ROOM_H+p.y:770+p.y});
      }else later.push([t,type]);
    });
    later.forEach(function(e){put(e[0],e[1],choosePlace(L,e[1],e[0].extra?(placeOf(e[0].id)||{}).room:roomOf(e[0],L.rooms),used));});
    return housePlanned=plan;
  }
  function roomNameOf(d){var p=housePlanned[d.id],r=p&&roomById(p.room);return r?r.name:p&&p.room==="garden"?"Outside":d.room||"";}
  function dropNode(id){var n=houseNodes[id];if(n.glow)n.glow.remove();n.remove();delete houseNodes[id];}
  function houseSync(){
    if(!thingsOpen||!house)return {};
    autoMemo=null;
    houseElement();
    var plan=housePlan(),bright={};
    Object.keys(houseNodes).forEach(function(id){if(!plan[id]){dropNode(id);}});
    Object.keys(plan).forEach(function(id){
      var p=plan[id],a=arts[p.type],d=device(id),node=houseNodes[id],key=[p.type,p.room].join(),light=a[6],on=!!d&&shownOn(d);
      var left=p.x-a[1]/2,top=a[3]==="b"?p.y-a[2]:a[3]==="t"?p.y:p.y-a[2]/2;
      p.cx=p.x;p.cy=top+a[2]/2;p.zoom=Math.max(1.9,Math.min(3.1,300/Math.max(a[1],a[2])));
      if(!node||node.dataset.key!==key){
        if(node)dropNode(id);
        node=houseNodes[id]=document.createElement("div");
        node.dataset.key=key;node.dataset.dev=id;node.style.cssText="width:"+a[1]+"px;height:"+a[2]+"px";
        // Light stays inside its room and behind the appliances.
        if(light){
          var glow=node.glow=document.createElement("div");
          glow.className="hsGlow";glow.style.width=glow.style.height=light[2]+"px";
          house.querySelector('[data-room="'+p.room+'"]').appendChild(glow);
        }
        node.innerHTML=
          '<svg viewBox="0 0 '+a[1]+' '+a[2]+'">'+a[4]+'<g class="aOn">'+a[5]+'</g></svg>';
        house.appendChild(node);
        node.getBoundingClientRect();
      }
      var room=houseMap.boxes[p.room]||{x:0,y:0};
      node.style.left=left+"px";node.style.top=top+"px";
      if(node.glow){node.glow.style.left=left+light[0]-light[2]/2-room.x+"px";node.glow.style.top=top+light[1]-light[2]/2-room.y+"px";}
      var level=control(d,"level"),power=level?.35+level.value/100*.65:1,lamp=light&&!light[3];
      node.className="hsDev"+(on?" on":"")+(p.type==="vacuum"?" drives":"");
      var tint=lamp&&d?lampColor(d)==="var(--accent)"?"#ffd778":lampColor(d):light&&light[3]||"#ffd778";
      node.style.setProperty("--lc",tint);
      if(node.glow){node.glow.style.setProperty("--lc",tint);node.glow.style.opacity=on?power*(lamp?.8:.55):0;}
      if(on&&lamp)bright[p.room]=Math.max(bright[p.room]||0,power*(/strip|string|tree/.test(p.type)?.6:1));
    });
    house.querySelectorAll(".hsDim").forEach(function(n){n.style.opacity=(house.classList.contains("night")?.68:.42)*(1-.9*(bright[n.parentNode.dataset.room]||0));});
    houseFresh=true;return plan;
  }
  // Move the camera to the selected device or room, or back to the whole house.
  function cameraTarget(plan){
    var f=stView.focus,id;
    if(!stView.build){
      id=stView.look||stView.detail||stView.menu||(f.indexOf("dev:")===0?f.slice(4):"");
      return {item:plan[id],id:id,side:!!(stView.look||stView.detail)};
    }
    if(stView.shift)return {};
    if(stView.place)return {room:(plan[stView.place]||{}).room,id:stView.place};
    var sheet=stView.sheet,which=sheet?sheet.id:stView.menu?stView.menu:f.indexOf("b:open:")===0?f.slice(7):stView.build==="room"?stView.room:"";
    if(plan[which])return {item:plan[which],id:which,side:!!sheet};
    return {room:which,side:!!sheet};
  }
  function houseLook(){
    if(!thingsOpen||!house)return;
    var plan=houseFresh&&!stView.look&&!stView.sheet&&!stView.place?housePlanned:houseSync(),L=houseMap,t=cameraTarget(plan),p=t.item,b=L.boxes[t.room],x,y,z,cx,cy;
    if(p){x=p.cx;y=p.cy;z=p.zoom;cx=t.side?500:960;cy=t.side?540:450;}
    else if(b){x=b.x+b.w/2;y=b.y+b.h/2;z=Math.min(1.95,(t.side?860:1500)/b.w);cx=t.side?500:960;cy=t.side?540:470;}
    else{
      // The whole house, as large as it fits above the device row.
      var roof=homeStyle()==="house"?L.top-roofRise(L):L.top-80;
      x=960;y=788;z=Math.max(.8,Math.min(1.5,1560/(L.right-L.left+60),(L.floors.length>1?790:640)/(788-roof)));cx=960;cy=788;
    }
    var to="translate3d("+Math.round(cx-x*z)+"px,"+Math.round(cy-y*z)+"px,0) scale("+z.toFixed(3)+")";
    Object.keys(houseNodes).forEach(function(k){houseNodes[k].classList.toggle("look",k===t.id&&!!plan[k]);});
    house.querySelectorAll(".hsRoom").forEach(function(n){n.classList.toggle("pick",!!stView.build&&(n.dataset.room===(stView.shift||t.room)));});
    things.classList.toggle("near",!!(p||b));things.classList.toggle("build",!!stView.build);
    clearTimeout(houseTimer);
    if(to===houseAt)return;
    var first=!houseAt;
    houseTimer=setTimeout(function(){houseAt=to;house.style.transform=to;},first||stView.place?0:90);
    if(first){clearTimeout(houseTimer);houseAt=to;house.style.transition="none";house.style.transform=to;house.getBoundingClientRect();house.style.transition="";}
  }
