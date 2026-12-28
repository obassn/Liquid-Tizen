// node tools/preview.mjs   Shows the launcher in a browser on this computer. Arrow keys, Enter and Escape work like the remote.
// News, prices and films stay empty here, because browsers block those requests. On the TV they work.
import http from "node:http";import {readFileSync,existsSync} from "node:fs";import {extname,join,normalize} from "node:path";
const root=new URL("../app/dist/new/",import.meta.url).pathname,types={".js":"text/javascript",".css":"text/css",".html":"text/html",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg",".woff2":"font/woff2",".mp4":"video/mp4"};
http.createServer((q,r)=>{
  const path=join(root,normalize(decodeURIComponent(q.url.split("?")[0])).replace(/^\/$/,"/index.html"));
  if(!path.startsWith(root)||!existsSync(path)){r.writeHead(404);return r.end();}
  r.setHeader("Content-Type",types[extname(path)]||"application/octet-stream");r.end(readFileSync(path));
}).listen(8080,"127.0.0.1",()=>console.log("http://127.0.0.1:8080"));
