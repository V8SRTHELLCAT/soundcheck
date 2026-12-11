# Soundcheck

A listening dashboard for Spotify that runs entirely in your browser. Connect your account and see:

- **Your top artists and tracks** for the last 4 weeks, 6 months or year
- **Your top genres**, counted across your top 50 artists
- **When you listen**: your last 50 plays broken down by hour of day
- Quick stats: minutes listened, how many different songs you played, your busiest hour, and who's on repeat

There's no backend. The page logs in with Spotify's [Authorization Code + PKCE flow](https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow), so it needs no client secret, and your token is kept only in your browser's `localStorage`.

Open the page with `?demo` on the end to try it with made-up data, no login needed.

## Run it locally

1. **Create a Spotify app.** Go to the [Spotify developer dashboard](https://developer.spotify.com/dashboard), create an app and tick **Web API**.
2. **Add a Redirect URI** in the app's settings:
   ```
   http://127.0.0.1:8000/
   ```
   Spotify doesn't accept `localhost` for redirects, so use the loopback address `127.0.0.1`.
3. **Paste the Client ID** into [`config.js`](config.js). It's fine to commit it: with PKCE the client ID is public. Never commit a client secret.
4. **Serve the folder.** Any static server works:
   ```bash
   python3 -m http.server 8000 --bind 127.0.0.1
   ```
5. Open <http://127.0.0.1:8000/> and click **Connect Spotify**.

## Put it on GitHub Pages

1. Push this repo to GitHub.
2. In the repo, open **Settings → Pages**, set **Source** to *Deploy from a branch*, pick `main` and `/ (root)`, and save.
3. Add your Pages address as a second Redirect URI in the Spotify app, with the trailing slash, for example:
   ```
   https://<your-username>.github.io/<repo-name>/
   ```

### Letting friends use it

New Spotify apps start in **development mode**, which only works for Spotify accounts you add under **User Management** in the app's dashboard. Add your friends there, or they'll get a "Spotify refused the request" message. Check Spotify's current developer rules if you want to open it up further.

## How it's built

Plain HTML, CSS and JavaScript modules, with no build step and no dependencies.

| File | What it does |
|---|---|
| `index.html` | Page structure |
| `style.css` | Dark theme, layout, chart styles |
| `config.js` | Your Spotify Client ID |
| `js/auth.js` | PKCE login, token storage and refresh |
| `js/api.js` | Spotify Web API calls, normalised into simple objects |
| `js/demo.js` | Invented demo data with the same shapes |
| `js/charts.js` | Dependency-free column chart, bar list, tooltip and table view |
| `js/app.js` | Wires it all together and renders the dashboard |

Both charts have a **Table** button that shows the same numbers as a table, and every bar shows its value on hover or keyboard focus.

## Ideas for what's next

- Compare two time ranges side by side ("climbers" and "fallers")
- A shareable image card of your top 5
- Save a snapshot each month with a scheduled GitHub Action to track how your taste changes

## Disclaimer

Soundcheck isn't affiliated with or endorsed by Spotify. Spotify is a trademark of Spotify AB.
