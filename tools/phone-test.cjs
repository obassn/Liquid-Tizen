const {chromium}=require('playwright-core'),{spawn}=require("node:child_process"),assert=require("node:assert/strict");
const {once}=require("node:events");
(async()=>{
 const server=spawn("dotnet",["tools/import-host/bin/Release/net8.0/ImportHost.dll","phone/index.html"],{stdio:["ignore","pipe","inherit"]});
 let browser;
 try{
  const result=once(server,"exit");
  const url=await Promise.race([once(server.stdout,"data").then(([b])=>b.toString().trim()),result.then(()=>{throw Error("Server failed")})]);
  assert.match(url,/^http:.*#[-_A-Za-z0-9]{22}$/);
  browser=await chromium.launch({channel:"chrome"});
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  p.on("requestfailed",r=>console.log(r.method(),r.failure()));
  assert.equal((await p.goto(url)).status(),200);
  const bad=await p.evaluate(async()=>{
    const send=(token)=>fetch("/photos",{method:"POST",headers:{"X-Session":token},body:"invalid image data"}).then(r=>r.status);
    return [await send("bad"),await send(location.hash.slice(1))];
  });
  assert.deepEqual(bad,[403,400]);
  await p.locator("#files").setInputFiles(["app/static/wallpapers/default.jpg","app/static/icon.png","app/static/icon.png"]);
  await p.waitForFunction(()=>document.querySelectorAll("figure").length===3);
  await p.locator("figure button").last().click();
  if(process.env.PHONE_PREVIEW)await p.screenshot({path:process.env.PHONE_PREVIEW});
  await p.locator("#send").click();
  await p.waitForFunction(()=>document.querySelector("#status").textContent.includes("Saved"),null,{timeout:8000});
  assert.equal((await result)[0],0);
  console.log("Mobile browser passed two-photo upload, removal, invalid key, invalid file and native restart storage checks");
 }finally{if(browser)await browser.close();if(server.exitCode===null)server.kill();}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
