# WorshipLink

Songs, Bible verses and videos on your church's screens. Free, for Windows, Mac and Linux.

- **Website and tutorial videos:** https://www.worshiplink.workers.dev
- **Download for your computer:** [the latest release](https://github.com/worshiplink/WorshipLink/releases/latest) has one file for Windows (`.exe`), two for Mac (`Apple-chip.dmg` and `Intel.dmg`) and one for Linux (`.deb`)
- **How to use it:** the [user guide](USER-GUIDE.md), or **Help** in the app

One computer on its own needs nothing else: install the desktop app and it works, also without internet.

## Sharing your songs between computers and phones

This repository is the **WorshipLink web app**: plain HTML, CSS and JavaScript, and the same app that runs inside the desktop apps. A church that wants to share its songs, schedules and Bibles puts its own copy online, for free:

1. Click **Fork** at the top of this page. You then have your own copy, on your own GitHub account.
2. In your own Cloudflare account: **Workers & Pages → Create application → From Git repository**, choose your copy, then **Save and Deploy**. Cloudflare makes the library's database by itself (`wrangler.jsonc`).
3. In the WorshipLink desktop app: **Settings → Library → Set up syncing… → Cloudflare**, type your website's name, and choose your church's password.

A new version later: open your copy on GitHub and click **Sync fork → Update branch**. Your library stays as it is.

The same website can keep the library in your church's Google Drive instead, and it can be uploaded to Cloudflare by hand. The *WorshipLink Setup Guide* has every step for each way. When you upload by hand, put your own `js/config.js` in the new folder first; the one here is empty.

## Good to know

- `_worker.js`, `_routes.json`, `wrangler.jsonc` and `.assetsignore` have to stay at the top of the folder.
- The website also brings the phone remote over the internet, phone cameras for the live stream, and the page for smart TVs.
- The King James Version is built in (public domain). Add other Bibles (Zefania, OSIS, OpenSong or Beblia XML) under **Settings → Bible**, and songs with **Import…** (CCLI SongSelect, OpenLP, OpenSong, ChordPro, ProPresenter, EasyWorship or plain text). Only add what your church is licensed to use.
- Never put a password or a key in this repository. It is public, and so is a fork of it.
- WorshipLink is free software under the [MIT licence](LICENSE.txt).
