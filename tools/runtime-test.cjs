// Exercise TV API boundaries without changing a TV or sending network traffic.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const read=name=>fs.readFileSync(__dirname+"/../app/src/js/"+name+".js","utf8");
function inputs(){
  const nav=read("16-navigation"),events={},timers=new Map();
  let shows=0,hides=0,appHide=0,fallbacks=0,reads=0,ready,fail,source,failShow=false,ports=[];
  const on=(k,f)=>(events[k]??=[]).push(f);
  const c={hasTizen:()=>true,prefs:{hdmiInside:true},state:{videoSources:[]},
    setTimeout:(f,n)=>{timers.set(f,n);return f},clearTimeout:f=>timers.delete(f),
    window:{addEventListener:on},document:{addEventListener:on},syncMotion(){},paintFocus(){},
    fallbackSource(){fallbacks++},netflixWaiting:()=>false,
    tizen:{application:{getCurrentApplication:()=>({hide:()=>appHide++})},
      systeminfo:{getPropertyValue:(k,ok)=>{reads++;ok({connected:ports})}},
      tvwindow:{setSource:(s,ok,err)=>{source=s;ready=ok;fail=err},show:(ok,err,rect,w,z)=>{
        if(failShow)return err();
        assert.equal(z,"FRONT");assert.equal(w,"MAIN");assert.equal(rect[2],"100%");shows++;ok()
      },hide:()=>hides++}}};
  c.window.tizen=c.tizen;
  vm.runInNewContext(nav.slice(0,nav.indexOf("  function fallbackSource"))+
    nav.slice(nav.indexOf("  function returnToLauncher"),nav.indexOf("    if(restKey(event))"))+"}",c);
  c.remoteHome=c.closeVideoWindow;
  function tick(){const [f]=[...timers].sort((a,b)=>a[1]-b[1])[0];timers.delete(f);f()}
  const fire=k=>events[k].forEach(f=>f({persisted:true}));
  ports=[{type:"HDMI",number:1},{name:"HDMI 2 (ARC)"}];
  for(let i=0;i<30;i++){
    c.switchSource("HDMI2");c.switchSource("HDMI1");ready();
    assert.equal(source,ports[1]);assert(c.videoWindowOpen);
    if(i%3===0)fire("appcontrol");
    else if(i%3===1)c.onKeyDown({keyCode:10009,preventDefault(){}});
    else{c.document.hidden=true;fire("visibilitychange");c.document.hidden=false;fire("visibilitychange")}
    assert(!c.videoWindowOpen&&!c.sourceBusy);assert.equal(timers.size,0);
  }
  assert.equal(reads,30);assert.equal(shows,30);assert.equal(hides,30);
  c.switchSource("HDMI1");const late=ready;fire("pageshow");late();assert.equal(shows,30);
  ports=[];c.switchSource("HDMI1");tick();ports=[{type:"HDMI",number:1}];tick();ready();fire("appcontrol");
  c.switchSource("HDMI1");fail();tick();fail();tick();fail();assert.equal(fallbacks,1);
  c.switchSource("HDMI1");tick();ready();assert.equal(fallbacks,2);assert(!c.videoWindowOpen);
  failShow=true;c.switchSource("HDMI1");ready();assert.equal(fallbacks,3);
  c.prefs.hdmiInside=false;c.switchSource("HDMI1");ready();assert.equal(appHide,1);
  assert.equal(timers.size,0);
}
async function things(){
  const meta=(deviceId,kind)=>({deviceId,label:deviceId,deviceTypeName:kind,components:[{id:"main",capabilities:[{id:"switch"}]}]});
  let lamp="off",post=[],reject=false,removed=false,expired=false,brightness=.8;
  const c={URL,AbortController,CONFIG:{smartthings:{token:"fixture"}},prefs:{},stEpoch:0,
    setTimeout:(f,n)=>{if(n<3000)queueMicrotask(f)},clearTimeout(){},paintSim(){},toast(){},
    window:{tizen:true},tizen:{power:{getScreenBrightness:()=>brightness,setScreenBrightness:v=>brightness=v}},
    fetch:async(url,init)=>{
      assert(url.startsWith("https://api.smartthings.com/v1/"));assert.equal(init.cache,"no-store");
      const reply=(obj,status=200)=>({ok:status===200,status,json:async()=>obj});
      if(expired)return reply({},401);
      if(url.endsWith("/devices"))return reply({items:[meta("lamp","Light")],_links:{next:{href:"/v1/devices?page=2"}}});
      if(url.endsWith("?page=2"))return reply({items:[meta("living","TV")]});
      if(removed&&url.includes("/lamp/"))return reply({},404);
      if(url.endsWith("/health"))return reply({state:"ONLINE"});
      if(url.endsWith("/commands")){
        const cmd=JSON.parse(init.body).commands[0];post.push([url,cmd.command]);
        if(!reject)lamp=cmd.command;
        return reply({results:[{status:reject?"FAILED":"ACCEPTED"}]});
      }
      return reply({components:{main:{switch:{switch:{value:lamp}}}}});
    }};
  const home=read("08-smart-home");
  vm.runInNewContext(read("07c-smartthings")+home.slice(home.indexOf("  function device("),home.indexOf("  function hasMore("))+read("08c-display"),c);
  c.devices=await c.stList();assert.equal(c.devices.length,2);
  for(const op of ["on","off"])assert.equal((await c.stDirect({op,id:"lamp"})).device.state,op);
  reject=true;assert.match((await c.stDirect({op:"on",id:"lamp"})).error,/rejected/);reject=false;
  removed=true;c.devices=await c.stList();assert.equal(c.devices.length,1);assert(!c.stState.meta.lamp);
  assert((await c.stDirect({op:"on",id:"lamp"})).error);assert.equal(post.length,3);
  c.prefs.controlTV="living";c.setDisplay(65);assert.equal(brightness,.65);
  c.sleepEnd=Date.now()-1;c.sleepDevice="living";await c.sleepTick();await c.sleepTick();
  assert.equal(post.length,4);assert.deepEqual(post.at(-1),["https://api.smartthings.com/v1/devices/living/commands","off"]);
  c.sleepEnd=Date.now()-90000;c.sleepDevice="living";await c.sleepTick();assert.equal(post.length,4);
  expired=true;assert.match((await c.stDirect({op:"list"})).error,/expired/);
}
inputs();
things().then(()=>console.log("Passed HDMI switching and recovery, SmartThings, brightness and sleep timer")).catch(err=>{console.error(err);process.exitCode=1});
