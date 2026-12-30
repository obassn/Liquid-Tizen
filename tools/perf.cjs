// Run after building app/dist. Requires playwright-core and installed Chrome.
// The limits are V8 old-space budgets, not total TV RAM. All external traffic is blocked.
const {chromium}=require("playwright-core"),path=require("node:path"),fs=require("node:fs"),assert=require("node:assert/strict");
(async()=>{
for(const [heap,rate] of [[64,4],[128,2],[256,1]]){
 const browser=await chromium.launch({channel:"chrome",headless:true,args:["--js-flags=--max-old-space-size="+heap]});
 try{
 for(const build of ["new","old"]){
 const root=path.resolve(process.argv[2]||path.resolve(__dirname,"../app/dist"),build);
 const page=await browser.newPage({viewport:{width:1920,height:1080}});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",route=>{
 const u=new URL(route.request().url()),file=path.resolve(root,u.pathname.slice(1));
 if(u.host!=="launcher.test"||!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.abort();
 return route.fulfill({path:file});
 });
 const c=await page.context().newCDPSession(page);
 await c.send("Emulation.setCPUThrottlingRate",{rate});
 await c.send("Performance.enable");
 const metrics=async()=>Object.fromEntries((await c.send("Performance.getMetrics")).metrics.map(m=>[m.name,m.value]));
 await page.goto("https://launcher.test/index.html");await page.waitForSelector("#dock .tile",{timeout:8000});
 await page.waitForTimeout(1400);
 const start=await metrics();
 const sample=await page.evaluate(async()=>{
 const wait=t=>new Promise(r=>setTimeout(r,t)),times=[],keys=[],frames=[];
 let last=0,id;
 function frame(now){if(last)frames.push(now-last);last=now;id=requestAnimationFrame(frame)}
 frame(performance.now());
 for(let j=0;j<3;j++)keys.push(...Array(6).fill(39),...Array(6).fill(37),38,39,39,37,37,40,40,39,37,27);
 for(let k of keys){
 const t=performance.now();
 for(let type of ["keydown","keyup"])document.dispatchEvent(new KeyboardEvent(type,{bubbles:true,keyCode:k,which:k}));
 times.push(performance.now()-t);await wait(65);
 }
 await wait(340);cancelAnimationFrame(id);
 const p95=a=>+a.sort((a,b)=>a-b)[Math.floor(a.length*.95)].toFixed(2);
 return {keyP95:p95(times),frameP95:p95(frames),over40:frames.filter(f=>f>40).length,home:!!document.querySelector("#dock .focus")};
 });
 const end=await metrics();
 await c.send("HeapProfiler.collectGarbage");
 const cleanup=await metrics();
 console.log(JSON.stringify({heap,rate,build,...sample,layouts:end.LayoutCount-start.LayoutCount,styleMs:Math.round((end.RecalcStyleDuration-start.RecalcStyleDuration)*1000),taskMs:Math.round((end.TaskDuration-start.TaskDuration)*1000),usedMB:+(cleanup.JSHeapUsedSize/1048576).toFixed(2),nodes:cleanup.Nodes,errors}));
 assert.deepEqual(errors,[]);assert(sample.home);await page.close();
 }
 }finally{await browser.close()}
}
})().catch(e=>{console.error(e);process.exitCode=1});
