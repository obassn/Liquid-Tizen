const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const crypto=require("node:crypto").webcrypto;
async function test(provider){
  const cfg={provider,token:"fixture"},code="A".repeat(24);
  let stored,calls=0,revoked=false,command,empty=false;
  const c={crypto,window:{crypto,indexedDB:{}},TextEncoder,TextDecoder,CONFIG:{smartthings:cfg},
    AbortController,atob,setTimeout,clearTimeout,cloudStore:null,stState:{pending:{}},
    fetch:async(url,init)=>{
      if(url==="https://auth.example/v1/token"){
        assert.equal(init.headers.Authorization,"Bearer private");
        if(revoked)return new Response("",{status:401});
        const n=++calls;
        return Response.json({provider,access_token:"a"+n,project:"lab",expires_in:3600});
      }
      if(init.headers.Authorization==="Bearer a1")return new Response("",{status:401});
      if(init.body)command=JSON.parse(init.body);
      return Response.json({devices:empty?[]:[{type:"sdm.devices.types.THERMOSTAT",name:"devices/t",traits:{"sdm.devices.traits.Fan":{timerMode:"OFF"}}}]});
    }};
  vm.runInNewContext(fs.readFileSync("app/src/js/07c-cloud.js","utf8"),c);
  c.cloudStore=async v=>v?(stored=v):stored;
  const nonce=crypto.getRandomValues(new Uint8Array(12)),key=await crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",Buffer.from(code)),"AES-GCM",false,["encrypt"]);
  const sealed=await crypto.subtle.encrypt({name:"AES-GCM",iv:nonce,additionalData:Buffer.from(provider+":fixture")},key,Buffer.from(JSON.stringify({origin:"https://auth.example",device:"private"})));
  cfg.sealed=Buffer.concat([nonce,Buffer.from(sealed)]).toString("base64");
  await assert.rejects(c.cloudUnlock("wrong"),{code:"pair"});
  await c.cloudUnlock(code);
  assert.equal(stored.key.extractable,false);
  c.cloudSession=null;
  await Promise.all([1,2,3].map(()=>c.cloudAPI("/v1/devices",{})));
  assert.equal(calls,2);
  c.cloudSession.grant.until=0;
  await c.cloudAccess();
  assert.equal(calls,3);
  if(provider==="nest"){
    await c.nestRequest("/v1/devices",{});
    await c.nestRequest("/v1/devices/t/commands",{method:"POST",body:{commands:[{capability:"switch",command:"on"}]}});
    assert.equal(command.params.duration,"900s");
    empty=true;
    await c.nestRequest("/v1/devices",{});
    await assert.rejects(c.nestRequest("/v1/devices/t/status",{}),{code:404});
  }
  revoked=true;
  c.cloudSession.grant.until=0;
  await assert.rejects(c.cloudAccess(),{code:401});
  assert.equal(stored.revoked,true);
}
Promise.all(["samsung","nest"].map(test)).then(()=>console.log("Passed web pairing, rotation, concurrent renewal, revocation and Nest fan tests"));
