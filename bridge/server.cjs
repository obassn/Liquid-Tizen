const fs=require('fs'),http=require('http'),crypto=require('crypto'),path=require('path');
// Never controlled from the TV, whatever else such a device offers.
const SENSITIVE=/lock|doorControl|valve|oven|cooktop|alarm|garageDoor|thermostat|heating|washer|dryer|robotCleaner|rangeHood|refrigerat/i;
const number=v=>typeof v==='number'&&Number.isFinite(v);
const texts=v=>Array.isArray(v)?v.filter(x=>typeof x==='string').slice(0,12):[];
// What the TV may show and change, read from the capabilities of the device itself.
function controlsOf(caps,val,kind){
 const list=[],add=(type,data)=>list.push({type,...data});
 if(['on','off'].includes(val('switch','switch')))add('power',{value:val('switch','switch')});
 if(number(val('switchLevel','level')))add('level',{value:val('switchLevel','level'),min:1,max:100,step:5});
 if(caps.colorControl)add('color',{hue:number(val('colorControl','hue'))?val('colorControl','hue'):0,saturation:number(val('colorControl','saturation'))?val('colorControl','saturation'):0});
 if(caps.colorTemperature){
  const range=val('colorTemperature','colorTemperatureRange')||{};
  const min=number(range.minimum)?range.minimum:2200,max=number(range.maximum)?range.maximum:6500;
  add('white',{value:number(val('colorTemperature','colorTemperature'))?val('colorTemperature','colorTemperature'):min,min,max,step:Math.max(50,Math.round((max-min)/20/50)*50)});
 }
 if(number(val('audioVolume','volume')))add('volume',{value:val('audioVolume','volume'),min:0,max:100,step:2});
 if(['muted','unmuted'].includes(val('audioMute','mute')))add('mute',{value:val('audioMute','mute')});
 if(caps.mediaPlayback){
  const can=texts(val('mediaPlayback','supportedPlaybackCommands')).filter(x=>['play','pause','stop','rewind','fastForward'].includes(x));
  add('playback',{value:val('mediaPlayback','playbackStatus')||'',options:can.length?can:['play','pause','stop']});
 }
 const map=val('samsungvd.mediaInputSource','supportedInputSourcesMap');
 if(Array.isArray(map)&&map.length)add('input',{vd:true,value:val('samsungvd.mediaInputSource','inputSource')||'',options:map.slice(0,12).map(x=>({id:String(x.id),name:String(x.name||x.id)}))});
 else if(texts(val('mediaInputSource','supportedInputSources')).length)add('input',{value:val('mediaInputSource','inputSource')||'',options:texts(val('mediaInputSource','supportedInputSources')).map(x=>({id:x,name:x}))});
 if(caps.windowShade)add('shade',{value:val('windowShade','windowShade')||'',options:['open','pause','close']});
 if(number(val('windowShadeLevel','shadeLevel')))add('shadeLevel',{value:val('windowShadeLevel','shadeLevel'),min:0,max:100,step:10});
 if(number(val('fanSpeed','fanSpeed')))add('fan',{value:val('fanSpeed','fanSpeed'),min:0,max:4,step:1});
 if(caps.airConditionerMode){
  add('mode',{value:val('airConditionerMode','airConditionerMode')||'',options:texts(val('airConditionerMode','supportedAcModes')).map(x=>({id:x,name:x}))});
  const wind=texts(val('airConditionerFanMode','supportedAcFanModes'));
  if(wind.length)add('wind',{value:val('airConditionerFanMode','fanMode')||'',options:wind.map(x=>({id:x,name:x}))});
  if(number(val('thermostatCoolingSetpoint','coolingSetpoint')))add('cool',{value:val('thermostatCoolingSetpoint','coolingSetpoint'),min:16,max:30,step:1});
 }
 return list;
}
function normalize(d){
 const m=d.components?.find(x=>x.id==='main');if(!m)return;
 const caps=Object.fromEntries(m.capabilities.map(c=>[c.id,c.status||{}]));
 const val=(c,a)=>caps[c]?.[a]?.value;
 const kind=m.categories?.[0]?.name||d.deviceTypeName||'Device';
 const state=val('switch','switch'),level=val('switchLevel','level');
 const offline=d.healthState?.state==='OFFLINE';
 const info=[];
 for(const [c,a,u] of [['temperatureMeasurement','temperature','°'],['relativeHumidityMeasurement','humidity','% humidity'],['contactSensor','contact',''],['motionSensor','motion',''],['lock','lock',''],['battery','battery','% battery'],['powerMeter','power',' W'],['waterSensor','water','']]){
  const v=val(c,a);if(v!=null)info.push(String(v)+u+(c==='temperatureMeasurement'?(caps[c][a].unit||'C'):''));
 }
 // An air conditioner carries thermostat capabilities of its own; everything else with one stays read only.
 const cooler=!!caps.airConditionerMode;
 const sensitive=Object.keys(caps).some(c=>SENSITIVE.test(cooler?c.replace(/thermostat/i,''):c));
 const controls=offline||sensitive?[]:controlsOf(caps,val,kind);
 const available=controls.some(c=>c.type==='power');
 return {id:d.deviceId,name:String(d.label||d.name).slice(0,65),kind,room:d.roomName||'',info:info.join(' · '),state:offline?'Offline':state||'',level:number(level)?level:null,can:available,dim:available&&number(level)&&/light|bulb|dimmer/i.test(kind),controls};
}
// The one command for a control, or an error when the device does not offer it or the value is out of range.
function commandFor(d,type,value){
 const c=d?.controls?.find(x=>x.type===type);
 if(!c)throw Error('Unsupported');
 const main=(capability,command,...args)=>({component:'main',capability,command,arguments:args});
 const within=(min,max)=>{if(!number(value)||value<min||value>max)throw Error('Out of range');return Math.round(value);};
 const option=()=>{const ids=c.options.map(x=>typeof x==='string'?x:x.id);if(!ids.includes(value))throw Error('Unsupported');return value;};
 switch(type){
  case 'power':if(value!=='on'&&value!=='off')throw Error('Unsupported');return main('switch',value);
  case 'level':return main('switchLevel','setLevel',within(1,100));
  case 'color':
   if(!value||![value.hue,value.saturation].every(v=>number(v)&&v>=0&&v<=100))throw Error('Out of range');
   return main('colorControl','setColor',{hue:value.hue,saturation:value.saturation});
  case 'white':return main('colorTemperature','setColorTemperature',within(c.min,c.max));
  case 'volume':return main('audioVolume','setVolume',within(0,100));
  case 'mute':if(value!=='muted'&&value!=='unmuted')throw Error('Unsupported');return main('audioMute',value==='muted'?'mute':'unmute');
  case 'playback':return main('mediaPlayback',option());
  case 'input':option();return main(c.vd?'samsungvd.mediaInputSource':'mediaInputSource','setInputSource',value);
  case 'shade':return main('windowShade',option());
  case 'shadeLevel':return main('windowShadeLevel','setShadeLevel',within(0,100));
  case 'fan':return main('fanSpeed','setFanSpeed',within(0,4));
  case 'mode':return main('airConditionerMode','setAirConditionerMode',option());
  case 'wind':return main('airConditionerFanMode','setFanMode',option());
  case 'cool':return main('thermostatCoolingSetpoint','setCoolingSetpoint',within(c.min,c.max));
 }
 throw Error('Unsupported');
}
function reached(d,type,value){
 const c=d.controls.find(x=>x.type===type);
 if(!c)return false;
 if(type==='color')return Math.abs(c.hue-value.hue)<=2&&Math.abs(c.saturation-value.saturation)<=2;
 if(type==='playback'||type==='shade')return true;
 if(type==='white')return Math.abs(c.value-value)<=100;
 return c.value===value;
}
let clientPromise;
async function signedClient(){
 if(!clientPromise)clientPromise=import('./node_modules/@smartthings/cli/dist/src/lib/command/api-command.js')
 .then(({apiCommand})=>apiCommand({profile:'cleanhome',language:'en'})).then(x=>x.client)
 .catch(err=>{clientPromise=null;throw err});
 return clientPromise;
}
function bounded(work,ms=9000){
 let timer;
 return Promise.race([work,new Promise((_,fail)=>{timer=setTimeout(()=>fail(Error('Timeout')),ms)})]).finally(()=>clearTimeout(timer));
}
function makeHandler(getClient=signedClient,delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 let devices=[],listing=null,stamp=0,rooms={},roomsAt=0,scenes=[];
 const pending=new Set();
 // Room names are a nicety: a failure here never hides a device.
 async function readRooms(client,rows){
  if(Date.now()-roomsAt<600000)return;
  roomsAt=Date.now();
  try{
   const places=[...new Set(rows.map(x=>x.locationId).filter(Boolean))].slice(0,4);
   const lists=await bounded(Promise.all(places.map(id=>client.rooms.list(id))),4000);
   rooms=Object.fromEntries(lists.flat().map(x=>[x.roomId,x.name]));
  }catch(e){roomsAt=Date.now()-570000;}
 }
 const named=d=>normalize({...d,roomName:rooms[d.roomId]});
 async function list(){
  if(!listing)listing=bounded(getClient().then(async client=>{
    const rows=await client.devices.list({includeHealth:true,includeStatus:true});
    await readRooms(client,rows);
    return rows;
   }),13000).then(rows=>{
    devices=rows.map(named).filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name));stamp=Date.now();
    return devices;
   }).finally(()=>{listing=null;});
  return listing;
 }
 async function listScenes(){
  scenes=(await bounded((await getClient()).scenes.list())).filter(x=>x.sceneId&&x.sceneName).map(x=>({id:x.sceneId,name:String(x.sceneName).slice(0,40)}));
  return scenes;
 }
 return async function handle(m){
  let locked=false,sent=false;
  try{
   if(m.op==='list')return {devices:await list(),version:2};
   if(m.op==='scenes')return {scenes:await listScenes()};
   if(typeof m.id!=='string')return {error:'Invalid device.'};
   if(m.op==='scene'){
    if(!scenes.length)await listScenes();
    const scene=scenes.find(x=>x.id===m.id);
    if(!scene)return {error:'This scene no longer exists.'};
    const client=await getClient();sent=true;
    await bounded(client.scenes.execute(scene.id));
    stamp=0;
    return {scene};
   }
   if(pending.has(m.id))return {error:'A change is already in progress.'};
   pending.add(m.id);locked=true;
   if(Date.now()-stamp>20000||listing)await list();
   const target=devices.find(x=>x.id===m.id);
   if(!target?.controls.length)return {error:'Device offline or read only. Refresh to check.'};
   // Version 1 of the TV app sends "on", "off" or a brightness.
   const type=m.op==='set'?m.control:typeof m.op==='number'?'level':'power',value=m.op==='set'?m.value:m.op;
   let cmd;
   try{cmd=commandFor(target,type,value);}catch(e){return {error:'This device does not support that change.'};}
   const client=await getClient();sent=true;
   const reply=await bounded(client.devices.executeCommands(target.id,[cmd]));
   if(reply?.results?.some(x=>['FAILED','REJECTED','ERROR'].includes(x.status)))return {error:'SmartThings rejected this change.'};
   let actual;
   for(const pause of [250,650,1200]){
    await delay(pause);
    actual=named(await bounded(client.devices.get(target.id,{includeStatus:true}),3500));
    if(actual&&actual.id===target.id){
     // One lookup leaves out the online state and may leave out the room.
     actual.room=actual.room||target.room;
     if(reached(actual,type,value)){
      devices=devices.map(x=>x.id===actual.id?actual:x);
      return {device:actual,devices};
     }
    }
   }
   return {error:'Change not confirmed. Refresh to check the device.'};
  }catch(err){
   const code=err?.response?.status||err?.statusCode;
   if(code===401||code===403){clientPromise=null;return {error:'SmartThings access denied. Check account permissions.'};}
   return {error:sent?'No confirmation. Refresh to check the device.':'SmartThings unavailable. Check connection and sign-in.'};
  }finally{if(locked)pending.delete(m.id);}
 };
}

