# HymnShip, the web app

Songs, Bible verses and videos on your church's screens. This is HymnShip's web app: plain HTML, CSS and JavaScript, and the same app that runs inside the desktop apps for Windows, Mac and Linux.

- **Website, tutorial videos and Help:** https://www.hymnship.workers.dev
- **The desktop apps:** [the latest release](https://github.com/HymnShip/Software/releases/latest)
- **How to use it:** the [user guide](USER-GUIDE.md), or **Help** in the app

One computer on its own doesn't need this: install the desktop app and it works, also without internet.

## Your church's own website

A church that wants to share its songs, schedules and Bibles between computers and phones puts these files online, for free:

1. On github.com (a free account), make a **New repository**. Choose **uploading an existing file** and drag in everything in this folder: the files and the folders, with `wrangler.jsonc` and `.assetsignore`. Then **Commit changes**. (On a Mac, press **Cmd+Shift+.** in Finder first: names that start with a dot are hidden.)
2. In your own Cloudflare account: **Workers & Pages → Create application → From Git repository**, choose that repository, then **Save and Deploy**. Cloudflare makes the library's database by itself (`wrangler.jsonc`).
3. In the HymnShip desktop app: **Settings → Library → Set up syncing… → Cloudflare**, type your website's name, and choose your church's password.

A new version later: put the new files in the repository, over the old ones, but keep your own `js/config.js` if you filled it in. Your library stays as it is. (A website made with version 1.0.0 has a database called `hymnship`: keep its own `wrangler.jsonc` too. With the new one it would get a new, empty database, called `app-database`.)

The same website can keep the library in your church's Google Drive instead, and it can be uploaded to Cloudflare Pages by hand. The *HymnShip Setup Guide* has every step for each way.

## Good to know

- `_worker.js`, `_routes.json`, `wrangler.jsonc` and `.assetsignore` have to stay at the top of the folder.
- The website also brings the phone remote over the internet, phone cameras for the live stream, and the page for smart TVs.
- The King James Version is built in (in the public domain in most countries; in the United Kingdom the Crown has the rights). Add other Bibles (Zefania, OSIS, OpenSong or Beblia XML) under **Settings → Bible**, and songs with **Import…** (CCLI SongSelect, OpenLP, OpenSong, ChordPro, ProPresenter, EasyWorship or plain text). Only add what your church is licensed to use.
- Never put a password in these files. If you fill in your Google setting in `js/config.js`, keep the repository private.
- HymnShip is free software under the [MIT licence](LICENSE.txt).
