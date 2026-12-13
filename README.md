# RedCrew ✈️

**Your Domestic Airlines roster from eCrew: offline, with change alerts and airport weather.**

**▶ App:** https://chinouneredouane.github.io/redcrew/ (iPhone: Safari → Share → Add to Home Screen)

RedCrew is an independent crew app that works with the company's **AIMS eCrew** portal (https://nwecrew.tassiliairlines.com/eCrew/Dashboard). It has no demo data: the roster always comes from your own eCrew account.

## Automatic sync (currently not possible)
**Status:** eCrew answers GitHub's servers with HTTP 500, so the workflow can't reach the login page. It is disabled. The code stays for the case where the company allows external access.

A GitHub Action (`.github/workflows/ecrew-sync.yml`) runs every 3 hours. It logs in to your eCrew with a headless browser, reads My Schedule (current and next period), encrypts it with your passphrase (AES-256-GCM, PBKDF2-SHA256, 310k iterations) and commits `web/data/roster.enc`. RedCrew downloads that file and decrypts it **on your phone**.

Setup: repo **Settings → Secrets and variables → Actions** → add `ECREW_USER`, `ECREW_PASS`, `RC_PASSPHRASE`. Then **Actions → eCrew sync → Run workflow**, and enter the same passphrase in RedCrew → Settings → Automatic sync.

The repo only ever contains the encrypted file, and logs print counts only. If eCrew changes its login page or adds a captcha, the sync fails and the manual method below still works.

## Manual method: how it gets your roster
1. **Add the RedCrew button once.** On a computer, drag it to the bookmarks bar. On iPhone, follow the steps in the app to paste the code into a bookmark.
2. **Log in to eCrew** as usual and tap the **RedCrew** bookmark. It reads eCrew's own schedule data and copies it.
3. **In RedCrew, tap Paste from eCrew → Save roster.**

What comes through exactly: duty days, report and debrief times (UTC), flight numbers, routes, layover hotels, duty codes (RLH, SBY, EOS, AVLB…), and your name, rank, aircraft type and base.
What's estimated: individual sector take-off and landing times, which eCrew only shows under Duty details.

Your eCrew password is never asked for or stored, and roster data stays on your phone. Nothing is uploaded or committed here.

## Features
- Monthly roster, next-duty card, trips with layovers, UTC/local toggle
- Change detection: every update from eCrew is compared with the saved roster
- Live METAR/TAF from NOAA with VFR/MVFR/IFR/LIFR tags, saved for offline use
- Weather briefing per flight, read aloud, with an archive
- Route map with schedule-based position (not live tracking)
- Calendar export (.ics), offline mode, installable on the home screen

## What's inside

```
web/   Installable web app (HTML/CSS/JS, no build step) → deployed to GitHub Pages
ios/   Native SwiftUI version (Xcode, iOS 17+). See ios/README.md
```

### Features (both versions)
- Mock airline sign-in
- Monthly roster with a "next duty" card, month stats and a UTC/local time toggle. It works offline.
- Trip (pairing) details: sectors, hotels, crew list, check-in, and colleagues' schedules
- Roster change detection with before/after history and alerts. A **"Simulate crew control change"** button lets you test it.
- Live METAR/TAF from aviationweather.gov with VFR/MVFR/IFR/LIFR tags. Sample data is shown when the API can't be reached.
- Pre-flight briefings (weather + NOTAMs) with text-to-speech, NOTAM filters and an archive
- Simulated live flight tracking on a map along the great-circle route
- Calendar export (`.ics` on web, EventKit on iOS)
- Pro subscription screen (design only, no real purchases)
- **Offline mode (web):** the last roster, weather and briefings stay saved on the phone, and check-ins made offline wait in a queue. When the connection returns, RedCrew sends the queue, then downloads the roster, weather, briefings for the next 3 days and any app update.

## Run the web app locally

```bash
cd web
python3 -m http.server 8000
# open http://localhost:8000
```

## Web app structure

| File | Role |
|---|---|
| `web/js/data.js` | Airports, deterministic roster generator, simulated changes, diffing |
| `web/js/weather.js` | METAR decoder, flight category, live weather fetch, briefing builder |
| `web/js/store.js` | State saved in `localStorage`, refresh, notifications, `.ics` export |
| `web/js/app.js` | Hash router and all screens |
| `web/sw.js` | Service worker that caches the app and map tiles for offline use |
| `web/manifest.webmanifest` | Lets the app be installed on the home screen |

## Notes
- The aviationweather.gov API may block requests from the browser. If it does, the app shows sample weather and says so.
- On iPhone, notifications only work once the app is installed on the home screen (iOS 16.4 or later).

> Training project, not for operational use.
