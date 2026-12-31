"use strict";
const scene=document.querySelector("main"),focusBox=document.querySelector("#focus"),wall=document.querySelector("#wall"),
  result=document.querySelector("#result"),label=document.querySelector("#name");
const names=["HDMI 1","Netflix","DStv","Spotify","Plex","Internet","TV"];
const now=()=>performance.now()-epoch, x=i=>142+i*236, target=i=>"translateX("+x(i)+"px)";
let ready=0,index=1,run=false,steps,samples,changes,elapsed,longest,delays,timer;
scene.style.transform="scale("+Math.min(innerWidth/1920,innerHeight/1080)+")";
wall.onload=()=>{ready=now();console.log("wallpaper_ms="+ready.toFixed(1));};
wall.src="default.jpg";
focusBox.style.transform=target(index);
names.forEach((name,i)=>{
  const tile=document.createElement("div");
  tile.className="tile";tile.style.left=(x(i)+9)+"px";
  if(!i||i===6)tile.textContent=name;
  else{const img=new Image();img.src=name.toLowerCase()+".png";tile.appendChild(img);}
  scene.appendChild(tile);
});
const setup=now();
console.log("scene_ms="+setup.toFixed(1));
function begin(){
  run=true;steps=samples=changes=elapsed=longest=0;delays=[];
  result.textContent="Testing 48 focus transitions…";
  advance();
}
function advance(){move(Math.floor(steps++/6)%2===0?1:-1);}
function position(){return parseFloat(getComputedStyle(focusBox).transform.split(",")[4]);}
function move(direction){
  const start=now();
  clearInterval(timer);
  index=(index+direction+7)%7;
  label.textContent=names[index];
  let first=0,previous=start,last=position();
  focusBox.style.transition="transform 145ms linear";
  focusBox.style.transform=target(index);
  timer=setInterval(()=>{
    const at=now(),v=position();
    if(Math.abs(last-v)>.01){
      if(!first)first=at;
      else if(run){changes++;elapsed+=at-previous;longest=Math.max(longest,at-previous);}
      last=v;previous=at;
    }
    if(at-start<215)return;
    clearInterval(timer);
    const valid=first>0&&Math.abs(v-x(index))<1;
    if(!run){console.log(valid?"manual_first_motion_ms="+(first-start).toFixed(1):"manual_no_motion");return;}
    samples++;
    if(valid)delays.push(first-start);
    if(steps>=48)end("Complete");else advance();
  },8);
}
function exit(){if(window.tizen)tizen.application.getCurrentApplication().exit();}
function end(status){
  clearInterval(timer);run=false;delays.sort((a,b)=>a-b);
  const p95=(delays.length?delays[Math.ceil(delays.length*.95)-1]:-1).toFixed(1);
  const fps=(elapsed?changes*1000/elapsed:0).toFixed(1);
  result.textContent=status+"   •   "+delays.length+"/"+samples+"   •   "+fps+" sampled FPS   •   Motion p95 "+p95+" ms   •   Setup "+Math.round(setup)+" ms";
  const line="engine=web status="+status+" samples="+samples+" missed="+(samples-delays.length)+" motion_p95_ms="+p95+
    " sampled_fps="+fps+" max_gap_ms="+longest.toFixed(1)+" scene_ms="+setup.toFixed(1)+" wallpaper_ms="+ready.toFixed(1);
  console.log(line);
  if(status==="Complete"&&window.benchCallback){
    setTimeout(exit,2000);
    fetch(window.benchCallback,{method:"POST",body:line,credentials:"omit",redirect:"error",referrerPolicy:"no-referrer"}).catch(()=>console.log("post_failed"));
  }
}
document.addEventListener("keydown",event=>{
  if([27,10009].includes(event.keyCode))exit();
  if(event.keyCode===13&&!event.repeat){if(run)end("Stopped");else begin();}
  if([37,39].includes(event.keyCode)){if(run)end("Stopped");move(event.keyCode===39?1:-1);}
});
document.addEventListener("visibilitychange",()=>{if(document.hidden&&run)end("Paused");});
if(window.benchCallback)setTimeout(()=>{if(!run)begin();},1800);
