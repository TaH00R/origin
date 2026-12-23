import { createSpotifyService } from "../server/spotify.ts";

const getListening = createSpotifyService(process.env);
export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
    const result = await getListening();
    return Response.json(result, {
      headers: {
        "Cache-Control": "public, max-age=0, must-revalidate",
        "CDN-Cache-Control": result.state === "unavailable" ? "public, s-maxage=15" : "public, s-maxage=25",
        "X-Content-Type-Options": "nosniff"
      }
    });
  }
};
