# RedCrew: a crew roster app (training clone)

A SwiftUI training project modelled on crew roster apps such as Avio Crew. It uses its own name and look, and demo data only.

## Features

| Feature | Where | iOS skills you practise |
|---|---|---|
| Airline sign-in (mock) | `Views/Onboarding` | Forms, `@FocusState`, async button states |
| Monthly roster, offline cache | `Views/Roster`, `Services/RosterStore` | `@Observable`, `ScrollViewReader`, JSON persistence |
| Pairing overview + crew | `Views/Pairing` | Value-based `NavigationStack` |
| Colleagues' schedules | `ColleagueScheduleView` | Async loading with `.task` |
| In-app check-in | `PairingDetailView` | Confirmation dialogs, haptics |
| Change detection + history | `RosterStore.diff`, `Views/Changes` | Diffing, local notifications |
| Background refresh | `SystemServices.swift` | `BGTaskScheduler` |
| Apple Calendar export | `CalendarExporter` | EventKit (iOS 17 write-only access) |
| Live METAR/TAF + VFR/IFR tags | `WeatherService`, `METARParser` | `URLSession` async/await, actors, Swift Regex |
| AI briefing + text-to-speech + archive | `BriefingService`, `Views/Briefing` | `AVSpeechSynthesizer`, `ShareLink` |
| NOTAM filtering | `NotamFilterView` | Custom `Binding`s |
| Live tracking (simulated ADS-B) | `Views/Tracking` | MapKit for SwiftUI, great-circle math |
| Paywall (UI only) | `PaywallView` | Layout and selection state |

## Run it

Requires **Xcode 16 or later** and iOS 17+.

**Option A: XcodeGen (recommended)**
```bash
brew install xcodegen
cd RedCrew
xcodegen generate
open RedCrew.xcodeproj
```

**Option B: by hand**
1. In Xcode, create a new iOS App called `RedCrew` (SwiftUI, Swift, iOS 17).
2. Delete the generated `ContentView.swift` and `RedCrewApp.swift`.
3. Drag the `RedCrew/` folder contents into the project ("Create groups").
4. Under Signing & Capabilities, add **Background Modes → Background fetch**.
5. Under the target's Info tab, add:
   - `NSCalendarsWriteOnlyAccessUsageDescription`: a short reason string
   - `BGTaskSchedulerPermittedIdentifiers`: `com.example.RedCrew.refresh`

Sign in with any staff number and any password of 4 or more characters.

## Architecture

```
App/            entry point, tab bar
Models/         Duty, FlightLeg, CrewMember, RosterChange, METAR/TAF, Airport DB
Services/
  RosterStore        @Observable source of truth: cache, refresh, diff, history
  MockRosterProvider deterministic fake roster (swap for a real RosterProvider)
  WeatherService     actor wrapping aviationweather.gov, with 10-min cache and offline fallback
  METARParser        wind, visibility (SM/m/CAVOK), ceiling, flight category
  BriefingService    builds briefing text; BriefingArchive; SpeechReader
  SystemServices     notifications, EventKit, BGTaskScheduler
DesignSystem/   Theme, Fmt (UTC-aware formatting), Card, Pill, StatTile
Views/          one folder per feature
RedCrewTests/ METAR parser and roster diff unit tests
```

Some design decisions:
- **One duty per UTC day**, keyed `yyyy-MM-dd`. This keeps diffing simple and stable. A multi-day trip shares a `pairingCode`.
- **Change detection** compares each duty's `signature`, a compact text summary. Local-only state such as check-in is left out of it, so checking in never counts as a roster change.
- The diff only compares the date range both rosters cover. That way, moving into a new month doesn't show up as "removed" days.
- **Times** are stored as UTC instants. The UTC/local toggle only changes how they are displayed.

## Try it

1. Go to **Changes** and tap **Simulate crew control change**. A notification appears and the before/after diff is listed.
2. Open any flight, then use **Live track** and drag the slider to move the aircraft along the route.
3. Open **Briefings**, pick a flight and tap the speaker icon to hear it read aloud.
4. In **Weather**, search an ICAO code (e.g. `DAAG`, `KSFO`) to add it as a favourite.

## Exercises to go further

1. **Real AI summaries:** replace `BriefingService.summarise` with Apple's Foundation Models framework (iOS 26, on-device) or a server LLM.
2. **StoreKit 2:** add a `.storekit` config and implement `Product.products(for:)`, `purchase()` and `Transaction.currentEntitlements`.
3. **Real ADS-B data:** call the OpenSky Network `/states/all?icao24=` endpoint, mapping registration to ICAO24 hex.
4. **Widgets and Live Activities:** add a "next duty" widget and a Live Activity that counts down to report time.
5. **SwiftData:** move the JSON `DiskCache` to SwiftData models.
6. **Calendar month grid:** add a grid view alongside the list.
7. **Swift 6 strict concurrency:** switch the language mode and fix the warnings.

> Not for operational use. Weather comes from NOAA's public API, and everything else is simulated.
