// Static fixture only. Browser requests, including the report POST, never leave this process.
const {chromium}=require("playwright-core");
const path=require("node:path"),assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try {
    const errors=[],reports=[];
    const page=await browser.newPage({viewport:{width:1920,height:1080}});
    page.on("pageerror",error=>errors.push(String(error)));
    const assets=path.resolve(__dirname,"../app/static");
    await page.route("**/*",route=>{
      const req=route.request(),url=new URL(req.url()),name=url.pathname.slice(1);
      if(url.origin!=="https://bench.test")return route.abort();
      if(name==="bench"&&req.method()==="POST"){
        reports.push(req.postData());
        return route.fulfill({status:204});
      }
      if(name==="config.js")return route.fulfill({contentType:"application/javascript",body:'window.benchCallback="/bench";'});
      if(name==="index.html"||name==="bench.js")return route.fulfill({path:path.join(__dirname,"web",name)});
      if(name==="default.jpg")return route.fulfill({path:path.join(assets,"wallpapers",name)});
      if(/^(netflix|spotify|internet|plex|dstv)\.png$/.test(name))return route.fulfill({path:path.join(assets,"icons/apps",name)});
      return route.abort();
    });
    await page.goto("https://bench.test/index.html");
    assert.equal(await page.locator(".tile").count(),7);
    assert(await page.evaluate(()=>[...document.images].every(img=>img.naturalWidth>0)));
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.locator("#name").textContent(),"DStv");
    await page.keyboard.press("ArrowLeft");
    const report=page.waitForRequest("**/bench",{timeout:30000});
    await report;
    await page.waitForTimeout(100);
    assert.deepEqual(errors,[]);
    assert.equal(reports.length,1);
    assert.match(reports[0],/^engine=web status=Complete samples=48 missed=\d+ motion_p95_ms=[\d.]+ sampled_fps=[\d.]+ max_gap_ms=[\d.]+ scene_ms=[\d.]+ wallpaper_ms=[\d.]+$/);
    console.log("Browser simulation only",reports[0]);
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
