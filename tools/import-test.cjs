// Run from installer with CLEANHOME_TEST_PRIVATE_IP set to this host's LAN IP:
// go test -tags desktop,production -run TestLauncherPhotoImport -v -count=1
// Requires built app/dist, playwright-core and installed Chrome.
const {chromium}=require("playwright-core"),path=require("node:path"),fs=require("node:fs"),assert=require("node:assert/strict");
const build=process.argv[2],sessions=JSON.parse(process.env.CLEANHOME_TEST_TRANSFERS);
const root=path.resolve(process.env.CLEANHOME_TEST_DIST||path.join(__dirname,"../app/dist"),build);
const inbox=JSON.parse(process.env.CLEANHOME_TEST_INBOX);
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true});
 try{
  const ctx=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:.5});
  await ctx.grantPermissions(["local-network-access"],{origin:"http://localhost:18983"});
  const errors=[],requests=[];
  let fault="",held,offline=false,phoneSession="";
  const dashboard=inbox.address.replace(/48627$/,"48628");
  await ctx.route("**/*",async r=>{
   const url=new URL(r.request().url()),u=url.pathname.slice(1);
   if(url.host==="localhost:18983"){
    if(u.startsWith("$WEBAPIS"))return r.fulfill({contentType:"text/javascript",body:""});
    if(u==="config.js")return r.fulfill({contentType:"text/javascript",body:'window.TV_CONFIG='+JSON.stringify({name:"Clean Home",stamp:"qa",language:"en",city:"London",country:"GB",photoInbox:inbox})+';'});
    const file=path.resolve(root,u);
    if(file.startsWith(root+path.sep)&&fs.existsSync(file))return r.fulfill({path:file});
   }
   if(url.host===dashboard){
    if(u.startsWith("open/"))phoneSession=u.slice(5);
    return r.continue();
   }
   if(sessions.some(s=>s.address===url.host)){
    if(!u.startsWith("v1/ready/"))requests.push(u);
    if(offline)return r.abort();
    if(fault==="ack"&&u==="v1/ack")return r.abort();
    if(u.startsWith("v1/images/")){
     if(fault==="drop")return r.abort();
     if(fault==="hold"){held=r;return}
     if(fault==="corrupt"){
      const response=await r.fetch(),body=await response.body();
      body[body.length-1]^=1;
      return r.fulfill({response,body});
     }
    }
    return r.continue();
   }
   return r.abort();
  });
  // Compress only the wallpaper prefetch and rotation timers.
  await ctx.addInitScript(()=>{
   const orig=setTimeout;
   window.setTimeout=(f,d,...args)=>orig(f,d===900000?3200:d===870000?1900:d,...args);
  });
  let p;
  async function boot(){
   if(p)await p.close();
   p=await ctx.newPage();p.setDefaultTimeout(7500);
   p.on("pageerror",e=>errors.push(e.message));
   p.on("console",m=>{if(/mixed content|CORS|private network/i.test(m.text()))console.log(m.text().slice(0,200))});
   await p.goto("http://localhost:18983/index.html");
   await p.waitForSelector("#dock .tile");await p.waitForTimeout(600);
   assert(await p.evaluate(()=>!!window.crypto?.subtle));
  }
  async function open(){
   await p.locator(".navLabel").nth(8).evaluate(e=>e.parentNode.click());
   for(const k of ["ArrowDown","ArrowDown","Enter",...Array(7).fill("ArrowDown"),"Enter"])await p.keyboard.press(k);
   await p.waitForSelector("#tokenEditor input");
  }
  async function send(i){
   const {address,code}=sessions[i];
   await p.locator("#tokenEditor input").first().fill(address);
   await p.locator("#tokenEditor input").last().fill(code.match(/.{1,5}/g).join(" "));
   await p.locator("#tokenEditor button").first().click();
  }
  async function result(ok){
   await p.waitForFunction(()=>!document.querySelector("#tokenEditor")||!document.querySelector("#tokenEditor button").disabled);
   const visible=await p.locator("#tokenEditor").count();
   const msg=visible?await p.locator("#tokenEditor [role=status]").innerText():"";
   assert.equal(visible,ok?0:1,msg||"unexpected result");
   return msg;
  }
  async function album(){
   return p.evaluate(()=>new Promise((resolve,reject)=>{
    const req=indexedDB.open("clean-home-photos",1);
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
     const db=req.result,r=db.transaction("album").objectStore("album").get("active");
     r.onsuccess=()=>{db.close();resolve(r.result?.pictures.map(pic=>pic.name))};
     r.onerror=()=>reject(r.error);
    };
   }));
  }
  const wp=()=>p.evaluate(()=>localStorage.getItem("tv-wallpaper"));
  async function photo(){
   return p.evaluate(()=>{
    const img=document.querySelector('.wallpaper-still.on[src^="blob:"]');
    if(!img||img.naturalWidth!==1920)return -1;
    const c=document.createElement("canvas"),g=c.getContext("2d");g.drawImage(img,0,0);
    const rgb=Array.from(g.getImageData(1,1,1,1).data).slice(0,3);
    return rgb.indexOf(Math.max(...rgb));
   });
  }
  async function expectPhoto(id){
   await p.waitForFunction(()=>document.querySelectorAll(".wallpaper-still.on").length===1&&document.querySelector('.wallpaper-still.on[src^="blob:"]')?.naturalWidth===1920);
   assert.equal(await photo(),id);
  }
  await boot();
  await p.waitForFunction(()=>localStorage.getItem("tv-wallpaper")?.startsWith("user-"),null,{timeout:15000});
  assert.equal(await p.locator("#tokenEditor").count(),0);
  assert(requests.includes("v1/manifest"));
  assert.deepEqual(await album(),["Red","Green"]);
  await expectPhoto(0);
  const first=await wp();
  await p.waitForFunction(id=>localStorage.getItem("tv-wallpaper")!==id,first);
  await p.waitForTimeout(1000);await expectPhoto(1);
  console.log(build,"automatic signed import and rotation passed");
  const count=requests.length;
  offline=true;
  await boot();await expectPhoto(1);assert.deepEqual(await album(),["Red","Green"]);
  assert.equal(requests.length,count);
  console.log(build,"offline restart passed");
  offline=false;
  await p.locator(".navLabel").nth(8).evaluate(e=>e.parentNode.click());
  for(const key of ["ArrowDown","ArrowDown","Enter","ArrowDown","Enter"])await p.keyboard.press(key);
  await p.waitForSelector("#tokenEditor canvas");
  assert.match(phoneSession,/^[A-Za-z0-9_-]{22}$/);
  const mobile=await ctx.newPage();
  mobile.setDefaultTimeout(18000);
  await mobile.goto("http://"+dashboard+"/#"+phoneSession);
  await mobile.setInputFiles("#files",path.join(root,"wallpapers","default.jpg"));
  await mobile.click("#send");
  await mobile.getByText("Saved on your TV.",{exact:false}).waitFor();
  await mobile.close();
  assert.deepEqual(await album(),["Red","Green","Phone photo 3"]);
  console.log(build,"authenticated phone append passed");
  await p.keyboard.press("Escape");await p.keyboard.press("Escape");await p.keyboard.press("Escape");
  await open();
  for(fault of ["drop","corrupt","hold"]){
   await send(1);
   if(fault==="hold"){
    for(let i=0;i<60&&!held;i++)await p.waitForTimeout(100);
    assert(held,"missing held request");
    await p.locator("#tokenEditor button").last().click();
    await held.abort().catch(()=>{});
   }else await result(false);
   assert.deepEqual(await album(),["Red","Green","Phone photo 3"]);
  }
  console.log(build,"failed, corrupt and cancelled imports preserved the active album");
  await p.keyboard.press("Enter");await p.waitForSelector("#tokenEditor input");fault="ack";await send(2);
  assert.match(await result(false),/receipt|saved on TV/i);
  assert.deepEqual(await album(),["Blue"]);
  const images=requests.filter(u=>u.includes("images")).length;
  fault="";await send(2);await result(true);
  assert.equal(images,requests.filter(u=>u.includes("images")).length);
  await p.keyboard.press("Escape");await p.keyboard.press("Escape");
  await expectPhoto(2);
  await open();await send(3);await result(true);
  assert.deepEqual(await album(),[]);
  offline=true;await boot();assert.deepEqual(await album(),[]);assert(!String(await wp()).startsWith("user-"));
  assert.deepEqual(errors,[]);
  console.log(build,"receipt retry, local reuse and clear passed");
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
