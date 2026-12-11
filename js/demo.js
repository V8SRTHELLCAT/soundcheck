// Made-up listening data so the dashboard can be tried without a Spotify login.
// Every artist and track name here is invented. Same shapes as api.js.

function rng(seed) { // mulberry32
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

const FIRST = ["Velvet", "Neon", "Paper", "Glass", "Static", "Golden", "Hollow", "Silver", "Midnight", "Lunar",
  "Coral", "Echo", "Wild", "Pale", "Amber", "Quiet", "Electric", "Cinder", "Violet", "Northern"];
const SECOND = ["Harbor", "Orchard", "Lanterns", "Arcade", "Tides", "Satellites", "Foxes", "Avenue", "Choir", "Motel",
  "Gardens", "Signals", "Rivers", "Weather", "Machines", "Hearts", "Coast", "Parade", "Club", "Season"];
const WORDS = ["Afterglow", "Slow Motion", "Overpass", "Little Wars", "Blue Hour", "Driftwood", "Polaroid", "Heatwave",
  "Rooftops", "Undertow", "Postcards", "Daydream", "Low Light", "Satellite", "Paper Planes", "Weekend", "Tangerine",
  "Gravity", "Static Love", "Cold Water", "Kaleidoscope", "Night Bus", "Fever", "Golden Hour", "Halfway Home"];
const GENRES = [
  ["indie pop", 9], ["bedroom pop", 6], ["dream pop", 6], ["alt r&b", 5], ["synthwave", 4], ["indie folk", 4],
  ["neo soul", 3], ["shoegaze", 3], ["chillwave", 3], ["uk garage", 2], ["alt rock", 2], ["lo-fi beats", 2],
];

function weightedGenre(r) {
  const total = GENRES.reduce((s, [, w]) => s + w, 0);
  let x = r() * total;
  for (const [g, w] of GENRES) if ((x -= w) < 0) return g;
  return GENRES[0][0];
}

// A fixed pool of 60 invented artists.
const POOL = (() => {
  const r = rng(7);
  const names = new Set();
  while (names.size < 60) names.add(`${pick(r, FIRST)} ${pick(r, SECOND)}`);
  return [...names].map((name, i) => {
    const genres = new Set([weightedGenre(r)]);
    if (r() < 0.6) genres.add(weightedGenre(r));
    if (r() < 0.25) genres.add(weightedGenre(r));
    return { id: `demo-artist-${i}`, name, image: null, genres: [...genres], url: null };
  });
})();

function makeTrack(r, i, artists) {
  const a = artists[Math.min(artists.length - 1, Math.floor(r() ** 1.6 * artists.length))];
  const feat = r() < 0.15 ? [pick(r, artists).name] : [];
  return {
    id: `demo-track-${i}`,
    name: pick(r, WORDS) + (r() < 0.2 ? ` (${pick(r, ["Live", "Acoustic", "Remix", "Demo"])})` : ""),
    artists: [a.name, ...feat.filter((n) => n !== a.name)],
    album: pick(r, WORDS),
    image: null,
    durationMs: Math.round((140 + r() * 150) * 1000),
    url: null,
  };
}

const RANGE_SEED = { short_term: 11, medium_term: 23, long_term: 37 };

function topFor(range) {
  const r = rng(RANGE_SEED[range] ?? 1);
  // Shuffle with a bias so the ranges overlap but aren't identical.
  const artists = [...POOL]
    .map((a, i) => ({ a, k: i / POOL.length + r() * 0.9 }))
    .sort((x, y) => x.k - y.k)
    .slice(0, 50)
    .map((x) => x.a);
  const tracks = Array.from({ length: 50 }, (_, i) => makeTrack(r, `${range}-${i}`, artists));
  return { artists, tracks };
}

function recentPlays() {
  const r = rng(99);
  // More plays in the morning commute and the evening.
  const hourWeights = [1, 0.5, 0.2, 0.1, 0.1, 0.2, 0.8, 2.2, 3, 2, 1.4, 1.2, 1.6, 1.3, 1.1, 1.3, 1.8, 2.4, 2.8, 3.2, 3.4, 2.6, 2, 1.4];
  const total = hourWeights.reduce((a, b) => a + b, 0);
  const { artists } = topFor("short_term");
  const plays = [];
  const now = new Date();
  for (let i = 0; i < 50; i++) {
    let x = r() * total, hour = 0;
    while ((x -= hourWeights[hour]) > 0) hour++;
    const d = new Date(now);
    d.setDate(d.getDate() - Math.floor(i / 9));
    d.setHours(hour, Math.floor(r() * 60), 0, 0);
    plays.push({ track: makeTrack(r, `recent-${i}`, artists.slice(0, 20)), playedAt: d });
  }
  return plays.sort((a, b) => b.playedAt - a.playedAt);
}

const later = (value) => new Promise((res) => setTimeout(() => res(value), 250));

export const demoSource = {
  profile: () => later(null),
  top: (range) => later(topFor(range)),
  recent: () => later(recentPlays()),
};
