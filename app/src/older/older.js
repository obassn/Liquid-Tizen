// Functions that TVs before Tizen 8 do not have yet. Newer TVs use their own.
(function(){
  function add(object,name,value){if(!object[name])Object.defineProperty(object,name,{value:value,configurable:true,writable:true});}
  add(Array.prototype,"at",function(i){i=Math.trunc(i)||0;return this[i<0?this.length+i:i];});
  add(Array.prototype,"findLast",function(test){for(var i=this.length-1;i>=0;i--)if(test(this[i],i,this))return this[i];});
  add(Array.prototype,"flat",function(){return [].concat.apply([],this);});
  add(Array.prototype,"flatMap",function(make){return [].concat.apply([],this.map(make));});
  add(Object,"hasOwn",function(object,key){return Object.prototype.hasOwnProperty.call(object,key);});
  add(Object,"fromEntries",function(list){var out={};Array.from(list).forEach(function(e){out[e[0]]=e[1];});return out;});
  add(String.prototype,"matchAll",function(pattern){
    var found=[],m,copy=new RegExp(pattern.source,pattern.flags);
    while((m=copy.exec(this))){found.push(m);if(!m[0])copy.lastIndex++;}
    return found;
  });
  add(Promise,"allSettled",function(list){
    return Promise.all(Array.from(list).map(function(p){return Promise.resolve(p).then(function(v){return {status:"fulfilled",value:v};},function(e){return {status:"rejected",reason:e};});}));
  });
  add(AbortSignal,"timeout",function(ms){var c=new AbortController();setTimeout(function(){c.abort();},ms);return c.signal;});
  [Element,Document,DocumentFragment].forEach(function(type){
    add(type.prototype,"replaceChildren",function(){while(this.firstChild)this.removeChild(this.firstChild);this.append.apply(this,arguments);});
  });
})();
// Styles that depend on what an element contains (":has") become classes in this version. This keeps the classes right.
(function(){
  var rules=HAS_RULES,stage=document.getElementById("stage");
  function mark(){
    rules.forEach(function(rule){
      document.querySelectorAll(rule[1]).forEach(function(n){
        var on=!!n.querySelector(rule[2]);
        if(n.classList.contains(rule[0])!==on)n.classList.toggle(rule[0],on);
      });
    });
  }
  mark();
  new MutationObserver(mark).observe(stage,{childList:true,subtree:true});
  new MutationObserver(mark).observe(document.getElementById("utils"),{attributes:true,subtree:true,attributeFilter:["style","class"]});
})();
