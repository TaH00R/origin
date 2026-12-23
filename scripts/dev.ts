import { createServer } from "node:http";
import { spawnSync } from "node:child_process";
import { resolve, extname, sep } from "node:path";
import { readFile } from "node:fs/promises";
import handler from "../api/spotify.ts";

if (spawnSync(process.execPath, ["scripts/build.ts"], {stdio:"inherit"}).status !== 0) process.exit(1);
const port = Number(process.env.PORT || 4173);
const root = resolve("dist");
const demo = process.argv.find(arg => arg.startsWith("--demo="))?.split("=")[1];
if (demo && !["playing", "last_played"].includes(demo)) {
  console.error("Use --demo=playing or --demo=last_played");
  process.exit(1);
}
const demoTrack = {id:"demo",title:"Let It Happen",artist:"Tame Impala",album:"Currents",image:null,url:"https://open.spotify.com/search/Let%20It%20Happen%20Tame%20Impala",durationMs:467000};
const types: Record<string, string> = {".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".woff2":"font/woff2"};
createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1:" + port);
    if (url.pathname === "/api/spotify") {
      const response = demo && req.method === "GET"
        ? Response.json(demo === "playing"
          ? {state:"playing",track:demoTrack,progressMs:174000,fetchedAt:Date.now()}
          : {state:"last_played",track:demoTrack,playedAt:Date.now()-24*60_000})
        : await handler.fetch(new Request(url, {method:req.method}));
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    const path = resolve(root, "." + decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname));
    if (!path.startsWith(root + sep)) {res.writeHead(403);res.end();return;}
    const content = await readFile(path);
    res.writeHead(200, {"Content-Type": types[extname(path)] || "application/octet-stream", "Cache-Control": "no-store"});
    res.end(content);
  } catch { res.writeHead(404); res.end("Not found"); }
}).listen(port, "127.0.0.1", () => console.log("Preview: http://127.0.0.1:" + port + (demo ? " (illustrative demo, not live Spotify data)" : "")));
