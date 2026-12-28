// node tools/check-feeds.mjs   Lists every news source that does not answer with a recent feed.
// Some publishers refuse servers such as GitHub's but answer a TV at home. Those are listed and do not count as errors.
import {readFileSync} from "node:fs";
const list=JSON.parse(readFileSync(new URL("../app/news-sources.json",import.meta.url)));
async function check(s){
  try{
    const r=await fetch(s.url,{signal:AbortSignal.timeout(20000),headers:{"User-Agent":"Mozilla/5.0 (SMART-TV; Linux; Tizen 9.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 TV Safari/537.36","Accept":"*/*","Accept-Language":"en"}}),text=await r.text();
    if([401,403,406,429].includes(r.status))return [s,"refuses this computer ("+r.status+")",true];
    if(!r.ok)return [s,"answer "+r.status];
    if(!/<(rss|rdf:RDF|feed)\b/i.test(text))return [s,"no feed: "+text.slice(0,60).replace(/\s+/g," ")];
    const newest=Math.max(...[...text.matchAll(/<(?:pubDate|dc:date|published|updated)[^>]*>\s*(?:<!\[CDATA\[)?\s*([^<\]]+)/gi)].map(m=>Date.parse(m[1])).filter(Number.isFinite));
    if(newest<0)return [s,"no readable dates: "+(text.match(/<(?:pubDate|updated)[^>]*>[^<]{0,40}/)||["none"])[0]];
    return [s,Date.now()-newest<864e5*3?"":"nothing new in three days"];
  }catch(e){const code=e.cause?.code||e.name;return [s,"no connection ("+code+")",/TIMEOUT|Timeout/.test(code)];}
}
// Eight at a time: many connections at once make some of them time out.
const results=[],queue=list.slice();
await Promise.all(Array.from({length:8},async()=>{for(let s;(s=queue.shift());)results.push(await check(s));}));
const bad=results.filter(r=>r[1]);
console.log(`${list.length-bad.length} of ${list.length} sources are fine.`);
for(const [s,why] of bad)console.log(`${s.group}  ${s.name}  ${s.url}  ${why}`);
process.exitCode=bad.some(r=>!r[2])?1:0;
