import type { Listening, Track } from "../src/types.ts";

type SpotifyTrack = {
  id?: string; type?: string; name?: string; duration_ms?: number;
  artists?: {name?: string}[]; album?: {name?: string; images?: {url?: string}[]};
  external_urls?: {spotify?: string};
};
type Playback = { is_playing?: boolean; item?: SpotifyTrack; progress_ms?: number };
type History = { items?: {track?: SpotifyTrack; played_at?: string}[] };
type Token = { access_token?: string; expires_in?: number; refresh_token?: string };
type Env = Record<string, string | undefined>;
const unavailable: Listening = { state: "unavailable" };
const accounts = "https://accounts.spotify.com/api/token";
const api = "https://api.spotify.com/v1/me/player/";

function normalize(track?: SpotifyTrack): Track | null {
  if (!track?.id || !track.name || track.type !== "track" || !track.external_urls?.spotify) return null;
  try {
    const url = new URL(track.external_urls.spotify);
    if (url.protocol !== "https:" || url.hostname !== "open.spotify.com") return null;
    const image = track.album?.images?.find(i => i.url?.startsWith("https://"))?.url ?? null;
    return {
      id: track.id, title: track.name, artist: (track.artists ?? []).map(a => a.name).filter(Boolean).join(", "),
      album: track.album?.name ?? "", image, url: url.href, durationMs: Math.max(0, track.duration_ms ?? 0)
    };
  } catch { return null; }
}
class SpotifyError extends Error {
  retryAfter: number;
  constructor(response: Response) {
    super("Spotify request failed");
    this.retryAfter = response.status === 429 ? Math.max(1, Number(response.headers.get("retry-after")) || 60) : 0;
  }
}
export function createSpotifyService(env: Env, fetcher: typeof fetch = fetch, now = Date.now) {
  let token: string | null = null;
  let refreshToken = env.SPOTIFY_REFRESH_TOKEN;
  let tokenExpires = 0;
  let cached: Listening = unavailable;
  let cacheExpires = 0;
  let inflight: Promise<Listening> | null = null;
  const configured = Boolean(env.SPOTIFY_CLIENT_ID && env.SPOTIFY_CLIENT_SECRET && refreshToken);
  async function accessToken() {
    if (token && now() < tokenExpires) return token;
    const response = await fetcher(accounts, {
      method: "POST",
      headers: {
        Authorization: "Basic " + Buffer.from(env.SPOTIFY_CLIENT_ID + ":" + env.SPOTIFY_CLIENT_SECRET).toString("base64"),
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken! }),
      signal: AbortSignal.timeout(4000)
    });
    if (!response.ok) throw new SpotifyError(response);
    const result = await response.json() as Token;
    if (!result.access_token) throw new Error("Missing access token");
    token = result.access_token;
    refreshToken = result.refresh_token || refreshToken;
    tokenExpires = now() + Math.max(0, (result.expires_in ?? 3600) - 60) * 1000;
    return token;
  }
  async function request<T>(path: string): Promise<T | null> {
    let response: Response | null = null;
    for (let i = 0; i < 2; i++) {
      response = await fetcher(api + path, {
        headers: { Authorization: "Bearer " + await accessToken() },
        signal: AbortSignal.timeout(4000)
      });
      if (response.status !== 401 || i === 1) break;
      token = null;
    }
    if (!response) return null;
    if (response.status === 204) return null;
    if (!response.ok) throw new SpotifyError(response);
    return await response.json() as T;
  }
  async function update(): Promise<Listening> {
    if (!configured) return unavailable;
    let cooldown = 15_000;
    try {
      const playback = await request<Playback>("currently-playing");
      const track = normalize(playback?.item);
      if (playback?.is_playing && track) {
        cached = { state: "playing", track, progressMs: Math.min(track.durationMs, Math.max(0, playback.progress_ms ?? 0)), fetchedAt: now() };
      } else {
        const history = await request<History>("recently-played?limit=1");
        const last = history?.items?.[0];
        const lastTrack = normalize(last?.track);
        const timestamp = Date.parse(last?.played_at ?? "");
        cached = lastTrack ? { state: "last_played", track: lastTrack, playedAt: Number.isFinite(timestamp) ? timestamp : null } : unavailable;
      }
      cooldown = 10_000;
    } catch (error) {
      if (cached.state !== "unavailable") cached = { state: "last_known", track: cached.track };
      if (error instanceof SpotifyError && error.retryAfter) cooldown = Math.max(cooldown, error.retryAfter * 1000);
    }
    cacheExpires = now() + cooldown;
    return cached;
  }
  return async (): Promise<Listening> => {
    if (now() < cacheExpires) return cached;
    if (inflight) return inflight;
    inflight = update().finally(() => { inflight = null; });
    return inflight;
  };
}



const getListening = createSpotifyService(process.env);
export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
    const result = await getListening();
    return Response.json(result, {
      headers: {
        "Cache-Control": "public, max-age=0, must-revalidate",
        "CDN-Cache-Control": result.state === "playing" || result.state === "last_played" ? "public, s-maxage=10" : "public, s-maxage=15",
        "X-Content-Type-Options": "nosniff"
      }
    });
  }
};
