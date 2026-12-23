export type Track = {
  id: string;
  title: string;
  artist: string;
  album: string;
  image: string | null;
  url: string;
  durationMs: number;
};
export type Listening = 
  | { state: "playing"; track: Track; progressMs: number; fetchedAt: number }
  | { state: "last_played"; track: Track; playedAt: number | null }
  | { state: "last_known"; track: Track }
  | { state: "unavailable" };
