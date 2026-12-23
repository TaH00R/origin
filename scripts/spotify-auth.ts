import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { writeFile, readFile, chmod } from "node:fs/promises";
const id = process.env.SPOTIFY_CLIENT_ID;
const secret = process.env.SPOTIFY_CLIENT_SECRET;
if (!id || !secret) {
  console.error("Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in .env first.");
  process.exit(1);
}
const redirect = "http://127.0.0.1:8888/callback";
const state = randomBytes(32).toString("hex");
const authorize = new URL("https://accounts.spotify.com/authorize");
authorize.search = new URLSearchParams({
  client_id: id, response_type: "code", redirect_uri: redirect,
  scope: "user-read-currently-playing user-read-recently-played",
  state
}).toString();
const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", redirect);
  const send = (status: number, body: string) => {
    res.writeHead(status, {"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"});
    res.end(body);
  };
  if (url.pathname !== "/callback") { send(404, "Not found."); return; }
  const received = url.searchParams.get("state") || "";
  const expected = Buffer.from(state);
  const actual = Buffer.from(received);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    send(400, "Invalid authorization state."); return;
  }
  const code = url.searchParams.get("code");
  if (!code) { send(400, "Authorization was not granted."); return; }
  try {
    const response = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: { Authorization: "Basic " + Buffer.from(id + ":" + secret).toString("base64"), "Content-Type":"application/x-www-form-urlencoded" },
      body: new URLSearchParams({grant_type:"authorization_code", code, redirect_uri:redirect}),
      signal:AbortSignal.timeout(10_000)
    });
    if (!response.ok) throw new Error("Token exchange rejected");
    const data = await response.json() as {refresh_token?:string};
    if (!data.refresh_token || /[\r\n]/.test(data.refresh_token)) throw new Error("Missing refresh token");
    const original = await readFile(".env", "utf8").catch(() => "");
    const line = "SPOTIFY_REFRESH_TOKEN=" + data.refresh_token;
    const updated = /^SPOTIFY_REFRESH_TOKEN=.*$/m.test(original)
      ? original.replace(/^SPOTIFY_REFRESH_TOKEN=.*$/m, () => line)
      : original.trimEnd() + "\n" + line + "\n";
    await writeFile(".env", updated, {mode:0o600});
    await chmod(".env", 0o600);
    send(200, "Authorized. Refresh token saved privately to .env. You may close this tab.");
    console.log("Refresh token saved to .env. Keep that file private.");
    server.close();
  } catch {
    send(502, "Could not exchange the Spotify authorization code. Restart and try again.");
    server.close();
    process.exitCode = 1;
  }
});
server.listen(8888, "127.0.0.1", () => {
  console.log("Open this URL in your browser and approve access:\n" + authorize.href);
});
server.on("error", () => { console.error("Could not listen on 127.0.0.1:8888. Free the port and retry."); process.exit(1); });
setTimeout(() => { server.close(); }, 300_000).unref();
