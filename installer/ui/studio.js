"use strict";
const glyphs={
 photos:"M3 4h18v16H3z M3 16l5-5 5 5 3-3 5 5 M16 8h.1",
 tv:"M3 4h18v13H3z M9 20h6", guide:"M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
 remote:"M9 2h6q2 0 2 2v16q0 2-2 2H9q-2 0-2-2V4q0-2 2-2 M12 6h.1 M14 11a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M10 17h4",
 system:"M3 7h3m5 0h10M3 17h10m5 0h3 M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0",
 privacy:"M12 2l8 3v6q0 7-8 11-8-4-8-11V5z M9 11l2 2 4-4",
 debloat:"M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7",
 apps:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 17h7m-3.5-3.5v7",
 update:"M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
 edit:"M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4",extras:"M9 14l6-6m-5 0 4-4a5 5 0 0 1 7 7l-4 4M14 16l-4 4a5 5 0 0 1-7-7l4-4",
 arrow:"M9 5l7 7-7 7",plus:"M12 4v16M4 12h16",back:"M15 5l-7 7 7 7",
 refresh:"M20 5v6h-6M4 19v-6h6M5 8a8 8 0 0 1 15 3M4 13a8 8 0 0 0 15 3",
};
function icon(k){return '<svg class="symbol" viewBox="0 0 24 24" aria-hidden="true"><path d="'+glyphs[k]+'"/></svg>'}
const sections={tv:"Overview",guide:"Home & startup",remote:"Remote buttons",privacy:"Privacy",system:"System",debloat:"Debloat",apps:"Install app"};
function openSection(t,k){
 if(changing){flash("Wait for the current action to finish.");return}
 if(k==="tv")return tvInfo(t);
 if(k==="guide")return guide(t,"home");
 if(k==="debloat")return debloatPage(t);
 if(k==="apps")return apps();
 return controlPage(t,k);
}
function sideNav(t){
 if(!t)return;
 const box=byId("tvlist");
 box.insertAdjacentHTML("beforeend",'<nav aria-label="TV controls">'+Object.entries(sections).map(([id,label])=>'<button data-section="'+id+'" '+(overview===id?'aria-current="page"':'')+'>'+icon(id)+esc(label)+'</button>').join("")+'</nav>');
 box.querySelectorAll("[data-section]").forEach(b=>b.onclick=()=>openSection(t,b.dataset.section));
 byId("apps").hidden=true;byId("tvs").hidden=true;
}
function monitor(){
 return '<div class="displayArt" aria-hidden="true"><div class="screen"><div class="mountains"></div><span>09:41</span><div class="dockArt">'+[0,1,2,3,4,5].map(i=>'<i></i>').join("")+'</div></div></div>';
}
function overviewHTML(t,s,dec,v,due){
 const status=s.on===false?"Offline":s.on?"Online":"Checking";
 const items=[["guide","Home & startup","Home button, power on and resume"],["remote","Remote buttons","Listen for a button and assign an app"],["photos","Backgrounds","Add photos and rotate them on TV"],["edit","Name & icon","Customize the launcher"],["extras","Connections","SmartThings and Spotify"]];
 return '<div class="tvpanel"><div class="intro"><div><span class="presence '+status+'">'+status+'</span><h1>'+esc(t.name||t.model||t.ip)+'</h1><p>'+esc([dec.size?dec.size+'″':"",t.model||"Samsung TV",v?"Tizen "+v:""].filter(Boolean).join("  ·  "))+'</p><p class="address">'+esc(t.ip)+'</p></div>'+monitor()+'</div>'+
 '<div class="package"><img src="icons/home.png" alt=""><div><b>Clean Home</b><p>'+esc(t.version?"Installed version "+t.version:"Ready to install")+(due?" · "+esc(data.appVersion)+" available":"")+'</p></div><button data-go="update" class="'+(due||!t.version?"main":"")+'">'+(t.version?(due?"Update":"Reinstall"):"Install")+'</button></div><div class="run"></div>'+
 '<h2>Manage TV</h2><div class="actions">'+items.map(([k,a,b])=>'<button data-go="'+k+'">'+icon(k)+'<span><b>'+esc(a)+'</b><small>'+esc(b)+'</small></span>'+icon('arrow')+'</button>').join("")+'</div><div id="editor"></div>'+
 '<div class="footline"><button class="plain" id="probeAgain">'+icon("refresh")+' Check connection</button><button class="plain" id="editFull">Edit all settings</button><button id="forgetTV" class="plain">Forget TV</button></div>'+noteBox()+'</div>';
}
const controlCopy={
 system:[
 ["Updates",[
 ["firmware","Block firmware and software updates","Blocks automatic updates, including security fixes. Disable the block before updating. Some hosts also require DNS blocking."],
 ["delivery","Disable background app delivery","Stops automatic delivery of Samsung apps. Firmware blocking can also affect delivery."]]],
 ["Startup & performance",[
 ["quickboot","Quick boot","Starts Vetro earlier after power-on. Results vary by model."],
 ["performance","Extra performance mode","Vetro may close background apps to free memory. Unsaved activity could be lost."],
 ["multiscreen","Disable Multi View autostart","Open Multi View manually when you need it."],
 ["ambient","Stop Ambient Mode","Stops Samsung’s Ambient services and artwork."],
 ["keyguides","Hide remote guides","Marks supported remote tips as seen."]]],
 ["Developer access",[
 ["sdb-access","Allow SDB from the local network","Use only on a trusted private network. Turning this off may prevent future installs or access from Setup."]]]
 ],
 privacy:[
 ["Advertising & tracking",[
 ["telemetry","Stop viewing-data collection","Stops supported viewing and usage services. Review viewing consent separately in TV settings."],
 ["tracking-all","Disable advertising and tracking services","Changes ad, analytics and personalization components. Smart Hub ads may remain."],
 ["remotesupport","Disable Samsung remote support","Prevents Samsung support staff from remotely controlling this TV."],
 ["wifipresence","Disable Wi-Fi presence","Stops nearby phone detection. Phone setup or wake features may be affected."],
 ["dns","Enable DNS blocking","Applies Vetro’s saved domain list. Some streaming and sign-in services may stop working."]]],
 ["Voice & sharing",[
 ["voice-all","Disable all voice assistants","Turns off supported assistants, voice search and the remote’s voice button."],
 ["airplay","Disable AirPlay","Stops AirPlay discovery and playback on this TV."]]]
 ]
};
function controls(t,op,extra={},signal){
 return fetch("/api/controls",{method:"POST",headers:{"X-Setup":token,"Content-Type":"application/json"},body:JSON.stringify({id:t.id,control:{op,...extra}}),signal})
 .then(async r=>{let data=await r.json();if(!r.ok)throw Error(data.error||"Check the TV connection.");return data});
}
function choiceButton(label,on,disabled){
 return '<button class="toggle" role="switch" aria-label="'+esc(label)+'" aria-checked="'+(on?"true":"false")+'" '+(disabled?"disabled":"")+'><i></i></button>';
}
function settingRows(k,states){
 return controlCopy[k].map(([heading,items])=>'<h2>'+esc(heading)+'</h2><div class="settingsList">'+items.map(([id,label,desc])=>{
  const x=states[id]||{},valid=["on","off","partial"].includes(x.state);
  return '<div class="setting" data-option="'+id+'"><div><b>'+esc(label)+'</b><p>'+esc(desc)+'</p>'+(x.note?'<small>'+esc(x.note)+'</small>':"")+'</div>'+
   (valid?(x.state==="partial"?'<button data-set="on">Apply</button><button data-set="off">Undo</button>':choiceButton(label,x.state==="on",false)):'<small>'+(x.state==="unavailable"?"Unavailable":"Unknown")+'</small>')+'</div>';
 }).join("")+'</div>').join("");
}
async function controlPage(t,k){
 overview=k;selectedTV=t.id;note=null;clearTimeout(timer);
 byId("steps").innerHTML="";document.querySelector("section footer").hidden=true;
 page.innerHTML='<div class="topline"><h1>'+esc(sections[k])+'</h1><button id="refreshTV">'+icon("refresh")+' Refresh</button></div><p>'+esc(t.name||t.model||t.ip)+' · '+esc(k==="remote"?"App shortcuts":k==="privacy"?"Data collection and local services":"Updates, startup and developer access")+'</p><div id="panel" role="status"></div><div id="alternative"></div>';
 page.scrollTop=0;page.focus();paintSide();
 const box=$("#panel"),reload=()=>openSection(t,k);
 $("#refreshTV").onclick=reload;
 const v=seen[t.id]?.tizen||t.tizen||"";
 if(k==="privacy")$("#alternative").innerHTML='<details><summary>Privacy settings on the TV</summary>'+privacyTab(v)+'</details>';
 if(k==="remote")$("#alternative").innerHTML='<button id="homeKey" class="plain">'+icon("guide")+' Configure the Home button</button>';
 if(k==="system")$("#alternative").innerHTML='<button id="homeKey" class="plain">'+icon("guide")+' Startup options for this model</button>';
 if($("#homeKey"))$("#homeKey").onclick=()=>{if(!changing)guide(t,k==="system"?"startup":"home")};
 if(parseFloat(v)<6){
  box.innerHTML='<div class="message info">Tizen '+esc(v)+' supports standard setup. These controls need a compatible Vetro service. Use the TV options below.</div>';
  if(k==="privacy")$("#alternative details").open=true;
  return
 }
 box.innerHTML='<p class="pending">Reading settings from the TV…</p>';
 try{
  let info=await controls(t,k==="remote"?"remote":"read",{key:k});
  if(!box.isConnected)return;
  if(k==="remote"){renderRemote(t,info,box,reload);return}
  box.innerHTML=settingRows(k,info);
  if(info.dns?.state==="empty"){
   const entry=box.querySelector('[data-option="dns"]');
   entry.lastElementChild.remove();
   entry.firstElementChild.insertAdjacentHTML("beforeend",'<label class="field">Domains to block<textarea id="domains" rows="3" placeholder="One domain per line"></textarea></label><button id="saveDomains">Save domain list</button>');
   $("#saveDomains").onclick=async()=>{
    const domains=$("#domains").value.trim();
    if(!domains){$("#domains").focus();return}
    if(changing||!await approved("Save DNS list","Save these domains on "+(t.name||t.ip)+"? Blocking stays off until you enable it."))return;
    changing=true;
    try{await controls(t,"domains",{domains});changing=false;if(box.isConnected)reload()}
    catch(e){flash(e.message)}finally{changing=false}
   }
  }
  for(const btn of box.querySelectorAll("button:not(#saveDomains)")){
   const id=btn.closest("[data-option]").dataset.option;
   const [,title,desc]=controlCopy[k].flatMap(x=>x[1]).find(x=>x[0]===id);
   btn.onclick=async()=>{
    let expected=info[id].state,on=btn.dataset.set?btn.dataset.set==="on":expected!=="on";
    if(changing||!await approved(title,(on?"Apply":"Undo")+" on "+(t.name||t.ip)+"? "+desc))return;
    if(!box.isConnected)return;
    changing=true;btn.disabled=true;btn.classList.add("waiting");
    try{
     let result=await controls(t,"set",{key:id,on,expected});
     info[id]=result;flash(title+" · "+(on?"On":"Off"));
     if(box.isConnected){const scroll=page.scrollTop;changing=false;await controlPage(t,k);if(overview===k&&selectedTV===t.id)page.scrollTop=scroll}
    }catch(e){if(e.message==="PAIR")showPairing(t,box,false,reload);else flash(e.message)}
    finally{changing=false;btn.disabled=false;btn.classList.remove("waiting")}
   };
  }
 }catch(e){
  if(!box.isConnected)return;
  if(e.message==="PAIR")return showPairing(t,box,false,reload);
  box.innerHTML='<div class="message info">'+esc(e.message)+'</div><button id="checkVetro">Check Vetro setup</button>';
  $("#checkVetro").onclick=()=>guide(t,"root")
 }
}
function renderRemote(t,info,box,reload){
 const apps=Object.entries(info.apps).sort((a,b)=>a[1].localeCompare(b[1]));
 let code="",abort;
 const keyName=n=>localStorage.getItem("shortcut."+t.id+"."+n)||"Button "+n;
 box.innerHTML='<div class="capture"><div class="handset" aria-hidden="true"><i></i><b></b><span></span></div><div><h2>1. Listen to the remote</h2><p id="heard">Press Listen, then tap one remote button. Existing shortcuts pause briefly.</p><button id="listen" class="main">Listen</button></div></div>'+
 '<h2>2. Create a shortcut</h2><div class="row"><label class="field grow">App to open<select id="target" disabled><option value="">Choose an installed app</option>'+apps.map(([id,n])=>'<option value="'+esc(id)+'">'+esc(n)+'</option>').join("")+'</select></label><button class="main" id="make" disabled>Save shortcut</button></div><p id="remoteHelp" class="feedback" role="status"></p>'+
 '<h2>Remote shortcuts</h2><div class="settingsList"><div class="setting"><div><b>Use shortcuts on this TV</b><p>'+(info.enabled?(info.connected?"Active on the remote.":"Enabled, waiting for the remote."):"Off. Your saved shortcuts are kept.")+'</p></div>'+choiceButton("Use shortcuts",info.enabled,false)+'</div>'+
 info.rules.map((r,i)=>'<div class="setting"><div><b>'+esc(keyName(r.code))+'</b><p>'+esc(r.app?(info.apps[r.app]||r.app):"Advanced Vetro shortcut")+(r.enabled?"":" · Disabled")+'</p></div>'+(r.app?'<button data-edit="'+i+'">Change</button><button data-remove="'+i+'">Remove</button>':"")+'</div>').join("")+'</div>';
 const listen=$("#listen"),heard=$("#heard"),target=$("#target"),make=$("#make"),help=$("#remoteHelp");
 function choose(value,label){
  code=value;
  const old=info.rules.find(r=>r.code===code),reserved=info.reserved?.find(x=>String(x.code)===code);
  heard.textContent=label+" · Code "+code;
  target.disabled=!!reserved||!!(old&&!old.app)||!apps.length;
  target.value=old?.app||"";make.disabled=target.disabled||!target.value;
  help.textContent=reserved?"This button is used by "+(reserved.name||"Vetro")+". Choose another button.":old&&!old.app?"An advanced shortcut already uses this button. Choose another.":!apps.length?"No eligible apps. Refresh the installed app list.":old?"Changes will replace the previous shortcut.":info.tuner?"A tuner shortcut on this button will take priority only after you remove this mapping.":"";
 }
 function failed(e){
  if(e.message==="PAIR"&&box.isConnected)showPairing(t,box,false,reload);
  else help.textContent=e.name==="AbortError"?"Listening stopped.":e.message;
 }
 listen.onclick=async()=>{
  if(abort){listen.disabled=true;listen.textContent="Stopping…";await api("stop-listening",{}).catch(()=>{});return}
  if(changing)return;
  changing=true;abort=new AbortController();listen.textContent="Stop";listen.classList.add("listening");
  target.disabled=make.disabled=true;heard.textContent="Listening for one press…";help.textContent="";
  try{
   const ev=await controls(t,"listen",{},abort.signal);
   if(!box.isConnected)return;
   let name=(ev.key||"Button "+ev.code).replace(/^KEY_/,"").replaceAll("_"," ");
   localStorage.setItem("shortcut."+t.id+"."+ev.code,name);
   choose(ev.code,name);
  }catch(e){heard.textContent="Press Listen to try again.";if(listen.disabled)help.textContent="Listening stopped.";else failed(e)}
  finally{abort=null;changing=false;listen.disabled=false;listen.textContent="Listen again";listen.classList.remove("listening")}
 };
 target.onchange=()=>make.disabled=!code||!target.value;
 async function apply(op,detail,extra){
  if(changing||!await approved(op==="save"?"Save shortcut":op==="delete"?"Remove shortcut":"Remote interception",detail+" TV — "+(t.name||t.ip)))return;
  if(!box.isConnected)return;
  changing=true;help.textContent="Checking the TV…";
  try{
   await controls(t,op,{expected:info.revision,...extra});
   changing=false;flash("Remote settings saved on the TV.");if(box.isConnected)reload();
  }catch(e){failed(e)}finally{changing=false}
 }
 make.onclick=()=>apply("save","Use "+keyName(code)+" to open "+info.apps[target.value]+"? This replaces the button’s usual action."+(info.enabled?"":" This also enables saved remote shortcuts.")+(info.tuner?" A live TV tuner action on this button will be overridden.":""),{app:target.value,code,on:true});
 box.querySelector(".toggle").onclick=()=>apply("filter",info.enabled?"Pause all shortcuts? Vetro’s volume and number controls may return to Samsung.":"Enable all saved shortcuts for connected remotes?",{on:!info.enabled});
 box.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>{if(changing)return;let r=info.rules[b.dataset.edit];choose(r.code,keyName(r.code));target.focus()});
 box.querySelectorAll("[data-remove]").forEach(b=>b.onclick=()=>{let r=info.rules[b.dataset.remove];apply("delete","Remove the shortcut for "+keyName(r.code)+"?",{code:r.code})});
}
function resumeGuide(t,v){
 const year=decodeModel(t.model).year||0;
 const newer=year?year>=2025:v>=9, mid=year?year>=2022:v>=6.5;
 const path=newer?"Settings → All Settings → Advanced Features → Start Screen Options":mid?"Settings → All Settings → General & Privacy → Start Screen Options":"Settings → General → Smart Features";
 return '<h2>Resume the last app</h2><p>'+esc(path)+'</p><ol class="guide"><li>Note your current choices. Turn off <b>Autorun Smart Hub</b> and TV Plus startup if present.</li><li>Enable <b>Autorun Last App</b> if available. On German menus look for <b>Letzte App automatisch ausführen</b>.</li><li>Open Clean Home and put the TV in standby. Wake it and wait for the final screen.</li></ol>'+launchBtn+
 '<h2>Test this TV</h2><p>Record what actually opens. These results stay on this computer.</p><div class="settingsList">'+
 ["A store app resumes after standby","Clean Home resumes after standby","Clean Home returns after a full restart","Home returns from another app","Back returns from HDMI"].map((x,i)=>'<label class="setting">'+esc(x)+'<select data-test="'+i+'"><option value="">Untested</option><option value="yes">Yes</option><option value="no">No</option></select></label>').join("")+'</div><p id="interpret" role="status"></p>'+
 '<details><summary>Test HDMI return</summary><p>In Clean Home 1.7.0 on the TV, open Settings → Console and enable HDMI inside Clean Home. Choose a connected port, check picture and sound, then press Back. Turn it off to use normal input switching again.</p></details><p>Menu names and app eligibility vary by firmware. Restore your original startup choices to undo this test.</p>';
}
function bindResume(t){
 const list=Array.from(page.querySelectorAll("[data-test]"));
 if(!list.length)return;
 const key="startup."+t.id+".";
 function explain(){
  const [store,wake,cold,home,hdmi]=list.map(x=>x.value);
  const items=[];
  if(store==="yes"&&wake==="no")items.push("Last App works for the store app. This TV may skip sideloaded apps.");
  if(store==="no"&&wake==="no")items.push("Check Last App and TV Plus startup, then retest with an eligible store app.");
  if(wake==="yes"&&cold==="no")items.push("Standby works. Keep the TV in standby for a more consistent return.");
  if(home==="no")items.push("Last App does not reassign the Home key. Pin Clean Home in Samsung Apps for faster access.");
  if(hdmi==="no")items.push("Switch back to the standard HDMI mode in Console settings.");
  $("#interpret").textContent=items.join(" ")||"Standby, restart and remote buttons work independently.";
 }
 list.forEach((s,i)=>{s.value=localStorage.getItem(key+i)||"";s.onchange=()=>{localStorage.setItem(key+i,s.value);explain()}});
 explain()
}
function backgroundForm(){
 return '<h2>Personal backgrounds</h2><p>Choose up to 24 images. Setup crops them to widescreen. Two or more pictures rotate automatically on the TV.</p><label class="drop photoDrop"><input type="file" id="photos" accept="image/jpeg,image/png,image/webp" multiple>'+icon("photos")+'<span><b>Choose photos</b>or drop JPEG, PNG or WebP images here</span></label><p id="photoState" role="status"></p><div id="photoGrid"></div>';
}
async function preparePhoto(file){
 if(!/^image\/(jpeg|png|webp)$/i.test(file.type)||file.size>40*1024*1024)throw Error("Choose a JPEG, PNG or WebP up to 40 MB.");
 const img=new Image(),url=URL.createObjectURL(file);
 try{
  img.src=url;await img.decode();
  const c=document.createElement("canvas"),ratio=Math.max(1920/img.naturalWidth,1080/img.naturalHeight);
  c.width=1920;c.height=1080;
  let w=img.naturalWidth*ratio,h=img.naturalHeight*ratio;
  const g=c.getContext("2d");g.imageSmoothingQuality="high";g.drawImage(img,(1920-w)/2,(1080-h)/2,w,h);
  const blob=await new Promise(ok=>c.toBlob(ok,"image/jpeg",.9));
  if(!blob)throw Error("Image conversion failed.");
  const res=await api("background",blob);
  const mini=document.createElement("canvas");mini.width=192;mini.height=108;mini.getContext("2d").drawImage(c,0,0,192,108);
  return {id:res.id,name:file.name.replace(/\.[^.]+$/,"").slice(0,55),thumb:mini.toDataURL("image/jpeg",.72)}
 }finally{URL.revokeObjectURL(url)}
}
function bindBackgrounds(model){
 const input=$("#photos"),drop=$(".photoDrop"),box=$("#photoGrid"),message=$("#photoState"),apply=$("#savePictures");
 if(!Array.isArray(model.pictures))model.pictures=[];
 const photos=model.pictures;
 function render(){
  box.innerHTML=photos.map((pic,i)=>'<figure><img alt="" src="'+esc(pic.thumb)+'"><figcaption>'+esc(pic.name)+'</figcaption><button data-unpic="'+i+'" aria-label="Remove '+esc(pic.name)+'">×</button></figure>').join("");
  box.querySelectorAll("button").forEach(b=>b.onclick=()=>{if(changing)return;photos.splice(+b.dataset.unpic,1);message.textContent="";render();if(!apply)save()});
 }
 async function add(files){
  if(changing||!files.length)return;
  changing=true;input.disabled=true;if(apply)apply.disabled=true;
  const skipped=[];
  try{
   for(let i=0;i<files.length;i++){
    if(photos.length>=24){skipped.push("Maximum of 24 reached.");break}
    message.textContent="Preparing "+(i+1)+" of "+files.length+"…";
    try{
     const pic=await preparePhoto(files[i]);
     if(!photos.some(x=>x.id===pic.id)){photos.push(pic);render()}else skipped.push(pic.name+" is already included.");
    }catch(e){skipped.push(files[i].name+" • "+e.message)}
   }
   if(!apply)await saveNow();
   message.textContent=photos.length+" selected. "+skipped.join(" ");
   if(apply)apply.scrollIntoView({block:"nearest"});
  }catch(e){message.textContent=e.message}
  finally{input.disabled=false;changing=false;if(apply)apply.disabled=false;input.value=""}
 }
 input.onchange=()=>add(Array.from(input.files));
 drop.ondragover=e=>{e.preventDefault();drop.classList.add("over")};
 drop.ondragleave=()=>drop.classList.remove("over");
 drop.ondrop=e=>{e.preventDefault();drop.classList.remove("over");add(Array.from(e.dataTransfer.files))};
 render();
}
function editPhotos(t,host){
 const draft=JSON.parse(JSON.stringify(t.pick));
 host.innerHTML='<div class="editor">'+backgroundForm()+'<div class="row"><button id="savePictures" class="main">Apply to TV</button><button id="cancelPictures">Cancel</button></div><div id="photoResult"></div></div>';
 bindBackgrounds(draft);host.scrollIntoView({block:"start"});
 $("#cancelPictures").onclick=()=>{if(!changing)host.innerHTML=""};
 $("#savePictures").onclick=async()=>{
  if(changing||!await approved("Apply backgrounds","Reinstall Clean Home on "+(t.name||t.ip)+" with "+draft.pictures.length+" personal backgrounds?"))return;
  changing=true;pick=draft;
  try{if(await applyConfig(t,$("#photoResult"))){tvInfo(t.id);flash("Backgrounds applied.")}}
  finally{changing=false}
 };
}
document.addEventListener("click",e=>{if(changing&&document.querySelector(".photoDrop")&&!e.target.closest("dialog")){e.preventDefault();e.stopImmediatePropagation()}},true);
