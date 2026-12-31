"use strict";

function compatibilityFacts(t, wizard) {
  const live = wizard ? t : seen[t.id] || {};
  const c = live.compatibility || t.compatibility || {};
  const platform = live.tizen || t.tizen || "";
  const year = decodeModel(t.model).year;
  const facts = [
    ["Model",t.model],["Model year",year ? year+" · estimated" : ""],
    ["Operating system",platform && "Tizen "+platform],["API level",c.api],
    ["Browser engine",c.engine && c.engine+(c.estimated ? " · estimated" : "")],
    ["Processor",c.cpu],["Available RAM",c.ram],["Free storage",c.storage],
    ["Native apps",c.native],[".NET runtime",c.dotnet],["Device profile",c.profile],
    ["Web signing",t.expires ? "Valid until "+t.expires : c.signing]
  ];
  const source = wizard || live.port ? "Connected TV" : "Saved TV";
  const build = c.build === "app-new" ? "Web · modern" : c.build === "app-old" ? "Web · compatibility" : "Web";
  return '<div class="compatibilityTitle"><b>'+source+'</b><span>'+build+'</span></div>'+
    '<dl class="compatibilityFacts">'+facts.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd'+(v?'':' class="missing"')+'>'+esc(v || "Not reported")+'</dd></div>').join("")+'</dl>'+
    '<p>Model year comes from the model code. Estimated browser versions follow Samsung’s Tizen specifications. Available memory and storage appear only when the TV reports them.</p>';
}

function compatibilityPanel(t, model, wizard) {
  const choice = model.launcherMode==="web" ? "web" : "auto";
  const option = (id,name,detail) =>
    '<label><input type="radio" name="launcherMode" value="'+id+'" '+(choice===id?"checked":"")+(id==="native"?" disabled":"")+'><span><b>'+name+'</b><small>'+detail+'</small></span></label>';
  return '<div class="compatibility"><fieldset><legend>Launcher type</legend>'+
    option("auto","Auto","Setup selects the Web build for this TV’s Tizen version.")+
    option("web","Always use Web","Keep using the compatible Web build on future updates.")+
    option("native","Native · experimental","Unavailable until a signed build matches Web features and passes device benchmarks.")+
    '</fieldset><p role="status" id="modeStatus"></p>'+
    (wizard?'<details><summary>TV compatibility details</summary>':'')+
    '<div id="compatibilityFacts">'+compatibilityFacts(t,wizard)+'</div>'+(wizard?'</details>':'')+'</div>';
}

function refreshCompatibility(t) {
  const facts=$("#compatibilityFacts");
  if(facts)facts.innerHTML=compatibilityFacts(t,false);
}

function bindLauncherMode(model,t) {
  const panel=$(".compatibility");
  panel.querySelector("fieldset").onchange=async e=>{
    const mode=e.target.value;
    if(!t){model.launcherMode=mode;save();return;}
    const field=e.currentTarget, status=panel.querySelector("#modeStatus");
    field.disabled=true;
    try {
      await api("launcher-mode",{id:t.id,q:mode});
      model.launcherMode=t.pick.launcherMode=mode;
      status.textContent="Saved for the next install or update.";
    } catch (error) {
      field.querySelector(model.launcherMode==="web"?'[value="web"]':'[value="auto"]').checked=true;
      status.textContent=error.message;
    } finally {field.disabled=false;}
  };
}
function editCompatibility(t,box,draft) {
  box.innerHTML=compatibilityPanel(t,draft,false);
  bindLauncherMode(draft,t);
}
