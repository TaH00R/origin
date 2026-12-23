# tahoor.dev

A mobile-first personal link-in-bio page in pitch black and crimson. Vanilla HTML, CSS and TypeScript (no frontend framework). One small serverless Spotify endpoint.

## Run locally

Requires Node.js 24.x and npm. No runtime packages to install.

```sh
npm run dev
```

Open http://127.0.0.1:4173. The development server builds the static page and serves the same Spotify handler used in production. Restart it after editing the source.

To preview both music states with illustrative data before connecting Spotify:

```sh
npm run dev -- --demo=playing
npm run dev -- --demo=last_played
```

Run one command at a time; stop the previous server with Ctrl+C. These fixtures exist only in the local development script. The deployed site never fabricates a listening status.

```sh
npm run build
npm test
```

The build uses Node's built-in TypeScript stripping to emit browser-native JavaScript into `dist/`. It does not perform static type checking. The included tsconfig is available for your editor; optional full type checking requires TypeScript and Node type definitions locally.

## Personalize

- The page randomly selects a profile picture from `public/assets/pfp1.jpeg` through `pfp8.jpeg` on each load. Add numbered images and update `profilePictureCount` in `src/config.ts` to include more, or set `profilePicture` to use a specific image URL.
- Edit the ten rotating footer quotes in `src/config.ts`.
- Add your Instagram, Spotify profile, LinkedIn and email URLs in `src/config.ts`. Empty social URLs are hidden, rather than displayed as nonfunctional icons. Email should use `mailto:you@example.com`.
- Edit the four primary links in `public/index.html`. The initial destinations are portfolio.tahoor.dev, github.com/TaH00R, arch.tahoor.dev and itremembers.live, as in the approved design. Verify these destinations before publishing.
- Update the bio in `public/index.html`.
- Colors and motion live in `public/styles.css`. Google Fonts loads Space Grotesk, Inter and JetBrains Mono; system fallbacks work if the font service is blocked. For fully local fonts, replace the font link with self-hosted font files and CSS.

## Connect Spotify

The endpoint reads **your** listening activity. Visitors do not log in or grant Spotify access. By enabling it, you are deliberately sharing your current or most recent track publicly; no playback controls, full history, email, Spotify user ID or tokens are exposed.

1. Create an application at https://developer.spotify.com/dashboard. Personal-mode access currently requires the app owner to have Spotify Premium. Check your dashboard for any current account restrictions.
2. Register this exact redirect URI: `http://127.0.0.1:8888/callback`. The local callback is not part of the deployed site.
3. Copy the example environment file:

   ```sh
   cp .env.example .env
   chmod 600 .env
   ```

4. Fill in `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` in the private `.env` file. Never commit or paste those values into the browser frontend.
5. Run:

   ```sh
   npm run spotify:auth
   ```

6. Open the printed authorization URL, sign into your own Spotify account and approve the two read-only scopes. The callback validates OAuth state, exchanges the code and saves the refresh token to `.env` without printing it.
7. Run `npm run dev` and play a song. Visit `http://127.0.0.1:4173/api/spotify` to check the response, then open the page.

The API uses the authorization-code refresh flow and these endpoints:
- `GET /v1/me/player/currently-playing`
- `GET /v1/me/player/recently-played?limit=1`

If a song is actively playing, it returns that song only. If paused, idle, or listening to unsupported content such as a podcast, it returns the most recent song from Spotify's track history. Spotify may take time to record a completed play. If a refresh fails, the widget displays the last known track when available and waits for the next successful refresh. If no track has been loaded, it displays an unavailable state.

The browser polls every 15 seconds while visible and refreshes on return to the tab. The endpoint uses in-memory request deduplication, token caching, a short response cache and rate-limit backoff. Vercel's CDN cache reduces repeat upstream calls. Cold starts can lose in-memory cache state. The Spotify label links to the Spotify profile, and the track card links to the song.

If Spotify revokes or rotates your stored refresh token, rerun the authorization helper and update your deployment's secrets. A rotated token received during a warm server invocation is used in memory; there is no persistent token database.

## Deploy to Vercel

1. Push this project's contents (not the enclosing zip) to a new or existing Git repository. Ensure `.env` is ignored. The archive contains no private credentials.
2. Import the repository in Vercel. Select **Other** as the framework; Node 24.x; build command `npm run build`; output directory `dist`. The supplied `vercel.json` sets the build and headers. Vercel serves `api/spotify.ts` as a Node.js function.
3. Under Project Settings → Environment Variables, create the three variables from `.env` for the environments where you want listening activity enabled. Treat the client secret and refresh token as sensitive.
4. Deploy. Check that the page and `/api/spotify` return successfully. Without credentials the rest of the site works normally.
5. Under Project Settings → Domains, add `tahoor.dev`. Vercel provides the domain-specific DNS records to configure with your registrar/DNS provider. Change only the records for the root domain needed to point to your new deployment; preserve the existing portfolio and arch subdomain records and any mail records. Verify HTTPS and test your subdomains again before using the new URL in Instagram.

There is no frontend-only way to securely connect Spotify. If you deploy only `dist/` to a static hosting service, the page works but music needs a separate compatible API endpoint.

### Documentation

- https://developer.spotify.com/documentation/web-api/concepts/access-tiers
- https://developer.spotify.com/documentation/web-api/concepts/redirect_uri
- https://developer.spotify.com/documentation/web-api/tutorials/code-flow
- https://developer.spotify.com/documentation/web-api/reference/get-the-users-currently-playing-track
- https://developer.spotify.com/documentation/web-api/reference/get-recently-played
- https://vercel.com/docs/functions/runtimes/node-js

## Project layout

```
public/             HTML, CSS, favicon, grain and any profile photo
src/config.ts       Public profile and social configuration
src/app.ts          Browser interactions and listening state
src/types.ts        Shared track and response types
server/spotify.ts   Export of the Spotify service for tests
api/spotify.ts      Vercel function, Spotify client, cache and state logic
scripts/            Build, local preview and OAuth setup
tests/              Mocked Spotify service tests
vercel.json         Deployment settings
.env.example        Empty secret names
```

## Verification

The build and mocked Spotify tests run without dependencies or real credentials. Local HTTP checks confirm the HTML and the no-credentials API response. Live Spotify account authorization, real Vercel deployment, DNS changes and browser visual testing require the owner's environment.
