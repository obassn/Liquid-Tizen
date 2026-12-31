// Temporary collector for numeric benchmark telemetry from one TV.
const http=require("node:http"),net=require("node:net");
const [host,tv,port]=process.argv.slice(2);
if(!net.isIPv4(host)||!net.isIPv4(tv)||!/^\d{4,5}$/.test(port)) throw Error("Supply LAN IPv4, TV IPv4 and port");
const server=http.createServer((req,res)=>{
  if(req.socket.remoteAddress!==tv || req.url!=="/bench")return res.writeHead(403).end();
  res.setHeader("Access-Control-Allow-Origin","*");
  res.setHeader("Access-Control-Allow-Methods","POST");
  res.setHeader("Access-Control-Allow-Headers","Content-Type");
  res.setHeader("Access-Control-Allow-Private-Network","true");
  if(req.method==="OPTIONS")return res.writeHead(204).end();
  if(req.method!=="POST")return res.writeHead(405).end();
  let body="";
  req.on("data",chunk=>{if(body.length+chunk.length>480)req.destroy();else body+=chunk;});
  req.on("end",()=>{
    if(!/^engine=(nui|web) status=Complete samples=48 missed=\d+ motion_p95_ms=-?[\d.]+ sampled_fps=[\d.]+ max_gap_ms=[\d.]+ scene_ms=[\d.]+ wallpaper_ms=[\d.]+$/.test(body))return res.writeHead(400).end();
    console.log(new Date().toISOString(),body);
    res.writeHead(204).end();
  });
});
server.listen(Number(port),host,()=>console.log("Ready for benchmark results"));
setTimeout(()=>{server.close();server.closeAllConnections()},15*60*1000);
