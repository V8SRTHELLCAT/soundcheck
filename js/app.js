import { CLIENT_ID } from "../config.js";
import { login, logout, handleRedirect, getToken, redirectUri } from "./auth.js";
import { createSpotifySource, AuthError } from "./api.js";
import { demoSource } from "./demo.js";
import { el, columnChart, barList, table, empty } from "./charts.js";

const $ = (id) => document.getElementById(id);

const state = {
  source: null,
  demo: false,
  range: "medium_term",
  cache: new Map(),   // range -> { artists, tracks }
  recent: null,
  tableView: { clock: false, genres: false },
};

/* ---------------- formatting ---------------- */

const fmtDuration = (ms) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const fmtHour = (h) => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: "numeric" });
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function picture(src, name, cls = "pic") {
  if (src) return el("img", { class: cls, src, alt: "", loading: "lazy" });
  const initials = name.replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return el("div", { class: cls, "aria-hidden": "true", text: initials });
}

function link(url, attrs, ...children) {
  return url ? el("a", { href: url, target: "_blank", rel: "noopener", ...attrs }, ...children) : el("span", attrs, ...children);
}

/* ---------------- recent listening ---------------- */

function hourCounts(plays) {
  const counts = Array.from({ length: 24 }, (_, h) => ({ key: h, label: fmtHour(h), value: 0 }));
  for (const p of plays) counts[p.playedAt.getHours()].value++;
  return counts;
}

function renderTiles(plays) {
  const minutes = Math.round(plays.reduce((s, p) => s + p.track.durationMs, 0) / 60000);
  const hours = hourCounts(plays);
  const busiest = hours.reduce((a, h) => (h.value > a.value ? h : a), hours[0]);
  const byArtist = new Map();
  for (const p of plays) {
    const a = p.track.artists[0];
    if (a) byArtist.set(a, (byArtist.get(a) ?? 0) + 1);
  }
  const [topArtist, topArtistPlays] = [...byArtist].sort((a, b) => b[1] - a[1])[0] ?? ["–", 0];
  const unique = new Set(plays.map((p) => p.track.id)).size;

  const tile = (label, value, note, isText = false) =>
    el("div", { class: isText ? "tile text" : "tile" },
      el("div", { class: "label", text: label }),
      el("div", { class: "value", text: value, title: value }),
      el("div", { class: "note", text: note }));

  $("tiles").replaceChildren(
    tile("Minutes listened", minutes.toLocaleString(), `across ${plural(plays.length, "play")}`),
    tile("Different songs", unique.toLocaleString(), `out of ${plural(plays.length, "play")}`),
    tile("Busiest hour", busiest.value ? busiest.label : "–", busiest.value ? plural(busiest.value, "play") : "no plays yet"),
    tile("On repeat", topArtist, topArtistPlays ? plural(topArtistPlays, "play") : "", true),
  );
}

function renderClock() {
  const host = $("clock");
  const plays = state.recent;
  if (!plays) return;
  if (!plays.length) return empty(host, "No recent plays yet. Play something on Spotify and come back.");
  const data = hourCounts(plays);
  if (state.tableView.clock) {
    return table(host, ["Hour", "Plays"], data.map((d) => [d.label, d.value]));
  }
  columnChart(host, data, {
    title: "Plays by hour of day",
    tickEvery: host.clientWidth < 480 ? 6 : 3,
    xTick: (d) => d.label,
    describe: (d) => [plural(d.value, "play"), `${d.label} – ${fmtHour((d.key + 1) % 24)}`],
  });
}

/* ---------------- top artists / tracks / genres ---------------- */

function renderArtists(artists) {
  $("artists").replaceChildren(...artists.slice(0, 12).map((a, i) =>
    el("li", {},
      link(a.url, { title: a.name },
        picture(a.image, a.name),
        el("span", { class: "name", text: `${i + 1}. ${a.name}` }),
        el("span", { class: "meta", text: a.genres[0] ?? "" })))));
}

function renderTracks(tracks) {
  $("tracks").replaceChildren(...tracks.slice(0, 15).map((t, i) =>
    el("li", {},
      el("span", { class: "rank", text: i + 1 }),
      picture(t.image, t.name),
      el("div", { class: "t" },
        link(t.url, { text: t.name, title: t.name }),
        el("span", { text: t.artists.join(", ") })),
      el("span", { class: "dur", text: fmtDuration(t.durationMs) }))));
}

