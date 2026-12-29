# Podcast Wrapped

This repository contains the public website in public/ and a Vercel Node.js function in api/covers.js. No private Spotify export, personal artwork collection, credentials or deployment ownership links belong in the repository.

## Publish with Vercel

1. The site is deployed at https://podcast-wrapped.vercel.app/ — manage its configuration at https://vercel.com/yuliaanashkina-3822/podcast-wrapped/settings/environment-variables
2. Keep public/, api/, package.json and vercel.json at the repository root. Vercel uses the Other framework preset, Node 24 and public as the static output directory. There are no npm dependencies
3. To set up automatic updates on a claimed project, use Vercel project Settings → Git → Connect Git Repository and choose the repository
4. In the [Spotify developer dashboard](https://developer.spotify.com/dashboard), use an app with Web API access. Copy the Client ID and Client Secret directly to Vercel project Settings → Environment Variables. Use the exact names SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET. Select Production and mark the secret sensitive. Optionally add SPOTIFY_MARKET, a two-letter country code (default US)
5. Redeploy the project after adding or changing environment variables. Never put these values into public files, a commit, browser JavaScript or chat
6. Open /api/covers?status=1 on the deployment. spotifyConfigured means both settings are present. It does not validate Spotify access. Try /api/covers?term=Radiolab and check for an array of show metadata with public episode titles. An empty result may reflect missing access or no match

## How it works

Visitors can use the demo or import Spotify Account Data without signing in. Files stay in the browser. With lookup enabled, show IDs can go to Spotify and show names or public collection IDs can go through the server to podcast directories. Hosting providers may log query URLs. The server does not receive the uploaded files, listening durations or private episode history. Episode title comparison runs in the browser.

The function uses Spotify client credentials, reuses its app token until near expiry, and restricts requests to public podcast endpoints. Apple Podcasts supplies genre metadata and fallback matches. Shared CDN caching is requested for six hours on successful nonempty results. Local browser caches store cover URLs and genres for 30 days. Some shows may remain unmatched. Before a broad launch, review Spotify access and attribution requirements and add Vercel Firewall rate limits for /api/covers. The per-instance guard cannot enforce a global quota.

## Local checks

With Node.js 24 run npm test for mocked function tests and npm start for the local website on http://127.0.0.1:3091
