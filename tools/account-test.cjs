// Isolated browser storage and controller test. No network or provider required.
const {chromium}=require("playwright-core"),fs=require("fs"),assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({channel:"chrome"});
  try{
    const page=await browser.newPage(),errors=[];
    page.setDefaultTimeout(4500);page.on("pageerror",e=>errors.push(e.message));
    const scripts=["07c-cloud","07c-local-account"].map(name=>fs.readFileSync("app/src/js/"+name+".js","utf8")).join("\n");
    await page.route("**/*",route=>route.fulfill({contentType:"text/html; charset=utf-8",body:`<body><script>
    var CONFIG={stamp:"fixture"},prefs={},tokenDialog=null,stPending=new Set(),savePrefs=()=>{},cancelSleep=()=>{};
    window.fetch=async (url,args)=>{
      if(args.headers.Authorization!=="Bearer "+"x".repeat(43))throw Error("unexpected key");
      if(url==="https://hub.example/api/")return Response.json({message:"API running."});
      return Response.json({provider:JSON.parse(args.body).provider,access_token:"test"});
    };
    ${scripts}
    restoreLocalAccount().then(smartSettings);
    </script></body>`}));
    for(const [provider,label] of [["samsung","SmartThings · Private"],["nest","Google Nest ·"],["ha","Home Assistant ·"]]){
      await page.goto("https://test.example/");
      await page.getByText(label).click();
      const f=page.locator("input");
      await f.first().fill("http://hub.example");
      await f.last().fill("x".repeat(43));
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await page.getByText("Use an HTTPS address",{exact:false}).waitFor({timeout:2000});
      await f.first().fill("https://hub.example");
      await Promise.all([page.waitForNavigation(),page.getByText("Verify and restart",{exact:false}).click()]);
      await page.getByText("Forget TV connection").waitFor();
      assert.equal(await page.evaluate(()=>CONFIG.smartthings.provider),provider);
      assert.equal(await page.evaluate(async()=> (await cloudStore(null,"tv")).key.extractable),false);
      assert(!(await page.evaluate(()=>JSON.stringify(localStorage))).includes("xxxxxxxxxx"));
      await page.getByText("Forget TV connection").click();
      await Promise.all([page.waitForNavigation(),page.getByText("Forget and restart").click()]);
      await page.getByText("Home Assistant ·").waitFor();
      assert.equal(await page.evaluate(()=>localAccountEnabled()),false);
    }
    assert.deepEqual(errors,[]);
    console.log("TV account picker, HTTPS validation, protected storage, restart and disconnect passed");
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
