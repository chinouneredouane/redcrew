# RedCrew ✈️

A crew roster app for airline pilots and cabin crew. It's a training project inspired by roster apps like Avio Crew. Everything except the weather is demo data.

**▶ Live web app:** https://chinouneredouane.github.io/redcrew/ (redirects to /web/)

**Company:** Domestic Airlines · **Official crew portal (AIMS eCrew):** [https://nwecrew.tassiliairlines.com/eCrew/Login](https://nwecrew.tassiliairlines.com/eCrew/Login?=%2FeCrew%2FDashboard)

RedCrew links to eCrew but never asks for or stores your eCrew password.

### Use your real roster (Import from eCrew)

**Fastest: the RedCrew button.** In RedCrew, go to **Import → Copy button code**, then save it as a browser bookmark named "RedCrew". Each time you want to update: open **eCrew → Crew Schedule → My Schedule**, tap the RedCrew bookmark, go back to RedCrew and tap **Paste**. It reads eCrew's own schedule data, so report and debrief times (UTC), routes, layover hotels and duty codes (RLH, SBY, EOS, AVLB…) are exact. Sector times are estimated, because eCrew only shows them under Duty details.

**Or by hand:**
1. In RedCrew, go to **Settings → Import from eCrew**, then tap **Open eCrew** and log in on the official site.
2. Open your **Crew Schedule**. Either tap and hold → **Select All** → **Copy**, or **Share → Print → Save to Files** to get a PDF.
3. Back in RedCrew, tap **Paste** or **Choose file** (PDF, .html, .txt or .ics), check the preview, then tap **Use this roster**.

The roster is read on your phone only and is never uploaded or committed to this repo. When the schedule changes, import it again and RedCrew lists every change.

Parser: `web/js/importer.js`. It reads English and French layouts, dates such as `13Dec`, `13/12/2026`, `Sam. 13` and `2026-12-13`, flight lines (flight number + 2 airports + 2 times) and duty codes such as OFF, SBY, RES, SIM and AL/CONGE.

## Install on your phone

| iPhone (Safari) | Android (Chrome) |
|---|---|
| Open the link above, then tap **Share**, then **Add to Home Screen** | Open the link above, then **⋮**, then **Install app** |

Once installed, it opens full screen like a native app and works offline.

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
