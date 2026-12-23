// Keep the service in the standalone Vercel function so production and tests use the same code.
export { createSpotifyService } from "../api/spotify.ts";
