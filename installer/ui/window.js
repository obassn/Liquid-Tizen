const byId=id=>document.getElementById(id);
function autoCheck(){return localStorage.getItem('auto')!=='off'}
function flash(text){byId('alert').hidden=false;byId('alert').textContent=text;clearTimeout(flash.timeout);flash.timeout=setTimeout(()=>byId('alert').hidden=true,5000)}
let changing=false;
function blockClose(){if(changing||document.querySelector('.bar')&&document.querySelector('#install:disabled')){flash('Wait for the current operation to finish.');return true}return false}
for(let id of ['auto','contrast','motion']){
 const input=byId(id);input.checked=id==='auto'?autoCheck():localStorage.getItem(id)==='on';
 function apply(){document.body.classList.toggle(id,input.checked)}
 apply();input.onchange=()=>{localStorage.setItem(id,input.checked?'on':'off');apply()}
}
byId('closeWindow').onclick=()=>quit();
byId('mini').onclick=()=>window.runtime?.WindowMinimise();
byId('maxi').onclick=()=>window.runtime?.WindowToggleMaximise();
byId('titlebar').ondblclick=e=>{if(!e.target.closest('button'))byId('maxi').click()};
byId('preferences').onclick=()=>{byId('build').textContent='Clean Home Setup '+(data?.version||'');byId('settings').showModal()};
function updateLabel(info){
 byId('updateBtn').hidden=!info.setup;
 byId('updateStatus').textContent=info.problem||(info.offline?'Automatic checks are off.':info.setup?'Version '+info.version+' is available.':'You’re up to date.');
 byId('download').hidden=!info.setup;
 byId('updateNotes').textContent=info.setup&&info.notes?('What’s new in '+info.version+':\n'+String(info.notes).replace(/[#*`]/g,'').trim()):'';
}
byId('updateBtn').onclick=()=>byId('preferences').click();
async function checkDesktop(){
 byId('checkNow').disabled=true;byId('updateStatus').textContent='Checking GitHub…';
 try{updateLabel(await api('updates',{}))}catch(e){byId('updateStatus').textContent=e.message}
 finally{byId('checkNow').disabled=false}
}
byId('checkNow').onclick=checkDesktop;
byId('download').onclick=async function(){
 changing=true;this.disabled=true;byId('checkNow').disabled=true;
 const bar=byId('updateBar'),fill=bar.querySelector('i');bar.hidden=false;fill.style.width='0%';
 try{
  await api('get-setup',{});let j;
  do{await new Promise(r=>setTimeout(r,400));j=await api('job');fill.style.width=(j.percent||0)+'%';byId('updateStatus').textContent=j.text||''}while(j.running);
  if(j.error){byId('updateStatus').textContent=j.error}
  else{fill.style.width='100%';byId('updateStatus').textContent=j.log||'Update complete. Restarting…'}
 }
 catch(e){byId('updateStatus').textContent=e.message}
 finally{changing=false;this.disabled=false;byId('checkNow').disabled=false}
};
function approved(name,detail){
 let box=byId('approval');box.returnValue='';byId('actionName').textContent=name;byId('actionText').textContent=detail;
 return new Promise(ok=>{box.onclose=()=>ok(box.returnValue==='apply');box.showModal()})
}
