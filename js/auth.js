// Spotify login with Authorization Code + PKCE.
// No client secret and no server: the browser swaps the code for a token itself.
// https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow

const AUTH_URL = "https://accounts.spotify.com/authorize";
const TOKEN_URL = "https://accounts.spotify.com/api/token";
const SCOPES = "user-top-read user-read-recently-played";
const TOKEN_KEY = "soundcheck.token";
const VERIFIER_KEY = "soundcheck.verifier";
const STATE_KEY = "soundcheck.state";

/** The page's own address, which must be registered as a Redirect URI. */
export const redirectUri = () => location.origin + location.pathname;

function base64url(buffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomString(length) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const values = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(values, (v) => chars[v % chars.length]).join("");
}

export async function login(clientId) {
  const verifier = randomString(64);
  const state = randomString(16);
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);
  const challenge = base64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri(),
    scope: SCOPES,
    code_challenge_method: "S256",
    code_challenge: challenge,
    state,
  });
  location.assign(`${AUTH_URL}?${params}`);
}

/** If Spotify just redirected back here, finish the login. Returns true when a token was saved. */
export async function handleRedirect(clientId) {
  const params = new URLSearchParams(location.search);
  const code = params.get("code");
  const error = params.get("error");
  if (!code && !error) return false;

  history.replaceState(null, "", redirectUri());
  const expectedState = sessionStorage.getItem(STATE_KEY);
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);

  if (error) throw new Error(error === "access_denied" ? "You declined access on Spotify." : `Spotify returned an error: ${error}`);
  if (!expectedState || params.get("state") !== expectedState || !verifier) {
    throw new Error("That login link didn't match this browser. Try connecting again.");
  }
  saveToken(await tokenRequest({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri(),
    client_id: clientId,
    code_verifier: verifier,
  }));
  return true;
}

async function tokenRequest(body) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error_description || json.error || `Token request failed (${res.status})`);
  return {
    access: json.access_token,
    refresh: json.refresh_token,
    expires: Date.now() + (json.expires_in - 60) * 1000,
  };
}

function saveToken(token) { localStorage.setItem(TOKEN_KEY, JSON.stringify(token)); }

export function getToken() {
  try { return JSON.parse(localStorage.getItem(TOKEN_KEY)); } catch { return null; }
}

/** Get a fresh access token with the refresh token. Returns null (and logs out) if that fails. */
export async function refreshToken(clientId) {
  const current = getToken();
  if (!current?.refresh) return null;
  try {
    const next = await tokenRequest({ grant_type: "refresh_token", refresh_token: current.refresh, client_id: clientId });
    next.refresh ||= current.refresh; // Spotify doesn't always rotate it
    saveToken(next);
    return next;
  } catch {
    logout();
    return null;
  }
}

export function logout() { localStorage.removeItem(TOKEN_KEY); }
