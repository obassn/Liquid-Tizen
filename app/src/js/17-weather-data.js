  // ---------------------------------------------------------------- clock
  function dayStamp(){var d=new Date();return d.getFullYear()+"-"+two(d.getMonth()+1)+"-"+two(d.getDate());}
  // The date is written from storage until the first frame is on screen.
  var dateDay="",dateReady=false;
  function paintDate(now){
    var day=dayStamp(),saved=null;
    if(day===dateDay)return;
    if(!dateReady){
      try{saved=JSON.parse(localStorage.getItem("home-date"));}catch(e){}
      if(saved&&saved.day===day)el.date.textContent=saved.text;
      return;
    }
    dateDay=day;el.date.textContent=now.toLocaleDateString(LOCALE,{weekday:"long",day:"numeric",month:"long"});
    try{localStorage.setItem("home-date",JSON.stringify({day:day,text:el.date.textContent}));}catch(e){}
  }
  onLater(function(){dateReady=true;paintDate(new Date());});
  function tick() {
    var now = new Date();
    el.time.textContent = two(now.getHours()) + ":" + two(now.getMinutes());
    paintDate(now);
    if (el.greeting) el.greeting.textContent = greetingFor(now.getHours());
  }

  var lastStatus='',wxGen=0;
  var weatherOpen=false, busy=false, latest=null, weatherTime=0;
  var urlWeather="https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m&hourly=temperature_2m,weather_code,is_day,precipitation_probability,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&timezone=auto&forecast_days=7";
  var panel=document.getElementById("forecast");
  function describe(code,day){
    return code===0?(day?"Sunny":"Clear"):code===1?"Mainly clear":code===2?"Partly cloudy":code===3?"Overcast":code<=48?"Fog":code<=57?"Drizzle":code<=67?"Rain":code<=77?"Snow":code<=82?"Showers":code<=86?"Snow showers":"Thunderstorms";
  }
  function symbol(code,day){
    var sun='<circle cx="23" cy="22" r="11" fill="#ffce6b"/><path stroke="#ffce6b" stroke-width="3" stroke-linecap="round" d="M23 4v3M23 37v3M5 22h3M38 22h3M10 9l2 2M34 33l2 2M10 35l2-2M34 11l2-2"/>';
    var moon='<path fill="#f3edc4" d="M25 6a17 17 0 1 0 17 25A19 19 0 0 1 25 6"/>';
    var cloud='<path fill="#dbe8f9" d="M16 40a10 10 0 0 1-1-20 15 15 0 0 1 29-1 11 11 0 1 1 2 21Z"/>';
    var shape=code<=2?day?sun:moon:"";
    if(code>0)shape+=cloud;
    if(code>=95)shape+='<path fill="#ffc15a" d="M30 34h10l-9 10h6L22 59l5-12h-6Z"/>';
    else if(code>=71 && code<=77 ||code>=85)shape+='<g fill="white"><circle cx="18" cy="49" r="3"/><circle cx="31" cy="55" r="3"/><circle cx="44" cy="49" r="3"/></g>';
    else if(code>=51)shape+='<path d="M21 46l-4 8M34 46l-4 8M47 46l-4 8" stroke="#77caff" stroke-width="4" stroke-linecap="round"/>';
    else if(code>=45)shape+='<path d="M11 46h37M19 53h29" stroke="#acbed6" stroke-width="3"/>';
    return '<svg viewBox="0 0 64 64"><g transform="'+(code===0?'translate(9 9)':code<4?'translate(0 5)':'')+'">'+shape+'</g></svg>';
  }
  var widget=document.getElementById("widgets"),widgetPage=document.getElementById("widgetPage");
  var widgetNames={...marketNames,hours:"Hourly weather",clock:"World clocks",timer:"Timer"},widgetKeys=["^GSPC","^IXIC","^GDAXI","hours","clock","timer"];
  for(var [symbolID,company] of Object.entries(prefs.following||{})){
    if(/^[A-Z0-9^][A-Z0-9.^=-]{0,21}$/.test(symbolID)&&typeof company==="string"&&!marketNames[symbolID]){
      marketNames[symbolID]=company;widgetNames[symbolID]=symbolID;
    }
  }
  var chosen=Array.isArray(prefs.widgets)?prefs.widgets.filter(k=>Object.hasOwn(widgetNames,k)):widgetKeys.slice();
  if(!chosen.length)chosen=["hours"];
  var wi=0,mode="",quotes={},requests={},span=1,selected=0,draft=[],scrollDate=0;
  var cities=[["London","Europe/London"],["New York","America/New_York"],["Dubai","Asia/Dubai"],["Tokyo","Asia/Tokyo"],["Sydney","Australia/Sydney"]];
  cities.unshift([prefs.city||"Local time",undefined]);
  var clockOffset=0,minutes=10,remaining=600,until=0,timerFocus=1;
