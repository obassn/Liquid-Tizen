// node tools/check-feeds.mjs   Lists every news source that does not answer with a recent feed.
import {readFileSync} from "node:fs";
const list=JSON.parse(readFileSync(new URL("../app/news-sources.json",import.meta.url)));
const results=await Promise.all(list.map(async s=>{
  try{
    const r=await fetch(s.url,{signal:AbortSignal.timeout(20000),headers:{"User-Agent":"Mozilla/5.0 (SMART-TV; Linux; Tizen 9.0) AppleWebKit/537.36"}}),text=await r.text();
    if(!r.ok)return [s,"answer "+r.status];
    if(!/<(rss|rdf:RDF|feed)\b/i.test(text))return [s,"no feed"];
    const newest=Math.max(...[...text.matchAll(/<(?:pubDate|dc:date|published|updated)[^>]*>\s*(?:<!\[CDATA\[)?\s*([^<\]]+)/gi)].map(m=>Date.parse(m[1])).filter(Number.isFinite));
    return [s,Date.now()-newest<864e5*3?"":"nothing new in three days"];
  }catch(e){return [s,e.name];}
}));
const bad=results.filter(r=>r[1]);
console.log(`${list.length-bad.length} of ${list.length} sources are fine.`);
for(const [s,why] of bad)console.log(`${s.group}  ${s.name}  ${s.url}  ${why}`);
process.exitCode=bad.length?1:0;
