# CFB Scoreboard

A standalone LED scoreboard for **NCAA football**, **NCAA men's basketball**, the **NFL**, the **NBA**, **NASCAR Cup**, and **Formula 1**, in that order. It is a single-page app (no build step) and talks directly to the ESPN site APIs. Formula 1 can fall back to the public Jolpi Ergast API when ESPN has no race.

Open **Settings** (gear) to turn sports on or off and to filter each one: Top 25 and conferences for NCAA football and NCAA men's basketball, divisions for the NFL, favorite teams for the NBA and both college sports, plus searchable favorite teams. Racing sports show the series race (next on the calendar, or the last result in the off-season) with no team filters. A game appears if it matches any selected filter. The default view is unchanged from before: NCAA football, ACC and AP Top 25. Choices are saved in the browser. The same Settings screen has a **Pi Scoreboard** section that saves the scoreboard's address and opens its remote page on the home network.

Styled as a **Glance-style LED matrix**. The board is fully fluid: it reads the actual window size and `devicePixelRatio`, then picks a layout from the aspect ratio — tall (portrait stacked), near-square, wide (3-column), or ultra-wide (3-column with larger logos, e.g. 1920×720, 2560×1080). LED dot pitch is derived from the available space so the sign fills the monitor without scrolling, from an iPhone (393×852 / 430×932 and landscape) through 1366×768, 1080p, 1440p, and 4K. Scores, names, status, and the ticker are drawn as a finer LED matrix (about 2× the previous dot density, integer device-pixel pitch) so letterforms stay the same size but look sharper. Team logos are the official ESPN images (500px, dark-background variant when available), smoothly scaled, not dot-matrix. In wide and ultra-wide layouts each score sits with its own team, separated by a clear dash, so 7 and 14 cannot be read as 714. The layout reflows on resize, orientation change, fullscreen, and DPR changes. Ticker height/speed and the TOUCHDOWN overlay scale with the screen. Standalone / Add to Home Screen mode uses `viewport-fit=cover`, safe-area insets, and a black-translucent status bar. Swipe left or right to change games; tap to show or hide controls. Controls auto-hide so the display reads like a real sign.

## Open locally

```bash
python3 -m http.server 8080
# then visit http://127.0.0.1:8080/
```

Direct ESPN fetches work in the browser (`Access-Control-Allow-Origin: *`). A `proxy.py` helper is included only as a fallback and is not required.

## Features

- Settings (gear): turn on NCAA Football, NCAA Men's Basketball, the NFL, the NBA, NASCAR Cup, and/or Formula 1, in that order. Preferences persist in `localStorage`. Stocks, crypto, and a Finnhub key are saved the same way.
- NCAA filters: AP Top 25, conference multi-select (from ESPN standings), and searchable favorite teams. Default for football is ACC + Top 25, so the board matches the previous ACC/Top 25 view.
- NFL filters: All games, conference (AFC/NFC) and division multi-select, and favorite teams. NBA uses All games and favorite teams. NCAA men's basketball has its own AP Top 25 filter, conferences, and favorite teams. A ranked team shows its rank in gold.
- NASCAR Cup uses the ESPN `racing/nascar-premier` scoreboard. Formula 1 uses `racing/f1`, then Jolpi (`api.jolpi.ca/ergast/f1`) if ESPN lists no race. A race shows the name and track, an upcoming date and time in the viewer's local zone, a live lap with the top 5, or a final winner and podium. The off-season shows the next race or the last result. Racing does not show stat-leader cards.
- Pi Scoreboard: a saved address (default `192.168.1.139:8080`) and an **Open Pi Remote** button that navigates to `http://<address>/?from=app`. A quiet connected / not-reachable badge checks `/api/ping` and stays silent if the browser blocks it.
- Stocks and crypto: Settings can follow up to 10 stocks and up to 5 cryptocurrencies. Stock quotes come from Finnhub (`c`, `d`, `dp`). Each person pastes their own Finnhub key in Settings; the key is stored only in that browser and is not part of the published site. Crypto quotes come from Coinbase’s public stats API and need no key. Followed symbols appear on a markets slide, in grid view, and on the ticker, with green up and red down.
- A game appears if it matches any selected filter for an enabled sport.
- Tabs: All, plus one tab per enabled sport with live counts.
- Only enabled sports are fetched (every 10 seconds). Games merge into one rotation with a small sport tag (CFB, CBB, NFL, NBA, NASCAR, F1) on the status line.
- Rotating spotlight (default) and a card grid (horizontal rows on wide/short screens)
- Auto-refresh every 10 seconds, with a last-updated time and manual Refresh
- Football scoring celebrations (TOUCHDOWN, FIELD GOAL, and others), queued if several games score. Basketball basket changes do not fire the overlay.
- Basketball status shows half and clock; baseball shows inning and outs. A sport with no games (off-season or a failed fetch) shows an LED `NO GAMES` / `ERROR` line.
- Alerts toggle (on by default) and optional Web Audio sting (off by default)
- Live win probability for college football, college basketball, the NFL, and the NBA. A slim bar uses each team's colors and shows the percentage, with a small arrow when it moved since the last refresh. Pregame and final games hide it. Toggle in Settings (on by default).
- Game odds for pregame and live college football, college basketball, NFL, and NBA games. The strip shows the spread, over/under, and moneyline from ESPN, and stays above the leader cards and the ticker. Final games and racing stay clear. Toggle in Settings (on by default).
- Team rankings / standings, with an on/off switch in Settings saved in the browser. When it is on, enabled sports add a page to the rotation: all eight NFL divisions, all six NBA divisions, and NCAA conference standings (the conferences you picked, or the major conferences when none are picked) plus the AP Top 25 for college football and men's basketball. Each page fits on one screen above the ticker. A conference of 16 or more teams, and the Top 25, use two columns.
- Stat leaders on live and final games for college football, the NFL, college basketball, and the NBA. Each leader is a card: a large cropped headshot, a team-color bar, the position and name (for example QB D. DAMPIER), and the stat line. The photo is ESPN's full headshot, requested through the image combiner at the on-screen size times the screen's pixel density, so it stays sharp on a phone and on a 1920×1080 desktop. Football cycles passing, rushing, and receiving. Basketball cycles each team's points, rebounds, and assists. A phone reveals the cards after a few seconds and rotates one every 5 seconds. A desktop shows them side by side. Pregame games stay clear of season totals. A missing headshot falls back to the team logo. Toggle in Settings (on by default).
- Demo: press **T** to simulate a touchdown and field goal, or add `?demo=1`

## Add to Home Screen (iPhone)

Open the site in Safari → Share → Add to Home Screen. The app uses `apple-mobile-web-app-capable`, a 180×180 apple-touch-icon, and a standalone dark `manifest.json`.
