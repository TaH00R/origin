import { test } from "node:test";
import assert from "node:assert/strict";
import { createSpotifyService } from "../server/spotify.ts";
const track = { id:"example",type:"track",name:"Song",duration_ms:200000,artists:[{name:"Artist"}],album:{name:"Album",images:[{url:"https://i.scdn.co/image/example"}]},external_urls:{spotify:"https://open.spotify.com/track/example"} };
const env = {SPOTIFY_CLIENT_ID:"id",SPOTIFY_CLIENT_SECRET:"secret",SPOTIFY_REFRESH_TOKEN:"refresh"};
function mock(playback: Response | (()=>Response), history = Response.json({items:[{track,played_at:"2026-01-01T00:00:00Z"}]})) {
  const calls: string[] = [];
  const fetcher = async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    if (url.includes("/api/token")) return Response.json({access_token:"hidden",expires_in:3600});
    if (url.endsWith("currently-playing")) return typeof playback === "function" ? playback() : playback;
    return history;
  };
  return {calls, fetcher:fetcher as typeof fetch};
}
test("live returns only one track and never requests history", async () => {
  const {calls,fetcher}=mock(Response.json({is_playing:true,item:track,progress_ms:6000}));
  const result=await createSpotifyService(env,fetcher)();
  assert.equal(result.state,"playing");
  assert.equal(calls.length,2);
  assert.equal(JSON.stringify(result).includes("hidden"),false);
  assert.equal("playedAt" in result,false);
});
test("204 returns last played",async()=>{
  const {fetcher}=mock(new Response(null,{status:204}));
  const result=await createSpotifyService(env,fetcher)();
  assert.equal(result.state,"last_played");
  assert.equal("progressMs" in result,false);
});
test("paused returns last played, not live",async()=>{
  const {fetcher}=mock(Response.json({is_playing:false,item:track,progress_ms:6000}));
  assert.equal((await createSpotifyService(env,fetcher)()).state,"last_played");
});
test("unsupported playback falls back to last played",async()=>{
  const {fetcher}=mock(Response.json({is_playing:true,item:{type:"episode"}}));
  assert.equal((await createSpotifyService(env,fetcher)()).state,"last_played");
});
test("unconfigured service never contacts Spotify",async()=>{
  const {calls,fetcher}=mock(new Response(null,{status:204}));
  assert.deepEqual(await createSpotifyService({},fetcher)(),{state:"unavailable"});
  assert.equal(calls.length,0);
});
test("upstream errors do not misrepresent listening state",async()=>{
  const {fetcher}=mock(new Response(null,{status:403}));
  assert.equal((await createSpotifyService(env,fetcher)()).state,"unavailable");
});
test("empty history does not invent a track",async()=>{
  const {fetcher}=mock(new Response(null,{status:204}),Response.json({items:[]}));
  assert.equal((await createSpotifyService(env,fetcher)()).state,"unavailable");
});
test("cache and in-flight requests share the same fetch",async()=>{
  const {calls,fetcher}=mock(()=>Response.json({is_playing:true,item:track}));
  const get=createSpotifyService(env,fetcher);
  await Promise.all([get(),get(),get()]);
  await get();
  assert.equal(calls.length,2);
});
test("cache expires and updates playback",async()=>{
  let time=100000;
  let playing=true;
  const {calls,fetcher}=mock(()=>Response.json({is_playing:playing,item:track}));
  const get=createSpotifyService(env,fetcher,()=>time);
  assert.equal((await get()).state,"playing");
  playing=false;time+=30000;
  assert.equal((await get()).state,"last_played");
  assert.equal(calls.filter(x=>x.includes("/api/token")).length,1);
});
test("a temporary Spotify failure keeps the last known track and recovers", async () => {
  let time = 100000;
  let playback = Response.json({ is_playing: true, item: track, progress_ms: 6000 });
  const { calls, fetcher } = mock(() => playback);
  const get = createSpotifyService(env, fetcher, () => time);
  const initial = await get();
  assert.equal(initial.state, "playing");

  time += 15000;
  playback = new Response(null, { status: 429, headers: { "retry-after": "60" } });
  const fallback = await get();
  assert.deepEqual(fallback, { state: "last_known", track: "track" in initial ? initial.track : null });
  time += 15000;
  assert.deepEqual(await get(), fallback);
  assert.equal(calls.length, 3);

  time += 45000;
  playback = Response.json({ is_playing: true, item: { ...track, id: "next", name: "Next song" }, progress_ms: 1000 });
  const recovered = await get();
  assert.equal(recovered.state, "playing");
  assert.equal("track" in recovered && recovered.track.id, "next");
});
test("rate-limit retry window respected",async()=>{
  let time=100000;
  const {calls,fetcher}=mock(()=>new Response(null,{status:429,headers:{"retry-after":"60"}}));
  const get=createSpotifyService(env,fetcher,()=>time);
  await get();time+=30000;await get();
  assert.equal(calls.length,2);
  time+=31000;await get();
  assert.equal(calls.length,3);
});
test("unauthorized token retries exactly once",async()=>{
  let tokens=0, requests=0;
  const f:typeof fetch=async(input)=>{
    if(String(input).includes("/api/token")) return Response.json({access_token:"token"+(++tokens),expires_in:3600});
    return ++requests===1 ? new Response(null,{status:401}) : Response.json({is_playing:true,item:track});
  };
  assert.equal((await createSpotifyService(env,f)()).state,"playing");
  assert.equal(tokens,2);
  assert.equal(requests,2);
});
test("malicious non-Spotify track URL is not returned",async()=>{
  const bad={...track,external_urls:{spotify:"https://example.com/track"}};
  const {fetcher}=mock(Response.json({is_playing:true,item:bad}),Response.json({items:[]}));
  assert.equal((await createSpotifyService(env,fetcher)()).state,"unavailable");
});
