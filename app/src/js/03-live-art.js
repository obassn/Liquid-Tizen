  var liveCanvas=document.getElementById("landscape"),activeArt="",artFrozen=false,lastDraw=0,artFrame=0,artDelay=0;
  function paintArt(canvas,id,t){
    var g=canvas.getContext("2d"),sin=Math.sin,cos=Math.cos,pi=Math.PI;
    g.setTransform(canvas.width/960,0,0,canvas.height/540,0,0);
    function ramp(cols,a,b,c,d){var q=g.createLinearGradient(a||0,b||0,c||0,d||540);cols.forEach(function(col,i){q.addColorStop(i/(cols.length-1),col);});return q;}
    function fill(color){g.fillStyle=color;g.fillRect(0,0,960,540);}
    function disc(x,y,r,c){g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,pi*2);g.fill();}
    function light(x,y,r,c){var q=g.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,c);q.addColorStop(1,"transparent");disc(x,y,r,q);}
    if(id==="eclipse"||id==="glow"||id==="tidal"||id==="dunes"){
      var moon=id==="eclipse",ocean=id==="tidal",gold=id==="dunes";
      fill(ramp(moon?["#04091c","#392863","#fe8057"]:ocean?["#010821","#03485a","#070b2c"]:gold?["#542852","#ff8562","#ffdead"]:["#041520","#126053","#8ac788"]));
      var cx=587+36*sin(t*.06),cy=198+12*cos(t*.08);
      if(!ocean){
        light(cx,cy,310,moon?"#ff8e4a":gold?"#ffe37a":"#bae79080");
        disc(cx,cy,moon?88:52,gold?"#fff1c5":"#e7ffeb");
        if(moon)disc(cx+6*sin(t*.11),cy-5,87,"#0e1028");
      }
      for(var j=0;j<(ocean?48:6);j++){
        g.beginPath();
        for(var x=0;x<=970;x+=10){
          var h=ocean?260+j*4+75*sin(x*.007+j*.083+t*.22)+45*cos(x*.011-t*.27):
            303+j*40+38*sin(x*.007+j*4+t*.04)+16*cos(x*.013+j*3);
          g.lineTo(x,h);
        }
        if(ocean){g.strokeStyle="rgba(90,255,235,"+(.32+.28*sin(j*.36+t*.35))+")";g.lineWidth=1.6;g.stroke();}
        else{
          g.lineTo(970,550);g.lineTo(0,550);
          g.fillStyle=ramp(gold?["#ffac69","#8f3442","#1d122f"]:["#20374d","#050c20"],0,255+j*18,0,410+j*28);g.fill();
        }
      }
      if(!gold)for(var a=0;a<82;a++){
        var px=480+462*sin(a*348.39)+12*sin(t*.22+a),py=moon?126+117*cos(a*79):290+180*cos(a*79+t*.04);
        if(moon&&Math.hypot(px-cx,py-cy)<94)continue;
        g.globalAlpha=.5+.46*sin(a+t*.8);disc(px,py,moon?1:2,moon?"white":"#dfffb2");if(!moon&&!ocean)light(px,py,12,"#d4ff66aa");
      }
      g.globalAlpha=1;return;
    }
    if(id==="off"){fill("#080d17");return;}
    if(id==="alpine"||id==="polar"){
      var night=id==="polar";
      fill(ramp(night?["#03091a","#0b2947","#208181","#111732"]:["#14264a","#ae567a","#ffa47c","#422248"],0,0,0,405));
      var sx=night?691:612,sy=night?144:219;
      if(night){
        for(var i=1;i<115;i++){g.globalAlpha=.55+.35*sin(t+i);disc((i*179.217)%960,(i*17.73)%256,.4+i%4*.21,"#fff");}g.globalAlpha=1;
        for(var k=0;k<2;k++){
          for(var x=0;x<960;x+=3){
            var y=166+42*sin(x*.008+t*.29+k)+24*cos(x*.014-t*.21+k)+k*34;
            var col=k?"#70a4ff":"#4dffcf";
            g.globalAlpha=(.28+.17*cos(x*.012+t*.33))*(.84+.16*cos(x*.68+t));
            g.fillStyle=ramp([col+"00",col+"55",col,col+"00"],0,y-140,0,y+20);g.fillRect(x,y-140,3.2,160);
          }
        }g.globalAlpha=1;
      }
      light(sx,sy,night?100:195,night?"#b9daff50":"#ffba70e0");disc(sx,sy,night?21:48,night?"#ebfaff":"#ffdfae");
      var shades=night?["#24546a","#17384e","#0c2338","#061228"]:["#a05570","#794260","#442d51","#191c38"];
      shades.forEach(function(c,k){
        g.fillStyle=c;g.beginPath();g.moveTo(0,340);
        for(var x=0;x<=962;x+=2){
          var h=240+32*k+sin(.011*x+2*k)*24+sin(x*.024+k)*9+sin(x*.09+k)*2-60*Math.abs(x-580)/580;
          g.lineTo(x,h);
        }g.lineTo(962,350);g.closePath();g.fill();
      });
      g.fillStyle=ramp(night?["#17445a","#051128"]:["#995672","#121933"],0,337,0,515);g.fillRect(0,337,960,210);
      for(var i=0;i<94;i++){
        var y=338+(i*.935)%84,w=6+18*(1+sin(i*78+t*.8));
        g.globalAlpha=(1-i/96)*.54;g.fillStyle=night?"#81f1ed":"#ffcb94";g.fillRect(sx+sin(i*45+t)*i*.68-w/2,y,w,.8);
      }g.globalAlpha=1;return;
    }
    var warm=id==="ember",sea=id==="reef";
    var palette=warm?["#1b102c","#77314c","#ff6c45","#ffcd8b","#aa305c","#271534"]:sea?["#031c2b","#075371","#15c4c0","#c1ffdb","#2194b1","#062741"]:["#0c1032","#332676","#8c61ed","#ffb5e3","#4561e7","#120e42"];
    fill(ramp([palette[0],palette[1],palette[5]],0,0,960,540));
    light(700+110*cos(t*.18),160+50*sin(t*.17),440,palette[2]+"b0");
    for(var k=0;k<5;k++){
      var y=116+76*k,phase=t*.17+k*.8,delta=sin(phase)*64;
      g.beginPath();g.moveTo(-20,y+65);g.bezierCurveTo(270,y+250+delta,455+delta,y-180,700,y-25+delta);g.quadraticCurveTo(850,y+75,985,y-114+delta);g.lineTo(990,560);g.lineTo(-20,560);g.closePath();
      g.fillStyle=ramp([palette[k===4?1:3],palette[(k%3)+1],palette[5],palette[0]],430,y-90,515,y+154);
      g.globalAlpha=.84;g.fill();g.strokeStyle="#ffffff55";g.lineWidth=.85;g.stroke();
    }g.globalAlpha=1;
  }
  function displayArt(wp){
    clearTimeout(artDelay);cancelAnimationFrame(artFrame);activeArt=wp.live?wp.id:"";liveCanvas.hidden=!activeArt;
    artFrame=0;if(!activeArt||paperOpen||mode||document.hidden)return;
    var drawn=0,late=0;
    function frame(ms){
      // Keep the last complete frame while the user is moving focus.
      if(lastDraw>=0&&!fullEffects()&&Date.now()-lastInputAt<450){
        artDelay=setTimeout(function(){artFrame=requestAnimationFrame(frame);},460);
        return;
      }
      if(!document.hidden&&ms-lastDraw>=82){paintArt(liveCanvas,activeArt,ms/1000);lastDraw=ms;}
      // Watch the first frames: if the TV misses its deadlines, keep a still picture instead.
      if(drawn<10&&!artFrozen&&!fullEffects())requestAnimationFrame(function(a){requestAnimationFrame(function(b){
        drawn++;if(b-a>34)late++;
        if(drawn===10&&late>3)artFrozen=true;
      });});
      if(prefs.live!==false&&!artFrozen)artDelay=setTimeout(function(){artFrame=requestAnimationFrame(frame);},Date.now()-lastInputAt<350?190:85);
    }
    lastDraw=-100;artFrame=-1;frame(performance.now());
  }