module.exports={normalize,commandFor,makeHandler,signedClient};
if(require.main===module){
 // settings.json is written by the setup program: {"tv": address of the TV, "key": 32 random bytes in Base64}.
 const settings=JSON.parse(fs.readFileSync(path.join(__dirname,'settings.json'),'utf8')),key=Buffer.from(settings.key,'base64');
 const seen=new Map(),handle=makeHandler(),port=18795;
 if(process.argv.includes('--login')){signedClient().then(c=>c.devices.list()).then(d=>{console.log('Signed in. Devices found: '+d.length);process.exit(0)},e=>{console.error(e.message);process.exit(1)});}
 else http.createServer((req,res)=>{
  const from=req.socket.remoteAddress.replace('::ffff:','');
  if(from!==settings.tv||req.url!=='/home'){res.writeHead(403);return res.end();}
  res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cache-Control','no-store');
  if(req.method==='OPTIONS'){res.setHeader('Access-Control-Allow-Private-Network','true');res.setHeader('Access-Control-Allow-Methods','POST');res.writeHead(204);return res.end();}
  if(req.method!=='POST'){res.writeHead(405);return res.end();}
  let body='';req.on('data',v=>{body+=v;if(body.length>4096)req.destroy();});
  req.on('end',async()=>{
   try{
    const buf=Buffer.from(body,'base64'),iv=buf.subarray(0,12),id=iv.toString('hex'),dec=crypto.createDecipheriv('aes-256-gcm',key,iv);
    dec.setAuthTag(buf.subarray(-16));
    const m=JSON.parse(Buffer.concat([dec.update(buf.subarray(12,-16)),dec.final()]));
    for(const [i,t] of seen)if(t<Date.now()-120000)seen.delete(i);
    if(!Number.isFinite(m.time)||Math.abs(Date.now()-m.time)>60000||seen.has(id))throw Error();
    seen.set(id,Date.now());
    const result=await handle(m),nonce=crypto.randomBytes(12),enc=crypto.createCipheriv('aes-256-gcm',key,nonce);
    res.end(Buffer.concat([nonce,enc.update(JSON.stringify({...result,reply:id})),enc.final(),enc.getAuthTag()]).toString('base64'));
   }catch(e){res.writeHead(403);res.end();}
  });
 }).listen(port,()=>console.log('SmartThings bridge is running. Keep this window open.'));
}