function genreRows(artists) {
  const counts = new Map();
  for (const a of artists) for (const g of a.genres) counts.set(g, (counts.get(g) ?? 0) + 1);
  return [...counts].map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

function renderGenres() {
  const host = $("genres");
  const data = state.cache.get(state.range);
  if (!data) return;
  const rows = genreRows(data.artists);
  if (!rows.length) return empty(host, "Spotify didn't return genre tags for these artists.");
  const n = data.artists.length;
  if (state.tableView.genres) {
    return table(host, ["Genre", "Artists"], rows.map((r) => [r.label, r.value]));
  }
  barList(host, rows.slice(0, 10), (r) => [`${r.value} of ${n} artists`, r.label]);
}

/* ---------------- loading ---------------- */

function banner(message, { error = false, action } = {}) {
  const b = $("banner");
  b.className = `banner${error ? " error" : ""}`;
  b.replaceChildren(message, action ? " " : "", action ?? "");
  b.hidden = false;
}

function handleError(err) {
  console.error(err);
  if (err instanceof AuthError) {
    logout();
    return showLanding(err.message);
  }
  banner(err.message || "Something went wrong.", { error: true });
}

async function loadRange(range) {
  state.range = range;
  const top = $("top");
  try {
    if (!state.cache.has(range)) {
      top.classList.add("loading"); // keep the old render, dimmed, while fetching
      state.cache.set(range, await state.source.top(range));
    }
    if (state.range !== range) return; // the user switched again meanwhile
    const { artists, tracks } = state.cache.get(range);
    if (!artists.length && !tracks.length) {
      empty($("artists"), "Not enough listening in this period yet.");
      $("tracks").replaceChildren();
    } else {
      renderArtists(artists);
      renderTracks(tracks);
    }
    renderGenres();
  } catch (err) {
    handleError(err);
  } finally {
    top.classList.remove("loading");
  }
}

async function loadRecent() {
  try {
    state.recent = await state.source.recent();
    renderTiles(state.recent);
    renderClock();
  } catch (err) {
    handleError(err);
  }
}

/* ---------------- screens ---------------- */

function showLanding(errorMessage) {
  $("dash").hidden = true;
  $("landing").hidden = false;
  $("who").replaceChildren();
  const e = $("landing-error");
  e.hidden = !errorMessage;
  e.textContent = errorMessage ?? "";
}

async function showDashboard() {
  $("landing").hidden = true;
  $("dash").hidden = false;

  const who = $("who");
  if (state.demo) {
    who.replaceChildren(el("span", { class: "badge", text: "Demo data" }));
    banner("You're looking at made-up demo data.", {
      action: CLIENT_ID ? el("a", { href: "./", text: "Connect Spotify to see yours." }) : null,
    });
  } else {
    const out = el("button", { class: "btn small", type: "button", text: "Log out" });
    out.addEventListener("click", () => { logout(); location.replace(redirectUri()); });
    who.replaceChildren(out);
    state.source.profile().then((p) => {
      if (p) who.prepend(...[p.image && el("img", { src: p.image, alt: "" }), el("span", { text: p.name })].filter(Boolean));
    }).catch(handleError);
  }

  await Promise.all([loadRecent(), loadRange(state.range)]);
}

/* ---------------- wiring ---------------- */

function wire() {
  $("connect").addEventListener("click", () => {
    if (!CLIENT_ID) {
      $("redirect-uri").textContent = redirectUri();
      $("setup").hidden = false;
      return;
    }
    login(CLIENT_ID).catch((err) => showLanding(err.message));
  });

  $("range").addEventListener("change", (e) => loadRange(e.target.value));

  for (const btn of document.querySelectorAll("[data-table-for]")) {
    btn.addEventListener("click", () => {
      const key = btn.dataset.tableFor;
      state.tableView[key] = !state.tableView[key];
      btn.setAttribute("aria-pressed", String(state.tableView[key]));
      key === "clock" ? renderClock() : renderGenres();
    });
  }

  let frame;
  new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { if (!state.tableView.clock) renderClock(); });
  }).observe($("clock"));
}

async function init() {
  wire();
  try {
    await handleRedirect(CLIENT_ID);
  } catch (err) {
    return showLanding(err.message);
  }

  if (new URLSearchParams(location.search).has("demo")) {
    state.demo = true;
    state.source = demoSource;
    return showDashboard();
  }
  if (CLIENT_ID && getToken()) {
    state.source = createSpotifySource(CLIENT_ID);
    return showDashboard();
  }
  showLanding();
}

init();
