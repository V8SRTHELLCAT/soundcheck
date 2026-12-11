// Thin Spotify Web API client. Everything is normalised into the same
// shapes the demo data uses, so the renderers don't care where data came from:
//
//   artist: { id, name, image, genres: [], url }
//   track:  { id, name, artists: [names], album, image, durationMs, url }
//   play:   { track, playedAt: Date }

import { getToken, refreshToken } from "./auth.js";

const API = "https://api.spotify.com/v1";

export class AuthError extends Error {
  constructor() { super("Your Spotify session has ended. Connect again."); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Pick an image close to `want` px wide (Spotify lists largest first). */
function pickImage(images = [], want = 160) {
  if (!images.length) return null;
  const fit = [...images].reverse().find((i) => (i.width ?? want) >= want);
  return (fit ?? images[0]).url;
}

const artist = (a) => ({
  id: a.id,
  name: a.name,
  image: pickImage(a.images),
  genres: a.genres ?? [],
  url: a.external_urls?.spotify ?? null,
});

const track = (t) => ({
  id: t.id,
  name: t.name,
  artists: (t.artists ?? []).map((a) => a.name),
  album: t.album?.name ?? "",
  image: pickImage(t.album?.images, 64),
  durationMs: t.duration_ms ?? 0,
  url: t.external_urls?.spotify ?? null,
});

export function createSpotifySource(clientId) {
  async function accessToken() {
    let t = getToken();
    if (!t) throw new AuthError();
    if (Date.now() > t.expires) t = await refreshToken(clientId);
    if (!t) throw new AuthError();
    return t.access;
  }

  async function get(path, retry = true) {
    const res = await fetch(API + path, { headers: { Authorization: `Bearer ${await accessToken()}` } });
    if (res.status === 401 && retry) {
      if (await refreshToken(clientId)) return get(path, false);
      throw new AuthError();
    }
    if (res.status === 429 && retry) {
      const wait = Number(res.headers.get("Retry-After")) || 2;
      await sleep(Math.min(wait, 10) * 1000);
      return get(path, false);
    }
    if (res.status === 403) {
      throw new Error("Spotify refused the request. While your Spotify app is in development mode, every account that uses it must be added under User Management in the app's dashboard.");
    }
    if (!res.ok) throw new Error(`Spotify API error ${res.status}. Try again in a moment.`);
    return res.json();
  }

  return {
    async profile() {
      const me = await get("/me");
      return { name: me.display_name || me.id, image: pickImage(me.images, 64) };
    },
    async top(range) {
      const [a, t] = await Promise.all([
        get(`/me/top/artists?limit=50&time_range=${range}`),
        get(`/me/top/tracks?limit=50&time_range=${range}`),
      ]);
      return { artists: a.items.map(artist), tracks: t.items.map(track) };
    },
    async recent() {
      const r = await get("/me/player/recently-played?limit=50");
      return r.items.map((i) => ({ track: track(i.track), playedAt: new Date(i.played_at) }));
    },
  };
}
