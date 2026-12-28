  // A QR code for short web addresses (version 3, level L, up to 53 characters), drawn on a canvas.
  function qrCode(text){
    var size=29,grid=[],fixed=[],bits=[];
    for(var i=0;i<size;i++){grid.push(new Array(size).fill(0));fixed.push(new Array(size).fill(false));}
    function put(x,y,on){if(x>=0&&y>=0&&x<size&&y<size){grid[y][x]=on?1:0;fixed[y][x]=true;}}
    function square(cx,cy,reach,rings){
      for(var y=-reach;y<=reach;y++)for(var x=-reach;x<=reach;x++)put(cx+x,cy+y,rings.includes(Math.max(Math.abs(x),Math.abs(y))));
    }
    for(i=0;i<size;i++){put(6,i,i%2===0);put(i,6,i%2===0);}
    square(3,3,4,[0,1,3]);square(25,3,4,[0,1,3]);square(3,25,4,[0,1,3]);square(22,22,2,[0,2]);
    // Level L with mask 0, already including its check bits.
    var format=0x77c4;
    for(i=0;i<15;i++){
      var on=format>>i&1;
      if(i<6)put(8,i,on);else if(i<8)put(8,i+1,on);else if(i===8)put(7,8,on);else put(14-i,8,on);
      if(i<8)put(size-1-i,8,on);else put(8,size-15+i,on);
    }
    put(8,size-8,true);
    function add(value,length){for(var b=length-1;b>=0;b--)bits.push(value>>b&1);}
    add(4,4);add(text.length,8);
    for(i=0;i<text.length;i++)add(text.charCodeAt(i),8);
    add(0,4);while(bits.length%8)bits.push(0);
    var bytes=[];
    for(i=0;i<bits.length;i+=8)bytes.push(parseInt(bits.slice(i,i+8).join(""),2));
    for(i=0;bytes.length<55;i++)bytes.push(i%2?17:236);
    function times(a,b){var p=0;for(;b;b>>=1){if(b&1)p^=a;a=a<<1^(a>127?285:0);}return p;}
    var generator=[1],root=1;
    for(i=0;i<15;i++){
      var wider=generator.concat(0);
      generator.forEach(function(c,k){wider[k+1]^=times(c,root);});
      generator=wider;root=times(root,2);
    }
    var rest=bytes.concat(new Array(15).fill(0));
    for(i=0;i<55;i++){var lead=rest[i];if(lead)generator.forEach(function(c,k){rest[i+k]^=times(c,lead);});}
    var stream=[];
    bytes.concat(rest.slice(55)).forEach(function(v){for(var b=7;b>=0;b--)stream.push(v>>b&1);});
    var n=0,up=true;
    for(var right=size-1;right>0;right-=2){
      if(right===6)right=5;
      for(var step=0;step<size;step++)for(var side=0;side<2;side++){
        var x=right-side,y=up?size-1-step:step;
        if(fixed[y][x])continue;
        grid[y][x]=(stream[n++]||0)^((x+y)%2===0?1:0);
      }
      up=!up;
    }
    var c=document.createElement("canvas"),g=c.getContext("2d"),dot=10,edge=4;
    c.width=c.height=(size+2*edge)*dot;c.className="qr";
    g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.fillStyle="#000";
    grid.forEach(function(row,y){row.forEach(function(on,x){if(on)g.fillRect((x+edge)*dot,(y+edge)*dot,dot,dot);});});
    return c;
  }
