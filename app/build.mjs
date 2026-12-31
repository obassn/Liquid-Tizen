// npm run build makes two versions of the app, each ready to be packaged as a .wgt:
//   dist/new  Tizen 8 and later (Chromium 108). Small, uses the browser as it is.
//   dist/old  Tizen 5.5 to 7 (Chromium 69 to 94). Simpler syntax, missing functions and different styles added.
// The files in src/js share one scope and are joined in name order, then minified.
import {transform} from "esbuild";
import {parse} from "acorn";
import {cpSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync,existsSync} from "node:fs";
const text=file=>readFileSync(file,"utf8");
const regions=[...new Set(JSON.parse(text("news-sources.json")).map(n=>n.group).filter(g=>g.length===2).concat(text("src/js/00-catalog.js").match(/watchCountries="([^"]+)"/)[1].split(" ")))];
const phrases=JSON.parse(text("lang/en.json")),known=new Set(phrases.concat(phrases.map(p=>p.toUpperCase())));

// Wraps every known phrase in T(), so the source can stay plain English. Phrases are only found in
// visible text, never inside a tag. Names passed to raw() are left alone.
function markPhrases(code){
  const edits=[];
  const separators=/(<[^>]*>|&nbsp;|　| · |\s{2,}|[←→↑↓↩‹›＋✓]\s*)/;
  function pieces(value){
    const out=[];
    let rest=value;
    const lead=rest.match(/^[^<>]*"[^<>]*>/);
    if(lead){out.push(lead[0]);rest=rest.slice(lead[0].length);}
    const tail=rest.match(/<[^>]*$/);
    if(tail)rest=rest.slice(0,tail.index);
    for(const part of rest.split(separators)){
      const word=part&&part.trim();
      if(!word||!known.has(word)&&!known.has(word.replace(/ ?:$/,""))){if(part)out.push(part);continue;}
      const at=part.indexOf(word),name=known.has(word)?word:word.replace(/ ?:$/,"");
      if(at)out.push(part.slice(0,at));
      out.push({name});
      if(at+name.length<part.length)out.push(part.slice(at+name.length));
    }
    if(tail)out.push(tail[0]);
    return out;
  }
  (function walk(node,parent,key){
    if(!node||typeof node!=="object")return;
    if(Array.isArray(node)){node.forEach(n=>walk(n,parent,key));return;}
    if(node.type==="CallExpression"&&(node.callee.name==="raw"||node.callee.name==="T"))return;
    if(node.type==="Literal"&&typeof node.value==="string"){
      if(parent.type==="Property"&&key==="key"||parent.type==="ExpressionStatement")return;
      const list=pieces(node.value);
      if(!list.some(p=>p.name))return;
      const code=list.map(p=>p.name?"T("+JSON.stringify(p.name)+")":JSON.stringify(p)).join("+");
      edits.push([node.start,node.end,list.length>1?"("+(list[0].name?'""+':"")+code+")":code]);
      return;
    }
    for(const k in node)if(k!=="type")walk(node[k],node,k);
  })(parse(code,{ecmaVersion:2022}),{},"");
  for(const [start,end,code_] of edits.sort((a,b)=>b[0]-a[0]))code=code.slice(0,start)+code_+code.slice(end);
  console.log("phrases marked",edits.length);
  return code;
}
const files=readdirSync("src/js").sort(),plain=f=>/^(00-|07-sky)/.test(f);
const tvVersion=text("static/config.xml").match(/<widget\b[^>]*\bversion="(\d+\.\d+\.\d+)"/)[1];
const wrap="(function(){var photoLibrary="+text("wallpapers.json")+";var bundledTVVersion="+JSON.stringify(tvVersion)+";"+files.filter(f=>f.startsWith("00-")).map(f=>text("src/js/"+f)).join("\n")+"\nvar newsCatalog="+text("news-sources.json")+";\n";
const body=files.filter(f=>!f.startsWith("00-")).map(f=>text("src/js/"+f)).join("\n");
const marked=markPhrases(wrap+body+"})();");
function writeLanguages(out){
for(const f of readdirSync("lang")){
    const lang=f.slice(0,2),names=new Intl.DisplayNames([{no:"nb",sr:"sr-Latn"}[lang]||lang,"en"],{type:"region"});
    writeFileSync(out+"lang/"+lang+".js","window.TV_REGIONS="+JSON.stringify(Object.fromEntries(regions.map(c=>[c,names.of(c)])))+";"+(lang==="en"?"":"window.TV_WORDS="+JSON.stringify(JSON.parse(text("lang/"+f)))+";"));
  }
}

// ---- styles for older TVs
const source=readdirSync("src/css").sort().map(f=>text("src/css/"+f)).join("\n"),hasRules=new Map();
// Finds name(...) with balanced brackets.
function find(selector,name){
  const start=selector.indexOf(name+"(");if(start<0)return null;
  let depth=0,i=start+name.length;
  for(;i<selector.length;i++){if(selector[i]==="(")depth++;if(selector[i]===")"&&!--depth)break;}
  return {before:selector.slice(0,start),inner:selector.slice(start+name.length+1,i),after:selector.slice(i+1)};
}
function splitList(list){
  const out=[];let depth=0,part="";
  for(const c of list){if(c==="(" )depth++;if(c===")")depth--;if(c===","&&!depth){out.push(part);part="";}else part+=c;}
  return out.concat(part).map(p=>p.trim());
}
function olderSelectors(selector){
  let hit=find(selector,":is");
  if(hit)return splitList(hit.inner).flatMap(p=>olderSelectors(hit.before+p+hit.after));
  while((hit=find(selector,":has"))){
    let subject=hit.before.replace(/.*:not\($/,m=>m.slice(0,-5));
    const own=hit.before.endsWith(":not(")?subject:hit.before,key=hit.inner;
    if(!hasRules.has(key))hasRules.set(key,{name:"has"+hasRules.size,subjects:new Set()});
    const rule=hasRules.get(key);
    // Only the element itself counts, without states that change while the page is shown.
    rule.subjects.add(own.replace(/:not\([^()]*\)|:hover|\.keys/g,"")||"*");
    const weight=Math.max(1,(key.match(/[.:[]/g)||[]).length);
    selector=hit.before+("."+rule.name).repeat(weight)+hit.after;
  }
  return [selector];
}
// The part that names an element: its last step, or the last two when that is only a tag.
const last=selector=>{
  const steps=selector.trim().replace(/:(hover|before|after|not\([^)]*\))/g,"").split(/[\s>+~]+/);
  return steps.slice(/^[a-z0-9]+$/.test(steps.at(-1))?-2:-1).join(" ");
};
function olderStyles(css){
  css=css.replace(/\/\*[\s\S]*?\*\//g,"");
  const grids=new Set(),columns=new Set(),rule=/([^{}]+)\{([^{}]*)\}/g;
  for(const [,head,body] of css.matchAll(rule))for(const sel of splitList(head)){
    if(/display:\s*(inline-)?grid|grid-template/.test(body))grids.add(last(sel));
    if(/flex-direction:\s*column/.test(body))columns.add(last(sel));
  }
  return css.replace(rule,(all,head,body)=>{
    if(head.trim().startsWith("@")||/^\s*(from|to|[\d.]+%)/.test(head))return all;
    const list=splitList(head).flatMap(olderSelectors);
    let out="\n"+list.join(",")+"{"+body+"}";
    // Before Chromium 84 only grids know "gap". Rows of other elements get margins instead.
    const gap=body.match(/(?:^|;)\s*gap:\s*([^;]+)/),rows=list.filter(s=>!grids.has(last(s)));
    if(gap&&rows.length){
      const [first,second]=gap[1].trim().split(/\s+/);
      for(const s of rows)out+="\n.noGap "+s+">:not(:last-child){margin-"+(columns.has(last(s))?"bottom":"right")+":"+(columns.has(last(s))?first:second||first)+"}";
    }
    return out;
  });
}
const older=(await transform(olderStyles(source)+text("src/older/older.css"),{loader:"css",minify:true,target:"chrome69",charset:"utf8"})).code;
if(/:has\(|:is\(/.test(older))throw Error("a selector is too new for older TVs");
const hasTable=JSON.stringify([...hasRules].filter(([k])=>!k.includes(":hover")).map(([k,r])=>[r.name,[...r.subjects].join(","),k.startsWith(">")?":scope "+k:k]));

// ---- the two versions
rmSync("dist",{recursive:true,force:true});
const link='<link rel="stylesheet" href="app.css">';
for(const [name,target,script,styles,head] of [
  ["new","chrome105",marked,(await transform(source,{loader:"css",minify:true,target:"chrome105",charset:"utf8"})).code,link],
  ["old","chrome63",text("src/older/older.js").replace("HAS_RULES",()=>hasTable)+marked,older,
    '<script>if(+(/Chrome\\/(\\d+)/.exec(navigator.userAgent)||[0,0])[1]<84)document.documentElement.className="noGap";</script>\n'+link]
]){
  const out="dist/"+name+"/";
  mkdirSync(out+"lang",{recursive:true});
  cpSync("static",out,{recursive:true});
  if(!existsSync(out+"config.js"))writeFileSync(out+"config.js","window.TV_CONFIG={};\n");
  writeLanguages(out);
  const js=await transform(script,{minify:true,target,charset:"utf8"});
  writeFileSync(out+"app.js",js.code);
  writeFileSync(out+"app.css",styles);
  writeFileSync(out+"index.html",text("src/index.html").replace("<!-- styles -->",()=>head));
  console.log(name,"app.js",js.code.length,"app.css",styles.length);
}
