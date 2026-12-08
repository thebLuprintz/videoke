# TaraKanta

A shared karaoke queue that runs in the browser. The host opens a room on the TV laptop, guests scan the QR code,
add songs from their phones, and the songs play in order. No app, no sign-up, no server to pay for.

## Quick start (local)

1. Open this folder in VS Code and install the recommended extensions (Live Server).
2. Right-click `index.html` and choose **Open with Live Server**.
3. Click **Start a Room**. Open the guest link in a private window or on a phone on the same WiFi.

> Don't open `index.html` by double-clicking it. YouTube embeds and QR links need `http://` or `https://`.

## Go live for free (Netlify)

**Drag and drop:** zip this folder (or drag the folder) onto <https://app.netlify.com/drop>. Sign in to keep the site.
**From GitHub:** push the folder to a repo (private is fine), then in Netlify choose *Add new site > Import from Git*.
Leave the build command empty and set the publish directory to `.` (already set in `netlify.toml`).

Rename the site under *Site configuration > General > Site details > Change site name*. Keep the site public so
guests can open it. Free tier limits are far above what a party needs.

## Go live for free (GitHub Pages)

1. Create a public repo (for example `videoke`) and upload this folder's contents, including `.nojekyll`.
2. Repo **Settings > Pages**: Source = *Deploy from a branch*, Branch = `main`, folder = `/ (root)`. Save.
3. After a minute or two the site is at `https://YOUR-USERNAME.github.io/videoke/`.
4. After the event: Settings > Pages > Unpublish, then make the repo private if you like.

Free GitHub accounts can only publish Pages from public repos.

## How a night works

1. Host: **Start a Room**, keep the tab open and in front. Use Brave with Shields on to block ads.
2. Host: **+ Add song > Paste link > Import a playlist** to fill the songbook before the party.
3. Guests: scan the QR (or enter the 5-character code), choose a nickname, pick songs. Queue limit is 8.
4. Songs advance automatically; the host can Skip, Pause, go fullscreen (TV Mode) or Quit.

## Optional: song search

Search needs a free YouTube Data API key (restrict it to your site under HTTP referrers). Paste it in the host's
gear window. Without a key the Search tab is hidden and guests use the songbook. Guest searches run through the host
browser, are capped per guest and per day, and results are cached.

## Project structure

```
index.html          page shell, meta tags, script order
css/styles.css      design tokens, components, landing/host/guest layouts
js/config.js        settings you may want to change (queue size, limits)
js/app.js           routing, PeerJS sync, player, songbook, views
assets/             logo (icon.svg) and PNG icons for phones
site.webmanifest    install-to-home-screen metadata
netlify.toml        publish settings and security headers
tests/smoke.js      headless smoke test (npm i jsdom, then node tests/smoke.js)
```

## Good to know

- The host browser holds the queue and songbook. Closing the host tab ends the room. Use the same browser each time so
  the songbook and key are still there.
- Rooms connect through the public PeerJS signalling server. Very strict networks may block the connection, so test
  on the venue WiFi beforehand.
- Some videos cannot be embedded. The player skips them automatically.
- The smoke test covers rendering and queue logic with the network stubbed. It does not replace testing with real phones.
